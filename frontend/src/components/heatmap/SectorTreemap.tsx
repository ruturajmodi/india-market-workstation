import React, { useMemo } from 'react';
import { formatIstTimestamp } from '../../config/marketHours';
import { DataFreshness, SectorHeatmapItem } from '../../types/market';
import { ThemeMode } from '../../types/preferences';
import { computeSquarifiedTreemap, getHeatmapTileColors } from '../../utils/treemapLayout';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface SectorTreemapProps {
  sectors: SectorHeatmapItem[];
  selectedSectorId: string | null;
  benchmarkPct: number;
  freshness: DataFreshness;
  lastUpdated: string | null;
  theme: ThemeMode;
  loading: boolean;
  error: string | null;
  onSelectSector: (sectorId: string) => void;
}

export const SectorTreemap: React.FC<SectorTreemapProps> = ({
  sectors,
  selectedSectorId,
  benchmarkPct,
  freshness,
  lastUpdated,
  theme,
  loading,
  error,
  onSelectSector,
}) => {
  const layoutRects = useMemo(() => {
    return computeSquarifiedTreemap(
      sectors.map((sec) => ({
        id: sec.id,
        value: Math.max(sec.weight, 2),
        data: sec,
      })),
      100,
      100
    );
  }, [sectors]);

  return (
    <Card
      title="NSE Sectoral Heatmap (Treemap)"
      subtitle={
        lastUpdated
          ? `Click any sector tile to drill down into constituent stocks · Benchmark NIFTY 50: ${
              benchmarkPct >= 0 ? '+' : ''
            }${benchmarkPct.toFixed(2)}% · Updated ${formatIstTimestamp(lastUpdated)}`
          : 'Professional treemap sized by sector weight and shaded by % movement.'
      }
      loading={loading}
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <StatusBadge label={`${sectors.length} Sectors`} tone="neutral" />
          <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />
        </div>
      }
    >
      {sectors.length === 0 ? (
        <EmptyState
          title="Sector Heatmap Unavailable"
          description={
            error ||
            'Connect Upstox or Yahoo Finance in your backend `.env`, or click Preview DEMO Data to explore the interactive 12-sector treemap.'
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="treemap-stage sector-stage" role="list" aria-label="Sectoral Treemap">
            {layoutRects.map((rect) => {
              const sec = rect.data;
              const colors = getHeatmapTileColors(sec.changePercent, theme);
              const isSelected = selectedSectorId === sec.id;
              const isCompact = rect.width < 18 || rect.height < 22;

              return (
                <button
                  key={sec.id}
                  type="button"
                  role="listitem"
                  className={`treemap-tile ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: `${rect.x}%`,
                    top: `${rect.y}%`,
                    width: `${rect.width}%`,
                    height: `${rect.height}%`,
                    backgroundColor: colors.background,
                    borderColor: isSelected ? 'var(--accent-primary)' : colors.border,
                    color: colors.text,
                  }}
                  onClick={() => onSelectSector(sec.id)}
                  title={`${sec.name}: ${sec.changePercent >= 0 ? '+' : ''}${sec.changePercent.toFixed(
                    2
                  )}% | RS vs NIFTY: ${sec.relativePerformance >= 0 ? '+' : ''}${sec.relativePerformance.toFixed(
                    2
                  )}% | ${sec.advances} Adv / ${sec.declines} Dec`}
                >
                  <div className="treemap-tile-inner">
                    <div className="treemap-title">{sec.name.replace('NIFTY ', '')}</div>
                    <div className="treemap-pct mono">
                      {sec.changePercent >= 0 ? '+' : ''}
                      {sec.changePercent.toFixed(2)}%
                    </div>
                    {!isCompact ? (
                      <div className="treemap-meta mono" style={{ color: colors.subText }}>
                        {sec.change !== null ? (
                          <span>
                            {sec.change >= 0 ? '+' : ''}
                            {sec.change.toFixed(1)} pts
                          </span>
                        ) : null}
                        <span>
                          RS {sec.relativePerformance >= 0 ? '+' : ''}
                          {sec.relativePerformance.toFixed(2)}%
                        </span>
                        <span>
                          {sec.advances}A / {sec.declines}D
                        </span>
                      </div>
                    ) : (
                      <div className="treemap-meta-tiny mono" style={{ color: colors.subText }}>
                        {sec.advances}A/{sec.declines}D
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Color Intensity Legend */}
          <div className="heatmap-legend mono">
            <span>Intensity:</span>
            <span className="legend-chip" style={{ background: '#b91c1c', color: '#fff' }}>&le; -2.5%</span>
            <span className="legend-chip" style={{ background: '#dc2626', color: '#fff' }}>-1.2%</span>
            <span className="legend-chip" style={{ background: '#fee2e2', color: '#7f1d1d' }}>-0.4%</span>
            <span className="legend-chip" style={{ background: '#f1f5f9', color: '#0f172a' }}>Flat</span>
            <span className="legend-chip" style={{ background: '#dcfce7', color: '#14532d' }}>+0.4%</span>
            <span className="legend-chip" style={{ background: '#22a055', color: '#fff' }}>+1.2%</span>
            <span className="legend-chip" style={{ background: '#15803d', color: '#fff' }}>&ge; +2.5%</span>
          </div>
        </div>
      )}
    </Card>
  );
};
