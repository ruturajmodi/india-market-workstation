import { Router, Request, Response, NextFunction } from 'express';
import { cacheService } from '../services/cacheService';
import { providerRegistry } from '../services/providers/ProviderRegistry';

export const marketRouter = Router();

marketRouter.get('/providers', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    providers: providerRegistry.listHealth(),
    timestamp: new Date().toISOString(),
  });
});

marketRouter.get('/quote/:symbol', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol).toUpperCase().trim();
    const providerId = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const provider = providerRegistry.getProvider(providerId);

    const cacheKey = `quote:${provider.id}:${symbol}`;
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({
        ok: true,
        cached: true,
        cachedAt: cached.cachedAt,
        data: cached.data,
      });
      return;
    }

    const quote = await provider.getQuote(symbol);
    cacheService.set(cacheKey, quote);
    res.json({
      ok: true,
      cached: false,
      data: quote,
    });
  } catch (error) {
    next(error);
  }
});

marketRouter.get('/candles/:symbol', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol).toUpperCase().trim();
    const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : '5m';
    const providerId = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const provider = providerRegistry.getProvider(providerId);

    const cacheKey = `candles:${provider.id}:${symbol}:${timeframe}`;
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({
        ok: true,
        cached: true,
        cachedAt: cached.cachedAt,
        data: cached.data,
      });
      return;
    }

    const result = await provider.getCandles(symbol, timeframe);
    cacheService.set(cacheKey, result);
    res.json({
      ok: true,
      cached: false,
      data: result,
    });
  } catch (error) {
    next(error);
  }
});
