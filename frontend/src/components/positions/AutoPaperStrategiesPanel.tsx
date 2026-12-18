import React from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { DEFAULT_AUTO_PAPER_RULES } from '../../config/tradingConfig';
import { AutoRunAuditEntry } from '../../hooks/usePaperTrading';
import { Timeframe } from '../../types/market';
import { StrategyId } from '../../types/signals';
import { AutoPaperStrategyRule } from '../../types/trading';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface AutoPaperStrategiesPanelProps {
  rules: AutoPaperStrategyRule[];
  running: boolean;
  auditLog: AutoRunAuditEntry[];
  onChangeRules: (next: AutoPaperStrategyRule[]) => void;
  onRunAutoCycle: () => Promise<void>;
}

export const AutoPaperStrategiesPanel: React.FC<AutoPaperStrategiesPanelProps> = ({
  rules,
  running,
  auditLog,
  onChangeRules,
  onRunAutoCycle,
}) => {
  const activeCount = rules.filter((r) => r.enabled).length;

  const updateRule = (id: StrategyId, patch: Partial<AutoPaperStrategyRule>) => {
    onChangeRules(rules.map((r) => (r.strategyId === id ? { ...r, ...patch } : r)));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title={`Automated Paper Trading Rules (${activeCount} / ${rules.length} Active)`}
        subtitle="Only executes simulated paper orders after all strategy entry conditions, universe/timeframe filters, quality score thresholds, and global risk limits pass. Never runs on LIVE accounts."
        headerRight={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onChangeRules(DEFAULT_AUTO_PAPER_RULES.map((r) => ({ ...r })))}
            >
              <RotateCcw size={13} />
              Reset All Off
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void onRunAutoCycle()}
              disabled={running || activeCount === 0}
            >
              <Play size={13} />
              Run Auto-Paper Cycle Now
            </button>
          </div>
        }
      >
        <div className="auto-strategy-list">
          {rules.map((rule) => (
            <div
              key={rule.strategyId}
              className={`auto-strategy-card ${rule.enabled ? 'enabled' : ''}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => updateRule(rule.strategyId, { enabled: e.target.checked })}
                  />
                  <strong style={{ fontSize: 13.5 }}>{rule.strategyName}</strong>
                </label>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <StatusBadge
                    label={rule.enabled ? 'ACTIVE (PAPER ONLY)' : 'INACTIVE'}
                    tone={rule.enabled ? 'positive' : 'neutral'}
                  />
                </div>
              </div>

              <div className="auto-rule-grid">
                <div className="control-field">
                  <label>Trading Universe</label>
                  <select
                    className="select"
                    value={rule.universe}
                    onChange={(e) =>
                      updateRule(rule.strategyId, {
                        universe: e.target.value as AutoPaperStrategyRule['universe'],
                      })
                    }
                  >
                    <option value="NIFTY_50">NIFTY 50</option>
                    <option value="NIFTY_100">NIFTY 100</option>
                    <option value="NIFTY_200">NIFTY 200</option>
                    <option value="NIFTY_500">NIFTY 500</option>
                    <option value="FNO">F&amp;O Stocks Only</option>
                    <option value="ALL">All Tracked NSE</option>
                  </select>
                </div>

                <div className="control-field">
                  <label>Timeframe</label>
                  <select
                    className="select"
                    value={rule.timeframe}
                    onChange={(e) =>
                      updateRule(rule.strategyId, { timeframe: e.target.value as Timeframe })
                    }
                  >
                    {APP_CONFIG.supportedTimeframes.map((tf) => (
                      <option key={tf} value={tf}>
                        {tf}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="control-field">
                  <label>Min Quality Score</label>
                  <input
                    className="input mono"
                    type="number"
                    min={50}
                    max={95}
                    value={rule.minQualityScore}
                    onChange={(e) =>
                      updateRule(rule.strategyId, { minQualityScore: Number(e.target.value) || 75 })
                    }
                  />
                </div>

                <div className="control-field">
                  <label>Max Trades / Day</label>
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    max={10}
                    value={rule.maxTradesPerDay}
                    onChange={(e) =>
                      updateRule(rule.strategyId, { maxTradesPerDay: Number(e.target.value) || 2 })
                    }
                  />
                </div>

                <div className="control-field">
                  <label>Risk / Trade (₹)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={100}
                    step={100}
                    value={rule.riskPerTradeRs}
                    onChange={(e) =>
                      updateRule(rule.strategyId, { riskPerTradeRs: Number(e.target.value) || 1500 })
                    }
                  />
                </div>

                <div className="control-field">
                  <label>Target Splits (T1/T2/T3)</label>
                  <div className="mono" style={{ fontSize: 12, paddingTop: 7 }}>
                    {rule.tp1BookPct}% / {rule.tp2BookPct}% / {rule.tp3BookPct}%
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text-muted)' }}>
                <span>
                  <strong>Entry:</strong> Confirmed Signals Only (&ge; {rule.minQualityScore}/100) ·{' '}
                  <strong>SL:</strong> {rule.slRule}
                </span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={rule.trailSlToCostAfterT1}
                    onChange={(e) =>
                      updateRule(rule.strategyId, { trailSlToCostAfterT1: e.target.checked })
                    }
                  />
                  Trail SL to Cost after T1
                </label>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {auditLog.length > 0 ? (
        <Card
          title={`Latest Auto-Paper Cycle Audit (${auditLog.length} Signals Checked)`}
          subtitle="Shows every candidate signal evaluated and why it was executed or skipped."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {auditLog.map((entry, idx) => (
              <div key={`${entry.symbol}-${idx}`} className="kv-row">
                <div>
                  <strong>{entry.symbol}</strong> · <span style={{ fontSize: 12 }}>{entry.strategy}</span>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{entry.reason}</div>
                </div>
                <StatusBadge
                  label={entry.action}
                  tone={entry.action === 'QUEUED' ? 'positive' : 'neutral'}
                />
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
};
