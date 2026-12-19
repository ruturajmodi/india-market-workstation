import React, { useState } from 'react';
import {
  Activity,
  Ban,
  FlaskConical,
  Info,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { DEFAULT_PAPER_SIMULATION_CONFIG } from '../../config/autoTradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import { PaperStressScenario } from '../../hooks/useAutoTrading';
import {
  AutoDailySessionCounter,
  CapitalAllocationSnapshot,
  PaperSimulationConfig,
  QueuedAutoSignal,
} from '../../types/autoTrading';
import { PaperOrder, PaperPosition } from '../../types/trading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge } from '../common/StatusBadge';

interface ActivePaperTradesPanelProps {
  openPositions: PaperPosition[];
  pendingOrders: PaperOrder[];
  queue: QueuedAutoSignal[];
  dailyCounter: AutoDailySessionCounter;
  capitalSnapshot: CapitalAllocationSnapshot;
  simConfig: PaperSimulationConfig;
  autoTradingEnabled: boolean;
  onChangeSimConfig: (next: PaperSimulationConfig) => void;
  onClosePosition: (positionId: string) => void;
  onCancelOrder: (orderId: string) => void;
  onSimulateScenario: (positionId: string, scenario: PaperStressScenario) => void;
}

export const ActivePaperTradesPanel: React.FC<ActivePaperTradesPanelProps> = ({
  openPositions,
  pendingOrders,
  queue,
  dailyCounter,
  capitalSnapshot,
  simConfig,
  autoTradingEnabled,
  onChangeSimConfig,
  onClosePosition,
  onCancelOrder,
  onSimulateScenario,
}) => {
  const [showSimEditor, setShowSimEditor] = useState(false);

  const patchSim = (p: Partial<PaperSimulationConfig>) => {
    onChangeSimConfig({ ...simConfig, ...p });
  };

  const pendingCols: DataTableColumn<PaperOrder>[] = [
    {
      key: 'id',
      header: 'Client Order ID',
      render: (o) => (
        <div>
          <strong className="mono" style={{ fontSize: 11.5 }}>{o.clientOrderId}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {o.strategyName} · {o.orderType}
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
      key: 'qty',
      header: 'Filled / Total',
      align: 'right',
      render: (o) => (
        <span className="mono">
          {o.filledQuantity ?? 0} / {o.quantity}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'State',
      render: (o) => (
        <StatusBadge
          label={o.status.replace('_', ' ')}
          tone={o.status === 'PARTIALLY_FILLED' ? 'info' : 'warning'}
        />
      ),
    },
    {
      key: 'action',
      header: 'Cancel',
      align: 'right',
      render: (o) => (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onCancelOrder(o.id)}
        >
          <Ban size={12} /> Cancel
        </button>
      ),
    },
  ];

  const queueCols: DataTableColumn<QueuedAutoSignal>[] = [
    {
      key: 'rank',
      header: 'Priority',
      render: (q) => <StatusBadge label={`${q.priorityScore}/100`} tone="info" />,
    },
    {
      key: 'sym',
      header: 'Waiting Setup',
      render: (q) => (
        <div>
          <strong>{q.symbol}</strong> ({q.direction}) · <span style={{ fontSize: 11.5 }}>{q.strategyName}</span>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            Entry ₹{q.entryPrice.toFixed(2)} · SL ₹{q.stopLoss.toFixed(2)} · Qty {q.estimatedQuantity}
          </div>
        </div>
      ),
    },
    {
      key: 'state',
      header: 'Lifecycle State',
      render: (q) => (
        <StatusBadge label={q.lifecycleState.replace(/_/g, ' ')} tone="warning" />
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Paper Engine Isolation & Summary Strip */}
      <div className="disclaimer-strip">
        <ShieldCheck size={15} className="text-up" style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          <strong>Automated Paper Trading Isolation:</strong> Paper execution simulates realistic Bid/Ask spread ({simConfig.bidAskSpreadBps} bps), adverse slippage ({simConfig.slippageBps} bps), latency ({simConfig.simulatedLatencyMs} ms), partial fills, price gaps, and NSE charges — and <strong>never accesses live broker order endpoints</strong>.{' '}
          {autoTradingEnabled && simConfig.autoPollIntervalSeconds > 0
            ? `Auto-poll loop active every ${simConfig.autoPollIntervalSeconds}s.`
            : 'Arm Auto Controller on Dashboard to activate scheduled polling.'}
        </span>
      </div>

      {/* Paper Dashboard Compact KPI Strip */}
      <div className="signal-kpi-strip">
        <div className="metric-box">
          <span className="metric-label">Daily Trades Used / Remaining</span>
          <strong className="metric-value mono">
            {dailyCounter.globalCompletedEntries} / {dailyCounter.maxDailyCompletedEntries}
          </strong>
          <span className="metric-sub mono">
            Remaining Slots: <strong>{dailyCounter.remainingDailySlots}</strong>
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Reserved Capital (Open + Pending)</span>
          <strong className="metric-value mono">
            ₹{capitalSnapshot.totalReservedCapital.toLocaleString('en-IN')}
          </strong>
          <span className="metric-sub mono">
            Available: ₹{capitalSnapshot.availableCapitalForNewEntries.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Waiting Queue (WAIT Policy)</span>
          <strong className="metric-value mono">{queue.length} Setup(s)</strong>
          <span className="metric-sub">Revalidated automatically after closure</span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Session-End &amp; Invalidation Exit</span>
          <strong className="metric-value mono">
            {simConfig.enableSessionEndExit ? `${simConfig.sessionEndExitIst} IST` : 'OFF'}
          </strong>
          <span className="metric-sub">
            Invalidation: {simConfig.enableStrategyInvalidationExit ? 'ON' : 'OFF'} · Gaps:{' '}
            {simConfig.enableGapSimulation ? 'ON' : 'OFF'}
          </span>
        </div>
      </div>

      {/* Active Open Positions with Full Telemetry & Paper Scenario Stress Tester */}
      <Card
        title={`Current Open Automated Paper Positions (${openPositions.length})`}
        subtitle="Managed strictly under original strategy rules (WAIT policy: never closed to chase a stronger signal)."
        headerRight={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowSimEditor((v) => !v)}
          >
            <Sliders size={13} />
            {showSimEditor ? 'Hide Paper Sim Settings' : 'Paper Simulation Settings'}
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {showSimEditor ? (
            <div className="commentary-item" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <strong style={{ fontSize: 12.5 }}>Realistic Paper Execution Simulation Parameters</strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChangeSimConfig({ ...DEFAULT_PAPER_SIMULATION_CONFIG })}
                >
                  <RotateCcw size={12} /> Defaults
                </button>
              </div>

              <div className="scanner-controls-grid">
                <div className="control-field">
                  <label>Bid/Ask Spread (bps)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    max={50}
                    value={simConfig.bidAskSpreadBps}
                    onChange={(e) => patchSim({ bidAskSpreadBps: Math.max(1, Number(e.target.value) || 4) })}
                  />
                </div>
                <div className="control-field">
                  <label>Adverse Slippage (bps)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    max={50}
                    value={simConfig.slippageBps}
                    onChange={(e) => patchSim({ slippageBps: Math.max(0, Number(e.target.value) || 5) })}
                  />
                </div>
                <div className="control-field">
                  <label>Order Latency (ms)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    max={5000}
                    step={20}
                    value={simConfig.simulatedLatencyMs}
                    onChange={(e) => patchSim({ simulatedLatencyMs: Math.max(0, Number(e.target.value) || 180) })}
                  />
                </div>
                <div className="control-field">
                  <label>Auto-Poll Interval (sec, 0=off)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={0}
                    max={300}
                    step={5}
                    value={simConfig.autoPollIntervalSeconds}
                    onChange={(e) => patchSim({ autoPollIntervalSeconds: Math.max(0, Number(e.target.value) || 0) })}
                  />
                </div>
                <div className="control-field">
                  <label>Partial Fill Qty Threshold / Ratio %</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <input
                      className="input mono"
                      type="number"
                      min={10}
                      value={simConfig.partialFillLiquidityThresholdQty}
                      onChange={(e) =>
                        patchSim({ partialFillLiquidityThresholdQty: Math.max(10, Number(e.target.value) || 250) })
                      }
                    />
                    <input
                      className="input mono"
                      type="number"
                      min={20}
                      max={90}
                      value={simConfig.partialFillRatioPct}
                      onChange={(e) =>
                        patchSim({ partialFillRatioPct: Math.max(20, Math.min(90, Number(e.target.value) || 60)) })
                      }
                    />
                  </div>
                </div>
                <div className="control-field">
                  <label>Session-End Exit Time (IST)</label>
                  <input
                    className="input mono"
                    value={simConfig.sessionEndExitIst}
                    onChange={(e) => patchSim({ sessionEndExitIst: e.target.value })}
                    placeholder="15:15"
                  />
                </div>
                <div className="control-field" style={{ gridColumn: 'span 2' }}>
                  <label>Target Partial Splits (T1% / T2% / T3%)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    <input
                      className="input mono"
                      type="number"
                      min={10}
                      max={100}
                      value={simConfig.tp1BookPct}
                      onChange={(e) => patchSim({ tp1BookPct: Number(e.target.value) || 40 })}
                    />
                    <input
                      className="input mono"
                      type="number"
                      min={0}
                      max={100}
                      value={simConfig.tp2BookPct}
                      onChange={(e) => patchSim({ tp2BookPct: Number(e.target.value) || 30 })}
                    />
                    <input
                      className="input mono"
                      type="number"
                      min={0}
                      max={100}
                      value={simConfig.tp3BookPct}
                      onChange={(e) => patchSim({ tp3BookPct: Number(e.target.value) || 30 })}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={simConfig.enablePartialFills}
                    onChange={(e) => patchSim({ enablePartialFills: e.target.checked })}
                  />
                  Partial Fills
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={simConfig.enableGapSimulation}
                    onChange={(e) => patchSim({ enableGapSimulation: e.target.checked })}
                  />
                  Realistic Price Gaps
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={simConfig.enableStrategyInvalidationExit}
                    onChange={(e) => patchSim({ enableStrategyInvalidationExit: e.target.checked })}
                  />
                  Strategy Invalidation Exit
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={simConfig.enableSessionEndExit}
                    onChange={(e) => patchSim({ enableSessionEndExit: e.target.checked })}
                  />
                  Session-End Square-Off
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={simConfig.trailSlAfterT1}
                    onChange={(e) => patchSim({ trailSlAfterT1: e.target.checked })}
                  />
                  Trail SL After T1
                </label>
              </div>
            </div>
          ) : null}

          {openPositions.length === 0 ? (
            <EmptyState
              icon={<Activity size={24} />}
              title="No Active Open Paper Positions"
              description='Run a Central Cycle on the Auto Trading Dashboard (with Preview DEMO Data or live feed) to open an automated paper trade.'
            />
          ) : (
            openPositions.map((pos) => {
              const reservedRs = Number((pos.averageEntry * pos.openQuantity).toFixed(2));
              return (
                <div key={pos.id} className="commentary-item" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 16 }}>{pos.symbol}</strong>
                      <StatusBadge label={pos.direction} tone={pos.direction === 'LONG' ? 'positive' : 'negative'} />
                      <StatusBadge label={pos.strategyName} tone="info" />
                      <StatusBadge label={pos.status.replace('_', ' ')} tone="neutral" />
                    </div>
                    <strong
                      className={`mono ${pos.unrealizedPnl >= 0 ? 'text-up' : 'text-down'}`}
                      style={{ fontSize: 15 }}
                    >
                      MTM: {pos.unrealizedPnl >= 0 ? '+' : ''}₹{pos.unrealizedPnl.toFixed(2)} (
                      {pos.unrealizedPnlPct >= 0 ? '+' : ''}
                      {pos.unrealizedPnlPct}%)
                    </strong>
                  </div>

                  <div className="signal-levels-grid mono">
                    <div className="signal-level-cell">
                      <span className="signal-level-label">Entry / Open Qty / Reserved</span>
                      <strong>
                        ₹{pos.averageEntry.toFixed(2)} × {pos.openQuantity}/{pos.initialQuantity} (₹{reservedRs.toLocaleString('en-IN')})
                      </strong>
                    </div>
                    <div className="signal-level-cell">
                      <span className="signal-level-label">LTP / Active SL (Orig SL)</span>
                      <span>
                        ₹{pos.lastPrice.toFixed(2)} /{' '}
                        <strong className="text-down">₹{pos.stopLoss.toFixed(2)}</strong> (orig ₹{pos.originalStopLoss.toFixed(2)})
                      </span>
                    </div>
                    <div className="signal-level-cell">
                      <span className="signal-level-label">Targets (T1 / T2 / T3)</span>
                      <strong className="text-up">
                        {pos.tp1Hit ? '✓' : ''}{pos.target1.toFixed(1)} / {pos.tp2Hit ? '✓' : ''}{pos.target2.toFixed(1)} / {pos.target3.toFixed(1)}
                      </strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 11.5 }}>
                    <span className="mono" style={{ color: 'var(--text-muted)' }}>
                      Opened {formatIstTimestamp(pos.openedAt)} · Spread ₹{(pos.entrySpread ?? 0).toFixed(2)} · Latency {pos.entryLatencyMs ?? 0}ms · Realised ₹{pos.realizedPnlNet.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => onClosePosition(pos.id)}
                    >
                      Manual Close
                    </button>
                  </div>

                  {/* Paper Execution Lifecycle Stress Tester */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                      paddingTop: 8,
                      borderTop: '1px dashed var(--border-subtle)',
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)' }}>
                      <FlaskConical size={12} /> Paper Exit Simulator:
                    </span>
                    <button type="button" className="btn btn-sm" onClick={() => onSimulateScenario(pos.id, 'HIT_TP1')}>
                      Sim TP1 + Trail SL
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onSimulateScenario(pos.id, 'HIT_SL')}>
                      Sim Hit SL
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onSimulateScenario(pos.id, 'GAP_PAST_SL')}>
                      Sim Gap-Past SL
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onSimulateScenario(pos.id, 'STRATEGY_INVALIDATION')}>
                      Sim Invalidation
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => onSimulateScenario(pos.id, 'SESSION_END_EXIT')}>
                      Sim 15:15 Exit
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* Pending / Partially Filled Orders + Waiting Priority Queue */}
      <div className="grid-auto-2">
        <Card
          title={`Pending & Partial Orders (${pendingOrders.length})`}
          subtitle="Cancel unfilled orders to free reserved capital & daily slots."
        >
          <DataTable
            columns={pendingCols}
            rows={pendingOrders}
            rowKey={(o) => o.id}
            emptyTitle="No Pending Orders"
            emptyDescription="Pending limit orders and partial-fill remainders appear here."
          />
        </Card>

        <Card
          title={`Waiting Priority Queue (${queue.length})`}
          subtitle="Ranked signals waiting under WAIT policy — auto-revalidated upon position close."
        >
          <DataTable
            columns={queueCols}
            rows={queue.slice(0, 8)}
            rowKey={(q) => q.id}
            emptyTitle="Queue Empty"
            emptyDescription="Valid signals waiting behind an active trade appear here."
          />
          {queue.length > 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Info size={12} /> Close or simulate an exit on your open trade to watch the top eligible queued setup automatically revalidate and execute.
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
};
