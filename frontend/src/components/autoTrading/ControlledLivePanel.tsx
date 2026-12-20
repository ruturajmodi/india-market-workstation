import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { DEFAULT_LIVE_MODE_CONFIG } from '../../config/autoTradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  controlledLiveTradingEngine,
  isLiveComplianceComplete,
} from '../../services/autoTrading';
import { brokerOrderManager } from '../../services/broker/BrokerOrderManager';
import { liveBrokerClient } from '../../services/broker/liveBrokerClient';
import { indexedDbService } from '../../services/storage';
import { QueuedAutoSignal } from '../../types/autoTrading';
import {
  BrokerAccountProfile,
  BrokerFundsMargin,
  BrokerId,
} from '../../types/broker';
import {
  LiveComplianceChecklist,
  LiveExecutionHistoryRecord,
  LiveModeConfig,
  LiveRestartCheckpoint,
} from '../../types/liveTrading';
import { DataFreshness, MarketSessionInfo } from '../../types/market';
import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerPositionRecord,
  OrderSide,
} from '../../types/trading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

const CURRENT_BOOT_ID = `boot-${Date.now().toString(36)}`;

interface ControlledLivePanelProps {
  liveConfig: LiveModeConfig;
  brokerStatus: BrokerConnectionStatus | null;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
  queue: QueuedAutoSignal[];
  onChangeLiveConfig: (next: LiveModeConfig) => void;
}

const COMPLIANCE_ITEMS: Array<{ key: keyof LiveComplianceChecklist; title: string; detail: string }> = [
  {
    key: 'officialBrokerApiVerified',
    title: 'Official Broker API Terms & Credentials Isolated',
    detail: 'I use only official Upstox / FYERS APIs with secrets kept strictly server-side (never in browser or GitHub).',
  },
  {
    key: 'sebiAlgoTaggingReviewed',
    title: 'SEBI & Exchange Algo Registration / Tagging Requirements Verified',
    detail: 'I have verified current SEBI/NSE/BSE retail algo API, order-tagging, and broker approval requirements for my account.',
  },
  {
    key: 'staticIpAndHostingVerified',
    title: 'Static IP, Hosting & Network Requirements Verified',
    detail: 'I have verified static IP whitelisting (where required by broker/exchange) and reliable HTTPS backend hosting.',
  },
  {
    key: 'orderRateLimitsUnderstood',
    title: 'Order-Rate Limits & Broker Restrictions Respected',
    detail: 'I will not bypass broker order-rate limits, margin rules, or F&O lot/freeze restrictions.',
  },
  {
    key: 'manualKillSwitchAndRiskAccepted',
    title: 'Full Capital Risk, Manual Square-Off & Emergency Stop Responsibility',
    detail: 'I understand live trading carries real capital loss risk, no profit is guaranteed, and I can manually square off or halt orders immediately.',
  },
];

export const ControlledLivePanel: React.FC<ControlledLivePanelProps> = ({
  liveConfig,
  brokerStatus,
  sessionInfo,
  isOnline,
  queue,
  onChangeLiveConfig,
}) => {
  const [activationPhrase, setActivationPhrase] = useState(
    liveConfig.activationPhraseConfirmed ? 'ENABLE LIVE' : ''
  );
  const [profile, setProfile] = useState<BrokerAccountProfile | null>(null);
  const [funds, setFunds] = useState<BrokerFundsMargin | null>(null);
  const [brokerPositions, setBrokerPositions] = useState<BrokerPositionRecord[]>([]);
  const [brokerOrders, setBrokerOrders] = useState<BrokerOrderRecord[]>([]);
  const [liveHistory, setLiveHistory] = useState<LiveExecutionHistoryRecord[]>([]);
  const [restartCheckpoint, setRestartCheckpoint] = useState<LiveRestartCheckpoint | null>(null);
  const [lastReconciledAt, setLastReconciledAt] = useState<string | null>(null);
  const [uncertainCount, setUncertainCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Live 12-Point Pre-Entry Check & Controlled Order Ticket inputs
  const topQueued = queue[0] || null;
  const [testSymbol, setTestSymbol] = useState(topQueued?.symbol || 'RELIANCE');
  const [testSide, setTestSide] = useState<OrderSide>(
    topQueued?.direction === 'BEARISH' ? 'SELL' : 'BUY'
  );
  const [testQty, setTestQty] = useState(String(topQueued?.estimatedQuantity || 1));
  const [testEntry, setTestEntry] = useState(String(topQueued?.entryPrice || 1295));
  const [testSl, setTestSl] = useState(String(topQueued?.stopLoss || 1280));
  const [testIsFno, setTestIsFno] = useState(false);
  const [testFreshness, setTestFreshness] = useState<DataFreshness>('LIVE');
  const [confirmSingleOrder, setConfirmSingleOrder] = useState(false);

  const logLiveEvent = useCallback(
    async (
      eventType: LiveExecutionHistoryRecord['eventType'],
      symbol: string,
      detail: string,
      extra?: Partial<LiveExecutionHistoryRecord>
    ) => {
      const rec: LiveExecutionHistoryRecord = {
        id: `lex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        sessionDateIst: sessionInfo.istDateFormatted,
        brokerId: liveConfig.brokerId,
        eventType,
        symbol,
        detail,
        ...extra,
      };
      await indexedDbService.appendLiveExecutionRecord(rec);
      const all = await indexedDbService.getLiveExecutionLog();
      setLiveHistory(all);
    },
    [sessionInfo.istDateFormatted, liveConfig.brokerId]
  );

  const loadPersisted = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const [hist, ckpt] = await Promise.all([
        indexedDbService.getLiveExecutionLog(),
        indexedDbService.getLiveRestartCheckpoint(),
      ]);
      setLiveHistory(hist);
      setRestartCheckpoint(ckpt);
    } catch {
      setLiveHistory([]);
    }
  }, []);

  useEffect(() => {
    void loadPersisted();
  }, [loadPersisted]);

  useEffect(() => {
    setActivationPhrase(liveConfig.activationPhraseConfirmed ? 'ENABLE LIVE' : '');
  }, [liveConfig.activationPhraseConfirmed, liveConfig.enabled]);

  useEffect(() => {
    if (!topQueued) return;
    setTestSymbol(topQueued.symbol);
    setTestSide(topQueued.direction === 'BEARISH' ? 'SELL' : 'BUY');
    setTestQty(String(topQueued.estimatedQuantity || 1));
    setTestEntry(String(topQueued.entryPrice));
    setTestSl(String(topQueued.stopLoss));
  }, [topQueued?.id]);

  const patchLive = (p: Partial<LiveModeConfig>) => {
    onChangeLiveConfig({ ...liveConfig, ...p });
  };

  const patchCompliance = (key: keyof LiveComplianceChecklist, val: boolean) => {
    onChangeLiveConfig({
      ...liveConfig,
      complianceChecklist: {
        ...liveConfig.complianceChecklist,
        [key]: val,
      },
    });
  };

  const complianceReady = isLiveComplianceComplete(liveConfig);

  const safetyStatus = useMemo(
    () =>
      controlledLiveTradingEngine.evaluateSafetyStatus({
        liveConfig,
        brokerPositions,
        brokerOrders,
        uncertainOrderCount: uncertainCount,
        restartCheckpoint,
        currentBootId: CURRENT_BOOT_ID,
      }),
    [liveConfig, brokerPositions, brokerOrders, uncertainCount, restartCheckpoint]
  );

  const todayCompletedLiveEntries = useMemo(() => {
    const filled = brokerOrders.filter((o) => o.status === 'COMPLETE' || o.status === 'PARTIALLY_FILLED');
    const uniqueTags = new Set(filled.map((o) => o.clientOrderId || o.brokerOrderId));
    return uniqueTags.size;
  }, [brokerOrders]);

  const liveValidation = useMemo(
    () =>
      controlledLiveTradingEngine.evaluateMandatoryLiveValidation({
        liveConfig,
        brokerStatus,
        brokerProfile: profile,
        brokerFunds: funds,
        brokerPositions,
        brokerOrders,
        safetyStatus,
        sessionInfo,
        isOnline,
        symbol: testSymbol,
        side: testSide,
        quantity: Number(testQty) || 0,
        entryPrice: Number(testEntry) || 0,
        stopLoss: Number(testSl) || 0,
        isFno: testIsFno,
        dataFreshness: testFreshness,
        signalGeneratedAt: topQueued?.signalTimestamp || new Date().toISOString(),
        queueRevalidatedAt: lastReconciledAt,
        queuedSignal: topQueued,
        dailyCompletedLiveEntries: todayCompletedLiveEntries,
        dailyLiveRealizedPnl: brokerPositions.reduce((a, p) => a + p.pnl, 0),
        weeklyLiveRealizedPnl: brokerPositions.reduce((a, p) => a + p.pnl, 0),
      }),
    [
      liveConfig,
      brokerStatus,
      profile,
      funds,
      brokerPositions,
      brokerOrders,
      safetyStatus,
      sessionInfo,
      isOnline,
      testSymbol,
      testSide,
      testQty,
      testEntry,
      testSl,
      testIsFno,
      testFreshness,
      topQueued,
      lastReconciledAt,
      todayCompletedLiveEntries,
    ]
  );

  const handleReconcileBroker = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await liveBrokerClient.reconcile(liveConfig.brokerId);
      setProfile(res.profile);
      setFunds(res.funds);
      setBrokerPositions(res.positions);
      setBrokerOrders(res.orders);
      setUncertainCount(res.uncertainOrderCount);
      setLastReconciledAt(res.reconciledAt);

      brokerOrderManager.reconcileWithBrokerOrders(liveConfig.brokerId, res.orders);

      // Save reconciled checkpoint so restart-mismatch detector tracks exact reconciled truth
      const openExpected = res.positions
        .filter((p) => p.quantity !== 0)
        .map((p) => ({
          symbol: p.symbol,
          quantity: Math.abs(p.quantity),
          side: (p.quantity > 0 ? 'BUY' : 'SELL') as OrderSide,
        }));
      const pendingCids = res.orders
        .filter((o) => o.status === 'PENDING' || o.status === 'OPEN' || o.status === 'TIMEOUT_UNCERTAIN')
        .map((o) => o.clientOrderId || o.brokerOrderId);

      const newCkpt: LiveRestartCheckpoint = {
        id: 'active_live_checkpoint',
        bootId: CURRENT_BOOT_ID,
        brokerId: liveConfig.brokerId,
        expectedOpenPositions: openExpected,
        pendingClientOrderIds: pendingCids,
        reconciledAfterBoot: true,
        updatedAt: res.reconciledAt,
      };
      await indexedDbService.saveLiveRestartCheckpoint(newCkpt);
      setRestartCheckpoint(newCkpt);

      if (res.profile && !liveConfig.confirmedAccountUserId) {
        patchLive({
          confirmedAccountUserId: res.profile.userId,
          confirmedAccountName: res.profile.userName,
        });
      }

      await logLiveEvent(
        'RECONCILED_CLEAN',
        'ACCOUNT',
        `Reconciled ${liveConfig.brokerId.toUpperCase()}: ${res.positions.length} position(s), ${res.orders.length} order(s), Margin ₹${res.funds?.equityAvailableMargin?.toLocaleString('en-IN') ?? '—'}.`
      );
      setStatusMessage(
        `Reconciled cleanly at ${formatIstTimestamp(res.reconciledAt)}: ${openExpected.length} open position(s), ${pendingCids.length} pending order(s).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network failure while reconciling broker.';
      await logLiveEvent('NETWORK_DISCONNECTED', 'ACCOUNT', msg);
      setStatusMessage(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLiveActivation = async () => {
    if (liveConfig.enabled) {
      patchLive({ enabled: false, activatedAt: null });
      await logLiveEvent('LIVE_DEACTIVATED', 'SYSTEM', 'User deactivated Controlled Live Mode (returned safely to Paper Mode).');
      setStatusMessage('Controlled Live Mode deactivated. System is safely in Paper Mode.');
      return;
    }

    if (activationPhrase.trim().toUpperCase() !== 'ENABLE LIVE') {
      setStatusMessage('Type exact phrase "ENABLE LIVE" to authorize Controlled Live Mode.');
      return;
    }
    if (!complianceReady) {
      setStatusMessage('Confirm all 5 SEBI/exchange & broker compliance checkboxes before enabling live mode.');
      return;
    }
    if (!liveConfig.confirmedAccountUserId.trim()) {
      setStatusMessage('Enter or reconcile your Broker Account User ID before activating live mode.');
      return;
    }

    const nowIso = new Date().toISOString();
    patchLive({
      enabled: true,
      activationPhraseConfirmed: true,
      activatedAt: nowIso,
    });
    await logLiveEvent(
      'LIVE_ACTIVATED',
      'SYSTEM',
      `Explicit user activation completed for ${liveConfig.brokerId.toUpperCase()} account ${liveConfig.confirmedAccountUserId}.`
    );
    setStatusMessage('Controlled Live Environment explicitly activated. Every order still requires passing all 12 Mandatory Live Validation checks.');
  };

  const handleToggleEmergencyStop = async () => {
    const next = !liveConfig.emergencyStopNewOrders;
    patchLive({ emergencyStopNewOrders: next });
    await logLiveEvent(
      'EMERGENCY_STOP_TOGGLED',
      'SYSTEM',
      next ? 'EMERGENCY STOP ALL NEW ORDERS ACTIVATED.' : 'Emergency stop cleared by user.'
    );
    setStatusMessage(
      next
        ? 'EMERGENCY STOP ACTIVE: All new live orders are immediately blocked.'
        : 'Emergency stop cleared.'
    );
  };

  const handleSubmitControlledLiveOrder = async () => {
    if (!confirmSingleOrder) {
      setStatusMessage('Check the explicit per-order confirmation box before transmitting a live order.');
      return;
    }
    if (!liveValidation.valid) {
      await logLiveEvent(
        'VALIDATION_BLOCKED',
        testSymbol,
        `Blocked by 12-point Live Validation: ${liveValidation.reasons[0]}`
      );
      setStatusMessage(`Live order blocked: ${liveValidation.reasons[0]}`);
      return;
    }

    setBusy(true);
    setStatusMessage(null);
    const cid = brokerOrderManager.generateUniqueClientOrderId(liveConfig.brokerId);
    const lockToken = `lock-live-${Date.now()}`;

    try {
      const gate = brokerOrderManager.submitControlledIntent({
        brokerId: liveConfig.brokerId,
        clientOrderId: cid,
        centralControllerToken: lockToken,
        symbol: testSymbol,
        side: testSide,
        orderType: 'LIMIT',
        product: 'INTRADAY',
        quantity: Number(testQty),
        price: Number(testEntry),
        isFno: testIsFno,
        confirmedByUser: true,
        explicitLiveAuthorization: true,
        complianceConfirmed: complianceReady,
      });

      if (!gate.accepted) {
        await logLiveEvent('ORDER_REJECTED', testSymbol, gate.message, { clientOrderId: cid });
        setStatusMessage(gate.message);
        return;
      }

      const resp = await liveBrokerClient.placeControlledLiveOrder(
        {
          clientOrderId: cid,
          centralControllerToken: lockToken,
          symbol: testSymbol.trim().toUpperCase(),
          side: testSide,
          orderType: 'LIMIT',
          product: 'INTRADAY',
          quantity: Number(testQty),
          price: Number(testEntry),
          stopLoss: Number(testSl),
          isFno: testIsFno,
          confirmedByUser: true,
          explicitLiveAuthorization: true,
          complianceConfirmed: complianceReady,
        },
        liveConfig.brokerId
      );

      // Never assume API ACK means filled! Log as ORDER_ACKNOWLEDGED_OPEN and mandate reconciliation.
      await logLiveEvent(
        'ORDER_ACKNOWLEDGED_OPEN',
        resp.symbol,
        `Broker ACK received (#${resp.brokerOrderId}, status ${resp.status}). Fill NOT assumed — click Reconcile to confirm execution.`,
        {
          side: resp.side,
          orderType: resp.orderType,
          quantity: resp.quantity,
          clientOrderId: resp.clientOrderId,
          brokerOrderId: resp.brokerOrderId,
        }
      );
      setConfirmSingleOrder(false);
      setStatusMessage(resp.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live order request failed.';
      const isTimeout = msg.includes('TIMEOUT');
      if (isTimeout) {
        brokerOrderManager.recordSubmissionTimeout(cid, msg);
        setUncertainCount((c) => c + 1);
      }
      await logLiveEvent(isTimeout ? 'ORDER_TIMEOUT_UNCERTAIN' : 'ORDER_REJECTED', testSymbol, msg, {
        clientOrderId: cid,
      });
      setStatusMessage(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleManualSquareOff = async (pos: BrokerPositionRecord) => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const resp = await liveBrokerClient.squareOffLivePosition(
        {
          symbol: pos.symbol,
          product: pos.product === 'D' || pos.product === 'CNC' ? 'DELIVERY' : 'INTRADAY',
          confirmedByUser: true,
          explicitLiveAuthorization: liveConfig.enabled,
        },
        liveConfig.brokerId
      );
      await logLiveEvent(
        'MANUAL_SQUARE_OFF',
        pos.symbol,
        `Manual live square-off submitted (#${resp.brokerOrderId}). Reconcile to confirm closure.`,
        { brokerOrderId: resp.brokerOrderId, quantity: Math.abs(pos.quantity) }
      );
      setStatusMessage(`Manual square-off submitted for ${pos.symbol} (#${resp.brokerOrderId}). Click Reconcile to verify fill.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Manual square-off failed.');
    } finally {
      setBusy(false);
    }
  };

  const livePosCols: DataTableColumn<BrokerPositionRecord>[] = [
    { key: 'sym', header: 'Live Position', render: (p) => <strong>{p.symbol}</strong> },
    { key: 'qty', header: 'Net Qty', align: 'right', render: (p) => <span className="mono">{p.quantity}</span> },
    { key: 'px', header: 'Avg / LTP', align: 'right', render: (p) => <span className="mono">₹{p.averagePrice.toFixed(2)} / ₹{p.lastPrice.toFixed(2)}</span> },
    {
      key: 'pnl',
      header: 'Live P&L',
      align: 'right',
      render: (p) => (
        <span className={`mono ${p.pnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {p.pnl >= 0 ? '+' : ''}₹{p.pnl.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'sq',
      header: 'Manual Square-Off',
      align: 'right',
      render: (p) =>
        p.quantity !== 0 ? (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={busy}
            onClick={() => void handleManualSquareOff(p)}
          >
            Square Off
          </button>
        ) : (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Closed</span>
        ),
    },
  ];

  const histCols: DataTableColumn<LiveExecutionHistoryRecord>[] = [
    { key: 'ts', header: 'Time (IST)', render: (r) => <span className="mono" style={{ fontSize: 11 }}>{formatIstTimestamp(r.timestamp)}</span> },
    { key: 'sym', header: 'Symbol / Broker', render: (r) => <div><strong>{r.symbol}</strong> <span className="mini-tag mono">{r.brokerId.toUpperCase()}</span></div> },
    {
      key: 'ev',
      header: 'Event',
      render: (r) => (
        <StatusBadge
          label={r.eventType.replace(/_/g, ' ')}
          tone={
            r.eventType === 'RECONCILED_CLEAN' || r.eventType === 'ORDER_FILLED_RECONCILED'
              ? 'positive'
              : r.eventType === 'LIVE_ACTIVATED' || r.eventType === 'ORDER_ACKNOWLEDGED_OPEN'
              ? 'warning'
              : r.eventType === 'LIVE_DEACTIVATED'
              ? 'neutral'
              : 'negative'
          }
        />
      ),
    },
    { key: 'det', header: 'Audit Detail', render: (r) => <span style={{ fontSize: 11.5 }}>{r.detail}</span> },
  ];

  const passedGatesCount = liveValidation.gates.filter((g) => g.passed).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Isolated Live Mode Header Banner (Clearly Distinct from Paper Mode) */}
      <div
        className={`trading-mode-banner ${liveConfig.enabled ? 'live' : 'paper'}`}
        style={{
          borderWidth: 2,
          borderColor: liveConfig.emergencyStopNewOrders
            ? 'var(--market-down)'
            : liveConfig.enabled
            ? 'var(--status-warn)'
            : 'var(--border-strong)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {liveConfig.enabled ? <Unlock size={16} className="text-down" /> : <Lock size={16} />}
          <strong style={{ fontSize: 14 }}>
            Separate Controlled Live Trading Environment (Phase 16)
          </strong>
          <StatusBadge
            label={
              liveConfig.emergencyStopNewOrders
                ? 'EMERGENCY STOP ACTIVE'
                : liveConfig.enabled
                ? 'LIVE EXPLICITLY ACTIVATED'
                : 'DISABLED BY DEFAULT (SAFE)'
            }
            tone={
              liveConfig.emergencyStopNewOrders
                ? 'negative'
                : liveConfig.enabled
                ? 'warning'
                : 'neutral'
            }
          />
          <StatusBadge
            label={`BACKEND FLAG: ${brokerStatus?.liveTradingFlagEnabled ? 'TRUE' : 'FALSE'}`}
            tone={brokerStatus?.liveTradingFlagEnabled ? 'warning' : 'info'}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleReconcileBroker()}
            disabled={busy}
          >
            <RefreshCw size={13} /> Reconcile Broker Books
          </button>
          <button
            type="button"
            className={`btn btn-sm ${liveConfig.emergencyStopNewOrders ? 'btn-primary' : 'btn-danger'}`}
            onClick={() => void handleToggleEmergencyStop()}
          >
            <AlertOctagon size={13} />
            {liveConfig.emergencyStopNewOrders ? 'Resume New Orders' : 'Emergency Stop All New Orders'}
          </button>
        </div>
      </div>

      {statusMessage ? (
        <div className="commentary-item" style={{ fontSize: 12.5 }}>
          {statusMessage}
        </div>
      ) : null}

      {/* Execution Safety & Fault Recovery Status */}
      {safetyStatus.hasBlockingFault ? (
        <div className="audit-row failed" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }} className="text-down">
            <ShieldAlert size={16} /> Execution Safety Hold Active — New Live Entries Blocked
          </div>
          {safetyStatus.blockingReasons.map((r, i) => (
            <div key={i} style={{ fontSize: 12 }}>
              • {r}
            </div>
          ))}
        </div>
      ) : null}

      {/* Section 1: Explicit Activation, Broker Account Confirmation & SEBI/Exchange Compliance */}
      <Card
        title="1. Explicit Activation, Broker Account Confirmation & SEBI / Exchange Compliance"
        subtitle="Live mode stays strictly disabled by default. All 5 compliance items, Broker Account User ID, exact activation phrase & backend ENABLE_LIVE_TRADING=true are required."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Live Broker Adapter</label>
              <select
                className="select"
                value={liveConfig.brokerId}
                onChange={(e) => patchLive({ brokerId: e.target.value as BrokerId })}
              >
                <option value="upstox">Upstox Official API (Primary)</option>
                <option value="fyers">FYERS Official API v3</option>
              </select>
            </div>

            <div className="control-field">
              <label>Confirmed Broker Account User ID</label>
              <input
                className="input mono"
                placeholder={profile?.userId || 'Reconcile or enter Broker User ID'}
                value={liveConfig.confirmedAccountUserId}
                onChange={(e) => patchLive({ confirmedAccountUserId: e.target.value.trim() })}
              />
            </div>

            <div className="control-field">
              <label>Confirmed Account Holder Name</label>
              <input
                className="input"
                placeholder={profile?.userName || 'Account holder name'}
                value={liveConfig.confirmedAccountName}
                onChange={(e) => patchLive({ confirmedAccountName: e.target.value })}
              />
            </div>

            <div className="control-field">
              <label>Type &quot;ENABLE LIVE&quot; to Authorize</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input mono"
                  placeholder="ENABLE LIVE"
                  value={activationPhrase}
                  onChange={(e) => setActivationPhrase(e.target.value)}
                />
                <button
                  type="button"
                  className={`btn btn-sm ${liveConfig.enabled ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() => void handleToggleLiveActivation()}
                >
                  <Power size={13} />
                  {liveConfig.enabled ? 'Disable' : 'Activate'}
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>SEBI, Exchange &amp; Broker Compliance Verification Checklist</strong>
            {COMPLIANCE_ITEMS.map((item) => (
              <label
                key={item.key}
                className="commentary-item"
                style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 12 }}
              >
                <input
                  type="checkbox"
                  checked={liveConfig.complianceChecklist[item.key]}
                  onChange={(e) => patchCompliance(item.key, e.target.checked)}
                  style={{ marginTop: 2 }}
                />
                <div>
                  <strong>{item.title}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{item.detail}</div>
                </div>
              </label>
            ))}
          </div>
        </div>
      </Card>

      {/* Section 2: Separate Live Capital, Risk & One-Position / Daily Limit Controls */}
      <Card
        title="2. Separate Live Capital & Trade Limits (Same 1-Position WAIT & 3-Daily-Entry Discipline)"
        subtitle="Isolated from Paper Trading settings so live exposure stays tightly bounded."
        headerRight={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onChangeLiveConfig({
                ...DEFAULT_LIVE_MODE_CONFIG,
                complianceChecklist: { ...DEFAULT_LIVE_MODE_CONFIG.complianceChecklist },
              })
            }
          >
            Reset Live Defaults
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Live Capital (₹)</label>
              <input
                className="input mono"
                type="number"
                min={5000}
                step={1000}
                value={liveConfig.liveCapital}
                onChange={(e) => patchLive({ liveCapital: Math.max(5000, Number(e.target.value) || 20000) })}
              />
            </div>
            <div className="control-field">
              <label>Max Allocation (%) / Max Risk (%)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  min={5}
                  max={100}
                  value={liveConfig.maxAllocationPctPerTrade}
                  onChange={(e) =>
                    patchLive({ maxAllocationPctPerTrade: Math.max(5, Math.min(100, Number(e.target.value) || 50)) })
                  }
                />
                <input
                  className="input mono"
                  type="number"
                  step="0.1"
                  min={0.1}
                  max={3}
                  value={liveConfig.maxRiskPctPerTrade}
                  onChange={(e) =>
                    patchLive({ maxRiskPctPerTrade: Math.max(0.1, Math.min(3, Number(e.target.value) || 1)) })
                  }
                />
              </div>
            </div>
            <div className="control-field">
              <label>Max Daily Loss (₹) / Max Weekly Loss (₹)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  min={100}
                  step={100}
                  value={liveConfig.maxDailyLossRs}
                  onChange={(e) => patchLive({ maxDailyLossRs: Math.max(100, Number(e.target.value) || 1000) })}
                />
                <input
                  className="input mono"
                  type="number"
                  min={250}
                  step={250}
                  value={liveConfig.maxWeeklyLossRs}
                  onChange={(e) => patchLive({ maxWeeklyLossRs: Math.max(250, Number(e.target.value) || 2500) })}
                />
              </div>
            </div>
            <div className="control-field">
              <label>Max Simultaneous Pos / Daily Entry Limit</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={3}
                  value={liveConfig.maxSimultaneousPositions}
                  onChange={(e) =>
                    patchLive({ maxSimultaneousPositions: Math.max(1, Math.min(3, Number(e.target.value) || 1)) })
                  }
                />
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={10}
                  value={liveConfig.maxDailyCompletedEntries}
                  onChange={(e) =>
                    patchLive({ maxDailyCompletedEntries: Math.max(1, Math.min(10, Number(e.target.value) || 3)) })
                  }
                />
              </div>
            </div>
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!liveConfig.allowEntryWithPartialFill}
              onChange={(e) => patchLive({ allowEntryWithPartialFill: !e.target.checked })}
            />
            <strong>Treat partially filled entries as active exposure</strong> (Recommended default — blocks any new entry until fully closed &amp; reconciled)
          </label>
        </div>
      </Card>

      {/* Section 3: 12-Point Mandatory Live Pre-Entry Validation Inspector */}
      <Card
        title={`3. Mandatory 12-Point Live Pre-Entry Validation (${passedGatesCount} / 12 Passed)`}
        subtitle="Every single check below MUST pass before a controlled live order can be submitted. API acknowledgements are never assumed to be fills."
        headerRight={
          <StatusBadge
            label={liveValidation.valid ? 'ALL 12 GATES CLEAR' : `BLOCKED (${12 - passedGatesCount} FAILED)`}
            tone={liveValidation.valid ? 'positive' : 'negative'}
          />
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Symbol &amp; Side</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 6 }}>
                <input className="input mono" value={testSymbol} onChange={(e) => setTestSymbol(e.target.value)} />
                <select className="select" value={testSide} onChange={(e) => setTestSide(e.target.value as OrderSide)}>
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </div>
            </div>

            <div className="control-field">
              <label>Entry (₹) / Stop-Loss (₹)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input className="input mono" type="number" step="0.05" value={testEntry} onChange={(e) => setTestEntry(e.target.value)} />
                <input className="input mono" type="number" step="0.05" value={testSl} onChange={(e) => setTestSl(e.target.value)} />
              </div>
            </div>

            <div className="control-field">
              <label>Quantity &amp; Data Freshness</label>
              <div style={{ display: 'grid', gridTemplateColumns: '0.9fr 1.1fr', gap: 6 }}>
                <input className="input mono" type="number" min={1} value={testQty} onChange={(e) => setTestQty(e.target.value)} />
                <select
                  className="select"
                  value={testFreshness}
                  onChange={(e) => setTestFreshness(e.target.value as DataFreshness)}
                >
                  <option value="LIVE">LIVE</option>
                  <option value="DELAYED">DELAYED</option>
                  <option value="DEMO">DEMO</option>
                  <option value="UNAVAILABLE">UNAVAILABLE</option>
                </select>
              </div>
            </div>

            <div className="control-field">
              <label>Segment &amp; Controlled Submit</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                  <input type="checkbox" checked={testIsFno} onChange={(e) => setTestIsFno(e.target.checked)} />
                  F&amp;O
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={confirmSingleOrder}
                    onChange={(e) => setConfirmSingleOrder(e.target.checked)}
                  />
                  Confirm Order
                </label>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy || !liveValidation.valid || !confirmSingleOrder}
                  onClick={() => void handleSubmitControlledLiveOrder()}
                >
                  <ShieldCheck size={13} /> Submit Controlled Live
                </button>
              </div>
            </div>
          </div>

          <div className="grid-auto-2">
            {liveValidation.gates.map((g) => (
              <div key={g.key} className={`audit-row ${g.passed ? '' : 'failed'}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12 }}>
                  {g.passed ? <CheckCircle2 size={14} className="text-up" /> : <XCircle size={14} className="text-down" />}
                  <span>{g.label}</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{g.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Section 4: Active Live Broker Positions (Manual Square-Off) & Live Execution History */}
      <div className="grid-auto-2">
        <Card
          title={`Live Broker Positions & Manual Square-Off (${brokerPositions.length})`}
          subtitle="Click Reconcile Broker Books above to sync authoritative live broker positions."
        >
          <DataTable
            columns={livePosCols}
            rows={brokerPositions}
            rowKey={(p) => `${p.symbol}-${p.product}`}
            emptyTitle="No Open Live Broker Positions"
            emptyDescription="Authenticated live positions appear here with direct Manual Square-Off controls."
          />
        </Card>

        <Card
          title={`Controlled Live Execution History (${liveHistory.length})`}
          subtitle="Persistent IndexedDB audit log of activations, emergency stops, blocks, ACKs, timeouts & reconciliations."
          headerRight={
            liveHistory.length > 0 ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  try {
                    await indexedDbService.clearLiveExecutionLog();
                    setLiveHistory([]);
                    setStatusMessage('Controlled live execution history cleared.');
                  } catch (err) {
                    setStatusMessage(err instanceof Error ? err.message : 'Unable to clear live history.');
                  }
                }}
              >
                <Trash2 size={12} /> Clear
              </button>
            ) : null
          }
        >
          <DataTable
            columns={histCols}
            rows={liveHistory.slice(0, 40)}
            rowKey={(r) => r.id}
            emptyTitle="No Live Execution Events Logged"
            emptyDescription="Activation, reconciliation, validation blocks, and controlled live order events are logged here."
          />
        </Card>
      </div>

      <div className="disclaimer-strip">
        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>Controlled Live Warning:</strong> Real-money trading involves substantial risk of financial loss. Always reconcile broker positions after network drops, API timeouts, or app restarts, and never assume an API acknowledgement confirms a filled trade.
        </span>
      </div>
    </div>
  );
};
