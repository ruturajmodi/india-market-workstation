export type DataFreshness = 'LIVE' | 'DELAYED' | 'CACHED' | 'DEMO' | 'UNAVAILABLE';

export type ExchangeCode = 'NSE' | 'BSE' | 'MCX' | 'GLOBAL';

export type Timeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D' | '1W' | '1M';

export type MarketSessionCode =
  | 'PRE_OPEN'
  | 'OPEN'
  | 'CLOSING'
  | 'CLOSED'
  | 'WEEKEND'
  | 'HOLIDAY';

export interface MarketSessionInfo {
  session: MarketSessionCode;
  label: string;
  isTradingOpen: boolean;
  istDateFormatted: string; // DD-MM-YYYY
  istTimeFormatted: string; // HH:mm:ss IST
  holidayName?: string;
  detail: string;
}

export interface NormalizedQuote {
  symbol: string;
  exchange: ExchangeCode;
  lastPrice: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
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

export interface CandlesResponse {
  symbol: string;
  timeframe: Timeframe;
  candles: NormalizedCandle[];
  freshness: DataFreshness;
  provider: string;
  lastUpdated: string;
}

export interface ProviderHealth {
  id: string;
  name: string;
  configured: boolean;
  status: 'CONNECTED' | 'UNCONFIGURED' | 'DEGRADED' | 'ERROR';
  freshnessCapability: 'LIVE' | 'DELAYED';
  lastSuccessfulUpdate: string | null;
  lastError: string | null;
  notes: string;
}

export interface ApiHealthSnapshot {
  backendReachable: boolean;
  status: 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'UNCONFIGURED';
  apiBaseUrl: string;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  lastSuccessfulUpdate: string | null;
  lastError: string | null;
  defaultProvider: string | null;
  providers: ProviderHealth[];
}
