import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Download,
  FileSpreadsheet,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { APP_CONFIG, DEFAULT_INDICATOR_SETTINGS, normalizeEndpointUrl, resolveEffectiveApiUrl } from '../config/appConfig';
import { PwaLifecycleState } from '../hooks/usePwaLifecycle';
import { liveBrokerClient } from '../services/broker/liveBrokerClient';
import { DB_NAME, DB_SCHEMA_VERSION, indexedDbService } from '../services/storage';
import { ApiHealthSnapshot, MarketSessionInfo, Timeframe } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { OptionChainSourceMode } from '../types/options';
import { StorageBackupPayload, UserPreferences } from '../types/preferences';
import { BrokerConnectionStatus } from '../types/trading';
import { Card } from '../components/common/Card';
import { LiveBrokerPanel } from '../components/positions/LiveBrokerPanel';
import { RiskManagementPanel } from '../components/positions/RiskManagementPanel';
import { ApiHealthMonitorPanel } from '../components/settings/ApiHealthMonitorPanel';
import { NotificationSettingsPanel } from '../components/settings/NotificationSettingsPanel';
import { SystemQaSuitePanel } from '../components/settings/SystemQaSuitePanel';
import { WatchlistManagerPanel } from '../components/settings/WatchlistManagerPanel';
import { StrategyLibraryPanel } from '../components/signals/StrategyLibraryPanel';
import { SystemDiagnosticsPage } from './SystemDiagnosticsPage';

type SettingsTab =
  | 'providers'
  | 'watchlists'
  | 'strategies_risk'
  | 'charts_notifications'
  | 'backup_version'
  | 'api_health'
  | 'qa_suite'
  | 'diagnostics';

interface SettingsPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onResetPreferences: () => void;
  apiHealth: ApiHealthSnapshot;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
  pwa: PwaLifecycleState;
  onNavigate: (route: NavRouteId) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  preferences,
  onUpdatePreferences,
  onResetPreferences,
  apiHealth,
  checkingHealth,
  onRefreshHealth,
  sessionInfo,
  isOnline,
  pwa,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('providers');
  const [apiUrlInput, setApiUrlInput] = useState(preferences.apiBaseUrlOverride);
  const [workerUrlInput, setWorkerUrlInput] = useState(preferences.workerBaseUrl);
  const [endpointNotice, setEndpointNotice] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [brokerStatus, setBrokerStatus] = useState<BrokerConnectionStatus | null>(null);
  const [brokerChecking, setBrokerChecking] = useState(false);
  const [storeCounts, setStoreCounts] = useState<Record<string, number>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const checkBroker = async () => {
    if (!isOnline) {
      setBrokerStatus(null);
      return;
    }
    setBrokerChecking(true);
    try {
      const s = await liveBrokerClient.getStatus();
      setBrokerStatus(s);
    } catch {
      setBrokerStatus(null);
    } finally {
      setBrokerChecking(false);
    }
  };

  useEffect(() => {
    setApiUrlInput(preferences.apiBaseUrlOverride);
    setWorkerUrlInput(preferences.workerBaseUrl);
  }, [preferences.apiBaseUrlOverride, preferences.workerBaseUrl]);

  useEffect(() => {
    void checkBroker();
    void indexedDbService.getStoreCounts().then(setStoreCounts).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences.apiBaseUrlOverride, preferences.workerBaseUrl, isOnline]);

  const handleSaveEndpoints = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanApi = normalizeEndpointUrl(apiUrlInput);
    const cleanWorker = normalizeEndpointUrl(workerUrlInput);
    setApiUrlInput(cleanApi);
    setWorkerUrlInput(cleanWorker);

    onUpdatePreferences({
      apiBaseUrlOverride: cleanApi,
      workerBaseUrl: cleanWorker,
    });

    if (!cleanApi && cleanWorker) {
      setEndpointNotice(
        `Saved! Worker-Only Mode active (${cleanWorker}). All available NSE/BSE quotes, charts, heatmap, scanner, signals & news will fetch automatically (Yahoo Finance delayed when Upstox secret is absent); unavailable feeds show status/DEMO.`
      );
    } else if (cleanApi && cleanWorker) {
      setEndpointNotice(`Saved! Backend API (${cleanApi}) & Cloudflare Worker (${cleanWorker}) updated.`);
    } else if (cleanApi) {
      setEndpointNotice(`Saved! Backend API (${cleanApi}) updated.`);
    } else {
      setEndpointNotice('Cleared saved URLs. Configure a Cloudflare Worker URL or enable Preview DEMO Data.');
    }

    onRefreshHealth();
    window.setTimeout(() => {
      void checkBroker();
    }, 50);
  };

  const effectiveEndpoint = resolveEffectiveApiUrl(
    preferences.apiBaseUrlOverride,
    preferences.workerBaseUrl
  );

  const handleExportBackup = async () => {
    try {
      const payload = await indexedDbService.exportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `imw-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupNotice(
        `Exported full JSON backup (${payload.stores.watchlists.length} watchlists, ${
          payload.stores.tradeJournal.length
        } journal trades, ${payload.stores.alerts.length} alerts, ${
          payload.stores.backtestRuns?.length ?? 0
        } backtest runs).`
      );
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  const handleExportJournalCsv = async () => {
    try {
      const entries = await indexedDbService.getTradeJournal();
      if (entries.length === 0) {
        setBackupNotice('Trade Journal is empty — close at least 1 paper trade to export CSV.');
        return;
      }
      const headers = [
        'EntryTime',
        'ExitTime',
        'Symbol',
        'Direction',
        'Product',
        'Strategy',
        'Timeframe',
        'Qty',
        'EntryPrice',
        'ExitPrice',
        'StopLoss',
        'ExitReason',
        'GrossPnL',
        'Charges',
        'NetPnL',
        'RMultiple',
      ];
      const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = entries.map((e) =>
        [
          e.entryTime,
          e.exitTime,
          e.symbol,
          e.direction,
          e.product,
          e.strategy,
          e.timeframe,
          e.quantity,
          e.entryPrice,
          e.exitPrice,
          e.stopLoss,
          e.exitReason,
          e.grossPnl,
          e.chargesEstimate,
          e.netPnl,
          e.rMultiple,
        ]
          .map(csvEscape)
          .join(',')
      );
      // UTF-8 BOM for clean Excel compatibility
      const csvContent = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `imw-trade-journal-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupNotice(`Exported ${entries.length} trade journal records to CSV.`);
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'CSV export failed.');
    }
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StorageBackupPayload;
      const result = await indexedDbService.importBackup(parsed);
      const counts = await indexedDbService.getStoreCounts();
      setStoreCounts(counts);
      setBackupNotice(`Restored ${result.restoredRecords} records cleanly into IndexedDB.`);
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Backup import failed.');
    } finally {
      event.target.value = '';
    }
  };

  const handleResetPaperAccount = async () => {
    await indexedDbService.resetPaperAccountData();
    const counts = await indexedDbService.getStoreCounts();
    setStoreCounts(counts);
    setBackupNotice('Paper trading positions, orders, and trade journal cleared.');
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'providers', label: 'Data Providers & Broker' },
    { id: 'watchlists', label: 'Watchlists' },
    { id: 'strategies_risk', label: 'Strategies & Risk' },
    { id: 'charts_notifications', label: 'Charts, Theme & Notifications' },
    { id: 'backup_version', label: 'Backup, Export & Version' },
    { id: 'api_health', label: 'API Health Monitor' },
    { id: 'qa_suite', label: 'Final QA & 16 Scenarios' },
    { id: 'diagnostics', label: 'System Diagnostics' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="filter-pill-row" role="tablist" aria-label="Settings Categories">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`filter-pill ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.id === 'diagnostics' ? (
              <Activity size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            ) : null}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: DATA PROVIDERS & LIVE BROKER CONNECTION */}
      {activeTab === 'providers' ? (
        <>
          <Card
            title="Data Provider & Worker Endpoints"
            subtitle="API keys and broker tokens remain strictly on your Node.js Backend or Cloudflare Worker — never stored in browser or GitHub."
          >
            <form onSubmit={handleSaveEndpoints} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-auto-2">
                <div>
                  <label htmlFor="api-url" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Node.js Backend API Base URL (Optional if Worker URL is set)
                  </label>
                  <input
                    id="api-url"
                    className="input mono"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    placeholder="Leave blank for Worker-Only Mode (or http://localhost:4000)"
                    value={apiUrlInput}
                    onChange={(e) => setApiUrlInput(e.target.value)}
                  />
                  <small style={{ color: 'var(--text-muted)' }}>
                    Leave blank to run 100% through your Cloudflare Worker URL.
                  </small>
                </div>

                <div>
                  <label htmlFor="worker-url" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Cloudflare Worker URL (All-in-One: Yahoo Delayed, Upstox, Option Chain, RSS)
                  </label>
                  <input
                    id="worker-url"
                    className="input mono"
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    placeholder="https://imw-option-chain-worker.your-name.workers.dev"
                    value={workerUrlInput}
                    onChange={(e) => setWorkerUrlInput(e.target.value)}
                  />
                  <small style={{ color: 'var(--text-muted)' }}>
                    Works standalone without Backend API — auto-fetches Yahoo Finance delayed data if Upstox secret is not set.
                  </small>
                </div>
              </div>

              <div className="grid-auto-2">
                <div>
                  <label htmlFor="provider-select" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Preferred Market Data Provider
                  </label>
                  <select
                    id="provider-select"
                    className="select"
                    value={preferences.activeProvider}
                    onChange={(e) =>
                      onUpdatePreferences({ activeProvider: e.target.value === 'yahoo' ? 'yahoo' : 'upstox' })
                    }
                  >
                    <option value="upstox">Upstox Official API v3 (Primary LIVE)</option>
                    <option value="yahoo">Yahoo Finance (Supplementary DELAYED)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="oc-source-select" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Option Chain Data Source Routing
                  </label>
                  <select
                    id="oc-source-select"
                    className="select"
                    value={preferences.optionChainSource}
                    onChange={(e) =>
                      onUpdatePreferences({ optionChainSource: e.target.value as OptionChainSourceMode })
                    }
                  >
                    <option value="auto">Auto (Cloudflare Worker → Backend API)</option>
                    <option value="worker">Cloudflare Worker Only</option>
                    <option value="backend">Node.js Backend API Only</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary">
                  Save Endpoints
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onRefreshHealth();
                    setEndpointNotice(
                      effectiveEndpoint
                        ? `Testing active endpoint: ${effectiveEndpoint}/api/health...`
                        : 'No Worker or Backend URL configured yet. Paste your Worker URL above and click Save Endpoints.'
                    );
                  }}
                  disabled={checkingHealth}
                >
                  <RefreshCw size={14} className={checkingHealth ? 'icon-spin' : undefined} />
                  Test Active Endpoint
                </button>
                <button
                  type="button"
                  className={`btn ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
                  onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
                >
                  <FlaskConical size={14} />
                  {preferences.demoModeEnabled ? 'DEMO Mode: ON' : 'DEMO Mode: OFF'}
                </button>
              </div>

              <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Active Endpoint: <strong>{effectiveEndpoint || 'None configured'}</strong> · Status:{' '}
                <strong>{apiHealth.status}</strong>
                {apiHealth.latencyMs !== null ? ` (${apiHealth.latencyMs}ms)` : ''}
              </div>

              {endpointNotice ? (
                <div className="disclaimer-strip" role="status" style={{ fontSize: 12 }}>
                  <span>{endpointNotice}</span>
                </div>
              ) : null}
            </form>
          </Card>

          <LiveBrokerPanel
            brokerStatus={brokerStatus}
            checking={brokerChecking}
            onCheckStatus={checkBroker}
          />
        </>
      ) : null}

      {/* TAB 2: WATCHLIST MANAGEMENT */}
      {activeTab === 'watchlists' ? <WatchlistManagerPanel /> : null}

      {/* TAB 3: STRATEGY SETTINGS & TRADING RISK SETTINGS */}
      {activeTab === 'strategies_risk' ? (
        <>
          <RiskManagementPanel
            limits={preferences.riskLimits}
            guard={preferences.riskGuardState}
            onUpdateLimits={(next) => onUpdatePreferences({ riskLimits: next })}
            onUpdateGuard={(next) => onUpdatePreferences({ riskGuardState: next })}
            onResetPaperAccount={handleResetPaperAccount}
          />
          <StrategyLibraryPanel
            config={preferences.signalEngineConfig}
            onChangeConfig={(next) => onUpdatePreferences({ signalEngineConfig: next })}
          />
        </>
      ) : null}

      {/* TAB 4: CHART PREFERENCES, THEME & NOTIFICATION PREFERENCES */}
      {activeTab === 'charts_notifications' ? (
        <>
          <Card
            title="Theme & Chart Preferences"
            subtitle="Light theme is default; preferences persist cleanly in LocalStorage."
            headerRight={
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onUpdatePreferences({ indicatorSettings: { ...DEFAULT_INDICATOR_SETTINGS } })
                }
              >
                <RotateCcw size={13} />
                Reset Chart Params
              </button>
            }
          >
            <div className="scanner-controls-grid">
              <div className="control-field">
                <label>Interface Theme</label>
                <select
                  className="select"
                  value={preferences.theme}
                  onChange={(e) => onUpdatePreferences({ theme: e.target.value === 'dark' ? 'dark' : 'light' })}
                >
                  <option value="light">Light (Default Workstation)</option>
                  <option value="dark">Dark</option>
                </select>
              </div>

              <div className="control-field">
                <label>Default Chart Timeframe</label>
                <select
                  className="select"
                  value={preferences.defaultTimeframe}
                  onChange={(e) => onUpdatePreferences({ defaultTimeframe: e.target.value as Timeframe })}
                >
                  {APP_CONFIG.supportedTimeframes.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>

              <div className="control-field">
                <label>RSI / ATR Periods</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <input
                    className="input mono"
                    type="number"
                    min={2}
                    max={50}
                    value={preferences.indicatorSettings.rsiPeriod}
                    onChange={(e) =>
                      onUpdatePreferences({
                        indicatorSettings: {
                          ...preferences.indicatorSettings,
                          rsiPeriod: Number(e.target.value) || 14,
                        },
                      })
                    }
                  />
                  <input
                    className="input mono"
                    type="number"
                    min={2}
                    max={50}
                    value={preferences.indicatorSettings.atrPeriod}
                    onChange={(e) =>
                      onUpdatePreferences({
                        indicatorSettings: {
                          ...preferences.indicatorSettings,
                          atrPeriod: Number(e.target.value) || 14,
                        },
                      })
                    }
                  />
                </div>
              </div>

              <div className="control-field">
                <label>Supertrend (ATR / Mult)</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <input
                    className="input mono"
                    type="number"
                    min={2}
                    max={50}
                    value={preferences.indicatorSettings.supertrendAtrPeriod}
                    onChange={(e) =>
                      onUpdatePreferences({
                        indicatorSettings: {
                          ...preferences.indicatorSettings,
                          supertrendAtrPeriod: Number(e.target.value) || 10,
                        },
                      })
                    }
                  />
                  <input
                    className="input mono"
                    type="number"
                    step="0.1"
                    min={0.5}
                    max={10}
                    value={preferences.indicatorSettings.supertrendMultiplier}
                    onChange={(e) =>
                      onUpdatePreferences({
                        indicatorSettings: {
                          ...preferences.indicatorSettings,
                          supertrendMultiplier: Number(e.target.value) || 3,
                        },
                      })
                    }
                  />
                </div>
              </div>
            </div>
          </Card>

          <NotificationSettingsPanel
            prefs={preferences.notificationPrefs}
            apiBaseUrl={effectiveEndpoint}
            workerBaseUrl={preferences.workerBaseUrl}
            onChangePrefs={(next) => onUpdatePreferences({ notificationPrefs: next })}
          />
        </>
      ) : null}

      {/* TAB 5: DATA BACKUP, IMPORT/EXPORT & APPLICATION VERSION */}
      {activeTab === 'backup_version' ? (
        <div className="grid-auto-2">
          <Card
            title="Data Backup & Import / Export"
            subtitle="All watchlists, custom scans, drawings, signals, paper positions, orders, trade journal, saved option spreads, backtests, and alerts live safely in IndexedDB."
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => void handleExportBackup()}>
                  <Download size={14} />
                  Export Full JSON Backup
                </button>
                <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={14} />
                  Import JSON Backup
                </button>
                <button type="button" className="btn" onClick={() => void handleExportJournalCsv()}>
                  <FileSpreadsheet size={14} />
                  Export Journal CSV
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onResetPreferences();
                    setBackupNotice('UI preferences reset to clean defaults (your IndexedDB watchlists, trades & alerts are untouched).');
                  }}
                >
                  <RotateCcw size={14} />
                  Reset UI Prefs
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleImportBackup(e)}
                />
              </div>

              {backupNotice ? (
                <div className="disclaimer-strip" style={{ fontSize: 12 }}>
                  <span>{backupNotice}</span>
                </div>
              ) : null}

              <div>
                <div className="kv-row">
                  <span className="kv-label">Watchlists / Index Cards / Drawings</span>
                  <span className="kv-value mono">
                    {storeCounts.watchlists ?? 0} / {storeCounts.indexCards ?? 0} / {storeCounts.chartDrawings ?? 0}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Paper Positions / Orders / Trade Journal</span>
                  <span className="kv-value mono">
                    {storeCounts.paperPositions ?? 0} / {storeCounts.paperOrders ?? 0} / {storeCounts.tradeJournal ?? 0}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Alerts / Alert Logs / Backtests (Single &amp; Portfolio)</span>
                  <span className="kv-value mono">
                    {storeCounts.alerts ?? 0} / {storeCounts.alertHistory ?? 0} / {(storeCounts.backtestRuns ?? 0) + (storeCounts.portfolioBacktestRuns ?? 0)}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Auto Queue / Exec Log / 14-State / Live Log</span>
                  <span className="kv-value mono">
                    {storeCounts.autoTradingQueue ?? 0} / {storeCounts.autoExecutionLog ?? 0} / {storeCounts.autoLifecycleLog ?? 0} / {storeCounts.liveExecutionLog ?? 0}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Application Version & PWA Metadata">
            <div className="kv-row">
              <span className="kv-label">Application Version</span>
              <span className="kv-value mono">v{APP_CONFIG.version}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">IndexedDB Schema</span>
              <span className="kv-value mono">
                {DB_NAME} (v{DB_SCHEMA_VERSION})
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Timezone / Date Standard</span>
              <span className="kv-value mono">
                {APP_CONFIG.timezone} ({APP_CONFIG.dateFormat})
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Trading Safety Default</span>
              <span className="kv-value mono">PAPER TRADING (Live Disabled Until Broker Auth)</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">PWA Install Status</span>
              <span className="kv-value">
                {pwa.isStandalone
                  ? 'Installed (Standalone)'
                  : pwa.canInstall
                  ? 'Ready to Install'
                  : 'Open over HTTPS or localhost to install'}
              </span>
            </div>
          </Card>
        </div>
      ) : null}

      {/* TAB 6: PHASE 8D API HEALTH MONITOR */}
      {activeTab === 'api_health' ? (
        <ApiHealthMonitorPanel
          apiHealth={apiHealth}
          workerBaseUrl={preferences.workerBaseUrl}
          checking={checkingHealth}
          onRefresh={onRefreshHealth}
        />
      ) : null}

      {/* TAB 7: PHASE 9 QA & ACCEPTANCE SUITE */}
      {activeTab === 'qa_suite' ? <SystemQaSuitePanel /> : null}

      {/* TAB 8: PHASE 0 SYSTEM DIAGNOSTICS SUITE */}
      {activeTab === 'diagnostics' ? (
        <SystemDiagnosticsPage
          sessionInfo={sessionInfo}
          apiHealth={apiHealth}
          checkingHealth={checkingHealth}
          onRefreshHealth={onRefreshHealth}
          theme={preferences.theme}
          isOnline={isOnline}
          pwa={pwa}
          onNavigate={onNavigate}
        />
      ) : null}
    </div>
  );
};
