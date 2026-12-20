import React, { useState } from 'react';
import { AlertOctagon, Lock, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { TradingMode } from '../../types/preferences';
import { BrokerConnectionStatus, RiskGuardState, RiskLimitsConfig } from '../../types/trading';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface TradingModeBarProps {
  tradingMode: TradingMode;
  liveBrokerAuthorized: boolean;
  brokerStatus: BrokerConnectionStatus | null;
  paperEquity: number;
  availableCapital: number;
  realizedTodayNet: number;
  unrealizedTotal: number;
  tradesCountToday: number;
  openPositionCount: number;
  limits: RiskLimitsConfig;
  guard: RiskGuardState;
  syncingPrices: boolean;
  demoMode: boolean;
  onChangeMode: (mode: TradingMode) => void;
  onOpenNewOrder: () => void;
  onSyncPrices: (simulateTick?: boolean) => void;
  onTriggerKillSwitch: () => Promise<void>;
}

export const TradingModeBar: React.FC<TradingModeBarProps> = ({
  tradingMode,
  liveBrokerAuthorized,
  brokerStatus,
  paperEquity,
  availableCapital,
  realizedTodayNet,
  unrealizedTotal,
  tradesCountToday,
  openPositionCount,
  limits,
  guard,
  syncingPrices,
  demoMode,
  onChangeMode,
  onOpenNewOrder,
  onSyncPrices,
  onTriggerKillSwitch,
}) => {
  const [killModalOpen, setKillModalOpen] = useState(false);
  const [liveHint, setLiveHint] = useState<string | null>(null);

  const netToday = Number((realizedTodayNet + unrealizedTotal).toFixed(2));
  const isLive = tradingMode === 'LIVE' && liveBrokerAuthorized;

  return (
    <>
      {liveHint ? (
        <div className="system-banner warn" role="status" style={{ borderRadius: 8 }}>
          <span style={{ fontSize: 12 }}>{liveHint}</span>
          <button type="button" className="btn btn-sm" onClick={() => setLiveHint(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Prominent Mode Banner distinguishing Paper vs Live */}
      <div className={`trading-mode-banner ${isLive ? 'live' : 'paper'}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="mode-pill-switch" role="group" aria-label="Trading Mode Selector">
            <button
              type="button"
              className={`mode-pill-btn ${!isLive ? 'active-paper' : ''}`}
              onClick={() => onChangeMode('PAPER')}
            >
              <ShieldCheck size={14} />
              PAPER TRADING
            </button>
            <button
              type="button"
              className={`mode-pill-btn ${isLive ? 'active-live' : ''}`}
              title={
                liveBrokerAuthorized
                  ? 'Switch to authorized LIVE broker terminal'
                  : 'Live trading requires authenticated broker API + Controlled Live activation'
              }
              onClick={() => {
                if (!liveBrokerAuthorized) {
                  setLiveHint(
                    'LIVE mode is locked for safety. Authenticate your broker in Live Broker Architecture and complete Controlled Live activation first.'
                  );
                  return;
                }
                setLiveHint(null);
                onChangeMode('LIVE');
              }}
            >
              {!liveBrokerAuthorized ? <Lock size={13} /> : null}
              LIVE TRADING
            </button>
          </div>

          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {isLive ? (
              <strong className="text-down">
                REAL MONEY ACCOUNT ({brokerStatus?.brokerName || 'Broker Connected'}) — Manual confirmation required per order
              </strong>
            ) : (
              <span>
                <strong>Simulated Paper Account</strong> — Realistic slippage ({limits.slippageBps} bps) &amp; NSE statutory charges. Strictly isolated from live broker funds.
              </span>
            )}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onOpenNewOrder}
            disabled={guard.killSwitchActive}
          >
            <Plus size={14} />
            New Paper Order
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onSyncPrices(false)}
            disabled={syncingPrices}
            title="Refresh LTP and check pending Limit/SL orders and target exits"
          >
            <RefreshCw size={13} />
            Sync LTP
          </button>

          {demoMode ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onSyncPrices(true)}
              disabled={syncingPrices}
              title="Simulate a realistic intraday DEMO market tick to test MTM P&L, Limit fills, and SL/TP exits"
            >
              Simulate Tick
            </button>
          ) : null}

          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => setKillModalOpen(true)}
          >
            <AlertOctagon size={14} />
            KILL SWITCH
          </button>
        </div>
      </div>

      {/* Kill Switch / Daily Lock Alert Banner */}
      {guard.killSwitchActive || (guard.dailyLocked && !guard.manualOverrideActive) ? (
        <div className="kill-banner" role="alert">
          <AlertOctagon size={16} style={{ flexShrink: 0 }} />
          <span>
            <strong>{guard.killSwitchActive ? 'EMERGENCY KILL SWITCH ACTIVE:' : 'DAILY TRADING LOCK ACTIVE:'}</strong>{' '}
            {guard.lockReason || 'New order entry is blocked.'} Review Risk Management to inspect limits or apply an explicit override.
          </span>
        </div>
      ) : null}

      {/* Account KPI Strip */}
      <div className="signal-kpi-strip">
        <div className="metric-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="metric-label">Paper Account Equity</span>
            <StatusBadge label="PAPER" tone="info" />
          </div>
          <strong className="metric-value mono">
            ₹{paperEquity.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Available Margin: ₹{availableCapital.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Today Net P&amp;L (Realized + MTM)</span>
          <strong className={`metric-value mono ${netToday >= 0 ? 'text-up' : 'text-down'}`}>
            {netToday >= 0 ? '+' : ''}₹{netToday.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Realized {realizedTodayNet >= 0 ? '+' : ''}₹{realizedTodayNet.toFixed(0)} · MTM{' '}
            {unrealizedTotal >= 0 ? '+' : ''}₹{unrealizedTotal.toFixed(0)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Daily Risk Utilization</span>
          <strong className="metric-value mono">
            {tradesCountToday} / {limits.maxTradesPerDay} Trades
          </strong>
          <span className="metric-sub mono">
            Open Positions: {openPositionCount} / {limits.maxOpenPositions}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Daily Loss / Profit Guards</span>
          <strong className="metric-value mono">
            <span className="text-down">-₹{limits.maxDailyLoss.toLocaleString('en-IN')}</span> /{' '}
            <span className="text-up">+₹{limits.maxDailyProfit.toLocaleString('en-IN')}</span>
          </strong>
          <span className="metric-sub">
            {guard.manualOverrideActive ? 'Manual Override Active' : 'Auto-lock enforced'}
          </span>
        </div>
      </div>

      {/* Kill Switch Confirmation Modal */}
      <Modal
        isOpen={killModalOpen}
        title="Confirm Emergency Kill Switch"
        onClose={() => setKillModalOpen(false)}
        size="sm"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            Triggering the <strong>Emergency Kill Switch</strong> will immediately:
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <li>Square off all <strong>{openPositionCount}</strong> open paper position(s) at market price (with slippage) and log them in Trade Journal.</li>
            <li>Cancel all pending Limit / Stop-Loss orders.</li>
            <li>Lock all new manual and automated entries until explicitly reset.</li>
            {brokerStatus?.connected ? (
              <li className="text-down">Send an emergency cancel-all request to the connected live broker backend.</li>
            ) : null}
          </ul>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn" onClick={() => setKillModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setKillModalOpen(false);
                void onTriggerKillSwitch();
              }}
            >
              <AlertOctagon size={14} />
              Execute Kill Switch Now
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
};
