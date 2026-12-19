import { getIndianMarketSession } from '../../config/marketHours';
import { AutoCapitalConfig, AutoDailySessionCounter } from '../../types/autoTrading';
import { PaperOrder, TradeJournalEntry } from '../../types/trading';
import { getIstDateKey } from '../../utils/paperTradingEngine';

/**
 * Exchange-session-aware Daily Trade Limit Manager.
 * - Counts each new filled entry order as 1 completed entry (partial exits never count as new entries).
 * - Cancelled unfilled orders do not count.
 * - Pending orders reserve execution capacity.
 * - Resets strictly based on IST exchange trading date, not local browser midnight.
 */
export class DailyTradeLimitManager {
  public computeTodayCounter(
    config: AutoCapitalConfig,
    orders: PaperOrder[],
    journal: TradeJournalEntry[],
    now: Date = new Date()
  ): AutoDailySessionCounter {
    const sessionDateIst = getIndianMarketSession(now).istDateFormatted;

    const todayFilledEntries = orders.filter(
      (o) => o.status === 'FILLED' && getIstDateKey(o.filledAt || o.createdAt) === sessionDateIst
    );

    // Deduplicate by order ID so multiple fills on the same entry order count once
    const uniqueFilledIds = new Set<string>();
    const strategyEntryCounts: Record<string, number> = {};

    for (const o of todayFilledEntries) {
      if (uniqueFilledIds.has(o.id)) continue;
      uniqueFilledIds.add(o.id);
      const key = o.strategyId || o.strategyName || 'MANUAL';
      strategyEntryCounts[key] = (strategyEntryCounts[key] || 0) + 1;
    }

    const pendingEntriesCount = orders.filter(
      (o) => o.status === 'PENDING' && getIstDateKey(o.createdAt) === sessionDateIst
    ).length;

    const rejectedEntriesCount = orders.filter(
      (o) => o.status === 'REJECTED' && getIstDateKey(o.createdAt) === sessionDateIst
    ).length;

    const realizedPnlNet = Number(
      journal
        .filter((j) => getIstDateKey(j.exitTime) === sessionDateIst)
        .reduce((acc, j) => acc + j.netPnl, 0)
        .toFixed(2)
    );

    const globalCompletedEntries = uniqueFilledIds.size;
    const remainingDailySlots = Math.max(
      0,
      config.maxDailyCompletedEntries - globalCompletedEntries - pendingEntriesCount
    );

    return {
      id: sessionDateIst,
      sessionDateIst,
      globalCompletedEntries,
      maxDailyCompletedEntries: config.maxDailyCompletedEntries,
      remainingDailySlots,
      pendingEntriesCount,
      rejectedEntriesCount,
      strategyEntryCounts,
      realizedPnlNet,
      updatedAt: now.toISOString(),
    };
  }

  public canAcceptNewEntry(
    counter: AutoDailySessionCounter,
    strategyKey?: string,
    perStrategyCap?: number
  ): { allowed: boolean; reason?: string } {
    if (counter.remainingDailySlots <= 0) {
      return {
        allowed: false,
        reason: `Global daily trade limit reached (${counter.globalCompletedEntries}/${counter.maxDailyCompletedEntries} completed, ${counter.pendingEntriesCount} pending). No new entries until next trading session.`,
      };
    }

    if (strategyKey && perStrategyCap && perStrategyCap > 0) {
      const used = counter.strategyEntryCounts[strategyKey] || 0;
      if (used >= perStrategyCap) {
        return {
          allowed: false,
          reason: `Strategy daily limit reached (${used}/${perStrategyCap}) for ${strategyKey}.`,
        };
      }
    }

    return { allowed: true };
  }
}

export const dailyTradeLimitManager = new DailyTradeLimitManager();
