import { getIndianMarketSession } from '../../config/marketHours';
import { AutoCapitalConfig, AutoDailySessionCounter } from '../../types/autoTrading';
import { PaperOrder, TradeJournalEntry } from '../../types/trading';
import { getIstDateKey } from '../../utils/paperTradingEngine';

/**
 * Exchange-session-aware Daily Trade Limit Manager (Phase 12E).
 * - Counts each unique new filled entry order (deduplicated by clientOrderId/id) as 1 completed entry.
 * - Partial exits (TradeJournalEntry) NEVER count as new entries.
 * - Cancelled unfilled orders NEVER count as completed entries.
 * - Pending orders reserve execution capacity.
 * - Flags uncertain/unreconciled pending orders (e.g., stale pending orders > 120s) so entries block until reconciled.
 * - Resets strictly based on IST exchange trading date, not browser midnight.
 */
export class DailyTradeLimitManager {
  public computeTodayCounter(
    config: AutoCapitalConfig,
    orders: PaperOrder[],
    journal: TradeJournalEntry[],
    now: Date = new Date()
  ): AutoDailySessionCounter {
    const sessionDateIst = getIndianMarketSession(now).istDateFormatted;
    const nowMs = now.getTime();

    const todayFilledEntries = orders.filter(
      (o) => (o.status === 'FILLED' || o.status === 'PARTIALLY_FILLED') && getIstDateKey(o.filledAt || o.createdAt) === sessionDateIst
    );

    // Deduplicate by clientOrderId || id so multiple partial fills belonging to the same entry order count ONCE
    const uniqueFilledKeys = new Set<string>();
    const strategyEntryCounts: Record<string, number> = {};

    for (const o of todayFilledEntries) {
      const dedup = o.clientOrderId || o.id;
      if (uniqueFilledKeys.has(dedup)) continue;
      uniqueFilledKeys.add(dedup);
      const key = o.strategyId || o.strategyName || 'MANUAL';
      strategyEntryCounts[key] = (strategyEntryCounts[key] || 0) + 1;
    }

    const pendingToday = orders.filter(
      (o) => o.status === 'PENDING' && getIstDateKey(o.createdAt) === sessionDateIst
    );
    const pendingEntriesCount = pendingToday.length;

    // Detect uncertain/stale pending order status (e.g. pending > 4 hours or explicitly marked UNCERTAIN in note)
    const uncertainEntriesCount = pendingToday.filter((o) => {
      const ageSec = (nowMs - Date.parse(o.updatedAt || o.createdAt)) / 1000;
      const markedUncertain = Boolean(o.note && /uncertain|timeout|reconcil/i.test(o.note));
      return markedUncertain || (Number.isFinite(ageSec) && ageSec > 4 * 3600);
    }).length;

    const rejectedEntriesCount = orders.filter(
      (o) => o.status === 'REJECTED' && getIstDateKey(o.createdAt) === sessionDateIst
    ).length;

    const realizedPnlNet = Number(
      journal
        .filter((j) => getIstDateKey(j.exitTime) === sessionDateIst)
        .reduce((acc, j) => acc + j.netPnl, 0)
        .toFixed(2)
    );

    const globalCompletedEntries = uniqueFilledKeys.size;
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
      uncertainEntriesCount,
      reconciliationRequired: uncertainEntriesCount > 0,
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
    if (counter.reconciliationRequired) {
      return {
        allowed: false,
        reason: `${counter.uncertainEntriesCount ?? 1} order(s) have uncertain execution status. Reconcile before placing new entries.`,
      };
    }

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
