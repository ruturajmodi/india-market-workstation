import zlib from 'zlib';
import { FNO_UNDERLYINGS, FNO_UNDERLYING_MAP, FnoUnderlyingSpec } from '../config/fnoInstruments';

interface UpstoxMasterRow {
  segment?: string;
  instrument_type?: string;
  underlying_symbol?: string;
  underlying_key?: string;
  underlying_type?: string;
  name?: string;
  lot_size?: number;
  strike_price?: number;
}

interface MasterCache {
  fetchedAt: number;
  source: 'UPSTOX_MASTER' | 'BUILTIN_CATALOG';
  list: FnoUnderlyingSpec[];
  map: Record<string, FnoUnderlyingSpec>;
}

const MASTER_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let masterCache: MasterCache | null = null;

const SYMBOL_NORMALIZE_MAP: Record<string, string> = {
  NIFTY: 'NIFTY 50',
  'NIFTY 50': 'NIFTY 50',
  BANKNIFTY: 'BANK NIFTY',
  'NIFTY BANK': 'BANK NIFTY',
  FINNIFTY: 'FINNIFTY',
  'NIFTY FIN SERVICE': 'FINNIFTY',
  MIDCPNIFTY: 'MIDCAP NIFTY',
  'NIFTY MID SELECT': 'MIDCAP NIFTY',
  SENSEX: 'SENSEX',
};

function inferStrikeStep(strikes: number[]): number {
  if (strikes.length < 2) return 10;
  const sorted = Array.from(new Set(strikes)).sort((a, b) => a - b);
  let minPositiveDiff = Infinity;
  for (let i = 1; i < sorted.length; i += 1) {
    const diff = Number((sorted[i] - sorted[i - 1]).toFixed(2));
    if (diff > 0 && diff < minPositiveDiff) {
      minPositiveDiff = diff;
    }
  }
  return Number.isFinite(minPositiveDiff) ? minPositiveDiff : 10;
}

/**
 * Loads ALL active NSE F&O stocks & indices dynamically from Upstox official NSE.json.gz master.
 * Merges with built-in catalog (which also includes BSE SENSEX & sector tags).
 * Never requires extra npm packages (uses built-in Node zlib).
 */
export async function getAllFnoUnderlyings(forceRefresh = false): Promise<{
  source: 'UPSTOX_MASTER' | 'BUILTIN_CATALOG';
  lastUpdated: string;
  count: number;
  underlyings: FnoUnderlyingSpec[];
}> {
  if (!forceRefresh && masterCache && Date.now() - masterCache.fetchedAt < MASTER_TTL_MS) {
    return {
      source: masterCache.source,
      lastUpdated: new Date(masterCache.fetchedAt).toISOString(),
      count: masterCache.list.length,
      underlyings: masterCache.list,
    };
  }

  const mergedMap: Record<string, FnoUnderlyingSpec> = {};
  for (const base of FNO_UNDERLYINGS) {
    mergedMap[base.symbol] = { ...base };
  }

  let source: 'UPSTOX_MASTER' | 'BUILTIN_CATALOG' = 'BUILTIN_CATALOG';

  try {
    const resp = await fetch('https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz', {
      headers: { 'User-Agent': 'IndiaMarketWorkstation/0.7' },
    });

    if (resp.ok) {
      const arrayBuf = await resp.arrayBuffer();
      const jsonText = zlib.gunzipSync(Buffer.from(arrayBuf)).toString('utf-8');
      const rows = JSON.parse(jsonText) as UpstoxMasterRow[];

      const grouped = new Map<
        string,
        {
          underlyingKey: string;
          name: string;
          kind: 'INDEX' | 'STOCK';
          lotSize: number;
          strikes: number[];
        }
      >();

      for (const r of rows) {
        if (r.segment !== 'NSE_FO') continue;
        if (r.instrument_type !== 'CE' && r.instrument_type !== 'PE') continue;
        if (!r.underlying_symbol || !r.underlying_key) continue;

        const rawSym = r.underlying_symbol.toUpperCase().trim();
        const canonical = SYMBOL_NORMALIZE_MAP[rawSym] || rawSym;
        const kind: 'INDEX' | 'STOCK' =
          r.underlying_type === 'INDEX' || r.underlying_key.startsWith('NSE_INDEX|') ? 'INDEX' : 'STOCK';

        const existing = grouped.get(canonical);
        if (!existing) {
          grouped.set(canonical, {
            underlyingKey: r.underlying_key,
            name: r.name || canonical,
            kind,
            lotSize: Number(r.lot_size || 1),
            strikes: r.strike_price ? [Number(r.strike_price)] : [],
          });
        } else if (r.strike_price && existing.strikes.length < 30) {
          existing.strikes.push(Number(r.strike_price));
        }
      }

      if (grouped.size > 20) {
        source = 'UPSTOX_MASTER';
        for (const [sym, info] of grouped.entries()) {
          const existingBuiltin = mergedMap[sym];
          mergedMap[sym] = {
            symbol: sym,
            displayName: existingBuiltin?.displayName || info.name || sym,
            exchange: existingBuiltin?.exchange || 'NSE',
            kind: info.kind,
            sector: existingBuiltin?.sector || (info.kind === 'INDEX' ? 'INDEX' : 'F&O'),
            lotSize: info.lotSize > 0 ? info.lotSize : existingBuiltin?.lotSize || 1,
            strikeStep: inferStrikeStep(info.strikes) || existingBuiltin?.strikeStep || 10,
            weeklyExpiryWeekday: existingBuiltin?.weeklyExpiryWeekday ?? null,
            upstoxKey: info.underlyingKey,
          };
        }
      }
    }
  } catch {
    // Graceful fallback to built-in 210-underlying catalog when offline or blocked
  }

  const list = Object.values(mergedMap).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'INDEX' ? -1 : 1;
    return a.symbol.localeCompare(b.symbol);
  });

  masterCache = {
    fetchedAt: Date.now(),
    source,
    list,
    map: mergedMap,
  };

  return {
    source,
    lastUpdated: new Date(masterCache.fetchedAt).toISOString(),
    count: list.length,
    underlyings: list,
  };
}

export async function resolveDynamicFnoUnderlying(rawSymbol: string): Promise<FnoUnderlyingSpec | null> {
  const cleaned = rawSymbol.toUpperCase().trim();
  const canonical = SYMBOL_NORMALIZE_MAP[cleaned] || cleaned;
  const master = await getAllFnoUnderlyings(false);
  return masterCache?.map[canonical] || FNO_UNDERLYING_MAP[canonical] || null;
}
