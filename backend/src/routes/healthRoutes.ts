import { Router, Request, Response } from 'express';
import { cacheService } from '../services/cacheService';
import { providerRegistry } from '../services/providers/ProviderRegistry';
import { serverConfig } from '../config/env';

export const healthRouter = Router();

healthRouter.get('/', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'india-market-workstation-backend',
    version: '0.8.0',
    phase: 7,
    environment: serverConfig.nodeEnv,
    serverTimeUtc: new Date().toISOString(),
    defaultProvider: serverConfig.defaultProvider,
    liveTradingEnabled: serverConfig.enableLiveTrading,
    cache: cacheService.stats(),
    providers: providerRegistry.listHealth(),
  });
});
