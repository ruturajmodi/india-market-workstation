import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  ALL_STRATEGY_IDS,
  DEFAULT_SIGNAL_ENGINE_CONFIG,
  STRATEGY_LIBRARY,
} from '../../config/strategyLibrary';
import { SignalEngineConfig, StrategyId } from '../../types/signals';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface StrategyLibraryPanelProps {
  config: SignalEngineConfig;
  onChangeConfig: (next: SignalEngineConfig) => void;
}

export const StrategyLibraryPanel: React.FC<StrategyLibraryPanelProps> = ({
  config,
  onChangeConfig,
}) => {
  const toggleStrategy = (id: StrategyId) => {
    const exists = config.enabledStrategies.includes(id);
    const nextList = exists
      ? config.enabledStrategies.filter((s) => s !== id)
      : [...config.enabledStrategies, id];
    if (nextList.length === 0) return; // Keep at least one strategy active
    onChangeConfig({ ...config, enabledStrategies: nextList });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Signal Engine Quality & Risk Gate Thresholds"
        subtitle="Applies uniformly across all 11 independent strategies. Changes re-evaluate live immediately."
        headerRight={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onChangeConfig({
                ...DEFAULT_SIGNAL_ENGINE_CONFIG,
                enabledStrategies: [...ALL_STRATEGY_IDS],
              })
            }
          >
            <RotateCcw size={13} />
            Reset Defaults
          </button>
        }
      >
        <div className="scanner-controls-grid">
          <div className="control-field">
            <label>Min Confirmed Score (0–100)</label>
            <input
              className="input mono"
              type="number"
              min={50}
              max={95}
              value={config.minConfirmedScore}
              onChange={(e) =>
                onChangeConfig({ ...config, minConfirmedScore: Number(e.target.value) || 70 })
              }
            />
          </div>
          <div className="control-field">
            <label>Min Provisional Score</label>
            <input
              className="input mono"
              type="number"
              min={30}
              max={85}
              value={config.minProvisionalScore}
              onChange={(e) =>
                onChangeConfig({ ...config, minProvisionalScore: Number(e.target.value) || 50 })
              }
            />
          </div>
          <div className="control-field">
            <label>Min T1 Risk : Reward (R)</label>
            <input
              className="input mono"
              type="number"
              step="0.1"
              min={1.0}
              max={4.0}
              value={config.minRiskRewardT1}
              onChange={(e) =>
                onChangeConfig({ ...config, minRiskRewardT1: Number(e.target.value) || 1.5 })
              }
            />
          </div>
          <div className="control-field">
            <label>Max Entry Extension (× ATR)</label>
            <input
              className="input mono"
              type="number"
              step="0.1"
              min={0.5}
              max={3.0}
              value={config.maxEntryExtensionAtr}
              onChange={(e) =>
                onChangeConfig({ ...config, maxEntryExtensionAtr: Number(e.target.value) || 1.25 })
              }
            />
          </div>
          <div className="control-field">
            <label>Min Stop-Loss (× ATR)</label>
            <input
              className="input mono"
              type="number"
              step="0.05"
              min={0.3}
              max={2.0}
              value={config.minSlAtrMult}
              onChange={(e) =>
                onChangeConfig({ ...config, minSlAtrMult: Number(e.target.value) || 0.75 })
              }
            />
          </div>
          <div className="control-field">
            <label>Max Stop-Loss Cap (× ATR)</label>
            <input
              className="input mono"
              type="number"
              step="0.1"
              min={1.0}
              max={5.0}
              value={config.maxSlAtrMult}
              onChange={(e) =>
                onChangeConfig({ ...config, maxSlAtrMult: Number(e.target.value) || 2.5 })
              }
            />
          </div>
          <div className="control-field">
            <label>Min Traded Value (₹ Cr)</label>
            <input
              className="input mono"
              type="number"
              min={1}
              max={500}
              value={config.minTradedValueCr}
              onChange={(e) =>
                onChangeConfig({ ...config, minTradedValueCr: Number(e.target.value) || 15 })
              }
            />
          </div>
          <div className="control-field">
            <label>Live Market Session Gate</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, cursor: 'pointer', fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={config.enforceMarketHoursLive}
                onChange={(e) =>
                  onChangeConfig({ ...config, enforceMarketHoursLive: e.target.checked })
                }
              />
              Reject live signals when closed
            </label>
          </div>
        </div>
      </Card>

      <Card
        title={`Independent Strategy Library (${config.enabledStrategies.length} / ${STRATEGY_LIBRARY.length} Enabled)`}
        subtitle="Each strategy runs independently with structured invalidation and exit playbooks."
      >
        <div className="grid-auto-2">
          {STRATEGY_LIBRARY.map((strat, idx) => {
            const enabled = config.enabledStrategies.includes(strat.id);
            return (
              <div
                key={strat.id}
                className="commentary-item"
                style={{ opacity: enabled ? 1 : 0.62 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={() => toggleStrategy(strat.id)}
                    />
                    <strong style={{ fontSize: 13 }}>
                      {idx + 1}. {strat.name}
                    </strong>
                  </label>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <StatusBadge label={strat.category} tone="neutral" />
                    {strat.requiresVolumeConfirmation ? (
                      <StatusBadge label="Vol Req" tone="info" />
                    ) : null}
                  </div>
                </div>
                <p style={{ margin: '6px 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                  {strat.description}
                </p>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <strong>Exit:</strong> {strat.exitCondition}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  <strong>Invalidation:</strong> {strat.invalidationRule}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
