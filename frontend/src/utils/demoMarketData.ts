import { NSE_SECTORS, NSE_STOCKS, SPOT_INDEX_UNIVERSE } from '../config/nseUniverse';
import {
  CandlesResponse,
  FiiDiiDataset,
  HeatmapSnapshot,
  MarketOverviewData,
  NormalizedCandle,
  NormalizedQuote,
  ScannerDatasetResponse,
  ScannerRawItem,
  SectorHeatmapItem,
  StockHeatmapItem,
  Timeframe,
} from '../types/market';

/**
 * Deterministic DEMO dataset strictly for development & UI/calculation verification
 * when no live broker API is connected. Every output is explicitly tagged `DEMO`.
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
  'NIFTY IT': { price: 43210.5, pct: -0.68, exchange: 'NSE', vol: 0 },
  'NIFTY AUTO': { price: 23890.2, pct: 1.44, exchange: 'NSE', vol: 0 },
  'NIFTY PHARMA': { price: 22615.75, pct: 0.48, exchange: 'NSE', vol: 0 },
  'NIFTY FMCG': { price: 58410.1, pct: -0.31, exchange: 'NSE', vol: 0 },
  'NIFTY METAL': { price: 9642.8, pct: 2.18, exchange: 'NSE', vol: 0 },
  'NIFTY ENERGY': { price: 39120.4, pct: 0.86, exchange: 'NSE', vol: 0 },
  'NIFTY REALTY': { price: 1084.6, pct: -1.42, exchange: 'NSE', vol: 0 },
  'NIFTY MEDIA': { price: 1962.3, pct: -1.94, exchange: 'NSE', vol: 0 },
  'NIFTY PSU BANK': { price: 7024.5, pct: 1.76, exchange: 'NSE', vol: 0 },
  'NIFTY INFRA': { price: 9188.25, pct: 0.92, exchange: 'NSE', vol: 0 },
  // Key NSE equities realistic reference prices (DEMO only)
  HDFCBANK: { price: 1792.4, pct: 1.12, exchange: 'NSE', vol: 18900000 },
  ICICIBANK: { price: 1348.2, pct: 1.84, exchange: 'NSE', vol: 17640100 },
  KOTAKBANK: { price: 1842.6, pct: 0.46, exchange: 'NSE', vol: 4310000 },
  AXISBANK: { price: 1178.9, pct: 0.94, exchange: 'NSE', vol: 9850000 },
  INDUSINDBK: { price: 984.5, pct: -1.48, exchange: 'NSE', vol: 8920000 },
  AUBANK: { price: 618.2, pct: 1.32, exchange: 'NSE', vol: 3420000 },
  SBIN: { price: 864.9, pct: 1.92, exchange: 'NSE', vol: 23420900 },
  BANKBARODA: { price: 254.6, pct: 2.14, exchange: 'NSE', vol: 18600000 },
  PNB: { price: 108.4, pct: 1.48, exchange: 'NSE', vol: 31200000 },
  CANBK: { price: 104.7, pct: 1.25, exchange: 'NSE', vol: 19400000 },
  BAJFINANCE: { price: 7248.0, pct: 1.46, exchange: 'NSE', vol: 2150000 },
  BAJAJFINSV: { price: 1684.5, pct: 0.88, exchange: 'NSE', vol: 2140000 },
  JIOFIN: { price: 326.8, pct: 1.24, exchange: 'NSE', vol: 22800000 },
  SHRIRAMFIN: { price: 3118.4, pct: 2.38, exchange: 'NSE', vol: 3180000 },
  SBILIFE: { price: 1524.2, pct: -0.24, exchange: 'NSE', vol: 1210000 },
  HDFCLIFE: { price: 648.9, pct: 0.31, exchange: 'NSE', vol: 2450000 },
  TCS: { price: 4248.6, pct: -0.58, exchange: 'NSE', vol: 2820000 },
  INFY: { price: 1924.1, pct: -1.14, exchange: 'NSE', vol: 9910300 },
  HCLTECH: { price: 1882.4, pct: -0.42, exchange: 'NSE', vol: 2740000 },
  WIPRO: { price: 304.2, pct: -1.62, exchange: 'NSE', vol: 12450000 },
  TECHM: { price: 1712.8, pct: 0.34, exchange: 'NSE', vol: 2240000 },
  LTIM: { price: 6184.0, pct: -0.92, exchange: 'NSE', vol: 680000 },
  PERSISTENT: { price: 6320.5, pct: 1.78, exchange: 'NSE', vol: 1420000 },
  RELIANCE: { price: 1294.6, pct: 0.88, exchange: 'NSE', vol: 13650000 },
  NTPC: { price: 378.4, pct: 1.56, exchange: 'NSE', vol: 18900000 },
  ONGC: { price: 262.8, pct: 0.72, exchange: 'NSE', vol: 15800000 },
  POWERGRID: { price: 328.1, pct: 0.45, exchange: 'NSE', vol: 11200000 },
  COALINDIA: { price: 416.5, pct: 1.12, exchange: 'NSE', vol: 9600000 },
  BPCL: { price: 304.9, pct: -0.38, exchange: 'NSE', vol: 6800000 },
  'M&M': { price: 3142.5, pct: 2.68, exchange: 'NSE', vol: 5420400 },
  MARUTI: { price: 11420.0, pct: 0.94, exchange: 'NSE', vol: 520000 },
  TATAMOTORS: { price: 814.2, pct: 1.72, exchange: 'NSE', vol: 17800000 },
  'BAJAJ-AUTO': { price: 9180.5, pct: 1.18, exchange: 'NSE', vol: 495000 },
  EICHERMOT: { price: 4862.0, pct: 0.74, exchange: 'NSE', vol: 610000 },
  HEROMOTOCO: { price: 4618.4, pct: -0.46, exchange: 'NSE', vol: 540000 },
  ITC: { price: 472.6, pct: -0.18, exchange: 'NSE', vol: 12400000 },
  HINDUNILVR: { price: 2418.2, pct: -0.74, exchange: 'NSE', vol: 2210000 },
  NESTLEIND: { price: 2264.0, pct: -0.52, exchange: 'NSE', vol: 710000 },
  BRITANNIA: { price: 4912.5, pct: 0.28, exchange: 'NSE', vol: 340000 },
  TATACONSUM: { price: 948.4, pct: -0.84, exchange: 'NSE', vol: 2340000 },
  VBL: { price: 642.8, pct: 1.42, exchange: 'NSE', vol: 7850000 },
  SUNPHARMA: { price: 1846.2, pct: 0.84, exchange: 'NSE', vol: 2940000 },
  CIPLA: { price: 1512.8, pct: 0.46, exchange: 'NSE', vol: 1920000 },
  DRREDDY: { price: 1274.5, pct: -0.32, exchange: 'NSE', vol: 1540000 },
  DIVISLAB: { price: 5942.0, pct: 1.16, exchange: 'NSE', vol: 640000 },
  LUPIN: { price: 2148.6, pct: 1.94, exchange: 'NSE', vol: 2520000 },
  TATASTEEL: { price: 168.4, pct: 3.18, exchange: 'NSE', vol: 62810200 },
  JSWSTEEL: { price: 982.5, pct: 2.34, exchange: 'NSE', vol: 4920000 },
  HINDALCO: { price: 668.2, pct: 2.74, exchange: 'NSE', vol: 11650000 },
  VEDL: { price: 486.4, pct: 1.92, exchange: 'NSE', vol: 16400000 },
  JINDALSTEL: { price: 948.0, pct: 1.54, exchange: 'NSE', vol: 2980000 },
  LT: { price: 3748.5, pct: 1.38, exchange: 'NSE', vol: 3180000 },
  BHARTIARTL: { price: 1664.2, pct: 0.96, exchange: 'NSE', vol: 7240000 },
  ULTRACEMCO: { price: 11680.0, pct: 0.62, exchange: 'NSE', vol: 390000 },
  ADANIPORTS: { price: 1246.8, pct: 1.44, exchange: 'NSE', vol: 4850000 },
  SIEMENS: { price: 7420.0, pct: 2.12, exchange: 'NSE', vol: 980000 },
  DLF: { price: 834.6, pct: -1.68, exchange: 'NSE', vol: 6840500 },
  GODREJPROP: { price: 2842.0, pct: -2.14, exchange: 'NSE', vol: 1890000 },
  OBEROIRLTY: { price: 2196.4, pct: -0.94, exchange: 'NSE', vol: 740000 },
  LODHA: { price: 1384.2, pct: -1.12, exchange: 'NSE', vol: 1420000 },
  ZEEL: { price: 126.4, pct: -2.84, exchange: 'NSE', vol: 19800000 },
  SUNTV: { price: 724.5, pct: -1.18, exchange: 'NSE', vol: 890000 },
  PVRINOX: { price: 1412.0, pct: -2.26, exchange: 'NSE', vol: 1640000 },
  NAZARA: { price: 988.4, pct: 0.64, exchange: 'NSE', vol: 820000 },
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
  const count = 220;
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedEnd = Math.floor(nowSec / stepSec) * stepSec;

  const volatility = base.price * (timeframe === '1D' || timeframe === '1W' || timeframe === '1M' ? 0.011 : 0.0022);
  const drift = ((base.pct / 100) * base.price) / count;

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
      open: Number((prevClose * (1 + base.pct / 300)).toFixed(2)),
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

export function buildDemoHeatmapSnapshot(): HeatmapSnapshot {
  const nowIso = new Date().toISOString();
  const benchmarkPct = DEMO_BASE_PRICES['NIFTY 50'].pct;
  const sectorNameById = new Map(NSE_SECTORS.map((s) => [s.id, s.name]));

  const stocks: StockHeatmapItem[] = NSE_STOCKS.map((meta) => {
    const base = DEMO_BASE_PRICES[meta.symbol] || {
      price: 1000,
      pct: 0.4,
      exchange: 'NSE' as const,
      vol: meta.avgVolume,
    };
    const prevClose = Number((base.price / (1 + base.pct / 100)).toFixed(2));
    const change = Number((base.price - prevClose).toFixed(2));
    const volume = base.vol;
    const volumeRatio = Number((volume / Math.max(meta.avgVolume, 1)).toFixed(2));
    const tradedValueCr = Number(((base.price * volume) / 1e7).toFixed(2));
    const relativeStrength = Number((base.pct - benchmarkPct).toFixed(2));

    return {
      symbol: meta.symbol,
      name: meta.name,
      sectorId: meta.sectorId,
      sectorName: sectorNameById.get(meta.sectorId) || meta.sectorId,
      isFno: meta.isFno,
      universes: meta.universes,
      weight: meta.weight,
      lastPrice: base.price,
      change,
      changePercent: base.pct,
      open: Number((prevClose * (1 + base.pct / 300)).toFixed(2)),
      high: Number((base.price * 1.012).toFixed(2)),
      low: Number((base.price * 0.988).toFixed(2)),
      previousClose: prevClose,
      volume,
      avgVolume: meta.avgVolume,
      volumeRatio,
      tradedValueCr,
      relativeStrength,
      freshness: 'DEMO',
      timestamp: nowIso,
    };
  });

  const sectors: SectorHeatmapItem[] = NSE_SECTORS.map((sec) => {
    const constituents = stocks.filter((s) => s.sectorId === sec.id);
    const advances = constituents.filter((s) => s.changePercent > 0.01).length;
    const declines = constituents.filter((s) => s.changePercent < -0.01).length;
    const unchanged = constituents.length - advances - declines;

    const base = DEMO_BASE_PRICES[sec.symbol];
    const changePercent = base ? base.pct : 0;
    const lastPrice = base ? base.price : null;
    const prevClose = lastPrice !== null ? lastPrice / (1 + changePercent / 100) : null;
    const change = lastPrice !== null && prevClose !== null ? Number((lastPrice - prevClose).toFixed(2)) : null;

    return {
      id: sec.id,
      symbol: sec.symbol,
      name: sec.name,
      weight: sec.weight,
      lastPrice,
      change,
      changePercent,
      relativePerformance: Number((changePercent - benchmarkPct).toFixed(2)),
      advances,
      declines,
      unchanged,
      totalConstituents: constituents.length,
      freshness: 'DEMO',
    };
  });

  return {
    available: true,
    freshness: 'DEMO',
    provider: 'demo-simulator',
    benchmarkSymbol: 'NIFTY 50',
    benchmarkChangePercent: benchmarkPct,
    lastUpdated: nowIso,
    sectors,
    stocks,
  };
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
      { symbol: 'NIFTY METAL', lastPrice: 9642.8, change: 205.8, changePercent: 2.18 },
      { symbol: 'NIFTY PSU BANK', lastPrice: 7024.5, change: 121.5, changePercent: 1.76 },
      { symbol: 'NIFTY AUTO', lastPrice: 23890.2, change: 339.1, changePercent: 1.44 },
      { symbol: 'BANK NIFTY', lastPrice: 53412.85, change: 570.65, changePercent: 1.08 },
      { symbol: 'NIFTY INFRA', lastPrice: 9188.25, change: 83.75, changePercent: 0.92 },
      { symbol: 'NIFTY ENERGY', lastPrice: 39120.4, change: 333.6, changePercent: 0.86 },
      { symbol: 'NIFTY PHARMA', lastPrice: 22615.75, change: 108.1, changePercent: 0.48 },
      { symbol: 'NIFTY FMCG', lastPrice: 58410.1, change: -181.6, changePercent: -0.31 },
      { symbol: 'NIFTY IT', lastPrice: 43210.5, change: -295.8, changePercent: -0.68 },
      { symbol: 'NIFTY REALTY', lastPrice: 1084.6, change: -15.6, changePercent: -1.42 },
      { symbol: 'NIFTY MEDIA', lastPrice: 1962.3, change: -38.8, changePercent: -1.94 },
    ],
    majorMovements: [
      { symbol: 'TATASTEEL', lastPrice: 168.4, changePercent: 3.18, volume: 62810200 },
      { symbol: 'HINDALCO', lastPrice: 668.2, changePercent: 2.74, volume: 11650000 },
      { symbol: 'M&M', lastPrice: 3142.5, changePercent: 2.68, volume: 5420400 },
      { symbol: 'ZEEL', lastPrice: 126.4, changePercent: -2.84, volume: 19800000 },
      { symbol: 'PVRINOX', lastPrice: 1412.0, changePercent: -2.26, volume: 1640000 },
      { symbol: 'GODREJPROP', lastPrice: 2842.0, changePercent: -2.14, volume: 1890000 },
    ],
  };
}

/**
 * Builds deterministic DEMO OHLCV histories across all 64 NSE stocks with varied
 * realistic price-action shapes (breakouts, pullbacks, EMA crossovers, volume surges,
 * and reversal candles) so every Phase 3 scanner filter can be tested honestly.
 */
export function buildDemoScannerDataset(timeframe: Timeframe): ScannerDatasetResponse {
  const heatmap = buildDemoHeatmapSnapshot();
  const quotes = buildDemoBatchQuotes(NSE_STOCKS.map((s) => s.symbol));
  const sectorNameById = new Map(NSE_SECTORS.map((s) => [s.id, s.name]));

  const spotIndexItems: ScannerRawItem[] = SPOT_INDEX_UNIVERSE.map((spec, idx) => {
    const demoQuotes = buildDemoBatchQuotes([spec.symbol]);
    const quote = demoQuotes[spec.symbol]!;
    const candleRes = buildDemoCandles(spec.symbol, timeframe);
    const candles = candleRes.candles.map((c) => ({ ...c }));
    const n = candles.length;

    if (n >= 25) {
      const last = candles[n - 1];
      const prev = candles[n - 2];
      const priorHigh = Math.max(...candles.slice(n - 21, n - 1).map((c) => c.high));
      const priorLow = Math.min(...candles.slice(n - 21, n - 1).map((c) => c.low));
      if (idx === 0 || idx === 2) {
        for (let k = n - 6; k < n - 1; k += 1) {
          const pClose = candles[k - 1].close;
          candles[k].open = pClose;
          candles[k].close = Number((pClose * 1.0012).toFixed(2));
          candles[k].high = Number((candles[k].close * 1.0008).toFixed(2));
          candles[k].low = Number((pClose * 0.9994).toFixed(2));
        }
        last.open = Number((prev.close * 0.9996).toFixed(2));
        last.close = Number((Math.max(priorHigh, prev.high) * 1.0022).toFixed(2));
        last.high = Number((last.close * 1.0005).toFixed(2));
        last.low = Number((last.open * 0.9992).toFixed(2));
      } else if (idx === 1 || idx === 3) {
        for (let k = n - 10; k < n - 3; k += 1) {
          candles[k].close = Number((candles[k].close * 0.9985).toFixed(2));
          candles[k].low = Math.min(candles[k].low, candles[k].close);
        }
        for (let k = n - 3; k < n; k += 1) {
          const pClose = candles[k - 1].close;
          candles[k].open = pClose;
          candles[k].close = Number((pClose * 1.0024).toFixed(2));
          candles[k].high = Number((candles[k].close * 1.0007).toFixed(2));
          candles[k].low = Number((pClose * 0.9994).toFixed(2));
        }
      } else {
        last.open = Number((prev.close * 1.0004).toFixed(2));
        last.close = Number((Math.min(priorLow, prev.low) * 0.9978).toFixed(2));
        last.high = Number((last.open * 1.0005).toFixed(2));
        last.low = Number((last.close * 0.9995).toFixed(2));
      }
      quote.lastPrice = last.close;
    }

    return {
      symbol: spec.symbol,
      name: spec.name,
      sectorId: spec.sectorId,
      sectorName: spec.sectorName,
      isFno: true,
      isSpotIndex: true,
      universes: spec.universes,
      avgVolume: 0,
      quote,
      candles,
    };
  });

  const stockItems: ScannerRawItem[] = NSE_STOCKS.map((meta, idx) => {
    const baseRes = buildDemoCandles(meta.symbol, timeframe);
    const candles = baseRes.candles.map((c) => ({ ...c }));
    const quote = quotes[meta.symbol];

    // Apply deterministic realistic terminal bar formations on subsets of stocks
    // so genuine scanner rules (breakouts, pullbacks, crossovers, candlestick patterns) trigger naturally
    if (candles.length >= 40) {
      const n = candles.length;
      const last = candles[n - 1];
      const prev = candles[n - 2];
      const mod = idx % 8;

      if (mod === 0) {
        // Resistance Breakout + Volume Expansion + Bullish Marubozu
        const priorHigh = Math.max(...candles.slice(-21, -1).map((c) => c.high));
        last.open = Number((priorHigh * 0.999).toFixed(2));
        last.close = Number((priorHigh * 1.008).toFixed(2));
        last.high = Number((last.close * 1.001).toFixed(2));
        last.low = Number((last.open * 0.999).toFixed(2));
        last.volume = Math.round(last.volume * 2.1);
      } else if (mod === 1) {
        // Hammer / Bullish Pin Bar + Pullback / EMA Rejection
        const mid = prev.close;
        last.open = Number((mid * 0.999).toFixed(2));
        last.close = Number((mid * 1.0015).toFixed(2));
        last.high = Number((last.close * 1.001).toFixed(2));
        last.low = Number((mid * 0.991).toFixed(2));
        last.volume = Math.round(last.volume * 1.6);
      } else if (mod === 2) {
        // Support Breakdown + Bearish Engulfing + Volume Expansion
        const priorLow = Math.min(...candles.slice(-21, -1).map((c) => c.low));
        prev.open = Number((priorLow * 1.001).toFixed(2));
        prev.close = Number((priorLow * 1.005).toFixed(2));
        prev.high = Number((prev.close * 1.001).toFixed(2));
        prev.low = Number((prev.open * 0.999).toFixed(2));

        last.open = Number((prev.close * 1.001).toFixed(2));
        last.close = Number((priorLow * 0.992).toFixed(2));
        last.high = Number((last.open * 1.001).toFixed(2));
        last.low = Number((last.close * 0.999).toFixed(2));
        last.volume = Math.round(last.volume * 1.9);
      } else if (mod === 3) {
        // Shooting Star / Upper Wick Rejection
        const mid = prev.close;
        last.open = Number((mid * 1.001).toFixed(2));
        last.close = Number((mid * 0.9985).toFixed(2));
        last.high = Number((mid * 1.009).toFixed(2));
        last.low = Number((last.close * 0.999).toFixed(2));
      } else if (mod === 4) {
        // Fresh EMA 8/13 Bullish Crossover acceleration
        for (let k = n - 12; k < n - 4; k += 1) {
          candles[k].close = Number((candles[k].close * 0.994).toFixed(2));
          candles[k].low = Math.min(candles[k].low, candles[k].close);
        }
        for (let k = n - 4; k < n; k += 1) {
          const prevC = candles[k - 1].close;
          candles[k].open = prevC;
          candles[k].close = Number((prevC * 1.0045).toFixed(2));
          candles[k].high = Number((candles[k].close * 1.0015).toFixed(2));
          candles[k].low = Number((prevC * 0.999).toFixed(2));
        }
        last.volume = Math.round(last.volume * 1.65);
      } else if (mod === 5) {
        // Fresh EMA 8/13 Bearish Crossover rollover
        for (let k = n - 12; k < n - 4; k += 1) {
          candles[k].close = Number((candles[k].close * 1.006).toFixed(2));
          candles[k].high = Math.max(candles[k].high, candles[k].close);
        }
        for (let k = n - 4; k < n; k += 1) {
          const prevC = candles[k - 1].close;
          candles[k].open = prevC;
          candles[k].close = Number((prevC * 0.9955).toFixed(2));
          candles[k].low = Number((candles[k].close * 0.9985).toFixed(2));
          candles[k].high = Number((prevC * 1.001).toFixed(2));
        }
        last.volume = Math.round(last.volume * 1.55);
      } else if (mod === 6) {
        // Bullish Engulfing near VWAP
        prev.open = Number((prev.close * 1.003).toFixed(2));
        prev.high = Math.max(prev.high, prev.open);
        last.open = Number((prev.close * 0.999).toFixed(2));
        last.close = Number((prev.open * 1.0025).toFixed(2));
        last.high = Number((last.close * 1.001).toFixed(2));
        last.low = Number((last.open * 0.999).toFixed(2));
      }
    }

    return {
      symbol: meta.symbol,
      name: meta.name,
      sectorId: meta.sectorId,
      sectorName: sectorNameById.get(meta.sectorId) || meta.sectorId,
      isFno: meta.isFno,
      universes: meta.universes,
      avgVolume: meta.avgVolume,
      quote,
      candles,
    };
  });

  const items = [...spotIndexItems, ...stockItems];

  return {
    available: true,
    freshness: 'DEMO',
    provider: 'demo-simulator',
    timeframe,
    benchmarkChangePercent: heatmap.benchmarkChangePercent,
    scannedCount: items.length,
    lastUpdated: new Date().toISOString(),
    items,
  };
}
