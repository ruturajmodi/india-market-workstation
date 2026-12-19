import { APP_CONFIG } from '../config/appConfig';
import { ApiHealthSnapshot, ProviderHealth } from '../types/market';

type HealthListener = (snapshot: ApiHealthSnapshot) => void;

class ApiHealthService {
  private snapshot: ApiHealthSnapshot = {
    backendReachable: false,
    status: 'UNCONFIGURED',
    apiBaseUrl: APP_CONFIG.defaultApiBaseUrl,
    latencyMs: null,
    lastCheckedAt: null,
    lastSuccessfulUpdate: null,
    lastError: null,
    defaultProvider: null,
    totalChecks: 0,
    failedChecks: 0,
    cacheStats: null,
    providers: [],
  };

  private listeners: Set<HealthListener> = new Set();
  private pollTimer: number | null = null;

  public setApiBaseUrl(url: string): void {
    const normalized = (url || '').trim().replace(/\/+$/, '');
    this.snapshot = {
      ...this.snapshot,
      apiBaseUrl: normalized,
    };
    this.notify();
  }

  public getSnapshot(): ApiHealthSnapshot {
    return this.snapshot;
  }

  public async checkHealth(): Promise<ApiHealthSnapshot> {
    const baseUrl = this.snapshot.apiBaseUrl;
    const nowIso = new Date().toISOString();
    const totalChecks = (this.snapshot.totalChecks || 0) + 1;

    if (!baseUrl) {
      this.snapshot = {
        ...this.snapshot,
        backendReachable: false,
        status: 'UNCONFIGURED',
        latencyMs: null,
        lastCheckedAt: nowIso,
        totalChecks,
        failedChecks: (this.snapshot.failedChecks || 0) + 1,
        lastError: 'No Backend API or Cloudflare Worker URL set. Save your Cloudflare Worker URL in Settings to stream Yahoo Finance delayed data, or enable Preview DEMO Data.',
        providers: [],
      };
      this.notify();
      return this.snapshot;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.snapshot = {
        ...this.snapshot,
        backendReachable: false,
        status: 'OFFLINE',
        latencyMs: null,
        lastCheckedAt: nowIso,
        totalChecks,
        failedChecks: (this.snapshot.failedChecks || 0) + 1,
        lastError: 'Browser is offline. Market API polling paused; stale data is never presented as live.',
      };
      this.notify();
      return this.snapshot;
    }

    const start = performance.now();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);

    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - start);

      if (!response.ok) {
        throw new Error(`Health endpoint returned HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        ok: boolean;
        defaultProvider?: string;
        cache?: { keys: number; hits: number; misses: number; ttlSeconds: number };
        providers?: ProviderHealth[];
      };

      const providers = Array.isArray(data.providers) ? data.providers : [];
      const anyConfigured = providers.some((p) => p.configured);

      this.snapshot = {
        backendReachable: true,
        status: anyConfigured ? 'ONLINE' : 'DEGRADED',
        apiBaseUrl: baseUrl,
        latencyMs,
        lastCheckedAt: nowIso,
        lastSuccessfulUpdate: nowIso,
        totalChecks,
        failedChecks: this.snapshot.failedChecks || 0,
        cacheStats: data.cache || null,
        lastError: anyConfigured
          ? null
          : 'Backend connected, but no market data provider credentials are configured yet.',
        defaultProvider: data.defaultProvider || null,
        providers,
      };
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'Backend health check timed out.'
          : error instanceof Error
          ? error.message
          : 'Unable to reach backend server.';

      this.snapshot = {
        ...this.snapshot,
        backendReachable: false,
        status: 'OFFLINE',
        latencyMs: null,
        lastCheckedAt: nowIso,
        totalChecks,
        failedChecks: (this.snapshot.failedChecks || 0) + 1,
        lastError: message,
      };
    } finally {
      window.clearTimeout(timeout);
    }

    this.notify();
    return this.snapshot;
  }

  public startPolling(): void {
    if (this.pollTimer !== null) return;
    void this.checkHealth();
    this.pollTimer = window.setInterval(() => {
      void this.checkHealth();
    }, APP_CONFIG.healthPollIntervalMs);
  }

  public stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public subscribe(listener: HealthListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}

export const apiHealthService = new ApiHealthService();
