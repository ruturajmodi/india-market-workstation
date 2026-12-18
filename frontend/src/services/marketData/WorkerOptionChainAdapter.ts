import { APP_CONFIG } from '../../config/appConfig';
import {
  FnoUnderlyingDirectory,
  OptionChainSnapshot,
  WorkerHealthStatus,
} from '../../types/options';

/**
 * Dedicated adapter for fetching All-Stocks NSE/BSE Option Chains & F&O Master
 * directly from a user-deployed Cloudflare Worker (`worker/option-chain-worker.js`).
 * Zero broker tokens ever touch the browser — secrets live in Cloudflare Worker Secrets.
 */
export class WorkerOptionChainAdapter {
  private workerUrl = '';

  public setWorkerUrl(url: string): void {
    this.workerUrl = (url || '').trim().replace(/\/+$/, '');
  }

  public getWorkerUrl(): string {
    return this.workerUrl;
  }

  public isConfigured(): boolean {
    return /^https?:\/\//i.test(this.workerUrl);
  }

  private async fetchJson<T>(path: string): Promise<T> {
    if (!this.isConfigured()) {
      throw new Error('Cloudflare Worker URL is not configured. Add it in Options → Data Source or Settings.');
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);

    try {
      const response = await fetch(`${this.workerUrl}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const msg = body?.message || `Cloudflare Worker HTTP ${response.status}`;
        throw new Error(msg);
      }
      return body as T;
    } finally {
      window.clearTimeout(timer);
    }
  }

  public async checkHealth(): Promise<WorkerHealthStatus> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        service: 'cloudflare-worker',
        configured: false,
        timestamp: new Date().toISOString(),
        error: 'No Worker URL set.',
      };
    }

    const start = performance.now();
    try {
      const res = await this.fetchJson<WorkerHealthStatus>('/health');
      return {
        ...res,
        latencyMs: Math.round(performance.now() - start),
      };
    } catch (err) {
      return {
        ok: false,
        service: 'cloudflare-worker',
        configured: false,
        timestamp: new Date().toISOString(),
        error: err instanceof Error ? err.message : 'Unable to reach Cloudflare Worker.',
      };
    }
  }

  public async getFnoUnderlyings(forceRefresh = false): Promise<FnoUnderlyingDirectory> {
    const q = forceRefresh ? '?refresh=true' : '';
    const res = await this.fetchJson<{ ok: boolean; data: FnoUnderlyingDirectory }>(`/fno-underlyings${q}`);
    return res.data;
  }

  public async getOptionChain(symbol: string, expiryDate?: string): Promise<OptionChainSnapshot> {
    const params = new URLSearchParams({ symbol: symbol.toUpperCase().trim() });
    if (expiryDate) params.set('expiry', expiryDate);
    const res = await this.fetchJson<{ ok: boolean; cached?: boolean; data: OptionChainSnapshot }>(
      `/option-chain?${params.toString()}`
    );
    return {
      ...res.data,
      freshness: res.cached && res.data.available ? 'CACHED' : res.data.freshness,
    };
  }
}
