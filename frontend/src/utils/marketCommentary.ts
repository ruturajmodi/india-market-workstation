import {
  CommentaryItem,
  FiiDiiDataset,
  MarketOverviewData,
  MarketSessionInfo,
  NormalizedCandle,
  NormalizedQuote,
} from '../types/market';
import { calculateEMA, calculateRSI, calculateSupertrend, calculateVWAP } from './indicators';

interface CommentaryInput {
  chartSymbol: string;
  candles: NormalizedCandle[];
  quotes: Record<string, NormalizedQuote | null>;
  overview: MarketOverviewData | null;
  fiiDii: FiiDiiDataset | null;
  sessionInfo: MarketSessionInfo;
}

/**
 * Deterministic rule-based market commentary engine.
 * Generates observations strictly from currently loaded numeric data.
 * Never fabricates claims and never acts as a trading signal.
 */
export function generateRuleBasedCommentary(input: CommentaryInput): CommentaryItem[] {
  const items: CommentaryItem[] = [];
  const { chartSymbol, candles, quotes, overview, fiiDii, sessionInfo } = input;

  // 1. Price vs Session VWAP & EMA 8/13/20 Alignment (from active chart candles)
  if (candles.length >= 20) {
    const last = candles[candles.length - 1];
    const vwapRes = calculateVWAP(candles);
    const lastVwap = vwapRes.points[vwapRes.points.length - 1];

    if (lastVwap) {
      const diffPct = ((last.close - lastVwap.value) / lastVwap.value) * 100;
      const above = last.close >= lastVwap.value;
      items.push({
        id: 'vwap-position',
        category: 'TREND',
        bias: Math.abs(diffPct) < 0.08 ? 'NEUTRAL' : above ? 'BULLISH' : 'BEARISH',
        headline: `${chartSymbol} is trading ${above ? 'above' : 'below'} session VWAP.`,
        evidence: `Close ${last.close.toLocaleString('en-IN')} vs VWAP ${lastVwap.value.toLocaleString('en-IN')} (${
          diffPct >= 0 ? '+' : ''
        }${diffPct.toFixed(2)}%)${vwapRes.volumeWeighted ? '' : ' [typical-price weighted]'}.`,
      });
    }

    const ema8 = calculateEMA(candles, 8);
    const ema13 = calculateEMA(candles, 13);
    const ema20 = calculateEMA(candles, 20);
    const st = calculateSupertrend(candles, 10, 3);
    const rsi = calculateRSI(candles, 14);

    const lastE8 = ema8[ema8.length - 1]?.value;
    const lastE13 = ema13[ema13.length - 1]?.value;
    const lastE20 = ema20[ema20.length - 1]?.value;
    const lastSt = st[st.length - 1];

    if (lastE8 !== undefined && lastE13 !== undefined && lastE20 !== undefined) {
      if (lastE8 > lastE13 && lastE13 > lastE20) {
        items.push({
          id: 'ema-structure',
          category: 'MOMENTUM',
          bias: 'BULLISH',
          headline: `Short-term EMA alignment is constructive on ${chartSymbol}.`,
          evidence: `EMA 8 (${lastE8}) > EMA 13 (${lastE13}) > EMA 20 (${lastE20})${
            lastSt ? ` · Supertrend ${lastSt.direction === 1 ? 'Bullish' : 'Bearish'} (${lastSt.value})` : ''
          }.`,
        });
      } else if (lastE8 < lastE13 && lastE13 < lastE20) {
        items.push({
          id: 'ema-structure',
          category: 'MOMENTUM',
          bias: 'BEARISH',
          headline: `Short-term EMA alignment is weak on ${chartSymbol}.`,
          evidence: `EMA 8 (${lastE8}) < EMA 13 (${lastE13}) < EMA 20 (${lastE20})${
            lastSt ? ` · Supertrend ${lastSt.direction === 1 ? 'Bullish' : 'Bearish'} (${lastSt.value})` : ''
          }.`,
        });
      } else {
        items.push({
          id: 'ema-structure',
          category: 'MOMENTUM',
          bias: 'NEUTRAL',
          headline: `Short-term EMAs on ${chartSymbol} are mixed / consolidating.`,
          evidence: `EMA 8 (${lastE8}), EMA 13 (${lastE13}), EMA 20 (${lastE20}) show no clean stacked trend.`,
        });
      }
    }

    const lastRsi = rsi[rsi.length - 1]?.value;
    if (lastRsi !== undefined) {
      if (lastRsi >= 68) {
        items.push({
          id: 'rsi-state',
          category: 'MOMENTUM',
          bias: 'CAUTION',
          headline: `RSI(14) on ${chartSymbol} is elevated (${lastRsi.toFixed(1)}).`,
          evidence: 'Momentum is stretched near overbought territory; watch for pullback or consolidation.',
        });
      } else if (lastRsi <= 32) {
        items.push({
          id: 'rsi-state',
          category: 'MOMENTUM',
          bias: 'CAUTION',
          headline: `RSI(14) on ${chartSymbol} is compressed (${lastRsi.toFixed(1)}).`,
          evidence: 'Selling momentum is stretched near oversold readings; watch for mean-reversion volatility.',
        });
      }
    }
  }

  // 2. Banking vs Broad Market Relative Performance
  const nifty = quotes['NIFTY 50'];
  const bankNifty = quotes['BANK NIFTY'];
  if (nifty && bankNifty) {
    const spread = Number((bankNifty.changePercent - nifty.changePercent).toFixed(2));
    if (Math.abs(spread) >= 0.25) {
      const bankLeading = spread > 0;
      items.push({
        id: 'bank-relative',
        category: 'SECTOR',
        bias: bankLeading ? 'BULLISH' : 'BEARISH',
        headline: bankLeading
          ? 'Banking stocks are outperforming the broader NIFTY 50.'
          : 'Banking stocks are lagging the broader NIFTY 50.',
        evidence: `BANK NIFTY (${bankNifty.changePercent >= 0 ? '+' : ''}${bankNifty.changePercent}%) vs NIFTY 50 (${
          nifty.changePercent >= 0 ? '+' : ''
        }${nifty.changePercent}%) — spread ${spread >= 0 ? '+' : ''}${spread}%.`,
      });
    }
  }

  // 3. India VIX Volatility Check
  const vix = quotes['INDIA VIX'];
  if (vix) {
    const rising = vix.changePercent >= 3;
    const cooling = vix.changePercent <= -3;
    items.push({
      id: 'vix-volatility',
      category: 'VOLATILITY',
      bias: rising ? 'CAUTION' : cooling ? 'BULLISH' : 'NEUTRAL',
      headline: rising
        ? 'Volatility is expanding (India VIX moving higher).'
        : cooling
        ? 'Implied volatility is cooling (India VIX easing).'
        : 'India VIX is relatively steady.',
      evidence: `INDIA VIX at ${vix.lastPrice.toFixed(2)} (${vix.changePercent >= 0 ? '+' : ''}${vix.changePercent}%).`,
    });
  }

  // 4. Market Breadth & Leading Sector
  if (overview && overview.available) {
    const { advances, declines, adRatio } = overview.breadth;
    const positiveBreadth = advances > declines;
    const balanced = advances === declines;
    items.push({
      id: 'market-breadth',
      category: 'BREADTH',
      bias: balanced ? 'NEUTRAL' : positiveBreadth ? 'BULLISH' : 'BEARISH',
      headline: balanced
        ? 'Market breadth is evenly balanced.'
        : positiveBreadth
        ? 'Market breadth is positive.'
        : 'Market breadth is negative with broader selling pressure.',
      evidence: `Advance/Decline ratio ${adRatio.toFixed(2)} (${advances} advancing vs ${declines} declining across ${overview.breadth.sampleUniverse}).`,
    });

    if (overview.sectors.length >= 2) {
      const top = overview.sectors[0];
      const bottom = overview.sectors[overview.sectors.length - 1];
      items.push({
        id: 'sector-rotation',
        category: 'SECTOR',
        bias: top.changePercent > 0 && bottom.changePercent > -0.5 ? 'BULLISH' : 'NEUTRAL',
        headline: `${top.symbol} leads sectoral participation while ${bottom.symbol} trails.`,
        evidence: `Leader: ${top.symbol} (${top.changePercent >= 0 ? '+' : ''}${top.changePercent}%) · Laggard: ${
          bottom.symbol
        } (${bottom.changePercent >= 0 ? '+' : ''}${bottom.changePercent}%).`,
      });
    }
  }

  // 5. Institutional Flows (FII/DII)
  if (fiiDii && fiiDii.available && fiiDii.entries.length > 0) {
    const latest = fiiDii.entries[0];
    const combined = Number((latest.fiiNetCr + latest.diiNetCr).toFixed(2));
    items.push({
      id: 'institutional-flows',
      category: 'FLOWS',
      bias: combined > 500 ? 'BULLISH' : combined < -500 ? 'BEARISH' : 'NEUTRAL',
      headline:
        combined >= 0
          ? 'Combined institutional cash flow is net positive.'
          : 'Combined institutional cash flow is net negative.',
      evidence: `Latest (${latest.date}, ${latest.source}): FII ${latest.fiiNetCr >= 0 ? '+' : ''}₹${latest.fiiNetCr.toLocaleString(
        'en-IN'
      )} Cr · DII ${latest.diiNetCr >= 0 ? '+' : ''}₹${latest.diiNetCr.toLocaleString('en-IN')} Cr.`,
    });
  }

  if (items.length === 0) {
    items.push({
      id: 'no-data-commentary',
      category: 'TREND',
      bias: 'NEUTRAL',
      headline: 'Awaiting live, delayed, or DEMO market data to compute observations.',
      evidence: `Current IST session: ${sessionInfo.label} (${sessionInfo.istDateFormatted} ${sessionInfo.istTimeFormatted}). Connect Upstox/Yahoo in the backend or enable DEMO Preview to inspect rule-based commentary.`,
    });
  }

  return items;
}
