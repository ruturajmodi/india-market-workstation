import { Router, Request, Response, NextFunction } from 'express';
import {
  dispatchServerNotification,
  getNotificationChannelsStatus,
} from '../services/notificationService';

export const notifyRouter = Router();

notifyRouter.get('/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    data: getNotificationChannelsStatus(),
    timestamp: new Date().toISOString(),
  });
});

notifyRouter.post('/send', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body as {
      channel?: 'telegram' | 'webhook';
      title?: string;
      message?: string;
      symbol?: string;
      severity?: 'info' | 'warning' | 'critical';
    };

    if (!body || (body.channel !== 'telegram' && body.channel !== 'webhook')) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_CHANNEL',
        message: 'Channel must be "telegram" or "webhook".',
      });
      return;
    }

    const result = await dispatchServerNotification({
      channel: body.channel,
      title: body.title || 'Market Workstation Alert',
      message: body.message || 'Alert triggered.',
      symbol: body.symbol,
      severity: body.severity,
    });

    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
});
