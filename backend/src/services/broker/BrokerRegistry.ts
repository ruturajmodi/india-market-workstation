import { serverConfig } from '../../config/env';
import { BrokerId, ILiveBrokerAdapter } from './BrokerInterface';
import { fyersBrokerAdapter } from './FyersBrokerAdapter';
import { upstoxBrokerAdapter } from './UpstoxBrokerAdapter';

class BrokerRegistry {
  private adapters: Record<BrokerId, ILiveBrokerAdapter> = {
    upstox: upstoxBrokerAdapter,
    fyers: fyersBrokerAdapter,
  };

  public getAdapter(rawBrokerId?: string): ILiveBrokerAdapter {
    const cleaned = String(rawBrokerId || serverConfig.defaultBrokerId).toLowerCase().trim();
    if (cleaned === 'fyers') return this.adapters.fyers;
    return this.adapters.upstox;
  }

  public listAdapters(): Array<{ id: BrokerId; name: string; isDefault: boolean }> {
    return (Object.values(this.adapters) as ILiveBrokerAdapter[]).map((a) => ({
      id: a.id,
      name: a.name,
      isDefault: a.id === serverConfig.defaultBrokerId,
    }));
  }
}

export const brokerRegistry = new BrokerRegistry();
