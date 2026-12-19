import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTO_CAPITAL_CONFIG,
  DEFAULT_LIVE_MODE_CONFIG,
  DEFAULT_PAPER_SIMULATION_CONFIG,
} from '../config/autoTradingConfig';
import { getIndianMarketSession } from '../config/marketHours';
import { DEFAULT_RISK_GUARD_STATE, DEFAULT_RISK_LIMITS } from '../config/tradingConfig';
import {
  automatedPaperExecutionEngine,
  capitalAllocationManager,
  centralExecutionController,
  controlledLiveTradingEngine,
  dailyTradeLimitManager,
  executionLockManager,
  signalPriorityEngine,
  signalValidator,
} from '../services/autoTrading';
import { brokerOrderManager } from '../services/broker/BrokerOrderManager';
import { TradingSignal } from '../types/signals';
import { PaperOrder, TradeJournalEntry } from '../types/trading';
import { executePositionExit } from '../utils/paperTradingEngine';

const OPEN_TIME = new Date('2026-12-18T05:00:00Z'); // 10:30 IST (NSE Regular Session Open)
const OPEN_SESSION = getIndianMarketSession(OPEN_TIME);

const RICH_CAPITAL_CONFIG = {
  ...DEFAULT_AUTO_CAPITAL_CONFIG,
  totalTradingCapital: 500000,
  maxAllocationPctPerTrade: 50,
  maxRiskPctPerTrade: 2,
  maxDailyLossRs: 5000,
  maxWeeklyLossRs: 15000,
  maxSimultaneousPositions: 1,
  maxDailyCompletedEntries: 3,
  signalExpiryMinutes: 15,
  maxEntryDeviationPct: 0.35,
};

function makeSignal(overrides: Partial<TradingSignal> = {}): TradingSignal {
  const entryPrice = overrides.entryPrice ?? 1000;
  const stopLoss = overrides.stopLoss ?? 990;
  const risk = Math.max(0.05, Math.abs(entryPrice - stopLoss));
  const nowIso = overrides.generatedAt ?? OPEN_TIME.toISOString();
  const sym = overrides.symbol || 'RELIANCE';
  return {
    id: `sig-${Math.random().toString(36).slice(2, 8)}`,
    dedupKey: `${sym}:${overrides.strategyId || 'ORB_BREAKOUT'}:${overrides.direction || 'BULLISH'}:5m`,
    symbol: sym,
    stockName: sym,
    sectorName: 'NIFTY ENERGY',
    isFno: true,
    strategyId: 'ORB_BREAKOUT',
    strategyName: 'ORB Breakout',
    direction: 'BULLISH',
    status: 'CONFIRMED',
    signalTimeframe: '5m',
    confirmationTimeframe: '15m',
    isProvisional: false,
    triggerPrice: entryPrice,
    entryPrice,
    entryZoneLow: entryPrice - 1,
    entryZoneHigh: entryPrice + 1,
    stopLoss,
    target1: entryPrice + risk * 2,
    target2: entryPrice + risk * 3,
    target3: entryPrice + risk * 4,
    riskPerShare: risk,
    riskPercent: Number(((risk / entryPrice) * 100).toFixed(2)),
    rrT1: 2.0,
    rrT2: 3.0,
    rrT3: 4.0,
    tickSize: 0.05,
    atr14: Math.max(8, Number((risk * 0.85).toFixed(2))),
    qualityScore: 84,
    qualityGrade: 'A',
    slBasis: 'ATR + Structure',
    targetsBasis: '2R / 3R / 4R',
    confirmations: [
      { key: 'CANDLE_CONFIRMATION', label: 'Candle Confirmation', passed: true, points: 15, maxPoints: 15, detail: 'Confirmed close' },
      { key: 'HTF_TREND', label: 'HTF Trend', passed: true, points: 15, maxPoints: 15, detail: 'Aligned' },
      { key: 'EMA_ALIGNMENT', label: 'EMA Alignment', passed: true, points: 10, maxPoints: 10, detail: 'Stacked' },
      { key: 'VOLUME_CONFIRMATION', label: 'Volume Confirmation', passed: true, points: 10, maxPoints: 10, detail: '1.8x avg' },
      { key: 'MARKET_STRUCTURE', label: 'Market Structure', passed: true, points: 15, maxPoints: 15, detail: 'Clean headroom' },
      { key: 'VWAP_POSITION', label: 'VWAP Position', passed: true, points: 10, maxPoints: 10, detail: 'Above VWAP' },
    ],
    supportingReasons: ['Clean multi-pillar alignment'],
    rejectionReasons: [],
    rejectionChecklist: [],
    invalidationRule: 'Close below SL',
    exitCondition: 'T1/T2/T3 partial + trailing SL',
    freshness: 'LIVE',
    generatedAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

describe('Phase 17 — All 16 Critical Test Scenarios', () => {
  it('Scenarios 1 & 2: Three strategies generate signals simultaneously -> Only ONE highest-priority position is allowed', () => {
    executionLockManager.clearUncertainState();
    const sigOrb = makeSignal({
      id: 'sig-1-orb',
      symbol: 'ICICIBANK',
      strategyId: 'ORB_BREAKOUT',
      strategyName: '9:30–9:35 ORB',
      entryPrice: 1300,
      stopLoss: 1290,
      qualityScore: 93,
      rrT1: 2.5,
    });
    const sigVwap = makeSignal({
      id: 'sig-2-vwap',
      symbol: 'RELIANCE',
      strategyId: 'VWAP_BREAKOUT',
      strategyName: 'VWAP Breakout',
      entryPrice: 1280,
      stopLoss: 1270,
      qualityScore: 84,
      rrT1: 2.0,
    });
    const sigEma = makeSignal({
      id: 'sig-3-ema',
      symbol: 'SBIN',
      strategyId: 'EMA_PULLBACK',
      strategyName: 'EMA 8/13 Pullback',
      entryPrice: 840,
      stopLoss: 832,
      qualityScore: 76,
      rrT1: 1.6,
    });

    const out = centralExecutionController.executeCycle({
      candidateSignals: [sigEma, sigVwap, sigOrb], // Deliberately unsorted input
      existingQueue: [],
      positions: [],
      orders: [],
      journal: [],
      autoCapitalConfig: RICH_CAPITAL_CONFIG,
      paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: OPEN_SESSION,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: false,
      now: OPEN_TIME,
    });

    expect(out.newPositions.length).toBe(1);
    expect(out.newPositions[0].symbol).toBe('ICICIBANK'); // Highest priority executed
    expect(out.nextQueue.length).toBe(2); // Remaining 2 queued under WAIT policy
    expect(out.nextQueue[0].symbol).toBe('RELIANCE');
    expect(out.nextQueue[1].symbol).toBe('SBIN');
  });

  it('Scenarios 3, 4 & 5: Stronger signal waits without replacing open trade; when current trade closes, queue re-evaluates & promotes top valid signal', () => {
    executionLockManager.clearUncertainState();
    const initialSig = makeSignal({
      id: 'sig-open-1',
      symbol: 'RELIANCE',
      strategyId: 'VWAP_BREAKOUT',
      strategyName: 'VWAP Breakout',
      entryPrice: 1280,
      stopLoss: 1270,
      qualityScore: 78,
      rrT1: 1.8,
    });

    // Open initial trade (RELIANCE)
    const c1 = centralExecutionController.executeCycle({
      candidateSignals: [initialSig],
      existingQueue: [],
      positions: [],
      orders: [],
      journal: [],
      autoCapitalConfig: RICH_CAPITAL_CONFIG,
      paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: OPEN_SESSION,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: false,
      now: OPEN_TIME,
    });
    expect(c1.newPositions.length).toBe(1);
    const openPos = c1.newPositions[0];

    // Scenario 3 & 4: Stronger signal (qualityScore 98, rrT1 3.0) arrives while RELIANCE is open
    const strongerSig = makeSignal({
      id: 'sig-stronger-98',
      symbol: 'TCS',
      strategyId: 'ORB_BREAKOUT',
      strategyName: '9:30–9:35 ORB',
      entryPrice: 4200,
      stopLoss: 4160,
      qualityScore: 98,
      rrT1: 3.0,
      generatedAt: new Date(OPEN_TIME.getTime() + 60000).toISOString(),
    });

    const c2 = centralExecutionController.executeCycle({
      candidateSignals: [strongerSig],
      existingQueue: c1.nextQueue,
      positions: [openPos],
      orders: c1.newOrders,
      journal: [],
      autoCapitalConfig: RICH_CAPITAL_CONFIG,
      paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: OPEN_SESSION,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: false,
      now: new Date(OPEN_TIME.getTime() + 60000),
    });

    // Stronger signal MUST wait without replacing RELIANCE
    expect(c2.newOrders.length).toBe(0);
    expect(c2.newPositions.length).toBe(0);
    expect(openPos.status).toBe('OPEN');
    expect(c2.nextQueue.length).toBe(1);
    expect(c2.nextQueue[0].symbol).toBe('TCS');
    expect(c2.nextQueue[0].lifecycleState).toBe('WAITING_POSITION_CLOSE');

    // Scenario 5: Current position (RELIANCE) closes -> Queue is re-evaluated & TCS executes!
    const { updatedPosition: closedReliance, journalEntry } = executePositionExit(
      openPos,
      openPos.openQuantity,
      openPos.target1,
      'TARGET_1',
      5
    );

    const c3 = centralExecutionController.executeCycle({
      candidateSignals: [],
      existingQueue: c2.nextQueue,
      positions: [closedReliance],
      orders: c1.newOrders,
      journal: [journalEntry],
      autoCapitalConfig: RICH_CAPITAL_CONFIG,
      paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: OPEN_SESSION,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: false,
      latestPrices: { TCS: 4202 }, // Within 0.35% deviation
      now: new Date(OPEN_TIME.getTime() + 180000),
    });

    expect(c3.newPositions.length).toBe(1);
    expect(c3.newPositions[0].symbol).toBe('TCS');
    expect(c3.nextQueue.length).toBe(0);
  });

  it('Scenario 6: Expired signals are removed from the Priority Queue', () => {
    const expiredItem = {
      id: 'q-exp-1',
      signalId: 's-exp',
      dedupKey: 'INFY:ORB_BREAKOUT:BULLISH:5m',
      strategyId: 'ORB_BREAKOUT' as const,
      strategyName: 'ORB Breakout',
      symbol: 'INFY',
      direction: 'BULLISH' as const,
      timeframe: '5m' as const,
      entryPrice: 1900,
      stopLoss: 1885,
      target1: 1930,
      target2: 1945,
      target3: 1960,
      priorityScore: 90,
      qualityScore: 88,
      riskRewardT1: 2.0,
      signalTimestamp: new Date(OPEN_TIME.getTime() - 25 * 60000).toISOString(),
      expiryTimestamp: new Date(OPEN_TIME.getTime() - 5 * 60000).toISOString(), // Expired 5m ago
      validationStatus: 'VALID' as const,
      lifecycleState: 'QUEUED' as const,
      capitalRequirement: 19000,
      riskRequirement: 150,
      estimatedQuantity: 10,
      freshness: 'LIVE' as const,
    };

    const { eligible, expired } = signalPriorityEngine.rankQueue([expiredItem], OPEN_TIME.getTime());
    expect(eligible.length).toBe(0);
    expect(expired.length).toBe(1);
    expect(expired[0].lifecycleState).toBe('EXPIRED');
  });

  it('Scenario 7: Price moves beyond the permitted entry deviation -> Signal rejected before execution', () => {
    const sig = makeSignal({ symbol: 'HDFCBANK', entryPrice: 1700, stopLoss: 1685 });
    const snap = capitalAllocationManager.computeSnapshot(RICH_CAPITAL_CONFIG, [], [], 0);
    const counter = dailyTradeLimitManager.computeTodayCounter(RICH_CAPITAL_CONFIG, [], [], OPEN_TIME);

    const val = signalValidator.validate(sig, {
      config: RICH_CAPITAL_CONFIG, // maxEntryDeviationPct = 0.35%
      capitalSnapshot: snap,
      dailyCounter: counter,
      positions: [],
      orders: [],
      sessionInfo: OPEN_SESSION,
      isDemoMode: false,
      latestMarketPrice: 1715, // +0.88% deviation > 0.35%
      now: OPEN_TIME,
    });
    expect(val.valid).toBe(false);
    expect(val.gates.find((g) => g.key === 'ENTRY_DEVIATION')?.passed).toBe(false);
  });

  it('Scenario 8: Daily trade limit (3 completed entries) is reached -> Further entries blocked', () => {
    const filled3: PaperOrder[] = [1, 2, 3].map((idx) => ({
      id: `f-${idx}`,
      clientOrderId: `CID-DAY-${idx}`,
      symbol: `STOCK${idx}`,
      side: 'BUY',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: 10,
      requestedPrice: 500,
      filledPrice: 500,
      slippageApplied: 0,
      stopLoss: 490,
      target1: 520,
      target2: 530,
      target3: 540,
      trailingSlEnabled: true,
      strategyName: 'ORB',
      timeframe: '5m',
      source: 'AUTO_PAPER',
      status: 'FILLED',
      createdAt: OPEN_TIME.toISOString(),
      updatedAt: OPEN_TIME.toISOString(),
      filledAt: OPEN_TIME.toISOString(),
    }));

    const out = centralExecutionController.executeCycle({
      candidateSignals: [makeSignal({ symbol: 'LT', entryPrice: 3600, stopLoss: 3570 })],
      existingQueue: [],
      positions: [],
      orders: filled3,
      journal: [],
      autoCapitalConfig: RICH_CAPITAL_CONFIG,
      paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: OPEN_SESSION,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: false,
      now: OPEN_TIME,
    });

    expect(out.newOrders.length).toBe(0);
    expect(out.dailyCounter.remainingDailySlots).toBe(0);
  });

  it('Scenario 9: Available capital is insufficient -> Trade rejected', () => {
    const smallCap = { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 5000, maxAllocationPctPerTrade: 50, maxRiskPctPerTrade: 1 };
    const snap = capitalAllocationManager.computeSnapshot(smallCap, [], [], 0);
    // Max allocation ₹2,500, max risk ₹50; TCS at ₹4,200 cannot afford even 1 share
    const size = capitalAllocationManager.calculatePositionSize({
      instrumentType: 'EQUITY',
      symbol: 'TCS',
      entryPrice: 4200,
      stopLoss: 4160,
      lotSize: 1,
      config: smallCap,
      snapshot: snap,
    });
    expect(size.allowed).toBe(false);
    expect(size.quantity).toBe(0);
  });

  it('Scenario 10: Two strategies attempt execution simultaneously -> Atomic Execution Lock prevents race condition', () => {
    executionLockManager.clearUncertainState();
    const snap = capitalAllocationManager.computeSnapshot(RICH_CAPITAL_CONFIG, [], [], 0);
    const cnt = dailyTradeLimitManager.computeTodayCounter(RICH_CAPITAL_CONFIG, [], [], OPEN_TIME);
    const wk = capitalAllocationManager.computeWeeklyLossStatus(RICH_CAPITAL_CONFIG, [], OPEN_TIME);

    const lock1 = executionLockManager.acquire({
      holder: 'ORB_Strategy',
      symbol: 'RELIANCE',
      requiredCapital: 10000,
      positions: [],
      orders: [],
      dailyCounter: cnt,
      capitalSnapshot: snap,
      weeklyLoss: wk,
      dailyNetPnl: 0,
      config: RICH_CAPITAL_CONFIG,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
    });
    expect(lock1.acquired).toBe(true);

    const lock2 = executionLockManager.acquire({
      holder: 'VWAP_Strategy',
      symbol: 'INFY',
      requiredCapital: 10000,
      positions: [],
      orders: [],
      dailyCounter: cnt,
      capitalSnapshot: snap,
      weeklyLoss: wk,
      dailyNetPnl: 0,
      config: RICH_CAPITAL_CONFIG,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
    });
    expect(lock2.acquired).toBe(false);
    expect(lock2.reason).toContain('Race condition prevented');

    executionLockManager.release(lock1.token);
  });

  it('Scenario 11: An order times out -> Marked TIMEOUT_UNCERTAIN & blocks retries until broker reconciliation', () => {
    brokerOrderManager.resetForTests();
    executionLockManager.clearUncertainState();

    const cid = brokerOrderManager.generateUniqueClientOrderId('upstox');
    brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      clientOrderId: cid,
      centralControllerToken: 'lock-sc11-1',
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

    const timedOut = brokerOrderManager.recordSubmissionTimeout(cid, 'HTTP 504 timeout');
    expect(timedOut?.state).toBe('TIMEOUT_UNCERTAIN');

    const retryAttempt = brokerOrderManager.submitControlledIntent({
      brokerId: 'upstox',
      centralControllerToken: 'lock-sc11-2',
      symbol: 'SBIN',
      side: 'BUY',
      orderType: 'MARKET',
      product: 'INTRADAY',
      quantity: 10,
      confirmedByUser: true,
      explicitLiveAuthorization: true,
      complianceConfirmed: true,
    });
    expect(retryAttempt.code).toBe('RECONCILIATION_REQUIRED');

    const rec = brokerOrderManager.reconcileWithBrokerOrders('upstox', []);
    expect(rec.remainingUncertainCount).toBe(0);
    expect(executionLockManager.getState().uncertainExecutionBlocked).toBe(false);
  });

  it('Scenario 12: Partial order fill occurs -> Treated as active exposure blocking new entries', () => {
    // Paper partial fill
    const paperPartial = automatedPaperExecutionEngine.simulateOrderExecution({
      request: {
        symbol: 'TATASTEEL',
        side: 'BUY',
        orderType: 'MARKET',
        product: 'INTRADAY',
        quantity: 400,
        marketPrice: 160,
        stopLoss: 156,
        target1: 168,
        target2: 172,
        target3: 176,
        trailingSlEnabled: true,
        strategyName: 'Volume Breakout',
        timeframe: '5m',
        source: 'AUTO_PAPER',
        freshness: 'LIVE',
      },
      signalPrice: 160,
      availableCapitalRs: 200000,
      simConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG, enablePartialFills: true, partialFillLiquidityThresholdQty: 200, partialFillRatioPct: 50 },
    });
    expect(paperPartial.order.status).toBe('PARTIALLY_FILLED');
    expect(paperPartial.position?.openQuantity).toBe(200);

    // Live safety partial fill blocks new entries
    const liveSafety = controlledLiveTradingEngine.evaluateSafetyStatus({
      liveConfig: { ...DEFAULT_LIVE_MODE_CONFIG, allowEntryWithPartialFill: false },
      brokerPositions: [],
      brokerOrders: [
        {
          brokerOrderId: 'UP-PART-1',
          clientOrderId: 'CID-PART-1',
          symbol: 'TATASTEEL',
          side: 'BUY',
          orderType: 'LIMIT',
          quantity: 400,
          filledQuantity: 200,
          status: 'PARTIALLY_FILLED',
          message: 'Partially filled',
          timestamp: OPEN_TIME.toISOString(),
        },
      ],
      uncertainOrderCount: 0,
      restartCheckpoint: null,
      currentBootId: 'boot-sc12',
    });
    expect(liveSafety.partialFillExposureActive).toBe(true);
    expect(liveSafety.hasBlockingFault).toBe(true);
  });

  it('Scenarios 13 & 14: Application restarts during an open trade & Broker positions differ from local positions -> Blocks until reconciled', () => {
    const safety = controlledLiveTradingEngine.evaluateSafetyStatus({
      liveConfig: DEFAULT_LIVE_MODE_CONFIG,
      brokerPositions: [
        { symbol: 'HDFCBANK', quantity: 25, averagePrice: 1740, lastPrice: 1750, pnl: 250, product: 'I' },
      ],
      brokerOrders: [],
      uncertainOrderCount: 0,
      restartCheckpoint: {
        id: 'active_live_checkpoint',
        bootId: 'boot-before-crash',
        brokerId: 'upstox',
        expectedOpenPositions: [{ symbol: 'HDFCBANK', quantity: 15, side: 'BUY' }],
        pendingClientOrderIds: [],
        reconciledAfterBoot: false,
        updatedAt: '2026-12-18T04:40:00Z',
      },
      currentBootId: 'boot-after-restart',
    });

    expect(safety.restartReconciliationRequired).toBe(true); // Scenario 13
    expect(safety.positionMismatches.length).toBe(1);         // Scenario 14
    expect(safety.positionMismatches[0].localExpectedQty).toBe(15);
    expect(safety.positionMismatches[0].brokerActualQty).toBe(25);
    expect(safety.hasBlockingFault).toBe(true);
  });

  it('Scenario 15: Daily loss limit is reached -> New automated entries halted', () => {
    const lossEntry: TradeJournalEntry = {
      id: 'j-loss-15',
      positionId: 'p-loss-15',
      symbol: 'INFY',
      direction: 'LONG',
      product: 'INTRADAY',
      strategy: 'ORB Breakout',
      timeframe: '5m',
      entryTime: OPEN_TIME.toISOString(),
      exitTime: OPEN_TIME.toISOString(),
      entryPrice: 1900,
      exitPrice: 1845,
      quantity: 100,
      stopLoss: 1845,
      target1: 1960,
      target2: 2020,
      target3: 2080,
      exitReason: 'STOP_LOSS',
      grossPnl: -5500,
      chargesEstimate: 120,
      chargesBreakdown: { brokerage: 40, stt: 56, exchangeTxn: 8, sebiCharges: 1, stampDuty: 5, gst: 10, totalCharges: 120 },
      netPnl: -5620, // Exceeds maxDailyLossRs = 5000
      rMultiple: -1.02,
      source: 'AUTO_PAPER',
      chartReference: { symbol: 'INFY', timeframe: '5m' },
    };

    const out = centralExecutionController.executeCycle({
      candidateSignals: [makeSignal({ symbol: 'SBIN', entryPrice: 840, stopLoss: 830 })],
      existingQueue: [],
      positions: [],
      orders: [],
      journal: [lossEntry],
      autoCapitalConfig: RICH_CAPITAL_CONFIG,
      paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
      riskLimits: DEFAULT_RISK_LIMITS,
      riskGuard: DEFAULT_RISK_GUARD_STATE,
      sessionInfo: OPEN_SESSION,
      tradingMode: 'PAPER',
      liveBrokerAuthorized: false,
      brokerStatus: null,
      isDemoMode: false,
      now: OPEN_TIME,
    });

    expect(out.newOrders.length).toBe(0);
    expect(out.summary.message).toContain('Max daily loss');
  });

  it('Scenario 16: Market data becomes stale -> Signal rejected in both Paper & Live validators', () => {
    const staleSig = makeSignal({
      symbol: 'RELIANCE',
      freshness: 'UNAVAILABLE',
      generatedAt: new Date(OPEN_TIME.getTime() - 45 * 60000).toISOString(),
    });
    const snap = capitalAllocationManager.computeSnapshot(RICH_CAPITAL_CONFIG, [], [], 0);
    const cnt = dailyTradeLimitManager.computeTodayCounter(RICH_CAPITAL_CONFIG, [], [], OPEN_TIME);

    const paperVal = signalValidator.validate(staleSig, {
      config: RICH_CAPITAL_CONFIG,
      capitalSnapshot: snap,
      dailyCounter: cnt,
      positions: [],
      orders: [],
      sessionInfo: OPEN_SESSION,
      isDemoMode: false,
      now: OPEN_TIME,
    });
    expect(paperVal.valid).toBe(false);
    expect(paperVal.gates.find((g) => g.key === 'FRESH_DATA')?.passed).toBe(false);

    const liveVal = controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
      liveConfig: DEFAULT_LIVE_MODE_CONFIG,
      brokerStatus: null,
      brokerProfile: null,
      brokerFunds: null,
      brokerPositions: [],
      brokerOrders: [],
      safetyStatus: {
        restartReconciliationRequired: false,
        partialFillExposureActive: false,
        partialFillSymbols: [],
        uncertainOrdersCount: 0,
        positionMismatches: [],
        hasBlockingFault: false,
        blockingReasons: [],
      },
      sessionInfo: OPEN_SESSION,
      isOnline: true,
      symbol: 'RELIANCE',
      side: 'BUY',
      quantity: 10,
      entryPrice: 1300,
      stopLoss: 1280,
      dataFreshness: 'UNAVAILABLE',
      signalGeneratedAt: staleSig.generatedAt,
      queueRevalidatedAt: OPEN_TIME.toISOString(),
      dailyCompletedLiveEntries: 0,
      dailyLiveRealizedPnl: 0,
      weeklyLiveRealizedPnl: 0,
      now: OPEN_TIME,
    });
    expect(liveVal.valid).toBe(false);
    expect(liveVal.gates.find((g) => g.key === 'MARKET_DATA_FRESH')?.passed).toBe(false);
  });
});
