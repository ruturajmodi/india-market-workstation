import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
} from '../types/autoTrading';
import { MarketSessionInfo } from '../types/market';
import { UserPreferences } from '../types/preferences';
import {
  BrokerConnectionStatus,
  PaperOrder,
  PaperPosition,
  TradeJournalEntry,
} from '../types/trading';
import { buildDemoScannerDataset } from '../utils/demoMarketData';
import {
  computeTodayStats,
  executePositionExit,
  reconcilePaperBookWithPrices,
} from '../utils/paperTradingEngine';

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
      const [pos, ord, jrn, q, log, dStats] = await Promise.all([
        indexedDbService.getPaperPositions(),
        indexedDbService.getPaperOrders(),
        indexedDbService.getTradeJournal(),
        indexedDbService.getAutoTradingQueue(),
        indexedDbService.getAutoExecutionLog(),
        indexedDbService.getAutoDailyStats(),
      ]);
      setPositions(pos);
      setOrders(ord);
      setJournal(jrn);
      setQueue(q);
      setExecutionLog(log);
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
  }, [refreshBrokerStatus, preferences.apiBaseUrlOverride]);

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
        brokerStatus
      ),
    [preferences.tradingMode, preferences.liveBrokerAuthorized, brokerStatus]
  );

  const openPositions = useMemo(
    () => positions.filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT'),
    [positions]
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
   * Phase 11 Complete Pipeline:
   * Market Data -> Independent 8-Strategy Simultaneous Engine -> 12-Point Signal Validator ->
   * Central Execution Controller (WAIT Policy + Priority Queue + Capital + Daily Limit + Atomic Lock) ->
   * Paper Execution -> Position Management -> Trade Journal.
   */
  const runCentralEvaluationCycle = useCallback(async () => {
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
          'Market data unavailable. Connect your Cloudflare Worker / Backend API in Settings, or toggle Preview DEMO Data to test the Multi-Strategy Engine.'
        );
        return;
      }

      const latestPrices: Record<string, number> = {};
      for (const item of dataset.items) {
        latestPrices[item.symbol] = item.quote.lastPrice;
      }

      // 1. Reconcile any existing open paper positions / pending orders first
      const reconciled = reconcilePaperBookWithPrices(
        positions,
        orders,
        latestPrices,
        preferences.riskLimits.slippageBps
      );

      const workingPositions = reconciled.nextPositions;
      const workingOrders = reconciled.nextOrders;
      const workingJournal =
        reconciled.newJournalEntries.length > 0
          ? [...reconciled.newJournalEntries, ...journal]
          : journal;

      if (reconciled.changed) {
        await Promise.all([
          indexedDbService.savePaperPositionsBulk(workingPositions),
          indexedDbService.savePaperOrdersBulk(workingOrders),
          reconciled.newJournalEntries.length > 0
            ? indexedDbService.saveTradeJournalBulk(reconciled.newJournalEntries)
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

      // 2. Run Phase 11 Independent 8-Strategy Simultaneous Scanner + 12-Point Validator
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

      // Record exact rejection reasons from 12-point validation into Execution History (capped to top 12 per cycle to avoid log spam)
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

      // 3. Pass ONLY 12-point-validated signals into ONE Authoritative Central Execution Controller
      const output = centralExecutionController.executeCycle({
        candidateSignals: scanOut.validSignals,
        existingQueue: queue,
        positions: workingPositions,
        orders: workingOrders,
        journal: workingJournal,
        autoCapitalConfig: preferences.autoCapitalConfig,
        riskLimits: preferences.riskLimits,
        riskGuard: preferences.riskGuardState,
        sessionInfo,
        tradingMode: preferences.tradingMode,
        liveBrokerAuthorized: preferences.liveBrokerAuthorized,
        brokerStatus,
        isDemoMode: preferences.demoModeEnabled,
        latestPrices,
      });

      await Promise.all([
        indexedDbService.replaceAutoTradingQueue(output.nextQueue),
        indexedDbService.appendAutoExecutionRecords([...output.summary.records, ...rejectionRecords]),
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
      setNotice(
        `${output.summary.message} (Multi-Strategy Scan: ${scanOut.validSignals.length} passed 12/12 gates, ${scanOut.rejectedCandidates.length} rejected.)`
      );
      await loadState();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Central execution cycle failed.');
    } finally {
      setRunningCycle(false);
    }
  }, [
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

  const closeOpenPositionManually = useCallback(
    async (positionId: string) => {
      const target = positions.find((p) => p.id === positionId);
      if (!target || target.openQuantity <= 0) return;

      const { updatedPosition, journalEntry } = executePositionExit(
        target,
        target.openQuantity,
        target.lastPrice,
        'MANUAL_EXIT',
        preferences.riskLimits.slippageBps,
        'Closed manually from Auto Trading terminal.'
      );

      await Promise.all([
        indexedDbService.savePaperPosition(updatedPosition),
        indexedDbService.saveTradeJournalEntry(journalEntry),
      ]);

      setNotice(
        `Closed ${target.symbol} (${target.openQuantity} qty). Net P&L: ${
          journalEntry.netPnl >= 0 ? '+' : ''
        }₹${journalEntry.netPnl.toFixed(2)}. Re-run Central Evaluation to check eligible queued signals.`
      );
      await loadState();
    },
    [positions, preferences.riskLimits.slippageBps, loadState]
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
    journal,
    queue,
    executionLog,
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
    clearQueue,
    clearExecutionHistory,
    clearUncertainLock,
    toggleAutomation,
    reload: loadState,
  };
}
