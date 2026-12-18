import React, { useState } from 'react';
import {
  BreakdownPerformanceRow,
  PeriodPnlBucket,
  TradingAnalyticsSummary,
} from '../../types/backtesting';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface PerformanceBreakdownsProps {
  analytics: TradingAnalyticsSummary;
}

export const PerformanceBreakdowns: React.FC<PerformanceBreakdownsProps> = ({ analytics }) => {
  const [periodTab, setPeriodTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const activePeriods: PeriodPnlBucket[] =
    periodTab === 'daily'
      ? analytics.dailyPnl
      : periodTab === 'weekly'
      ? analytics.weeklyPnl
      : analytics.monthlyPnl;

  const maxPeriodAbs = Math.max(...activePeriods.map((p) => Math.abs(p.netPnl)), 100);
  const maxDistCount = Math.max(...analytics.rDistribution.map((d) => d.count), 1);

  const breakdownCols: DataTableColumn<BreakdownPerformanceRow>[] = [
    {
      key: 'label',
      header: 'Segment',
      sortable: true,
      sortValue: (r) => r.label,
      render: (r) => <strong>{r.label}</strong>,
    },
    {
      key: 'trades',
      header: 'Trades (W/L)',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.trades,
      render: (r) => (
        <span className="mono">
          {r.trades} ({r.wins}/{r.losses})
        </span>
      ),
    },
    {
      key: 'winRate',
      header: 'Win Rate',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.winRate,
      render: (r) => <span className="mono">{r.winRate.toFixed(1)}%</span>,
    },
    {
      key: 'pf',
      header: 'Profit Factor',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.profitFactor ?? 99,
      render: (r) => (
        <span className="mono">{r.profitFactor === null ? '∞' : r.profitFactor.toFixed(2)}</span>
      ),
    },
    {
      key: 'avgR',
      header: 'Avg R',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.avgR,
      render: (r) => (
        <span className={`mono ${r.avgR >= 0 ? 'text-up' : 'text-down'}`}>
          {r.avgR >= 0 ? '+' : ''}
          {r.avgR.toFixed(2)}R
        </span>
      ),
    },
    {
      key: 'netPnl',
      header: 'Net P&L',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.netPnl,
      render: (r) => (
        <span className={`mono ${r.netPnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {r.netPnl >= 0 ? '+' : ''}₹{r.netPnl.toLocaleString('en-IN')}
        </span>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Daily / Weekly / Monthly P&L Bars + Risk/Reward Analysis */}
      <div className="grid-auto-2">
        <Card
          title="Daily / Weekly / Monthly P&L"
          subtitle="Net realized P&L aggregated in IST."
          headerRight={
            <div className="tf-bar">
              {(['daily', 'weekly', 'monthly'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`tf-btn ${periodTab === t ? 'active' : ''}`}
                  onClick={() => setPeriodTab(t)}
                >
                  {t === 'daily' ? 'Daily' : t === 'weekly' ? 'Weekly' : 'Monthly'}
                </button>
              ))}
            </div>
          }
        >
          {activePeriods.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No completed trades to aggregate.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
              {activePeriods.slice(0, 20).map((p) => {
                const wPct = Math.max(4, Math.round((Math.abs(p.netPnl) / maxPeriodAbs) * 100));
                const up = p.netPnl >= 0;
                return (
                  <div key={p.periodKey} className="flow-bar-line">
                    <span className="mono" style={{ width: 88, fontSize: 11.5, fontWeight: 600 }}>
                      {p.label}
                    </span>
                    <div className="flow-bar-track" style={{ height: 9 }}>
                      <div className={`flow-bar-fill ${up ? 'up' : 'down'}`} style={{ width: `${wPct}%` }} />
                    </div>
                    <span
                      className={`mono ${up ? 'text-up' : 'text-down'}`}
                      style={{ width: 98, textAlign: 'right', fontSize: 11.5, fontWeight: 700 }}
                    >
                      {up ? '+' : ''}₹{p.netPnl.toLocaleString('en-IN')}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card
          title="Risk / Reward & Expectancy Analysis"
          subtitle="Measures statistical edge after statutory trading costs."
        >
          <div>
            <div className="kv-row">
              <span className="kv-label">Average Winning Trade</span>
              <span className="kv-value mono text-up">+₹{analytics.avgProfit.toLocaleString('en-IN')}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Average Losing Trade</span>
              <span className="kv-value mono text-down">-₹{analytics.avgLoss.toLocaleString('en-IN')}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Average Reward : Risk (Payoff Ratio)</span>
              <span className="kv-value mono"><strong>1 : {analytics.avgRewardRisk.toFixed(2)}</strong></span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Profit Factor</span>
              <span className="kv-value mono">
                <strong>{analytics.profitFactor === null ? '∞' : analytics.profitFactor.toFixed(2)}</strong>
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Expectancy (₹ / Trade · R / Trade)</span>
              <span className={`kv-value mono ${analytics.expectancyRs >= 0 ? 'text-up' : 'text-down'}`}>
                {analytics.expectancyRs >= 0 ? '+' : ''}₹{analytics.expectancyRs.toLocaleString('en-IN')} (
                {analytics.expectancyR >= 0 ? '+' : ''}
                {analytics.expectancyR.toFixed(2)}R)
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Gross P&amp;L vs. Total Charges</span>
              <span className="kv-value mono">
                ₹{analytics.grossPnl.toLocaleString('en-IN')} · Charges ₹{analytics.totalCharges.toFixed(2)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Long vs Short + Win/Loss R-Multiple Distribution */}
      <div className="grid-auto-2">
        <Card title="Long vs. Short Performance" subtitle="Directional edge breakdown across buy and short setups.">
          <div className="grid-auto-2">
            {analytics.longVsShort.map((side) => (
              <div key={side.key} className="commentary-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong>{side.label}</strong>
                  <StatusBadge
                    label={`${side.winRate.toFixed(1)}% Win`}
                    tone={side.winRate >= 50 ? 'positive' : 'neutral'}
                  />
                </div>
                <div className={`mono ${side.netPnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontSize: 16, fontWeight: 700 }}>
                  {side.netPnl >= 0 ? '+' : ''}₹{side.netPnl.toLocaleString('en-IN')}
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  {side.trades} trades ({side.wins}W / {side.losses}L) · PF{' '}
                  {side.profitFactor === null ? '∞' : side.profitFactor.toFixed(2)} · Avg {side.avgR}R
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Win / Loss Distribution (R-Multiple)" subtitle="Trade count across standardized risk-reward buckets.">
          <div className="dist-bars">
            {analytics.rDistribution.map((b) => {
              const hPct = b.count > 0 ? Math.max(10, Math.round((b.count / maxDistCount) * 100)) : 4;
              return (
                <div key={b.label} className="dist-col" title={`${b.label}: ${b.count} trades (₹${b.netPnl})`}>
                  <span className="mono" style={{ fontSize: 10.5, fontWeight: 600 }}>
                    {b.count}
                  </span>
                  <div className="dist-bar-track">
                    <div
                      className={`dist-bar-fill ${b.isPositive ? 'up' : 'down'}`}
                      style={{ height: `${hPct}%`, opacity: b.count > 0 ? 1 : 0.18 }}
                    />
                  </div>
                  <span className="mono dist-label">{b.label}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Time-of-Day Performance (IST) */}
      <Card
        title="Time-of-Day Performance (IST Sessions)"
        subtitle="Identifies which Indian market window produces your strongest and weakest execution results."
      >
        <DataTable
          columns={breakdownCols}
          rows={analytics.byTimeOfDay}
          rowKey={(r) => r.key}
          emptyTitle="No Time-of-Day Data"
          emptyDescription="Completed trades with IST entry timestamps will appear across session windows."
        />
      </Card>

      {/* Strategy-wise & Symbol-wise Performance */}
      <div className="grid-auto-2">
        <Card title="Strategy-Wise Performance" subtitle="Compare net edge, win rate, and profit factor by strategy.">
          <DataTable
            columns={breakdownCols}
            rows={analytics.byStrategy}
            rowKey={(r) => r.key}
            emptyTitle="No Strategy Data"
            emptyDescription="Completed trades appear grouped by strategy name."
          />
        </Card>

        <Card title="Symbol-Wise Performance" subtitle="Identify highest-performing and dragging NSE instruments.">
          <DataTable
            columns={breakdownCols}
            rows={analytics.bySymbol}
            rowKey={(r) => r.key}
            emptyTitle="No Symbol Data"
            emptyDescription="Completed trades appear grouped by symbol."
          />
        </Card>
      </div>
    </div>
  );
};
