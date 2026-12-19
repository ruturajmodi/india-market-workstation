import { NSE_STOCK_MAP } from '../../config/nseUniverse';
import {
  AutoCapitalConfig,
  AutoDailySessionCounter,
  AutoStrategyConfig,
  CapitalAllocationSnapshot,
  MultiStrategyEvaluatedCandidate,
  MultiStrategySummaryItem,
} from '../../types/autoTrading';
import {
  MarketSessionInfo,
  NormalizedCandle,
  ScannerRawItem,
  Timeframe,
} from '../../types/market';
import { TradingSignal } from '../../types/signals';
import { PaperOrder, PaperPosition, TradeJournalEntry } from '../../types/trading';
import { calculateATR, calculateVWAP } from '../../utils/indicators';
import { evaluateSignalEngine, roundToTick } from '../../utils/signalEngine';
import { buildStrategyHistoricalStats, signalPriorityEngine } from './SignalPriorityEngine';
import {
  getStrategyCooldownStatus,
  isWithinIstSessionWindow,
  signalValidator,
} from './SignalValidator';

function getIstPartsFromUnix(unixSec: number): { dayKey: string; minutesFromMidnight: number } {
  const d = new Date((unixSec + 19800) * 1000);
  return {
    dayKey: d.toISOString().slice(0, 10),
    minutesFromMidnight: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

function parseHhMm(str: string, fallback: number): number {
  const m = str.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Pure 9:30–9:35 IST Opening Range Calculator (Phase 11 Strategy #2).
 * Skips the noisy 09:15–09:30 IST gap-open bars and extracts the exact high/low of
 * completed candles inside [startIst, endIst) (default 09:30–09:35 IST).
 * Non-repainting: ignores incomplete/current bars before endIst.
 */
export function computeIstWindowOpeningRange(
  candles: NormalizedCandle[],
  startIst = '09:30',
  endIst = '09:35'
): { high: number; low: number; windowLabel: string; exactWindowFound: boolean } | null {
  if (candles.length < 5) return null;

  const startMin = parseHhMm(startIst, 9 * 60 + 30); // 570
  const endMin = parseHhMm(endIst, 9 * 60 + 35);     // 575
  const lastDay = getIstPartsFromUnix(candles[candles.length - 1].time).dayKey;

  const sameDay = candles.filter((c) => getIstPartsFromUnix(c.time).dayKey === lastDay);
  const windowBars = sameDay.filter((c) => {
    const mins = getIstPartsFromUnix(c.time).minutesFromMidnight;
    return mins >= startMin && mins < endMin;
  });

  if (windowBars.length > 0) {
    return {
      high: Number(Math.max(...windowBars.map((c) => c.high)).toFixed(2)),
      low: Number(Math.min(...windowBars.map((c) => c.low)).toFixed(2)),
      windowLabel: `${startIst}–${endIst} IST`,
      exactWindowFound: true,
    };
  }

  // Fallback when intraday candles do not contain 09:30–09:35 timestamps (e.g. DEMO rolling timestamps or >5m TF):
  // Skip the first 3 opening bars (mimicking 09:15–09:30 skip) and use bar index 3 as the post-open range.
  if (sameDay.length >= 6) {
    const refBar = sameDay[3];
    return {
      high: Number(refBar.high.toFixed(2)),
      low: Number(refBar.low.toFixed(2)),
      windowLabel: `${startIst}–${endIst} IST (Session Proxy)`,
      exactWindowFound: false,
    };
  }

  return null;
}

function itemMatchesStrategyUniverse(item: ScannerRawItem, strat: AutoStrategyConfig): boolean {
  if (strat.instrumentMode === 'ALL') return true;
  if (strat.instrumentMode === 'FNO') return item.isFno;
  if (strat.instrumentMode === 'NIFTY_50') return item.universes.includes('NIFTY_50');
  if (strat.instrumentMode === 'INDICES') {
    return ['NIFTY 50', 'BANK NIFTY', 'SENSEX', 'FINNIFTY', 'MIDCAP NIFTY'].includes(item.symbol);
  }
  if (strat.instrumentMode === 'CUSTOM') {
    if (strat.customSymbols.length === 0) return true;
    const set = new Set(strat.customSymbols.map((s) => s.toUpperCase().trim()));
    return set.has(item.symbol.toUpperCase());
  }
  return true;
}

/**
 * Re-calibrates Stop-Loss and Targets according to the specific AutoStrategyConfig's
 * stopLossMethod (ATR_STRUCTURE / SWING_STRUCTURE / VWAP_EMA / FIXED_ATR) & target R-multiples.
 */
function applyStrategyPlanOverrides(
  signal: TradingSignal,
  item: ScannerRawItem,
  strat: AutoStrategyConfig,
  orbRange?: { high: number; low: number; windowLabel: string } | null
): TradingSignal {
  const candles = item.candles;
  const last = candles[candles.length - 1];
  const isBull = signal.direction === 'BULLISH';
  const entry = signal.entryPrice;
  const atrPts = calculateATR(candles, 14);
  const atr = Math.max(atrPts[atrPts.length - 1]?.value ?? signal.atr14, entry * 0.0015);
  const vwapPts = calculateVWAP(candles).points;
  const lastVwap = vwapPts[vwapPts.length - 1]?.value ?? entry;

  let rawSl = signal.stopLoss;
  let slBasis = signal.slBasis;

  if (strat.stopLossMethod === 'FIXED_ATR') {
    rawSl = isBull ? entry - atr * strat.slAtrMult : entry + atr * strat.slAtrMult;
    slBasis = `Fixed ATR (${strat.slAtrMult}× ATR)`;
  } else if (strat.stopLossMethod === 'VWAP_EMA') {
    const vwapSl = isBull ? Math.min(lastVwap - atr * 0.25, last.low) : Math.max(lastVwap + atr * 0.25, last.high);
    rawSl = isBull ? Math.min(vwapSl, entry - atr * 0.6) : Math.max(vwapSl, entry + atr * 0.6);
    slBasis = 'VWAP / EMA Dynamic Stop';
  } else if (strat.stopLossMethod === 'SWING_STRUCTURE') {
    const recent = candles.slice(-10);
    const swingExtreme = isBull
      ? Math.min(...recent.map((c) => c.low)) - atr * 0.15
      : Math.max(...recent.map((c) => c.high)) + atr * 0.15;
    rawSl = swingExtreme;
    slBasis = '10-Bar Swing Structure + 0.15×ATR';
  } else if (orbRange) {
    const orbSl = isBull ? Math.max(orbRange.low, orbRange.high - atr * strat.slAtrMult) : Math.min(orbRange.high, orbRange.low + atr * strat.slAtrMult);
    rawSl = orbSl;
    slBasis = `9:30–9:35 ORB Structure (${orbRange.windowLabel})`;
  }

  // Respect maxSlAtrMult ceiling
  const rawDist = Math.abs(entry - rawSl);
  const minDist = atr * 0.5;
  const maxDist = atr * strat.maxSlAtrMult;
  const clampedDist = Math.min(maxDist, Math.max(minDist, rawDist));

  const stopLoss = roundToTick(isBull ? entry - clampedDist : entry + clampedDist);
  const risk = Math.max(0.05, Number(Math.abs(entry - stopLoss).toFixed(2)));
  const target1 = roundToTick(isBull ? entry + risk * strat.targets.tp1R : entry - risk * strat.targets.tp1R);
  const target2 = roundToTick(isBull ? entry + risk * strat.targets.tp2R : entry - risk * strat.targets.tp2R);
  const target3 = roundToTick(isBull ? entry + risk * strat.targets.tp3R : entry - risk * strat.targets.tp3R);

  return {
    ...signal,
    strategyName: strat.name,
    stopLoss,
    target1,
    target2,
    target3,
    riskPerShare: risk,
    riskPercent: Number(((risk / Math.max(entry, 1)) * 100).toFixed(2)),
    rrT1: Number((Math.abs(target1 - entry) / risk).toFixed(2)),
    rrT2: Number((Math.abs(target2 - entry) / risk).toFixed(2)),
    rrT3: Number((Math.abs(target3 - entry) / risk).toFixed(2)),
    slBasis,
    targetsBasis: `${strat.targets.tp1R}R / ${strat.targets.tp2R}R / ${strat.targets.tp3R}R (${strat.targets.tp1BookPct}/${strat.targets.tp2BookPct}/${strat.targets.tp3BookPct}%)`,
  };
}

export interface MultiStrategyScanInput {
  items: ScannerRawItem[];
  timeframe: Timeframe;
  benchmarkChangePercent: number;
  strategies: AutoStrategyConfig[];
  autoCapitalConfig: AutoCapitalConfig;
  capitalSnapshot: CapitalAllocationSnapshot;
  dailyCounter: AutoDailySessionCounter;
  positions: PaperPosition[];
  orders: PaperOrder[];
  journal: TradeJournalEntry[];
  sessionInfo: MarketSessionInfo;
  isDemoMode: boolean;
  latestPrices?: Record<string, number>;
  now?: Date;
}

export interface MultiStrategyScanOutput {
  evaluatedAt: string;
  strategySummaries: MultiStrategySummaryItem[];
  allCandidates: MultiStrategyEvaluatedCandidate[];
  validSignals: TradingSignal[];
  rejectedCandidates: MultiStrategyEvaluatedCandidate[];
}

/**
 * Independent Multi-Strategy Engine (Phase 11).
 * Scans ALL enabled strategies simultaneously on non-repainting completed candles,
 * applies per-strategy configs & 9:30–9:35 IST ORB logic, and runs the 12-point SignalValidator.
 */
export class MultiStrategyEngine {
  public scanSimultaneously(input: MultiStrategyScanInput): MultiStrategyScanOutput {
    const now = input.now || new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();

    // Run underlying Phase 4 quantitative detector once across the full universe (reuses existing logic cleanly)
    const enabledMappedIds = Array.from(
      new Set(
        input.strategies
          .filter((s) => s.enabled)
          .flatMap((s) => s.mappedStrategyIds)
      )
    );

    const baseSignals =
      enabledMappedIds.length > 0
        ? evaluateSignalEngine({
            items: input.items,
            timeframe: input.timeframe,
            benchmarkChangePercent: input.benchmarkChangePercent,
            sessionInfo: input.sessionInfo,
            config: {
              enabledStrategies: enabledMappedIds,
              minConfirmedScore: 60, // Per-strategy minQualityScore is enforced strictly in 12-point SignalValidator
              minProvisionalScore: 45,
              minRiskRewardT1: 1.2,
              minSlAtrMult: 0.6,
              maxSlAtrMult: 3.0,
              maxEntryExtensionAtr: 1.5,
              minTradedValueCr: 5,
              enforceMarketHoursLive: !input.isDemoMode,
            },
            isDemoMode: input.isDemoMode,
          })
        : [];

    const itemBySymbol = new Map(input.items.map((it) => [it.symbol, it]));
    const historicalStats = buildStrategyHistoricalStats(input.journal);
    const strategySummaries: MultiStrategySummaryItem[] = [];
    const allCandidates: MultiStrategyEvaluatedCandidate[] = [];
    const validSignals: TradingSignal[] = [];
    const rejectedCandidates: MultiStrategyEvaluatedCandidate[] = [];

    // Evaluate all 8 strategies independently & simultaneously
    for (const strat of input.strategies) {
      const inSessionWindow =
        input.isDemoMode ||
        !strat.sessionRestriction.enabled ||
        isWithinIstSessionWindow(
          strat.sessionRestriction.startIst,
          strat.sessionRestriction.endIst,
          now
        );
      const cooldown = getStrategyCooldownStatus(strat, input.journal, nowMs);
      const usedToday = strat.mappedStrategyIds.reduce(
        (acc, mid) => acc + (input.dailyCounter.strategyEntryCounts[mid] || 0),
        0
      );

      const eligibleItems = strat.enabled
        ? input.items.filter((it) => itemMatchesStrategyUniverse(it, strat))
        : [];
      const eligibleSymbolSet = new Set(eligibleItems.map((it) => it.symbol));

      if (!strat.enabled) {
        strategySummaries.push({
          autoStrategyId: strat.id,
          name: strat.name,
          enabled: false,
          timeframe: strat.timeframe,
          inSessionWindow,
          inCooldown: cooldown.inCooldown,
          cooldownRemainingMin: cooldown.remainingMinutes,
          dailyTradesUsed: usedToday,
          maxDailyTrades: strat.maxDailyTrades,
          scannedSymbols: 0,
          detectedTriggers: 0,
          validatedCount: 0,
          rejectedCount: 0,
        });
        continue;
      }

      const mappedSet = new Set(strat.mappedStrategyIds);
      const stratSignals = baseSignals.filter(
        (sig) => mappedSet.has(sig.strategyId) && eligibleSymbolSet.has(sig.symbol)
      );

      let validatedCount = 0;
      let rejectedCount = 0;

      for (const rawSig of stratSignals) {
        const item = itemBySymbol.get(rawSig.symbol);
        if (!item) continue;

        let orbRange: { high: number; low: number; windowLabel: string } | null = null;
        if (strat.id === 'ORB_930_935') {
          const orbRes = computeIstWindowOpeningRange(
            item.candles,
            strat.entryConditions.orbWindowStartIst || '09:30',
            strat.entryConditions.orbWindowEndIst || '09:35'
          );
          if (orbRes) {
            orbRange = { high: orbRes.high, low: orbRes.low, windowLabel: orbRes.windowLabel };
            // Verify breakout/breakdown strictly clears the 9:30–9:35 IST range
            const lastClose = item.candles[item.candles.length - 1]?.close ?? rawSig.entryPrice;
            const clearsOrb =
              rawSig.direction === 'BULLISH' ? lastClose > orbRes.high : lastClose < orbRes.low;
            if (!clearsOrb) continue;
          }
        }

        const calibrated = applyStrategyPlanOverrides(rawSig, item, strat, orbRange);
        const latestPx = input.latestPrices?.[calibrated.symbol] ?? calibrated.entryPrice;
        const estimatedSpreadPct = item.quote.volume > 500000 ? 0.05 : 0.18;

        const validation = signalValidator.validate(calibrated, {
          config: input.autoCapitalConfig,
          strategyConfig: strat,
          capitalSnapshot: input.capitalSnapshot,
          dailyCounter: input.dailyCounter,
          positions: input.positions,
          orders: input.orders,
          journal: input.journal,
          sessionInfo: input.sessionInfo,
          isDemoMode: input.isDemoMode,
          latestMarketPrice: latestPx,
          estimatedSpreadSlippagePct: estimatedSpreadPct,
          now,
        });

        const priorityScore = signalPriorityEngine.evaluatePriority(calibrated, {
          weights: input.autoCapitalConfig.priorityWeights,
          historicalStats,
          signalExpiryMinutes: input.autoCapitalConfig.signalExpiryMinutes,
          nowMs,
        }).totalScore;
        const candidate: MultiStrategyEvaluatedCandidate = {
          id: `msc-${strat.id}-${calibrated.symbol}-${allCandidates.length}`,
          autoStrategyId: strat.id,
          autoStrategyName: strat.name,
          signalId: calibrated.id,
          dedupKey: `${calibrated.symbol}:${strat.id}:${calibrated.direction}:${calibrated.signalTimeframe}`,
          symbol: calibrated.symbol,
          sectorName: NSE_STOCK_MAP[calibrated.symbol]?.sectorId || calibrated.sectorName,
          direction: calibrated.direction,
          timeframe: calibrated.signalTimeframe,
          entryPrice: calibrated.entryPrice,
          stopLoss: calibrated.stopLoss,
          target1: calibrated.target1,
          target2: calibrated.target2,
          target3: calibrated.target3,
          rrT1: calibrated.rrT1,
          qualityScore: calibrated.qualityScore,
          priorityScore,
          freshness: calibrated.freshness,
          orbRange,
          validation,
          evaluatedAt: nowIso,
        };

        allCandidates.push(candidate);

        if (validation.valid) {
          validatedCount += 1;
          validSignals.push({
            ...calibrated,
            dedupKey: candidate.dedupKey,
          });
        } else {
          rejectedCount += 1;
          rejectedCandidates.push(candidate);
        }
      }

      strategySummaries.push({
        autoStrategyId: strat.id,
        name: strat.name,
        enabled: true,
        timeframe: strat.timeframe,
        inSessionWindow,
        inCooldown: cooldown.inCooldown,
        cooldownRemainingMin: cooldown.remainingMinutes,
        dailyTradesUsed: usedToday,
        maxDailyTrades: strat.maxDailyTrades,
        scannedSymbols: eligibleItems.length,
        detectedTriggers: stratSignals.length,
        validatedCount,
        rejectedCount,
      });
    }

    // Sort candidates highest priority first
    allCandidates.sort((a, b) => b.priorityScore - a.priorityScore);
    validSignals.sort((a, b) => b.qualityScore - a.qualityScore);

    return {
      evaluatedAt: nowIso,
      strategySummaries,
      allCandidates,
      validSignals,
      rejectedCandidates,
    };
  }
}

export const multiStrategyEngine = new MultiStrategyEngine();
