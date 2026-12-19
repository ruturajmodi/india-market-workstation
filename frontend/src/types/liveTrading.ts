import { BrokerId } from './broker';
import { OrderSide, OrderType, ProductType } from './trading';

export interface LiveComplianceChecklist {
  officialBrokerApiVerified: boolean;
  sebiAlgoTaggingReviewed: boolean;
  staticIpAndHostingVerified: boolean;
  orderRateLimitsUnderstood: boolean;
  manualKillSwitchAndRiskAccepted: boolean;
}

export interface LiveModeConfig {
  /** Strictly FALSE by default — requires explicit user activation + compliance + broker confirmation */
  enabled: boolean;
  brokerId: BrokerId;
  confirmedAccountUserId: string;
  confirmedAccountName: string;
  liveCapital: number;
  maxAllocationPctPerTrade: number;
  maxRiskPctPerTrade: number;
  maxDailyLossRs: number;
  maxWeeklyLossRs: number;
  maxSimultaneousPositions: number; // Same default WAIT rule: 1
  maxDailyCompletedEntries: number; // Same default daily cap: 3
  emergencyStopNewOrders: boolean;
  /** Default FALSE: partially filled entry is treated as active exposure blocking new entries */
  allowEntryWithPartialFill: boolean;
  activationPhraseConfirmed: boolean;
  activatedAt: string | null;
  complianceChecklist: LiveComplianceChecklist;
}

export type LiveValidationGateKey =
  | 'BROKER_CONNECTION_ACTIVE'
  | 'MARKET_DATA_FRESH'
  | 'INSTRUMENT_VALID'
  | 'SESSION_PERMITS_ORDER'
  | 'SIGNAL_STILL_VALID'
  | 'PRIORITY_QUEUE_REVALIDATED'
  | 'NO_OPEN_POSITION'
  | 'NO_UNCERTAIN_PENDING_ENTRY'
  | 'DAILY_TRADE_LIMIT_OK'
  | 'CAPITAL_AND_MARGIN_SUFFICIENT'
  | 'RISK_LIMITS_SATISFIED'
  | 'ORDER_QUANTITY_VALID';

export interface LiveValidationGateResult {
  key: LiveValidationGateKey;
  order: number;
  label: string;
  passed: boolean;
  detail: string;
}

export interface LiveValidationResult {
  valid: boolean;
  gates: LiveValidationGateResult[];
  reasons: string[];
  evaluatedAt: string;
}

export interface BrokerPositionMismatch {
  symbol: string;
  localExpectedQty: number;
  brokerActualQty: number;
  reason: string;
  severity: 'WARNING' | 'CRITICAL';
}

export interface LiveRestartCheckpoint {
  id: 'active_live_checkpoint';
  bootId: string;
  brokerId: BrokerId;
  expectedOpenPositions: Array<{ symbol: string; quantity: number; side: OrderSide }>;
  pendingClientOrderIds: string[];
  reconciledAfterBoot: boolean;
  updatedAt: string;
}

export interface LiveSafetyStatus {
  restartReconciliationRequired: boolean;
  partialFillExposureActive: boolean;
  partialFillSymbols: string[];
  uncertainOrdersCount: number;
  positionMismatches: BrokerPositionMismatch[];
  hasBlockingFault: boolean;
  blockingReasons: string[];
}

export type LiveExecutionEventType =
  | 'LIVE_ACTIVATED'
  | 'LIVE_DEACTIVATED'
  | 'EMERGENCY_STOP_TOGGLED'
  | 'VALIDATION_BLOCKED'
  | 'ORDER_ACKNOWLEDGED_OPEN'
  | 'ORDER_PARTIALLY_FILLED'
  | 'ORDER_FILLED_RECONCILED'
  | 'ORDER_REJECTED'
  | 'ORDER_CANCELLED'
  | 'ORDER_TIMEOUT_UNCERTAIN'
  | 'NETWORK_DISCONNECTED'
  | 'MISMATCH_DETECTED'
  | 'RESTART_RECONCILIATION_LOCK'
  | 'MANUAL_SQUARE_OFF'
  | 'RECONCILED_CLEAN';

export interface LiveExecutionHistoryRecord {
  id: string;
  timestamp: string;
  sessionDateIst: string;
  brokerId: BrokerId;
  eventType: LiveExecutionEventType;
  symbol: string;
  side?: OrderSide;
  orderType?: OrderType;
  product?: ProductType;
  quantity?: number;
  clientOrderId?: string;
  brokerOrderId?: string | null;
  detail: string;
}
