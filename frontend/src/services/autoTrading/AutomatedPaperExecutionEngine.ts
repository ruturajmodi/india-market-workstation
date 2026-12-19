import { DEFAULT_PAPER_SIMULATION_CONFIG } from '../../config/autoTradingConfig';
import {
  AutoTradeLifecycleState,
  PaperSimulationConfig,
  PaperSimulationFillReport,
  TradeLifecycleTransition,
} from '../../types/autoTrading';
import { NormalizedCandle } from '../../types/market';
import {
  ExitReason,
  OrderSide,
  PaperOrder,
  PaperOrderRequest,
  PaperPosition,
  TradeJournalEntry,
} from '../../types/trading';
import { calculateEMA, calculateSupertrend, calculateVWAP } from '../../utils/indicators';
import {
  applyRealisticSlippage,
  calculateIndianEquityCharges,
  executePositionExit,
} from '../../utils/paperTradingEngine';
import { NSE_EQUITY_TICK_SIZE, roundToTick } from '../../utils/signalEngine';
import { getIstCurrentMinutes } from './SignalValidator';

function makeTransition(
  entityId: string,
  symbol: string,
  strategyName: string,
  fromState: AutoTradeLifecycleState | null,
  toState: AutoTradeLifecycleState,
  timestampIso: string,
  detail: string
): TradeLifecycleTransition {
  return {
    id: `lct-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    entityId,
    symbol,
    strategyName,
    fromState,
    toState,
    timestamp: timestampIso,
    detail,
  };
}

function parseHhMm(hhmm: string, fallbackMin: number): number {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMin;
  return Number(m[1]) * 60 + Number(m[2]);
}

export interface RealisticPaperOrderInput {
  request: PaperOrderRequest;
  signalPrice: number;
  availableCapitalRs: number;
  simConfig?: PaperSimulationConfig;
  /** Optional simulated gap price (e.g. open gapped away from signal price) */
  gappedMarketPrice?: number;
  now?: Date;
}

export interface RealisticPaperOrderResult {
  order: PaperOrder;
  position: PaperPosition | null;
  report: PaperSimulationFillReport;
}

export interface ManagePositionsInput {
  positions: PaperPosition[];
  orders: PaperOrder[];
  latestPrices: Record<string, number>;
  candlesBySymbol?: Record<string, NormalizedCandle[]>;
  simConfig?: PaperSimulationConfig;
  isDemoMode: boolean;
  /** Allows explicit simulation of session-end square-off even during DEMO testing */
  forceSessionEndExit?: boolean;
  now?: Date;
}

export interface ManagePositionsOutput {
  changed: boolean;
  anyPositionFullyClosed: boolean;
  nextPositions: PaperPosition[];
  nextOrders: PaperOrder[];
  newJournalEntries: TradeJournalEntry[];
  transitions: TradeLifecycleTransition[];
  eventsSummary: string[];
}

/**
 * Phase 13 Automated Paper Execution & Position Management Engine.
 *
 * SECURITY INVARIANT:
 * This engine is strictly paper-only and NEVER imports or calls any live broker order endpoints.
 *
 * Realistic Simulation Features:
 * - Bid/Ask Spread (BUY lifts Ask, SELL hits Bid — never assumes bare signal mid-price)
 * - Adverse Slippage rounded to ₹0.05 NSE tick
 * - Order Latency (simulated ms delay reflected in fill timestamps & telemetry)
 * - Partial Fills (splits orders exceeding liquidity threshold; keeps remainder pending & active exposure tracked)
 * - Insufficient Funds & Order Rejections (explicit REJECTED lifecycle state)
 * - Price Gaps (market/SL fills at actual gapped adverse market price, never optimistic SL price)
 * - Automatic SL, T1/T2/T3 Partial Booking, Trailing SL, Strategy Invalidation Exit & Session-End Exit (15:15 IST)
 */
export class AutomatedPaperExecutionEngine {
  /**
   * Computes realistic Bid / Ask quotes around a mid-price using configured spread bps.
   */
  public computeBidAsk(
    midPrice: number,
    spreadBps: number
  ): { bid: number; ask: number; halfSpread: number } {
    const halfSpread = Math.max(
      NSE_EQUITY_TICK_SIZE,
      roundToTick((midPrice * Math.max(1, spreadBps)) / 20000)
    );
    const bid = roundToTick(Math.max(NSE_EQUITY_TICK_SIZE, midPrice - halfSpread));
    const ask = roundToTick(midPrice + halfSpread);
    return { bid, ask, halfSpread };
  }

  /**
   * Simulates realistic automated paper order submission & execution with explicit lifecycle transitions.
   */
  public simulateOrderExecution(input: RealisticPaperOrderInput): RealisticPaperOrderResult {
    const sim = input.simConfig || DEFAULT_PAPER_SIMULATION_CONFIG;
    const req = input.request;
    const now = input.now || new Date();
    const submittedMs = now.getTime();
    const latencyMs = Math.max(0, Math.round(sim.simulatedLatencyMs));
    const ackMs = submittedMs + latencyMs;
    const submittedIso = new Date(submittedMs).toISOString();
    const ackIso = new Date(ackMs).toISOString();

    const orderId = `pord-${submittedMs}-${Math.random().toString(36).slice(2, 6)}`;
    const clientOrderId = `IMW-AUTO-${submittedMs.toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

    const transitions: TradeLifecycleTransition[] = [
      makeTransition(
        orderId,
        req.symbol,
        req.strategyName,
        'READY_FOR_EXECUTION',
        'ORDER_SUBMITTED',
        submittedIso,
        `${req.side} ${req.quantity} ${req.symbol} (${req.orderType}) submitted to Paper Engine (latency ${latencyMs}ms).`
      ),
    ];

    const referencePx =
      sim.enableGapSimulation && input.gappedMarketPrice && input.gappedMarketPrice > 0
        ? input.gappedMarketPrice
        : req.marketPrice;

    const { bid, ask, halfSpread } = this.computeBidAsk(referencePx, sim.bidAskSpreadBps);
    const quoteFillSidePx = req.side === 'BUY' ? ask : bid;
    const gapPerUnit = Number(Math.abs(referencePx - input.signalPrice).toFixed(2));

    // Validate basic order sanity & adverse gap past SL before fill
    const isBuy = req.side === 'BUY';
    const gappedPastSl = isBuy ? quoteFillSidePx <= req.stopLoss : quoteFillSidePx >= req.stopLoss;

    if (req.quantity <= 0 || referencePx <= 0 || gappedPastSl) {
      const rejReason = gappedPastSl
        ? `Order rejected: market price ₹${quoteFillSidePx.toFixed(2)} gapped past Stop-Loss ₹${req.stopLoss.toFixed(2)}.`
        : 'Order rejected: invalid quantity or reference market price.';

      transitions.push(
        makeTransition(
          orderId,
          req.symbol,
          req.strategyName,
          'ORDER_SUBMITTED',
          'REJECTED',
          ackIso,
          rejReason
        )
      );

      const rejectedOrder: PaperOrder = {
        id: orderId,
        clientOrderId,
        symbol: req.symbol,
        side: req.side,
        orderType: req.orderType,
        product: req.product,
        quantity: req.quantity,
        requestedPrice: roundToTick(referencePx),
        limitPrice: req.limitPrice,
        triggerPrice: req.triggerPrice,
        filledQuantity: 0,
        remainingQuantity: req.quantity,
        slippageApplied: 0,
        spreadApplied: halfSpread,
        gapApplied: gapPerUnit,
        latencyMs,
        stopLoss: req.stopLoss,
        target1: req.target1,
        target2: req.target2,
        target3: req.target3,
        trailingSlEnabled: req.trailingSlEnabled,
        strategyName: req.strategyName,
        strategyId: req.strategyId,
        signalId: req.signalId,
        timeframe: req.timeframe,
        source: req.source,
        status: 'REJECTED',
        lifecycleState: 'REJECTED',
        rejectionReason: rejReason,
        createdAt: submittedIso,
        updatedAt: ackIso,
      };

      return {
        order: rejectedOrder,
        position: null,
        report: {
          status: 'REJECTED',
          signalPrice: input.signalPrice,
          effectiveBid: bid,
          effectiveAsk: ask,
          spreadCostPerUnit: halfSpread,
          slippagePerUnit: 0,
          gapPerUnit,
          latencyMs,
          fillPrice: null,
          filledQty: 0,
          remainingQty: req.quantity,
          estimatedCharges: 0,
          rejectionReason: rejReason,
          transitions,
        },
      };
    }

    // Apply adverse slippage on top of Bid/Ask execution price
    const slipped = applyRealisticSlippage(quoteFillSidePx, req.side, sim.slippageBps);
    const executionPrice = slipped.fillPrice;
    const estCharges = calculateIndianEquityCharges(
      executionPrice,
      executionPrice,
      req.quantity,
      isBuy ? 'LONG' : 'SHORT',
      req.product
    ).totalCharges;

    // Insufficient funds check (includes realistic spread + slippage + charges)
    const totalFundsRequired = Number((executionPrice * req.quantity + estCharges).toFixed(2));
    if (totalFundsRequired > input.availableCapitalRs + 0.01) {
      const rejReason = `Insufficient funds at fill price ₹${executionPrice.toFixed(2)} (need ₹${totalFundsRequired.toLocaleString(
        'en-IN'
      )} incl. ₹${estCharges.toFixed(0)} charges, available ₹${input.availableCapitalRs.toLocaleString('en-IN')}).`;

      transitions.push(
        makeTransition(
          orderId,
          req.symbol,
          req.strategyName,
          'ORDER_SUBMITTED',
          'REJECTED',
          ackIso,
          rejReason
        )
      );

      const rejectedOrder: PaperOrder = {
        id: orderId,
        clientOrderId,
        symbol: req.symbol,
        side: req.side,
        orderType: req.orderType,
        product: req.product,
        quantity: req.quantity,
        requestedPrice: roundToTick(referencePx),
        limitPrice: req.limitPrice,
        triggerPrice: req.triggerPrice,
        filledQuantity: 0,
        remainingQuantity: req.quantity,
        slippageApplied: slipped.slippageAmount,
        spreadApplied: halfSpread,
        gapApplied: gapPerUnit,
        latencyMs,
        stopLoss: req.stopLoss,
        target1: req.target1,
        target2: req.target2,
        target3: req.target3,
        trailingSlEnabled: req.trailingSlEnabled,
        strategyName: req.strategyName,
        strategyId: req.strategyId,
        signalId: req.signalId,
        timeframe: req.timeframe,
        source: req.source,
        status: 'REJECTED',
        lifecycleState: 'REJECTED',
        rejectionReason: rejReason,
        createdAt: submittedIso,
        updatedAt: ackIso,
      };

      return {
        order: rejectedOrder,
        position: null,
        report: {
          status: 'REJECTED',
          signalPrice: input.signalPrice,
          effectiveBid: bid,
          effectiveAsk: ask,
          spreadCostPerUnit: halfSpread,
          slippagePerUnit: slipped.slippageAmount,
          gapPerUnit,
          latencyMs,
          fillPrice: null,
          filledQty: 0,
          remainingQty: req.quantity,
          estimatedCharges: estCharges,
          rejectionReason: rejReason,
          transitions,
        },
      };
    }

    // Handle LIMIT order that has not crossed yet -> remains PENDING
    if (req.orderType === 'LIMIT' && req.limitPrice) {
      const canFillLimit = isBuy ? ask <= req.limitPrice : bid >= req.limitPrice;
      if (!canFillLimit) {
        const pendingOrder: PaperOrder = {
          id: orderId,
          clientOrderId,
          symbol: req.symbol,
          side: req.side,
          orderType: req.orderType,
          product: req.product,
          quantity: req.quantity,
          requestedPrice: roundToTick(req.limitPrice),
          limitPrice: req.limitPrice,
          filledQuantity: 0,
          remainingQuantity: req.quantity,
          slippageApplied: 0,
          spreadApplied: halfSpread,
          gapApplied: gapPerUnit,
          latencyMs,
          stopLoss: req.stopLoss,
          target1: req.target1,
          target2: req.target2,
          target3: req.target3,
          trailingSlEnabled: req.trailingSlEnabled,
          strategyName: req.strategyName,
          strategyId: req.strategyId,
          signalId: req.signalId,
          timeframe: req.timeframe,
          source: req.source,
          status: 'PENDING',
          lifecycleState: 'ORDER_SUBMITTED',
          createdAt: submittedIso,
          updatedAt: ackIso,
          note: `Awaiting limit price ₹${req.limitPrice.toFixed(2)} (current ${isBuy ? 'Ask' : 'Bid'} ₹${quoteFillSidePx.toFixed(2)}).`,
        };

        return {
          order: pendingOrder,
          position: null,
          report: {
            status: 'PENDING',
            signalPrice: input.signalPrice,
            effectiveBid: bid,
            effectiveAsk: ask,
            spreadCostPerUnit: halfSpread,
            slippagePerUnit: 0,
            gapPerUnit,
            latencyMs,
            fillPrice: null,
            filledQty: 0,
            remainingQty: req.quantity,
            estimatedCharges: estCharges,
            transitions,
          },
        };
      }
    }

    // Determine Full Fill vs. Realistic Partial Fill
    const shouldPartialFill =
      sim.enablePartialFills &&
      req.quantity > Math.max(10, sim.partialFillLiquidityThresholdQty);
    const filledQty = shouldPartialFill
      ? Math.max(1, Math.floor((req.quantity * Math.max(20, Math.min(90, sim.partialFillRatioPct))) / 100))
      : req.quantity;
    const remainingQty = req.quantity - filledQty;
    const isPartial = remainingQty > 0;

    if (isPartial) {
      transitions.push(
        makeTransition(
          orderId,
          req.symbol,
          req.strategyName,
          'ORDER_SUBMITTED',
          'PARTIALLY_FILLED',
          ackIso,
          `Partially filled ${filledQty}/${req.quantity} @ ₹${executionPrice.toFixed(2)} (Spread ₹${halfSpread.toFixed(2)} + Slip ₹${slipped.slippageAmount.toFixed(2)}). ${remainingQty} qty pending.`
        )
      );
    } else {
      transitions.push(
        makeTransition(
          orderId,
          req.symbol,
          req.strategyName,
          'ORDER_SUBMITTED',
          'FILLED',
          ackIso,
          `Filled ${filledQty} qty @ ₹${executionPrice.toFixed(2)} (Signal ₹${input.signalPrice.toFixed(2)} · Spread ₹${halfSpread.toFixed(2)} · Slip ₹${slipped.slippageAmount.toFixed(2)} · Latency ${latencyMs}ms).`
        )
      );
    }

    const posId = `ppos-${ackMs}-${Math.random().toString(36).slice(2, 6)}`;
    transitions.push(
      makeTransition(
        posId,
        req.symbol,
        req.strategyName,
        isPartial ? 'PARTIALLY_FILLED' : 'FILLED',
        'POSITION_ACTIVE',
        ackIso,
        `Position active (${filledQty} qty @ ₹${executionPrice.toFixed(2)}). Managed under WAIT policy.`
      )
    );

    const order: PaperOrder = {
      id: orderId,
      clientOrderId,
      symbol: req.symbol,
      side: req.side,
      orderType: req.orderType,
      product: req.product,
      quantity: req.quantity,
      requestedPrice: roundToTick(referencePx),
      limitPrice: req.limitPrice,
      triggerPrice: req.triggerPrice,
      filledPrice: executionPrice,
      filledQuantity: filledQty,
      remainingQuantity: remainingQty,
      slippageApplied: slipped.slippageAmount,
      spreadApplied: halfSpread,
      gapApplied: gapPerUnit,
      latencyMs,
      stopLoss: req.stopLoss,
      target1: req.target1,
      target2: req.target2,
      target3: req.target3,
      trailingSlEnabled: req.trailingSlEnabled,
      strategyName: req.strategyName,
      strategyId: req.strategyId,
      signalId: req.signalId,
      timeframe: req.timeframe,
      source: req.source,
      status: isPartial ? 'PARTIALLY_FILLED' : 'FILLED',
      lifecycleState: isPartial ? 'PARTIALLY_FILLED' : 'FILLED',
      createdAt: submittedIso,
      updatedAt: ackIso,
      filledAt: ackIso,
      note: isPartial
        ? `Partial fill ${filledQty}/${req.quantity}; remainder ${remainingQty} awaiting liquidity.`
        : `Spread ₹${halfSpread.toFixed(2)}, Slippage ₹${slipped.slippageAmount.toFixed(2)}, Latency ${latencyMs}ms.`,
    };

    const position: PaperPosition = {
      id: posId,
      symbol: req.symbol,
      direction: isBuy ? 'LONG' : 'SHORT',
      product: req.product,
      initialQuantity: filledQty,
      openQuantity: filledQty,
      averageEntry: executionPrice,
      lastPrice: roundToTick(referencePx),
      stopLoss: req.stopLoss,
      originalStopLoss: req.stopLoss,
      target1: req.target1,
      target2: req.target2,
      target3: req.target3,
      tp1Hit: false,
      tp2Hit: false,
      tp3Hit: false,
      trailingSlEnabled: req.trailingSlEnabled,
      strategyName: req.strategyName,
      strategyId: req.strategyId,
      signalId: req.signalId,
      timeframe: req.timeframe,
      source: req.source,
      status: 'OPEN',
      lifecycleState: 'POSITION_ACTIVE',
      entrySpread: halfSpread,
      entryLatencyMs: latencyMs,
      realizedPnlNet: 0,
      unrealizedPnl: Number(((isBuy ? referencePx - executionPrice : executionPrice - referencePx) * filledQty).toFixed(2)),
      unrealizedPnlPct: Number(
        (((isBuy ? referencePx - executionPrice : executionPrice - referencePx) / Math.max(executionPrice, 0.05)) * 100).toFixed(2)
      ),
      chargesTotal: 0,
      openedAt: ackIso,
      updatedAt: ackIso,
      notes: req.notes,
    };

    return {
      order,
      position,
      report: {
        status: isPartial ? 'PARTIALLY_FILLED' : 'FILLED',
        signalPrice: input.signalPrice,
        effectiveBid: bid,
        effectiveAsk: ask,
        spreadCostPerUnit: halfSpread,
        slippagePerUnit: slipped.slippageAmount,
        gapPerUnit,
        latencyMs,
        fillPrice: executionPrice,
        filledQty,
        remainingQty,
        estimatedCharges: estCharges,
        transitions,
      },
    };
  }

  /**
   * Evaluates strategy invalidation on latest completed candle (VWAP + EMA 13 + Supertrend reversal).
   */
  public detectStrategyInvalidation(
    position: PaperPosition,
    candles?: NormalizedCandle[]
  ): { invalidated: boolean; basis: string | null } {
    if (!candles || candles.length < 22) {
      return { invalidated: false, basis: null };
    }
    const last = candles[candles.length - 1];
    const vwapPts = calculateVWAP(candles).points;
    const ema13Pts = calculateEMA(candles, 13);
    const stPts = calculateSupertrend(candles, 10, 3);

    const lastVwap = vwapPts[vwapPts.length - 1]?.value;
    const lastEma13 = ema13Pts[ema13Pts.length - 1]?.value;
    const lastSt = stPts[stPts.length - 1]?.direction;

    if (lastVwap === undefined || lastEma13 === undefined || lastSt === undefined) {
      return { invalidated: false, basis: null };
    }

    if (position.direction === 'LONG') {
      if (last.close < lastVwap && last.close < lastEma13 && lastSt === -1) {
        return {
          invalidated: true,
          basis: `Close ₹${last.close.toFixed(2)} broke below VWAP (₹${lastVwap.toFixed(2)}), EMA13 (₹${lastEma13.toFixed(2)}) & Supertrend flipped BEARISH.`,
        };
      }
    } else {
      if (last.close > lastVwap && last.close > lastEma13 && lastSt === 1) {
        return {
          invalidated: true,
          basis: `Close ₹${last.close.toFixed(2)} broke above VWAP (₹${lastVwap.toFixed(2)}), EMA13 (₹${lastEma13.toFixed(2)}) & Supertrend flipped BULLISH.`,
        };
      }
    }

    return { invalidated: false, basis: null };
  }

  /**
   * Full Automated Position Management Loop:
   * 1. Completes remaining fills on PARTIALLY_FILLED orders when price/liquidity permits.
   * 2. Enforces Session-End Exit (e.g. 15:15 IST) for INTRADAY positions.
   * 3. Enforces Automatic Stop-Loss (with realistic price-gap fills + bid/ask spread + slippage).
   * 4. Enforces Strategy Invalidation Exit where enabled.
   * 5. Enforces Target 1, Target 2, Target 3 partial booking splits & Trailing Stop-Loss.
   */
  public manageAutomatedPositions(input: ManagePositionsInput): ManagePositionsOutput {
    const sim = input.simConfig || DEFAULT_PAPER_SIMULATION_CONFIG;
    const now = input.now || new Date();
    const nowIso = now.toISOString();

    const nextOrders = [...input.orders];
    const nextPositions = [...input.positions];
    const newJournalEntries: TradeJournalEntry[] = [];
    const transitions: TradeLifecycleTransition[] = [];
    const eventsSummary: string[] = [];

    let changed = false;
    let anyPositionFullyClosed = false;

    const splitSum = Math.max(1, sim.tp1BookPct + sim.tp2BookPct + sim.tp3BookPct);
    const w1 = sim.tp1BookPct / splitSum;
    const w2 = sim.tp2BookPct / splitSum;

    // 1. Complete PARTIALLY_FILLED orders on subsequent tick
    for (let i = 0; i < nextOrders.length; i += 1) {
      const ord = nextOrders[i];
      if (ord.status !== 'PARTIALLY_FILLED' || !ord.remainingQuantity || ord.remainingQuantity <= 0) continue;
      const ltp = input.latestPrices[ord.symbol];
      if (!ltp || ltp <= 0) continue;

      const { bid, ask } = this.computeBidAsk(ltp, sim.bidAskSpreadBps);
      const fillBase = ord.side === 'BUY' ? ask : bid;
      const slipped = applyRealisticSlippage(fillBase, ord.side, sim.slippageBps);

      const posIdx = nextPositions.findIndex(
        (p) =>
          (p.status === 'OPEN' || p.status === 'PARTIAL_EXIT') &&
          p.symbol === ord.symbol &&
          p.signalId === ord.signalId
      );

      if (posIdx >= 0) {
        const pos = nextPositions[posIdx];
        const addQty = ord.remainingQuantity;
        const newTotalQty = pos.openQuantity + addQty;
        const weightedAvg = Number(
          ((pos.averageEntry * pos.openQuantity + slipped.fillPrice * addQty) / newTotalQty).toFixed(2)
        );
        nextPositions[posIdx] = {
          ...pos,
          initialQuantity: pos.initialQuantity + addQty,
          openQuantity: newTotalQty,
          averageEntry: weightedAvg,
          updatedAt: nowIso,
        };
      }

      nextOrders[i] = {
        ...ord,
        status: 'FILLED',
        lifecycleState: 'FILLED',
        filledQuantity: ord.quantity,
        remainingQuantity: 0,
        updatedAt: nowIso,
        filledAt: nowIso,
        note: `Remainder ${ord.remainingQuantity} qty filled @ ₹${slipped.fillPrice.toFixed(2)}.`,
      };

      transitions.push(
        makeTransition(
          ord.id,
          ord.symbol,
          ord.strategyName,
          'PARTIALLY_FILLED',
          'FILLED',
          nowIso,
          `Remaining ${ord.remainingQuantity} qty completed @ ₹${slipped.fillPrice.toFixed(2)}.`
        )
      );
      eventsSummary.push(`Completed partial fill for ${ord.symbol} (+${ord.remainingQuantity} qty).`);
      changed = true;
    }

    // Check Session-End Exit condition (e.g. >= 15:15 IST)
    const sessionEndMin = parseHhMm(sim.sessionEndExitIst, 15 * 60 + 15);
    const curIstMin = getIstCurrentMinutes(now);
    const sessionEndTriggered =
      Boolean(input.forceSessionEndExit) ||
      (sim.enableSessionEndExit && !input.isDemoMode && curIstMin >= sessionEndMin);

    // 2. Manage all active open / partially-exited positions
    for (let i = 0; i < nextPositions.length; i += 1) {
      let pos = nextPositions[i];
      if (pos.status !== 'OPEN' && pos.status !== 'PARTIAL_EXIT') continue;

      const ltp = input.latestPrices[pos.symbol] ?? pos.lastPrice;
      if (!ltp || ltp <= 0) continue;

      const isLong = pos.direction === 'LONG';
      const exitSide: OrderSide = isLong ? 'SELL' : 'BUY';
      const { bid, ask } = this.computeBidAsk(ltp, sim.bidAskSpreadBps);
      const realisticMarketExitPx = exitSide === 'SELL' ? bid : ask;

      // Update live MTM
      const liveUnrealized = Number(((isLong ? ltp - pos.averageEntry : pos.averageEntry - ltp) * pos.openQuantity).toFixed(2));
      const liveUnrealizedPct = Number(
        (((isLong ? ltp - pos.averageEntry : pos.averageEntry - ltp) / Math.max(pos.averageEntry, 0.05)) * 100).toFixed(2)
      );
      if (ltp !== pos.lastPrice || liveUnrealized !== pos.unrealizedPnl) {
        pos = {
          ...pos,
          lastPrice: roundToTick(ltp),
          unrealizedPnl: liveUnrealized,
          unrealizedPnlPct: liveUnrealizedPct,
          updatedAt: nowIso,
        };
        nextPositions[i] = pos;
        changed = true;
      }

      const performFullExit = (rawPx: number, reason: ExitReason, note: string) => {
        transitions.push(
          makeTransition(pos.id, pos.symbol, pos.strategyName, 'POSITION_ACTIVE', 'EXIT_PENDING', nowIso, note)
        );
        const res = executePositionExit(pos, pos.openQuantity, rawPx, reason, sim.slippageBps, note);
        nextPositions[i] = {
          ...res.updatedPosition,
          lifecycleState: 'CLOSED',
          invalidationBasis: reason === 'STRATEGY_INVALIDATION' ? note : pos.invalidationBasis,
        };
        newJournalEntries.push(res.journalEntry);
        transitions.push(
          makeTransition(
            pos.id,
            pos.symbol,
            pos.strategyName,
            'EXIT_PENDING',
            'CLOSED',
            nowIso,
            `Closed (${reason}) @ ₹${res.journalEntry.exitPrice.toFixed(2)} · Net ${res.journalEntry.netPnl >= 0 ? '+' : ''}₹${res.journalEntry.netPnl.toFixed(2)}.`
          )
        );
        eventsSummary.push(`${pos.symbol} closed (${reason}): Net ₹${res.journalEntry.netPnl.toFixed(2)}.`);
        changed = true;
        anyPositionFullyClosed = true;
      };

      // A. Session-End Auto Square-Off (Intraday MIS)
      if (sessionEndTriggered && pos.product === 'INTRADAY') {
        performFullExit(
          realisticMarketExitPx,
          'SESSION_END_EXIT',
          `Session-end intraday square-off triggered (${sim.sessionEndExitIst} IST).`
        );
        continue;
      }

      // B. Automatic Stop-Loss / Trailing SL (Gap-aware: if price gapped past SL, fill at realisticMarketExitPx, NOT optimistic SL!)
      const slHit = isLong ? ltp <= pos.stopLoss : ltp >= pos.stopLoss;
      if (slHit) {
        const isTrailing = pos.stopLoss !== pos.originalStopLoss;
        const gappedBeyondSl = sim.enableGapSimulation
          ? isLong
            ? realisticMarketExitPx < pos.stopLoss
            : realisticMarketExitPx > pos.stopLoss
          : false;
        const exitRefPx = gappedBeyondSl ? realisticMarketExitPx : pos.stopLoss;
        const note = gappedBeyondSl
          ? `Price gap past ${isTrailing ? 'Trailing SL' : 'Stop-Loss'} ₹${pos.stopLoss.toFixed(2)}; filled realistically at gapped market ₹${exitRefPx.toFixed(2)}.`
          : `Automatic ${isTrailing ? 'Trailing SL' : 'Stop-Loss'} hit at ₹${pos.stopLoss.toFixed(2)}.`;
        performFullExit(exitRefPx, isTrailing ? 'TRAILING_SL' : 'STOP_LOSS', note);
        continue;
      }

      // C. Strategy Invalidation Exit (when enabled & candle structure breaks)
      if (sim.enableStrategyInvalidationExit && input.candlesBySymbol?.[pos.symbol]) {
        const inv = this.detectStrategyInvalidation(pos, input.candlesBySymbol[pos.symbol]);
        if (inv.invalidated && inv.basis) {
          performFullExit(realisticMarketExitPx, 'STRATEGY_INVALIDATION', `Strategy invalidation: ${inv.basis}`);
          continue;
        }
      }

      // D. Target 3 Full Exit
      const t3Hit = isLong ? ltp >= pos.target3 : ltp <= pos.target3;
      if (t3Hit) {
        performFullExit(pos.target3, 'TARGET_3', `Target 3 (₹${pos.target3.toFixed(2)}) achieved.`);
        continue;
      }

      // E. Target 2 Partial Exit + Trail SL to T1
      const t2Hit = !pos.tp2Hit && (isLong ? ltp >= pos.target2 : ltp <= pos.target2);
      if (t2Hit) {
        const qtyToBook = Math.min(pos.openQuantity, Math.max(1, Math.round(pos.initialQuantity * w2)));
        const res = executePositionExit(
          pos,
          qtyToBook,
          pos.target2,
          'TARGET_2',
          sim.slippageBps,
          `Target 2 partial booking (${Math.round(w2 * 100)}%).`
        );
        const updatedPos: PaperPosition = {
          ...res.updatedPosition,
          tp1Hit: true,
          tp2Hit: true,
          stopLoss:
            pos.trailingSlEnabled && sim.trailSlAfterT1 && res.updatedPosition.openQuantity > 0
              ? pos.target1
              : res.updatedPosition.stopLoss,
          lifecycleState: res.updatedPosition.openQuantity === 0 ? 'CLOSED' : 'POSITION_ACTIVE',
        };
        nextPositions[i] = updatedPos;
        newJournalEntries.push(res.journalEntry);
        if (updatedPos.openQuantity === 0) {
          anyPositionFullyClosed = true;
          transitions.push(
            makeTransition(pos.id, pos.symbol, pos.strategyName, 'POSITION_ACTIVE', 'CLOSED', nowIso, 'Position fully booked at Target 2.')
          );
        } else {
          eventsSummary.push(`${pos.symbol} booked ${qtyToBook} qty at T2; SL trailed to T1 ₹${pos.target1.toFixed(2)}.`);
        }
        changed = true;
        continue;
      }

      // F. Target 1 Partial Exit + Trail SL to Breakeven
      const t1Hit = !pos.tp1Hit && (isLong ? ltp >= pos.target1 : ltp <= pos.target1);
      if (t1Hit) {
        const qtyToBook = Math.min(pos.openQuantity, Math.max(1, Math.round(pos.initialQuantity * w1)));
        const res = executePositionExit(
          pos,
          qtyToBook,
          pos.target1,
          'TARGET_1',
          sim.slippageBps,
          `Target 1 partial booking (${Math.round(w1 * 100)}%).`
        );
        const updatedPos: PaperPosition = {
          ...res.updatedPosition,
          tp1Hit: true,
          stopLoss:
            pos.trailingSlEnabled && sim.trailSlAfterT1 && res.updatedPosition.openQuantity > 0
              ? pos.averageEntry
              : res.updatedPosition.stopLoss,
          lifecycleState: res.updatedPosition.openQuantity === 0 ? 'CLOSED' : 'POSITION_ACTIVE',
        };
        nextPositions[i] = updatedPos;
        newJournalEntries.push(res.journalEntry);
        if (updatedPos.openQuantity === 0) {
          anyPositionFullyClosed = true;
          transitions.push(
            makeTransition(pos.id, pos.symbol, pos.strategyName, 'POSITION_ACTIVE', 'CLOSED', nowIso, 'Position fully booked at Target 1.')
          );
        } else {
          eventsSummary.push(`${pos.symbol} booked ${qtyToBook} qty at T1; SL trailed to breakeven ₹${pos.averageEntry.toFixed(2)}.`);
        }
        changed = true;
      }
    }

    return {
      changed,
      anyPositionFullyClosed,
      nextPositions,
      nextOrders,
      newJournalEntries,
      transitions,
      eventsSummary,
    };
  }

  /**
   * Cancels a PENDING or PARTIALLY_FILLED remainder order cleanly.
   * Cancelled unfilled orders NEVER count toward completed daily entries.
   */
  public cancelOrder(
    order: PaperOrder,
    reason = 'Cancelled by user in Auto Paper Terminal.'
  ): { updatedOrder: PaperOrder; transition: TradeLifecycleTransition } {
    const nowIso = new Date().toISOString();
    const prevState: AutoTradeLifecycleState =
      order.status === 'PARTIALLY_FILLED' ? 'PARTIALLY_FILLED' : 'ORDER_SUBMITTED';
    const updatedOrder: PaperOrder = {
      ...order,
      status: 'CANCELLED',
      lifecycleState: 'REJECTED',
      remainingQuantity: 0,
      updatedAt: nowIso,
      note: reason,
    };
    const transition = makeTransition(
      order.id,
      order.symbol,
      order.strategyName,
      prevState,
      'REJECTED',
      nowIso,
      `Order cancelled: ${reason}`
    );
    return { updatedOrder, transition };
  }
}

export const automatedPaperExecutionEngine = new AutomatedPaperExecutionEngine();
