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
import { FnoUnderlyingDirectory, OptionChainSnapshot } from '../../types/options';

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
  getFnoUnderlyings(forceRefresh?: boolean): Promise<FnoUnderlyingDirectory>;
  getOptionChain(symbol: string, expiryDate?: string): Promise<OptionChainSnapshot>;
  getFiiDii(): Promise<FiiDiiDataset>;
  getProviderHealth(): Promise<ProviderHealth[]>;
}
