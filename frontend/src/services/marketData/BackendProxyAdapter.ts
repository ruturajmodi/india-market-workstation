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
import { FnoUnderlyingDirectory, OptionChainSnapshot } from '../../types/options';
import { IMarketDataAdapter } from './MarketDataAdapter';

export class BackendProxyAdapter implements IMarketDataAdapter {
  public readonly id = 'backend-proxy';
  public readonly displayName = 'Server-Side Market API Proxy';
  private baseUrl: string;

  constructor(baseUrl: string = APP_CONFIG.defaultApiBaseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = (url || '').trim().replace(/\/+$/, '');
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  private async fetchJson<T>(path: string, noStore = false): Promise<T> {
    if (!this.baseUrl) {
      throw new Error('No Backend API or Cloudflare Worker URL configured. Save your Worker URL in Settings (for free Yahoo Finance delayed data) or enable Preview DEMO Data.');
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'GET',
        cache: noStore ? 'no-store' : 'default',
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

  public async getBatchQuotes(
    symbols: string[],
    providerOverride?: string,
    liveStream = false
  ): Promise<Record<string, NormalizedQuote | null>> {
    const params = new URLSearchParams({
      symbols: symbols.join(','),
    });
    if (providerOverride) params.set('provider', providerOverride);
    if (liveStream) params.set('live', '1');
    const res = await this.fetchJson<{
      ok: boolean;
      cached?: boolean;
      data: Record<string, NormalizedQuote | null>;
    }>(`/api/market/quotes?${params.toString()}`, liveStream);

    const out: Record<string, NormalizedQuote | null> = {};
    for (const [k, v] of Object.entries(res.data || {})) {
      out[k] = v ? { ...v, freshness: res.cached ? 'CACHED' : v.freshness } : null;
    }
    return out;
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

  public async getMarketOverview(providerOverride?: string): Promise<MarketOverviewData> {
    const query = providerOverride ? `?provider=${encodeURIComponent(providerOverride)}` : '';
    const res = await this.fetchJson<{ ok: boolean; cached?: boolean; data: MarketOverviewData }>(
      `/api/market/overview${query}`
    );
    return {
      ...res.data,
      freshness: res.cached && res.data.available ? 'CACHED' : res.data.freshness,
    };
  }

  public async getHeatmapSnapshot(providerOverride?: string): Promise<HeatmapSnapshot> {
    const query = providerOverride ? `?provider=${encodeURIComponent(providerOverride)}` : '';
    const res = await this.fetchJson<{ ok: boolean; cached?: boolean; data: HeatmapSnapshot }>(
      `/api/market/heatmap${query}`
    );
    return {
      ...res.data,
      freshness: res.cached && res.data.available ? 'CACHED' : res.data.freshness,
    };
  }

  public async getScannerDataset(
    timeframe: Timeframe,
    symbols?: string[],
    providerOverride?: string
  ): Promise<ScannerDatasetResponse> {
    const params = new URLSearchParams({ timeframe });
    if (symbols && symbols.length > 0) params.set('symbols', symbols.join(','));
    if (providerOverride) params.set('provider', providerOverride);

    const res = await this.fetchJson<{ ok: boolean; cached?: boolean; data: ScannerDatasetResponse }>(
      `/api/market/scanner?${params.toString()}`
    );
    return {
      ...res.data,
      freshness: res.cached && res.data.available ? 'CACHED' : res.data.freshness,
    };
  }

  public async getFnoUnderlyings(forceRefresh = false): Promise<FnoUnderlyingDirectory> {
    const q = forceRefresh ? '?refresh=true' : '';
    const res = await this.fetchJson<{ ok: boolean; data: FnoUnderlyingDirectory }>(
      `/api/market/fno-underlyings${q}`
    );
    return res.data;
  }

  public async getOptionChain(symbol: string, expiryDate?: string): Promise<OptionChainSnapshot> {
    const query = expiryDate ? `?expiry=${encodeURIComponent(expiryDate)}` : '';
    const res = await this.fetchJson<{ ok: boolean; cached?: boolean; data: OptionChainSnapshot }>(
      `/api/market/option-chain/${encodeURIComponent(symbol)}${query}`
    );
    return {
      ...res.data,
      freshness: res.cached && res.data.available ? 'CACHED' : res.data.freshness,
    };
  }

  public async getFiiDii(): Promise<FiiDiiDataset> {
    const res = await this.fetchJson<{
      ok: boolean;
      data: {
        available: boolean;
        source: FiiDiiDataset['source'];
        note: string;
        lastUpdated: string;
        entries: Array<{
          date: string;
          fiiBuyCr: number;
          fiiSellCr: number;
          fiiNetCr: number;
          diiBuyCr: number;
          diiSellCr: number;
          diiNetCr: number;
          source: FiiDiiDataset['source'];
        }>;
      };
    }>('/api/market/fii-dii');

    return {
      available: res.data.available,
      source: res.data.source,
      note: res.data.note,
      lastUpdated: res.data.lastUpdated,
      entries: (res.data.entries || []).map((e, idx) => ({
        ...e,
        id: `${e.date}-${idx}`,
      })),
    };
  }

  public async getProviderHealth(): Promise<ProviderHealth[]> {
    const res = await this.fetchJson<{ ok: boolean; providers: ProviderHealth[] }>('/api/market/providers');
    return res.providers || [];
  }
}
