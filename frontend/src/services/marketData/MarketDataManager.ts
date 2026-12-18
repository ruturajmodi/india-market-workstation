import { APP_CONFIG } from '../../config/appConfig';
import { CandlesResponse, NormalizedQuote, ProviderHealth, Timeframe } from '../../types/market';
import { errorService } from '../errorService';
import { BackendProxyAdapter } from './BackendProxyAdapter';

interface MemoryCacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Coordinates source switching, client-side short-TTL caching, retry backoff,
 * and strict offline protection (never returns cached prices as LIVE when offline).
 */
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
        // Do not retry deterministic configuration errors
        if (message.includes('not configured') || message.includes('disabled') || message.includes('scheduled for Phase')) {
          throw err;
        }
        if (attempt < APP_CONFIG.maxRetryAttempts) {
          await new Promise((resolve) => window.setTimeout(resolve, 400 * (attempt + 1)));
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
      errorService.report('MARKET_DATA', err, `Symbol: ${symbol}`);
      throw err;
    }
  }

  public async getHistoricalCandles(symbol: string, timeframe: Timeframe): Promise<CandlesResponse> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: historical candles cannot be fetched while disconnected.');
    }

    const key = `candles:${this.activeProvider}:${symbol}:${timeframe}`;
    const hit = this.cache.get(key) as MemoryCacheEntry<CandlesResponse> | undefined;
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.value, freshness: 'CACHED' };
    }

    try {
      const res = await this.executeWithRetry(() =>
        this.adapter.getHistoricalCandles(symbol, timeframe, this.activeProvider)
      );
      this.cache.set(key, { value: res, expiresAt: Date.now() + APP_CONFIG.clientCacheTtlMs });
      return res;
    } catch (err) {
      errorService.report('MARKET_DATA', err, `Candles ${symbol} ${timeframe}`);
      throw err;
    }
  }

  public async getProviderHealth(): Promise<ProviderHealth[]> {
    return this.adapter.getProviderHealth();
  }
}

export const marketDataManager = new MarketDataManager();
