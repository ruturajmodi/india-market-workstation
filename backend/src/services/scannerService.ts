import { NSE_EQUITY_UNIVERSE, NSE_SECTORS_CATALOG } from '../config/instruments';
import {
  DataFreshness,
  IBackendMarketProvider,
  NormalizedCandle,
  NormalizedQuote,
} from './providers/ProviderInterface';

export interface BackendScannerItem {
  symbol: string;
  name: string;
  sectorId: string;
  sectorName: string;
  isFno: boolean;
  isSpotIndex?: boolean;
  universes: Array<'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>;
  avgVolume: number;
  quote: NormalizedQuote;
  candles: NormalizedCandle[];
}

export interface BackendScannerResponse {
  available: boolean;
  freshness: DataFreshness;
  provider: string;
  timeframe: string;
  benchmarkChangePercent: number;
  scannedCount: number;
  lastUpdated: string;
  items: BackendScannerItem[];
}

/**
 * Fetches normalized quotes + OHLCV candles in controlled concurrent batches
 * to respect broker/Yahoo rate limits while supplying genuine candle history
 * for indicator, ORB, support/resistance, and candlestick pattern scanning.
 */
export async function buildScannerDataset(
  provider: IBackendMarketProvider,
  timeframe: string,
  requestedSymbols?: string[]
): Promise<BackendScannerResponse> {
  const nowIso = new Date().toISOString();
  const sectorNameById = new Map(NSE_SECTORS_CATALOG.map((s) => [s.id, s.name]));

  const requestedSet =
    requestedSymbols && requestedSymbols.length > 0
      ? new Set(requestedSymbols.map((s) => s.toUpperCase().trim()))
      : null;

  const spotIndexSpecs = [
    { symbol: 'NIFTY 50', displayName: 'NIFTY 50 Spot Index', sector: 'INDEX', isFno: true, isSpotIndex: true, universes: ['SPOT_INDICES', 'NIFTY_50'] as Array<'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>, avgVolume: 0 },
    { symbol: 'BANK NIFTY', displayName: 'BANK NIFTY Spot Index', sector: 'INDEX', isFno: true, isSpotIndex: true, universes: ['SPOT_INDICES', 'NIFTY_50'] as Array<'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>, avgVolume: 0 },
    { symbol: 'SENSEX', displayName: 'BSE SENSEX Spot Index', sector: 'INDEX', isFno: true, isSpotIndex: true, universes: ['SPOT_INDICES', 'NIFTY_50'] as Array<'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>, avgVolume: 0 },
    { symbol: 'FINNIFTY', displayName: 'NIFTY FIN SERVICE Spot Index', sector: 'INDEX', isFno: true, isSpotIndex: true, universes: ['SPOT_INDICES'] as Array<'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>, avgVolume: 0 },
    { symbol: 'MIDCAP NIFTY', displayName: 'NIFTY MIDCAP SELECT Spot Index', sector: 'INDEX', isFno: true, isSpotIndex: true, universes: ['SPOT_INDICES'] as Array<'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>, avgVolume: 0 },
  ].filter((idx) => (requestedSet ? requestedSet.has(idx.symbol) : true));

  const equityDefs = NSE_EQUITY_UNIVERSE.filter((eq) =>
    requestedSet ? requestedSet.has(eq.symbol) : true
  ).slice(0, 30);

  const targetDefs = [...spotIndexSpecs, ...equityDefs];
  const symbolsToQuote = Array.from(new Set(['NIFTY 50', ...targetDefs.map((d) => d.symbol)]));
  const quotes: Record<string, NormalizedQuote | null> = {};
  for (let i = 0; i < symbolsToQuote.length; i += 20) {
    const chunk = symbolsToQuote.slice(i, i + 20);
    const partial = await provider.getBatchQuotes(chunk);
    Object.assign(quotes, partial);
  }

  const benchmarkChangePercent = quotes['NIFTY 50']?.changePercent ?? 0;
  const items: BackendScannerItem[] = [];

  // Fetch candles in small batches of 5 to avoid throttling
  for (let i = 0; i < targetDefs.length; i += 5) {
    const batch = targetDefs.slice(i, i + 5);
    const settled = await Promise.allSettled(
      batch.map(async (def) => {
        const quote = quotes[def.symbol];
        if (!quote || !def.sector) return null;
        const candleRes = await provider.getCandles(def.symbol, timeframe);
        return {
          symbol: def.symbol,
          name: def.displayName,
          sectorId: def.sector,
          sectorName: def.sector === 'INDEX' ? 'SPOT INDEX' : sectorNameById.get(def.sector) || def.sector,
          isFno: Boolean(def.isFno),
          isSpotIndex: def.sector === 'INDEX',
          universes: def.universes || ['NIFTY_500'],
          avgVolume: def.avgVolume || 1000000,
          quote,
          candles: candleRes.candles,
        } as BackendScannerItem;
      })
    );

    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) {
        items.push(r.value);
      }
    }
  }

  const available = items.length > 0;
  const freshness: DataFreshness =
    items[0]?.quote.freshness || quotes['NIFTY 50']?.freshness || 'UNAVAILABLE';

  return {
    available,
    freshness,
    provider: provider.id,
    timeframe,
    benchmarkChangePercent,
    scannedCount: items.length,
    lastUpdated: nowIso,
    items,
  };
}
