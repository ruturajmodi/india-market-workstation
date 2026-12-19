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
import { liveExecutionSafetyController } from './LiveExecutionSafetyController';
import { signalPriorityEngine } from './SignalPriorityEngine';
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
 * ONE Authoritative Central Execution Controller.
 * Every automated strategy MUST route through this controller.
 *
 * Enforces:
 * 1. Atomic execution lock (prevents multi-strategy race conditions).
 * 2. Default WAIT policy: max 1 open trade at a time; stronger new signals queue and NEVER replace active trades.
 * 3. Daily trade limit (default 3 completed entries per IST exchange session).
 * 4. Capital allocation & risk validation before execution.
 * 5. Paper-only safety isolation in Phase 10.
 */
export class CentralExecutionController {
  private executionLocked = false;

  public isLocked(): boolean {
    return this.executionLocked;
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

    // Atomic execution lock check
    if (this.executionLocked) {
      return {
        summary: {
          ranAt: nowIso,
          mode: safety.effectiveMode,
          evaluatedSignals: input.candidateSignals.length,
          executedOrders: 0,
          queuedSignalsCount: input.existingQueue.length,
          rejectedSignalsCount: 0,
          expiredRemovedCount: 0,
          message: 'Execution lock active — another automated entry is currently in progress.',
          records: [],
        },
        nextQueue: input.existingQueue,
        newOrders: [],
        newPositions: [],
        dailyCounter,
      };
    }

    this.executionLocked = true;

    try {
      // 1. Prune expired items from existing queue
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
          reason: exp.rejectionOrExpiryReason || 'Signal expired in priority queue.',
        });
      }

      // 2. Check global circuit breakers (Kill Switch / Daily Loss / Daily Lock)
      const dailyLossBreached =
        todayStats.netDailyPnl <= -Math.abs(input.autoCapitalConfig.maxDailyLossRs);
      if (input.riskGuard.killSwitchActive || dailyLossBreached || (input.riskGuard.dailyLocked && !input.riskGuard.manualOverrideActive)) {
        const blockReason = input.riskGuard.killSwitchActive
          ? 'Emergency Kill Switch is active.'
          : dailyLossBreached
          ? `Auto max daily loss (₹${input.autoCapitalConfig.maxDailyLossRs}) reached.`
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

      // 3. Validate all incoming candidate signals & merge into ranked priority queue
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
          sessionInfo: input.sessionInfo,
          isDemoMode: input.isDemoMode,
          latestMarketPrice: latestPx,
        });

        const priorityScore = signalPriorityEngine.computePriorityScore(sig);

        if (!val.valid) {
          rejectedCount += 1;
          const isDailyCap = val.reasons.some((r) => r.includes('daily trade limit'));
          const isCapErr = val.reasons.some((r) => r.includes('capital') || r.includes('Minimum lot'));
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
            priorityScore,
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
          priorityScore,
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

      // 4. Rank all valid queued signals by priority
      const ranked = signalPriorityEngine.rankQueue(Array.from(queueByDedup.values()), nowMs).eligible;

      // 5. ENFORCE ONE-TRADE-AT-A-TIME & WAIT POLICY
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
            reason: `WAIT policy active: ${activeExposures}/${input.autoCapitalConfig.maxSimultaneousPositions} position open. Stronger signal held in priority queue without interrupting active trade.`,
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
            message: `WAIT Policy: ${activeExposures} open position active. ${waitingQueue.length} valid signal(s) held in Priority Queue.`,
            records,
          },
          nextQueue: waitingQueue,
          newOrders: [],
          newPositions: [],
          dailyCounter,
        };
      }

      // 6. No open position: Check daily limit & execute AT MOST ONE highest-priority eligible signal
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

      // Pick the single highest-priority signal and execute via Paper Execution Engine
      const best = ranked[0];
      const remainingQueue = ranked.slice(1).map((q) => ({
        ...q,
        lifecycleState: 'WAITING_POSITION_CLOSE' as const,
      }));

      const livePx = input.latestPrices?.[best.symbol] ?? best.entryPrice;
      const orderReq: PaperOrderRequest = {
        symbol: best.symbol,
        side: best.direction === 'BULLISH' ? 'BUY' : 'SELL',
        orderType: 'MARKET',
        product: 'INTRADAY',
        quantity: best.estimatedQuantity,
        marketPrice: livePx,
        stopLoss: best.stopLoss,
        target1: best.target1,
        target2: best.target2,
        target3: best.target3,
        trailingSlEnabled: true,
        strategyName: best.strategyName,
        strategyId: best.strategyId,
        signalId: best.signalId,
        timeframe: best.timeframe,
        source: 'AUTO_PAPER',
        freshness: best.freshness,
      };

      // Cross-check against existing Paper Risk Validator with synced Auto limits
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
          symbol: best.symbol,
          strategyId: best.strategyId,
          strategyName: best.strategyName,
          direction: best.direction,
          action: 'REJECTED_VALIDATION',
          lifecycleState: 'REJECTED',
          priorityScore: best.priorityScore,
          entryPrice: livePx,
          stopLoss: best.stopLoss,
          quantity: best.estimatedQuantity,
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
            expiredRemovedCount: expiredItems.length,
            message: `Top signal ${best.symbol} blocked by risk engine: ${finalRiskCheck.reasons[0]}`,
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
        symbol: best.symbol,
        strategyId: best.strategyId,
        strategyName: best.strategyName,
        direction: best.direction,
        action: 'EXECUTED_PAPER',
        lifecycleState: 'POSITION_ACTIVE',
        priorityScore: best.priorityScore,
        entryPrice: order.filledPrice ?? livePx,
        stopLoss: order.stopLoss,
        quantity: order.quantity,
        reason: `Highest-priority setup (Score ${best.priorityScore}/100) executed in Paper Mode. ${remainingQueue.length} setup(s) queued under WAIT policy.`,
      });

      return {
        summary: {
          ranAt: nowIso,
          mode: safety.effectiveMode,
          evaluatedSignals: input.candidateSignals.length,
          executedOrders: 1,
          queuedSignalsCount: remainingQueue.length,
          rejectedSignalsCount: rejectedCount,
          expiredRemovedCount: expiredItems.length,
          message: `Executed 1 Paper trade: ${order.side} ${order.quantity} ${order.symbol} @ ₹${order.filledPrice?.toFixed(2)} (Priority ${best.priorityScore}/100).`,
          records,
        },
        nextQueue: remainingQueue,
        newOrders: [order],
        newPositions: position ? [position] : [],
        dailyCounter: nextCounter,
      };
    } finally {
      this.executionLocked = false;
    }
  }
}

export const centralExecutionController = new CentralExecutionController();
