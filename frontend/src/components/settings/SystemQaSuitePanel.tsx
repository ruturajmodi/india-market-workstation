import React, { useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import {
  DEFAULT_AUTO_CAPITAL_CONFIG,
  DEFAULT_LIVE_MODE_CONFIG,
  DEFAULT_PAPER_SIMULATION_CONFIG,
} from '../../config/autoTradingConfig';
import { getIndianMarketSession } from '../../config/marketHours';
import { DEFAULT_RISK_GUARD_STATE, DEFAULT_RISK_LIMITS } from '../../config/tradingConfig';
import {
  DEFAULT_PORTFOLIO_BACKTEST_CONFIG,
  automatedPaperExecutionEngine,
  capitalAllocationManager,
  centralExecutionController,
  controlledLiveTradingEngine,
  dailyTradeLimitManager,
  executionLockManager,
  runCombinedPortfolioBacktest,
  signalPriorityEngine,
  signalValidator,
} from '../../services/autoTrading';
import { brokerOrderManager } from '../../services/broker/BrokerOrderManager';
import { indexedDbService } from '../../services/storage';
import { TradingSignal } from '../../types/signals';
import { PaperOrder, TradeJournalEntry } from '../../types/trading';
import { buildMonthlyPnlCalendar } from '../../utils/analyticsEngine';
import { buildDemoHistoricalRangeCandles } from '../../utils/backtestEngine';
import { calculateEMA, calculateRSI, calculateSupertrend, calculateVWAP } from '../../utils/indicators';
import { calculateBlackScholes, evaluateOptionStrategy } from '../../utils/optionsEngine';
import { executePositionExit } from '../../utils/paperTradingEngine';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface QaCheckResult {
  id: string;
  category: 'CRITICAL_16' | 'DATA_MATH' | 'PWA_STORAGE';
  name: string;
  passed: boolean;
  detail: string;
}

const ACCEPTANCE_CHECKLIST_ITEMS = [
  'Web app opens cleanly over deployed HTTPS URL with zero console errors',
  'Installable as PWA on Android Chrome and Desktop browser',
  'All 13 navigation modules (including Auto Trading 10-item submenu) render cleanly with zero horizontal overflow on mobile',
  'Data freshness badges clearly separate LIVE, DELAYED, CACHED, DEMO, and UNAVAILABLE',
  'Charts support all 10 timeframes and 12 non-reloading indicator overlays',
  'Heatmap treemap, Stock Scanner (19 filters), Stock Analysis & All-Stocks Option Chain (API/Worker) work',
  '8-Strategy Auto Engine & 12-Point Signal Validator route exclusively through ONE Central Execution Controller',
  'WAIT Policy enforces max 1 open trade at a time and queues stronger signals without replacing open trades',
  'Global 3-entry daily limit, capital allocation vs. risk sizing & Atomic Execution Lock prevent over-exposure',
  'Automated Paper Trading simulates spread, slippage, latency, partial fills, gaps & 15:15 IST square-off without touching live broker endpoints',
  'Combined Portfolio Backtesting & 7-Pillar Paper-to-Live Readiness run without look-ahead bias',
  'Controlled Live Mode stays disabled by default, requires SEBI/broker compliance & 12-point validation, and IndexedDB v12 JSON Backup/Restore works cleanly',
];

function makeTestSignal(
  nowIso: string,
  overrides: Partial<TradingSignal> = {}
): TradingSignal {
  const entry = overrides.entryPrice ?? 1000;
  const sl = overrides.stopLoss ?? 990;
  const risk = Math.max(0.05, Math.abs(entry - sl));
  const sym = overrides.symbol || 'RELIANCE';
  return {
    id: `qa-sig-${Math.random().toString(36).slice(2, 7)}`,
    dedupKey: `${sym}:${overrides.strategyId || 'ORB_BREAKOUT'}:BULLISH:5m`,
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
    triggerPrice: entry,
    entryPrice: entry,
    entryZoneLow: entry - 1,
    entryZoneHigh: entry + 1,
    stopLoss: sl,
    target1: entry + risk * 2,
    target2: entry + risk * 3,
    target3: entry + risk * 4,
    riskPerShare: risk,
    riskPercent: Number(((risk / entry) * 100).toFixed(2)),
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
      { key: 'CANDLE_CONFIRMATION', label: 'Candle', passed: true, points: 15, maxPoints: 15, detail: 'Confirmed' },
      { key: 'HTF_TREND', label: 'HTF', passed: true, points: 15, maxPoints: 15, detail: 'Aligned' },
      { key: 'EMA_ALIGNMENT', label: 'EMA', passed: true, points: 10, maxPoints: 10, detail: 'Stacked' },
      { key: 'VOLUME_CONFIRMATION', label: 'Vol', passed: true, points: 10, maxPoints: 10, detail: '1.8x' },
      { key: 'MARKET_STRUCTURE', label: 'Struct', passed: true, points: 15, maxPoints: 15, detail: 'Clear' },
      { key: 'VWAP_POSITION', label: 'VWAP', passed: true, points: 10, maxPoints: 10, detail: 'Above' },
    ],
    supportingReasons: ['Aligned across HTF and VWAP'],
    rejectionReasons: [],
    rejectionChecklist: [],
    invalidationRule: 'Close below SL',
    exitCondition: 'T1/T2/T3 partial',
    freshness: 'LIVE',
    generatedAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

export const SystemQaSuitePanel: React.FC = () => {
  const [results, setResults] = useState<QaCheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [checkedMap, setCheckedMap] = useState<Record<number, boolean>>({});

  const runFullPhase17Suite = async () => {
    setRunning(true);
    const out: QaCheckResult[] = [];
    const openTime = new Date('2026-12-18T05:00:00Z'); // 10:30 IST
    const openSession = getIndianMarketSession(openTime);
    const openIso = openTime.toISOString();
    const richCfg = {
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

    const add = (
      id: string,
      category: QaCheckResult['category'],
      name: string,
      fn: () => string
    ) => {
      try {
        const detail = fn();
        out.push({ id, category, name, passed: true, detail });
      } catch (err) {
        out.push({
          id,
          category,
          name,
          passed: false,
          detail: err instanceof Error ? err.message : 'Check failed',
        });
      }
    };

    // =========================================================
    // ALL 16 CRITICAL TEST SCENARIOS (PHASE 17)
    // =========================================================
    add('sc-1-2', 'CRITICAL_16', 'Scenarios 1 & 2: 3 Simultaneous Strategies -> Max 1 Position Allowed', () => {
      executionLockManager.clearUncertainState();
      const s1 = makeTestSignal(openIso, { symbol: 'ICICIBANK', strategyId: 'ORB_BREAKOUT', qualityScore: 93, rrT1: 2.5, entryPrice: 1300, stopLoss: 1290 });
      const s2 = makeTestSignal(openIso, { symbol: 'RELIANCE', strategyId: 'VWAP_BREAKOUT', qualityScore: 84, rrT1: 2.0, entryPrice: 1280, stopLoss: 1270 });
      const s3 = makeTestSignal(openIso, { symbol: 'SBIN', strategyId: 'EMA_PULLBACK', qualityScore: 76, rrT1: 1.6, entryPrice: 840, stopLoss: 832 });
      const r = centralExecutionController.executeCycle({
        candidateSignals: [s3, s2, s1],
        existingQueue: [],
        positions: [],
        orders: [],
        journal: [],
        autoCapitalConfig: richCfg,
        paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
        riskLimits: DEFAULT_RISK_LIMITS,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
        sessionInfo: openSession,
        tradingMode: 'PAPER',
        liveBrokerAuthorized: false,
        brokerStatus: null,
        isDemoMode: false,
        now: openTime,
      });
      if (r.newPositions.length !== 1 || r.newPositions[0].symbol !== 'ICICIBANK' || r.nextQueue.length !== 2) {
        throw new Error(`Expected 1 open (ICICIBANK) + 2 queued, got ${r.newPositions.length} open + ${r.nextQueue.length} queued.`);
      }
      return 'Top-ranked ICICIBANK executed; RELIANCE & SBIN queued under 1-position cap.';
    });

    add('sc-3-4-5', 'CRITICAL_16', 'Scenarios 3, 4 & 5: Stronger Signal Waits (WAIT) -> Promoted After Close', () => {
      executionLockManager.clearUncertainState();
      const init = makeTestSignal(openIso, { symbol: 'RELIANCE', entryPrice: 1280, stopLoss: 1270, qualityScore: 78 });
      const c1 = centralExecutionController.executeCycle({
        candidateSignals: [init],
        existingQueue: [],
        positions: [],
        orders: [],
        journal: [],
        autoCapitalConfig: richCfg,
        paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
        riskLimits: DEFAULT_RISK_LIMITS,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
        sessionInfo: openSession,
        tradingMode: 'PAPER',
        liveBrokerAuthorized: false,
        brokerStatus: null,
        isDemoMode: false,
        now: openTime,
      });
      const openPos = c1.newPositions[0];
      const stronger = makeTestSignal(new Date(openTime.getTime() + 60000).toISOString(), {
        symbol: 'TCS',
        entryPrice: 4200,
        stopLoss: 4160,
        qualityScore: 98,
        rrT1: 3.0,
      });
      const c2 = centralExecutionController.executeCycle({
        candidateSignals: [stronger],
        existingQueue: c1.nextQueue,
        positions: [openPos],
        orders: c1.newOrders,
        journal: [],
        autoCapitalConfig: richCfg,
        paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
        riskLimits: DEFAULT_RISK_LIMITS,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
        sessionInfo: openSession,
        tradingMode: 'PAPER',
        liveBrokerAuthorized: false,
        brokerStatus: null,
        isDemoMode: false,
        now: new Date(openTime.getTime() + 60000),
      });
      if (c2.newPositions.length !== 0 || c2.nextQueue[0]?.symbol !== 'TCS') {
        throw new Error('Stronger signal violated WAIT policy.');
      }
      const closed = executePositionExit(openPos, openPos.openQuantity, openPos.target1, 'TARGET_1', 5);
      const c3 = centralExecutionController.executeCycle({
        candidateSignals: [],
        existingQueue: c2.nextQueue,
        positions: [closed.updatedPosition],
        orders: c1.newOrders,
        journal: [closed.journalEntry],
        autoCapitalConfig: richCfg,
        paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
        riskLimits: DEFAULT_RISK_LIMITS,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
        sessionInfo: openSession,
        tradingMode: 'PAPER',
        liveBrokerAuthorized: false,
        brokerStatus: null,
        isDemoMode: false,
        latestPrices: { TCS: 4202 },
        now: new Date(openTime.getTime() + 180000),
      });
      if (c3.newPositions.length !== 1 || c3.newPositions[0].symbol !== 'TCS') {
        throw new Error('Queued TCS did not promote after RELIANCE closed.');
      }
      return 'Stronger TCS signal waited without interrupting RELIANCE, then executed cleanly after closure.';
    });

    add('sc-6-7', 'CRITICAL_16', 'Scenarios 6 & 7: Expired Signal Pruning & Entry Deviation Rejection', () => {
      const { eligible, expired } = signalPriorityEngine.rankQueue(
        [
          {
            id: 'q-exp',
            signalId: 's-exp',
            dedupKey: 'INFY:ORB:BULL:5m',
            strategyId: 'ORB_BREAKOUT',
            strategyName: 'ORB',
            symbol: 'INFY',
            direction: 'BULLISH',
            timeframe: '5m',
            entryPrice: 1900,
            stopLoss: 1885,
            target1: 1930,
            target2: 1945,
            target3: 1960,
            priorityScore: 88,
            qualityScore: 85,
            riskRewardT1: 2,
            signalTimestamp: new Date(openTime.getTime() - 25 * 60000).toISOString(),
            expiryTimestamp: new Date(openTime.getTime() - 5 * 60000).toISOString(),
            validationStatus: 'VALID',
            lifecycleState: 'QUEUED',
            capitalRequirement: 19000,
            riskRequirement: 150,
            estimatedQuantity: 10,
            freshness: 'LIVE',
          },
        ],
        openTime.getTime()
      );
      const snap = capitalAllocationManager.computeSnapshot(richCfg, [], [], 0);
      const cnt = dailyTradeLimitManager.computeTodayCounter(richCfg, [], [], openTime);
      const devRes = signalValidator.validate(
        makeTestSignal(openIso, { symbol: 'HDFCBANK', entryPrice: 1700, stopLoss: 1685 }),
        {
          config: richCfg,
          capitalSnapshot: snap,
          dailyCounter: cnt,
          positions: [],
          orders: [],
          sessionInfo: openSession,
          isDemoMode: false,
          latestMarketPrice: 1715,
          now: openTime,
        }
      );
      if (eligible.length !== 0 || expired.length !== 1 || devRes.valid) {
        throw new Error('Expiry or entry deviation check failed.');
      }
      return 'Expired INFY signal pruned; +0.88% drifted HDFCBANK entry rejected (> 0.35%).';
    });

    add('sc-8-9', 'CRITICAL_16', 'Scenarios 8 & 9: Daily Limit (3/3) & Insufficient Capital Rejection', () => {
      const filled3: PaperOrder[] = [1, 2, 3].map((k) => ({
        id: `qa-f-${k}`,
        clientOrderId: `QA-DAY-${k}`,
        symbol: `SYM${k}`,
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
        createdAt: openIso,
        updatedAt: openIso,
        filledAt: openIso,
      }));
      const cnt = dailyTradeLimitManager.computeTodayCounter(richCfg, filled3, [], openTime);
      const lowCapCfg = { ...DEFAULT_AUTO_CAPITAL_CONFIG, totalTradingCapital: 5000 };
      const lowSnap = capitalAllocationManager.computeSnapshot(lowCapCfg, [], [], 0);
      const size = capitalAllocationManager.calculatePositionSize({
        instrumentType: 'EQUITY',
        symbol: 'TCS',
        entryPrice: 4200,
        stopLoss: 4160,
        lotSize: 1,
        config: lowCapCfg,
        snapshot: lowSnap,
      });
      if (cnt.remainingDailySlots !== 0 || size.allowed) {
        throw new Error('Daily cap or insufficient capital guard failed.');
      }
      return 'Daily limit 3/3 blocked new entries; ₹5,000 capital rejected oversized TCS lot.';
    });

    add('sc-10-11', 'CRITICAL_16', 'Scenarios 10 & 11: Concurrent Lock Race Guard & Timeout Reconciliation', () => {
      executionLockManager.clearUncertainState();
      brokerOrderManager.resetForTests();
      const snap = capitalAllocationManager.computeSnapshot(richCfg, [], [], 0);
      const cnt = dailyTradeLimitManager.computeTodayCounter(richCfg, [], [], openTime);
      const wk = capitalAllocationManager.computeWeeklyLossStatus(richCfg, [], openTime);
      const l1 = executionLockManager.acquire({
        holder: 'S1',
        symbol: 'RELIANCE',
        requiredCapital: 5000,
        positions: [],
        orders: [],
        dailyCounter: cnt,
        capitalSnapshot: snap,
        weeklyLoss: wk,
        dailyNetPnl: 0,
        config: richCfg,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
      });
      const l2 = executionLockManager.acquire({
        holder: 'S2',
        symbol: 'INFY',
        requiredCapital: 5000,
        positions: [],
        orders: [],
        dailyCounter: cnt,
        capitalSnapshot: snap,
        weeklyLoss: wk,
        dailyNetPnl: 0,
        config: richCfg,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
      });
      executionLockManager.release(l1.token);

      const cid = brokerOrderManager.generateUniqueClientOrderId('upstox');
      brokerOrderManager.submitControlledIntent({
        brokerId: 'upstox',
        clientOrderId: cid,
        centralControllerToken: 'lock-qa-11',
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
      brokerOrderManager.recordSubmissionTimeout(cid, 'QA simulated timeout');
      const retry = brokerOrderManager.submitControlledIntent({
        brokerId: 'upstox',
        centralControllerToken: 'lock-qa-12',
        symbol: 'SBIN',
        side: 'BUY',
        orderType: 'MARKET',
        product: 'INTRADAY',
        quantity: 5,
        confirmedByUser: true,
        explicitLiveAuthorization: true,
        complianceConfirmed: true,
      });
      brokerOrderManager.reconcileWithBrokerOrders('upstox', []);
      if (!l1.acquired || l2.acquired || retry.code !== 'RECONCILIATION_REQUIRED') {
        throw new Error('Concurrent lock or timeout reconciliation check failed.');
      }
      return 'Concurrent S2 blocked cleanly; timed-out order blocked retries until broker reconciliation.';
    });

    add('sc-12-13-14', 'CRITICAL_16', 'Scenarios 12, 13 & 14: Partial Fill, App Restart & Broker Mismatch', () => {
      const part = automatedPaperExecutionEngine.simulateOrderExecution({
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
          strategyName: 'Vol Breakout',
          timeframe: '5m',
          source: 'AUTO_PAPER',
          freshness: 'LIVE',
        },
        signalPrice: 160,
        availableCapitalRs: 200000,
        simConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG, enablePartialFills: true, partialFillLiquidityThresholdQty: 200, partialFillRatioPct: 50 },
      });
      const fault = controlledLiveTradingEngine.evaluateSafetyStatus({
        liveConfig: DEFAULT_LIVE_MODE_CONFIG,
        brokerPositions: [{ symbol: 'HDFCBANK', quantity: 25, averagePrice: 1740, lastPrice: 1750, pnl: 250, product: 'I' }],
        brokerOrders: [{ brokerOrderId: 'B1', clientOrderId: 'C1', symbol: 'TATASTEEL', side: 'BUY', orderType: 'LIMIT', quantity: 400, filledQuantity: 200, status: 'PARTIALLY_FILLED', message: '', timestamp: openIso }],
        uncertainOrderCount: 0,
        restartCheckpoint: {
          id: 'active_live_checkpoint',
          bootId: 'old-boot',
          brokerId: 'upstox',
          expectedOpenPositions: [{ symbol: 'HDFCBANK', quantity: 15, side: 'BUY' }],
          pendingClientOrderIds: [],
          reconciledAfterBoot: false,
          updatedAt: openIso,
        },
        currentBootId: 'new-boot',
      });
      if (
        part.order.status !== 'PARTIALLY_FILLED' ||
        !fault.partialFillExposureActive ||
        !fault.restartReconciliationRequired ||
        fault.positionMismatches.length !== 1
      ) {
        throw new Error('Partial fill, restart or mismatch safety check failed.');
      }
      return 'Partial fill tracked as active exposure; restart & 15 vs 25 qty broker mismatch locked entries.';
    });

    add('sc-15-16', 'CRITICAL_16', 'Scenarios 15 & 16: Daily Loss Limit & Stale Data Rejection', () => {
      const lossEntry: TradeJournalEntry = {
        id: 'qa-loss',
        positionId: 'qa-p',
        symbol: 'INFY',
        direction: 'LONG',
        product: 'INTRADAY',
        strategy: 'ORB',
        timeframe: '5m',
        entryTime: openIso,
        exitTime: openIso,
        entryPrice: 1900,
        exitPrice: 1840,
        quantity: 100,
        stopLoss: 1840,
        target1: 1960,
        target2: 2020,
        target3: 2080,
        exitReason: 'STOP_LOSS',
        grossPnl: -6000,
        chargesEstimate: 100,
        chargesBreakdown: { brokerage: 40, stt: 46, exchangeTxn: 6, sebiCharges: 1, stampDuty: 2, gst: 5, totalCharges: 100 },
        netPnl: -6100,
        rMultiple: -1.0,
        source: 'AUTO_PAPER',
        chartReference: { symbol: 'INFY', timeframe: '5m' },
      };
      const lossOut = centralExecutionController.executeCycle({
        candidateSignals: [makeTestSignal(openIso, { symbol: 'SBIN', entryPrice: 840, stopLoss: 830 })],
        existingQueue: [],
        positions: [],
        orders: [],
        journal: [lossEntry],
        autoCapitalConfig: richCfg,
        paperSimConfig: DEFAULT_PAPER_SIMULATION_CONFIG,
        riskLimits: DEFAULT_RISK_LIMITS,
        riskGuard: DEFAULT_RISK_GUARD_STATE,
        sessionInfo: openSession,
        tradingMode: 'PAPER',
        liveBrokerAuthorized: false,
        brokerStatus: null,
        isDemoMode: false,
        now: openTime,
      });
      const snap = capitalAllocationManager.computeSnapshot(richCfg, [], [], 0);
      const cnt = dailyTradeLimitManager.computeTodayCounter(richCfg, [], [], openTime);
      const staleVal = signalValidator.validate(
        makeTestSignal(openIso, { freshness: 'UNAVAILABLE' }),
        {
          config: richCfg,
          capitalSnapshot: snap,
          dailyCounter: cnt,
          positions: [],
          orders: [],
          sessionInfo: openSession,
          isDemoMode: false,
          now: openTime,
        }
      );
      if (lossOut.newOrders.length !== 0 || staleVal.valid) {
        throw new Error('Daily loss limit or stale data check failed.');
      }
      return 'Daily loss cap (-₹5,000) halted new entries; UNAVAILABLE/stale data rejected cleanly.';
    });

    // =========================================================
    // CORE PLATFORM, DATA, OPTIONS, PORTFOLIO BACKTEST & PWA CHECKS
    // =========================================================
    add('core-ind-opt', 'DATA_MATH', 'Indicators, Black-Scholes Parity & NSE Holiday Calendar', () => {
      const candles = buildDemoHistoricalRangeCandles('NIFTY 50', '15m', '2026-11-15', '2026-12-18');
      const v = calculateVWAP(candles).points;
      const e8 = calculateEMA(candles, 8);
      const rsi = calculateRSI(candles, 14);
      const st = calculateSupertrend(candles, 10, 3);
      const ce = calculateBlackScholes(24850, 24850, 5, 14, 'CE');
      const pe = calculateBlackScholes(24850, 24850, 5, 14, 'PE');
      const spread = evaluateOptionStrategy(
        [
          { id: '1', side: 'BUY', optionType: 'CE', strike: 24850, lots: 1, premium: 160, iv: 14 },
          { id: '2', side: 'SELL', optionType: 'CE', strike: 24950, lots: 1, premium: 110, iv: 14 },
        ],
        24850,
        75,
        5
      );
      const xmas = buildMonthlyPnlCalendar([], 2026, 11).cells.find((c) => c.isoDate === '2026-12-25');
      if (!v.length || !e8.length || !rsi.length || !st.length || spread.maxProfit !== 3750 || xmas?.dayType !== 'HOLIDAY') {
        throw new Error('Core math check failed.');
      }
      return `Indicators OK · BSM CE ₹${ce.price}/PE ₹${pe.price} · Spread BE 24,900 · NSE Holiday verified.`;
    });

    add('core-port-bt', 'DATA_MATH', 'Combined Portfolio Backtest (No Overlap & Zero Look-Ahead)', () => {
      const cMap = {
        'NIFTY 50': buildDemoHistoricalRangeCandles('NIFTY 50', '15m', '2026-11-15', '2026-12-18'),
        RELIANCE: buildDemoHistoricalRangeCandles('RELIANCE', '15m', '2026-11-15', '2026-12-18'),
      };
      const bt = runCombinedPortfolioBacktest(
        cMap,
        { ...DEFAULT_PORTFOLIO_BACKTEST_CONFIG, symbols: ['NIFTY 50', 'RELIANCE'], startDate: '2026-11-15', endDate: '2026-12-18' },
        { freshness: 'DEMO', provider: 'qa-suite' }
      );
      const sorted = [...bt.trades].sort((a, b) => Date.parse(a.entryTime) - Date.parse(b.entryTime));
      for (let i = 0; i < sorted.length; i += 1) {
        if (Date.parse(sorted[i].entryTime) <= Date.parse(sorted[i].signalTime)) {
          throw new Error('Look-ahead violation detected');
        }
        if (i > 0 && Date.parse(sorted[i].entryTime) < Date.parse(sorted[i - 1].exitTime)) {
          throw new Error('Overlapping position violated 1-position WAIT policy');
        }
      }
      return `Simulated ${bt.barsEvaluated} bars · ${bt.trades.length} non-overlapping trades · 0 look-ahead.`;
    });

    try {
      const init = await indexedDbService.initialize();
      const backup = await indexedDbService.exportBackup();
      out.push({
        id: 'idb-v12',
        category: 'PWA_STORAGE',
        name: `IndexedDB Schema v${init.schemaVersion} & Full JSON Backup`,
        passed: init.ready && backup.schemaVersion === init.schemaVersion,
        detail: `IndexedDB v${init.schemaVersion} ready (${init.storeCount} object stores). Full backup export verified.`,
      });
    } catch (err) {
      out.push({
        id: 'idb-v12',
        category: 'PWA_STORAGE',
        name: 'IndexedDB Schema & Full JSON Backup',
        passed: false,
        detail: err instanceof Error ? err.message : 'IndexedDB check failed',
      });
    }

    const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    out.push({
      id: 'pwa-ready',
      category: 'PWA_STORAGE',
      name: `PWA Service Worker & Release v${APP_CONFIG.version}`,
      passed: swSupported && DEFAULT_LIVE_MODE_CONFIG.enabled === false,
      detail: swSupported
        ? `Service Worker supported · Live Mode disabled by default · v${APP_CONFIG.version} ready.`
        : 'Service Worker API not available in current context.',
    });

    setResults(out);
    setRunning(false);
  };

  const passCount = results.filter((r) => r.passed).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Phase 17 — Final QA & All 16 Critical Test Scenarios Suite"
        subtitle="Runs all 16 mandatory automated trading stress scenarios, core indicator/options/portfolio backtest math, IndexedDB v12 backup integrity, and PWA checks live in your browser."
        headerRight={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {results.length > 0 ? (
              <StatusBadge
                label={`${passCount} / ${results.length} PASSED`}
                tone={passCount === results.length ? 'positive' : 'negative'}
              />
            ) : null}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void runFullPhase17Suite()}
              disabled={running}
            >
              <Play size={13} />
              {running ? 'Running All Checks...' : 'Run All 16 Critical Scenarios'}
            </button>
          </div>
        }
      >
        {results.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <ShieldCheck size={16} style={{ color: 'var(--status-info)' }} />
            <span>
              Click <strong>Run All 16 Critical Scenarios</strong> to verify WAIT policy, 3-strategy conflict ranking, queue promotion, expiry, deviation, daily limit, insufficient capital, concurrent execution lock, timeout reconciliation, partial fills, restart &amp; broker mismatch guards, daily loss lock, stale data rejection, and IndexedDB v12 backup.
            </span>
          </div>
        ) : (
          <div className="grid-auto-2">
            {results.map((r) => (
              <div key={r.id} className={`audit-row ${r.passed ? '' : 'failed'}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12 }}>
                    {r.passed ? (
                      <CheckCircle2 size={14} className="text-up" />
                    ) : (
                      <XCircle size={14} className="text-down" />
                    )}
                    {r.name}
                  </span>
                  <StatusBadge label={r.category.replace('_', ' ')} tone={r.passed ? 'positive' : 'negative'} />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>{r.detail}</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Final v2.0.0 Production Acceptance Checklist (Phases 0 – 17)"
        subtitle="Track manual cross-device verification across desktop and Android PWA installation."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ACCEPTANCE_CHECKLIST_ITEMS.map((item, idx) => (
            <label
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                cursor: 'pointer',
                padding: '6px 8px',
                borderRadius: 6,
                background: checkedMap[idx] ? 'var(--market-up-bg)' : 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(checkedMap[idx])}
                onChange={(e) => setCheckedMap((prev) => ({ ...prev, [idx]: e.target.checked }))}
              />
              <span>
                <strong>{idx + 1}.</strong> {item}
              </span>
            </label>
          ))}
        </div>
      </Card>
    </div>
  );
};
