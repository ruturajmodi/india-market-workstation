import { serverConfig } from '../../config/env';
import { IBackendMarketProvider, ProviderHealthStatus } from './ProviderInterface';
import { UpstoxProvider } from './UpstoxProvider';
import { YahooProvider } from './YahooProvider';

class ProviderRegistry {
  private providers: Map<string, IBackendMarketProvider> = new Map();

  constructor() {
    const upstox = new UpstoxProvider();
    const yahoo = new YahooProvider();
    this.providers.set(upstox.id, upstox);
    this.providers.set(yahoo.id, yahoo);
  }

  getProvider(providerId?: string): IBackendMarketProvider {
    const target = providerId || serverConfig.defaultProvider;
    const found = this.providers.get(target);
    if (!found) {
      throw new Error(`Unknown market data provider: ${target}`);
    }
    return found;
  }

  listHealth(): ProviderHealthStatus[] {
    return Array.from(this.providers.values()).map((p) => p.getHealth());
  }
}

export const providerRegistry = new ProviderRegistry();
