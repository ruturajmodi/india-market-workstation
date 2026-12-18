import {
  NormalizedCandle,
  StockPlaybookSection,
  StockQuickSignal,
  SupportResistanceLevel,
} from '../types/market';
import {
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from './indicators';

export interface StockTechnicalSnapshot {
  lastClose: number | null;
  vwap: number | null;
  ema8: number | null;
  ema13: number | null;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  macd: { macd: number; signal: number; histogram: number } | null;
  supertrend: { value: number; direction: 1 | -1 } | null;
  atr14: number | null;
  bb: { upper: number; middle: number; lower: number } | null;
}

export function computeTechnicalSnapshot(candles: NormalizedCandle[]): StockTechnicalSnapshot {
  if (candles.length === 0) {
    return {
      lastClose: null,
      vwap: null,
      ema8: null,
      ema13: null,
      ema20: null,
      ema50: null,
      ema200: null,
      rsi14: null,
      macd: null,
      supertrend: null,
      atr14: null,
      bb: null,
    };
  }

  const last = candles[candles.length - 1];
  const vwap = calculateVWAP(candles).points;
  const ema8 = calculateEMA(candles, 8);
  const ema13 = calculateEMA(candles, 13);
  const ema20 = calculateEMA(candles, 20);
  const ema50 = calculateEMA(candles, 50);
  const ema200 = calculateEMA(candles, 200);
  const rsi = calculateRSI(candles, 14);
  const macd = calculateMACD(candles, 12, 26, 9);
  const st = calculateSupertrend(candles, 10, 3);
  const atr = calculateATR(candles, 14);
  const bb = calculateBollingerBands(candles, 20, 2);

  return {
    lastClose: last.close,
    vwap: vwap[vwap.length - 1]?.value ?? null,
    ema8: ema8[ema8.length - 1]?.value ?? null,
    ema13: ema13[ema13.length - 1]?.value ?? null,
    ema20: ema20[ema20.length - 1]?.value ?? null,
    ema50: ema50[ema50.length - 1]?.value ?? null,
    ema200: ema200[ema200.length - 1]?.value ?? null,
    rsi14: rsi[rsi.length - 1]?.value ?? null,
    macd: macd[macd.length - 1] ?? null,
    supertrend: st[st.length - 1] ?? null,
    atr14: atr[atr.length - 1]?.value ?? null,
    bb: bb[bb.length - 1] ?? null,
  };
}

/**
 * Computes transparent Support & Resistance levels strictly from loaded OHLCV candles:
 * Classic Floor Pivots (R2, R1, P, S1, S2) + recent swing high/low structure.
 */
export function computeSupportResistanceLevels(candles: NormalizedCandle[]): SupportResistanceLevel[] {
  if (candles.length < 10) return [];

  const lastPrice = candles[candles.length - 1].close;
  const recentWindow = candles.slice(-60);
  const refWindow = candles.slice(-30, -1);

  const swingHigh = Math.max(...recentWindow.map((c) => c.high));
  const swingLow = Math.min(...recentWindow.map((c) => c.low));

  const refHigh = Math.max(...refWindow.map((c) => c.high));
  const refLow = Math.min(...refWindow.map((c) => c.low));
  const refClose = refWindow[refWindow.length - 1]?.close ?? lastPrice;

  const pivot = (refHigh + refLow + refClose) / 3;
  const r1 = 2 * pivot - refLow;
  const s1 = 2 * pivot - refHigh;
  const r2 = pivot + (refHigh - refLow);
  const s2 = pivot - (refHigh - refLow);

  const dist = (price: number) => Number((((price - lastPrice) / lastPrice) * 100).toFixed(2));
  const round2 = (n: number) => Number(n.toFixed(2));

  const raw: SupportResistanceLevel[] = [
    { label: 'Swing High (60 bars)', kind: 'RESISTANCE', price: round2(swingHigh), distancePercent: dist(swingHigh), source: 'Structure' },
    { label: 'Resistance R2', kind: 'RESISTANCE', price: round2(r2), distancePercent: dist(r2), source: 'Classic Pivot' },
    { label: 'Resistance R1', kind: 'RESISTANCE', price: round2(r1), distancePercent: dist(r1), source: 'Classic Pivot' },
    { label: 'Central Pivot (P)', kind: 'PIVOT', price: round2(pivot), distancePercent: dist(pivot), source: 'Classic Pivot' },
    { label: 'Support S1', kind: 'SUPPORT', price: round2(s1), distancePercent: dist(s1), source: 'Classic Pivot' },
    { label: 'Support S2', kind: 'SUPPORT', price: round2(s2), distancePercent: dist(s2), source: 'Classic Pivot' },
    { label: 'Swing Low (60 bars)', kind: 'SUPPORT', price: round2(swingLow), distancePercent: dist(swingLow), source: 'Structure' },
  ];

  return raw.sort((a, b) => b.price - a.price);
}

/**
 * Evaluates transparent rule-based signals strictly from computed indicators.
 * Never produces a buy/sell recommendation when mandatory alignment is absent.
 */
export function evaluateQuickSignals(
  candles: NormalizedCandle[],
  snap: StockTechnicalSnapshot
): StockQuickSignal[] {
  if (candles.length < 30 || snap.lastClose === null) {
    return [
      {
        id: 'insufficient-data',
        strategy: 'Technical Readiness',
        direction: 'NEUTRAL',
        status: 'NO_SIGNAL',
        reason: 'Insufficient candle history loaded to evaluate multi-factor confirmation.',
      },
    ];
  }

  const signals: StockQuickSignal[] = [];
  const price = snap.lastClose;
  const lastBar = candles[candles.length - 1];
  const avgVol = candles.slice(-20).reduce((a, b) => a + b.volume, 0) / 20;
  const volConfirmed = avgVol === 0 || lastBar.volume >= avgVol * 1.1;

  // 1. VWAP + EMA 8/13 Alignment
  if (snap.vwap !== null && snap.ema8 !== null && snap.ema13 !== null) {
    const bullAlign = price > snap.vwap && snap.ema8 > snap.ema13 && snap.supertrend?.direction === 1;
    const bearAlign = price < snap.vwap && snap.ema8 < snap.ema13 && snap.supertrend?.direction === -1;

    if (bullAlign && volConfirmed) {
      signals.push({
        id: 'vwap-ema-trend',
        strategy: 'VWAP + EMA 8/13 Continuation',
        direction: 'BULLISH',
        status: 'CONFIRMED',
        reason: `Price (${price.toFixed(2)}) > VWAP (${snap.vwap.toFixed(2)}), EMA 8 > EMA 13, Supertrend Bullish, volume active.`,
      });
    } else if (bearAlign && volConfirmed) {
      signals.push({
        id: 'vwap-ema-trend',
        strategy: 'VWAP + EMA 8/13 Continuation',
        direction: 'BEARISH',
        status: 'CONFIRMED',
        reason: `Price (${price.toFixed(2)}) < VWAP (${snap.vwap.toFixed(2)}), EMA 8 < EMA 13, Supertrend Bearish, volume active.`,
      });
    } else if (bullAlign || bearAlign) {
      signals.push({
        id: 'vwap-ema-trend',
        strategy: 'VWAP + EMA 8/13 Continuation',
        direction: bullAlign ? 'BULLISH' : 'BEARISH',
        status: 'PROVISIONAL',
        reason: 'Trend & VWAP aligned, awaiting above-average volume expansion for confirmation.',
      });
    } else {
      signals.push({
        id: 'vwap-ema-trend',
        strategy: 'VWAP + EMA 8/13 Continuation',
        direction: 'NEUTRAL',
        status: 'NO_SIGNAL',
        reason: 'Price, VWAP, EMA 8/13, and Supertrend are not aligned in a single direction.',
      });
    }
  }

  // 2. RSI + MACD Momentum Check
  if (snap.rsi14 !== null && snap.macd !== null) {
    const bullMom = snap.rsi14 >= 55 && snap.rsi14 <= 72 && snap.macd.histogram > 0;
    const bearMom = snap.rsi14 <= 45 && snap.rsi14 >= 28 && snap.macd.histogram < 0;

    if (bullMom) {
      signals.push({
        id: 'momentum-filter',
        strategy: 'RSI / MACD Momentum Filter',
        direction: 'BULLISH',
        status: 'CONFIRMED',
        reason: `RSI(14) healthy at ${snap.rsi14.toFixed(1)} with positive MACD histogram (${snap.macd.histogram.toFixed(2)}).`,
      });
    } else if (bearMom) {
      signals.push({
        id: 'momentum-filter',
        strategy: 'RSI / MACD Momentum Filter',
        direction: 'BEARISH',
        status: 'CONFIRMED',
        reason: `RSI(14) weak at ${snap.rsi14.toFixed(1)} with negative MACD histogram (${snap.macd.histogram.toFixed(2)}).`,
      });
    } else {
      signals.push({
        id: 'momentum-filter',
        strategy: 'RSI / MACD Momentum Filter',
        direction: 'NEUTRAL',
        status: 'NO_SIGNAL',
        reason: `RSI(14) at ${snap.rsi14.toFixed(1)} / MACD hist ${snap.macd.histogram.toFixed(2)} — no clean directional edge.`,
      });
    }
  }

  return signals;
}

/**
 * Generates Scalping, Intraday, and Swing playbook cards using ATR + structure.
 * Strictly follows rule: Never show a trade recommendation when underlying conditions are not satisfied.
 */
export function buildStockPlaybooks(
  candles: NormalizedCandle[],
  snap: StockTechnicalSnapshot
): StockPlaybookSection[] {
  const noData = (horizon: StockPlaybookSection['horizon']): StockPlaybookSection => ({
    horizon,
    direction: 'NEUTRAL',
    strategy: 'No Qualifying Setup',
    status: 'NO_SETUP',
    entryConditions: ['Load live/delayed or DEMO candles to evaluate ATR & structure rules.'],
    entryZone: null,
    stopLoss: null,
    target1: null,
    target2: null,
    target3: null,
    riskReward: null,
    invalidation: 'Setup unavailable without valid OHLCV data.',
  });

  if (candles.length < 30 || snap.lastClose === null || snap.atr14 === null || snap.atr14 <= 0) {
    return [noData('SCALPING'), noData('INTRADAY'), noData('SWING')];
  }

  const price = snap.lastClose;
  const atr = snap.atr14;
  const r2 = (v: number) => Number(v.toFixed(2));

  const buildPlaybook = (
    horizon: StockPlaybookSection['horizon'],
    strategyName: string,
    bullCond: boolean,
    bearCond: boolean,
    slAtrMult: number,
    conditionsText: string[],
    invalidationText: string
  ): StockPlaybookSection => {
    if (!bullCond && !bearCond) {
      return {
        horizon,
        direction: 'NEUTRAL',
        strategy: strategyName,
        status: 'NO_SETUP',
        entryConditions: conditionsText,
        entryZone: null,
        stopLoss: null,
        target1: null,
        target2: null,
        target3: null,
        riskReward: null,
        invalidation: `Conditions not met — no entry recommended. ${invalidationText}`,
      };
    }

    const isBull = bullCond;
    const risk = Math.max(atr * slAtrMult, price * 0.0025);
    const entryLow = r2(price - risk * 0.15);
    const entryHigh = r2(price + risk * 0.15);
    const sl = r2(isBull ? price - risk : price + risk);
    const t1 = r2(isBull ? price + risk * 1.5 : price - risk * 1.5);
    const t2 = r2(isBull ? price + risk * 2.5 : price - risk * 2.5);
    const t3 = r2(isBull ? price + risk * 3.5 : price - risk * 3.5);

    return {
      horizon,
      direction: isBull ? 'BULLISH' : 'BEARISH',
      strategy: strategyName,
      status: 'READY',
      entryConditions: conditionsText,
      entryZone: `₹${entryLow.toLocaleString('en-IN')} – ₹${entryHigh.toLocaleString('en-IN')}`,
      stopLoss: sl,
      target1: t1,
      target2: t2,
      target3: t3,
      riskReward: '1 : 1.5 / 2.5 / 3.5',
      invalidation: invalidationText,
    };
  };

  // Scalping: VWAP + EMA 8/13 alignment
  const scalpBull =
    snap.vwap !== null && snap.ema8 !== null && snap.ema13 !== null && price > snap.vwap && snap.ema8 > snap.ema13;
  const scalpBear =
    snap.vwap !== null && snap.ema8 !== null && snap.ema13 !== null && price < snap.vwap && snap.ema8 < snap.ema13;

  // Intraday: VWAP + EMA 20 + Supertrend(10,3) + RSI confirmation
  const intraBull =
    scalpBull &&
    snap.ema20 !== null &&
    price > snap.ema20 &&
    snap.supertrend?.direction === 1 &&
    (snap.rsi14 ?? 50) >= 52 &&
    (snap.rsi14 ?? 50) <= 74;
  const intraBear =
    scalpBear &&
    snap.ema20 !== null &&
    price < snap.ema20 &&
    snap.supertrend?.direction === -1 &&
    (snap.rsi14 ?? 50) <= 48 &&
    (snap.rsi14 ?? 50) >= 26;

  // Swing: EMA 20 > EMA 50 + Supertrend + MACD alignment
  const swingBull =
    snap.ema20 !== null &&
    snap.ema50 !== null &&
    price > snap.ema20 &&
    snap.ema20 > snap.ema50 &&
    snap.supertrend?.direction === 1 &&
    (snap.macd?.histogram ?? 0) > 0;
  const swingBear =
    snap.ema20 !== null &&
    snap.ema50 !== null &&
    price < snap.ema20 &&
    snap.ema20 < snap.ema50 &&
    snap.supertrend?.direction === -1 &&
    (snap.macd?.histogram ?? 0) < 0;

  return [
    buildPlaybook(
      'SCALPING',
      'EMA 8/13 Pullback & VWAP Momentum',
      scalpBull,
      scalpBear,
      1.0,
      [
        'Price decisively above/below session VWAP',
        'EMA 8 stacked on trend side of EMA 13',
        'ATR-calibrated stop distance (1.0 × ATR)',
      ],
      'Invalidated on candle close across session VWAP or EMA 13 reversal.'
    ),
    buildPlaybook(
      'INTRADAY',
      'VWAP + Supertrend(10,3) Trend Continuation',
      intraBull,
      intraBear,
      1.5,
      [
        'Aligned with VWAP, EMA 8/13/20, and Supertrend(10,3)',
        'RSI(14) in non-exhausted momentum zone (52–74 long / 26–48 short)',
        'ATR-calibrated stop distance (1.5 × ATR)',
      ],
      'Invalidated if Supertrend flips or price closes back beyond EMA 20.'
    ),
    buildPlaybook(
      'SWING',
      'EMA 20/50 Structural Trend & MACD',
      swingBull,
      swingBear,
      2.2,
      [
        'Price and EMA 20 aligned beyond EMA 50 trend baseline',
        'Supertrend(10,3) and MACD histogram confirm directional momentum',
        'Wider structural swing stop (2.2 × ATR)',
      ],
      'Invalidated on daily/4H close crossing EMA 50 or MACD zero-line breakdown.'
    ),
  ];
}
