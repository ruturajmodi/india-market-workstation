import { AUTO_STRATEGY_MAP, DEFAULT_AUTO_STRATEGIES } from '../../config/autoTradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import { EquityCurvePoint } from '../../types/backtesting';
import {
  AutoCapitalConfig,
  AutoExecutionRecord,
  AutoStrategyId,
  ExtendedPerformanceMetrics,
  MarketConditionRegime,
  PaperToLiveReadinessReport,
  PerformanceFilterState,
  PortfolioBacktestConfig,
  PortfolioBacktestResult,
  PortfolioBacktestTrade,
  PortfolioBreakdownRow,
  PortfolioSimulationAudit,
  ReadinessPillarEvaluation,
  TradingSessionWindow,
} from '../../types/autoTrading';
import { DataFreshness, NormalizedCandle } from '../../types/market';
import { RiskGuardState, TradeJournalEntry } from '../../types/trading';
import {
  calculateATR,
  calculateEMA,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from '../../utils/indicators';
import {
  applyRealisticSlippage,
  calculateIndianEquityCharges,
} from '../../utils/paperTradingEngine';
import { detectCandlestickPatterns } from '../../utils/scannerEngine';
import { NSE_EQUITY_TICK_SIZE, roundToTick } from '../../utils/signalEngine';
import { automatedPaperExecutionEngine } from './AutomatedPaperExecutionEngine';
import { capitalAllocationManager } from './CapitalAllocationManager';

export const SESSION_WINDOW_LABELS: Record<TradingSessionWindow, string> = {
  OPEN_DRIVE: '09:15–10:00 (Open Drive)',
  MORNING_TREND: '10:00–11:30 (Morning)',
  MIDDAY: '11:30–13:30 (Midday)',
  AFTERNOON: '13:30–14:30 (Afternoon)',
  CLOSING_HOUR: '14:30–15:30 (Closing)',
  SWING: 'Swing / Outside Intraday',
};

export const MARKET_CONDITION_LABELS: Record<MarketConditionRegime, string> = {
  TRENDING: 'Trending',
  RANGE_BOUND: 'Range-Bound',
  HIGH_VOLATILITY: 'High Volatility',
};

export const DEFAULT_PORTFOLIO_BACKTEST_CONFIG: PortfolioBacktestConfig = {
  symbols: ['NIFTY 50', 'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'SBIN'],
  enabledAutoStrategies: DEFAULT_AUTO_STRATEGIES.map((s) => s.id),
  timeframe: '15m',
  startDate: '2026-10-15',
  endDate: '2026-12-18',
  directionFilter: 'BOTH',
  sessionFilter: 'ALL',
  marketConditionFilter: 'ALL',
  totalTradingCapital: 100000,
  maxAllocationPctPerTrade: 50,
  maxRiskPctPerTrade: 1.5,
  maxDailyLossRs: 2500,
  maxWeeklyLossRs: 6000,
  maxSimultaneousPositions: 1,
  maxDailyCompletedEntries: 3,
  signalExpiryMinutes: 30,
  maxEntryDeviationPct: 0.65,
  bidAskSpreadBps: 4,
  slippageBps: 5,
  slAtrMult: 1.25,
  maxSlAtrMult: 2.5,
  tp1R: 1.5,
  tp2R: 2.5,
  tp3R: 3.5,
  tp1BookPct: 40,
  tp2BookPct: 30,
  tp3BookPct: 30,
  trailSlAfterT1: true,
  enableGapHandling: true,
  enableSessionEndExit: true,
  sessionEndExitIst: '15:15',
  maxHoldingBars: 36,
};

export const DEFAULT_PERFORMANCE_FILTERS: PerformanceFilterState = {
  strategy: 'ALL',
  symbol: 'ALL',
  timeframe: 'ALL',
  startDate: '',
  endDate: '',
  direction: 'ALL',
  session: 'ALL',
  marketCondition: 'ALL',
};

function getIstMeta(unixSec: number): {
  dayKey: string;
  weekKey: string;
  minutes: number;
  sessionWindow: TradingSessionWindow;
} {
  const istMs = (unixSec + 19800) * 1000;
  const d = new Date(istMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const dd = d.getUTCDate();
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  const dayKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;

  // ISO week key in IST
  const utcDate = new Date(Date.UTC(y, m, dd));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekKey = `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  let sessionWindow: TradingSessionWindow = 'SWING';
  if (mins >= 9 * 60 + 15 && mins < 10 * 60) sessionWindow = 'OPEN_DRIVE';
  else if (mins >= 10 * 60 && mins < 11 * 60 + 30) sessionWindow = 'MORNING_TREND';
  else if (mins >= 11 * 60 + 30 && mins < 13 * 60 + 30) sessionWindow = 'MIDDAY';
  else if (mins >= 13 * 60 + 30 && mins < 14 * 60 + 30) sessionWindow = 'AFTERNOON';
  else if (mins >= 14 * 60 + 30 && mins <= 15 * 60 + 35) sessionWindow = 'CLOSING_HOUR';

  return { dayKey, weekKey, minutes: mins, sessionWindow };
}

export function classifyIstSessionFromIso(isoUtc: string): TradingSessionWindow {
  const ms = Date.parse(isoUtc);
  if (Number.isNaN(ms)) return 'SWING';
  return getIstMeta(Math.floor(ms / 1000)).sessionWindow;
}

function parseHhMmToMin(hhmm: string, fallback: number): number {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

interface SymbolCausalSeries {
  symbol: string;
  candles: NormalizedCandle[];
  indexByTime: Map<number, number>;
  vwap: Array<number | undefined>;
  ema8: Array<number | undefined>;
  ema13: Array<number | undefined>;
  ema20: Array<number | undefined>;
  rsi: Array<number | undefined>;
  atr: Array<number | undefined>;
  stDir: Array<1 | -1 | undefined>;
  avgVol20: number[];
  orb930Map: Map<string, { high: number; low: number; readyAfterIdx: number }>;
  regimes: MarketConditionRegime[];
}

function precomputeCausalSeries(symbol: string, rawCandles: NormalizedCandle[]): SymbolCausalSeries {
  const candles = [...rawCandles].sort((a, b) => a.time - b.time);
  const n = candles.length;
  const indexByTime = new Map<number, number>();
  candles.forEach((c, idx) => indexByTime.set(c.time, idx));

  const vwapMap = new Map(calculateVWAP(candles).points.map((p) => [p.time, p.value]));
  const ema8Map = new Map(calculateEMA(candles, 8).map((p) => [p.time, p.value]));
  const ema13Map = new Map(calculateEMA(candles, 13).map((p) => [p.time, p.value]));
  const ema20Map = new Map(calculateEMA(candles, 20).map((p) => [p.time, p.value]));
  const rsiMap = new Map(calculateRSI(candles, 14).map((p) => [p.time, p.value]));
  const atrMap = new Map(calculateATR(candles, 14).map((p) => [p.time, p.value]));
  const stMap = new Map(calculateSupertrend(candles, 10, 3).map((p) => [p.time, p.direction]));

  const vwap = candles.map((c) => vwapMap.get(c.time));
  const ema8 = candles.map((c) => ema8Map.get(c.time));
  const ema13 = candles.map((c) => ema13Map.get(c.time));
  const ema20 = candles.map((c) => ema20Map.get(c.time));
  const rsi = candles.map((c) => rsiMap.get(c.time));
  const atr = candles.map((c) => atrMap.get(c.time));
  const stDir = candles.map((c) => stMap.get(c.time));

  // Strictly causal trailing 20-bar volume average (bars [i-20..i-1])
  const avgVol20: number[] = new Array(n).fill(1);
  let rolling = 0;
  for (let i = 0; i < n; i += 1) {
    if (i >= 20) {
      avgVol20[i] = rolling / 20;
      rolling -= candles[i - 20].volume;
    } else if (i > 0) {
      avgVol20[i] = rolling / i;
    }
    rolling += candles[i].volume;
  }

  // Strictly causal 9:30–9:35 IST Opening Range (fallback: bar index 2 of day if >5m TF)
  const orb930Map = new Map<string, { high: number; low: number; readyAfterIdx: number }>();
  const dayBarCounts = new Map<string, number>();
  for (let i = 0; i < n; i += 1) {
    const meta = getIstMeta(candles[i].time);
    const cnt = (dayBarCounts.get(meta.dayKey) || 0) + 1;
    dayBarCounts.set(meta.dayKey, cnt);

    // Exact 09:30–09:35 IST window (mins >= 570 && mins < 575)
    if (meta.minutes >= 570 && meta.minutes < 575) {
      const ex = orb930Map.get(meta.dayKey);
      if (!ex) {
        orb930Map.set(meta.dayKey, { high: candles[i].high, low: candles[i].low, readyAfterIdx: i });
      } else {
        ex.high = Math.max(ex.high, candles[i].high);
        ex.low = Math.min(ex.low, candles[i].low);
        ex.readyAfterIdx = i;
      }
    } else if (!orb930Map.has(meta.dayKey) && cnt === 2) {
      // Proxy for 15m/30m/1h bars where exact 5m 9:30 bar isn't separated
      orb930Map.set(meta.dayKey, { high: candles[i].high, low: candles[i].low, readyAfterIdx: i });
    }
  }

  // Strictly causal Market Condition classification using only bar i values
  const regimes: MarketConditionRegime[] = new Array(n).fill('RANGE_BOUND');
  for (let i = 0; i < n; i += 1) {
    const a = atr[i];
    const e8 = ema8[i];
    const e20 = ema20[i];
    const close = candles[i].close;
    if (a === undefined || close <= 0) continue;
    const atrPct = (a / close) * 100;
    if (atrPct >= 0.72) {
      regimes[i] = 'HIGH_VOLATILITY';
    } else if (e8 !== undefined && e20 !== undefined && Math.abs(e8 - e20) / Math.max(a, 0.01) >= 0.55) {
      regimes[i] = 'TRENDING';
    } else {
      regimes[i] = 'RANGE_BOUND';
    }
  }

  return {
    symbol,
    candles,
    indexByTime,
    vwap,
    ema8,
    ema13,
    ema20,
    rsi,
    atr,
    stDir,
    avgVol20,
    orb930Map,
    regimes,
  };
}

interface RawSignalProposal {
  symbol: string;
  autoStrategyId: AutoStrategyId;
  strategyName: string;
  direction: 'LONG' | 'SHORT';
  signalTimeSec: number;
  expiryTimeSec: number;
  signalPrice: number;
  stopLoss: number;
  target1: number;
  target2: number;
  target3: number;
  priorityScore: number;
  sessionWindow: TradingSessionWindow;
  marketCondition: MarketConditionRegime;
}

function detectCausalPortfolioProposals(
  series: SymbolCausalSeries,
  i: number,
  config: PortfolioBacktestConfig
): RawSignalProposal[] {
  if (i < 25) return [];
  const cur = series.candles[i];
  const prev = series.candles[i - 1];
  const vwap = series.vwap[i];
  const prevVwap = series.vwap[i - 1];
  const ema8 = series.ema8[i];
  const prevEma8 = series.ema8[i - 1];
  const ema13 = series.ema13[i];
  const prevEma13 = series.ema13[i - 1];
  const ema20 = series.ema20[i];
  const rsi = series.rsi[i];
  const prevRsi = series.rsi[i - 1];
  const atr = series.atr[i];
  const stDir = series.stDir[i];

  if (
    vwap === undefined ||
    prevVwap === undefined ||
    ema8 === undefined ||
    prevEma8 === undefined ||
    ema13 === undefined ||
    prevEma13 === undefined ||
    ema20 === undefined ||
    rsi === undefined ||
    prevRsi === undefined ||
    atr === undefined ||
    stDir === undefined
  ) {
    return [];
  }

  const meta = getIstMeta(cur.time);
  if (config.sessionFilter !== 'ALL' && meta.sessionWindow !== config.sessionFilter) return [];
  const regime = series.regimes[i];
  if (config.marketConditionFilter !== 'ALL' && regime !== config.marketConditionFilter) return [];

  const enabled = new Set(config.enabledAutoStrategies);
  const close = cur.close;
  const barRange = Math.max(cur.high - cur.low, 0.01);
  const body = Math.abs(cur.close - cur.open);
  const lowerWick = Math.min(cur.open, cur.close) - cur.low;
  const upperWick = cur.high - Math.max(cur.open, cur.close);
  const volRatio = cur.volume / Math.max(series.avgVol20[i], 1);

  let prior20High = -Infinity;
  let prior20Low = Infinity;
  for (let k = i - 20; k < i; k += 1) {
    if (series.candles[k].high > prior20High) prior20High = series.candles[k].high;
    if (series.candles[k].low < prior20Low) prior20Low = series.candles[k].low;
  }

  const orb = series.orb930Map.get(meta.dayKey);
  const orbReady = Boolean(orb && i > orb.readyAfterIdx);

  const rawHits: Array<{
    autoStrategyId: AutoStrategyId;
    direction: 'LONG' | 'SHORT';
    slRef: number;
    baseStrength: number;
  }> = [];

  // 1. VWAP Breakout & Rejection
  if (enabled.has('VWAP_BREAKOUT_REJECTION')) {
    if (prev.close <= prevVwap && close > vwap && body >= barRange * 0.45 && volRatio >= 1.1) {
      rawHits.push({ autoStrategyId: 'VWAP_BREAKOUT_REJECTION', direction: 'LONG', slRef: Math.min(cur.low, vwap - atr * 0.4), baseStrength: 82 });
    } else if (prev.close >= prevVwap && close < vwap && body >= barRange * 0.45 && volRatio >= 1.1) {
      rawHits.push({ autoStrategyId: 'VWAP_BREAKOUT_REJECTION', direction: 'SHORT', slRef: Math.max(cur.high, vwap + atr * 0.4), baseStrength: 82 });
    } else if (cur.low <= vwap * 1.002 && close > vwap && lowerWick >= barRange * 0.38 && close >= cur.open) {
      rawHits.push({ autoStrategyId: 'VWAP_BREAKOUT_REJECTION', direction: 'LONG', slRef: cur.low, baseStrength: 80 });
    } else if (cur.high >= vwap * 0.998 && close < vwap && upperWick >= barRange * 0.38 && close <= cur.open) {
      rawHits.push({ autoStrategyId: 'VWAP_BREAKOUT_REJECTION', direction: 'SHORT', slRef: cur.high, baseStrength: 80 });
    }
  }

  // 2. 9:30–9:35 ORB
  if (enabled.has('ORB_930_935') && orbReady && orb) {
    if (prev.close <= orb.high && close > orb.high && close > vwap && close > cur.open) {
      rawHits.push({ autoStrategyId: 'ORB_930_935', direction: 'LONG', slRef: Math.max(orb.low, orb.high - atr), baseStrength: 88 });
    } else if (prev.close >= orb.low && close < orb.low && close < vwap && close < cur.open) {
      rawHits.push({ autoStrategyId: 'ORB_930_935', direction: 'SHORT', slRef: Math.min(orb.high, orb.low + atr), baseStrength: 88 });
    }
  }

  // 3. EMA 8/13 Pullback & Reversal
  if (enabled.has('EMA_8_13_PULLBACK_REVERSAL')) {
    if (ema8 > ema13 && ema13 > ema20 && cur.low <= ema13 * 1.001 && close > ema8 && close > cur.open) {
      rawHits.push({ autoStrategyId: 'EMA_8_13_PULLBACK_REVERSAL', direction: 'LONG', slRef: Math.min(ema20, cur.low), baseStrength: 78 });
    } else if (ema8 < ema13 && ema13 < ema20 && cur.high >= ema13 * 0.999 && close < ema8 && close < cur.open) {
      rawHits.push({ autoStrategyId: 'EMA_8_13_PULLBACK_REVERSAL', direction: 'SHORT', slRef: Math.max(ema20, cur.high), baseStrength: 78 });
    } else if (prevEma8 <= prevEma13 && ema8 > ema13 && stDir === 1 && close > vwap) {
      rawHits.push({ autoStrategyId: 'EMA_8_13_PULLBACK_REVERSAL', direction: 'LONG', slRef: Math.min(ema13, cur.low), baseStrength: 76 });
    } else if (prevEma8 >= prevEma13 && ema8 < ema13 && stDir === -1 && close < vwap) {
      rawHits.push({ autoStrategyId: 'EMA_8_13_PULLBACK_REVERSAL', direction: 'SHORT', slRef: Math.max(ema13, cur.high), baseStrength: 76 });
    }
  }

  // 4. Support & Resistance Breakout
  if (enabled.has('SR_BREAKOUT')) {
    if (prev.close <= prior20High && close > prior20High && volRatio >= 1.15) {
      rawHits.push({ autoStrategyId: 'SR_BREAKOUT', direction: 'LONG', slRef: Math.min(cur.low, prior20High - atr * 0.5), baseStrength: 83 });
    } else if (prev.close >= prior20Low && close < prior20Low && volRatio >= 1.15) {
      rawHits.push({ autoStrategyId: 'SR_BREAKOUT', direction: 'SHORT', slRef: Math.max(cur.high, prior20Low + atr * 0.5), baseStrength: 83 });
    }
  }

  // 5. Support & Resistance Rejection
  if (enabled.has('SR_REJECTION')) {
    if (cur.high >= prior20High * 0.998 && close < prior20High && upperWick >= barRange * 0.42 && close <= cur.open) {
      rawHits.push({ autoStrategyId: 'SR_REJECTION', direction: 'SHORT', slRef: cur.high, baseStrength: 77 });
    } else if (cur.low <= prior20Low * 1.002 && close > prior20Low && lowerWick >= barRange * 0.42 && close >= cur.open) {
      rawHits.push({ autoStrategyId: 'SR_REJECTION', direction: 'LONG', slRef: cur.low, baseStrength: 77 });
    }
  }

  // 6. Volume Expansion Breakout
  if (enabled.has('VOLUME_EXPANSION_BREAKOUT')) {
    if (volRatio >= 1.5 && prev.close <= prior20High && close > prior20High) {
      rawHits.push({ autoStrategyId: 'VOLUME_EXPANSION_BREAKOUT', direction: 'LONG', slRef: Math.min(cur.low, prior20High - atr * 0.5), baseStrength: 86 });
    } else if (volRatio >= 1.5 && prev.close >= prior20Low && close < prior20Low) {
      rawHits.push({ autoStrategyId: 'VOLUME_EXPANSION_BREAKOUT', direction: 'SHORT', slRef: Math.max(cur.high, prior20Low + atr * 0.5), baseStrength: 86 });
    }
  }

  // 7. Momentum & Relative Strength
  if (enabled.has('MOMENTUM_RS')) {
    if (prevRsi < 60 && rsi >= 60 && rsi <= 76 && close > vwap && ema8 > ema13 && stDir === 1) {
      rawHits.push({ autoStrategyId: 'MOMENTUM_RS', direction: 'LONG', slRef: Math.min(ema13, vwap), baseStrength: 79 });
    } else if (prevRsi > 40 && rsi <= 40 && rsi >= 24 && close < vwap && ema8 < ema13 && stDir === -1) {
      rawHits.push({ autoStrategyId: 'MOMENTUM_RS', direction: 'SHORT', slRef: Math.max(ema13, vwap), baseStrength: 79 });
    }
  }

  // 8. Candlestick Reversal at Important Levels
  if (enabled.has('CANDLESTICK_REVERSAL_LEVELS')) {
    const pats = detectCandlestickPatterns(series.candles.slice(i - 2, i + 1));
    const nearSup = Math.abs(close - prior20Low) / close <= 0.008 || Math.abs(close - vwap) / close <= 0.005;
    const nearRes = Math.abs(close - prior20High) / close <= 0.008 || Math.abs(close - vwap) / close <= 0.005;
    if (pats.bullishPattern && nearSup) {
      rawHits.push({ autoStrategyId: 'CANDLESTICK_REVERSAL_LEVELS', direction: 'LONG', slRef: cur.low, baseStrength: 75 });
    } else if (pats.bearishPattern && nearRes) {
      rawHits.push({ autoStrategyId: 'CANDLESTICK_REVERSAL_LEVELS', direction: 'SHORT', slRef: cur.high, baseStrength: 75 });
    }
  }

  const proposals: RawSignalProposal[] = [];
  const safeAtr = Math.max(atr, close * 0.0015);
  const minDist = safeAtr * Math.max(0.45, config.slAtrMult * 0.7);
  const maxDist = safeAtr * Math.max(config.slAtrMult, config.maxSlAtrMult);

  for (const hit of rawHits) {
    if (config.directionFilter === 'BULLISH' && hit.direction !== 'LONG') continue;
    if (config.directionFilter === 'BEARISH' && hit.direction !== 'SHORT') continue;

    const isLong = hit.direction === 'LONG';
    const rawDist = isLong
      ? close - (hit.slRef - safeAtr * 0.15)
      : hit.slRef + safeAtr * 0.15 - close;
    const clampedDist = Math.min(maxDist, Math.max(minDist, rawDist > 0 ? rawDist : safeAtr * config.slAtrMult));
    const stopLoss = roundToTick(isLong ? close - clampedDist : close + clampedDist);
    const risk = Math.max(NSE_EQUITY_TICK_SIZE, Number(Math.abs(close - stopLoss).toFixed(2)));

    const target1 = roundToTick(isLong ? close + risk * config.tp1R : close - risk * config.tp1R);
    const target2 = roundToTick(isLong ? close + risk * config.tp2R : close - risk * config.tp2R);
    const target3 = roundToTick(isLong ? close + risk * config.tp3R : close - risk * config.tp3R);

    // Transparent causal priority score (no look-ahead)
    const trendBonus = (isLong && stDir === 1 && close > vwap) || (!isLong && stDir === -1 && close < vwap) ? 6 : 0;
    const volBonus = volRatio >= 1.5 ? 5 : volRatio >= 1.2 ? 3 : 0;
    const rrBonus = config.tp1R >= 2 ? 4 : config.tp1R >= 1.5 ? 2 : 0;
    const priorityScore = Math.min(99, Math.round(hit.baseStrength + trendBonus + volBonus + rrBonus));

    proposals.push({
      symbol: series.symbol,
      autoStrategyId: hit.autoStrategyId,
      strategyName: AUTO_STRATEGY_MAP[hit.autoStrategyId]?.name || hit.autoStrategyId,
      direction: hit.direction,
      signalTimeSec: cur.time,
      expiryTimeSec: cur.time + Math.max(5, config.signalExpiryMinutes) * 60,
      signalPrice: close,
      stopLoss,
      target1,
      target2,
      target3,
      priorityScore,
      sessionWindow: meta.sessionWindow,
      marketCondition: regime,
    });
  }

  return proposals;
}

interface ActiveSimPosition {
  id: string;
  symbol: string;
  autoStrategyId: AutoStrategyId;
  strategyName: string;
  direction: 'LONG' | 'SHORT';
  sessionWindow: TradingSessionWindow;
  marketCondition: MarketConditionRegime;
  signalTimeSec: number;
  entryTimeSec: number;
  signalPrice: number;
  entryPrice: number;
  originalSl: number;
  currentSl: number;
  target1: number;
  target2: number;
  target3: number;
  initialQty: number;
  remainingQty: number;
  priorityScore: number;
  realizedGross: number;
  totalCharges: number;
  totalSlippageCost: number;
  weightedExitSum: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  trailingSlTriggered: boolean;
  gapHandled: boolean;
  barsHeld: number;
}

export function computeExtendedPerformanceMetrics(
  trades: PortfolioBacktestTrade[],
  startingCapital: number
): { metrics: ExtendedPerformanceMetrics; equityCurve: EquityCurvePoint[] } {
  const ordered = [...trades].sort((a, b) => a.exitTime.localeCompare(b.exitTime));
  const totalTrades = ordered.length;
  const winners = ordered.filter((t) => t.netPnl > 0);
  const losers = ordered.filter((t) => t.netPnl < 0);
  const breakevens = ordered.filter((t) => t.netPnl === 0);

  const grossProfit = Number(winners.reduce((a, t) => a + Math.max(0, t.grossPnl), 0).toFixed(2));
  const grossLoss = Number(Math.abs(losers.reduce((a, t) => a + Math.min(0, t.grossPnl), 0)).toFixed(2));
  const grossPnl = Number(ordered.reduce((a, t) => a + t.grossPnl, 0).toFixed(2));
  const netPnl = Number(ordered.reduce((a, t) => a + t.netPnl, 0).toFixed(2));

  const netWinSum = winners.reduce((a, t) => a + t.netPnl, 0);
  const netLossAbs = Math.abs(losers.reduce((a, t) => a + t.netPnl, 0));

  const winRate = totalTrades > 0 ? Number(((winners.length / totalTrades) * 100).toFixed(1)) : 0;
  const avgProfit = winners.length > 0 ? Number((netWinSum / winners.length).toFixed(2)) : 0;
  const avgLoss = losers.length > 0 ? Number((netLossAbs / losers.length).toFixed(2)) : 0;
  const profitFactor =
    netLossAbs > 0 ? Number((netWinSum / netLossAbs).toFixed(2)) : netWinSum > 0 ? null : 0;
  const avgAchievedRR = avgLoss > 0 ? Number((avgProfit / avgLoss).toFixed(2)) : avgProfit > 0 ? 9.99 : 0;

  const expectancyRs = totalTrades > 0 ? Number((netPnl / totalTrades).toFixed(2)) : 0;
  const expectancyR =
    totalTrades > 0
      ? Number((ordered.reduce((a, t) => a + t.rMultiple, 0) / totalTrades).toFixed(2))
      : 0;

  // Max consecutive wins & losses
  let curWin = 0;
  let curLoss = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  for (const t of ordered) {
    if (t.netPnl > 0) {
      curWin += 1;
      curLoss = 0;
      if (curWin > maxConsecutiveWins) maxConsecutiveWins = curWin;
    } else if (t.netPnl < 0) {
      curLoss += 1;
      curWin = 0;
      if (curLoss > maxConsecutiveLosses) maxConsecutiveLosses = curLoss;
    } else {
      curWin = 0;
      curLoss = 0;
    }
  }

  // Avg holding duration (minutes & bars)
  const avgHoldingMinutes =
    totalTrades > 0
      ? Number((ordered.reduce((a, t) => a + t.holdingMinutes, 0) / totalTrades).toFixed(1))
      : 0;
  const avgHoldingBars =
    totalTrades > 0
      ? Number((ordered.reduce((a, t) => a + t.barsHeld, 0) / totalTrades).toFixed(1))
      : 0;

  // Brokerage & slippage impact
  const totalBrokerageCharges = Number(ordered.reduce((a, t) => a + t.charges, 0).toFixed(2));
  const totalSlippageImpact = Number(ordered.reduce((a, t) => a + t.slippageAndSpreadCost, 0).toFixed(2));
  const totalCostImpact = Number((totalBrokerageCharges + totalSlippageImpact).toFixed(2));
  const absGrossBase = Math.max(1, Math.abs(grossPnl) + totalSlippageImpact);
  const costImpactPctOfGross =
    totalTrades > 0 ? Number(((totalCostImpact / absGrossBase) * 100).toFixed(1)) : 0;

  // Equity curve & Max Drawdown
  const equityCurve: EquityCurvePoint[] = [
    {
      index: 0,
      timestamp: ordered[0]?.entryTime || new Date().toISOString(),
      dateLabel: 'Start',
      equity: startingCapital,
      cumulativePnl: 0,
      drawdownRs: 0,
      drawdownPct: 0,
    },
  ];

  let eq = startingCapital;
  let peak = startingCapital;
  let maxDrawdownRs = 0;
  let maxDrawdownPct = 0;

  ordered.forEach((t, idx) => {
    eq = Number((eq + t.netPnl).toFixed(2));
    if (eq > peak) peak = eq;
    const ddRs = Number((peak - eq).toFixed(2));
    const ddPct = peak > 0 ? Number(((ddRs / peak) * 100).toFixed(2)) : 0;
    if (ddRs > maxDrawdownRs) maxDrawdownRs = ddRs;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    equityCurve.push({
      index: idx + 1,
      timestamp: t.exitTime,
      dateLabel: t.entryDateIst.split(' ')[0] || t.exitTime.slice(0, 10),
      equity: eq,
      cumulativePnl: Number((eq - startingCapital).toFixed(2)),
      drawdownRs: ddRs,
      drawdownPct: ddPct,
    });
  });

  return {
    metrics: {
      totalTrades,
      winningTrades: winners.length,
      losingTrades: losers.length,
      breakevenTrades: breakevens.length,
      winRate,
      grossProfit,
      grossLoss,
      grossPnl,
      netPnl,
      avgProfit,
      avgLoss,
      profitFactor,
      maxDrawdownRs,
      maxDrawdownPct,
      expectancyRs,
      expectancyR,
      avgAchievedRR,
      maxConsecutiveWins,
      maxConsecutiveLosses,
      avgHoldingMinutes,
      avgHoldingBars,
      totalBrokerageCharges,
      totalSlippageImpact,
      totalCostImpact,
      costImpactPctOfGross,
      endingEquity: eq,
      returnPct:
        startingCapital > 0 ? Number((((eq - startingCapital) / startingCapital) * 100).toFixed(2)) : 0,
    },
    equityCurve,
  };
}

function aggregatePortfolioBreakdown(
  trades: PortfolioBacktestTrade[],
  keyFn: (t: PortfolioBacktestTrade) => { key: string; label: string }
): PortfolioBreakdownRow[] {
  const map = new Map<string, { label: string; rows: PortfolioBacktestTrade[] }>();
  for (const t of trades) {
    const { key, label } = keyFn(t);
    const ex = map.get(key);
    if (ex) ex.rows.push(t);
    else map.set(key, { label, rows: [t] });
  }

  return Array.from(map.entries())
    .map(([key, { label, rows }]) => {
      const wins = rows.filter((r) => r.netPnl > 0);
      const losses = rows.filter((r) => r.netPnl < 0);
      const winSum = wins.reduce((a, r) => a + r.netPnl, 0);
      const lossAbs = Math.abs(losses.reduce((a, r) => a + r.netPnl, 0));
      return {
        key,
        label,
        trades: rows.length,
        wins: wins.length,
        losses: losses.length,
        winRate: rows.length > 0 ? Number(((wins.length / rows.length) * 100).toFixed(1)) : 0,
        grossPnl: Number(rows.reduce((a, r) => a + r.grossPnl, 0).toFixed(2)),
        charges: Number(rows.reduce((a, r) => a + r.charges, 0).toFixed(2)),
        slippageCost: Number(rows.reduce((a, r) => a + r.slippageAndSpreadCost, 0).toFixed(2)),
        netPnl: Number(rows.reduce((a, r) => a + r.netPnl, 0).toFixed(2)),
        profitFactor: lossAbs > 0 ? Number((winSum / lossAbs).toFixed(2)) : winSum > 0 ? null : 0,
        avgR: rows.length > 0 ? Number((rows.reduce((a, r) => a + r.rMultiple, 0) / rows.length).toFixed(2)) : 0,
        avgHoldMin:
          rows.length > 0
            ? Number((rows.reduce((a, r) => a + r.holdingMinutes, 0) / rows.length).toFixed(1))
            : 0,
      };
    })
    .sort((a, b) => b.netPnl - a.netPnl);
}

/**
 * Converts Forward Paper TradeJournalEntry[] into normalized PortfolioBacktestTrade[]
 * so users can apply the exact same 7 Phase 14 filters and 13 metrics to forward paper testing.
 */
export function journalEntriesToPortfolioTrades(
  entries: TradeJournalEntry[],
  estimatedSlippageBps = 5
): PortfolioBacktestTrade[] {
  return entries.map((e) => {
    const entryMs = Date.parse(e.entryTime);
    const exitMs = Date.parse(e.exitTime);
    const holdMin =
      !Number.isNaN(entryMs) && !Number.isNaN(exitMs) && exitMs >= entryMs
        ? Number(((exitMs - entryMs) / 60000).toFixed(1))
        : 0;
    const estSlip = Number(((e.entryPrice + e.exitPrice) * e.quantity * (estimatedSlippageBps / 10000)).toFixed(2));
    const regime: MarketConditionRegime =
      Math.abs(e.rMultiple) >= 1.8 ? 'TRENDING' : Math.abs(e.exitPrice - e.entryPrice) / Math.max(e.entryPrice, 1) > 0.015 ? 'HIGH_VOLATILITY' : 'RANGE_BOUND';

    return {
      id: e.id,
      symbol: e.symbol,
      autoStrategyId: 'VWAP_BREAKOUT_REJECTION',
      strategyName: e.strategy,
      direction: e.direction,
      timeframe: e.timeframe,
      sessionWindow: classifyIstSessionFromIso(e.entryTime),
      marketCondition: regime,
      signalTime: e.entryTime,
      entryTime: e.entryTime,
      exitTime: e.exitTime,
      entryDateIst: formatIstTimestamp(e.entryTime),
      signalPrice: e.entryPrice,
      entryPrice: e.entryPrice,
      exitPrice: e.exitPrice,
      stopLoss: e.stopLoss,
      target1: e.entryPrice,
      target2: e.entryPrice,
      target3: e.entryPrice,
      quantity: e.quantity,
      priorityScore: 75,
      grossPnl: e.grossPnl,
      charges: e.chargesEstimate,
      slippageAndSpreadCost: estSlip,
      netPnl: e.netPnl,
      rMultiple: e.rMultiple,
      holdingMinutes: holdMin,
      barsHeld: Math.max(1, Math.round(holdMin / 5)),
      exitReason: e.exitReason,
      gapHandled: false,
      trailingSlTriggered: e.exitReason === 'TRAILING_SL',
    };
  });
}

/**
 * Applies all 7 Phase 14 filters (Strategy, Instrument, Timeframe, Date Range, Direction, Session, Market Condition).
 */
export function filterPortfolioTrades(
  trades: PortfolioBacktestTrade[],
  filters: PerformanceFilterState
): PortfolioBacktestTrade[] {
  return trades.filter((t) => {
    if (filters.strategy !== 'ALL' && t.strategyName !== filters.strategy) return false;
    if (filters.symbol !== 'ALL' && t.symbol !== filters.symbol) return false;
    if (filters.timeframe !== 'ALL' && t.timeframe !== filters.timeframe) return false;
    if (filters.direction !== 'ALL' && t.direction !== filters.direction) return false;
    if (filters.session !== 'ALL' && t.sessionWindow !== filters.session) return false;
    if (filters.marketCondition !== 'ALL' && t.marketCondition !== filters.marketCondition) return false;
    if (filters.startDate) {
      const startMs = Date.parse(`${filters.startDate}T00:00:00Z`) - 19800000;
      if (Date.parse(t.entryTime) < startMs) return false;
    }
    if (filters.endDate) {
      const endMs = Date.parse(`${filters.endDate}T23:59:59Z`) - 19800000;
      if (Date.parse(t.exitTime) > endMs) return false;
    }
    return true;
  });
}

/**
 * Phase 14 Combined Multi-Strategy, Multi-Symbol Portfolio Backtest Engine.
 * Simulates ACTUAL Central Execution Controller rules chronologically across all symbols:
 * - One simultaneous position (default WAIT policy) across the entire portfolio
 * - Daily completed entry limit (default 3/day IST)
 * - Live capital constraints & risk-based sizing
 * - Priority queue ranking, signal expiry & pre-execution entry deviation/gap revalidation
 * - Stop-Loss, TP1/TP2/TP3 partial exits, trailing SL, gap handling, spread, slippage & NSE charges
 * - Zero look-ahead bias & zero naive addition of independent strategy P&Ls.
 */
export function runCombinedPortfolioBacktest(
  candlesBySymbol: Record<string, NormalizedCandle[]>,
  config: PortfolioBacktestConfig,
  meta: { freshness: DataFreshness; provider: string }
): PortfolioBacktestResult {
  const startSec = Math.floor(Date.parse(`${config.startDate}T00:00:00Z`) / 1000) - 19800;
  const endSec = Math.floor(Date.parse(`${config.endDate}T23:59:59Z`) / 1000) - 19800;
  const sessionEndMin = parseHhMmToMin(config.sessionEndExitIst, 15 * 60 + 15);

  const seriesMap = new Map<string, SymbolCausalSeries>();
  const allTimestampsSet = new Set<number>();

  for (const sym of config.symbols) {
    const raw = candlesBySymbol[sym];
    if (!raw || raw.length < 30) continue;
    const s = precomputeCausalSeries(sym, raw);
    seriesMap.set(sym, s);
    for (const c of s.candles) {
      if (c.time >= startSec && c.time <= endSec) {
        allTimestampsSet.add(c.time);
      }
    }
  }

  const timeline = Array.from(allTimestampsSet).sort((a, b) => a - b);

  // Portfolio live simulation state
  let equity = config.totalTradingCapital;
  const activePositions: ActiveSimPosition[] = [];
  let waitingQueue: RawSignalProposal[] = [];
  const completedTrades: PortfolioBacktestTrade[] = [];

  const dailyEntriesMap = new Map<string, number>();
  const dailyPnlMap = new Map<string, number>();
  const weeklyPnlMap = new Map<string, number>();

  const audit: PortfolioSimulationAudit = {
    totalRawSignalsDetected: 0,
    executedTradesCount: 0,
    simultaneousConflictBars: 0,
    queuedUnderWaitPolicy: 0,
    expiredInQueueCount: 0,
    skippedDueToDailyLimit: 0,
    skippedDueToCapitalOrRisk: 0,
    skippedDueToEntryDeviation: 0,
    skippedDueToGapPastSl: 0,
    skippedDueToLossCircuitBreaker: 0,
  };

  const splitSum = Math.max(1, config.tp1BookPct + config.tp2BookPct + config.tp3BookPct);
  const w1 = config.tp1BookPct / splitSum;
  const w2 = config.tp2BookPct / splitSum;

  const capCfgTemplate: AutoCapitalConfig = {
    totalTradingCapital: config.totalTradingCapital,
    maxAllocationPctPerTrade: config.maxAllocationPctPerTrade,
    maxRiskPctPerTrade: config.maxRiskPctPerTrade,
    maxDailyLossRs: config.maxDailyLossRs,
    maxWeeklyLossRs: config.maxWeeklyLossRs,
    maxSimultaneousPositions: config.maxSimultaneousPositions,
    maxDailyCompletedEntries: config.maxDailyCompletedEntries,
    maxInstrumentExposurePct: config.maxAllocationPctPerTrade,
    otherRequiredReserves: 0,
    signalExpiryMinutes: config.signalExpiryMinutes,
    maxEntryDeviationPct: config.maxEntryDeviationPct,
    operatingPolicy: 'WAIT',
    priorityWeights: {
      confirmationStrength: 14,
      trendAlignment: 12,
      volumeConfirmation: 10,
      marketStructure: 12,
      entryQuality: 10,
      riskRewardRatio: 14,
      stopLossDistance: 8,
      executionCost: 6,
      signalFreshness: 8,
      historicalPerformance: 6,
    },
    restrictedInstruments: [],
  };

  const finalizePosition = (pos: ActiveSimPosition, exitTimeSec: number, exitReason: string) => {
    const grossPnl = Number(pos.realizedGross.toFixed(2));
    const charges = Number(pos.totalCharges.toFixed(2));
    const slippageAndSpreadCost = Number(pos.totalSlippageCost.toFixed(2));
    const netPnl = Number((grossPnl - charges).toFixed(2));
    const avgExit = Number((pos.weightedExitSum / Math.max(1, pos.initialQty)).toFixed(2));
    const initRiskRs = Math.max(1, Math.abs(pos.entryPrice - pos.originalSl) * pos.initialQty);
    const rMultiple = Number((netPnl / initRiskRs).toFixed(2));
    const holdingMinutes = Math.max(1, Number(((exitTimeSec - pos.entryTimeSec) / 60).toFixed(1)));

    equity = Number((equity + netPnl).toFixed(2));
    const exitMeta = getIstMeta(exitTimeSec);
    dailyPnlMap.set(exitMeta.dayKey, Number(((dailyPnlMap.get(exitMeta.dayKey) || 0) + netPnl).toFixed(2)));
    weeklyPnlMap.set(exitMeta.weekKey, Number(((weeklyPnlMap.get(exitMeta.weekKey) || 0) + netPnl).toFixed(2)));

    const entryIso = new Date(pos.entryTimeSec * 1000).toISOString();
    completedTrades.push({
      id: pos.id,
      symbol: pos.symbol,
      autoStrategyId: pos.autoStrategyId,
      strategyName: pos.strategyName,
      direction: pos.direction,
      timeframe: config.timeframe,
      sessionWindow: pos.sessionWindow,
      marketCondition: pos.marketCondition,
      signalTime: new Date(pos.signalTimeSec * 1000).toISOString(),
      entryTime: entryIso,
      exitTime: new Date(exitTimeSec * 1000).toISOString(),
      entryDateIst: formatIstTimestamp(entryIso),
      signalPrice: pos.signalPrice,
      entryPrice: pos.entryPrice,
      exitPrice: avgExit,
      stopLoss: pos.originalSl,
      target1: pos.target1,
      target2: pos.target2,
      target3: pos.target3,
      quantity: pos.initialQty,
      priorityScore: pos.priorityScore,
      grossPnl,
      charges,
      slippageAndSpreadCost,
      netPnl,
      rMultiple,
      holdingMinutes,
      barsHeld: Math.max(1, pos.barsHeld),
      exitReason,
      gapHandled: pos.gapHandled,
      trailingSlTriggered: pos.trailingSlTriggered,
    });
  };

  for (const ts of timeline) {
    const tMeta = getIstMeta(ts);

    // =========================================================
    // STEP 1: MANAGE ACTIVE OPEN POSITIONS ON BAR `ts`
    // =========================================================
    for (let pIdx = activePositions.length - 1; pIdx >= 0; pIdx -= 1) {
      const pos = activePositions[pIdx];
      const series = seriesMap.get(pos.symbol);
      const barIdx = series?.indexByTime.get(ts);
      if (!series || barIdx === undefined) continue;

      const bar = series.candles[barIdx];
      pos.barsHeld += 1;
      const isLong = pos.direction === 'LONG';
      const exitSide = isLong ? 'SELL' : 'BUY';

      const bookLeg = (rawExitPx: number, qty: number, applyMarketFriction: boolean) => {
        const actualQty = Math.min(qty, pos.remainingQty);
        if (actualQty <= 0) return;
        let fillPx = roundToTick(rawExitPx);
        let frictionPerUnit = 0;

        if (applyMarketFriction) {
          const { bid, ask, halfSpread } = automatedPaperExecutionEngine.computeBidAsk(
            rawExitPx,
            config.bidAskSpreadBps
          );
          const sideQuote = exitSide === 'SELL' ? bid : ask;
          const slipped = applyRealisticSlippage(sideQuote, exitSide, config.slippageBps);
          fillPx = slipped.fillPrice;
          frictionPerUnit = halfSpread + slipped.slippageAmount;
        }

        const gross = (isLong ? fillPx - pos.entryPrice : pos.entryPrice - fillPx) * actualQty;
        const chg = calculateIndianEquityCharges(
          pos.entryPrice,
          fillPx,
          actualQty,
          pos.direction,
          'INTRADAY'
        ).totalCharges;

        pos.realizedGross += gross;
        pos.totalCharges += chg;
        pos.totalSlippageCost += frictionPerUnit * actualQty;
        pos.weightedExitSum += fillPx * actualQty;
        pos.remainingQty -= actualQty;
      };

      // A. Gap-through Stop-Loss check at bar Open (never assume optimistic SL fill when bar opens past SL!)
      const gappedPastSl = config.enableGapHandling && (isLong ? bar.open <= pos.currentSl : bar.open >= pos.currentSl);
      if (gappedPastSl) {
        pos.gapHandled = true;
        const isTrailing = pos.currentSl !== pos.originalSl;
        if (isTrailing) pos.trailingSlTriggered = true;
        bookLeg(bar.open, pos.remainingQty, true);
        finalizePosition(pos, ts, isTrailing ? 'GAP_TRAILING_SL' : 'GAP_STOP_LOSS');
        activePositions.splice(pIdx, 1);
        continue;
      }

      // B. Intrabar Conservative SL-First Check
      const slTouched = isLong ? bar.low <= pos.currentSl : bar.high >= pos.currentSl;
      if (slTouched) {
        const isTrailing = pos.currentSl !== pos.originalSl;
        if (isTrailing) pos.trailingSlTriggered = true;
        bookLeg(pos.currentSl, pos.remainingQty, true);
        finalizePosition(pos, ts, isTrailing ? 'TRAILING_SL' : 'STOP_LOSS');
        activePositions.splice(pIdx, 1);
        continue;
      }

      // C. Sequential Target 1 -> Target 2 -> Target 3 Partial Booking & Trailing SL
      const t1Touched = !pos.tp1Hit && (isLong ? bar.high >= pos.target1 : bar.low <= pos.target1);
      if (t1Touched && pos.remainingQty > 0) {
        pos.tp1Hit = true;
        const q1 = Math.max(1, Math.round(pos.initialQty * w1));
        bookLeg(pos.target1, q1, false);
        if (config.trailSlAfterT1 && pos.remainingQty > 0) {
          pos.currentSl = pos.entryPrice;
        }
      }

      const t2Touched = !pos.tp2Hit && (isLong ? bar.high >= pos.target2 : bar.low <= pos.target2);
      if (t2Touched && pos.remainingQty > 0) {
        pos.tp2Hit = true;
        const q2 = Math.max(1, Math.round(pos.initialQty * w2));
        bookLeg(pos.target2, q2, false);
        if (config.trailSlAfterT1 && pos.remainingQty > 0) {
          pos.currentSl = pos.target1;
        }
      }

      const t3Touched = isLong ? bar.high >= pos.target3 : bar.low <= pos.target3;
      if (t3Touched && pos.remainingQty > 0) {
        bookLeg(pos.target3, pos.remainingQty, false);
        finalizePosition(pos, ts, 'TARGET_3');
        activePositions.splice(pIdx, 1);
        continue;
      }

      if (pos.remainingQty === 0) {
        finalizePosition(pos, ts, pos.tp2Hit ? 'TARGET_2' : 'TARGET_1');
        activePositions.splice(pIdx, 1);
        continue;
      }

      // D. Session-End Square-Off (15:15 IST) or Max Holding Bars
      const isSessionEnd =
        config.enableSessionEndExit &&
        config.timeframe !== '1D' &&
        config.timeframe !== '1W' &&
        config.timeframe !== '1M' &&
        tMeta.minutes >= sessionEndMin;

      if (isSessionEnd || pos.barsHeld >= config.maxHoldingBars) {
        bookLeg(bar.close, pos.remainingQty, true);
        finalizePosition(pos, ts, isSessionEnd ? 'SESSION_END_EXIT' : 'TIME_EXIT');
        activePositions.splice(pIdx, 1);
      }
    }

    // =========================================================
    // STEP 2: PRUNE EXPIRED QUEUED SIGNALS & ATTEMPT CENTRAL ENTRY AT BAR `ts` OPEN
    //         (Signals came strictly from bars < ts -> ZERO look-ahead!)
    // =========================================================
    if (waitingQueue.length > 0) {
      const stillValid: RawSignalProposal[] = [];
      for (const q of waitingQueue) {
        if (ts > q.expiryTimeSec) {
          audit.expiredInQueueCount += 1;
        } else {
          stillValid.push(q);
        }
      }
      waitingQueue = stillValid.sort((a, b) =>
        b.priorityScore !== a.priorityScore
          ? b.priorityScore - a.priorityScore
          : b.signalTimeSec - a.signalTimeSec
      );
    }

    const dailyUsed = dailyEntriesMap.get(tMeta.dayKey) || 0;
    const dailyNetPnl = dailyPnlMap.get(tMeta.dayKey) || 0;
    const weeklyNetPnl = weeklyPnlMap.get(tMeta.weekKey) || 0;
    const lossCircuitTripped =
      dailyNetPnl <= -Math.abs(config.maxDailyLossRs) ||
      weeklyNetPnl <= -Math.abs(config.maxWeeklyLossRs);

    if (waitingQueue.length > 0) {
      if (lossCircuitTripped) {
        audit.skippedDueToLossCircuitBreaker += waitingQueue.length;
        waitingQueue = [];
      } else if (dailyUsed >= config.maxDailyCompletedEntries) {
        audit.skippedDueToDailyLimit += waitingQueue.length;
        waitingQueue = [];
      } else if (activePositions.length < config.maxSimultaneousPositions) {
        // Revalidate ranked queue top-down and execute AT MOST ONE eligible setup per open slot
        const nextQueue: RawSignalProposal[] = [];
        let executedThisBar = false;

        for (const q of waitingQueue) {
          if (executedThisBar || activePositions.length >= config.maxSimultaneousPositions) {
            nextQueue.push(q);
            continue;
          }

          const series = seriesMap.get(q.symbol);
          const barIdx = series?.indexByTime.get(ts);
          if (!series || barIdx === undefined) {
            nextQueue.push(q);
            continue;
          }

          // Duplicate instrument guard
          if (activePositions.some((p) => p.symbol === q.symbol)) {
            continue;
          }

          const openPx = series.candles[barIdx].open;
          const isLong = q.direction === 'LONG';

          // Gap-past-SL or T1-already-missed invalidation at open
          if (isLong ? openPx <= q.stopLoss || openPx >= q.target1 : openPx >= q.stopLoss || openPx <= q.target1) {
            audit.skippedDueToGapPastSl += 1;
            continue;
          }

          // Entry deviation check at bar open
          const devPct = Math.abs((openPx - q.signalPrice) / Math.max(q.signalPrice, 0.01)) * 100;
          if (devPct > config.maxEntryDeviationPct) {
            audit.skippedDueToEntryDeviation += 1;
            continue;
          }

          // Realistic Bid/Ask + Adverse Slippage fill on bar `ts` Open
          const entrySide = isLong ? 'BUY' : 'SELL';
          const { bid, ask, halfSpread } = automatedPaperExecutionEngine.computeBidAsk(
            openPx,
            config.bidAskSpreadBps
          );
          const quotePx = entrySide === 'BUY' ? ask : bid;
          const slipped = applyRealisticSlippage(quotePx, entrySide, config.slippageBps);
          const entryPrice = slipped.fillPrice;
          const entryFrictionPerUnit = halfSpread + slipped.slippageAmount;

          // Live capital & risk sizing check
          const reservedOpen = activePositions.reduce(
            (acc, p) => acc + p.entryPrice * p.remainingQty,
            0
          );
          const availableCapital = Math.max(0, Number((equity - reservedOpen).toFixed(2)));
          const liveSnap = {
            totalCapital: equity,
            reservedForOpenPositions: reservedOpen,
            reservedForPendingOrders: 0,
            otherRequiredReserves: 0,
            totalReservedCapital: reservedOpen,
            availableCapitalForNewEntries: availableCapital,
            maxAllocationPerTradeRs: Number(((equity * config.maxAllocationPctPerTrade) / 100).toFixed(2)),
            maxRiskPerTradeRs: Number(((equity * config.maxRiskPctPerTrade) / 100).toFixed(2)),
          };

          const sizing = capitalAllocationManager.calculatePositionSize({
            instrumentType: 'EQUITY',
            symbol: q.symbol,
            entryPrice,
            stopLoss: q.stopLoss,
            lotSize: 1,
            config: capCfgTemplate,
            snapshot: liveSnap,
          });

          if (!sizing.allowed || sizing.quantity <= 0) {
            audit.skippedDueToCapitalOrRisk += 1;
            continue;
          }

          // Execute Trade!
          activePositions.push({
            id: `pbt-${completedTrades.length + activePositions.length + 1}-${q.symbol}-${ts}`,
            symbol: q.symbol,
            autoStrategyId: q.autoStrategyId,
            strategyName: q.strategyName,
            direction: q.direction,
            sessionWindow: q.sessionWindow,
            marketCondition: q.marketCondition,
            signalTimeSec: q.signalTimeSec,
            entryTimeSec: ts,
            signalPrice: q.signalPrice,
            entryPrice,
            originalSl: q.stopLoss,
            currentSl: q.stopLoss,
            target1: q.target1,
            target2: q.target2,
            target3: q.target3,
            initialQty: sizing.quantity,
            remainingQty: sizing.quantity,
            priorityScore: q.priorityScore,
            realizedGross: 0,
            totalCharges: 0,
            totalSlippageCost: entryFrictionPerUnit * sizing.quantity,
            weightedExitSum: 0,
            tp1Hit: false,
            tp2Hit: false,
            trailingSlTriggered: false,
            gapHandled: false,
            barsHeld: 0,
          });

          dailyEntriesMap.set(tMeta.dayKey, dailyUsed + 1);
          audit.executedTradesCount += 1;
          executedThisBar = true;
        }

        waitingQueue = nextQueue;
      }
    }

    // =========================================================
    // STEP 3: SCAN ALL ENABLED STRATEGIES ACROSS ALL SYMBOLS AT BAR `ts` CLOSE
    //         (Signals are queued for bar >= ts+1 — never executed on bar ts!)
    // =========================================================
    const newProposalsThisBar: RawSignalProposal[] = [];
    for (const series of seriesMap.values()) {
      const barIdx = series.indexByTime.get(ts);
      if (barIdx === undefined) continue;
      const found = detectCausalPortfolioProposals(series, barIdx, config);
      if (found.length > 0) {
        newProposalsThisBar.push(...found);
      }
    }

    if (newProposalsThisBar.length > 0) {
      audit.totalRawSignalsDetected += newProposalsThisBar.length;
      if (newProposalsThisBar.length >= 2) {
        audit.simultaneousConflictBars += 1;
      }
      if (activePositions.length >= config.maxSimultaneousPositions) {
        audit.queuedUnderWaitPolicy += newProposalsThisBar.length;
      }

      // Deduplicate by symbol+strategy+direction while keeping highest priority
      const dedup = new Map<string, RawSignalProposal>();
      for (const existing of waitingQueue) {
        dedup.set(`${existing.symbol}:${existing.autoStrategyId}:${existing.direction}`, existing);
      }
      for (const prop of newProposalsThisBar) {
        const k = `${prop.symbol}:${prop.autoStrategyId}:${prop.direction}`;
        const prev = dedup.get(k);
        if (!prev || prop.priorityScore > prev.priorityScore) {
          dedup.set(k, prop);
        }
      }
      waitingQueue = Array.from(dedup.values()).sort((a, b) => b.priorityScore - a.priorityScore);
    }
  }

  // Close any still-open position at end of date range at final bar close
  const lastTs = timeline[timeline.length - 1];
  for (const pos of activePositions) {
    const series = seriesMap.get(pos.symbol);
    const lastBar = series?.candles[series.candles.length - 1];
    if (!lastBar) continue;
    const isLong = pos.direction === 'LONG';
    const exitPx = lastBar.close;
    const gross = (isLong ? exitPx - pos.entryPrice : pos.entryPrice - exitPx) * pos.remainingQty;
    const chg = calculateIndianEquityCharges(
      pos.entryPrice,
      exitPx,
      pos.remainingQty,
      pos.direction,
      'INTRADAY'
    ).totalCharges;
    pos.realizedGross += gross;
    pos.totalCharges += chg;
    pos.weightedExitSum += exitPx * pos.remainingQty;
    pos.remainingQty = 0;
    finalizePosition(pos, lastTs || lastBar.time, 'END_OF_RANGE');
  }

  const { metrics, equityCurve } = computeExtendedPerformanceMetrics(
    completedTrades,
    config.totalTradingCapital
  );

  const byStrategy = aggregatePortfolioBreakdown(completedTrades, (t) => ({
    key: t.strategyName,
    label: t.strategyName,
  }));
  const bySymbol = aggregatePortfolioBreakdown(completedTrades, (t) => ({
    key: t.symbol,
    label: t.symbol,
  }));
  const bySession = aggregatePortfolioBreakdown(completedTrades, (t) => ({
    key: t.sessionWindow,
    label: SESSION_WINDOW_LABELS[t.sessionWindow],
  }));
  const byMarketCondition = aggregatePortfolioBreakdown(completedTrades, (t) => ({
    key: t.marketCondition,
    label: MARKET_CONDITION_LABELS[t.marketCondition],
  }));

  return {
    id: `pbt-run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `Portfolio (${config.symbols.length} sym × ${config.enabledAutoStrategies.length} strat · ${config.timeframe})`,
    createdAt: new Date().toISOString(),
    freshness: meta.freshness,
    provider: meta.provider,
    barsEvaluated: timeline.length,
    config: { ...config, symbols: [...config.symbols], enabledAutoStrategies: [...config.enabledAutoStrategies] },
    metrics,
    audit,
    trades: completedTrades,
    equityCurve,
    byStrategy,
    bySymbol,
    bySession,
    byMarketCondition,
    policyNote: `Combined Central-Controller Portfolio Simulation: Enforced max ${config.maxSimultaneousPositions} simultaneous position (WAIT policy), max ${config.maxDailyCompletedEntries} daily entries, ₹${config.totalTradingCapital.toLocaleString(
      'en-IN'
    )} capital / ${config.maxRiskPctPerTrade}% risk sizing, ${config.signalExpiryMinutes}m queue expiry, gap handling, spread (${config.bidAskSpreadBps} bps), slippage (${config.slippageBps} bps) & NSE statutory costs. Signals evaluate strictly on bar t close and execute on bar t+1 open (zero look-ahead / zero naive strategy addition).`,
  };
}

/**
 * Phase 14 Paper-to-Live Readiness Evaluator (7 Pillars — Informational Only).
 * Never guarantees profitability or activates live trading automatically.
 */
export function evaluatePaperToLiveReadiness(params: {
  journal: TradeJournalEntry[];
  executionLog: AutoExecutionRecord[];
  capitalConfig: AutoCapitalConfig;
  riskGuard: RiskGuardState;
  latestPortfolioBacktest?: PortfolioBacktestResult | null;
}): PaperToLiveReadinessReport {
  const forwardTrades = journalEntriesToPortfolioTrades(params.journal, 5);
  const { metrics } = computeExtendedPerformanceMetrics(
    forwardTrades,
    params.capitalConfig.totalTradingCapital
  );

  // Distinct IST trading days in forward paper testing
  const uniqueDays = new Set(forwardTrades.map((t) => t.entryDateIst.split(' ')[0])).size;

  // Execution reliability from AutoExecutionRecord[]
  const totalExecEvents = params.executionLog.length;
  const lockBlocks = params.executionLog.filter((r) => r.action === 'BLOCKED_EXECUTION_LOCK').length;
  const reliabilityRatio =
    totalExecEvents > 0 ? Math.max(0, 1 - lockBlocks / Math.max(1, totalExecEvents)) : 1;

  // Strategy consistency: profit factor + losing streak + positive strategies
  const stratBreakdown = aggregatePortfolioBreakdown(forwardTrades, (t) => ({
    key: t.strategyName,
    label: t.strategyName,
  }));
  const positiveStrats = stratBreakdown.filter((s) => s.netPnl > 0).length;

  // 1. Adequate trade sample (>= 30 forward paper trades)
  const sampleScore = Math.min(100, Math.round((metrics.totalTrades / 30) * 100));
  const p1: ReadinessPillarEvaluation = {
    id: 'TRADE_SAMPLE',
    label: '1. Adequate Trade Sample',
    status: metrics.totalTrades >= 30 ? 'MET' : metrics.totalTrades >= 12 ? 'PARTIAL' : 'NOT_MET',
    score: sampleScore,
    targetText: '>= 30 closed paper trades',
    observedText: `${metrics.totalTrades} closed paper trades`,
    detail:
      metrics.totalTrades >= 30
        ? 'Sufficient forward-testing sample collected for statistical review.'
        : 'Continue paper trading to build a statistically meaningful sample before evaluating live mode.',
  };

  // 2. Forward-testing duration (>= 10 active trading days)
  const durScore = Math.min(100, Math.round((uniqueDays / 10) * 100));
  const p2: ReadinessPillarEvaluation = {
    id: 'FORWARD_DURATION',
    label: '2. Forward-Testing Duration',
    status: uniqueDays >= 10 ? 'MET' : uniqueDays >= 4 ? 'PARTIAL' : 'NOT_MET',
    score: durScore,
    targetText: '>= 10 distinct IST trading sessions',
    observedText: `${uniqueDays} active session(s)`,
    detail:
      uniqueDays >= 10
        ? 'Strategy tested across multiple market sessions and volatility regimes.'
        : 'Test across at least 10 different NSE/BSE trading sessions to verify regime resilience.',
  };

  // 3. Net expectancy after costs (> 0 after brokerage & slippage)
  const expMet = metrics.totalTrades >= 5 && metrics.expectancyRs > 0 && metrics.expectancyR > 0.1;
  const p3: ReadinessPillarEvaluation = {
    id: 'NET_EXPECTANCY',
    label: '3. Net Expectancy After Costs',
    status: expMet ? 'MET' : metrics.expectancyRs > 0 ? 'PARTIAL' : 'NOT_MET',
    score: expMet ? 100 : metrics.expectancyRs > 0 ? 55 : 0,
    targetText: 'Positive net expectancy (> +0.10R) after charges & slippage',
    observedText: `${metrics.expectancyRs >= 0 ? '+' : ''}₹${metrics.expectancyRs.toFixed(2)} (${metrics.expectancyR}R) · Cost drag ₹${metrics.totalCostImpact.toFixed(0)}`,
    detail:
      metrics.totalTrades === 0
        ? 'No forward paper trades recorded yet.'
        : expMet
        ? 'Positive net expectancy sustained after NSE statutory charges and slippage.'
        : 'Net expectancy after costs is not yet consistently positive.',
  };

  // 4. Drawdown control (< 10% max drawdown)
  const ddMet = metrics.totalTrades > 0 && metrics.maxDrawdownPct <= 10;
  const p4: ReadinessPillarEvaluation = {
    id: 'DRAWDOWN_CONTROL',
    label: '4. Drawdown Control',
    status: ddMet ? 'MET' : metrics.maxDrawdownPct <= 15 && metrics.totalTrades > 0 ? 'PARTIAL' : 'NOT_MET',
    score: metrics.totalTrades === 0 ? 0 : ddMet ? 100 : Math.max(0, Math.round(100 - metrics.maxDrawdownPct * 5)),
    targetText: 'Max drawdown <= 10% of trading capital',
    observedText: `-${metrics.maxDrawdownPct.toFixed(2)}% (-₹${metrics.maxDrawdownRs.toLocaleString('en-IN')})`,
    detail:
      metrics.totalTrades === 0
        ? 'Awaiting paper equity curve drawdown observations.'
        : ddMet
        ? 'Peak-to-trough drawdown remained within disciplined risk limits.'
        : 'Drawdown exceeded 10%; reduce risk per trade or tighten strategy filters.',
  };

  // 5. Execution reliability (zero uncertain lock blocks & reasonable cost drag)
  const relMet = reliabilityRatio >= 0.95 && metrics.costImpactPctOfGross <= 35;
  const p5: ReadinessPillarEvaluation = {
    id: 'EXECUTION_RELIABILITY',
    label: '5. Execution Reliability',
    status: relMet ? 'MET' : reliabilityRatio >= 0.85 ? 'PARTIAL' : 'NOT_MET',
    score: Math.round(reliabilityRatio * 100),
    targetText: '>= 95% clean lock reliability & <= 35% cost drag',
    observedText: `${(reliabilityRatio * 100).toFixed(0)}% lock clean · ${lockBlocks} lock block(s) · ${metrics.costImpactPctOfGross}% cost drag`,
    detail:
      'Monitors atomic lock conflicts, uncertain order blocks, and slippage/brokerage drag across paper runs.',
  };

  // 6. Strategy consistency (PF >= 1.25, max losing streak <= 4)
  const pfVal = metrics.profitFactor === null ? 3 : metrics.profitFactor;
  const consMet = metrics.totalTrades >= 10 && pfVal >= 1.25 && metrics.maxConsecutiveLosses <= 4;
  const p6: ReadinessPillarEvaluation = {
    id: 'STRATEGY_CONSISTENCY',
    label: '6. Strategy Consistency',
    status: consMet ? 'MET' : metrics.totalTrades >= 5 && pfVal >= 1.0 ? 'PARTIAL' : 'NOT_MET',
    score: consMet ? 100 : metrics.totalTrades >= 5 && pfVal >= 1.0 ? 55 : 0,
    targetText: 'Profit Factor >= 1.25 & Max Losing Streak <= 4',
    observedText: `PF ${metrics.profitFactor === null ? '∞' : metrics.profitFactor.toFixed(2)} · Max Loss Streak ${metrics.maxConsecutiveLosses} · ${positiveStrats}/${stratBreakdown.length} positive strategies`,
    detail:
      params.latestPortfolioBacktest
        ? `Latest Portfolio Backtest PF: ${
            params.latestPortfolioBacktest.metrics.profitFactor === null
              ? '∞'
              : params.latestPortfolioBacktest.metrics.profitFactor.toFixed(2)
          } across ${params.latestPortfolioBacktest.metrics.totalTrades} trades.`
        : 'Run a Combined Portfolio Backtest alongside forward paper trading to verify consistency.',
  };

  // 7. Risk-control integrity (WAIT policy, 1 open pos, <= 2% risk, Kill Switch ready, no overrides)
  const riskHealthy =
    params.capitalConfig.operatingPolicy === 'WAIT' &&
    params.capitalConfig.maxSimultaneousPositions === 1 &&
    params.capitalConfig.maxRiskPctPerTrade <= 2 &&
    params.capitalConfig.maxDailyCompletedEntries <= 5 &&
    !params.riskGuard.manualOverrideActive;
  const p7: ReadinessPillarEvaluation = {
    id: 'RISK_INTEGRITY',
    label: '7. Risk-Control Integrity',
    status: riskHealthy ? 'MET' : 'PARTIAL',
    score: riskHealthy ? 100 : 60,
    targetText: 'WAIT policy, 1 open position, <= 2% risk/trade, no manual risk overrides',
    observedText: `WAIT (${params.capitalConfig.maxSimultaneousPositions} pos) · ${params.capitalConfig.maxDailyCompletedEntries}/day · ${params.capitalConfig.maxRiskPctPerTrade}% risk`,
    detail: riskHealthy
      ? 'All central capital, daily limit, weekly loss & WAIT-policy guardrails are cleanly configured.'
      : 'Review manual risk overrides or elevated risk/position limits before considering live readiness.',
  };

  const pillars = [p1, p2, p3, p4, p5, p6, p7];
  const metCount = pillars.filter((p) => p.status === 'MET').length;
  const overallScore = Math.round(pillars.reduce((acc, p) => acc + p.score, 0) / pillars.length);

  const verdictLabel: PaperToLiveReadinessReport['verdictLabel'] =
    metCount === pillars.length
      ? 'INFORMATIONAL_CRITERIA_MET'
      : metCount >= 4
      ? 'IN_PROGRESS'
      : 'NOT_READY_YET';

  return {
    evaluatedAt: new Date().toISOString(),
    overallScore,
    metCount,
    totalPillars: pillars.length,
    verdictLabel,
    pillars,
    disclaimer:
      'Paper-to-Live Readiness is informational only. Passing historical backtests or paper criteria never guarantees future live profitability and never enables live trading automatically.',
  };
}
