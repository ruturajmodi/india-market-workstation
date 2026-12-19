import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  automatedPaperExecutionEngine,
  capitalAllocationManager,
  centralExecutionController,
  dailyTradeLimitManager,
  executionLockManager,
  liveExecutionSafetyController,
  multiStrategyEngine,
} from '../services/autoTrading';
import { liveBrokerClient } from '../services/broker/liveBrokerClient';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import {
  AutoDailySessionCounter,
  AutoExecutionRecord,
  AutomationStatus,
  CentralCycleSummary,
  MultiStrategyEvaluatedCandidate,
  MultiStrategySummaryItem,
  QueuedAutoSignal,
  TradeLifecycleTransition,
} from '../types/autoTrading';
import { MarketSessionInfo, NormalizedCandle } from '../types/market';
import { UserPreferences } from '../types/preferences';
import {
  BrokerConnectionStatus,
  PaperOrder,
  PaperPosition,
  TradeJournalEntry,
} from '../types/trading';
import { buildDemoScannerDataset } from '../utils/demoMarketData';
import { computeTodayStats, executePositionExit } from '../utils/paperTradingEngine';

export type PaperStressScenario =
  | 'HIT_TP1'
  | 'HIT_SL'
  | 'GAP_PAST_SL'
  | 'STRATEGY_INVALIDATION'
  | 'SESSION_END_EXIT';

interface UseAutoTradingParams {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
}

export function useAutoTrading({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  isOnline,
}: UseAutoTradingParams) {
  const [positions, setPositions] = useState<PaperPosition[]>([]);
  const [orders, setOrders] = useState<PaperOrder[]>([]);
  const [journal, setJournal] = useState<TradeJournalEntry[]>([]);
  const [queue, setQueue] = useState<QueuedAutoSignal[]>([]);
  const [executionLog, setExecutionLog] = useState<AutoExecutionRecord[]>([]);
  const [lifecycleLog, setLifecycleLog] = useState<TradeLifecycleTransition[]>([]);
  const [dailyHistory, setDailyHistory] = useState<AutoDailySessionCounter[]>([]);
  const [brokerStatus, setBrokerStatus] = useState<BrokerConnectionStatus | null>(null);
  const [strategySummaries, setStrategySummaries] = useState<MultiStrategySummaryItem[]>([]);
  const [evaluatedCandidates, setEvaluatedCandidates] = useState<MultiStrategyEvaluatedCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [runningCycle, setRunningCycle] = useState(false);
  const [lastCycleSummary, setLastCycleSummary] = useState<CentralCycleSummary | null>(null);
  const [lockState, setLockState] = useState(() => executionLockManager.getState());
  const [notice, setNotice] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      await indexedDbService.initialize();
      const [pos, ord, jrn, q, log, lct, dStats] = await Promise.all([
        indexedDbService.getPaperPositions(),
        indexedDbService.getPaperOrders(),
        indexedDbService.getTradeJournal(),
        indexedDbService.getAutoTradingQueue(),
        indexedDbService.getAutoExecutionLog(),
        indexedDbService.getAutoLifecycleLog(),
        indexedDbService.getAutoDailyStats(),
      ]);
      setPositions(pos);
      setOrders(ord);
      setJournal(jrn);
      setQueue(q);
      setExecutionLog(log);
      setLifecycleLog(lct);
      setDailyHistory(dStats);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshBrokerStatus = useCallback(async () => {
    if (!isOnline) {
      setBrokerStatus(null);
      return;
    }
    try {
      const s = await liveBrokerClient.getStatus();
      setBrokerStatus(s);
    } catch {
      setBrokerStatus(null);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    void refreshBrokerStatus();
  }, [refreshBrokerStatus, preferences.apiBaseUrlOverride, preferences.workerBaseUrl]);

  const todayStats = useMemo(
    () => computeTodayStats(positions, journal, orders),
    [positions, journal, orders]
  );

  const capitalSnapshot = useMemo(
    () =>
      capitalAllocationManager.computeSnapshot(
        preferences.autoCapitalConfig,
        positions,
        orders,
        todayStats.allRealizedNet
      ),
    [preferences.autoCapitalConfig, positions, orders, todayStats.allRealizedNet]
  );

  const weeklyLoss = useMemo(
    () => capitalAllocationManager.computeWeeklyLossStatus(preferences.autoCapitalConfig, journal),
    [preferences.autoCapitalConfig, journal]
  );

  const dailyCounter = useMemo(
    () => dailyTradeLimitManager.computeTodayCounter(preferences.autoCapitalConfig, orders, journal),
    [preferences.autoCapitalConfig, orders, journal]
  );

  const safetyCheck = useMemo(
    () =>
      liveExecutionSafetyController.evaluateExecutionMode(
        preferences.tradingMode,
        preferences.liveBrokerAuthorized,
        brokerStatus,
        preferences.liveModeConfig
      ),
    [preferences.tradingMode, preferences.liveBrokerAuthorized, brokerStatus, preferences.liveModeConfig]
  );

  const openPositions = useMemo(
    () => positions.filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT'),
    [positions]
  );

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'PENDING' || o.status === 'PARTIALLY_FILLED'),
    [orders]
  );

  const automationStatus: AutomationStatus = useMemo(() => {
    if (preferences.riskGuardState.killSwitchActive) return 'KILL_SWITCH';
    if (
      todayStats.netDailyPnl <= -Math.abs(preferences.autoCapitalConfig.maxDailyLossRs) ||
      weeklyLoss.breached
    ) {
      return 'LOCKED_RISK';
    }
    if (preferences.riskGuardState.dailyLocked && !preferences.riskGuardState.manualOverrideActive) {
      return 'LOCKED_RISK';
    }
    if (dailyCounter.remainingDailySlots <= 0) return 'LOCKED_DAILY_LIMIT';
    if (!preferences.autoTradingEnabled) return 'PAUSED';
    return openPositions.length > 0 || queue.length > 0 ? 'RUNNING' : 'IDLE';
  }, [
    preferences.riskGuardState,
    preferences.autoCapitalConfig.maxDailyLossRs,
    preferences.autoTradingEnabled,
    todayStats.netDailyPnl,
    weeklyLoss.breached,
    dailyCounter.remainingDailySlots,
    openPositions.length,
    queue.length,
  ]);

  const rejectedTodayCount = useMemo(
    () =>
      executionLog.filter(
        (r) =>
          r.sessionDateIst === dailyCounter.sessionDateIst &&
          (r.action === 'REJECTED_VALIDATION' ||
            r.action === 'REJECTED_CAPITAL' ||
            r.action === 'REJECTED_DAILY_LIMIT')
      ).length,
    [executionLog, dailyCounter.sessionDateIst]
  );

  /**
   * Phase 13 Complete Automated Paper Trading Workflow:
   * Market Data -> Position Manager (SL/TP1/TP2/TP3/Trailing/Invalidation/Session-End) ->
   * Multi-Strategy Engine (8 Strategies) -> 12-Point Signal Validator ->
   * Central Execution Controller (WAIT Policy + Priority Queue + Capital + Daily Limit + Atomic Lock) ->
   * AutomatedPaperExecutionEngine (Spread, Slippage, Latency, Partial Fills, Gaps) -> Trade Journal.
   */
  const runCentralEvaluationCycle = useCallback(async () => {
    if (runningCycle) return;
    setRunningCycle(true);
    setNotice(null);

    try {
      const tf = preferences.defaultTimeframe;
      const dataset = preferences.demoModeEnabled
        ? buildDemoScannerDataset(tf)
        : isOnline
        ? await marketDataManager.getScannerDataset(tf, undefined, true)
        : null;

      if (!dataset || !dataset.available) {
        setNotice(
          'Market data unavailable. Connect your Cloudflare Worker / Backend API in Settings, or toggle Preview DEMO Data to run the Automated Paper Engine.'
        );
        return;
      }

      const latestPrices: Record<string, number> = {};
      const candlesBySymbol: Record<string, NormalizedCandle[]> = {};
      for (const item of dataset.items) {
        latestPrices[item.symbol] = item.quote.lastPrice;
        candlesBySymbol[item.symbol] = item.candles;
      }

      // 1. Run Phase 13 Position Management Engine (handles Partial Fill completion, Gap-SL, TP1-T3, Trailing SL, Invalidation & Session-End Exit)
      const managed = automatedPaperExecutionEngine.manageAutomatedPositions({
        positions,
        orders,
        latestPrices,
        candlesBySymbol,
        simConfig: preferences.paperSimConfig,
        isDemoMode: preferences.demoModeEnabled,
      });

      const workingPositions = managed.nextPositions;
      const workingOrders = managed.nextOrders;
      const workingJournal =
        managed.newJournalEntries.length > 0
          ? [...managed.newJournalEntries, ...journal]
          : journal;

      if (managed.changed) {
        await Promise.all([
          indexedDbService.savePaperPositionsBulk(workingPositions),
          indexedDbService.savePaperOrdersBulk(workingOrders),
          managed.newJournalEntries.length > 0
            ? indexedDbService.saveTradeJournalBulk(managed.newJournalEntries)
            : Promise.resolve(),
        ]);
      }

      const freshStats = computeTodayStats(workingPositions, workingJournal, workingOrders);
      const freshCap = capitalAllocationManager.computeSnapshot(
        preferences.autoCapitalConfig,
        workingPositions,
        workingOrders,
        freshStats.allRealizedNet
      );
      const freshCounter = dailyTradeLimitManager.computeTodayCounter(
        preferences.autoCapitalConfig,
        workingOrders,
        workingJournal
      );

      // 2. Scan all 8 strategies simultaneously + 12-Point Signal Validator
      const scanOut = multiStrategyEngine.scanSimultaneously({
        items: dataset.items,
        timeframe: tf,
        benchmarkChangePercent: dataset.benchmarkChangePercent,
        strategies: preferences.autoStrategies,
        autoCapitalConfig: preferences.autoCapitalConfig,
        capitalSnapshot: freshCap,
        dailyCounter: freshCounter,
        positions: workingPositions,
        orders: workingOrders,
        journal: workingJournal,
        sessionInfo,
        isDemoMode: preferences.demoModeEnabled,
        latestPrices,
      });

      setStrategySummaries(scanOut.strategySummaries);
      setEvaluatedCandidates(scanOut.allCandidates);

      const rejectionRecords: AutoExecutionRecord[] = scanOut.rejectedCandidates
        .slice(0, 12)
        .map((rc) => {
          const isDaily = rc.validation.gates.some((g) => g.key === 'DAILY_TRADE_LIMIT' && !g.passed);
          const isCap = rc.validation.gates.some((g) => g.key === 'CAPITAL_AVAILABILITY' && !g.passed);
          return {
            id: `aex-mrej-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: scanOut.evaluatedAt,
            sessionDateIst: freshCounter.sessionDateIst,
            mode: safetyCheck.effectiveMode,
            symbol: rc.symbol,
            autoStrategyId: rc.autoStrategyId,
            strategyName: rc.autoStrategyName,
            direction: rc.direction,
            action: isDaily
              ? 'REJECTED_DAILY_LIMIT'
              : isCap
              ? 'REJECTED_CAPITAL'
              : 'REJECTED_VALIDATION',
            lifecycleState: 'REJECTED',
            priorityScore: rc.priorityScore,
            entryPrice: rc.entryPrice,
            stopLoss: rc.stopLoss,
            quantity: rc.validation.estimatedQuantity,
            reason: rc.validation.reasons[0] || 'Rejected by 12-point Signal Validator.',
          };
        });

      // 3. Pass validated candidates into ONE Authoritative Central Execution Controller
      const output = centralExecutionController.executeCycle({
        candidateSignals: scanOut.validSignals,
        existingQueue: queue,
        positions: workingPositions,
        orders: workingOrders,
        journal: workingJournal,
        autoCapitalConfig: preferences.autoCapitalConfig,
        paperSimConfig: preferences.paperSimConfig,
        riskLimits: preferences.riskLimits,
        riskGuard: preferences.riskGuardState,
        sessionInfo,
        tradingMode: preferences.tradingMode,
        liveBrokerAuthorized: preferences.liveBrokerAuthorized,
        brokerStatus,
        isDemoMode: preferences.demoModeEnabled,
        latestPrices,
      });

      const allTransitions = [...managed.transitions, ...output.lifecycleTransitions];

      await Promise.all([
        indexedDbService.replaceAutoTradingQueue(output.nextQueue),
        indexedDbService.appendAutoExecutionRecords([...output.summary.records, ...rejectionRecords]),
        indexedDbService.appendAutoLifecycleTransitions(allTransitions),
        indexedDbService.saveAutoDailyStat(output.dailyCounter),
        output.newOrders.length > 0
          ? indexedDbService.savePaperOrdersBulk(output.newOrders)
          : Promise.resolve(),
        output.newPositions.length > 0
          ? indexedDbService.savePaperPositionsBulk(output.newPositions)
          : Promise.resolve(),
      ]);

      setLastCycleSummary(output.summary);
      setLockState(executionLockManager.getState());
      const mgmtPrefix =
        managed.eventsSummary.length > 0 ? `[Position Mgmt: ${managed.eventsSummary.join(' | ')}] ` : '';
      setNotice(
        `${mgmtPrefix}${output.summary.message} (Scan: ${scanOut.validSignals.length} valid, ${scanOut.rejectedCandidates.length} rejected.)`
      );
      await loadState();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Central execution cycle failed.');
    } finally {
      setRunningCycle(false);
    }
  }, [
    runningCycle,
    preferences,
    isOnline,
    positions,
    orders,
    journal,
    queue,
    sessionInfo,
    brokerStatus,
    safetyCheck.effectiveMode,
    loadState,
  ]);

  // Phase 13 Automated Polling Loop (runs when Auto Controller is Armed & interval > 0)
  const cycleRef = useRef(runCentralEvaluationCycle);
  cycleRef.current = runCentralEvaluationCycle;

  useEffect(() => {
    const intervalSec = preferences.paperSimConfig.autoPollIntervalSeconds;
    if (!preferences.autoTradingEnabled || intervalSec <= 0) return;
    if (
      preferences.riskGuardState.killSwitchActive ||
      automationStatus === 'LOCKED_RISK' ||
      automationStatus === 'LOCKED_DAILY_LIMIT'
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      void cycleRef.current();
    }, Math.max(10, intervalSec) * 1000);

    return () => window.clearInterval(timer);
  }, [
    preferences.autoTradingEnabled,
    preferences.paperSimConfig.autoPollIntervalSeconds,
    preferences.riskGuardState.killSwitchActive,
    automationStatus,
  ]);

  const closeOpenPositionManually = useCallback(
    async (positionId: string) => {
      const target = positions.find((p) => p.id === positionId);
      if (!target || target.openQuantity <= 0) return;

      const nowIso = new Date().toISOString();
      const { updatedPosition, journalEntry } = executePositionExit(
        target,
        target.openQuantity,
        target.lastPrice,
        'MANUAL_EXIT',
        preferences.paperSimConfig.slippageBps,
        'Closed manually from Auto Paper Trading terminal.'
      );

      const nextPositions = positions.map((p) =>
        p.id === target.id ? { ...updatedPosition, lifecycleState: 'CLOSED' } : p
      );
      const nextJournal = [journalEntry, ...journal];
      const transitions: TradeLifecycleTransition[] = [
        {
          id: `lct-mexp-${Date.now()}-1`,
          entityId: target.id,
          symbol: target.symbol,
          strategyName: target.strategyName,
          fromState: 'POSITION_ACTIVE',
          toState: 'EXIT_PENDING',
          timestamp: nowIso,
          detail: 'Manual square-off requested.',
        },
        {
          id: `lct-mcls-${Date.now()}-2`,
          entityId: target.id,
          symbol: target.symbol,
          strategyName: target.strategyName,
          fromState: 'EXIT_PENDING',
          toState: 'CLOSED',
          timestamp: nowIso,
          detail: `Manually closed @ ₹${journalEntry.exitPrice.toFixed(2)} (Net ${
            journalEntry.netPnl >= 0 ? '+' : ''
          }₹${journalEntry.netPnl.toFixed(2)}).`,
        },
      ];

      // WAIT POLICY: After confirmed closure, automatically revalidate queue and promote AT MOST ONE eligible setup!
      let promoMsg = '';
      if (queue.length > 0 && preferences.autoTradingEnabled) {
        const promoOut = centralExecutionController.executeCycle({
          candidateSignals: [],
          existingQueue: queue,
          positions: nextPositions,
          orders,
          journal: nextJournal,
          autoCapitalConfig: preferences.autoCapitalConfig,
          paperSimConfig: preferences.paperSimConfig,
          riskLimits: preferences.riskLimits,
          riskGuard: preferences.riskGuardState,
          sessionInfo,
          tradingMode: preferences.tradingMode,
          liveBrokerAuthorized: preferences.liveBrokerAuthorized,
          brokerStatus,
          isDemoMode: preferences.demoModeEnabled,
        });

        await Promise.all([
          indexedDbService.savePaperPositionsBulk([...promoOut.newPositions, ...nextPositions]),
          promoOut.newOrders.length > 0
            ? indexedDbService.savePaperOrdersBulk(promoOut.newOrders)
            : Promise.resolve(),
          indexedDbService.saveTradeJournalEntry(journalEntry),
          indexedDbService.replaceAutoTradingQueue(promoOut.nextQueue),
          indexedDbService.appendAutoExecutionRecords(promoOut.summary.records),
          indexedDbService.appendAutoLifecycleTransitions([
            ...transitions,
            ...promoOut.lifecycleTransitions,
          ]),
          indexedDbService.saveAutoDailyStat(promoOut.dailyCounter),
        ]);
        promoMsg = ` Queue revalidated → ${promoOut.summary.message}`;
      } else {
        await Promise.all([
          indexedDbService.savePaperPosition({ ...updatedPosition, lifecycleState: 'CLOSED' }),
          indexedDbService.saveTradeJournalEntry(journalEntry),
          indexedDbService.appendAutoLifecycleTransitions(transitions),
        ]);
      }

      setNotice(
        `Closed ${target.symbol} (${target.openQuantity} qty). Net P&L: ${
          journalEntry.netPnl >= 0 ? '+' : ''
        }₹${journalEntry.netPnl.toFixed(2)}.${promoMsg}`
      );
      await loadState();
    },
    [
      positions,
      orders,
      journal,
      queue,
      preferences,
      sessionInfo,
      brokerStatus,
      loadState,
    ]
  );

  /**
   * Cancels a PENDING or PARTIALLY_FILLED automated paper order cleanly.
   */
  const cancelAutomatedOrder = useCallback(
    async (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target || (target.status !== 'PENDING' && target.status !== 'PARTIALLY_FILLED')) return;
      const { updatedOrder, transition } = automatedPaperExecutionEngine.cancelOrder(target);
      await Promise.all([
        indexedDbService.savePaperOrder(updatedOrder),
        indexedDbService.appendAutoLifecycleTransitions([transition]),
      ]);
      setNotice(`Cancelled order ${target.clientOrderId} (${target.symbol}). Reserved capacity released.`);
      await loadState();
    },
    [orders, loadState]
  );

  /**
   * Paper-Only Scenario Simulator (allows verifying TP1+Trailing SL, SL, Gap-past-SL, Strategy Invalidation,
   * Session-End Square-Off, and automatic WAIT-policy queue promotion immediately after closure).
   */
  const simulatePaperScenario = useCallback(
    async (positionId: string, scenario: PaperStressScenario) => {
      const target = positions.find((p) => p.id === positionId);
      if (!target || (target.status !== 'OPEN' && target.status !== 'PARTIAL_EXIT')) return;

      const isLong = target.direction === 'LONG';
      let simPrice = target.lastPrice;
      let forceSessionEnd = false;
      let forcedInvalidation = false;

      if (scenario === 'HIT_TP1') {
        simPrice = target.target1;
      } else if (scenario === 'HIT_SL') {
        simPrice = target.stopLoss;
      } else if (scenario === 'GAP_PAST_SL') {
        const risk = Math.max(1, Math.abs(target.averageEntry - target.stopLoss));
        simPrice = isLong ? Math.max(1, target.stopLoss - risk * 0.65) : target.stopLoss + risk * 0.65;
      } else if (scenario === 'SESSION_END_EXIT') {
        forceSessionEnd = true;
      } else if (scenario === 'STRATEGY_INVALIDATION') {
        forcedInvalidation = true;
      }

      let managedPositions = positions;
      let managedOrders = orders;
      let newJournal: TradeJournalEntry[] = [];
      let transitions: TradeLifecycleTransition[] = [];
      let fullyClosed = false;
      let summaryNote = '';

      if (forcedInvalidation) {
        const nowIso = new Date().toISOString();
        const res = executePositionExit(
          target,
          target.openQuantity,
          target.lastPrice,
          'STRATEGY_INVALIDATION',
          preferences.paperSimConfig.slippageBps,
          'Simulated Strategy Invalidation (VWAP + EMA13 + Supertrend flip).'
        );
        managedPositions = positions.map((p) =>
          p.id === target.id
            ? { ...res.updatedPosition, lifecycleState: 'CLOSED', invalidationBasis: 'Simulated invalidation' }
            : p
        );
        newJournal = [res.journalEntry];
        fullyClosed = true;
        transitions = [
          {
            id: `lct-sinv1-${Date.now()}`,
            entityId: target.id,
            symbol: target.symbol,
            strategyName: target.strategyName,
            fromState: 'POSITION_ACTIVE',
            toState: 'EXIT_PENDING',
            timestamp: nowIso,
            detail: 'Strategy invalidation detected on candle close.',
          },
          {
            id: `lct-sinv2-${Date.now()}`,
            entityId: target.id,
            symbol: target.symbol,
            strategyName: target.strategyName,
            fromState: 'EXIT_PENDING',
            toState: 'CLOSED',
            timestamp: nowIso,
            detail: `Exited via STRATEGY_INVALIDATION @ ₹${res.journalEntry.exitPrice.toFixed(2)}.`,
          },
        ];
        summaryNote = `${target.symbol} exited via Strategy Invalidation (Net ₹${res.journalEntry.netPnl.toFixed(2)}).`;
      } else {
        const res = automatedPaperExecutionEngine.manageAutomatedPositions({
          positions,
          orders,
          latestPrices: { [target.symbol]: simPrice },
          simConfig: preferences.paperSimConfig,
          isDemoMode: true,
          forceSessionEndExit: forceSessionEnd,
        });
        managedPositions = res.nextPositions;
        managedOrders = res.nextOrders;
        newJournal = res.newJournalEntries;
        transitions = res.transitions;
        fullyClosed = res.anyPositionFullyClosed;
        summaryNote = res.eventsSummary.join(' | ') || `Simulated ${scenario} on ${target.symbol}.`;
      }

      const workingJournal = newJournal.length > 0 ? [...newJournal, ...journal] : journal;

      // WAIT POLICY PROMOTION: If position fully closed and queued signals exist, immediately revalidate queue!
      let promoNote = '';
      let finalQueue = queue;
      let finalOrders = managedOrders;
      let finalPositions = managedPositions;
      let extraRecords: AutoExecutionRecord[] = [];
      let extraCounter = dailyTradeLimitManager.computeTodayCounter(
        preferences.autoCapitalConfig,
        managedOrders,
        workingJournal
      );

      if (fullyClosed && queue.length > 0) {
        const promo = centralExecutionController.executeCycle({
          candidateSignals: [],
          existingQueue: queue,
          positions: managedPositions,
          orders: managedOrders,
          journal: workingJournal,
          autoCapitalConfig: preferences.autoCapitalConfig,
          paperSimConfig: preferences.paperSimConfig,
          riskLimits: preferences.riskLimits,
          riskGuard: preferences.riskGuardState,
          sessionInfo,
          tradingMode: preferences.tradingMode,
          liveBrokerAuthorized: preferences.liveBrokerAuthorized,
          brokerStatus,
          isDemoMode: true,
        });
        finalQueue = promo.nextQueue;
        finalOrders = [...promo.newOrders, ...managedOrders];
        finalPositions = [...promo.newPositions, ...managedPositions];
        extraRecords = promo.summary.records;
        transitions = [...transitions, ...promo.lifecycleTransitions];
        extraCounter = promo.dailyCounter;
        promoNote = ` WAIT-Policy Queue Revalidated → ${promo.summary.message}`;
      }

      await Promise.all([
        indexedDbService.savePaperPositionsBulk(finalPositions),
        indexedDbService.savePaperOrdersBulk(finalOrders),
        newJournal.length > 0 ? indexedDbService.saveTradeJournalBulk(newJournal) : Promise.resolve(),
        indexedDbService.replaceAutoTradingQueue(finalQueue),
        extraRecords.length > 0 ? indexedDbService.appendAutoExecutionRecords(extraRecords) : Promise.resolve(),
        transitions.length > 0 ? indexedDbService.appendAutoLifecycleTransitions(transitions) : Promise.resolve(),
        indexedDbService.saveAutoDailyStat(extraCounter),
      ]);

      setLockState(executionLockManager.getState());
      setNotice(`${summaryNote}${promoNote}`);
      await loadState();
    },
    [positions, orders, journal, queue, preferences, sessionInfo, brokerStatus, loadState]
  );

  const clearQueue = useCallback(async () => {
    await indexedDbService.replaceAutoTradingQueue([]);
    setQueue([]);
    setNotice('Trade Priority Queue cleared.');
  }, []);

  const clearExecutionHistory = useCallback(async () => {
    await indexedDbService.clearAutoExecutionLog();
    setExecutionLog([]);
    setNotice('Auto Execution History cleared.');
  }, []);

  const clearLifecycleHistory = useCallback(async () => {
    await indexedDbService.clearAutoLifecycleLog();
    setLifecycleLog([]);
    setNotice('14-State Trade Lifecycle Log cleared.');
  }, []);

  const clearUncertainLock = useCallback(() => {
    executionLockManager.clearUncertainState();
    setLockState(executionLockManager.getState());
    setNotice('Uncertain execution lock cleared after reconciliation.');
  }, []);

  const toggleAutomation = useCallback(() => {
    onUpdatePreferences({ autoTradingEnabled: !preferences.autoTradingEnabled });
  }, [onUpdatePreferences, preferences.autoTradingEnabled]);

  return {
    positions,
    openPositions,
    orders,
    pendingOrders,
    journal,
    queue,
    executionLog,
    lifecycleLog,
    dailyHistory,
    brokerStatus,
    strategySummaries,
    evaluatedCandidates,
    todayStats,
    capitalSnapshot,
    weeklyLoss,
    dailyCounter,
    lockState,
    safetyCheck,
    automationStatus,
    rejectedTodayCount,
    loading,
    runningCycle,
    lastCycleSummary,
    notice,
    clearNotice: () => setNotice(null),
    runCentralEvaluationCycle,
    closeOpenPositionManually,
    cancelAutomatedOrder,
    simulatePaperScenario,
    clearQueue,
    clearExecutionHistory,
    clearLifecycleHistory,
    clearUncertainLock,
    toggleAutomation,
    reload: loadState,
  };
}
