import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FlaskConical,
  LogOut,
  X,
} from 'lucide-react';
import { formatIstTimestamp } from '../config/marketHours';
import { usePaperTrading } from '../hooks/usePaperTrading';
import { MarketSessionInfo, Timeframe } from '../types/market';
import { TradingMode, UserPreferences } from '../types/preferences';
import { OrderPrefillPayload, PaperOrder, PaperPosition } from '../types/trading';
import { Card } from '../components/common/Card';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { AutoPaperStrategiesPanel } from '../components/positions/AutoPaperStrategiesPanel';
import { LiveBrokerPanel } from '../components/positions/LiveBrokerPanel';
import { ModifyExitModal } from '../components/positions/ModifyExitModal';
import { OrderTicketModal } from '../components/positions/OrderTicketModal';
import { RiskManagementPanel } from '../components/positions/RiskManagementPanel';
import { TradeJournalPanel } from '../components/positions/TradeJournalPanel';
import { TradingModeBar } from '../components/positions/TradingModeBar';

type PositionsTab = 'positions' | 'journal' | 'auto' | 'risk' | 'live';

interface PositionsPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
  pendingOrderPrefill: OrderPrefillPayload | null;
  onClearOrderPrefill: () => void;
  onOpenStockChart: (symbol: string, timeframe?: Timeframe) => void;
}

export const PositionsPage: React.FC<PositionsPageProps> = ({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  isOnline,
  pendingOrderPrefill,
  onClearOrderPrefill,
  onOpenStockChart,
}) => {
  const [activeTab, setActiveTab] = useState<PositionsTab>('positions');
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [activePrefill, setActivePrefill] = useState<OrderPrefillPayload | null>(null);
  const [modifyTarget, setModifyTarget] = useState<{ pos: PaperPosition; mode: 'MODIFY' | 'EXIT' } | null>(null);
  const [showClosedPositions, setShowClosedPositions] = useState(false);

  const {
    positions,
    orders,
    journal,
    quotes,
    stats,
    paperEquity,
    availableCapital,
    loading,
    syncingPrices,
    statusMessage,
    clearStatusMessage,
    autoAuditLog,
    brokerStatus,
    brokerChecking,
    checkBrokerStatus,
    refreshMarketPricesAndReconcile,
    submitPaperOrder,
    cancelPendingOrder,
    modifyPosition,
    exitPosition,
    updateJournalNotes,
    triggerEmergencyKillSwitch,
    runAutomatedPaperCycle,
    resetPaperAccount,
  } = usePaperTrading({
    preferences,
    onUpdatePreferences,
    sessionInfo,
    isOnline,
  });

  // Automatically open Order Ticket if navigated here with a signal/stock prefill
  useEffect(() => {
    if (pendingOrderPrefill) {
      setActivePrefill(pendingOrderPrefill);
      setOrderModalOpen(true);
      onClearOrderPrefill();
    }
  }, [pendingOrderPrefill, onClearOrderPrefill]);

  const openPositions = useMemo(
    () => positions.filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT'),
    [positions]
  );

  const displayedPositions = useMemo(
    () => (showClosedPositions ? positions : openPositions),
    [positions, openPositions, showClosedPositions]
  );

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === 'PENDING'),
    [orders]
  );

  const positionColumns: DataTableColumn<PaperPosition>[] = [
    {
      key: 'symbol',
      header: 'Symbol',
      sortable: true,
      sortValue: (r) => r.symbol,
      render: (r) => (
        <div>
          <button
            type="button"
            className="saved-scan-load"
            style={{ padding: 0, fontSize: 13 }}
            onClick={(e) => {
              e.stopPropagation();
              onOpenStockChart(r.symbol, r.timeframe);
            }}
          >
            {r.symbol}
          </button>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {r.strategyName} · {r.product} · {r.source}
          </div>
        </div>
      ),
    },
    {
      key: 'direction',
      header: 'Direction',
      sortable: true,
      sortValue: (r) => r.direction,
      render: (r) => (
        <StatusBadge label={r.direction} tone={r.direction === 'LONG' ? 'positive' : 'negative'} />
      ),
    },
    {
      key: 'qty',
      header: 'Qty',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.openQuantity,
      render: (r) => (
        <span className="mono">
          <strong>{r.openQuantity}</strong>
          {r.openQuantity !== r.initialQuantity ? (
            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}> / {r.initialQuantity}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'averageEntry',
      header: 'Avg Entry',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.averageEntry,
      render: (r) => <span className="mono">₹{r.averageEntry.toFixed(2)}</span>,
    },
    {
      key: 'ltp',
      header: 'LTP',
      align: 'right',
      sortable: true,
      sortValue: (r) => quotes[r.symbol]?.lastPrice ?? r.lastPrice,
      render: (r) => {
        const ltp = quotes[r.symbol]?.lastPrice ?? r.lastPrice;
        return <span className="mono" style={{ fontWeight: 600 }}>₹{ltp.toFixed(2)}</span>;
      },
    },
    {
      key: 'pnl',
      header: 'Current P&L',
      align: 'right',
      sortable: true,
      sortValue: (r) => (r.openQuantity > 0 ? r.unrealizedPnl : r.realizedPnlNet),
      render: (r) => {
        const isClosed = r.openQuantity === 0;
        const val = isClosed ? r.realizedPnlNet : r.unrealizedPnl;
        return (
          <div className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
            <span className={val >= 0 ? 'text-up' : 'text-down'}>
              {val >= 0 ? '+' : ''}₹{val.toFixed(2)}
            </span>
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              {isClosed ? 'Realized Net' : `${r.unrealizedPnlPct >= 0 ? '+' : ''}${r.unrealizedPnlPct}%`}
            </div>
          </div>
        );
      },
    },
    {
      key: 'stopLoss',
      header: 'Stop-Loss',
      align: 'right',
      render: (r) => (
        <div className="mono">
          <span className="text-down">₹{r.stopLoss.toFixed(2)}</span>
          {r.trailingSlEnabled ? (
            <div style={{ fontSize: 10, color: 'var(--status-info)' }}>Trail ON</div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'targets',
      header: 'T1 / T2 / T3',
      align: 'right',
      render: (r) => (
        <div className="mono" style={{ fontSize: 11.5 }}>
          <span className={r.tp1Hit ? 'text-up' : ''}>{r.target1.toFixed(1)}</span> /{' '}
          <span className={r.tp2Hit ? 'text-up' : ''}>{r.target2.toFixed(1)}</span> /{' '}
          <span>{r.target3.toFixed(1)}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusBadge
          label={r.status.replace(/_/g, ' ')}
          tone={
            r.status === 'OPEN'
              ? 'info'
              : r.status === 'PARTIAL_EXIT' || r.status === 'CLOSED_TARGET'
              ? 'positive'
              : r.status === 'CLOSED_SL' || r.status === 'CLOSED_KILL_SWITCH'
              ? 'negative'
              : 'neutral'
          }
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) =>
        r.openQuantity > 0 ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                setModifyTarget({ pos: r, mode: 'MODIFY' });
              }}
              title="Modify SL and Targets"
            >
              <Edit3 size={12} />
              Modify
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={(e) => {
                e.stopPropagation();
                setModifyTarget({ pos: r, mode: 'EXIT' });
              }}
              title="Partial or full square-off exit"
            >
              <LogOut size={12} />
              Exit
            </button>
          </div>
        ) : (
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Closed
          </span>
        ),
    },
  ];

  const orderColumns: DataTableColumn<PaperOrder>[] = [
    {
      key: 'time',
      header: 'Time (IST)',
      render: (o) => <span className="mono" style={{ fontSize: 11 }}>{formatIstTimestamp(o.createdAt)}</span>,
    },
    {
      key: 'symbol',
      header: 'Symbol',
      render: (o) => (
        <div>
          <strong>{o.symbol}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {o.strategyName} · {o.source}
          </div>
        </div>
      ),
    },
    {
      key: 'side',
      header: 'Side / Type',
      render: (o) => (
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <StatusBadge label={o.side} tone={o.side === 'BUY' ? 'positive' : 'negative'} />
          <span className="mono" style={{ fontSize: 11.5 }}>{o.orderType}</span>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'Qty',
      align: 'right',
      render: (o) => <span className="mono">{o.quantity}</span>,
    },
    {
      key: 'price',
      header: 'Req / Fill (₹)',
      align: 'right',
      render: (o) => (
        <span className="mono">
          ₹{o.requestedPrice.toFixed(2)} / {o.filledPrice ? `₹${o.filledPrice.toFixed(2)}` : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => (
        <div>
          <StatusBadge
            label={o.status}
            tone={
              o.status === 'FILLED'
                ? 'positive'
                : o.status === 'PENDING'
                ? 'warning'
                : o.status === 'REJECTED'
                ? 'negative'
                : 'neutral'
            }
          />
          {o.rejectionReason ? (
            <div style={{ fontSize: 10.5, color: 'var(--market-down)', maxWidth: 220, marginTop: 2 }}>
              {o.rejectionReason}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'cancel',
      header: 'Action',
      align: 'right',
      render: (o) =>
        o.status === 'PENDING' ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void cancelPendingOrder(o.id)}
          >
            Cancel
          </button>
        ) : (
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {o.clientOrderId.slice(0, 12)}
          </span>
        ),
    },
  ];

  const tabs: Array<{ id: PositionsTab; label: string; count?: number }> = [
    { id: 'positions', label: 'Positions & Orders', count: openPositions.length },
    { id: 'journal', label: 'Trade Journal', count: journal.length },
    {
      id: 'auto',
      label: 'Auto-Paper Strategies',
      count: preferences.autoPaperRules.filter((r) => r.enabled).length,
    },
    { id: 'risk', label: 'Risk Management' },
    { id: 'live', label: 'Live Broker Architecture' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top DEMO Helper Bar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge
            label={preferences.demoModeEnabled ? 'DEMO PRICE FEED' : `PROVIDER: ${preferences.activeProvider.toUpperCase()}`}
            tone={preferences.demoModeEnabled ? 'warning' : 'neutral'}
          />
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            IST Session: {sessionInfo.label} ({sessionInfo.istDateFormatted})
          </span>
        </div>

        <button
          type="button"
          className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
          onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
        >
          <FlaskConical size={13} />
          {preferences.demoModeEnabled ? 'Exit DEMO Mode' : 'Preview DEMO Data'}
        </button>
      </div>

      {/* Prominent Trading Mode Selector + KPIs + Emergency Kill Switch */}
      <TradingModeBar
        tradingMode={preferences.tradingMode}
        liveBrokerAuthorized={preferences.liveBrokerAuthorized}
        brokerStatus={brokerStatus}
        paperEquity={paperEquity}
        availableCapital={availableCapital}
        realizedTodayNet={stats.realizedTodayNet}
        unrealizedTotal={stats.unrealizedTotal}
        tradesCountToday={stats.tradesCountToday}
        openPositionCount={stats.openPositionCount}
        limits={preferences.riskLimits}
        guard={preferences.riskGuardState}
        syncingPrices={syncingPrices}
        demoMode={preferences.demoModeEnabled}
        onChangeMode={(mode: TradingMode) => onUpdatePreferences({ tradingMode: mode })}
        onOpenNewOrder={() => {
          setActivePrefill(null);
          setOrderModalOpen(true);
        }}
        onSyncPrices={(sim) => void refreshMarketPricesAndReconcile([], Boolean(sim))}
        onTriggerKillSwitch={triggerEmergencyKillSwitch}
      />

      {statusMessage ? (
        <div className="system-banner info" style={{ borderRadius: 8, border: '1px solid var(--status-info-border)' }}>
          <span>{statusMessage}</span>
          <button type="button" className="btn-icon" onClick={clearStatusMessage} aria-label="Dismiss notice">
            <X size={14} />
          </button>
        </div>
      ) : null}

      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO MODE ACTIVE:</strong> Paper orders simulate execution against synthetic DEMO prices with {preferences.riskLimits.slippageBps} bps slippage and realistic NSE charges. Use <strong>Simulate Tick</strong> to test live MTM updates, pending Limit/SL fills, and automatic Target/SL exits.
          </span>
        </div>
      ) : null}

      {/* Section Navigation Pills */}
      <div className="filter-pill-row" role="tablist" aria-label="Positions Terminal Sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`filter-pill ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
            {t.count !== undefined ? (
              <span className="mono" style={{ marginLeft: 5, opacity: 0.85 }}>
                ({t.count})
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* TAB 1: POSITIONS DASHBOARD & ORDER BOOK */}
      {activeTab === 'positions' ? (
        <>
          <Card
            title={`Paper Positions (${openPositions.length} Open)`}
            subtitle="Live MTM tracking, Stop-Loss, T1/T2/T3 targets, partial exits, and position modification."
            loading={loading}
            headerRight={
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showClosedPositions}
                  onChange={(e) => setShowClosedPositions(e.target.checked)}
                />
                Show Closed ({positions.length - openPositions.length})
              </label>
            }
          >
            <DataTable
              columns={positionColumns}
              rows={displayedPositions}
              rowKey={(r) => r.id}
              emptyTitle="No Active Paper Positions"
              emptyDescription='Click "New Paper Order" above, or click "Paper Trade" on any Confirmed setup in Trading Signals to place a realistic simulated order.'
            />
          </Card>

          <Card
            title={`Paper Order Book (${pendingOrders.length} Pending · ${orders.length} Total)`}
            subtitle="Tracks MARKET fills, PENDING Limit/SL/SL-M orders, cancelled orders, and risk-rejected orders."
          >
            <DataTable
              columns={orderColumns}
              rows={orders.slice(0, 30)}
              rowKey={(o) => o.id}
              emptyTitle="Order Book Empty"
              emptyDescription="Orders placed manually or via enabled Automated Paper Trading strategies appear here with slippage and risk audit trails."
            />
          </Card>
        </>
      ) : null}

      {/* TAB 2: AUTOMATIC TRADE JOURNAL */}
      {activeTab === 'journal' ? (
        <TradeJournalPanel
          entries={journal}
          onOpenChartRef={(sym, tf) => onOpenStockChart(sym, tf)}
          onSaveNotes={updateJournalNotes}
        />
      ) : null}

      {/* TAB 3: AUTOMATED PAPER TRADING STRATEGIES */}
      {activeTab === 'auto' ? (
        <AutoPaperStrategiesPanel
          rules={preferences.autoPaperRules}
          running={syncingPrices}
          auditLog={autoAuditLog}
          onChangeRules={(next) => onUpdatePreferences({ autoPaperRules: next })}
          onRunAutoCycle={runAutomatedPaperCycle}
        />
      ) : null}

      {/* TAB 4: RISK MANAGEMENT */}
      {activeTab === 'risk' ? (
        <RiskManagementPanel
          limits={preferences.riskLimits}
          guard={preferences.riskGuardState}
          onUpdateLimits={(next) => onUpdatePreferences({ riskLimits: next })}
          onUpdateGuard={(next) => onUpdatePreferences({ riskGuardState: next })}
          onResetPaperAccount={resetPaperAccount}
        />
      ) : null}

      {/* TAB 5: LIVE BROKER ARCHITECTURE */}
      {activeTab === 'live' ? (
        <LiveBrokerPanel
          brokerStatus={brokerStatus}
          checking={brokerChecking}
          onCheckStatus={checkBrokerStatus}
        />
      ) : null}

      {/* Modals */}
      <OrderTicketModal
        isOpen={orderModalOpen}
        prefill={activePrefill}
        defaultTimeframe={preferences.defaultTimeframe}
        demoMode={preferences.demoModeEnabled}
        availableCapital={availableCapital}
        positions={positions}
        orders={orders}
        journal={journal}
        limits={preferences.riskLimits}
        guard={preferences.riskGuardState}
        onClose={() => setOrderModalOpen(false)}
        onSubmitOrder={submitPaperOrder}
      />

      <ModifyExitModal
        position={modifyTarget?.pos ?? null}
        mode={modifyTarget?.mode ?? 'MODIFY'}
        currentLtp={modifyTarget ? quotes[modifyTarget.pos.symbol]?.lastPrice ?? modifyTarget.pos.lastPrice : 0}
        onClose={() => setModifyTarget(null)}
        onSaveModify={modifyPosition}
        onConfirmExit={exitPosition}
      />
    </div>
  );
};
