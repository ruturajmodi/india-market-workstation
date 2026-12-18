import { Router, Request, Response, NextFunction } from 'express';
import { cacheService } from '../services/cacheService';
import { fetchVerifiedMarketNews, NewsFeedResponse } from '../services/newsService';

export const newsRouter = Router();

newsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const categoryFilter = typeof req.query.category === 'string' ? req.query.category.toUpperCase().trim() : '';
    const symbolFilter = typeof req.query.symbol === 'string' ? req.query.symbol.toUpperCase().trim() : '';

    const cacheKey = 'verified-market-news';
    let feed: NewsFeedResponse | undefined;
    let cached = false;

    if (!forceRefresh) {
      const hit = cacheService.get<NewsFeedResponse>(cacheKey);
      if (hit) {
        feed = hit.data;
        cached = true;
      }
    }

    if (!feed) {
      feed = await fetchVerifiedMarketNews();
      cacheService.set(cacheKey, feed, 300); // 5 min TTL
    }

    let articles = feed.articles;
    if (categoryFilter && categoryFilter !== 'ALL') {
      articles = articles.filter((a) => a.category === categoryFilter);
    }
    if (symbolFilter) {
      articles = articles.filter(
        (a) =>
          a.relevantSymbols.includes(symbolFilter) ||
          a.headline.toUpperCase().includes(symbolFilter)
      );
    }

    res.json({
      ok: true,
      cached,
      data: {
        ...feed,
        articles,
      },
    });
  } catch (error) {
    next(error);
  }
});
