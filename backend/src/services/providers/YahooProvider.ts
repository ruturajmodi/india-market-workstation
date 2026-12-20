import { serverConfig } from '../../config/env';
import { resolveInstrument } from '../../config/instruments';
import {
  DataFreshness,
  IBackendMarketProvider,
  NormalizedCandle,
  NormalizedQuote,
  ProviderHealthStatus,
} from './ProviderInterface';

interface YahooChartResult {
  meta?: {
    regularMarketPrice?: number;
    chartPreviousClose?: number;
    previousClose?: number;
    regularMarketDayHigh?: number;
    regularMarketDayLow?: number;
    regularMarketOpen?: number;
    regularMarketVolume?: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
    regularMarketTime?: number;
    exchangeDataDelayedBy?: number;
  };
  timestamp?: number[];
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      close?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
  };
}

function mapTimeframeToYahoo(timeframe: string): { interval: string; range: string; resampleHours?: number } {
  switch (timeframe) {
    case '1m':
      return { interval: '1m', range: '1d' };
    case '3m':
      return { interval: '1m', range: '5d', resampleHours: -3 }; // negative sentinel = 3m resample
    case '5m':
      return { interval: '5m', range: '5d' };
    case '15m':
      return { interval: '15m', range: '1mo' };
    case '30m':
      return { interval: '30m', range: '1mo' };
    case '1h':
      return { interval: '60m', range: '3mo' };
    case '4h':
      return { interval: '60m', range: '6mo', resampleHours: 4 };
    case '1W':
      return { interval: '1wk', range: '5y' };
    case '1M':
      return { interval: '1mo', range: '10y' };
    case '1D':
    default:
      return { interval: '1d', range: '1y' };
  }
}

function resampleCandles(candles: NormalizedCandle[], bucketSeconds: number): NormalizedCandle[] {
  const buckets = new Map<number, NormalizedCandle>();
  for (const c of candles) {
    const bucketKey = Math.floor(c.time / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(bucketKey);
    if (!existing) {
      buckets.set(bucketKey, { ...c, time: bucketKey });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

/**
 * Supplementary Yahoo Finance v8 chart adapter.
 * Always tags responses as DELAYED (never LIVE) and requires ENABLE_YAHOO_FALLBACK=true.
 */
export class YahooProvider implements IBackendMarketProvider {
  public readonly id = 'yahoo';
  public readonly name = 'Yahoo Finance (Supplementary Delayed)';
  private lastSuccessfulUpdate: string | null = null;
  private lastError: string | null = null;

  public isConfigured(): boolean {
    return serverConfig.enableYahooFallback;
  }

  public getHealth(): ProviderHealthStatus {
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      configured,
      status: configured ? (this.lastError ? 'DEGRADED' : 'CONNECTED') : 'UNCONFIGURED',
      freshnessCapability: 'DELAYED',
      lastSuccessfulUpdate: this.lastSuccessfulUpdate,
      lastError: configured ? this.lastError : 'Disabled by default (set ENABLE_YAHOO_FALLBACK=true in backend .env)',
      notes: 'Unofficial supplementary delayed source (~15 min delay on NSE). Never labeled as LIVE.',
    };
  }

  private async fetchChart(yahooSymbol: string, interval: string, range: string): Promise<YahooChartResult> {
    const queryPath = `/v8/finance/chart/${encodeURIComponent(
      yahooSymbol
    )}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json',
    };

    let response = await fetch(`https://query1.finance.yahoo.com${queryPath}`, { headers });
    if (!response.ok && (response.status === 429 || response.status >= 500)) {
      response = await fetch(`https://query2.finance.yahoo.com${queryPath}`, { headers });
    }

    if (!response.ok) {
      const msg = `Yahoo Finance chart HTTP ${response.status} for ${yahooSymbol}`;
      this.lastError = msg;
      throw new Error(msg);
    }

    const body = (await response.json()) as {
      chart?: { result?: YahooChartResult[]; error?: { description?: string } };
    };

    if (body.chart?.error) {
      const msg = body.chart.error.description || `Yahoo error for ${yahooSymbol}`;
      this.lastError = msg;
      throw new Error(msg);
    }

    const first = body.chart?.result?.[0];
    if (!first) {
      throw new Error(`Yahoo returned empty chart payload for ${yahooSymbol}`);
    }
    return first;
  }

  private extractCandles(result: YahooChartResult): NormalizedCandle[] {
    const timestamps = result.timestamp || [];
    const q = result.indicators?.quote?.[0];
    if (!q) return [];

    const dedupByTime = new Map<number, NormalizedCandle>();
    for (let i = 0; i < timestamps.length; i += 1) {
      const t = timestamps[i];
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      if (!Number.isFinite(t) || o == null || h == null || l == null || c == null) continue;
      dedupByTime.set(t, {
        time: t,
        open: Number(o.toFixed(2)),
        high: Number(h.toFixed(2)),
        low: Number(l.toFixed(2)),
        close: Number(c.toFixed(2)),
        volume: Number(q.volume?.[i] ?? 0),
      });
    }
    return Array.from(dedupByTime.values()).sort((a, b) => a.time - b.time);
  }

  public async getQuote(symbol: string): Promise<NormalizedQuote> {
    if (!this.isConfigured()) {
      throw new Error(`Yahoo Finance fallback is disabled. Set ENABLE_YAHOO_FALLBACK=true in backend/.env.`);
    }

    const inst = resolveInstrument(symbol);
    if (!inst.yahooSymbol) {
      throw new Error(`No Yahoo Finance symbol mapping available for ${inst.symbol}.`);
    }

    const chart = await this.fetchChart(inst.yahooSymbol, '5m', '1d');
    const meta = chart.meta || {};
    const candles = this.extractCandles(chart);
    const lastCandle = candles[candles.length - 1];

    const lastPrice = Number((meta.regularMarketPrice ?? lastCandle?.close ?? 0).toFixed(2));
    const previousClose = Number((meta.chartPreviousClose ?? meta.previousClose ?? lastPrice).toFixed(2));
    const change = Number((lastPrice - previousClose).toFixed(2));
    const changePercent = previousClose > 0 ? Number(((change / previousClose) * 100).toFixed(2)) : 0;
    const delaySeconds = Math.max(60, Number(meta.exchangeDataDelayedBy ?? 15) * 60);

    const sparkline = candles.slice(-30).map((c) => c.close);
    const timestamp = meta.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString();

    this.lastSuccessfulUpdate = new Date().toISOString();
    this.lastError = null;

    return {
      symbol: inst.symbol,
      exchange: inst.exchange,
      lastPrice,
      change,
      changePercent,
      open: Number((meta.regularMarketOpen ?? candles[0]?.open ?? lastPrice).toFixed(2)),
      high: Number((meta.regularMarketDayHigh ?? lastCandle?.high ?? lastPrice).toFixed(2)),
      low: Number((meta.regularMarketDayLow ?? lastCandle?.low ?? lastPrice).toFixed(2)),
      previousClose,
      volume: Number(meta.regularMarketVolume ?? 0),
      yearHigh: meta.fiftyTwoWeekHigh ? Number(meta.fiftyTwoWeekHigh.toFixed(2)) : undefined,
      yearLow: meta.fiftyTwoWeekLow ? Number(meta.fiftyTwoWeekLow.toFixed(2)) : undefined,
      sparkline,
      timestamp,
      provider: this.id,
      freshness: 'DELAYED',
      delaySeconds,
    };
  }

  public async getBatchQuotes(symbols: string[]): Promise<Record<string, NormalizedQuote | null>> {
    if (!this.isConfigured()) {
      throw new Error('Yahoo Finance fallback is disabled. Set ENABLE_YAHOO_FALLBACK=true in backend/.env.');
    }

    const result: Record<string, NormalizedQuote | null> = {};
    const tasks = symbols.map(async (raw) => {
      const inst = resolveInstrument(raw);
      try {
        result[inst.symbol] = await this.getQuote(inst.symbol);
      } catch {
        result[inst.symbol] = null;
      }
    });
    await Promise.all(tasks);
    return result;
  }

  public async getCandles(
    symbol: string,
    timeframe: string
  ): Promise<{ candles: NormalizedCandle[]; freshness: DataFreshness; provider: string; timestamp: string }> {
    if (!this.isConfigured()) {
      throw new Error('Yahoo Finance fallback is disabled. Set ENABLE_YAHOO_FALLBACK=true in backend/.env.');
    }

    const inst = resolveInstrument(symbol);
    if (!inst.yahooSymbol) {
      throw new Error(`No Yahoo Finance symbol mapping available for ${inst.symbol}.`);
    }

    const mapped = mapTimeframeToYahoo(timeframe);
    const chart = await this.fetchChart(inst.yahooSymbol, mapped.interval, mapped.range);
    let candles = this.extractCandles(chart);

    if (mapped.resampleHours === 4) {
      candles = resampleCandles(candles, 4 * 3600);
    } else if (mapped.resampleHours === -3) {
      candles = resampleCandles(candles, 3 * 60);
    }

    this.lastSuccessfulUpdate = new Date().toISOString();
    this.lastError = null;

    return {
      candles,
      freshness: 'DELAYED',
      provider: this.id,
      timestamp: this.lastSuccessfulUpdate,
    };
  }
}
