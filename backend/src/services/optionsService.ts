import { serverConfig } from '../config/env';
import { FnoUnderlyingSpec } from '../config/fnoInstruments';
import { resolveDynamicFnoUnderlying } from './fnoMasterService';
import { DataFreshness } from './providers/ProviderInterface';

export interface BackendOptionLeg {
  instrumentKey: string;
  strike: number;
  optionType: 'CE' | 'PE';
  ltp: number;
  change: number;
  changePercent: number;
  volume: number;
  oi: number;
  prevOi: number;
  changeInOi: number;
  bid: number | null;
  ask: number | null;
  iv: number | null;
  prevIv: number | null;
  delta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
}

export interface BackendOptionChainRow {
  strike: number;
  isAtm: boolean;
  call: BackendOptionLeg | null;
  put: BackendOptionLeg | null;
}

export interface BackendOptionChainResponse {
  available: boolean;
  underlying: string;
  displayName: string;
  exchange: 'NSE' | 'BSE';
  lotSize: number;
  strikeStep: number;
  spotPrice: number;
  spotChangePercent: number;
  expiryDate: string;
  availableExpiries: string[];
  daysToExpiry: number;
  freshness: DataFreshness;
  provider: string;
  lastUpdated: string;
  rows: BackendOptionChainRow[];
}

function getUpstoxHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${serverConfig.upstox.accessToken}`,
  };
}

function computeDaysToExpiry(expiryYmd: string): number {
  const expMs = Date.parse(`${expiryYmd}T10:00:00Z`);
  if (Number.isNaN(expMs)) return 1;
  const diffDays = (expMs - Date.now()) / (86400 * 1000);
  return Math.max(0.25, Number(diffDays.toFixed(2)));
}

function parseNseExpiryToYmd(nseDate: string): string {
  // e.g. "24-Dec-2026" -> "2026-12-24"
  const parsed = Date.parse(nseDate);
  if (Number.isNaN(parsed)) return nseDate;
  return new Date(parsed).toISOString().slice(0, 10);
}

function normalizeUpstoxLeg(
  strike: number,
  optionType: 'CE' | 'PE',
  raw: Record<string, unknown> | undefined
): BackendOptionLeg | null {
  if (!raw) return null;
  const md = (raw.market_data || {}) as Record<string, unknown>;
  const gk = (raw.option_greeks || {}) as Record<string, unknown>;

  const ltp = Number(md.ltp ?? 0);
  const closePrice = Number(md.close_price ?? ltp);
  const change = Number((ltp - closePrice).toFixed(2));
  const changePercent = closePrice > 0 ? Number(((change / closePrice) * 100).toFixed(2)) : 0;
  const oi = Number(md.oi ?? 0);
  const prevOi = Number(md.prev_oi ?? oi);
  const changeInOi = oi - prevOi;

  const numOrNull = (val: unknown) => {
    const n = Number(val);
    return val !== null && val !== undefined && Number.isFinite(n) ? n : null;
  };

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
    changeInOi,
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

async function fetchUpstoxExpiries(spec: FnoUnderlyingSpec): Promise<string[]> {
  const url = `https://api.upstox.com/v2/option/contract?instrument_key=${encodeURIComponent(spec.upstoxKey)}`;
  const resp = await fetch(url, { headers: getUpstoxHeaders() });
  if (!resp.ok) {
    throw new Error(`Upstox option contracts API HTTP ${resp.status}`);
  }
  const body = (await resp.json()) as { data?: Array<{ expiry?: string }> };
  const unique = Array.from(
    new Set((body.data || []).map((c) => c.expiry).filter((e): e is string => Boolean(e)))
  ).sort();
  return unique;
}

async function fetchOptionChainFromUpstox(
  spec: FnoUnderlyingSpec,
  requestedExpiry?: string
): Promise<BackendOptionChainResponse> {
  const expiries = await fetchUpstoxExpiries(spec);
  if (expiries.length === 0) {
    throw new Error(`No active option expiries returned by Upstox for ${spec.symbol}.`);
  }

  const expiryDate = requestedExpiry && expiries.includes(requestedExpiry) ? requestedExpiry : expiries[0];
  const chainUrl = `https://api.upstox.com/v2/option/chain?instrument_key=${encodeURIComponent(
    spec.upstoxKey
  )}&expiry_date=${encodeURIComponent(expiryDate)}`;

  const resp = await fetch(chainUrl, { headers: getUpstoxHeaders() });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Upstox Option Chain HTTP ${resp.status}: ${errText.slice(0, 140)}`);
  }

  const body = (await resp.json()) as {
    data?: Array<{
      strike_price?: number;
      underlying_spot_price?: number;
      call_options?: Record<string, unknown>;
      put_options?: Record<string, unknown>;
    }>;
  };

  const rawRows = body.data || [];
  if (rawRows.length === 0) {
    throw new Error(`Upstox returned an empty option chain for ${spec.symbol} (${expiryDate}).`);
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

  const rows: BackendOptionChainRow[] = rawRows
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
    provider: 'upstox',
    lastUpdated: new Date().toISOString(),
    rows,
  };
}

const NSE_INDEX_URL_MAP: Record<string, string> = {
  'NIFTY 50': 'NIFTY',
  'BANK NIFTY': 'BANKNIFTY',
  FINNIFTY: 'FINNIFTY',
  'MIDCAP NIFTY': 'MIDCPNIFTY',
};

/**
 * Optional NSE India public option-chain fetcher for ANY NSE F&O stock or index.
 * Strictly tagged DELAYED and only attempted when ENABLE_NSE_OPTION_CHAIN_FALLBACK=true.
 */
async function fetchOptionChainFromNsePublic(
  spec: FnoUnderlyingSpec,
  requestedExpiry?: string
): Promise<BackendOptionChainResponse> {
  if (spec.exchange !== 'NSE') {
    throw new Error(`NSE public fallback does not cover BSE symbol ${spec.symbol}.`);
  }

  const baseHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: 'https://www.nseindia.com/option-chain',
  };

  // Cookie warm-up request
  const warm = await fetch('https://www.nseindia.com/option-chain', { headers: baseHeaders });
  const rawSetCookie = warm.headers.get('set-cookie') || '';
  const cookieHeader = rawSetCookie
    .split(',')
    .map((part) => part.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');

  const isIndex = spec.kind === 'INDEX';
  const nseSymbol = isIndex ? NSE_INDEX_URL_MAP[spec.symbol] || spec.symbol : spec.symbol;
  const endpoint = isIndex
    ? `https://www.nseindia.com/api/option-chain-indices?symbol=${encodeURIComponent(nseSymbol)}`
    : `https://www.nseindia.com/api/option-chain-equities?symbol=${encodeURIComponent(nseSymbol)}`;

  const resp = await fetch(endpoint, {
    headers: {
      ...baseHeaders,
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
  });

  if (!resp.ok) {
    throw new Error(`NSE public option-chain HTTP ${resp.status} for ${nseSymbol}`);
  }

  const body = (await resp.json()) as {
    records?: {
      expiryDates?: string[];
      underlyingValue?: number;
      data?: Array<{
        strikePrice: number;
        expiryDate: string;
        CE?: Record<string, unknown>;
        PE?: Record<string, unknown>;
      }>;
    };
  };

  const records = body.records;
  if (!records || !Array.isArray(records.data) || records.data.length === 0) {
    throw new Error(`NSE returned empty option chain for ${nseSymbol}.`);
  }

  const rawExpiries = records.expiryDates || [];
  const expiryPairs = rawExpiries.map((raw) => ({ raw, ymd: parseNseExpiryToYmd(raw) }));
  const chosenPair =
    (requestedExpiry && expiryPairs.find((p) => p.ymd === requestedExpiry || p.raw === requestedExpiry)) ||
    expiryPairs[0];

  if (!chosenPair) {
    throw new Error(`No expiry dates available from NSE for ${nseSymbol}.`);
  }

  const spotPrice = Number(records.underlyingValue ?? 0);
  const filtered = records.data.filter((r) => r.expiryDate === chosenPair.raw);

  let atmStrike = filtered[0]?.strikePrice ?? 0;
  let minDiff = Infinity;
  for (const r of filtered) {
    const diff = Math.abs(r.strikePrice - spotPrice);
    if (diff < minDiff) {
      minDiff = diff;
      atmStrike = r.strikePrice;
    }
  }

  const mapNseLeg = (strike: number, type: 'CE' | 'PE', raw?: Record<string, unknown>): BackendOptionLeg | null => {
    if (!raw) return null;
    const ltp = Number(raw.lastPrice ?? 0);
    const chg = Number(raw.change ?? 0);
    const pChg = Number(raw.pChange ?? 0);
    const oi = Number(raw.openInterest ?? 0) * spec.lotSize;
    const chgOi = Number(raw.changeinOpenInterest ?? 0) * spec.lotSize;
    const ivVal = Number(raw.impliedVolatility ?? 0);
    return {
      instrumentKey: `NSE_${spec.symbol}_${chosenPair.ymd}_${strike}_${type}`,
      strike,
      optionType: type,
      ltp: Number(ltp.toFixed(2)),
      change: Number(chg.toFixed(2)),
      changePercent: Number(pChg.toFixed(2)),
      volume: Number(raw.totalTradedVolume ?? 0),
      oi,
      prevOi: Math.max(0, oi - chgOi),
      changeInOi: chgOi,
      bid: raw.bidprice !== undefined ? Number(raw.bidprice) : null,
      ask: raw.askPrice !== undefined ? Number(raw.askPrice) : null,
      iv: ivVal > 0 ? Number(ivVal.toFixed(2)) : null,
      prevIv: null,
      delta: null,
      gamma: null,
      theta: null,
      vega: null,
    };
  };

  const rows: BackendOptionChainRow[] = filtered
    .map((r) => ({
      strike: r.strikePrice,
      isAtm: r.strikePrice === atmStrike,
      call: mapNseLeg(r.strikePrice, 'CE', r.CE),
      put: mapNseLeg(r.strikePrice, 'PE', r.PE),
    }))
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
    expiryDate: chosenPair.ymd,
    availableExpiries: expiryPairs.map((p) => p.ymd).slice(0, 8),
    daysToExpiry: computeDaysToExpiry(chosenPair.ymd),
    freshness: 'DELAYED',
    provider: 'nse-public',
    lastUpdated: new Date().toISOString(),
    rows,
  };
}

/**
 * Fetches Option Chain for ANY NSE/BSE F&O stock or index.
 * 1) Resolves symbol dynamically via Upstox NSE master + 210 built-in F&O specs.
 * 2) Uses official Upstox v2 Option Chain when credentials are configured.
 * 3) Optionally falls back to NSE public Option Chain (tagged DELAYED) if ENABLE_NSE_OPTION_CHAIN_FALLBACK=true.
 */
export async function fetchOptionChainFromBroker(
  rawUnderlying: string,
  requestedExpiry?: string
): Promise<BackendOptionChainResponse> {
  const resolved = await resolveDynamicFnoUnderlying(rawUnderlying);
  const spec: FnoUnderlyingSpec = resolved || {
    symbol: rawUnderlying.toUpperCase().trim(),
    displayName: rawUnderlying.toUpperCase().trim(),
    exchange: 'NSE',
    kind: 'STOCK',
    sector: 'F&O',
    lotSize: 1,
    strikeStep: 10,
    weeklyExpiryWeekday: null,
    upstoxKey: '',
  };

  const hasUpstox = Boolean(serverConfig.upstox.apiKey && serverConfig.upstox.accessToken && spec.upstoxKey);
  if (hasUpstox) {
    try {
      return await fetchOptionChainFromUpstox(spec, requestedExpiry);
    } catch (err) {
      if (!serverConfig.enableNseOptionChainFallback) {
        throw err;
      }
    }
  }

  if (serverConfig.enableNseOptionChainFallback) {
    return fetchOptionChainFromNsePublic(spec, requestedExpiry);
  }

  throw new Error(
    `Option Chain for ${spec.symbol} requires UPSTOX_API_KEY & UPSTOX_ACCESS_TOKEN in backend/.env (or ENABLE_NSE_OPTION_CHAIN_FALLBACK=true on a local PC), or configure a Cloudflare Worker URL in Options → Data Source.`
  );
}
