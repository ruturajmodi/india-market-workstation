import { useCallback, useEffect, useMemo, useState } from 'react';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import { OptionChainSnapshot, SavedOptionStrategy } from '../types/options';
import { buildDemoOptionChain } from '../utils/demoOptionsData';
import { analyzeOptionChain } from '../utils/optionsEngine';

interface UseOptionsDataParams {
  underlying: string;
  expiryDate: string;
  demoMode: boolean;
  isOnline: boolean;
  apiBaseUrlOverride: string;
}

export function useOptionsData({
  underlying,
  expiryDate,
  demoMode,
  isOnline,
  apiBaseUrlOverride,
}: UseOptionsDataParams) {
  const [snapshot, setSnapshot] = useState<OptionChainSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedStrategies, setSavedStrategies] = useState<SavedOptionStrategy[]>([]);

  const loadSavedStrategies = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const list = await indexedDbService.getSavedOptionStrategies();
      setSavedStrategies(list);
    } catch {
      setSavedStrategies([]);
    }
  }, []);

  const loadChain = useCallback(
    async (bypassCache = false) => {
      if (demoMode) {
        const demoChain = buildDemoOptionChain(underlying, expiryDate || undefined);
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
            : 'Unable to load Option Chain. Configure Upstox API in backend/.env or enable DEMO Preview.'
        );
      } finally {
        setLoading(false);
      }
    },
    [underlying, expiryDate, demoMode, isOnline]
  );

  useEffect(() => {
    void loadSavedStrategies();
  }, [loadSavedStrategies]);

  useEffect(() => {
    void loadChain(false);
  }, [loadChain, apiBaseUrlOverride]);

  const analytics = useMemo(() => {
    if (!snapshot || !snapshot.available || snapshot.rows.length === 0) return null;
    return analyzeOptionChain(snapshot);
  }, [snapshot]);

  const saveStrategy = useCallback(
    async (strategy: SavedOptionStrategy) => {
      await indexedDbService.saveOptionStrategy(strategy);
      await loadSavedStrategies();
    },
    [loadSavedStrategies]
  );

  const deleteStrategy = useCallback(
    async (id: string) => {
      await indexedDbService.deleteOptionStrategy(id);
      await loadSavedStrategies();
    },
    [loadSavedStrategies]
  );

  const refresh = useCallback(async () => {
    marketDataManager.clearCache();
    await Promise.all([loadChain(true), loadSavedStrategies()]);
  }, [loadChain, loadSavedStrategies]);

  return {
    snapshot,
    analytics,
    loading,
    error,
    savedStrategies,
    saveStrategy,
    deleteStrategy,
    refresh,
  };
}
