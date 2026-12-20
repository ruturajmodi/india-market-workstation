import React from 'react';
import {
  Activity,
  Bot,
  Lock,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { CENTRAL_ARCHITECTURE_MODULES } from '../../config/autoTradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  AutoCapitalConfig,
  AutoStrategyConfig,
  AutoDailySessionCounter,
  AutoTradingSubTab,
  AutomationStatus,
  CapitalAllocationSnapshot,
  QueuedAutoSignal,
} from '../../types/autoTrading';
import { ApiHealthSnapshot, MarketSessionInfo } from '../../types/market';
import { BrokerConnectionStatus, PaperPosition } from '../../types/trading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge } from '../common/StatusBadge';

interface AutoTradingDashboardProps {
  automationStatus: AutomationStatus;
  autoTradingEnabled: boolean;
  effectiveMode: 'PAPER' | 'LIVE';
  enabledStrategies: AutoStrategyConfig[];
  openPositions: PaperPosition[];
  dailyCounter: AutoDailySessionCounter;
  capitalSnapshot: CapitalAllocationSnapshot;
  capitalConfig: AutoCapitalConfig;
  realizedTodayNet: number;
  unrealizedTotal: number;
  rejectedTodayCount: number;
  queue: QueuedAutoSignal[];
  apiHealth: ApiHealthSnapshot;
  brokerStatus: BrokerConnectionStatus | null;
  sessionInfo: MarketSessionInfo;
  runningCycle: boolean;
  onToggleAutomation: () => void;
  onRunCycle: () => void;
  onClosePosition: (positionId: string) => void;
  onSelectSubTab: (tab: AutoTradingSubTab) => void;
}

function statusMeta(
  status: AutomationStatus
): { label: string; tone: 'positive' | 'warning' | 'negative' | 'info' | 'neutral' } {
  switch (status) {
    case 'RUNNING':
      return { label: 'ACTIVE (MONITORING)', tone: 'positive' };
    case 'IDLE':
      return { label: 'IDLE (WAIT POLICY)', tone: 'info' };
    case 'PAUSED':
      return { label: 'PAUSED', tone: 'neutral' };
    case 'LOCKED_DAILY_LIMIT':
      return { label: 'DAILY LIMIT REACHED', tone: 'warning' };
    case 'LOCKED_RISK':
      return { label: 'RISK LOCKED', tone: 'negative' };
    case 'KILL_SWITCH':
      return { label: 'KILL SWITCH ACTIVE', tone: 'negative' };
  }
}

export const AutoTradingDashboard: React.FC<AutoTradingDashboardProps> = ({
  automationStatus,
  autoTradingEnabled,
  effectiveMode,
  enabledStrategies,
  openPositions,
  dailyCounter,
  capitalSnapshot,
  capitalConfig,
  realizedTodayNet,
  unrealizedTotal,
  rejectedTodayCount,
  queue,
  apiHealth,
  brokerStatus,
  sessionInfo,
  runningCycle,
  onToggleAutomation,
  onRunCycle,
  onClosePosition,
  onSelectSubTab,
}) => {
  const st = statusMeta(automationStatus);
  const currentOpen = openPositions[0] || null;
  const totalTodayPnl = Number((realizedTodayNet + unrealizedTotal).toFixed(2));

  const archCols: DataTableColumn<(typeof CENTRAL_ARCHITECTURE_MODULES)[number]>[] = [
    {
      key: 'name',
      header: 'Central Module',
      render: (m) => <strong>{m.name}</strong>,
    },
    {
      key: 'status',
      header: 'State',
      render: (m) => (
        <StatusBadge
          label={m.status.replace('_', ' ')}
          tone={m.status === 'ACTIVE' ? 'positive' : m.status === 'REUSED' ? 'info' : 'warning'}
        />
      ),
    },
    {
      key: 'ownerFile',
      header: 'Implementation',
      render: (m) => <span className="mono" style={{ fontSize: 11 }}>{m.ownerFile}</span>,
    },
    {
      key: 'role',
      header: 'Responsibility',
      render: (m) => <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{m.role}</span>,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Authoritative Controller Banner */}
      <div className="trading-mode-banner paper">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Bot size={18} style={{ color: 'var(--accent-primary)' }} />
            <strong style={{ fontSize: 14 }}>Central Execution Controller</strong>
          </div>
          <StatusBadge label={st.label} tone={st.tone} />
          <StatusBadge label={effectiveMode === 'LIVE' ? 'CONTROLLED LIVE MODE' : 'PAPER MODE ONLY'} tone={effectiveMode === 'LIVE' ? 'warning' : 'info'} />
          <StatusBadge label="POLICY: WAIT (1 OPEN TRADE)" tone="neutral" />
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Session: {sessionInfo.label} ({dailyCounter.sessionDateIst})
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${autoTradingEnabled ? '' : 'btn-primary'}`}
            onClick={onToggleAutomation}
          >
            {autoTradingEnabled ? <Pause size={13} /> : <Play size={13} />}
            {autoTradingEnabled ? 'Pause Auto Controller' : 'Arm Auto Controller (Paper)'}
          </button>

          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onRunCycle}
            disabled={runningCycle}
            title="Run full Central Execution workflow: Scan -> Validate -> Rank Queue -> Capital & Daily Limit -> Paper Execution"
          >
            <RefreshCw size={13} />
            {runningCycle ? 'Evaluating...' : 'Run Central Cycle'}
          </button>
        </div>
      </div>

      {/* Primary KPI Grid (Capital, Daily Slots, P&L, Queue/Rejects) */}
      <div className="auto-kpi-grid">
        <div className="metric-box">
          <span className="metric-label">Total Trading Capital</span>
          <strong className="metric-value mono">
            ₹{capitalSnapshot.totalCapital.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Max/Trade: {capitalConfig.maxAllocationPctPerTrade}% (₹{capitalSnapshot.maxAllocationPerTradeRs.toLocaleString('en-IN')})
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Reserved Capital</span>
          <strong className="metric-value mono">
            ₹{capitalSnapshot.totalReservedCapital.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Open ₹{capitalSnapshot.reservedForOpenPositions.toFixed(0)} · Pending ₹{capitalSnapshot.reservedForPendingOrders.toFixed(0)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Available for New Entries</span>
          <strong className="metric-value mono text-up">
            ₹{capitalSnapshot.availableCapitalForNewEntries.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Risk Cap ({capitalConfig.maxRiskPctPerTrade}%): ₹{capitalSnapshot.maxRiskPerTradeRs.toFixed(0)}/trade
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Daily Completed Trades</span>
          <strong className="metric-value mono">
            {dailyCounter.globalCompletedEntries} / {dailyCounter.maxDailyCompletedEntries}
          </strong>
          <span className="metric-sub mono">
            Remaining Slots: <strong>{dailyCounter.remainingDailySlots}</strong> · Pending: {dailyCounter.pendingEntriesCount}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Today&apos;s Realised &amp; Unrealised P&amp;L</span>
          <strong className={`metric-value mono ${totalTodayPnl >= 0 ? 'text-up' : 'text-down'}`}>
            {totalTodayPnl >= 0 ? '+' : ''}₹{totalTodayPnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Realised {realizedTodayNet >= 0 ? '+' : ''}₹{realizedTodayNet.toFixed(0)} · MTM{' '}
            {unrealizedTotal >= 0 ? '+' : ''}₹{unrealizedTotal.toFixed(0)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Queued / Rejected Signals</span>
          <strong className="metric-value mono">
            <span style={{ color: 'var(--status-info)' }}>{queue.length} Queued</span> ·{' '}
            <span className="text-down">{rejectedTodayCount} Rej</span>
          </strong>
          <span className="metric-sub">
            Enabled Strategies: <strong>{enabledStrategies.length}</strong>
          </span>
        </div>
      </div>

      {/* Middle Row: Current Open Trade + Data & Broker Connectivity + Enabled Strategies */}
      <div className="grid-auto-2">
        <Card
          title="Current Open Trade (One-Trade-at-a-Time Policy)"
          subtitle="Active trades are managed strictly by their original strategy rules and are never replaced by a new signal."
          headerRight={
            <StatusBadge
              label={`${openPositions.length} / ${capitalConfig.maxSimultaneousPositions} OPEN`}
              tone={openPositions.length > 0 ? 'info' : 'neutral'}
            />
          }
        >
          {!currentOpen ? (
            <EmptyState
              title="No Active Automated Trade"
              description="System is idle and ready to evaluate the single highest-priority valid setup when you run a cycle."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 16 }}>{currentOpen.symbol}</strong>
                  <StatusBadge
                    label={currentOpen.direction}
                    tone={currentOpen.direction === 'LONG' ? 'positive' : 'negative'}
                  />
                  <StatusBadge label={currentOpen.strategyName} tone="neutral" />
                </div>
                <strong
                  className={`mono ${currentOpen.unrealizedPnl >= 0 ? 'text-up' : 'text-down'}`}
                  style={{ fontSize: 15 }}
                >
                  {currentOpen.unrealizedPnl >= 0 ? '+' : ''}₹{currentOpen.unrealizedPnl.toFixed(2)} (
                  {currentOpen.unrealizedPnlPct >= 0 ? '+' : ''}
                  {currentOpen.unrealizedPnlPct}%)
                </strong>
              </div>

              <div className="signal-levels-grid mono">
                <div className="signal-level-cell">
                  <span className="signal-level-label">Avg Entry / Qty</span>
                  <strong>
                    ₹{currentOpen.averageEntry.toFixed(2)} × {currentOpen.openQuantity}
                  </strong>
                </div>
                <div className="signal-level-cell">
                  <span className="signal-level-label">LTP / Stop-Loss</span>
                  <span>
                    ₹{currentOpen.lastPrice.toFixed(2)} /{' '}
                    <strong className="text-down">₹{currentOpen.stopLoss.toFixed(2)}</strong>
                  </span>
                </div>
                <div className="signal-level-cell">
                  <span className="signal-level-label">Targets (T1/T2/T3)</span>
                  <strong className="text-up">
                    {currentOpen.target1.toFixed(1)} / {currentOpen.target2.toFixed(1)} / {currentOpen.target3.toFixed(1)}
                  </strong>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Opened: {formatIstTimestamp(currentOpen.openedAt)}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onSelectSubTab('priority_queue')}
                  >
                    View Queue ({queue.length})
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => onClosePosition(currentOpen.id)}
                  >
                    Close Trade
                  </button>
                </div>
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Data, Broker & Enabled Strategies Status"
          subtitle="All automated execution operates in isolated Paper Mode until Controlled Live Mode is explicitly enabled."
          headerRight={
            <StatusBadge
              label={`API: ${apiHealth.status}`}
              tone={apiHealth.status === 'ONLINE' ? 'positive' : apiHealth.status === 'DEGRADED' ? 'warning' : 'negative'}
            />
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div className="kv-row">
                <span className="kv-label">Market Data Endpoint</span>
                <span className="kv-value mono" style={{ fontSize: 11.5 }}>
                  {apiHealth.apiBaseUrl || 'Not configured'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Broker Connection Status</span>
                <span className="kv-value">
                  <StatusBadge
                    label={brokerStatus?.connected ? 'CONNECTED (READ-ONLY)' : 'PAPER ISOLATED'}
                    tone={brokerStatus?.connected ? 'info' : 'neutral'}
                  />
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Live Auto-Execution Safety Lock</span>
                <span className="kv-value" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Lock size={12} /> Strictly Locked (Paper Only)
                </span>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 12 }}>Enabled Strategies ({enabledStrategies.length})</strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onSelectSubTab('strategies')}
                >
                  Configure
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {enabledStrategies.map((strat) => (
                  <span key={strat.id} className="mini-tag">
                    {strat.shortName} ({strat.timeframe})
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Centralised Execution Pipeline Workflow Strip */}
      <Card
        title="Authoritative Central Execution Workflow (No Strategy Bypasses)"
        subtitle="Every strategy feeds one centralised pipeline enforcing validation, priority ranking, capital limits, daily caps, and an atomic execution lock."
        headerRight={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--market-up)' }}>
            <ShieldCheck size={14} /> Single Controller Verified
          </span>
        }
      >
        <div className="pipeline-flow mono">
          {[
            'Market Data',
            'Multi-Strategy Scanners',
            'Signal Validator',
            'Duplicate & Exposure',
            'Priority Engine',
            'Capital Manager',
            'Daily Limit (3)',
            'Execution Lock',
            'Paper Engine',
            'Position Manager',
            'Trade Journal',
          ].map((step, idx, arr) => (
            <React.Fragment key={step}>
              <span className="pipeline-node">{step}</span>
              {idx < arr.length - 1 ? <span className="pipeline-arrow">→</span> : null}
            </React.Fragment>
          ))}
        </div>
      </Card>

      {/* Centralised Module Registry Table */}
      <Card
        title="Centralised Automation Architecture Registry (13 Modules)"
        subtitle="Reuses existing v1.0.0 engines wherever possible while introducing single-controller governance."
        headerRight={<Activity size={15} style={{ color: 'var(--text-muted)' }} />}
      >
        <DataTable columns={archCols} rows={CENTRAL_ARCHITECTURE_MODULES} rowKey={(m) => m.id} />
      </Card>
    </div>
  );
};
