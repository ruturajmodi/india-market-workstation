import React, { useMemo } from 'react';
import { CandlestickChart, FlaskConical, RefreshCw } from 'lucide-react';
import { AVAILABLE_INDEX_PRESETS } from '../config/appConfig';
import { formatIstTimestamp } from '../config/marketHours';
import { useDashboardData } from '../hooks/useDashboardData';
import { MarketSessionInfo, NormalizedQuote } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { Card } from '../components/common/Card';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';

interface MarketsPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
  onNavigate: (route: NavRouteId) => void;
}

interface IndexTableRow {
  symbol: string;
  label: string;
  exchange: string;
  quote: NormalizedQuote | null;
}

export const MarketsPage: React.FC<MarketsPageProps> = ({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  isOnline,
  onNavigate,
}) => {
  const { quotes, quotesLoading, overview, refreshAll } = useDashboardData({
    chartSymbol: preferences.activeChartSymbol,
    timeframe: preferences.defaultTimeframe,
    demoMode: preferences.demoModeEnabled,
    isOnline,
    activeProvider: preferences.activeProvider,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride || preferences.workerBaseUrl,
  });

  const rows: IndexTableRow[] = useMemo(() => {
    const sectorQuoteMap = new Map(
      (overview?.sectors || []).map((s) => [s.symbol, s])
    );

    return AVAILABLE_INDEX_PRESETS.map((preset) => {
      const direct = quotes[preset.symbol] || null;
      if (direct) {
        return {
          symbol: preset.symbol,
          label: preset.label,
          exchange: preset.exchange,
          quote: direct,
        };
      }
      const sec = sectorQuoteMap.get(preset.symbol);
      if (sec && overview) {
        return {
          symbol: preset.symbol,
          label: preset.label,
          exchange: preset.exchange,
          quote: {
            symbol: sec.symbol,
            exchange: preset.exchange,
            lastPrice: sec.lastPrice,
            change: sec.change,
            changePercent: sec.changePercent,
            open: sec.lastPrice - sec.change,
            high: sec.lastPrice,
            low: sec.lastPrice,
            previousClose: Number((sec.lastPrice - sec.change).toFixed(2)),
            volume: 0,
            timestamp: overview.lastUpdated,
            provider: overview.provider,
            freshness: overview.freshness,
            delaySeconds: 0,
          },
        };
      }
      return {
        symbol: preset.symbol,
        label: preset.label,
        exchange: preset.exchange,
        quote: null,
      };
    });
  }, [quotes, overview]);

  const openInChart = (symbol: string) => {
    onUpdatePreferences({ activeChartSymbol: symbol });
    onNavigate('dashboard');
  };

  const columns: DataTableColumn<IndexTableRow>[] = [
    {
      key: 'label',
      header: 'Index',
      sortable: true,
      sortValue: (r) => r.label,
      render: (r) => (
        <div>
          <strong>{r.label}</strong>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {r.exchange}
          </div>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Last Price',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.quote?.lastPrice ?? -1,
      render: (r) => (
        <span className="mono" style={{ fontWeight: 600 }}>
          {r.quote ? r.quote.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}
        </span>
      ),
    },
    {
      key: 'change',
      header: 'Change',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.quote?.change ?? -999999,
      render: (r) =>
        r.quote ? (
          <span className={`mono ${r.quote.change >= 0 ? 'text-up' : 'text-down'}`}>
            {r.quote.change >= 0 ? '+' : ''}
            {r.quote.change.toFixed(2)}
          </span>
        ) : (
          <span className="mono" style={{ color: 'var(--text-muted)' }}>—</span>
        ),
    },
    {
      key: 'pct',
      header: '% Move',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.quote?.changePercent ?? -999999,
      render: (r) =>
        r.quote ? (
          <span className={`mono ${r.quote.changePercent >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 600 }}>
            {r.quote.changePercent >= 0 ? '+' : ''}
            {r.quote.changePercent.toFixed(2)}%
          </span>
        ) : (
          <span className="mono" style={{ color: 'var(--text-muted)' }}>—</span>
        ),
    },
    {
      key: 'freshness',
      header: 'Feed Status',
      render: (r) => (
        <StatusBadge
          label={r.quote ? r.quote.freshness : 'UNAVAILABLE'}
          tone={r.quote ? freshnessToTone(r.quote.freshness) : 'neutral'}
        />
      ),
    },
    {
      key: 'updated',
      header: 'Updated (IST)',
      render: (r) => (
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {r.quote ? formatIstTimestamp(r.quote.timestamp) : 'Never'}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Chart',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          className="btn btn-sm"
          onClick={(e) => {
            e.stopPropagation();
            openInChart(r.symbol);
          }}
        >
          <CandlestickChart size={13} />
          Chart
        </button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Indian Markets Directory — Broad & Sectoral Indices"
        subtitle={`Session: ${sessionInfo.label} (${sessionInfo.istDateFormatted} · ${sessionInfo.istTimeFormatted})`}
        headerRight={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
              onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
            >
              <FlaskConical size={13} />
              {preferences.demoModeEnabled ? 'Exit DEMO' : 'DEMO Preview'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void refreshAll()} disabled={quotesLoading}>
              <RefreshCw size={13} />
              Refresh
            </button>
          </div>
        }
      >
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.symbol}
          loading={quotesLoading}
          onRowClick={(r) => openInChart(r.symbol)}
        />
      </Card>

      <Card title="NSE / BSE Standard Trading Sessions (IST)">
        <div className="kv-row">
          <span className="kv-label">Pre-Open Order Collection &amp; Matching</span>
          <span className="kv-value mono">09:00 – 09:15 IST</span>
        </div>
        <div className="kv-row">
          <span className="kv-label">Continuous Equity &amp; F&amp;O Trading Session</span>
          <span className="kv-value mono">09:15 – 15:30 IST</span>
        </div>
        <div className="kv-row">
          <span className="kv-label">Post-Close Session</span>
          <span className="kv-value mono">15:30 – 16:00 IST</span>
        </div>
        <div className="kv-row">
          <span className="kv-label">Current Detected Session</span>
          <span className="kv-value mono">{sessionInfo.session} — {sessionInfo.detail}</span>
        </div>
      </Card>
    </div>
  );
};
