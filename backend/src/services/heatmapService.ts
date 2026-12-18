import { NSE_EQUITY_UNIVERSE, NSE_SECTORS_CATALOG } from '../config/instruments';
import { DataFreshness, IBackendMarketProvider, NormalizedQuote } from './providers/ProviderInterface';

export interface BackendStockHeatmapItem {
  symbol: string;
  name: string;
  sectorId: string;
  sectorName: string;
  isFno: boolean;
  universes: Array<'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>;
  weight: number;
  lastPrice: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
  avgVolume: number;
  volumeRatio: number;
  tradedValueCr: number;
  relativeStrength: number;
  freshness: DataFreshness;
  timestamp: string;
}

export interface BackendSectorHeatmapItem {
  id: string;
  symbol: string;
  name: string;
  weight: number;
  lastPrice: number | null;
  change: number | null;
  changePercent: number;
  relativePerformance: number;
  advances: number;
  declines: number;
  unchanged: number;
  totalConstituents: number;
  freshness: DataFreshness;
}

export interface BackendHeatmapResponse {
  available: boolean;
  freshness: DataFreshness;
  provider: string;
  benchmarkSymbol: string;
  benchmarkChangePercent: number;
  lastUpdated: string;
  sectors: BackendSectorHeatmapItem[];
  stocks: BackendStockHeatmapItem[];
}

async function fetchQuotesChunked(
  provider: IBackendMarketProvider,
  symbols: string[],
  chunkSize = 25
): Promise<Record<string, NormalizedQuote | null>> {
  const merged: Record<string, NormalizedQuote | null> = {};
  for (let i = 0; i < symbols.length; i += chunkSize) {
    const slice = symbols.slice(i, i + chunkSize);
    const partial = await provider.getBatchQuotes(slice);
    Object.assign(merged, partial);
  }
  return merged;
}

export async function buildHeatmapSnapshot(provider: IBackendMarketProvider): Promise<BackendHeatmapResponse> {
  const nowIso = new Date().toISOString();
  const sectorNameById = new Map(NSE_SECTORS_CATALOG.map((s) => [s.id, s.name]));

  const allSymbols = Array.from(
    new Set([
      'NIFTY 50',
      ...NSE_SECTORS_CATALOG.map((s) => s.symbol),
      ...NSE_EQUITY_UNIVERSE.map((e) => e.symbol),
    ])
  );

  const quotes = await fetchQuotesChunked(provider, allSymbols, 25);
  const niftyQuote = quotes['NIFTY 50'];
  const benchmarkPct = niftyQuote?.changePercent ?? 0;

  const stocks: BackendStockHeatmapItem[] = [];
  for (const eq of NSE_EQUITY_UNIVERSE) {
    const q = quotes[eq.symbol];
    if (!q || !eq.sector) continue;
    const avgVolume = eq.avgVolume || 1000000;
    const volumeRatio = avgVolume > 0 ? Number((q.volume / avgVolume).toFixed(2)) : 0;
    const tradedValueCr = Number(((q.lastPrice * q.volume) / 1e7).toFixed(2));
    const relativeStrength = Number((q.changePercent - benchmarkPct).toFixed(2));

    stocks.push({
      symbol: eq.symbol,
      name: eq.displayName,
      sectorId: eq.sector,
      sectorName: sectorNameById.get(eq.sector) || eq.sector,
      isFno: Boolean(eq.isFno),
      universes: eq.universes || ['NIFTY_500'],
      weight: eq.weight || 1,
      lastPrice: q.lastPrice,
      change: q.change,
      changePercent: q.changePercent,
      open: q.open,
      high: q.high,
      low: q.low,
      previousClose: q.previousClose,
      volume: q.volume,
      avgVolume,
      volumeRatio,
      tradedValueCr,
      relativeStrength,
      freshness: q.freshness,
      timestamp: q.timestamp,
    });
  }

  const sectors: BackendSectorHeatmapItem[] = NSE_SECTORS_CATALOG.map((sec) => {
    const constituents = stocks.filter((s) => s.sectorId === sec.id);
    let advances = 0;
    let declines = 0;
    let unchanged = 0;
    for (const c of constituents) {
      if (c.changePercent > 0.01) advances += 1;
      else if (c.changePercent < -0.01) declines += 1;
      else unchanged += 1;
    }

    const secQuote = quotes[sec.symbol];
    const weightedPct =
      constituents.length > 0
        ? constituents.reduce((acc, s) => acc + s.changePercent * s.weight, 0) /
          Math.max(
            constituents.reduce((acc, s) => acc + s.weight, 0),
            1
          )
        : 0;

    const changePercent = secQuote ? secQuote.changePercent : Number(weightedPct.toFixed(2));
    const relativePerformance = Number((changePercent - benchmarkPct).toFixed(2));

    return {
      id: sec.id,
      symbol: sec.symbol,
      name: sec.name,
      weight: sec.weight,
      lastPrice: secQuote?.lastPrice ?? null,
      change: secQuote?.change ?? null,
      changePercent,
      relativePerformance,
      advances,
      declines,
      unchanged,
      totalConstituents: constituents.length,
      freshness: secQuote?.freshness || constituents[0]?.freshness || 'UNAVAILABLE',
    };
  });

  const available = stocks.length > 0 || sectors.some((s) => s.lastPrice !== null);
  const freshness: DataFreshness =
    niftyQuote?.freshness || stocks[0]?.freshness || (available ? 'DELAYED' : 'UNAVAILABLE');

  return {
    available,
    freshness,
    provider: provider.id,
    benchmarkSymbol: 'NIFTY 50',
    benchmarkChangePercent: benchmarkPct,
    lastUpdated: nowIso,
    sectors,
    stocks,
  };
}
