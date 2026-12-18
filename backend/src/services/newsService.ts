import { serverConfig } from '../config/env';
import { NSE_EQUITY_UNIVERSE } from '../config/instruments';

export type NewsCategory =
  | 'STOCKS'
  | 'POLICIES'
  | 'RBI'
  | 'COMING_UP'
  | 'CORPORATE_RESULTS'
  | 'ECONOMIC_EVENTS'
  | 'GLOBAL_MARKETS';

export interface NewsArticle {
  id: string;
  headline: string;
  source: string;
  publishedAt: string;
  category: NewsCategory;
  relevantSymbols: string[];
  relevantSector: string | null;
  url: string;
}

export interface NewsFeedResponse {
  available: boolean;
  lastUpdated: string;
  sourcesChecked: number;
  sourcesSucceeded: number;
  errors: string[];
  articles: NewsArticle[];
}

interface RssSourceDef {
  id: string;
  name: string;
  url: string;
  defaultCategory: NewsCategory;
}

const VERIFIED_RSS_SOURCES: RssSourceDef[] = [
  {
    id: 'rbi-press',
    name: 'Reserve Bank of India (Press Releases)',
    url: 'https://rbi.org.in/pressreleases_rss.xml',
    defaultCategory: 'RBI',
  },
  {
    id: 'rbi-notif',
    name: 'Reserve Bank of India (Notifications)',
    url: 'https://rbi.org.in/notifications_rss.xml',
    defaultCategory: 'RBI',
  },
  {
    id: 'et-markets',
    name: 'The Economic Times',
    url: 'https://economictimes.indiatimes.com/rssfeedsdefault.cms',
    defaultCategory: 'STOCKS',
  },
  {
    id: 'mint-markets',
    name: 'Livemint Markets',
    url: 'https://www.livemint.com/rss/markets',
    defaultCategory: 'STOCKS',
  },
  {
    id: 'mint-companies',
    name: 'Livemint Companies',
    url: 'https://www.livemint.com/rss/companies',
    defaultCategory: 'CORPORATE_RESULTS',
  },
  {
    id: 'mint-news',
    name: 'Livemint News',
    url: 'https://www.livemint.com/rss/news',
    defaultCategory: 'POLICIES',
  },
];

const SECTOR_KEYWORDS: Array<{ sector: string; keywords: string[] }> = [
  { sector: 'NIFTY BANK', keywords: ['bank', 'nbfc', 'rbi', 'repo', 'credit growth', 'hdfc', 'icici', 'sbi', 'axis'] },
  { sector: 'NIFTY IT', keywords: ['it sector', 'software', 'tcs', 'infosys', 'wipro', 'hcltech', 'tech mahindra', 'ai deal'] },
  { sector: 'NIFTY AUTO', keywords: ['auto', 'ev ', 'maruti', 'tata motors', 'mahindra', 'bajaj auto', 'two-wheeler'] },
  { sector: 'NIFTY PHARMA', keywords: ['pharma', 'usfda', 'drug', 'cipla', 'sun pharma', 'dr reddy', 'biosimilar'] },
  { sector: 'NIFTY ENERGY', keywords: ['crude', 'oil', 'ongc', 'reliance', 'power', 'ntpc', 'renewable', 'gas'] },
  { sector: 'NIFTY METAL', keywords: ['steel', 'metal', 'copper', 'aluminium', 'tata steel', 'hindalco', 'jsw', 'vedanta'] },
  { sector: 'NIFTY FMCG', keywords: ['fmcg', 'consumer', 'itc', 'hul', 'nestle', 'britannia', 'rural demand'] },
  { sector: 'NIFTY REALTY', keywords: ['realty', 'real estate', 'dlf', 'housing', 'property', 'godrej properties'] },
  { sector: 'NIFTY INFRA', keywords: ['infra', 'l&t', 'cement', 'defence', 'railway', 'ports', 'telecom', 'airtel'] },
];

const STOCK_MATCHERS = NSE_EQUITY_UNIVERSE.map((eq) => ({
  symbol: eq.symbol,
  nameUpper: eq.displayName.toUpperCase(),
  shortName: eq.displayName.split(' ')[0].toUpperCase(),
}));

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\s\S]*?)<\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function classifyArticle(headline: string, defaultCategory: NewsCategory): NewsCategory {
  const h = headline.toLowerCase();
  if (defaultCategory === 'RBI' || /(rbi|reserve bank|mpc|repo rate|vrr|t-bill|sgb|monetary policy|crr|slr)/.test(h)) {
    return 'RBI';
  }
  if (/(q1|q2|q3|q4|quarterly result|earnings|net profit|revenue rises|revenue falls|ebitda|dividend|buyback|board meet|agm|results)/.test(h)) {
    return 'CORPORATE_RESULTS';
  }
  if (/(upcoming|ipo opens|ipo|next week|to consider|scheduled|ahead of|coming up|to announce|calendar|listing)/.test(h)) {
    return 'COMING_UP';
  }
  if (/(us fed|fomc|wall street|nasdaq|dow jones|s&p 500|nikkei|hang seng|china|europe|brent crude|dollar index|us treasury|tariff|global)/.test(h)) {
    return 'GLOBAL_MARKETS';
  }
  if (/(gdp|cpi|wpi|inflation|iip|pmi|trade deficit|gst collection|fiscal|exports|imports|unemployment|macro)/.test(h)) {
    return 'ECONOMIC_EVENTS';
  }
  if (/(sebi|finance ministry|budget|government|policy|cabinet|tax|customs duty|pli scheme|regulation|circular|amendment)/.test(h)) {
    return 'POLICIES';
  }
  return defaultCategory;
}

function tagSymbolsAndSector(headline: string): { symbols: string[]; sector: string | null } {
  const upper = headline.toUpperCase();
  const lower = headline.toLowerCase();
  const symbols: string[] = [];

  if (/NIFTY/.test(upper)) symbols.push('NIFTY 50');
  if (/BANK\s*NIFTY/.test(upper)) symbols.push('BANK NIFTY');
  if (/SENSEX/.test(upper)) symbols.push('SENSEX');

  for (const m of STOCK_MATCHERS) {
    if (symbols.length >= 3) break;
    const symRe = new RegExp(`\b${m.symbol.replace(/[.*+?^${}()|[\]\]/g, '\$&')}\b`);
    if (symRe.test(upper) || (m.nameUpper.length >= 5 && upper.includes(m.nameUpper))) {
      symbols.push(m.symbol);
    }
  }

  let sector: string | null = null;
  for (const sk of SECTOR_KEYWORDS) {
    if (sk.keywords.some((kw) => lower.includes(kw))) {
      sector = sk.sector;
      break;
    }
  }

  return { symbols: Array.from(new Set(symbols)), sector };
}

function parseRssXml(xml: string, source: RssSourceDef): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];

  for (let i = 0; i < Math.min(itemMatches.length, 20); i += 1) {
    const block = itemMatches[i];
    const headline = extractTag(block, 'title');
    const url = extractTag(block, 'link');
    const pubRaw = extractTag(block, 'pubDate') || extractTag(block, 'dc:date');

    if (!headline || !url || !/^https?:\/\//i.test(url)) continue;

    const parsedDate = Date.parse(pubRaw);
    const publishedAt = Number.isNaN(parsedDate)
      ? new Date().toISOString()
      : new Date(parsedDate).toISOString();

    const category = classifyArticle(headline, source.defaultCategory);
    const { symbols, sector } = tagSymbolsAndSector(headline);

    items.push({
      id: `${source.id}-${i}-${Math.abs(headline.length * 31 + url.length)}`,
      headline,
      source: source.name,
      publishedAt,
      category,
      relevantSymbols: symbols,
      relevantSector: sector,
      url,
    });
  }

  return items;
}

export async function fetchVerifiedMarketNews(): Promise<NewsFeedResponse> {
  const nowIso = new Date().toISOString();
  if (!serverConfig.enableNewsFeeds) {
    return {
      available: false,
      lastUpdated: nowIso,
      sourcesChecked: 0,
      sourcesSucceeded: 0,
      errors: ['News feeds are disabled in backend/.env (ENABLE_NEWS_FEEDS=false).'],
      articles: [],
    };
  }

  const errors: string[] = [];
  let succeeded = 0;
  const allArticles: NewsArticle[] = [];

  await Promise.all(
    VERIFIED_RSS_SOURCES.map(async (src) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(src.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; IndiaMarketWorkstation/0.9)',
            Accept: 'application/rss+xml, application/xml, text/xml, */*',
          },
          signal: controller.signal,
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const xml = await resp.text();
        const parsed = parseRssXml(xml, src);
        if (parsed.length > 0) {
          succeeded += 1;
          allArticles.push(...parsed);
        }
      } catch (err) {
        errors.push(`${src.name}: ${err instanceof Error ? err.message : 'Fetch failed'}`);
      } finally {
        clearTimeout(timer);
      }
    })
  );

  // Deduplicate by normalized headline & sort newest first
  const deduped = new Map<string, NewsArticle>();
  for (const art of allArticles) {
    const key = art.headline.toLowerCase().slice(0, 72);
    if (!deduped.has(key)) {
      deduped.set(key, art);
    }
  }

  const articles = Array.from(deduped.values())
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 80);

  return {
    available: articles.length > 0,
    lastUpdated: nowIso,
    sourcesChecked: VERIFIED_RSS_SOURCES.length,
    sourcesSucceeded: succeeded,
    errors,
    articles,
  };
}
