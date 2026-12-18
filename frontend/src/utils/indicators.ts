import { NormalizedCandle } from '../types/market';

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface BollingerPoint {
  time: number;
  upper: number;
  middle: number;
  lower: number;
}

export interface MacdPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export interface SupertrendPoint {
  time: number;
  value: number;
  direction: 1 | -1; // 1 = bullish (below price), -1 = bearish (above price)
}

function getIstDayKey(unixSeconds: number): string {
  // IST is fixed UTC+05:30 (+19800s) with no DST
  const istDate = new Date((unixSeconds + 19800) * 1000);
  return istDate.toISOString().slice(0, 10);
}

/**
 * Session-resetting VWAP in Asia/Kolkata (IST).
 * If candles carry zero volume (common on spot index feeds), falls back to equal-weighted
 * cumulative typical price so the line remains numerically stable.
 */
export function calculateVWAP(candles: NormalizedCandle[]): { points: IndicatorPoint[]; volumeWeighted: boolean } {
  if (candles.length === 0) return { points: [], volumeWeighted: false };

  const hasVolume = candles.some((c) => c.volume > 0);
  const points: IndicatorPoint[] = [];

  let currentDay = '';
  let cumPV = 0;
  let cumVol = 0;

  for (const c of candles) {
    const dayKey = getIstDayKey(c.time);
    if (dayKey !== currentDay) {
      currentDay = dayKey;
      cumPV = 0;
      cumVol = 0;
    }

    const typicalPrice = (c.high + c.low + c.close) / 3;
    const weight = hasVolume ? Math.max(c.volume, 0) : 1;
    cumPV += typicalPrice * weight;
    cumVol += weight;

    const vwap = cumVol > 0 ? cumPV / cumVol : typicalPrice;
    points.push({ time: c.time, value: Number(vwap.toFixed(2)) });
  }

  return { points, volumeWeighted: hasVolume };
}

/**
 * Standard Exponential Moving Average (EMA) seeded with SMA(period).
 */
export function calculateEMA(candles: NormalizedCandle[], period: number): IndicatorPoint[] {
  if (candles.length < period || period <= 0) return [];

  const multiplier = 2 / (period + 1);
  const points: IndicatorPoint[] = [];

  let sum = 0;
  for (let i = 0; i < period; i += 1) {
    sum += candles[i].close;
  }
  let ema = sum / period;
  points.push({ time: candles[period - 1].time, value: Number(ema.toFixed(2)) });

  for (let i = period; i < candles.length; i += 1) {
    ema = (candles[i].close - ema) * multiplier + ema;
    points.push({ time: candles[i].time, value: Number(ema.toFixed(2)) });
  }

  return points;
}

/**
 * Wilder's Relative Strength Index (RSI).
 */
export function calculateRSI(candles: NormalizedCandle[], period = 14): IndicatorPoint[] {
  if (candles.length <= period || period <= 0) return [];

  const points: IndicatorPoint[] = [];
  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i += 1) {
    const delta = candles[i].close - candles[i - 1].close;
    if (delta >= 0) gainSum += delta;
    else lossSum += Math.abs(delta);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const computeRsi = (ag: number, al: number): number => {
    if (al === 0) return ag === 0 ? 50 : 100;
    const rs = ag / al;
    return 100 - 100 / (1 + rs);
  };

  points.push({
    time: candles[period].time,
    value: Number(computeRsi(avgGain, avgLoss).toFixed(2)),
  });

  for (let i = period + 1; i < candles.length; i += 1) {
    const delta = candles[i].close - candles[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? Math.abs(delta) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    points.push({
      time: candles[i].time,
      value: Number(computeRsi(avgGain, avgLoss).toFixed(2)),
    });
  }

  return points;
}

/**
 * Standard MACD (12, 26, 9).
 */
export function calculateMACD(
  candles: NormalizedCandle[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MacdPoint[] {
  if (candles.length < slowPeriod + signalPeriod) return [];

  const fastEma = calculateEMA(candles, fastPeriod);
  const slowEma = calculateEMA(candles, slowPeriod);
  const fastMap = new Map(fastEma.map((p) => [p.time, p.value]));

  const macdLine: IndicatorPoint[] = [];
  for (const s of slowEma) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdLine.push({ time: s.time, value: f - s.value });
    }
  }

  if (macdLine.length < signalPeriod) return [];

  const multiplier = 2 / (signalPeriod + 1);
  let signalSum = 0;
  for (let i = 0; i < signalPeriod; i += 1) {
    signalSum += macdLine[i].value;
  }
  let signal = signalSum / signalPeriod;

  const points: MacdPoint[] = [
    {
      time: macdLine[signalPeriod - 1].time,
      macd: Number(macdLine[signalPeriod - 1].value.toFixed(2)),
      signal: Number(signal.toFixed(2)),
      histogram: Number((macdLine[signalPeriod - 1].value - signal).toFixed(2)),
    },
  ];

  for (let i = signalPeriod; i < macdLine.length; i += 1) {
    signal = (macdLine[i].value - signal) * multiplier + signal;
    points.push({
      time: macdLine[i].time,
      macd: Number(macdLine[i].value.toFixed(2)),
      signal: Number(signal.toFixed(2)),
      histogram: Number((macdLine[i].value - signal).toFixed(2)),
    });
  }

  return points;
}

/**
 * Wilder's Average True Range (ATR).
 */
export function calculateATR(candles: NormalizedCandle[], period = 14): IndicatorPoint[] {
  if (candles.length <= period || period <= 0) return [];

  const trs: number[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = candles[i - 1].close;
    const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    trs.push(tr);
  }

  let atr = trs.slice(0, period).reduce((acc, v) => acc + v, 0) / period;
  const points: IndicatorPoint[] = [
    { time: candles[period].time, value: Number(atr.toFixed(2)) },
  ];

  for (let i = period; i < trs.length; i += 1) {
    atr = (atr * (period - 1) + trs[i]) / period;
    points.push({ time: candles[i + 1].time, value: Number(atr.toFixed(2)) });
  }

  return points;
}

/**
 * Standard Supertrend (ATR 10, Factor 3).
 */
export function calculateSupertrend(
  candles: NormalizedCandle[],
  atrPeriod = 10,
  multiplier = 3
): SupertrendPoint[] {
  const atrPoints = calculateATR(candles, atrPeriod);
  if (atrPoints.length === 0) return [];

  const atrMap = new Map(atrPoints.map((p) => [p.time, p.value]));
  const points: SupertrendPoint[] = [];

  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevDirection: 1 | -1 = 1;

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const atr = atrMap.get(c.time);
    if (atr === undefined) continue;

    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (points.length === 0) {
      prevFinalUpper = basicUpper;
      prevFinalLower = basicLower;
      prevDirection = c.close >= hl2 ? 1 : -1;
      points.push({
        time: c.time,
        value: Number((prevDirection === 1 ? prevFinalLower : prevFinalUpper).toFixed(2)),
        direction: prevDirection,
      });
      continue;
    }

    const prevClose = candles[i - 1].close;
    const finalUpper =
      basicUpper < prevFinalUpper || prevClose > prevFinalUpper ? basicUpper : prevFinalUpper;
    const finalLower =
      basicLower > prevFinalLower || prevClose < prevFinalLower ? basicLower : prevFinalLower;

    let direction: 1 | -1 = prevDirection;
    if (prevDirection === -1 && c.close > finalUpper) {
      direction = 1;
    } else if (prevDirection === 1 && c.close < finalLower) {
      direction = -1;
    }

    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;
    prevDirection = direction;

    points.push({
      time: c.time,
      value: Number((direction === 1 ? finalLower : finalUpper).toFixed(2)),
      direction,
    });
  }

  return points;
}

/**
 * Bollinger Bands (20, 2).
 */
export function calculateBollingerBands(
  candles: NormalizedCandle[],
  period = 20,
  stdDevMultiplier = 2
): BollingerPoint[] {
  if (candles.length < period || period <= 0) return [];

  const points: BollingerPoint[] = [];
  for (let i = period - 1; i < candles.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      sum += candles[j].close;
    }
    const mean = sum / period;

    let varianceSum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const diff = candles[j].close - mean;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / period);

    points.push({
      time: candles[i].time,
      middle: Number(mean.toFixed(2)),
      upper: Number((mean + stdDevMultiplier * stdDev).toFixed(2)),
      lower: Number((mean - stdDevMultiplier * stdDev).toFixed(2)),
    });
  }

  return points;
}
