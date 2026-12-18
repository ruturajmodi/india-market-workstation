import React, { useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import {
  BacktestTradeOutcome,
  SetupOutcomeSummaryRow,
  SignalOutcomeLabel,
} from '../../types/backtesting';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface SignalOutcomeTableProps {
  setupSummary: SetupOutcomeSummaryRow[];
  outcomes: BacktestTradeOutcome[];
  policyNote: string;
  ambiguousBarsCount: number;
}

function outcomeBadgeTone(
  outcome: SignalOutcomeLabel
): 'positive' | 'negative' | 'warning' | 'info' | 'neutral' {
  switch (outcome) {
    case 'TP3':
    case 'TP2':
      return 'positive';
    case 'TP1':
      return 'info';
    case 'SL_FIRST':
      return 'negative';
    default:
      return 'neutral';
  }
}

export const SignalOutcomeTable: React.FC<SignalOutcomeTableProps> = ({
  setupSummary,
  outcomes,
  policyNote,
  ambiguousBarsCount,
}) => {
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | SignalOutcomeLabel>('ALL');

  const filteredOutcomes = useMemo(() => {
    if (outcomeFilter === 'ALL') return outcomes;
    return outcomes.filter((o) => o.finalOutcome === outcomeFilter);
  }, [outcomes, outcomeFilter]);

  const summaryColumns: DataTableColumn<SetupOutcomeSummaryRow>[] = [
    {
      key: 'setup',
      header: 'Setup',
      sortable: true,
      sortValue: (r) => r.setup,
      render: (r) => <strong>{r.setup}</strong>,
    },
    {
      key: 'totalSignals',
      header: 'Signal',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.totalSignals,
      render: (r) => <span className="mono" style={{ fontWeight: 700 }}>{r.totalSignals}</span>,
    },
    {
      key: 'slFirst',
      header: 'SL first',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.slFirstCount,
      render: (r) => <span className="mono text-down" style={{ fontWeight: 600 }}>{r.slFirstCount}</span>,
    },
    {
      key: 'tp1',
      header: 'TP1',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.tp1Count,
      render: (r) => <span className="mono text-up">{r.tp1Count}</span>,
    },
    {
      key: 'tp2',
      header: 'TP2',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.tp2Count,
      render: (r) => <span className="mono text-up">{r.tp2Count}</span>,
    },
    {
      key: 'tp3',
      header: 'TP3',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.tp3Count,
      render: (r) => <span className="mono text-up" style={{ fontWeight: 700 }}>{r.tp3Count}</span>,
    },
    {
      key: 'noTouch',
      header: 'No touch',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.noTouchCount,
      render: (r) => <span className="mono" style={{ color: 'var(--text-muted)' }}>{r.noTouchCount}</span>,
    },
    {
      key: 'winRate',
      header: 'Win %',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.winRatePct,
      render: (r) => <span className="mono">{r.winRatePct.toFixed(1)}%</span>,
    },
    {
      key: 'mfeMae',
      header: 'Avg MFE / MAE',
      align: 'right',
      render: (r) => (
        <span className="mono" style={{ fontSize: 11.5 }}>
          <span className="text-up">+{r.avgMfeR}R</span> / <span className="text-down">-{r.avgMaeR}R</span>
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

  const detailColumns: DataTableColumn<BacktestTradeOutcome>[] = [
    {
      key: 'setup',
      header: 'Setup / Symbol',
      sortable: true,
      sortValue: (r) => r.setup,
      render: (r) => (
        <div>
          <strong>{r.symbol}</strong> · <span style={{ fontSize: 12 }}>{r.strategyName}</span>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {r.timeframe} · {r.signalDateIst}
          </div>
        </div>
      ),
    },
    {
      key: 'signal',
      header: 'Signal',
      sortable: true,
      sortValue: (r) => r.direction,
      render: (r) => (
        <StatusBadge
          label={r.direction === 'BULLISH' ? 'LONG' : 'SHORT'}
          tone={r.direction === 'BULLISH' ? 'positive' : 'negative'}
        />
      ),
    },
    {
      key: 'levels',
      header: 'Entry / SL / Targets',
      render: (r) => (
        <div className="mono" style={{ fontSize: 11 }}>
          <div>
            In <strong>₹{r.entryPrice.toFixed(2)}</strong> · SL{' '}
            <span className="text-down">₹{r.stopLoss.toFixed(2)}</span>
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            T1 {r.target1.toFixed(1)} · T2 {r.target2.toFixed(1)} · T3 {r.target3.toFixed(1)}
          </div>
        </div>
      ),
    },
    {
      key: 'slFirst',
      header: 'SL first',
      align: 'right',
      render: (r) => (
        <span className={`mono ${r.slFirst ? 'text-down' : ''}`} style={{ fontWeight: r.slFirst ? 700 : 400 }}>
          {r.slFirst ? 'YES' : '—'}
        </span>
      ),
    },
    {
      key: 'tp1',
      header: 'TP1',
      align: 'right',
      render: (r) => <span className={`mono ${r.tp1Hit ? 'text-up' : ''}`}>{r.tp1Hit ? '✓' : '—'}</span>,
    },
    {
      key: 'tp2',
      header: 'TP2',
      align: 'right',
      render: (r) => <span className={`mono ${r.tp2Hit ? 'text-up' : ''}`}>{r.tp2Hit ? '✓' : '—'}</span>,
    },
    {
      key: 'tp3',
      header: 'TP3',
      align: 'right',
      render: (r) => <span className={`mono ${r.tp3Hit ? 'text-up' : ''}`}>{r.tp3Hit ? '✓' : '—'}</span>,
    },
    {
      key: 'noTouch',
      header: 'No touch',
      align: 'right',
      render: (r) => <span className="mono">{r.noTouch ? 'YES' : '—'}</span>,
    },
    {
      key: 'mfeMae',
      header: 'MFE / MAE',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.mfeR,
      render: (r) => (
        <div className="mono" style={{ fontSize: 11, textAlign: 'right' }}>
          <div className="text-up">+₹{r.mfePoints.toFixed(1)} (+{r.mfeR}R)</div>
          <div className="text-down">-₹{r.maePoints.toFixed(1)} (-{r.maeR}R)</div>
        </div>
      ),
    },
    {
      key: 'outcome',
      header: 'Final Outcome',
      sortable: true,
      sortValue: (r) => r.finalOutcome,
      render: (r) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-start' }}>
          <StatusBadge label={r.finalOutcome.replace('_', ' ')} tone={outcomeBadgeTone(r.finalOutcome)} />
          {r.ambiguousBarResolved ? (
            <span className="mono" style={{ fontSize: 9.5, color: 'var(--status-warn)' }}>
              Same-bar SL/TP
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'netPnl',
      header: 'Net P&L',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.netPnl,
      render: (r) => (
        <div className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
          <span className={r.netPnl >= 0 ? 'text-up' : 'text-down'}>
            {r.netPnl >= 0 ? '+' : ''}₹{r.netPnl.toFixed(2)}
          </span>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {r.rMultiple >= 0 ? '+' : ''}{r.rMultiple}R · {r.barsHeld}b
          </div>
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Explicit Intrabar Resolution Documentation */}
      <div className="disclaimer-strip">
        <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>Intrabar Simultaneous Touch Rule:</strong> {policyNote}{' '}
          {ambiguousBarsCount > 0 ? (
            <strong>({ambiguousBarsCount} simultaneous SL/TP bar(s) encountered &amp; resolved in this run.)</strong>
          ) : null}
        </span>
      </div>

      {/* Aggregated Matrix: Setup | Signal | SL first | TP1 | TP2 | TP3 | No touch */}
      <Card
        title="Signal Outcome Summary Matrix (Setup × SL / TP1 / TP2 / TP3 / No Touch)"
        subtitle="Cumulative target reach counts: a trade reaching TP3 also crossed TP1 and TP2; SL first indicates stop hit prior to TP1."
      >
        <DataTable
          columns={summaryColumns}
          rows={setupSummary}
          rowKey={(r) => r.strategyId}
          emptyTitle="No Signals Triggered"
          emptyDescription="Adjust date range, strategy, or entry filters and click Run Backtest."
        />
      </Card>

      {/* Detailed Signal-by-Signal Outcome Log */}
      <Card
        title={`Detailed Signal Outcome Log (${filteredOutcomes.length} of ${outcomes.length})`}
        subtitle="Records exact IST signal timestamp, non-repainting next-bar entry, SL/T1/T2/T3, MFE, MAE, and final outcome."
        headerRight={
          <div className="filter-pill-row">
            {(['ALL', 'SL_FIRST', 'TP1', 'TP2', 'TP3', 'NO_TOUCH'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`filter-pill ${outcomeFilter === f ? 'active' : ''}`}
                onClick={() => setOutcomeFilter(f)}
              >
                {f === 'ALL' ? 'All' : f.replace('_', ' ')}
              </button>
            ))}
          </div>
        }
      >
        <DataTable
          columns={detailColumns}
          rows={filteredOutcomes}
          rowKey={(r) => r.id}
          emptyTitle="No Matching Outcomes"
          emptyDescription="No simulated trades match the selected outcome filter."
        />
      </Card>
    </div>
  );
};
