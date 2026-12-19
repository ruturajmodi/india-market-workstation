import { BrokerId, MarketWsStatusSnapshot } from '../../types/broker';
import { liveBrokerClient } from './liveBrokerClient';

type WsStatusListener = (snap: MarketWsStatusSnapshot) => void;

const MAX_RECONNECT_ATTEMPTS = 5;

/**
 * Reconnectable Broker WebSocket Market Data Manager (Phase 15).
 * - Obtains a one-time authorized WSS redirect URI strictly from the backend (`/api/broker/ws-authorize`).
 * - Never handles or stores raw broker access tokens in the browser.
 * - Handles automatic exponential-backoff reconnection (1s -> 2s -> 4s -> 8s -> 16s) and clean logout teardown.
 */
export class MarketWebSocketClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private manualDisconnect = false;
  private listeners = new Set<WsStatusListener>();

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

  private updateStatus(patch: Partial<MarketWsStatusSnapshot>): void {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) l(this.status);
  }

  public async connect(brokerId: BrokerId = 'upstox'): Promise<MarketWsStatusSnapshot> {
    this.disconnect();
    this.manualDisconnect = false;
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
      };

      socket.onmessage = () => {
        this.updateStatus({
          lastMessageAt: new Date().toISOString(),
          messagesReceived: this.status.messagesReceived + 1,
        });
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
            lastError: 'Max WebSocket reconnect attempts reached. Falling back cleanly to HTTP polling.',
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
