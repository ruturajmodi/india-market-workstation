import React, { useMemo } from 'react';
import { ArrowUpRight, TrendingDown, TrendingUp, X } from 'lucide-react';
import { SectorHeatmapItem, StockHeatmapItem } from '../../types/market';
import { formatCrores, formatIndianVolume } from '../../utils/heatmapAnalytics';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface SectorDrilldownPanelProps {
  sector: SectorHeatmapItem;
  constituents: StockHeatmapItem[];
  onClose: () => void;
  onSelectStock: (symbol: string) => void;
}

export const SectorDrilldownPanel: React.FC<SectorDrilldownPanelProps> = ({
  sector,
  constituents,
  onClose,
  onSelectStock,
}) => {
  const { topGainers, topLosers } = useMemo(() => {
    const sorted = [...constituents].sort((a, b) => b.changePercent - a.changePercent);
    return {
      topGainers: sorted.filter((s) => s.changePercent >= 0).slice(0, 3),
      topLosers: [...sorted].reverse().filter((s) => s.changePercent < 0).slice(0, 3),
    };
  }, [constituents]);

  const columns: DataTableColumn<StockHeatmapItem>[] = [
    {
      key: 'symbol',
      header: 'Stock',
      sortable: true,
      sortValue: (r) => r.symbol,
      render: (r) => (
        <div>
          <strong>{r.symbol}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {r.name} {r.isFno ? '· F&O' : ''}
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
      key: 'volumeRatio',
      header: 'Vol Ratio',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.volumeRatio,
      render: (r) => (
        <StatusBadge
          label={`${r.volumeRatio.toFixed(2)}x`}
          tone={r.volumeRatio >= 1.5 ? 'warning' : 'neutral'}
        />
      ),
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
      key: 'analyze',
      header: 'Analyze',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          className="btn btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            onSelectStock(r.symbol);
          }}
        >
          Open <ArrowUpRight size={12} />
        </button>
      ),
    },
  ];

  return (
    <Card
      title={`${sector.name} — Constituent Stocks (${constituents.length})`}
      subtitle={`Sector Move: ${sector.changePercent >= 0 ? '+' : ''}${sector.changePercent.toFixed(
        2
      )}% · Relative Strength vs NIFTY 50: ${sector.relativePerformance >= 0 ? '+' : ''}${sector.relativePerformance.toFixed(
        2
      )}% · Breadth: ${sector.advances} Advancing / ${sector.declines} Declining`}
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <StatusBadge
            label={`${sector.changePercent >= 0 ? '+' : ''}${sector.changePercent.toFixed(2)}%`}
            tone={sector.changePercent >= 0 ? 'positive' : 'negative'}
          />
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close sector drilldown">
            <X size={16} />
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Sector Gainers & Losers Mini-Cards */}
        <div className="grid-auto-2">
          <div className="sector-gl-box">
            <div className="sector-gl-title text-up">
              <TrendingUp size={14} /> Top Gainers in {sector.name.replace('NIFTY ', '')}
            </div>
            {topGainers.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No advancing stocks in this sector.</div>
            ) : (
              topGainers.map((s) => (
                <button
                  key={s.symbol}
                  type="button"
                  className="mover-row-btn"
                  onClick={() => onSelectStock(s.symbol)}
                >
                  <span>
                    <strong>{s.symbol}</strong>
                    <span className="mono" style={{ marginLeft: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                      ₹{s.lastPrice.toLocaleString('en-IN')}
                    </span>
                  </span>
                  <span className="mono text-up" style={{ fontWeight: 600 }}>
                    +{s.changePercent.toFixed(2)}%
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="sector-gl-box">
            <div className="sector-gl-title text-down">
              <TrendingDown size={14} /> Top Losers in {sector.name.replace('NIFTY ', '')}
            </div>
            {topLosers.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No declining stocks in this sector.</div>
            ) : (
              topLosers.map((s) => (
                <button
                  key={s.symbol}
                  type="button"
                  className="mover-row-btn"
                  onClick={() => onSelectStock(s.symbol)}
                >
                  <span>
                    <strong>{s.symbol}</strong>
                    <span className="mono" style={{ marginLeft: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                      ₹{s.lastPrice.toLocaleString('en-IN')}
                    </span>
                  </span>
                  <span className="mono text-down" style={{ fontWeight: 600 }}>
                    {s.changePercent.toFixed(2)}%
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Sortable Constituent Table */}
        <DataTable
          columns={columns}
          rows={constituents}
          rowKey={(r) => r.symbol}
          onRowClick={(r) => onSelectStock(r.symbol)}
          emptyTitle="No Constituents Loaded"
          emptyDescription="Constituent stock quotes are not available for this sector."
        />
      </div>
    </Card>
  );
};
