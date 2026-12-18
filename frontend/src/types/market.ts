export type DataFreshness = 'LIVE' | 'DELAYED' | 'CACHED' | 'DEMO' | 'UNAVAILABLE';

export type ExchangeCode = 'NSE' | 'BSE' | 'MCX' | 'GLOBAL';

export type Timeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1D' | '1W' | '1M';

export type IndicatorId =
  | 'VWAP'
  | 'EMA8'
  | 'EMA13'
  | 'EMA20'
  | 'EMA50'
  | 'EMA200'
  | 'RSI'
  | 'MACD'
  | 'SUPERTREND'
  | 'BB'
  | 'VOLUME'
  | 'ATR';

export interface IndicatorMeta {
  id: IndicatorId;
  label: string;
  shortLabel: string;
  placement: 'overlay' | 'oscillator';
  color: string;
  description: string;
}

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

export interface IndexCardConfig {
  id: string;
  symbol: string;
  label: string;
  exchange: ExchangeCode;
  order: number;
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

export interface CandlesResponse {
  symbol: string;
  timeframe: Timeframe;
  candles: NormalizedCandle[];
  freshness: DataFreshness;
  provider: string;
  lastUpdated: string;
}

export type FiiDiiSourceType = 'OFFICIAL_NSE' | 'MANUAL_VERIFIED' | 'ESTIMATE' | 'DEMO' | 'UNAVAILABLE';

export interface FiiDiiDayEntry {
  id: string; // YYYY-MM-DD
  date: string; // DD-MM-YYYY
  fiiBuyCr: number;
  fiiSellCr: number;
  fiiNetCr: number;
  diiBuyCr: number;
  diiSellCr: number;
  diiNetCr: number;
  source: FiiDiiSourceType;
  note?: string;
}

export interface FiiDiiDataset {
  available: boolean;
  source: FiiDiiSourceType;
  note: string;
  lastUpdated: string;
  entries: FiiDiiDayEntry[];
}

export interface SectorPerformanceItem {
  symbol: string;
  lastPrice: number;
  change: number;
  changePercent: number;
}

export interface MajorMovementItem {
  symbol: string;
  lastPrice: number;
  changePercent: number;
  volume: number;
}

export interface MarketOverviewData {
  available: boolean;
  freshness: DataFreshness;
  provider: string;
  lastUpdated: string;
  breadth: {
    advances: number;
    declines: number;
    unchanged: number;
    adRatio: number;
    sampleUniverse: string;
  };
  extremes: {
    high52wCount: number | null;
    low52wCount: number | null;
    intradayNewHighs: number;
    intradayNewLows: number;
  };
  totalMarketVolume: number;
  sectors: SectorPerformanceItem[];
  majorMovements: MajorMovementItem[];
}

export interface CommentaryItem {
  id: string;
  category: 'TREND' | 'SECTOR' | 'BREADTH' | 'VOLATILITY' | 'FLOWS' | 'MOMENTUM';
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'CAUTION';
  headline: string;
  evidence: string;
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
