import { describe, expect, it } from 'vitest';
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
import { DEFAULT_AUTO_CAPITAL_CONFIG, DEFAULT_AUTO_STRATEGIES } from '../config/autoTradingConfig';
import {
  capitalAllocationManager,
  centralExecutionController,
  computeIstWindowOpeningRange,
  dailyTradeLimitManager,
  liveExecutionSafetyController,
  multiStrategyEngine,
  signalValidator,
} from '../services/autoTrading';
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

    // Risk per unit = ₹10, max risk = ₹200 -> qty = 20 shares (cost ₹2,000 <= ₹10,000 allocation)
    const eqSize = capitalAllocationManager.calculatePositionSize({
      entryPrice: 100,
      stopLoss: 90,
      lotSize: 1,
      config: DEFAULT_AUTO_CAPITAL_CONFIG,
      snapshot: snap,
    });
    expect(eqSize.allowed).toBe(true);
    expect(eqSize.quantity).toBe(20);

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
    const dataset = buildDemoScannerDataset('5m');
    const openSession = getIndianMarketSession(new Date('2026-12-18T05:00:00Z'));
    const sigs = evaluateSignalEngine({
      items: dataset.items.slice(0, 12),
      timeframe: '5m',
      benchmarkChangePercent: dataset.benchmarkChangePercent,
      sessionInfo: openSession,
      config: DEFAULT_SIGNAL_ENGINE_CONFIG,
      isDemoMode: true,
    }).filter((s) => s.status === 'CONFIRMED');

    expect(sigs.length).toBeGreaterThan(0);
    const sampleSig = { ...sigs[0], symbol: 'HDFCBANK', direction: 'BULLISH' as const, entryPrice: 1700, stopLoss: 1685, target1: 1730, rrT1: 2.0, qualityScore: 84 };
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
        exitReason: 'TARGET_1',
        grossPnl: 150,
        chargesEstimate: 12,
        netPnl: 138,
        rMultiple: 0.92,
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
