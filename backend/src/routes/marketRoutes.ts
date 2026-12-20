import { Router, Request, Response, NextFunction } from 'express';
import { cacheService } from '../services/cacheService';
import { buildHeatmapSnapshot } from '../services/heatmapService';
import { buildMarketOverview, fetchOfficialNseFiiDii } from '../services/marketOverviewService';
import { providerRegistry } from '../services/providers/ProviderRegistry';
import { getAllFnoUnderlyings } from '../services/fnoMasterService';
import { fetchOptionChainFromBroker } from '../services/optionsService';
import { buildScannerDataset } from '../services/scannerService';

export const marketRouter = Router();

marketRouter.get('/providers', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    providers: providerRegistry.listHealth(),
    timestamp: new Date().toISOString(),
  });
});

marketRouter.get('/quotes', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawSymbols = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const symbols = rawSymbols
      .split(',')
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean)
      .slice(0, 30);

    if (symbols.length === 0) {
      res.status(400).json({ ok: false, error: 'INVALID_REQUEST', message: 'Provide symbols query parameter.' });
      return;
    }

    const providerId = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const isLiveStream = req.query.live === '1' || req.query.live === 'true';
    const provider = providerRegistry.getProvider(providerId);
    const cacheKey = `quotes:${provider.id}:${symbols.join(',')}`;
    const cached = isLiveStream ? null : cacheService.get(cacheKey);

    if (cached) {
      res.json({ ok: true, cached: true, cachedAt: cached.cachedAt, data: cached.data });
      return;
    }

    const quotes = await provider.getBatchQuotes(symbols);
    cacheService.set(cacheKey, quotes, isLiveStream ? 1 : undefined);
    if (isLiveStream) {
      res.setHeader('Cache-Control', 'no-store');
    }
    res.json({ ok: true, cached: false, data: quotes });
  } catch (error) {
    next(error);
  }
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

marketRouter.get('/overview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const providerId = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const provider = providerRegistry.getProvider(providerId);
    const cacheKey = `overview:${provider.id}`;
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({ ok: true, cached: true, cachedAt: cached.cachedAt, data: cached.data });
      return;
    }

    const overview = await buildMarketOverview(provider);
    cacheService.set(cacheKey, overview, 30);
    res.json({ ok: true, cached: false, data: overview });
  } catch (error) {
    next(error);
  }
});

marketRouter.get('/heatmap', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const providerId = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const provider = providerRegistry.getProvider(providerId);
    const cacheKey = `heatmap:${provider.id}`;
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({ ok: true, cached: true, cachedAt: cached.cachedAt, data: cached.data });
      return;
    }

    const heatmap = await buildHeatmapSnapshot(provider);
    cacheService.set(cacheKey, heatmap, 25);
    res.json({ ok: true, cached: false, data: heatmap });
  } catch (error) {
    next(error);
  }
});

marketRouter.get('/scanner', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : '5m';
    const providerId = typeof req.query.provider === 'string' ? req.query.provider : undefined;
    const rawSymbols = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const symbols = rawSymbols
      .split(',')
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean)
      .slice(0, 35);

    const provider = providerRegistry.getProvider(providerId);
    const cacheKey = `scanner:${provider.id}:${timeframe}:${symbols.join(',') || 'default'}`;
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({ ok: true, cached: true, cachedAt: cached.cachedAt, data: cached.data });
      return;
    }

    const dataset = await buildScannerDataset(provider, timeframe, symbols.length > 0 ? symbols : undefined);
    cacheService.set(cacheKey, dataset, 30);
    res.json({ ok: true, cached: false, data: dataset });
  } catch (error) {
    next(error);
  }
});

marketRouter.get('/fii-dii', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const cacheKey = 'fii-dii:nse';
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({ ok: true, cached: true, cachedAt: cached.cachedAt, data: cached.data });
      return;
    }

    const data = await fetchOfficialNseFiiDii();
    cacheService.set(cacheKey, data, 300);
    res.json({ ok: true, cached: false, data });
  } catch (error) {
    next(error);
  }
});

marketRouter.get('/option-chain/:symbol', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const symbol = decodeURIComponent(req.params.symbol).toUpperCase().trim();
    const expiry = typeof req.query.expiry === 'string' ? req.query.expiry.trim() : undefined;
    const cacheKey = `option-chain:${symbol}:${expiry || 'nearest'}`;
    const cached = cacheService.get(cacheKey);
    if (cached) {
      res.json({ ok: true, cached: true, cachedAt: cached.cachedAt, data: cached.data });
      return;
    }

    const chain = await fetchOptionChainFromBroker(symbol, expiry);
    cacheService.set(cacheKey, chain, 15);
    res.json({ ok: true, cached: false, data: chain });
  } catch (error) {
    next(error);
  }
});

marketRouter.get('/fno-underlyings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const force = req.query.refresh === 'true';
    const data = await getAllFnoUnderlyings(force);
    res.json({ ok: true, data });
  } catch (error) {
    next(error);
  }
});
