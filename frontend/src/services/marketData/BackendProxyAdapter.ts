import { APP_CONFIG } from '../../config/appConfig';
import { CandlesResponse, NormalizedQuote, ProviderHealth, Timeframe } from '../../types/market';
import { IMarketDataAdapter } from './MarketDataAdapter';

export class BackendProxyAdapter implements IMarketDataAdapter {
  public readonly id = 'backend-proxy';
  public readonly displayName = 'Server-Side Market API Proxy';
  private baseUrl: string;

  constructor(baseUrl: string = APP_CONFIG.defaultApiBaseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = (url || APP_CONFIG.defaultApiBaseUrl).replace(/\/$/, '');
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  private async fetchJson<T>(path: string): Promise<T> {
    if (!this.baseUrl) {
      throw new Error('Backend API URL is not configured. Set it in Settings.');
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const msg = body?.message || `Backend responded with HTTP ${response.status}`;
        throw new Error(msg);
      }
      return body as T;
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async getQuote(symbol: string, providerOverride?: string): Promise<NormalizedQuote> {
    const query = providerOverride ? `?provider=${encodeURIComponent(providerOverride)}` : '';
    const res = await this.fetchJson<{ ok: boolean; cached?: boolean; data: NormalizedQuote }>(
      `/api/market/quote/${encodeURIComponent(symbol)}${query}`
    );
    return {
      ...res.data,
      freshness: res.cached ? 'CACHED' : res.data.freshness,
    };
  }

  public async getHistoricalCandles(
    symbol: string,
    timeframe: Timeframe,
    providerOverride?: string
  ): Promise<CandlesResponse> {
    const params = new URLSearchParams({ timeframe });
    if (providerOverride) params.set('provider', providerOverride);

    const res = await this.fetchJson<{
      ok: boolean;
      cached?: boolean;
      data: {
        candles: CandlesResponse['candles'];
        freshness: CandlesResponse['freshness'];
        provider: string;
        timestamp: string;
      };
    }>(`/api/market/candles/${encodeURIComponent(symbol)}?${params.toString()}`);

    return {
      symbol,
      timeframe,
      candles: res.data.candles,
      freshness: res.cached ? 'CACHED' : res.data.freshness,
      provider: res.data.provider,
      lastUpdated: res.data.timestamp,
    };
  }

  public async getProviderHealth(): Promise<ProviderHealth[]> {
    const res = await this.fetchJson<{ ok: boolean; providers: ProviderHealth[] }>('/api/market/providers');
    return res.providers || [];
  }
}
