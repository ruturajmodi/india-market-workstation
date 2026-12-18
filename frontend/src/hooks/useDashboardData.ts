import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_INDEX_CARDS } from '../config/appConfig';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import {
  CandlesResponse,
  FiiDiiDataset,
  FiiDiiDayEntry,
  IndexCardConfig,
  MarketOverviewData,
  NormalizedQuote,
  Timeframe,
} from '../types/market';
import {
  buildDemoBatchQuotes,
  buildDemoCandles,
  buildDemoFiiDii,
  buildDemoMarketOverview,
} from '../utils/demoMarketData';

interface UseDashboardDataParams {
  chartSymbol: string;
  timeframe: Timeframe;
  demoMode: boolean;
  isOnline: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
}

export function useDashboardData({
  chartSymbol,
  timeframe,
  demoMode,
  isOnline,
  activeProvider,
  apiBaseUrlOverride,
}: UseDashboardDataParams) {
  const [indexCards, setIndexCards] = useState<IndexCardConfig[]>(DEFAULT_INDEX_CARDS);
  const [quotes, setQuotes] = useState<Record<string, NormalizedQuote | null>>({});
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [quotesLoading, setQuotesLoading] = useState(false);

  const [candlesData, setCandlesData] = useState<CandlesResponse | null>(null);
  const [candlesError, setCandlesError] = useState<string | null>(null);
  const [candlesLoading, setCandlesLoading] = useState(false);

  const [overview, setOverview] = useState<MarketOverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [fiiDii, setFiiDii] = useState<FiiDiiDataset | null>(null);
  const [fiiDiiLoading, setFiiDiiLoading] = useState(false);

  // Load persisted index card config from IndexedDB once
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await indexedDbService.initialize();
        const saved = await indexedDbService.getIndexCards();
        if (active && saved.length > 0) {
          setIndexCards(saved);
        }
      } catch {
        // Fallback to defaults if IndexedDB blocked
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadQuotes = useCallback(
    async (cards: IndexCardConfig[], bypassCache = false) => {
      const symbols = Array.from(new Set(cards.map((c) => c.symbol)));
      if (symbols.length === 0) return;

      if (demoMode) {
        setQuotes(buildDemoBatchQuotes(symbols));
        setQuotesError(null);
        setQuotesLoading(false);
        return;
      }

      if (!isOnline) {
        setQuotes({});
        setQuotesError('Offline mode: cached market quotes are withheld to prevent stale prices appearing live.');
        return;
      }

      setQuotesLoading(true);
      setQuotesError(null);
      try {
        const res = await marketDataManager.getBatchQuotes(symbols, bypassCache);
        setQuotes(res);
      } catch (err) {
        setQuotes({});
        setQuotesError(err instanceof Error ? err.message : 'Unable to load index quotes.');
      } finally {
        setQuotesLoading(false);
      }
    },
    [demoMode, isOnline]
  );

  const loadCandles = useCallback(
    async (sym: string, tf: Timeframe, bypassCache = false) => {
      if (demoMode) {
        setCandlesData(buildDemoCandles(sym, tf));
        setCandlesError(null);
        setCandlesLoading(false);
        return;
      }

      if (!isOnline) {
        setCandlesData(null);
        setCandlesError('Offline mode: chart data cannot be fetched while disconnected.');
        return;
      }

      setCandlesLoading(true);
      setCandlesError(null);
      try {
        const res = await marketDataManager.getHistoricalCandles(sym, tf, bypassCache);
        setCandlesData(res);
      } catch (err) {
        setCandlesData(null);
        setCandlesError(err instanceof Error ? err.message : 'Unable to fetch historical candles.');
      } finally {
        setCandlesLoading(false);
      }
    },
    [demoMode, isOnline]
  );

  const loadOverview = useCallback(
    async (bypassCache = false) => {
      if (demoMode) {
        setOverview(buildDemoMarketOverview());
        setOverviewError(null);
        setOverviewLoading(false);
        return;
      }

      if (!isOnline) {
        setOverview(null);
        setOverviewError('Offline mode: market breadth and sector overview unavailable.');
        return;
      }

      setOverviewLoading(true);
      setOverviewError(null);
      try {
        const res = await marketDataManager.getMarketOverview(bypassCache);
        setOverview(res);
      } catch (err) {
        setOverview(null);
        setOverviewError(err instanceof Error ? err.message : 'Unable to fetch market overview.');
      } finally {
        setOverviewLoading(false);
      }
    },
    [demoMode, isOnline]
  );

  const loadFiiDii = useCallback(
    async (bypassCache = false) => {
      if (demoMode) {
        setFiiDii(buildDemoFiiDii());
        setFiiDiiLoading(false);
        return;
      }

      setFiiDiiLoading(true);
      try {
        const manualEntries = await indexedDbService.getFiiDiiEntries().catch(() => []);
        let backendData: FiiDiiDataset | null = null;
        if (isOnline) {
          backendData = await marketDataManager.getFiiDii(bypassCache).catch(() => null);
        }

        const mergedEntriesMap = new Map<string, FiiDiiDayEntry>();
        for (const e of manualEntries) {
          mergedEntriesMap.set(e.date, e);
        }
        if (backendData && backendData.available) {
          for (const e of backendData.entries) {
            mergedEntriesMap.set(e.date, e);
          }
        }

        const merged = Array.from(mergedEntriesMap.values()).sort((a, b) => b.id.localeCompare(a.id));
        if (merged.length > 0) {
          const primarySource = backendData?.available ? 'OFFICIAL_NSE' : merged[0].source;
          setFiiDii({
            available: true,
            source: primarySource,
            note: backendData?.available
              ? backendData.note
              : 'Showing locally logged verified FII/DII records stored in IndexedDB.',
            lastUpdated: backendData?.lastUpdated || new Date().toISOString(),
            entries: merged,
          });
        } else {
          setFiiDii({
            available: false,
            source: 'UNAVAILABLE',
            note:
              backendData?.note ||
              'Official NSE FII/DII feed is not connected. Use "Log Official EOD" to record daily NSE figures or enable DEMO preview.',
            lastUpdated: new Date().toISOString(),
            entries: [],
          });
        }
      } finally {
        setFiiDiiLoading(false);
      }
    },
    [demoMode, isOnline]
  );

  // Trigger fetches when dependencies change
  useEffect(() => {
    void loadQuotes(indexCards);
  }, [indexCards, loadQuotes, activeProvider, apiBaseUrlOverride]);

  useEffect(() => {
    void loadCandles(chartSymbol, timeframe);
  }, [chartSymbol, timeframe, loadCandles, activeProvider, apiBaseUrlOverride]);

  useEffect(() => {
    void loadOverview();
    void loadFiiDii();
  }, [loadOverview, loadFiiDii, activeProvider, apiBaseUrlOverride]);

  const refreshAll = useCallback(async () => {
    marketDataManager.clearCache();
    await Promise.all([
      loadQuotes(indexCards, true),
      loadCandles(chartSymbol, timeframe, true),
      loadOverview(true),
      loadFiiDii(true),
    ]);
  }, [indexCards, chartSymbol, timeframe, loadQuotes, loadCandles, loadOverview, loadFiiDii]);

  const updateIndexCards = useCallback(async (nextCards: IndexCardConfig[]) => {
    const saved = await indexedDbService.saveIndexCards(nextCards);
    setIndexCards(saved);
  }, []);

  const resetIndexCards = useCallback(async () => {
    const reset = await indexedDbService.resetIndexCards();
    setIndexCards(reset);
  }, []);

  const saveFiiDiiManualEntry = useCallback(
    async (entry: FiiDiiDayEntry) => {
      await indexedDbService.saveFiiDiiEntry(entry);
      await loadFiiDii(true);
    },
    [loadFiiDii]
  );

  const deleteFiiDiiManualEntry = useCallback(
    async (id: string) => {
      await indexedDbService.deleteFiiDiiEntry(id);
      await loadFiiDii(true);
    },
    [loadFiiDii]
  );

  return {
    indexCards,
    updateIndexCards,
    resetIndexCards,
    quotes,
    quotesLoading,
    quotesError,
    candlesData,
    candlesLoading,
    candlesError,
    overview,
    overviewLoading,
    overviewError,
    fiiDii,
    fiiDiiLoading,
    saveFiiDiiManualEntry,
    deleteFiiDiiManualEntry,
    refreshAll,
  };
}
