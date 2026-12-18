import { CandlesResponse, NormalizedQuote, ProviderHealth, Timeframe } from '../../types/market';

/**
 * Modular market-data adapter contract.
 * All market data providers normalize into the exact same interfaces so UI and
 * trading engines remain completely decoupled from any single vendor.
 */
export interface IMarketDataAdapter {
  readonly id: string;
  readonly displayName: string;
  getQuote(symbol: string, providerOverride?: string): Promise<NormalizedQuote>;
  getHistoricalCandles(
    symbol: string,
    timeframe: Timeframe,
    providerOverride?: string
  ): Promise<CandlesResponse>;
  getProviderHealth(): Promise<ProviderHealth[]>;
}
