import React, { useMemo, useState } from 'react';
import { BarChart2, Grid2x2, LayoutGrid, List, Search } from 'lucide-react';
import { NSE_SECTORS } from '../../config/nseUniverse';
import {
  DataFreshness,
  HeatmapFilterMode,
  HeatmapViewMode,
  StockHeatmapItem,
} from '../../types/market';
import { ThemeMode, WatchlistRecord } from '../../types/preferences';
import { filterHeatmapStocks, formatCrores, formatIndianVolume } from '../../utils/heatmapAnalytics';
import { computeSquarifiedTreemap, getHeatmapTileColors } from '../../utils/treemapLayout';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface StockHeatmapSectionProps {
  stocks: StockHeatmapItem[];
  watchlists: WatchlistRecord[];
  viewMode: HeatmapViewMode;
  freshness: DataFreshness;
  theme: ThemeMode;
  loading: boolean;
  onChangeViewMode: (mode: HeatmapViewMode) => void;
  onSelectStock: (symbol: string) => void;
}

const FILTER_TABS: Array<{ id: HeatmapFilterMode; label: string }> = [
  { id: 'NIFTY_50', label: 'NIFTY 50' },
  { id: 'NIFTY_100', label: 'NIFTY 100' },
  { id: 'NIFTY_200', label: 'NIFTY 200' },
  { id: 'NIFTY_500', label: 'NIFTY 500' },
  { id: 'FNO', label: 'F&O Stocks' },
  { id: 'SECTOR', label: 'Sector' },
  { id: 'WATCHLIST', label: 'Watchlist' },
];

export const StockHeatmapSection: React.FC<StockHeatmapSectionProps> = ({
  stocks,
  watchlists,
  viewMode,
  freshness,
  theme,
  loading,
  onChangeViewMode,
  onSelectStock,
}) => {
  const [filterMode, setFilterMode] = useState<HeatmapFilterMode>('NIFTY_50');
  const [selectedSectorId, setSelectedSectorId] = useState<string>('BANK');
  const [selectedWatchlistId, setSelectedWatchlistId] = useState<string>(watchlists[0]?.id || 'default-nifty-core');
  const [searchQuery, setSearchQuery] = useState('');

  const activeWatchlistSymbols = useMemo(() => {
    const found = watchlists.find((w) => w.id === selectedWatchlistId) || watchlists[0];
    return found ? found.symbols : [];
  }, [watchlists, selectedWatchlistId]);

  const filteredStocks = useMemo(() => {
    return filterHeatmapStocks(stocks, {
      mode: filterMode,
      sectorId: filterMode === 'SECTOR' ? selectedSectorId : undefined,
      watchlistSymbols: filterMode === 'WATCHLIST' ? activeWatchlistSymbols : undefined,
      searchQuery,
    });
  }, [stocks, filterMode, selectedSectorId, activeWatchlistSymbols, searchQuery]);

  const sortedByMove = useMemo(
    () => [...filteredStocks].sort((a, b) => b.changePercent - a.changePercent),
    [filteredStocks]
  );

  const treemapRects = useMemo(() => {
    return computeSquarifiedTreemap(
      filteredStocks.map((s) => ({
        id: s.symbol,
        value: Math.max(s.weight, 0.7),
        data: s,
      })),
      100,
      100
    );
  }, [filteredStocks]);

  const maxAbsBarPct = useMemo(() => {
    const vals = filteredStocks.map((s) => Math.abs(s.changePercent));
    return Math.max(...vals, 1);
  }, [filteredStocks]);

  const tableColumns: DataTableColumn<StockHeatmapItem>[] = [
    {
      key: 'symbol',
      header: 'Symbol',
      sortable: true,
      sortValue: (r) => r.symbol,
      render: (r) => (
        <div>
          <strong>{r.symbol}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {r.sectorName.replace('NIFTY ', '')} {r.isFno ? '· F&O' : ''}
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
      header: '% Change',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.changePercent,
      render: (r) => (
        <span className={`mono ${r.changePercent >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 600 }}>
          {r.changePercent >= 0 ? '+' : ''}
          {r.changePercent.toFixed(2)}%
        </span>
      ),
    },
    {
      key: 'volume',
      header: 'Volume',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.volume,
      render: (r) => <span className="mono">{formatIndianVolume(r.volume)}</span>,
    },
    {
      key: 'tradedValueCr',
      header: 'Value',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.tradedValueCr,
      render: (r) => <span className="mono">{formatCrores(r.tradedValueCr)}</span>,
    },
    {
      key: 'volumeRatio',
      header: 'Vol Ratio',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.volumeRatio,
      render: (r) => (
        <StatusBadge label={`${r.volumeRatio.toFixed(2)}x`} tone={r.volumeRatio >= 1.5 ? 'warning' : 'neutral'} />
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
  ];

  return (
    <Card
      title="Stock Heatmap Explorer"
      subtitle={`Showing ${filteredStocks.length} stocks · Click any stock to open full Stock Analysis & Playbook`}
      loading={loading}
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="view-mode-group" role="group" aria-label="Heatmap view mode">
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'treemap' ? 'btn-primary' : ''}`}
              onClick={() => onChangeViewMode('treemap')}
              title="Treemap View"
            >
              <Grid2x2 size={13} />
              Treemap
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'grid' ? 'btn-primary' : ''}`}
              onClick={() => onChangeViewMode('grid')}
              title="Grid View"
            >
              <LayoutGrid size={13} />
              Grid
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'bar' ? 'btn-primary' : ''}`}
              onClick={() => onChangeViewMode('bar')}
              title="Bar Chart View"
            >
              <BarChart2 size={13} />
              Bars
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'table' ? 'btn-primary' : ''}`}
              onClick={() => onChangeViewMode('table')}
              title="List / Table View"
            >
              <List size={13} />
              Table
            </button>
          </div>
          <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Filter Controls */}
        <div className="heatmap-filter-bar">
          <div className="filter-pill-row" role="tablist" aria-label="Stock Universe Filters">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filterMode === tab.id}
                className={`filter-pill ${filterMode === tab.id ? 'active' : ''}`}
                onClick={() => setFilterMode(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="heatmap-subfilters">
            {filterMode === 'SECTOR' ? (
              <select
                className="select"
                style={{ width: 'auto', minWidth: 170 }}
                value={selectedSectorId}
                onChange={(e) => setSelectedSectorId(e.target.value)}
                aria-label="Filter by sector"
              >
                {NSE_SECTORS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : null}

            {filterMode === 'WATCHLIST' ? (
              <select
                className="select"
                style={{ width: 'auto', minWidth: 180 }}
                value={selectedWatchlistId}
                onChange={(e) => setSelectedWatchlistId(e.target.value)}
                aria-label="Filter by custom watchlist"
              >
                {watchlists.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.symbols.length})
                  </option>
                ))}
              </select>
            ) : null}

            <div className="search-input-wrap">
              <Search size={14} className="search-icon" />
              <input
                className="input search-input"
                type="search"
                placeholder="Search symbol or sector..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Empty State */}
        {filteredStocks.length === 0 ? (
          <EmptyState
            title="No Matching Stocks"
            description={
              stocks.length === 0
                ? 'Connect a live/delayed backend provider or click Preview DEMO Data to inspect stock heatmaps.'
                : 'No stocks matched the current filter or watchlist selection. Try switching universe or adding stocks to your watchlist.'
            }
          />
        ) : null}

        {/* VIEW 1: SQUARIFIED TREEMAP */}
        {filteredStocks.length > 0 && viewMode === 'treemap' ? (
          <div className="treemap-stage stock-stage" role="list" aria-label="Stock Treemap">
            {treemapRects.map((rect) => {
              const s = rect.data;
              const colors = getHeatmapTileColors(s.changePercent, theme);
              const showLtp = rect.width >= 10 && rect.height >= 16;
              const showTinyOnly = rect.width < 7 || rect.height < 11;

              return (
                <button
                  key={s.symbol}
                  type="button"
                  role="listitem"
                  className="treemap-tile"
                  style={{
                    left: `${rect.x}%`,
                    top: `${rect.y}%`,
                    width: `${rect.width}%`,
                    height: `${rect.height}%`,
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: colors.text,
                  }}
                  onClick={() => onSelectStock(s.symbol)}
                  title={`${s.symbol} (${s.name}) | ₹${s.lastPrice} (${s.changePercent >= 0 ? '+' : ''}${s.changePercent.toFixed(
                    2
                  )}%) | Vol ${formatIndianVolume(s.volume)} | RS ${s.relativeStrength >= 0 ? '+' : ''}${s.relativeStrength.toFixed(2)}%`}
                >
                  <div className="treemap-tile-inner">
                    <div className={showTinyOnly ? 'treemap-title-tiny' : 'treemap-title-sm'}>
                      {s.symbol}
                    </div>
                    {!showTinyOnly ? (
                      <div className="treemap-pct-sm mono">
                        {s.changePercent >= 0 ? '+' : ''}
                        {s.changePercent.toFixed(2)}%
                      </div>
                    ) : null}
                    {showLtp ? (
                      <div className="treemap-meta-tiny mono" style={{ color: colors.subText }}>
                        ₹{s.lastPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                      </div>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* VIEW 2: COMPACT GRID */}
        {filteredStocks.length > 0 && viewMode === 'grid' ? (
          <div className="heatmap-grid-view">
            {sortedByMove.map((s) => {
              const colors = getHeatmapTileColors(s.changePercent, theme);
              return (
                <button
                  key={s.symbol}
                  type="button"
                  className="heatmap-grid-tile"
                  style={{
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                    color: colors.text,
                  }}
                  onClick={() => onSelectStock(s.symbol)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <strong style={{ fontSize: 12.5 }}>{s.symbol}</strong>
                    <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                      {s.changePercent >= 0 ? '+' : ''}
                      {s.changePercent.toFixed(2)}%
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, color: colors.subText, textAlign: 'left' }}>
                    ₹{s.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10.5,
                      color: colors.subText,
                    }}
                  >
                    <span>RS {s.relativeStrength >= 0 ? '+' : ''}{s.relativeStrength.toFixed(1)}%</span>
                    <span>{s.volumeRatio.toFixed(1)}x Vol</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* VIEW 3: HORIZONTAL BAR CHART */}
        {filteredStocks.length > 0 && viewMode === 'bar' ? (
          <div className="heatmap-bar-list">
            {sortedByMove.map((s) => {
              const widthPct = Math.max(3, Math.round((Math.abs(s.changePercent) / maxAbsBarPct) * 100));
              const isUp = s.changePercent >= 0;
              return (
                <button
                  key={s.symbol}
                  type="button"
                  className="heatmap-bar-row"
                  onClick={() => onSelectStock(s.symbol)}
                >
                  <div className="heatmap-bar-sym">
                    <strong>{s.symbol}</strong>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {s.sectorName.replace('NIFTY ', '')}
                    </span>
                  </div>
                  <div className="heatmap-bar-track">
                    <div
                      className={`heatmap-bar-fill ${isUp ? 'up' : 'down'}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <div className="heatmap-bar-vals mono">
                    <span className={isUp ? 'text-up' : 'text-down'} style={{ fontWeight: 700 }}>
                      {isUp ? '+' : ''}
                      {s.changePercent.toFixed(2)}%
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      ₹{s.lastPrice.toLocaleString('en-IN')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* VIEW 4: LIST / TABLE */}
        {filteredStocks.length > 0 && viewMode === 'table' ? (
          <DataTable
            columns={tableColumns}
            rows={sortedByMove}
            rowKey={(r) => r.symbol}
            onRowClick={(r) => onSelectStock(r.symbol)}
          />
        ) : null}
      </div>
    </Card>
  );
};
