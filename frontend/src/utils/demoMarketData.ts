import {
  CandlesResponse,
  FiiDiiDataset,
  MarketOverviewData,
  NormalizedCandle,
  NormalizedQuote,
  Timeframe,
} from '../types/market';

/**
 * Deterministic DEMO dataset strictly for Phase 1 UI/UX & calculation verification
 * when no live broker API is connected yet. Every output is explicitly tagged `DEMO`.
 */
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashSymbol(sym: string): number {
  let h = 1337;
  for (let i = 0; i < sym.length; i += 1) {
    h = (h * 31 + sym.charCodeAt(i)) % 1000000;
  }
  return h;
}

const DEMO_BASE_PRICES: Record<string, { price: number; pct: number; exchange: NormalizedQuote['exchange']; vol: number }> = {
  'NIFTY 50': { price: 24865.4, pct: 0.64, exchange: 'NSE', vol: 0 },
  'BANK NIFTY': { price: 53412.85, pct: 1.08, exchange: 'NSE', vol: 0 },
  SENSEX: { price: 81742.2, pct: 0.59, exchange: 'BSE', vol: 0 },
  FINNIFTY: { price: 24918.6, pct: 0.91, exchange: 'NSE', vol: 0 },
  'MIDCAP NIFTY': { price: 12944.15, pct: 0.42, exchange: 'NSE', vol: 0 },
  'INDIA VIX': { price: 13.42, pct: -3.85, exchange: 'NSE', vol: 0 },
  'GIFT NIFTY': { price: 24912.0, pct: 0.72, exchange: 'GLOBAL', vol: 0 },
  'NIFTY IT': { price: 43210.5, pct: -0.45, exchange: 'NSE', vol: 0 },
  'NIFTY AUTO': { price: 23890.2, pct: 1.24, exchange: 'NSE', vol: 0 },
  'NIFTY PHARMA': { price: 22615.75, pct: 0.36, exchange: 'NSE', vol: 0 },
  'NIFTY FMCG': { price: 58410.1, pct: -0.22, exchange: 'NSE', vol: 0 },
  'NIFTY METAL': { price: 9642.8, pct: 1.52, exchange: 'NSE', vol: 0 },
  'NIFTY ENERGY': { price: 39120.4, pct: 0.81, exchange: 'NSE', vol: 0 },
  'NIFTY REALTY': { price: 1084.6, pct: -0.78, exchange: 'NSE', vol: 0 },
};

function timeframeToSeconds(tf: Timeframe): number {
  switch (tf) {
    case '1m': return 60;
    case '3m': return 180;
    case '5m': return 300;
    case '15m': return 900;
    case '30m': return 1800;
    case '1h': return 3600;
    case '4h': return 14400;
    case '1D': return 86400;
    case '1W': return 604800;
    case '1M': return 2592000;
  }
}

export function buildDemoCandles(symbol: string, timeframe: Timeframe): CandlesResponse {
  const key = symbol.toUpperCase().trim();
  const base = DEMO_BASE_PRICES[key] || { price: 1850, pct: 0.5, exchange: 'NSE' as const, vol: 1200000 };
  const rand = seededRandom(hashSymbol(`${key}:${timeframe}`));
  const stepSec = timeframeToSeconds(timeframe);
  const count = 220; // Enough bars for EMA 200 to compute cleanly
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = Math.floor(nowSec / stepSec) * stepSec;

  const volatility = base.price * (timeframe === '1D' || timeframe === '1W' || timeframe === '1M' ? 0.011 : 0.0022);
  const drift = (base.pct / 100) * base.price / count;

  let price = base.price * (1 - (base.pct / 100) * 1.4);
  const candles: NormalizedCandle[] = [];

  for (let i = 0; i < count; i += 1) {
    const time = alignedEnd - (count - 1 - i) * stepSec;
    const open = Number(price.toFixed(2));
    const shock = (rand() - 0.48) * volatility + drift;
    const close = Number(Math.max(1, open + shock).toFixed(2));
    const wickUp = rand() * volatility * 0.65;
    const wickDown = rand() * volatility * 0.65;
    const high = Number((Math.max(open, close) + wickUp).toFixed(2));
    const low = Number(Math.max(0.5, Math.min(open, close) - wickDown).toFixed(2));
    const volume = Math.round(180000 + rand() * 420000);
    candles.push({ time, open, high, low, close, volume });
    price = close;
  }

  return {
    symbol: key,
    timeframe,
    candles,
    freshness: 'DEMO',
    provider: 'demo-simulator',
    lastUpdated: new Date().toISOString(),
  };
}

export function buildDemoBatchQuotes(symbols: string[]): Record<string, NormalizedQuote> {
  const out: Record<string, NormalizedQuote> = {};
  const nowIso = new Date().toISOString();

  for (const rawSym of symbols) {
    const sym = rawSym.toUpperCase().trim();
    const base = DEMO_BASE_PRICES[sym] || {
      price: 1200 + (hashSymbol(sym) % 2400),
      pct: Number((((hashSymbol(sym) % 400) - 180) / 100).toFixed(2)),
      exchange: 'NSE' as const,
      vol: 1450000,
    };

    const prevClose = Number((base.price / (1 + base.pct / 100)).toFixed(2));
    const change = Number((base.price - prevClose).toFixed(2));
    const rand = seededRandom(hashSymbol(sym));
    const sparkline: number[] = [];
    let cur = prevClose;
    for (let i = 0; i < 24; i += 1) {
      const targetStep = (base.price - prevClose) / 24;
      cur = Number((cur + targetStep + (rand() - 0.5) * base.price * 0.002).toFixed(2));
      sparkline.push(cur);
    }
    sparkline[sparkline.length - 1] = base.price;

    out[sym] = {
      symbol: sym,
      exchange: base.exchange,
      lastPrice: base.price,
      change,
      changePercent: base.pct,
      open: Number((prevClose * (1 + (base.pct / 300))).toFixed(2)),
      high: Number(Math.max(...sparkline, base.price * 1.003).toFixed(2)),
      low: Number(Math.min(...sparkline, base.price * 0.996).toFixed(2)),
      previousClose: prevClose,
      volume: base.vol || Math.round(9000000 + rand() * 8000000),
      yearHigh: Number((base.price * 1.08).toFixed(2)),
      yearLow: Number((base.price * 0.78).toFixed(2)),
      sparkline,
      timestamp: nowIso,
      provider: 'demo-simulator',
      freshness: 'DEMO',
      delaySeconds: 0,
    };
  }

  return out;
}

export function buildDemoFiiDii(): FiiDiiDataset {
  const entries = [
    {
      id: '2026-12-18',
      date: '18-12-2026',
      fiiBuyCr: 14820.4,
      fiiSellCr: 13685.1,
      fiiNetCr: 1135.3,
      diiBuyCr: 12410.6,
      diiSellCr: 10940.2,
      diiNetCr: 1470.4,
      source: 'DEMO' as const,
      note: 'Synthetic DEMO preview data',
    },
    {
      id: '2026-12-17',
      date: '17-12-2026',
      fiiBuyCr: 13210.0,
      fiiSellCr: 14102.5,
      fiiNetCr: -892.5,
      diiBuyCr: 13105.8,
      diiSellCr: 11220.4,
      diiNetCr: 1885.4,
      source: 'DEMO' as const,
    },
    {
      id: '2026-12-16',
      date: '16-12-2026',
      fiiBuyCr: 12940.2,
      fiiSellCr: 12190.8,
      fiiNetCr: 749.4,
      diiBuyCr: 11680.0,
      diiSellCr: 10830.5,
      diiNetCr: 849.5,
      source: 'DEMO' as const,
    },
    {
      id: '2026-12-15',
      date: '15-12-2026',
      fiiBuyCr: 11850.5,
      fiiSellCr: 13110.0,
      fiiNetCr: -1259.5,
      diiBuyCr: 12890.4,
      diiSellCr: 11020.1,
      diiNetCr: 1870.3,
      source: 'DEMO' as const,
    },
    {
      id: '2026-12-14',
      date: '14-12-2026',
      fiiBuyCr: 13720.8,
      fiiSellCr: 12980.3,
      fiiNetCr: 740.5,
      diiBuyCr: 11920.2,
      diiSellCr: 11210.6,
      diiNetCr: 709.6,
      source: 'DEMO' as const,
    },
  ];

  return {
    available: true,
    source: 'DEMO',
    note: 'DEMO Preview Mode active — these FII/DII figures are synthetic samples, not official NSE releases.',
    lastUpdated: new Date().toISOString(),
    entries,
  };
}

export function buildDemoMarketOverview(): MarketOverviewData {
  return {
    available: true,
    freshness: 'DEMO',
    provider: 'demo-simulator',
    lastUpdated: new Date().toISOString(),
    breadth: {
      advances: 33,
      declines: 16,
      unchanged: 1,
      adRatio: 2.06,
      sampleUniverse: 'NIFTY 50 (DEMO Sample)',
    },
    extremes: {
      high52wCount: 7,
      low52wCount: 2,
      intradayNewHighs: 14,
      intradayNewLows: 5,
    },
    totalMarketVolume: 312450890,
    sectors: [
      { symbol: 'NIFTY METAL', lastPrice: 9642.8, change: 144.35, changePercent: 1.52 },
      { symbol: 'NIFTY AUTO', lastPrice: 23890.2, change: 292.6, changePercent: 1.24 },
      { symbol: 'BANK NIFTY', lastPrice: 53412.85, change: 570.65, changePercent: 1.08 },
      { symbol: 'NIFTY ENERGY', lastPrice: 39120.4, change: 314.3, changePercent: 0.81 },
      { symbol: 'NIFTY PHARMA', lastPrice: 22615.75, change: 81.1, changePercent: 0.36 },
      { symbol: 'NIFTY FMCG', lastPrice: 58410.1, change: -128.75, changePercent: -0.22 },
      { symbol: 'NIFTY IT', lastPrice: 43210.5, change: -195.3, changePercent: -0.45 },
      { symbol: 'NIFTY REALTY', lastPrice: 1084.6, change: -8.55, changePercent: -0.78 },
    ],
    majorMovements: [
      { symbol: 'TATASTEEL', lastPrice: 168.4, changePercent: 3.18, volume: 42810200 },
      { symbol: 'M&M', lastPrice: 3142.5, changePercent: 2.46, volume: 4120400 },
      { symbol: 'ICICIBANK', lastPrice: 1348.2, changePercent: 1.84, volume: 15640100 },
      { symbol: 'SBIN', lastPrice: 864.9, changePercent: 1.62, volume: 18420900 },
      { symbol: 'INFY', lastPrice: 1924.1, changePercent: -1.14, volume: 8910300 },
      { symbol: 'DLF', lastPrice: 834.6, changePercent: -1.35, volume: 6340500 },
    ],
  };
}
