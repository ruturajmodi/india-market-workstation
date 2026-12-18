export type DataFreshness = 'LIVE' | 'DELAYED' | 'CACHED' | 'DEMO' | 'UNAVAILABLE';

export interface NormalizedQuote {
  symbol: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'GLOBAL';
  lastPrice: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
  yearHigh?: number;
  yearLow?: number;
  sparkline?: number[];
  timestamp: string;
  provider: string;
  freshness: DataFreshness;
  delaySeconds: number;
}

export interface NormalizedCandle {
  time: number; // Unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ProviderHealthStatus {
  id: string;
  name: string;
  configured: boolean;
  status: 'CONNECTED' | 'UNCONFIGURED' | 'DEGRADED' | 'ERROR';
  freshnessCapability: 'LIVE' | 'DELAYED';
  lastSuccessfulUpdate: string | null;
  lastError: string | null;
  notes: string;
}

export interface IBackendMarketProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  getHealth(): ProviderHealthStatus;
  getQuote(symbol: string): Promise<NormalizedQuote>;
  getBatchQuotes(symbols: string[]): Promise<Record<string, NormalizedQuote | null>>;
  getCandles(symbol: string, timeframe: string): Promise<{
    candles: NormalizedCandle[];
    freshness: DataFreshness;
    provider: string;
    timestamp: string;
  }>;
}
