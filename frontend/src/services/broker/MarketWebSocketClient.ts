import { BrokerId, MarketWsStatusSnapshot } from '../../types/broker';
import { liveBrokerClient } from './liveBrokerClient';
import { DecodedUpstoxTick, decodeUpstoxV3FeedFrame } from './upstoxProtoDecoder';

type WsStatusListener = (snap: MarketWsStatusSnapshot) => void;
type WsTickListener = (ticks: DecodedUpstoxTick[]) => void;

const MAX_RECONNECT_ATTEMPTS = 5;

const DEFAULT_UPSTOX_INSTRUMENT_KEYS: Record<string, string> = {
  'NIFTY 50': 'NSE_INDEX|Nifty 50',
  'BANK NIFTY': 'NSE_INDEX|Nifty Bank',
  SENSEX: 'BSE_INDEX|SENSEX',
  FINNIFTY: 'NSE_INDEX|Nifty Fin Service',
  'MIDCAP NIFTY': 'NSE_INDEX|NIFTY MID SELECT',
  'INDIA VIX': 'NSE_INDEX|India VIX',
  RELIANCE: 'NSE_EQ|INE002A01018',
  HDFCBANK: 'NSE_EQ|INE040A01034',
  ICICIBANK: 'NSE_EQ|INE090A01021',
  INFY: 'NSE_EQ|INE009A01021',
  TCS: 'NSE_EQ|INE467B01029',
  SBIN: 'NSE_EQ|INE062A01020',
  BAJFINANCE: 'NSE_EQ|INE296A01024',
  LT: 'NSE_EQ|INE018A01030',
  ITC: 'NSE_EQ|INE154A01025',
  TATASTEEL: 'NSE_EQ|INE081A01020',
  'M&M': 'NSE_EQ|INE101A01026',
  SUNPHARMA: 'NSE_EQ|INE044A01036',
  BHARTIARTL: 'NSE_EQ|INE397D01024',
};

const KEY_TO_SYMBOL: Record<string, string> = Object.fromEntries(
  Object.entries(DEFAULT_UPSTOX_INSTRUMENT_KEYS).map(([sym, key]) => [key, sym])
);

export function resolveSymbolFromUpstoxKey(instrumentKey: string): string | null {
  return KEY_TO_SYMBOL[instrumentKey] || KEY_TO_SYMBOL[instrumentKey.replace(':', '|')] || null;
}

export class MarketWebSocketClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private manualDisconnect = false;
  private subscribedKeys: string[] = Object.values(DEFAULT_UPSTOX_INSTRUMENT_KEYS);
  private listeners = new Set<WsStatusListener>();
  private tickListeners = new Set<WsTickListener>();

  private status: MarketWsStatusSnapshot = {
    state: 'DISCONNECTED',
    brokerId: 'upstox',
    protocol: 'Upstox MarketDataFeedV3 (Protobuf/WSS)',
    reconnectAttempt: 0,
    lastConnectedAt: null,
    lastMessageAt: null,
    messagesReceived: 0,
    lastError: null,
  };

  public getStatus(): MarketWsStatusSnapshot {
    return this.status;
  }

  public subscribe(listener: WsStatusListener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onTick(listener: WsTickListener): () => void {
    this.tickListeners.add(listener);
    return () => {
      this.tickListeners.delete(listener);
    };
  }

  public setSubscribedSymbols(symbols: string[]): void {
    const keys = symbols
      .map((s) => DEFAULT_UPSTOX_INSTRUMENT_KEYS[s.toUpperCase().trim()])
      .filter((k): k is string => Boolean(k));
    if (keys.length === 0) return;
    this.subscribedKeys = Array.from(new Set(keys));
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendSubscribeFrame(this.subscribedKeys);
    }
  }

  private sendSubscribeFrame(instrumentKeys: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || instrumentKeys.length === 0) return;
    const payload = {
      guid: `imw-${Date.now()}`,
      method: 'sub',
      data: {
        mode: 'ltpc',
        instrumentKeys,
      },
    };
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    this.ws.send(encoded);
  }

  private updateStatus(patch: Partial<MarketWsStatusSnapshot>): void {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  public async connect(brokerId: BrokerId = 'upstox', symbols?: string[]): Promise<MarketWsStatusSnapshot> {
    this.disconnect();
    this.manualDisconnect = false;
    if (symbols && symbols.length > 0) {
      this.setSubscribedSymbols(symbols);
    }
    this.updateStatus({
      state: 'AUTHORIZING',
      brokerId,
      reconnectAttempt: 0,
      lastError: null,
    });

    try {
      const auth = await liveBrokerClient.authorizeWebSocket(brokerId);
      if (!auth.available || !auth.authorizedRedirectUri) {
        this.updateStatus({
          state: 'ERROR',
          protocol: auth.protocol,
          lastError: auth.note,
        });
        return this.status;
      }

      if (typeof WebSocket === 'undefined') {
        this.updateStatus({
          state: 'ERROR',
          lastError: 'WebSocket API unavailable in current runtime.',
        });
        return this.status;
      }

      this.updateStatus({
        state: 'CONNECTING',
        protocol: auth.protocol,
      });

      this.openSocket(auth.authorizedRedirectUri, brokerId);
      return this.status;
    } catch (err) {
      this.updateStatus({
        state: 'ERROR',
        lastError: err instanceof Error ? err.message : 'Unable to authorize WebSocket feed.',
      });
      return this.status;
    }
  }

  private openSocket(wssUrl: string, brokerId: BrokerId): void {
    try {
      const socket = new WebSocket(wssUrl);
      socket.binaryType = 'arraybuffer';
      this.ws = socket;

      socket.onopen = () => {
        this.updateStatus({
          state: 'CONNECTED',
          reconnectAttempt: 0,
          lastConnectedAt: new Date().toISOString(),
          lastError: null,
        });
        this.sendSubscribeFrame(this.subscribedKeys);
      };

      socket.onmessage = (evt: MessageEvent) => {
        const ticks = decodeUpstoxV3FeedFrame(evt.data as ArrayBuffer | string);
        this.updateStatus({
          lastMessageAt: new Date().toISOString(),
          messagesReceived: this.status.messagesReceived + 1,
        });
        if (ticks.length > 0) {
          for (const listener of this.tickListeners) {
            listener(ticks);
          }
        }
      };

      socket.onerror = () => {
        this.updateStatus({
          lastError: 'WebSocket transport error — preparing automatic connection recovery.',
        });
      };

      socket.onclose = () => {
        this.ws = null;
        if (this.manualDisconnect) {
          this.updateStatus({ state: 'DISCONNECTED' });
          return;
        }
        const nextAttempt = this.status.reconnectAttempt + 1;
        if (nextAttempt > MAX_RECONNECT_ATTEMPTS) {
          this.updateStatus({
            state: 'ERROR',
            lastError: 'Max WebSocket reconnect attempts reached. Falling back cleanly to fast HTTP live polling.',
          });
          return;
        }
        const delayMs = Math.min(30000, 1000 * Math.pow(2, nextAttempt - 1));
        this.updateStatus({
          state: 'RECONNECTING',
          reconnectAttempt: nextAttempt,
          lastError: `Disconnected. Reconnecting in ${Math.round(delayMs / 1000)}s (attempt ${nextAttempt}/${MAX_RECONNECT_ATTEMPTS})...`,
        });
        this.reconnectTimer = window.setTimeout(() => {
          void this.connect(brokerId);
        }, delayMs);
      };
    } catch (err) {
      this.updateStatus({
        state: 'ERROR',
        lastError: err instanceof Error ? err.message : 'WebSocket open failed.',
      });
    }
  }

  public disconnect(): void {
    this.manualDisconnect = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnected');
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.updateStatus({
      state: 'DISCONNECTED',
      reconnectAttempt: 0,
    });
  }
}

export const marketWebSocketClient = new MarketWebSocketClient();
