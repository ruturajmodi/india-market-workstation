import { useCallback, useEffect, useState } from 'react';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import { HeatmapSnapshot } from '../types/market';
import { WatchlistRecord } from '../types/preferences';
import { buildDemoHeatmapSnapshot } from '../utils/demoMarketData';

interface UseHeatmapDataParams {
  demoMode: boolean;
  isOnline: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
}

export function useHeatmapData({
  demoMode,
  isOnline,
  activeProvider,
  apiBaseUrlOverride,
}: UseHeatmapDataParams) {
  const [snapshot, setSnapshot] = useState<HeatmapSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);

  const loadWatchlists = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const list = await indexedDbService.getWatchlists();
      setWatchlists(list);
    } catch {
      setWatchlists([]);
    }
  }, []);

  const loadHeatmap = useCallback(
    async (bypassCache = false) => {
      if (demoMode) {
        setSnapshot(buildDemoHeatmapSnapshot());
        setError(null);
        setLoading(false);
        return;
      }

      if (!isOnline) {
        setSnapshot(null);
        setError('Offline mode active: heatmap quotes are withheld to prevent stale prices appearing live.');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await marketDataManager.getHeatmapSnapshot(bypassCache);
        setSnapshot(res);
      } catch (err) {
        setSnapshot(null);
        setError(err instanceof Error ? err.message : 'Unable to fetch heatmap market data.');
      } finally {
        setLoading(false);
      }
    },
    [demoMode, isOnline]
  );

  useEffect(() => {
    void loadWatchlists();
  }, [loadWatchlists]);

  useEffect(() => {
    void loadHeatmap(false);
  }, [loadHeatmap, activeProvider, apiBaseUrlOverride]);

  const refresh = useCallback(async () => {
    marketDataManager.clearCache();
    await Promise.all([loadHeatmap(true), loadWatchlists()]);
  }, [loadHeatmap, loadWatchlists]);

  return {
    snapshot,
    loading,
    error,
    watchlists,
    reloadWatchlists: loadWatchlists,
    refresh,
  };
}
