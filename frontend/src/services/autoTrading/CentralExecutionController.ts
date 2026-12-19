import {
  AutoCapitalConfig,
  AutoDailySessionCounter,
  AutoExecutionRecord,
  CentralCycleSummary,
  QueuedAutoSignal,
} from '../../types/autoTrading';
import { MarketSessionInfo } from '../../types/market';
import { TradingMode } from '../../types/preferences';
import { TradingSignal } from '../../types/signals';
import {
  BrokerConnectionStatus,
  PaperOrder,
  PaperOrderRequest,
  PaperPosition,
  RiskGuardState,
  RiskLimitsConfig,
  TradeJournalEntry,
} from '../../types/trading';
import {
  computeTodayStats,
  placeSimulatedPaperOrder,
  validatePaperOrderRisk,
} from '../../utils/paperTradingEngine';
import { capitalAllocationManager } from './CapitalAllocationManager';
import { dailyTradeLimitManager } from './DailyTradeLimitManager';
import { executionLockManager } from './ExecutionLockManager';
import { liveExecutionSafetyController } from './LiveExecutionSafetyController';
import {
  buildStrategyHistoricalStats,
  signalPriorityEngine,
} from './SignalPriorityEngine';
import { signalValidator } from './SignalValidator';

export interface CentralCycleInput {
  candidateSignals: TradingSignal[];
  existingQueue: QueuedAutoSignal[];
  positions: PaperPosition[];
  orders: PaperOrder[];
  journal: TradeJournalEntry[];
  autoCapitalConfig: AutoCapitalConfig;
  riskLimits: RiskLimitsConfig;
  riskGuard: RiskGuardState;
  sessionInfo: MarketSessionInfo;
  tradingMode: TradingMode;
  liveBrokerAuthorized: boolean;
  brokerStatus: BrokerConnectionStatus | null;
  isDemoMode: boolean;
  latestPrices?: Record<string, number>;
  now?: Date;
}

export interface CentralCycleOutput {
  summary: CentralCycleSummary;
  nextQueue: QueuedAutoSignal[];
  newOrders: PaperOrder[];
  newPositions: PaperPosition[];
  dailyCounter: AutoDailySessionCounter;
}

/**
 * ONE Authoritative Central Execution Controller (Phases 10–12).
 * Enforces:
 * 1. Atomic ExecutionLockManager (prevents multi-strategy race conditions & uncertain-state entries).
 * 2. Default WAIT policy: max 1 open trade at a time; stronger new signals queue and NEVER replace active trades.
 * 3. Daily trade limit (default 3 completed entries/IST session) & Weekly Loss circuit breaker.
 * 4. 10-Factor Configurable Signal Priority Engine with historical performance weighting.
 * 5. Strict Pre-Execution Revalidation of queued signals (expiry, price deviation, SL/T1 invalidation, live sizing).
 * 6. Paper-only safety isolation until Phase 16.
 */
export class CentralExecutionController {
  public isLocked(): boolean {
    return executionLockManager.isLocked();
  }

  public executeCycle(input: CentralCycleInput): CentralCycleOutput {
    const now = input.now || new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();
    const records: AutoExecutionRecord[] = [];

    const safety = liveExecutionSafetyController.evaluateExecutionMode(
      input.tradingMode,
      input.liveBrokerAuthorized,
      input.brokerStatus
    );

    const dailyCounter = dailyTradeLimitManager.computeTodayCounter(
      input.autoCapitalConfig,
      input.orders,
      input.journal,
      now
    );

    const todayStats = computeTodayStats(input.positions, input.journal, input.orders);
    const capitalSnapshot = capitalAllocationManager.computeSnapshot(
      input.autoCapitalConfig,
      input.positions,
      input.orders,
      todayStats.allRealizedNet
    );
    const weeklyLoss = capitalAllocationManager.computeWeeklyLossStatus(
      input.autoCapitalConfig,
      input.journal,
      now
    );

    // 1. Atomic Execution Lock Acquisition (allows queue management while preventing concurrent race conditions & uncertain-state execution)
    const lockAttempt = executionLockManager.acquire(
      {
        holder: 'CentralExecutionController',
        positions: input.positions,
        orders: input.orders,
        dailyCounter,
        capitalSnapshot,
        weeklyLoss,
        dailyNetPnl: todayStats.netDailyPnl,
        config: input.autoCapitalConfig,
        riskGuard: input.riskGuard,
      },
      { allowQueueManagementOnly: true }
    );

    if (!lockAttempt.acquired) {
      records.push({
        id: `aex-lock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        sessionDateIst: dailyCounter.sessionDateIst,
        mode: safety.effectiveMode,
        symbol: 'SYSTEM',
        strategyName: 'ExecutionLockManager',
        direction: 'BULLISH',
        action: 'BLOCKED_EXECUTION_LOCK',
        lifecycleState: 'REJECTED',
        priorityScore: 0,
        entryPrice: 0,
        stopLoss: 0,
        quantity: 0,
        reason: lockAttempt.reason || 'Atomic execution lock blocked entry.',
      });

      return {
        summary: {
          ranAt: nowIso,
          mode: safety.effectiveMode,
          evaluatedSignals: input.candidateSignals.length,
          executedOrders: 0,
          queuedSignalsCount: input.existingQueue.length,
          rejectedSignalsCount: 0,
          expiredRemovedCount: 0,
          message: lockAttempt.reason || 'Execution lock active — blocked until reconciled.',
          records,
        },
        nextQueue: input.existingQueue,
        newOrders: [],
        newPositions: [],
        dailyCounter,
      };
    }

    try {
      // 2. Prune expired signals from existing persistent queue
      const { eligible: survivingQueue, expired: expiredItems } = signalPriorityEngine.rankQueue(
        input.existingQueue,
        nowMs
      );

      for (const exp of expiredItems) {
        records.push({
          id: `aex-exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          sessionDateIst: dailyCounter.sessionDateIst,
          mode: safety.effectiveMode,
          symbol: exp.symbol,
          strategyId: exp.strategyId,
          strategyName: exp.strategyName,
          direction: exp.direction,
          action: 'EXPIRED_QUEUE',
          lifecycleState: 'EXPIRED',
          priorityScore: exp.priorityScore,
          entryPrice: exp.entryPrice,
          stopLoss: exp.stopLoss,
          quantity: exp.estimatedQuantity,
          reason: exp.rejectionOrExpiryReason || 'Signal expired while waiting in queue.',
        });
      }

      // 3. Global Risk Circuit Breakers (Kill Switch, Daily Loss, Weekly Loss, Daily Lock)
      const dailyLossBreached =
        todayStats.netDailyPnl <= -Math.abs(input.autoCapitalConfig.maxDailyLossRs);
      if (
        input.riskGuard.killSwitchActive ||
        dailyLossBreached ||
        weeklyLoss.breached ||
        (input.riskGuard.dailyLocked && !input.riskGuard.manualOverrideActive)
      ) {
        const blockReason = input.riskGuard.killSwitchActive
          ? 'Emergency Kill Switch is active.'
          : dailyLossBreached
          ? `Max daily loss (-₹${input.autoCapitalConfig.maxDailyLossRs}) reached.`
          : weeklyLoss.breached
          ? `Max weekly loss (-₹${input.autoCapitalConfig.maxWeeklyLossRs}) reached for ${weeklyLoss.weekKey}.`
          : `Daily trading lock active (${input.riskGuard.lockReason || 'limit reached'}).`;

        return {
          summary: {
            ranAt: nowIso,
            mode: safety.effectiveMode,
            evaluatedSignals: input.candidateSignals.length,
            executedOrders: 0,
            queuedSignalsCount: survivingQueue.length,
            rejectedSignalsCount: input.candidateSignals.length,
            expiredRemovedCount: expiredItems.length,
            message: `Automated entries halted: ${blockReason}`,
            records,
          },
          nextQueue: survivingQueue,
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      // 4. Validate incoming candidate signals & score via 10-Factor Configurable Priority Engine
      const historicalStats = buildStrategyHistoricalStats(input.journal);
      const queueByDedup = new Map<string, QueuedAutoSignal>();
      for (const q of survivingQueue) {
        queueByDedup.set(q.dedupKey, q);
      }

      let rejectedCount = 0;

      for (const sig of input.candidateSignals) {
        if (queueByDedup.has(sig.dedupKey)) continue;

        const latestPx = input.latestPrices?.[sig.symbol] ?? sig.entryPrice;
        const val = signalValidator.validate(sig, {
          config: input.autoCapitalConfig,
          capitalSnapshot,
          dailyCounter,
          positions: input.positions,
          orders: input.orders,
          journal: input.journal,
          sessionInfo: input.sessionInfo,
          isDemoMode: input.isDemoMode,
          latestMarketPrice: latestPx,
          now,
        });

        const breakdown = signalPriorityEngine.evaluatePriority(sig, {
          weights: input.autoCapitalConfig.priorityWeights,
          historicalStats,
          signalExpiryMinutes: input.autoCapitalConfig.signalExpiryMinutes,
          nowMs,
        });

        if (!val.valid) {
          rejectedCount += 1;
          const isDailyCap = val.reasons.some((r) => r.toLowerCase().includes('daily'));
          const isCapErr = val.reasons.some(
            (r) => r.toLowerCase().includes('capital') || r.toLowerCase().includes('minimum lot')
          );
          records.push({
            id: `aex-rej-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            sessionDateIst: dailyCounter.sessionDateIst,
            mode: safety.effectiveMode,
            symbol: sig.symbol,
            strategyId: sig.strategyId,
            strategyName: sig.strategyName,
            direction: sig.direction,
            action: isDailyCap
              ? 'REJECTED_DAILY_LIMIT'
              : isCapErr
              ? 'REJECTED_CAPITAL'
              : 'REJECTED_VALIDATION',
            lifecycleState: 'REJECTED',
            priorityScore: breakdown.totalScore,
            entryPrice: sig.entryPrice,
            stopLoss: sig.stopLoss,
            quantity: val.estimatedQuantity,
            reason: val.reasons[0] || 'Failed validation.',
          });
          continue;
        }

        const expiryIso = new Date(
          nowMs + Math.max(1, input.autoCapitalConfig.signalExpiryMinutes) * 60000
        ).toISOString();

        const queuedItem: QueuedAutoSignal = {
          id: `qsig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          signalId: sig.id,
          dedupKey: sig.dedupKey,
          strategyId: sig.strategyId,
          strategyName: sig.strategyName,
          symbol: sig.symbol,
          direction: sig.direction,
          timeframe: sig.signalTimeframe,
          entryPrice: sig.entryPrice,
          stopLoss: sig.stopLoss,
          target1: sig.target1,
          target2: sig.target2,
          target3: sig.target3,
          priorityScore: breakdown.totalScore,
          priorityBreakdown: breakdown,
          qualityScore: sig.qualityScore,
          riskRewardT1: sig.rrT1,
          signalTimestamp: sig.generatedAt,
          expiryTimestamp: expiryIso,
          validationStatus: 'VALID',
          lifecycleState: 'QUEUED',
          capitalRequirement: val.capitalRequirement,
          riskRequirement: val.riskRequirement,
          estimatedQuantity: val.estimatedQuantity,
          freshness: sig.freshness,
        };

        queueByDedup.set(sig.dedupKey, queuedItem);
      }

      // 5. Rank all valid queued signals by priority
      const ranked = signalPriorityEngine.rankQueue(Array.from(queueByDedup.values()), nowMs).eligible;

      // 6. ONE-TRADE-AT-A-TIME & WAIT POLICY
      const openPositions = input.positions.filter(
        (p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT'
      );
      const pendingOrders = input.orders.filter((o) => o.status === 'PENDING');
      const activeExposures = openPositions.length + pendingOrders.length;

      if (activeExposures >= input.autoCapitalConfig.maxSimultaneousPositions) {
        const waitingQueue = ranked.map((q) => ({
          ...q,
          lifecycleState: 'WAITING_POSITION_CLOSE' as const,
        }));

        if (waitingQueue.length > 0) {
          const top = waitingQueue[0];
          records.push({
            id: `aex-wait-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            sessionDateIst: dailyCounter.sessionDateIst,
            mode: safety.effectiveMode,
            symbol: top.symbol,
            strategyId: top.strategyId,
            strategyName: top.strategyName,
            direction: top.direction,
            action: 'QUEUED_WAIT_POLICY',
            lifecycleState: 'WAITING_POSITION_CLOSE',
            priorityScore: top.priorityScore,
            entryPrice: top.entryPrice,
            stopLoss: top.stopLoss,
            quantity: top.estimatedQuantity,
            reason: `WAIT policy active: ${activeExposures}/${input.autoCapitalConfig.maxSimultaneousPositions} position open. Stronger signal held in priority queue without replacing active trade.`,
          });
        }

        return {
          summary: {
            ranAt: nowIso,
            mode: safety.effectiveMode,
            evaluatedSignals: input.candidateSignals.length,
            executedOrders: 0,
            queuedSignalsCount: waitingQueue.length,
            rejectedSignalsCount: rejectedCount,
            expiredRemovedCount: expiredItems.length,
            message: `WAIT Policy: ${activeExposures} open position active. ${waitingQueue.length} valid signal(s) waiting in Priority Queue.`,
            records,
          },
          nextQueue: waitingQueue,
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      // 7. No open position: Check daily limit & revalidate ranked queue immediately before execution
      if (ranked.length === 0) {
        return {
          summary: {
            ranAt: nowIso,
            mode: safety.effectiveMode,
            evaluatedSignals: input.candidateSignals.length,
            executedOrders: 0,
            queuedSignalsCount: 0,
            rejectedSignalsCount: rejectedCount,
            expiredRemovedCount: expiredItems.length,
            message: 'No eligible high-priority setup available. System remains IDLE.',
            records,
          },
          nextQueue: [],
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      const dailyCheck = dailyTradeLimitManager.canAcceptNewEntry(dailyCounter);
      if (!dailyCheck.allowed) {
        return {
          summary: {
            ranAt: nowIso,
            mode: safety.effectiveMode,
            evaluatedSignals: input.candidateSignals.length,
            executedOrders: 0,
            queuedSignalsCount: ranked.length,
            rejectedSignalsCount: rejectedCount + 1,
            expiredRemovedCount: expiredItems.length,
            message: dailyCheck.reason || 'Daily trade limit reached.',
            records,
          },
          nextQueue: ranked,
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      // Phase 12G Rule #3–#8: Revalidate queued signals top-down right before execution.
      // Reject stale/deviated/invalidated items; execute AT MOST ONE eligible setup.
      let chosen: QueuedAutoSignal | null = null;
      let chosenLivePx = 0;
      let chosenQty = 0;
      let chosenIdx = -1;
      let revalExpired = 0;

      for (let idx = 0; idx < ranked.length; idx += 1) {
        const cand = ranked[idx];
        const livePx = input.latestPrices?.[cand.symbol] ?? cand.entryPrice;
        const reval = signalPriorityEngine.revalidateQueuedSignalBeforeExecution({
          item: cand,
          livePrice: livePx,
          config: input.autoCapitalConfig,
          capitalSnapshot,
          nowMs,
        });

        if (!reval.eligible) {
          if (reval.status === 'EXPIRED') revalExpired += 1;
          else rejectedCount += 1;

          records.push({
            id: `aex-rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowIso,
            sessionDateIst: dailyCounter.sessionDateIst,
            mode: safety.effectiveMode,
            symbol: cand.symbol,
            strategyId: cand.strategyId,
            strategyName: cand.strategyName,
            direction: cand.direction,
            action: reval.status === 'EXPIRED' ? 'EXPIRED_QUEUE' : 'REJECTED_VALIDATION',
            lifecycleState: reval.status === 'EXPIRED' ? 'EXPIRED' : 'REJECTED',
            priorityScore: cand.priorityScore,
            entryPrice: livePx,
            stopLoss: cand.stopLoss,
            quantity: 0,
            reason: `Pre-execution revalidation failed: ${reval.reason || 'Setup no longer valid.'}`,
          });
          continue;
        }

        chosen = {
          ...cand,
          estimatedQuantity: reval.recalculatedQty,
          capitalRequirement: reval.recalculatedCapital,
          riskRequirement: reval.recalculatedRisk,
        };
        chosenLivePx = livePx;
        chosenQty = reval.recalculatedQty;
        chosenIdx = idx;
        break;
      }

      if (!chosen) {
        return {
          summary: {
            ranAt: nowIso,
            mode: safety.effectiveMode,
            evaluatedSignals: input.candidateSignals.length,
            executedOrders: 0,
            queuedSignalsCount: 0,
            rejectedSignalsCount: rejectedCount,
            expiredRemovedCount: expiredItems.length + revalExpired,
            message: 'All queued signals failed pre-execution revalidation (expired, deviated, or invalidated). System remains IDLE.',
            records,
          },
          nextQueue: [],
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      const remainingQueue = ranked.slice(chosenIdx + 1).map((q) => ({
        ...q,
        lifecycleState: 'WAITING_POSITION_CLOSE' as const,
      }));

      const orderReq: PaperOrderRequest = {
        symbol: chosen.symbol,
        side: chosen.direction === 'BULLISH' ? 'BUY' : 'SELL',
        orderType: 'MARKET',
        product: 'INTRADAY',
        quantity: chosenQty,
        marketPrice: chosenLivePx,
        stopLoss: chosen.stopLoss,
        target1: chosen.target1,
        target2: chosen.target2,
        target3: chosen.target3,
        trailingSlEnabled: true,
        strategyName: chosen.strategyName,
        strategyId: chosen.strategyId,
        signalId: chosen.signalId,
        timeframe: chosen.timeframe,
        source: 'AUTO_PAPER',
        freshness: chosen.freshness,
      };

      const syncedLimits: RiskLimitsConfig = {
        ...input.riskLimits,
        paperStartingCapital: input.autoCapitalConfig.totalTradingCapital,
        maxDailyLoss: input.autoCapitalConfig.maxDailyLossRs,
        maxTradesPerDay: input.autoCapitalConfig.maxDailyCompletedEntries,
        maxOpenPositions: input.autoCapitalConfig.maxSimultaneousPositions,
        riskPerTradeRs: capitalSnapshot.maxRiskPerTradeRs,
      };

      const finalRiskCheck = validatePaperOrderRisk(
        orderReq,
        input.positions,
        input.orders,
        input.journal,
        syncedLimits,
        input.riskGuard
      );

      if (!finalRiskCheck.allowed) {
        records.push({
          id: `aex-rsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          sessionDateIst: dailyCounter.sessionDateIst,
          mode: safety.effectiveMode,
          symbol: chosen.symbol,
          strategyId: chosen.strategyId,
          strategyName: chosen.strategyName,
          direction: chosen.direction,
          action: 'REJECTED_VALIDATION',
          lifecycleState: 'REJECTED',
          priorityScore: chosen.priorityScore,
          entryPrice: chosenLivePx,
          stopLoss: chosen.stopLoss,
          quantity: chosenQty,
          reason: finalRiskCheck.reasons[0] || 'Blocked by paper risk engine.',
        });

        return {
          summary: {
            ranAt: nowIso,
            mode: safety.effectiveMode,
            evaluatedSignals: input.candidateSignals.length,
            executedOrders: 0,
            queuedSignalsCount: remainingQueue.length,
            rejectedSignalsCount: rejectedCount + 1,
            expiredRemovedCount: expiredItems.length + revalExpired,
            message: `Top signal ${chosen.symbol} blocked by risk engine: ${finalRiskCheck.reasons[0]}`,
            records,
          },
          nextQueue: remainingQueue,
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      const { order, position } = placeSimulatedPaperOrder(orderReq, input.riskLimits.slippageBps);
      const updatedOrders = [order, ...input.orders];
      const nextCounter = dailyTradeLimitManager.computeTodayCounter(
        input.autoCapitalConfig,
        updatedOrders,
        input.journal,
        now
      );

      records.push({
        id: `aex-fill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        sessionDateIst: nextCounter.sessionDateIst,
        mode: safety.effectiveMode,
        symbol: chosen.symbol,
        strategyId: chosen.strategyId,
        strategyName: chosen.strategyName,
        direction: chosen.direction,
        action: 'EXECUTED_PAPER',
        lifecycleState: 'POSITION_ACTIVE',
        priorityScore: chosen.priorityScore,
        entryPrice: order.filledPrice ?? chosenLivePx,
        stopLoss: order.stopLoss,
        quantity: order.quantity,
        reason: `Highest-priority revalidated setup (Score ${chosen.priorityScore}/100) executed in Paper Mode. ${remainingQueue.length} setup(s) held in Priority Queue under WAIT policy.`,
      });

      return {
        summary: {
          ranAt: nowIso,
          mode: safety.effectiveMode,
          evaluatedSignals: input.candidateSignals.length,
          executedOrders: 1,
          queuedSignalsCount: remainingQueue.length,
          rejectedSignalsCount: rejectedCount,
          expiredRemovedCount: expiredItems.length + revalExpired,
          message: `Executed 1 Paper trade: ${order.side} ${order.quantity} ${order.symbol} @ ₹${order.filledPrice?.toFixed(2)} (Priority ${chosen.priorityScore}/100).`,
          records,
        },
        nextQueue: remainingQueue,
        newOrders: [order],
        newPositions: position ? [position] : [],
        dailyCounter: nextCounter,
      };
    } finally {
      executionLockManager.release(lockAttempt.token);
    }
  }
}

export const centralExecutionController = new CentralExecutionController();
