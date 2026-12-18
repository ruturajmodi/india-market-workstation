import { Router, Request, Response, NextFunction } from 'express';
import { BrokerOrderRequest } from '../services/broker/BrokerInterface';
import { upstoxBrokerAdapter } from '../services/broker/UpstoxBrokerAdapter';

export const brokerRouter = Router();

brokerRouter.get('/status', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await upstoxBrokerAdapter.getStatus();
    res.json({ ok: true, data: status });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/validate-order', (req: Request, res: Response) => {
  const payload = req.body as BrokerOrderRequest;
  const validation = upstoxBrokerAdapter.validateOrder(payload);
  res.json({ ok: validation.valid, data: validation });
});

brokerRouter.post('/orders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = req.body as BrokerOrderRequest;
    const record = await upstoxBrokerAdapter.placeOrder(payload);
    res.status(201).json({ ok: true, data: record });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/orders', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const orders = await upstoxBrokerAdapter.getOrders();
    res.json({ ok: true, data: orders });
  } catch (error) {
    next(error);
  }
});

brokerRouter.get('/positions', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const positions = await upstoxBrokerAdapter.getPositions();
    res.json({ ok: true, data: positions });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/reconcile', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [status, orders, positions] = await Promise.all([
      upstoxBrokerAdapter.getStatus(),
      upstoxBrokerAdapter.getOrders(),
      upstoxBrokerAdapter.getPositions(),
    ]);
    res.json({
      ok: true,
      data: {
        status,
        orders,
        positions,
        reconciledAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
});

brokerRouter.post('/emergency-cancel', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await upstoxBrokerAdapter.emergencyCancelAll();
    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
});
