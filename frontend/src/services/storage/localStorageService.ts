import { APP_CONFIG, DEFAULT_INDICATOR_SETTINGS, DEFAULT_TOP_MOVER_PANELS } from '../../config/appConfig';
import {
  DEFAULT_AUTO_CAPITAL_CONFIG,
  DEFAULT_AUTO_STRATEGIES,
  DEFAULT_LIVE_MODE_CONFIG,
  DEFAULT_PAPER_SIMULATION_CONFIG,
  DEFAULT_PRIORITY_WEIGHTS,
} from '../../config/autoTradingConfig';
import { DEFAULT_SIGNAL_ENGINE_CONFIG } from '../../config/strategyLibrary';
import {
  DEFAULT_AUTO_PAPER_RULES,
  DEFAULT_RISK_GUARD_STATE,
  DEFAULT_RISK_LIMITS,
} from '../../config/tradingConfig';
import { UserPreferences } from '../../types/preferences';

const PREFS_KEY = 'imw_user_preferences_v1';

function cloneDefaultAutoStrategies() {
  return DEFAULT_AUTO_STRATEGIES.map((s) => ({
    ...s,
    entryConditions: { ...s.entryConditions },
    confirmationConditions: { ...s.confirmationConditions },
    targets: { ...s.targets },
    sessionRestriction: { ...s.sessionRestriction },
    independentRisk: { ...s.independentRisk },
    customSymbols: [...s.customSymbols],
  }));
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  sidebarCollapsed: false,
  activeProvider: 'upstox',
  apiBaseUrlOverride: '',
  workerBaseUrl: '',
  optionChainSource: 'auto',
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
  riskLimits: { ...DEFAULT_RISK_LIMITS },
  riskGuardState: { ...DEFAULT_RISK_GUARD_STATE },
  autoPaperRules: DEFAULT_AUTO_PAPER_RULES.map((r) => ({ ...r })),
  autoTradingEnabled: false,
  autoCapitalConfig: {
    ...DEFAULT_AUTO_CAPITAL_CONFIG,
    priorityWeights: { ...DEFAULT_PRIORITY_WEIGHTS },
    restrictedInstruments: [],
  },
  paperSimConfig: { ...DEFAULT_PAPER_SIMULATION_CONFIG },
  liveModeConfig: {
    ...DEFAULT_LIVE_MODE_CONFIG,
    complianceChecklist: { ...DEFAULT_LIVE_MODE_CONFIG.complianceChecklist },
  },
  autoStrategies: cloneDefaultAutoStrategies(),
  notificationPrefs: {
    inAppEnabled: true,
    browserEnabled: false,
    telegramEnabled: false,
    webhookEnabled: false,
    muteOutsideMarketHours: false,
  },
  liveTickerEnabled: true,
  liveTickIntervalMs: 1000,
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
        riskLimits: {
          ...DEFAULT_RISK_LIMITS,
          ...(parsed.riskLimits || {}),
        },
        riskGuardState: {
          ...DEFAULT_RISK_GUARD_STATE,
          ...(parsed.riskGuardState || {}),
        },
        autoPaperRules:
          Array.isArray(parsed.autoPaperRules) && parsed.autoPaperRules.length === DEFAULT_AUTO_PAPER_RULES.length
            ? parsed.autoPaperRules
            : DEFAULT_AUTO_PAPER_RULES.map((r) => ({ ...r })),
        autoCapitalConfig: {
          ...DEFAULT_AUTO_CAPITAL_CONFIG,
          ...(parsed.autoCapitalConfig || {}),
          priorityWeights: {
            ...DEFAULT_PRIORITY_WEIGHTS,
            ...(parsed.autoCapitalConfig?.priorityWeights || {}),
          },
          restrictedInstruments: Array.isArray(parsed.autoCapitalConfig?.restrictedInstruments)
            ? parsed.autoCapitalConfig.restrictedInstruments
            : [],
          operatingPolicy: 'WAIT',
        },
        autoStrategies:
          Array.isArray(parsed.autoStrategies) && parsed.autoStrategies.length === DEFAULT_AUTO_STRATEGIES.length
            ? parsed.autoStrategies
            : cloneDefaultAutoStrategies(),
        paperSimConfig: {
          ...DEFAULT_PAPER_SIMULATION_CONFIG,
          ...(parsed.paperSimConfig || {}),
        },
        liveModeConfig: {
          ...DEFAULT_LIVE_MODE_CONFIG,
          ...(parsed.liveModeConfig || {}),
          enabled: Boolean(parsed.liveModeConfig?.enabled && parsed.liveModeConfig?.activationPhraseConfirmed),
          complianceChecklist: {
            ...DEFAULT_LIVE_MODE_CONFIG.complianceChecklist,
            ...(parsed.liveModeConfig?.complianceChecklist || {}),
          },
        },
        notificationPrefs: {
          ...DEFAULT_PREFERENCES.notificationPrefs,
          ...(parsed.notificationPrefs || {}),
        },
        // Strict safety invariant: LIVE mode cannot persist unless live broker is explicitly authorized
        liveTickIntervalMs:
          parsed.liveTickIntervalMs === 500 ||
          parsed.liveTickIntervalMs === 1000 ||
          parsed.liveTickIntervalMs === 2000 ||
          parsed.liveTickIntervalMs === 5000
            ? parsed.liveTickIntervalMs
            : 1000,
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
      riskLimits: {
        ...current.riskLimits,
        ...(next.riskLimits || {}),
      },
      riskGuardState: {
        ...current.riskGuardState,
        ...(next.riskGuardState || {}),
      },
      autoCapitalConfig: {
        ...current.autoCapitalConfig,
        ...(next.autoCapitalConfig || {}),
        priorityWeights: {
          ...current.autoCapitalConfig.priorityWeights,
          ...(next.autoCapitalConfig?.priorityWeights || {}),
        },
        restrictedInstruments: Array.isArray(next.autoCapitalConfig?.restrictedInstruments)
          ? next.autoCapitalConfig.restrictedInstruments
          : current.autoCapitalConfig.restrictedInstruments,
        operatingPolicy: 'WAIT',
      },
      paperSimConfig: {
        ...current.paperSimConfig,
        ...(next.paperSimConfig || {}),
      },
      liveModeConfig: {
        ...current.liveModeConfig,
        ...(next.liveModeConfig || {}),
        complianceChecklist: {
          ...current.liveModeConfig.complianceChecklist,
          ...(next.liveModeConfig?.complianceChecklist || {}),
        },
      },
      notificationPrefs: {
        ...current.notificationPrefs,
        ...(next.notificationPrefs || {}),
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
