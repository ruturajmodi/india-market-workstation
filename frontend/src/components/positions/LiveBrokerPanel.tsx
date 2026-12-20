import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  ExternalLink,
  Lock,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { brokerOrderManager } from '../../services/broker/BrokerOrderManager';
import { liveBrokerClient } from '../../services/broker/liveBrokerClient';
import { marketWebSocketClient } from '../../services/broker/MarketWebSocketClient';
import {
  BrokerAccountProfile,
  BrokerFundsMargin,
  BrokerHoldingRecord,
  BrokerId,
  BrokerOrderMachineEntry,
  BrokerTradeRecord,
  MarketWsStatusSnapshot,
} from '../../types/broker';
import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerPositionRecord,
} from '../../types/trading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface LiveBrokerPanelProps {
  brokerStatus: BrokerConnectionStatus | null;
  checking: boolean;
  onCheckStatus: () => Promise<void>;
}

type BrokerBookTab = 'positions' | 'holdings' | 'orders' | 'trades' | 'state_machine';

export const LiveBrokerPanel: React.FC<LiveBrokerPanelProps> = ({
  brokerStatus,
  checking,
  onCheckStatus,
}) => {
  const [selectedBroker, setSelectedBroker] = useState<BrokerId>(() => liveBrokerClient.getActiveBroker());
  const [activeStatus, setActiveStatus] = useState<BrokerConnectionStatus | null>(brokerStatus);
  const [profile, setProfile] = useState<BrokerAccountProfile | null>(null);
  const [funds, setFunds] = useState<BrokerFundsMargin | null>(null);
  const [livePositions, setLivePositions] = useState<BrokerPositionRecord[]>([]);
  const [liveHoldings, setLiveHoldings] = useState<BrokerHoldingRecord[]>([]);
  const [liveOrders, setLiveOrders] = useState<BrokerOrderRecord[]>([]);
  const [liveTrades, setLiveTrades] = useState<BrokerTradeRecord[]>([]);
  const [machineEntries, setMachineEntries] = useState<BrokerOrderMachineEntry[]>(() =>
    brokerOrderManager.listEntries()
  );
  const [wsStatus, setWsStatus] = useState<MarketWsStatusSnapshot>(() =>
    marketWebSocketClient.getStatus()
  );
  const [bookTab, setBookTab] = useState<BrokerBookTab>('positions');

  // Dry-run Instrument & Lot-Size Validator state
  const [valSymbol, setValSymbol] = useState('NIFTY 50');
  const [valQty, setValQty] = useState('75');
  const [valPrice, setValPrice] = useState('145.50');
  const [valIsFno, setValIsFno] = useState(true);

  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setActiveStatus(brokerStatus);
  }, [brokerStatus]);

  useEffect(() => {
    return marketWebSocketClient.subscribe(setWsStatus);
  }, []);

  // Detect OAuth callback query parameter cleanly without ever receiving tokens in URL
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authState = params.get('brokerAuth');
    if (authState === 'connected') {
      const b = params.get('broker') || 'upstox';
      setActionMessage(`OAuth authentication succeeded for ${b.toUpperCase()} on backend (Read-Only Mode).`);
      void onCheckStatus();
    } else if (authState === 'error') {
      const reason = params.get('reason') || 'OAuth authentication failed.';
      setActionMessage(`OAuth error: ${reason}`);
    }
  }, [onCheckStatus]);

  const handleSelectBroker = async (nextBroker: BrokerId) => {
    setSelectedBroker(nextBroker);
    liveBrokerClient.setActiveBroker(nextBroker);
    setActionMessage(null);
    setBusy(true);
    try {
      const st = await liveBrokerClient.getStatus(nextBroker);
      setActiveStatus(st);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to reach broker backend.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartOAuth = async () => {
    setBusy(true);
    setActionMessage(null);
    try {
      const res = await liveBrokerClient.getOAuthLoginUrl(selectedBroker);
      setActionMessage(
        `Opened ${res.brokerName} OAuth login (CSRF state expires ${formatIstTimestamp(res.expiresAt)}). Complete login to authenticate backend.`
      );
      window.open(res.authUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to generate OAuth login URL.');
    } finally {
      setBusy(false);
    }
  };

  const handleSecureLogout = async () => {
    setBusy(true);
    setActionMessage(null);
    try {
      marketWebSocketClient.disconnect();
      const res = await liveBrokerClient.logout(selectedBroker);
      setProfile(null);
      setFunds(null);
      setLivePositions([]);
      setLiveHoldings([]);
      setLiveOrders([]);
      setLiveTrades([]);
      setActionMessage(res.message);
      await onCheckStatus();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Logout request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReconcile = async () => {
    setBusy(true);
    setActionMessage(null);
    try {
      const res = await liveBrokerClient.reconcile(selectedBroker);
      setActiveStatus(res.status);
      setProfile(res.profile);
      setFunds(res.funds);
      setLiveOrders(res.orders);
      setLiveTrades(res.trades);
      setLivePositions(res.positions);
      setLiveHoldings(res.holdings);

      const clientReconcile = brokerOrderManager.reconcileWithBrokerOrders(selectedBroker, res.orders);
      const serverMachine = await liveBrokerClient.getOrderMachine(selectedBroker).catch(() => null);
      setMachineEntries([
        ...(serverMachine?.entries || []),
        ...brokerOrderManager.listEntries(selectedBroker),
      ]);

      setActionMessage(
        `Reconciled at ${formatIstTimestamp(res.reconciledAt)}: ${res.positions.length} position(s), ${
          res.holdings.length
        } holding(s), ${res.orders.length} order(s), ${res.trades.length} trade(s). Order Machine resolved ${
          res.orderMachineReconciled + clientReconcile.resolvedCount
        } item(s).`
      );
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Unable to reach broker backend.');
    } finally {
      setBusy(false);
    }
  };

  const handleValidateDryRun = async () => {
    setBusy(true);
    setActionMessage(null);
    try {
      const qty = Math.max(1, Math.floor(Number(valQty) || 1));
      const px = Number(valPrice) || 100;
      const cid = brokerOrderManager.generateUniqueClientOrderId(selectedBroker);
      const res = await liveBrokerClient.validateLiveOrder(
        {
          clientOrderId: cid,
          symbol: valSymbol.trim().toUpperCase(),
          side: 'BUY',
          orderType: 'LIMIT',
          product: 'INTRADAY',
          quantity: qty,
          price: px,
          isFno: valIsFno,
          confirmedByUser: true,
        },
        selectedBroker
      );
      setActionMessage(
        res.valid
          ? `Dry-Run PASSED (${cid}): ${res.normalizedSymbol} (${res.instrumentKey}) · Exchange ${res.exchange} · Lot ${res.lotSize} · Tick ₹${res.tickSize}. Live order placement stays locked until Controlled Live Mode is explicitly activated.`
          : `Dry-Run REJECTED: ${res.errors.join(' ')}`
      );
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Validation endpoint unreachable.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleWebSocket = async () => {
    if (wsStatus.state === 'CONNECTED' || wsStatus.state === 'CONNECTING' || wsStatus.state === 'RECONNECTING') {
      marketWebSocketClient.disconnect();
      setActionMessage('Broker WebSocket feed disconnected cleanly.');
      return;
    }
    setBusy(true);
    setActionMessage(null);
    try {
      const snap = await marketWebSocketClient.connect(selectedBroker);
      setActionMessage(
        snap.lastError
          ? `WebSocket status (${snap.state}): ${snap.lastError}`
          : `WebSocket ${snap.state} via ${snap.protocol}.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleEmergencyCancelLive = async () => {
    setBusy(true);
    setActionMessage(null);
    try {
      const res = await liveBrokerClient.emergencyCancelAll(selectedBroker);
      setActionMessage(res.message);
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Emergency cancel call failed.');
    } finally {
      setBusy(false);
    }
  };

  const posCols: DataTableColumn<BrokerPositionRecord>[] = [
    { key: 'sym', header: 'Symbol', render: (p) => <strong>{p.symbol}</strong> },
    { key: 'prod', header: 'Product', render: (p) => <span className="mono">{p.product}</span> },
    { key: 'qty', header: 'Net Qty', align: 'right', render: (p) => <span className="mono">{p.quantity}</span> },
    { key: 'avg', header: 'Avg / LTP', align: 'right', render: (p) => <span className="mono">₹{p.averagePrice.toFixed(2)} / ₹{p.lastPrice.toFixed(2)}</span> },
    {
      key: 'pnl',
      header: 'P&L',
      align: 'right',
      render: (p) => (
        <span className={`mono ${p.pnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {p.pnl >= 0 ? '+' : ''}₹{p.pnl.toFixed(2)}
        </span>
      ),
    },
  ];

  const holdCols: DataTableColumn<BrokerHoldingRecord>[] = [
    { key: 'sym', header: 'Symbol / ISIN', render: (h) => <div><strong>{h.symbol}</strong><div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{h.isin} · {h.exchange}</div></div> },
    { key: 'qty', header: 'Qty (T1)', align: 'right', render: (h) => <span className="mono">{h.quantity} ({h.t1Quantity})</span> },
    { key: 'px', header: 'Avg / LTP', align: 'right', render: (h) => <span className="mono">₹{h.averagePrice.toFixed(2)} / ₹{h.lastPrice.toFixed(2)}</span> },
    {
      key: 'pnl',
      header: 'P&L',
      align: 'right',
      render: (h) => (
        <span className={`mono ${h.pnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {h.pnl >= 0 ? '+' : ''}₹{h.pnl.toFixed(2)}
        </span>
      ),
    },
  ];

  const ordCols: DataTableColumn<BrokerOrderRecord>[] = [
    { key: 'id', header: 'Broker ID / Tag', render: (o) => <div><strong className="mono" style={{ fontSize: 11 }}>{o.brokerOrderId}</strong><div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>{o.clientOrderId || '—'}</div></div> },
    { key: 'sym', header: 'Symbol / Side', render: (o) => <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}><strong>{o.symbol}</strong><StatusBadge label={o.side} tone={o.side === 'BUY' ? 'positive' : 'negative'} /></div> },
    { key: 'qty', header: 'Qty', align: 'right', render: (o) => <span className="mono">{o.quantity}</span> },
    { key: 'st', header: 'Status', render: (o) => <StatusBadge label={o.status} tone={o.status === 'COMPLETE' ? 'positive' : o.status === 'REJECTED' ? 'negative' : 'info'} /> },
    { key: 'msg', header: 'Message', render: (o) => <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{o.message || '—'}</span> },
  ];

  const trdCols: DataTableColumn<BrokerTradeRecord>[] = [
    { key: 'tid', header: 'Trade ID', render: (t) => <span className="mono" style={{ fontSize: 11 }}>{t.tradeId}</span> },
    { key: 'sym', header: 'Symbol / Side', render: (t) => <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}><strong>{t.symbol}</strong><StatusBadge label={t.side} tone={t.side === 'BUY' ? 'positive' : 'negative'} /></div> },
    { key: 'qty', header: 'Qty @ Avg', align: 'right', render: (t) => <span className="mono">{t.quantity} @ ₹{t.averagePrice.toFixed(2)}</span> },
    { key: 'ts', header: 'Time', render: (t) => <span className="mono" style={{ fontSize: 11 }}>{t.timestamp}</span> },
  ];

  const smCols: DataTableColumn<BrokerOrderMachineEntry>[] = [
    { key: 'cid', header: 'Client Order ID', render: (e) => <strong className="mono" style={{ fontSize: 11 }}>{e.clientOrderId}</strong> },
    { key: 'sym', header: 'Symbol / Side', render: (e) => <span className="mono">{e.symbol} · {e.side} × {e.quantity}</span> },
    {
      key: 'state',
      header: 'State Machine',
      render: (e) => (
        <StatusBadge
          label={e.state}
          tone={e.state === 'COMPLETE' ? 'positive' : e.state === 'TIMEOUT_UNCERTAIN' || e.state === 'REJECTED' ? 'negative' : 'info'}
        />
      ),
    },
    { key: 'msg', header: 'Audit Detail', render: (e) => <span style={{ fontSize: 11.5 }}>{e.lastMessage}</span> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Main Broker Connection & OAuth Control Card */}
      <Card
        title="Secure Broker API Integration (Server-Side Isolated)"
        subtitle="Official Upstox v2/v3 primary adapter + extensible FYERS v3 adapter. Credentials and OAuth tokens stay strictly server-side; live order execution stays locked by default."
        headerRight={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ width: 'auto', padding: '4px 8px', fontSize: 12, fontWeight: 600 }}
              value={selectedBroker}
              onChange={(e) => void handleSelectBroker(e.target.value as BrokerId)}
              aria-label="Select broker adapter"
            >
              <option value="upstox">Upstox Official API (Primary)</option>
              <option value="fyers">FYERS API v3 (Extensible)</option>
            </select>
            <StatusBadge
              label={
                activeStatus?.connected
                  ? 'AUTHENTICATED (READ-ONLY)'
                  : 'DISCONNECTED / PAPER ONLY'
              }
              tone={activeStatus?.connected ? 'positive' : 'neutral'}
            />
            <button type="button" className="btn btn-sm" onClick={() => void onCheckStatus()} disabled={checking || busy}>
              <RefreshCw size={13} />
              Status
            </button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="auto-kpi-grid">
            <div className="metric-box">
              <span className="metric-label">Active Broker Adapter</span>
              <strong className="metric-value" style={{ fontSize: 13 }}>
                {activeStatus?.brokerName || (selectedBroker === 'fyers' ? 'FYERS API v3' : 'Upstox Official API')}
              </strong>
              <span className="metric-sub mono">
                Token Source: {activeStatus?.tokenSource || 'NONE'} · Failures: {activeStatus?.consecutiveFailures ?? 0}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Account Profile</span>
              <strong className="metric-value" style={{ fontSize: 13 }}>
                {profile ? `${profile.userName} (${profile.userId})` : 'Click Reconcile'}
              </strong>
              <span className="metric-sub mono">
                {profile ? profile.exchanges.join(' / ') : 'Read-only account telemetry'}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Available Funds &amp; Margin</span>
              <strong className="metric-value mono text-up">
                {funds ? `₹${funds.totalAvailableMargin.toLocaleString('en-IN')}` : '—'}
              </strong>
              <span className="metric-sub mono">
                {funds ? `Equity Avail ₹${funds.equityAvailableMargin.toLocaleString('en-IN')} · Used ₹${funds.equityUsedMargin.toFixed(0)}` : 'Fetched on reconcile'}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">WebSocket Market Data</span>
              <strong className="metric-value mono" style={{ fontSize: 13 }}>
                {wsStatus.state}
              </strong>
              <span className="metric-sub mono">
                Msgs: {wsStatus.messagesReceived} · Reconnect: {wsStatus.reconnectAttempt}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Controlled Live Order Lock</span>
              <strong className="metric-value" style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Lock size={13} /> DISABLED
              </strong>
              <span className="metric-sub">Unlocks only via Controlled Live opt-in</span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Central Controller Governance</span>
              <strong className="metric-value" style={{ fontSize: 13 }}>Single Entry Point</strong>
              <span className="metric-sub">Strategies blocked from direct calls</span>
            </div>
          </div>

          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            <strong>Diagnostic:</strong>{' '}
            {activeStatus?.message ||
              'Backend server offline or unreachable. Paper trading operates completely independently.'}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleStartOAuth()} disabled={busy}>
              <ExternalLink size={13} />
              Login via {selectedBroker === 'fyers' ? 'FYERS' : 'Upstox'} OAuth
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void handleReconcile()} disabled={busy}>
              <RefreshCw size={13} />
              Reconcile Account, Funds &amp; Books
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void handleToggleWebSocket()} disabled={busy}>
              <Radio size={13} />
              {wsStatus.state === 'CONNECTED' ? 'Disconnect WebSocket' : 'Authorize & Connect WebSocket'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void handleSecureLogout()} disabled={busy}>
              <LogOut size={13} />
              Secure Logout
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => void handleEmergencyCancelLive()}
              disabled={busy}
            >
              <AlertOctagon size={13} />
              Emergency Cancel Open Live Orders
            </button>
          </div>

          {actionMessage ? (
            <div className="commentary-item" style={{ fontSize: 12 }}>
              {actionMessage}
            </div>
          ) : null}
        </div>
      </Card>

      {/* Instrument & F&O Lot-Size Dry-Run Validator */}
      <Card
        title="Instrument, Tick-Size & F&O Lot-Size Validator (Dry-Run Only)"
        subtitle="Verifies official broker instrument keys, ₹0.05 tick alignment, NSE/BSE F&O lot multiples & idempotency without placing any live order."
      >
        <div className="scanner-controls-grid">
          <div className="control-field">
            <label>Symbol</label>
            <input className="input mono" value={valSymbol} onChange={(e) => setValSymbol(e.target.value)} />
          </div>
          <div className="control-field">
            <label>Quantity (Test Lot Multiple)</label>
            <input className="input mono" type="number" min={1} value={valQty} onChange={(e) => setValQty(e.target.value)} />
          </div>
          <div className="control-field">
            <label>Limit Price (₹0.05 Tick)</label>
            <input className="input mono" type="number" step="0.05" value={valPrice} onChange={(e) => setValPrice(e.target.value)} />
          </div>
          <div className="control-field">
            <label>Segment &amp; Dry-Run Action</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                <input type="checkbox" checked={valIsFno} onChange={(e) => setValIsFno(e.target.checked)} />
                F&amp;O Lot Check
              </label>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleValidateDryRun()} disabled={busy}>
                <ShieldCheck size={13} /> Validate
              </button>
            </div>
          </div>
        </div>
      </Card>

      {/* Broker Portfolio, Order Book, Trade Book & Order State Machine */}
      <Card
        title="Reconciled Broker Books & Order State Machine"
        subtitle="Populated from server-side broker API on Reconcile; timed-out orders block retries until resolved here."
        headerRight={
          <div className="tf-bar">
            {([
              { id: 'positions', label: `Positions (${livePositions.length})` },
              { id: 'holdings', label: `Holdings (${liveHoldings.length})` },
              { id: 'orders', label: `Orders (${liveOrders.length})` },
              { id: 'trades', label: `Trades (${liveTrades.length})` },
              { id: 'state_machine', label: `State Machine (${machineEntries.length})` },
            ] as Array<{ id: BrokerBookTab; label: string }>).map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tf-btn ${bookTab === t.id ? 'active' : ''}`}
                onClick={() => setBookTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      >
        {bookTab === 'positions' ? (
          <DataTable columns={posCols} rows={livePositions} rowKey={(p) => `${p.symbol}-${p.product}`} emptyTitle="No Broker Positions" emptyDescription="Authenticate and click Reconcile to load live broker positions." />
        ) : bookTab === 'holdings' ? (
          <DataTable columns={holdCols} rows={liveHoldings} rowKey={(h) => `${h.symbol}-${h.isin}`} emptyTitle="No Broker Holdings" emptyDescription="Authenticate and click Reconcile to load demat holdings." />
        ) : bookTab === 'orders' ? (
          <DataTable columns={ordCols} rows={liveOrders} rowKey={(o) => o.brokerOrderId} emptyTitle="No Broker Orders" emptyDescription="Broker order book entries appear here after reconciliation." />
        ) : bookTab === 'trades' ? (
          <DataTable columns={trdCols} rows={liveTrades} rowKey={(t) => t.tradeId} emptyTitle="No Broker Trades" emptyDescription="Executed broker trades for the current session appear here." />
        ) : (
          <DataTable columns={smCols} rows={machineEntries} rowKey={(e) => e.clientOrderId} emptyTitle="Order State Machine Idle" emptyDescription="Tracked clientOrderIds, idempotency states, and reconciled TIMEOUT_UNCERTAIN orders appear here." />
        )}
      </Card>

      {/* Phase 15 Security & Architecture Compliance Checklist */}
      <Card title="Broker Security, Idempotency & Governance Guarantees">
        <div className="grid-auto-2">
          {[
            'Zero API keys, API secrets, or OAuth tokens stored in frontend code, LocalStorage, IndexedDB, or GitHub.',
            'CSRF-protected one-time OAuth state tokens validate `/api/broker/auth/callback` and redirect with zero tokens in URL.',
            'Secure Logout calls Upstox `/v2/logout` and clears in-memory backend session tokens + disconnects WebSockets.',
            'Broker-independent adapter interface (`ILiveBrokerAdapter`) supports Upstox v2/v3 + FYERS v3 seamlessly.',
            'Unique `clientOrderId`, idempotency guard, 15s duplicate-signature lock & timeout-reconcile-before-retry state machine.',
            'All broker orders must carry a CentralExecutionController lock token — direct strategy calls are strictly blocked; live order execution remains disabled by default until explicitly authorized.',
          ].map((item, i) => (
            <div key={i} className="commentary-item" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12 }}>
              {i < 5 ? (
                <CheckCircle2 size={14} className="text-up" style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <Lock size={14} style={{ flexShrink: 0, marginTop: 2, color: 'var(--status-info)' }} />
              )}
              <span>{item}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
