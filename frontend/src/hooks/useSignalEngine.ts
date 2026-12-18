import { useCallback, useEffect, useMemo, useState } from 'react';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import { MarketSessionInfo, ScannerDatasetResponse, Timeframe } from '../types/market';
import { SignalEngineConfig, TradingSignal } from '../types/signals';
import { buildDemoScannerDataset } from '../utils/demoMarketData';
import { evaluateSignalEngine, reconcileTrackedSignal } from '../utils/signalEngine';

interface UseSignalEngineParams {
  timeframe: Timeframe;
  sessionInfo: MarketSessionInfo;
  config: SignalEngineConfig;
  demoMode: boolean;
  isOnline: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
}

export function useSignalEngine({
  timeframe,
  sessionInfo,
  config,
  demoMode,
  isOnline,
  activeProvider,
  apiBaseUrlOverride,
}: UseSignalEngineParams) {
  const [dataset, setDataset] = useState<ScannerDatasetResponse | null>(null);
  const [trackedSignals, setTrackedSignals] = useState<TradingSignal[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTracked = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const saved = await indexedDbService.getTradingSignals();
      setTrackedSignals(saved);
    } catch {
      setTrackedSignals([]);
    }
  }, []);

  const fetchDataset = useCallback(
    async (bypassCache = false) => {
      if (demoMode) {
        setDataset(buildDemoScannerDataset(timeframe));
        setError(null);
        setLoading(false);
        return;
      }

      if (!isOnline) {
        setDataset(null);
        setError('Offline mode active: live/delayed signal evaluation is paused to prevent stale signals.');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await marketDataManager.getScannerDataset(timeframe, undefined, bypassCache);
        setDataset(res);
      } catch (err) {
        setDataset(null);
        setError(err instanceof Error ? err.message : 'Unable to fetch market data for signal engine.');
      } finally {
        setLoading(false);
      }
    },
    [timeframe, demoMode, isOnline]
  );

  useEffect(() => {
    void loadTracked();
  }, [loadTracked]);

  useEffect(() => {
    void fetchDataset(false);
  }, [fetchDataset, activeProvider, apiBaseUrlOverride]);

  // Reconcile persisted active/triggered signals whenever fresh quotes arrive
  const reconciledTracked = useMemo(() => {
    if (!dataset || !dataset.available) return trackedSignals;
    const priceBySymbol = new Map(dataset.items.map((i) => [i.symbol, i.quote.lastPrice]));
    return trackedSignals.map((sig) =>
      reconcileTrackedSignal(sig, priceBySymbol.get(sig.symbol) ?? null)
    );
  }, [trackedSignals, dataset]);

  // Active dedup keys from persisted CONFIRMED / TRIGGERED setups
  const activeDedupKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const sig of reconciledTracked) {
      if (sig.status === 'CONFIRMED' || sig.status === 'TRIGGERED') {
        keys.add(sig.dedupKey);
      }
    }
    return keys;
  }, [reconciledTracked]);

  // Run pure Phase 4 11-strategy engine on current dataset
  const liveEvaluated = useMemo(() => {
    if (!dataset || !dataset.available) return [];
    return evaluateSignalEngine({
      items: dataset.items,
      timeframe,
      benchmarkChangePercent: dataset.benchmarkChangePercent,
      sessionInfo,
      config,
      isDemoMode: demoMode,
      existingActiveDedupKeys: activeDedupKeys,
    });
  }, [dataset, timeframe, sessionInfo, config, demoMode, activeDedupKeys]);

  // Separate strict buckets
  const buckets = useMemo(() => {
    const confirmedFresh = liveEvaluated.filter((s) => s.status === 'CONFIRMED');
    const provisional = liveEvaluated.filter((s) => s.status === 'PROVISIONAL');
    const rejected = liveEvaluated.filter((s) => s.status === 'REJECTED');

    const activeSaved = reconciledTracked.filter((s) => s.status === 'CONFIRMED');
    const triggered = reconciledTracked.filter((s) => s.status === 'TRIGGERED');
    const invalidated = reconciledTracked.filter((s) => s.status === 'INVALIDATED');
    const completed = reconciledTracked.filter((s) => s.status === 'COMPLETED');

    // Active Setups combines persisted active setups + fresh confirmed setups (deduped)
    const activeSetups = [...activeSaved, ...confirmedFresh];

    return {
      confirmedFresh,
      provisional,
      activeSetups,
      triggered,
      invalidated,
      completed,
      rejected,
    };
  }, [liveEvaluated, reconciledTracked]);

  const transitionSignal = useCallback(
    async (
      signal: TradingSignal,
      nextStatus: 'CONFIRMED' | 'TRIGGERED' | 'INVALIDATED' | 'COMPLETED',
      outcomeNote?: string
    ) => {
      const nowIso = new Date().toISOString();
      const updated: TradingSignal = {
        ...signal,
        status: nextStatus,
        isProvisional: false,
        updatedAt: nowIso,
        triggeredAt: nextStatus === 'TRIGGERED' ? nowIso : signal.triggeredAt,
        completedAt: nextStatus === 'COMPLETED' ? nowIso : signal.completedAt,
        outcomeNote: outcomeNote || signal.outcomeNote,
      };
      await indexedDbService.saveTradingSignal(updated);
      await loadTracked();
    },
    [loadTracked]
  );

  const deleteTrackedSignal = useCallback(
    async (id: string) => {
      await indexedDbService.deleteTradingSignal(id);
      await loadTracked();
    },
    [loadTracked]
  );

  const clearTrackedHistory = useCallback(async () => {
    await indexedDbService.clearTradingSignals();
    await loadTracked();
  }, [loadTracked]);

  const refresh = useCallback(async () => {
    marketDataManager.clearCache();
    await Promise.all([fetchDataset(true), loadTracked()]);
  }, [fetchDataset, loadTracked]);

  return {
    dataset,
    buckets,
    loading,
    error,
    transitionSignal,
    deleteTrackedSignal,
    clearTrackedHistory,
    refresh,
  };
}
