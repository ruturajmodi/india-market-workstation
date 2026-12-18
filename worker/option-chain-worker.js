/**
 * India Market Workstation — All-Stocks NSE/BSE Option Chain Cloudflare Worker
 *
 * Supported Endpoints:
 *   GET /health                                -> Worker status & configured sources
 *   GET /fno-underlyings                       -> Dynamically discovers ALL NSE F&O stocks & indices from Upstox NSE.json.gz
 *   GET /option-chain?symbol=RELIANCE&expiry=  -> Live Option Chain + Greeks for ANY NSE/BSE index or F&O stock
 *   GET /api/market/fno-underlyings            -> Alias matching Node.js backend path
 *   GET /api/market/option-chain/:symbol       -> Alias matching Node.js backend path
 *
 * Required Cloudflare Worker Secret (Settings -> Variables and Secrets):
 *   UPSTOX_ACCESS_TOKEN   (Secret)  — Your official Upstox v2 OAuth Bearer token
 *
 * Optional Environment Variables:
 *   ALLOWED_ORIGIN        (Text)    — Defaults to "*" (or set to your GitHub Pages origin)
 *   ENABLE_NSE_FALLBACK   (Text)    — "true" to allow NSE public delayed fallback (off by default)
 */

const INDEX_SPECS = {
  'NIFTY 50': { symbol: 'NIFTY 50', displayName: 'NIFTY 50', exchange: 'NSE', kind: 'INDEX', sector: 'INDEX', lotSize: 75, strikeStep: 50, weeklyExpiryWeekday: 2, upstoxKey: 'NSE_INDEX|Nifty 50', nseName: 'NIFTY' },
  'BANK NIFTY': { symbol: 'BANK NIFTY', displayName: 'BANK NIFTY', exchange: 'NSE', kind: 'INDEX', sector: 'BANK', lotSize: 30, strikeStep: 100, weeklyExpiryWeekday: null, upstoxKey: 'NSE_INDEX|Nifty Bank', nseName: 'BANKNIFTY' },
  'SENSEX': { symbol: 'SENSEX', displayName: 'BSE SENSEX', exchange: 'BSE', kind: 'INDEX', sector: 'INDEX', lotSize: 20, strikeStep: 100, weeklyExpiryWeekday: 4, upstoxKey: 'BSE_INDEX|SENSEX', nseName: null },
  'FINNIFTY': { symbol: 'FINNIFTY', displayName: 'NIFTY FIN SERVICE', exchange: 'NSE', kind: 'INDEX', sector: 'FIN_SERV', lotSize: 65, strikeStep: 50, weeklyExpiryWeekday: null, upstoxKey: 'NSE_INDEX|Nifty Fin Service', nseName: 'FINNIFTY' },
  'MIDCAP NIFTY': { symbol: 'MIDCAP NIFTY', displayName: 'MIDCAP SELECT', exchange: 'NSE', kind: 'INDEX', sector: 'INDEX', lotSize: 120, strikeStep: 25, weeklyExpiryWeekday: null, upstoxKey: 'NSE_INDEX|NIFTY MID SELECT', nseName: 'MIDCPNIFTY' },
};

const ALIAS_MAP = {
  NIFTY: 'NIFTY 50',
  'NIFTY 50': 'NIFTY 50',
  BANKNIFTY: 'BANK NIFTY',
  'NIFTY BANK': 'BANK NIFTY',
  'BANK NIFTY': 'BANK NIFTY',
  FINNIFTY: 'FINNIFTY',
  'NIFTY FIN SERVICE': 'FINNIFTY',
  MIDCPNIFTY: 'MIDCAP NIFTY',
  'MIDCAP NIFTY': 'MIDCAP NIFTY',
  'NIFTY MID SELECT': 'MIDCAP NIFTY',
  SENSEX: 'SENSEX',
};

let memoryMaster = null;
let memoryMasterFetchedAt = 0;
const MASTER_TTL_MS = 6 * 60 * 60 * 1000;

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Content-Type': 'application/json; charset=utf-8',
  };
}

function jsonResponse(payload, status, env, cacheSeconds = 0) {
  const headers = corsHeaders(env);
  if (cacheSeconds > 0) {
    headers['Cache-Control'] = `public, max-age=${cacheSeconds}`;
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function computeDaysToExpiry(expiryYmd) {
  const expMs = Date.parse(`${expiryYmd}T10:00:00Z`);
  if (Number.isNaN(expMs)) return 1;
  return Math.max(0.25, Number(((expMs - Date.now()) / 86400000).toFixed(2)));
}

function inferStrikeStep(strikes) {
  if (strikes.length < 2) return 10;
  const sorted = Array.from(new Set(strikes)).sort((a, b) => a - b);
  let minDiff = Infinity;
  for (let i = 1; i < sorted.length; i += 1) {
    const d = Number((sorted[i] - sorted[i - 1]).toFixed(2));
    if (d > 0 && d < minDiff) minDiff = d;
  }
  return Number.isFinite(minDiff) ? minDiff : 10;
}

/**
 * Dynamically loads ALL NSE F&O stocks & indices from Upstox official NSE.json.gz master
 * using Cloudflare Workers native DecompressionStream('gzip').
 */
async function loadDynamicFnoMaster(forceRefresh = false) {
  if (!forceRefresh && memoryMaster && Date.now() - memoryMasterFetchedAt < MASTER_TTL_MS) {
    return memoryMaster;
  }

  const map = { ...INDEX_SPECS };
  let source = 'INDEX_FALLBACK';

  try {
    const resp = await fetch('https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz', {
      cf: { cacheTtl: 21600, cacheEverything: true },
    });

    if (resp.ok && resp.body) {
      const ds = new DecompressionStream('gzip');
      const decompressedStream = resp.body.pipeThrough(ds);
      const text = await new Response(decompressedStream).text();
      const rows = JSON.parse(text);

      const grouped = new Map();
      for (const r of rows) {
        if (r.segment !== 'NSE_FO') continue;
        if (r.instrument_type !== 'CE' && r.instrument_type !== 'PE') continue;
        if (!r.underlying_symbol || !r.underlying_key) continue;

        const rawSym = String(r.underlying_symbol).toUpperCase().trim();
        const canonical = ALIAS_MAP[rawSym] || rawSym;
        const kind = r.underlying_type === 'INDEX' || String(r.underlying_key).startsWith('NSE_INDEX|') ? 'INDEX' : 'STOCK';

        const prev = grouped.get(canonical);
        if (!prev) {
          grouped.set(canonical, {
            symbol: canonical,
            displayName: r.name || canonical,
            exchange: 'NSE',
            kind,
            sector: kind === 'INDEX' ? 'INDEX' : 'F&O',
            lotSize: Number(r.lot_size || 1),
            strikes: r.strike_price ? [Number(r.strike_price)] : [],
            upstoxKey: r.underlying_key,
          });
        } else if (r.strike_price && prev.strikes.length < 25) {
          prev.strikes.push(Number(r.strike_price));
        }
      }

      if (grouped.size > 20) {
        source = 'UPSTOX_MASTER';
        for (const [sym, info] of grouped.entries()) {
          const base = map[sym];
          map[sym] = {
            symbol: sym,
            displayName: base?.displayName || info.displayName,
            exchange: base?.exchange || 'NSE',
            kind: info.kind,
            sector: base?.sector || info.sector,
            lotSize: info.lotSize > 0 ? info.lotSize : base?.lotSize || 1,
            strikeStep: inferStrikeStep(info.strikes) || base?.strikeStep || 10,
            weeklyExpiryWeekday: base?.weeklyExpiryWeekday ?? null,
            upstoxKey: info.upstoxKey,
          };
        }
      }
    }
  } catch {
    // Graceful fallback if master fetch fails
  }

  const list = Object.values(map).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'INDEX' ? -1 : 1;
    return a.symbol.localeCompare(b.symbol);
  });

  memoryMaster = { source, lastUpdated: new Date().toISOString(), count: list.length, underlyings: list, map };
  memoryMasterFetchedAt = Date.now();
  return memoryMaster;
}

function normalizeUpstoxLeg(strike, optionType, raw) {
  if (!raw) return null;
  const md = raw.market_data || {};
  const gk = raw.option_greeks || {};
  const ltp = Number(md.ltp ?? 0);
  const closePrice = Number(md.close_price ?? ltp);
  const change = Number((ltp - closePrice).toFixed(2));
  const changePercent = closePrice > 0 ? Number(((change / closePrice) * 100).toFixed(2)) : 0;
  const oi = Number(md.oi ?? 0);
  const prevOi = Number(md.prev_oi ?? oi);
  const numOrNull = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);

  return {
    instrumentKey: String(raw.instrument_key || `${strike}_${optionType}`),
    strike,
    optionType,
    ltp: Number(ltp.toFixed(2)),
    change,
    changePercent,
    volume: Number(md.volume ?? 0),
    oi,
    prevOi,
    changeInOi: oi - prevOi,
    bid: numOrNull(md.bid_price),
    ask: numOrNull(md.ask_price),
    iv: numOrNull(gk.iv),
    prevIv: null,
    delta: numOrNull(gk.delta),
    gamma: numOrNull(gk.gamma),
    theta: numOrNull(gk.theta),
    vega: numOrNull(gk.vega),
  };
}

async function fetchUpstoxOptionChain(spec, requestedExpiry, accessToken) {
  const headers = { Accept: 'application/json', Authorization: `Bearer ${accessToken}` };

  const contractResp = await fetch(
    `https://api.upstox.com/v2/option/contract?instrument_key=${encodeURIComponent(spec.upstoxKey)}`,
    { headers }
  );
  if (!contractResp.ok) {
    throw new Error(`Upstox contract API HTTP ${contractResp.status} (check UPSTOX_ACCESS_TOKEN)`);
  }
  const contractBody = await contractResp.json();
  const expiries = Array.from(new Set((contractBody.data || []).map((c) => c.expiry).filter(Boolean))).sort();
  if (expiries.length === 0) {
    throw new Error(`No active expiries returned by Upstox for ${spec.symbol}`);
  }

  const expiryDate = requestedExpiry && expiries.includes(requestedExpiry) ? requestedExpiry : expiries[0];
  const chainResp = await fetch(
    `https://api.upstox.com/v2/option/chain?instrument_key=${encodeURIComponent(
      spec.upstoxKey
    )}&expiry_date=${encodeURIComponent(expiryDate)}`,
    { headers }
  );
  if (!chainResp.ok) {
    const errText = await chainResp.text().catch(() => '');
    throw new Error(`Upstox Option Chain HTTP ${chainResp.status}: ${errText.slice(0, 120)}`);
  }

  const body = await chainResp.json();
  const rawRows = body.data || [];
  if (rawRows.length === 0) {
    throw new Error(`Upstox returned empty option chain for ${spec.symbol} (${expiryDate})`);
  }

  const spotPrice = Number(rawRows[0]?.underlying_spot_price ?? 0);
  let atmStrike = rawRows[0]?.strike_price ?? 0;
  let minDiff = Infinity;
  for (const r of rawRows) {
    const st = Number(r.strike_price ?? 0);
    const diff = Math.abs(st - spotPrice);
    if (diff < minDiff) {
      minDiff = diff;
      atmStrike = st;
    }
  }

  const rows = rawRows
    .map((r) => {
      const strike = Number(r.strike_price ?? 0);
      return {
        strike,
        isAtm: strike === atmStrike,
        call: normalizeUpstoxLeg(strike, 'CE', r.call_options),
        put: normalizeUpstoxLeg(strike, 'PE', r.put_options),
      };
    })
    .sort((a, b) => a.strike - b.strike);

  return {
    available: true,
    underlying: spec.symbol,
    displayName: spec.displayName,
    exchange: spec.exchange,
    lotSize: spec.lotSize,
    strikeStep: spec.strikeStep,
    spotPrice: Number(spotPrice.toFixed(2)),
    spotChangePercent: 0,
    expiryDate,
    availableExpiries: expiries.slice(0, 8),
    daysToExpiry: computeDaysToExpiry(expiryDate),
    freshness: 'LIVE',
    provider: 'cloudflare-worker:upstox',
    lastUpdated: new Date().toISOString(),
    rows,
  };
}


const WORKER_RSS_SOURCES = [
  { id: 'rbi-press', name: 'Reserve Bank of India (Press Releases)', url: 'https://rbi.org.in/pressreleases_rss.xml', defaultCategory: 'RBI' },
  { id: 'et-markets', name: 'The Economic Times', url: 'https://economictimes.indiatimes.com/rssfeedsdefault.cms', defaultCategory: 'STOCKS' },
  { id: 'mint-markets', name: 'Livemint Markets', url: 'https://www.livemint.com/rss/markets', defaultCategory: 'STOCKS' },
  { id: 'mint-companies', name: 'Livemint Companies', url: 'https://www.livemint.com/rss/companies', defaultCategory: 'CORPORATE_RESULTS' },
  { id: 'mint-news', name: 'Livemint News', url: 'https://www.livemint.com/rss/news', defaultCategory: 'POLICIES' },
];

function decodeWorkerXml(text) {
  return String(text || '')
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

function extractWorkerTag(block, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeWorkerXml(m[1]) : '';
}

function classifyWorkerNews(headline, fallback) {
  const h = headline.toLowerCase();
  if (fallback === 'RBI' || /\b(rbi|reserve bank|mpc|repo rate|vrr|t-bill|sgb|monetary policy)\b/.test(h)) return 'RBI';
  if (/\b(q1|q2|q3|q4|quarterly result|earnings|net profit|ebitda|dividend|buyback|results)\b/.test(h)) return 'CORPORATE_RESULTS';
  if (/\b(upcoming|ipo|next week|scheduled|ahead of|coming up|listing)\b/.test(h)) return 'COMING_UP';
  if (/\b(us fed|fomc|wall street|nasdaq|dow jones|s&p 500|brent crude|dollar index|global)\b/.test(h)) return 'GLOBAL_MARKETS';
  if (/\b(gdp|cpi|wpi|inflation|iip|pmi|trade deficit|gst collection|macro)\b/.test(h)) return 'ECONOMIC_EVENTS';
  if (/\b(sebi|finance ministry|budget|government|policy|cabinet|regulation|circular)\b/.test(h)) return 'POLICIES';
  return fallback;
}

async function fetchWorkerVerifiedNews() {
  const errors = [];
  let succeeded = 0;
  const all = [];
  await Promise.all(
    WORKER_RSS_SOURCES.map(async (src) => {
      try {
        const resp = await fetch(src.url, { cf: { cacheTtl: 300, cacheEverything: true } });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const xml = await resp.text();
        const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
        if (items.length > 0) succeeded += 1;
        for (let i = 0; i < Math.min(items.length, 15); i += 1) {
          const b = items[i];
          const headline = extractWorkerTag(b, 'title');
          const link = extractWorkerTag(b, 'link');
          const pubRaw = extractWorkerTag(b, 'pubDate');
          if (!headline || !link || !/^https?:\/\//i.test(link)) continue;
          const parsedDate = Date.parse(pubRaw);
          all.push({
            id: `${src.id}-${i}-${headline.length}`,
            headline,
            source: src.name,
            publishedAt: Number.isNaN(parsedDate) ? new Date().toISOString() : new Date(parsedDate).toISOString(),
            category: classifyWorkerNews(headline, src.defaultCategory),
            relevantSymbols: [],
            relevantSector: null,
            url: link,
          });
        }
      } catch (e) {
        errors.push(`${src.name}: ${e instanceof Error ? e.message : 'Failed'}`);
      }
    })
  );

  const map = new Map();
  for (const a of all) {
    const k = a.headline.toLowerCase().slice(0, 72);
    if (!map.has(k)) map.set(k, a);
  }
  const articles = Array.from(map.values())
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, 60);

  return {
    available: articles.length > 0,
    lastUpdated: new Date().toISOString(),
    sourcesChecked: WORKER_RSS_SOURCES.length,
    sourcesSucceeded: succeeded,
    errors,
    articles,
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      // 1. Health endpoint
      if (path === '/' || path === '/health' || path === '/api/health') {
        const hasUpstox = Boolean(env.UPSTOX_ACCESS_TOKEN);
        return jsonResponse(
          {
            ok: true,
            service: 'india-market-workstation-option-chain-worker',
            version: '1.1.0',
            telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
            configured: hasUpstox,
            providers: {
              upstox: hasUpstox ? 'CONFIGURED' : 'MISSING_SECRET',
              nseFallback: env.ENABLE_NSE_FALLBACK === 'true' ? 'ENABLED' : 'DISABLED',
            },
            timestamp: new Date().toISOString(),
          },
          200,
          env
        );
      }

      // 1b. Verified Indian Market RSS News (/news or /api/news)
      if (path === '/news' || path === '/api/news') {
        const feed = await fetchWorkerVerifiedNews();
        return jsonResponse({ ok: true, cached: false, data: feed }, 200, env, 180);
      }

      // 1c. Server-side Telegram Alert Relay (POST /notify/telegram or /api/notify/send)
      if ((path === '/notify/telegram' || path === '/api/notify/send') && request.method === 'POST') {
        if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
          return jsonResponse(
            { ok: false, error: 'TELEGRAM_UNCONFIGURED', message: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID as Cloudflare Worker Secrets.' },
            503,
            env
          );
        }
        const body = await request.json().catch(() => ({}));
        const title = String(body.title || 'Market Workstation Alert').slice(0, 140);
        const message = String(body.message || '').slice(0, 900);
        const tgResp = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: env.TELEGRAM_CHAT_ID,
            text: `[IMW Alert] ${title}\n${message}`,
            disable_web_page_preview: true,
          }),
        });
        const tgBody = await tgResp.json().catch(() => null);
        if (!tgResp.ok || !tgBody?.ok) {
          return jsonResponse({ ok: false, error: 'TELEGRAM_FAILED', message: tgBody?.description || `HTTP ${tgResp.status}` }, 502, env);
        }
        return jsonResponse({ ok: true, data: { delivered: true, channel: 'telegram', detail: 'Delivered via Cloudflare Worker.', timestamp: new Date().toISOString() } }, 200, env);
      }

      // 2. All NSE/BSE F&O Underlyings Directory
      if (path === '/fno-underlyings' || path === '/api/market/fno-underlyings') {
        const force = url.searchParams.get('refresh') === 'true';
        const master = await loadDynamicFnoMaster(force);
        return jsonResponse(
          {
            ok: true,
            data: {
              source: master.source,
              lastUpdated: master.lastUpdated,
              count: master.count,
              underlyings: master.underlyings,
            },
          },
          200,
          env,
          300
        );
      }

      // 3. All-Stocks & Indices Option Chain
      let rawSymbol = null;
      if (path === '/option-chain') {
        rawSymbol = url.searchParams.get('symbol');
      } else if (path.startsWith('/api/market/option-chain/')) {
        rawSymbol = decodeURIComponent(path.slice('/api/market/option-chain/'.length));
      }

      if (rawSymbol) {
        const cleaned = rawSymbol.toUpperCase().trim();
        const canonical = ALIAS_MAP[cleaned] || cleaned;
        const expiry = url.searchParams.get('expiry') || undefined;

        const master = await loadDynamicFnoMaster(false);
        const spec = master.map[canonical];
        if (!spec || !spec.upstoxKey) {
          return jsonResponse(
            {
              ok: false,
              error: 'SYMBOL_NOT_FNO',
              message: `"${canonical}" was not found in the active NSE/BSE F&O option master.`,
            },
            404,
            env
          );
        }

        if (!env.UPSTOX_ACCESS_TOKEN) {
          return jsonResponse(
            {
              ok: false,
              error: 'WORKER_UNCONFIGURED',
              message: 'Add UPSTOX_ACCESS_TOKEN as an encrypted Secret in your Cloudflare Worker settings.',
            },
            503,
            env
          );
        }

        const chain = await fetchUpstoxOptionChain(spec, expiry, env.UPSTOX_ACCESS_TOKEN);
        return jsonResponse({ ok: true, cached: false, data: chain }, 200, env, 15);
      }

      return jsonResponse({ ok: false, error: 'NOT_FOUND', message: `Unknown route: ${path}` }, 404, env);
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          error: 'WORKER_ERROR',
          message: error instanceof Error ? error.message : 'Unexpected worker error',
          timestamp: new Date().toISOString(),
        },
        502,
        env
      );
    }
  },
};
