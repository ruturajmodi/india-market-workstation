import React, { useState } from 'react';
import { Bookmark, Plus, Trash2 } from 'lucide-react';
import {
  CustomConditionMetric,
  CustomConditionOperator,
  CustomScannerCondition,
  SavedCustomScan,
} from '../../types/market';

const METRIC_LABELS: Record<CustomConditionMetric, string> = {
  lastPrice: 'Last Price (₹)',
  changePercent: '% Change',
  rsi14: 'RSI (14)',
  volumeRatio: 'Volume Ratio (x)',
  relativeStrength: 'Relative Strength vs NIFTY (%)',
  distVwapPct: 'Distance from VWAP (%)',
  atrPct: 'ATR Volatility (%)',
  ema8_13SpreadPct: 'EMA 8 − EMA 13 Spread (%)',
};

interface CustomConditionBuilderProps {
  conditions: CustomScannerCondition[];
  logic: 'AND' | 'OR';
  savedScans: SavedCustomScan[];
  onAddCondition: (cond: CustomScannerCondition) => void;
  onRemoveCondition: (id: string) => void;
  onChangeLogic: (logic: 'AND' | 'OR') => void;
  onSaveScanPreset: (name: string) => Promise<void>;
  onLoadScanPreset: (scan: SavedCustomScan) => void;
  onDeleteScanPreset: (id: string) => Promise<void>;
}

export const CustomConditionBuilder: React.FC<CustomConditionBuilderProps> = ({
  conditions,
  logic,
  savedScans,
  onAddCondition,
  onRemoveCondition,
  onChangeLogic,
  onSaveScanPreset,
  onLoadScanPreset,
  onDeleteScanPreset,
}) => {
  const [metric, setMetric] = useState<CustomConditionMetric>('rsi14');
  const [operator, setOperator] = useState<CustomConditionOperator>('>=');
  const [valueStr, setValueStr] = useState('55');
  const [presetName, setPresetName] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(valueStr);
    if (!Number.isFinite(num)) return;
    onAddCondition({
      id: `cond-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      metric,
      operator,
      value: num,
    });
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    await onSaveScanPreset(presetName.trim());
    setPresetName('');
  };

  return (
    <div className="custom-cond-box">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 12.5 }}>Custom Scanner Conditions</strong>
          <div className="tf-bar">
            <button
              type="button"
              className={`tf-btn ${logic === 'AND' ? 'active' : ''}`}
              onClick={() => onChangeLogic('AND')}
            >
              AND
            </button>
            <button
              type="button"
              className={`tf-btn ${logic === 'OR' ? 'active' : ''}`}
              onClick={() => onChangeLogic('OR')}
            >
              OR
            </button>
          </div>
        </div>

        <form noValidate onSubmit={(e) => void handleSavePreset(e)} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ width: 170, padding: '4px 8px', fontSize: 12 }}
            placeholder="Save current scan as..."
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <button type="submit" className="btn btn-sm">
            <Bookmark size={12} />
            Save Scan
          </button>
        </form>
      </div>

      <form noValidate onSubmit={handleAdd} className="custom-cond-form">
        <select
          className="select"
          value={metric}
          onChange={(e) => setMetric(e.target.value as CustomConditionMetric)}
          aria-label="Condition metric"
        >
          {(Object.keys(METRIC_LABELS) as CustomConditionMetric[]).map((m) => (
            <option key={m} value={m}>
              {METRIC_LABELS[m]}
            </option>
          ))}
        </select>

        <select
          className="select mono"
          value={operator}
          onChange={(e) => setOperator(e.target.value as CustomConditionOperator)}
          aria-label="Condition operator"
        >
          <option value=">">&gt;</option>
          <option value=">=">&gt;=</option>
          <option value="<">&lt;</option>
          <option value="<=">&lt;=</option>
        </select>

        <input
          className="input mono"
          type="number"
          step="any"
          value={valueStr}
          onChange={(e) => setValueStr(e.target.value)}
          required
          aria-label="Condition threshold value"
        />

        <button type="submit" className="btn btn-sm btn-primary">
          <Plus size={13} />
          Add Rule
        </button>
      </form>

      {conditions.length > 0 ? (
        <div className="drawing-chips-row">
          {conditions.map((c) => (
            <span key={c.id} className="drawing-chip mono">
              {METRIC_LABELS[c.metric]} {c.operator} {c.value}
              <button
                type="button"
                className="drawing-del-btn"
                onClick={() => onRemoveCondition(c.id)}
                aria-label="Remove custom condition"
              >
                <Trash2 size={11} />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {savedScans.length > 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4 }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Saved Scans:</span>
          {savedScans.map((scan) => (
            <span key={scan.id} className="saved-scan-pill">
              <button
                type="button"
                className="saved-scan-load"
                onClick={() => onLoadScanPreset(scan)}
              >
                {scan.name}
              </button>
              <button
                type="button"
                className="drawing-del-btn"
                onClick={() => void onDeleteScanPreset(scan.id)}
                aria-label={`Delete saved scan ${scan.name}`}
              >
                <Trash2 size={11} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};
