import React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { NSE_SECTORS } from '../../config/nseUniverse';
import { StockUniverseTier, Timeframe } from '../../types/market';
import { WatchlistRecord } from '../../types/preferences';

export interface ScannerControlValues {
  universe: 'ALL' | StockUniverseTier;
  sectorId: string;
  watchlistId: string;
  fnoOnly: boolean;
  minPrice: string;
  maxPrice: string;
  minVolume: string;
  minVolRatio: string;
  minPct: string;
  maxPct: string;
  search: string;
}

interface ScannerControlsPanelProps {
  values: ScannerControlValues;
  timeframe: Timeframe;
  watchlists: WatchlistRecord[];
  onChange: (patch: Partial<ScannerControlValues>) => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onReset: () => void;
}

export const ScannerControlsPanel: React.FC<ScannerControlsPanelProps> = ({
  values,
  timeframe,
  watchlists,
  onChange,
  onChangeTimeframe,
  onReset,
}) => {
  return (
    <div className="scanner-controls-grid">
      <div className="control-field">
        <label>Timeframe</label>
        <select
          className="select"
          value={timeframe}
          onChange={(e) => onChangeTimeframe(e.target.value as Timeframe)}
        >
          {APP_CONFIG.supportedTimeframes.map((tf) => (
            <option key={tf} value={tf}>
              {tf}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field">
        <label>Universe</label>
        <select
          className="select"
          value={values.universe}
          onChange={(e) => onChange({ universe: e.target.value as ScannerControlValues['universe'] })}
        >
          <option value="ALL">All (Spot Indices + Stocks)</option>
          <option value="SPOT_INDICES">Spot Indices (NIFTY, BANK NIFTY, SENSEX, FINNIFTY, MIDCAP)</option>
          <option value="NIFTY_50">NIFTY 50</option>
          <option value="NIFTY_100">NIFTY 100</option>
          <option value="NIFTY_200">NIFTY 200</option>
          <option value="NIFTY_500">NIFTY 500</option>
        </select>
      </div>

      <div className="control-field">
        <label>Sector</label>
        <select
          className="select"
          value={values.sectorId}
          onChange={(e) => onChange({ sectorId: e.target.value })}
        >
          <option value="ALL">All Sectors (12)</option>
          {NSE_SECTORS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field">
        <label>Watchlist Filter</label>
        <select
          className="select"
          value={values.watchlistId}
          onChange={(e) => onChange({ watchlistId: e.target.value })}
        >
          <option value="ALL">Any Stock (No Watchlist Filter)</option>
          {watchlists.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.symbols.length})
            </option>
          ))}
        </select>
      </div>

      <div className="control-field">
        <label>Price Range (₹ Min / Max)</label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input
            className="input mono"
            type="number"
            placeholder="Min ₹"
            value={values.minPrice}
            onChange={(e) => onChange({ minPrice: e.target.value })}
          />
          <input
            className="input mono"
            type="number"
            placeholder="Max ₹"
            value={values.maxPrice}
            onChange={(e) => onChange({ maxPrice: e.target.value })}
          />
        </div>
      </div>

      <div className="control-field">
        <label>% Change (Min / Max)</label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input
            className="input mono"
            type="number"
            step="0.1"
            placeholder="Min %"
            value={values.minPct}
            onChange={(e) => onChange({ minPct: e.target.value })}
          />
          <input
            className="input mono"
            type="number"
            step="0.1"
            placeholder="Max %"
            value={values.maxPct}
            onChange={(e) => onChange({ maxPct: e.target.value })}
          />
        </div>
      </div>

      <div className="control-field">
        <label>Min Volume / Vol Ratio (x)</label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input
            className="input mono"
            type="number"
            placeholder="Min Vol"
            value={values.minVolume}
            onChange={(e) => onChange({ minVolume: e.target.value })}
          />
          <input
            className="input mono"
            type="number"
            step="0.1"
            placeholder="e.g. 1.2x"
            value={values.minVolRatio}
            onChange={(e) => onChange({ minVolRatio: e.target.value })}
          />
        </div>
      </div>

      <div className="control-field">
        <label>Symbol Search &amp; Options</label>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div className="search-input-wrap" style={{ flex: 1, minWidth: 110 }}>
            <Search size={13} className="search-icon" />
            <input
              className="input search-input"
              type="search"
              placeholder="Search..."
              value={values.search}
              onChange={(e) => onChange({ search: e.target.value })}
            />
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={values.fnoOnly}
              onChange={(e) => onChange({ fnoOnly: e.target.checked })}
            />
            F&amp;O Only
          </label>
          <button type="button" className="btn-icon" onClick={onReset} title="Reset scanner controls" aria-label="Reset scanner controls">
            <RotateCcw size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
