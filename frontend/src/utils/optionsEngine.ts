import { NormalizedCandle } from '../types/market';
import {
  MaxPainStrikePoint,
  OiBuildupType,
  OptionChainRow,
  OptionChainSnapshot,
  OptionContractSignal,
  OptionGreeks,
  OptionLegQuote,
  OptionStrategyPresetId,
  OptionType,
  OptionsAnalyticsSummary,
  PayoffCurvePoint,
  StrategyLeg,
  StrategyPayoffAnalysis,
} from '../types/options';
import { calculateEMA, calculateRSI, calculateSupertrend, calculateVWAP } from './indicators';

const RISK_FREE_RATE = 0.068; // ~6.8% Indian 91-day T-bill reference rate

function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/**
 * High-accuracy Abramowitz & Stegun (7.1.26) standard normal CDF.
 */
export function normCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * absX);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-absX * absX);
  return 0.5 * (1 + sign * erf);
}

/**
 * Pure Black-Scholes-Merton European option price & Greeks calculator.
 * ivPercent: implied volatility as percentage (e.g. 14.5 = 14.5%)
 * daysToExpiry: calendar days remaining (minimum clamped to 0.05 to avoid divide-by-zero)
 */
export function calculateBlackScholes(
  spot: number,
  strike: number,
  daysToExpiry: number,
  ivPercent: number,
  optionType: OptionType,
  riskFreeRate = RISK_FREE_RATE
): { price: number; greeks: OptionGreeks } {
  const S = Math.max(spot, 0.01);
  const K = Math.max(strike, 0.01);
  const T = Math.max(daysToExpiry, 0.05) / 365;
  const sigma = Math.max(ivPercent, 1) / 100;
  const sqrtT = Math.sqrt(T);

  const d1 = (Math.log(S / K) + (riskFreeRate + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const pdfD1 = normPdf(d1);
  const discK = K * Math.exp(-riskFreeRate * T);

  let price: number;
  let delta: number;
  let thetaAnnual: number;

  if (optionType === 'CE') {
    price = S * normCdf(d1) - discK * normCdf(d2);
    delta = normCdf(d1);
    thetaAnnual = -(S * pdfD1 * sigma) / (2 * sqrtT) - riskFreeRate * discK * normCdf(d2);
  } else {
    price = discK * normCdf(-d2) - S * normCdf(-d1);
    delta = normCdf(d1) - 1;
    thetaAnnual = -(S * pdfD1 * sigma) / (2 * sqrtT) + riskFreeRate * discK * normCdf(-d2);
  }

  const gamma = pdfD1 / (S * sigma * sqrtT);
  const vega = (S * pdfD1 * sqrtT) / 100; // per +1% IV move
  const thetaPerDay = thetaAnnual / 365;

  return {
    price: Math.max(0.05, Number(price.toFixed(2))),
    greeks: {
      delta: Number(delta.toFixed(4)),
      gamma: Number(gamma.toFixed(6)),
      theta: Number(thetaPerDay.toFixed(2)),
      vega: Number(vega.toFixed(2)),
    },
  };
}

/**
 * Classifies Option Open Interest Buildup / Unwinding from price change and OI change.
 */
export function classifyOiBuildup(priceChange: number, changeInOi: number): OiBuildupType {
  if (Math.abs(changeInOi) < 10 || Math.abs(priceChange) < 0.05) {
    return 'NEUTRAL';
  }
  if (priceChange > 0 && changeInOi > 0) return 'LONG_BUILDUP';
  if (priceChange < 0 && changeInOi > 0) return 'SHORT_BUILDUP';
  if (priceChange > 0 && changeInOi < 0) return 'SHORT_COVERING';
  return 'LONG_UNWINDING';
}

export function formatBuildupLabel(b: OiBuildupType): string {
  switch (b) {
    case 'LONG_BUILDUP':
      return 'Long Buildup';
    case 'SHORT_BUILDUP':
      return 'Short Buildup';
    case 'SHORT_COVERING':
      return 'Short Covering';
    case 'LONG_UNWINDING':
      return 'Long Unwinding';
    default:
      return 'Neutral';
  }
}

/**
 * Computes exact Max Pain strike: the expiry settlement price that minimizes
 * total intrinsic payout owed by option writers across all active Call & Put OI.
 */
export function calculateMaxPain(rows: OptionChainRow[]): {
  maxPainStrike: number;
  curve: MaxPainStrikePoint[];
} {
  if (rows.length === 0) return { maxPainStrike: 0, curve: [] };

  let bestStrike = rows[0].strike;
  let minPayout = Infinity;
  const curve: MaxPainStrikePoint[] = [];

  for (const candidate of rows) {
    const expirySpot = candidate.strike;
    let totalPayout = 0;

    for (const r of rows) {
      const ceOi = r.call?.oi ?? 0;
      const peOi = r.put?.oi ?? 0;
      if (expirySpot > r.strike && ceOi > 0) {
        totalPayout += (expirySpot - r.strike) * ceOi;
      }
      if (expirySpot < r.strike && peOi > 0) {
        totalPayout += (r.strike - expirySpot) * peOi;
      }
    }

    curve.push({
      strike: expirySpot,
      totalWriterPayoutCr: Number((totalPayout / 1e7).toFixed(2)),
    });

    if (totalPayout < minPayout) {
      minPayout = totalPayout;
      bestStrike = expirySpot;
    }
  }

  return { maxPainStrike: bestStrike, curve };
}

/**
 * Computes complete Phase 6B Options Analytics (PCR, Max Pain, OI Buildup/Unwinding,
 * Call/Put activity, ATM IV & IV Change, Straddle Range & 1-SD IV Expected Range).
 */
export function analyzeOptionChain(snapshot: OptionChainSnapshot): OptionsAnalyticsSummary {
  const rows = snapshot.rows;
  let totalCallOi = 0;
  let totalPutOi = 0;
  let totalCallChgOi = 0;
  let totalPutChgOi = 0;
  let totalCallVol = 0;
  let totalPutVol = 0;

  let highestCallOiStrike = 0;
  let maxCallOi = -1;
  let highestPutOiStrike = 0;
  let maxPutOi = -1;

  let highestCallChgOiStrike = 0;
  let maxCallChgOi = -Infinity;
  let highestPutChgOiStrike = 0;
  let maxPutChgOi = -Infinity;

  let highestCallVolStrike = 0;
  let maxCallVol = -1;
  let highestPutVolStrike = 0;
  let maxPutVol = -1;

  const volumes: number[] = [];
  const buildupCounts: Record<OiBuildupType, number> = {
    LONG_BUILDUP: 0,
    SHORT_BUILDUP: 0,
    SHORT_COVERING: 0,
    LONG_UNWINDING: 0,
    NEUTRAL: 0,
  };

  let callWeightedPriceChg = 0;
  let putWeightedPriceChg = 0;

  for (const r of rows) {
    if (r.call) {
      totalCallOi += r.call.oi;
      totalCallChgOi += r.call.changeInOi;
      totalCallVol += r.call.volume;
      callWeightedPriceChg += r.call.change * Math.max(r.call.oi, 1);
      volumes.push(r.call.volume);

      const b = r.call.buildup || classifyOiBuildup(r.call.change, r.call.changeInOi);
      buildupCounts[b] += 1;

      if (r.call.oi > maxCallOi) {
        maxCallOi = r.call.oi;
        highestCallOiStrike = r.strike;
      }
      if (r.call.changeInOi > maxCallChgOi) {
        maxCallChgOi = r.call.changeInOi;
        highestCallChgOiStrike = r.strike;
      }
      if (r.call.volume > maxCallVol) {
        maxCallVol = r.call.volume;
        highestCallVolStrike = r.strike;
      }
    }

    if (r.put) {
      totalPutOi += r.put.oi;
      totalPutChgOi += r.put.changeInOi;
      totalPutVol += r.put.volume;
      putWeightedPriceChg += r.put.change * Math.max(r.put.oi, 1);
      volumes.push(r.put.volume);

      const b = r.put.buildup || classifyOiBuildup(r.put.change, r.put.changeInOi);
      buildupCounts[b] += 1;

      if (r.put.oi > maxPutOi) {
        maxPutOi = r.put.oi;
        highestPutOiStrike = r.strike;
      }
      if (r.put.changeInOi > maxPutChgOi) {
        maxPutChgOi = r.put.changeInOi;
        highestPutChgOiStrike = r.strike;
      }
      if (r.put.volume > maxPutVol) {
        maxPutVol = r.put.volume;
        highestPutVolStrike = r.strike;
      }
    }
  }

  const avgVol = volumes.length > 0 ? volumes.reduce((a, b) => a + b, 0) / volumes.length : 0;
  const significantVolumeThreshold = Math.round(avgVol * 1.8);

  const oiPcr = totalCallOi > 0 ? Number((totalPutOi / totalCallOi).toFixed(2)) : 0;
  const volumePcr = totalCallVol > 0 ? Number((totalPutVol / totalCallVol).toFixed(2)) : 0;
  const { maxPainStrike, curve: maxPainCurve } = calculateMaxPain(rows);

  const atmRow = rows.find((r) => r.isAtm) || rows[Math.floor(rows.length / 2)];
  const atmStrike = atmRow?.strike ?? 0;

  const ceIv = atmRow?.call?.iv ?? null;
  const peIv = atmRow?.put?.iv ?? null;
  const atmIv =
    ceIv !== null && peIv !== null
      ? Number(((ceIv + peIv) / 2).toFixed(2))
      : ceIv ?? peIv;

  const cePrevIv = atmRow?.call?.prevIv ?? null;
  const pePrevIv = atmRow?.put?.prevIv ?? null;
  const atmPrevIv =
    cePrevIv !== null && pePrevIv !== null
      ? (cePrevIv + pePrevIv) / 2
      : cePrevIv ?? pePrevIv;
  const atmIvChange =
    atmIv !== null && atmPrevIv !== null ? Number((atmIv - atmPrevIv).toFixed(2)) : null;

  const atmStraddlePremium = Number(((atmRow?.call?.ltp ?? 0) + (atmRow?.put?.ltp ?? 0)).toFixed(2));
  const straddleRangeLow = Number((snapshot.spotPrice - atmStraddlePremium).toFixed(2));
  const straddleRangeHigh = Number((snapshot.spotPrice + atmStraddlePremium).toFixed(2));

  let iv1SdLow: number | null = null;
  let iv1SdHigh: number | null = null;
  if (atmIv !== null && atmIv > 0 && snapshot.daysToExpiry > 0) {
    const move1Sd = snapshot.spotPrice * (atmIv / 100) * Math.sqrt(snapshot.daysToExpiry / 365);
    iv1SdLow = Number((snapshot.spotPrice - move1Sd).toFixed(2));
    iv1SdHigh = Number((snapshot.spotPrice + move1Sd).toFixed(2));
  }

  const callBuildupSummary = classifyOiBuildup(
    totalCallOi > 0 ? callWeightedPriceChg / totalCallOi : 0,
    totalCallChgOi
  );
  const putBuildupSummary = classifyOiBuildup(
    totalPutOi > 0 ? putWeightedPriceChg / totalPutOi : 0,
    totalPutChgOi
  );

  return {
    oiPcr,
    volumePcr,
    maxPainStrike,
    maxPainCurve,
    totalCallOi,
    totalPutOi,
    totalCallChgOi,
    totalPutChgOi,
    totalCallVol,
    totalPutVol,
    highestCallOiStrike,
    highestPutOiStrike,
    highestCallChgOiStrike,
    highestPutChgOiStrike,
    highestCallVolStrike,
    highestPutVolStrike,
    significantVolumeThreshold,
    atmStrike,
    atmIv,
    atmIvChange,
    atmStraddlePremium,
    straddleRangeLow,
    straddleRangeHigh,
    iv1SdLow,
    iv1SdHigh,
    buildupCounts,
    callBuildupSummary,
    putBuildupSummary,
  };
}

/**
 * Ensures Greeks are populated for any option leg (uses live broker Greeks if available,
 * otherwise computes exact Black-Scholes Greeks from spot, strike, DTE & IV).
 */
export function resolveLegGreeks(
  leg: OptionLegQuote,
  spotPrice: number,
  daysToExpiry: number,
  fallbackIv = 15
): OptionGreeks {
  if (
    leg.delta !== null &&
    leg.gamma !== null &&
    leg.theta !== null &&
    leg.vega !== null
  ) {
    return {
      delta: leg.delta,
      gamma: leg.gamma,
      theta: leg.theta,
      vega: leg.vega,
    };
  }
  const iv = leg.iv && leg.iv > 0 ? leg.iv : fallbackIv;
  return calculateBlackScholes(spotPrice, leg.strike, daysToExpiry, iv, leg.optionType).greeks;
}

/**
 * Builds multi-leg option strategy presets directly from the loaded Option Chain.
 */
export function buildStrategyPresetLegs(
  preset: OptionStrategyPresetId,
  snapshot: OptionChainSnapshot
): StrategyLeg[] {
  const rows = snapshot.rows;
  if (rows.length === 0) return [];

  const atmIdx = Math.max(
    0,
    rows.findIndex((r) => r.isAtm)
  );
  const atOffset = (offset: number) => {
    const idx = Math.max(0, Math.min(rows.length - 1, atmIdx + offset));
    return rows[idx];
  };

  const makeLeg = (
    offset: number,
    optionType: OptionType,
    side: 'BUY' | 'SELL',
    tag: string
  ): StrategyLeg => {
    const row = atOffset(offset);
    const quote = optionType === 'CE' ? row.call : row.put;
    const iv = quote?.iv && quote.iv > 0 ? quote.iv : 15;
    const premium =
      quote && quote.ltp > 0
        ? quote.ltp
        : calculateBlackScholes(snapshot.spotPrice, row.strike, snapshot.daysToExpiry, iv, optionType).price;

    return {
      id: `leg-${tag}-${row.strike}-${optionType}-${Date.now()}`,
      side,
      optionType,
      strike: row.strike,
      lots: 1,
      premium: Number(premium.toFixed(2)),
      iv: Number(iv.toFixed(2)),
    };
  };

  switch (preset) {
    case 'LONG_CALL':
      return [makeLeg(0, 'CE', 'BUY', 'lc')];
    case 'LONG_PUT':
      return [makeLeg(0, 'PE', 'BUY', 'lp')];
    case 'BULL_CALL_SPREAD':
      return [makeLeg(0, 'CE', 'BUY', 'bcs1'), makeLeg(2, 'CE', 'SELL', 'bcs2')];
    case 'BEAR_PUT_SPREAD':
      return [makeLeg(0, 'PE', 'BUY', 'bps1'), makeLeg(-2, 'PE', 'SELL', 'bps2')];
    case 'BULL_PUT_SPREAD':
      return [makeLeg(-1, 'PE', 'SELL', 'bulps1'), makeLeg(-3, 'PE', 'BUY', 'bulps2')];
    case 'BEAR_CALL_SPREAD':
      return [makeLeg(1, 'CE', 'SELL', 'becs1'), makeLeg(3, 'CE', 'BUY', 'becs2')];
    case 'LONG_STRADDLE':
      return [makeLeg(0, 'CE', 'BUY', 'ls1'), makeLeg(0, 'PE', 'BUY', 'ls2')];
    case 'SHORT_STRADDLE':
      return [makeLeg(0, 'CE', 'SELL', 'ss1'), makeLeg(0, 'PE', 'SELL', 'ss2')];
    case 'LONG_STRANGLE':
      return [makeLeg(2, 'CE', 'BUY', 'lst1'), makeLeg(-2, 'PE', 'BUY', 'lst2')];
    case 'SHORT_STRANGLE':
      return [makeLeg(2, 'CE', 'SELL', 'sst1'), makeLeg(-2, 'PE', 'SELL', 'sst2')];
    case 'IRON_CONDOR':
      return [
        makeLeg(-4, 'PE', 'BUY', 'ic1'),
        makeLeg(-2, 'PE', 'SELL', 'ic2'),
        makeLeg(2, 'CE', 'SELL', 'ic3'),
        makeLeg(4, 'CE', 'BUY', 'ic4'),
      ];
    case 'IRON_BUTTERFLY':
      return [
        makeLeg(-3, 'PE', 'BUY', 'ib1'),
        makeLeg(0, 'PE', 'SELL', 'ib2'),
        makeLeg(0, 'CE', 'SELL', 'ib3'),
        makeLeg(3, 'CE', 'BUY', 'ib4'),
      ];
    default:
      return [];
  }
}

function legExpiryPnlPerUnit(leg: StrategyLeg, expirySpot: number): number {
  const intrinsic =
    leg.optionType === 'CE' ? Math.max(0, expirySpot - leg.strike) : Math.max(0, leg.strike - expirySpot);
  const raw = leg.side === 'BUY' ? intrinsic - leg.premium : leg.premium - intrinsic;
  return raw * leg.lots;
}

/**
 * Exact Multi-Leg Option Strategy Payoff, Breakeven, Max Profit/Loss & Net Greeks Solver.
 */
export function evaluateOptionStrategy(
  legs: StrategyLeg[],
  spotPrice: number,
  lotSize: number,
  daysToExpiry: number
): StrategyPayoffAnalysis {
  if (legs.length === 0 || spotPrice <= 0 || lotSize <= 0) {
    return {
      netPremiumPerUnit: 0,
      netPremiumTotal: 0,
      isNetCredit: false,
      maxProfit: 0,
      maxLoss: 0,
      breakevens: [],
      riskRewardRatio: '—',
      netGreeks: { delta: 0, gamma: 0, theta: 0, vega: 0 },
      curve: [],
    };
  }

  // Net premium (+ve = Credit received, -ve = Debit paid)
  const netPremiumPerUnit = Number(
    legs.reduce((acc, leg) => acc + (leg.side === 'SELL' ? leg.premium : -leg.premium) * leg.lots, 0).toFixed(2)
  );
  const netPremiumTotal = Number((netPremiumPerUnit * lotSize).toFixed(2));
  const isNetCredit = netPremiumPerUnit >= 0;

  const totalExpiryPnl = (s: number) =>
    legs.reduce((acc, leg) => acc + legExpiryPnlPerUnit(leg, s) * lotSize, 0);

  // Check asymptotic slopes at S -> infinity and S -> 0
  const upperSlope = legs.reduce(
    (acc, leg) => acc + (leg.optionType === 'CE' ? (leg.side === 'BUY' ? 1 : -1) * leg.lots : 0),
    0
  );
  const lowerSlope = legs.reduce(
    (acc, leg) => acc + (leg.optionType === 'PE' ? (leg.side === 'BUY' ? -1 : 1) * leg.lots : 0),
    0
  );

  const uniqueStrikes = Array.from(new Set(legs.map((l) => l.strike))).sort((a, b) => a - b);
  const minStrike = uniqueStrikes[0];
  const maxStrike = uniqueStrikes[uniqueStrikes.length - 1];
  const wingSpan = Math.max(spotPrice * 0.08, (maxStrike - minStrike) * 0.9, spotPrice * 0.04);

  const domainLow = Math.max(0.05, Math.min(spotPrice - wingSpan, minStrike - wingSpan * 0.6));
  const domainHigh = Math.max(spotPrice + wingSpan, maxStrike + wingSpan * 0.6);

  // Critical kinks for exact piecewise-linear extrema & breakeven roots
  const criticalPoints = Array.from(
    new Set([0, domainLow, ...uniqueStrikes, domainHigh, maxStrike + wingSpan * 4])
  ).sort((a, b) => a - b);

  let maxFiniteProfit = -Infinity;
  let minFinitePnl = Infinity;
  const breakevens: number[] = [];

  for (let i = 0; i < criticalPoints.length; i += 1) {
    const s = criticalPoints[i];
    const p = totalExpiryPnl(s);
    if (p > maxFiniteProfit) maxFiniteProfit = p;
    if (p < minFinitePnl) minFinitePnl = p;

    if (i > 0) {
      const sPrev = criticalPoints[i - 1];
      const pPrev = totalExpiryPnl(sPrev);
      if (Math.abs(pPrev) < 1e-6 && sPrev > 0) {
        breakevens.push(Number(sPrev.toFixed(2)));
      } else if ((pPrev < 0 && p > 0) || (pPrev > 0 && p < 0)) {
        const ratio = Math.abs(pPrev) / (Math.abs(pPrev) + Math.abs(p));
        const be = sPrev + (s - sPrev) * ratio;
        if (be > 0) breakevens.push(Number(be.toFixed(2)));
      }
    }
  }

  // Deduplicate breakevens within ₹0.50
  const dedupedBe: number[] = [];
  for (const be of breakevens.sort((a, b) => a - b)) {
    if (dedupedBe.length === 0 || Math.abs(be - dedupedBe[dedupedBe.length - 1]) > 0.5) {
      dedupedBe.push(be);
    }
  }

  const maxProfit: number | 'UNLIMITED' =
    upperSlope > 0 ? 'UNLIMITED' : Number(Math.max(0, maxFiniteProfit).toFixed(2));
  const maxLoss: number | 'UNLIMITED' =
    upperSlope < 0
      ? 'UNLIMITED'
      : Number(Math.abs(Math.min(0, minFinitePnl, lowerSlope > 0 ? totalExpiryPnl(0) : 0)).toFixed(2));

  let riskRewardRatio = '—';
  if (maxProfit === 'UNLIMITED' && typeof maxLoss === 'number' && maxLoss > 0) {
    riskRewardRatio = 'Unlimited : 1';
  } else if (maxLoss === 'UNLIMITED') {
    riskRewardRatio = 'Undefined Risk';
  } else if (typeof maxProfit === 'number' && typeof maxLoss === 'number' && maxLoss > 0) {
    riskRewardRatio = `1 : ${(maxProfit / maxLoss).toFixed(2)}`;
  }

  // Portfolio Net Greeks (multiplied by lots)
  let netDelta = 0;
  let netGamma = 0;
  let netTheta = 0;
  let netVega = 0;

  for (const leg of legs) {
    const sign = leg.side === 'BUY' ? 1 : -1;
    const bs = calculateBlackScholes(spotPrice, leg.strike, daysToExpiry, leg.iv, leg.optionType);
    netDelta += sign * bs.greeks.delta * leg.lots;
    netGamma += sign * bs.greeks.gamma * leg.lots;
    netTheta += sign * bs.greeks.theta * leg.lots * lotSize;
    netVega += sign * bs.greeks.vega * leg.lots * lotSize;
  }

  // Generate 75 smooth payoff curve points (Expiry + Today T+0 Black-Scholes)
  const curve: PayoffCurvePoint[] = [];
  const steps = 74;
  for (let i = 0; i <= steps; i += 1) {
    const s = domainLow + ((domainHigh - domainLow) * i) / steps;
    const expiryPnl = Number(totalExpiryPnl(s).toFixed(2));
    const todayPnl = Number(
      legs
        .reduce((acc, leg) => {
          const theo = calculateBlackScholes(s, leg.strike, daysToExpiry, leg.iv, leg.optionType).price;
          const diff = leg.side === 'BUY' ? theo - leg.premium : leg.premium - theo;
          return acc + diff * leg.lots * lotSize;
        }, 0)
        .toFixed(2)
    );
    curve.push({ spot: Number(s.toFixed(2)), expiryPnl, todayPnl });
  }

  return {
    netPremiumPerUnit,
    netPremiumTotal,
    isNetCredit,
    maxProfit,
    maxLoss,
    breakevens: dedupedBe,
    riskRewardRatio,
    netGreeks: {
      delta: Number(netDelta.toFixed(3)),
      gamma: Number(netGamma.toFixed(5)),
      theta: Number(netTheta.toFixed(2)),
      vega: Number(netVega.toFixed(2)),
    },
    curve,
  };
}

/**
 * Generates clearly separated UNDERLYING_PRICE signals vs OPTION_PREMIUM signals
 * for a selected option contract (Phase 6D compliance).
 */
export function evaluateOptionContractSignals(
  leg: OptionLegQuote,
  spotPrice: number,
  daysToExpiry: number,
  underlyingCandles: NormalizedCandle[],
  optionCandles: NormalizedCandle[],
  greeks: OptionGreeks
): {
  underlyingSignals: OptionContractSignal[];
  optionPremiumSignals: OptionContractSignal[];
} {
  const underlyingSignals: OptionContractSignal[] = [];
  const optionPremiumSignals: OptionContractSignal[] = [];

  // 1. UNDERLYING PRICE SIGNALS (strictly from underlying price structure)
  if (underlyingCandles.length >= 25) {
    const lastU = underlyingCandles[underlyingCandles.length - 1];
    const uVwap = calculateVWAP(underlyingCandles).points;
    const uE8 = calculateEMA(underlyingCandles, 8);
    const uE13 = calculateEMA(underlyingCandles, 13);
    const uSt = calculateSupertrend(underlyingCandles, 10, 3);
    const uRsi = calculateRSI(underlyingCandles, 14);

    const vwapVal = uVwap[uVwap.length - 1]?.value;
    const e8Val = uE8[uE8.length - 1]?.value;
    const e13Val = uE13[uE13.length - 1]?.value;
    const stVal = uSt[uSt.length - 1];
    const rsiVal = uRsi[uRsi.length - 1]?.value;

    if (vwapVal !== undefined) {
      const above = lastU.close >= vwapVal;
      underlyingSignals.push({
        id: 'u-vwap',
        source: 'UNDERLYING_PRICE',
        title: `Underlying ${above ? 'Above' : 'Below'} Session VWAP`,
        bias: above ? 'BULLISH' : 'BEARISH',
        detail: `Spot ₹${lastU.close.toFixed(2)} vs Underlying VWAP ₹${vwapVal.toFixed(2)}.`,
      });
    }

    if (e8Val !== undefined && e13Val !== undefined && stVal) {
      const bull = e8Val > e13Val && stVal.direction === 1;
      const bear = e8Val < e13Val && stVal.direction === -1;
      underlyingSignals.push({
        id: 'u-trend',
        source: 'UNDERLYING_PRICE',
        title: bull
          ? 'Underlying EMA 8/13 & Supertrend Bullish'
          : bear
          ? 'Underlying EMA 8/13 & Supertrend Bearish'
          : 'Underlying Trend Mixed / Consolidating',
        bias: bull ? 'BULLISH' : bear ? 'BEARISH' : 'NEUTRAL',
        detail: `EMA8 ₹${e8Val.toFixed(2)} · EMA13 ₹${e13Val.toFixed(2)} · Supertrend ${
          stVal.direction === 1 ? 'Bullish' : 'Bearish'
        }${rsiVal !== undefined ? ` · RSI(14) ${rsiVal.toFixed(1)}` : ''}.`,
      });
    }
  } else {
    underlyingSignals.push({
      id: 'u-nodata',
      source: 'UNDERLYING_PRICE',
      title: 'Underlying Candle History Pending',
      bias: 'NEUTRAL',
      detail: 'Load underlying chart candles to evaluate spot VWAP, EMA 8/13, and Supertrend structure.',
    });
  }

  // 2. OPTION PREMIUM SIGNALS (strictly from option contract premium, OI buildup, IV & Theta)
  if (optionCandles.length >= 20) {
    const lastO = optionCandles[optionCandles.length - 1];
    const oVwap = calculateVWAP(optionCandles).points;
    const oE8 = calculateEMA(optionCandles, 8);
    const oE13 = calculateEMA(optionCandles, 13);
    const oVwapVal = oVwap[oVwap.length - 1]?.value;
    const oE8Val = oE8[oE8.length - 1]?.value;
    const oE13Val = oE13[oE13.length - 1]?.value;

    if (oVwapVal !== undefined) {
      const abovePremVwap = lastO.close >= oVwapVal;
      optionPremiumSignals.push({
        id: 'o-vwap',
        source: 'OPTION_PREMIUM',
        title: `Option Premium ${abovePremVwap ? 'Holding Above' : 'Trading Below'} Premium VWAP`,
        bias: abovePremVwap ? 'BULLISH' : 'BEARISH',
        detail: `Contract LTP ₹${lastO.close.toFixed(2)} vs Option VWAP ₹${oVwapVal.toFixed(2)}${
          oE8Val !== undefined && oE13Val !== undefined
            ? ` · Option EMA 8/13 ${oE8Val >= oE13Val ? 'Bullish' : 'Bearish'}`
            : ''
        }.`,
      });
    }
  }

  const buildup = leg.buildup || classifyOiBuildup(leg.change, leg.changeInOi);
  optionPremiumSignals.push({
    id: 'o-buildup',
    source: 'OPTION_PREMIUM',
    title: `Contract OI Activity: ${formatBuildupLabel(buildup)}`,
    bias:
      buildup === 'LONG_BUILDUP' || buildup === 'SHORT_COVERING'
        ? 'BULLISH'
        : buildup === 'SHORT_BUILDUP' || buildup === 'LONG_UNWINDING'
        ? 'BEARISH'
        : 'NEUTRAL',
    detail: `Premium Chg ${leg.change >= 0 ? '+' : ''}₹${leg.change.toFixed(2)} (${leg.changePercent}%) with OI Chg ${
      leg.changeInOi >= 0 ? '+' : ''
    }${leg.changeInOi.toLocaleString('en-IN')}. Informational context only — not a standalone trigger.`,
  });

  // Theta & IV Risk Assessment for buyers vs sellers
  const dailyThetaPct = leg.ltp > 0 ? (Math.abs(greeks.theta) / leg.ltp) * 100 : 0;
  const intrinsic =
    leg.optionType === 'CE' ? Math.max(0, spotPrice - leg.strike) : Math.max(0, leg.strike - spotPrice);
  const timeValue = Math.max(0, leg.ltp - intrinsic);

  optionPremiumSignals.push({
    id: 'o-theta-iv',
    source: 'OPTION_PREMIUM',
    title:
      dailyThetaPct >= 8 || daysToExpiry <= 1.5
        ? 'Elevated Expiry Theta Decay Warning'
        : 'Moderate Time Decay Profile',
    bias: dailyThetaPct >= 8 || daysToExpiry <= 1.5 ? 'CAUTION' : 'NEUTRAL',
    detail: `Theta ${greeks.theta.toFixed(2)}/day (${dailyThetaPct.toFixed(1)}% of premium) · Time Value ₹${timeValue.toFixed(
      2
    )} · Intrinsic ₹${intrinsic.toFixed(2)}${leg.iv !== null ? ` · IV ${leg.iv.toFixed(1)}%` : ''}.`,
  });

  return { underlyingSignals, optionPremiumSignals };
}
