import { APP_CONFIG } from '../../config/appConfig';
import {
  BrokerAccountProfile,
  BrokerAdapterListResponse,
  BrokerAuthUrlResponse,
  BrokerFundsMargin,
  BrokerHoldingRecord,
  BrokerId,
  BrokerOrderMachineEntry,
  BrokerOrderValidationResult,
  BrokerReconciliationSnapshot,
  BrokerTradeRecord,
  BrokerWebsocketFeedAuth,
} from '../../types/broker';
import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerPositionRecord,
  OrderSide,
  OrderType,
  ProductType,
} from '../../types/trading';

class LiveBrokerClient {
  private baseUrl = APP_CONFIG.defaultApiBaseUrl;
  private activeBrokerId: BrokerId = 'upstox';

  public setBaseUrl(url: string): void {
    this.baseUrl = (url || APP_CONFIG.defaultApiBaseUrl).replace(/\/$/, '');
  }

  public setActiveBroker(brokerId: BrokerId): void {
    this.activeBrokerId = brokerId;
  }

  public getActiveBroker(): BrokerId {
    return this.activeBrokerId;
  }

  private withBroker(path: string, brokerId?: BrokerId): string {
    const b = brokerId || this.activeBrokerId;
    const sep = path.includes('?') ? '&' : '?';
    return `${path}${sep}broker=${encodeURIComponent(b)}`;
  }

  private async request<T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
    if (!this.baseUrl) {
      throw new Error('Backend API URL is not configured.');
    }
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      timeoutMs || APP_CONFIG.requestTimeoutMs
    );
    try {
      const resp = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
        },
        signal: controller.signal,
      });
      const body = await resp.json().catch(() => null);
      if (!resp.ok) {
        throw new Error(body?.message || `Broker endpoint HTTP ${resp.status}`);
      }
      return body as T;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('BROKER_REQUEST_TIMEOUT: Request timed out. Reconcile broker order book before retrying.');
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async listBrokers(): Promise<BrokerAdapterListResponse> {
    const res = await this.request<{ ok: boolean; data: BrokerAdapterListResponse }>('/api/broker/list');
    return res.data;
  }

  public async getStatus(brokerId?: BrokerId): Promise<BrokerConnectionStatus> {
    const res = await this.request<{ ok: boolean; data: BrokerConnectionStatus }>(
      this.withBroker('/api/broker/status', brokerId)
    );
    return res.data;
  }

  public async getOAuthLoginUrl(brokerId?: BrokerId): Promise<BrokerAuthUrlResponse> {
    const res = await this.request<{ ok: boolean; data: BrokerAuthUrlResponse }>(
      this.withBroker('/api/broker/auth/url', brokerId)
    );
    return res.data;
  }

  public async logout(brokerId?: BrokerId): Promise<{ loggedOut: boolean; message: string; timestamp: string }> {
    const res = await this.request<{
      ok: boolean;
      data: { loggedOut: boolean; message: string; timestamp: string };
    }>(this.withBroker('/api/broker/auth/logout', brokerId), { method: 'POST' });
    return res.data;
  }

  public async getProfile(brokerId?: BrokerId): Promise<BrokerAccountProfile | null> {
    const res = await this.request<{ ok: boolean; data: BrokerAccountProfile | null }>(
      this.withBroker('/api/broker/profile', brokerId)
    );
    return res.data;
  }

  public async getFunds(brokerId?: BrokerId): Promise<BrokerFundsMargin | null> {
    const res = await this.request<{ ok: boolean; data: BrokerFundsMargin | null }>(
      this.withBroker('/api/broker/funds', brokerId)
    );
    return res.data;
  }

  public async getPositions(brokerId?: BrokerId): Promise<BrokerPositionRecord[]> {
    const res = await this.request<{ ok: boolean; data: BrokerPositionRecord[] }>(
      this.withBroker('/api/broker/positions', brokerId)
    );
    return res.data || [];
  }

  public async getHoldings(brokerId?: BrokerId): Promise<BrokerHoldingRecord[]> {
    const res = await this.request<{ ok: boolean; data: BrokerHoldingRecord[] }>(
      this.withBroker('/api/broker/holdings', brokerId)
    );
    return res.data || [];
  }

  public async getOrders(brokerId?: BrokerId): Promise<BrokerOrderRecord[]> {
    const res = await this.request<{ ok: boolean; data: BrokerOrderRecord[] }>(
      this.withBroker('/api/broker/orders', brokerId)
    );
    return res.data || [];
  }

  public async getTrades(brokerId?: BrokerId): Promise<BrokerTradeRecord[]> {
    const res = await this.request<{ ok: boolean; data: BrokerTradeRecord[] }>(
      this.withBroker('/api/broker/trades', brokerId)
    );
    return res.data || [];
  }

  public async authorizeWebSocket(brokerId?: BrokerId): Promise<BrokerWebsocketFeedAuth> {
    const res = await this.request<{ ok: boolean; data: BrokerWebsocketFeedAuth }>(
      this.withBroker('/api/broker/ws-authorize', brokerId)
    );
    return res.data;
  }

  public async getOrderMachine(brokerId?: BrokerId): Promise<{
    brokerId: BrokerId;
    uncertainCount: number;
    entries: BrokerOrderMachineEntry[];
  }> {
    const res = await this.request<{
      ok: boolean;
      data: { brokerId: BrokerId; uncertainCount: number; entries: BrokerOrderMachineEntry[] };
    }>(this.withBroker('/api/broker/order-machine', brokerId));
    return res.data;
  }

  public async validateLiveOrder(
    payload: {
      clientOrderId: string;
      symbol: string;
      side: OrderSide;
      orderType: OrderType;
      product: ProductType;
      quantity: number;
      price?: number;
      triggerPrice?: number;
      isFno?: boolean;
      confirmedByUser: boolean;
    },
    brokerId?: BrokerId
  ): Promise<BrokerOrderValidationResult> {
    const res = await this.request<{ ok: boolean; data: BrokerOrderValidationResult }>(
      this.withBroker('/api/broker/validate-order', brokerId),
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return res.data;
  }

  public async reconcile(brokerId?: BrokerId): Promise<BrokerReconciliationSnapshot> {
    const res = await this.request<{ ok: boolean; data: BrokerReconciliationSnapshot }>(
      this.withBroker('/api/broker/reconcile', brokerId),
      { method: 'POST' }
    );
    return res.data;
  }

  public async placeControlledLiveOrder(
    payload: {
      clientOrderId: string;
      centralControllerToken: string;
      symbol: string;
      side: OrderSide;
      orderType: OrderType;
      product: ProductType;
      quantity: number;
      price?: number;
      triggerPrice?: number;
      stopLoss?: number;
      isFno?: boolean;
      confirmedByUser: boolean;
      explicitLiveAuthorization: boolean;
      complianceConfirmed: boolean;
    },
    brokerId?: BrokerId
  ): Promise<BrokerOrderRecord> {
    const res = await this.request<{ ok: boolean; data: BrokerOrderRecord }>(
      this.withBroker('/api/broker/orders', brokerId),
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return res.data;
  }

  public async squareOffLivePosition(
    payload: {
      symbol: string;
      product: ProductType;
      confirmedByUser: boolean;
      explicitLiveAuthorization: boolean;
    },
    brokerId?: BrokerId
  ): Promise<BrokerOrderRecord> {
    const res = await this.request<{ ok: boolean; data: BrokerOrderRecord }>(
      this.withBroker('/api/broker/square-off', brokerId),
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return res.data;
  }

  public async getOrderStatus(
    brokerOrderId: string,
    brokerId?: BrokerId
  ): Promise<BrokerOrderRecord | null> {
    const res = await this.request<{ ok: boolean; data: BrokerOrderRecord | null }>(
      this.withBroker(`/api/broker/order-status/${encodeURIComponent(brokerOrderId)}`, brokerId)
    );
    return res.data;
  }

  public async emergencyCancelAll(
    brokerId?: BrokerId
  ): Promise<{ cancelledCount: number; message: string; timestamp: string }> {
    const res = await this.request<{
      ok: boolean;
      data: { cancelledCount: number; message: string; timestamp: string };
    }>(this.withBroker('/api/broker/emergency-cancel', brokerId), { method: 'POST' });
    return res.data;
  }
}

export const liveBrokerClient = new LiveBrokerClient();
