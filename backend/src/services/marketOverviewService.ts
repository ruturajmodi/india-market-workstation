import { BREADTH_SAMPLE_SYMBOLS, SECTOR_SYMBOLS } from '../config/instruments';
import { DataFreshness, IBackendMarketProvider } from './providers/ProviderInterface';

export interface FiiDiiDayEntry {
  date: string; // DD-MM-YYYY
  fiiBuyCr: number;
  fiiSellCr: number;
  fiiNetCr: number;
  diiBuyCr: number;
  diiSellCr: number;
  diiNetCr: number;
  source: 'OFFICIAL_NSE' | 'MANUAL_VERIFIED' | 'ESTIMATE' | 'DEMO' | 'UNAVAILABLE';
}

export interface FiiDiiResponse {
  available: boolean;
  source: 'OFFICIAL_NSE' | 'UNAVAILABLE';
  note: string;
  lastUpdated: string;
  entries: FiiDiiDayEntry[];
}

export interface MarketOverviewResponse {
  available: boolean;
  freshness: DataFreshness;
  provider: string;
  lastUpdated: string;
  breadth: {
    advances: number;
    declines: number;
    unchanged: number;
    adRatio: number;
    sampleUniverse: string;
  };
  extremes: {
    high52wCount: number | null;
    low52wCount: number | null;
    intradayNewHighs: number;
    intradayNewLows: number;
  };
  totalMarketVolume: number;
  sectors: Array<{
    symbol: string;
    lastPrice: number;
    change: number;
    changePercent: number;
  }>;
  majorMovements: Array<{
    symbol: string;
    lastPrice: number;
    changePercent: number;
    volume: number;
  }>;
}

export async function fetchOfficialNseFiiDii(): Promise<FiiDiiResponse> {
  const nowIso = new Date().toISOString();
  try {
    // Attempt official NSE cash FII/DII endpoint (polite browser-like headers; NSE may still rate-limit datacenter IPs)
    const resp = await fetch('https://www.nseindia.com/api/fiidiiTradeReact', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
        Referer: 'https://www.nseindia.com/reports/fii-dii',
      },
    });

    if (!resp.ok) {
      throw new Error(`NSE FII/DII endpoint returned HTTP ${resp.status}`);
    }

    const rows = (await resp.json()) as Array<{
      category?: string;
      date?: string;
      buyValue?: string;
      sellValue?: string;
      netValue?: string;
    }>;

    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('NSE returned empty FII/DII payload');
    }

    const fiiRow = rows.find((r) => (r.category || '').toUpperCase().includes('FII') || (r.category || '').toUpperCase().includes('FPI'));
    const diiRow = rows.find((r) => (r.category || '').toUpperCase().includes('DII'));

    if (!fiiRow || !diiRow) {
      throw new Error('Incomplete FII/DII rows in NSE response');
    }

    const num = (v?: string) => Number(String(v || '0').replace(/,/g, '')) || 0;
    const entry: FiiDiiDayEntry = {
      date: fiiRow.date || diiRow.date || nowIso.slice(0, 10),
      fiiBuyCr: num(fiiRow.buyValue),
      fiiSellCr: num(fiiRow.sellValue),
      fiiNetCr: num(fiiRow.netValue),
      diiBuyCr: num(diiRow.buyValue),
      diiSellCr: num(diiRow.sellValue),
      diiNetCr: num(diiRow.netValue),
      source: 'OFFICIAL_NSE',
    };

    return {
      available: true,
      source: 'OFFICIAL_NSE',
      note: 'Official provisional cash segment data from NSE India (in ₹ Crore).',
      lastUpdated: nowIso,
      entries: [entry],
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'NSE feed unreachable';
    return {
      available: false,
      source: 'UNAVAILABLE',
      note: `Official NSE FII/DII feed unavailable (${detail}). Log verified EOD numbers manually or enable DEMO preview.`,
      lastUpdated: nowIso,
      entries: [],
    };
  }
}

export async function buildMarketOverview(provider: IBackendMarketProvider): Promise<MarketOverviewResponse> {
  const nowIso = new Date().toISOString();
  const symbols = [...SECTOR_SYMBOLS, ...BREADTH_SAMPLE_SYMBOLS];
  const quotes = await provider.getBatchQuotes(symbols);

  const sectors = SECTOR_SYMBOLS.map((sym) => quotes[sym])
    .filter((q): q is NonNullable<typeof q> => Boolean(q))
    .map((q) => ({
      symbol: q.symbol,
      lastPrice: q.lastPrice,
      change: q.change,
      changePercent: q.changePercent,
    }))
    .sort((a, b) => b.changePercent - a.changePercent);

  const eqQuotes = BREADTH_SAMPLE_SYMBOLS.map((sym) => quotes[sym]).filter(
    (q): q is NonNullable<typeof q> => Boolean(q)
  );

  let advances = 0;
  let declines = 0;
  let unchanged = 0;
  let totalMarketVolume = 0;
  let high52wCount = 0;
  let low52wCount = 0;
  let has52wData = false;
  let intradayNewHighs = 0;
  let intradayNewLows = 0;

  for (const q of eqQuotes) {
    if (q.change > 0) advances += 1;
    else if (q.change < 0) declines += 1;
    else unchanged += 1;

    totalMarketVolume += q.volume;

    if (q.yearHigh && q.yearLow) {
      has52wData = true;
      if (q.lastPrice >= q.yearHigh * 0.995) high52wCount += 1;
      if (q.lastPrice <= q.yearLow * 1.005) low52wCount += 1;
    }

    if (q.high > 0 && q.lastPrice >= q.high * 0.997) intradayNewHighs += 1;
    if (q.low > 0 && q.lastPrice <= q.low * 1.003) intradayNewLows += 1;
  }

  const majorMovements = [...eqQuotes]
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
    .slice(0, 6)
    .map((q) => ({
      symbol: q.symbol,
      lastPrice: q.lastPrice,
      changePercent: q.changePercent,
      volume: q.volume,
    }));

  const anyFreshness = sectors[0]?.symbol
    ? quotes[sectors[0].symbol]?.freshness || 'UNAVAILABLE'
    : eqQuotes[0]?.freshness || 'UNAVAILABLE';

  return {
    available: sectors.length > 0 || eqQuotes.length > 0,
    freshness: anyFreshness,
    provider: provider.id,
    lastUpdated: nowIso,
    breadth: {
      advances,
      declines,
      unchanged,
      adRatio: declines > 0 ? Number((advances / declines).toFixed(2)) : advances,
      sampleUniverse: `NSE Large-Cap Bellwethers (${eqQuotes.length} tracked)`,
    },
    extremes: {
      high52wCount: has52wData ? high52wCount : null,
      low52wCount: has52wData ? low52wCount : null,
      intradayNewHighs,
      intradayNewLows,
    },
    totalMarketVolume,
    sectors,
    majorMovements,
  };
}
