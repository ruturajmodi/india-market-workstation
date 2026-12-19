import { QueuedAutoSignal } from '../../types/autoTrading';
import { TradingSignal } from '../../types/signals';

/**
 * Transparent Signal Priority Engine.
 * Ranks validated signals deterministically without double-counting correlated indicators.
 * High priority scores NEVER override mandatory validation or risk limits.
 */
export class SignalPriorityEngine {
  public computePriorityScore(
    signal: TradingSignal,
    historicalStrategyWinRate?: number
  ): number {
    // 1. Signal confirmation & structural quality (0..55 pts from 10-pillar score)
    const qualityComponent = Math.min(55, (signal.qualityScore / 100) * 55);

    // 2. Risk-Reward efficiency (0..20 pts; 1.5R -> 12pts, >=2.5R -> 20pts)
    const rrComponent = Math.min(20, Math.max(0, (signal.rrT1 - 1.0) * 13.3));

    // 3. Signal freshness (0..15 pts; decays linearly over 15 minutes)
    const ageMs = Math.max(0, Date.now() - Date.parse(signal.generatedAt));
    const ageMin = ageMs / 60000;
    const freshnessComponent = Math.max(0, 15 * (1 - ageMin / 15));

    // 4. Optional strategy historical reliability bonus (0..10 pts; neutral 5 pts if insufficient sample)
    const perfComponent =
      historicalStrategyWinRate !== undefined && Number.isFinite(historicalStrategyWinRate)
        ? Math.min(10, Math.max(0, (historicalStrategyWinRate / 100) * 10))
        : 5;

    return Math.min(100, Math.round(qualityComponent + rrComponent + freshnessComponent + perfComponent));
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
}

export const signalPriorityEngine = new SignalPriorityEngine();
