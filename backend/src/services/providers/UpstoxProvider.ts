import { serverConfig } from '../../config/env';
import {
  DataFreshness,
  IBackendMarketProvider,
  NormalizedCandle,
  NormalizedQuote,
  ProviderHealthStatus,
} from './ProviderInterface';

/**
 * Official Upstox v2 API provider scaffold.
 * Phase 0: Validates server-side token presence and enforces strict honesty
 * (never fabricates market quotes when credentials are absent).
 * Phase 1 will wire full instrument-key mapping and Upstox market-quote/historical endpoints.
 */
export class UpstoxProvider implements IBackendMarketProvider {
  public readonly id = 'upstox';
  public readonly name = 'Upstox Official API v2';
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
      notes: 'Official broker API. Credentials stay strictly server-side.',
    };
  }

  public async getQuote(symbol: string): Promise<NormalizedQuote> {
    if (!this.isConfigured()) {
      this.lastError = 'Upstox credentials not configured in backend environment.';
      throw new Error(`Upstox provider is not configured. Cannot fetch live quote for ${symbol}.`);
    }

    // Phase 1 will implement authenticated Upstox v2 REST /v2/market-quote/quotes call.
    throw new Error(
      `Upstox live quote endpoint for ${symbol} is scheduled for Phase 1 implementation. No synthetic data returned.`
    );
  }

  public async getCandles(
    symbol: string,
    timeframe: string
  ): Promise<{ candles: NormalizedCandle[]; freshness: DataFreshness; provider: string; timestamp: string }> {
    if (!this.isConfigured()) {
      this.lastError = 'Upstox credentials not configured in backend environment.';
      throw new Error(`Upstox provider is not configured. Cannot fetch candles for ${symbol} (${timeframe}).`);
    }

    throw new Error(
      `Upstox historical candle endpoint for ${symbol} (${timeframe}) is scheduled for Phase 1 implementation.`
    );
  }
}
