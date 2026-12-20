import { serverConfig } from '../../config/env';
import { resolveInstrument } from '../../config/instruments';
import {
  DataFreshness,
  IBackendMarketProvider,
  NormalizedCandle,
  NormalizedQuote,
  ProviderHealthStatus,
} from './ProviderInterface';

interface UpstoxV3QuoteItem {
  instrument_token?: string;
  symbol?: string;
  last_price?: number;
  net_change?: number;
  volume?: number;
  prev_close_price?: number;
  year_high?: number;
  year_low?: number;
  timestamp?: string;
  ohlc?: {
    open?: number;
    high?: number;
    low?: number;
    close?: number;
  };
}

function formatDateYmdIst(date: Date): string {
  const ist = new Date(date.getTime() + 19800 * 1000);
  return ist.toISOString().slice(0, 10);
}

function mapTimeframeToUpstoxV3(timeframe: string): {
  unit: 'minutes' | 'hours' | 'days' | 'weeks' | 'months';
  interval: number;
  lookbackDays: number;
  useIntradayMerge: boolean;
} {
  switch (timeframe) {
    case '1m':
      return { unit: 'minutes', interval: 1, lookbackDays: 3, useIntradayMerge: true };
    case '3m':
      return { unit: 'minutes', interval: 3, lookbackDays: 5, useIntradayMerge: true };
    case '5m':
      return { unit: 'minutes', interval: 5, lookbackDays: 7, useIntradayMerge: true };
    case '15m':
      return { unit: 'minutes', interval: 15, lookbackDays: 14, useIntradayMerge: true };
    case '30m':
      return { unit: 'minutes', interval: 30, lookbackDays: 25, useIntradayMerge: true };
    case '1h':
      return { unit: 'hours', interval: 1, lookbackDays: 60, useIntradayMerge: true };
    case '4h':
      return { unit: 'hours', interval: 4, lookbackDays: 90, useIntradayMerge: true };
    case '1W':
      return { unit: 'weeks', interval: 1, lookbackDays: 1095, useIntradayMerge: false };
    case '1M':
      return { unit: 'months', interval: 1, lookbackDays: 3650, useIntradayMerge: false };
    case '1D':
    default:
      return { unit: 'days', interval: 1, lookbackDays: 365, useIntradayMerge: false };
  }
}

/**
 * Official Upstox API v3 market data provider.
 * Uses server-side UPSTOX_ACCESS_TOKEN exclusively and never fabricates quotes.
 */
export class UpstoxProvider implements IBackendMarketProvider {
  public readonly id = 'upstox';
  public readonly name = 'Upstox Official API v3';
  private lastSuccessfulUpdate: string | null = null;
  private lastError: string | null = null;

  public isConfigured(): boolean {
    return Boolean(serverConfig.upstox.accessToken && serverConfig.upstox.apiKey);
  }

  public getHealth(): ProviderHealthStatus {
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      configured,
      status: configured ? (this.lastError ? 'DEGRADED' : 'CONNECTED') : 'UNCONFIGURED',
      freshnessCapability: 'LIVE',
      lastSuccessfulUpdate: this.lastSuccessfulUpdate,
      lastError: configured ? this.lastError : 'Missing UPSTOX_API_KEY or UPSTOX_ACCESS_TOKEN in backend .env',
      notes: 'Official broker API (v3 market-quote & historical-candle). Credentials remain server-side.',
    };
  }

  private getHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${serverConfig.upstox.accessToken}`,
    };
  }

  private normalizeQuoteItem(
    symbol: string,
    exchange: NormalizedQuote['exchange'],
    item: UpstoxV3QuoteItem
  ): NormalizedQuote {
    const lastPrice = Number(item.last_price ?? item.ohlc?.close ?? 0);
    const previousClose = Number(item.prev_close_price ?? item.ohlc?.close ?? lastPrice);
    const change =
      typeof item.net_change === 'number'
        ? Number(item.net_change.toFixed(2))
        : Number((lastPrice - previousClose).toFixed(2));
    const changePercent =
      previousClose > 0 ? Number(((change / previousClose) * 100).toFixed(2)) : 0;

    return {
      symbol,
      exchange,
      lastPrice: Number(lastPrice.toFixed(2)),
      change,
      changePercent,
      open: Number((item.ohlc?.open ?? lastPrice).toFixed(2)),
      high: Number((item.ohlc?.high ?? lastPrice).toFixed(2)),
      low: Number((item.ohlc?.low ?? lastPrice).toFixed(2)),
      previousClose: Number(previousClose.toFixed(2)),
      volume: Number(item.volume ?? 0),
      yearHigh: item.year_high ? Number(item.year_high) : undefined,
      yearLow: item.year_low ? Number(item.year_low) : undefined,
      timestamp: item.timestamp || new Date().toISOString(),
      provider: this.id,
      freshness: 'LIVE',
      delaySeconds: 0,
    };
  }

  public async getBatchQuotes(symbols: string[]): Promise<Record<string, NormalizedQuote | null>> {
    if (!this.isConfigured()) {
      this.lastError = 'Upstox credentials not configured in backend environment.';
      throw new Error('Upstox provider is not configured. Add UPSTOX_API_KEY and UPSTOX_ACCESS_TOKEN to backend/.env.');
    }

    const result: Record<string, NormalizedQuote | null> = {};
    const keyToSymbol: Map<string, { symbol: string; exchange: NormalizedQuote['exchange'] }> = new Map();
    const keys: string[] = [];

    for (const rawSym of symbols) {
      const inst = resolveInstrument(rawSym);
      result[inst.symbol] = null;
      if (inst.upstoxKey) {
        keys.push(inst.upstoxKey);
        const colonKey = inst.upstoxKey.replace('|', ':');
        keyToSymbol.set(colonKey, { symbol: inst.symbol, exchange: inst.exchange });
      }
    }

    if (keys.length === 0) {
      return result;
    }

    const url = `https://api.upstox.com/v3/market-quote/quotes?instrument_key=${encodeURIComponent(keys.join(','))}`;
    const response = await fetch(url, { headers: this.getHeaders() });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      this.lastError = `Upstox quote HTTP ${response.status}: ${errText.slice(0, 140)}`;
      throw new Error(this.lastError);
    }

    const body = (await response.json()) as { status?: string; data?: Record<string, UpstoxV3QuoteItem> };
    const dataMap = body.data || {};

    // Upstox v3 keys dataMap by trading symbol (e.g. "NSE_EQ:RELIANCE") while storing canonical
    // "NSE_EQ|INE002A01018" inside item.instrument_token. Index by BOTH for 100% reliable matching.
    const byToken = new Map<string, UpstoxV3QuoteItem>();
    for (const [mapKey, val] of Object.entries(dataMap)) {
      if (!val) continue;
      byToken.set(mapKey, val);
      byToken.set(mapKey.replace(':', '|'), val);
      if (val.instrument_token) {
        byToken.set(val.instrument_token, val);
        byToken.set(val.instrument_token.replace('|', ':'), val);
      }
    }

    for (const [colonKey, meta] of keyToSymbol.entries()) {
      const pipeKey = colonKey.replace(':', '|');
      const symColonKey = `${meta.exchange}_EQ:${meta.symbol}`;
      const item = byToken.get(pipeKey) || byToken.get(colonKey) || byToken.get(symColonKey);
      if (item && typeof item.last_price === 'number') {
        result[meta.symbol] = this.normalizeQuoteItem(meta.symbol, meta.exchange, item);
      }
    }

    this.lastSuccessfulUpdate = new Date().toISOString();
    this.lastError = null;
    return result;
  }

  public async getQuote(symbol: string): Promise<NormalizedQuote> {
    const inst = resolveInstrument(symbol);
    if (!inst.upstoxKey) {
      throw new Error(`No Upstox instrument key mapped for ${inst.symbol}.`);
    }
    const batch = await this.getBatchQuotes([inst.symbol]);
    const quote = batch[inst.symbol];
    if (!quote) {
      throw new Error(`Upstox returned no active market quote for ${inst.symbol}.`);
    }
    return quote;
  }

  private parseUpstoxCandles(raw: unknown): NormalizedCandle[] {
    if (!Array.isArray(raw)) return [];
    const parsed: NormalizedCandle[] = [];
    for (const row of raw) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const timeMs = Date.parse(String(row[0]));
      if (Number.isNaN(timeMs)) continue;
      parsed.push({
        time: Math.floor(timeMs / 1000),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5] ?? 0),
      });
    }
    return parsed;
  }

  public async getCandles(
    symbol: string,
    timeframe: string
  ): Promise<{ candles: NormalizedCandle[]; freshness: DataFreshness; provider: string; timestamp: string }> {
    if (!this.isConfigured()) {
      this.lastError = 'Upstox credentials not configured in backend environment.';
      throw new Error(`Upstox provider is not configured. Cannot fetch candles for ${symbol}.`);
    }

    const inst = resolveInstrument(symbol);
    if (!inst.upstoxKey) {
      throw new Error(`No Upstox instrument key mapped for ${inst.symbol}.`);
    }

    const tf = mapTimeframeToUpstoxV3(timeframe);
    const toDate = new Date();
    const fromDate = new Date(Date.now() - tf.lookbackDays * 86400 * 1000);
    const encodedKey = encodeURIComponent(inst.upstoxKey);

    const histUrl = `https://api.upstox.com/v3/historical-candle/${encodedKey}/${tf.unit}/${tf.interval}/${formatDateYmdIst(
      toDate
    )}/${formatDateYmdIst(fromDate)}`;

    const histResp = await fetch(histUrl, { headers: this.getHeaders() });
    if (!histResp.ok) {
      const errText = await histResp.text().catch(() => '');
      this.lastError = `Upstox historical HTTP ${histResp.status}: ${errText.slice(0, 140)}`;
      throw new Error(this.lastError);
    }

    const histJson = (await histResp.json()) as { data?: { candles?: unknown[] } };
    const mergedMap = new Map<number, NormalizedCandle>();

    for (const c of this.parseUpstoxCandles(histJson.data?.candles)) {
      mergedMap.set(c.time, c);
    }

    // Merge current-day intraday candles when requesting intraday timeframes
    if (tf.useIntradayMerge) {
      const intraUrl = `https://api.upstox.com/v3/historical-candle/intraday/${encodedKey}/${tf.unit}/${tf.interval}`;
      const intraResp = await fetch(intraUrl, { headers: this.getHeaders() }).catch(() => null);
      if (intraResp && intraResp.ok) {
        const intraJson = (await intraResp.json()) as { data?: { candles?: unknown[] } };
        for (const c of this.parseUpstoxCandles(intraJson.data?.candles)) {
          mergedMap.set(c.time, c);
        }
      }
    }

    const candles = Array.from(mergedMap.values()).sort((a, b) => a.time - b.time);
    this.lastSuccessfulUpdate = new Date().toISOString();
    this.lastError = null;

    return {
      candles,
      freshness: 'LIVE',
      provider: this.id,
      timestamp: this.lastSuccessfulUpdate,
    };
  }
}
