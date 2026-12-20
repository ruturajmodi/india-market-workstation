import { describe, expect, it } from 'vitest';
import { normalizeEndpointUrl, resolveEffectiveApiUrl } from '../config/appConfig';
import { getIndianMarketSession, NSE_HOLIDAYS } from '../config/marketHours';
import { DEFAULT_SIGNAL_ENGINE_CONFIG } from '../config/strategyLibrary';
import { DEFAULT_RISK_GUARD_STATE, DEFAULT_RISK_LIMITS } from '../config/tradingConfig';
import { NormalizedCandle } from '../types/market';
import { AlertRule } from '../types/newsAlerts';
import { OptionChainRow, StrategyLeg } from '../types/options';
import { PaperOrderRequest } from '../types/trading';
import { evaluateAlertRules } from '../utils/alertEngine';
import { buildMonthlyPnlCalendar, computeTradingAnalytics } from '../utils/analyticsEngine';
import {
  DEFAULT_BACKTEST_CONFIG,
  buildDemoHistoricalRangeCandles,
  runBacktest,
} from '../utils/backtestEngine';
import { buildDemoScannerDataset } from '../utils/demoMarketData';
import {
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from '../utils/indicators';
import {
  calculateBlackScholes,
  calculateMaxPain,
  evaluateOptionStrategy,
} from '../utils/optionsEngine';
import {
  applyRealisticSlippage,
  calculateIndianEquityCharges,
  executePositionExit,
  placeSimulatedPaperOrder,
  reconcilePaperBookWithPrices,
  validatePaperOrderRisk,
} from '../utils/paperTradingEngine';
import { DEFAULT_AUTO_CAPITAL_CONFIG, DEFAULT_AUTO_STRATEGIES, DEFAULT_LIVE_MODE_CONFIG, DEFAULT_PAPER_SIMULATION_CONFIG, DEFAULT_PRIORITY_WEIGHTS } from '../config/autoTradingConfig';
import {
  DEFAULT_PERFORMANCE_FILTERS,
  DEFAULT_PORTFOLIO_BACKTEST_CONFIG,
  automatedPaperExecutionEngine,
  buildStrategyHistoricalStats,
  computeExtendedPerformanceMetrics,
  evaluatePaperToLiveReadiness,
  filterPortfolioTrades,
  runCombinedPortfolioBacktest,
  capitalAllocationManager,
  centralExecutionController,
  computeIstWindowOpeningRange,
  controlledLiveTradingEngine,
  dailyTradeLimitManager,
  isLiveComplianceComplete,
  executionLockManager,
  liveExecutionSafetyController,
  multiStrategyEngine,
  signalPriorityEngine,
  signalValidator,
} from '../services/autoTrading';
import { TickMarkType, UTCTimestamp } from 'lightweight-charts';
import { brokerOrderManager } from '../services/broker/BrokerOrderManager';
import { decodeUpstoxV3FeedFrame } from '../services/broker/upstoxProtoDecoder';
import { formatIstCrosshairTime, formatIstTickMark } from '../utils/chartTimeFormatters';
import {
  alignCandleBucketTime,
  applyLiveTickToCandles,
  getCandleCountdownText,
  simulateDemoLiveTick,
} from '../utils/liveCandleEngine';
import { evaluateSignalEngine, roundToTick } from '../utils/signalEngine';

function buildSyntheticUptrendCandles(count = 220, startPrice = 1000): NormalizedCandle[] {
  const baseTs = Math.floor(Date.UTC(2026, 11, 10, 3, 45, 0) / 1000);
  const candles: NormalizedCandle[] = [];
  let price = startPrice;
  for (let i = 0; i < count; i += 1) {
    const open = roundToTick(price);
    const delta = 1.8 + Math.sin(i / 4) * 3.5;
    const close = roundToTick(open + delta);
    const high = roundToTick(Math.max(open, close) + 2.5);
    const low = roundToTick(Math.min(open, close) - 2.0);
    candles.push({
      time: baseTs + i * 300,
      open,
      high,
      low,
      close,
      volume: 120000 + i * 800,
    });
    price = close;
  }
  return candles;
}

describe('Phase 9B — Data, Indicator, Session & Options Calculations', () => {
  it('computes IST market sessions & official 2026 NSE holidays accurately', () => {
    // 2026-12-25 Christmas (Friday) -> HOLIDAY
    const xmas = getIndianMarketSession(new Date('2026-12-25T05:30:00Z')); // 11:00 IST
    expect(xmas.session).toBe('HOLIDAY');
    expect(xmas.isTradingOpen).toBe(false);
    expect(NSE_HOLIDAYS['2026-12-25']).toBe('Christmas');

    // 2026-12-18 (Friday) 10:30 IST = 05:00 UTC -> OPEN
    const openSession = getIndianMarketSession(new Date('2026-12-18T05:00:00Z'));
    expect(openSession.session).toBe('OPEN');
    expect(openSession.isTradingOpen).toBe(true);
    expect(openSession.istDateFormatted).toBe('18-12-2026');

    // 2026-12-19 (Saturday) -> WEEKEND
    const weekend = getIndianMarketSession(new Date('2026-12-19T05:00:00Z'));
    expect(weekend.session).toBe('WEEKEND');
    expect(weekend.isTradingOpen).toBe(false);
  });

  it('computes all technical indicators accurately with no NaN values', () => {
    const candles = buildSyntheticUptrendCandles(220, 1000);
    const vwap = calculateVWAP(candles).points;
    const ema8 = calculateEMA(candles, 8);
    const ema13 = calculateEMA(candles, 13);
    const ema20 = calculateEMA(candles, 20);
    const ema50 = calculateEMA(candles, 50);
    const ema200 = calculateEMA(candles, 200);
    const rsi = calculateRSI(candles, 14);
    const macd = calculateMACD(candles, 12, 26, 9);
    const atr = calculateATR(candles, 14);
    const st = calculateSupertrend(candles, 10, 3);
    const bb = calculateBollingerBands(candles, 20, 2);

    expect(vwap.length).toBe(220);
    expect(ema8[ema8.length - 1].value).toBeGreaterThan(ema13[ema13.length - 1].value);
    expect(ema13[ema13.length - 1].value).toBeGreaterThan(ema20[ema20.length - 1].value);
    expect(ema20[ema20.length - 1].value).toBeGreaterThan(ema50[ema50.length - 1].value);
    expect(ema50[ema50.length - 1].value).toBeGreaterThan(ema200[ema200.length - 1].value);
    expect(rsi[rsi.length - 1].value).toBeGreaterThanOrEqual(0);
    expect(rsi[rsi.length - 1].value).toBeLessThanOrEqual(100);
    expect(macd.length).toBeGreaterThan(100);
    expect(atr[atr.length - 1].value).toBeGreaterThan(0);
    expect(st[st.length - 1].direction).toBe(1);
    expect(bb[bb.length - 1].upper).toBeGreaterThan(bb[bb.length - 1].middle);
    expect(bb[bb.length - 1].middle).toBeGreaterThan(bb[bb.length - 1].lower);
  });

  it('satisfies Black-Scholes Put-Call Parity, Max Pain & Bull Call Spread payoff math', () => {
    const spot = 24850;
    const strike = 24850;
    const dte = 5;
    const iv = 14;
    const ce = calculateBlackScholes(spot, strike, dte, iv, 'CE');
    const pe = calculateBlackScholes(spot, strike, dte, iv, 'PE');

    const parityDiff = Math.abs((ce.price - pe.price) - (spot - strike * Math.exp(-0.068 * (dte / 365))));
    expect(parityDiff).toBeLessThan(0.05);
    expect(Math.abs((ce.greeks.delta - pe.greeks.delta) - 1)).toBeLessThan(0.002);

    const toyRows: OptionChainRow[] = [
      { strike: 24800, isAtm: false, call: { instrumentKey: 'c1', strike: 24800, optionType: 'CE', ltp: 200, change: 0, changePercent: 0, volume: 100, oi: 100, prevOi: 100, changeInOi: 0, bid: null, ask: null, iv: 14, prevIv: null, delta: null, gamma: null, theta: null, vega: null }, put: { instrumentKey: 'p1', strike: 24800, optionType: 'PE', ltp: 100, change: 0, changePercent: 0, volume: 100, oi: 500, prevOi: 500, changeInOi: 0, bid: null, ask: null, iv: 14, prevIv: null, delta: null, gamma: null, theta: null, vega: null } },
      { strike: 24850, isAtm: true, call: { instrumentKey: 'c2', strike: 24850, optionType: 'CE', ltp: 160, change: 0, changePercent: 0, volume: 100, oi: 400, prevOi: 400, changeInOi: 0, bid: null, ask: null, iv: 14, prevIv: null, delta: null, gamma: null, theta: null, vega: null }, put: { instrumentKey: 'p2', strike: 24850, optionType: 'PE', ltp: 150, change: 0, changePercent: 0, volume: 100, oi: 400, prevOi: 400, changeInOi: 0, bid: null, ask: null, iv: 14, prevIv: null, delta: null, gamma: null, theta: null, vega: null } },
      { strike: 24900, isAtm: false, call: { instrumentKey: 'c3', strike: 24900, optionType: 'CE', ltp: 110, change: 0, changePercent: 0, volume: 100, oi: 500, prevOi: 500, changeInOi: 0, bid: null, ask: null, iv: 14, prevIv: null, delta: null, gamma: null, theta: null, vega: null }, put: { instrumentKey: 'p3', strike: 24900, optionType: 'PE', ltp: 200, change: 0, changePercent: 0, volume: 100, oi: 100, prevOi: 100, changeInOi: 0, bid: null, ask: null, iv: 14, prevIv: null, delta: null, gamma: null, theta: null, vega: null } },
    ];
    expect(calculateMaxPain(toyRows).maxPainStrike).toBe(24850);

    const legs: StrategyLeg[] = [
      { id: 'l1', side: 'BUY', optionType: 'CE', strike: 24850, lots: 1, premium: 160, iv: 14 },
      { id: 'l2', side: 'SELL', optionType: 'CE', strike: 24950, lots: 1, premium: 110, iv: 14 },
    ];
    const payoff = evaluateOptionStrategy(legs, 24850, 75, 5);
    expect(payoff.maxLoss).toBe(3750);
    expect(payoff.maxProfit).toBe(3750);
    expect(payoff.breakevens[0]).toBe(24900);
  });

  it('computes NSE statutory charges & tick-rounded adverse slippage accurately', () => {
    const buySlip = applyRealisticSlippage(1000, 'BUY', 5);
    const sellSlip = applyRealisticSlippage(1000, 'SELL', 5);
    expect(buySlip.fillPrice).toBe(1000.5);
    expect(sellSlip.fillPrice).toBe(999.5);

    const charges = calculateIndianEquityCharges(1000, 1020, 100, 'LONG', 'INTRADAY');
    expect(charges.brokerage).toBe(40);
    expect(charges.stt).toBe(25.5);
    expect(charges.totalCharges).toBeGreaterThan(75);
  });
});

describe('Phase 9C — Trading Safety, Risk Guards & Non-Repainting Backtest', () => {
  const baseReq: PaperOrderRequest = {
    symbol: 'RELIANCE',
    side: 'BUY',
    orderType: 'MARKET',
    product: 'INTRADAY',
    quantity: 50,
    marketPrice: 1300,
    stopLoss: 1280,
    target1: 1330,
    target2: 1350,
    target3: 1370,
    trailingSlEnabled: true,
    strategyName: 'VWAP Breakout',
    timeframe: '5m',
    source: 'MANUAL',
    freshness: 'DEMO',
  };

  it('rejects invalid Stop-Loss orientation, duplicate positions, Kill Switch & daily loss limit', () => {
    // 1. Invalid BUY SL (above entry)
    const badSl = validatePaperOrderRisk(
      { ...baseReq, stopLoss: 1310 },
      [],
      [],
      [],
      DEFAULT_RISK_LIMITS,
      DEFAULT_RISK_GUARD_STATE
    );
    expect(badSl.allowed).toBe(false);
    expect(badSl.reasons.some((r) => r.includes('Invalid BUY stop-loss'))).toBe(true);

    // 2. Duplicate open position guard
    const { order, position } = placeSimulatedPaperOrder(baseReq, 5);
    expect(position).not.toBeNull();
    const dupCheck = validatePaperOrderRisk(
      baseReq,
      position ? [position] : [],
      [order],
      [],
      DEFAULT_RISK_LIMITS,
      DEFAULT_RISK_GUARD_STATE
    );
    expect(dupCheck.allowed).toBe(false);
    expect(dupCheck.reasons.some((r) => r.includes('Duplicate position guard'))).toBe(true);

    // 3. Emergency Kill Switch blocks all orders
    const ksCheck = validatePaperOrderRisk(
      baseReq,
      [],
      [],
      [],
      DEFAULT_RISK_LIMITS,
      { ...DEFAULT_RISK_GUARD_STATE, killSwitchActive: true }
    );
    expect(ksCheck.allowed).toBe(false);
    expect(ksCheck.reasons.some((r) => r.includes('Emergency Kill Switch'))).toBe(true);

    // 4. Daily Loss Limit triggers auto-lock
    const { journalEntry } = executePositionExit(
      { ...position!, averageEntry: 1300, openQuantity: 300, initialQuantity: 300 },
      300,
      1280,
      'STOP_LOSS',
      5
    );
    const lossCheck = validatePaperOrderRisk(
      { ...baseReq, symbol: 'ICICIBANK' },
      [],
      [],
      [journalEntry],
      { ...DEFAULT_RISK_LIMITS, maxDailyLoss: 5000 },
      DEFAULT_RISK_GUARD_STATE
    );
    expect(lossCheck.allowed).toBe(false);
    expect(lossCheck.shouldAutoLock).toBe(true);
  });

  it('reconciles partial TP1 exit & trails Stop-Loss to breakeven', () => {
    const { order, position } = placeSimulatedPaperOrder(baseReq, 0);
    expect(position).not.toBeNull();

    const rec = reconcilePaperBookWithPrices(
      [position!],
      [order],
      { RELIANCE: 1331 }, // Crosses Target 1 (1330)
      0
    );
    expect(rec.changed).toBe(true);
    expect(rec.newJournalEntries.length).toBe(1);
    expect(rec.newJournalEntries[0].exitReason).toBe('TARGET_1');
    expect(rec.nextPositions[0].status).toBe('PARTIAL_EXIT');
    expect(rec.nextPositions[0].stopLoss).toBe(position!.averageEntry);
  });

  it('rejects duplicate signals and stale data in the Phase 4 Signal Engine', () => {
    const dataset = buildDemoScannerDataset('5m');
    const openSession = getIndianMarketSession(new Date('2026-12-18T05:00:00Z'));

    // First pass finds confirmed signals
    const firstPass = evaluateSignalEngine({
      items: dataset.items.slice(0, 12),
      timeframe: '5m',
      benchmarkChangePercent: dataset.benchmarkChangePercent,
      sessionInfo: openSession,
      config: DEFAULT_SIGNAL_ENGINE_CONFIG,
      isDemoMode: true,
    });

    const confirmed = firstPass.filter((s) => s.status === 'CONFIRMED');
    if (confirmed.length > 0) {
      const dedupKeys = new Set(confirmed.map((c) => c.dedupKey));
      const secondPass = evaluateSignalEngine({
        items: dataset.items.slice(0, 12),
        timeframe: '5m',
        benchmarkChangePercent: dataset.benchmarkChangePercent,
        sessionInfo: openSession,
        config: DEFAULT_SIGNAL_ENGINE_CONFIG,
        isDemoMode: true,
        existingActiveDedupKeys: dedupKeys,
      });
      const dupRejected = secondPass.filter((s) =>
        s.rejectionChecklist.some((g) => g.code === 'DUPLICATE_SIGNAL' && g.failed)
      );
      expect(dupRejected.length).toBeGreaterThan(0);
    }

    // Stale data rejection
    const staleItems = dataset.items.slice(0, 4).map((item) => ({
      ...item,
      quote: { ...item.quote, freshness: 'UNAVAILABLE' as const },
    }));
    const stalePass = evaluateSignalEngine({
      items: staleItems,
      timeframe: '5m',
      benchmarkChangePercent: 0,
      sessionInfo: openSession,
      config: DEFAULT_SIGNAL_ENGINE_CONFIG,
      isDemoMode: false,
    });
    expect(stalePass.every((s) => s.status === 'REJECTED')).toBe(true);
  });

  it('runs non-repainting Backtest & Analytics P&L Calendar cleanly', () => {
    const candles = buildDemoHistoricalRangeCandles('NIFTY 50', '15m', '2026-11-01', '2026-12-18');
    const result = runBacktest(candles, { ...DEFAULT_BACKTEST_CONFIG, startDate: '2026-11-01', endDate: '2026-12-18' }, {
      freshness: 'DEMO',
      provider: 'test',
    });

    expect(result.barsEvaluated).toBeGreaterThan(50);
    // Verify zero look-ahead: entryTime is strictly AFTER signalTime on every trade
    for (const o of result.outcomes) {
      expect(Date.parse(o.entryTime)).toBeGreaterThan(Date.parse(o.signalTime));
    }

    const analytics = computeTradingAnalytics([], 500000);
    expect(analytics.endingEquity).toBe(500000);

    const decCal = buildMonthlyPnlCalendar([], 2026, 11); // December 2026
    const xmasCell = decCal.cells.find((c) => c.isoDate === '2026-12-25');
    expect(xmasCell?.dayType).toBe('HOLIDAY');
  });

  it('evaluates Alert Rules accurately', () => {
    const rules: AlertRule[] = [
      {
        id: 'r1',
        name: 'RELIANCE Above 1290',
        type: 'PRICE',
        symbol: 'RELIANCE',
        comparison: 'ABOVE',
        threshold: 1290,
        channels: ['in_app'],
        enabled: true,
        cooldownMinutes: 15,
        triggerCount: 0,
        lastTriggeredAt: null,
        createdAt: new Date().toISOString(),
      },
    ];
    const matches = evaluateAlertRules(rules, {
      quotes: {
        RELIANCE: {
          symbol: 'RELIANCE',
          exchange: 'NSE',
          lastPrice: 1295,
          change: 10,
          changePercent: 0.78,
          open: 1285,
          high: 1298,
          low: 1282,
          previousClose: 1285,
          volume: 1000000,
          timestamp: new Date().toISOString(),
          provider: 'test',
          freshness: 'DEMO',
          delaySeconds: 0,
        },
      },
      scannerRows: [],
      signals: [],
      positions: [],
    });
    expect(matches.length).toBe(1);
    expect(matches[0].symbol).toBe('RELIANCE');
  });
});
describe('Phase 10 — Centralised Auto Trading Foundation & WAIT Policy', () => {
  it('computes Available Capital = Total - Reserved - Other Reserves and rejects oversized min lots', () => {
    const snap = capitalAllocationManager.computeSnapshot(
      { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 20000, otherRequiredReserves: 2000 },
      [],
      [],
      0
    );
    expect(snap.totalCapital).toBe(20000);
    expect(snap.availableCapitalForNewEntries).toBe(18000);
    expect(snap.maxAllocationPerTradeRs).toBe(10000);
    expect(snap.maxRiskPerTradeRs).toBe(200);

    // Risk per unit = ₹10, max risk = ₹200 (incl. statutory charges) -> qty <= 20 and total risk+charges <= ₹200
    const eqSize = capitalAllocationManager.calculatePositionSize({
      entryPrice: 100,
      stopLoss: 90,
      lotSize: 1,
      config: DEFAULT_AUTO_CAPITAL_CONFIG,
      snapshot: snap,
    });
    expect(eqSize.allowed).toBe(true);
    expect(eqSize.quantity).toBeGreaterThan(0);
    expect(eqSize.quantity).toBeLessThanOrEqual(20);
    expect(eqSize.riskRequired).toBeLessThanOrEqual(snap.maxRiskPerTradeRs);

    // Options lot size 75 with ₹10 premium risk = ₹750 > ₹200 max risk -> MUST reject instead of increasing risk
    const optRejected = capitalAllocationManager.calculatePositionSize({
      entryPrice: 120,
      stopLoss: 110,
      lotSize: 75,
      config: DEFAULT_AUTO_CAPITAL_CONFIG,
      snapshot: snap,
    });
    expect(optRejected.allowed).toBe(false);
    expect(optRejected.quantity).toBe(0);
  });

  it('enforces WAIT policy: stronger new signal queues and NEVER replaces an active open trade', () => {
    const dataset = buildDemoScannerDataset('5m');
    const openSession = getIndianMarketSession(new Date('2026-12-18T05:00:00Z'));
    const signals = evaluateSignalEngine({
      items: dataset.items.slice(0, 15),
      timeframe: '5m',
      benchmarkChangePercent: dataset.benchmarkChangePercent,
      sessionInfo: openSession,
      config: DEFAULT_SIGNAL_ENGINE_CONFIG,
      isDemoMode: true,
    }).filter((s) => s.status === 'CONFIRMED');

    const richConfig = {
      ...DEFAULT_AUTO_CAPITAL_CONFIG,
      totalTradingCapital: 500000,
      maxRiskPctPerTrade: 2,
      maxSimultaneousPositions: 1,
      maxDailyCompletedEntries: 3,
    };

    // Cycle 1: No open trade -> executes AT MOST 1 highest-priority signal
    const cycle1 = centralExecutionController.executeCycle({
      candidateSignals: signals,
      existingQueue: [],
      positions: [],
      orders: [],
      journal: [],
      autoCapitalConfig: richConfig,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: openSession,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: true,
    });

    if (cycle1.newPositions.length === 1) {
      const opened = cycle1.newPositions[0];

      // Cycle 2: While 1 position is open, pass a stronger signal (qualityScore = 99)
      const strongerSignal = {
        ...signals[0],
        id: 'sig-stronger-99',
        dedupKey: 'STRONGER:TEST:BULLISH:5m',
        symbol: opened.symbol === 'TCS' ? 'INFY' : 'TCS',
        qualityScore: 99,
        rrT1: 3.0,
      };

      const cycle2 = centralExecutionController.executeCycle({
        candidateSignals: [strongerSignal],
        existingQueue: cycle1.nextQueue,
        positions: cycle1.newPositions,
        orders: cycle1.newOrders,
        journal: [],
        autoCapitalConfig: richConfig,
        riskLimits: DEFAULT_RISK_LIMITS,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
        sessionInfo: openSession,
        tradingMode: 'PAPER',
        liveBrokerAuthorized: false,
        brokerStatus: null,
        isDemoMode: true,
      });

      // WAIT policy verified: 0 new executions, existing position untouched, stronger signal queued
      expect(cycle2.newOrders.length).toBe(0);
      expect(cycle2.newPositions.length).toBe(0);
      expect(cycle2.nextQueue.some((q) => q.symbol === strongerSignal.symbol && q.lifecycleState === 'WAITING_POSITION_CLOSE')).toBe(true);
    }
  });

  it('enforces global daily trade limit (3) and locks automated live execution in Phase 10', () => {
    const now = new Date('2026-12-18T05:30:00Z');
    const filledOrders = [1, 2, 3].map((i) => ({
      id: `ord-${i}`,
      clientOrderId: `CID-${i}`,
      symbol: `SYM${i}`,
      side: 'BUY' as const,
      orderType: 'MARKET' as const,
      product: 'INTRADAY' as const,
      quantity: 10,
      requestedPrice: 100,
      filledPrice: 100,
      slippageApplied: 0,
      stopLoss: 95,
      target1: 110,
      target2: 115,
      target3: 120,
      trailingSlEnabled: true,
      strategyName: 'VWAP Breakout',
      timeframe: '5m' as const,
      source: 'AUTO_PAPER' as const,
      status: 'FILLED' as const,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      filledAt: now.toISOString(),
    }));

    const counter = dailyTradeLimitManager.computeTodayCounter(
      DEFAULT_AUTO_CAPITAL_CONFIG,
      filledOrders,
      [],
      now
    );
    expect(counter.globalCompletedEntries).toBe(3);
    expect(counter.remainingDailySlots).toBe(0);
    expect(dailyTradeLimitManager.canAcceptNewEntry(counter).allowed).toBe(false);

    const safety = liveExecutionSafetyController.evaluateExecutionMode('LIVE', true, null);
    expect(safety.effectiveMode).toBe('PAPER');
    expect(safety.liveBlocked).toBe(true);
  });
});
describe('Phase 11 — Multi-Strategy Engine, 9:30–9:35 IST ORB & 12-Point Validation', () => {
  it('extracts exact 9:30–9:35 IST Opening Range while skipping 09:15–09:29 gap-open candles', () => {
    // 2026-12-18 IST = UTC + 5:30
    // 09:15 IST = 03:45 UTC (volatile opening gap bar: high 25100, low 24500)
    // 09:20 IST = 03:50 UTC
    // 09:25 IST = 03:55 UTC
    // 09:30 IST = 04:00 UTC -> exact 9:30-9:35 bar: high 24820, low 24760
    // 09:35 IST = 04:05 UTC -> breakout bar closing at 24845
    const t = (utcH: number, utcM: number) => Math.floor(Date.UTC(2026, 11, 18, utcH, utcM, 0) / 1000);
    const candles: NormalizedCandle[] = [
      { time: t(3, 45), open: 24600, high: 25100, low: 24500, close: 24780, volume: 500000 },
      { time: t(3, 50), open: 24780, high: 24890, low: 24700, close: 24790, volume: 320000 },
      { time: t(3, 55), open: 24790, high: 24850, low: 24740, close: 24785, volume: 260000 },
      { time: t(4, 0), open: 24785, high: 24820, low: 24760, close: 24810, volume: 210000 },
      { time: t(4, 5), open: 24810, high: 24860, low: 24805, close: 24845, volume: 340000 },
    ];

    const orb = computeIstWindowOpeningRange(candles, '09:30', '09:35');
    expect(orb).not.toBeNull();
    expect(orb?.exactWindowFound).toBe(true);
    expect(orb?.high).toBe(24820);
    expect(orb?.low).toBe(24760);
  });

  it('scans all 8 independent strategies simultaneously and returns structured summaries', () => {
    const dataset = buildDemoScannerDataset('5m');
    const openSession = getIndianMarketSession(new Date('2026-12-18T05:00:00Z')); // 10:30 IST
    const richCfg = { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 500000, maxRiskPctPerTrade: 2 };
    const snap = capitalAllocationManager.computeSnapshot(richCfg, [], [], 0);
    const counter = dailyTradeLimitManager.computeTodayCounter(richCfg, [], [], new Date('2026-12-18T05:00:00Z'));

    const res = multiStrategyEngine.scanSimultaneously({
      items: dataset.items.slice(0, 12),
      timeframe: '5m',
      benchmarkChangePercent: dataset.benchmarkChangePercent,
      strategies: DEFAULT_AUTO_STRATEGIES,
      autoCapitalConfig: richCfg,
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: [],
      orders: [],
      journal: [],
      sessionInfo: openSession,
      isDemoMode: true,
      now: new Date('2026-12-18T05:00:00Z'),
    });

    expect(res.strategySummaries.length).toBe(8);
    expect(res.allCandidates.length).toBe(res.validSignals.length + res.rejectedCandidates.length);
    for (const c of res.allCandidates) {
      expect(c.validation.gates.length).toBe(12);
    }
  });

  it('enforces all 12 Signal Validation gates (deviation, spread, session window, cooldown & correlation)', () => {
    const nowRef = new Date('2026-12-18T05:00:00Z');
    const openSession = getIndianMarketSession(nowRef);
    const sampleSig = {
      id: 'sig-val-hdfc',
      dedupKey: 'HDFCBANK:VWAP_BREAKOUT:BULLISH:5m',
      symbol: 'HDFCBANK',
      stockName: 'HDFC Bank',
      sectorName: 'NIFTY BANK',
      isFno: true,
      strategyId: 'VWAP_BREAKOUT' as const,
      strategyName: 'VWAP Breakout and Rejection',
      direction: 'BULLISH' as const,
      signalTimeframe: '5m' as const,
      confirmationTimeframe: '15m' as const,
      status: 'CONFIRMED' as const,
      isProvisional: false,
      triggerPrice: 1700,
      entryPrice: 1700,
      entryZoneLow: 1699,
      entryZoneHigh: 1701,
      stopLoss: 1685,
      target1: 1730,
      target2: 1745,
      target3: 1760,
      riskPerShare: 15,
      riskPercent: 0.88,
      rrT1: 2.0,
      rrT2: 3.0,
      rrT3: 4.0,
      tickSize: 0.05,
      atr14: 12,
      slBasis: 'ATR + Structure',
      targetsBasis: '2R / 3R / 4R',
      qualityScore: 84,
      qualityGrade: 'A' as const,
      confirmations: [
        { key: 'CANDLE_CONFIRMATION' as const, label: 'Candle', passed: true, points: 15, maxPoints: 15, detail: 'Confirmed' },
        { key: 'HTF_TREND' as const, label: 'HTF', passed: true, points: 15, maxPoints: 15, detail: 'Aligned' },
        { key: 'EMA_ALIGNMENT' as const, label: 'EMA', passed: true, points: 10, maxPoints: 10, detail: 'Stacked' },
        { key: 'VOLUME_CONFIRMATION' as const, label: 'Vol', passed: true, points: 10, maxPoints: 10, detail: '1.6x' },
        { key: 'MARKET_STRUCTURE' as const, label: 'Struct', passed: true, points: 15, maxPoints: 15, detail: 'Clear' },
        { key: 'VWAP_POSITION' as const, label: 'VWAP', passed: true, points: 10, maxPoints: 10, detail: 'Above VWAP' },
      ],
      supportingReasons: ['Clean VWAP breakout'],
      rejectionReasons: [],
      rejectionChecklist: [],
      invalidationRule: 'Close below SL',
      exitCondition: 'T1/T2/T3 partial',
      freshness: 'LIVE' as const,
      generatedAt: nowRef.toISOString(),
      updatedAt: nowRef.toISOString(),
    };
    const richCfg = { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 500000, maxRiskPctPerTrade: 2 };
    const snap = capitalAllocationManager.computeSnapshot(richCfg, [], [], 0);
    const counter = dailyTradeLimitManager.computeTodayCounter(richCfg, [], [], new Date('2026-12-18T05:00:00Z'));
    const strat = DEFAULT_AUTO_STRATEGIES[0];

    // 1. Entry price deviation > 0.35% -> fails gate 4
    const devFail = signalValidator.validate(sampleSig, {
      config: richCfg,
      strategyConfig: strat,
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: [],
      orders: [],
      sessionInfo: openSession,
      isDemoMode: true,
      latestMarketPrice: 1730, // +1.76% moved away
    });
    expect(devFail.valid).toBe(false);
    expect(devFail.gates.find((g) => g.key === 'ENTRY_DEVIATION')?.passed).toBe(false);

    // 2. Excessive spread/slippage -> fails gate 4
    const spreadFail = signalValidator.validate(sampleSig, {
      config: richCfg,
      strategyConfig: strat,
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: [],
      orders: [],
      sessionInfo: openSession,
      isDemoMode: true,
      latestMarketPrice: 1700,
      estimatedSpreadSlippagePct: 0.9,
    });
    expect(spreadFail.valid).toBe(false);
    expect(spreadFail.gates.find((g) => g.key === 'ENTRY_DEVIATION')?.passed).toBe(false);

    // 3. Outside IST strategy window (15:10 IST = 09:40 UTC) when live -> fails gate 2
    const lateUtc = new Date('2026-12-18T09:40:00Z');
    const sessFail = signalValidator.validate(sampleSig, {
      config: richCfg,
      strategyConfig: strat,
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: [],
      orders: [],
      sessionInfo: getIndianMarketSession(lateUtc),
      isDemoMode: false,
      latestMarketPrice: 1700,
      now: lateUtc,
    });
    expect(sessFail.valid).toBe(false);
    expect(sessFail.gates.find((g) => g.key === 'VALID_STRATEGY_CONDITIONS')?.passed).toBe(false);

    // 4. Correlated sector exposure (open LONG ICICIBANK in BANK sector blocks LONG HDFCBANK) -> fails gate 12
    const { position: bankPos } = placeSimulatedPaperOrder({
      symbol: 'ICICIBANK',
      side: 'BUY',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: 20,
      marketPrice: 1300,
      stopLoss: 1280,
      target1: 1330,
      target2: 1350,
      target3: 1370,
      trailingSlEnabled: true,
      strategyName: strat.name,
      timeframe: '5m',
      source: 'AUTO_PAPER',
      freshness: 'DEMO',
    }, 0);
    const corrFail = signalValidator.validate(sampleSig, {
      config: richCfg,
      strategyConfig: strat,
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: bankPos ? [bankPos] : [],
      orders: [],
      sessionInfo: openSession,
      isDemoMode: true,
      latestMarketPrice: 1700,
    });
    expect(corrFail.valid).toBe(false);
    expect(corrFail.gates.find((g) => g.key === 'EXPOSURE_CORRELATION')?.passed).toBe(false);

    // 5. Post-exit cooldown active (exited 5 minutes ago vs 15m cooldown) -> fails gate 10
    const nowTime = new Date('2026-12-18T05:00:00Z');
    const recentExitIso = new Date(nowTime.getTime() - 5 * 60000).toISOString();
    const cooldownFail = signalValidator.validate(sampleSig, {
      config: richCfg,
      strategyConfig: strat,
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: [],
      orders: [],
      journal: [{
        id: 'j-cd-1',
        positionId: 'p1',
        symbol: 'RELIANCE',
        direction: 'LONG',
        product: 'INTRADAY',
        strategy: strat.name,
        strategyId: strat.mappedStrategyIds[0],
        timeframe: '5m',
        entryTime: recentExitIso,
        exitTime: recentExitIso,
        entryPrice: 1280,
        exitPrice: 1295,
        quantity: 10,
        stopLoss: 1265,
        target1: 1300,
        target2: 1320,
        target3: 1340,
        exitReason: 'TARGET_1',
        grossPnl: 150,
        chargesEstimate: 12,
        chargesBreakdown: { brokerage: 6, stt: 3, exchangeTxn: 1, sebiCharges: 0, stampDuty: 1, gst: 1, totalCharges: 12 },
        netPnl: 138,
        rMultiple: 0.92,
        source: 'AUTO_PAPER',
        chartReference: { symbol: 'RELIANCE', timeframe: '5m' },
      }],
      sessionInfo: openSession,
      isDemoMode: true,
      latestMarketPrice: 1700,
      now: nowTime,
    });
    expect(cooldownFail.valid).toBe(false);
    expect(cooldownFail.gates.find((g) => g.key === 'DAILY_TRADE_LIMIT')?.passed).toBe(false);
  });
});
describe('Phase 12 — Advanced Risk, Capital Allocation, Options Sizing, Priority Engine & Execution Lock', () => {
  it('sizes Options using actual option premium & charges and rejects min lot exceeding risk cap', () => {
    // Capital ₹100,000, Max Alloc 50% (₹50,000), Max Risk 2% (₹2,000)
    const cfg = {
      ...DEFAULT_AUTO_CAPITAL_CONFIG,
      totalTradingCapital: 100000,
      maxAllocationPctPerTrade: 50,
      maxRiskPctPerTrade: 2,
      restrictedInstruments: ['IDEA'],
    };
    const snap = capitalAllocationManager.computeSnapshot(cfg, [], [], 0);

    // NIFTY Option: Premium ₹120, Option SL ₹100 (₹20/unit risk), Lot 75 -> 1 lot risk = ₹1,500 + ~₹55 charges <= ₹2,000
    const optOk = capitalAllocationManager.calculatePositionSize({
      instrumentType: 'OPTIONS',
      symbol: 'NIFTY 24800 CE',
      entryPrice: 120,
      stopLoss: 100,
      optionPremium: 120,
      optionStopLossPremium: 100,
      lotSize: 75,
      config: cfg,
      snapshot: snap,
    });
    expect(optOk.allowed).toBe(true);
    expect(optOk.lots).toBe(1);
    expect(optOk.quantity).toBe(75);
    expect(optOk.riskRequired).toBeLessThanOrEqual(snap.maxRiskPerTradeRs);

    // Wider option SL: Premium ₹120, SL ₹85 (₹35/unit × 75 = ₹2,625 > ₹2,000) -> MUST REJECT instead of increasing risk
    const optTooRisky = capitalAllocationManager.calculatePositionSize({
      instrumentType: 'OPTIONS',
      symbol: 'NIFTY 24800 CE',
      entryPrice: 120,
      stopLoss: 85,
      optionPremium: 120,
      optionStopLossPremium: 85,
      lotSize: 75,
      config: cfg,
      snapshot: snap,
    });
    expect(optTooRisky.allowed).toBe(false);
    expect(optTooRisky.quantity).toBe(0);

    // Restricted symbol -> MUST REJECT
    const restricted = capitalAllocationManager.calculatePositionSize({
      instrumentType: 'EQUITY',
      symbol: 'IDEA',
      entryPrice: 12,
      stopLoss: 11,
      lotSize: 1,
      config: cfg,
      snapshot: snap,
    });
    expect(restricted.allowed).toBe(false);
  });

  it('enforces weekly loss cap and daily trade deduplication (partial fills, cancelled & uncertain orders)', () => {
    const now = new Date('2026-12-18T05:30:00Z');
    const cfg = { ...DEFAULT_AUTO_CAPITAL_CONFIG, maxWeeklyLossRs: 2500, maxDailyCompletedEntries: 3 };

    const weeklyLosses = [1, 2].map((i) => ({
      id: `wk-${i}`,
      positionId: `p-${i}`,
      symbol: 'RELIANCE',
      direction: 'LONG' as const,
      product: 'INTRADAY' as const,
      strategy: 'VWAP Breakout',
      timeframe: '5m' as const,
      entryTime: '2026-12-16T04:30:00Z',
      exitTime: '2026-12-16T05:00:00Z',
      entryPrice: 1300,
      exitPrice: 1285,
      quantity: 100,
      stopLoss: 1285,
      target1: 1330,
      target2: 1350,
      target3: 1370,
      exitReason: 'STOP_LOSS' as const,
      grossPnl: -1500,
      chargesEstimate: 50,
      chargesBreakdown: { brokerage: 20, stt: 20, exchangeTxn: 4, sebiCharges: 1, stampDuty: 1, gst: 4, totalCharges: 50 },
      netPnl: -1550,
      rMultiple: -1.03,
      source: 'AUTO_PAPER' as const,
      chartReference: { symbol: 'RELIANCE', timeframe: '5m' as const },
    }));
    const wk = capitalAllocationManager.computeWeeklyLossStatus(cfg, weeklyLosses, now);
    expect(wk.breached).toBe(true);
    expect(wk.weeklyRealizedNetPnl).toBe(-3100);

    // Multiple fills sharing the SAME clientOrderId count as 1 entry; CANCELLED order counts as 0
    const orders = [
      {
        id: 'o1a',
        clientOrderId: 'CID-SAME-1',
        symbol: 'SBIN',
        side: 'BUY' as const,
        orderType: 'MARKET' as const,
        product: 'INTRADAY' as const,
        quantity: 10,
        requestedPrice: 800,
        filledPrice: 800,
        slippageApplied: 0,
        stopLoss: 790,
        target1: 815,
        target2: 825,
        target3: 835,
        trailingSlEnabled: true,
        strategyName: 'ORB',
        timeframe: '5m' as const,
        source: 'AUTO_PAPER' as const,
        status: 'FILLED' as const,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        filledAt: now.toISOString(),
      },
      {
        id: 'o1b',
        clientOrderId: 'CID-SAME-1', // Same entry order second partial fill!
        symbol: 'SBIN',
        side: 'BUY' as const,
        orderType: 'MARKET' as const,
        product: 'INTRADAY' as const,
        quantity: 5,
        requestedPrice: 800,
        filledPrice: 800.1,
        slippageApplied: 0,
        stopLoss: 790,
        target1: 815,
        target2: 825,
        target3: 835,
        trailingSlEnabled: true,
        strategyName: 'ORB',
        timeframe: '5m' as const,
        source: 'AUTO_PAPER' as const,
        status: 'FILLED' as const,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        filledAt: now.toISOString(),
      },
      {
        id: 'o2-cancel',
        clientOrderId: 'CID-CANCEL-2',
        symbol: 'TCS',
        side: 'BUY' as const,
        orderType: 'LIMIT' as const,
        product: 'INTRADAY' as const,
        quantity: 5,
        requestedPrice: 4100,
        filledPrice: undefined,
        slippageApplied: 0,
        stopLoss: 4050,
        target1: 4200,
        target2: 4250,
        target3: 4300,
        trailingSlEnabled: true,
        strategyName: 'VWAP',
        timeframe: '5m' as const,
        source: 'AUTO_PAPER' as const,
        status: 'CANCELLED' as const,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ];
    const cnt = dailyTradeLimitManager.computeTodayCounter(cfg, orders, [], now);
    expect(cnt.globalCompletedEntries).toBe(1);
    expect(cnt.remainingDailySlots).toBe(2);
  });

  it('scores 10 priority factors transparently and revalidates queued signals before execution', () => {
    const nowRefIso = new Date('2026-12-18T05:00:00Z').toISOString();
    const sigs = [{
      id: 'sig-prio-rel',
      dedupKey: 'RELIANCE:ORB_BREAKOUT:BULLISH:5m',
      symbol: 'RELIANCE',
      stockName: 'Reliance Industries',
      sectorName: 'NIFTY ENERGY',
      isFno: true,
      strategyId: 'ORB_BREAKOUT' as const,
      strategyName: 'ORB Breakout',
      direction: 'BULLISH' as const,
      signalTimeframe: '5m' as const,
      confirmationTimeframe: '15m' as const,
      status: 'CONFIRMED' as const,
      isProvisional: false,
      triggerPrice: 1300,
      entryPrice: 1300,
      entryZoneLow: 1299,
      entryZoneHigh: 1301,
      stopLoss: 1285,
      target1: 1325,
      target2: 1340,
      target3: 1355,
      riskPerShare: 15,
      riskPercent: 1.15,
      rrT1: 1.67,
      rrT2: 2.67,
      rrT3: 3.67,
      tickSize: 0.05,
      atr14: 12,
      slBasis: 'ATR + Structure',
      targetsBasis: '1.67R / 2.67R / 3.67R',
      qualityScore: 84,
      qualityGrade: 'A' as const,
      confirmations: [
        { key: 'CANDLE_CONFIRMATION' as const, label: 'Candle', passed: true, points: 15, maxPoints: 15, detail: 'Confirmed' },
        { key: 'HTF_TREND' as const, label: 'HTF', passed: true, points: 15, maxPoints: 15, detail: 'Aligned' },
        { key: 'EMA_ALIGNMENT' as const, label: 'EMA', passed: true, points: 10, maxPoints: 10, detail: 'Stacked' },
        { key: 'VOLUME_CONFIRMATION' as const, label: 'Vol', passed: true, points: 10, maxPoints: 10, detail: '1.7x' },
        { key: 'MARKET_STRUCTURE' as const, label: 'Struct', passed: true, points: 15, maxPoints: 15, detail: 'Clear' },
        { key: 'VWAP_POSITION' as const, label: 'VWAP', passed: true, points: 10, maxPoints: 10, detail: 'Above VWAP' },
      ],
      supportingReasons: ['Clean ORB breakout'],
      rejectionReasons: [],
      rejectionChecklist: [],
      invalidationRule: 'Close below SL',
      exitCondition: 'T1/T2/T3 partial',
      freshness: 'LIVE' as const,
      generatedAt: nowRefIso,
      updatedAt: nowRefIso,
    }];

    const breakdown = signalPriorityEngine.evaluatePriority(sigs[0], {
      weights: DEFAULT_PRIORITY_WEIGHTS,
      historicalStats: buildStrategyHistoricalStats([]),
    });
    expect(breakdown.factors.length).toBe(10);
    expect(breakdown.historicalSampleUsed).toBe(false);
    expect(breakdown.totalScore).toBeGreaterThanOrEqual(0);
    expect(breakdown.totalScore).toBeLessThanOrEqual(100);

    const cfg = { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 200000, maxRiskPctPerTrade: 2, maxEntryDeviationPct: 0.35 };
    const snap = capitalAllocationManager.computeSnapshot(cfg, [], [], 0);
    const nowMs = Date.now();
    const qItem = {
      id: 'q-test-1',
      signalId: sigs[0].id,
      dedupKey: sigs[0].dedupKey,
      strategyId: sigs[0].strategyId,
      strategyName: sigs[0].strategyName,
      symbol: 'RELIANCE',
      direction: 'BULLISH' as const,
      timeframe: '5m' as const,
      entryPrice: 1300,
      stopLoss: 1285,
      target1: 1325,
      target2: 1340,
      target3: 1355,
      priorityScore: 88,
      qualityScore: 84,
      riskRewardT1: 1.67,
      signalTimestamp: new Date(nowMs - 60000).toISOString(),
      expiryTimestamp: new Date(nowMs + 600000).toISOString(),
      validationStatus: 'VALID' as const,
      lifecycleState: 'WAITING_POSITION_CLOSE' as const,
      capitalRequirement: 13000,
      riskRequirement: 150,
      estimatedQuantity: 10,
      freshness: 'DEMO' as const,
    };

    // 1. Live price deviates > 0.35% (1310 = +0.77%) -> REJECTED
    const devRej = signalPriorityEngine.revalidateQueuedSignalBeforeExecution({
      item: qItem,
      livePrice: 1310,
      config: cfg,
      capitalSnapshot: snap,
      nowMs,
    });
    expect(devRej.eligible).toBe(false);
    expect(devRej.status).toBe('REJECTED');

    // 2. Live price breached Stop-Loss (1284 <= 1285) -> REJECTED (setup invalidated)
    const slRej = signalPriorityEngine.revalidateQueuedSignalBeforeExecution({
      item: qItem,
      livePrice: 1284,
      config: cfg,
      capitalSnapshot: snap,
      nowMs,
    });
    expect(slRej.eligible).toBe(false);
    expect(slRej.reason).toContain('invalidated');

    // 3. Signal expired -> EXPIRED
    const expRej = signalPriorityEngine.revalidateQueuedSignalBeforeExecution({
      item: { ...qItem, expiryTimestamp: new Date(nowMs - 1000).toISOString() },
      livePrice: 1301,
      config: cfg,
      capitalSnapshot: snap,
      nowMs,
    });
    expect(expRej.eligible).toBe(false);
    expect(expRej.status).toBe('EXPIRED');

    // 4. Live price within deviation (1301 = +0.08%) -> VALID
    const validReval = signalPriorityEngine.revalidateQueuedSignalBeforeExecution({
      item: qItem,
      livePrice: 1301,
      config: cfg,
      capitalSnapshot: snap,
      nowMs,
    });
    expect(validReval.eligible).toBe(true);
    expect(validReval.recalculatedQty).toBeGreaterThan(0);
  });

  it('prevents concurrent race conditions and blocks uncertain execution states in ExecutionLockManager', () => {
    executionLockManager.clearUncertainState();
    const cfg = { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 100000 };
    const snap = capitalAllocationManager.computeSnapshot(cfg, [], [], 0);
    const counter = dailyTradeLimitManager.computeTodayCounter(cfg, [], []);
    const wk = capitalAllocationManager.computeWeeklyLossStatus(cfg, []);

    const baseLockReq = {
      holder: 'StrategyA',
      symbol: 'RELIANCE',
      requiredCapital: 5000,
      positions: [],
      orders: [],
      dailyCounter: counter,
      capitalSnapshot: snap,
      weeklyLoss: wk,
      dailyNetPnl: 0,
      config: cfg,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
    };

    const first = executionLockManager.acquire(baseLockReq);
    expect(first.acquired).toBe(true);
    expect(first.token).not.toBeNull();

    // Concurrent second strategy attempts to acquire lock simultaneously -> MUST BE BLOCKED
    const second = executionLockManager.acquire({ ...baseLockReq, holder: 'StrategyB', symbol: 'INFY' });
    expect(second.acquired).toBe(false);
    expect(second.reason).toContain('Race condition prevented');

    executionLockManager.release(first.token);

    // Uncertain execution state -> MUST BLOCK until cleared
    executionLockManager.markUncertainState('Broker ACK timed out');
    const blockedUncertain = executionLockManager.acquire(baseLockReq);
    expect(blockedUncertain.acquired).toBe(false);
    expect(blockedUncertain.reason).toContain('uncertain');

    executionLockManager.clearUncertainState();
    const cleared = executionLockManager.acquire(baseLockReq);
    expect(cleared.acquired).toBe(true);
    executionLockManager.release(cleared.token);
  });
});
describe('Phase 13 — Automated Paper Trading Engine, Realistic Simulation & 14-State Lifecycle', () => {
  const mkReq = (overrides: Partial<PaperOrderRequest> = {}): PaperOrderRequest => ({
    symbol: 'RELIANCE',
    side: 'BUY',
    orderType: 'MARKET',
    product: 'INTRADAY',
    quantity: 50,
    marketPrice: 1300,
    stopLoss: 1280,
    target1: 1330,
    target2: 1350,
    target3: 1370,
    trailingSlEnabled: true,
    strategyName: 'VWAP Breakout',
    timeframe: '5m',
    source: 'AUTO_PAPER',
    freshness: 'DEMO',
    ...overrides,
  });

  it('simulates realistic Bid/Ask spread, slippage, latency & charges (never fills at bare signal mid-price)', () => {
    const res = automatedPaperExecutionEngine.simulateOrderExecution({
      request: mkReq({ quantity: 50, marketPrice: 1300 }),
      signalPrice: 1300,
      availableCapitalRs: 100000,
      simConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG, bidAskSpreadBps: 6, slippageBps: 5, simulatedLatencyMs: 220 },
    });

    expect(res.order.status).toBe('FILLED');
    expect(res.position).not.toBeNull();
    // BUY must execute strictly ABOVE signal mid-price due to Ask spread + adverse slippage
    expect(res.order.filledPrice!).toBeGreaterThan(1300);
    expect(res.report.spreadCostPerUnit).toBeGreaterThan(0);
    expect(res.report.slippagePerUnit).toBeGreaterThan(0);
    expect(res.report.latencyMs).toBe(220);
    expect(res.report.estimatedCharges).toBeGreaterThan(0);
    expect(res.report.transitions.map((t) => t.toState)).toEqual([
      'ORDER_SUBMITTED',
      'FILLED',
      'POSITION_ACTIVE',
    ]);
  });

  it('simulates partial fills, insufficient funds rejections, order cancellation & price-gap SL fills', () => {
    // 1. Partial fill when quantity > threshold
    const part = automatedPaperExecutionEngine.simulateOrderExecution({
      request: mkReq({ quantity: 400, marketPrice: 100, stopLoss: 96, target1: 108, target2: 112, target3: 116 }),
      signalPrice: 100,
      availableCapitalRs: 100000,
      simConfig: {
        ...DEFAULT_PAPER_SIMULATION_CONFIG,
        enablePartialFills: true,
        partialFillLiquidityThresholdQty: 200,
        partialFillRatioPct: 60,
      },
    });
    expect(part.order.status).toBe('PARTIALLY_FILLED');
    expect(part.order.filledQuantity).toBe(240);
    expect(part.order.remainingQuantity).toBe(160);
    expect(part.position?.openQuantity).toBe(240);
    expect(part.report.transitions.some((t) => t.toState === 'PARTIALLY_FILLED')).toBe(true);

    // Complete partial fill on subsequent tick
    const completed = automatedPaperExecutionEngine.manageAutomatedPositions({
      positions: [part.position!],
      orders: [part.order],
      latestPrices: { RELIANCE: 100.5 },
      simConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      isDemoMode: true,
    });
    expect(completed.nextOrders[0].status).toBe('FILLED');
    expect(completed.nextPositions[0].openQuantity).toBe(400);

    // 2. Insufficient funds rejection
    const lowFunds = automatedPaperExecutionEngine.simulateOrderExecution({
      request: mkReq({ quantity: 50, marketPrice: 1300 }),
      signalPrice: 1300,
      availableCapitalRs: 10000, // Need ~65,000
      simConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
    });
    expect(lowFunds.order.status).toBe('REJECTED');
    expect(lowFunds.position).toBeNull();
    expect(lowFunds.order.rejectionReason).toContain('Insufficient funds');

    // 3. Price gap past Stop-Loss fills realistically at gapped price (not optimistic SL)
    const normal = automatedPaperExecutionEngine.simulateOrderExecution({
      request: mkReq({ quantity: 20, marketPrice: 1300, stopLoss: 1280 }),
      signalPrice: 1300,
      availableCapitalRs: 100000,
      simConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG, enableGapSimulation: true, slippageBps: 5 },
    });
    const gapExit = automatedPaperExecutionEngine.manageAutomatedPositions({
      positions: [normal.position!],
      orders: [normal.order],
      latestPrices: { RELIANCE: 1265 }, // Gapped ₹15 below SL ₹1280!
      simConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG, enableGapSimulation: true, slippageBps: 5 },
      isDemoMode: true,
    });
    expect(gapExit.anyPositionFullyClosed).toBe(true);
    expect(gapExit.newJournalEntries[0].exitReason).toBe('STOP_LOSS');
    expect(gapExit.newJournalEntries[0].exitPrice).toBeLessThan(1270); // Filled near gapped 1265, NOT 1280!
    expect(gapExit.transitions.some((t) => t.toState === 'EXIT_PENDING')).toBe(true);
    expect(gapExit.transitions.some((t) => t.toState === 'CLOSED')).toBe(true);

    // 4. Order cancellation releases capacity & does not count as filled entry
    const pendingLimit = automatedPaperExecutionEngine.simulateOrderExecution({
      request: mkReq({ orderType: 'LIMIT', limitPrice: 1290, marketPrice: 1300, quantity: 10 }),
      signalPrice: 1290,
      availableCapitalRs: 100000,
      simConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
    });
    expect(pendingLimit.order.status).toBe('PENDING');
    const cancelled = automatedPaperExecutionEngine.cancelOrder(pendingLimit.order, 'User cancelled');
    expect(cancelled.updatedOrder.status).toBe('CANCELLED');
    const dailyCnt = dailyTradeLimitManager.computeTodayCounter(
      DEFAULT_AUTO_CAPITAL_CONFIG,
      [cancelled.updatedOrder],
      []
    );
    expect(dailyCnt.globalCompletedEntries).toBe(0);
  });

  it('triggers Session-End Exit (15:15 IST) & Strategy Invalidation Exit with accurate journal entries', () => {
    const entry = automatedPaperExecutionEngine.simulateOrderExecution({
      request: mkReq({ quantity: 10, marketPrice: 1300, stopLoss: 1280 }),
      signalPrice: 1300,
      availableCapitalRs: 100000,
      simConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
    });

    // Session-End Exit at 15:16 IST (09:46 UTC)
    const lateSession = new Date('2026-12-18T09:46:00Z');
    const sessExit = automatedPaperExecutionEngine.manageAutomatedPositions({
      positions: [entry.position!],
      orders: [entry.order],
      latestPrices: { RELIANCE: 1308 },
      simConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG, enableSessionEndExit: true, sessionEndExitIst: '15:15' },
      isDemoMode: false,
      now: lateSession,
    });
    expect(sessExit.anyPositionFullyClosed).toBe(true);
    expect(sessExit.newJournalEntries[0].exitReason).toBe('SESSION_END_EXIT');
    expect(sessExit.nextPositions[0].status).toBe('CLOSED_SESSION_END');

    // Strategy Invalidation Exit on decisive downtrend candle breakdown (LONG position)
    const baseTs = Math.floor(Date.UTC(2026, 11, 18, 4, 0, 0) / 1000);
    const bearishCandles: NormalizedCandle[] = [];
    let px = 1320;
    for (let i = 0; i < 30; i += 1) {
      const open = roundToTick(px);
      const close = roundToTick(open - (i > 12 ? 3.5 : 0.4));
      bearishCandles.push({
        time: baseTs + i * 300,
        open,
        high: roundToTick(Math.max(open, close) + 1),
        low: roundToTick(Math.min(open, close) - 1),
        close,
        volume: 200000,
      });
      px = close;
    }
    const invCheck = automatedPaperExecutionEngine.detectStrategyInvalidation(
      entry.position!,
      bearishCandles
    );
    expect(invCheck.invalidated).toBe(true);
    expect(invCheck.basis).toContain('Supertrend flipped BEARISH');
  });
});
describe('Phase 14 — Combined Portfolio Backtesting, 13-Metric Analytics & 7-Pillar Readiness', () => {
  it('simulates actual central execution rules across multiple symbols without overlapping positions or look-ahead', () => {
    const syms = ['NIFTY 50', 'RELIANCE', 'HDFCBANK'];
    const candlesBySymbol: Record<string, NormalizedCandle[]> = {};
    for (const sym of syms) {
      candlesBySymbol[sym] = buildDemoHistoricalRangeCandles(sym, '15m', '2026-11-01', '2026-12-18');
    }

    const res = runCombinedPortfolioBacktest(
      candlesBySymbol,
      {
        ...DEFAULT_PORTFOLIO_BACKTEST_CONFIG,
        symbols: syms,
        startDate: '2026-11-01',
        endDate: '2026-12-18',
        maxSimultaneousPositions: 1,
        maxDailyCompletedEntries: 3,
      },
      { freshness: 'DEMO', provider: 'test-portfolio' }
    );

    expect(res.barsEvaluated).toBeGreaterThan(50);

    // 1. Verify ZERO look-ahead bias: every entryTime is strictly AFTER signalTime
    for (const t of res.trades) {
      expect(Date.parse(t.entryTime)).toBeGreaterThan(Date.parse(t.signalTime));
      expect(t.holdingMinutes).toBeGreaterThan(0);
    }

    // 2. Verify ONE-POSITION-AT-A-TIME across ALL symbols: no two trades overlap in time
    const sorted = [...res.trades].sort((a, b) => Date.parse(a.entryTime) - Date.parse(b.entryTime));
    for (let i = 1; i < sorted.length; i += 1) {
      expect(Date.parse(sorted[i].entryTime)).toBeGreaterThanOrEqual(Date.parse(sorted[i - 1].exitTime));
    }

    // 3. Verify DAILY TRADE LIMIT (<= 3 completed entries per IST day across entire portfolio)
    const countByDay = new Map<string, number>();
    for (const t of sorted) {
      const day = t.entryDateIst.split(' ')[0];
      countByDay.set(day, (countByDay.get(day) || 0) + 1);
    }
    for (const cnt of countByDay.values()) {
      expect(cnt).toBeLessThanOrEqual(3);
    }
  });

  it('computes all 13 extended metrics (consecutive streaks, holding duration, brokerage & slippage impact) and 7 filters', () => {
    const mkTrade = (
      idx: number,
      netPnl: number,
      grossPnl: number,
      charges: number,
      slip: number,
      holdMin: number,
      symbol: string,
      direction: 'LONG' | 'SHORT',
      sessionWindow: 'OPEN_DRIVE' | 'MORNING_TREND',
      marketCondition: 'TRENDING' | 'RANGE_BOUND'
    ) => ({
      id: `t-${idx}`,
      symbol,
      autoStrategyId: 'ORB_930_935' as const,
      strategyName: '9:30–9:35 Opening Range Breakout',
      direction,
      timeframe: '15m' as const,
      sessionWindow,
      marketCondition,
      signalTime: `2026-12-1${idx}T04:00:00Z`,
      entryTime: `2026-12-1${idx}T04:15:00Z`,
      exitTime: `2026-12-1${idx}T04:45:00Z`,
      entryDateIst: `1${idx}-12-2026 09:45`,
      signalPrice: 1000,
      entryPrice: 1001,
      exitPrice: netPnl > 0 ? 1020 : 990,
      stopLoss: 990,
      target1: 1020,
      target2: 1030,
      target3: 1040,
      quantity: 10,
      priorityScore: 85,
      grossPnl,
      charges,
      slippageAndSpreadCost: slip,
      netPnl,
      rMultiple: netPnl > 0 ? 1.5 : -1.0,
      holdingMinutes: holdMin,
      barsHeld: 2,
      exitReason: netPnl > 0 ? 'TARGET_1' : 'STOP_LOSS',
      gapHandled: false,
      trailingSlTriggered: false,
    });

    const sampleTrades = [
      mkTrade(1, 500, 560, 40, 20, 30, 'RELIANCE', 'LONG', 'OPEN_DRIVE', 'TRENDING'),
      mkTrade(2, 600, 660, 40, 20, 40, 'RELIANCE', 'LONG', 'OPEN_DRIVE', 'TRENDING'),
      mkTrade(3, 400, 460, 40, 20, 20, 'SBIN', 'LONG', 'MORNING_TREND', 'TRENDING'),
      mkTrade(4, -300, -240, 40, 20, 15, 'HDFCBANK', 'SHORT', 'MORNING_TREND', 'RANGE_BOUND'),
      mkTrade(5, -250, -190, 40, 20, 25, 'HDFCBANK', 'SHORT', 'MORNING_TREND', 'RANGE_BOUND'),
    ];

    const { metrics } = computeExtendedPerformanceMetrics(sampleTrades, 100000);
    expect(metrics.totalTrades).toBe(5);
    expect(metrics.maxConsecutiveWins).toBe(3);
    expect(metrics.maxConsecutiveLosses).toBe(2);
    expect(metrics.avgHoldingMinutes).toBe(26);
    expect(metrics.totalBrokerageCharges).toBe(200);
    expect(metrics.totalSlippageImpact).toBe(100);
    expect(metrics.totalCostImpact).toBe(300);
    expect(metrics.netPnl).toBe(950);

    // Filter by Market Condition = RANGE_BOUND & Direction = SHORT -> 2 trades
    const filtered = filterPortfolioTrades(sampleTrades, {
      ...DEFAULT_PERFORMANCE_FILTERS,
      direction: 'SHORT',
      marketCondition: 'RANGE_BOUND',
    });
    expect(filtered.length).toBe(2);
    expect(filtered.every((t) => t.symbol === 'HDFCBANK')).toBe(true);
  });

  it('evaluates all 7 Paper-to-Live Readiness pillars strictly as informational', () => {
    const report = evaluatePaperToLiveReadiness({
      journal: [],
      executionLog: [],
      capitalConfig: DEFAULT_AUTO_CAPITAL_CONFIG,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      latestPortfolioBacktest: null,
    });

    expect(report.pillars.length).toBe(7);
    expect(report.verdictLabel).toBe('NOT_READY_YET');
    expect(report.disclaimer.toLowerCase()).toContain('informational only');
  });
});
describe('Phase 15 — Secure Broker Order Management, Idempotency, Timeout Reconciliation & Governance', () => {
  it('blocks direct strategy calls without a CentralExecutionController lock token and keeps live execution disabled in Phase 15', () => {
    brokerOrderManager.resetForTests();
    executionLockManager.clearUncertainState();

    // 1. Direct strategy call (missing controller token) -> MUST BE BLOCKED
    const directRes = brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      centralControllerToken: null,
      symbol: 'RELIANCE',
      side: 'BUY',
      orderType: 'LIMIT',
      product: 'INTRADAY',
      quantity: 10,
      price: 1300,
      confirmedByUser: true,
    });
    expect(directRes.accepted).toBe(false);
    expect(directRes.code).toBe('DIRECT_STRATEGY_CALL_BLOCKED');

    // 2. F&O invalid lot size (NIFTY 50 lot is 75; qty 50 must fail lot-size validation)
    const badLot = brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      centralControllerToken: 'lock-test-token-1',
      symbol: 'NIFTY 50',
      side: 'BUY',
      orderType: 'LIMIT',
      product: 'INTRADAY',
      quantity: 50,
      price: 140,
      isFno: true,
      confirmedByUser: true,
    });
    expect(badLot.accepted).toBe(false);
    expect(badLot.code).toBe('VALIDATION_FAILED');
    expect(badLot.message).toContain('lot size');

    // 3. Valid Central Controller intent passes validation, generates unique clientOrderId, and stays locked in Phase 15
    const cid = brokerOrderManager.generateUniqueClientOrderId('upstox');
    const validRes = brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      clientOrderId: cid,
      centralControllerToken: 'lock-test-token-2',
      symbol: 'NIFTY 50',
      side: 'BUY',
      orderType: 'LIMIT',
      product: 'INTRADAY',
      quantity: 75,
      price: 140,
      isFno: true,
      confirmedByUser: true,
    });
    expect(validRes.accepted).toBe(false);
    expect(validRes.code).toBe('PHASE_15_LIVE_EXECUTION_LOCKED');
    expect(validRes.state).toBe('VALIDATED');
    expect(validRes.entry?.clientOrderId).toBe(cid);

    // 4. Duplicate idempotency check blocks same clientOrderId
    const dupRes = brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      clientOrderId: cid,
      centralControllerToken: 'lock-test-token-3',
      symbol: 'NIFTY 50',
      side: 'BUY',
      orderType: 'LIMIT',
      product: 'INTRADAY',
      quantity: 75,
      price: 140,
      isFno: true,
      confirmedByUser: true,
    });
    expect(dupRes.code).toBe('DUPLICATE_IDEMPOTENCY_BLOCK');
  });

  it('locks ExecutionLockManager on order timeout and blocks retries until broker order book reconciliation clears it', () => {
    brokerOrderManager.resetForTests();
    executionLockManager.clearUncertainState();

    const cid = brokerOrderManager.generateUniqueClientOrderId('fyers');
    brokerOrderManager.submitControlledIntent({
      brokerId: 'fyers',
      clientOrderId: cid,
      centralControllerToken: 'lock-test-fyers-1',
      symbol: 'SBIN',
      side: 'BUY',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: 10,
      confirmedByUser: true,
    });

    // Simulate network timeout on broker submission
    const timedOut = brokerOrderManager.recordSubmissionTimeout(cid, 'FYERS API timed out after 8000ms');
    expect(timedOut?.state).toBe('TIMEOUT_UNCERTAIN');
    expect(executionLockManager.getState().uncertainExecutionBlocked).toBe(true);

    // Attempt retry before reconciling -> MUST BE BLOCKED
    const retryBlocked = brokerOrderManager.submitControlledIntent({
      brokerId: 'fyers',
      clientOrderId: brokerOrderManager.generateUniqueClientOrderId('fyers'),
      centralControllerToken: 'lock-test-fyers-2',
      symbol: 'ICICIBANK',
      side: 'BUY',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: 5,
      confirmedByUser: true,
    });
    expect(retryBlocked.code).toBe('RECONCILIATION_REQUIRED');

    // Reconcile against broker order book where the timed-out order actually executed!
    const rec = brokerOrderManager.reconcileWithBrokerOrders('fyers', [
      {
        brokerOrderId: 'FY-998877',
        clientOrderId: cid,
        symbol: 'SBIN',
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 10,
        status: 'COMPLETE',
        message: 'Filled on NSE',
        timestamp: new Date().toISOString(),
      },
    ]);
    expect(rec.foundOnBrokerCount).toBe(1);
    expect(rec.remainingUncertainCount).toBe(0);
    expect(executionLockManager.getState().uncertainExecutionBlocked).toBe(false);
    expect(brokerOrderManager.listEntries('fyers')[0].state).toBe('COMPLETE');
    expect(brokerOrderManager.listEntries('fyers')[0].brokerOrderId).toBe('FY-998877');
  });
});
describe('Phase 16 — Controlled Live Trading Preparation, 12-Point Live Validation & Execution Safety', () => {
  const fullCompliance = {
    officialBrokerApiVerified: true,
    sebiAlgoTaggingReviewed: true,
    staticIpAndHostingVerified: true,
    orderRateLimitsUnderstood: true,
    manualKillSwitchAndRiskAccepted: true,
  };

  const activeLiveConfig = {
    ...DEFAULT_LIVE_MODE_CONFIG,
    enabled: true,
    confirmedAccountUserId: 'UP123456',
    confirmedAccountName: 'Test Trader',
    liveCapital: 100000,
    maxAllocationPctPerTrade: 50,
    maxRiskPctPerTrade: 2,
    maxDailyLossRs: 3000,
    maxWeeklyLossRs: 8000,
    maxSimultaneousPositions: 1,
    maxDailyCompletedEntries: 3,
    emergencyStopNewOrders: false,
    allowEntryWithPartialFill: false,
    activationPhraseConfirmed: true,
    activatedAt: '2026-12-18T04:00:00Z',
    complianceChecklist: fullCompliance,
  };

  const activeBrokerStatus = {
    brokerId: 'upstox',
    brokerName: 'Upstox Official Broker API (v2/v3)',
    credentialsConfigured: true,
    liveTradingFlagEnabled: true,
    connected: true,
    authorizedForLiveOrders: true,
    autoTradingEnabled: false,
    lastCheckedAt: '2026-12-18T05:00:00Z',
    message: 'Connected',
  };

  const activeProfile = {
    brokerId: 'upstox' as const,
    userId: 'UP123456',
    userName: 'Test Trader',
    email: 'trader@example.com',
    exchanges: ['NSE', 'NFO'],
    products: ['I', 'D'],
    orderTypes: ['MARKET', 'LIMIT'],
    isActive: true,
    asOf: '2026-12-18T05:00:00Z',
  };

  const activeFunds = {
    brokerId: 'upstox' as const,
    equityAvailableMargin: 80000,
    equityUsedMargin: 0,
    equityPayin: 0,
    commodityAvailableMargin: 0,
    totalAvailableMargin: 80000,
    asOf: '2026-12-18T05:00:00Z',
  };

  it('keeps Live Mode disabled by default and blocks activation without full SEBI/broker compliance', () => {
    expect(DEFAULT_LIVE_MODE_CONFIG.enabled).toBe(false);
    expect(isLiveComplianceComplete(DEFAULT_LIVE_MODE_CONFIG)).toBe(false);

    const defCheck = liveExecutionSafetyController.evaluateExecutionMode(
      'LIVE',
      true,
      activeBrokerStatus,
      DEFAULT_LIVE_MODE_CONFIG
    );
    expect(defCheck.effectiveMode).toBe('PAPER');
    expect(defCheck.liveBlocked).toBe(true);

    // Missing one SEBI compliance item -> still blocked
    const partialCompliance = liveExecutionSafetyController.evaluateExecutionMode(
      'LIVE',
      true,
      activeBrokerStatus,
      {
        ...activeLiveConfig,
        complianceChecklist: { ...fullCompliance, sebiAlgoTaggingReviewed: false },
      }
    );
    expect(partialCompliance.effectiveMode).toBe('PAPER');
    expect(partialCompliance.liveBlocked).toBe(true);

    // All explicit conditions satisfied -> LIVE authorized
    const okLive = liveExecutionSafetyController.evaluateExecutionMode(
      'LIVE',
      true,
      activeBrokerStatus,
      activeLiveConfig
    );
    expect(okLive.effectiveMode).toBe('LIVE');
    expect(okLive.liveBlocked).toBe(false);
  });

  it('passes all 12 Mandatory Live Validation checks when conditions are clean and blocks every unsafe fault', () => {
    const now = new Date('2026-12-18T05:00:00Z'); // 10:30 IST (market open)
    const openSession = getIndianMarketSession(now);
    const cleanSafety = controlledLiveTradingEngine.evaluateSafetyStatus({
      liveConfig: activeLiveConfig,
      brokerPositions: [],
      brokerOrders: [],
      uncertainOrderCount: 0,
      restartCheckpoint: null,
      currentBootId: 'boot-1',
    });

    const baseInput = {
      liveConfig: activeLiveConfig,
      brokerStatus: activeBrokerStatus,
      brokerProfile: activeProfile,
      brokerFunds: activeFunds,
      brokerPositions: [],
      brokerOrders: [],
      safetyStatus: cleanSafety,
      sessionInfo: openSession,
      isOnline: true,
      symbol: 'RELIANCE',
      side: 'BUY' as const,
      quantity: 20,
      entryPrice: 1300,
      stopLoss: 1280,
      isFno: false,
      dataFreshness: 'LIVE' as const,
      signalGeneratedAt: new Date(now.getTime() - 60000).toISOString(),
      queueRevalidatedAt: new Date(now.getTime() - 10000).toISOString(),
      dailyCompletedLiveEntries: 0,
      dailyLiveRealizedPnl: 0,
      weeklyLiveRealizedPnl: 0,
      now,
    };

    // 1. Clean 12/12 pass
    const passRes = controlledLiveTradingEngine.evaluateMandatoryLiveValidation(baseInput);
    expect(passRes.gates.length).toBe(12);
    expect(passRes.valid).toBe(true);

    // 2. Non-LIVE data (DEMO / DELAYED) -> fails Gate 2
    const staleRes = controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
      ...baseInput,
      dataFreshness: 'DELAYED',
    });
    expect(staleRes.valid).toBe(false);
    expect(staleRes.gates.find((g) => g.key === 'MARKET_DATA_FRESH')?.passed).toBe(false);

    // 3. Emergency Stop-All-New-Orders active -> fails Gate 11
    const stopRes = controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
      ...baseInput,
      liveConfig: { ...activeLiveConfig, emergencyStopNewOrders: true },
    });
    expect(stopRes.valid).toBe(false);
    expect(stopRes.gates.find((g) => g.key === 'RISK_LIMITS_SATISFIED')?.passed).toBe(false);

    // 4. Daily limit (3/3) exhausted -> fails Gate 9
    const dailyRes = controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
      ...baseInput,
      dailyCompletedLiveEntries: 3,
    });
    expect(dailyRes.valid).toBe(false);
    expect(dailyRes.gates.find((g) => g.key === 'DAILY_TRADE_LIMIT_OK')?.passed).toBe(false);

    // 5. Insufficient broker margin -> fails Gate 10
    const marginRes = controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
      ...baseInput,
      brokerFunds: { ...activeFunds, equityAvailableMargin: 5000 },
    });
    expect(marginRes.valid).toBe(false);
    expect(marginRes.gates.find((g) => g.key === 'CAPITAL_AND_MARGIN_SUFFICIENT')?.passed).toBe(false);
  });

  it('treats partially filled entries as active exposure, detects broker mismatches & enforces restart reconciliation', () => {
    const now = new Date('2026-12-18T05:00:00Z');
    const openSession = getIndianMarketSession(now);

    // A. Partially filled broker order MUST be treated as active exposure blocking new entry
    const partialSafety = controlledLiveTradingEngine.evaluateSafetyStatus({
      liveConfig: activeLiveConfig,
      brokerPositions: [],
      brokerOrders: [
        {
          brokerOrderId: 'UP-PF-1',
          clientOrderId: 'CID-PF-1',
          symbol: 'SBIN',
          side: 'BUY',
          orderType: 'LIMIT',
          quantity: 50,
          filledQuantity: 20,
          status: 'PARTIALLY_FILLED',
          message: 'Partial fill',
          timestamp: now.toISOString(),
        },
      ],
      uncertainOrderCount: 0,
      restartCheckpoint: null,
      currentBootId: 'boot-2',
    });
    expect(partialSafety.partialFillExposureActive).toBe(true);
    expect(partialSafety.hasBlockingFault).toBe(true);

    const partialBlocked = controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
      liveConfig: activeLiveConfig,
      brokerStatus: activeBrokerStatus,
      brokerProfile: activeProfile,
      brokerFunds: activeFunds,
      brokerPositions: [],
      brokerOrders: [],
      safetyStatus: partialSafety,
      sessionInfo: openSession,
      isOnline: true,
      symbol: 'RELIANCE',
      side: 'BUY',
      quantity: 10,
      entryPrice: 1300,
      stopLoss: 1280,
      dataFreshness: 'LIVE',
      signalGeneratedAt: now.toISOString(),
      queueRevalidatedAt: now.toISOString(),
      dailyCompletedLiveEntries: 0,
      dailyLiveRealizedPnl: 0,
      weeklyLiveRealizedPnl: 0,
      now,
    });
    expect(partialBlocked.valid).toBe(false);
    expect(partialBlocked.gates.find((g) => g.key === 'NO_OPEN_POSITION')?.passed).toBe(false);

    // B. Application restart during open position + Broker-position mismatch -> blocks Gate 8
    const mismatchSafety = controlledLiveTradingEngine.evaluateSafetyStatus({
      liveConfig: activeLiveConfig,
      brokerPositions: [
        { symbol: 'ICICIBANK', quantity: 30, averagePrice: 1300, lastPrice: 1305, pnl: 150, product: 'I' },
      ],
      brokerOrders: [],
      uncertainOrderCount: 0,
      restartCheckpoint: {
        id: 'active_live_checkpoint',
        bootId: 'old-boot-before-restart',
        brokerId: 'upstox',
        expectedOpenPositions: [{ symbol: 'ICICIBANK', quantity: 20, side: 'BUY' }],
        pendingClientOrderIds: [],
        reconciledAfterBoot: false,
        updatedAt: '2026-12-18T04:45:00Z',
      },
      currentBootId: 'new-boot-after-restart',
    });
    expect(mismatchSafety.restartReconciliationRequired).toBe(true);
    expect(mismatchSafety.positionMismatches.length).toBe(1);
    expect(mismatchSafety.positionMismatches[0].localExpectedQty).toBe(20);
    expect(mismatchSafety.positionMismatches[0].brokerActualQty).toBe(30);

    // C. Never assume API ACK = filled: BrokerOrderManager explicit live intent returns SUBMITTED (not COMPLETE)
    brokerOrderManager.resetForTests();
    executionLockManager.clearUncertainState();
    const submitted = brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      centralControllerToken: 'lock-p16-1',
      symbol: 'RELIANCE',
      side: 'BUY',
      orderType: 'LIMIT',
      product: 'INTRADAY',
      quantity: 10,
      price: 1300,
      confirmedByUser: true,
      explicitLiveAuthorization: true,
      complianceConfirmed: true,
    });
    expect(submitted.accepted).toBe(true);
    expect(submitted.state).toBe('SUBMITTED');
  });
});
describe('Worker-Only Endpoint Resolution & URL Normalization', () => {
  it('normalizes pasted Worker/Backend URLs and routes Worker-Only Mode cleanly when Backend URL is blank', () => {
    expect(normalizeEndpointUrl('imw-option-chain.test.workers.dev/')).toBe('https://imw-option-chain.test.workers.dev');
    expect(normalizeEndpointUrl('  https://my-worker.workers.dev/// ')).toBe('https://my-worker.workers.dev');
    expect(normalizeEndpointUrl('localhost:4000/')).toBe('http://localhost:4000');
    expect(normalizeEndpointUrl('')).toBe('');

    // Worker-Only Mode: empty backend URL + valid Worker URL -> resolves directly to Worker URL
    expect(resolveEffectiveApiUrl('', 'imw-option-chain.test.workers.dev/')).toBe('https://imw-option-chain.test.workers.dev');
    // Backend override takes precedence when explicitly entered
    expect(resolveEffectiveApiUrl('https://api.example.com/', 'https://imw-option-chain.test.workers.dev')).toBe('https://api.example.com');
  });
});
describe('v2.1.0 — Live Candle Forming, IST Bucket Alignment & Spot Index Signal Strategies', () => {
  it('updates forming candle OHLCV in-place within same 5m bucket and spawns new bar on bucket rollover', () => {
    const t0920Utc = Math.floor(Date.parse('2026-12-18T03:50:00Z') / 1000);
    expect(alignCandleBucketTime(t0920Utc + 120, '5m')).toBe(t0920Utc);

    const baseBars = [
      { time: t0920Utc, open: 24800, high: 24810, low: 24795, close: 24805, volume: 0 },
    ];

    const r1 = applyLiveTickToCandles(
      baseBars,
      { price: 24822.4, timestampSec: t0920Utc + 120, volumeDelta: 0 },
      '5m'
    );
    expect(r1.isNewBar).toBe(false);
    expect(r1.candles.length).toBe(1);
    expect(r1.formingBar.open).toBe(24800);
    expect(r1.formingBar.high).toBe(24822.4);
    expect(r1.formingBar.low).toBe(24795);
    expect(r1.formingBar.close).toBe(24822.4);

    const r2 = applyLiveTickToCandles(
      r1.candles,
      { price: 24826.15, timestampSec: t0920Utc + 305, volumeDelta: 0 },
      '5m'
    );
    expect(r2.isNewBar).toBe(true);
    expect(r2.candles.length).toBe(2);
    expect(r2.formingBar.time).toBe(t0920Utc + 300);
    expect(r2.formingBar.open).toBe(24826.15);

    const cd = getCandleCountdownText('5m', (t0920Utc + 120) * 1000);
    expect(cd).toBe('03:00');

    const demoTick = simulateDemoLiveTick(24800, 'NIFTY 50', 1, true);
    expect(demoTick.price).toBeGreaterThan(24700);
    expect(demoTick.volumeDelta).toBe(0);
  });

  it('evaluates all 11 signal strategies on zero-volume Spot Indices (NIFTY 50, BANK NIFTY, SENSEX, FINNIFTY, MIDCAP NIFTY) without liquidity rejection', () => {
    const dataset = buildDemoScannerDataset('5m');
    const spotItems = dataset.items.filter((i) => i.isSpotIndex);
    expect(spotItems.length).toBe(5);
    expect(spotItems.map((s) => s.symbol)).toEqual(
      expect.arrayContaining(['NIFTY 50', 'BANK NIFTY', 'SENSEX', 'FINNIFTY', 'MIDCAP NIFTY'])
    );

    const openSession = getIndianMarketSession(new Date('2026-12-18T05:00:00Z'));
    const signals = evaluateSignalEngine({
      items: spotItems,
      timeframe: '5m',
      benchmarkChangePercent: dataset.benchmarkChangePercent,
      sessionInfo: openSession,
      config: DEFAULT_SIGNAL_ENGINE_CONFIG,
      isDemoMode: true,
    });

    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => s.isSpotIndex === true)).toBe(true);
    for (const sig of signals) {
      const liqGate = sig.rejectionChecklist.find((g) => g.code === 'UNSUITABLE_LIQUIDITY');
      expect(liqGate?.failed).toBe(false);
    }
  });
});
describe('v2.2.0 — IST X-Axis Time Bar Formatters & Upstox V3 Real-Time Protobuf Decoder', () => {
  it('formats chart X-axis tick marks and crosshair tooltips strictly in Asia/Kolkata IST instead of UTC', () => {
    const openUtc = Math.floor(Date.parse('2026-12-18T03:45:00Z') / 1000) as UTCTimestamp;
    const closeUtc = Math.floor(Date.parse('2026-12-18T09:55:00Z') / 1000) as UTCTimestamp;

    expect(formatIstTickMark(openUtc, TickMarkType.Time, true)).toBe('09:15');
    expect(formatIstTickMark(closeUtc, TickMarkType.Time, true)).toBe('15:25');
    expect(formatIstCrosshairTime(openUtc, true)).toContain('09:15');
    expect(formatIstCrosshairTime(openUtc, true)).toContain('IST');
    expect(formatIstTickMark(openUtc, TickMarkType.DayOfMonth, false)).toContain('18');
  });

  it('decodes Upstox MarketDataFeedV3 LTPC ticks from both binary Protobuf frames and JSON frames', () => {
    const encodeDoubleField = (fieldNum: number, val: number): number[] => {
      const buf = new ArrayBuffer(8);
      new DataView(buf).setFloat64(0, val, true);
      return [(fieldNum << 3) | 1, ...Array.from(new Uint8Array(buf))];
    };
    const encodeLenField = (fieldNum: number, bytes: number[]): number[] => [
      (fieldNum << 3) | 2,
      bytes.length,
      ...bytes,
    ];

    const ltpcBytes = [...encodeDoubleField(1, 24865.5), ...encodeDoubleField(4, 24700.0)];
    const feedBytes = encodeLenField(1, ltpcBytes);
    const keyBytes = Array.from(new TextEncoder().encode('NSE_INDEX|Nifty 50'));
    const mapEntry = [...encodeLenField(1, keyBytes), ...encodeLenField(2, feedBytes)];
    const frameBytes = new Uint8Array(encodeLenField(2, mapEntry));

    const binDecoded = decodeUpstoxV3FeedFrame(frameBytes.buffer);
    expect(binDecoded.length).toBe(1);
    expect(binDecoded[0].instrumentKey).toBe('NSE_INDEX|Nifty 50');
    expect(binDecoded[0].ltp).toBe(24865.5);
    expect(binDecoded[0].cp).toBe(24700);

    const jsonDecoded = decodeUpstoxV3FeedFrame(
      JSON.stringify({
        feeds: {
          'NSE_EQ|INE002A01018': { ltpc: { ltp: 1302.45, ltt: '1766039400000', ltq: '250', cp: 1290.0 } },
        },
      })
    );
    expect(jsonDecoded.length).toBe(1);
    expect(jsonDecoded[0].ltp).toBe(1302.45);
    expect(jsonDecoded[0].ltq).toBe(250);
  });
});
