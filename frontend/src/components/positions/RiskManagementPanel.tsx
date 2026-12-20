import React, { useState } from 'react';
import { AlertOctagon, Lock, RotateCcw, ShieldCheck, Unlock } from 'lucide-react';
import { DEFAULT_RISK_LIMITS } from '../../config/tradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import { RiskGuardState, RiskLimitsConfig } from '../../types/trading';
import { getIstDateKey } from '../../utils/paperTradingEngine';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface RiskManagementPanelProps {
  limits: RiskLimitsConfig;
  guard: RiskGuardState;
  onUpdateLimits: (next: RiskLimitsConfig) => void;
  onUpdateGuard: (next: RiskGuardState) => void;
  onResetPaperAccount: () => Promise<void>;
}

export const RiskManagementPanel: React.FC<RiskManagementPanelProps> = ({
  limits,
  guard,
  onUpdateLimits,
  onUpdateGuard,
  onResetPaperAccount,
}) => {
  const [overrideReason, setOverrideReason] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const handleToggleDailyLock = () => {
    if (guard.dailyLocked) {
      onUpdateGuard({
        ...guard,
        dailyLocked: false,
        lockReason: null,
        lockedDateIst: null,
        manualOverrideActive: false,
        manualOverrideReason: null,
      });
    } else {
      onUpdateGuard({
        ...guard,
        dailyLocked: true,
        lockReason: 'Manually engaged by trader',
        lockedDateIst: getIstDateKey(),
        manualOverrideActive: false,
        manualOverrideReason: null,
      });
    }
  };

  const handleApplyManualOverride = (e: React.FormEvent) => {
    e.preventDefault();
    const reason = overrideReason.trim();
    if (!reason) return;
    onUpdateGuard({
      ...guard,
      manualOverrideActive: true,
      manualOverrideReason: reason,
    });
    setOverrideReason('');
  };

  const handleResetKillSwitch = () => {
    onUpdateGuard({
      ...guard,
      killSwitchActive: false,
      killSwitchTriggeredAt: null,
      dailyLocked: false,
      lockReason: null,
      lockedDateIst: null,
      manualOverrideActive: false,
      manualOverrideReason: null,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Risk Management & Circuit Breakers"
        subtitle="Enforced automatically on every manual and automated paper order."
        headerRight={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onUpdateLimits({ ...DEFAULT_RISK_LIMITS })}
          >
            <RotateCcw size={13} />
            Reset Risk Defaults
          </button>
        }
      >
        <div className="scanner-controls-grid">
          <div className="control-field">
            <label>Paper Starting Capital (₹)</label>
            <input
              className="input mono"
              type="number"
              min={10000}
              step={10000}
              value={limits.paperStartingCapital}
              onChange={(e) =>
                onUpdateLimits({ ...limits, paperStartingCapital: Math.max(10000, Number(e.target.value) || 500000) })
              }
            />
          </div>

          <div className="control-field">
            <label>Max Daily Loss (₹)</label>
            <input
              className="input mono"
              type="number"
              min={500}
              step={500}
              value={limits.maxDailyLoss}
              onChange={(e) =>
                onUpdateLimits({ ...limits, maxDailyLoss: Math.max(500, Number(e.target.value) || 5000) })
              }
            />
          </div>

          <div className="control-field">
            <label>Max Daily Profit Lock (₹)</label>
            <input
              className="input mono"
              type="number"
              min={0}
              step={500}
              value={limits.maxDailyProfit}
              onChange={(e) =>
                onUpdateLimits({ ...limits, maxDailyProfit: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </div>

          <div className="control-field">
            <label>Risk Per Trade (₹)</label>
            <input
              className="input mono"
              type="number"
              min={100}
              step={100}
              value={limits.riskPerTradeRs}
              onChange={(e) =>
                onUpdateLimits({ ...limits, riskPerTradeRs: Math.max(100, Number(e.target.value) || 1500) })
              }
            />
          </div>

          <div className="control-field">
            <label>Max Trades Per Day</label>
            <input
              className="input mono"
              type="number"
              min={1}
              max={100}
              value={limits.maxTradesPerDay}
              onChange={(e) =>
                onUpdateLimits({ ...limits, maxTradesPerDay: Math.max(1, Number(e.target.value) || 8) })
              }
            />
          </div>

          <div className="control-field">
            <label>Max Open Positions</label>
            <input
              className="input mono"
              type="number"
              min={1}
              max={30}
              value={limits.maxOpenPositions}
              onChange={(e) =>
                onUpdateLimits({ ...limits, maxOpenPositions: Math.max(1, Number(e.target.value) || 4) })
              }
            />
          </div>

          <div className="control-field">
            <label>Max Quantity Per Order</label>
            <input
              className="input mono"
              type="number"
              min={1}
              max={50000}
              value={limits.maxQuantityPerOrder}
              onChange={(e) =>
                onUpdateLimits({ ...limits, maxQuantityPerOrder: Math.max(1, Number(e.target.value) || 500) })
              }
            />
          </div>

          <div className="control-field">
            <label>Simulated Slippage (bps · 5 = 0.05%)</label>
            <input
              className="input mono"
              type="number"
              min={0}
              max={50}
              step={1}
              value={limits.slippageBps}
              onChange={(e) =>
                onUpdateLimits({ ...limits, slippageBps: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })
              }
            />
          </div>
        </div>
      </Card>

      <div className="grid-auto-2">
        {/* Daily Trading Lock & Manual Override */}
        <Card
          title="Daily Trading Lock & Manual Override"
          subtitle="Automatically locks entries when daily loss, profit, or trade count limits are reached."
          headerRight={
            <StatusBadge
              label={
                guard.dailyLocked
                  ? guard.manualOverrideActive
                    ? 'OVERRIDDEN'
                    : 'LOCKED'
                  : 'UNLOCKED'
              }
              tone={
                guard.dailyLocked
                  ? guard.manualOverrideActive
                    ? 'warning'
                    : 'negative'
                  : 'positive'
              }
            />
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="kv-row">
              <span className="kv-label">Lock Status</span>
              <span className="kv-value">{guard.dailyLocked ? guard.lockReason || 'Locked' : 'Normal Trading Allowed'}</span>
            </div>
            {guard.manualOverrideActive ? (
              <div className="kv-row">
                <span className="kv-label">Override Audit Note</span>
                <span className="kv-value">{guard.manualOverrideReason}</span>
              </div>
            ) : null}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={handleToggleDailyLock}>
                {guard.dailyLocked ? <Unlock size={13} /> : <Lock size={13} />}
                {guard.dailyLocked ? 'Clear Daily Lock' : 'Engage Daily Lock'}
              </button>
            </div>

            {guard.dailyLocked && !guard.manualOverrideActive ? (
              <form noValidate onSubmit={handleApplyManualOverride} style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input
                  className="input"
                  placeholder="Enter explicit override reason..."
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-sm btn-primary">
                  Override Lock
                </button>
              </form>
            ) : null}
          </div>
        </Card>

        {/* Kill Switch Status & Account Reset */}
        <Card
          title="Emergency Kill Switch & Paper Reset"
          subtitle="Resetting the Kill Switch or Paper Account requires explicit confirmation."
          headerRight={
            <StatusBadge
              label={guard.killSwitchActive ? 'KILL SWITCH ACTIVE' : 'STANDBY'}
              tone={guard.killSwitchActive ? 'negative' : 'positive'}
            />
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="kv-row">
              <span className="kv-label">Last Kill Switch Trigger</span>
              <span className="kv-value mono">
                {guard.killSwitchTriggeredAt ? formatIstTimestamp(guard.killSwitchTriggeredAt) : 'Never'}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {guard.killSwitchActive ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={handleResetKillSwitch}>
                  <ShieldCheck size={14} />
                  Disarm Kill Switch
                </button>
              ) : null}

              {!confirmReset ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setConfirmReset(true)}
                >
                  <AlertOctagon size={13} />
                  Reset Paper Account &amp; Journal
                </button>
              ) : (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="text-down" style={{ fontSize: 12, fontWeight: 600 }}>
                    Clear all paper positions, orders &amp; journal?
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      setConfirmReset(false);
                      void onResetPaperAccount();
                    }}
                  >
                    Confirm Wipe
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setConfirmReset(false)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
