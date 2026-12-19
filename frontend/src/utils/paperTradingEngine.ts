import { NSE_STOCK_MAP } from '../config/nseUniverse';
import { getIndianMarketSession } from '../config/marketHours';
import { TradingSignal } from '../types/signals';
import {
  AutoPaperStrategyRule,
  ChargesBreakdown,
  ExitReason,
  OrderSide,
  PaperOrder,
  PaperOrderRequest,
  PaperPosition,
  ProductType,
  RiskGuardState,
  RiskLimitsConfig,
  RiskValidationResult,
  TradeJournalEntry,
} from '../types/trading';
import { NSE_EQUITY_TICK_SIZE, roundToTick } from './signalEngine';

export function getIstDateKey(isoOrDate: string | Date = new Date()): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return getIndianMarketSession(d).istDateFormatted; // DD-MM-YYYY
}

/**
 * Applies realistic market slippage (adverse fill direction) rounded to ₹0.05 NSE tick.
 */
export function applyRealisticSlippage(
  referencePrice: number,
  side: OrderSide,
  slippageBps: number
): { fillPrice: number; slippageAmount: number } {
  const bps = Math.max(0, Math.min(100, slippageBps));
  const rawShift = referencePrice * (bps / 10000);
  const adjusted = side === 'BUY' ? referencePrice + rawShift : Math.max(NSE_EQUITY_TICK_SIZE, referencePrice - rawShift);
  const fillPrice = roundToTick(adjusted, NSE_EQUITY_TICK_SIZE);
  const slippageAmount = Number(Math.abs(fillPrice - referencePrice).toFixed(2));
  return { fillPrice, slippageAmount };
}

/**
 * Realistic Indian NSE Equity statutory & discount-broker charges calculator
 * (Brokerage capped at ₹20/leg, STT, NSE exchange txn, SEBI fee, Stamp duty, 18% GST).
 */
export function calculateIndianEquityCharges(
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  direction: 'LONG' | 'SHORT',
  product: ProductType
): ChargesBreakdown {
  const buyPrice = direction === 'LONG' ? entryPrice : exitPrice;
  const sellPrice = direction === 'LONG' ? exitPrice : entryPrice;

  const buyTurnover = Math.max(0, buyPrice * quantity);
  const sellTurnover = Math.max(0, sellPrice * quantity);
  const totalTurnover = buyTurnover + sellTurnover;

  if (totalTurnover <= 0 || quantity <= 0) {
    return {
      brokerage: 0,
      stt: 0,
      exchangeTxn: 0,
      sebiCharges: 0,
      stampDuty: 0,
      gst: 0,
      totalCharges: 0,
    };
  }

  let brokerage = 0;
  let stt = 0;
  let stampDuty = 0;

  if (product === 'INTRADAY') {
    const buyBrok = Math.min(20, buyTurnover * 0.0003);
    const sellBrok = Math.min(20, sellTurnover * 0.0003);
    brokerage = buyBrok + sellBrok;
    stt = sellTurnover * 0.00025;      // 0.025% sell-side STT on equity intraday
    stampDuty = buyTurnover * 0.00003; // 0.003% buy-side stamp duty
  } else {
    brokerage = 0;                     // Zero delivery brokerage (discount broker standard)
    stt = totalTurnover * 0.001;       // 0.1% both sides delivery STT
    stampDuty = buyTurnover * 0.00015; // 0.015% buy-side delivery stamp duty
  }

  const exchangeTxn = totalTurnover * 0.0000297; // NSE equity cash txn charge (~0.00297%)
  const sebiCharges = totalTurnover * 0.000001;  // ₹10 per Crore
  const gst = (brokerage + exchangeTxn + sebiCharges) * 0.18;

  const r2 = (v: number) => Number(v.toFixed(2));
  const totalCharges = r2(brokerage + stt + exchangeTxn + sebiCharges + stampDuty + gst);

  return {
    brokerage: r2(brokerage),
    stt: r2(stt),
    exchangeTxn: r2(exchangeTxn),
    sebiCharges: r2(sebiCharges),
    stampDuty: r2(stampDuty),
    gst: r2(gst),
    totalCharges,
  };
}

export function calculateGrossPnl(
  direction: 'LONG' | 'SHORT',
  entryPrice: number,
  exitPrice: number,
  quantity: number
): number {
  const diff = direction === 'LONG' ? exitPrice - entryPrice : entryPrice - exitPrice;
  return Number((diff * quantity).toFixed(2));
}

export function computeTodayStats(
  positions: PaperPosition[],
  journal: TradeJournalEntry[],
  orders: PaperOrder[],
  now: Date = new Date()
) {
  const todayIst = getIstDateKey(now);

  const todayJournal = journal.filter((j) => getIstDateKey(j.exitTime) === todayIst);
  const realizedTodayNet = Number(todayJournal.reduce((acc, j) => acc + j.netPnl, 0).toFixed(2));

  const openPositions = positions.filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT');
  const unrealizedTotal = Number(openPositions.reduce((acc, p) => acc + p.unrealizedPnl, 0).toFixed(2));
  const netDailyPnl = Number((realizedTodayNet + unrealizedTotal).toFixed(2));

  const filledOrdersToday = orders.filter(
    (o) => o.status === 'FILLED' && getIstDateKey(o.filledAt || o.createdAt) === todayIst
  );

  const allRealizedNet = Number(journal.reduce((acc, j) => acc + j.netPnl, 0).toFixed(2));
  const deployedCapital = Number(
    openPositions.reduce((acc, p) => acc + p.averageEntry * p.openQuantity, 0).toFixed(2)
  );

  return {
    todayIst,
    realizedTodayNet,
    unrealizedTotal,
    netDailyPnl,
    tradesCountToday: filledOrdersToday.length,
    openPositionCount: openPositions.length,
    allRealizedNet,
    deployedCapital,
  };
}

/**
 * Pure risk & pre-order validator for Paper Trading.
 * Enforces kill switch, daily loss/profit locks, max trades, max open positions,
 * max qty, risk per trade, valid stop-loss orientation, and duplicate protection.
 */
export function validatePaperOrderRisk(
  req: PaperOrderRequest,
  positions: PaperPosition[],
  orders: PaperOrder[],
  journal: TradeJournalEntry[],
  limits: RiskLimitsConfig,
  guard: RiskGuardState,
  now: Date = new Date()
): RiskValidationResult {
  const reasons: string[] = [];
  let shouldAutoLock = false;
  let autoLockReason: string | null = null;

  const stats = computeTodayStats(positions, journal, orders, now);
  const effectiveEntry =
    req.orderType === 'LIMIT' && req.limitPrice
      ? req.limitPrice
      : req.orderType === 'SL' && req.limitPrice
      ? req.limitPrice
      : req.orderType === 'SL_M' && req.triggerPrice
      ? req.triggerPrice
      : req.marketPrice;

  const estimatedRiskRs = Number((Math.abs(effectiveEntry - req.stopLoss) * req.quantity).toFixed(2));

  // 1. Emergency Kill Switch
  if (guard.killSwitchActive) {
    reasons.push('Emergency Kill Switch is active. Reset Kill Switch in Risk Management before placing new orders.');
  }

  // 2. Daily Lock (unless explicit manual override is active for today)
  const lockAppliesToday = guard.dailyLocked && (!guard.lockedDateIst || guard.lockedDateIst === stats.todayIst);
  if (lockAppliesToday && !guard.manualOverrideActive) {
    reasons.push(`Daily trading lock active (${guard.lockReason || 'limit reached'}).`);
  }

  // 3. Daily Loss Limit check
  if (stats.netDailyPnl <= -Math.abs(limits.maxDailyLoss) && !guard.manualOverrideActive) {
    const msg = `Max daily loss limit (₹${limits.maxDailyLoss.toLocaleString('en-IN')}) reached (Today Net: ₹${stats.netDailyPnl.toLocaleString('en-IN')}).`;
    reasons.push(msg);
    shouldAutoLock = true;
    autoLockReason = msg;
  }

  // 4. Daily Profit Target Lock check
  if (limits.maxDailyProfit > 0 && stats.netDailyPnl >= limits.maxDailyProfit && !guard.manualOverrideActive) {
    const msg = `Max daily profit target (₹${limits.maxDailyProfit.toLocaleString('en-IN')}) reached. Protecting profits.`;
    reasons.push(msg);
    shouldAutoLock = true;
    autoLockReason = msg;
  }

  // 5. Max Trades Per Day
  if (stats.tradesCountToday >= limits.maxTradesPerDay && !guard.manualOverrideActive) {
    const msg = `Max trades per day (${limits.maxTradesPerDay}) reached.`;
    reasons.push(msg);
    shouldAutoLock = true;
    autoLockReason = msg;
  }

  // 6. Max Open Positions
  if (stats.openPositionCount >= limits.maxOpenPositions) {
    reasons.push(`Max open positions (${limits.maxOpenPositions}) already active.`);
  }

  // 7. Quantity & Max Quantity
  if (!Number.isInteger(req.quantity) || req.quantity <= 0) {
    reasons.push('Quantity must be a positive whole number.');
  } else if (req.quantity > limits.maxQuantityPerOrder) {
    reasons.push(`Quantity (${req.quantity}) exceeds maximum allowed per order (${limits.maxQuantityPerOrder}).`);
  }

  // 8. Price & Stop-Loss Orientation Validation
  if (!Number.isFinite(effectiveEntry) || effectiveEntry <= 0) {
    reasons.push('Valid market/limit/trigger entry price is required.');
  }
  if (!Number.isFinite(req.stopLoss) || req.stopLoss <= 0) {
    reasons.push('Mandatory stop-loss price is required.');
  } else if (req.side === 'BUY' && req.stopLoss >= effectiveEntry) {
    reasons.push(`Invalid BUY stop-loss: SL (₹${req.stopLoss}) must be below entry (₹${effectiveEntry}).`);
  } else if (req.side === 'SELL' && req.stopLoss <= effectiveEntry) {
    reasons.push(`Invalid SELL stop-loss: SL (₹${req.stopLoss}) must be above entry (₹${effectiveEntry}).`);
  }

  // 9. Target Orientation Validation
  if (req.side === 'BUY' && req.target1 <= effectiveEntry) {
    reasons.push('BUY Target 1 must be above entry price.');
  }
  if (req.side === 'SELL' && req.target1 >= effectiveEntry) {
    reasons.push('SELL Target 1 must be below entry price.');
  }

  // 10. Order-Type Specific Price Validation
  if ((req.orderType === 'LIMIT' || req.orderType === 'SL') && (!req.limitPrice || req.limitPrice <= 0)) {
    reasons.push(`${req.orderType} order requires a valid limit price.`);
  }
  if ((req.orderType === 'SL' || req.orderType === 'SL_M') && (!req.triggerPrice || req.triggerPrice <= 0)) {
    reasons.push(`${req.orderType} order requires a valid trigger price.`);
  }

  // 11. Risk Per Trade Cap
  if (estimatedRiskRs > limits.riskPerTradeRs * 1.02) {
    reasons.push(
      `Estimated trade risk (₹${estimatedRiskRs.toLocaleString('en-IN')}) exceeds max risk per trade (₹${limits.riskPerTradeRs.toLocaleString('en-IN')}).`
    );
  }

  // 12. Available Paper Equity Check
  const paperEquity = limits.paperStartingCapital + stats.allRealizedNet;
  const availableCapital = paperEquity - stats.deployedCapital;
  const requiredNotional = effectiveEntry * req.quantity;
  if (requiredNotional > availableCapital) {
    reasons.push(
      `Insufficient paper capital: need ₹${Math.round(requiredNotional).toLocaleString('en-IN')}, available ₹${Math.round(availableCapital).toLocaleString('en-IN')}.`
    );
  }

  // 13. Duplicate Open Position / Pending Order Guard
  const sym = req.symbol.toUpperCase().trim();
  const hasOpenSameSymbol = positions.some(
    (p) => (p.status === 'OPEN' || p.status === 'PARTIAL_EXIT') && p.symbol === sym
  );
  const hasPendingSameSymbol = orders.some((o) => o.status === 'PENDING' && o.symbol === sym);
  if (hasOpenSameSymbol) {
    reasons.push(`Duplicate position guard: an open position already exists for ${sym}.`);
  }
  if (hasPendingSameSymbol) {
    reasons.push(`Duplicate order guard: a pending order already exists for ${sym}.`);
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    estimatedRiskRs,
    shouldAutoLock,
    autoLockReason,
  };
}

/**
 * Computes risk-compliant quantity: floor(riskPerTradeRs / |entry - sl|),
 * bounded by maxQuantityPerOrder and available paper capital.
 */
export function calculatePaperOrderQuantity(
  entryPrice: number,
  stopLoss: number,
  riskPerTradeRs: number,
  maxQuantityPerOrder: number,
  availableCapital: number
): number {
  const riskPerShare = Math.abs(entryPrice - stopLoss);
  if (riskPerShare <= 0 || entryPrice <= 0 || availableCapital <= 0) return 0;
  const byRisk = Math.floor(riskPerTradeRs / riskPerShare);
  const byCapital = Math.floor(availableCapital / entryPrice);
  return Math.max(0, Math.min(byRisk, byCapital, maxQuantityPerOrder));
}

/**
 * Executes a validated paper order:
 * - MARKET orders fill immediately at market price + realistic adverse slippage.
 * - LIMIT / SL / SL-M orders enter PENDING status unless immediately marketable,
 *   and fill only when market prices touch trigger/limit levels.
 */
export function placeSimulatedPaperOrder(
  req: PaperOrderRequest,
  slippageBps: number
): { order: PaperOrder; position: PaperPosition | null } {
  const nowIso = new Date().toISOString();
  const orderId = `pord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const clientOrderId = `IMW-${req.symbol.slice(0, 6)}-${Date.now().toString(36).toUpperCase()}`;

  const canFillNow =
    req.orderType === 'MARKET' ||
    (req.orderType === 'LIMIT' &&
      req.limitPrice !== undefined &&
      ((req.side === 'BUY' && req.marketPrice <= req.limitPrice) ||
        (req.side === 'SELL' && req.marketPrice >= req.limitPrice)));

  if (!canFillNow) {
    const pendingOrder: PaperOrder = {
      id: orderId,
      clientOrderId,
      symbol: req.symbol.toUpperCase().trim(),
      side: req.side,
      orderType: req.orderType,
      product: req.product,
      quantity: req.quantity,
      requestedPrice: roundToTick(req.limitPrice ?? req.triggerPrice ?? req.marketPrice),
      limitPrice: req.limitPrice ? roundToTick(req.limitPrice) : undefined,
      triggerPrice: req.triggerPrice ? roundToTick(req.triggerPrice) : undefined,
      slippageApplied: 0,
      stopLoss: roundToTick(req.stopLoss),
      target1: roundToTick(req.target1),
      target2: roundToTick(req.target2),
      target3: roundToTick(req.target3),
      trailingSlEnabled: req.trailingSlEnabled,
      strategyName: req.strategyName,
      strategyId: req.strategyId,
      signalId: req.signalId,
      timeframe: req.timeframe,
      source: req.source,
      status: 'PENDING',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return { order: pendingOrder, position: null };
  }

  const refPrice =
    req.orderType === 'LIMIT' && req.limitPrice !== undefined
      ? Math.min(req.limitPrice, req.marketPrice)
      : req.marketPrice;

  const { fillPrice, slippageAmount } =
    req.orderType === 'LIMIT'
      ? { fillPrice: roundToTick(req.limitPrice ?? refPrice), slippageAmount: 0 }
      : applyRealisticSlippage(refPrice, req.side, slippageBps);

  const filledOrder: PaperOrder = {
    id: orderId,
    clientOrderId,
    symbol: req.symbol.toUpperCase().trim(),
    side: req.side,
    orderType: req.orderType,
    product: req.product,
    quantity: req.quantity,
    requestedPrice: roundToTick(req.marketPrice),
    limitPrice: req.limitPrice ? roundToTick(req.limitPrice) : undefined,
    triggerPrice: req.triggerPrice ? roundToTick(req.triggerPrice) : undefined,
    filledPrice: fillPrice,
    slippageApplied: slippageAmount,
    stopLoss: roundToTick(req.stopLoss),
    target1: roundToTick(req.target1),
    target2: roundToTick(req.target2),
    target3: roundToTick(req.target3),
    trailingSlEnabled: req.trailingSlEnabled,
    strategyName: req.strategyName,
    strategyId: req.strategyId,
    signalId: req.signalId,
    timeframe: req.timeframe,
    source: req.source,
    status: 'FILLED',
    createdAt: nowIso,
    updatedAt: nowIso,
    filledAt: nowIso,
  };

  const direction: PaperPosition['direction'] = req.side === 'BUY' ? 'LONG' : 'SHORT';
  const position: PaperPosition = {
    id: `ppos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    symbol: filledOrder.symbol,
    direction,
    product: req.product,
    initialQuantity: req.quantity,
    openQuantity: req.quantity,
    averageEntry: fillPrice,
    lastPrice: roundToTick(req.marketPrice),
    stopLoss: filledOrder.stopLoss,
    originalStopLoss: filledOrder.stopLoss,
    target1: filledOrder.target1,
    target2: filledOrder.target2,
    target3: filledOrder.target3,
    tp1Hit: false,
    tp2Hit: false,
    trailingSlEnabled: req.trailingSlEnabled,
    status: 'OPEN',
    unrealizedPnl: calculateGrossPnl(direction, fillPrice, roundToTick(req.marketPrice), req.quantity),
    unrealizedPnlPct: Number(
      (
        (calculateGrossPnl(direction, fillPrice, roundToTick(req.marketPrice), req.quantity) /
          Math.max(fillPrice * req.quantity, 1)) *
        100
      ).toFixed(2)
    ),
    realizedPnlNet: 0,
    strategyName: req.strategyName,
    strategyId: req.strategyId,
    signalId: req.signalId,
    timeframe: req.timeframe,
    source: req.source,
    openedAt: nowIso,
    updatedAt: nowIso,
  };

  return { order: filledOrder, position };
}

/**
 * Executes a full or partial exit on an open PaperPosition and generates
 * an automatic TradeJournalEntry with realistic NSE charges.
 */
export function executePositionExit(
  position: PaperPosition,
  exitQuantity: number,
  rawExitPrice: number,
  exitReason: ExitReason,
  slippageBps: number,
  notes?: string
): { updatedPosition: PaperPosition; journalEntry: TradeJournalEntry } {
  const nowIso = new Date().toISOString();
  const qty = Math.max(1, Math.min(exitQuantity, position.openQuantity));
  const exitSide: OrderSide = position.direction === 'LONG' ? 'SELL' : 'BUY';

  // Apply slippage on market/SL/kill-switch exits; limit targets fill at target price
  const applySlip =
    exitReason === 'MANUAL_EXIT' ||
    exitReason === 'PARTIAL_EXIT' ||
    exitReason === 'STOP_LOSS' ||
    exitReason === 'TRAILING_SL' ||
    exitReason === 'KILL_SWITCH';

  const exitPrice = applySlip
    ? applyRealisticSlippage(rawExitPrice, exitSide, slippageBps).fillPrice
    : roundToTick(rawExitPrice);

  const grossPnl = calculateGrossPnl(position.direction, position.averageEntry, exitPrice, qty);
  const chargesBreakdown = calculateIndianEquityCharges(
    position.averageEntry,
    exitPrice,
    qty,
    position.direction,
    position.product
  );
  const netPnl = Number((grossPnl - chargesBreakdown.totalCharges).toFixed(2));

  const initRiskPerShare = Math.max(
    NSE_EQUITY_TICK_SIZE,
    Math.abs(position.averageEntry - position.originalStopLoss)
  );
  const rMultiple = Number((grossPnl / (initRiskPerShare * qty)).toFixed(2));

  const journalEntry: TradeJournalEntry = {
    id: `jrn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    positionId: position.id,
    symbol: position.symbol,
    direction: position.direction,
    product: position.product,
    strategy: position.strategyName,
    strategyId: position.strategyId,
    timeframe: position.timeframe,
    entryTime: position.openedAt,
    exitTime: nowIso,
    entryPrice: position.averageEntry,
    exitPrice,
    quantity: qty,
    stopLoss: position.stopLoss,
    target1: position.target1,
    target2: position.target2,
    target3: position.target3,
    exitReason,
    grossPnl,
    chargesEstimate: chargesBreakdown.totalCharges,
    chargesBreakdown,
    netPnl,
    rMultiple,
    source: position.source,
    chartReference: {
      symbol: position.symbol,
      timeframe: position.timeframe,
    },
    notes,
  };

  const remainingQty = position.openQuantity - qty;
  let nextStatus: PaperPosition['status'] = position.status;
  if (remainingQty === 0) {
    if (exitReason === 'STOP_LOSS' || exitReason === 'TRAILING_SL') nextStatus = 'CLOSED_SL';
    else if (exitReason === 'TARGET_1' || exitReason === 'TARGET_2' || exitReason === 'TARGET_3')
      nextStatus = 'CLOSED_TARGET';
    else if (exitReason === 'KILL_SWITCH') nextStatus = 'CLOSED_KILL_SWITCH';
    else if (exitReason === 'STRATEGY_INVALIDATION') nextStatus = 'CLOSED_INVALIDATION';
    else if (exitReason === 'SESSION_END_EXIT') nextStatus = 'CLOSED_SESSION_END';
    else nextStatus = 'CLOSED_MANUAL';
  } else {
    nextStatus = 'PARTIAL_EXIT';
  }

  const nextUnrealized =
    remainingQty > 0
      ? calculateGrossPnl(position.direction, position.averageEntry, rawExitPrice, remainingQty)
      : 0;
  const nextUnrealizedPct =
    remainingQty > 0
      ? Number(((nextUnrealized / Math.max(position.averageEntry * remainingQty, 1)) * 100).toFixed(2))
      : 0;

  const updatedPosition: PaperPosition = {
    ...position,
    openQuantity: remainingQty,
    lastPrice: roundToTick(rawExitPrice),
    status: nextStatus,
    unrealizedPnl: nextUnrealized,
    unrealizedPnlPct: nextUnrealizedPct,
    realizedPnlNet: Number((position.realizedPnlNet + netPnl).toFixed(2)),
    updatedAt: nowIso,
    closedAt: remainingQty === 0 ? nowIso : undefined,
  };

  return { updatedPosition, journalEntry };
}

/**
 * Reconciles pending Limit/SL orders and open positions against latest market prices:
 * - Fills pending LIMIT/SL/SL-M orders when LTP crosses trigger/limit.
 * - Updates live MTM Unrealized P&L on open positions.
 * - Automatically triggers SL / Trailing SL / T1 / T2 / T3 exits when LTP hits levels.
 */
export function reconcilePaperBookWithPrices(
  positions: PaperPosition[],
  orders: PaperOrder[],
  priceBySymbol: Record<string, number>,
  slippageBps: number
): {
  nextPositions: PaperPosition[];
  nextOrders: PaperOrder[];
  newJournalEntries: TradeJournalEntry[];
  changed: boolean;
} {
  let changed = false;
  const newJournalEntries: TradeJournalEntry[] = [];
  const nextPositions: PaperPosition[] = [];
  const nextOrders: PaperOrder[] = [];

  // 1. Reconcile Pending Orders
  for (const ord of orders) {
    if (ord.status !== 'PENDING') {
      nextOrders.push(ord);
      continue;
    }

    const ltp = priceBySymbol[ord.symbol];
    if (ltp === undefined || !Number.isFinite(ltp)) {
      nextOrders.push(ord);
      continue;
    }

    let triggered = false;
    let fillPrice = ltp;
    let slip = 0;

    if (ord.orderType === 'LIMIT' && ord.limitPrice !== undefined) {
      if ((ord.side === 'BUY' && ltp <= ord.limitPrice) || (ord.side === 'SELL' && ltp >= ord.limitPrice)) {
        triggered = true;
        fillPrice = ord.limitPrice;
      }
    } else if (ord.orderType === 'SL_M' && ord.triggerPrice !== undefined) {
      if ((ord.side === 'BUY' && ltp >= ord.triggerPrice) || (ord.side === 'SELL' && ltp <= ord.triggerPrice)) {
        triggered = true;
        const slipped = applyRealisticSlippage(ltp, ord.side, slippageBps);
        fillPrice = slipped.fillPrice;
        slip = slipped.slippageAmount;
      }
    } else if (ord.orderType === 'SL' && ord.triggerPrice !== undefined && ord.limitPrice !== undefined) {
      const hitTrigger =
        (ord.side === 'BUY' && ltp >= ord.triggerPrice && ltp <= ord.limitPrice) ||
        (ord.side === 'SELL' && ltp <= ord.triggerPrice && ltp >= ord.limitPrice);
      if (hitTrigger) {
        triggered = true;
        fillPrice = ord.limitPrice;
      }
    }

    if (!triggered) {
      nextOrders.push(ord);
      continue;
    }

    changed = true;
    const nowIso = new Date().toISOString();
    const filled: PaperOrder = {
      ...ord,
      status: 'FILLED',
      filledPrice: roundToTick(fillPrice),
      slippageApplied: slip,
      filledAt: nowIso,
      updatedAt: nowIso,
    };
    nextOrders.push(filled);

    const direction: PaperPosition['direction'] = ord.side === 'BUY' ? 'LONG' : 'SHORT';
    nextPositions.push({
      id: `ppos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: ord.symbol,
      direction,
      product: ord.product,
      initialQuantity: ord.quantity,
      openQuantity: ord.quantity,
      averageEntry: roundToTick(fillPrice),
      lastPrice: roundToTick(ltp),
      stopLoss: ord.stopLoss,
      originalStopLoss: ord.stopLoss,
      target1: ord.target1,
      target2: ord.target2,
      target3: ord.target3,
      tp1Hit: false,
      tp2Hit: false,
      trailingSlEnabled: ord.trailingSlEnabled,
      status: 'OPEN',
      unrealizedPnl: calculateGrossPnl(direction, roundToTick(fillPrice), ltp, ord.quantity),
      unrealizedPnlPct: Number(
        (
          (calculateGrossPnl(direction, roundToTick(fillPrice), ltp, ord.quantity) /
            Math.max(fillPrice * ord.quantity, 1)) *
          100
        ).toFixed(2)
      ),
      realizedPnlNet: 0,
      strategyName: ord.strategyName,
      strategyId: ord.strategyId,
      signalId: ord.signalId,
      timeframe: ord.timeframe,
      source: ord.source,
      openedAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // 2. Reconcile Open Positions (SL / Trailing SL / TP1 / TP2 / TP3 / MTM)
  for (const pos of positions) {
    if (pos.status !== 'OPEN' && pos.status !== 'PARTIAL_EXIT') {
      nextPositions.push(pos);
      continue;
    }

    const ltp = priceBySymbol[pos.symbol];
    if (ltp === undefined || !Number.isFinite(ltp)) {
      nextPositions.push(pos);
      continue;
    }

    const isLong = pos.direction === 'LONG';
    const hitSl = isLong ? ltp <= pos.stopLoss : ltp >= pos.stopLoss;
    const hitT3 = isLong ? ltp >= pos.target3 : ltp <= pos.target3;
    const hitT2 = !pos.tp2Hit && (isLong ? ltp >= pos.target2 : ltp <= pos.target2);
    const hitT1 = !pos.tp1Hit && (isLong ? ltp >= pos.target1 : ltp <= pos.target1);

    // Conservative ordering: Stop-Loss always takes precedence if hit
    if (hitSl) {
      changed = true;
      const isTrailing = pos.trailingSlEnabled && pos.stopLoss !== pos.originalStopLoss;
      const res = executePositionExit(
        pos,
        pos.openQuantity,
        pos.stopLoss,
        isTrailing ? 'TRAILING_SL' : 'STOP_LOSS',
        slippageBps,
        isTrailing ? 'Auto-exited at Trailing Stop-Loss.' : 'Auto-exited at Stop-Loss.'
      );
      nextPositions.push(res.updatedPosition);
      newJournalEntries.push(res.journalEntry);
      continue;
    }

    if (hitT3) {
      changed = true;
      const res = executePositionExit(
        pos,
        pos.openQuantity,
        pos.target3,
        'TARGET_3',
        slippageBps,
        'Auto-exited remaining quantity at Target 3.'
      );
      nextPositions.push(res.updatedPosition);
      newJournalEntries.push(res.journalEntry);
      continue;
    }

    if (hitT2 && pos.openQuantity > 1) {
      changed = true;
      const partialQty = Math.max(1, Math.floor(pos.openQuantity * 0.5));
      const res = executePositionExit(
        pos,
        partialQty,
        pos.target2,
        'TARGET_2',
        slippageBps,
        'Partial booking at Target 2.'
      );
      const updated: PaperPosition = {
        ...res.updatedPosition,
        tp1Hit: true,
        tp2Hit: true,
        stopLoss: pos.trailingSlEnabled ? pos.target1 : pos.stopLoss,
      };
      nextPositions.push(updated);
      newJournalEntries.push(res.journalEntry);
      continue;
    }

    if (hitT1) {
      changed = true;
      const partialQty = pos.openQuantity >= 3 ? Math.max(1, Math.floor(pos.openQuantity * 0.4)) : pos.openQuantity;
      const res = executePositionExit(
        pos,
        partialQty,
        pos.target1,
        'TARGET_1',
        slippageBps,
        partialQty < pos.openQuantity
          ? 'Partial booking (40%) at Target 1; SL trailed to cost if enabled.'
          : 'Full exit at Target 1.'
      );
      const updated: PaperPosition = {
        ...res.updatedPosition,
        tp1Hit: true,
        stopLoss:
          pos.trailingSlEnabled && res.updatedPosition.openQuantity > 0
            ? pos.averageEntry
            : res.updatedPosition.stopLoss,
      };
      nextPositions.push(updated);
      newJournalEntries.push(res.journalEntry);
      continue;
    }

    // MTM price refresh
    if (Math.abs(pos.lastPrice - ltp) >= 0.01) {
      changed = true;
      const unrealizedPnl = calculateGrossPnl(pos.direction, pos.averageEntry, ltp, pos.openQuantity);
      const unrealizedPnlPct = Number(
        ((unrealizedPnl / Math.max(pos.averageEntry * pos.openQuantity, 1)) * 100).toFixed(2)
      );
      nextPositions.push({
        ...pos,
        lastPrice: roundToTick(ltp),
        unrealizedPnl,
        unrealizedPnlPct,
        updatedAt: new Date().toISOString(),
      });
    } else {
      nextPositions.push(pos);
    }
  }

  return { nextPositions, nextOrders, newJournalEntries, changed };
}

/**
 * Evaluates Phase 4 Confirmed signals against user-enabled Automated Paper Trading strategy rules.
 * Strictly refuses execution unless strategy is enabled, universe/timeframe/score match,
 * per-strategy daily trade cap is respected, and global risk validation passes.
 */
export function selectAutoPaperOrdersFromSignals(
  signals: TradingSignal[],
  rules: AutoPaperStrategyRule[],
  positions: PaperPosition[],
  orders: PaperOrder[],
  journal: TradeJournalEntry[],
  limits: RiskLimitsConfig,
  guard: RiskGuardState
): {
  approvedRequests: PaperOrderRequest[];
  auditLog: Array<{ symbol: string; strategy: string; action: 'QUEUED' | 'SKIPPED'; reason: string }>;
} {
  const ruleMap = new Map(rules.map((r) => [r.strategyId, r]));
  const todayIst = getIstDateKey();

  const approvedRequests: PaperOrderRequest[] = [];
  const auditLog: Array<{ symbol: string; strategy: string; action: 'QUEUED' | 'SKIPPED'; reason: string }> = [];

  // Track simulated running counts so multiple signals in one batch respect maxPositions / maxTrades / per-strategy cap
  let simPositions = [...positions];
  let simOrders = [...orders];

  for (const sig of signals) {
    const rule = ruleMap.get(sig.strategyId);
    if (!rule || !rule.enabled) {
      continue; // Strategy not enabled for auto-paper trading
    }

    if (rule.confirmedOnly && sig.status !== 'CONFIRMED') {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: `Signal status is ${sig.status} (Confirmed-only enforced).`,
      });
      continue;
    }

    if (sig.qualityScore < rule.minQualityScore) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: `Quality score ${sig.qualityScore} below strategy minimum ${rule.minQualityScore}.`,
      });
      continue;
    }

    if (sig.signalTimeframe !== rule.timeframe) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: `Signal TF (${sig.signalTimeframe}) does not match rule TF (${rule.timeframe}).`,
      });
      continue;
    }

    const stockMeta = NSE_STOCK_MAP[sig.symbol];
    if (rule.universe === 'FNO' && !sig.isFno) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: 'Not an NSE F&O stock.',
      });
      continue;
    }
    if (
      rule.universe !== 'ALL' &&
      rule.universe !== 'FNO' &&
      stockMeta &&
      !stockMeta.universes.includes(rule.universe)
    ) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: `Outside strategy universe (${rule.universe}).`,
      });
      continue;
    }

    const strategyTradesToday = simOrders.filter(
      (o) =>
        o.strategyId === sig.strategyId &&
        o.status === 'FILLED' &&
        getIstDateKey(o.filledAt || o.createdAt) === todayIst
    ).length;

    if (strategyTradesToday >= rule.maxTradesPerDay) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: `Strategy daily cap reached (${strategyTradesToday}/${rule.maxTradesPerDay}).`,
      });
      continue;
    }

    const stats = computeTodayStats(simPositions, journal, simOrders);
    const availableCap = limits.paperStartingCapital + stats.allRealizedNet - stats.deployedCapital;
    const effectiveRisk = Math.min(rule.riskPerTradeRs, limits.riskPerTradeRs);

    const qty = calculatePaperOrderQuantity(
      sig.entryPrice,
      sig.stopLoss,
      effectiveRisk,
      limits.maxQuantityPerOrder,
      availableCap
    );

    if (qty <= 0) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: 'Calculated risk-compliant quantity is 0 (stop too wide or insufficient capital).',
      });
      continue;
    }

    const req: PaperOrderRequest = {
      symbol: sig.symbol,
      side: sig.direction === 'BULLISH' ? 'BUY' : 'SELL',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: qty,
      marketPrice: sig.entryPrice,
      stopLoss: sig.stopLoss,
      target1: sig.target1,
      target2: sig.target2,
      target3: sig.target3,
      trailingSlEnabled: rule.trailSlToCostAfterT1,
      strategyName: sig.strategyName,
      strategyId: sig.strategyId,
      signalId: sig.id,
      timeframe: sig.signalTimeframe,
      source: 'AUTO_PAPER',
      freshness: sig.freshness,
    };

    const check = validatePaperOrderRisk(req, simPositions, simOrders, journal, limits, guard);
    if (!check.allowed) {
      auditLog.push({
        symbol: sig.symbol,
        strategy: sig.strategyName,
        action: 'SKIPPED',
        reason: check.reasons[0] || 'Blocked by risk controls.',
      });
      continue;
    }

    approvedRequests.push(req);
    auditLog.push({
      symbol: sig.symbol,
      strategy: sig.strategyName,
      action: 'QUEUED',
      reason: `Passed all strategy & risk gates (${qty} qty @ ~₹${sig.entryPrice.toFixed(2)}, SL ₹${sig.stopLoss.toFixed(2)}).`,
    });

    // Reserve simulated slot for remaining signals in this cycle
    const { order, position } = placeSimulatedPaperOrder(req, limits.slippageBps);
    simOrders = [order, ...simOrders];
    if (position) simPositions = [position, ...simPositions];
  }

  return { approvedRequests, auditLog };
}
