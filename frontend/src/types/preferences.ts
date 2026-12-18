import { FiiDiiDayEntry, IndexCardConfig, IndicatorId, Timeframe } from './market';

export type ThemeMode = 'light' | 'dark';
export type TradingMode = 'PAPER' | 'LIVE';

export interface UserPreferences {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
  defaultTimeframe: Timeframe;
  activeChartSymbol: string;
  enabledIndicators: IndicatorId[];
  demoModeEnabled: boolean;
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
    indexCards?: IndexCardConfig[];
    fiiDiiEntries?: FiiDiiDayEntry[];
    paperTrades: Record<string, unknown>[];
    paperPositions: Record<string, unknown>[];
    tradeJournal: Record<string, unknown>[];
    alerts: Record<string, unknown>[];
  };
}
