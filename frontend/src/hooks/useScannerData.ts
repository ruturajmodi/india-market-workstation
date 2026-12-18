import { useCallback, useEffect, useMemo, useState } from 'react';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import {
  SavedCustomScan,
  ScannerDatasetResponse,
  ScannerEvaluatedRow,
  Timeframe,
} from '../types/market';
import { WatchlistRecord } from '../types/preferences';
import { buildDemoScannerDataset } from '../utils/demoMarketData';
import { evaluateStockScan } from '../utils/scannerEngine';

interface UseScannerDataParams {
  timeframe: Timeframe;
  demoMode: boolean;
  isOnline: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
}

export function useScannerData({
  timeframe,
  demoMode,
  isOnline,
  activeProvider,
  apiBaseUrlOverride,
}: UseScannerDataParams) {
  const [dataset, setDataset] = useState<ScannerDatasetResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [savedScans, setSavedScans] = useState<SavedCustomScan[]>([]);

  const loadLocalMeta = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const [wls, scans] = await Promise.all([
        indexedDbService.getWatchlists(),
        indexedDbService.getCustomScans(),
      ]);
      setWatchlists(wls);
      setSavedScans(scans);
    } catch {
      setWatchlists([]);
      setSavedScans([]);
    }
  }, []);

  const runScan = useCallback(
    async (bypassCache = false, symbols?: string[]) => {
      if (demoMode) {
        setDataset(buildDemoScannerDataset(timeframe));
        setError(null);
        setLoading(false);
        return;
      }

      if (!isOnline) {
        setDataset(null);
        setError('Offline mode active: live/delayed stock scanning is unavailable while disconnected.');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await marketDataManager.getScannerDataset(timeframe, symbols, bypassCache);
        setDataset(res);
      } catch (err) {
        setDataset(null);
        setError(err instanceof Error ? err.message : 'Unable to fetch scanner data from backend.');
      } finally {
        setLoading(false);
      }
    },
    [timeframe, demoMode, isOnline]
  );

  useEffect(() => {
    void loadLocalMeta();
  }, [loadLocalMeta]);

  useEffect(() => {
    void runScan(false);
  }, [runScan, activeProvider, apiBaseUrlOverride]);

  const evaluatedRows: ScannerEvaluatedRow[] = useMemo(() => {
    if (!dataset || !dataset.available) return [];
    return dataset.items.map((item) => evaluateStockScan(item, dataset.benchmarkChangePercent));
  }, [dataset]);

  const saveCustomScan = useCallback(
    async (scan: SavedCustomScan) => {
      await indexedDbService.saveCustomScan(scan);
      await loadLocalMeta();
    },
    [loadLocalMeta]
  );

  const deleteCustomScan = useCallback(
    async (id: string) => {
      await indexedDbService.deleteCustomScan(id);
      await loadLocalMeta();
    },
    [loadLocalMeta]
  );

  const refresh = useCallback(async () => {
    marketDataManager.clearCache();
    await Promise.all([runScan(true), loadLocalMeta()]);
  }, [runScan, loadLocalMeta]);

  return {
    dataset,
    evaluatedRows,
    loading,
    error,
    watchlists,
    savedScans,
    saveCustomScan,
    deleteCustomScan,
    refresh,
  };
}
