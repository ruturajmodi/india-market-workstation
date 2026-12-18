import { DataFreshness, Timeframe } from './market';
import { SignalDirection, StrategyId } from './signals';

export type IntrabarResolutionPolicy =
  | 'CONSERVATIVE_SL_FIRST'
  | 'OPEN_PROXIMITY_HEURISTIC';

export type BacktestCostMode = 'NSE_INTRADAY' | 'NSE_DELIVERY' | 'CUSTOM_BPS';

export type SignalOutcomeLabel = 'SL_FIRST' | 'TP1' | 'TP2' | 'TP3' | 'NO_TOUCH';

export interface BacktestConfig {
  strategyId: StrategyId | 'ALL_STRATEGIES';
  symbol: string;
  timeframe: Timeframe;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  directionFilter: 'BOTH' | 'BULLISH' | 'BEARISH';
  requireVwapAlignment: boolean;
  requireVolumeConfirmation: boolean;
  minVolumeRatio: number;
  slAtrMult: number;
  maxSlAtrMult: number;
  tp1R: number;
  tp2R: number;
  tp3R: number;
  tp1BookPct: number;
  tp2BookPct: number;
  tp3BookPct: number;
  trailSlAfterT1: boolean;
  initialCapital: number;
  riskPerTradeRs: number;
  costMode: BacktestCostMode;
  customCostBps: number;
  slippageBps: number;
  intrabarPolicy: IntrabarResolutionPolicy;
  maxHoldingBars: number;
}

export interface BacktestTradeOutcome {
  id: string;
  setup: string;
  strategyId: StrategyId;
  strategyName: string;
  symbol: string;
  timeframe: Timeframe;
  direction: SignalDirection;
  signalTime: string;     // ISO UTC
  entryTime: string;      // ISO UTC (bar i+1 open - prevents look-ahead)
  exitTime: string;       // ISO UTC
  signalDateIst: string;  // DD-MM-YYYY HH:mm IST
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  quantity: number;
  mfePoints: number;
  mfeR: number;
  maePoints: number;
  maeR: number;
  slFirst: boolean;
  tp1Hit: boolean;
  tp2Hit: boolean;
  tp3Hit: boolean;
  noTouch: boolean;
  finalOutcome: SignalOutcomeLabel;
  ambiguousBarResolved: boolean;
  grossPnl: number;
  charges: number;
  netPnl: number;
  rMultiple: number;
  barsHeld: number;
  exitNote: string;
}

export interface SetupOutcomeSummaryRow {
  setup: string;
  strategyId: StrategyId;
  totalSignals: number;
  slFirstCount: number;
  tp1Count: number;
  tp2Count: number;
  tp3Count: number;
  noTouchCount: number;
  winRatePct: number;
  avgMfeR: number;
  avgMaeR: number;
  netPnl: number;
}

export interface EquityCurvePoint {
  index: number;
  timestamp: string;
  dateLabel: string;
  equity: number;
  cumulativePnl: number;
  drawdownRs: number;
  drawdownPct: number;
}

export interface BacktestMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  winRate: number;
  grossPnl: number;
  totalCharges: number;
  netPnl: number;
  profitFactor: number | null; // null if 0 losing trades with positive profit
  avgRewardRisk: number;
  maxDrawdownRs: number;
  maxDrawdownPct: number;
  avgProfit: number;
  avgLoss: number;
  expectancyRs: number;
  expectancyR: number;
  endingEquity: number;
  returnPct: number;
  ambiguousBarsCount: number;
}

export interface BacktestRunResult {
  id: string;
  name: string;
  createdAt: string;
  freshness: DataFreshness;
  provider: string;
  barsEvaluated: number;
  config: BacktestConfig;
  metrics: BacktestMetrics;
  setupSummary: SetupOutcomeSummaryRow[];
  outcomes: BacktestTradeOutcome[];
  equityCurve: EquityCurvePoint[];
  policyNote: string;
}

// =========================================================
// ANALYTICS & P&L CALENDAR TYPES
// =========================================================
export interface AnalyticsTradeRecord {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  strategy: string;
  timeframe: Timeframe;
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  charges: number;
  netPnl: number;
  rMultiple: number;
  exitReason: string;
}

export interface PeriodPnlBucket {
  periodKey: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  grossPnl: number;
  charges: number;
  netPnl: number;
  winRate: number;
}

export interface BreakdownPerformanceRow {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  grossPnl: number;
  charges: number;
  netPnl: number;
  profitFactor: number | null;
  avgR: number;
}

export interface DistributionBucket {
  label: string;
  minR: number;
  maxR: number;
  count: number;
  netPnl: number;
  isPositive: boolean;
}

export interface TradingAnalyticsSummary {
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  grossPnl: number;
  totalCharges: number;
  netPnl: number;
  profitFactor: number | null;
  avgProfit: number;
  avgLoss: number;
  avgRewardRisk: number;
  expectancyRs: number;
  expectancyR: number;
  maxDrawdownRs: number;
  maxDrawdownPct: number;
  endingEquity: number;
  dailyPnl: PeriodPnlBucket[];
  weeklyPnl: PeriodPnlBucket[];
  monthlyPnl: PeriodPnlBucket[];
  equityCurve: EquityCurvePoint[];
  byStrategy: BreakdownPerformanceRow[];
  bySymbol: BreakdownPerformanceRow[];
  longVsShort: BreakdownPerformanceRow[];
  byTimeOfDay: BreakdownPerformanceRow[];
  rDistribution: DistributionBucket[];
}

export type CalendarDayType =
  | 'PROFIT'
  | 'LOSS'
  | 'BREAKEVEN'
  | 'NO_TRADES'
  | 'HOLIDAY'
  | 'WEEKEND'
  | 'OUTSIDE_MONTH';

export interface PnlCalendarCell {
  isoDate: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
  dayType: CalendarDayType;
  holidayName?: string;
  tradesCount: number;
  netPnl: number;
  grossPnl: number;
  charges: number;
  trades: AnalyticsTradeRecord[];
}

export interface MonthlyPnlCalendar {
  year: number;
  monthIndex: number; // 0..11
  monthLabel: string;
  cells: PnlCalendarCell[]; // 35 or 42 cells (Sun..Sat)
  monthlyNetPnl: number;
  monthlyGrossPnl: number;
  monthlyCharges: number;
  totalTrades: number;
  profitableDays: number;
  losingDays: number;
  holidayCount: number;
  bestDay: { date: string; netPnl: number } | null;
  worstDay: { date: string; netPnl: number } | null;
}
