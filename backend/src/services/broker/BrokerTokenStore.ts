import crypto from 'crypto';
import { BrokerId } from './BrokerInterface';

interface OAuthStateEntry {
  brokerId: BrokerId;
  createdAt: number;
  expiresAt: number;
}

interface SessionTokenEntry {
  accessToken: string;
  authenticatedAt: string;
  expiresAt: string | null;
}

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes one-time CSRF token

/**
 * Server-Side Secure Token & OAuth CSRF State Store.
 * - Tokens reside strictly in server memory or backend .env (NEVER sent to browser or logged).
 * - One-time cryptographically random OAuth `state` tokens protect callback endpoints from CSRF/replay.
 */
class BrokerTokenStore {
  private states = new Map<string, OAuthStateEntry>();
  private sessionTokens = new Map<BrokerId, SessionTokenEntry>();
  private revokedEnvBrokers = new Set<BrokerId>();

  public issueOAuthState(brokerId: BrokerId): { state: string; expiresAt: string } {
    const now = Date.now();
    this.pruneExpiredStates(now);
    const state = `${brokerId}_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAt = now + STATE_TTL_MS;
    this.states.set(state, { brokerId, createdAt: now, expiresAt });
    return { state, expiresAt: new Date(expiresAt).toISOString() };
  }

  public consumeOAuthState(state: string): BrokerId | null {
    const now = Date.now();
    this.pruneExpiredStates(now);
    const entry = this.states.get(state);
    if (!entry) return null;
    this.states.delete(state); // One-time use only
    if (now > entry.expiresAt) return null;
    return entry.brokerId;
  }

  public setSessionToken(brokerId: BrokerId, accessToken: string, expiresAt: string | null = null): void {
    this.revokedEnvBrokers.delete(brokerId);
    this.sessionTokens.set(brokerId, {
      accessToken,
      authenticatedAt: new Date().toISOString(),
      expiresAt,
    });
  }

  public getActiveToken(
    brokerId: BrokerId,
    envFallbackToken: string
  ): { token: string; source: 'OAUTH_SESSION' | 'ENV_TOKEN' | 'NONE'; authenticatedAt: string | null } {
    const session = this.sessionTokens.get(brokerId);
    if (session && session.accessToken) {
      return {
        token: session.accessToken,
        source: 'OAUTH_SESSION',
        authenticatedAt: session.authenticatedAt,
      };
    }

    if (!this.revokedEnvBrokers.has(brokerId) && envFallbackToken) {
      return {
        token: envFallbackToken,
        source: 'ENV_TOKEN',
        authenticatedAt: null,
      };
    }

    return { token: '', source: 'NONE', authenticatedAt: null };
  }

  public clearSession(brokerId: BrokerId): void {
    this.sessionTokens.delete(brokerId);
    // Mark env token suspended in memory until server restart or fresh OAuth login so logout truly logs out
    this.revokedEnvBrokers.add(brokerId);
  }

  public restoreEnvFallback(brokerId: BrokerId): void {
    this.revokedEnvBrokers.delete(brokerId);
  }

  private pruneExpiredStates(now: number): void {
    for (const [k, v] of this.states.entries()) {
      if (now > v.expiresAt) this.states.delete(k);
    }
  }
}

export const brokerTokenStore = new BrokerTokenStore();
