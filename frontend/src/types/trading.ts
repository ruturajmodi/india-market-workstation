import { DataFreshness, StockUniverseTier, Timeframe } from './market';
import { StrategyId } from './signals';

export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'MARKET' | 'LIMIT' | 'SL' | 'SL_M';
export type ProductType = 'INTRADAY' | 'DELIVERY';

export type PaperOrderStatus = 'PENDING' | 'PARTIALLY_FILLED' | 'FILLED' | 'CANCELLED' | 'REJECTED';

export type PositionStatus =
  | 'OPEN'
  | 'PARTIAL_EXIT'
  | 'CLOSED_SL'
  | 'CLOSED_TARGET'
  | 'CLOSED_MANUAL'
  | 'CLOSED_KILL_SWITCH'
  | 'CLOSED_INVALIDATION'
  | 'CLOSED_SESSION_END';

export type ExitReason =
  | 'MANUAL_EXIT'
  | 'PARTIAL_EXIT'
  | 'STOP_LOSS'
  | 'TRAILING_SL'
  | 'TARGET_1'
  | 'TARGET_2'
  | 'TARGET_3'
  | 'KILL_SWITCH'
  | 'STRATEGY_INVALIDATION'
  | 'SESSION_END_EXIT';

export interface ChargesBreakdown {
  brokerage: number;
  stt: number;
  exchangeTxn: number;
  sebiCharges: number;
  stampDuty: number;
  gst: number;
  totalCharges: number;
}

export interface PaperOrderRequest {
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  product: ProductType;
  quantity: number;
  marketPrice: number;
  limitPrice?: number;
  triggerPrice?: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  trailingSlEnabled: boolean;
  strategyName: string;
  strategyId?: StrategyId;
  signalId?: string;
  timeframe: Timeframe;
  source: 'MANUAL' | 'AUTO_PAPER';
  freshness: DataFreshness;
  notes?: string;
}

export interface PaperOrder {
  id: string;
  clientOrderId: string;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  product: ProductType;
  quantity: number;
  requestedPrice: number;
  limitPrice?: number;
  triggerPrice?: number;
  filledPrice?: number;
  slippageApplied: number;
  spreadApplied?: number;
  gapApplied?: number;
  latencyMs?: number;
  filledQuantity?: number;
  remainingQuantity?: number;
  lifecycleState?: string;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  trailingSlEnabled: boolean;
  strategyName: string;
  strategyId?: StrategyId;
  signalId?: string;
  timeframe: Timeframe;
  source: 'MANUAL' | 'AUTO_PAPER';
  status: PaperOrderStatus;
  rejectionReason?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
  filledAt?: string;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  product: ProductType;
  initialQuantity: number;
  openQuantity: number;
  averageEntry: number;
  lastPrice: number;
  stopLoss: number;
  originalStopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  tp3Hit?: boolean;
  trailingSlEnabled: boolean;
  status: PositionStatus;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  realizedPnlNet: number;
  strategyName: string;
  strategyId?: StrategyId;
  signalId?: string;
  timeframe: Timeframe;
  source: 'MANUAL' | 'AUTO_PAPER';
  openedAt: string;
  updatedAt: string;
  closedAt?: string;
  lifecycleState?: string;
  entrySpread?: number;
  entryLatencyMs?: number;
  invalidationBasis?: string;
  chargesTotal?: number;
  notes?: string;
}

export interface TradeJournalEntry {
  id: string;
  positionId: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  product: ProductType;
  strategy: string;
  strategyId?: StrategyId;
  timeframe: Timeframe;
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  exitReason: ExitReason;
  grossPnl: number;
  chargesEstimate: number;
  chargesBreakdown: ChargesBreakdown;
  netPnl: number;
  rMultiple: number;
  source: 'MANUAL' | 'AUTO_PAPER';
  chartReference: {
    symbol: string;
    timeframe: Timeframe;
    screenshotUrl?: string;
  };
  notes?: string;
}

export interface RiskLimitsConfig {
  paperStartingCapital: number;
  maxDailyLoss: number;
  maxDailyProfit: number;
  maxTradesPerDay: number;
  maxOpenPositions: number;
  riskPerTradeRs: number;
  maxQuantityPerOrder: number;
  slippageBps: number;
}

export interface RiskGuardState {
  dailyLocked: boolean;
  lockReason: string | null;
  lockedDateIst: string | null; // DD-MM-YYYY
  manualOverrideActive: boolean;
  manualOverrideReason: string | null;
  killSwitchActive: boolean;
  killSwitchTriggeredAt: string | null;
}

export interface RiskValidationResult {
  allowed: boolean;
  reasons: string[];
  estimatedRiskRs: number;
  shouldAutoLock: boolean;
  autoLockReason: string | null;
}

export interface AutoPaperStrategyRule {
  strategyId: StrategyId;
  strategyName: string;
  enabled: boolean;
  universe: 'ALL' | 'FNO' | StockUniverseTier;
  timeframe: Timeframe;
  minQualityScore: number;
  confirmedOnly: boolean;
  slRule: string;
  trailSlToCostAfterT1: boolean;
  tp1BookPct: number;
  tp2BookPct: number;
  tp3BookPct: number;
  maxTradesPerDay: number;
  riskPerTradeRs: number;
}

export interface BrokerConnectionStatus {
  brokerId: string;
  brokerName: string;
  credentialsConfigured: boolean;
  oauthConfigured?: boolean;
  tokenSource?: 'OAUTH_SESSION' | 'ENV_TOKEN' | 'NONE';
  liveTradingFlagEnabled: boolean;
  liveExecutionLockedPhase15?: boolean;
  connected: boolean;
  authorizedForLiveOrders: boolean;
  autoTradingEnabled: boolean;
  consecutiveFailures?: number;
  lastAuthenticatedAt?: string | null;
  lastCheckedAt: string;
  message: string;
}

export interface BrokerOrderRecord {
  brokerOrderId: string;
  clientOrderId: string;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  quantity: number;
  filledQuantity?: number;
  averagePrice?: number;
  status: 'PENDING' | 'OPEN' | 'PARTIALLY_FILLED' | 'COMPLETE' | 'CANCELLED' | 'REJECTED' | 'TIMEOUT_UNCERTAIN';
  message: string;
  timestamp: string;
}

export interface BrokerPositionRecord {
  symbol: string;
  quantity: number;
  averagePrice: number;
  lastPrice: number;
  pnl: number;
  product: string;
}

export interface OrderPrefillPayload {
  symbol: string;
  side: OrderSide;
  marketPrice?: number;
  stopLoss?: number;
  target1?: number;
  target2?: number;
  target3?: number;
  strategyName?: string;
  strategyId?: StrategyId;
  signalId?: string;
  timeframe?: Timeframe;
}
