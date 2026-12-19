import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info, RotateCcw } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { DEFAULT_AUTO_STRATEGIES } from '../../config/autoTradingConfig';
import {
  AutoStrategyConfig,
  AutoStrategyId,
  MultiStrategySummaryItem,
  StopLossMethod,
  StrategyInstrumentMode,
} from '../../types/autoTrading';
import { Timeframe } from '../../types/market';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface StrategyConfigPanelProps {
  strategies: AutoStrategyConfig[];
  globalMaxDailyEntries: number;
  scanSummaries: MultiStrategySummaryItem[];
  onChangeStrategies: (next: AutoStrategyConfig[]) => void;
}

export const StrategyConfigPanel: React.FC<StrategyConfigPanelProps> = ({
  strategies,
  globalMaxDailyEntries,
  scanSummaries,
  onChangeStrategies,
}) => {
  const [expandedId, setExpandedId] = useState<AutoStrategyId | null>('ORB_930_935');

  const updateOne = (id: AutoStrategyId, patch: Partial<AutoStrategyConfig>) => {
    onChangeStrategies(
      strategies.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  };

  const summaryById = new Map(scanSummaries.map((s) => [s.autoStrategyId, s]));
  const enabledCount = strategies.filter((s) => s.enabled).length;

  const summaryCols: DataTableColumn<MultiStrategySummaryItem>[] = [
    {
      key: 'name',
      header: 'Strategy',
      render: (r) => (
        <div>
          <strong>{r.name}</strong>
          <span className="mono" style={{ marginLeft: 6, fontSize: 11, color: 'var(--text-muted)' }}>
            ({r.timeframe})
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'State',
      render: (r) => (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          <StatusBadge label={r.enabled ? 'ENABLED' : 'OFF'} tone={r.enabled ? 'positive' : 'neutral'} />
          {r.inCooldown ? (
            <StatusBadge label={`COOLDOWN ${r.cooldownRemainingMin}m`} tone="warning" />
          ) : null}
          {!r.inSessionWindow ? <StatusBadge label="OUTSIDE SESSION" tone="neutral" /> : null}
        </div>
      ),
    },
    {
      key: 'scanned',
      header: 'Scanned',
      align: 'right',
      render: (r) => <span className="mono">{r.scannedSymbols}</span>,
    },
    {
      key: 'triggers',
      header: 'Triggers',
      align: 'right',
      render: (r) => <span className="mono">{r.detectedTriggers}</span>,
    },
    {
      key: 'passed',
      header: 'Passed (12/12)',
      align: 'right',
      render: (r) => <span className="mono text-up" style={{ fontWeight: 700 }}>{r.validatedCount}</span>,
    },
    {
      key: 'rejected',
      header: 'Rejected',
      align: 'right',
      render: (r) => <span className="mono text-down">{r.rejectedCount}</span>,
    },
    {
      key: 'daily',
      header: 'Daily Used',
      align: 'right',
      render: (r) => (
        <span className="mono">
          {r.dailyTradesUsed} / {Math.min(r.maxDailyTrades, globalMaxDailyEntries)}
        </span>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="disclaimer-strip">
        <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>Multi-Strategy Governance:</strong> All <strong>{enabledCount}</strong> enabled strategies scan the market simultaneously, but every valid signal routes through ONE Central Execution Controller. Your global daily limit (<strong>{globalMaxDailyEntries} entries/day</strong>) strictly overrides individual per-strategy daily limits.
        </span>
      </div>

      {scanSummaries.length > 0 ? (
        <Card
          title="Simultaneous Multi-Strategy Scan Matrix (Latest Cycle)"
          subtitle="Live telemetry of symbol coverage, triggers detected, 12-point validation passes, rejections & cooldowns."
        >
          <DataTable
            columns={summaryCols}
            rows={scanSummaries}
            rowKey={(r) => r.autoStrategyId}
          />
        </Card>
      ) : null}

      <Card
        title={`Phase 11 Multi-Strategy Configuration (${enabledCount} / ${strategies.length} Enabled)`}
        subtitle="Click any strategy row to customize instruments, timeframe, entry/confirmation rules, stop-loss method, targets, session window, cooldown & independent risk."
        headerRight={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onChangeStrategies(
                DEFAULT_AUTO_STRATEGIES.map((s) => ({
                  ...s,
                  entryConditions: { ...s.entryConditions },
                  confirmationConditions: { ...s.confirmationConditions },
                  targets: { ...s.targets },
                  sessionRestriction: { ...s.sessionRestriction },
                  independentRisk: { ...s.independentRisk },
                  customSymbols: [...s.customSymbols],
                }))
              )
            }
          >
            <RotateCcw size={13} />
            Reset 8 Strategies
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {strategies.map((strat, idx) => {
            const isOpen = expandedId === strat.id;
            const liveSum = summaryById.get(strat.id);

            return (
              <div
                key={strat.id}
                className="commentary-item"
                style={{
                  borderColor: strat.enabled ? 'var(--border-strong)' : 'var(--border-subtle)',
                  opacity: strat.enabled ? 1 : 0.78,
                }}
              >
                {/* Compact Header Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={strat.enabled}
                        onChange={(e) => updateOne(strat.id, { enabled: e.target.checked })}
                      />
                      <strong style={{ fontSize: 13.5 }}>
                        {idx + 1}. {strat.name}
                      </strong>
                    </label>
                    <StatusBadge label={strat.category} tone="info" />
                    <span className="mini-tag mono">{strat.timeframe}</span>
                    <span className="mini-tag mono">{strat.instrumentMode}</span>
                    <span className="mini-tag mono">
                      {strat.sessionRestriction.enabled
                        ? `${strat.sessionRestriction.startIst}–${strat.sessionRestriction.endIst} IST`
                        : 'Full Session'}
                    </span>
                    <span className="mini-tag mono">
                      Min 1:{strat.minRiskReward} · CD {strat.cooldownMinutesAfterExit}m
                    </span>
                    {liveSum ? (
                      <StatusBadge
                        label={`${liveSum.validatedCount} Valid / ${liveSum.rejectedCount} Rej`}
                        tone={liveSum.validatedCount > 0 ? 'positive' : 'neutral'}
                      />
                    ) : null}
                  </div>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setExpandedId(isOpen ? null : strat.id)}
                  >
                    {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    {isOpen ? 'Hide Rules' : 'Configure'}
                  </button>
                </div>

                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  {strat.description}
                </div>

                {/* Expanded 12-Setting Editor */}
                {isOpen ? (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    {/* Row 1: Instrument, Timeframe, Direction, Session */}
                    <div className="scanner-controls-grid">
                      <div className="control-field">
                        <label>Instrument Universe</label>
                        <select
                          className="select"
                          value={strat.instrumentMode}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              instrumentMode: e.target.value as StrategyInstrumentMode,
                            })
                          }
                        >
                          <option value="ALL">All Tracked Instruments</option>
                          <option value="NIFTY_50">NIFTY 50 Leaders</option>
                          <option value="FNO">NSE F&amp;O Liquid Universe</option>
                          <option value="INDICES">Indices Only</option>
                          <option value="CUSTOM">Custom Symbol List</option>
                        </select>
                      </div>

                      <div className="control-field">
                        <label>Timeframe</label>
                        <select
                          className="select"
                          value={strat.timeframe}
                          onChange={(e) =>
                            updateOne(strat.id, { timeframe: e.target.value as Timeframe })
                          }
                        >
                          {APP_CONFIG.supportedTimeframes.slice(0, 8).map((tf) => (
                            <option key={tf} value={tf}>
                              {tf}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="control-field">
                        <label>Entry Direction &amp; Max Dev (%)</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 6 }}>
                          <select
                            className="select"
                            value={strat.entryConditions.direction}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                entryConditions: {
                                  ...strat.entryConditions,
                                  direction: e.target.value as AutoStrategyConfig['entryConditions']['direction'],
                                },
                              })
                            }
                          >
                            <option value="BOTH">Both Long &amp; Short</option>
                            <option value="BULLISH">Long Only</option>
                            <option value="BEARISH">Short Only</option>
                          </select>
                          <input
                            className="input mono"
                            type="number"
                            step="0.05"
                            min={0.05}
                            max={3}
                            value={strat.entryConditions.maxEntryDeviationPct}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                entryConditions: {
                                  ...strat.entryConditions,
                                  maxEntryDeviationPct: Math.max(0.05, Number(e.target.value) || 0.35),
                                },
                              })
                            }
                            title="Maximum entry deviation (%)"
                          />
                        </div>
                      </div>

                      <div className="control-field">
                        <label>Trading Session Window (IST)</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                          <input
                            className="input mono"
                            type="text"
                            value={strat.sessionRestriction.startIst}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                sessionRestriction: {
                                  ...strat.sessionRestriction,
                                  startIst: e.target.value,
                                },
                              })
                            }
                            placeholder="09:35"
                          />
                          <input
                            className="input mono"
                            type="text"
                            value={strat.sessionRestriction.endIst}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                sessionRestriction: {
                                  ...strat.sessionRestriction,
                                  endIst: e.target.value,
                                },
                              })
                            }
                            placeholder="14:45"
                          />
                        </div>
                      </div>
                    </div>

                    {strat.instrumentMode === 'CUSTOM' ? (
                      <div className="control-field">
                        <label>Custom Symbols (comma-separated, e.g. NIFTY 50, RELIANCE, HDFCBANK)</label>
                        <input
                          className="input mono"
                          value={strat.customSymbols.join(', ')}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              customSymbols: e.target.value
                                .split(',')
                                .map((x) => x.trim().toUpperCase())
                                .filter(Boolean),
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {strat.id === 'ORB_930_935' ? (
                      <div className="scanner-controls-grid">
                        <div className="control-field">
                          <label>ORB Range Start (IST)</label>
                          <input
                            className="input mono"
                            value={strat.entryConditions.orbWindowStartIst || '09:30'}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                entryConditions: {
                                  ...strat.entryConditions,
                                  orbWindowStartIst: e.target.value,
                                },
                              })
                            }
                          />
                        </div>
                        <div className="control-field">
                          <label>ORB Range End (IST)</label>
                          <input
                            className="input mono"
                            value={strat.entryConditions.orbWindowEndIst || '09:35'}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                entryConditions: {
                                  ...strat.entryConditions,
                                  orbWindowEndIst: e.target.value,
                                },
                              })
                            }
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* Row 2: SL Method, Targets, Min R:R, Daily Cap & Cooldown */}
                    <div className="scanner-controls-grid">
                      <div className="control-field">
                        <label>Stop-Loss Method &amp; ATR Mult</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px', gap: 6 }}>
                          <select
                            className="select"
                            value={strat.stopLossMethod}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                stopLossMethod: e.target.value as StopLossMethod,
                              })
                            }
                          >
                            <option value="ATR_STRUCTURE">ATR + Structure</option>
                            <option value="SWING_STRUCTURE">10-Bar Swing</option>
                            <option value="VWAP_EMA">VWAP / EMA Dynamic</option>
                            <option value="FIXED_ATR">Fixed ATR Multiple</option>
                          </select>
                          <input
                            className="input mono"
                            type="number"
                            step="0.1"
                            min={0.5}
                            max={4}
                            value={strat.slAtrMult}
                            onChange={(e) =>
                              updateOne(strat.id, { slAtrMult: Math.max(0.5, Number(e.target.value) || 1.2) })
                            }
                          />
                        </div>
                      </div>

                      <div className="control-field">
                        <label>Targets (T1 / T2 / T3 R)</label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                          <input
                            className="input mono"
                            type="number"
                            step="0.1"
                            min={1.0}
                            value={strat.targets.tp1R}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                targets: { ...strat.targets, tp1R: Math.max(1, Number(e.target.value) || 1.5) },
                              })
                            }
                          />
                          <input
                            className="input mono"
                            type="number"
                            step="0.1"
                            min={1.5}
                            value={strat.targets.tp2R}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                targets: { ...strat.targets, tp2R: Math.max(1.5, Number(e.target.value) || 2.5) },
                              })
                            }
                          />
                          <input
                            className="input mono"
                            type="number"
                            step="0.1"
                            min={2.0}
                            value={strat.targets.tp3R}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                targets: { ...strat.targets, tp3R: Math.max(2, Number(e.target.value) || 3.5) },
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="control-field">
                        <label>Min R:R / Min Quality Score</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                          <input
                            className="input mono"
                            type="number"
                            step="0.1"
                            min={1.0}
                            max={5}
                            value={strat.minRiskReward}
                            onChange={(e) =>
                              updateOne(strat.id, { minRiskReward: Math.max(1, Number(e.target.value) || 1.5) })
                            }
                          />
                          <input
                            className="input mono"
                            type="number"
                            min={50}
                            max={95}
                            value={strat.confirmationConditions.minQualityScore}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                confirmationConditions: {
                                  ...strat.confirmationConditions,
                                  minQualityScore: Math.max(50, Math.min(95, Number(e.target.value) || 70)),
                                },
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="control-field">
                        <label>Max Daily Trades / Cooldown (m)</label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                          <input
                            className="input mono"
                            type="number"
                            min={1}
                            max={10}
                            value={strat.maxDailyTrades}
                            onChange={(e) =>
                              updateOne(strat.id, { maxDailyTrades: Math.max(1, Number(e.target.value) || 2) })
                            }
                            title="Overridden by global daily trade limit"
                          />
                          <input
                            className="input mono"
                            type="number"
                            min={0}
                            max={180}
                            value={strat.cooldownMinutesAfterExit}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                cooldownMinutesAfterExit: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            title="Cooldown minutes after strategy exit"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Row 3: Confirmations & Independent Strategy Risk */}
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={strat.entryConditions.requireCandleConfirmation}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              entryConditions: { ...strat.entryConditions, requireCandleConfirmation: e.target.checked },
                            })
                          }
                        />
                        Candle Close Confirm
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={strat.confirmationConditions.requireVwapAlignment}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              confirmationConditions: {
                                ...strat.confirmationConditions,
                                requireVwapAlignment: e.target.checked,
                              },
                            })
                          }
                        />
                        VWAP Alignment
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={strat.confirmationConditions.requireVolumeConfirmation}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              confirmationConditions: {
                                ...strat.confirmationConditions,
                                requireVolumeConfirmation: e.target.checked,
                              },
                            })
                          }
                        />
                        Volume Confirm ({strat.confirmationConditions.minVolumeRatio}x)
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={strat.confirmationConditions.requireMomentumConfirmation}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              confirmationConditions: {
                                ...strat.confirmationConditions,
                                requireMomentumConfirmation: e.target.checked,
                              },
                            })
                          }
                        />
                        Momentum Confirm
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={strat.sessionRestriction.enabled}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              sessionRestriction: { ...strat.sessionRestriction, enabled: e.target.checked },
                            })
                          }
                        />
                        Enforce IST Window
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={strat.independentRisk.useCustomRisk}
                          onChange={(e) =>
                            updateOne(strat.id, {
                              independentRisk: { ...strat.independentRisk, useCustomRisk: e.target.checked },
                            })
                          }
                        />
                        Custom Strategy Risk Cap
                      </label>
                    </div>

                    {strat.independentRisk.useCustomRisk ? (
                      <div className="scanner-controls-grid">
                        <div className="control-field">
                          <label>Strategy Risk Cap (% &le; Global)</label>
                          <input
                            className="input mono"
                            type="number"
                            step="0.1"
                            min={0.1}
                            max={5}
                            value={strat.independentRisk.riskPctPerTrade}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                independentRisk: {
                                  ...strat.independentRisk,
                                  riskPctPerTrade: Math.max(0.1, Number(e.target.value) || 1),
                                },
                              })
                            }
                          />
                        </div>
                        <div className="control-field">
                          <label>Strategy Allocation Cap (% &le; Global)</label>
                          <input
                            className="input mono"
                            type="number"
                            min={5}
                            max={100}
                            value={strat.independentRisk.maxAllocationPct}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                independentRisk: {
                                  ...strat.independentRisk,
                                  maxAllocationPct: Math.max(5, Number(e.target.value) || 50),
                                },
                              })
                            }
                          />
                        </div>
                        <div className="control-field">
                          <label>Max Spread / Slippage (%)</label>
                          <input
                            className="input mono"
                            type="number"
                            step="0.05"
                            min={0.05}
                            max={2}
                            value={strat.independentRisk.maxSpreadSlippagePct}
                            onChange={(e) =>
                              updateOne(strat.id, {
                                independentRisk: {
                                  ...strat.independentRisk,
                                  maxSpreadSlippagePct: Math.max(0.05, Number(e.target.value) || 0.25),
                                },
                              })
                            }
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
