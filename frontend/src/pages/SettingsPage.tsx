import React, { useRef, useState } from 'react';
import { Activity, Download, FlaskConical, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { formatIstTimestamp } from '../config/marketHours';
import { PwaLifecycleState } from '../hooks/usePwaLifecycle';
import { indexedDbService } from '../services/storage';
import { ApiHealthSnapshot, MarketSessionInfo, ProviderHealth, Timeframe } from '../types/market';
import { OptionChainSourceMode } from '../types/options';
import { NavRouteId } from '../types/navigation';
import { StorageBackupPayload, UserPreferences } from '../types/preferences';
import { Card } from '../components/common/Card';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { SystemDiagnosticsPage } from './SystemDiagnosticsPage';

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
  const [apiUrlInput, setApiUrlInput] = useState(preferences.apiBaseUrlOverride);
  const [workerUrlInput, setWorkerUrlInput] = useState(preferences.workerBaseUrl);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveApiUrl = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePreferences({ apiBaseUrlOverride: apiUrlInput.trim(), workerBaseUrl: workerUrlInput.trim().replace(/\/+$/, '') });
    window.setTimeout(() => onRefreshHealth(), 50);
  };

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
        `Exported backup (${payload.stores.watchlists.length} watchlists, ${
          payload.stores.indexCards?.length ?? 0
        } index cards, ${payload.stores.fiiDiiEntries?.length ?? 0} FII/DII logs).`
      );
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StorageBackupPayload;
      const result = await indexedDbService.importBackup(parsed);
      setBackupNotice(`Restored ${result.restoredRecords} records cleanly into IndexedDB.`);
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Backup import failed.');
    } finally {
      event.target.value = '';
    }
  };

  const providerColumns: DataTableColumn<ProviderHealth>[] = [
    {
      key: 'name',
      header: 'Provider',
      render: (p) => <strong>{p.name}</strong>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => (
        <StatusBadge
          label={p.status}
          tone={p.status === 'CONNECTED' ? 'positive' : p.status === 'DEGRADED' ? 'warning' : 'neutral'}
        />
      ),
    },
    {
      key: 'freshnessCapability',
      header: 'Feed Type',
      render: (p) => (
        <StatusBadge label={p.freshnessCapability} tone={p.freshnessCapability === 'LIVE' ? 'info' : 'warning'} />
      ),
    },
    {
      key: 'lastSuccessfulUpdate',
      header: 'Last Update (IST)',
      render: (p) => <span className="mono">{formatIstTimestamp(p.lastSuccessfulUpdate)}</span>,
    },
    {
      key: 'lastError',
      header: 'Diagnostic / Notes',
      render: (p) => <span style={{ color: 'var(--text-secondary)' }}>{p.lastError || p.notes}</span>,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${!showDiagnostics ? 'btn-primary' : ''}`}
          onClick={() => setShowDiagnostics(false)}
        >
          Configuration &amp; Backup
        </button>
        <button
          type="button"
          className={`btn btn-sm ${showDiagnostics ? 'btn-primary' : ''}`}
          onClick={() => setShowDiagnostics(true)}
        >
          <Activity size={13} />
          System Diagnostics (Phase 0 Suite)
        </button>
      </div>

      {showDiagnostics ? (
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
      ) : (
        <>
          <div className="grid-auto-2">
            <Card
              title="Backend & Data Provider Configuration"
              subtitle="API keys and broker tokens stay strictly on the Node.js backend — never in browser storage or GitHub."
            >
              <form onSubmit={handleSaveApiUrl} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label htmlFor="api-url" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Backend API Base URL
                  </label>
                  <input
                    id="api-url"
                    className="input mono"
                    type="url"
                    placeholder={APP_CONFIG.defaultApiBaseUrl}
                    value={apiUrlInput}
                    onChange={(e) => setApiUrlInput(e.target.value)}
                  />
                  <small style={{ color: 'var(--text-muted)' }}>
                    Leave blank to use default build URL ({APP_CONFIG.defaultApiBaseUrl || 'not set'}).
                  </small>
                </div>

                <div>
                  <label htmlFor="worker-url" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Cloudflare Worker URL (All-Stocks Option Chain)
                  </label>
                  <input
                    id="worker-url"
                    className="input mono"
                    type="url"
                    placeholder="https://imw-option-chain-worker.your-name.workers.dev"
                    value={workerUrlInput}
                    onChange={(e) => setWorkerUrlInput(e.target.value)}
                  />
                  <small style={{ color: 'var(--text-muted)' }}>
                    Deploy <code>worker/option-chain-worker.js</code> with <code>UPSTOX_ACCESS_TOKEN</code> secret for serverless all-stocks F&amp;O chains.
                  </small>
                </div>

                <div>
                  <label htmlFor="oc-source-select" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Option Chain Data Source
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

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary">
                    Save Endpoint
                  </button>
                  <button type="button" className="btn" onClick={onRefreshHealth} disabled={checkingHealth}>
                    <RefreshCw size={14} />
                    Test Connection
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
              </form>
            </Card>

            <Card
              title="Workstation Preferences & Local Backup"
              subtitle="Preferences are stored in LocalStorage; index cards, FII/DII logs, watchlists and trades live in IndexedDB."
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label htmlFor="theme-select" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Interface Theme (Light Default)
                  </label>
                  <select
                    id="theme-select"
                    className="select"
                    value={preferences.theme}
                    onChange={(e) => onUpdatePreferences({ theme: e.target.value === 'dark' ? 'dark' : 'light' })}
                  >
                    <option value="light">Light (Default Workstation)</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="tf-select" style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>
                    Default Chart Timeframe
                  </label>
                  <select
                    id="tf-select"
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

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                  <button type="button" className="btn btn-primary" onClick={() => void handleExportBackup()}>
                    <Download size={14} />
                    Export JSON Backup
                  </button>
                  <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={14} />
                    Import Backup
                  </button>
                  <button type="button" className="btn" onClick={onResetPreferences}>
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
                  <div style={{ fontSize: 12, color: 'var(--status-info)' }}>{backupNotice}</div>
                ) : null}
              </div>
            </Card>
          </div>

          <Card
            title="API & Data Provider Health Monitor"
            subtitle="Never silently replaces failed live feeds with synthetic data."
            headerRight={
              <StatusBadge
                label={`Backend: ${apiHealth.status}`}
                tone={
                  apiHealth.status === 'ONLINE'
                    ? 'positive'
                    : apiHealth.status === 'DEGRADED'
                    ? 'warning'
                    : 'negative'
                }
              />
            }
          >
            <DataTable
              columns={providerColumns}
              rows={apiHealth.providers}
              rowKey={(p) => p.id}
              emptyTitle="Backend Not Reachable"
              emptyDescription={
                apiHealth.lastError ||
                'Start the Node.js backend locally (`npm run dev:backend`) or configure its deployed HTTPS URL above.'
              }
            />
          </Card>

          <Card title="Application & PWA Metadata">
            <div className="kv-row">
              <span className="kv-label">Version</span>
              <span className="kv-value mono">{APP_CONFIG.version}</span>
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
        </>
      )}
    </div>
  );
};
