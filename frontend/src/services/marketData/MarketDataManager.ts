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
import {
  FnoUnderlyingDirectory,
  OptionChainSnapshot,
  OptionChainSourceMode,
  WorkerHealthStatus,
} from '../../types/options';
import { errorService } from '../errorService';
import { BackendProxyAdapter } from './BackendProxyAdapter';
import { WorkerOptionChainAdapter } from './WorkerOptionChainAdapter';

interface MemoryCacheEntry<T> {
  value: T;
  expiresAt: number;
}

class MarketDataManager {
  private adapter: BackendProxyAdapter;
  private workerAdapter: WorkerOptionChainAdapter;
  private activeProvider: 'upstox' | 'yahoo' = 'upstox';
  private optionChainSource: OptionChainSourceMode = 'auto';
  private cache: Map<string, MemoryCacheEntry<unknown>> = new Map();
  private requestTimestamps: number[] = [];
  private readonly maxRequestsPerMinute = 300;

  constructor() {
    this.adapter = new BackendProxyAdapter(APP_CONFIG.defaultApiBaseUrl);
    this.workerAdapter = new WorkerOptionChainAdapter();
  }

  public configure(options: {
    apiBaseUrl?: string;
    activeProvider?: 'upstox' | 'yahoo';
    workerBaseUrl?: string;
    optionChainSource?: OptionChainSourceMode;
  }): void {
    if (options.apiBaseUrl !== undefined) {
      this.adapter.setBaseUrl(options.apiBaseUrl);
      this.cache.clear();
    }
    if (options.activeProvider) {
      this.activeProvider = options.activeProvider;
      this.cache.clear();
    }
    if (options.workerBaseUrl !== undefined) {
      this.workerAdapter.setWorkerUrl(options.workerBaseUrl);
      this.cache.clear();
    }
    if (options.optionChainSource) {
      this.optionChainSource = options.optionChainSource;
      this.cache.clear();
    }
  }

  public getActiveProvider(): 'upstox' | 'yahoo' {
    return this.activeProvider;
  }

  public getApiBaseUrl(): string {
    return this.adapter.getBaseUrl();
  }

  public getWorkerBaseUrl(): string {
    return this.workerAdapter.getWorkerUrl();
  }

  public getOptionChainSource(): OptionChainSourceMode {
    return this.optionChainSource;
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
        if (
          message.includes('not configured') ||
          message.includes('disabled') ||
          message.includes('UPSTOX_ACCESS_TOKEN') ||
          message.includes('not found') ||
          message.includes('Not available on Yahoo') ||
          message.includes('No Backend API') ||
          message.includes('not F&O')
        ) {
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

  public async getBatchQuotes(
    symbols: string[],
    bypassCache = false,
    liveStream = false
  ): Promise<Record<string, NormalizedQuote | null>> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: batch quotes unavailable.');
    }

    const key = `batch:${this.activeProvider}:${symbols.join(',')}`;
    if (!bypassCache && !liveStream) {
      const hit = this.cache.get(key) as MemoryCacheEntry<Record<string, NormalizedQuote | null>> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return hit.value;
      }
    }

    const data = liveStream
      ? await this.adapter.getBatchQuotes(symbols, this.activeProvider, true)
      : await this.executeWithRetry(() => this.adapter.getBatchQuotes(symbols, this.activeProvider, false));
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

  public async checkWorkerHealth(overrideUrl?: string): Promise<WorkerHealthStatus> {
    if (overrideUrl !== undefined) {
      const temp = new WorkerOptionChainAdapter();
      temp.setWorkerUrl(overrideUrl);
      return temp.checkHealth();
    }
    return this.workerAdapter.checkHealth();
  }

  /**
   * Fetches the full dynamic list of ALL active NSE/BSE F&O stocks & indices
   * from Cloudflare Worker or Node.js Backend API based on `optionChainSource`.
   */
  public async getFnoUnderlyings(forceRefresh = false): Promise<FnoUnderlyingDirectory> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active.');
    }

    const mode = this.optionChainSource;
    const workerReady = this.workerAdapter.isConfigured();

    if (mode === 'worker') {
      return this.executeWithRetry(() => this.workerAdapter.getFnoUnderlyings(forceRefresh));
    }
    if (mode === 'backend') {
      return this.executeWithRetry(() => this.adapter.getFnoUnderlyings(forceRefresh));
    }

    // Auto mode: prefer configured Cloudflare Worker first; only fall back to Backend API if distinct & set
    const distinctBackendReady =
      Boolean(this.adapter.getBaseUrl()) && this.adapter.getBaseUrl() !== this.workerAdapter.getWorkerUrl();
    if (workerReady) {
      try {
        return await this.executeWithRetry(() => this.workerAdapter.getFnoUnderlyings(forceRefresh));
      } catch (workerErr) {
        if (!distinctBackendReady) throw workerErr;
      }
    }
    return this.executeWithRetry(() => this.adapter.getFnoUnderlyings(forceRefresh));
  }

  /**
   * Fetches Option Chain for ANY NSE/BSE F&O stock or index via Cloudflare Worker or Backend API.
   */
  public async getOptionChain(
    symbol: string,
    expiryDate?: string,
    bypassCache = false
  ): Promise<OptionChainSnapshot> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Offline mode active: option chain data unavailable.');
    }

    const mode = this.optionChainSource;
    const key = `optchain:${mode}:${this.workerAdapter.getWorkerUrl()}:${symbol}:${expiryDate || 'nearest'}`;
    if (!bypassCache) {
      const hit = this.cache.get(key) as MemoryCacheEntry<OptionChainSnapshot> | undefined;
      if (hit && hit.expiresAt > Date.now()) {
        return { ...hit.value, freshness: 'CACHED' };
      }
    }

    const workerReady = this.workerAdapter.isConfigured();
    let data: OptionChainSnapshot;

    if (mode === 'worker') {
      data = await this.executeWithRetry(() => this.workerAdapter.getOptionChain(symbol, expiryDate));
    } else if (mode === 'backend') {
      data = await this.executeWithRetry(() => this.adapter.getOptionChain(symbol, expiryDate));
    } else if (workerReady) {
      const distinctBackendReady =
        Boolean(this.adapter.getBaseUrl()) && this.adapter.getBaseUrl() !== this.workerAdapter.getWorkerUrl();
      try {
        data = await this.executeWithRetry(() => this.workerAdapter.getOptionChain(symbol, expiryDate));
      } catch (workerErr) {
        if (!distinctBackendReady) throw workerErr;
        try {
          data = await this.executeWithRetry(() => this.adapter.getOptionChain(symbol, expiryDate));
        } catch {
          throw workerErr;
        }
      }
    } else {
      data = await this.executeWithRetry(() => this.adapter.getOptionChain(symbol, expiryDate));
    }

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
