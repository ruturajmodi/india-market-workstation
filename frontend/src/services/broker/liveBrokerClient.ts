import { APP_CONFIG } from '../../config/appConfig';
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

  public setBaseUrl(url: string): void {
    this.baseUrl = (url || APP_CONFIG.defaultApiBaseUrl).replace(/\/$/, '');
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.baseUrl) {
      throw new Error('Backend API URL is not configured.');
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);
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
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async getStatus(): Promise<BrokerConnectionStatus> {
    const res = await this.request<{ ok: boolean; data: BrokerConnectionStatus }>('/api/broker/status');
    return res.data;
  }

  public async validateLiveOrder(payload: {
    clientOrderId: string;
    symbol: string;
    side: OrderSide;
    orderType: OrderType;
    product: ProductType;
    quantity: number;
    price?: number;
    triggerPrice?: number;
    confirmedByUser: boolean;
  }): Promise<{ valid: boolean; errors: string[]; normalizedSymbol: string; instrumentKey: string | null }> {
    const res = await this.request<{
      ok: boolean;
      data: { valid: boolean; errors: string[]; normalizedSymbol: string; instrumentKey: string | null };
    }>('/api/broker/validate-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  public async reconcile(): Promise<{
    status: BrokerConnectionStatus;
    orders: BrokerOrderRecord[];
    positions: BrokerPositionRecord[];
    reconciledAt: string;
  }> {
    const res = await this.request<{
      ok: boolean;
      data: {
        status: BrokerConnectionStatus;
        orders: BrokerOrderRecord[];
        positions: BrokerPositionRecord[];
        reconciledAt: string;
      };
    }>('/api/broker/reconcile', { method: 'POST' });
    return res.data;
  }

  public async emergencyCancelAll(): Promise<{ cancelledCount: number; message: string; timestamp: string }> {
    const res = await this.request<{
      ok: boolean;
      data: { cancelledCount: number; message: string; timestamp: string };
    }>('/api/broker/emergency-cancel', { method: 'POST' });
    return res.data;
  }
}

export const liveBrokerClient = new LiveBrokerClient();
