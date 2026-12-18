import { DataFreshness } from './market';

export type OptionType = 'CE' | 'PE';

export type OiBuildupType =
  | 'LONG_BUILDUP'
  | 'SHORT_BUILDUP'
  | 'SHORT_COVERING'
  | 'LONG_UNWINDING'
  | 'NEUTRAL';

export interface OptionGreeks {
  delta: number;
  gamma: number;
  theta: number; // per calendar day
  vega: number;  // per 1% IV change
}

export interface OptionLegQuote {
  instrumentKey: string;
  strike: number;
  optionType: OptionType;
  ltp: number;
  change: number;
  changePercent: number;
  volume: number;
  oi: number;
  prevOi: number;
  changeInOi: number;
  bid: number | null;
  ask: number | null;
  iv: number | null;      // in percentage e.g. 14.2
  prevIv: number | null;
  delta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
  buildup?: OiBuildupType;
}

export interface OptionChainRow {
  strike: number;
  isAtm: boolean;
  call: OptionLegQuote | null;
  put: OptionLegQuote | null;
}

export interface OptionChainSnapshot {
  available: boolean;
  underlying: string;
  displayName: string;
  exchange: 'NSE' | 'BSE';
  lotSize: number;
  strikeStep: number;
  spotPrice: number;
  spotChangePercent: number;
  expiryDate: string; // YYYY-MM-DD
  availableExpiries: string[];
  daysToExpiry: number;
  freshness: DataFreshness;
  provider: string;
  lastUpdated: string;
  rows: OptionChainRow[];
}

export interface MaxPainStrikePoint {
  strike: number;
  totalWriterPayoutCr: number;
}

export interface OptionsAnalyticsSummary {
  oiPcr: number;
  volumePcr: number;
  maxPainStrike: number;
  maxPainCurve: MaxPainStrikePoint[];
  totalCallOi: number;
  totalPutOi: number;
  totalCallChgOi: number;
  totalPutChgOi: number;
  totalCallVol: number;
  totalPutVol: number;
  highestCallOiStrike: number;
  highestPutOiStrike: number;
  highestCallChgOiStrike: number;
  highestPutChgOiStrike: number;
  highestCallVolStrike: number;
  highestPutVolStrike: number;
  significantVolumeThreshold: number;
  atmStrike: number;
  atmIv: number | null;
  atmIvChange: number | null;
  atmStraddlePremium: number;
  straddleRangeLow: number;
  straddleRangeHigh: number;
  iv1SdLow: number | null;
  iv1SdHigh: number | null;
  buildupCounts: Record<OiBuildupType, number>;
  callBuildupSummary: OiBuildupType;
  putBuildupSummary: OiBuildupType;
}

export type OptionStrategyPresetId =
  | 'LONG_CALL'
  | 'LONG_PUT'
  | 'BULL_CALL_SPREAD'
  | 'BEAR_PUT_SPREAD'
  | 'BULL_PUT_SPREAD'
  | 'BEAR_CALL_SPREAD'
  | 'LONG_STRADDLE'
  | 'SHORT_STRADDLE'
  | 'LONG_STRANGLE'
  | 'SHORT_STRANGLE'
  | 'IRON_CONDOR'
  | 'IRON_BUTTERFLY';

export interface StrategyLeg {
  id: string;
  side: 'BUY' | 'SELL';
  optionType: OptionType;
  strike: number;
  lots: number;
  premium: number;
  iv: number;
}

export interface PayoffCurvePoint {
  spot: number;
  expiryPnl: number;
  todayPnl: number;
}

export interface StrategyPayoffAnalysis {
  netPremiumPerUnit: number; // positive = credit, negative = debit
  netPremiumTotal: number;   // multiplied by lotSize
  isNetCredit: boolean;
  maxProfit: number | 'UNLIMITED';
  maxLoss: number | 'UNLIMITED';
  breakevens: number[];
  riskRewardRatio: string;
  netGreeks: OptionGreeks;
  curve: PayoffCurvePoint[];
}

export interface SavedOptionStrategy {
  id: string;
  name: string;
  underlying: string;
  expiryDate: string;
  lotSize: number;
  legs: StrategyLeg[];
  updatedAt: string;
}

export interface OptionContractSignal {
  id: string;
  source: 'UNDERLYING_PRICE' | 'OPTION_PREMIUM';
  title: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'CAUTION';
  detail: string;
}

export type OptionChainSourceMode = 'auto' | 'worker' | 'backend';

export interface FnoUnderlyingItem {
  symbol: string;
  displayName: string;
  exchange: 'NSE' | 'BSE';
  kind: 'INDEX' | 'STOCK';
  sector: string;
  lotSize: number;
  strikeStep: number;
  weeklyExpiryWeekday: number | null;
}

export interface FnoUnderlyingDirectory {
  source: string;
  lastUpdated: string;
  count: number;
  underlyings: FnoUnderlyingItem[];
}

export interface WorkerHealthStatus {
  ok: boolean;
  service: string;
  version?: string;
  configured: boolean;
  providers?: {
    upstox?: string;
    nseFallback?: string;
  };
  latencyMs?: number;
  timestamp: string;
  error?: string;
}
