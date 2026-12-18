import { NormalizedQuote, ScannerEvaluatedRow } from '../types/market';
import { AlertRule, AlertRuleType } from '../types/newsAlerts';
import { TradingSignal } from '../types/signals';
import { PaperPosition } from '../types/trading';

export const ALERT_TYPE_LABELS: Record<AlertRuleType, string> = {
  PRICE: 'Price Alert',
  PERCENT_MOVE: 'Percentage Movement',
  VOLUME: 'Volume / Surge Alert',
  VWAP_BREAKOUT: 'VWAP Breakout / Breakdown',
  ORB: 'ORB Breakout / Breakdown',
  EMA_CROSSOVER: 'EMA Crossover (8/13 or 20/50)',
  SUPPORT_RESISTANCE: 'Support / Resistance Alert',
  STRATEGY_SIGNAL: 'Strategy Signal Alert',
  POSITION_SL_TP: 'Position SL / TP Alert',
};

export interface AlertEvaluationContext {
  quotes: Record<string, NormalizedQuote | null>;
  scannerRows: ScannerEvaluatedRow[];
  signals: TradingSignal[];
  positions: PaperPosition[];
  nowMs?: number;
}

export interface EvaluatedAlertMatch {
  rule: AlertRule;
  symbol: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

function isInCooldown(rule: AlertRule, nowMs: number): boolean {
  if (!rule.lastTriggeredAt || rule.cooldownMinutes <= 0) return false;
  const lastMs = Date.parse(rule.lastTriggeredAt);
  if (Number.isNaN(lastMs)) return false;
  return nowMs - lastMs < rule.cooldownMinutes * 60 * 1000;
}

/**
 * Pure, independently testable alert evaluator covering all 9 Phase 8B alert types.
 */
export function evaluateAlertRules(
  rules: AlertRule[],
  ctx: AlertEvaluationContext
): EvaluatedAlertMatch[] {
  const nowMs = ctx.nowMs ?? Date.now();
  const scannerBySymbol = new Map(ctx.scannerRows.map((r) => [r.symbol.toUpperCase(), r]));
  const matches: EvaluatedAlertMatch[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (isInCooldown(rule, nowMs)) continue;

    const sym = rule.symbol.toUpperCase().trim();
    const quote = sym !== '*' ? ctx.quotes[sym] : null;
    const scanRow = sym !== '*' ? scannerBySymbol.get(sym) : undefined;
    const price = quote?.lastPrice ?? scanRow?.lastPrice ?? null;
    const pct = quote?.changePercent ?? scanRow?.changePercent ?? null;

    switch (rule.type) {
      case 'PRICE': {
        if (price === null) break;
        const hit =
          (rule.comparison === 'ABOVE' || rule.comparison === 'CROSS_UP')
            ? price >= rule.threshold
            : price <= rule.threshold;
        if (hit) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} Price Alert Triggered`,
            message: `${sym} LTP ₹${price.toFixed(2)} is ${
              rule.comparison === 'ABOVE' || rule.comparison === 'CROSS_UP' ? 'above' : 'below'
            } ₹${rule.threshold.toFixed(2)}.`,
            severity: 'info',
          });
        }
        break;
      }

      case 'PERCENT_MOVE': {
        if (pct === null) break;
        const hit =
          rule.comparison === 'ABOVE'
            ? pct >= rule.threshold
            : rule.comparison === 'BELOW'
            ? pct <= -Math.abs(rule.threshold)
            : Math.abs(pct) >= Math.abs(rule.threshold);
        if (hit) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} % Movement Alert (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`,
            message: `${sym} moved ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% (threshold ±${Math.abs(rule.threshold)}%).`,
            severity: Math.abs(pct) >= 3 ? 'warning' : 'info',
          });
        }
        break;
      }

      case 'VOLUME': {
        if (!scanRow) break;
        if (scanRow.volumeRatio >= rule.threshold) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} Volume Surge (${scanRow.volumeRatio.toFixed(2)}x)`,
            message: `${sym} traded volume is ${scanRow.volumeRatio.toFixed(2)}x average (threshold ${rule.threshold}x).`,
            severity: 'warning',
          });
        }
        break;
      }

      case 'VWAP_BREAKOUT': {
        if (!scanRow || scanRow.vwap === null) break;
        const above = scanRow.matchedFilters.includes('PRICE_ABOVE_VWAP');
        const below = scanRow.matchedFilters.includes('PRICE_BELOW_VWAP');
        const hit =
          (rule.comparison === 'ABOVE' || rule.comparison === 'CROSS_UP')
            ? above
            : (rule.comparison === 'BELOW' || rule.comparison === 'CROSS_DOWN')
            ? below
            : above || below;
        if (hit) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} VWAP ${above ? 'Breakout Above' : 'Breakdown Below'}`,
            message: `${sym} LTP ₹${scanRow.lastPrice.toFixed(2)} vs IST VWAP ₹${scanRow.vwap.toFixed(2)}.`,
            severity: 'info',
          });
        }
        break;
      }

      case 'ORB': {
        if (!scanRow) break;
        const orbUp = scanRow.matchedFilters.includes('ORB_BREAKOUT');
        const orbDown = scanRow.matchedFilters.includes('ORB_BREAKDOWN');
        const hit =
          rule.comparison === 'ABOVE' || rule.comparison === 'CROSS_UP'
            ? orbUp
            : rule.comparison === 'BELOW' || rule.comparison === 'CROSS_DOWN'
            ? orbDown
            : orbUp || orbDown;
        if (hit) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} ${orbUp ? 'ORB Breakout' : 'ORB Breakdown'}`,
            message: `${sym} LTP ₹${scanRow.lastPrice.toFixed(2)} cleared Opening Range (${
              orbUp ? `ORH ₹${scanRow.orbHigh?.toFixed(2)}` : `ORL ₹${scanRow.orbLow?.toFixed(2)}`
            }).`,
            severity: 'warning',
          });
        }
        break;
      }

      case 'EMA_CROSSOVER': {
        if (!scanRow) break;
        const bull = scanRow.matchedFilters.includes('EMA_8_13_BULL');
        const bear = scanRow.matchedFilters.includes('EMA_8_13_BEAR');
        const cross2050 = scanRow.matchedFilters.includes('EMA_20_50_CROSS');
        const hit =
          rule.comparison === 'CROSS_UP' || rule.comparison === 'ABOVE'
            ? bull
            : rule.comparison === 'CROSS_DOWN' || rule.comparison === 'BELOW'
            ? bear
            : bull || bear || cross2050;
        if (hit) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} EMA Crossover Detected`,
            message: `${sym} triggered ${
              bull ? 'EMA 8/13 Bullish Cross' : bear ? 'EMA 8/13 Bearish Cross' : 'EMA 20/50 Crossover'
            } at ₹${scanRow.lastPrice.toFixed(2)}.`,
            severity: 'info',
          });
        }
        break;
      }

      case 'SUPPORT_RESISTANCE': {
        if (price === null) break;
        const hit =
          rule.threshold > 0
            ? rule.comparison === 'ABOVE' || rule.comparison === 'CROSS_UP'
              ? price >= rule.threshold
              : price <= rule.threshold
            : Boolean(
                scanRow &&
                  (scanRow.matchedFilters.includes('RESISTANCE_BREAKOUT') ||
                    scanRow.matchedFilters.includes('SUPPORT_BREAKOUT'))
              );
        if (hit) {
          matches.push({
            rule,
            symbol: sym,
            title: `${sym} Key S/R Level Alert`,
            message:
              rule.threshold > 0
                ? `${sym} LTP ₹${price.toFixed(2)} breached key S/R level ₹${rule.threshold.toFixed(2)}.`
                : `${sym} broke structural Support/Resistance at ₹${price.toFixed(2)}.`,
            severity: 'warning',
          });
        }
        break;
      }

      case 'STRATEGY_SIGNAL': {
        const minScore = rule.threshold > 0 ? rule.threshold : 70;
        const qualifying = ctx.signals.find(
          (s) =>
            s.status === 'CONFIRMED' &&
            s.qualityScore >= minScore &&
            (sym === '*' || s.symbol === sym)
        );
        if (qualifying) {
          matches.push({
            rule,
            symbol: qualifying.symbol,
            title: `Confirmed Signal: ${qualifying.symbol} (${qualifying.direction})`,
            message: `${qualifying.strategyName} (${qualifying.signalTimeframe}) · Score ${qualifying.qualityScore}/100 · Entry ₹${qualifying.entryPrice.toFixed(
              2
            )} · SL ₹${qualifying.stopLoss.toFixed(2)} · T1 ₹${qualifying.target1.toFixed(2)}.`,
            severity: 'warning',
          });
        }
        break;
      }

      case 'POSITION_SL_TP': {
        const openPos = ctx.positions.filter(
          (p) => (p.status === 'OPEN' || p.status === 'PARTIAL_EXIT') && (sym === '*' || p.symbol === sym)
        );
        for (const pos of openPos) {
          const ltp = ctx.quotes[pos.symbol]?.lastPrice ?? pos.lastPrice;
          const isLong = pos.direction === 'LONG';
          const nearSl = isLong ? ltp <= pos.stopLoss * 1.003 : ltp >= pos.stopLoss * 0.997;
          const hitT1 = isLong ? ltp >= pos.target1 : ltp <= pos.target1;
          if (nearSl || hitT1) {
            matches.push({
              rule,
              symbol: pos.symbol,
              title: `Position ${nearSl ? 'Stop-Loss Warning' : 'Target Reached'}: ${pos.symbol}`,
              message: `${pos.direction} ${pos.openQuantity} ${pos.symbol} @ ₹${pos.averageEntry.toFixed(
                2
              )} · LTP ₹${ltp.toFixed(2)} (${nearSl ? `SL ₹${pos.stopLoss.toFixed(2)}` : `T1 ₹${pos.target1.toFixed(2)}`}).`,
              severity: nearSl ? 'critical' : 'info',
            });
            break;
          }
        }
        break;
      }
    }
  }

  return matches;
}
