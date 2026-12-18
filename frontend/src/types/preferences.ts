import { Timeframe } from './market';

export type ThemeMode = 'light' | 'dark';
export type TradingMode = 'PAPER' | 'LIVE';

export interface UserPreferences {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
  defaultTimeframe: Timeframe;
  tradingMode: TradingMode;
  liveBrokerAuthorized: boolean;
}

export interface WatchlistRecord {
  id: string;
  name: string;
  symbols: string[];
  updatedAt: string;
}

export interface StorageBackupPayload {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  preferences: UserPreferences;
  stores: {
    watchlists: WatchlistRecord[];
    paperTrades: Record<string, unknown>[];
    paperPositions: Record<string, unknown>[];
    tradeJournal: Record<string, unknown>[];
    alerts: Record<string, unknown>[];
  };
}
