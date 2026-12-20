import {
  ChartDrawingLine,
  FiiDiiDayEntry,
  HeatmapViewMode,
  IndexCardConfig,
  IndicatorId,
  IndicatorSettings,
  SavedCustomScan,
  Timeframe,
  TopMoverPanelConfig,
} from './market';
import {
  AutoCapitalConfig,
  AutoStrategyConfig,
  AutoDailySessionCounter,
  AutoExecutionRecord,
  PaperSimulationConfig,
  PortfolioBacktestResult,
  QueuedAutoSignal,
  TradeLifecycleTransition,
} from './autoTrading';
import { BacktestRunResult } from './backtesting';
import { LiveExecutionHistoryRecord, LiveModeConfig, LiveRestartCheckpoint } from './liveTrading';
import { AlertRule, AlertTriggerLog, NotificationPreferences } from './newsAlerts';
import { OptionChainSourceMode, SavedOptionStrategy } from './options';
import { SignalEngineConfig, TradingSignal } from './signals';
import {
  AutoPaperStrategyRule,
  PaperOrder,
  PaperPosition,
  RiskGuardState,
  RiskLimitsConfig,
  TradeJournalEntry,
} from './trading';

export type ThemeMode = 'light' | 'dark';
export type TradingMode = 'PAPER' | 'LIVE';

export interface UserPreferences {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
  workerBaseUrl: string;
  optionChainSource: OptionChainSourceMode;
  defaultTimeframe: Timeframe;
  activeChartSymbol: string;
  selectedAnalysisSymbol: string;
  enabledIndicators: IndicatorId[];
  indicatorSettings: IndicatorSettings;
  heatmapViewMode: HeatmapViewMode;
  topMoverPanels: TopMoverPanelConfig[];
  signalEngineConfig: SignalEngineConfig;
  riskLimits: RiskLimitsConfig;
  riskGuardState: RiskGuardState;
  autoPaperRules: AutoPaperStrategyRule[];
  autoTradingEnabled: boolean;
  autoCapitalConfig: AutoCapitalConfig;
  autoStrategies: AutoStrategyConfig[];
  paperSimConfig: PaperSimulationConfig;
  liveModeConfig: LiveModeConfig;
  notificationPrefs: NotificationPreferences;
  liveTickerEnabled: boolean;
  liveTickIntervalMs: 500 | 1000 | 2000 | 5000;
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
    chartDrawings?: ChartDrawingLine[];
    customScans?: SavedCustomScan[];
    tradingSignals?: TradingSignal[];
    savedOptionStrategies?: SavedOptionStrategy[];
    backtestRuns?: BacktestRunResult[];
    paperOrders?: PaperOrder[];
    paperTrades: Record<string, unknown>[];
    paperPositions: PaperPosition[];
    tradeJournal: TradeJournalEntry[];
    alerts: AlertRule[];
    alertHistory?: AlertTriggerLog[];
    autoTradingQueue?: QueuedAutoSignal[];
    autoExecutionLog?: AutoExecutionRecord[];
    autoDailyStats?: AutoDailySessionCounter[];
    autoLifecycleLog?: TradeLifecycleTransition[];
    portfolioBacktestRuns?: PortfolioBacktestResult[];
    liveExecutionLog?: LiveExecutionHistoryRecord[];
    liveSessionState?: LiveRestartCheckpoint[];
  };
}
