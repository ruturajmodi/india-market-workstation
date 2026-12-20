import {
  ChartSignalMarker,
  CustomScannerCondition,
  NormalizedCandle,
  ScannerEvaluatedRow,
  ScannerFilterId,
  ScannerRawItem,
} from '../types/market';
import {
  calculateATR,
  calculateEMA,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from './indicators';

function getIstDayKey(unixSeconds: number): string {
  const istDate = new Date((unixSeconds + 19800) * 1000);
  return istDate.toISOString().slice(0, 10);
}

/**
 * Deterministic Candlestick Pattern Detector on the last 2 completed bars.
 */
export function detectCandlestickPatterns(candles: NormalizedCandle[]): {
  bullishPattern: string | null;
  bearishPattern: string | null;
} {
  if (candles.length < 3) return { bullishPattern: null, bearishPattern: null };

  const cur = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const prev2 = candles[candles.length - 3];

  const curRange = Math.max(cur.high - cur.low, 0.0001);
  const curBody = Math.abs(cur.close - cur.open);
  const upperWick = cur.high - Math.max(cur.open, cur.close);
  const lowerWick = Math.min(cur.open, cur.close) - cur.low;
  const isBullBar = cur.close > cur.open;
  const isBearBar = cur.close < cur.open;

  const prevIsBear = prev.close < prev.open;
  const prevIsBull = prev.close > prev.open;
  const prevBody = Math.abs(prev.close - prev.open);

  let bullishPattern: string | null = null;
  let bearishPattern: string | null = null;

  // Bullish Engulfing
  if (
    isBullBar &&
    prevIsBear &&
    cur.open <= prev.close * 1.001 &&
    cur.close >= prev.open &&
    curBody > prevBody * 1.05
  ) {
    bullishPattern = 'Bullish Engulfing';
  }
  // Hammer / Bullish Pin Bar Rejection
  else if (
    lowerWick >= curRange * 0.5 &&
    upperWick <= curRange * 0.22 &&
    cur.close >= cur.low + curRange * 0.62
  ) {
    bullishPattern = 'Hammer / Pin Bar';
  }
  // Morning Reversal (3-bar stabilization & strong close above midpoint)
  else if (
    prev2.close < prev2.open &&
    isBullBar &&
    curBody >= curRange * 0.65 &&
    cur.close > (prev2.open + prev2.close) / 2
  ) {
    bullishPattern = 'Bullish Reversal Bar';
  }
  // Strong Bullish Marubozu
  else if (isBullBar && curBody >= curRange * 0.78 && upperWick <= curRange * 0.12) {
    bullishPattern = 'Bullish Marubozu';
  }

  // Bearish Engulfing
  if (
    isBearBar &&
    prevIsBull &&
    cur.open >= prev.close * 0.999 &&
    cur.close <= prev.open &&
    curBody > prevBody * 1.05
  ) {
    bearishPattern = 'Bearish Engulfing';
  }
  // Shooting Star / Bearish Pin Bar
  else if (
    upperWick >= curRange * 0.5 &&
    lowerWick <= curRange * 0.22 &&
    cur.close <= cur.high - curRange * 0.62
  ) {
    bearishPattern = 'Shooting Star';
  }
  // Evening / Bearish Reversal
  else if (
    prev2.close > prev2.open &&
    isBearBar &&
    curBody >= curRange * 0.65 &&
    cur.close < (prev2.open + prev2.close) / 2
  ) {
    bearishPattern = 'Bearish Reversal Bar';
  }
  // Strong Bearish Marubozu
  else if (isBearBar && curBody >= curRange * 0.78 && lowerWick <= curRange * 0.12) {
    bearishPattern = 'Bearish Marubozu';
  }

  return { bullishPattern, bearishPattern };
}

/**
 * Computes Opening Range High (ORH) and Opening Range Low (ORL) from the opening
 * bars of the latest IST trading session (first 3 intraday bars or prior bar on daily+).
 */
export function computeOpeningRange(candles: NormalizedCandle[]): {
  orbHigh: number | null;
  orbLow: number | null;
} {
  if (candles.length < 5) return { orbHigh: null, orbLow: null };

  const last = candles[candles.length - 1];
  const lastDay = getIstDayKey(last.time);
  const sameDayBars = candles.filter((c) => getIstDayKey(c.time) === lastDay);

  if (sameDayBars.length >= 4) {
    // Use first 3 intraday candles of the current IST session as opening range
    const openingSlice = sameDayBars.slice(0, 3);
    return {
      orbHigh: Number(Math.max(...openingSlice.map((c) => c.high)).toFixed(2)),
      orbLow: Number(Math.min(...openingSlice.map((c) => c.low)).toFixed(2)),
    };
  }

  // Fallback for higher timeframes (4h, 1D, 1W, 1M): previous completed bar range
  const refBar = candles[candles.length - 2];
  return {
    orbHigh: Number(refBar.high.toFixed(2)),
    orbLow: Number(refBar.low.toFixed(2)),
  };
}

/**
 * Evaluates a single stock's OHLCV candles + quote against all 19 predefined scanner filters.
 */
export function evaluateStockScan(
  item: ScannerRawItem,
  benchmarkChangePercent: number
): ScannerEvaluatedRow {
  const { candles, quote } = item;
  const lastPrice = quote.lastPrice || candles[candles.length - 1]?.close || 0;
  const volume = quote.volume || candles[candles.length - 1]?.volume || 0;
  const volumeRatio = item.avgVolume > 0 ? Number((volume / item.avgVolume).toFixed(2)) : 0;
  const tradedValueCr = Number(((lastPrice * volume) / 1e7).toFixed(2));
  const relativeStrength = Number((quote.changePercent - benchmarkChangePercent).toFixed(2));

  const matched = new Set<ScannerFilterId>();

  if (candles.length < 25) {
    if (volumeRatio >= 1.5) matched.add('UNUSUAL_VOLUME');
    if (relativeStrength >= 0.75) matched.add('RELATIVE_STRENGTH');
    if (relativeStrength <= -0.75) matched.add('RELATIVE_WEAKNESS');

    return {
      symbol: item.symbol,
      name: item.name,
      sectorId: item.sectorId,
      sectorName: item.sectorName,
      isFno: item.isFno,
    isSpotIndex: item.isSpotIndex || item.sectorId === 'INDEX',
      universes: item.universes,
      lastPrice,
      change: quote.change,
      changePercent: quote.changePercent,
      volume,
      avgVolume: item.avgVolume,
      volumeRatio,
      tradedValueCr,
      relativeStrength,
      vwap: null,
      distVwapPct: null,
      ema8: null,
      ema13: null,
      ema20: null,
      ema50: null,
      ema8_13SpreadPct: null,
      rsi14: null,
      atr14: null,
      atrPct: null,
      orbHigh: null,
      orbLow: null,
      bullishPattern: null,
      bearishPattern: null,
      matchedFilters: Array.from(matched),
      signalBias: relativeStrength > 0.5 ? 'BULLISH' : relativeStrength < -0.5 ? 'BEARISH' : 'NEUTRAL',
      freshness: quote.freshness,
      timestamp: quote.timestamp,
    };
  }

  const lastBar = candles[candles.length - 1];
  const close = lastBar.close;

  const vwapPts = calculateVWAP(candles).points;
  const ema8Pts = calculateEMA(candles, 8);
  const ema13Pts = calculateEMA(candles, 13);
  const ema20Pts = calculateEMA(candles, 20);
  const ema50Pts = calculateEMA(candles, 50);
  const rsiPts = calculateRSI(candles, 14);
  const atrPts = calculateATR(candles, 14);

  const vwap = vwapPts[vwapPts.length - 1]?.value ?? null;
  const ema8 = ema8Pts[ema8Pts.length - 1]?.value ?? null;
  const ema13 = ema13Pts[ema13Pts.length - 1]?.value ?? null;
  const ema20 = ema20Pts[ema20Pts.length - 1]?.value ?? null;
  const ema50 = ema50Pts[ema50Pts.length - 1]?.value ?? null;
  const rsi14 = rsiPts[rsiPts.length - 1]?.value ?? null;
  const atr14 = atrPts[atrPts.length - 1]?.value ?? null;

  const distVwapPct = vwap && vwap > 0 ? Number((((close - vwap) / vwap) * 100).toFixed(2)) : null;
  const ema8_13SpreadPct =
    ema8 !== null && ema13 !== null && ema13 > 0
      ? Number((((ema8 - ema13) / ema13) * 100).toFixed(2))
      : null;
  const atrPct = atr14 !== null && close > 0 ? Number(((atr14 / close) * 100).toFixed(2)) : null;

  // 1 & 2. Price Above / Below VWAP
  if (vwap !== null) {
    if (close > vwap) matched.add('PRICE_ABOVE_VWAP');
    if (close < vwap) matched.add('PRICE_BELOW_VWAP');

    // 16. Pullback to VWAP (within 0.35% or candle touched VWAP & bounced)
    const touchedVwap = lastBar.low <= vwap * 1.002 && lastBar.high >= vwap * 0.998;
    if ((distVwapPct !== null && Math.abs(distVwapPct) <= 0.35) || touchedVwap) {
      matched.add('PULLBACK_TO_VWAP');
    }
  }

  // 3 & 4. EMA 8/13 Bullish & Bearish Crossover (crossed in last 4 bars OR tight fresh alignment)
  if (ema8Pts.length >= 5 && ema13Pts.length >= 5) {
    const map13 = new Map(ema13Pts.map((p) => [p.time, p.value]));
    let bullCross = false;
    let bearCross = false;
    const recent8 = ema8Pts.slice(-5);
    for (let i = 1; i < recent8.length; i += 1) {
      const prev8 = recent8[i - 1].value;
      const cur8 = recent8[i].value;
      const prev13 = map13.get(recent8[i - 1].time);
      const cur13 = map13.get(recent8[i].time);
      if (prev13 !== undefined && cur13 !== undefined) {
        if (prev8 <= prev13 && cur8 > cur13) bullCross = true;
        if (prev8 >= prev13 && cur8 < cur13) bearCross = true;
      }
    }
    if (bullCross) matched.add('EMA_8_13_BULL');
    if (bearCross) matched.add('EMA_8_13_BEAR');
  }

  // 5. EMA 20/50 Crossover (within last 6 bars)
  if (ema20Pts.length >= 7 && ema50Pts.length >= 7) {
    const map50 = new Map(ema50Pts.map((p) => [p.time, p.value]));
    const recent20 = ema20Pts.slice(-7);
    for (let i = 1; i < recent20.length; i += 1) {
      const prev20 = recent20[i - 1].value;
      const cur20 = recent20[i].value;
      const prev50 = map50.get(recent20[i - 1].time);
      const cur50 = map50.get(recent20[i].time);
      if (prev50 !== undefined && cur50 !== undefined) {
        if ((prev20 <= prev50 && cur20 > cur50) || (prev20 >= prev50 && cur20 < cur50)) {
          matched.add('EMA_20_50_CROSS');
          break;
        }
      }
    }
  }

  // 6 & 7. ORB Breakout / Breakdown
  const { orbHigh, orbLow } = computeOpeningRange(candles);
  if (orbHigh !== null && close > orbHigh) matched.add('ORB_BREAKOUT');
  if (orbLow !== null && close < orbLow) matched.add('ORB_BREAKDOWN');

  // 8. Volume Expansion (latest bar volume >= 1.4x trailing 20-bar average)
  const trailingVolSlice = candles.slice(-21, -1);
  const avgBarVol =
    trailingVolSlice.length > 0
      ? trailingVolSlice.reduce((acc, c) => acc + c.volume, 0) / trailingVolSlice.length
      : 0;
  if (avgBarVol > 0 && lastBar.volume >= avgBarVol * 1.4) {
    matched.add('VOLUME_EXPANSION');
  }

  // 9. Unusual Volume (daily volume >= 1.5x baseline daily average)
  if (volumeRatio >= 1.5) {
    matched.add('UNUSUAL_VOLUME');
  }

  // 10 & 11. RSI Strength / Weakness
  if (rsi14 !== null) {
    if (rsi14 >= 60) matched.add('RSI_STRENGTH');
    if (rsi14 <= 40) matched.add('RSI_WEAKNESS');
  }

  // 12 & 13. Relative Strength / Weakness vs NIFTY 50
  if (relativeStrength >= 0.75) matched.add('RELATIVE_STRENGTH');
  if (relativeStrength <= -0.75) matched.add('RELATIVE_WEAKNESS');

  // 14 & 15. Support Breakdown / Resistance Breakout (prior 20 bars excluding current bar)
  const lookback20 = candles.slice(-21, -1);
  if (lookback20.length >= 10) {
    const priorRes = Math.max(...lookback20.map((c) => c.high));
    const priorSup = Math.min(...lookback20.map((c) => c.low));
    if (close > priorRes) matched.add('RESISTANCE_BREAKOUT');
    if (close < priorSup) matched.add('SUPPORT_BREAKOUT');
  }

  // 17. EMA Rejection (wick tagged EMA 8/13/20 and rejected >= 40% of bar range)
  const barRange = Math.max(lastBar.high - lastBar.low, 0.0001);
  const lowerWick = Math.min(lastBar.open, lastBar.close) - lastBar.low;
  const upperWick = lastBar.high - Math.max(lastBar.open, lastBar.close);
  const emaRefs = [ema8, ema13, ema20].filter((v): v is number => v !== null);
  const bullEmaRej =
    emaRefs.some((e) => lastBar.low <= e * 1.0015 && close > e) && lowerWick >= barRange * 0.4;
  const bearEmaRej =
    emaRefs.some((e) => lastBar.high >= e * 0.9985 && close < e) && upperWick >= barRange * 0.4;
  if (bullEmaRej || bearEmaRej) {
    matched.add('EMA_REJECTION');
  }

  // 18 & 19. Bullish / Bearish Candlestick Patterns
  const { bullishPattern, bearishPattern } = detectCandlestickPatterns(candles);
  if (bullishPattern) matched.add('BULLISH_CANDLESTICK');
  if (bearishPattern) matched.add('BEARISH_CANDLESTICK');

  // Compute transparent directional summary bias
  let bullScore = 0;
  let bearScore = 0;
  const bullIds: ScannerFilterId[] = [
    'PRICE_ABOVE_VWAP',
    'EMA_8_13_BULL',
    'ORB_BREAKOUT',
    'RSI_STRENGTH',
    'RELATIVE_STRENGTH',
    'RESISTANCE_BREAKOUT',
    'BULLISH_CANDLESTICK',
  ];
  const bearIds: ScannerFilterId[] = [
    'PRICE_BELOW_VWAP',
    'EMA_8_13_BEAR',
    'ORB_BREAKDOWN',
    'RSI_WEAKNESS',
    'RELATIVE_WEAKNESS',
    'SUPPORT_BREAKOUT',
    'BEARISH_CANDLESTICK',
  ];
  for (const id of bullIds) if (matched.has(id)) bullScore += 1;
  for (const id of bearIds) if (matched.has(id)) bearScore += 1;

  const signalBias =
    bullScore >= bearScore + 2 ? 'BULLISH' : bearScore >= bullScore + 2 ? 'BEARISH' : 'NEUTRAL';

  return {
    symbol: item.symbol,
    name: item.name,
    sectorId: item.sectorId,
    sectorName: item.sectorName,
    isFno: item.isFno,
    isSpotIndex: item.isSpotIndex || item.sectorId === 'INDEX',
    universes: item.universes,
    lastPrice,
    change: quote.change,
    changePercent: quote.changePercent,
    volume,
    avgVolume: item.avgVolume,
    volumeRatio,
    tradedValueCr,
    relativeStrength,
    vwap,
    distVwapPct,
    ema8,
    ema13,
    ema20,
    ema50,
    ema8_13SpreadPct,
    rsi14,
    atr14,
    atrPct,
    orbHigh,
    orbLow,
    bullishPattern,
    bearishPattern,
    matchedFilters: Array.from(matched),
    signalBias,
    freshness: quote.freshness,
    timestamp: quote.timestamp,
  };
}

/**
 * Evaluates custom numerical conditions (AND / OR logic) on an evaluated scanner row.
 */
export function matchesCustomConditions(
  row: ScannerEvaluatedRow,
  conditions: CustomScannerCondition[],
  logic: 'AND' | 'OR'
): boolean {
  if (conditions.length === 0) return true;

  const evalSingle = (cond: CustomScannerCondition): boolean => {
    const val = row[cond.metric];
    if (val === null || val === undefined || !Number.isFinite(val)) return false;
    switch (cond.operator) {
      case '>':
        return val > cond.value;
      case '>=':
        return val >= cond.value;
      case '<':
        return val < cond.value;
      case '<=':
        return val <= cond.value;
      default:
        return false;
    }
  };

  return logic === 'AND' ? conditions.every(evalSingle) : conditions.some(evalSingle);
}

/**
 * Generates non-repainting historical Entry & Exit signal markers for the candlestick chart
 * using EMA 8/13 crossover + Supertrend(10,3) alignment so traders can visually audit setups.
 */
export function generateChartSignalMarkers(
  candles: NormalizedCandle[],
  supertrendAtrPeriod = 10,
  supertrendMultiplier = 3
): ChartSignalMarker[] {
  if (candles.length < 30) return [];

  const ema8 = calculateEMA(candles, 8);
  const ema13 = calculateEMA(candles, 13);
  const st = calculateSupertrend(candles, supertrendAtrPeriod, supertrendMultiplier);

  const map8 = new Map(ema8.map((p) => [p.time, p.value]));
  const map13 = new Map(ema13.map((p) => [p.time, p.value]));
  const mapSt = new Map(st.map((p) => [p.time, p]));

  const markers: ChartSignalMarker[] = [];
  let activePosition: 'LONG' | 'SHORT' | null = null;

  for (let i = 1; i < candles.length; i += 1) {
    const prev = candles[i - 1];
    const cur = candles[i];

    const p8 = map8.get(prev.time);
    const c8 = map8.get(cur.time);
    const p13 = map13.get(prev.time);
    const c13 = map13.get(cur.time);
    const cSt = mapSt.get(cur.time);
    const pSt = mapSt.get(prev.time);

    if (
      p8 === undefined ||
      c8 === undefined ||
      p13 === undefined ||
      c13 === undefined ||
      !cSt ||
      !pSt
    ) {
      continue;
    }

    const bullCross = p8 <= p13 && c8 > c13 && cSt.direction === 1;
    const bearCross = p8 >= p13 && c8 < c13 && cSt.direction === -1;
    const stFlipBull = pSt.direction === -1 && cSt.direction === 1 && c8 > c13;
    const stFlipBear = pSt.direction === 1 && cSt.direction === -1 && c8 < c13;

    if ((bullCross || stFlipBull) && activePosition !== 'LONG') {
      if (activePosition === 'SHORT') {
        markers.push({
          time: cur.time,
          position: 'belowBar',
          color: '#0369a1',
          shape: 'circle',
          text: 'Exit S',
        });
      }
      markers.push({
        time: cur.time,
        position: 'belowBar',
        color: '#15803d',
        shape: 'arrowUp',
        text: 'Long',
      });
      activePosition = 'LONG';
    } else if ((bearCross || stFlipBear) && activePosition !== 'SHORT') {
      if (activePosition === 'LONG') {
        markers.push({
          time: cur.time,
          position: 'aboveBar',
          color: '#0369a1',
          shape: 'circle',
          text: 'Exit L',
        });
      }
      markers.push({
        time: cur.time,
        position: 'aboveBar',
        color: '#b91c1c',
        shape: 'arrowDown',
        text: 'Short',
      });
      activePosition = 'SHORT';
    }
  }

  // Keep the most recent 16 markers so the chart stays clean and uncluttered
  return markers.slice(-16);
}
