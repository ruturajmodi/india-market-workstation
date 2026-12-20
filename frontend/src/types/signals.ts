import { DataFreshness, Timeframe } from './market';

export type StrategyId =
  | 'VWAP_REJECTION'
  | 'VWAP_BREAKOUT'
  | 'ORB_BREAKOUT'
  | 'ORB_BREAKDOWN'
  | 'EMA_8_13_CONTINUATION'
  | 'EMA_PULLBACK'
  | 'SUPPORT_BREAKOUT'
  | 'RESISTANCE_REJECTION'
  | 'VOLUME_EXPANSION_BREAKOUT'
  | 'MOMENTUM_RS'
  | 'CANDLESTICK_REVERSAL_KEY_LEVEL';

export type SignalDirection = 'BULLISH' | 'BEARISH';

export type SignalLifecycleStatus =
  | 'CONFIRMED'
  | 'PROVISIONAL'
  | 'TRIGGERED'
  | 'INVALIDATED'
  | 'COMPLETED'
  | 'REJECTED';

export interface StrategyDefinition {
  id: StrategyId;
  name: string;
  shortName: string;
  category: 'VWAP' | 'ORB' | 'EMA' | 'STRUCTURE' | 'VOLUME' | 'MOMENTUM' | 'PRICE_ACTION';
  allowedDirections: SignalDirection[];
  requiresVolumeConfirmation: boolean;
  defaultSlAtrMult: number;
  description: string;
  exitCondition: string;
  invalidationRule: string;
}

export type ConfirmationPillarKey =
  | 'HTF_TREND'
  | 'MARKET_STRUCTURE'
  | 'VWAP_POSITION'
  | 'EMA_ALIGNMENT'
  | 'VOLUME_CONFIRMATION'
  | 'RELATIVE_STRENGTH'
  | 'KEY_SR_HEADROOM'
  | 'ATR_VOLATILITY'
  | 'CANDLE_CONFIRMATION'
  | 'RR_FEASIBILITY';

export interface ConfirmationPillarResult {
  key: ConfirmationPillarKey;
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  detail: string;
}

export type RejectionGateCode =
  | 'STALE_DATA'
  | 'UNSUITABLE_LIQUIDITY'
  | 'ENTRY_EXTENDED'
  | 'SL_TOO_WIDE'
  | 'INADEQUATE_RR'
  | 'OPPOSING_LEVEL_BLOCK'
  | 'MISSING_VOLUME'
  | 'SETUP_INVALIDATED'
  | 'MARKET_CLOSED'
  | 'DUPLICATE_SIGNAL';

export interface RejectionCheckResult {
  code: RejectionGateCode;
  label: string;
  failed: boolean;
  detail: string;
}

export interface TradingSignal {
  id: string;
  dedupKey: string;
  symbol: string;
  stockName: string;
  sectorName: string;
  isFno: boolean;
  isSpotIndex?: boolean;
  strategyId: StrategyId;
  strategyName: string;
  direction: SignalDirection;
  signalTimeframe: Timeframe;
  confirmationTimeframe: Timeframe;
  status: SignalLifecycleStatus;
  isProvisional: boolean;
  triggerPrice: number;
  entryPrice: number;
  entryZoneLow: number;
  entryZoneHigh: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  riskPerShare: number;
  riskPercent: number;
  rrT1: number;
  rrT2: number;
  rrT3: number;
  tickSize: number;
  atr14: number;
  slBasis: string;
  targetsBasis: string;
  qualityScore: number; // 0-100 deterministic alignment score (NOT a probability of profit)
  qualityGrade: 'A+' | 'A' | 'B' | 'C';
  confirmations: ConfirmationPillarResult[];
  supportingReasons: string[];
  rejectionReasons: string[];
  rejectionChecklist: RejectionCheckResult[];
  invalidationRule: string;
  exitCondition: string;
  freshness: DataFreshness;
  generatedAt: string;
  updatedAt: string;
  triggeredAt?: string;
  completedAt?: string;
  outcomeNote?: string;
}

export interface SignalEngineConfig {
  enabledStrategies: StrategyId[];
  minConfirmedScore: number;
  minProvisionalScore: number;
  minRiskRewardT1: number;
  minSlAtrMult: number;
  maxSlAtrMult: number;
  maxEntryExtensionAtr: number;
  minTradedValueCr: number;
  enforceMarketHoursLive: boolean;
}
