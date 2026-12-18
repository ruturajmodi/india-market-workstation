import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { liveBrokerClient } from '../../services/broker/liveBrokerClient';
import {
  BrokerConnectionStatus,
  BrokerOrderRecord,
  BrokerPositionRecord,
} from '../../types/trading';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface LiveBrokerPanelProps {
  brokerStatus: BrokerConnectionStatus | null;
  checking: boolean;
  onCheckStatus: () => Promise<void>;
}

export const LiveBrokerPanel: React.FC<LiveBrokerPanelProps> = ({
  brokerStatus,
  checking,
  onCheckStatus,
}) => {
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);
  const [liveOrders, setLiveOrders] = useState<BrokerOrderRecord[]>([]);
  const [livePositions, setLivePositions] = useState<BrokerPositionRecord[]>([]);
  const [busy, setBusy] = useState(false);

  const handleReconcile = async () => {
    setBusy(true);
    setReconcileMessage(null);
    try {
      const res = await liveBrokerClient.reconcile();
      setLiveOrders(res.orders);
      setLivePositions(res.positions);
      setReconcileMessage(
        `Reconciled at ${formatIstTimestamp(res.reconciledAt)}: ${res.positions.length} live position(s), ${res.orders.length} order(s).`
      );
    } catch (err) {
      setReconcileMessage(err instanceof Error ? err.message : 'Unable to reach live broker backend.');
    } finally {
      setBusy(false);
    }
  };

  const handleValidateSample = async () => {
    setBusy(true);
    setReconcileMessage(null);
    try {
      const res = await liveBrokerClient.validateLiveOrder({
        clientOrderId: `DRYRUN-${Date.now()}`,
        symbol: 'RELIANCE',
        side: 'BUY',
        orderType: 'LIMIT',
        product: 'INTRADAY',
        quantity: 1,
        price: 1294.6,
        confirmedByUser: true,
      });
      setReconcileMessage(
        res.valid
          ? `Pre-order validator PASSED for ${res.normalizedSymbol} (${res.instrumentKey}). No live order was transmitted.`
          : `Validator rejected: ${res.errors.join(' ')}`
      );
    } catch (err) {
      setReconcileMessage(err instanceof Error ? err.message : 'Validation endpoint unreachable.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmergencyCancelLive = async () => {
    setBusy(true);
    setReconcileMessage(null);
    try {
      const res = await liveBrokerClient.emergencyCancelAll();
      setReconcileMessage(res.message);
    } catch (err) {
      setReconcileMessage(err instanceof Error ? err.message : 'Emergency cancel call failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Live Broker Integration Architecture (Server-Side Isolated)"
        subtitle="Official Upstox live broker bridge. Real-money automatic trading is permanently disabled by default; credentials never enter the browser or GitHub."
        headerRight={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <StatusBadge
              label={
                brokerStatus?.authorizedForLiveOrders
                  ? 'LIVE AUTHORIZED (MANUAL)'
                  : brokerStatus?.connected
                  ? 'READ-ONLY CONNECTED'
                  : 'LIVE DISABLED'
              }
              tone={
                brokerStatus?.authorizedForLiveOrders
                  ? 'warning'
                  : brokerStatus?.connected
                  ? 'info'
                  : 'neutral'
              }
            />
            <button type="button" className="btn btn-sm" onClick={() => void onCheckStatus()} disabled={checking}>
              <RefreshCw size={13} />
              Check Status
            </button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div className="kv-row">
              <span className="kv-label">Supported Broker Adapter</span>
              <span className="kv-value">{brokerStatus?.brokerName || 'Upstox Official Broker API'}</span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Server Credentials Configured</span>
              <span className="kv-value">
                <StatusBadge
                  label={brokerStatus?.credentialsConfigured ? 'YES (SERVER .ENV)' : 'NOT CONFIGURED'}
                  tone={brokerStatus?.credentialsConfigured ? 'positive' : 'neutral'}
                />
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Backend ENABLE_LIVE_TRADING Flag</span>
              <span className="kv-value">
                <StatusBadge
                  label={brokerStatus?.liveTradingFlagEnabled ? 'ENABLED' : 'FALSE (SAFE DEFAULT)'}
                  tone={brokerStatus?.liveTradingFlagEnabled ? 'warning' : 'positive'}
                />
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Real-Money Auto-Trading</span>
              <span className="kv-value">
                <StatusBadge label="LOCKED OFF BY ARCHITECTURE" tone="info" />
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-label">Diagnostic Status</span>
              <span className="kv-value" style={{ fontSize: 12 }}>
                {brokerStatus?.message || 'Backend server offline or unreachable. Paper trading operates independently offline/online.'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => void handleValidateSample()} disabled={busy}>
              <ShieldCheck size={13} />
              Test Order Validator (Dry-Run)
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void handleReconcile()} disabled={busy}>
              <RefreshCw size={13} />
              Reconcile Broker Positions
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => void handleEmergencyCancelLive()}
              disabled={busy}
            >
              <AlertOctagon size={13} />
              Emergency Cancel All Live Orders
            </button>
          </div>

          {reconcileMessage ? (
            <div className="commentary-item" style={{ fontSize: 12 }}>
              {reconcileMessage}
            </div>
          ) : null}

          {livePositions.length > 0 || liveOrders.length > 0 ? (
            <div className="mono" style={{ fontSize: 12 }}>
              Reconciled Live Positions: {livePositions.length} · Live Orders: {liveOrders.length}
            </div>
          ) : null}
        </div>
      </Card>

      <Card title="Live Execution Safety Checklist">
        <div className="grid-auto-2">
          {[
            'Zero API keys or OAuth tokens stored in frontend code, LocalStorage, IndexedDB, or GitHub.',
            'Idempotent clientOrderId + 15-second duplicate-order signature guard on backend.',
            'NSE ₹0.05 tick-size, instrument-key mapping, and positive integer quantity validation.',
            'Explicit per-order `confirmedByUser: true` payload required before any broker API call.',
            'Independent `/api/broker/reconcile` and `/api/broker/emergency-cancel` endpoints.',
            'Paper Trading mode always boots as default; Live mode remains locked until broker auth passes.',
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
