export type BrokerOrderSide = 'BUY' | 'SELL';
export type BrokerOrderType = 'MARKET' | 'LIMIT' | 'SL' | 'SL_M';
export type BrokerProductType = 'INTRADAY' | 'DELIVERY';

export interface BrokerConnectionStatus {
  brokerId: string;
  brokerName: string;
  credentialsConfigured: boolean;
  liveTradingFlagEnabled: boolean;
  connected: boolean;
  authorizedForLiveOrders: boolean;
  autoTradingEnabled: boolean; // Always false by default
  lastCheckedAt: string;
  message: string;
}

export interface BrokerOrderRequest {
  clientOrderId: string;
  symbol: string;
  side: BrokerOrderSide;
  orderType: BrokerOrderType;
  product: BrokerProductType;
  quantity: number;
  price?: number;
  triggerPrice?: number;
  stopLoss?: number;
  confirmedByUser: boolean;
}

export interface BrokerOrderValidation {
  valid: boolean;
  errors: string[];
  normalizedSymbol: string;
  instrumentKey: string | null;
}

export interface BrokerOrderRecord {
  brokerOrderId: string;
  clientOrderId: string;
  symbol: string;
  side: BrokerOrderSide;
  orderType: BrokerOrderType;
  quantity: number;
  status: 'PENDING' | 'OPEN' | 'COMPLETE' | 'CANCELLED' | 'REJECTED';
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

export interface ILiveBrokerAdapter {
  readonly id: string;
  readonly name: string;
  getStatus(): Promise<BrokerConnectionStatus>;
  validateOrder(req: BrokerOrderRequest): BrokerOrderValidation;
  placeOrder(req: BrokerOrderRequest): Promise<BrokerOrderRecord>;
  getOrders(): Promise<BrokerOrderRecord[]>;
  getPositions(): Promise<BrokerPositionRecord[]>;
  emergencyCancelAll(): Promise<{ cancelledCount: number; message: string; timestamp: string }>;
}
