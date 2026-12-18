import {
  CandlesResponse,
  FiiDiiDataset,
  HeatmapSnapshot,
  MarketOverviewData,
  NormalizedQuote,
  ProviderHealth,
  ScannerDatasetResponse,
  Timeframe,
} from '../../types/market';

export interface IMarketDataAdapter {
  readonly id: string;
  readonly displayName: string;
  getQuote(symbol: string, providerOverride?: string): Promise<NormalizedQuote>;
  getBatchQuotes(symbols: string[], providerOverride?: string): Promise<Record<string, NormalizedQuote | null>>;
  getHistoricalCandles(
    symbol: string,
    timeframe: Timeframe,
    providerOverride?: string
  ): Promise<CandlesResponse>;
  getMarketOverview(providerOverride?: string): Promise<MarketOverviewData>;
  getHeatmapSnapshot(providerOverride?: string): Promise<HeatmapSnapshot>;
  getScannerDataset(
    timeframe: Timeframe,
    symbols?: string[],
    providerOverride?: string
  ): Promise<ScannerDatasetResponse>;
  getFiiDii(): Promise<FiiDiiDataset>;
  getProviderHealth(): Promise<ProviderHealth[]>;
}
