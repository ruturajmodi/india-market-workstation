import React from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { NSE_STOCKS } from '../../config/nseUniverse';
import { STRATEGY_LIBRARY } from '../../config/strategyLibrary';
import {
  BacktestConfig,
  BacktestCostMode,
  IntrabarResolutionPolicy,
} from '../../types/backtesting';
import { Timeframe } from '../../types/market';
import { StrategyId } from '../../types/signals';
import { DEFAULT_BACKTEST_CONFIG } from '../../utils/backtestEngine';
import { Card } from '../common/Card';

interface BacktestConfigPanelProps {
  config: BacktestConfig;
  running: boolean;
  onChange: (next: BacktestConfig) => void;
  onRun: () => void;
}

const INDEX_SYMBOLS = ['NIFTY 50', 'BANK NIFTY', 'SENSEX', 'FINNIFTY', 'MIDCAP NIFTY'];

export const BacktestConfigPanel: React.FC<BacktestConfigPanelProps> = ({
  config,
  running,
  onChange,
  onRun,
}) => {
  const patch = (p: Partial<BacktestConfig>) => onChange({ ...config, ...p });

  return (
    <Card
      title="Backtest Configuration — Realistic Non-Repainting Engine"
      subtitle="Evaluates strictly on bar i close, enters on bar i+1 open + slippage, and resolves simultaneous SL/TP touches conservatively."
      headerRight={
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onChange({ ...DEFAULT_BACKTEST_CONFIG })}
          >
            <RotateCcw size={13} />
            Defaults
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={onRun}
            disabled={running}
          >
            <Play size={13} />
            {running ? 'Running...' : 'Run Backtest'}
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Row 1: Core Selection */}
        <div className="scanner-controls-grid">
          <div className="control-field">
            <label>Strategy (11 Library)</label>
            <select
              className="select"
              value={config.strategyId}
              onChange={(e) => patch({ strategyId: e.target.value as StrategyId | 'ALL_STRATEGIES' })}
            >
              <option value="ALL_STRATEGIES">All 11 Strategies (Combined Matrix)</option>
              {STRATEGY_LIBRARY.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="control-field">
            <label>Stock / Index</label>
            <select
              className="select"
              value={config.symbol}
              onChange={(e) => patch({ symbol: e.target.value })}
            >
              <optgroup label="Indices">
                {INDEX_SYMBOLS.map((sym) => (
                  <option key={sym} value={sym}>
                    {sym}
                  </option>
                ))}
              </optgroup>
              <optgroup label="NSE Equities">
                {NSE_STOCKS.map((s) => (
                  <option key={s.symbol} value={s.symbol}>
                    {s.symbol} — {s.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="control-field">
            <label>Timeframe</label>
            <select
              className="select"
              value={config.timeframe}
              onChange={(e) => patch({ timeframe: e.target.value as Timeframe })}
            >
              {APP_CONFIG.supportedTimeframes.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>

          <div className="control-field">
            <label>Date Range (Start → End)</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <input
                className="input mono"
                type="date"
                value={config.startDate}
                onChange={(e) => patch({ startDate: e.target.value })}
              />
              <input
                className="input mono"
                type="date"
                value={config.endDate}
                onChange={(e) => patch({ endDate: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* Row 2: Entry Conditions, Stop-Loss & Targets */}
        <div className="scanner-controls-grid">
          <div className="control-field">
            <label>Direction &amp; Entry Filters</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <select
                className="select"
                value={config.directionFilter}
                onChange={(e) =>
                  patch({ directionFilter: e.target.value as BacktestConfig['directionFilter'] })
                }
              >
                <option value="BOTH">Both Long &amp; Short</option>
                <option value="BULLISH">Long Only</option>
                <option value="BEARISH">Short Only</option>
              </select>
              <div style={{ display: 'flex', gap: 10, fontSize: 11.5, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={config.requireVwapAlignment}
                    onChange={(e) => patch({ requireVwapAlignment: e.target.checked })}
                  />
                  VWAP Filter
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={config.requireVolumeConfirmation}
                    onChange={(e) => patch({ requireVolumeConfirmation: e.target.checked })}
                  />
                  Vol &ge; {config.minVolumeRatio}x
                </label>
              </div>
            </div>
          </div>

          <div className="control-field">
            <label>Stop-Loss (ATR Mult / Max Cap)</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <input
                className="input mono"
                type="number"
                step="0.1"
                min={0.5}
                max={4}
                value={config.slAtrMult}
                onChange={(e) => patch({ slAtrMult: Number(e.target.value) || 1.25 })}
                title="Default SL ATR multiplier"
              />
              <input
                className="input mono"
                type="number"
                step="0.1"
                min={1}
                max={5}
                value={config.maxSlAtrMult}
                onChange={(e) => patch({ maxSlAtrMult: Number(e.target.value) || 2.5 })}
                title="Maximum SL ATR cap"
              />
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer', marginTop: 3 }}>
              <input
                type="checkbox"
                checked={config.trailSlAfterT1}
                onChange={(e) => patch({ trailSlAfterT1: e.target.checked })}
              />
              Trail SL to Cost after TP1
            </label>
          </div>

          <div className="control-field">
            <label>Targets R-Multiples (T1 / T2 / T3)</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
              <input
                className="input mono"
                type="number"
                step="0.1"
                min={0.5}
                value={config.tp1R}
                onChange={(e) => patch({ tp1R: Number(e.target.value) || 1.5 })}
              />
              <input
                className="input mono"
                type="number"
                step="0.1"
                min={1.0}
                value={config.tp2R}
                onChange={(e) => patch({ tp2R: Number(e.target.value) || 2.5 })}
              />
              <input
                className="input mono"
                type="number"
                step="0.1"
                min={1.5}
                value={config.tp3R}
                onChange={(e) => patch({ tp3R: Number(e.target.value) || 3.5 })}
              />
            </div>
            <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              Splits: {config.tp1BookPct}% / {config.tp2BookPct}% / {config.tp3BookPct}%
            </span>
          </div>

          <div className="control-field">
            <label>Capital (₹) &amp; Risk / Trade (₹)</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <input
                className="input mono"
                type="number"
                min={10000}
                step={10000}
                value={config.initialCapital}
                onChange={(e) => patch({ initialCapital: Math.max(10000, Number(e.target.value) || 500000) })}
              />
              <input
                className="input mono"
                type="number"
                min={100}
                step={250}
                value={config.riskPerTradeRs}
                onChange={(e) => patch({ riskPerTradeRs: Math.max(100, Number(e.target.value) || 2000) })}
              />
            </div>
          </div>
        </div>

        {/* Row 3: Costs, Slippage & Simultaneous SL/TP Policy */}
        <div className="scanner-controls-grid">
          <div className="control-field">
            <label>Trading Costs Model</label>
            <select
              className="select"
              value={config.costMode}
              onChange={(e) => patch({ costMode: e.target.value as BacktestCostMode })}
            >
              <option value="NSE_INTRADAY">NSE Intraday Statutory (MIS)</option>
              <option value="NSE_DELIVERY">NSE Delivery Statutory (CNC)</option>
              <option value="CUSTOM_BPS">Custom Turnover Bps</option>
            </select>
          </div>

          <div className="control-field">
            <label>Slippage (bps) &amp; Max Hold Bars</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <input
                className="input mono"
                type="number"
                min={0}
                max={50}
                value={config.slippageBps}
                onChange={(e) => patch({ slippageBps: Math.max(0, Number(e.target.value) || 0) })}
                title="Adverse slippage per fill in basis points"
              />
              <input
                className="input mono"
                type="number"
                min={5}
                max={500}
                value={config.maxHoldingBars}
                onChange={(e) => patch({ maxHoldingBars: Math.max(5, Number(e.target.value) || 48) })}
                title="Time exit if neither SL nor TP3 is hit"
              />
            </div>
          </div>

          <div className="control-field" style={{ gridColumn: 'span 2' }}>
            <label>Simultaneous SL &amp; TP Touch Resolution Policy</label>
            <select
              className="select"
              value={config.intrabarPolicy}
              onChange={(e) =>
                patch({ intrabarPolicy: e.target.value as IntrabarResolutionPolicy })
              }
            >
              <option value="CONSERVATIVE_SL_FIRST">
                Conservative SL-First (Recommended — Never assumes favourable intrabar ordering)
              </option>
              <option value="OPEN_PROXIMITY_HEURISTIC">
                Open-Proximity Heuristic (Resolves ambiguous bar by distance from bar Open)
              </option>
            </select>
          </div>
        </div>
      </div>
    </Card>
  );
};
