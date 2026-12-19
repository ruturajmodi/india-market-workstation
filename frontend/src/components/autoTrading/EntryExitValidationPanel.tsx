import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, XCircle } from 'lucide-react';
import {
  AutoCapitalConfig,
  MultiStrategyEvaluatedCandidate,
} from '../../types/autoTrading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface EntryExitValidationPanelProps {
  capitalConfig: AutoCapitalConfig;
  candidates: MultiStrategyEvaluatedCandidate[];
}

export const EntryExitValidationPanel: React.FC<EntryExitValidationPanelProps> = ({
  capitalConfig,
  candidates,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'VALID' | 'REJECTED'>('ALL');
  const [selected, setSelected] = useState<MultiStrategyEvaluatedCandidate | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'VALID') return candidates.filter((c) => c.validation.valid);
    if (filter === 'REJECTED') return candidates.filter((c) => !c.validation.valid);
    return candidates;
  }, [candidates, filter]);

  const validCount = candidates.filter((c) => c.validation.valid).length;
  const rejectedCount = candidates.length - validCount;

  const cols: DataTableColumn<MultiStrategyEvaluatedCandidate>[] = [
    {
      key: 'symbol',
      header: 'Symbol & Strategy',
      sortable: true,
      sortValue: (c) => c.symbol,
      render: (c) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <strong>{c.symbol}</strong>
            <StatusBadge label={c.direction} tone={c.direction === 'BULLISH' ? 'positive' : 'negative'} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {c.autoStrategyName} ({c.timeframe})
            {c.orbRange ? ` · ORB ${c.orbRange.low}–${c.orbRange.high}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'levels',
      header: 'Entry / SL / T1',
      render: (c) => (
        <span className="mono" style={{ fontSize: 11.5 }}>
          ₹{c.entryPrice.toFixed(2)} / <span className="text-down">₹{c.stopLoss.toFixed(2)}</span> /{' '}
          <span className="text-up">₹{c.target1.toFixed(2)}</span> (1:{c.rrT1})
        </span>
      ),
    },
    {
      key: 'gates',
      header: '12-Point Validation',
      align: 'right',
      sortable: true,
      sortValue: (c) => c.validation.gates.filter((g) => g.passed).length,
      render: (c) => {
        const passed = c.validation.gates.filter((g) => g.passed).length;
        return (
          <StatusBadge
            label={c.validation.valid ? `PASS (${passed}/12)` : `REJECTED (${passed}/12)`}
            tone={c.validation.valid ? 'positive' : 'negative'}
          />
        );
      },
    },
    {
      key: 'reason',
      header: 'Primary Result / Rejection Reason',
      render: (c) => (
        <span style={{ fontSize: 11.5, color: c.validation.valid ? 'var(--market-up)' : 'var(--market-down)' }}>
          {c.validation.valid
            ? `Eligible for Priority Queue (Score ${c.priorityScore}, Qty ${c.validation.estimatedQuantity})`
            : c.validation.reasons[0] || 'Failed validation.'}
        </span>
      ),
    },
    {
      key: 'inspect',
      header: 'Audit',
      align: 'right',
      render: (c) => (
        <button type="button" className="btn btn-sm" onClick={() => setSelected(c)}>
          <Eye size={12} /> 12 Gates
        </button>
      ),
    },
  ];

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Card
          title="Central Entry, Exit & WAIT-Policy Governance Rules"
          subtitle="Applied uniformly across all 8 automated strategies before any signal can enter the Priority Queue."
        >
          <div className="grid-auto-2">
            <div className="commentary-item">
              <strong style={{ fontSize: 13 }}>12-Point Mandatory Entry Validation</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: 'var(--text-secondary)' }}>
                <li>Fresh non-stale market data, confirmed non-repainting candle close &amp; IST strategy session window.</li>
                <li>Entry deviation (&le; {capitalConfig.maxEntryDeviationPct}%), spread/slippage ceiling, volume &amp; momentum confirmation, and market-structure headroom.</li>
                <li>Valid Stop-Loss within ATR cap, minimum Risk-Reward, Capital &amp; lot-size check, Global + per-strategy daily limits &amp; post-exit cooldown, duplicate &amp; sector correlation guards.</li>
              </ul>
            </div>

            <div className="commentary-item">
              <strong style={{ fontSize: 13 }}>Exit &amp; WAIT-Policy Enforcement</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: 'var(--text-secondary)' }}>
                <li><strong>Default Policy = WAIT:</strong> A stronger new signal NEVER closes or replaces an open position.</li>
                <li>Active trades exit strictly on their strategy&apos;s Stop-Loss, Target 1/2/3 partial splits, Trailing SL, strategy invalidation, or manual square-off.</li>
                <li>Queue revalidation executes only after complete closure and reconciliation of the open position.</li>
              </ul>
            </div>
          </div>
        </Card>

        <Card
          title={`Live 12-Point Signal Validation & Rejection Audit (${validCount} Valid / ${rejectedCount} Rejected)`}
          subtitle='Run a Central Cycle from Auto Trading Dashboard to populate live 12-gate pass/fail records.'
          headerRight={
            <div className="filter-pill-row">
              {(['ALL', 'VALID', 'REJECTED'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`filter-pill ${filter === f ? 'active' : ''}`}
                  onClick={() => setFilter(f)}
                >
                  {f === 'ALL'
                    ? `All (${candidates.length})`
                    : f === 'VALID'
                    ? `Valid (${validCount})`
                    : `Rejected (${rejectedCount})`}
                </button>
              ))}
            </div>
          }
        >
          <DataTable
            columns={cols}
            rows={filtered}
            rowKey={(c) => c.id}
            emptyTitle="No Multi-Strategy Scan Candidates Yet"
            emptyDescription='Click "Run Central Cycle" on the Auto Trading Dashboard (with DEMO Data or live feed) to inspect all 12 validation gates per candidate.'
          />
        </Card>
      </div>

      {/* 12-Gate Breakdown Modal */}
      <Modal
        isOpen={Boolean(selected)}
        title={selected ? `12-Point Signal Validation — ${selected.symbol} (${selected.autoStrategyName})` : 'Validation Audit'}
        onClose={() => setSelected(null)}
        size="lg"
      >
        {selected ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span className="mono" style={{ fontSize: 12 }}>
                {selected.direction} · Entry ₹{selected.entryPrice.toFixed(2)} · SL ₹{selected.stopLoss.toFixed(2)} · T1 ₹{selected.target1.toFixed(2)} (1:{selected.rrT1})
              </span>
              <StatusBadge
                label={selected.validation.valid ? 'ALL 12 GATES PASSED' : 'SIGNAL REJECTED'}
                tone={selected.validation.valid ? 'positive' : 'negative'}
              />
            </div>

            <div className="grid-auto-2">
              {selected.validation.gates.map((g) => (
                <div key={g.key} className={`audit-row ${g.passed ? '' : 'failed'}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12 }}>
                    {g.passed ? (
                      <CheckCircle2 size={14} className="text-up" />
                    ) : (
                      <XCircle size={14} className="text-down" />
                    )}
                    <span>{g.label}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{g.detail}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
};
