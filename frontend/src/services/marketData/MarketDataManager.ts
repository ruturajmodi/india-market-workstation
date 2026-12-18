import { APP_CONFIG } from '../../config/appConfig';
import {
  CandlesResponse,
  FiiDiiDataset,
  HeatmapSnapshot,
  MarketOverviewData,
  NormalizedQuote,
  ProviderHealth,
  ScannerDatasetResponse,
  Timeframe,
} from '../../types/market';
import { errorService } from '../errorService';
import { OptionChainSnapshot } from '../../types/options';
import { BackendProxyAdapter } from './BackendProxyAdapter';

interface MemoryCacheEntry<T> {
  value: T;
  expiresAt: number;
}

class MarketDataManager {
  private adapter: BackendProxyAdapter;
  private activeProvider: 'upstox' | 'yahoo' = 'upstox';
  private cache: Map<string, MemoryCacheEntry<unknown>> = new Map();
  private requestTimestamps: number[] = [];
  private readonly maxRequestsPerMinute = 90;

  constructor() {
    this.adapter = new BackendProxyAdapter(APP_CONFIG.defaultApiBaseUrl);
  }

  public configure(options: { apiBaseUrl?: string; activeProvider?: 'upstox' | 'yahoo' }): void {
    if (options.apiBaseUrl !== undefined) {
      this.adapter.setBaseUrl(options.apiBaseUrl || APP_CONFIG.defaultApiBaseUrl);
      this.cache.clear();
    }
    if (options.activeProvider) {
      this.activeProvider = options.activeProvider;
      this.cache.clear();
    }
  }

  public getActiveProvider(): 'upstox' | 'yahoo' {
    return this.activeProvider;
  }

  public getApiBaseUrl(): string {
    return this.adapter.getBaseUrl();
  }

  public clearCache(): void {
    this.cache.clear();
  }

  private enforceClientRateLimit(): void {
    const now = Date.now();
    this.requestTimestamps = this.requestTimestamps.filter((ts) => now - ts < 60000);
    if (this.requestTimestamps.length >= this.maxRequestsPerMinute) {
      throw new Error('Client request rate limit reached. Pausing market requests briefly.');
    }
    this.requestTimestamps.push(now);
  }

  private async executeWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Device is offline. Live and delayed market feeds are unavailable.');
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= APP_CONFIG.maxRetryAttempts; attempt += 1) {
      try {
        this.enforceClientRateLimit();
        return await fn();
      } catch (err) {
        lastError = err;
        const message = err instanceof Error ? err.message : '';
        if (message.includes('not configured') || message.includes('disabled')) {
          throw err;
        }
        if (attempt < APP_CONFIG.maxRetryAttempts) {
          await new Promise((resolve) => window.setTimeout(resolve, 350 * (attempt + 1)));
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Market data request failed');
  }

  public async getQuote(symbol: string): Promise<NormalizedQuote> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: cached quotes are withheld to prevent stale prices appearing as current.');
    }

    const key = `quote:${this.activeProvider}:${symbol}`;
    const hit = this.cache.get(key) as MemoryCacheEntry<NormalizedQuote> | undefined;
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.value, freshness: 'CACHED' };
    }

    try {
      const quote = await this.executeWithRetry(() => this.adapter.getQuote(symbol, this.activeProvider));
      this.cache.set(key, { value: quote, expiresAt: Date.now() + APP_CONFIG.clientCacheTtlMs });
      return quote;
    } catch (err) {
      errorService.report('MARKET_DATA', err, `Quote: ${symbol}`);
      throw err;
    }
  }

  public async getBatchQuotes(symbols: string[], bypassCache = false): Promise<Record<string, NormalizedQuote | null>> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: batch quotes unavailable.');
    }

    const key = `batch:${this.activeProvider}:${symbols.join(',')}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<Record<string, NormalizedQuote | null>> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const data = await this.executeWithRetry(() => this.adapter.getBatchQuotes(symbols, this.activeProvider));
    this.cache.set(key, { value: data, expiresAt: Date.now() + APP_CONFIG.clientCacheTtlMs });
    return data;
  }

  public async getHistoricalCandles(
    symbol: string,
    timeframe: Timeframe,
    bypassCache = false
  ): Promise<CandlesResponse> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: historical candles cannot be fetched while disconnected.');
    }

    const key = `candles:${this.activeProvider}:${symbol}:${timeframe}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<CandlesResponse> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return { ...hit.value, freshness: 'CACHED' };
      }
    }

    const res = await this.executeWithRetry(() =>
      this.adapter.getHistoricalCandles(symbol, timeframe, this.activeProvider)
    );
    this.cache.set(key, { value: res, expiresAt: Date.now() + APP_CONFIG.clientCacheTtlMs });
    return res;
  }

  public async getMarketOverview(bypassCache = false): Promise<MarketOverviewData> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: market overview unavailable.');
    }

    const key = `overview:${this.activeProvider}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<MarketOverviewData> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const data = await this.executeWithRetry(() => this.adapter.getMarketOverview(this.activeProvider));
    this.cache.set(key, { value: data, expiresAt: Date.now() + 20000 });
    return data;
  }

  public async getHeatmapSnapshot(bypassCache = false): Promise<HeatmapSnapshot> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: heatmap quotes unavailable.');
    }

    const key = `heatmap:${this.activeProvider}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<HeatmapSnapshot> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const data = await this.executeWithRetry(() => this.adapter.getHeatmapSnapshot(this.activeProvider));
    this.cache.set(key, { value: data, expiresAt: Date.now() + 20000 });
    return data;
  }

  public async getScannerDataset(
    timeframe: Timeframe,
    symbols?: string[],
    bypassCache = false
  ): Promise<ScannerDatasetResponse> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: stock scanner data unavailable.');
    }

    const symKey = symbols && symbols.length > 0 ? symbols.join(',') : 'default';
    const key = `scanner:${this.activeProvider}:${timeframe}:${symKey}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<ScannerDatasetResponse> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const data = await this.executeWithRetry(() =>
      this.adapter.getScannerDataset(timeframe, symbols, this.activeProvider)
    );
    this.cache.set(key, { value: data, expiresAt: Date.now() + 25000 });
    return data;
  }

  public async getOptionChain(
    symbol: string,
    expiryDate?: string,
    bypassCache = false
  ): Promise<OptionChainSnapshot> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: option chain data unavailable.');
    }

    const key = `optchain:${symbol}:${expiryDate || 'nearest'}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<OptionChainSnapshot> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return { ...hit.value, freshness: 'CACHED' };
      }
    }

    const data = await this.executeWithRetry(() => this.adapter.getOptionChain(symbol, expiryDate));
    this.cache.set(key, { value: data, expiresAt: Date.now() + 15000 });
    return data;
  }

  public async getFiiDii(bypassCache = false): Promise<FiiDiiDataset> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: FII/DII feed unavailable.');
    }

    const key = 'fii-dii';
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<FiiDiiDataset> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const data = await this.executeWithRetry(() => this.adapter.getFiiDii());
    this.cache.set(key, { value: data, expiresAt: Date.now() + 120000 });
    return data;
  }

  public async getProviderHealth(): Promise<ProviderHealth[]> {
    return this.adapter.getProviderHealth();
  }
}

export const marketDataManager = new MarketDataManager();
