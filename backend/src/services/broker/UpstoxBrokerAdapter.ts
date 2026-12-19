import { serverConfig } from '../../config/env';
import { FNO_UNDERLYING_MAP } from '../../config/fnoInstruments';
import { resolveInstrument } from '../../config/instruments';
import {
  BrokerAccountProfile,
  BrokerAuthUrlResult,
  BrokerConnectionStatus,
  BrokerFundsMargin,
  BrokerHoldingRecord,
  BrokerOrderRecord,
  BrokerOrderRequest,
  BrokerOrderValidation,
  BrokerPositionRecord,
  BrokerTradeRecord,
  BrokerWebsocketFeedAuth,
  ILiveBrokerAdapter,
} from './BrokerInterface';
import { brokerOrderStateMachine } from './BrokerOrderStateMachine';
import { brokerTokenStore } from './BrokerTokenStore';

const TICK_SIZE = 0.05;

function isValidTick(price?: number): boolean {
  if (price === undefined) return true;
  if (!Number.isFinite(price) || price <= 0) return false;
  const remainder = Math.abs(price / TICK_SIZE - Math.round(price / TICK_SIZE));
  return remainder < 1e-4;
}

/**
 * Official Upstox Broker API Adapter (Phase 15).
 * Features:
 * - OAuth2 login URL & CSRF-protected callback token exchange (never exposes secrets/tokens to frontend)
 * - Secure logout (calls Upstox DELETE /v2/logout & clears server memory token)
 * - Account Profile, Funds & Margin, Positions, Holdings, Order Book, Trade Book
 * - Official v3 WebSocket Market Data Feed authorization (/v3/feed/market-data-feed/authorize)
 * - Instrument, ₹0.05 Tick-Size & NSE/BSE F&O Lot-Size Validation
 * - Timeout handling, Idempotency & Order Reconciliation via BrokerOrderStateMachine
 * - Phase 15 Safety Lock: Actual live order placement remains strictly DISABLED during Phase 15.
 */
export class UpstoxBrokerAdapter implements ILiveBrokerAdapter {
  public readonly id = 'upstox' as const;
  public readonly name = 'Upstox Official Broker API (v2/v3)';

  private consecutiveFailures = 0;

  private getTokenInfo() {
    return brokerTokenStore.getActiveToken(this.id, serverConfig.upstox.accessToken);
  }

  private hasCredentials(): boolean {
    const t = this.getTokenInfo();
    return Boolean(t.token);
  }

  private isOAuthConfigured(): boolean {
    return Boolean(
      serverConfig.upstox.apiKey &&
        serverConfig.upstox.apiSecret &&
        serverConfig.upstox.redirectUri
    );
  }

  private getHeaders(): Record<string, string> {
    const { token } = this.getTokenInfo();
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }

  private async fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), serverConfig.brokerOrderTimeoutMs);
    try {
      const resp = await fetch(url, { ...init, signal: controller.signal });
      if (resp.ok) {
        this.consecutiveFailures = 0;
      } else {
        this.consecutiveFailures += 1;
      }
      return resp;
    } catch (err) {
      this.consecutiveFailures += 1;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  public buildOAuthLoginUrl(): BrokerAuthUrlResult {
    if (!this.isOAuthConfigured()) {
      throw new Error(
        'Upstox OAuth requires UPSTOX_API_KEY, UPSTOX_API_SECRET, and UPSTOX_REDIRECT_URI in backend/.env.'
      );
    }
    const { state, expiresAt } = brokerTokenStore.issueOAuthState(this.id);
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: serverConfig.upstox.apiKey,
      redirect_uri: serverConfig.upstox.redirectUri,
      state,
    });

    return {
      brokerId: this.id,
      brokerName: this.name,
      authUrl: `https://api.upstox.com/v2/login/authorization/dialog?${params.toString()}`,
      state,
      redirectUri: serverConfig.upstox.redirectUri,
      expiresAt,
      notes: 'Open this official Upstox login URL. Callback state is CSRF-protected and one-time use.',
    };
  }

  public async exchangeOAuthCode(
    code: string,
    state: string
  ): Promise<{ authenticated: boolean; message: string; timestamp: string }> {
    const nowIso = new Date().toISOString();
    if (!code || !state) {
      throw new Error('Missing OAuth code or state parameter.');
    }

    const verifiedBroker = brokerTokenStore.consumeOAuthState(state);
    if (verifiedBroker !== this.id) {
      throw new Error('Invalid or expired OAuth state token (CSRF protection blocked callback).');
    }

    if (!this.isOAuthConfigured()) {
      throw new Error('Upstox OAuth server credentials are incomplete in backend/.env.');
    }

    const form = new URLSearchParams({
      code,
      client_id: serverConfig.upstox.apiKey,
      client_secret: serverConfig.upstox.apiSecret,
      redirect_uri: serverConfig.upstox.redirectUri,
      grant_type: 'authorization_code',
    });

    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/login/authorization/token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const body = (await resp.json().catch(() => null)) as {
      access_token?: string;
      errors?: Array<{ message?: string }>;
    } | null;

    if (!resp.ok || !body?.access_token) {
      throw new Error(body?.errors?.[0]?.message || `Upstox token exchange failed (HTTP ${resp.status}).`);
    }

    // Store token strictly in server memory (never log or return raw token)
    brokerTokenStore.setSessionToken(this.id, body.access_token, null);

    return {
      authenticated: true,
      message: 'Upstox OAuth session authenticated securely on backend (read-only during Phase 15).',
      timestamp: nowIso,
    };
  }

  public async logout(): Promise<{ loggedOut: boolean; message: string; timestamp: string }> {
    const nowIso = new Date().toISOString();
    const { token } = this.getTokenInfo();

    if (token) {
      await this.fetchWithTimeout('https://api.upstox.com/v2/logout', {
        method: 'DELETE',
        headers: this.getHeaders(),
      }).catch(() => null);
    }

    brokerTokenStore.clearSession(this.id);
    return {
      loggedOut: true,
      message: 'Upstox server session cleared securely. Token revoked from backend memory.',
      timestamp: nowIso,
    };
  }

  public async getStatus(): Promise<BrokerConnectionStatus> {
    const nowIso = new Date().toISOString();
    const tokenInfo = this.getTokenInfo();
    const creds = Boolean(tokenInfo.token);
    const oauthReady = this.isOAuthConfigured();
    const liveFlag = serverConfig.enableLiveTrading;

    if (!creds) {
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: oauthReady,
        oauthConfigured: oauthReady,
        tokenSource: tokenInfo.source,
        liveTradingFlagEnabled: liveFlag,
        liveExecutionLockedPhase15: true,
        connected: false,
        authorizedForLiveOrders: false,
        autoTradingEnabled: false,
        consecutiveFailures: this.consecutiveFailures,
        lastAuthenticatedAt: tokenInfo.authenticatedAt,
        lastCheckedAt: nowIso,
        message: oauthReady
          ? 'Upstox OAuth credentials configured on backend. Click "Login via Upstox OAuth" to authenticate.'
          : 'Server-side Upstox credentials not configured. Paper trading remains active and isolated.',
      };
    }

    try {
      const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/user/profile', {
        headers: this.getHeaders(),
      });
      if (!resp.ok) {
        return {
          brokerId: this.id,
          brokerName: this.name,
          credentialsConfigured: true,
          oauthConfigured: oauthReady,
          tokenSource: tokenInfo.source,
          liveTradingFlagEnabled: liveFlag,
          liveExecutionLockedPhase15: true,
          connected: false,
          authorizedForLiveOrders: false,
          autoTradingEnabled: false,
          consecutiveFailures: this.consecutiveFailures,
          lastAuthenticatedAt: tokenInfo.authenticatedAt,
          lastCheckedAt: nowIso,
          message: `Upstox session check failed (HTTP ${resp.status}). Re-authenticate via OAuth or refresh token.`,
        };
      }

      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: true,
        oauthConfigured: oauthReady,
        tokenSource: tokenInfo.source,
        liveTradingFlagEnabled: liveFlag,
        liveExecutionLockedPhase15: true,
        connected: true,
        authorizedForLiveOrders: false, // Phase 15 strictly keeps live order execution disabled
        autoTradingEnabled: false,
        consecutiveFailures: this.consecutiveFailures,
        lastAuthenticatedAt: tokenInfo.authenticatedAt,
        lastCheckedAt: nowIso,
        message:
          'Upstox broker authenticated securely (Phase 15 Read-Only Mode: account, funds, positions, holdings, order/trade books & WebSocket feed active; live order placement locked until Phase 16).',
      };
    } catch (err) {
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: true,
        oauthConfigured: oauthReady,
        tokenSource: tokenInfo.source,
        liveTradingFlagEnabled: liveFlag,
        liveExecutionLockedPhase15: true,
        connected: false,
        authorizedForLiveOrders: false,
        autoTradingEnabled: false,
        consecutiveFailures: this.consecutiveFailures,
        lastAuthenticatedAt: tokenInfo.authenticatedAt,
        lastCheckedAt: nowIso,
        message: err instanceof Error ? err.message : 'Unable to reach Upstox broker API.',
      };
    }
  }

  public async getProfile(): Promise<BrokerAccountProfile | null> {
    if (!this.hasCredentials()) return null;
    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/user/profile', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to fetch Upstox profile (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as { data?: Record<string, unknown> };
    const d = body.data || {};
    return {
      brokerId: this.id,
      userId: String(d.user_id || 'N/A'),
      userName: String(d.user_name || 'Authenticated User'),
      email: String(d.email || '—'),
      exchanges: Array.isArray(d.exchanges) ? d.exchanges.map(String) : ['NSE', 'BSE', 'NFO'],
      products: Array.isArray(d.products) ? d.products.map(String) : ['I', 'D'],
      orderTypes: Array.isArray(d.order_types) ? d.order_types.map(String) : ['MARKET', 'LIMIT', 'SL', 'SL-M'],
      isActive: Boolean(d.is_active ?? true),
      asOf: new Date().toISOString(),
    };
  }

  public async getFunds(): Promise<BrokerFundsMargin | null> {
    if (!this.hasCredentials()) return null;
    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/user/get-funds-and-margin', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to fetch Upstox funds & margin (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as {
      data?: {
        equity?: { available_margin?: number; used_margin?: number; payin_amount?: number };
        commodity?: { available_margin?: number };
      };
    };
    const eq = body.data?.equity || {};
    const com = body.data?.commodity || {};
    const eqAvail = Number(eq.available_margin ?? 0);
    const comAvail = Number(com.available_margin ?? 0);

    return {
      brokerId: this.id,
      equityAvailableMargin: Number(eqAvail.toFixed(2)),
      equityUsedMargin: Number((eq.used_margin ?? 0).toFixed(2)),
      equityPayin: Number((eq.payin_amount ?? 0).toFixed(2)),
      commodityAvailableMargin: Number(comAvail.toFixed(2)),
      totalAvailableMargin: Number((eqAvail + comAvail).toFixed(2)),
      asOf: new Date().toISOString(),
    };
  }

  public async getPositions(): Promise<BrokerPositionRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/portfolio/short-term-positions', {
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
      exchange: String(p.exchange || 'NSE'),
    }));
  }

  public async getHoldings(): Promise<BrokerHoldingRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/portfolio/long-term-holdings', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to retrieve Upstox holdings (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as { data?: Array<Record<string, unknown>> };
    return (body.data || []).map((h) => ({
      symbol: String(h.trading_symbol || ''),
      isin: String(h.isin || ''),
      exchange: String(h.exchange || 'NSE'),
      quantity: Number(h.quantity || 0),
      t1Quantity: Number(h.t1_quantity || 0),
      averagePrice: Number(h.average_price || 0),
      lastPrice: Number(h.last_price || 0),
      pnl: Number(h.pnl || 0),
      dayChangePercent: Number(h.day_change_percentage || 0),
    }));
  }

  public async getOrders(): Promise<BrokerOrderRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/order/retrieve-all', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to retrieve Upstox order book (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as { data?: Array<Record<string, unknown>> };
    return (body.data || []).map((o) => {
      const rawStatus = String(o.status || 'OPEN').toUpperCase();
      const status: BrokerOrderRecord['status'] =
        rawStatus.includes('COMPLETE')
          ? 'COMPLETE'
          : rawStatus.includes('CANCEL')
          ? 'CANCELLED'
          : rawStatus.includes('REJECT')
          ? 'REJECTED'
          : rawStatus.includes('PARTIAL')
          ? 'PARTIALLY_FILLED'
          : 'OPEN';

      return {
        brokerOrderId: String(o.order_id || ''),
        clientOrderId: String(o.tag || ''),
        symbol: String(o.trading_symbol || ''),
        side: String(o.transaction_type || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
        orderType: (String(o.order_type || 'MARKET').replace('-', '_') as BrokerOrderRecord['orderType']) || 'MARKET',
        quantity: Number(o.quantity || 0),
        filledQuantity: Number(o.filled_quantity || 0),
        averagePrice: Number(o.average_price || 0),
        status,
        message: String(o.status_message || ''),
        timestamp: String(o.order_timestamp || new Date().toISOString()),
      };
    });
  }

  public async getTrades(): Promise<BrokerTradeRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api.upstox.com/v2/order/trades/get-trades-for-day', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) {
      throw new Error(`Unable to retrieve Upstox trade book (HTTP ${resp.status}).`);
    }
    const body = (await resp.json()) as { data?: Array<Record<string, unknown>> };
    return (body.data || []).map((t) => ({
      tradeId: String(t.trade_id || t.exchange_order_id || ''),
      brokerOrderId: String(t.order_id || ''),
      clientOrderId: String(t.tag || ''),
      symbol: String(t.trading_symbol || ''),
      side: String(t.transaction_type || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
      quantity: Number(t.quantity || 0),
      averagePrice: Number(t.average_price || 0),
      product: String(t.product || 'I'),
      exchange: String(t.exchange || 'NSE'),
      timestamp: String(t.exchange_timestamp || new Date().toISOString()),
    }));
  }

  public async authorizeMarketDataWebSocket(): Promise<BrokerWebsocketFeedAuth> {
    const nowIso = new Date().toISOString();
    if (!this.hasCredentials()) {
      return {
        brokerId: this.id,
        available: false,
        authorizedRedirectUri: null,
        protocol: 'Upstox MarketDataFeedV3 (Protobuf/WSS)',
        note: 'Authenticate Upstox OAuth or set UPSTOX_ACCESS_TOKEN on backend to authorize WebSocket streaming.',
        timestamp: nowIso,
      };
    }

    const resp = await this.fetchWithTimeout('https://api.upstox.com/v3/feed/market-data-feed/authorize', {
      headers: this.getHeaders(),
    });
    const body = (await resp.json().catch(() => null)) as {
      data?: { authorized_redirect_uri?: string; authorizedRedirectUri?: string };
      errors?: Array<{ message?: string }>;
    } | null;

    const wssUrl = body?.data?.authorized_redirect_uri || body?.data?.authorizedRedirectUri || null;
    if (!resp.ok || !wssUrl) {
      return {
        brokerId: this.id,
        available: false,
        authorizedRedirectUri: null,
        protocol: 'Upstox MarketDataFeedV3 (Protobuf/WSS)',
        note: body?.errors?.[0]?.message || `WebSocket authorization failed (HTTP ${resp.status}).`,
        timestamp: nowIso,
      };
    }

    return {
      brokerId: this.id,
      available: true,
      authorizedRedirectUri: wssUrl,
      protocol: 'Upstox MarketDataFeedV3 (Protobuf/WSS)',
      note: 'One-time authorized WSS endpoint issued server-side (Bearer token never exposed to browser).',
      timestamp: nowIso,
    };
  }

  public validateOrder(req: BrokerOrderRequest): BrokerOrderValidation {
    const errors: string[] = [];
    const inst = resolveInstrument(req.symbol || '');
    const fnoSpec = FNO_UNDERLYING_MAP[inst.symbol];
    const isFnoOrder = Boolean(req.isFno);
    const lotSize = isFnoOrder ? fnoSpec?.lotSize ?? 1 : 1;

    if (!req.clientOrderId || req.clientOrderId.trim().length < 6) {
      errors.push('Missing valid unique clientOrderId for idempotency protection.');
    }
    if (!inst.upstoxKey && !fnoSpec?.upstoxKey) {
      errors.push(`Instrument "${req.symbol}" has no verified Upstox instrument key.`);
    }
    if (req.side !== 'BUY' && req.side !== 'SELL') {
      errors.push('Order side must be BUY or SELL.');
    }
    if (!Number.isInteger(req.quantity) || req.quantity <= 0) {
      errors.push('Quantity must be a positive whole integer.');
    } else if (isFnoOrder && lotSize > 1 && req.quantity % lotSize !== 0) {
      errors.push(
        `F&O lot-size validation failed: quantity ${req.quantity} is not a multiple of ${inst.symbol} lot size (${lotSize}).`
      );
    }
    if ((req.orderType === 'LIMIT' || req.orderType === 'SL') && !isValidTick(req.price)) {
      errors.push('Limit price must be a positive multiple of ₹0.05 tick size.');
    }
    if ((req.orderType === 'SL' || req.orderType === 'SL_M') && !isValidTick(req.triggerPrice)) {
      errors.push('Trigger price must be a positive multiple of ₹0.05 tick size.');
    }
    if (!req.confirmedByUser) {
      errors.push('Explicit user confirmation (confirmedByUser=true) is mandatory.');
    }

    const idem = brokerOrderStateMachine.checkIdempotencyAndDuplicate(this.id, req, inst.symbol);
    if (!idem.allowed && idem.reason) {
      errors.push(idem.reason);
    }

    return {
      valid: errors.length === 0,
      errors,
      normalizedSymbol: inst.symbol,
      instrumentKey: inst.upstoxKey || fnoSpec?.upstoxKey || null,
      exchange: inst.exchange || fnoSpec?.exchange || 'NSE',
      lotSize,
      tickSize: TICK_SIZE,
      isFno: isFnoOrder,
    };
  }

  /**
   * Phase 15 Safety Policy:
   * Actual live order execution remains strictly DISABLED during Phase 15.
   * Order validation, state-machine tracking, and reconciliation are fully operational.
   */
  public async placeOrder(req: BrokerOrderRequest): Promise<BrokerOrderRecord> {
    const validation = this.validateOrder(req);
    if (!validation.valid) {
      throw new Error(`Order validation failed: ${validation.errors.join(' ')}`);
    }
    throw new Error(
      'PHASE_15_LIVE_EXECUTION_LOCKED: Secure broker integration is in read-only & dry-run mode during Phase 15. Controlled live order execution is prepared in Phase 16.'
    );
  }

  public async emergencyCancelAll(): Promise<{ cancelledCount: number; message: string; timestamp: string }> {
    const nowIso = new Date().toISOString();
    if (!this.hasCredentials()) {
      return {
        cancelledCount: 0,
        message: 'No live Upstox broker session connected; zero live orders to cancel.',
        timestamp: nowIso,
      };
    }

    const orders = await this.getOrders();
    const openOrders = orders.filter((o) => o.status === 'OPEN' || o.status === 'PENDING');
    let cancelledCount = 0;

    for (const ord of openOrders) {
      const resp = await this.fetchWithTimeout(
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
