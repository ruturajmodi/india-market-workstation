import { FnoUnderlyingSpec, resolveFnoUnderlying } from '../config/fnoInstruments';
import { CandlesResponse, NormalizedCandle, Timeframe } from '../types/market';
import { OptionChainRow, OptionChainSnapshot, OptionLegQuote, OptionType } from '../types/options';
import { buildDemoBatchQuotes } from './demoMarketData';
import { calculateBlackScholes, classifyOiBuildup } from './optionsEngine';
import { roundToTick } from './signalEngine';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 1000000) + 17;
}

function formatYmd(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getLastWeekdayOfMonth(year: number, monthIdx: number, targetWeekday: number): Date {
  const lastDay = new Date(year, monthIdx + 1, 0);
  while (lastDay.getDay() !== targetWeekday) {
    lastDay.setDate(lastDay.getDate() - 1);
  }
  return lastDay;
}

/**
 * Generates upcoming Indian F&O expiry dates (Tuesday weekly for NIFTY 50,
 * Thursday weekly for SENSEX, and last Tuesday/Thursday monthly for other indices/stocks).
 */
export function getUpcomingExpiries(symbol: string, dynamicList?: FnoUnderlyingSpec[]): string[] {
  const spec = resolveFnoUnderlying(symbol, dynamicList);
  const now = new Date();
  const results: string[] = [];

  if (spec.weeklyExpiryWeekday !== null) {
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let attempts = 0;
    while (results.length < 5 && attempts < 60) {
      if (cursor.getDay() === spec.weeklyExpiryWeekday && cursor >= now) {
        results.push(formatYmd(cursor));
      }
      cursor.setDate(cursor.getDate() + 1);
      attempts += 1;
    }
  } else {
    // Monthly expiries (next 3 months, NSE Tuesday / BSE Thursday convention)
    const targetDay = spec.exchange === 'BSE' ? 4 : 2;
    for (let m = 0; m < 4 && results.length < 3; m += 1) {
      const candidate = getLastWeekdayOfMonth(now.getFullYear(), now.getMonth() + m, targetDay);
      if (candidate >= now) {
        results.push(formatYmd(candidate));
      }
    }
  }

  return results;
}

/**
 * Deterministic Black-Scholes-calibrated DEMO Option Chain for verification
 * without live broker credentials. Strictly tagged `DEMO`.
 */
export function buildDemoOptionChain(symbol: string, requestedExpiry?: string, dynamicList?: FnoUnderlyingSpec[]): OptionChainSnapshot {
  const spec = resolveFnoUnderlying(symbol, dynamicList);
  const expiries = getUpcomingExpiries(spec.symbol, dynamicList);
  const expiryDate = requestedExpiry && expiries.includes(requestedExpiry) ? requestedExpiry : expiries[0];

  const expMs = Date.parse(`${expiryDate}T10:00:00Z`);
  const dte = Number.isNaN(expMs)
    ? 4
    : Math.max(0.5, Number(((expMs - Date.now()) / (86400 * 1000)).toFixed(2)));

  const spotQuote = buildDemoBatchQuotes([spec.symbol])[spec.symbol];
  const spotPrice = spotQuote ? spotQuote.lastPrice : 24865.4;
  const spotChangePct = spotQuote ? spotQuote.changePercent : 0.64;

  const atmStrike = Math.round(spotPrice / spec.strikeStep) * spec.strikeStep;
  const baseIv = spec.kind === 'INDEX' ? 13.6 : 24.5;
  const rand = seededRandom(hashText(`${spec.symbol}:${expiryDate}`));

  const rows: OptionChainRow[] = [];
  const halfCount = 9; // 19 strikes centered around ATM

  for (let i = -halfCount; i <= halfCount; i += 1) {
    const strike = Number((atmStrike + i * spec.strikeStep).toFixed(2));
    if (strike <= 0) continue;

    // Realistic volatility smile + put skew
    const moneynessDist = Math.abs(i) / halfCount;
    const skew = i < 0 ? Math.abs(i) * 0.28 : i * 0.14;
    const ceIv = Number((baseIv + moneynessDist * 2.2 + skew * 0.6 + (rand() - 0.5) * 0.4).toFixed(2));
    const peIv = Number((baseIv + moneynessDist * 2.4 + skew + (rand() - 0.5) * 0.4).toFixed(2));

    const cePrevIv = Number((ceIv + (rand() - 0.45) * 0.8).toFixed(2));
    const pePrevIv = Number((peIv + (rand() - 0.45) * 0.8).toFixed(2));

    const ceBs = calculateBlackScholes(spotPrice, strike, dte, ceIv, 'CE');
    const peBs = calculateBlackScholes(spotPrice, strike, dte, peIv, 'PE');

    const prevSpot = spotPrice / (1 + spotChangePct / 100);
    const cePrevBs = calculateBlackScholes(prevSpot, strike, dte + 1, cePrevIv, 'CE');
    const pePrevBs = calculateBlackScholes(prevSpot, strike, dte + 1, pePrevIv, 'PE');

    const ceLtp = roundToTick(ceBs.price);
    const peLtp = roundToTick(peBs.price);
    const ceChg = Number((ceLtp - cePrevBs.price).toFixed(2));
    const peChg = Number((peLtp - pePrevBs.price).toFixed(2));

    // Realistic OI walls: Calls peak slightly above spot (resistance +2 to +4 steps), Puts peak slightly below (-2 to -4 steps)
    const oiScale = spec.kind === 'INDEX' ? 4200000 : 850000;
    const ceDistFromWall = Math.abs(i - 2.5);
    const peDistFromWall = Math.abs(i + 2.5);

    const ceOi = Math.round(oiScale * Math.exp(-0.18 * ceDistFromWall * ceDistFromWall) * (0.75 + rand() * 0.5));
    const peOi = Math.round(oiScale * Math.exp(-0.18 * peDistFromWall * peDistFromWall) * (0.75 + rand() * 0.5));

    const ceChgOi = Math.round(ceOi * ((rand() - 0.42) * 0.28));
    const peChgOi = Math.round(peOi * ((rand() - 0.34) * 0.32));

    const nearAtmFactor = Math.exp(-0.22 * i * i);
    const ceVol = Math.round(oiScale * 0.9 * nearAtmFactor * (0.6 + rand() * 1.1));
    const peVol = Math.round(oiScale * 0.95 * nearAtmFactor * (0.6 + rand() * 1.1));

    const ceSpread = Math.max(0.05, roundToTick(ceLtp * 0.004));
    const peSpread = Math.max(0.05, roundToTick(peLtp * 0.004));

    const callLeg: OptionLegQuote = {
      instrumentKey: `DEMO_${spec.symbol}_${expiryDate}_${strike}_CE`,
      strike,
      optionType: 'CE',
      ltp: ceLtp,
      change: ceChg,
      changePercent: cePrevBs.price > 0 ? Number(((ceChg / cePrevBs.price) * 100).toFixed(2)) : 0,
      volume: ceVol,
      oi: ceOi,
      prevOi: Math.max(0, ceOi - ceChgOi),
      changeInOi: ceChgOi,
      bid: roundToTick(Math.max(0.05, ceLtp - ceSpread)),
      ask: roundToTick(ceLtp + ceSpread),
      iv: ceIv,
      prevIv: cePrevIv,
      delta: ceBs.greeks.delta,
      gamma: ceBs.greeks.gamma,
      theta: ceBs.greeks.theta,
      vega: ceBs.greeks.vega,
      buildup: classifyOiBuildup(ceChg, ceChgOi),
    };

    const putLeg: OptionLegQuote = {
      instrumentKey: `DEMO_${spec.symbol}_${expiryDate}_${strike}_PE`,
      strike,
      optionType: 'PE',
      ltp: peLtp,
      change: peChg,
      changePercent: pePrevBs.price > 0 ? Number(((peChg / pePrevBs.price) * 100).toFixed(2)) : 0,
      volume: peVol,
      oi: peOi,
      prevOi: Math.max(0, peOi - peChgOi),
      changeInOi: peChgOi,
      bid: roundToTick(Math.max(0.05, peLtp - peSpread)),
      ask: roundToTick(peLtp + peSpread),
      iv: peIv,
      prevIv: pePrevIv,
      delta: peBs.greeks.delta,
      gamma: peBs.greeks.gamma,
      theta: peBs.greeks.theta,
      vega: peBs.greeks.vega,
      buildup: classifyOiBuildup(peChg, peChgOi),
    };

    rows.push({
      strike,
      isAtm: strike === atmStrike,
      call: callLeg,
      put: putLeg,
    });
  }

  return {
    available: true,
    underlying: spec.symbol,
    displayName: spec.displayName,
    exchange: spec.exchange,
    lotSize: spec.lotSize,
    strikeStep: spec.strikeStep,
    spotPrice,
    spotChangePercent: spotChangePct,
    expiryDate,
    availableExpiries: expiries,
    daysToExpiry: dte,
    freshness: 'DEMO',
    provider: 'demo-options-bsm',
    lastUpdated: new Date().toISOString(),
    rows,
  };
}

/**
 * Derives realistic option premium OHLCV candles synchronized to the underlying's
 * candles via Black-Scholes pricing for Phase 6D dual-chart analysis in DEMO mode.
 */
export function buildDemoOptionPremiumCandles(
  underlyingCandles: NormalizedCandle[],
  strike: number,
  optionType: OptionType,
  ivPercent: number,
  daysToExpiry: number,
  timeframe: Timeframe,
  contractLabel: string
): CandlesResponse {
  const n = underlyingCandles.length;
  const candles: NormalizedCandle[] = underlyingCandles.map((u, idx) => {
    const progress = n > 1 ? idx / (n - 1) : 1;
    const barDte = Math.max(0.2, daysToExpiry + (1 - progress) * 0.45);
    const barIv = Math.max(6, ivPercent + Math.sin(idx / 11) * 0.45);

    const o = calculateBlackScholes(u.open, strike, barDte, barIv, optionType).price;
    const c = calculateBlackScholes(u.close, strike, barDte, barIv, optionType).price;
    const pHigh = calculateBlackScholes(optionType === 'CE' ? u.high : u.low, strike, barDte, barIv, optionType).price;
    const pLow = calculateBlackScholes(optionType === 'CE' ? u.low : u.high, strike, barDte, barIv, optionType).price;

    const open = roundToTick(o);
    const close = roundToTick(c);
    const high = roundToTick(Math.max(open, close, pHigh));
    const low = roundToTick(Math.max(0.05, Math.min(open, close, pLow)));

    return {
      time: u.time,
      open,
      high,
      low,
      close,
      volume: Math.max(100, Math.round(u.volume * 0.22)),
    };
  });

  return {
    symbol: contractLabel,
    timeframe,
    candles,
    freshness: 'DEMO',
    provider: 'demo-options-bsm',
    lastUpdated: new Date().toISOString(),
  };
}
