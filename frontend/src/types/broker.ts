import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerPositionRecord,
  OrderSide,
  OrderType,
  ProductType,
} from './trading';

export type BrokerId = 'upstox' | 'fyers';

export type BrokerOrderLifecycleState =
  | 'NEW'
  | 'VALIDATED'
  | 'SUBMITTED'
  | 'OPEN'
  | 'PARTIALLY_FILLED'
  | 'COMPLETE'
  | 'CANCELLED'
  | 'REJECTED'
  | 'TIMEOUT_UNCERTAIN';

export interface BrokerAdapterListResponse {
  defaultBrokerId: BrokerId;
  liveExecutionLockedPhase15: boolean;
  brokers: Array<{
    id: BrokerId;
    name: string;
    isDefault: boolean;
  }>;
}

export interface BrokerAuthUrlResponse {
  brokerId: BrokerId;
  brokerName: string;
  authUrl: string;
  state: string;
  redirectUri: string;
  expiresAt: string;
  notes: string;
}

export interface BrokerAccountProfile {
  brokerId: BrokerId;
  userId: string;
  userName: string;
  email: string;
  exchanges: string[];
  products: string[];
  orderTypes: string[];
  isActive: boolean;
  asOf: string;
}

export interface BrokerFundsMargin {
  brokerId: BrokerId;
  equityAvailableMargin: number;
  equityUsedMargin: number;
  equityPayin: number;
  commodityAvailableMargin: number;
  totalAvailableMargin: number;
  asOf: string;
}

export interface BrokerHoldingRecord {
  symbol: string;
  isin: string;
  exchange: string;
  quantity: number;
  t1Quantity: number;
  averagePrice: number;
  lastPrice: number;
  pnl: number;
  dayChangePercent: number;
}

export interface BrokerTradeRecord {
  tradeId: string;
  brokerOrderId: string;
  clientOrderId: string;
  symbol: string;
  side: OrderSide;
  quantity: number;
  averagePrice: number;
  product: string;
  exchange: string;
  timestamp: string;
}

export interface BrokerWebsocketFeedAuth {
  brokerId: BrokerId;
  available: boolean;
  authorizedRedirectUri: string | null;
  protocol: string;
  note: string;
  timestamp: string;
}

export interface BrokerOrderValidationResult {
  valid: boolean;
  errors: string[];
  normalizedSymbol: string;
  instrumentKey: string | null;
  exchange: string;
  lotSize: number;
  tickSize: number;
  isFno: boolean;
}

export interface BrokerOrderMachineEntry {
  clientOrderId: string;
  brokerId: BrokerId;
  brokerOrderId: string | null;
  symbol: string;
  side: OrderSide;
  orderType?: OrderType;
  product?: ProductType;
  quantity: number;
  state: BrokerOrderLifecycleState;
  attempts: number;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
  reconciledAt: string | null;
}

export interface BrokerReconciliationSnapshot {
  status: BrokerConnectionStatus;
  profile: BrokerAccountProfile | null;
  funds: BrokerFundsMargin | null;
  orders: BrokerOrderRecord[];
  trades: BrokerTradeRecord[];
  positions: BrokerPositionRecord[];
  holdings: BrokerHoldingRecord[];
  orderMachineReconciled: number;
  uncertainOrderCount: number;
  reconciledAt: string;
}

export type MarketWsConnectionState =
  | 'DISCONNECTED'
  | 'AUTHORIZING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'ERROR';

export interface MarketWsStatusSnapshot {
  state: MarketWsConnectionState;
  brokerId: BrokerId;
  protocol: string;
  reconnectAttempt: number;
  lastConnectedAt: string | null;
  lastMessageAt: string | null;
  messagesReceived: number;
  lastError: string | null;
}
