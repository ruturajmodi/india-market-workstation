import React from 'react';
import { formatIstTimestamp } from '../../config/marketHours';
import { MarketOverviewData } from '../../types/market';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface MarketOverviewPanelsProps {
  overview: MarketOverviewData | null;
  loading: boolean;
  error: string | null;
  onSelectSymbol: (sym: string) => void;
  onSelectStock?: (sym: string) => void;
}

function formatVolume(vol: number): string {
  if (vol >= 1e7) return `${(vol / 1e7).toFixed(2)} Cr`;
  if (vol >= 1e5) return `${(vol / 1e5).toFixed(2)} L`;
  return vol.toLocaleString('en-IN');
}

export const MarketOverviewPanels: React.FC<MarketOverviewPanelsProps> = ({
  overview,
  loading,
  error,
  onSelectSymbol,
  onSelectStock,
}) => {
  const freshness = overview?.freshness || 'UNAVAILABLE';

  if (!loading && (!overview || !overview.available)) {
    return (
      <Card
        title="Market Breadth, Sectors & Major Movements"
        subtitle="Advance/decline ratio, 52W highs/lows, volume, sector rotation and key movers."
        headerRight={<StatusBadge label="UNAVAILABLE" tone="negative" />}
      >
        <EmptyState
          title="Market Overview Feed Not Connected"
          description={
            error ||
            'Configure Upstox or Yahoo Finance in the backend server, or turn on DEMO Preview Mode to inspect breadth and sector overview panels.'
          }
        />
      </Card>
    );
  }

  const adv = overview?.breadth.advances ?? 0;
  const dec = overview?.breadth.declines ?? 0;
  const totalTracked = Math.max(adv + dec + (overview?.breadth.unchanged ?? 0), 1);
  const advPct = Math.round((adv / totalTracked) * 100);

  return (
    <div className="grid-auto-3">
      {/* Panel 1: Market Breadth, 52W & Volume */}
      <Card
        title="Market Breadth & Extremes"
        subtitle={overview ? `${overview.breadth.sampleUniverse}` : 'Advance/Decline & Market Extremes'}
        loading={loading}
        headerRight={<StatusBadge label={freshness} tone={freshnessToTone(freshness)} />}
      >
        {overview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span className="text-up mono"><strong>{adv}</strong> Advances ({advPct}%)</span>
                <span className="text-down mono"><strong>{dec}</strong> Declines</span>
              </div>
              <div className="breadth-bar">
                <div className="breadth-bar-adv" style={{ width: `${advPct}%` }} />
              </div>
            </div>

            <div>
              <div className="kv-row">
                <span className="kv-label">Advance / Decline Ratio</span>
                <span className={`kv-value mono ${overview.breadth.adRatio >= 1 ? 'text-up' : 'text-down'}`}>
                  {overview.breadth.adRatio.toFixed(2)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">52-Week Highs / Lows</span>
                <span className="kv-value mono">
                  {overview.extremes.high52wCount !== null ? (
                    <>
                      <span className="text-up">{overview.extremes.high52wCount}</span> /{' '}
                      <span className="text-down">{overview.extremes.low52wCount}</span>
                    </>
                  ) : (
                    'Unavailable'
                  )}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Intraday New Highs / Lows</span>
                <span className="kv-value mono">
                  <span className="text-up">{overview.extremes.intradayNewHighs}</span> /{' '}
                  <span className="text-down">{overview.extremes.intradayNewLows}</span>
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Tracked Market Volume</span>
                <span className="kv-value mono">{formatVolume(overview.totalMarketVolume)}</span>
              </div>
            </div>
          </div>
        ) : null}
      </Card>

      {/* Panel 2: Sector Performance */}
      <Card
        title="Sector Performance"
        subtitle="Click any sector to open on the main chart"
        loading={loading}
        headerRight={<StatusBadge label={`${overview?.sectors.length ?? 0} Sectors`} tone="neutral" />}
      >
        {overview && overview.sectors.length > 0 ? (
          <div className="sector-mini-grid">
            {overview.sectors.map((sec) => {
              const up = sec.changePercent >= 0;
              return (
                <button
                  key={sec.symbol}
                  type="button"
                  className={`sector-pill ${up ? 'up' : 'down'}`}
                  onClick={() => onSelectSymbol(sec.symbol)}
                >
                  <span className="sector-pill-name">{sec.symbol.replace('NIFTY ', '')}</span>
                  <span className={`mono sector-pill-pct ${up ? 'text-up' : 'text-down'}`}>
                    {up ? '+' : ''}
                    {sec.changePercent.toFixed(2)}%
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No Sector Data" description="Sector index quotes are not available." />
        )}
      </Card>

      {/* Panel 3: Major Market Movements */}
      <Card
        title="Major Market Movements"
        subtitle={overview ? `Updated ${formatIstTimestamp(overview.lastUpdated)}` : 'Largest active movers'}
        loading={loading}
        headerRight={<StatusBadge label={freshness} tone={freshnessToTone(freshness)} />}
      >
        {overview && overview.majorMovements.length > 0 ? (
          <div>
            {overview.majorMovements.map((m) => {
              const up = m.changePercent >= 0;
              return (
                <div key={m.symbol} className="kv-row" style={onSelectStock ? { cursor: "pointer" } : undefined} onClick={onSelectStock ? () => onSelectStock(m.symbol) : undefined}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{m.symbol}</strong>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Vol {formatVolume(m.volume)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="mono" style={{ fontWeight: 600 }}>
                      ₹{m.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className={`mono ${up ? 'text-up' : 'text-down'}`} style={{ fontSize: 12 }}>
                      {up ? '+' : ''}
                      {m.changePercent.toFixed(2)}%
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No Mover Data" description="Major stock movers will appear once quotes load." />
        )}
      </Card>
    </div>
  );
};
