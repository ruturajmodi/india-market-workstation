import { STRATEGY_LIBRARY } from './strategyLibrary';
import { AutoPaperStrategyRule, RiskGuardState, RiskLimitsConfig } from '../types/trading';

export const DEFAULT_RISK_LIMITS: RiskLimitsConfig = {
  paperStartingCapital: 500000, // ₹5,00,000 realistic personal paper capital
  maxDailyLoss: 5000,           // ₹5,000 daily loss circuit breaker (1% of capital)
  maxDailyProfit: 15000,        // ₹15,000 daily profit lock (3% of capital)
  maxTradesPerDay: 8,
  maxOpenPositions: 4,
  riskPerTradeRs: 1500,         // ₹1,500 risk per trade
  maxQuantityPerOrder: 500,
  slippageBps: 5,               // 0.05% realistic liquid NSE slippage assumption
};

export const DEFAULT_RISK_GUARD_STATE: RiskGuardState = {
  dailyLocked: false,
  lockReason: null,
  lockedDateIst: null,
  manualOverrideActive: false,
  manualOverrideReason: null,
  killSwitchActive: false,
  killSwitchTriggeredAt: null,
};

/**
 * Default Auto-Paper rules for all 11 Phase 4 strategies.
 * All strategies default to `enabled: false` until the user explicitly activates them.
 */
export const DEFAULT_AUTO_PAPER_RULES: AutoPaperStrategyRule[] = STRATEGY_LIBRARY.map((strat) => ({
  strategyId: strat.id,
  strategyName: strat.name,
  enabled: false,
  universe: 'NIFTY_50',
  timeframe: '5m',
  minQualityScore: 75,
  confirmedOnly: true,
  slRule: `ATR + Structure (${strat.defaultSlAtrMult}x default ATR bound, ₹0.05 tick)`,
  trailSlToCostAfterT1: true,
  tp1BookPct: 40,
  tp2BookPct: 30,
  tp3BookPct: 30,
  maxTradesPerDay: 2,
  riskPerTradeRs: 1500,
}));
