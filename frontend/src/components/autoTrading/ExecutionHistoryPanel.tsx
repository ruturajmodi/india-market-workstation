import React, { useState } from 'react';
import { Ban, Trash2 } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  AutoExecutionRecord,
  TradeLifecycleTransition,
} from '../../types/autoTrading';
import { PaperOrder } from '../../types/trading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface ExecutionHistoryPanelProps {
  executionLog: AutoExecutionRecord[];
  lifecycleLog: TradeLifecycleTransition[];
  orders: PaperOrder[];
  onCancelOrder: (orderId: string) => void;
  onClearExecutionHistory: () => void;
  onClearLifecycleHistory: () => void;
}

export const ExecutionHistoryPanel: React.FC<ExecutionHistoryPanelProps> = ({
  executionLog,
  lifecycleLog,
  orders,
  onCancelOrder,
  onClearExecutionHistory,
  onClearLifecycleHistory,
}) => {
  const [subView, setSubView] = useState<'executions' | 'lifecycle' | 'orders'>('executions');

  const execCols: DataTableColumn<AutoExecutionRecord>[] = [
    {
      key: 'time',
      header: 'Time (IST)',
      render: (r) => <span className="mono" style={{ fontSize: 11 }}>{formatIstTimestamp(r.timestamp)}</span>,
    },
    {
      key: 'symbol',
      header: 'Symbol & Strategy',
      render: (r) => (
        <div>
          <strong>{r.symbol}</strong> · <span style={{ fontSize: 12 }}>{r.strategyName}</span>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {r.mode} · Priority {r.priorityScore} · Qty {r.quantity} @ ₹{r.entryPrice.toFixed(2)}
          </div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Controller Action',
      render: (r) => (
        <StatusBadge
          label={r.action.replace(/_/g, ' ')}
          tone={
            r.action === 'EXECUTED_PAPER'
              ? 'positive'
              : r.action === 'QUEUED_WAIT_POLICY'
              ? 'warning'
              : 'negative'
          }
        />
      ),
    },
    {
      key: 'reason',
      header: 'Decision Audit Reason',
      render: (r) => <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.reason}</span>,
    },
  ];

  const lifecycleCols: DataTableColumn<TradeLifecycleTransition>[] = [
    {
      key: 'ts',
      header: 'Timestamp (IST)',
      render: (t) => <span className="mono" style={{ fontSize: 11 }}>{formatIstTimestamp(t.timestamp)}</span>,
    },
    {
      key: 'sym',
      header: 'Symbol & Strategy',
      render: (t) => (
        <div>
          <strong>{t.symbol}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.strategyName}</div>
        </div>
      ),
    },
    {
      key: 'transition',
      header: 'State Transition (14-State Machine)',
      render: (t) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          {t.fromState ? <span className="mini-tag mono">{t.fromState}</span> : null}
          {t.fromState ? <span className="mono">→</span> : null}
          <StatusBadge
            label={t.toState.replace(/_/g, ' ')}
            tone={
              t.toState === 'POSITION_ACTIVE' || t.toState === 'FILLED' || t.toState === 'CLOSED'
                ? 'positive'
                : t.toState === 'REJECTED' || t.toState === 'EXPIRED'
                ? 'negative'
                : t.toState === 'PARTIALLY_FILLED' || t.toState === 'WAITING_POSITION_CLOSE' || t.toState === 'WAITING_CAPITAL'
                ? 'warning'
                : 'info'
            }
          />
        </div>
      ),
    },
    {
      key: 'detail',
      header: 'Transition Detail',
      render: (t) => <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{t.detail}</span>,
    },
  ];

  const orderCols: DataTableColumn<PaperOrder>[] = [
    {
      key: 'cid',
      header: 'Order / Time (IST)',
      render: (o) => (
        <div>
          <strong className="mono" style={{ fontSize: 11.5 }}>{o.clientOrderId}</strong>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {formatIstTimestamp(o.createdAt)} · {o.strategyName}
          </div>
        </div>
      ),
    },
    {
      key: 'sym',
      header: 'Symbol / Side',
      render: (o) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <strong>{o.symbol}</strong>
          <StatusBadge label={o.side} tone={o.side === 'BUY' ? 'positive' : 'negative'} />
        </div>
      ),
    },
    {
      key: 'fill',
      header: 'Qty / Fill Telemetry',
      align: 'right',
      render: (o) => (
        <div className="mono" style={{ fontSize: 11, textAlign: 'right' }}>
          <div>
            {o.filledQuantity ?? (o.status === 'FILLED' ? o.quantity : 0)}/{o.quantity} @{' '}
            {o.filledPrice ? `₹${o.filledPrice.toFixed(2)}` : `Req ₹${o.requestedPrice.toFixed(2)}`}
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            Spr ₹{(o.spreadApplied ?? 0).toFixed(2)} · Slip ₹{o.slippageApplied.toFixed(2)} · {o.latencyMs ?? 0}ms
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => (
        <StatusBadge
          label={o.status.replace('_', ' ')}
          tone={
            o.status === 'FILLED'
              ? 'positive'
              : o.status === 'PARTIALLY_FILLED' || o.status === 'PENDING'
              ? 'warning'
              : 'negative'
          }
        />
      ),
    },
    {
      key: 'act',
      header: 'Action',
      align: 'right',
      render: (o) =>
        o.status === 'PENDING' || o.status === 'PARTIALLY_FILLED' ? (
          <button type="button" className="btn btn-sm" onClick={() => onCancelOrder(o.id)}>
            <Ban size={12} /> Cancel
          </button>
        ) : (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
        ),
    },
  ];

  return (
    <Card
      title="Execution History, 14-State Trade Lifecycle & Paper Order Book"
      subtitle="Complete audit trail of Central Controller decisions, explicit state transitions, realistic spread/slippage/latency fills & rejections."
      headerRight={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <div className="tf-bar">
            <button
              type="button"
              className={`tf-btn ${subView === 'executions' ? 'active' : ''}`}
              onClick={() => setSubView('executions')}
            >
              Decisions ({executionLog.length})
            </button>
            <button
              type="button"
              className={`tf-btn ${subView === 'lifecycle' ? 'active' : ''}`}
              onClick={() => setSubView('lifecycle')}
            >
              14-State Log ({lifecycleLog.length})
            </button>
            <button
              type="button"
              className={`tf-btn ${subView === 'orders' ? 'active' : ''}`}
              onClick={() => setSubView('orders')}
            >
              Orders ({orders.length})
            </button>
          </div>
          {subView === 'executions' && executionLog.length > 0 ? (
            <button type="button" className="btn btn-sm" onClick={onClearExecutionHistory}>
              <Trash2 size={13} /> Clear
            </button>
          ) : null}
          {subView === 'lifecycle' && lifecycleLog.length > 0 ? (
            <button type="button" className="btn btn-sm" onClick={onClearLifecycleHistory}>
              <Trash2 size={13} /> Clear
            </button>
          ) : null}
        </div>
      }
    >
      {subView === 'executions' ? (
        <DataTable
          columns={execCols}
          rows={executionLog.slice(0, 60)}
          rowKey={(r) => r.id}
          emptyTitle="No Automated Executions Logged Yet"
          emptyDescription='Click "Run Central Cycle" on the Auto Trading Dashboard to log real controller decisions.'
        />
      ) : subView === 'lifecycle' ? (
        <DataTable
          columns={lifecycleCols}
          rows={lifecycleLog.slice(0, 80)}
          rowKey={(t) => t.id}
          emptyTitle="No Lifecycle Transitions Recorded Yet"
          emptyDescription="State transitions (Signal Detected → Validated → Queued → Submitted → Filled → Active → Exit Pending → Closed) appear here with timestamps."
        />
      ) : (
        <DataTable
          columns={orderCols}
          rows={orders.slice(0, 60)}
          rowKey={(o) => o.id}
          emptyTitle="No Paper Orders Submitted Yet"
          emptyDescription="Filled, partially filled, pending, cancelled, and rejected simulated paper orders appear here."
        />
      )}
    </Card>
  );
};
