import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Database, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import { APP_CONFIG, NAVIGATION_ITEMS } from '../config/appConfig';
import { formatIstTimestamp } from '../config/marketHours';
import { PwaLifecycleState } from '../hooks/usePwaLifecycle';
import { errorService, AppErrorRecord } from '../services/errorService';
import { marketDataManager } from '../services/marketData';
import { DB_NAME, DB_SCHEMA_VERSION, indexedDbService } from '../services/storage';
import { ApiHealthSnapshot, MarketSessionInfo, NormalizedCandle } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { ThemeMode } from '../types/preferences';
import { BaseChart, ChartSeriesType } from '../components/common/BaseChart';
import { Card } from '../components/common/Card';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { Modal } from '../components/common/Modal';
import { StatusBadge } from '../components/common/StatusBadge';

interface SystemDiagnosticsPageProps {
  sessionInfo: MarketSessionInfo;
  apiHealth: ApiHealthSnapshot;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
  theme: ThemeMode;
  isOnline: boolean;
  pwa: PwaLifecycleState;
  onNavigate: (route: NavRouteId) => void;
}

interface ModuleStatusRow {
  id: NavRouteId;
  name: string;
  phase: number;
  status: 'READY (PHASE 0)' | 'SCHEDULED';
  purpose: string;
}

function generateLabeledDemoCandles(): NormalizedCandle[] {
  // Explicitly labeled DEMO synthetic series ONLY for verifying BaseChart rendering in Phase 0
  const baseTime = Math.floor(Date.now() / 1000) - 60 * 300;
  const candles: NormalizedCandle[] = [];
  let lastClose = 1000;
  for (let i = 0; i < 60; i += 1) {
    const wave = Math.sin(i / 5) * 4.5 + (i % 3 === 0 ? 2.1 : -1.4);
    const open = Number(lastClose.toFixed(2));
    const close = Number((open + wave).toFixed(2));
    const high = Number((Math.max(open, close) + 3.2).toFixed(2));
    const low = Number((Math.min(open, close) - 2.8).toFixed(2));
    candles.push({
      time: baseTime + i * 300,
      open,
      high,
      low,
      close,
      volume: 10000 + i * 250,
    });
    lastClose = close;
  }
  return candles;
}

export const SystemDiagnosticsPage: React.FC<SystemDiagnosticsPageProps> = ({
  sessionInfo,
  apiHealth,
  checkingHealth,
  onRefreshHealth,
  theme,
  isOnline,
  pwa,
  onNavigate,
}) => {
  const [dbStatus, setDbStatus] = useState<{ ready: boolean; counts: Record<string, number> }>({
    ready: false,
    counts: {},
  });
  const [chartSeriesType, setChartSeriesType] = useState<ChartSeriesType>('candlestick');
  const [showDemoChart, setShowDemoChart] = useState(false);
  const [probeMessage, setProbeMessage] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [errors, setErrors] = useState<AppErrorRecord[]>(() => errorService.getErrors());

  useEffect(() => {
    const unsub = errorService.subscribe(setErrors);
    void (async () => {
      try {
        await indexedDbService.initialize();
        const counts = await indexedDbService.getStoreCounts();
        setDbStatus({ ready: true, counts });
      } catch (err) {
        errorService.report('STORAGE', err, 'IndexedDB initialization check');
      }
    })();
    return unsub;
  }, []);

  const demoCandles = useMemo(() => (showDemoChart ? generateLabeledDemoCandles() : []), [showDemoChart]);

  const moduleRows: ModuleStatusRow[] = useMemo(
    () =>
      NAVIGATION_ITEMS.map((item) => ({
        id: item.id,
        name: item.label,
        phase: item.phase,
        status: item.phase === 0 ? 'READY (PHASE 0)' : 'SCHEDULED',
        purpose: item.description,
      })),
    []
  );

  const columns: DataTableColumn<ModuleStatusRow>[] = [
    {
      key: 'name',
      header: 'Module',
      sortable: true,
      sortValue: (row) => row.name,
      render: (row) => <strong>{row.name}</strong>,
    },
    {
      key: 'phase',
      header: 'Phase',
      sortable: true,
      sortValue: (row) => row.phase,
      render: (row) => <span className="mono">Phase {row.phase}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      render: (row) => (
        <StatusBadge
          label={row.status}
          tone={row.status === 'READY (PHASE 0)' ? 'positive' : 'neutral'}
        />
      ),
    },
    {
      key: 'purpose',
      header: 'Scope',
      render: (row) => <span style={{ color: 'var(--text-secondary)' }}>{row.purpose}</span>,
    },
  ];

  const handleAdapterProbe = async () => {
    setProbing(true);
    setProbeMessage(null);
    try {
      const quote = await marketDataManager.getQuote('NIFTY 50');
      setProbeMessage(`Adapter returned ${quote.symbol}: ${quote.lastPrice} (${quote.freshness})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Adapter probe failed';
      setProbeMessage(`Honest adapter response: ${msg}`);
    } finally {
      setProbing(false);
    }
  };

  const handleWriteDbTest = async () => {
    try {
      await indexedDbService.saveWatchlist({
        id: `phase0-check-${Date.now()}`,
        name: `Verification Watchlist`,
        symbols: ['NIFTY 50', 'BANKNIFTY'],
        updatedAt: new Date().toISOString(),
      });
      const counts = await indexedDbService.getStoreCounts();
      setDbStatus({ ready: true, counts });
    } catch (err) {
      errorService.report('STORAGE', err, 'IndexedDB write verification');
    }
  };

  return (
    <>
      <Card
        title="Phase 0 — Workstation Foundation & Architecture Verification"
        subtitle="Core infrastructure is active. Market feeds, index cards, and strategies begin in Phase 1 after Phase 0 sign-off."
        headerRight={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => setModalOpen(true)}>
              Test Modal
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('settings')}>
              Open Settings
            </button>
          </div>
        }
      >
        <div className="grid-auto-3">
          <div style={{ padding: 12, border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong>IST Market Session Engine</strong>
              <StatusBadge
                label={sessionInfo.session}
                tone={sessionInfo.isTradingOpen ? 'positive' : 'neutral'}
              />
            </div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 600 }}>
              {sessionInfo.istTimeFormatted}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              {sessionInfo.istDateFormatted} · {sessionInfo.detail}
            </div>
          </div>

          <div style={{ padding: 12, border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong>Backend &amp; API Health</strong>
              <StatusBadge
                label={apiHealth.status}
                tone={
                  apiHealth.status === 'ONLINE'
                    ? 'positive'
                    : apiHealth.status === 'DEGRADED'
                    ? 'warning'
                    : 'negative'
                }
              />
            </div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
              {apiHealth.apiBaseUrl || 'No API URL configured'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              {apiHealth.lastError || `Latency: ${apiHealth.latencyMs ?? '-'} ms`}
            </div>
          </div>

          <div style={{ padding: 12, border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong>PWA &amp; IndexedDB Storage</strong>
              <StatusBadge label={dbStatus.ready ? 'READY' : 'INIT'} tone={dbStatus.ready ? 'positive' : 'warning'} />
            </div>
            <div className="mono" style={{ fontSize: 12 }}>
              DB: {DB_NAME} (v{DB_SCHEMA_VERSION})
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Network: {isOnline ? 'Online' : 'Offline'} · Mode: {pwa.isStandalone ? 'Standalone PWA' : 'Browser'} ·
              Watchlists: {dbStatus.counts.watchlists ?? 0}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid-auto-2">
        <Card
          title="Reusable Chart Component Verification (lightweight-charts)"
          subtitle="Defaults to empty state when no live candles exist. Use the DEMO toggle solely to test rendering, crosshair, zoom and fullscreen."
          headerRight={
            <button
              type="button"
              className={`btn btn-sm ${showDemoChart ? 'btn-primary' : ''}`}
              onClick={() => setShowDemoChart((v) => !v)}
            >
              {showDemoChart ? 'Clear DEMO Series' : 'Load DEMO Test Series'}
            </button>
          }
        >
          <BaseChart
            title={showDemoChart ? 'SYNTHETIC TEST SERIES (NOT MARKET DATA)' : 'Main Market Chart Slot'}
            candles={demoCandles}
            freshness={showDemoChart ? 'DEMO' : 'UNAVAILABLE'}
            theme={theme}
            height={280}
            seriesType={chartSeriesType}
            onSeriesTypeChange={setChartSeriesType}
          />
        </Card>

        <Card
          title="Market-Data Adapter & Storage Checks"
          subtitle="Verify honest error handling (never fabricates quotes) and non-destructive IndexedDB persistence."
          headerRight={
            <button type="button" className="btn btn-sm" onClick={onRefreshHealth} disabled={checkingHealth}>
              <RefreshCw size={13} />
              Re-check API
            </button>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void handleAdapterProbe()}
                disabled={probing}
              >
                <Play size={13} />
                Probe NIFTY 50 Quote Adapter
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void handleWriteDbTest()}>
                <Database size={13} />
                Test IndexedDB Write
              </button>
            </div>

            {probeMessage ? (
              <div
                style={{
                  padding: 10,
                  borderRadius: 6,
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12,
                }}
              >
                {probeMessage}
              </div>
            ) : null}

            <div>
              <div className="kv-row">
                <span className="kv-label">Active Provider Adapter</span>
                <span className="kv-value mono">{marketDataManager.getActiveProvider()}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Last Health Check</span>
                <span className="kv-value mono">{formatIstTimestamp(apiHealth.lastCheckedAt)}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Watchlists / Trades / Journal / Alerts</span>
                <span className="kv-value mono">
                  {dbStatus.counts.watchlists ?? 0} / {dbStatus.counts.paperTrades ?? 0} /{' '}
                  {dbStatus.counts.tradeJournal ?? 0} / {dbStatus.counts.alerts ?? 0}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Captured App Errors</span>
                <span className="kv-value mono">{errors.length}</span>
              </div>
            </div>

            {errors.length > 0 ? (
              <div
                style={{
                  padding: 10,
                  borderRadius: 6,
                  background: 'var(--market-down-bg)',
                  border: '1px solid var(--market-down-border)',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <ShieldAlert size={13} /> Latest Error Log
                  </strong>
                  <button type="button" className="btn btn-sm" onClick={() => errorService.clear()}>
                    Clear
                  </button>
                </div>
                <div className="mono">{errors[0].source}: {errors[0].message}</div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--market-up)' }}>
                <CheckCircle2 size={14} /> No unhandled application errors recorded.
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card
        title="Workstation Navigation & Phase Execution Registry"
        subtitle="Click any row to test responsive route transitions across all 12 navigation modules."
      >
        <DataTable
          columns={columns}
          rows={moduleRows}
          rowKey={(row) => row.id}
          onRowClick={(row) => onNavigate(row.id)}
        />
      </Card>

      <Modal isOpen={modalOpen} title="Reusable Modal Verification" onClose={() => setModalOpen(false)} size="sm">
        <p style={{ marginTop: 0, color: 'var(--text-secondary)' }}>
          The shared Modal component supports Escape key dismissal, backdrop click closing, keyboard focus containment,
          and responsive sizing across desktop and Android screens.
        </p>
        <div className="kv-row">
          <span className="kv-label">Application Version</span>
          <span className="kv-value mono">{APP_CONFIG.version}</span>
        </div>
        <div className="kv-row">
          <span className="kv-label">Default Trading Mode</span>
          <span className="kv-value mono">{APP_CONFIG.safety.defaultTradingMode}</span>
        </div>
      </Modal>
    </>
  );
};
