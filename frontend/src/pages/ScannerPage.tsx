import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  FlaskConical,
  RefreshCw,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import { SCANNER_FILTER_CATALOG } from '../config/appConfig';
import { formatIstTimestamp } from '../config/marketHours';
import { useScannerData } from '../hooks/useScannerData';
import {
  ApiHealthSnapshot,
  CustomScannerCondition,
  SavedCustomScan,
  ScannerEvaluatedRow,
  ScannerFilterId,
  Timeframe,
} from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { formatIndianVolume } from '../utils/heatmapAnalytics';
import { matchesCustomConditions } from '../utils/scannerEngine';
import { Card } from '../components/common/Card';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';
import { CustomConditionBuilder } from '../components/scanner/CustomConditionBuilder';
import { PredefinedFiltersBar } from '../components/scanner/PredefinedFiltersBar';
import { ScannerControlValues, ScannerControlsPanel } from '../components/scanner/ScannerControlsPanel';

interface ScannerPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  onOpenStockAnalysis: (symbol: string, source: 'scanner' | 'heatmap') => void;
  onNavigate: (route: NavRouteId) => void;
}

const DEFAULT_CONTROLS: ScannerControlValues = {
  universe: 'NIFTY_50',
  sectorId: 'ALL',
  watchlistId: 'ALL',
  fnoOnly: false,
  minPrice: '',
  maxPrice: '',
  minVolume: '',
  minVolRatio: '',
  minPct: '',
  maxPct: '',
  search: '',
};

const FILTER_LABEL_MAP = new Map(SCANNER_FILTER_CATALOG.map((f) => [f.id, f.label]));

export const ScannerPage: React.FC<ScannerPageProps> = ({
  preferences,
  onUpdatePreferences,
  apiHealth,
  isOnline,
  onOpenStockAnalysis,
  onNavigate,
}) => {
  const [controls, setControls] = useState<ScannerControlValues>(DEFAULT_CONTROLS);
  const [selectedFilters, setSelectedFilters] = useState<ScannerFilterId[]>([]);
  const [filterMatchMode, setFilterMatchMode] = useState<'ALL' | 'ANY'>('ALL');
  const [customConditions, setCustomConditions] = useState<CustomScannerCondition[]>([]);
  const [customLogic, setCustomLogic] = useState<'AND' | 'OR'>('AND');
  const [showCustomBuilder, setShowCustomBuilder] = useState(false);

  const {
    dataset,
    evaluatedRows,
    loading,
    error,
    watchlists,
    savedScans,
    saveCustomScan,
    deleteCustomScan,
    refresh,
  } = useScannerData({
    timeframe: preferences.defaultTimeframe,
    demoMode: preferences.demoModeEnabled,
    isOnline,
    activeProvider: preferences.activeProvider,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride || preferences.workerBaseUrl,
  });

  // Step 1: Apply universe, sector, F&O, watchlist, price, volume, % move & search controls
  const baseFilteredRows = useMemo(() => {
    const wl = controls.watchlistId !== 'ALL'
      ? watchlists.find((w) => w.id === controls.watchlistId)
      : undefined;
    const wlSet = wl ? new Set(wl.symbols.map((s) => s.toUpperCase())) : null;

    const minP = controls.minPrice !== '' ? Number(controls.minPrice) : null;
    const maxP = controls.maxPrice !== '' ? Number(controls.maxPrice) : null;
    const minVol = controls.minVolume !== '' ? Number(controls.minVolume) : null;
    const minVR = controls.minVolRatio !== '' ? Number(controls.minVolRatio) : null;
    const minPct = controls.minPct !== '' ? Number(controls.minPct) : null;
    const maxPct = controls.maxPct !== '' ? Number(controls.maxPct) : null;
    const q = controls.search.trim().toUpperCase();

    return evaluatedRows.filter((row) => {
      if (controls.universe !== 'ALL' && !row.universes.includes(controls.universe)) return false;
      if (controls.sectorId !== 'ALL' && row.sectorId !== controls.sectorId) return false;
      if (controls.fnoOnly && !row.isFno) return false;
      if (wlSet && !wlSet.has(row.symbol.toUpperCase())) return false;
      if (minP !== null && Number.isFinite(minP) && row.lastPrice < minP) return false;
      if (maxP !== null && Number.isFinite(maxP) && row.lastPrice > maxP) return false;
      if (minVol !== null && Number.isFinite(minVol) && row.volume < minVol) return false;
      if (minVR !== null && Number.isFinite(minVR) && row.volumeRatio < minVR) return false;
      if (minPct !== null && Number.isFinite(minPct) && row.changePercent < minPct) return false;
      if (maxPct !== null && Number.isFinite(maxPct) && row.changePercent > maxPct) return false;
      if (q && !row.symbol.includes(q) && !row.name.toUpperCase().includes(q) && !row.sectorName.toUpperCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [evaluatedRows, controls, watchlists]);

  // Step 2: Apply selected predefined filters + custom numeric conditions
  const finalRows = useMemo(() => {
    return baseFilteredRows
      .filter((row) => {
        if (selectedFilters.length > 0) {
          const matchedSet = new Set(row.matchedFilters);
          const ok =
            filterMatchMode === 'ALL'
              ? selectedFilters.every((f) => matchedSet.has(f))
              : selectedFilters.some((f) => matchedSet.has(f));
          if (!ok) return false;
        }
        if (customConditions.length > 0 && !matchesCustomConditions(row, customConditions, customLogic)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.matchedFilters.length - a.matchedFilters.length || Math.abs(b.changePercent) - Math.abs(a.changePercent));
  }, [baseFilteredRows, selectedFilters, filterMatchMode, customConditions, customLogic]);

  const handleToggleFilter = (id: ScannerFilterId) => {
    setSelectedFilters((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveScanPreset = async (name: string) => {
    await saveCustomScan({
      id: `scan-${Date.now()}`,
      name,
      selectedFilters,
      filterMatchMode,
      customConditions,
      customLogic,
      universe: controls.universe,
      sectorId: controls.sectorId,
      fnoOnly: controls.fnoOnly,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleLoadScanPreset = (scan: SavedCustomScan) => {
    setSelectedFilters(scan.selectedFilters);
    setFilterMatchMode(scan.filterMatchMode);
    setCustomConditions(scan.customConditions);
    setCustomLogic(scan.customLogic);
    setControls((prev) => ({
      ...prev,
      universe: scan.universe,
      sectorId: scan.sectorId,
      fnoOnly: scan.fnoOnly,
    }));
  };

  const freshness = dataset?.freshness || (preferences.demoModeEnabled ? 'DEMO' : 'UNAVAILABLE');

  const columns: DataTableColumn<ScannerEvaluatedRow>[] = [
    {
      key: 'symbol',
      header: 'Stock',
      sortable: true,
      sortValue: (r) => r.symbol,
      render: (r) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <strong>{r.symbol}</strong>
            {r.isFno ? <span className="mini-tag mono">F&amp;O</span> : null}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {r.sectorName.replace('NIFTY ', '')}
          </div>
        </div>
      ),
    },
    {
      key: 'lastPrice',
      header: 'LTP (₹)',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.lastPrice,
      render: (r) => (
        <span className="mono" style={{ fontWeight: 600 }}>
          {r.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      key: 'changePercent',
      header: '% Move',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.changePercent,
      render: (r) => (
        <span className={`mono ${r.changePercent >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {r.changePercent >= 0 ? '+' : ''}
          {r.changePercent.toFixed(2)}%
        </span>
      ),
    },
    {
      key: 'distVwapPct',
      header: 'vs VWAP',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.distVwapPct ?? -999,
      render: (r) =>
        r.distVwapPct !== null ? (
          <span className={`mono ${r.distVwapPct >= 0 ? 'text-up' : 'text-down'}`}>
            {r.distVwapPct >= 0 ? '+' : ''}
            {r.distVwapPct.toFixed(2)}%
          </span>
        ) : (
          <span className="mono" style={{ color: 'var(--text-muted)' }}>—</span>
        ),
    },
    {
      key: 'rsi14',
      header: 'RSI(14)',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.rsi14 ?? -1,
      render: (r) => (
        <span
          className={`mono ${
            r.rsi14 !== null && r.rsi14 >= 60 ? 'text-up' : r.rsi14 !== null && r.rsi14 <= 40 ? 'text-down' : ''
          }`}
        >
          {r.rsi14 !== null ? r.rsi14.toFixed(1) : '—'}
        </span>
      ),
    },
    {
      key: 'volumeRatio',
      header: 'Vol / Ratio',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.volumeRatio,
      render: (r) => (
        <div className="mono" style={{ textAlign: 'right' }}>
          <div>{formatIndianVolume(r.volume)}</div>
          <div style={{ fontSize: 10.5, color: r.volumeRatio >= 1.5 ? 'var(--status-warn)' : 'var(--text-muted)' }}>
            {r.volumeRatio.toFixed(2)}x avg
          </div>
        </div>
      ),
    },
    {
      key: 'relativeStrength',
      header: 'RS vs NIFTY',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.relativeStrength,
      render: (r) => (
        <span className={`mono ${r.relativeStrength >= 0 ? 'text-up' : 'text-down'}`}>
          {r.relativeStrength >= 0 ? '+' : ''}
          {r.relativeStrength.toFixed(2)}%
        </span>
      ),
    },
    {
      key: 'matches',
      header: 'Matched Conditions & Pattern',
      render: (r) => (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxWidth: 320 }}>
          {r.bullishPattern ? <StatusBadge label={r.bullishPattern} tone="positive" /> : null}
          {r.bearishPattern ? <StatusBadge label={r.bearishPattern} tone="negative" /> : null}
          {r.matchedFilters.slice(0, 4).map((fid) => (
            <span key={fid} className="mini-tag">
              {FILTER_LABEL_MAP.get(fid) || fid}
            </span>
          ))}
          {r.matchedFilters.length > 4 ? (
            <span className="mini-tag mono">+{r.matchedFilters.length - 4}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'bias',
      header: 'Bias',
      sortable: true,
      sortValue: (r) => r.signalBias,
      render: (r) => (
        <StatusBadge
          label={r.signalBias}
          tone={r.signalBias === 'BULLISH' ? 'positive' : r.signalBias === 'BEARISH' ? 'negative' : 'neutral'}
        />
      ),
    },
    {
      key: 'open',
      header: 'Analyze',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          className="btn btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            onOpenStockAnalysis(r.symbol, 'scanner');
          }}
        >
          Open <ArrowUpRight size={12} />
        </button>
      ),
    },
  ];

  const bullishCount = finalRows.filter((r) => r.signalBias === 'BULLISH').length;
  const bearishCount = finalRows.filter((r) => r.signalBias === 'BEARISH').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Toolbar */}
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
          <StatusBadge label={`Timeframe: ${preferences.defaultTimeframe}`} tone="info" />
          {dataset && dataset.available ? (
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Scanned {dataset.scannedCount} stocks · Updated {formatIstTimestamp(dataset.lastUpdated)}
            </span>
          ) : error ? (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{error}</span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${showCustomBuilder ? 'btn-primary' : ''}`}
            onClick={() => setShowCustomBuilder((v) => !v)}
          >
            <SlidersHorizontal size={13} />
            Custom Rules ({customConditions.length})
          </button>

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
            Rescan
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
            <strong>DEMO SCANNER ACTIVE:</strong> All 19 technical filters, ORB levels, VWAP/EMA crossovers, and candlestick patterns below are computed deterministically on synthetic DEMO OHLCV histories across 64 NSE stocks. Disable DEMO Mode with a configured Upstox/Yahoo backend for real market scans.
          </span>
        </div>
      ) : null}

      {/* Scanner Controls + Predefined 19 Filters + Custom Rule Builder */}
      <Card
        title="Opportunity Discovery Scanner"
        subtitle="Combine universe/price/volume controls with 19 predefined technical filters and custom numerical conditions."
        headerRight={<StatusBadge label={freshness} tone={freshnessToTone(freshness)} />}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <ScannerControlsPanel
            values={controls}
            timeframe={preferences.defaultTimeframe}
            watchlists={watchlists}
            onChange={(patch) => setControls((prev) => ({ ...prev, ...patch }))}
            onChangeTimeframe={(tf: Timeframe) => onUpdatePreferences({ defaultTimeframe: tf })}
            onReset={() => {
              setControls(DEFAULT_CONTROLS);
              setSelectedFilters([]);
              setCustomConditions([]);
            }}
          />

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
            <PredefinedFiltersBar
              baseRows={baseFilteredRows}
              selectedFilters={selectedFilters}
              matchMode={filterMatchMode}
              onToggleFilter={handleToggleFilter}
              onChangeMatchMode={setFilterMatchMode}
              onClearFilters={() => setSelectedFilters([])}
            />
          </div>

          {showCustomBuilder ? (
            <CustomConditionBuilder
              conditions={customConditions}
              logic={customLogic}
              savedScans={savedScans}
              onAddCondition={(cond) => setCustomConditions((prev) => [...prev, cond])}
              onRemoveCondition={(id) => setCustomConditions((prev) => prev.filter((c) => c.id !== id))}
              onChangeLogic={setCustomLogic}
              onSaveScanPreset={handleSaveScanPreset}
              onLoadScanPreset={handleLoadScanPreset}
              onDeleteScanPreset={deleteCustomScan}
            />
          ) : null}
        </div>
      </Card>

      {/* Scanner Results Table */}
      <Card
        title={`Scanner Matches (${finalRows.length} of ${baseFilteredRows.length} in Universe)`}
        subtitle="Click any stock row to launch its full Stock Analysis page on the exact same timeframe."
        headerRight={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <StatusBadge label={`${bullishCount} Bullish`} tone="positive" />
            <StatusBadge label={`${bearishCount} Bearish`} tone="negative" />
          </div>
        }
      >
        {!loading && evaluatedRows.length === 0 ? (
          <EmptyState
            title="Scanner Data Unavailable"
            description={
              error ||
              'Connect Upstox or Yahoo Finance in your backend `.env`, or click Preview DEMO Data to test all 19 technical scanner filters.'
            }
          />
        ) : (
          <DataTable
            columns={columns}
            rows={finalRows}
            rowKey={(r) => r.symbol}
            loading={loading}
            onRowClick={(r) => onOpenStockAnalysis(r.symbol, 'scanner')}
            emptyTitle="No Stocks Match Active Filter Stack"
            emptyDescription="Try switching from 'Match ALL' to 'Match ANY', relaxing price/volume ranges, or clearing one of the active technical filters."
          />
        )}
      </Card>
    </div>
  );
};
