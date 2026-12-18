import { serverConfig } from '../../config/env';
import {
  DataFreshness,
  IBackendMarketProvider,
  NormalizedCandle,
  NormalizedQuote,
  ProviderHealthStatus,
} from './ProviderInterface';

/**
 * Supplementary Yahoo Finance adapter scaffold.
 * Important: Never presents Yahoo Finance data as guaranteed real-time LIVE data;
 * always tags responses as DELAYED and remains disabled unless explicitly enabled.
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
      notes: 'Supplementary delayed source only. Never labeled as live NSE/BSE feed.',
    };
  }

  public async getQuote(symbol: string): Promise<NormalizedQuote> {
    if (!this.isConfigured()) {
      throw new Error(`Yahoo Finance fallback is disabled. Cannot fetch quote for ${symbol}.`);
    }
    throw new Error(`Yahoo Finance quote parsing for ${symbol} is scheduled for Phase 1 implementation.`);
  }

  public async getCandles(
    symbol: string,
    timeframe: string
  ): Promise<{ candles: NormalizedCandle[]; freshness: DataFreshness; provider: string; timestamp: string }> {
    if (!this.isConfigured()) {
      throw new Error(`Yahoo Finance fallback is disabled. Cannot fetch candles for ${symbol} (${timeframe}).`);
    }
    throw new Error(`Yahoo Finance candle parsing for ${symbol} (${timeframe}) is scheduled for Phase 1 implementation.`);
  }
}
