import { useCallback, useEffect, useMemo, useState } from 'react';
import { FNO_UNDERLYINGS, FnoUnderlyingSpec } from '../config/fnoInstruments';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import {
  OptionChainSnapshot,
  OptionChainSourceMode,
  SavedOptionStrategy,
} from '../types/options';
import { WatchlistRecord } from '../types/preferences';
import { buildDemoOptionChain } from '../utils/demoOptionsData';
import { analyzeOptionChain } from '../utils/optionsEngine';

interface UseOptionsDataParams {
  underlying: string;
  expiryDate: string;
  demoMode: boolean;
  isOnline: boolean;
  apiBaseUrlOverride: string;
  workerBaseUrl: string;
  optionChainSource: OptionChainSourceMode;
}

export function useOptionsData({
  underlying,
  expiryDate,
  demoMode,
  isOnline,
  apiBaseUrlOverride,
  workerBaseUrl,
  optionChainSource,
}: UseOptionsDataParams) {
  const [snapshot, setSnapshot] = useState<OptionChainSnapshot | null>(null);
  const [underlyings, setUnderlyings] = useState<FnoUnderlyingSpec[]>(FNO_UNDERLYINGS);
  const [directorySource, setDirectorySource] = useState<string>('BUILTIN_CATALOG (210)');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedStrategies, setSavedStrategies] = useState<SavedOptionStrategy[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);

  const loadLocalAssets = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const [list, wls] = await Promise.all([
        indexedDbService.getSavedOptionStrategies(),
        indexedDbService.getWatchlists(),
      ]);
      setSavedStrategies(list);
      setWatchlists(wls);
    } catch {
      setSavedStrategies([]);
      setWatchlists([]);
    }
  }, []);

  // Dynamically refresh the complete NSE/BSE F&O stock directory from Worker or Backend API
  const loadFnoDirectory = useCallback(
    async (forceRefresh = false) => {
      if (demoMode || !isOnline) {
        setUnderlyings(FNO_UNDERLYINGS);
        setDirectorySource(`BUILTIN_CATALOG (${FNO_UNDERLYINGS.length})`);
        return;
      }

      try {
        const dir = await marketDataManager.getFnoUnderlyings(forceRefresh);
        if (Array.isArray(dir.underlyings) && dir.underlyings.length > 0) {
          // Merge dynamic master with built-in catalog so BSE SENSEX and sector tags stay preserved
          const merged = new Map<string, FnoUnderlyingSpec>();
          for (const b of FNO_UNDERLYINGS) merged.set(b.symbol, b);
          for (const d of dir.underlyings) {
            const existing = merged.get(d.symbol);
            merged.set(d.symbol, {
              ...d,
              sector: existing?.sector || d.sector || 'F&O',
              displayName: existing?.displayName || d.displayName || d.symbol,
            });
          }
          const sorted = Array.from(merged.values()).sort((a, b) => {
            if (a.kind !== b.kind) return a.kind === 'INDEX' ? -1 : 1;
            return a.symbol.localeCompare(b.symbol);
          });
          setUnderlyings(sorted);
          setDirectorySource(`${dir.source} (${sorted.length})`);
        }
      } catch {
        setUnderlyings(FNO_UNDERLYINGS);
        setDirectorySource(`BUILTIN_CATALOG (${FNO_UNDERLYINGS.length})`);
      }
    },
    [demoMode, isOnline]
  );

  const loadChain = useCallback(
    async (bypassCache = false) => {
      if (demoMode) {
        const demoChain = buildDemoOptionChain(underlying, expiryDate || undefined, underlyings);
        setSnapshot(demoChain);
        setError(null);
        setLoading(false);
        return;
      }

      if (!isOnline) {
        setSnapshot(null);
        setError('Offline mode active: live Option Chain data is unavailable while disconnected.');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await marketDataManager.getOptionChain(
          underlying,
          expiryDate || undefined,
          bypassCache
        );
        setSnapshot(res);
      } catch (err) {
        setSnapshot(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load Option Chain. Configure Cloudflare Worker URL or Backend API in Data Source, or enable DEMO Preview.'
        );
      } finally {
        setLoading(false);
      }
    },
    [underlying, expiryDate, demoMode, isOnline, underlyings]
  );

  useEffect(() => {
    void loadLocalAssets();
  }, [loadLocalAssets]);

  useEffect(() => {
    void loadFnoDirectory(false);
  }, [loadFnoDirectory, apiBaseUrlOverride, workerBaseUrl, optionChainSource]);

  useEffect(() => {
    void loadChain(false);
  }, [loadChain, apiBaseUrlOverride, workerBaseUrl, optionChainSource]);

  const analytics = useMemo(() => {
    if (!snapshot || !snapshot.available || snapshot.rows.length === 0) return null;
    return analyzeOptionChain(snapshot);
  }, [snapshot]);

  const saveStrategy = useCallback(
    async (strategy: SavedOptionStrategy) => {
      await indexedDbService.saveOptionStrategy(strategy);
      await loadLocalAssets();
    },
    [loadLocalAssets]
  );

  const deleteStrategy = useCallback(
    async (id: string) => {
      await indexedDbService.deleteOptionStrategy(id);
      await loadLocalAssets();
    },
    [loadLocalAssets]
  );

  const refresh = useCallback(async () => {
    marketDataManager.clearCache();
    await Promise.all([loadFnoDirectory(true), loadChain(true), loadLocalAssets()]);
  }, [loadFnoDirectory, loadChain, loadLocalAssets]);

  return {
    snapshot,
    underlyings,
    directorySource,
    watchlists,
    analytics,
    loading,
    error,
    savedStrategies,
    saveStrategy,
    deleteStrategy,
    refresh,
  };
}
