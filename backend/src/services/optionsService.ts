import { serverConfig } from '../config/env';
import { FNO_UNDERLYING_MAP, FnoUnderlyingSpec } from '../config/fnoInstruments';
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
  const expMs = Date.parse(`${expiryYmd}T10:00:00Z`); // 15:30 IST = 10:00 UTC
  if (Number.isNaN(expMs)) return 1;
  const diffDays = (expMs - Date.now()) / (86400 * 1000);
  return Math.max(0.25, Number(diffDays.toFixed(2)));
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

/**
 * Fetches official Upstox v2 Option Chain for Indian F&O underlyings.
 * Enforces strict honesty: never fabricates live option chain data when credentials are absent.
 */
export async function fetchOptionChainFromBroker(
  rawUnderlying: string,
  requestedExpiry?: string
): Promise<BackendOptionChainResponse> {
  if (!serverConfig.upstox.apiKey || !serverConfig.upstox.accessToken) {
    throw new Error(
      'Upstox credentials are not configured in backend/.env. Live NSE/BSE Option Chain requires an authorized broker API.'
    );
  }

  const key = rawUnderlying.toUpperCase().trim();
  const spec = FNO_UNDERLYING_MAP[key];
  if (!spec) {
    throw new Error(`Underlying "${rawUnderlying}" is not mapped in the F&O Option Chain registry.`);
  }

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
