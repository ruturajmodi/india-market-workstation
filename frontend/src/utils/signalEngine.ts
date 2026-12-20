import { isSpotIndexSymbol } from '../config/nseUniverse';
import { STRATEGY_LIBRARY, STRATEGY_MAP } from '../config/strategyLibrary';
import {
  MarketSessionInfo,
  NormalizedCandle,
  ScannerRawItem,
  SupportResistanceLevel,
  Timeframe,
} from '../types/market';
import {
  ConfirmationPillarResult,
  RejectionCheckResult,
  SignalDirection,
  SignalEngineConfig,
  StrategyId,
  TradingSignal,
} from '../types/signals';
import {
  calculateATR,
  calculateEMA,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from './indicators';
import { computeOpeningRange, detectCandlestickPatterns } from './scannerEngine';
import { computeSupportResistanceLevels } from './stockAnalysisEngine';

export const NSE_EQUITY_TICK_SIZE = 0.05;

export function roundToTick(price: number, tickSize = NSE_EQUITY_TICK_SIZE): number {
  if (!Number.isFinite(price) || tickSize <= 0) return Number(price.toFixed(2));
  return Number((Math.round(price / tickSize) * tickSize).toFixed(2));
}

export function getHigherConfirmationTimeframe(tf: Timeframe): Timeframe {
  switch (tf) {
    case '1m':
      return '5m';
    case '3m':
    case '5m':
      return '15m';
    case '15m':
    case '30m':
      return '1h';
    case '1h':
      return '4h';
    case '4h':
      return '1D';
    case '1D':
      return '1W';
    case '1W':
    case '1M':
    default:
      return '1M';
  }
}

function tfToMinutes(tf: Timeframe): number {
  switch (tf) {
    case '1m': return 1;
    case '3m': return 3;
    case '5m': return 5;
    case '15m': return 15;
    case '30m': return 30;
    case '1h': return 60;
    case '4h': return 240;
    case '1D': return 1440;
    case '1W': return 10080;
    case '1M': return 43200;
  }
}

/**
 * Resamples base candles into higher confirmation timeframe bars without look-ahead bias.
 */
export function resampleCandlesToHigherTf(
  candles: NormalizedCandle[],
  baseTf: Timeframe,
  higherTf: Timeframe
): NormalizedCandle[] {
  const ratio = Math.max(1, Math.round(tfToMinutes(higherTf) / tfToMinutes(baseTf)));
  if (ratio <= 1 || candles.length < ratio * 3) return candles;

  const bucketSec = tfToMinutes(higherTf) * 60;
  const buckets = new Map<number, NormalizedCandle>();

  for (const c of candles) {
    const key = Math.floor(c.time / bucketSec) * bucketSec;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, { ...c, time: key });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

export interface MarketStructureState {
  trend: 'BULLISH' | 'BEARISH' | 'RANGING';
  recentSwingHigh: number;
  recentSwingLow: number;
  priorSwingHigh: number;
  priorSwingLow: number;
  detail: string;
}

export function evaluateMarketStructure(candles: NormalizedCandle[]): MarketStructureState {
  const n = candles.length;
  const recent = candles.slice(-15);
  const prior = candles.slice(-30, -15);

  const recentSwingHigh = Math.max(...recent.map((c) => c.high));
  const recentSwingLow = Math.min(...recent.map((c) => c.low));
  const priorSwingHigh = prior.length > 0 ? Math.max(...prior.map((c) => c.high)) : recentSwingHigh;
  const priorSwingLow = prior.length > 0 ? Math.min(...prior.map((c) => c.low)) : recentSwingLow;
  const lastClose = candles[n - 1]?.close ?? 0;

  if (recentSwingHigh > priorSwingHigh && recentSwingLow >= priorSwingLow * 0.998 && lastClose > recentSwingLow) {
    return {
      trend: 'BULLISH',
      recentSwingHigh,
      recentSwingLow,
      priorSwingHigh,
      priorSwingLow,
      detail: `Higher High (₹${recentSwingHigh.toFixed(2)}) & Higher Low (₹${recentSwingLow.toFixed(2)}) structure intact.`,
    };
  }

  if (recentSwingLow < priorSwingLow && recentSwingHigh <= priorSwingHigh * 1.002 && lastClose < recentSwingHigh) {
    return {
      trend: 'BEARISH',
      recentSwingHigh,
      recentSwingLow,
      priorSwingHigh,
      priorSwingLow,
      detail: `Lower High (₹${recentSwingHigh.toFixed(2)}) & Lower Low (₹${recentSwingLow.toFixed(2)}) structure intact.`,
    };
  }

  return {
    trend: 'RANGING',
    recentSwingHigh,
    recentSwingLow,
    priorSwingHigh,
    priorSwingLow,
    detail: `Consolidating between ₹${recentSwingLow.toFixed(2)} and ₹${recentSwingHigh.toFixed(2)}.`,
  };
}

interface StrategyTrigger {
  strategyId: StrategyId;
  direction: SignalDirection;
  triggerPrice: number;
  structuralInvalidation: number;
  triggerReason: string;
}

interface ComputedMetrics {
  candles: NormalizedCandle[];
  last: NormalizedCandle;
  prev: NormalizedCandle;
  vwap: number;
  prevVwap: number;
  ema8: number;
  prevEma8: number;
  ema13: number;
  prevEma13: number;
  ema20: number;
  ema50: number | null;
  rsi14: number;
  atr14: number;
  supertrendDir: 1 | -1;
  supertrendVal: number;
  orbHigh: number | null;
  orbLow: number | null;
  prior20High: number;
  prior20Low: number;
  barVolRatio: number;
  dailyVolRatio: number;
  relativeStrength: number;
  tradedValueCr: number;
  isSpotIndex: boolean;
  hasReportedVolume: boolean;
  bullishPattern: string | null;
  bearishPattern: string | null;
  srLevels: SupportResistanceLevel[];
  structure: MarketStructureState;
  htfTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  htfDetail: string;
}

function detectStrategyTriggers(m: ComputedMetrics, enabledSet: Set<StrategyId>): StrategyTrigger[] {
  const triggers: StrategyTrigger[] = [];
  const { last, prev } = m;
  const close = last.close;
  const barRange = Math.max(last.high - last.low, 0.01);
  const lowerWick = Math.min(last.open, last.close) - last.low;
  const upperWick = last.high - Math.max(last.open, last.close);
  const body = Math.abs(last.close - last.open);

  // 1. VWAP Rejection
  if (enabledSet.has('VWAP_REJECTION')) {
    const bullReject =
      last.low <= m.vwap * 1.0025 &&
      close > m.vwap &&
      lowerWick >= barRange * 0.35 &&
      close >= last.open;
    const bearReject =
      last.high >= m.vwap * 0.9975 &&
      close < m.vwap &&
      upperWick >= barRange * 0.35 &&
      close <= last.open;
    if (bullReject) {
      triggers.push({
        strategyId: 'VWAP_REJECTION',
        direction: 'BULLISH',
        triggerPrice: m.vwap,
        structuralInvalidation: last.low,
        triggerReason: `Bullish rejection wick off IST VWAP (₹${m.vwap.toFixed(2)}) closing strong at ₹${close.toFixed(2)}.`,
      });
    } else if (bearReject) {
      triggers.push({
        strategyId: 'VWAP_REJECTION',
        direction: 'BEARISH',
        triggerPrice: m.vwap,
        structuralInvalidation: last.high,
        triggerReason: `Bearish upper-wick rejection at IST VWAP (₹${m.vwap.toFixed(2)}) closing at ₹${close.toFixed(2)}.`,
      });
    }
  }

  // 2. VWAP Breakout
  if (enabledSet.has('VWAP_BREAKOUT')) {
    const bullBreak = prev.close <= m.prevVwap * 1.001 && close > m.vwap && body >= barRange * 0.45;
    const bearBreak = prev.close >= m.prevVwap * 0.999 && close < m.vwap && body >= barRange * 0.45;
    if (bullBreak) {
      triggers.push({
        strategyId: 'VWAP_BREAKOUT',
        direction: 'BULLISH',
        triggerPrice: m.vwap,
        structuralInvalidation: Math.min(last.low, m.vwap - m.atr14 * 0.5),
        triggerReason: `Decisive bullish candle crossed and closed above IST VWAP (₹${m.vwap.toFixed(2)}).`,
      });
    } else if (bearBreak) {
      triggers.push({
        strategyId: 'VWAP_BREAKOUT',
        direction: 'BEARISH',
        triggerPrice: m.vwap,
        structuralInvalidation: Math.max(last.high, m.vwap + m.atr14 * 0.5),
        triggerReason: `Decisive bearish candle broke and closed below IST VWAP (₹${m.vwap.toFixed(2)}).`,
      });
    }
  }

  // 3. ORB Breakout
  if (enabledSet.has('ORB_BREAKOUT') && m.orbHigh !== null) {
    if (close > m.orbHigh && close > m.vwap && last.close > last.open) {
      triggers.push({
        strategyId: 'ORB_BREAKOUT',
        direction: 'BULLISH',
        triggerPrice: m.orbHigh,
        structuralInvalidation: Math.max(m.orbHigh - m.atr14, m.vwap),
        triggerReason: `Price closed above Opening Range High (ORH ₹${m.orbHigh.toFixed(2)}) while holding above VWAP.`,
      });
    }
  }

  // 4. ORB Breakdown
  if (enabledSet.has('ORB_BREAKDOWN') && m.orbLow !== null) {
    if (close < m.orbLow && close < m.vwap && last.close < last.open) {
      triggers.push({
        strategyId: 'ORB_BREAKDOWN',
        direction: 'BEARISH',
        triggerPrice: m.orbLow,
        structuralInvalidation: Math.min(m.orbLow + m.atr14, m.vwap),
        triggerReason: `Price broke below Opening Range Low (ORL ₹${m.orbLow.toFixed(2)}) beneath session VWAP.`,
      });
    }
  }

  // 5. EMA 8/13 Trend Continuation
  if (enabledSet.has('EMA_8_13_CONTINUATION')) {
    const bullCont =
      m.ema8 > m.ema13 &&
      m.ema13 > m.ema20 &&
      close > m.ema8 &&
      m.supertrendDir === 1 &&
      (m.prevEma8 <= m.prevEma13 || (prev.close <= m.ema8 * 1.003 && close > prev.high));
    const bearCont =
      m.ema8 < m.ema13 &&
      m.ema13 < m.ema20 &&
      close < m.ema8 &&
      m.supertrendDir === -1 &&
      (m.prevEma8 >= m.prevEma13 || (prev.close >= m.ema8 * 0.997 && close < prev.low));
    if (bullCont) {
      triggers.push({
        strategyId: 'EMA_8_13_CONTINUATION',
        direction: 'BULLISH',
        triggerPrice: m.ema8,
        structuralInvalidation: Math.min(m.ema13, last.low),
        triggerReason: `Stacked bullish EMA 8/13/20 continuation with Supertrend bullish support.`,
      });
    } else if (bearCont) {
      triggers.push({
        strategyId: 'EMA_8_13_CONTINUATION',
        direction: 'BEARISH',
        triggerPrice: m.ema8,
        structuralInvalidation: Math.max(m.ema13, last.high),
        triggerReason: `Stacked bearish EMA 8/13/20 continuation under bearish Supertrend.`,
      });
    }
  }

  // 6. EMA Pullback
  if (enabledSet.has('EMA_PULLBACK')) {
    const bullPullback =
      m.ema8 > m.ema20 &&
      last.low <= m.ema13 * 1.002 &&
      last.low >= m.ema20 * 0.994 &&
      close > m.ema8 &&
      close >= last.open;
    const bearPullback =
      m.ema8 < m.ema20 &&
      last.high >= m.ema13 * 0.998 &&
      last.high <= m.ema20 * 1.006 &&
      close < m.ema8 &&
      close <= last.open;
    if (bullPullback) {
      triggers.push({
        strategyId: 'EMA_PULLBACK',
        direction: 'BULLISH',
        triggerPrice: m.ema13,
        structuralInvalidation: Math.min(m.ema20, last.low),
        triggerReason: `Controlled pullback tagged EMA 13/20 zone (₹${m.ema13.toFixed(2)}) and closed back above EMA 8.`,
      });
    } else if (bearPullback) {
      triggers.push({
        strategyId: 'EMA_PULLBACK',
        direction: 'BEARISH',
        triggerPrice: m.ema13,
        structuralInvalidation: Math.max(m.ema20, last.high),
        triggerReason: `Counter-trend bounce rejected EMA 13/20 zone (₹${m.ema13.toFixed(2)}) closing below EMA 8.`,
      });
    }
  }

  // 7. Support Breakout (Breakdown below established support)
  if (enabledSet.has('SUPPORT_BREAKOUT')) {
    const s1 = m.srLevels.find((l) => l.label === 'Support S1')?.price;
    const supportLevel = s1 !== undefined ? Math.max(m.prior20Low, s1) : m.prior20Low;
    if (close < m.prior20Low || (s1 !== undefined && prev.close >= s1 && close < s1)) {
      triggers.push({
        strategyId: 'SUPPORT_BREAKOUT',
        direction: 'BEARISH',
        triggerPrice: supportLevel,
        structuralInvalidation: Math.max(last.high, supportLevel + m.atr14 * 0.5),
        triggerReason: `Structural breakdown closing below key support (₹${supportLevel.toFixed(2)}).`,
      });
    }
  }

  // 8. Resistance Rejection
  if (enabledSet.has('RESISTANCE_REJECTION')) {
    const r1 = m.srLevels.find((l) => l.label === 'Resistance R1')?.price ?? m.prior20High;
    const testedRes =
      (last.high >= r1 * 0.997 || last.high >= m.prior20High * 0.997) &&
      close < r1 &&
      upperWick >= barRange * 0.38 &&
      close <= last.open;
    if (testedRes) {
      triggers.push({
        strategyId: 'RESISTANCE_REJECTION',
        direction: 'BEARISH',
        triggerPrice: r1,
        structuralInvalidation: last.high,
        triggerReason: `Rejection wick off overhead resistance (₹${r1.toFixed(2)}) closing lower at ₹${close.toFixed(2)}.`,
      });
    }
  }

  // 9. Volume / Range Expansion Breakout (uses Range-Momentum Expansion proxy for zero-volume Spot Indices)
  if (enabledSet.has('VOLUME_EXPANSION_BREAKOUT')) {
    const rangeExpansion = m.atr14 > 0 && barRange >= m.atr14 * 1.15 && body >= barRange * 0.52;
    const volSurge =
      m.isSpotIndex && !m.hasReportedVolume
        ? rangeExpansion
        : m.barVolRatio >= 1.4 || m.dailyVolRatio >= 1.45;
    if (volSurge && close > m.prior20High) {
      triggers.push({
        strategyId: 'VOLUME_EXPANSION_BREAKOUT',
        direction: 'BULLISH',
        triggerPrice: m.prior20High,
        structuralInvalidation: Math.min(last.low, m.prior20High - m.atr14 * 0.6),
        triggerReason: `Range breakout above 20-bar high (₹${m.prior20High.toFixed(2)}) with ${Math.max(m.barVolRatio, m.dailyVolRatio).toFixed(2)}x volume expansion.`,
      });
    } else if (volSurge && close < m.prior20Low) {
      triggers.push({
        strategyId: 'VOLUME_EXPANSION_BREAKOUT',
        direction: 'BEARISH',
        triggerPrice: m.prior20Low,
        structuralInvalidation: Math.max(last.high, m.prior20Low + m.atr14 * 0.6),
        triggerReason: `Range breakdown below 20-bar low (₹${m.prior20Low.toFixed(2)}) with ${Math.max(m.barVolRatio, m.dailyVolRatio).toFixed(2)}x volume expansion.`,
      });
    }
  }

  // 10. Momentum and Relative Strength
  if (enabledSet.has('MOMENTUM_RS')) {
    const bullRs =
      m.relativeStrength >= 0.75 &&
      m.rsi14 >= 58 &&
      m.rsi14 <= 76 &&
      close > m.vwap &&
      m.ema8 > m.ema13;
    const bearRs =
      m.relativeStrength <= -0.75 &&
      m.rsi14 <= 42 &&
      m.rsi14 >= 24 &&
      close < m.vwap &&
      m.ema8 < m.ema13;
    if (bullRs) {
      triggers.push({
        strategyId: 'MOMENTUM_RS',
        direction: 'BULLISH',
        triggerPrice: close,
        structuralInvalidation: Math.min(m.ema13, m.vwap),
        triggerReason: `Outperforming NIFTY 50 by +${m.relativeStrength.toFixed(2)}% with RSI(14) at ${m.rsi14.toFixed(1)} above VWAP.`,
      });
    } else if (bearRs) {
      triggers.push({
        strategyId: 'MOMENTUM_RS',
        direction: 'BEARISH',
        triggerPrice: close,
        structuralInvalidation: Math.max(m.ema13, m.vwap),
        triggerReason: `Underperforming NIFTY 50 by ${m.relativeStrength.toFixed(2)}% with RSI(14) at ${m.rsi14.toFixed(1)} below VWAP.`,
      });
    }
  }

  // 11. Candlestick Reversal at Key Levels
  if (enabledSet.has('CANDLESTICK_REVERSAL_KEY_LEVEL')) {
    const keyPrices = [m.vwap, ...m.srLevels.map((l) => l.price)];
    const nearKey = keyPrices.find((kp) => Math.abs(close - kp) / Math.max(close, 1) <= 0.0085 || (last.low <= kp && last.high >= kp));
    if (m.bullishPattern && nearKey !== undefined) {
      triggers.push({
        strategyId: 'CANDLESTICK_REVERSAL_KEY_LEVEL',
        direction: 'BULLISH',
        triggerPrice: nearKey,
        structuralInvalidation: last.low,
        triggerReason: `${m.bullishPattern} formed directly at key level ₹${nearKey.toFixed(2)}.`,
      });
    } else if (m.bearishPattern && nearKey !== undefined) {
      triggers.push({
        strategyId: 'CANDLESTICK_REVERSAL_KEY_LEVEL',
        direction: 'BEARISH',
        triggerPrice: nearKey,
        structuralInvalidation: last.high,
        triggerReason: `${m.bearishPattern} formed directly at key level ₹${nearKey.toFixed(2)}.`,
      });
    }
  }

  return triggers;
}

/**
 * Evaluates ATR-bounded, market-structure Stop-Loss and 3 Targets (T1, T2, T3)
 * considering nearest S/R, liquidity zones, risk multiples, and ₹0.05 tick size.
 */
function computeStructureAtrPlan(
  direction: SignalDirection,
  entryPrice: number,
  structuralInvalidation: number,
  m: ComputedMetrics,
  strategyDefaultMult: number,
  config: SignalEngineConfig
) {
  const atr = Math.max(m.atr14, entryPrice * 0.0015);
  const minDist = atr * config.minSlAtrMult;
  const maxDist = atr * config.maxSlAtrMult;
  const defaultDist = atr * strategyDefaultMult;

  const isBull = direction === 'BULLISH';
  const rawStructDist = isBull
    ? entryPrice - (structuralInvalidation - atr * 0.15)
    : (structuralInvalidation + atr * 0.15) - entryPrice;

  // Choose structural stop when sensible; otherwise blend with ATR bounds without forcing a fixed % for every stock
  let slDist = rawStructDist > 0 ? rawStructDist : defaultDist;
  let slBasis = 'Swing / S&R Structure + 0.15×ATR buffer';

  if (slDist < minDist) {
    slDist = minDist;
    slBasis = `ATR Floor (${config.minSlAtrMult}× ATR = ₹${minDist.toFixed(2)}) to avoid noise stop-out`;
  }

  const slTooWide = slDist > maxDist || (slDist / entryPrice) * 100 > 4.5;
  const stopLoss = roundToTick(isBull ? entryPrice - slDist : entryPrice + slDist);
  const actualRisk = Math.max(NSE_EQUITY_TICK_SIZE, Number(Math.abs(entryPrice - stopLoss).toFixed(2)));
  const riskPercent = Number(((actualRisk / entryPrice) * 100).toFixed(2));

  // Find opposing S/R levels to check headroom and calibrate realistic targets
  const opposingLevels = m.srLevels
    .filter((l) => (isBull ? l.price > entryPrice * 1.001 : l.price < entryPrice * 0.999))
    .sort((a, b) => (isBull ? a.price - b.price : b.price - a.price));

  const nearestOpposing = opposingLevels[0] || null;
  const headroomR = nearestOpposing ? Math.abs(nearestOpposing.price - entryPrice) / actualRisk : 99;
  // Opposing level blocks the trade if a major R1/R2/S1/S2/Swing wall sits closer than 1.05R
  const opposingBlocked = nearestOpposing !== null && headroomR < 1.05;

  // Target 1: 1.5R or aligned just before next S/R liquidity zone if >= 1.5R and <= 1.9R
  const r15 = isBull ? entryPrice + actualRisk * 1.5 : entryPrice - actualRisk * 1.5;
  const r25 = isBull ? entryPrice + actualRisk * 2.5 : entryPrice - actualRisk * 2.5;
  const r35 = isBull ? entryPrice + actualRisk * 3.5 : entryPrice - actualRisk * 3.5;

  let t1Raw = r15;
  let targetsBasis = 'Risk Multiples (1.5R / 2.5R / 3.5R)';
  if (nearestOpposing && headroomR >= config.minRiskRewardT1 && headroomR <= 2.1) {
    t1Raw = isBull ? nearestOpposing.price - atr * 0.08 : nearestOpposing.price + atr * 0.08;
    targetsBasis = `T1 front-runs ${nearestOpposing.label}; T2/T3 extend to 2.5R & 3.5R liquidity`;
  }

  const target1 = roundToTick(t1Raw);
  const target2 = roundToTick(r25);
  const target3 = roundToTick(r35);

  const rrT1 = Number((Math.abs(target1 - entryPrice) / actualRisk).toFixed(2));
  const rrT2 = Number((Math.abs(target2 - entryPrice) / actualRisk).toFixed(2));
  const rrT3 = Number((Math.abs(target3 - entryPrice) / actualRisk).toFixed(2));

  const zoneHalf = Math.max(NSE_EQUITY_TICK_SIZE, atr * 0.15);
  const entryZoneLow = roundToTick(entryPrice - zoneHalf);
  const entryZoneHigh = roundToTick(entryPrice + zoneHalf);

  return {
    entryPrice: roundToTick(entryPrice),
    entryZoneLow,
    entryZoneHigh,
    stopLoss,
    target1,
    target2,
    target3,
    riskPerShare: actualRisk,
    riskPercent,
    rrT1,
    rrT2,
    rrT3,
    slTooWide,
    slBasis,
    targetsBasis,
    nearestOpposing,
    headroomR: Number(headroomR.toFixed(2)),
    opposingBlocked,
  };
}

export interface EvaluateEngineOptions {
  items: ScannerRawItem[];
  timeframe: Timeframe;
  benchmarkChangePercent: number;
  sessionInfo: MarketSessionInfo;
  config: SignalEngineConfig;
  isDemoMode: boolean;
  existingActiveDedupKeys?: Set<string>;
}

/**
 * Core deterministic Phase 4 Signal Engine.
 * Independently testable pure function: takes normalized candle+quote items and returns
 * separated Confirmed, Provisional, and Rejected signals with full audit trails.
 */
export function evaluateSignalEngine(options: EvaluateEngineOptions): TradingSignal[] {
  const {
    items,
    timeframe,
    benchmarkChangePercent,
    sessionInfo,
    config,
    isDemoMode,
    existingActiveDedupKeys = new Set<string>(),
  } = options;

  const higherTf = getHigherConfirmationTimeframe(timeframe);
  const enabledSet = new Set<StrategyId>(config.enabledStrategies);
  const runDedup = new Set<string>(existingActiveDedupKeys);
  const nowIso = new Date().toISOString();
  const output: TradingSignal[] = [];

  for (const item of items) {
    const { candles, quote } = item;
    if (!candles || candles.length < 30) continue;

    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];

    const vwapPts = calculateVWAP(candles).points;
    const ema8Pts = calculateEMA(candles, 8);
    const ema13Pts = calculateEMA(candles, 13);
    const ema20Pts = calculateEMA(candles, 20);
    const ema50Pts = calculateEMA(candles, 50);
    const rsiPts = calculateRSI(candles, 14);
    const atrPts = calculateATR(candles, 14);
    const stPts = calculateSupertrend(candles, 10, 3);

    const vwap = vwapPts[vwapPts.length - 1]?.value;
    const prevVwap = vwapPts[vwapPts.length - 2]?.value ?? vwap;
    const ema8 = ema8Pts[ema8Pts.length - 1]?.value;
    const prevEma8 = ema8Pts[ema8Pts.length - 2]?.value ?? ema8;
    const ema13 = ema13Pts[ema13Pts.length - 1]?.value;
    const prevEma13 = ema13Pts[ema13Pts.length - 2]?.value ?? ema13;
    const ema20 = ema20Pts[ema20Pts.length - 1]?.value;
    const ema50 = ema50Pts[ema50Pts.length - 1]?.value ?? null;
    const rsi14 = rsiPts[rsiPts.length - 1]?.value;
    const atr14 = atrPts[atrPts.length - 1]?.value;
    const stLast = stPts[stPts.length - 1];

    if (
      vwap === undefined ||
      ema8 === undefined ||
      ema13 === undefined ||
      ema20 === undefined ||
      rsi14 === undefined ||
      atr14 === undefined ||
      !stLast
    ) {
      continue;
    }

    // Higher-timeframe trend derivation
    const htfCandles = resampleCandlesToHigherTf(candles, timeframe, higherTf);
    const htfEma8 = calculateEMA(htfCandles, 8);
    const htfEma20 = calculateEMA(htfCandles, 20);
    const htfLastClose = htfCandles[htfCandles.length - 1]?.close ?? last.close;
    const htfE8 = htfEma8[htfEma8.length - 1]?.value;
    const htfE20 = htfEma20[htfEma20.length - 1]?.value;

    let htfTrend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
    let htfDetail = `${higherTf} trend neutral`;
    if (htfE8 !== undefined && htfE20 !== undefined) {
      if (htfLastClose > htfE20 && htfE8 > htfE20) {
        htfTrend = 'BULLISH';
        htfDetail = `${higherTf} bullish (Close > EMA8 > EMA20).`;
      } else if (htfLastClose < htfE20 && htfE8 < htfE20) {
        htfTrend = 'BEARISH';
        htfDetail = `${higherTf} bearish (Close < EMA8 < EMA20).`;
      } else {
        htfDetail = `${higherTf} mixed (EMA8 ₹${htfE8.toFixed(2)} vs EMA20 ₹${htfE20.toFixed(2)}).`;
      }
    }

    const trailing20 = candles.slice(-21, -1);
    const prior20High = Math.max(...trailing20.map((c) => c.high));
    const prior20Low = Math.min(...trailing20.map((c) => c.low));
    const avgBarVol = trailing20.reduce((acc, c) => acc + c.volume, 0) / Math.max(trailing20.length, 1);
    const barVolRatio = avgBarVol > 0 ? Number((last.volume / avgBarVol).toFixed(2)) : 1;
    const dailyVolRatio = item.avgVolume > 0 ? Number((quote.volume / item.avgVolume).toFixed(2)) : 1;
    const relativeStrength = Number((quote.changePercent - benchmarkChangePercent).toFixed(2));
    const tradedValueCr = Number(((quote.lastPrice * quote.volume) / 1e7).toFixed(2));
    const { orbHigh, orbLow } = computeOpeningRange(candles);
    const { bullishPattern, bearishPattern } = detectCandlestickPatterns(candles);
    const srLevels = computeSupportResistanceLevels(candles);
    const structure = evaluateMarketStructure(candles);
    const isSpotIndex = Boolean(item.isSpotIndex || isSpotIndexSymbol(item.symbol) || item.sectorId === 'INDEX');
    const hasReportedVolume = quote.volume > 0 || last.volume > 0;

    const metrics: ComputedMetrics = {
      candles,
      last,
      prev,
      vwap,
      prevVwap,
      ema8,
      prevEma8,
      ema13,
      prevEma13,
      ema20,
      ema50,
      rsi14,
      atr14,
      supertrendDir: stLast.direction,
      supertrendVal: stLast.value,
      orbHigh,
      orbLow,
      prior20High,
      prior20Low,
      barVolRatio,
      dailyVolRatio,
      relativeStrength,
      tradedValueCr,
      isSpotIndex,
      hasReportedVolume,
      bullishPattern,
      bearishPattern,
      srLevels,
      structure,
      htfTrend,
      htfDetail,
    };

    const triggers = detectStrategyTriggers(metrics, enabledSet);
    if (triggers.length === 0) continue;

    // Check data staleness (> 20 min old in live mode, or UNAVAILABLE freshness)
    const quoteAgeMs = Math.max(0, Date.now() - Date.parse(quote.timestamp));
    const isStale = quote.freshness === 'UNAVAILABLE' || (!isDemoMode && quoteAgeMs > 25 * 60 * 1000);

    for (const trig of triggers) {
      const strat = STRATEGY_MAP[trig.strategyId];
      const isBull = trig.direction === 'BULLISH';
      const entryRef = last.close;

      const plan = computeStructureAtrPlan(
        trig.direction,
        entryRef,
        trig.structuralInvalidation,
        metrics,
        strat.defaultSlAtrMult,
        config
      );

      // Evaluate all 10 Confirmation Pillars (10 points each = 100 max)
      const atrPct = (atr14 / Math.max(entryRef, 1)) * 100;
      const barRange = Math.max(last.high - last.low, 0.01);
      const closePos = (last.close - last.low) / barRange;
      const candleConfirmed = isBull
        ? closePos >= 0.62 || Boolean(bullishPattern)
        : closePos <= 0.38 || Boolean(bearishPattern);

      const bodySize = Math.abs(last.close - last.open);
      const spotRangeExpansion = atr14 > 0 && barRange >= atr14 * 0.95 && bodySize >= barRange * 0.45;
      const volumeConfirmed =
        isSpotIndex && !hasReportedVolume
          ? spotRangeExpansion
          : barVolRatio >= 1.2 || dailyVolRatio >= 1.25;
      const vwapAligned = isBull ? entryRef > vwap : entryRef < vwap;
      const emaAligned = isBull ? ema8 > ema13 && ema13 >= ema20 * 0.999 : ema8 < ema13 && ema13 <= ema20 * 1.001;
      const isNiftyBenchmark = item.symbol.toUpperCase() === 'NIFTY 50';
      const rsAligned = isNiftyBenchmark
        ? isBull
          ? quote.changePercent >= 0.2
          : quote.changePercent <= -0.2
        : isBull
        ? relativeStrength >= 0.25
        : relativeStrength <= -0.25;
      const structureAligned = isBull ? structure.trend !== 'BEARISH' : structure.trend !== 'BULLISH';
      const htfAligned = isBull ? htfTrend === 'BULLISH' : htfTrend === 'BEARISH';
      const atrHealthy = atrPct >= 0.15 && atrPct <= 3.8;
      const rrFeasible = plan.rrT1 >= config.minRiskRewardT1;

      const confirmations: ConfirmationPillarResult[] = [
        {
          key: 'HTF_TREND',
          label: `Higher-TF Trend (${higherTf})`,
          passed: htfAligned,
          points: htfAligned ? 10 : htfTrend === 'NEUTRAL' ? 4 : 0,
          maxPoints: 10,
          detail: htfDetail,
        },
        {
          key: 'MARKET_STRUCTURE',
          label: 'Market Structure',
          passed: structureAligned,
          points: structure.trend === (isBull ? 'BULLISH' : 'BEARISH') ? 10 : structure.trend === 'RANGING' ? 5 : 0,
          maxPoints: 10,
          detail: structure.detail,
        },
        {
          key: 'VWAP_POSITION',
          label: 'VWAP Position',
          passed: vwapAligned,
          points: vwapAligned ? 10 : 0,
          maxPoints: 10,
          detail: `Close ₹${entryRef.toFixed(2)} is ${entryRef >= vwap ? 'above' : 'below'} IST ${isSpotIndex && !hasReportedVolume ? 'VWAP Proxy' : 'VWAP'} ₹${vwap.toFixed(2)}.`,
        },
        {
          key: 'EMA_ALIGNMENT',
          label: 'EMA 8/13/20 Alignment',
          passed: emaAligned,
          points: emaAligned ? 10 : (isBull ? ema8 > ema13 : ema8 < ema13) ? 5 : 0,
          maxPoints: 10,
          detail: `EMA8 ₹${ema8.toFixed(2)} · EMA13 ₹${ema13.toFixed(2)} · EMA20 ₹${ema20.toFixed(2)}.`,
        },
        {
          key: 'VOLUME_CONFIRMATION',
          label: isSpotIndex && !hasReportedVolume ? 'Momentum / Range Expansion' : 'Volume Participation',
          passed: volumeConfirmed,
          points: volumeConfirmed ? 10 : isSpotIndex && !hasReportedVolume ? 5 : barVolRatio >= 0.95 ? 4 : 0,
          maxPoints: 10,
          detail:
            isSpotIndex && !hasReportedVolume
              ? `Spot Index range ${(barRange / Math.max(atr14, 0.01)).toFixed(2)}× ATR · Body ${((bodySize / barRange) * 100).toFixed(0)}% (zero spot cash volume).`
              : `Bar volume ${barVolRatio.toFixed(2)}x trailing avg · Daily ${dailyVolRatio.toFixed(2)}x baseline.`,
        },
        {
          key: 'RELATIVE_STRENGTH',
          label: isNiftyBenchmark ? 'Benchmark Intraday Trend' : 'Relative Strength vs NIFTY',
          passed: rsAligned,
          points: rsAligned ? 10 : isNiftyBenchmark ? 5 : Math.abs(relativeStrength) < 0.25 ? 4 : 0,
          maxPoints: 10,
          detail: isNiftyBenchmark
            ? `NIFTY 50 intraday move ${quote.changePercent >= 0 ? '+' : ''}${quote.changePercent.toFixed(2)}%.`
            : `RS spread ${relativeStrength >= 0 ? '+' : ''}${relativeStrength.toFixed(2)}% vs NIFTY 50.`,
        },
        {
          key: 'KEY_SR_HEADROOM',
          label: 'Nearby S/R Headroom',
          passed: !plan.opposingBlocked,
          points: !plan.opposingBlocked ? 10 : 0,
          maxPoints: 10,
          detail: plan.nearestOpposing
            ? `Next opposing ${plan.nearestOpposing.label} at ₹${plan.nearestOpposing.price.toFixed(2)} (${plan.headroomR}R headroom).`
            : 'Clear headroom above/below immediate pivot structure.',
        },
        {
          key: 'ATR_VOLATILITY',
          label: 'ATR & Volatility Regime',
          passed: atrHealthy,
          points: atrHealthy ? 10 : 3,
          maxPoints: 10,
          detail: `ATR(14) = ₹${atr14.toFixed(2)} (${atrPct.toFixed(2)}% of price).`,
        },
        {
          key: 'CANDLE_CONFIRMATION',
          label: 'Candle Confirmation',
          passed: candleConfirmed,
          points: candleConfirmed ? 10 : 3,
          maxPoints: 10,
          detail: isBull
            ? bullishPattern || `Candle closed in upper ${(closePos * 100).toFixed(0)}% of bar range.`
            : bearishPattern || `Candle closed in lower ${((1 - closePos) * 100).toFixed(0)}% of bar range.`,
        },
        {
          key: 'RR_FEASIBILITY',
          label: 'Risk / Reward Feasibility',
          passed: rrFeasible,
          points: rrFeasible ? 10 : 0,
          maxPoints: 10,
          detail: `T1 R:R = 1:${plan.rrT1} (min required 1:${config.minRiskRewardT1}).`,
        },
      ];

      const qualityScore = confirmations.reduce((acc, c) => acc + c.points, 0);
      const qualityGrade: TradingSignal['qualityGrade'] =
        qualityScore >= 85 ? 'A+' : qualityScore >= 75 ? 'A' : qualityScore >= 60 ? 'B' : 'C';

      // Evaluate all 10 Mandatory Rejection Checklist Gates
      const extensionAtr = Math.abs(entryRef - trig.triggerPrice) / Math.max(atr14, 0.01);
      const entryExtended = extensionAtr > config.maxEntryExtensionAtr;
      const unsuitableLiquidity = isSpotIndex ? false : tradedValueCr < config.minTradedValueCr || quote.volume < 50000;
      const missingRequiredVolume = strat.requiresVolumeConfirmation && !volumeConfirmed;
      const setupInvalidated = isBull ? entryRef <= plan.stopLoss : entryRef >= plan.stopLoss;
      const marketClosedRejected = !isDemoMode && config.enforceMarketHoursLive && !sessionInfo.isTradingOpen;

      const dedupKey = `${item.symbol}:${trig.strategyId}:${trig.direction}:${timeframe}`;
      const isDuplicate = runDedup.has(dedupKey);

      const rejectionChecklist: RejectionCheckResult[] = [
        {
          code: 'STALE_DATA',
          label: 'Data Freshness',
          failed: isStale,
          detail: isStale ? 'Market quote is stale or UNAVAILABLE.' : `Data fresh (${quote.freshness}).`,
        },
        {
          code: 'UNSUITABLE_LIQUIDITY',
          label: 'Liquidity & Turnover',
          failed: unsuitableLiquidity,
          detail: isSpotIndex
            ? 'Spot Index — benchmark derivatives liquidity exempt from equity cash-volume threshold.'
            : unsuitableLiquidity
            ? `Traded value ₹${tradedValueCr} Cr below minimum ₹${config.minTradedValueCr} Cr.`
            : `Liquid turnover ₹${tradedValueCr.toLocaleString('en-IN')} Cr.`,
        },
        {
          code: 'ENTRY_EXTENDED',
          label: 'Entry Extension Guard',
          failed: entryExtended,
          detail: entryExtended
            ? `Price is ${extensionAtr.toFixed(2)}× ATR away from trigger (max ${config.maxEntryExtensionAtr}× ATR).`
            : `Within ${extensionAtr.toFixed(2)}× ATR of trigger level.`,
        },
        {
          code: 'SL_TOO_WIDE',
          label: 'Stop-Loss Width Cap',
          failed: plan.slTooWide,
          detail: plan.slTooWide
            ? `Stop distance ₹${plan.riskPerShare} (${plan.riskPercent}%) exceeds ${config.maxSlAtrMult}× ATR cap.`
            : `Stop width ₹${plan.riskPerShare} (${plan.riskPercent}%) within ATR limits.`,
        },
        {
          code: 'INADEQUATE_RR',
          label: 'Minimum Risk/Reward',
          failed: !rrFeasible,
          detail: !rrFeasible
            ? `T1 R:R of 1:${plan.rrT1} is below minimum 1:${config.minRiskRewardT1}.`
            : `T1 R:R = 1:${plan.rrT1} satisfies minimum 1:${config.minRiskRewardT1}.`,
        },
        {
          code: 'OPPOSING_LEVEL_BLOCK',
          label: 'Opposing Level Block',
          failed: plan.opposingBlocked,
          detail: plan.opposingBlocked && plan.nearestOpposing
            ? `${plan.nearestOpposing.label} at ₹${plan.nearestOpposing.price} blocks trade (${plan.headroomR}R headroom).`
            : 'No immediate opposing S/R wall blocking T1.',
        },
        {
          code: 'MISSING_VOLUME',
          label: 'Volume Confirmation',
          failed: missingRequiredVolume,
          detail: missingRequiredVolume
            ? `${strat.name} requires volume expansion (bar ${barVolRatio}x, daily ${dailyVolRatio}x).`
            : `Volume gate passed (${Math.max(barVolRatio, dailyVolRatio).toFixed(2)}x).`,
        },
        {
          code: 'SETUP_INVALIDATED',
          label: 'Structure / Invalidation',
          failed: setupInvalidated,
          detail: setupInvalidated
            ? 'Price has already breached stop-loss / structural invalidation.'
            : 'Setup structure valid and unbreached.',
        },
        {
          code: 'MARKET_CLOSED',
          label: 'Market Session Active',
          failed: marketClosedRejected,
          detail: marketClosedRejected
            ? `NSE/BSE session is ${sessionInfo.label} — live signal generation gated.`
            : isDemoMode
            ? 'DEMO simulation mode active (live session gate bypassed with DEMO tag).'
            : `Regular NSE/BSE session active (${sessionInfo.label}).`,
        },
        {
          code: 'DUPLICATE_SIGNAL',
          label: 'Duplicate Active Guard',
          failed: isDuplicate,
          detail: isDuplicate
            ? `Active signal already exists for ${dedupKey}.`
            : 'Unique active setup.',
        },
      ];

      const failedGates = rejectionChecklist.filter((g) => g.failed);
      const supportingReasons = [
        trig.triggerReason,
        ...confirmations.filter((c) => c.passed).map((c) => `${c.label}: ${c.detail}`),
      ];
      const rejectionReasons = failedGates.map((g) => `${g.label}: ${g.detail}`);

      // Determine strict separation: CONFIRMED vs PROVISIONAL vs REJECTED
      // Hard safety failures always force REJECTED
      const hardRejectCodes = new Set([
        'STALE_DATA',
        'UNSUITABLE_LIQUIDITY',
        'ENTRY_EXTENDED',
        'SL_TOO_WIDE',
        'INADEQUATE_RR',
        'OPPOSING_LEVEL_BLOCK',
        'SETUP_INVALIDATED',
        'MARKET_CLOSED',
        'DUPLICATE_SIGNAL',
      ]);
      const hasHardFailure = failedGates.some((g) => hardRejectCodes.has(g.code));

      let status: TradingSignal['status'];
      let isProvisional = false;

      if (hasHardFailure) {
        status = 'REJECTED';
      } else if (!missingRequiredVolume && qualityScore >= config.minConfirmedScore) {
        status = 'CONFIRMED';
        runDedup.add(dedupKey);
      } else if (qualityScore >= config.minProvisionalScore) {
        // Early provisional alert: passes hard risk/safety gates, awaiting higher confluence or volume confirmation
        status = 'PROVISIONAL';
        isProvisional = true;
        if (missingRequiredVolume) {
          rejectionReasons.push('Awaiting volume expansion confirmation before promotion to Confirmed.');
        } else {
          rejectionReasons.push(
            `Quality score ${qualityScore}/100 is below Confirmed threshold (${config.minConfirmedScore}); held as Provisional Early Alert.`
          );
        }
      } else {
        status = 'REJECTED';
        rejectionReasons.push(
          `Quality score ${qualityScore}/100 is below minimum provisional threshold (${config.minProvisionalScore}).`
        );
      }

      output.push({
        id: `sig-${item.symbol}-${trig.strategyId}-${timeframe}-${Date.now()}-${output.length}`,
        dedupKey,
        symbol: item.symbol,
        stockName: item.name,
        sectorName: item.sectorName,
        isFno: item.isFno || isSpotIndex,
        isSpotIndex,
        strategyId: trig.strategyId,
        strategyName: strat.name,
        direction: trig.direction,
        signalTimeframe: timeframe,
        confirmationTimeframe: higherTf,
        status,
        isProvisional,
        triggerPrice: roundToTick(trig.triggerPrice),
        entryPrice: plan.entryPrice,
        entryZoneLow: plan.entryZoneLow,
        entryZoneHigh: plan.entryZoneHigh,
        stopLoss: plan.stopLoss,
        target1: plan.target1,
        target2: plan.target2,
        target3: plan.target3,
        riskPerShare: plan.riskPerShare,
        riskPercent: plan.riskPercent,
        rrT1: plan.rrT1,
        rrT2: plan.rrT2,
        rrT3: plan.rrT3,
        tickSize: NSE_EQUITY_TICK_SIZE,
        atr14: Number(atr14.toFixed(2)),
        slBasis: plan.slBasis,
        targetsBasis: plan.targetsBasis,
        qualityScore,
        qualityGrade,
        confirmations,
        supportingReasons,
        rejectionReasons,
        rejectionChecklist,
        invalidationRule: strat.invalidationRule,
        exitCondition: strat.exitCondition,
        freshness: quote.freshness,
        generatedAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  return output.sort((a, b) => b.qualityScore - a.qualityScore);
}

/**
 * Reconciles persisted active/triggered signals against latest quote prices
 * to automatically transition setups into TRIGGERED, INVALIDATED, or COMPLETED.
 */
export function reconcileTrackedSignal(
  signal: TradingSignal,
  latestPrice: number | null
): TradingSignal {
  if (latestPrice === null || !Number.isFinite(latestPrice)) return signal;
  const nowIso = new Date().toISOString();
  const isBull = signal.direction === 'BULLISH';

  if (signal.status === 'CONFIRMED') {
    const slHitBeforeEntry = isBull ? latestPrice <= signal.stopLoss : latestPrice >= signal.stopLoss;
    if (slHitBeforeEntry) {
      return {
        ...signal,
        status: 'INVALIDATED',
        updatedAt: nowIso,
        outcomeNote: `Invalidated: price (₹${latestPrice.toFixed(2)}) breached stop-loss (₹${signal.stopLoss.toFixed(2)}) before entry trigger.`,
      };
    }

    const enteredZone = latestPrice >= signal.entryZoneLow && latestPrice <= signal.entryZoneHigh;
    if (enteredZone) {
      return {
        ...signal,
        status: 'TRIGGERED',
        triggeredAt: nowIso,
        updatedAt: nowIso,
        outcomeNote: `Entry zone triggered at ₹${latestPrice.toFixed(2)}.`,
      };
    }
  }

  if (signal.status === 'TRIGGERED') {
    const hitSl = isBull ? latestPrice <= signal.stopLoss : latestPrice >= signal.stopLoss;
    const hitT3 = isBull ? latestPrice >= signal.target3 : latestPrice <= signal.target3;
    const hitT2 = isBull ? latestPrice >= signal.target2 : latestPrice <= signal.target2;
    const hitT1 = isBull ? latestPrice >= signal.target1 : latestPrice <= signal.target1;

    if (hitSl) {
      return {
        ...signal,
        status: 'COMPLETED',
        completedAt: nowIso,
        updatedAt: nowIso,
        outcomeNote: `Stopped out at ₹${signal.stopLoss.toFixed(2)} (LTP ₹${latestPrice.toFixed(2)}).`,
      };
    }
    if (hitT3) {
      return {
        ...signal,
        status: 'COMPLETED',
        completedAt: nowIso,
        updatedAt: nowIso,
        outcomeNote: `Target 3 (₹${signal.target3.toFixed(2)}) achieved.`,
      };
    }
    if (hitT2) {
      return {
        ...signal,
        outcomeNote: `Target 2 (₹${signal.target2.toFixed(2)}) reached — trailing towards T3.`,
        updatedAt: nowIso,
      };
    }
    if (hitT1) {
      return {
        ...signal,
        outcomeNote: `Target 1 (₹${signal.target1.toFixed(2)}) reached — move SL to breakeven.`,
        updatedAt: nowIso,
      };
    }
  }

  return signal;
}

export { STRATEGY_LIBRARY };
