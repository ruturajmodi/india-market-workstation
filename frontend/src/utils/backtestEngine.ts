import { formatIstTimestamp } from '../config/marketHours';
import { STRATEGY_LIBRARY, STRATEGY_MAP } from '../config/strategyLibrary';
import { DataFreshness, NormalizedCandle, Timeframe } from '../types/market';
import {
  BacktestConfig,
  BacktestMetrics,
  BacktestRunResult,
  BacktestTradeOutcome,
  EquityCurvePoint,
  SetupOutcomeSummaryRow,
  SignalOutcomeLabel,
} from '../types/backtesting';
import { SignalDirection, StrategyId } from '../types/signals';
import {
  calculateATR,
  calculateEMA,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from './indicators';
import {
  applyRealisticSlippage,
  calculateIndianEquityCharges,
} from './paperTradingEngine';
import { detectCandlestickPatterns } from './scannerEngine';
import { NSE_EQUITY_TICK_SIZE, roundToTick } from './signalEngine';

export const DEFAULT_BACKTEST_CONFIG: BacktestConfig = {
  strategyId: 'ALL_STRATEGIES',
  symbol: 'NIFTY 50',
  timeframe: '15m',
  startDate: '2026-10-01',
  endDate: '2026-12-18',
  directionFilter: 'BOTH',
  requireVwapAlignment: true,
  requireVolumeConfirmation: false,
  minVolumeRatio: 1.2,
  slAtrMult: 1.25,
  maxSlAtrMult: 2.5,
  tp1R: 1.5,
  tp2R: 2.5,
  tp3R: 3.5,
  tp1BookPct: 40,
  tp2BookPct: 30,
  tp3BookPct: 30,
  trailSlAfterT1: true,
  initialCapital: 500000,
  riskPerTradeRs: 2000,
  costMode: 'NSE_INTRADAY',
  customCostBps: 5,
  slippageBps: 5,
  intrabarPolicy: 'CONSERVATIVE_SL_FIRST',
  maxHoldingBars: 48,
};

function getIstDayKey(unixSec: number): string {
  return new Date((unixSec + 19800) * 1000).toISOString().slice(0, 10);
}

function getIstShortDate(isoUtc: string): string {
  const formatted = formatIstTimestamp(isoUtc);
  return formatted.split(' ')[0] || isoUtc.slice(0, 10);
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashText(str: string): number {
  let h = 5381;
  for (let i = 0; i < str.length; i += 1) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return (h % 900000) + 101;
}

const DEMO_START_PRICES: Record<string, number> = {
  'NIFTY 50': 24350,
  'BANK NIFTY': 52100,
  SENSEX: 80100,
  FINNIFTY: 24400,
  'MIDCAP NIFTY': 12600,
  RELIANCE: 1265,
  HDFCBANK: 1740,
  ICICIBANK: 1295,
  SBIN: 830,
  INFY: 1890,
  TCS: 4180,
  TATASTEEL: 158,
  'M&M': 3020,
  LT: 3640,
  BAJFINANCE: 7050,
};

/**
 * Generates deterministic multi-week DEMO OHLCV candles spanning [startDate, endDate]
 * aligned strictly to NSE/BSE IST market sessions (Mon–Fri, 09:15–15:30 IST).
 * Used ONLY when DEMO Preview Mode is explicitly enabled.
 */
export function buildDemoHistoricalRangeCandles(
  symbol: string,
  timeframe: Timeframe,
  startDate: string,
  endDate: string
): NormalizedCandle[] {
  const key = symbol.toUpperCase().trim();
  const basePrice = DEMO_START_PRICES[key] || 1450;
  const rand = seededRand(hashText(`${key}:${timeframe}:${startDate}:${endDate}`));

  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T23:59:59Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return [];
  }

  const tfMinutes: Record<Timeframe, number> = {
    '1m': 1,
    '3m': 3,
    '5m': 5,
    '15m': 15,
    '30m': 30,
    '1h': 60,
    '4h': 240,
    '1D': 1440,
    '1W': 10080,
    '1M': 43200,
  };
  const stepMin = tfMinutes[timeframe];

  // Collect trading weekdays in range (plus 12 warmup days prior so indicators initialize cleanly before startDate)
  const warmupStart = new Date(startMs - 16 * 86400000);
  const endObj = new Date(endMs);
  const tradingDays: Date[] = [];

  const cur = new Date(warmupStart.getTime());
  while (cur <= endObj) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      tradingDays.push(new Date(cur.getTime()));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  // Cap intraday days to keep browser backtests snappy (< 120ms) while covering up to ~1600 bars
  const maxDays =
    stepMin <= 5 ? 16 : stepMin <= 15 ? 45 : stepMin <= 30 ? 75 : stepMin <= 60 ? 120 : 365;
  const effectiveDays = tradingDays.slice(-maxDays);

  const candles: NormalizedCandle[] = [];
  let price = basePrice;
  let regimeDrift = 0;

  const volScale =
    stepMin <= 5 ? 0.0024 : stepMin <= 15 ? 0.0038 : stepMin <= 60 ? 0.0062 : 0.0135;

  for (let dIdx = 0; dIdx < effectiveDays.length; dIdx += 1) {
    const day = effectiveDays[dIdx];
    const y = day.getUTCFullYear();
    const m = day.getUTCMonth();
    const dd = day.getUTCDate();

    // Alternate realistic trending and mean-reverting regimes every ~5 days
    if (dIdx % 5 === 0) {
      regimeDrift = (rand() - 0.46) * 0.0018;
    }

    // Daily / Weekly / Monthly bars
    if (stepMin >= 1440) {
      if (stepMin === 10080 && day.getUTCDay() !== 1) continue;
      if (stepMin === 43200 && dd > 3) continue;
      // 09:15 IST = 03:45 UTC
      const ts = Math.floor(Date.UTC(y, m, dd, 3, 45, 0) / 1000);
      const open = roundToTick(price * (1 + (rand() - 0.5) * 0.006));
      const move = (rand() - 0.47) * price * volScale * 1.4 + price * regimeDrift * 2.5;
      const close = roundToTick(Math.max(10, open + move));
      const high = roundToTick(Math.max(open, close) + rand() * price * volScale * 0.75);
      const low = roundToTick(Math.max(5, Math.min(open, close) - rand() * price * volScale * 0.75));
      const vol = Math.round(1800000 + rand() * 3200000 * (Math.abs(move) / (price * 0.01) + 0.5));
      candles.push({ time: ts, open, high, low, close, volume: vol });
      price = close;
      continue;
    }

    // Intraday NSE session: 09:15 IST (03:45 UTC) to 15:30 IST (10:00 UTC) = 375 minutes
    const barsPerDay = Math.max(1, Math.floor(375 / stepMin));
    // Overnight gap
    price = roundToTick(Math.max(10, price * (1 + (rand() - 0.5) * 0.007)));

    for (let b = 0; b < barsPerDay; b += 1) {
      const minutesFromOpen = b * stepMin;
      const ts = Math.floor((Date.UTC(y, m, dd, 3, 45, 0) + minutesFromOpen * 60000) / 1000);
      const open = roundToTick(price);
      // Higher volatility in opening 30 min and closing 45 min
      const sessionBoost = minutesFromOpen < 30 || minutesFromOpen > 315 ? 1.45 : 1.0;
      const shock = (rand() - 0.485) * open * volScale * sessionBoost + open * regimeDrift * 0.32;
      const close = roundToTick(Math.max(10, open + shock));
      const wickUp = rand() * open * volScale * 0.55 * sessionBoost;
      const wickDown = rand() * open * volScale * 0.55 * sessionBoost;
      const high = roundToTick(Math.max(open, close) + wickUp);
      const low = roundToTick(Math.max(5, Math.min(open, close) - wickDown));
      const volSpike = Math.abs(close - open) > open * volScale * 0.75 ? 1.85 : 1.0;
      const volume = Math.round((140000 + rand() * 220000) * sessionBoost * volSpike);

      candles.push({ time: ts, open, high, low, close, volume });
      price = close;
    }
  }

  return candles.sort((a, b) => a.time - b.time);
}

interface BarTriggerCandidate {
  strategyId: StrategyId;
  direction: SignalDirection;
  structuralSlRef: number;
}

/**
 * Strictly causal strategy trigger detector on completed bar `i`.
 * Uses ONLY precomputed values at indices `<= i` (zero look-ahead bias, zero repainting).
 */
function detectCausalTriggersAtBar(
  i: number,
  candles: NormalizedCandle[],
  vwapArr: Array<number | undefined>,
  ema8Arr: Array<number | undefined>,
  ema13Arr: Array<number | undefined>,
  ema20Arr: Array<number | undefined>,
  rsiArr: Array<number | undefined>,
  atrArr: Array<number | undefined>,
  stDirArr: Array<1 | -1 | undefined>,
  orbMap: Map<string, { high: number; low: number; readyAfterIdx: number }>,
  avgVol20Arr: number[],
  targetStrategy: StrategyId | 'ALL_STRATEGIES'
): BarTriggerCandidate[] {
  if (i < 25) return [];

  const cur = candles[i];
  const prev = candles[i - 1];
  const vwap = vwapArr[i];
  const prevVwap = vwapArr[i - 1];
  const ema8 = ema8Arr[i];
  const prevEma8 = ema8Arr[i - 1];
  const ema13 = ema13Arr[i];
  const prevEma13 = ema13Arr[i - 1];
  const ema20 = ema20Arr[i];
  const rsi = rsiArr[i];
  const atr = atrArr[i];
  const stDir = stDirArr[i];

  if (
    vwap === undefined ||
    prevVwap === undefined ||
    ema8 === undefined ||
    prevEma8 === undefined ||
    ema13 === undefined ||
    prevEma13 === undefined ||
    ema20 === undefined ||
    rsi === undefined ||
    atr === undefined ||
    stDir === undefined
  ) {
    return [];
  }

  const allow = (id: StrategyId) => targetStrategy === 'ALL_STRATEGIES' || targetStrategy === id;
  const triggers: BarTriggerCandidate[] = [];

  const close = cur.close;
  const barRange = Math.max(cur.high - cur.low, 0.01);
  const body = Math.abs(cur.close - cur.open);
  const lowerWick = Math.min(cur.open, cur.close) - cur.low;
  const upperWick = cur.high - Math.max(cur.open, cur.close);
  const avgVol = avgVol20Arr[i] || 1;
  const volRatio = cur.volume / avgVol;

  // Prior 20-bar structure strictly from bars [i-20 .. i-1]
  let prior20High = -Infinity;
  let prior20Low = Infinity;
  for (let k = i - 20; k < i; k += 1) {
    if (candles[k].high > prior20High) prior20High = candles[k].high;
    if (candles[k].low < prior20Low) prior20Low = candles[k].low;
  }

  const dayKey = getIstDayKey(cur.time);
  const orb = orbMap.get(dayKey);
  const orbReady = Boolean(orb && i > orb.readyAfterIdx);

  // 1. VWAP Rejection
  if (allow('VWAP_REJECTION')) {
    if (cur.low <= vwap * 1.002 && close > vwap && lowerWick >= barRange * 0.38 && close >= cur.open) {
      triggers.push({ strategyId: 'VWAP_REJECTION', direction: 'BULLISH', structuralSlRef: cur.low });
    } else if (cur.high >= vwap * 0.998 && close < vwap && upperWick >= barRange * 0.38 && close <= cur.open) {
      triggers.push({ strategyId: 'VWAP_REJECTION', direction: 'BEARISH', structuralSlRef: cur.high });
    }
  }

  // 2. VWAP Breakout
  if (allow('VWAP_BREAKOUT')) {
    if (prev.close <= prevVwap && close > vwap && body >= barRange * 0.48 && volRatio >= 1.15) {
      triggers.push({ strategyId: 'VWAP_BREAKOUT', direction: 'BULLISH', structuralSlRef: Math.min(cur.low, vwap - atr * 0.4) });
    } else if (prev.close >= prevVwap && close < vwap && body >= barRange * 0.48 && volRatio >= 1.15) {
      triggers.push({ strategyId: 'VWAP_BREAKOUT', direction: 'BEARISH', structuralSlRef: Math.max(cur.high, vwap + atr * 0.4) });
    }
  }

  // 3. ORB Breakout
  if (allow('ORB_BREAKOUT') && orbReady && orb) {
    if (prev.close <= orb.high && close > orb.high && close > vwap && cur.close > cur.open) {
      triggers.push({ strategyId: 'ORB_BREAKOUT', direction: 'BULLISH', structuralSlRef: Math.max(orb.high - atr, cur.low) });
    }
  }

  // 4. ORB Breakdown
  if (allow('ORB_BREAKDOWN') && orbReady && orb) {
    if (prev.close >= orb.low && close < orb.low && close < vwap && cur.close < cur.open) {
      triggers.push({ strategyId: 'ORB_BREAKDOWN', direction: 'BEARISH', structuralSlRef: Math.min(orb.low + atr, cur.high) });
    }
  }

  // 5. EMA 8/13 Trend Continuation
  if (allow('EMA_8_13_CONTINUATION')) {
    if (prevEma8 <= prevEma13 && ema8 > ema13 && ema13 >= ema20 * 0.999 && stDir === 1 && close > ema8) {
      triggers.push({ strategyId: 'EMA_8_13_CONTINUATION', direction: 'BULLISH', structuralSlRef: Math.min(ema13, cur.low) });
    } else if (prevEma8 >= prevEma13 && ema8 < ema13 && ema13 <= ema20 * 1.001 && stDir === -1 && close < ema8) {
      triggers.push({ strategyId: 'EMA_8_13_CONTINUATION', direction: 'BEARISH', structuralSlRef: Math.max(ema13, cur.high) });
    }
  }

  // 6. EMA Pullback
  if (allow('EMA_PULLBACK')) {
    if (ema8 > ema13 && ema13 > ema20 && cur.low <= ema13 * 1.001 && cur.low >= ema20 * 0.995 && close > ema8 && close > cur.open) {
      triggers.push({ strategyId: 'EMA_PULLBACK', direction: 'BULLISH', structuralSlRef: Math.min(ema20, cur.low) });
    } else if (ema8 < ema13 && ema13 < ema20 && cur.high >= ema13 * 0.999 && cur.high <= ema20 * 1.005 && close < ema8 && close < cur.open) {
      triggers.push({ strategyId: 'EMA_PULLBACK', direction: 'BEARISH', structuralSlRef: Math.max(ema20, cur.high) });
    }
  }

  // 7. Support Breakout (Breakdown)
  if (allow('SUPPORT_BREAKOUT')) {
    if (prev.close >= prior20Low && close < prior20Low && volRatio >= 1.15) {
      triggers.push({ strategyId: 'SUPPORT_BREAKOUT', direction: 'BEARISH', structuralSlRef: Math.max(cur.high, prior20Low + atr * 0.5) });
    }
  }

  // 8. Resistance Rejection
  if (allow('RESISTANCE_REJECTION')) {
    if (cur.high >= prior20High * 0.998 && close < prior20High && upperWick >= barRange * 0.42 && close <= cur.open) {
      triggers.push({ strategyId: 'RESISTANCE_REJECTION', direction: 'BEARISH', structuralSlRef: cur.high });
    }
  }

  // 9. Volume Expansion Breakout
  if (allow('VOLUME_EXPANSION_BREAKOUT')) {
    if (volRatio >= 1.5 && close > prior20High && prev.close <= prior20High) {
      triggers.push({ strategyId: 'VOLUME_EXPANSION_BREAKOUT', direction: 'BULLISH', structuralSlRef: Math.min(cur.low, prior20High - atr * 0.5) });
    } else if (volRatio >= 1.5 && close < prior20Low && prev.close >= prior20Low) {
      triggers.push({ strategyId: 'VOLUME_EXPANSION_BREAKOUT', direction: 'BEARISH', structuralSlRef: Math.max(cur.high, prior20Low + atr * 0.5) });
    }
  }

  // 10. Momentum & Relative Strength (price momentum + RSI regime + EMA stack)
  if (allow('MOMENTUM_RS')) {
    const prevRsi = rsiArr[i - 1] ?? 50;
    if (prevRsi < 60 && rsi >= 60 && rsi <= 75 && close > vwap && ema8 > ema13 && stDir === 1) {
      triggers.push({ strategyId: 'MOMENTUM_RS', direction: 'BULLISH', structuralSlRef: Math.min(ema13, vwap) });
    } else if (prevRsi > 40 && rsi <= 40 && rsi >= 25 && close < vwap && ema8 < ema13 && stDir === -1) {
      triggers.push({ strategyId: 'MOMENTUM_RS', direction: 'BEARISH', structuralSlRef: Math.max(ema13, vwap) });
    }
  }

  // 11. Candlestick Reversal at Key Levels
  if (allow('CANDLESTICK_REVERSAL_KEY_LEVEL')) {
    const patterns = detectCandlestickPatterns(candles.slice(i - 2, i + 1));
    const nearSupport = Math.abs(close - prior20Low) / close <= 0.008 || Math.abs(close - vwap) / close <= 0.005;
    const nearResistance = Math.abs(close - prior20High) / close <= 0.008 || Math.abs(close - vwap) / close <= 0.005;
    if (patterns.bullishPattern && nearSupport) {
      triggers.push({ strategyId: 'CANDLESTICK_REVERSAL_KEY_LEVEL', direction: 'BULLISH', structuralSlRef: cur.low });
    } else if (patterns.bearishPattern && nearResistance) {
      triggers.push({ strategyId: 'CANDLESTICK_REVERSAL_KEY_LEVEL', direction: 'BEARISH', structuralSlRef: cur.high });
    }
  }

  return triggers;
}

/**
 * Pure, non-repainting, lookahead-free bar-by-bar backtest engine.
 * - Evaluates strategy triggers strictly on bar `i` close.
 * - Enters strictly on bar `i + 1` open + adverse slippage.
 * - Tracks exact MFE, MAE, and SL/TP1/TP2/TP3/No-Touch outcomes.
 * - Resolves simultaneous SL/TP touches conservatively (SL-First default) without ever assuming favourable ordering.
 */
export function runBacktest(
  allCandles: NormalizedCandle[],
  config: BacktestConfig,
  meta: { freshness: DataFreshness; provider: string }
): BacktestRunResult {
  const sorted = [...allCandles].sort((a, b) => a.time - b.time);
  const n = sorted.length;

  const startSec = Math.floor(Date.parse(`${config.startDate}T00:00:00Z`) / 1000) - 19800;
  const endSec = Math.floor(Date.parse(`${config.endDate}T23:59:59Z`) / 1000) - 19800;

  // Precompute strictly causal indicator arrays aligned by bar index
  const vwapMap = new Map(calculateVWAP(sorted).points.map((p) => [p.time, p.value]));
  const ema8Map = new Map(calculateEMA(sorted, 8).map((p) => [p.time, p.value]));
  const ema13Map = new Map(calculateEMA(sorted, 13).map((p) => [p.time, p.value]));
  const ema20Map = new Map(calculateEMA(sorted, 20).map((p) => [p.time, p.value]));
  const rsiMap = new Map(calculateRSI(sorted, 14).map((p) => [p.time, p.value]));
  const atrMap = new Map(calculateATR(sorted, 14).map((p) => [p.time, p.value]));
  const stMap = new Map(calculateSupertrend(sorted, 10, 3).map((p) => [p.time, p.direction]));

  const vwapArr = sorted.map((c) => vwapMap.get(c.time));
  const ema8Arr = sorted.map((c) => ema8Map.get(c.time));
  const ema13Arr = sorted.map((c) => ema13Map.get(c.time));
  const ema20Arr = sorted.map((c) => ema20Map.get(c.time));
  const rsiArr = sorted.map((c) => rsiMap.get(c.time));
  const atrArr = sorted.map((c) => atrMap.get(c.time));
  const stDirArr = sorted.map((c) => stMap.get(c.time));

  // Strictly causal trailing 20-bar volume average (bars [i-20 .. i-1])
  const avgVol20Arr: number[] = new Array(n).fill(1);
  let rollingVol = 0;
  for (let i = 0; i < n; i += 1) {
    if (i >= 20) {
      avgVol20Arr[i] = rollingVol / 20;
      rollingVol -= sorted[i - 20].volume;
    } else if (i > 0) {
      avgVol20Arr[i] = rollingVol / i;
    }
    rollingVol += sorted[i].volume;
  }

  // Strictly causal Opening Range per IST trading day (first 3 bars of each day; only usable at index > 3rd bar)
  const orbMap = new Map<string, { high: number; low: number; count: number; readyAfterIdx: number }>();
  for (let i = 0; i < n; i += 1) {
    const dk = getIstDayKey(sorted[i].time);
    const existing = orbMap.get(dk);
    if (!existing) {
      orbMap.set(dk, { high: sorted[i].high, low: sorted[i].low, count: 1, readyAfterIdx: i });
    } else if (existing.count < 3) {
      existing.high = Math.max(existing.high, sorted[i].high);
      existing.low = Math.min(existing.low, sorted[i].low);
      existing.count += 1;
      existing.readyAfterIdx = i;
    }
  }

  const outcomes: BacktestTradeOutcome[] = [];
  let equity = config.initialCapital;
  let nextAllowedSignalIdx = 25;
  let barsEvaluatedInRange = 0;

  // Normalize partial booking splits so they always sum to 100%
  const rawSplitSum = Math.max(1, config.tp1BookPct + config.tp2BookPct + config.tp3BookPct);
  const w1 = config.tp1BookPct / rawSplitSum;
  const w2 = config.tp2BookPct / rawSplitSum;
  const w3 = 1 - w1 - w2;

  for (let i = 25; i < n - 1; i += 1) {
    const sigBar = sorted[i];
    if (sigBar.time < startSec || sigBar.time > endSec) continue;
    barsEvaluatedInRange += 1;

    if (i < nextAllowedSignalIdx) continue;

    const candidates = detectCausalTriggersAtBar(
      i,
      sorted,
      vwapArr,
      ema8Arr,
      ema13Arr,
      ema20Arr,
      rsiArr,
      atrArr,
      stDirArr,
      orbMap,
      avgVol20Arr,
      config.strategyId
    );

    if (candidates.length === 0) continue;

    // Filter candidate by user entry conditions
    const chosen = candidates.find((cand) => {
      if (config.directionFilter !== 'BOTH' && cand.direction !== config.directionFilter) return false;
      const vwap = vwapArr[i];
      if (config.requireVwapAlignment && vwap !== undefined) {
        if (cand.direction === 'BULLISH' && sigBar.close < vwap) return false;
        if (cand.direction === 'BEARISH' && sigBar.close > vwap) return false;
      }
      if (config.requireVolumeConfirmation) {
        const volRatio = sigBar.volume / Math.max(avgVol20Arr[i], 1);
        if (volRatio < config.minVolumeRatio) return false;
      }
      return true;
    });

    if (!chosen) continue;

    // NON-REPAINTING ENTRY: enter strictly on NEXT bar's open (bar i+1) + adverse slippage
    const entryBarIdx = i + 1;
    const entryBar = sorted[entryBarIdx];
    const isBull = chosen.direction === 'BULLISH';
    const entrySide = isBull ? 'BUY' : 'SELL';
    const entryPrice = applyRealisticSlippage(entryBar.open, entrySide, config.slippageBps).fillPrice;

    const atr = Math.max(atrArr[i] ?? entryPrice * 0.005, entryPrice * 0.0015);
    const rawStructDist = isBull
      ? entryPrice - (chosen.structuralSlRef - atr * 0.15)
      : chosen.structuralSlRef + atr * 0.15 - entryPrice;

    const minDist = atr * Math.max(0.4, config.slAtrMult * 0.7);
    const maxDist = atr * Math.max(config.slAtrMult, config.maxSlAtrMult);
    const clampedDist = Math.min(maxDist, Math.max(minDist, rawStructDist > 0 ? rawStructDist : atr * config.slAtrMult));

    const originalSl = roundToTick(isBull ? entryPrice - clampedDist : entryPrice + clampedDist);
    const riskPerShare = Math.max(NSE_EQUITY_TICK_SIZE, Number(Math.abs(entryPrice - originalSl).toFixed(2)));

    const target1 = roundToTick(isBull ? entryPrice + riskPerShare * config.tp1R : entryPrice - riskPerShare * config.tp1R);
    const target2 = roundToTick(isBull ? entryPrice + riskPerShare * config.tp2R : entryPrice - riskPerShare * config.tp2R);
    const target3 = roundToTick(isBull ? entryPrice + riskPerShare * config.tp3R : entryPrice - riskPerShare * config.tp3R);

    const qtyByRisk = Math.floor(config.riskPerTradeRs / riskPerShare);
    const qtyByEquity = Math.floor(Math.max(equity, 0) / Math.max(entryPrice, 1));
    const quantity = Math.max(1, Math.min(qtyByRisk, qtyByEquity));

    // Walk forward from entryBarIdx to simulate realistic fills, MFE/MAE & simultaneous SL/TP resolution
    let currentSl = originalSl;
    let remainingQty = quantity;
    let realizedGross = 0;
    let totalCharges = 0;
    let weightedExitSum = 0;

    let tp1Hit = false;
    let tp2Hit = false;
    let tp3Hit = false;
    let slFirst = false;
    let ambiguousBarResolved = false;

    let maxFavPoints = 0;
    let maxAdvPoints = 0;
    let exitBarIdx = Math.min(n - 1, entryBarIdx + config.maxHoldingBars - 1);
    let exitNote = 'Max holding bars reached (time exit)';

    const computeLegCharges = (exitP: number, qty: number): number => {
      if (config.costMode === 'CUSTOM_BPS') {
        const turn = (entryPrice + exitP) * qty;
        return Number((turn * (config.customCostBps / 10000)).toFixed(2));
      }
      return calculateIndianEquityCharges(
        entryPrice,
        exitP,
        qty,
        isBull ? 'LONG' : 'SHORT',
        config.costMode === 'NSE_DELIVERY' ? 'DELIVERY' : 'INTRADAY'
      ).totalCharges;
    };

    const bookExit = (rawPrice: number, qty: number, applySlip: boolean) => {
      const actualQty = Math.min(qty, remainingQty);
      if (actualQty <= 0) return;
      const exitSide = isBull ? 'SELL' : 'BUY';
      const fillP = applySlip
        ? applyRealisticSlippage(rawPrice, exitSide, config.slippageBps).fillPrice
        : roundToTick(rawPrice);
      const gross = (isBull ? fillP - entryPrice : entryPrice - fillP) * actualQty;
      realizedGross += gross;
      totalCharges += computeLegCharges(fillP, actualQty);
      weightedExitSum += fillP * actualQty;
      remainingQty -= actualQty;
    };

    const maxBar = Math.min(n - 1, entryBarIdx + Math.max(1, config.maxHoldingBars) - 1);

    for (let j = entryBarIdx; j <= maxBar && remainingQty > 0; j += 1) {
      const bar = sorted[j];
      if (bar.time > endSec) {
        exitBarIdx = Math.max(entryBarIdx, j - 1);
        break;
      }

      // Update MFE & MAE from bar extremes
      const fav = isBull ? bar.high - entryPrice : entryPrice - bar.low;
      const adv = isBull ? entryPrice - bar.low : bar.high - entryPrice;
      if (fav > maxFavPoints) maxFavPoints = fav;
      if (adv > maxAdvPoints) maxAdvPoints = adv;

      const slTouched = isBull ? bar.low <= currentSl : bar.high >= currentSl;
      const t1Touched = !tp1Hit && (isBull ? bar.high >= target1 : bar.low <= target1);
      const t2Touched = !tp2Hit && (isBull ? bar.high >= target2 : bar.low <= target2);
      const t3Touched = !tp3Hit && (isBull ? bar.high >= target3 : bar.low <= target3);
      const anyTargetTouched = t1Touched || t2Touched || t3Touched;

      // EXPLICIT SIMULTANEOUS SL & TP RESOLUTION
      let resolveSlBeforeTp = true;
      if (slTouched && anyTargetTouched) {
        ambiguousBarResolved = true;
        if (config.intrabarPolicy === 'OPEN_PROXIMITY_HEURISTIC') {
          const nextTp = !tp1Hit ? target1 : !tp2Hit ? target2 : target3;
          const distToSl = Math.abs(bar.open - currentSl);
          const distToTp = Math.abs(bar.open - nextTp);
          // Heuristic only if explicitly opted in: whichever level is closer to bar open
          resolveSlBeforeTp = distToSl <= distToTp;
        } else {
          // Strict default: NEVER assume favourable outcome when intrabar ordering is unknown
          resolveSlBeforeTp = true;
        }
      }

      if (slTouched && (!anyTargetTouched || resolveSlBeforeTp)) {
        if (!tp1Hit) slFirst = true;
        bookExit(currentSl, remainingQty, true);
        exitBarIdx = j;
        exitNote = !tp1Hit
          ? ambiguousBarResolved
            ? 'Simultaneous SL/TP bar resolved conservatively as SL First'
            : 'Stop-Loss hit before any target'
          : 'Trailing/Stop-Loss hit on remaining position after partial booking';
        break;
      }

      // Process targets in sequential order T1 -> T2 -> T3
      if (t1Touched && remainingQty > 0) {
        tp1Hit = true;
        const q1 = Math.max(1, Math.round(quantity * w1));
        bookExit(target1, q1, false);
        if (config.trailSlAfterT1 && remainingQty > 0) {
          currentSl = entryPrice;
        }
      }

      if (t2Touched && remainingQty > 0) {
        tp2Hit = true;
        const q2 = Math.max(1, Math.round(quantity * w2));
        bookExit(target2, q2, false);
        if (config.trailSlAfterT1 && remainingQty > 0) {
          currentSl = target1;
        }
      }

      if (t3Touched && remainingQty > 0) {
        tp3Hit = true;
        bookExit(target3, remainingQty, false);
        exitBarIdx = j;
        exitNote = 'Full ladder completed at Target 3';
        break;
      }

      // If open proximity heuristic let TP1/TP2 fill first on an ambiguous bar, check trailing/SL on remainder
      if (slTouched && anyTargetTouched && !resolveSlBeforeTp && remainingQty > 0) {
        bookExit(currentSl, remainingQty, true);
        exitBarIdx = j;
        exitNote = 'Ambiguous bar: partial target booked, remainder exited at SL';
        break;
      }

      if (remainingQty === 0) {
        exitBarIdx = j;
        exitNote = tp3Hit ? 'Target 3 achieved' : tp2Hit ? 'Target 2 achieved' : 'Target 1 achieved';
        break;
      }
      exitBarIdx = j;
    }

    // Close any untouched / open remainder at final bar close
    const noTouch = !slFirst && !tp1Hit && !tp2Hit && !tp3Hit;
    if (remainingQty > 0) {
      const closeBar = sorted[exitBarIdx];
      bookExit(closeBar.close, remainingQty, true);
      if (noTouch) {
        exitNote = `Neither SL nor TP1 touched within ${exitBarIdx - entryBarIdx + 1} bars; closed at bar close`;
      }
    }

    const finalOutcome: SignalOutcomeLabel = slFirst
      ? 'SL_FIRST'
      : tp3Hit
      ? 'TP3'
      : tp2Hit
      ? 'TP2'
      : tp1Hit
      ? 'TP1'
      : 'NO_TOUCH';

    const grossPnl = Number(realizedGross.toFixed(2));
    const charges = Number(totalCharges.toFixed(2));
    const netPnl = Number((grossPnl - charges).toFixed(2));
    const avgExitPrice = Number((weightedExitSum / Math.max(quantity, 1)).toFixed(2));
    const rMultiple = Number((netPnl / Math.max(riskPerShare * quantity, 1)).toFixed(2));

    equity = Number((equity + netPnl).toFixed(2));
    const stratDef = STRATEGY_MAP[chosen.strategyId];
    const sigIso = new Date(sigBar.time * 1000).toISOString();
    const entIso = new Date(entryBar.time * 1000).toISOString();
    const extIso = new Date(sorted[exitBarIdx].time * 1000).toISOString();

    outcomes.push({
      id: `bt-${outcomes.length + 1}-${chosen.strategyId}-${sigBar.time}`,
      setup: `${stratDef.shortName} (${chosen.direction === 'BULLISH' ? 'Long' : 'Short'})`,
      strategyId: chosen.strategyId,
      strategyName: stratDef.name,
      symbol: config.symbol,
      timeframe: config.timeframe,
      direction: chosen.direction,
      signalTime: sigIso,
      entryTime: entIso,
      exitTime: extIso,
      signalDateIst: formatIstTimestamp(sigIso),
      entryPrice,
      exitPrice: avgExitPrice,
      stopLoss: originalSl,
      target1,
      target2,
      target3,
      quantity,
      mfePoints: Number(maxFavPoints.toFixed(2)),
      mfeR: Number((maxFavPoints / riskPerShare).toFixed(2)),
      maePoints: Number(maxAdvPoints.toFixed(2)),
      maeR: Number((maxAdvPoints / riskPerShare).toFixed(2)),
      slFirst,
      tp1Hit,
      tp2Hit,
      tp3Hit,
      noTouch,
      finalOutcome,
      ambiguousBarResolved,
      grossPnl,
      charges,
      netPnl,
      rMultiple,
      barsHeld: exitBarIdx - entryBarIdx + 1,
      exitNote,
    });

    // Prevent overlapping trades on the same instrument: next signal may only trigger after current exit
    nextAllowedSignalIdx = exitBarIdx + 1;
  }

  // Build Equity Curve & Drawdown
  const equityCurve: EquityCurvePoint[] = [
    {
      index: 0,
      timestamp: `${config.startDate}T03:45:00.000Z`,
      dateLabel: 'Start',
      equity: config.initialCapital,
      cumulativePnl: 0,
      drawdownRs: 0,
      drawdownPct: 0,
    },
  ];

  let runningEquity = config.initialCapital;
  let peakEquity = config.initialCapital;
  let maxDrawdownRs = 0;
  let maxDrawdownPct = 0;

  outcomes.forEach((o, idx) => {
    runningEquity = Number((runningEquity + o.netPnl).toFixed(2));
    if (runningEquity > peakEquity) peakEquity = runningEquity;
    const ddRs = Number((peakEquity - runningEquity).toFixed(2));
    const ddPct = peakEquity > 0 ? Number(((ddRs / peakEquity) * 100).toFixed(2)) : 0;
    if (ddRs > maxDrawdownRs) maxDrawdownRs = ddRs;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equityCurve.push({
      index: idx + 1,
      timestamp: o.exitTime,
      dateLabel: getIstShortDate(o.exitTime),
      equity: runningEquity,
      cumulativePnl: Number((runningEquity - config.initialCapital).toFixed(2)),
      drawdownRs: ddRs,
      drawdownPct: ddPct,
    });
  });

  // Compute Core Performance Metrics
  const totalTrades = outcomes.length;
  const winners = outcomes.filter((o) => o.netPnl > 0);
  const losers = outcomes.filter((o) => o.netPnl < 0);
  const breakevens = outcomes.filter((o) => o.netPnl === 0);

  const grossWinSum = winners.reduce((acc, o) => acc + o.netPnl, 0);
  const grossLossAbs = Math.abs(losers.reduce((acc, o) => acc + o.netPnl, 0));

  const grossPnl = Number(outcomes.reduce((acc, o) => acc + o.grossPnl, 0).toFixed(2));
  const totalCharges = Number(outcomes.reduce((acc, o) => acc + o.charges, 0).toFixed(2));
  const netPnl = Number(outcomes.reduce((acc, o) => acc + o.netPnl, 0).toFixed(2));

  const winRate = totalTrades > 0 ? Number(((winners.length / totalTrades) * 100).toFixed(1)) : 0;
  const avgProfit = winners.length > 0 ? Number((grossWinSum / winners.length).toFixed(2)) : 0;
  const avgLoss = losers.length > 0 ? Number((grossLossAbs / losers.length).toFixed(2)) : 0;
  const avgRewardRisk = avgLoss > 0 ? Number((avgProfit / avgLoss).toFixed(2)) : avgProfit > 0 ? 9.99 : 0;
  const profitFactor =
    grossLossAbs > 0 ? Number((grossWinSum / grossLossAbs).toFixed(2)) : grossWinSum > 0 ? null : 0;

  const expectancyRs = totalTrades > 0 ? Number((netPnl / totalTrades).toFixed(2)) : 0;
  const expectancyR =
    totalTrades > 0
      ? Number((outcomes.reduce((acc, o) => acc + o.rMultiple, 0) / totalTrades).toFixed(2))
      : 0;

  const metrics: BacktestMetrics = {
    totalTrades,
    winningTrades: winners.length,
    losingTrades: losers.length,
    breakevenTrades: breakevens.length,
    winRate,
    grossPnl,
    totalCharges,
    netPnl,
    profitFactor,
    avgRewardRisk,
    maxDrawdownRs,
    maxDrawdownPct,
    avgProfit,
    avgLoss,
    expectancyRs,
    expectancyR,
    endingEquity: runningEquity,
    returnPct:
      config.initialCapital > 0
        ? Number((((runningEquity - config.initialCapital) / config.initialCapital) * 100).toFixed(2))
        : 0,
    ambiguousBarsCount: outcomes.filter((o) => o.ambiguousBarResolved).length,
  };

  // Build Setup Outcome Summary Matrix: Setup | Signal | SL first | TP1 | TP2 | TP3 | No touch
  const bySetup = new Map<StrategyId, BacktestTradeOutcome[]>();
  for (const o of outcomes) {
    const arr = bySetup.get(o.strategyId) || [];
    arr.push(o);
    bySetup.set(o.strategyId, arr);
  }

  const setupSummary: SetupOutcomeSummaryRow[] = Array.from(bySetup.entries())
    .map(([stratId, rows]) => {
      const total = rows.length;
      const slFirstCount = rows.filter((r) => r.slFirst).length;
      const tp1Count = rows.filter((r) => r.tp1Hit).length;
      const tp2Count = rows.filter((r) => r.tp2Hit).length;
      const tp3Count = rows.filter((r) => r.tp3Hit).length;
      const noTouchCount = rows.filter((r) => r.noTouch).length;
      const wins = rows.filter((r) => r.netPnl > 0).length;
      const avgMfeR = Number((rows.reduce((a, r) => a + r.mfeR, 0) / Math.max(total, 1)).toFixed(2));
      const avgMaeR = Number((rows.reduce((a, r) => a + r.maeR, 0) / Math.max(total, 1)).toFixed(2));
      const sumNet = Number(rows.reduce((a, r) => a + r.netPnl, 0).toFixed(2));

      return {
        setup: STRATEGY_MAP[stratId]?.name || stratId,
        strategyId: stratId,
        totalSignals: total,
        slFirstCount,
        tp1Count,
        tp2Count,
        tp3Count,
        noTouchCount,
        winRatePct: total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 0,
        avgMfeR,
        avgMaeR,
        netPnl: sumNet,
      };
    })
    .sort((a, b) => b.totalSignals - a.totalSignals);

  const stratLabel =
    config.strategyId === 'ALL_STRATEGIES'
      ? `All ${STRATEGY_LIBRARY.length} Strategies`
      : STRATEGY_MAP[config.strategyId]?.name || config.strategyId;

  const policyNote =
    config.intrabarPolicy === 'CONSERVATIVE_SL_FIRST'
      ? 'Conservative SL-First Policy: Whenever both Stop-Loss and a Target fall within the same OHLC candle range (unknown intrabar sequence), Stop-Loss is strictly resolved first. Entry executes on bar i+1 Open + slippage (zero look-ahead / non-repainting).'
      : 'Open-Proximity Heuristic Policy (Non-Conservative): Simultaneous SL/TP bars are resolved by proximity to bar Open. Switch to Conservative SL-First for strict stress testing.';

  return {
    id: `btrun-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${config.symbol} · ${stratLabel} (${config.timeframe})`,
    createdAt: new Date().toISOString(),
    freshness: meta.freshness,
    provider: meta.provider,
    barsEvaluated: barsEvaluatedInRange,
    config: { ...config },
    metrics,
    setupSummary,
    outcomes,
    equityCurve,
    policyNote,
  };
}
