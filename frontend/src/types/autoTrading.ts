import { EquityCurvePoint } from './backtesting';
import { DataFreshness, Timeframe } from './market';
import { SignalDirection, StrategyId } from './signals';

export type AutoTradingSubTab =
  | 'dashboard'
  | 'strategies'
  | 'entry_exit'
  | 'capital'
  | 'risk'
  | 'active_trades'
  | 'priority_queue'
  | 'execution_history'
  | 'performance'
  | 'readiness';

export type AutomationStatus =
  | 'RUNNING'
  | 'PAUSED'
  | 'IDLE'
  | 'LOCKED_DAILY_LIMIT'
  | 'LOCKED_RISK'
  | 'KILL_SWITCH';

export type AutoTradeLifecycleState =
  | 'SIGNAL_DETECTED'
  | 'SIGNAL_VALIDATED'
  | 'QUEUED'
  | 'WAITING_CAPITAL'
  | 'WAITING_POSITION_CLOSE'
  | 'READY_FOR_EXECUTION'
  | 'ORDER_SUBMITTED'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'POSITION_ACTIVE'
  | 'EXIT_PENDING'
  | 'CLOSED'
  | 'REJECTED'
  | 'EXPIRED';

export type AutoStrategyId =
  | 'VWAP_BREAKOUT_REJECTION'
  | 'ORB_930_935'
  | 'EMA_8_13_PULLBACK_REVERSAL'
  | 'SR_BREAKOUT'
  | 'SR_REJECTION'
  | 'VOLUME_EXPANSION_BREAKOUT'
  | 'MOMENTUM_RS'
  | 'CANDLESTICK_REVERSAL_LEVELS';

export type StopLossMethod = 'ATR_STRUCTURE' | 'SWING_STRUCTURE' | 'VWAP_EMA' | 'FIXED_ATR';

export type StrategyInstrumentMode = 'ALL' | 'NIFTY_50' | 'FNO' | 'INDICES' | 'CUSTOM';

export interface AutoStrategyConfig {
  id: AutoStrategyId;
  mappedStrategyIds: StrategyId[];
  name: string;
  shortName: string;
  category: 'VWAP' | 'ORB' | 'EMA' | 'STRUCTURE' | 'VOLUME' | 'MOMENTUM' | 'PRICE_ACTION';
  description: string;
  enabled: boolean;
  instrumentMode: StrategyInstrumentMode;
  customSymbols: string[];
  timeframe: Timeframe;
  entryConditions: {
    direction: 'BOTH' | 'BULLISH' | 'BEARISH';
    requireCandleConfirmation: boolean;
    maxEntryDeviationPct: number;
    orbWindowStartIst?: string; // e.g. '09:30'
    orbWindowEndIst?: string;   // e.g. '09:35'
  };
  confirmationConditions: {
    requireVwapAlignment: boolean;
    requireVolumeConfirmation: boolean;
    minVolumeRatio: number;
    requireMomentumConfirmation: boolean;
    requireHtfTrendAlignment: boolean;
    minQualityScore: number;
  };
  stopLossMethod: StopLossMethod;
  slAtrMult: number;
  maxSlAtrMult: number;
  targets: {
    tp1R: number;
    tp2R: number;
    tp3R: number;
    tp1BookPct: number;
    tp2BookPct: number;
    tp3BookPct: number;
    trailSlAfterT1: boolean;
  };
  minRiskReward: number;
  sessionRestriction: {
    enabled: boolean;
    startIst: string; // HH:mm e.g. '09:35'
    endIst: string;   // HH:mm e.g. '14:45'
  };
  maxDailyTrades: number; // Overridden by global daily trade limit
  cooldownMinutesAfterExit: number;
  independentRisk: {
    useCustomRisk: boolean;
    riskPctPerTrade: number;
    maxAllocationPct: number;
    maxSpreadSlippagePct: number;
  };
}

export type ValidationGateKey =
  | 'FRESH_DATA'
  | 'VALID_STRATEGY_CONDITIONS'
  | 'CANDLE_CONFIRMATION'
  | 'ENTRY_DEVIATION'
  | 'VOLUME_MOMENTUM'
  | 'MARKET_STRUCTURE'
  | 'STOP_LOSS_VALIDITY'
  | 'MIN_RISK_REWARD'
  | 'CAPITAL_AVAILABILITY'
  | 'DAILY_TRADE_LIMIT'
  | 'DUPLICATE_POSITION'
  | 'EXPOSURE_CORRELATION';

export interface ValidationGateResult {
  key: ValidationGateKey;
  label: string;
  passed: boolean;
  detail: string;
}

export interface AutoValidationOutcome {
  valid: boolean;
  reasons: string[];
  gates: ValidationGateResult[];
  estimatedQuantity: number;
  capitalRequirement: number;
  riskRequirement: number;
}

export interface MultiStrategyEvaluatedCandidate {
  id: string;
  autoStrategyId: AutoStrategyId;
  autoStrategyName: string;
  signalId: string;
  dedupKey: string;
  symbol: string;
  sectorName: string;
  direction: SignalDirection;
  timeframe: Timeframe;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  rrT1: number;
  qualityScore: number;
  priorityScore: number;
  freshness: DataFreshness;
  orbRange?: { high: number; low: number; windowLabel: string } | null;
  validation: AutoValidationOutcome;
  evaluatedAt: string;
}

export interface MultiStrategySummaryItem {
  autoStrategyId: AutoStrategyId;
  name: string;
  enabled: boolean;
  timeframe: Timeframe;
  inSessionWindow: boolean;
  inCooldown: boolean;
  cooldownRemainingMin: number;
  dailyTradesUsed: number;
  maxDailyTrades: number;
  scannedSymbols: number;
  detectedTriggers: number;
  validatedCount: number;
  rejectedCount: number;
}

export interface AutoTradingSubMenuItem {
  id: AutoTradingSubTab;
  order: number;
  label: string;
  shortLabel: string;
  phase: number;
  description: string;
}

export interface AutoCapitalConfig {
  totalTradingCapital: number;          // Illustrative editable default: ₹20,000
  maxAllocationPctPerTrade: number;     // Illustrative editable default: 50%
  maxRiskPctPerTrade: number;           // Illustrative editable default: 1%
  maxDailyLossRs: number;               // Illustrative editable default: ₹1,000
  maxWeeklyLossRs: number;              // Illustrative editable default: ₹2,500
  maxSimultaneousPositions: number;     // Default policy: 1
  maxDailyCompletedEntries: number;     // Default policy: 3
  maxInstrumentExposurePct: number;     // Default: 50%
  otherRequiredReserves: number;        // Default: ₹0
  signalExpiryMinutes: number;          // Default: 15 min
  maxEntryDeviationPct: number;         // Default: 0.35%
  operatingPolicy: 'WAIT';              // Mandatory default: WAIT (never rotate/replace open trade)
  priorityWeights: PriorityWeightConfig;
  restrictedInstruments: string[];
}

export interface CapitalAllocationSnapshot {
  totalCapital: number;
  reservedForOpenPositions: number;
  reservedForPendingOrders: number;
  otherRequiredReserves: number;
  totalReservedCapital: number;
  availableCapitalForNewEntries: number;
  maxAllocationPerTradeRs: number;
  maxRiskPerTradeRs: number;
}

export interface AutoDailySessionCounter {
  id: string; // DD-MM-YYYY (IST Exchange Session Date)
  sessionDateIst: string;
  globalCompletedEntries: number;
  maxDailyCompletedEntries: number;
  remainingDailySlots: number;
  pendingEntriesCount: number;
  rejectedEntriesCount: number;
  uncertainEntriesCount?: number;
  reconciliationRequired?: boolean;
  strategyEntryCounts: Record<string, number>;
  realizedPnlNet: number;
  updatedAt: string;
}

export interface QueuedAutoSignal {
  id: string;
  signalId: string;
  dedupKey: string;
  strategyId: StrategyId;
  autoStrategyId?: AutoStrategyId;
  strategyName: string;
  symbol: string;
  direction: SignalDirection;
  timeframe: Timeframe;
  entryPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  priorityScore: number;
  priorityBreakdown?: PriorityScoreBreakdown;
  qualityScore: number;
  riskRewardT1: number;
  signalTimestamp: string;
  expiryTimestamp: string;
  validationStatus: 'VALID' | 'REJECTED' | 'EXPIRED';
  lifecycleState: AutoTradeLifecycleState;
  capitalRequirement: number;
  riskRequirement: number;
  estimatedQuantity: number;
  freshness: DataFreshness;
  rejectionOrExpiryReason?: string;
}

export interface AutoExecutionRecord {
  id: string;
  timestamp: string;
  sessionDateIst: string;
  mode: 'PAPER' | 'LIVE';
  symbol: string;
  strategyId?: StrategyId;
  autoStrategyId?: AutoStrategyId;
  strategyName: string;
  direction: SignalDirection;
  action:
    | 'EXECUTED_PAPER'
    | 'QUEUED_WAIT_POLICY'
    | 'REJECTED_VALIDATION'
    | 'REJECTED_CAPITAL'
    | 'REJECTED_DAILY_LIMIT'
    | 'EXPIRED_QUEUE'
    | 'BLOCKED_EXECUTION_LOCK'
    | 'BLOCKED_LIVE_SAFETY';
  lifecycleState: AutoTradeLifecycleState;
  priorityScore: number;
  entryPrice: number;
  stopLoss: number;
  quantity: number;
  reason: string;
}

export interface CentralCycleSummary {
  ranAt: string;
  mode: 'PAPER' | 'LIVE';
  evaluatedSignals: number;
  executedOrders: number;
  queuedSignalsCount: number;
  rejectedSignalsCount: number;
  expiredRemovedCount: number;
  message: string;
  records: AutoExecutionRecord[];
}

export interface ArchitectureModuleHealth {
  id: string;
  name: string;
  status: 'ACTIVE' | 'REUSED' | 'FOUNDATION_LOCKED';
  ownerFile: string;
  role: string;
}

export interface PriorityWeightConfig {
  confirmationStrength: number;
  trendAlignment: number;
  volumeConfirmation: number;
  marketStructure: number;
  entryQuality: number;
  riskRewardRatio: number;
  stopLossDistance: number;
  executionCost: number;
  signalFreshness: number;
  historicalPerformance: number;
}

export interface PriorityScoreFactor {
  key: keyof PriorityWeightConfig;
  label: string;
  weight: number;
  normalizedScore: number; // 0..1
  weightedPoints: number;
  detail: string;
}

export interface PriorityScoreBreakdown {
  totalScore: number; // 0..100
  historicalSampleUsed: boolean;
  factors: PriorityScoreFactor[];
}

export type SizingInstrumentType = 'EQUITY' | 'OPTIONS';

export interface PositionSizingRequest {
  instrumentType?: SizingInstrumentType;
  symbol?: string;
  entryPrice: number;
  stopLoss: number;
  lotSize?: number;
  /** Options-specific premium risk inputs (never use underlying index SL as option risk) */
  optionPremium?: number;
  optionStopLossPremium?: number;
  brokerMarginPerLot?: number;
  estimatedChargesPerLot?: number;
  config: AutoCapitalConfig;
  snapshot: CapitalAllocationSnapshot;
}

export interface PositionSizingCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface PositionSizingResult {
  instrumentType: SizingInstrumentType;
  allowed: boolean;
  quantity: number;
  lots: number;
  lotSize: number;
  riskPerUnit: number;
  capitalRequired: number;
  marginRequired: number;
  estimatedCharges: number;
  riskRequired: number;
  effectiveAllocationPct: number;
  effectiveRiskPct: number;
  checks: PositionSizingCheck[];
  reason?: string;
}

export interface WeeklyLossStatus {
  weekKey: string; // e.g. 2026-W51 (IST ISO week)
  weeklyRealizedNetPnl: number;
  maxWeeklyLossRs: number;
  remainingWeeklyBufferRs: number;
  breached: boolean;
}

export interface ExecutionLockCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ExecutionLockState {
  locked: boolean;
  holder: string | null;
  acquiredAt: string | null;
  uncertainExecutionBlocked: boolean;
  uncertainReason: string | null;
  lastCheckPassed: boolean;
  lastChecks: ExecutionLockCheck[];
  lastCheckedAt: string | null;
}

export interface PaperSimulationConfig {
  bidAskSpreadBps: number;             // Default: 4 bps (realistic NSE bid/ask spread)
  slippageBps: number;                 // Default: 5 bps
  simulatedLatencyMs: number;          // Default: 180 ms
  enablePartialFills: boolean;         // Default: true
  partialFillLiquidityThresholdQty: number; // Orders > threshold split into partial fills
  partialFillRatioPct: number;         // Initial fill % (e.g. 60%)
  enableGapSimulation: boolean;        // Fills at gapped market price if live price gaps beyond SL/Limit
  enableStrategyInvalidationExit: boolean; // Auto-exits on VWAP/EMA13/Supertrend invalidation
  enableSessionEndExit: boolean;       // Auto square-off intraday positions at sessionEndExitIst
  sessionEndExitIst: string;           // Default: '15:15' IST
  autoPollIntervalSeconds: number;     // Auto-cycle polling interval when armed (0 = manual only)
  tp1BookPct: number;                  // Default: 40%
  tp2BookPct: number;                  // Default: 30%
  tp3BookPct: number;                  // Default: 30%
  trailSlAfterT1: boolean;             // Default: true
}

export interface TradeLifecycleTransition {
  id: string;
  entityId: string;
  symbol: string;
  strategyName: string;
  fromState: AutoTradeLifecycleState | null;
  toState: AutoTradeLifecycleState;
  timestamp: string;
  detail: string;
}

export interface PaperSimulationFillReport {
  status: 'FILLED' | 'PARTIALLY_FILLED' | 'PENDING' | 'REJECTED';
  signalPrice: number;
  effectiveBid: number;
  effectiveAsk: number;
  spreadCostPerUnit: number;
  slippagePerUnit: number;
  gapPerUnit: number;
  latencyMs: number;
  fillPrice: number | null;
  filledQty: number;
  remainingQty: number;
  estimatedCharges: number;
  rejectionReason?: string;
  transitions: TradeLifecycleTransition[];
}

// =========================================================
// PHASE 14 — PORTFOLIO BACKTESTING, ANALYTICS & READINESS
// =========================================================
export type MarketConditionRegime = 'TRENDING' | 'RANGE_BOUND' | 'HIGH_VOLATILITY';

export type TradingSessionWindow =
  | 'OPEN_DRIVE'     // 09:15–10:00 IST
  | 'MORNING_TREND'  // 10:00–11:30 IST
  | 'MIDDAY'         // 11:30–13:30 IST
  | 'AFTERNOON'      // 13:30–14:30 IST
  | 'CLOSING_HOUR'   // 14:30–15:30 IST
  | 'SWING';

export interface PerformanceFilterState {
  strategy: string; // 'ALL' or strategy name
  symbol: string;   // 'ALL' or symbol
  timeframe: 'ALL' | Timeframe;
  startDate: string; // YYYY-MM-DD or ''
  endDate: string;   // YYYY-MM-DD or ''
  direction: 'ALL' | 'LONG' | 'SHORT';
  session: 'ALL' | TradingSessionWindow;
  marketCondition: 'ALL' | MarketConditionRegime;
}

export interface PortfolioBacktestConfig {
  symbols: string[];
  enabledAutoStrategies: AutoStrategyId[];
  timeframe: Timeframe;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  directionFilter: 'BOTH' | 'BULLISH' | 'BEARISH';
  sessionFilter: 'ALL' | TradingSessionWindow;
  marketConditionFilter: 'ALL' | MarketConditionRegime;
  totalTradingCapital: number;
  maxAllocationPctPerTrade: number;
  maxRiskPctPerTrade: number;
  maxDailyLossRs: number;
  maxWeeklyLossRs: number;
  maxSimultaneousPositions: number;
  maxDailyCompletedEntries: number;
  signalExpiryMinutes: number;
  maxEntryDeviationPct: number;
  bidAskSpreadBps: number;
  slippageBps: number;
  slAtrMult: number;
  maxSlAtrMult: number;
  tp1R: number;
  tp2R: number;
  tp3R: number;
  tp1BookPct: number;
  tp2BookPct: number;
  tp3BookPct: number;
  trailSlAfterT1: boolean;
  enableGapHandling: boolean;
  enableSessionEndExit: boolean;
  sessionEndExitIst: string;
  maxHoldingBars: number;
}

export interface PortfolioBacktestTrade {
  id: string;
  symbol: string;
  autoStrategyId: AutoStrategyId;
  strategyName: string;
  direction: 'LONG' | 'SHORT';
  timeframe: Timeframe;
  sessionWindow: TradingSessionWindow;
  marketCondition: MarketConditionRegime;
  signalTime: string;
  entryTime: string;
  exitTime: string;
  entryDateIst: string;
  signalPrice: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  quantity: number;
  priorityScore: number;
  grossPnl: number;
  charges: number;
  slippageAndSpreadCost: number;
  netPnl: number;
  rMultiple: number;
  holdingMinutes: number;
  barsHeld: number;
  exitReason: string;
  gapHandled: boolean;
  trailingSlTriggered: boolean;
}

export interface ExtendedPerformanceMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  grossPnl: number;
  netPnl: number;
  avgProfit: number;
  avgLoss: number;
  profitFactor: number | null;
  maxDrawdownRs: number;
  maxDrawdownPct: number;
  expectancyRs: number;
  expectancyR: number;
  avgAchievedRR: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  avgHoldingMinutes: number;
  avgHoldingBars: number;
  totalBrokerageCharges: number;
  totalSlippageImpact: number;
  totalCostImpact: number;
  costImpactPctOfGross: number;
  endingEquity: number;
  returnPct: number;
}

export interface PortfolioBreakdownRow {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  grossPnl: number;
  charges: number;
  slippageCost: number;
  netPnl: number;
  profitFactor: number | null;
  avgR: number;
  avgHoldMin: number;
}

export interface PortfolioSimulationAudit {
  totalRawSignalsDetected: number;
  executedTradesCount: number;
  simultaneousConflictBars: number;
  queuedUnderWaitPolicy: number;
  expiredInQueueCount: number;
  skippedDueToDailyLimit: number;
  skippedDueToCapitalOrRisk: number;
  skippedDueToEntryDeviation: number;
  skippedDueToGapPastSl: number;
  skippedDueToLossCircuitBreaker: number;
}

export interface PortfolioBacktestResult {
  id: string;
  name: string;
  createdAt: string;
  freshness: DataFreshness;
  provider: string;
  barsEvaluated: number;
  config: PortfolioBacktestConfig;
  metrics: ExtendedPerformanceMetrics;
  audit: PortfolioSimulationAudit;
  trades: PortfolioBacktestTrade[];
  equityCurve: EquityCurvePoint[];
  byStrategy: PortfolioBreakdownRow[];
  bySymbol: PortfolioBreakdownRow[];
  bySession: PortfolioBreakdownRow[];
  byMarketCondition: PortfolioBreakdownRow[];
  policyNote: string;
}

export type ReadinessPillarStatus = 'MET' | 'PARTIAL' | 'NOT_MET';

export interface ReadinessPillarEvaluation {
  id:
    | 'TRADE_SAMPLE'
    | 'FORWARD_DURATION'
    | 'NET_EXPECTANCY'
    | 'DRAWDOWN_CONTROL'
    | 'EXECUTION_RELIABILITY'
    | 'STRATEGY_CONSISTENCY'
    | 'RISK_INTEGRITY';
  label: string;
  status: ReadinessPillarStatus;
  score: number; // 0..100
  targetText: string;
  observedText: string;
  detail: string;
}

export interface PaperToLiveReadinessReport {
  evaluatedAt: string;
  overallScore: number; // 0..100 informational only
  metCount: number;
  totalPillars: number;
  verdictLabel: 'NOT_READY_YET' | 'IN_PROGRESS' | 'INFORMATIONAL_CRITERIA_MET';
  pillars: ReadinessPillarEvaluation[];
  disclaimer: string;
}
