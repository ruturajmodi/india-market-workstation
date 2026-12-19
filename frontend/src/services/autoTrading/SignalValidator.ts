import { NSE_STOCK_MAP } from '../../config/nseUniverse';
import {
  AutoCapitalConfig,
  AutoDailySessionCounter,
  AutoStrategyConfig,
  AutoValidationOutcome,
  CapitalAllocationSnapshot,
  ValidationGateResult,
} from '../../types/autoTrading';
import { MarketSessionInfo } from '../../types/market';
import { TradingSignal } from '../../types/signals';
import { PaperOrder, PaperPosition, TradeJournalEntry } from '../../types/trading';
import { capitalAllocationManager } from './CapitalAllocationManager';
import { dailyTradeLimitManager } from './DailyTradeLimitManager';

export interface SignalValidationContext {
  config: AutoCapitalConfig;
  strategyConfig?: AutoStrategyConfig;
  capitalSnapshot: CapitalAllocationSnapshot;
  dailyCounter: AutoDailySessionCounter;
  positions: PaperPosition[];
  orders: PaperOrder[];
  journal?: TradeJournalEntry[];
  sessionInfo: MarketSessionInfo;
  isDemoMode: boolean;
  latestMarketPrice?: number;
  estimatedSpreadSlippagePct?: number;
  lotSize?: number;
  now?: Date;
}

function parseHhMmToMinutes(hhmm: string): number | null {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function getIstCurrentMinutes(now: Date = new Date()): number {
  const istMs = now.getTime() + 19800 * 1000;
  const d = new Date(istMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function isWithinIstSessionWindow(
  startIst: string,
  endIst: string,
  now: Date = new Date()
): boolean {
  const startM = parseHhMmToMinutes(startIst);
  const endM = parseHhMmToMinutes(endIst);
  if (startM === null || endM === null) return true;
  const curM = getIstCurrentMinutes(now);
  return curM >= startM && curM <= endM;
}

export function getStrategyCooldownStatus(
  strategyConfig: AutoStrategyConfig,
  journal: TradeJournalEntry[] = [],
  nowMs: number = Date.now()
): { inCooldown: boolean; remainingMinutes: number } {
  if (strategyConfig.cooldownMinutesAfterExit <= 0 || journal.length === 0) {
    return { inCooldown: false, remainingMinutes: 0 };
  }

  const mappedIds = new Set(strategyConfig.mappedStrategyIds);
  const relevant = journal.filter(
    (j) =>
      (j.strategyId && mappedIds.has(j.strategyId)) ||
      j.strategy === strategyConfig.name
  );
  if (relevant.length === 0) return { inCooldown: false, remainingMinutes: 0 };

  let latestExitMs = 0;
  for (const r of relevant) {
    const ms = Date.parse(r.exitTime);
    if (!Number.isNaN(ms) && ms > latestExitMs) latestExitMs = ms;
  }
  if (latestExitMs <= 0) return { inCooldown: false, remainingMinutes: 0 };

  const elapsedMin = (nowMs - latestExitMs) / 60000;
  if (elapsedMin < strategyConfig.cooldownMinutesAfterExit) {
    return {
      inCooldown: true,
      remainingMinutes: Math.max(1, Math.ceil(strategyConfig.cooldownMinutesAfterExit - elapsedMin)),
    };
  }
  return { inCooldown: false, remainingMinutes: 0 };
}

/**
 * Phase 11 Central 12-Point Signal Validator.
 * Evaluates every signal against all 12 mandatory validation gates and records
 * exact rejection reasons across every failed condition.
 */
export class SignalValidator {
  public validate(signal: TradingSignal, ctx: SignalValidationContext): AutoValidationOutcome {
    const now = ctx.now || new Date();
    const nowMs = now.getTime();
    const strat = ctx.strategyConfig;
    const gates: ValidationGateResult[] = [];

    // 1. Fresh market data check
    const signalAgeMs = Math.max(0, nowMs - Date.parse(signal.generatedAt));
    const isStaleLive = !ctx.isDemoMode && signalAgeMs > 20 * 60 * 1000;
    const freshOk = signal.freshness !== 'UNAVAILABLE' && !isStaleLive;
    gates.push({
      key: 'FRESH_DATA',
      label: '1. Fresh Market Data',
      passed: freshOk,
      detail: freshOk
        ? `Data fresh (${signal.freshness}).`
        : signal.freshness === 'UNAVAILABLE'
        ? 'Market data is UNAVAILABLE.'
        : `Signal data is stale (${Math.round(signalAgeMs / 60000)}m old).`,
    });

    // 2. Valid strategy conditions & trading-session restrictions
    const dirAllowed =
      !strat ||
      strat.entryConditions.direction === 'BOTH' ||
      strat.entryConditions.direction === signal.direction;
    const sessionOpenOk = ctx.isDemoMode || ctx.sessionInfo.isTradingOpen;
    const inStrategyWindow =
      ctx.isDemoMode ||
      !strat?.sessionRestriction.enabled ||
      isWithinIstSessionWindow(
        strat.sessionRestriction.startIst,
        strat.sessionRestriction.endIst,
        now
      );
    const minScoreReq = strat?.confirmationConditions.minQualityScore ?? 65;
    const scoreOk = signal.qualityScore >= minScoreReq;
    const strategyCondOk =
      signal.status === 'CONFIRMED' && dirAllowed && sessionOpenOk && inStrategyWindow && scoreOk;

    let stratDetail = `Confirmed setup (Score ${signal.qualityScore}/${minScoreReq}).`;
    if (signal.status !== 'CONFIRMED') {
      stratDetail = `Entry conditions incomplete (status: ${signal.status}).`;
    } else if (!dirAllowed) {
      stratDetail = `Direction ${signal.direction} disallowed by strategy config (${strat?.entryConditions.direction}).`;
    } else if (!sessionOpenOk) {
      stratDetail = `Trading-session restriction: NSE/BSE is closed (${ctx.sessionInfo.label}).`;
    } else if (!inStrategyWindow) {
      stratDetail = `Trading-session restriction: outside strategy window ${strat?.sessionRestriction.startIst}–${strat?.sessionRestriction.endIst} IST.`;
    } else if (!scoreOk) {
      stratDetail = `Quality score ${signal.qualityScore} below strategy minimum ${minScoreReq}.`;
    }
    gates.push({
      key: 'VALID_STRATEGY_CONDITIONS',
      label: '2. Strategy & Session Conditions',
      passed: strategyCondOk,
      detail: stratDetail,
    });

    // 3. Candle confirmation where required
    const candlePillar = signal.confirmations.find((c) => c.key === 'CANDLE_CONFIRMATION');
    const reqCandle = strat?.entryConditions.requireCandleConfirmation ?? true;
    const candleOk = !reqCandle || (candlePillar ? candlePillar.passed : true);
    gates.push({
      key: 'CANDLE_CONFIRMATION',
      label: '3. Candle Confirmation',
      passed: candleOk,
      detail: candleOk
        ? candlePillar?.detail || 'Non-repainting candle close confirmed.'
        : 'Candle close confirmation required by strategy was not satisfied.',
    });

    // 4. Entry-price deviation & spread/slippage check
    const maxDevPct = strat?.entryConditions.maxEntryDeviationPct ?? ctx.config.maxEntryDeviationPct;
    const latestPx = ctx.latestMarketPrice ?? signal.entryPrice;
    const devPct =
      latestPx > 0 && signal.entryPrice > 0
        ? Math.abs((latestPx - signal.entryPrice) / signal.entryPrice) * 100
        : 0;
    const maxSpreadPct = strat?.independentRisk.maxSpreadSlippagePct ?? 0.35;
    const spreadPct = ctx.estimatedSpreadSlippagePct ?? 0.05;
    const entryDevOk = devPct <= maxDevPct && spreadPct <= maxSpreadPct;
    gates.push({
      key: 'ENTRY_DEVIATION',
      label: '4. Entry Deviation & Spread',
      passed: entryDevOk,
      detail:
        devPct > maxDevPct
          ? `Price moved too far: ${devPct.toFixed(2)}% deviation from ₹${signal.entryPrice.toFixed(2)} (max ${maxDevPct}%).`
          : spreadPct > maxSpreadPct
          ? `Spread/slippage excessive (${spreadPct.toFixed(2)}% > max ${maxSpreadPct}%).`
          : `Deviation ${devPct.toFixed(2)}% & spread ${spreadPct.toFixed(2)}% within limits.`,
    });

    // 5. Volume & momentum confirmation
    const volPillar = signal.confirmations.find((c) => c.key === 'VOLUME_CONFIRMATION');
    const emaPillar = signal.confirmations.find((c) => c.key === 'EMA_ALIGNMENT');
    const vwapPillar = signal.confirmations.find((c) => c.key === 'VWAP_POSITION');
    const htfPillar = signal.confirmations.find((c) => c.key === 'HTF_TREND');

    const volFail = Boolean(strat?.confirmationConditions.requireVolumeConfirmation && volPillar && !volPillar.passed);
    const vwapFail = Boolean(strat?.confirmationConditions.requireVwapAlignment && vwapPillar && !vwapPillar.passed);
    const momFail = Boolean(strat?.confirmationConditions.requireMomentumConfirmation && emaPillar && !emaPillar.passed);
    const htfFail = Boolean(strat?.confirmationConditions.requireHtfTrendAlignment && htfPillar && !htfPillar.passed);
    const volMomOk = !volFail && !vwapFail && !momFail && !htfFail;
    gates.push({
      key: 'VOLUME_MOMENTUM',
      label: '5. Volume & Momentum Confirmation',
      passed: volMomOk,
      detail: volMomOk
        ? 'Volume, VWAP & momentum confirmation checks passed.'
        : [
            volFail ? 'Volume confirmation missing' : null,
            vwapFail ? 'VWAP alignment missing' : null,
            momFail ? 'Momentum/EMA alignment missing' : null,
            htfFail ? 'Higher-TF trend alignment missing' : null,
          ]
            .filter(Boolean)
            .join('; ') + '.',
    });

    // 6. Market-structure validation
    const structPillar = signal.confirmations.find((c) => c.key === 'MARKET_STRUCTURE');
    const opposingGate = signal.rejectionChecklist.find((g) => g.code === 'OPPOSING_LEVEL_BLOCK');
    const structOk = (!structPillar || structPillar.passed) && (!opposingGate || !opposingGate.failed);
    gates.push({
      key: 'MARKET_STRUCTURE',
      label: '6. Market Structure Validation',
      passed: structOk,
      detail: structOk
        ? structPillar?.detail || 'Market structure valid with clear S/R headroom.'
        : opposingGate?.failed
        ? opposingGate.detail
        : `Opposing market structure (${structPillar?.detail || 'invalidated'}).`,
    });

    // 7. Stop-loss validity
    const isBull = signal.direction === 'BULLISH';
    const slOriented =
      signal.stopLoss > 0 &&
      (isBull ? signal.stopLoss < latestPx : signal.stopLoss > latestPx);
    const slDist = Math.abs(latestPx - signal.stopLoss);
    const maxSlAllowed =
      signal.atr14 > 0 ? signal.atr14 * (strat?.maxSlAtrMult ?? 2.6) : latestPx * 0.045;
    const slWidthOk = slDist > 0 && slDist <= maxSlAllowed * 1.05;
    const slOk = slOriented && slWidthOk;
    gates.push({
      key: 'STOP_LOSS_VALIDITY',
      label: '7. Stop-Loss Validity',
      passed: slOk,
      detail: !slOriented
        ? `Stop-loss cannot be established (SL ₹${signal.stopLoss.toFixed(2)} invalid for ${signal.direction} @ ₹${latestPx.toFixed(2)}).`
        : !slWidthOk
        ? `Stop-loss distance ₹${slDist.toFixed(2)} exceeds strategy ATR cap ₹${maxSlAllowed.toFixed(2)}.`
        : `Valid SL ₹${signal.stopLoss.toFixed(2)} (risk ₹${slDist.toFixed(2)}/unit).`,
    });

    // 8. Minimum risk-reward requirement
    const minRR = strat?.minRiskReward ?? 1.2;
    const rrActual = slDist > 0 ? Number((Math.abs(signal.target1 - latestPx) / slDist).toFixed(2)) : 0;
    const rrOk = rrActual >= minRR - 0.02;
    gates.push({
      key: 'MIN_RISK_REWARD',
      label: '8. Minimum Risk-Reward',
      passed: rrOk,
      detail: rrOk
        ? `R:R to T1 is 1:${rrActual} (min 1:${minRR}).`
        : `Risk-reward insufficient: 1:${rrActual} < required 1:${minRR}.`,
    });

    // 9. Capital availability & independent risk sizing check
    const effectiveConfig: AutoCapitalConfig =
      strat?.independentRisk.useCustomRisk
        ? {
            ...ctx.config,
            maxRiskPctPerTrade: Math.min(ctx.config.maxRiskPctPerTrade, strat.independentRisk.riskPctPerTrade),
            maxAllocationPctPerTrade: Math.min(
              ctx.config.maxAllocationPctPerTrade,
              strat.independentRisk.maxAllocationPct
            ),
          }
        : ctx.config;

    const effectiveCapSnapshot =
      strat?.independentRisk.useCustomRisk
        ? {
            ...ctx.capitalSnapshot,
            maxRiskPerTradeRs: Number(
              ((ctx.capitalSnapshot.totalCapital * effectiveConfig.maxRiskPctPerTrade) / 100).toFixed(2)
            ),
            maxAllocationPerTradeRs: Number(
              ((ctx.capitalSnapshot.totalCapital * effectiveConfig.maxAllocationPctPerTrade) / 100).toFixed(2)
            ),
          }
        : ctx.capitalSnapshot;

    const sizing = capitalAllocationManager.calculatePositionSize({
      entryPrice: latestPx,
      stopLoss: signal.stopLoss,
      lotSize: ctx.lotSize ?? 1,
      config: effectiveConfig,
      snapshot: effectiveCapSnapshot,
    });
    gates.push({
      key: 'CAPITAL_AVAILABILITY',
      label: '9. Capital & Lot Sizing',
      passed: sizing.allowed,
      detail: sizing.allowed
        ? `Qty ${sizing.quantity} · Capital ₹${sizing.capitalRequired.toLocaleString('en-IN')} · Risk ₹${sizing.riskRequired.toFixed(0)}.`
        : sizing.reason || 'Insufficient capital or minimum lot exceeds risk.',
    });

    // 10. Daily trade limit (global overrides per-strategy) & post-exit cooldown
    const dailyCheck = dailyTradeLimitManager.canAcceptNewEntry(
      ctx.dailyCounter,
      strat ? strat.mappedStrategyIds[0] : signal.strategyId,
      strat?.maxDailyTrades
    );
    const cooldown = strat
      ? getStrategyCooldownStatus(strat, ctx.journal || [], nowMs)
      : { inCooldown: false, remainingMinutes: 0 };
    const dailyAndCooldownOk = dailyCheck.allowed && !cooldown.inCooldown;
    gates.push({
      key: 'DAILY_TRADE_LIMIT',
      label: '10. Daily Limit & Cooldown',
      passed: dailyAndCooldownOk,
      detail: !dailyCheck.allowed
        ? dailyCheck.reason || 'Daily trade limit exhausted.'
        : cooldown.inCooldown
        ? `Strategy in post-exit cooldown (${cooldown.remainingMinutes}m remaining).`
        : `Slots open (${ctx.dailyCounter.remainingDailySlots}/${ctx.dailyCounter.maxDailyCompletedEntries} remaining).`,
    });

    // 11. Duplicate-position check
    const openPositions = ctx.positions.filter(
      (p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT'
    );
    const hasSameSymbol = openPositions.some((p) => p.symbol === signal.symbol);
    const hasPendingSameSymbol = ctx.orders.some(
      (o) => o.status === 'PENDING' && o.symbol === signal.symbol
    );
    const dupOk = !hasSameSymbol && !hasPendingSameSymbol;
    gates.push({
      key: 'DUPLICATE_POSITION',
      label: '11. Duplicate Position Guard',
      passed: dupOk,
      detail: dupOk
        ? `No duplicate open or pending exposure in ${signal.symbol}.`
        : `Duplicate exposure exists for ${signal.symbol}.`,
    });

    // 12. Exposure & sector correlation check
    const signalSector = NSE_STOCK_MAP[signal.symbol]?.sectorId || signal.sectorName;
    const sameDirectionSameSector = openPositions.find((p) => {
      const pSector = NSE_STOCK_MAP[p.symbol]?.sectorId || '';
      const sameDir =
        (p.direction === 'LONG' && signal.direction === 'BULLISH') ||
        (p.direction === 'SHORT' && signal.direction === 'BEARISH');
      return p.symbol !== signal.symbol && pSector && pSector === signalSector && sameDir;
    });
    const maxInstExpRs = (ctx.capitalSnapshot.totalCapital * ctx.config.maxInstrumentExposurePct) / 100;
    const exposureCapOk = sizing.capitalRequired <= maxInstExpRs + 0.01;
    const corrOk = !sameDirectionSameSector && exposureCapOk;
    gates.push({
      key: 'EXPOSURE_CORRELATION',
      label: '12. Exposure & Correlation',
      passed: corrOk,
      detail: sameDirectionSameSector
        ? `Correlated sector exposure blocked: already holding ${sameDirectionSameSector.direction} ${sameDirectionSameSector.symbol} in ${signalSector}.`
        : !exposureCapOk
        ? `Instrument exposure ₹${sizing.capitalRequired.toFixed(0)} exceeds max ${ctx.config.maxInstrumentExposurePct}% (₹${maxInstExpRs.toFixed(0)}).`
        : 'Instrument exposure & sector correlation within limits.',
    });

    const failedGates = gates.filter((g) => !g.passed);
    return {
      valid: failedGates.length === 0,
      reasons: failedGates.map((g) => `${g.label}: ${g.detail}`),
      gates,
      estimatedQuantity: sizing.quantity,
      capitalRequirement: sizing.capitalRequired,
      riskRequirement: sizing.riskRequired,
    };
  }
}

export const signalValidator = new SignalValidator();
