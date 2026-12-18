import { APP_CONFIG, DEFAULT_INDICATOR_SETTINGS, DEFAULT_TOP_MOVER_PANELS } from '../../config/appConfig';
import { DEFAULT_SIGNAL_ENGINE_CONFIG } from '../../config/strategyLibrary';
import { UserPreferences } from '../../types/preferences';

const PREFS_KEY = 'imw_user_preferences_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  sidebarCollapsed: false,
  activeProvider: 'upstox',
  apiBaseUrlOverride: '',
  defaultTimeframe: '5m',
  activeChartSymbol: 'NIFTY 50',
  selectedAnalysisSymbol: 'RELIANCE',
  enabledIndicators: ['VWAP', 'EMA8', 'EMA13', 'VOLUME'],
  indicatorSettings: { ...DEFAULT_INDICATOR_SETTINGS },
  heatmapViewMode: 'treemap',
  topMoverPanels: DEFAULT_TOP_MOVER_PANELS.map((p) => ({ ...p })),
  signalEngineConfig: {
    ...DEFAULT_SIGNAL_ENGINE_CONFIG,
    enabledStrategies: [...DEFAULT_SIGNAL_ENGINE_CONFIG.enabledStrategies],
  },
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
        indicatorSettings: {
          ...DEFAULT_INDICATOR_SETTINGS,
          ...(parsed.indicatorSettings || {}),
        },
        topMoverPanels:
          Array.isArray(parsed.topMoverPanels) && parsed.topMoverPanels.length > 0
            ? parsed.topMoverPanels
            : DEFAULT_PREFERENCES.topMoverPanels.map((p) => ({ ...p })),
        signalEngineConfig: {
          ...DEFAULT_SIGNAL_ENGINE_CONFIG,
          ...(parsed.signalEngineConfig || {}),
          enabledStrategies:
            Array.isArray(parsed.signalEngineConfig?.enabledStrategies) &&
            parsed.signalEngineConfig.enabledStrategies.length > 0
              ? parsed.signalEngineConfig.enabledStrategies
              : [...DEFAULT_SIGNAL_ENGINE_CONFIG.enabledStrategies],
        },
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
      indicatorSettings: {
        ...current.indicatorSettings,
        ...(next.indicatorSettings || {}),
      },
      signalEngineConfig: {
        ...current.signalEngineConfig,
        ...(next.signalEngineConfig || {}),
      },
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
