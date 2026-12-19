import { Router, Request, Response, NextFunction } from 'express';
import { serverConfig } from '../config/env';
import { BrokerOrderRequest } from '../services/broker/BrokerInterface';
import { brokerOrderStateMachine } from '../services/broker/BrokerOrderStateMachine';
import { brokerRegistry } from '../services/broker/BrokerRegistry';

export const brokerRouter = Router();

function pickBroker(req: Request) {
  const q = typeof req.query.broker === 'string' ? req.query.broker : undefined;
  return brokerRegistry.getAdapter(q);
}

brokerRouter.get('/list', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    data: {
      defaultBrokerId: serverConfig.defaultBrokerId,
      liveExecutionLockedPhase15: false,
      liveTradingFlagEnabled: serverConfig.enableLiveTrading,
      brokers: brokerRegistry.listAdapters(),
    },
  });
});

brokerRouter.get('/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const status = await adapter.getStatus();
    res.json({ ok: true, data: status });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/auth/url', (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const authData = adapter.buildOAuthLoginUrl();
    res.json({ ok: true, data: authData });
  } catch (error) {
    next(error);
  }
});

/**
 * Protected OAuth2 Callback Endpoint (Upstox & FYERS).
 * Validates one-time CSRF state token, exchanges auth code strictly server-side,
 * stores access token strictly in server memory, and redirects to frontend with ZERO token in URL.
 */
brokerRouter.get('/auth/callback', async (req: Request, res: Response) => {
  const code = String(req.query.code || req.query.auth_code || '').trim();
  const state = String(req.query.state || '').trim();
  const brokerHint = state.startsWith('fyers_') ? 'fyers' : 'upstox';
  const adapter = brokerRegistry.getAdapter(brokerHint);

  try {
    await adapter.exchangeOAuthCode(code, state);
    const redirectTarget = `${serverConfig.frontendAppUrl}/?brokerAuth=connected&broker=${encodeURIComponent(adapter.id)}`;
    res.redirect(302, redirectTarget);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'OAuth authentication failed';
    const redirectTarget = `${serverConfig.frontendAppUrl}/?brokerAuth=error&broker=${encodeURIComponent(
      adapter.id
    )}&reason=${encodeURIComponent(errMsg.slice(0, 140))}`;
    res.redirect(302, redirectTarget);
  }
});

brokerRouter.post('/auth/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const result = await adapter.logout();
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/profile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const profile = await adapter.getProfile();
    res.json({ ok: true, data: profile });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/funds', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const funds = await adapter.getFunds();
    res.json({ ok: true, data: funds });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/positions', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const positions = await adapter.getPositions();
    res.json({ ok: true, data: positions });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/holdings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const holdings = await adapter.getHoldings();
    res.json({ ok: true, data: holdings });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/orders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const orders = await adapter.getOrders();
    res.json({ ok: true, data: orders });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/trades', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const trades = await adapter.getTrades();
    res.json({ ok: true, data: trades });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/ws-authorize', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const wsAuth = await adapter.authorizeMarketDataWebSocket();
    res.json({ ok: wsAuth.available, data: wsAuth });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/validate-order', (req: Request, res: Response) => {
  const adapter = pickBroker(req);
  const payload = req.body as BrokerOrderRequest;
  const validation = adapter.validateOrder(payload);
  res.json({ ok: validation.valid, data: validation });
});

brokerRouter.get('/order-machine', (req: Request, res: Response) => {
  const adapter = pickBroker(req);
  res.json({
    ok: true,
    data: {
      brokerId: adapter.id,
      uncertainCount: brokerOrderStateMachine.getUncertainEntries(adapter.id).length,
      entries: brokerOrderStateMachine.listEntries(adapter.id),
    },
  });
});

brokerRouter.post('/orders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const payload = req.body as BrokerOrderRequest;
    const record = await adapter.placeOrder(payload);
    res.status(201).json({ ok: true, data: record });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/reconcile', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const [status, profile, funds, orders, trades, positions, holdings] = await Promise.all([
      adapter.getStatus(),
      adapter.getProfile().catch(() => null),
      adapter.getFunds().catch(() => null),
      adapter.getOrders().catch(() => []),
      adapter.getTrades().catch(() => []),
      adapter.getPositions().catch(() => []),
      adapter.getHoldings().catch(() => []),
    ]);

    const machineReconcile = brokerOrderStateMachine.reconcileWithBrokerOrders(adapter.id, orders);

    res.json({
      ok: true,
      data: {
        status,
        profile,
        funds,
        orders,
        trades,
        positions,
        holdings,
        orderMachineReconciled: machineReconcile.reconciledCount,
        uncertainOrderCount: machineReconcile.stillUncertainCount,
        reconciledAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/order-status/:brokerOrderId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const record = await adapter.getOrderStatus(String(req.params.brokerOrderId || ''));
    res.json({ ok: Boolean(record), data: record });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/square-off', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const body = req.body as {
      symbol?: string;
      product?: 'INTRADAY' | 'DELIVERY';
      confirmedByUser?: boolean;
      explicitLiveAuthorization?: boolean;
    };
    const record = await adapter.squareOffPosition({
      symbol: String(body?.symbol || ''),
      product: body?.product === 'DELIVERY' ? 'DELIVERY' : 'INTRADAY',
      confirmedByUser: Boolean(body?.confirmedByUser),
      explicitLiveAuthorization: Boolean(body?.explicitLiveAuthorization),
    });
    res.status(201).json({ ok: true, data: record });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/emergency-cancel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const adapter = pickBroker(req);
    const result = await adapter.emergencyCancelAll();
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
});
