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

export interface IndicatorSettings {
  rsiPeriod: number;
  supertrendAtrPeriod: number;
  supertrendMultiplier: number;
  bbPeriod: number;
  bbStdDev: number;
  atrPeriod: number;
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
  dataDelaySeconds?: number;
  requestStatus?: string;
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
  totalChecks?: number;
  failedChecks?: number;
  cacheStats?: {
    keys: number;
    hits: number;
    misses: number;
    ttlSeconds: number;
  } | null;
  providers: ProviderHealth[];
}

// =========================================================
// PHASE 2 — HEATMAP, TOP MOVERS & STOCK ANALYSIS TYPES
// =========================================================
export type StockUniverseTier = 'SPOT_INDICES' | 'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500';

export type HeatmapFilterMode =
  | 'NIFTY_50'
  | 'NIFTY_100'
  | 'NIFTY_200'
  | 'NIFTY_500'
  | 'FNO'
  | 'SECTOR'
  | 'WATCHLIST';

export type HeatmapViewMode = 'treemap' | 'grid' | 'bar' | 'table';

export type TopMoverPanelId =
  | 'gainers'
  | 'losers'
  | 'volume'
  | 'value'
  | 'unusual_volume'
  | 'rs_top'
  | 'rs_weak';

export interface TopMoverPanelConfig {
  id: TopMoverPanelId;
  label: string;
  enabled: boolean;
  limit: number;
  order: number;
}

export interface SectorHeatmapItem {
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

export interface StockHeatmapItem {
  symbol: string;
  name: string;
  sectorId: string;
  sectorName: string;
  isFno: boolean;
  isSpotIndex?: boolean;
  universes: StockUniverseTier[];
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

export interface HeatmapSnapshot {
  available: boolean;
  freshness: DataFreshness;
  provider: string;
  benchmarkSymbol: string;
  benchmarkChangePercent: number;
  lastUpdated: string;
  sectors: SectorHeatmapItem[];
  stocks: StockHeatmapItem[];
}

export interface SupportResistanceLevel {
  label: string;
  kind: 'RESISTANCE' | 'PIVOT' | 'SUPPORT';
  price: number;
  distancePercent: number;
  source: string;
}

export interface StockQuickSignal {
  id: string;
  strategy: string;
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  status: 'CONFIRMED' | 'PROVISIONAL' | 'NO_SIGNAL';
  reason: string;
}

export interface StockPlaybookSection {
  horizon: 'SCALPING' | 'INTRADAY' | 'SWING';
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  strategy: string;
  status: 'READY' | 'WAIT' | 'NO_SETUP';
  entryConditions: string[];
  entryZone: string | null;
  stopLoss: number | null;
  target1: number | null;
  target2: number | null;
  target3: number | null;
  riskReward: string | null;
  invalidation: string;
}

// =========================================================
// PHASE 3 — STOCK SCANNER, CHART DRAWINGS & SIGNAL MARKERS
// =========================================================
export type ScannerFilterId =
  | 'PRICE_ABOVE_VWAP'
  | 'PRICE_BELOW_VWAP'
  | 'EMA_8_13_BULL'
  | 'EMA_8_13_BEAR'
  | 'EMA_20_50_CROSS'
  | 'ORB_BREAKOUT'
  | 'ORB_BREAKDOWN'
  | 'VOLUME_EXPANSION'
  | 'UNUSUAL_VOLUME'
  | 'RSI_STRENGTH'
  | 'RSI_WEAKNESS'
  | 'RELATIVE_STRENGTH'
  | 'RELATIVE_WEAKNESS'
  | 'SUPPORT_BREAKOUT'
  | 'RESISTANCE_BREAKOUT'
  | 'PULLBACK_TO_VWAP'
  | 'EMA_REJECTION'
  | 'BULLISH_CANDLESTICK'
  | 'BEARISH_CANDLESTICK';

export interface ScannerFilterMeta {
  id: ScannerFilterId;
  label: string;
  category: 'VWAP' | 'EMA' | 'ORB' | 'VOLUME' | 'MOMENTUM' | 'STRUCTURE' | 'CANDLESTICK';
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  description: string;
}

export type CustomConditionMetric =
  | 'lastPrice'
  | 'changePercent'
  | 'rsi14'
  | 'volumeRatio'
  | 'relativeStrength'
  | 'distVwapPct'
  | 'atrPct'
  | 'ema8_13SpreadPct';

export type CustomConditionOperator = '>' | '>=' | '<' | '<=';

export interface CustomScannerCondition {
  id: string;
  metric: CustomConditionMetric;
  operator: CustomConditionOperator;
  value: number;
}

export interface SavedCustomScan {
  id: string;
  name: string;
  selectedFilters: ScannerFilterId[];
  filterMatchMode: 'ALL' | 'ANY';
  customConditions: CustomScannerCondition[];
  customLogic: 'AND' | 'OR';
  universe: 'ALL' | StockUniverseTier;
  sectorId: string;
  fnoOnly: boolean;
  updatedAt: string;
}

export interface ScannerRawItem {
  symbol: string;
  name: string;
  sectorId: string;
  sectorName: string;
  isFno: boolean;
  isSpotIndex?: boolean;
  universes: StockUniverseTier[];
  avgVolume: number;
  isSpotIndex?: boolean;
  quote: NormalizedQuote;
  candles: NormalizedCandle[];
}

export interface ScannerDatasetResponse {
  available: boolean;
  freshness: DataFreshness;
  provider: string;
  timeframe: Timeframe;
  benchmarkChangePercent: number;
  scannedCount: number;
  lastUpdated: string;
  items: ScannerRawItem[];
}

export interface ScannerEvaluatedRow {
  symbol: string;
  name: string;
  sectorId: string;
  sectorName: string;
  isFno: boolean;
  isSpotIndex?: boolean;
  universes: StockUniverseTier[];
  lastPrice: number;
  change: number;
  changePercent: number;
  volume: number;
  avgVolume: number;
  volumeRatio: number;
  tradedValueCr: number;
  relativeStrength: number;
  vwap: number | null;
  distVwapPct: number | null;
  ema8: number | null;
  ema13: number | null;
  ema20: number | null;
  ema50: number | null;
  ema8_13SpreadPct: number | null;
  rsi14: number | null;
  atr14: number | null;
  atrPct: number | null;
  orbHigh: number | null;
  orbLow: number | null;
  bullishPattern: string | null;
  bearishPattern: string | null;
  matchedFilters: ScannerFilterId[];
  signalBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  freshness: DataFreshness;
  timestamp: string;
}

export interface ChartDrawingLine {
  id: string;
  symbol: string;
  price: number;
  label: string;
  color: string;
  kind: 'SUPPORT' | 'RESISTANCE' | 'ALERT' | 'CUSTOM';
  createdAt: string;
}

export interface ChartSignalMarker {
  time: number;
  position: 'belowBar' | 'aboveBar';
  color: string;
  shape: 'arrowUp' | 'arrowDown' | 'circle';
  text: string;
}
