import React, { useMemo, useState } from 'react';
import { AlertTriangle, FlaskConical, RefreshCw, Settings } from 'lucide-react';
import { useHeatmapData } from '../hooks/useHeatmapData';
import { ApiHealthSnapshot, HeatmapViewMode, TopMoverPanelConfig } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { StatusBadge } from '../components/common/StatusBadge';
import { SectorDrilldownPanel } from '../components/heatmap/SectorDrilldownPanel';
import { SectorTreemap } from '../components/heatmap/SectorTreemap';
import { StockHeatmapSection } from '../components/heatmap/StockHeatmapSection';
import { TopMoversStrip } from '../components/heatmap/TopMoversStrip';

interface HeatmapPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  onOpenStockAnalysis: (symbol: string) => void;
  onNavigate: (route: NavRouteId) => void;
}

export const HeatmapPage: React.FC<HeatmapPageProps> = ({
  preferences,
  onUpdatePreferences,
  apiHealth,
  isOnline,
  onOpenStockAnalysis,
  onNavigate,
}) => {
  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);

  const { snapshot, loading, error, watchlists, refresh } = useHeatmapData({
    demoMode: preferences.demoModeEnabled,
    isOnline,
    activeProvider: preferences.activeProvider,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride || preferences.workerBaseUrl,
  });

  const sectors = snapshot?.sectors || [];
  const stocks = snapshot?.stocks || [];
  const freshness = snapshot?.freshness || (preferences.demoModeEnabled ? 'DEMO' : 'UNAVAILABLE');

  const selectedSector = useMemo(
    () => sectors.find((s) => s.id === selectedSectorId) || null,
    [sectors, selectedSectorId]
  );

  const selectedSectorConstituents = useMemo(() => {
    if (!selectedSectorId) return [];
    return stocks
      .filter((s) => s.sectorId === selectedSectorId)
      .sort((a, b) => b.changePercent - a.changePercent);
  }, [stocks, selectedSectorId]);

  const handleSelectSector = (sectorId: string) => {
    setSelectedSectorId((prev) => (prev === sectorId ? null : sectorId));
  };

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
          {snapshot && snapshot.available ? (
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {sectors.length} Sectors · {stocks.length} Stocks · NIFTY 50:{' '}
              <strong className={snapshot.benchmarkChangePercent >= 0 ? 'text-up' : 'text-down'}>
                {snapshot.benchmarkChangePercent >= 0 ? '+' : ''}
                {snapshot.benchmarkChangePercent.toFixed(2)}%
              </strong>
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
            Refresh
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
            <strong>DEMO DATA ACTIVE:</strong> Sector heatmaps, stock tiles, relative strength, and top movers below use synthetic DEMO quotes for verification. Disable DEMO Mode and connect your Upstox/Yahoo backend for live/delayed NSE feeds.
          </span>
        </div>
      ) : null}

      {/* D. Horizontally Scrollable Configurable Top Movers Panels */}
      <TopMoversStrip
        stocks={stocks}
        panels={preferences.topMoverPanels}
        onSavePanels={(next: TopMoverPanelConfig[]) => onUpdatePreferences({ topMoverPanels: next })}
        onSelectStock={onOpenStockAnalysis}
      />

      {/* A. Interactive Sectoral Treemap */}
      <SectorTreemap
        sectors={sectors}
        selectedSectorId={selectedSectorId}
        benchmarkPct={snapshot?.benchmarkChangePercent ?? 0}
        freshness={freshness}
        lastUpdated={snapshot?.lastUpdated ?? null}
        theme={preferences.theme}
        loading={loading}
        error={error}
        onSelectSector={handleSelectSector}
      />

      {/* C. Sector Drill-Down Panel (Opens when user clicks any sector) */}
      {selectedSector ? (
        <SectorDrilldownPanel
          sector={selectedSector}
          constituents={selectedSectorConstituents}
          onClose={() => setSelectedSectorId(null)}
          onSelectStock={onOpenStockAnalysis}
        />
      ) : null}

      {/* B. Stock Heatmap (Treemap / Grid / Bar Chart / Table + 7 Filters) */}
      <StockHeatmapSection
        stocks={stocks}
        watchlists={watchlists}
        viewMode={preferences.heatmapViewMode}
        freshness={freshness}
        theme={preferences.theme}
        loading={loading}
        onChangeViewMode={(mode: HeatmapViewMode) => onUpdatePreferences({ heatmapViewMode: mode })}
        onSelectStock={onOpenStockAnalysis}
      />
    </div>
  );
};
