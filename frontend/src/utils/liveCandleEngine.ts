import { NormalizedCandle, Timeframe } from '../types/market';
import { roundToTick } from './signalEngine';

export interface LivePriceTick {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  volume?: number;
  volumeDelta?: number;
  timestampSec: number;
  freshness: 'LIVE' | 'DELAYED' | 'CACHED' | 'DEMO' | 'UNAVAILABLE';
  direction: 'UP' | 'DOWN' | 'FLAT';
}

const IST_OFFSET_SEC = 19800; // UTC+05:30
const NSE_OPEN_OFFSET_SEC = 9 * 3600 + 15 * 60; // 09:15 IST = 33300s from IST midnight

export function getTimeframeDurationSec(tf: Timeframe): number {
  switch (tf) {
    case '1m': return 60;
    case '3m': return 180;
    case '5m': return 300;
    case '15m': return 900;
    case '30m': return 1800;
    case '1h': return 3600;
    case '4h': return 14400;
    case '1D': return 86400;
    case '1W': return 7 * 86400;
    case '1M': return 30 * 86400;
  }
}

/**
 * Aligns a UNIX timestamp (seconds) to its NSE IST candle bucket start timestamp.
 * Intraday bars align to 09:15 IST (so 15m/30m/1h bars match NSE exchange candles: 09:15, 09:30, 10:15, etc.).
 */
export function alignCandleBucketTime(unixSec: number, tf: Timeframe): number {
  const dur = getTimeframeDurationSec(tf);
  const istSec = unixSec + IST_OFFSET_SEC;
  const istDayStartSec = Math.floor(istSec / 86400) * 86400;

  if (tf === '1D') {
    return istDayStartSec + NSE_OPEN_OFFSET_SEC - IST_OFFSET_SEC;
  }
  if (tf === '1W') {
    const d = new Date(istSec * 1000);
    const dow = d.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = dow === 0 ? 6 : dow - 1;
    const mondayIst = istDayStartSec - diffToMon * 86400;
    return mondayIst + NSE_OPEN_OFFSET_SEC - IST_OFFSET_SEC;
  }
  if (tf === '1M') {
    const d = new Date(istSec * 1000);
    const firstOfMonthUtc = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 3, 45, 0) / 1000);
    return firstOfMonthUtc;
  }

  // Intraday timeframes aligned to 09:15 IST anchor
  const sessionAnchorIst = istDayStartSec + NSE_OPEN_OFFSET_SEC;
  const offsetFromOpen = istSec - sessionAnchorIst;
  if (offsetFromOpen >= 0) {
    const bucketIdx = Math.floor(offsetFromOpen / dur);
    return sessionAnchorIst + bucketIdx * dur - IST_OFFSET_SEC;
  }

  // Pre-09:15 fallback
  return Math.floor(unixSec / dur) * dur;
}

/**
 * Applies a live price tick to the candle array, updating the forming candle in-place
 * or spawning a brand new candle when the timestamp enters the next timeframe bucket.
 */
export function applyLiveTickToCandles(
  candles: NormalizedCandle[],
  tick: { price: number; timestampSec: number; volumeDelta?: number },
  timeframe: Timeframe
): {
  candles: NormalizedCandle[];
  formingBar: NormalizedCandle;
  isNewBar: boolean;
} {
  const price = roundToTick(tick.price);
  const volDelta = Math.max(0, Math.round(tick.volumeDelta ?? 0));
  const dur = getTimeframeDurationSec(timeframe);
  const bucketTime = alignCandleBucketTime(tick.timestampSec, timeframe);

  if (candles.length === 0) {
    const bar: NormalizedCandle = {
      time: bucketTime,
      open: price,
      high: price,
      low: price,
      close: price,
      volume: volDelta,
    };
    return { candles: [bar], formingBar: bar, isNewBar: true };
  }

  const last = candles[candles.length - 1];
  const diffFromLast = tick.timestampSec - last.time;
  const shouldUpdateCurrent =
    bucketTime <= last.time || (diffFromLast >= 0 && diffFromLast < dur);

  if (shouldUpdateCurrent) {
    const updated: NormalizedCandle = {
      time: last.time,
      open: last.open,
      high: Number(Math.max(last.high, price).toFixed(2)),
      low: Number(Math.min(last.low, price).toFixed(2)),
      close: price,
      volume: Math.max(0, last.volume + volDelta),
    };
    const next = candles.slice(0, -1);
    next.push(updated);
    return { candles: next, formingBar: updated, isNewBar: false };
  }

  const nextBarTime = bucketTime > last.time ? bucketTime : last.time + dur;
  const newBar: NormalizedCandle = {
    time: nextBarTime,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: volDelta,
  };
  return {
    candles: [...candles, newBar],
    formingBar: newBar,
    isNewBar: true,
  };
}

/**
 * Formats remaining time until the current candle closes (e.g. "03:42").
 */
export function getCandleCountdownText(timeframe: Timeframe, nowMs: number = Date.now()): string {
  if (timeframe === '1D' || timeframe === '1W' || timeframe === '1M') {
    return timeframe;
  }
  const dur = getTimeframeDurationSec(timeframe);
  const nowSec = Math.floor(nowMs / 1000);
  const bucketStart = alignCandleBucketTime(nowSec, timeframe);
  const bucketEnd = bucketStart + dur;
  const rem = Math.max(0, bucketEnd - nowSec);
  const hrs = Math.floor(rem / 3600);
  const mins = Math.floor((rem % 3600) / 60);
  const secs = rem % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Generates a realistic micro-tick for DEMO live simulation mode (explicitly labeled DEMO LIVE).
 */
export function simulateDemoLiveTick(
  lastPrice: number,
  symbol: string,
  tickSeq: number,
  isSpotIndex: boolean
): { price: number; volumeDelta: number } {
  let hash = 17;
  for (let i = 0; i < symbol.length; i += 1) {
    hash = (hash * 31 + symbol.charCodeAt(i)) % 997;
  }
  const wave = Math.sin((tickSeq + hash) * 0.73) * 0.55 + Math.cos((tickSeq * 1.9 + hash) * 0.41) * 0.45;
  const maxStepBps = isSpotIndex ? 3.5 : 6.0;
  const delta = lastPrice * ((wave * maxStepBps) / 10000);
  const nextPrice = roundToTick(Math.max(0.05, lastPrice + delta));
  const volumeDelta = isSpotIndex ? 0 : Math.round(800 + Math.abs(wave) * 4500);
  return { price: nextPrice, volumeDelta };
}
