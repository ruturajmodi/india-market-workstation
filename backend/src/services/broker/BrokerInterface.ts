export type BrokerId = 'upstox' | 'fyers';
export type BrokerOrderSide = 'BUY' | 'SELL';
export type BrokerOrderType = 'MARKET' | 'LIMIT' | 'SL' | 'SL_M';
export type BrokerProductType = 'INTRADAY' | 'DELIVERY';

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

export interface BrokerConnectionStatus {
  brokerId: BrokerId;
  brokerName: string;
  credentialsConfigured: boolean;
  oauthConfigured: boolean;
  tokenSource: 'OAUTH_SESSION' | 'ENV_TOKEN' | 'NONE';
  liveTradingFlagEnabled: boolean;
  liveExecutionLockedPhase15: boolean;
  connected: boolean;
  authorizedForLiveOrders: boolean;
  autoTradingEnabled: boolean; // Always false by default
  consecutiveFailures: number;
  lastAuthenticatedAt: string | null;
  lastCheckedAt: string;
  message: string;
}

export interface BrokerAuthUrlResult {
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
  side: BrokerOrderSide;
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

export interface BrokerOrderRequest {
  clientOrderId: string;
  centralControllerToken?: string;
  symbol: string;
  side: BrokerOrderSide;
  orderType: BrokerOrderType;
  product: BrokerProductType;
  quantity: number;
  price?: number;
  triggerPrice?: number;
  stopLoss?: number;
  isFno?: boolean;
  confirmedByUser: boolean;
  explicitLiveAuthorization?: boolean;
  complianceConfirmed?: boolean;
}

export interface BrokerOrderValidation {
  valid: boolean;
  errors: string[];
  normalizedSymbol: string;
  instrumentKey: string | null;
  exchange: string;
  lotSize: number;
  tickSize: number;
  isFno: boolean;
}

export interface BrokerOrderRecord {
  brokerOrderId: string;
  clientOrderId: string;
  symbol: string;
  side: BrokerOrderSide;
  orderType: BrokerOrderType;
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
  exchange?: string;
}

export interface BrokerOrderMachineEntry {
  clientOrderId: string;
  brokerId: BrokerId;
  brokerOrderId: string | null;
  symbol: string;
  side: BrokerOrderSide;
  quantity: number;
  state: BrokerOrderLifecycleState;
  attempts: number;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
  reconciledAt: string | null;
}

export interface ILiveBrokerAdapter {
  readonly id: BrokerId;
  readonly name: string;
  getStatus(): Promise<BrokerConnectionStatus>;
  buildOAuthLoginUrl(): BrokerAuthUrlResult;
  exchangeOAuthCode(code: string, state: string): Promise<{ authenticated: boolean; message: string; timestamp: string }>;
  logout(): Promise<{ loggedOut: boolean; message: string; timestamp: string }>;
  getProfile(): Promise<BrokerAccountProfile | null>;
  getFunds(): Promise<BrokerFundsMargin | null>;
  getPositions(): Promise<BrokerPositionRecord[]>;
  getHoldings(): Promise<BrokerHoldingRecord[]>;
  getOrders(): Promise<BrokerOrderRecord[]>;
  getTrades(): Promise<BrokerTradeRecord[]>;
  authorizeMarketDataWebSocket(): Promise<BrokerWebsocketFeedAuth>;
  validateOrder(req: BrokerOrderRequest): BrokerOrderValidation;
  placeOrder(req: BrokerOrderRequest): Promise<BrokerOrderRecord>;
  getOrderStatus(brokerOrderId: string): Promise<BrokerOrderRecord | null>;
  squareOffPosition(params: {
    symbol: string;
    product: BrokerProductType;
    confirmedByUser: boolean;
    explicitLiveAuthorization?: boolean;
  }): Promise<BrokerOrderRecord>;
  emergencyCancelAll(): Promise<{ cancelledCount: number; message: string; timestamp: string }>;
}
