import { APP_CONFIG, normalizeEndpointUrl, resolveEffectiveApiUrl } from '../config/appConfig';
import { NSE_STOCKS } from '../config/nseUniverse';
import { NewsArticle, NewsFeedResponse } from '../types/newsAlerts';

const SECTOR_KEYWORDS: Array<{ sector: string; keywords: string[] }> = [
  { sector: 'NIFTY BANK', keywords: ['bank', 'nbfc', 'rbi', 'repo', 'hdfc', 'icici', 'sbi', 'axis'] },
  { sector: 'NIFTY IT', keywords: ['it sector', 'software', 'tcs', 'infosys', 'wipro', 'hcltech'] },
  { sector: 'NIFTY AUTO', keywords: ['auto', 'maruti', 'tata motors', 'mahindra', 'bajaj auto'] },
  { sector: 'NIFTY PHARMA', keywords: ['pharma', 'usfda', 'cipla', 'sun pharma', 'dr reddy', 'drug'] },
  { sector: 'NIFTY ENERGY', keywords: ['crude', 'oil', 'ongc', 'reliance', 'power', 'ntpc'] },
  { sector: 'NIFTY METAL', keywords: ['steel', 'metal', 'copper', 'tata steel', 'hindalco', 'jsw'] },
  { sector: 'NIFTY FMCG', keywords: ['fmcg', 'itc', 'hul', 'nestle', 'consumer'] },
  { sector: 'NIFTY REALTY', keywords: ['realty', 'real estate', 'dlf', 'housing'] },
  { sector: 'NIFTY INFRA', keywords: ['infra', 'l&t', 'cement', 'defence', 'railway', 'telecom'] },
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function enrichArticleTags(article: NewsArticle): NewsArticle {
  if (article.relevantSymbols.length > 0 && article.relevantSector) return article;

  const upper = article.headline.toUpperCase();
  const lower = article.headline.toLowerCase();
  const symbols = new Set<string>(article.relevantSymbols);

  if (/\bNIFTY\b/.test(upper)) symbols.add('NIFTY 50');
  if (/\bBANK\s*NIFTY\b/.test(upper)) symbols.add('BANK NIFTY');
  if (/\bSENSEX\b/.test(upper)) symbols.add('SENSEX');

  for (const s of NSE_STOCKS) {
    if (symbols.size >= 3) break;
    const esc = escapeRegExp(s.symbol);
    if (new RegExp(`\\b${esc}\\b`).test(upper) || (s.name.length >= 5 && upper.includes(s.name.toUpperCase()))) {
      symbols.add(s.symbol);
    }
  }

  let sector = article.relevantSector;
  if (!sector) {
    for (const sk of SECTOR_KEYWORDS) {
      if (sk.keywords.some((kw) => lower.includes(kw))) {
        sector = sk.sector;
        break;
      }
    }
  }

  return {
    ...article,
    relevantSymbols: Array.from(symbols),
    relevantSector: sector,
  };
}

class NewsService {
  private cachedFeed: { data: NewsFeedResponse; expiresAt: number } | null = null;

  public clearCache(): void {
    this.cachedFeed = null;
  }

  private async fetchFromEndpoint(url: string, providerLabel: string): Promise<NewsFeedResponse> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const body = await resp.json().catch(() => null);
      if (!resp.ok || !body?.data) {
        throw new Error(body?.message || `HTTP ${resp.status}`);
      }
      const raw = body.data as Omit<NewsFeedResponse, 'provider'>;
      return {
        ...raw,
        provider: providerLabel,
        articles: (raw.articles || []).map(enrichArticleTags),
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  /**
   * Fetches genuine RSS headlines from configured Cloudflare Worker or Node.js Backend.
   * Strictly NEVER fabricates headlines when endpoints are unreachable or offline.
   */
  public async fetchVerifiedNews(options: {
    apiBaseUrl: string;
    workerBaseUrl: string;
    forceRefresh?: boolean;
  }): Promise<NewsFeedResponse> {
    const nowIso = new Date().toISOString();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        available: false,
        provider: 'offline',
        lastUpdated: nowIso,
        sourcesChecked: 0,
        sourcesSucceeded: 0,
        errors: ['Browser is offline. Live market news cannot be fetched without network access.'],
        articles: [],
      };
    }

    if (!options.forceRefresh && this.cachedFeed && this.cachedFeed.expiresAt > Date.now()) {
      return this.cachedFeed.data;
    }

    const q = options.forceRefresh ? '?refresh=true' : '';
    const errors: string[] = [];

    const workerUrl = normalizeEndpointUrl(options.workerBaseUrl);
    if (workerUrl) {
      try {
        const res = await this.fetchFromEndpoint(`${workerUrl}/news${q}`, 'Cloudflare Worker RSS');
        this.cachedFeed = { data: res, expiresAt: Date.now() + 180000 };
        return res;
      } catch (err) {
        errors.push(`Worker: ${err instanceof Error ? err.message : 'Unreachable'}`);
      }
    }

    const apiUrl = resolveEffectiveApiUrl(options.apiBaseUrl, '');
    if (apiUrl && apiUrl !== workerUrl) {
      try {
        const res = await this.fetchFromEndpoint(`${apiUrl}/api/news${q}`, 'Backend RSS Proxy');
        this.cachedFeed = { data: res, expiresAt: Date.now() + 180000 };
        return res;
      } catch (err) {
        errors.push(`Backend: ${err instanceof Error ? err.message : 'Unreachable'}`);
      }
    }

    return {
      available: false,
      provider: 'unavailable',
      lastUpdated: nowIso,
      sourcesChecked: 0,
      sourcesSucceeded: 0,
      errors:
        errors.length > 0
          ? errors
          : ['Neither Backend API nor Cloudflare Worker is reachable. No synthetic news generated.'],
      articles: [],
    };
  }
}

export const newsService = new NewsService();
