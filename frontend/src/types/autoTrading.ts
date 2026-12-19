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
  strategyEntryCounts: Record<string, number>;
  realizedPnlNet: number;
  updatedAt: string;
}

export interface QueuedAutoSignal {
  id: string;
  signalId: string;
  dedupKey: string;
  strategyId: StrategyId;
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

export interface AutoValidationOutcome {
  valid: boolean;
  reasons: string[];
  estimatedQuantity: number;
  capitalRequirement: number;
  riskRequirement: number;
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
