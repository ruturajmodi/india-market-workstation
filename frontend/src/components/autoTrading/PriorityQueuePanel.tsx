import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { DEFAULT_PRIORITY_WEIGHTS } from '../../config/autoTradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  ExecutionLockState,
  PriorityWeightConfig,
  QueuedAutoSignal,
} from '../../types/autoTrading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface PriorityQueuePanelProps {
  queue: QueuedAutoSignal[];
  weights: PriorityWeightConfig;
  lockState: ExecutionLockState;
  runningCycle: boolean;
  onChangeWeights: (next: PriorityWeightConfig) => void;
  onRevalidateQueueNow: () => void;
  onClearQueue: () => void;
  onClearUncertainLock: () => void;
}

const WEIGHT_FIELDS: Array<{ key: keyof PriorityWeightConfig; label: string }> = [
  { key: 'confirmationStrength', label: 'Confirmation Strength' },
  { key: 'trendAlignment', label: 'Trend Alignment' },
  { key: 'volumeConfirmation', label: 'Volume Confirmation' },
  { key: 'marketStructure', label: 'Market Structure' },
  { key: 'entryQuality', label: 'Entry Quality' },
  { key: 'riskRewardRatio', label: 'Risk-Reward Ratio' },
  { key: 'stopLossDistance', label: 'Stop-Loss Distance' },
  { key: 'executionCost', label: 'Execution Cost Impact' },
  { key: 'signalFreshness', label: 'Signal Freshness' },
  { key: 'historicalPerformance', label: 'Strategy Historical Perf' },
];

export const PriorityQueuePanel: React.FC<PriorityQueuePanelProps> = ({
  queue,
  weights,
  lockState,
  runningCycle,
  onChangeWeights,
  onRevalidateQueueNow,
  onClearQueue,
  onClearUncertainLock,
}) => {
  const [inspectSignal, setInspectSignal] = useState<QueuedAutoSignal | null>(null);
  const [showWeights, setShowWeights] = useState(false);

  const weightSum = WEIGHT_FIELDS.reduce((acc, f) => acc + (weights[f.key] || 0), 0);

  const queueCols: DataTableColumn<QueuedAutoSignal>[] = [
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      sortValue: (q) => q.priorityScore,
      render: (q) => (
        <StatusBadge
          label={`${q.priorityScore}/100`}
          tone={q.priorityScore >= 80 ? 'positive' : q.priorityScore >= 65 ? 'info' : 'warning'}
        />
      ),
    },
    {
      key: 'symbol',
      header: 'Signal ID / Instrument',
      render: (q) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <strong>{q.symbol}</strong>
            <StatusBadge label={q.direction} tone={q.direction === 'BULLISH' ? 'positive' : 'negative'} />
          </div>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {q.strategyName} · {q.timeframe} · #{q.signalId.slice(-8)}
          </div>
        </div>
      ),
    },
    {
      key: 'levels',
      header: 'Entry / SL / Targets',
      render: (q) => (
        <div className="mono" style={{ fontSize: 11 }}>
          <div>
            In ₹{q.entryPrice.toFixed(2)} · SL <span className="text-down">₹{q.stopLoss.toFixed(2)}</span>
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            T1 {q.target1.toFixed(1)} · T2 {q.target2.toFixed(1)} · T3 {q.target3.toFixed(1)}
          </div>
        </div>
      ),
    },
    {
      key: 'capital',
      header: 'Capital / Risk Req',
      align: 'right',
      render: (q) => (
        <div className="mono" style={{ fontSize: 11, textAlign: 'right' }}>
          <div>₹{q.capitalRequirement.toLocaleString('en-IN')} ({q.estimatedQuantity} qty)</div>
          <div style={{ color: 'var(--text-muted)' }}>Risk ₹{q.riskRequirement.toFixed(0)}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status & Timestamps',
      render: (q) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <StatusBadge
            label={`${q.validationStatus} · ${q.lifecycleState.replace(/_/g, ' ')}`}
            tone={q.validationStatus === 'VALID' ? 'info' : 'negative'}
          />
          <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            Sig {formatIstTimestamp(q.signalTimestamp).split(' ')[1]} · Exp {formatIstTimestamp(q.expiryTimestamp).split(' ')[1]} IST
          </span>
        </div>
      ),
    },
    {
      key: 'audit',
      header: 'Score',
      align: 'right',
      render: (q) => (
        <button type="button" className="btn btn-sm" onClick={() => setInspectSignal(q)}>
          <Eye size={12} /> 10 Factors
        </button>
      ),
    },
  ];

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Atomic Execution Lock Status (Phase 12H) */}
        <Card
          title="Atomic Execution Lock & Race-Condition Guard"
          subtitle="Guarantees only ONE execution request passes at a time across all strategies and blocks entries if execution state is uncertain."
          headerRight={
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <StatusBadge
                label={
                  lockState.uncertainExecutionBlocked
                    ? 'UNCERTAIN — RECONCILE'
                    : lockState.locked
                    ? 'LOCK HELD'
                    : 'LOCK READY'
                }
                tone={
                  lockState.uncertainExecutionBlocked
                    ? 'negative'
                    : lockState.locked
                    ? 'warning'
                    : 'positive'
                }
              />
              {lockState.uncertainExecutionBlocked ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={onClearUncertainLock}>
                  <Unlock size={13} /> Mark Reconciled
                </button>
              ) : null}
            </div>
          }
        >
          {lockState.lastChecks.length === 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <ShieldCheck size={16} className="text-up" />
              <span>
                Atomic Execution Lock is idle and armed. Click <strong>Revalidate Queue Now</strong> to run all 7 mandatory lock pre-checks.
              </span>
            </div>
          ) : (
            <div className="grid-auto-2">
              {lockState.lastChecks.map((chk) => (
                <div key={chk.key} className={`audit-row ${chk.passed ? '' : 'failed'}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12 }}>
                    {chk.passed ? (
                      <CheckCircle2 size={13} className="text-up" />
                    ) : (
                      <XCircle size={13} className="text-down" />
                    )}
                    <span>{chk.label}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{chk.detail}</div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Persistent Ranked Priority Queue (Phase 12G) */}
        <Card
          title={`Persistent Trade Priority Queue (${queue.length})`}
          subtitle="Ranked by transparent 10-factor Priority Score. Waiting signals never reserve capital and are revalidated immediately before execution."
          headerRight={
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowWeights((v) => !v)}
              >
                <Sliders size={13} />
                {showWeights ? 'Hide Priority Weights' : 'Configure Priority Weights'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={onRevalidateQueueNow}
                disabled={runningCycle}
              >
                <RefreshCw size={13} />
                {runningCycle ? 'Revalidating...' : 'Revalidate Queue Now'}
              </button>
              {queue.length > 0 ? (
                <button type="button" className="btn btn-sm" onClick={onClearQueue}>
                  <Trash2 size={13} />
                  Clear Queue
                </button>
              ) : null}
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {showWeights ? (
              <div className="commentary-item" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 12.5 }}>
                    Configurable 10-Factor Priority Score Weights (Normalized automatically · Raw Sum: {weightSum})
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onChangeWeights({ ...DEFAULT_PRIORITY_WEIGHTS })}
                  >
                    <RotateCcw size={12} /> Reset Defaults
                  </button>
                </div>
                <div className="scanner-controls-grid">
                  {WEIGHT_FIELDS.map((f) => (
                    <div key={f.key} className="control-field">
                      <label>{f.label}</label>
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        max={50}
                        value={weights[f.key]}
                        onChange={(e) =>
                          onChangeWeights({
                            ...weights,
                            [f.key]: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Lock size={11} /> A high priority score NEVER overrides mandatory 12-point validation, capital caps, or risk limits.
                </div>
              </div>
            ) : null}

            <DataTable
              columns={queueCols}
              rows={queue}
              rowKey={(q) => q.id}
              emptyTitle="Trade Priority Queue Is Empty"
              emptyDescription="When multiple valid strategies trigger while an active trade is open (WAIT policy), eligible signals rank here with live expiry timers."
            />
          </div>
        </Card>
      </div>

      {/* 10-Factor Priority Breakdown Modal */}
      <Modal
        isOpen={Boolean(inspectSignal)}
        title={
          inspectSignal
            ? `10-Factor Priority Breakdown — ${inspectSignal.symbol} (${inspectSignal.priorityScore}/100)`
            : 'Priority Score Breakdown'
        }
        onClose={() => setInspectSignal(null)}
        size="lg"
      >
        {inspectSignal ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span className="mono" style={{ fontSize: 12 }}>
                {inspectSignal.strategyName} · {inspectSignal.direction} · Entry ₹{inspectSignal.entryPrice.toFixed(2)} · SL ₹{inspectSignal.stopLoss.toFixed(2)}
              </span>
              <StatusBadge label={`PRIORITY ${inspectSignal.priorityScore}/100`} tone="info" />
            </div>

            {inspectSignal.priorityBreakdown ? (
              <div className="grid-auto-2">
                {inspectSignal.priorityBreakdown.factors.map((f) => (
                  <div key={f.key} className="commentary-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <strong>{f.label}</strong>
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {f.weightedPoints.toFixed(1)} / {f.weight.toFixed(1)}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{f.detail}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Re-run a Central Cycle to populate full 10-factor weights for this queued item.
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </>
  );
};
