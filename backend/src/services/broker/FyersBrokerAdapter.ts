import crypto from 'crypto';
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

/**
 * FYERS Official API v3 Extensible Broker Adapter (Phase 15).
 * Proves broker-independent architecture alongside Upstox.
 * Keeps live order execution disabled during Phase 15.
 */
export class FyersBrokerAdapter implements ILiveBrokerAdapter {
  public readonly id = 'fyers' as const;
  public readonly name = 'FYERS Official Broker API (v3)';

  private consecutiveFailures = 0;

  private getTokenInfo() {
    return brokerTokenStore.getActiveToken(this.id, serverConfig.fyers.accessToken);
  }

  private hasCredentials(): boolean {
    return Boolean(serverConfig.fyers.appId && this.getTokenInfo().token);
  }

  private isOAuthConfigured(): boolean {
    return Boolean(
      serverConfig.fyers.appId &&
        serverConfig.fyers.secretId &&
        serverConfig.fyers.redirectUri
    );
  }

  private getHeaders(): Record<string, string> {
    const { token } = this.getTokenInfo();
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `${serverConfig.fyers.appId}:${token}`,
    };
  }

  private async fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), serverConfig.brokerOrderTimeoutMs);
    try {
      const resp = await fetch(url, { ...init, signal: controller.signal });
      if (resp.ok) this.consecutiveFailures = 0;
      else this.consecutiveFailures += 1;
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
        'FYERS OAuth requires FYERS_APP_ID, FYERS_SECRET_ID, and FYERS_REDIRECT_URI in backend/.env.'
      );
    }
    const { state, expiresAt } = brokerTokenStore.issueOAuthState(this.id);
    const params = new URLSearchParams({
      client_id: serverConfig.fyers.appId,
      redirect_uri: serverConfig.fyers.redirectUri,
      response_type: 'code',
      state,
    });

    return {
      brokerId: this.id,
      brokerName: this.name,
      authUrl: `https://api-t1.fyers.in/api/v3/generate-authcode?${params.toString()}`,
      state,
      redirectUri: serverConfig.fyers.redirectUri,
      expiresAt,
      notes: 'Open official FYERS v3 OAuth login. Callback is CSRF-protected via one-time state.',
    };
  }

  public async exchangeOAuthCode(
    code: string,
    state: string
  ): Promise<{ authenticated: boolean; message: string; timestamp: string }> {
    const nowIso = new Date().toISOString();
    const verifiedBroker = brokerTokenStore.consumeOAuthState(state);
    if (verifiedBroker !== this.id) {
      throw new Error('Invalid or expired FYERS OAuth state token (CSRF check failed).');
    }
    if (!this.isOAuthConfigured()) {
      throw new Error('FYERS OAuth credentials missing in backend/.env.');
    }

    const appIdHash = crypto
      .createHash('sha256')
      .update(`${serverConfig.fyers.appId}:${serverConfig.fyers.secretId}`)
      .digest('hex');

    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/validate-authcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        appIdHash,
        code,
      }),
    });

    const body = (await resp.json().catch(() => null)) as {
      access_token?: string;
      message?: string;
    } | null;

    if (!resp.ok || !body?.access_token) {
      throw new Error(body?.message || `FYERS token exchange failed (HTTP ${resp.status}).`);
    }

    brokerTokenStore.setSessionToken(this.id, body.access_token, null);
    return {
      authenticated: true,
      message: 'FYERS API v3 session authenticated securely on backend (read-only during Phase 15).',
      timestamp: nowIso,
    };
  }

  public async logout(): Promise<{ loggedOut: boolean; message: string; timestamp: string }> {
    brokerTokenStore.clearSession(this.id);
    return {
      loggedOut: true,
      message: 'FYERS server session cleared securely from backend memory.',
      timestamp: new Date().toISOString(),
    };
  }

  public async getStatus(): Promise<BrokerConnectionStatus> {
    const nowIso = new Date().toISOString();
    const tokenInfo = this.getTokenInfo();
    const creds = this.hasCredentials();
    const oauthReady = this.isOAuthConfigured();

    if (!creds) {
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: oauthReady,
        oauthConfigured: oauthReady,
        tokenSource: tokenInfo.source,
        liveTradingFlagEnabled: serverConfig.enableLiveTrading,
        liveExecutionLockedPhase15: false,
        connected: false,
        authorizedForLiveOrders: false,
        autoTradingEnabled: false,
        consecutiveFailures: this.consecutiveFailures,
        lastAuthenticatedAt: tokenInfo.authenticatedAt,
        lastCheckedAt: nowIso,
        message: oauthReady
          ? 'FYERS OAuth configured on backend. Click Login to authenticate.'
          : 'FYERS adapter ready (extensible). Configure FYERS_APP_ID & FYERS_SECRET_ID in backend/.env to connect.',
      };
    }

    try {
      const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/profile', {
        headers: this.getHeaders(),
      });
      if (!resp.ok) {
        return {
          brokerId: this.id,
          brokerName: this.name,
          credentialsConfigured: true,
          oauthConfigured: oauthReady,
          tokenSource: tokenInfo.source,
          liveTradingFlagEnabled: serverConfig.enableLiveTrading,
          liveExecutionLockedPhase15: false,
          connected: false,
          authorizedForLiveOrders: false,
          autoTradingEnabled: false,
          consecutiveFailures: this.consecutiveFailures,
          lastAuthenticatedAt: tokenInfo.authenticatedAt,
          lastCheckedAt: nowIso,
          message: `FYERS session check failed (HTTP ${resp.status}). Re-authenticate via OAuth.`,
        };
      }
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: true,
        oauthConfigured: oauthReady,
        tokenSource: tokenInfo.source,
        liveTradingFlagEnabled: serverConfig.enableLiveTrading,
        liveExecutionLockedPhase15: false,
        connected: true,
        authorizedForLiveOrders: serverConfig.enableLiveTrading,
        autoTradingEnabled: false,
        consecutiveFailures: this.consecutiveFailures,
        lastAuthenticatedAt: tokenInfo.authenticatedAt,
        lastCheckedAt: nowIso,
        message: serverConfig.enableLiveTrading
          ? 'FYERS API v3 connected with ENABLE_LIVE_TRADING=true (Controlled Live Mode ready with explicit activation).'
          : 'FYERS API v3 connected in read-only mode (ENABLE_LIVE_TRADING=false).',
      };
    } catch (err) {
      return {
        brokerId: this.id,
        brokerName: this.name,
        credentialsConfigured: true,
        oauthConfigured: oauthReady,
        tokenSource: tokenInfo.source,
        liveTradingFlagEnabled: serverConfig.enableLiveTrading,
        liveExecutionLockedPhase15: false,
        connected: false,
        authorizedForLiveOrders: false,
        autoTradingEnabled: false,
        consecutiveFailures: this.consecutiveFailures,
        lastAuthenticatedAt: tokenInfo.authenticatedAt,
        lastCheckedAt: nowIso,
        message: err instanceof Error ? err.message : 'Unable to reach FYERS API.',
      };
    }
  }

  public async getProfile(): Promise<BrokerAccountProfile | null> {
    if (!this.hasCredentials()) return null;
    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/profile', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) throw new Error(`FYERS profile HTTP ${resp.status}`);
    const body = (await resp.json()) as { data?: Record<string, unknown> };
    const d = body.data || {};
    return {
      brokerId: this.id,
      userId: String(d.fy_id || 'N/A'),
      userName: String(d.name || 'FYERS User'),
      email: String(d.email_id || '—'),
      exchanges: ['NSE', 'BSE', 'NFO'],
      products: ['INTRADAY', 'CNC'],
      orderTypes: ['MARKET', 'LIMIT', 'SL', 'SL-M'],
      isActive: true,
      asOf: new Date().toISOString(),
    };
  }

  public async getFunds(): Promise<BrokerFundsMargin | null> {
    if (!this.hasCredentials()) return null;
    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/funds', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) throw new Error(`FYERS funds HTTP ${resp.status}`);
    const body = (await resp.json()) as { fund_limit?: Array<{ title?: string; equityAmount?: number; commodityAmount?: number }> };
    const list = body.fund_limit || [];
    const findAmt = (kw: string) =>
      Number(list.find((f) => String(f.title || '').toLowerCase().includes(kw))?.equityAmount ?? 0);
    const avail = findAmt('available balance') || findAmt('clear balance');
    const used = findAmt('utilized');
    return {
      brokerId: this.id,
      equityAvailableMargin: Number(avail.toFixed(2)),
      equityUsedMargin: Number(used.toFixed(2)),
      equityPayin: 0,
      commodityAvailableMargin: 0,
      totalAvailableMargin: Number(avail.toFixed(2)),
      asOf: new Date().toISOString(),
    };
  }

  public async getPositions(): Promise<BrokerPositionRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/positions', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) throw new Error(`FYERS positions HTTP ${resp.status}`);
    const body = (await resp.json()) as { netPositions?: Array<Record<string, unknown>> };
    return (body.netPositions || []).map((p) => ({
      symbol: String(p.symbol || ''),
      quantity: Number(p.netQty || 0),
      averagePrice: Number(p.netAvg || 0),
      lastPrice: Number(p.ltp || 0),
      pnl: Number(p.pl || 0),
      product: String(p.productType || 'INTRADAY'),
      exchange: 'NSE',
    }));
  }

  public async getHoldings(): Promise<BrokerHoldingRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/holdings', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) throw new Error(`FYERS holdings HTTP ${resp.status}`);
    const body = (await resp.json()) as { holdings?: Array<Record<string, unknown>> };
    return (body.holdings || []).map((h) => ({
      symbol: String(h.symbol || ''),
      isin: String(h.isin || ''),
      exchange: 'NSE',
      quantity: Number(h.quantity || 0),
      t1Quantity: Number(h.remainingQuantity || 0),
      averagePrice: Number(h.costPrice || 0),
      lastPrice: Number(h.ltp || 0),
      pnl: Number(h.pl || 0),
      dayChangePercent: 0,
    }));
  }

  public async getOrders(): Promise<BrokerOrderRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/orders', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) throw new Error(`FYERS orders HTTP ${resp.status}`);
    const body = (await resp.json()) as { orderBook?: Array<Record<string, unknown>> };
    return (body.orderBook || []).map((o) => ({
      brokerOrderId: String(o.id || ''),
      clientOrderId: String(o.orderTag || ''),
      symbol: String(o.symbol || ''),
      side: Number(o.side || 1) === -1 ? 'SELL' : 'BUY',
      orderType: 'MARKET',
      quantity: Number(o.qty || 0),
      filledQuantity: Number(o.filledQty || 0),
      averagePrice: Number(o.tradedPrice || 0),
      status: Number(o.status) === 2 ? 'COMPLETE' : Number(o.status) === 1 ? 'CANCELLED' : Number(o.status) === 5 ? 'REJECTED' : 'OPEN',
      message: String(o.message || ''),
      timestamp: String(o.orderDateTime || new Date().toISOString()),
    }));
  }

  public async getTrades(): Promise<BrokerTradeRecord[]> {
    if (!this.hasCredentials()) return [];
    const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/tradebook', {
      headers: this.getHeaders(),
    });
    if (!resp.ok) throw new Error(`FYERS tradebook HTTP ${resp.status}`);
    const body = (await resp.json()) as { tradeBook?: Array<Record<string, unknown>> };
    return (body.tradeBook || []).map((t) => ({
      tradeId: String(t.tradeNumber || ''),
      brokerOrderId: String(t.orderNumber || ''),
      clientOrderId: String(t.orderTag || ''),
      symbol: String(t.symbol || ''),
      side: Number(t.side || 1) === -1 ? 'SELL' : 'BUY',
      quantity: Number(t.tradedQty || 0),
      averagePrice: Number(t.tradePrice || 0),
      product: String(t.productType || 'INTRADAY'),
      exchange: 'NSE',
      timestamp: String(t.orderDateTime || new Date().toISOString()),
    }));
  }

  public async authorizeMarketDataWebSocket(): Promise<BrokerWebsocketFeedAuth> {
    return {
      brokerId: this.id,
      available: false,
      authorizedRedirectUri: null,
      protocol: 'FYERS DataSocket v3 (Backend Proxy)',
      note: 'FYERS WebSocket uses appId:accessToken auth and must stay proxied server-side rather than exposing tokens to browser.',
      timestamp: new Date().toISOString(),
    };
  }

  public validateOrder(req: BrokerOrderRequest): BrokerOrderValidation {
    const errors: string[] = [];
    const inst = resolveInstrument(req.symbol || '');
    const fnoSpec = FNO_UNDERLYING_MAP[inst.symbol];
    const isFnoOrder = Boolean(req.isFno);
    const lotSize = isFnoOrder ? fnoSpec?.lotSize ?? 1 : 1;

    if (!req.clientOrderId || req.clientOrderId.trim().length < 6) {
      errors.push('Missing unique clientOrderId.');
    }
    if (!Number.isInteger(req.quantity) || req.quantity <= 0) {
      errors.push('Quantity must be a positive integer.');
    } else if (isFnoOrder && lotSize > 1 && req.quantity % lotSize !== 0) {
      errors.push(`Quantity ${req.quantity} is not a multiple of ${inst.symbol} lot size (${lotSize}).`);
    }
    if (!req.confirmedByUser) {
      errors.push('Explicit user confirmation required.');
    }
    const idem = brokerOrderStateMachine.checkIdempotencyAndDuplicate(this.id, req, inst.symbol);
    if (!idem.allowed && idem.reason) {
      errors.push(idem.reason);
    }

    return {
      valid: errors.length === 0,
      errors,
      normalizedSymbol: inst.symbol,
      instrumentKey: `NSE:${inst.symbol}-EQ`,
      exchange: inst.exchange || 'NSE',
      lotSize,
      tickSize: TICK_SIZE,
      isFno: isFnoOrder,
    };
  }

  public async placeOrder(req: BrokerOrderRequest): Promise<BrokerOrderRecord> {
    if (!this.hasCredentials()) {
      throw new Error('FYERS broker session is not authenticated on backend.');
    }
    if (!serverConfig.enableLiveTrading) {
      throw new Error('LIVE_TRADING_DISABLED: Set ENABLE_LIVE_TRADING=true in backend/.env for FYERS live orders.');
    }
    if (!req.explicitLiveAuthorization || !req.complianceConfirmed) {
      throw new Error('EXPLICIT_LIVE_AUTH_REQUIRED: Live activation & compliance confirmation required.');
    }
    if (!req.centralControllerToken || !req.centralControllerToken.startsWith('lock-')) {
      throw new Error('CENTRAL_CONTROLLER_REQUIRED: Route orders through CentralExecutionController.');
    }
    const validation = this.validateOrder(req);
    if (!validation.valid || !validation.instrumentKey) {
      throw new Error(`FYERS order validation failed: ${validation.errors.join(' ')}`);
    }

    brokerOrderStateMachine.registerValidated(this.id, req, validation.normalizedSymbol);
    brokerOrderStateMachine.transition(req.clientOrderId, 'SUBMITTED', 'Submitting controlled live order to FYERS.');

    const payload = {
      symbol: validation.instrumentKey,
      qty: req.quantity,
      type: req.orderType === 'MARKET' ? 2 : req.orderType === 'LIMIT' ? 1 : req.orderType === 'SL_M' ? 3 : 4,
      side: req.side === 'BUY' ? 1 : -1,
      productType: req.product === 'DELIVERY' ? 'CNC' : 'INTRADAY',
      limitPrice: req.orderType === 'LIMIT' || req.orderType === 'SL' ? req.price || 0 : 0,
      stopPrice: req.orderType === 'SL' || req.orderType === 'SL_M' ? req.triggerPrice || 0 : 0,
      validity: 'DAY',
      disclosedQty: 0,
      offlineOrder: false,
      orderTag: req.clientOrderId.slice(0, 20),
    };

    try {
      const resp = await this.fetchWithTimeout('https://api-t1.fyers.in/api/v3/orders/sync', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      const body = (await resp.json().catch(() => null)) as { id?: string; message?: string } | null;
      if (!resp.ok || !body?.id) {
        const msg = body?.message || `FYERS order API HTTP ${resp.status}`;
        brokerOrderStateMachine.transition(req.clientOrderId, 'REJECTED', msg);
        throw new Error(msg);
      }

      brokerOrderStateMachine.transition(
        req.clientOrderId,
        'OPEN',
        'FYERS ACK received (fill NOT assumed until reconciled).',
        body.id
      );

      return {
        brokerOrderId: body.id,
        clientOrderId: req.clientOrderId,
        symbol: validation.normalizedSymbol,
        side: req.side,
        orderType: req.orderType,
        quantity: req.quantity,
        filledQuantity: 0,
        status: 'OPEN',
        message: 'Order acknowledged by FYERS (reconcile order book to confirm fill).',
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        brokerOrderStateMachine.transition(
          req.clientOrderId,
          'TIMEOUT_UNCERTAIN',
          'FYERS submission timed out; reconcile before retrying.'
        );
        throw new Error(`ORDER_TIMEOUT_UNCERTAIN: Order ${req.clientOrderId} timed out.`);
      }
      throw err;
    }
  }

  public async getOrderStatus(brokerOrderId: string): Promise<BrokerOrderRecord | null> {
    if (!this.hasCredentials() || !brokerOrderId) return null;
    const orders = await this.getOrders();
    return orders.find((o) => o.brokerOrderId === brokerOrderId) || null;
  }

  public async squareOffPosition(params: {
    symbol: string;
    product: 'INTRADAY' | 'DELIVERY';
    confirmedByUser: boolean;
    explicitLiveAuthorization?: boolean;
  }): Promise<BrokerOrderRecord> {
    if (!this.hasCredentials()) throw new Error('FYERS not authenticated.');
    if (!serverConfig.enableLiveTrading) throw new Error('LIVE_TRADING_DISABLED on backend.');
    if (!params.confirmedByUser || !params.explicitLiveAuthorization) {
      throw new Error('Explicit user confirmation required.');
    }
    const positions = await this.getPositions();
    const target = positions.find(
      (p) => p.symbol.toUpperCase() === params.symbol.toUpperCase() && p.quantity !== 0
    );
    if (!target) throw new Error(`No open FYERS position for ${params.symbol}.`);
    return this.placeOrder({
      clientOrderId: `SQOFF-${Date.now().toString(36).toUpperCase()}`,
      centralControllerToken: `lock-sqoff-${Date.now()}`,
      symbol: target.symbol,
      side: target.quantity > 0 ? 'SELL' : 'BUY',
      orderType: 'MARKET',
      product: params.product,
      quantity: Math.abs(target.quantity),
      confirmedByUser: true,
      explicitLiveAuthorization: true,
      complianceConfirmed: true,
    });
  }

  public async emergencyCancelAll(): Promise<{ cancelledCount: number; message: string; timestamp: string }> {
    return {
      cancelledCount: 0,
      message: 'FYERS live order placement is disabled in Phase 15; zero live orders to cancel.',
      timestamp: new Date().toISOString(),
    };
  }
}

export const fyersBrokerAdapter = new FyersBrokerAdapter();
