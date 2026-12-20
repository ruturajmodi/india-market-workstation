import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Info,
  RefreshCw,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { formatIstTimestamp } from '../config/marketHours';
import { STRATEGY_LIBRARY } from '../config/strategyLibrary';
import { useSignalEngine } from '../hooks/useSignalEngine';
import { ApiHealthSnapshot, MarketSessionInfo, Timeframe } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { SignalDirection, StrategyId, TradingSignal } from '../types/signals';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingState } from '../components/common/LoadingState';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';
import { SignalCard } from '../components/signals/SignalCard';
import { SignalDetailModal } from '../components/signals/SignalDetailModal';
import { StrategyLibraryPanel } from '../components/signals/StrategyLibraryPanel';

type SignalsFeedTab =
  | 'latest'
  | 'active'
  | 'provisional'
  | 'triggered'
  | 'invalidated'
  | 'completed'
  | 'rejected'
  | 'library';

interface SignalsPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  onOpenSignalChart: (signal: TradingSignal) => void;
  onPaperTradeSignal: (signal: TradingSignal) => void;
  onNavigate: (route: NavRouteId) => void;
}

export const SignalsPage: React.FC<SignalsPageProps> = ({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  apiHealth,
  isOnline,
  onOpenSignalChart,
  onPaperTradeSignal,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<SignalsFeedTab>('latest');
  const [instrumentFilter, setInstrumentFilter] = useState<'ALL' | 'SPOT_INDEX' | 'STOCK'>('ALL');
  const [strategyFilter, setStrategyFilter] = useState<'ALL' | StrategyId>('ALL');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | SignalDirection>('ALL');
  const [minScoreStr, setMinScoreStr] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [auditSignal, setAuditSignal] = useState<TradingSignal | null>(null);

  const {
    dataset,
    buckets,
    loading,
    error,
    transitionSignal,
    deleteTrackedSignal,
    clearTrackedHistory,
    refresh,
  } = useSignalEngine({
    timeframe: preferences.defaultTimeframe,
    sessionInfo,
    config: preferences.signalEngineConfig,
    demoMode: preferences.demoModeEnabled,
    isOnline,
    activeProvider: preferences.activeProvider,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride || preferences.workerBaseUrl,
  });

  const freshness = dataset?.freshness || (preferences.demoModeEnabled ? 'DEMO' : 'UNAVAILABLE');

  const rawTabList: TradingSignal[] = useMemo(() => {
    switch (activeTab) {
      case 'latest':
        // Strictly CONFIRMED latest signals only — NEVER mixed with provisional alerts
        return buckets.confirmedFresh;
      case 'active':
        return buckets.activeSetups;
      case 'provisional':
        return buckets.provisional;
      case 'triggered':
        return buckets.triggered;
      case 'invalidated':
        return buckets.invalidated;
      case 'completed':
        return buckets.completed;
      case 'rejected':
        return buckets.rejected;
      default:
        return [];
    }
  }, [activeTab, buckets]);

  const filteredSignals = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const minScore = minScoreStr !== '' ? Number(minScoreStr) : null;

    return rawTabList.filter((s) => {
      if (instrumentFilter === 'SPOT_INDEX' && !s.isSpotIndex) return false;
      if (instrumentFilter === 'STOCK' && s.isSpotIndex) return false;
      if (strategyFilter !== 'ALL' && s.strategyId !== strategyFilter) return false;
      if (directionFilter !== 'ALL' && s.direction !== directionFilter) return false;
      if (minScore !== null && Number.isFinite(minScore) && s.qualityScore < minScore) return false;
      if (
        q &&
        !s.symbol.includes(q) &&
        !s.strategyName.toUpperCase().includes(q) &&
        !s.sectorName.toUpperCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rawTabList, instrumentFilter, strategyFilter, directionFilter, minScoreStr, searchQuery]);

  const spotIndexCount = useMemo(
    () => rawTabList.filter((s) => s.isSpotIndex).length,
    [rawTabList]
  );
  const stockSignalCount = rawTabList.length - spotIndexCount;

  const tabMeta: Array<{ id: SignalsFeedTab; label: string; count?: number }> = [
    { id: 'latest', label: 'Latest Confirmed', count: buckets.confirmedFresh.length },
    { id: 'active', label: 'Active Setups', count: buckets.activeSetups.length },
    { id: 'provisional', label: 'Provisional Alerts', count: buckets.provisional.length },
    { id: 'triggered', label: 'Triggered Entries', count: buckets.triggered.length },
    { id: 'invalidated', label: 'Invalidated', count: buckets.invalidated.length },
    { id: 'completed', label: 'Completed', count: buckets.completed.length },
    { id: 'rejected', label: 'Rejected', count: buckets.rejected.length },
    { id: 'library', label: 'Strategy Library (11)' },
  ];

  const trackedTabs = new Set<SignalsFeedTab>(['triggered', 'invalidated', 'completed']);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Action Bar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge
            label={
              preferences.demoModeEnabled
                ? 'DEMO PREVIEW MODE'
                : `PROVIDER: ${preferences.activeProvider.toUpperCase()}`
            }
            tone={preferences.demoModeEnabled ? 'warning' : apiHealth.status === 'ONLINE' ? 'positive' : 'neutral'}
          />
          <StatusBadge label={`TF: ${preferences.defaultTimeframe}`} tone="info" />
          <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />
          {dataset && dataset.available ? (
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Evaluated {dataset.scannedCount} instruments (Spot Indices + Stocks) · {formatIstTimestamp(dataset.lastUpdated)}
            </span>
          ) : error ? (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{error}</span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
            onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
          >
            <FlaskConical size={13} />
            {preferences.demoModeEnabled ? 'Exit DEMO Mode' : 'Preview DEMO Data'}
          </button>

          <button type="button" className="btn btn-sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={13} />
            Re-evaluate
          </button>

          <button type="button" className="btn btn-sm" onClick={() => onNavigate('settings')}>
            <Settings size={13} />
            Providers
          </button>
        </div>
      </div>

      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO SIGNAL ENGINE ACTIVE:</strong> Signals, quality scores, ATR stops, targets, and rejection logs are computed deterministically on synthetic DEMO histories across 5 Spot Indices (NIFTY 50, BANK NIFTY, SENSEX, FINNIFTY, MIDCAP NIFTY) + 64 NSE stocks. Switch off DEMO Mode with a live Upstox/Yahoo backend for real market signals.
          </span>
        </div>
      ) : null}

      {/* Summary KPI Bar */}
      <div className="signal-kpi-strip">
        <div className="metric-box">
          <span className="metric-label">Confirmed Trade Setups</span>
          <strong className="metric-value mono text-up">{buckets.confirmedFresh.length}</strong>
          <span className="metric-sub">Passed all 9 mandatory gates</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Provisional Early Alerts</span>
          <strong className="metric-value mono" style={{ color: 'var(--status-warn)' }}>
            {buckets.provisional.length}
          </strong>
          <span className="metric-sub">Unconfirmed — strictly separated</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Triggered / Completed</span>
          <strong className="metric-value mono" style={{ color: 'var(--status-info)' }}>
            {buckets.triggered.length} / {buckets.completed.length}
          </strong>
          <span className="metric-sub">Tracked persistently in IndexedDB</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Rejected by Risk Gates</span>
          <strong className="metric-value mono text-down">{buckets.rejected.length}</strong>
          <span className="metric-sub">Filtered for SL, R:R, extension or S/R</span>
        </div>
      </div>

      {/* Spot Index vs Stock Quick Filter Strip */}
      <div className="filter-pill-row" role="group" aria-label="Instrument Type Filter">
        <button
          type="button"
          className={`filter-pill ${instrumentFilter === 'ALL' ? 'active' : ''}`}
          onClick={() => setInstrumentFilter('ALL')}
        >
          All Signals ({rawTabList.length})
        </button>
        <button
          type="button"
          className={`filter-pill ${instrumentFilter === 'SPOT_INDEX' ? 'active' : ''}`}
          onClick={() => setInstrumentFilter('SPOT_INDEX')}
        >
          Spot Indices Only ({spotIndexCount})
        </button>
        <button
          type="button"
          className={`filter-pill ${instrumentFilter === 'STOCK' ? 'active' : ''}`}
          onClick={() => setInstrumentFilter('STOCK')}
        >
          Stocks Only ({stockSignalCount})
        </button>
      </div>

      {/* Main Feed Navigation Tabs */}
      <div className="filter-pill-row" role="tablist" aria-label="Signal Lifecycle Buckets">
        {tabMeta.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`filter-pill ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.count !== undefined ? (
              <span className="mono" style={{ marginLeft: 5, opacity: 0.85 }}>
                ({tab.count})
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {activeTab === 'library' ? (
        <StrategyLibraryPanel
          config={preferences.signalEngineConfig}
          onChangeConfig={(next) => onUpdatePreferences({ signalEngineConfig: next })}
        />
      ) : (
        <>
          {/* Filter Controls Bar */}
          <Card>
            <div className="scanner-controls-grid">
              <div className="control-field">
                <label>Signal Timeframe</label>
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
                <label>Strategy (11 Independent)</label>
                <select
                  className="select"
                  value={strategyFilter}
                  onChange={(e) => setStrategyFilter(e.target.value as 'ALL' | StrategyId)}
                >
                  <option value="ALL">All Enabled Strategies</option>
                  {STRATEGY_LIBRARY.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="control-field">
                <label>Direction &amp; Min Quality Score</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 6 }}>
                  <select
                    className="select"
                    value={directionFilter}
                    onChange={(e) => setDirectionFilter(e.target.value as 'ALL' | SignalDirection)}
                  >
                    <option value="ALL">All Directions</option>
                    <option value="BULLISH">Bullish Only</option>
                    <option value="BEARISH">Bearish Only</option>
                  </select>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Min Q"
                    value={minScoreStr}
                    onChange={(e) => setMinScoreStr(e.target.value)}
                  />
                </div>
              </div>

              <div className="control-field">
                <label>Search Symbol / Strategy</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <div className="search-input-wrap" style={{ flex: 1, minWidth: 120 }}>
                    <Search size={13} className="search-icon" />
                    <input
                      className="input search-input"
                      type="search"
                      placeholder="e.g. RELIANCE, VWAP..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  {trackedTabs.has(activeTab) && rawTabList.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void clearTrackedHistory()}
                      title="Clear all persisted tracked signals"
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </Card>

          {/* Strict Separation Callouts */}
          {activeTab === 'provisional' ? (
            <div className="demo-callout" role="status">
              <Info size={15} style={{ flexShrink: 0 }} />
              <span>
                <strong>PROVISIONAL EARLY ALERTS (UNCONFIRMED):</strong> These setups triggered a strategy condition and passed hard safety gates, but are still awaiting volume confirmation or higher confluence score (&ge; {preferences.signalEngineConfig.minConfirmedScore}/100). Never mix provisional alerts with confirmed trade opportunities.
              </span>
            </div>
          ) : (
            <div className="disclaimer-strip">
              <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Quality Score (0–100) reflects transparent multi-factor rule alignment across 10 pillars and is{' '}
                <strong>never a probability of profit</strong>. Clicking any signal opens its stock chart, Entry/SL/Target overlays, and complete strategy playbook.
              </span>
            </div>
          )}

          {/* Signal Feed List */}
          {loading ? (
            <Card>
              <LoadingState lines={6} label="Evaluating 11 trading strategies" />
            </Card>
          ) : filteredSignals.length === 0 ? (
            <Card>
              <EmptyState
                title={
                  !dataset?.available && !trackedTabs.has(activeTab)
                    ? 'Signal Engine Awaiting Market Data'
                    : `No ${tabMeta.find((t) => t.id === activeTab)?.label || 'Signals'} Found`
                }
                description={
                  !dataset?.available && !trackedTabs.has(activeTab)
                    ? error ||
                      'Connect Upstox or Yahoo Finance in your backend `.env`, or click Preview DEMO Data to inspect all 11 independent strategies and rejection audits.'
                    : activeTab === 'triggered' || activeTab === 'completed' || activeTab === 'invalidated'
                    ? 'Use "Mark Triggered", "Complete", or "Invalidate" on any Confirmed setup to track its lifecycle persistently in IndexedDB.'
                    : 'No stocks currently satisfy the active strategy, direction, and quality filters in this bucket.'
                }
              />
            </Card>
          ) : (
            <div className="signals-feed-grid">
              {filteredSignals.map((sig) => (
                <SignalCard
                  key={sig.id}
                  signal={sig}
                  isTracked={trackedTabs.has(activeTab) || activeTab === 'active'}
                  onOpenChart={onOpenSignalChart}
                  onPaperTrade={onPaperTradeSignal}
                  onInspectAudit={setAuditSignal}
                  onTransition={(s, next, note) => void transitionSignal(s, next, note)}
                  onDelete={(id) => void deleteTrackedSignal(id)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <SignalDetailModal
        signal={auditSignal}
        onClose={() => setAuditSignal(null)}
        onOpenChart={onOpenSignalChart}
      />
    </div>
  );
};
