import { APP_CONFIG } from '../../config/appConfig';
import { UserPreferences } from '../../types/preferences';

const PREFS_KEY = 'imw_user_preferences_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  sidebarCollapsed: false,
  activeProvider: 'upstox',
  apiBaseUrlOverride: '',
  defaultTimeframe: '5m',
  activeChartSymbol: 'NIFTY 50',
  enabledIndicators: ['VWAP', 'EMA8', 'EMA13', 'VOLUME'],
  demoModeEnabled: false,
  tradingMode: APP_CONFIG.safety.defaultTradingMode,
  liveBrokerAuthorized: false,
};

export const localStorageService = {
  getPreferences(): UserPreferences {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFERENCES };
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        ...DEFAULT_PREFERENCES,
        ...parsed,
        enabledIndicators: Array.isArray(parsed.enabledIndicators)
          ? parsed.enabledIndicators
          : DEFAULT_PREFERENCES.enabledIndicators,
        // Enforce safety invariant: LIVE mode cannot persist unless live broker is explicitly authorized
        tradingMode: parsed.liveBrokerAuthorized && parsed.tradingMode === 'LIVE' ? 'LIVE' : 'PAPER',
      };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  },

  savePreferences(next: Partial<UserPreferences>): UserPreferences {
    const current = this.getPreferences();
    const merged: UserPreferences = {
      ...current,
      ...next,
    };
    if (!merged.liveBrokerAuthorized) {
      merged.tradingMode = 'PAPER';
    }
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
    } catch (error) {
      console.error('[localStorageService] Failed to persist preferences:', error);
    }
    return merged;
  },

  resetPreferences(): UserPreferences {
    try {
      window.localStorage.removeItem(PREFS_KEY);
    } catch {
      // Ignore storage errors in private browsing modes
    }
    return { ...DEFAULT_PREFERENCES };
  },
};
