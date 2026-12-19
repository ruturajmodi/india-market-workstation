import { Router, Request, Response } from 'express';
import { cacheService } from '../services/cacheService';
import { getNotificationChannelsStatus } from '../services/notificationService';
import { providerRegistry } from '../services/providers/ProviderRegistry';
import { serverConfig } from '../config/env';

export const healthRouter = Router();

healthRouter.get('/', (_req: Request, res: Response) => {
  const cacheStats = cacheService.stats();
  const providers = providerRegistry.listHealth().map((p) => ({
    ...p,
    dataDelaySeconds: p.freshnessCapability === 'LIVE' ? 0 : 900,
    requestStatus: p.configured ? (p.lastError ? 'DEGRADED' : 'OK') : 'IDLE',
  }));

  res.json({
    ok: true,
    service: 'india-market-workstation-backend',
    version: '1.1.0',
    phase: 10,
    environment: serverConfig.nodeEnv,
    serverTimeUtc: new Date().toISOString(),
    defaultProvider: serverConfig.defaultProvider,
    liveTradingEnabled: serverConfig.enableLiveTrading,
    newsFeedsEnabled: serverConfig.enableNewsFeeds,
    notifications: getNotificationChannelsStatus(),
    cache: cacheStats,
    providers,
  });
});
