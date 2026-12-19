import {
  AutoCapitalConfig,
  AutoDailySessionCounter,
  AutoValidationOutcome,
  CapitalAllocationSnapshot,
} from '../../types/autoTrading';
import { MarketSessionInfo } from '../../types/market';
import { TradingSignal } from '../../types/signals';
import { PaperOrder, PaperPosition } from '../../types/trading';
import { capitalAllocationManager } from './CapitalAllocationManager';
import { dailyTradeLimitManager } from './DailyTradeLimitManager';

export interface SignalValidationContext {
  config: AutoCapitalConfig;
  capitalSnapshot: CapitalAllocationSnapshot;
  dailyCounter: AutoDailySessionCounter;
  positions: PaperPosition[];
  orders: PaperOrder[];
  sessionInfo: MarketSessionInfo;
  isDemoMode: boolean;
  latestMarketPrice?: number;
  lotSize?: number;
}

/**
 * Central Signal Validator for automated execution.
 * Enforces freshness, strategy confirmation, entry deviation, SL/R:R,
 * duplicate exposure, capital availability, and daily trade limit checks.
 */
export class SignalValidator {
  public validate(signal: TradingSignal, ctx: SignalValidationContext): AutoValidationOutcome {
    const reasons: string[] = [];

    // 1. Fresh market data check
    if (signal.freshness === 'UNAVAILABLE') {
      reasons.push('Market data freshness is UNAVAILABLE.');
    }

    // 2. Confirmed strategy status check (never execute provisional/rejected)
    if (signal.status !== 'CONFIRMED') {
      reasons.push(`Signal status is ${signal.status}; only CONFIRMED setups may enter execution queue.`);
    }

    // 3. Exchange session check (enforced in non-DEMO mode)
    if (!ctx.isDemoMode && !ctx.sessionInfo.isTradingOpen) {
      reasons.push(`NSE/BSE trading session is closed (${ctx.sessionInfo.label}).`);
    }

    // 4. Entry-price deviation check
    if (ctx.latestMarketPrice && ctx.latestMarketPrice > 0 && signal.entryPrice > 0) {
      const devPct = Math.abs((ctx.latestMarketPrice - signal.entryPrice) / signal.entryPrice) * 100;
      if (devPct > ctx.config.maxEntryDeviationPct) {
        reasons.push(
          `Price deviated ${devPct.toFixed(2)}% from signal entry ₹${signal.entryPrice.toFixed(2)} (max ${ctx.config.maxEntryDeviationPct}%).`
        );
      }
    }

    // 5. Stop-loss validity & orientation
    const isBull = signal.direction === 'BULLISH';
    if (signal.stopLoss <= 0 || (isBull ? signal.stopLoss >= signal.entryPrice : signal.stopLoss <= signal.entryPrice)) {
      reasons.push('Invalid Stop-Loss orientation relative to entry price.');
    }

    // 6. Minimum risk-reward check
    if (signal.rrT1 < 1.2) {
      reasons.push(`Risk-reward to T1 (1:${signal.rrT1}) is below minimum 1:1.2.`);
    }

    // 7. Duplicate instrument exposure check
    const hasSameSymbol = ctx.positions.some(
      (p) => (p.status === 'OPEN' || p.status === 'PARTIAL_EXIT') && p.symbol === signal.symbol
    );
    const hasPendingSameSymbol = ctx.orders.some(
      (o) => o.status === 'PENDING' && o.symbol === signal.symbol
    );
    if (hasSameSymbol || hasPendingSameSymbol) {
      reasons.push(`Duplicate exposure exists for ${signal.symbol}.`);
    }

    // 8. Daily trade limit check
    const dailyCheck = dailyTradeLimitManager.canAcceptNewEntry(ctx.dailyCounter);
    if (!dailyCheck.allowed && dailyCheck.reason) {
      reasons.push(dailyCheck.reason);
    }

    // 9. Capital & position sizing check
    const sizing = capitalAllocationManager.calculatePositionSize({
      entryPrice: ctx.latestMarketPrice || signal.entryPrice,
      stopLoss: signal.stopLoss,
      lotSize: ctx.lotSize ?? 1,
      config: ctx.config,
      snapshot: ctx.capitalSnapshot,
    });

    if (!sizing.allowed && sizing.reason) {
      reasons.push(sizing.reason);
    }

    return {
      valid: reasons.length === 0,
      reasons,
      estimatedQuantity: sizing.quantity,
      capitalRequirement: sizing.capitalRequired,
      riskRequirement: sizing.riskRequired,
    };
  }
}

export const signalValidator = new SignalValidator();
