import { DEFAULT_PRIORITY_WEIGHTS } from '../../config/autoTradingConfig';
import {
  AutoCapitalConfig,
  CapitalAllocationSnapshot,
  PriorityScoreBreakdown,
  PriorityScoreFactor,
  PriorityWeightConfig,
  QueuedAutoSignal,
} from '../../types/autoTrading';
import { TradingSignal } from '../../types/signals';
import { TradeJournalEntry } from '../../types/trading';
import { calculateIndianEquityCharges } from '../../utils/paperTradingEngine';
import { capitalAllocationManager } from './CapitalAllocationManager';

export interface StrategyHistoricalStat {
  trades: number;
  winRatePct: number;
  expectancyR: number;
}

export interface PriorityEvalOptions {
  weights?: PriorityWeightConfig;
  historicalStats?: Record<string, StrategyHistoricalStat>;
  signalExpiryMinutes?: number;
  nowMs?: number;
}

/**
 * Computes reliable strategy-specific historical stats from TradeJournalEntry[].
 * Requires at least 5 closed trades per strategy before influencing priority scores.
 */
export function buildStrategyHistoricalStats(
  journal: TradeJournalEntry[]
): Record<string, StrategyHistoricalStat> {
  const buckets = new Map<string, TradeJournalEntry[]>();
  for (const j of journal) {
    const keys = new Set<string>([j.strategy]);
    if (j.strategyId) keys.add(j.strategyId);
    for (const k of keys) {
      const arr = buckets.get(k) || [];
      arr.push(j);
      buckets.set(k, arr);
    }
  }

  const out: Record<string, StrategyHistoricalStat> = {};
  for (const [key, list] of buckets.entries()) {
    const wins = list.filter((x) => x.netPnl > 0).length;
    const avgR = list.reduce((a, x) => a + x.rMultiple, 0) / Math.max(1, list.length);
    out[key] = {
      trades: list.length,
      winRatePct: Number(((wins / Math.max(1, list.length)) * 100).toFixed(1)),
      expectancyR: Number(avgR.toFixed(2)),
    };
  }
  return out;
}

/**
 * Phase 12F & 12G Transparent, Configurable 10-Factor Signal Priority Engine.
 * Evaluates 10 orthogonal dimensions without double-counting correlated indicators.
 * High priority scores NEVER override mandatory validation or risk limits.
 */
export class SignalPriorityEngine {
  public evaluatePriority(
    signal: TradingSignal,
    options: PriorityEvalOptions = {}
  ): PriorityScoreBreakdown {
    const rawW = options.weights || DEFAULT_PRIORITY_WEIGHTS;
    const weightSum = Math.max(
      1,
      rawW.confirmationStrength +
        rawW.trendAlignment +
        rawW.volumeConfirmation +
        rawW.marketStructure +
        rawW.entryQuality +
        rawW.riskRewardRatio +
        rawW.stopLossDistance +
        rawW.executionCost +
        rawW.signalFreshness +
        rawW.historicalPerformance
    );
    const normW = (v: number) => (Math.max(0, v) / weightSum) * 100;

    const getPillar = (key: string) => signal.confirmations.find((c) => c.key === key);
    const nowMs = options.nowMs ?? Date.now();
    const expiryMin = Math.max(1, options.signalExpiryMinutes ?? 15);

    // 1. Signal confirmation strength (candle + trigger confirmation)
    const candleP = getPillar('CANDLE_CONFIRMATION');
    const confNorm = Math.min(
      1,
      Math.max(0, (signal.qualityScore / 100) * 0.7 + (candleP?.passed ? 0.3 : 0))
    );

    // 2. Trend alignment (single non-duplicated trend measure: HTF + EMA/VWAP alignment)
    const htfP = getPillar('HTF_TREND');
    const emaP = getPillar('EMA_ALIGNMENT');
    const trendNorm = ((htfP?.passed ? 0.6 : 0.15) + (emaP?.passed ? 0.4 : 0.1));

    // 3. Volume confirmation
    const volP = getPillar('VOLUME_CONFIRMATION');
    const volNorm = volP ? (volP.passed ? 1.0 : 0.25) : 0.5;

    // 4. Market structure (clean S/R headroom without opposing barrier)
    const structP = getPillar('MARKET_STRUCTURE');
    const oppBlocked = signal.rejectionChecklist.some(
      (g) => g.code === 'OPPOSING_LEVEL_BLOCK' && g.failed
    );
    const structNorm = oppBlocked ? 0 : structP?.passed ? 1.0 : 0.4;

    // 5. Entry quality (VWAP/value-zone proximity, penalizes extended chasing)
    const vwapP = getPillar('VWAP_POSITION');
    const extFailed = signal.rejectionChecklist.some(
      (g) => g.code === 'ENTRY_EXTENDED' && g.failed
    );
    const entryNorm = extFailed ? 0.1 : vwapP?.passed ? 0.95 : 0.55;

    // 6. Risk-Reward ratio (1.2R -> 0.2, 2.0R -> 0.75, >=2.5R -> 1.0)
    const rrNorm = Math.min(1, Math.max(0, (signal.rrT1 - 1.0) / 1.5));

    // 7. Stop-loss distance efficiency (optimal 0.8x..1.6x ATR; penalizes overly wide SL)
    const slAtrRatio = signal.atr14 > 0 ? signal.riskPerShare / signal.atr14 : 1.25;
    const slNorm =
      slAtrRatio >= 0.75 && slAtrRatio <= 1.65
        ? 1.0
        : slAtrRatio > 1.65
        ? Math.max(0.2, 1 - (slAtrRatio - 1.65) * 0.55)
        : 0.6;

    // 8. Execution cost efficiency (round-trip charges as % of expected T1 reward)
    const sampleQty = Math.max(1, Math.floor(10000 / Math.max(signal.entryPrice, 1)));
    const estCost = calculateIndianEquityCharges(
      signal.entryPrice,
      signal.target1,
      sampleQty,
      signal.direction === 'BULLISH' ? 'LONG' : 'SHORT',
      'INTRADAY'
    ).totalCharges;
    const t1RewardRs = Math.max(1, Math.abs(signal.target1 - signal.entryPrice) * sampleQty);
    const costRatio = estCost / t1RewardRs; // lower is better (<= 0.05 -> 1.0, >= 0.35 -> 0.1)
    const costNorm = Math.min(1, Math.max(0.1, 1 - costRatio * 2.5));

    // 9. Signal freshness (linear decay across signalExpiryMinutes)
    const ageMin = Math.max(0, (nowMs - Date.parse(signal.generatedAt)) / 60000);
    const freshNorm = Math.min(1, Math.max(0, 1 - ageMin / expiryMin));

    // 10. Strategy-specific historical performance (used ONLY if >= 5 reliable trades exist)
    const histStat =
      options.historicalStats?.[signal.strategyId] ||
      options.historicalStats?.[signal.strategyName];
    const historicalSampleUsed = Boolean(histStat && histStat.trades >= 5);
    const histNorm = historicalSampleUsed && histStat
      ? Math.min(1, Math.max(0.1, (histStat.winRatePct / 100) * 0.6 + Math.max(0, Math.min(1, (histStat.expectancyR + 0.5) / 2)) * 0.4))
      : 0.5;

    const specs: Array<{
      key: keyof PriorityWeightConfig;
      label: string;
      weight: number;
      norm: number;
      detail: string;
    }> = [
      {
        key: 'confirmationStrength',
        label: 'Confirmation Strength',
        weight: normW(rawW.confirmationStrength),
        norm: confNorm,
        detail: `Quality ${signal.qualityScore}/100 · Candle ${candleP?.passed ? 'Confirmed' : 'Pending'}`,
      },
      {
        key: 'trendAlignment',
        label: 'Trend Alignment',
        weight: normW(rawW.trendAlignment),
        norm: trendNorm,
        detail: `HTF ${htfP?.passed ? 'Aligned' : 'Neutral'} · EMA ${emaP?.passed ? 'Aligned' : 'Mixed'}`,
      },
      {
        key: 'volumeConfirmation',
        label: 'Volume Confirmation',
        weight: normW(rawW.volumeConfirmation),
        norm: volNorm,
        detail: volP?.detail || 'Standard volume check',
      },
      {
        key: 'marketStructure',
        label: 'Market Structure',
        weight: normW(rawW.marketStructure),
        norm: structNorm,
        detail: structP?.detail || 'S/R structure evaluated',
      },
      {
        key: 'entryQuality',
        label: 'Entry Quality',
        weight: normW(rawW.entryQuality),
        norm: entryNorm,
        detail: extFailed ? 'Extended from value zone' : vwapP?.detail || 'Clean entry proximity',
      },
      {
        key: 'riskRewardRatio',
        label: 'Risk-Reward Ratio',
        weight: normW(rawW.riskRewardRatio),
        norm: rrNorm,
        detail: `T1 R:R 1:${signal.rrT1} (T2 1:${signal.rrT2})`,
      },
      {
        key: 'stopLossDistance',
        label: 'Stop-Loss Distance',
        weight: normW(rawW.stopLossDistance),
        norm: slNorm,
        detail: `${slAtrRatio.toFixed(2)}× ATR (₹${signal.riskPerShare.toFixed(2)}/unit)`,
      },
      {
        key: 'executionCost',
        label: 'Execution Cost Impact',
        weight: normW(rawW.executionCost),
        norm: costNorm,
        detail: `Est. charges ${(costRatio * 100).toFixed(1)}% of T1 reward`,
      },
      {
        key: 'signalFreshness',
        label: 'Signal Freshness',
        weight: normW(rawW.signalFreshness),
        norm: freshNorm,
        detail: `${ageMin.toFixed(1)}m old (expires at ${expiryMin}m)`,
      },
      {
        key: 'historicalPerformance',
        label: 'Strategy Historical Perf',
        weight: normW(rawW.historicalPerformance),
        norm: histNorm,
        detail: historicalSampleUsed && histStat
          ? `${histStat.trades} trades · ${histStat.winRatePct}% WR · ${histStat.expectancyR}R`
          : 'Neutral baseline (< 5 closed trades)',
      },
    ];

    const factors: PriorityScoreFactor[] = specs.map((s) => ({
      key: s.key,
      label: s.label,
      weight: Number(s.weight.toFixed(1)),
      normalizedScore: Number(s.norm.toFixed(2)),
      weightedPoints: Number((s.weight * s.norm).toFixed(1)),
      detail: s.detail,
    }));

    const totalScore = Math.min(
      100,
      Math.max(0, Math.round(factors.reduce((acc, f) => acc + f.weightedPoints, 0)))
    );

    return {
      totalScore,
      historicalSampleUsed,
      factors,
    };
  }

  public computePriorityScore(
    signal: TradingSignal,
    historicalStrategyWinRate?: number,
    weights?: PriorityWeightConfig
  ): number {
    const stats: Record<string, StrategyHistoricalStat> | undefined =
      historicalStrategyWinRate !== undefined
        ? {
            [signal.strategyId]: {
              trades: 10,
              winRatePct: historicalStrategyWinRate,
              expectancyR: (historicalStrategyWinRate - 45) / 30,
            },
          }
        : undefined;
    return this.evaluatePriority(signal, { weights, historicalStats: stats }).totalScore;
  }

  public rankQueue(queue: QueuedAutoSignal[], nowMs: number = Date.now()): {
    eligible: QueuedAutoSignal[];
    expired: QueuedAutoSignal[];
  } {
    const eligible: QueuedAutoSignal[] = [];
    const expired: QueuedAutoSignal[] = [];

    for (const item of queue) {
      const expMs = Date.parse(item.expiryTimestamp);
      if (item.validationStatus !== 'VALID' || (!Number.isNaN(expMs) && nowMs > expMs)) {
        expired.push({
          ...item,
          validationStatus: 'EXPIRED',
          lifecycleState: 'EXPIRED',
          rejectionOrExpiryReason: item.rejectionOrExpiryReason || 'Signal expired while waiting in queue.',
        });
      } else {
        eligible.push(item);
      }
    }

    eligible.sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return b.signalTimestamp.localeCompare(a.signalTimestamp);
    });

    return { eligible, expired };
  }

  /**
   * Phase 12G Queue Rules #3–#6:
   * Strictly revalidates a queued signal IMMEDIATELY BEFORE execution:
   * - Rejects expired / stale signals.
   * - Rejects signals whose live price moved beyond maxEntryDeviationPct.
   * - Rejects signals whose original setup is invalidated (SL already breached or Target 1 already passed).
   * - Recalculates capital & risk sizing at live price.
   */
  public revalidateQueuedSignalBeforeExecution(params: {
    item: QueuedAutoSignal;
    livePrice: number;
    config: AutoCapitalConfig;
    capitalSnapshot: CapitalAllocationSnapshot;
    nowMs?: number;
  }): {
    eligible: boolean;
    status: 'VALID' | 'EXPIRED' | 'REJECTED';
    reason?: string;
    recalculatedQty: number;
    recalculatedCapital: number;
    recalculatedRisk: number;
  } {
    const { item, livePrice, config, capitalSnapshot } = params;
    const nowMs = params.nowMs ?? Date.now();

    // 1. Never execute a stale / expired queued signal
    const expMs = Date.parse(item.expiryTimestamp);
    if (!Number.isNaN(expMs) && nowMs > expMs) {
      return {
        eligible: false,
        status: 'EXPIRED',
        reason: 'Queued signal expired prior to execution.',
        recalculatedQty: 0,
        recalculatedCapital: 0,
        recalculatedRisk: 0,
      };
    }

    // 2. Setup invalidation check (SL hit or T1 already missed)
    const isBull = item.direction === 'BULLISH';
    if (isBull ? livePrice <= item.stopLoss : livePrice >= item.stopLoss) {
      return {
        eligible: false,
        status: 'REJECTED',
        reason: `Original setup invalidated: live price ₹${livePrice.toFixed(2)} breached Stop-Loss ₹${item.stopLoss.toFixed(2)}.`,
        recalculatedQty: 0,
        recalculatedCapital: 0,
        recalculatedRisk: 0,
      };
    }
    if (isBull ? livePrice >= item.target1 : livePrice <= item.target1) {
      return {
        eligible: false,
        status: 'REJECTED',
        reason: `Original setup missed: live price ₹${livePrice.toFixed(2)} already reached Target 1 ₹${item.target1.toFixed(2)}.`,
        recalculatedQty: 0,
        recalculatedCapital: 0,
        recalculatedRisk: 0,
      };
    }

    // 3. Entry-price deviation check
    const devPct = Math.abs((livePrice - item.entryPrice) / Math.max(item.entryPrice, 0.01)) * 100;
    if (devPct > config.maxEntryDeviationPct) {
      return {
        eligible: false,
        status: 'REJECTED',
        reason: `Entry price deviated ${devPct.toFixed(2)}% from ₹${item.entryPrice.toFixed(2)} (max ${config.maxEntryDeviationPct}%).`,
        recalculatedQty: 0,
        recalculatedCapital: 0,
        recalculatedRisk: 0,
      };
    }

    // 4. Fresh capital & risk sizing at livePrice
    const sizing = capitalAllocationManager.calculatePositionSize({
      symbol: item.symbol,
      entryPrice: livePrice,
      stopLoss: item.stopLoss,
      lotSize: 1,
      config,
      snapshot: capitalSnapshot,
    });

    if (!sizing.allowed) {
      return {
        eligible: false,
        status: 'REJECTED',
        reason: sizing.reason || 'Insufficient capital/risk capacity at live revalidation.',
        recalculatedQty: 0,
        recalculatedCapital: sizing.capitalRequired,
        recalculatedRisk: sizing.riskRequired,
      };
    }

    return {
      eligible: true,
      status: 'VALID',
      recalculatedQty: sizing.quantity,
      recalculatedCapital: sizing.capitalRequired,
      recalculatedRisk: sizing.riskRequired,
    };
  }
}

export const signalPriorityEngine = new SignalPriorityEngine();
