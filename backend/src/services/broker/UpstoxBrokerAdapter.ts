import { serverConfig } from '../../config/env';
import { resolveInstrument } from '../../config/instruments';
import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerOrderRequest,
  BrokerOrderValidation,
  BrokerPositionRecord,
  ILiveBrokerAdapter,
} from './BrokerInterface';

const TICK_SIZE = 0.05;

function isValidTick(price?: number): boolean {
  if (price === undefined) return true;
  if (!Number.isFinite(price) || price <= 0) return false;
  const remainder = Math.abs((price / TICK_SIZE) - Math.round(price / TICK_SIZE));
  return remainder < 1e-4;
}

/**
 * Official Upstox Live Broker Architecture Adapter.
 * Enforces:
 * - Server-side credential isolation (zero secrets in frontend/GitHub)
 * - Strict default safety lock (ENABLE_LIVE_TRADING must be true)
 * - Explicit per-order user confirmation (`confirmedByUser === true`)
 * - Duplicate-order idempotency protection
 * - Emergency cancel-all endpoint
 */
export class UpstoxBrokerAdapter implements ILiveBrokerAdapter {
  public readonly id = 'upstox';
  public readonly name = 'Upstox Official Broker API';

  private recentClientOrderIds = new Map<string, number>();
  private recentOrderSignatures = new Map<string, number>();

  private hasCredentials(): boolean {
    return Boolean(serverConfig.upstox.apiKey && serverConfig.upstox.accessToken);
  }

  private getHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${serverConfig.upstox.accessToken}`,
    };
  }

  public async getStatus(): Promise<BrokerConnectionStatus> {
    const nowIso = new Date().toISOString();
    const creds = this.hasCredentials();
    const liveFlag = serverConfig.enableLiveTrading;

    if (!creds) {
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: false,
        liveTradingFlagEnabled: liveFlag,
        connected: false,
        authorizedForLiveOrders: false,
        autoTradingEnabled: false,
        lastCheckedAt: nowIso,
        message: 'Server-side Upstox credentials not configured. Paper trading remains active and isolated.',
      };
    }

    try {
      const resp = await fetch('https://api.upstox.com/v2/user/profile', {
        headers: this.getHeaders(),
      });
      if (!resp.ok) {
        return {
          brokerId: this.id,
          brokerName: this.name,
          credentialsConfigured: true,
          liveTradingFlagEnabled: liveFlag,
          connected: false,
          authorizedForLiveOrders: false,
          autoTradingEnabled: false,
          lastCheckedAt: nowIso,
          message: `Upstox token check failed (HTTP ${resp.status}). Refresh UPSTOX_ACCESS_TOKEN on backend.`,
        };
      }

      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: true,
        liveTradingFlagEnabled: liveFlag,
        connected: true,
        authorizedForLiveOrders: liveFlag,
        autoTradingEnabled: false,
        lastCheckedAt: nowIso,
        message: liveFlag
          ? 'Upstox broker authenticated and live order routing explicitly enabled (manual confirmation required per order).'
          : 'Upstox broker authenticated (read-only). Set ENABLE_LIVE_TRADING=true in backend .env to authorize live orders.',
      };
    } catch (err) {
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: true,
        liveTradingFlagEnabled: liveFlag,
        connected: false,
        authorizedForLiveOrders: false,
        autoTradingEnabled: false,
        lastCheckedAt: nowIso,
        message: err instanceof Error ? err.message : 'Unable to reach Upstox broker API.',
      };
    }
  }

  public validateOrder(req: BrokerOrderRequest): BrokerOrderValidation {
    const errors: string[] = [];
    const inst = resolveInstrument(req.symbol || '');

    if (!req.clientOrderId || req.clientOrderId.trim().length < 6) {
      errors.push('Missing valid clientOrderId for duplicate-order protection.');
    }
    if (!inst.upstoxKey) {
      errors.push(`Instrument "${req.symbol}" has no mapped Upstox instrument key.`);
    }
    if (req.side !== 'BUY' && req.side !== 'SELL') {
      errors.push('Order side must be BUY or SELL.');
    }
    if (!Number.isInteger(req.quantity) || req.quantity <= 0) {
      errors.push('Quantity must be a positive whole integer.');
    }
    if ((req.orderType === 'LIMIT' || req.orderType === 'SL') && !isValidTick(req.price)) {
      errors.push('Limit price must be a positive multiple of ₹0.05 tick size.');
    }
    if ((req.orderType === 'SL' || req.orderType === 'SL_M') && !isValidTick(req.triggerPrice)) {
      errors.push('Trigger price must be a positive multiple of ₹0.05 tick size.');
    }
    if (!req.confirmedByUser) {
      errors.push('Explicit user confirmation (confirmedByUser=true) is mandatory for live orders.');
    }

    // Duplicate-order protection window (15s for same signature, 24h for same clientOrderId)
    const now = Date.now();
    for (const [key, ts] of this.recentOrderSignatures.entries()) {
      if (now - ts > 15000) this.recentOrderSignatures.delete(key);
    }

    if (req.clientOrderId && this.recentClientOrderIds.has(req.clientOrderId)) {
      errors.push(`Duplicate clientOrderId detected (${req.clientOrderId}). Order blocked.`);
    }

    const signature = `${inst.symbol}:${req.side}:${req.orderType}:${req.quantity}:${req.price ?? 'MKT'}`;
    if (this.recentOrderSignatures.has(signature)) {
      errors.push('Duplicate rapid order detected within 15-second cooldown window. Order blocked.');
    }

    return {
      valid: errors.length === 0,
      errors,
      normalizedSymbol: inst.symbol,
      instrumentKey: inst.upstoxKey,
    };
  }

  public async placeOrder(req: BrokerOrderRequest): Promise<BrokerOrderRecord> {
    if (!this.hasCredentials()) {
      throw new Error('Live broker credentials are not configured on the backend.');
    }
    if (!serverConfig.enableLiveTrading) {
      throw new Error('Live trading is disabled on the backend (ENABLE_LIVE_TRADING=false).');
    }

    const validation = this.validateOrder(req);
    if (!validation.valid || !validation.instrumentKey) {
      throw new Error(`Order validation failed: ${validation.errors.join(' ')}`);
    }

    // Record idempotency tokens before transmitting order
    const now = Date.now();
    this.recentClientOrderIds.set(req.clientOrderId, now);
    const sig = `${validation.normalizedSymbol}:${req.side}:${req.orderType}:${req.quantity}:${req.price ?? 'MKT'}`;
    this.recentOrderSignatures.set(sig, now);

    const payload = {
      quantity: req.quantity,
      product: req.product === 'DELIVERY' ? 'D' : 'I',
      validity: 'DAY',
      price: req.orderType === 'LIMIT' || req.orderType === 'SL' ? req.price : 0,
      tag: req.clientOrderId.slice(0, 20),
      instrument_token: validation.instrumentKey,
      order_type: req.orderType === 'SL_M' ? 'SL-M' : req.orderType,
      transaction_type: req.side,
      disclosed_quantity: 0,
      trigger_price: req.orderType === 'SL' || req.orderType === 'SL_M' ? req.triggerPrice : 0,
      is_amo: false,
    };

    const resp = await fetch('https://api-hft.upstox.com/v2/order/place', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(payload),
    });

    const body = (await resp.json().catch(() => null)) as {
      status?: string;
      data?: { order_id?: string };
      errors?: Array<{ message?: string }>;
    } | null;

    if (!resp.ok || !body?.data?.order_id) {
      const msg = body?.errors?.[0]?.message || `Upstox order API HTTP ${resp.status}`;
      throw new Error(msg);
    }

    return {
      brokerOrderId: body.data.order_id,
      clientOrderId: req.clientOrderId,
      symbol: validation.normalizedSymbol,
      side: req.side,
      orderType: req.orderType,
      quantity: req.quantity,
      status: 'OPEN',
      message: 'Live order transmitted to Upstox.',
      timestamp: new Date().toISOString(),
    };
  }

  public async getOrders(): Promise<BrokerOrderRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await fetch('https://api.upstox.com/v2/order/retrieve-all', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to retrieve Upstox order book (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as { data?: Array<Record<string, unknown>> };
    return (body.data || []).map((o) => ({
      brokerOrderId: String(o.order_id || ''),
      clientOrderId: String(o.tag || ''),
      symbol: String(o.trading_symbol || ''),
      side: String(o.transaction_type || 'BUY') === 'SELL' ? 'SELL' : 'BUY',
      orderType: 'MARKET',
      quantity: Number(o.quantity || 0),
      status: (String(o.status || 'OPEN').toUpperCase() as BrokerOrderRecord['status']) || 'OPEN',
      message: String(o.status_message || ''),
      timestamp: String(o.order_timestamp || new Date().toISOString()),
    }));
  }

  public async getPositions(): Promise<BrokerPositionRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await fetch('https://api.upstox.com/v2/portfolio/short-term-positions', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to reconcile Upstox positions (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as { data?: Array<Record<string, unknown>> };
    return (body.data || []).map((p) => ({
      symbol: String(p.trading_symbol || ''),
      quantity: Number(p.quantity || 0),
      averagePrice: Number(p.average_price || 0),
      lastPrice: Number(p.last_price || 0),
      pnl: Number(p.pnl || 0),
      product: String(p.product || 'I'),
    }));
  }

  public async emergencyCancelAll(): Promise<{ cancelledCount: number; message: string; timestamp: string }> {
    const nowIso = new Date().toISOString();
    if (!this.hasCredentials()) {
      return {
        cancelledCount: 0,
        message: 'No live broker session connected; zero live orders to cancel.',
        timestamp: nowIso,
      };
    }

    const orders = await this.getOrders();
    const openOrders = orders.filter((o) => o.status === 'OPEN' || o.status === 'PENDING');
    let cancelledCount = 0;

    for (const ord of openOrders) {
      const resp = await fetch(
        `https://api-hft.upstox.com/v2/order/cancel?order_id=${encodeURIComponent(ord.brokerOrderId)}`,
        {
          method: 'DELETE',
          headers: this.getHeaders(),
        }
      ).catch(() => null);
      if (resp && resp.ok) cancelledCount += 1;
    }

    return {
      cancelledCount,
      message: `Emergency cancel completed: ${cancelledCount} of ${openOrders.length} open live order(s) cancelled.`,
      timestamp: nowIso,
    };
  }
}

export const upstoxBrokerAdapter = new UpstoxBrokerAdapter();
