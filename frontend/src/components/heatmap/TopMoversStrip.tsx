import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { DEFAULT_TOP_MOVER_PANELS } from '../../config/appConfig';
import { StockHeatmapItem, TopMoverPanelConfig, TopMoverPanelId } from '../../types/market';
import { formatCrores, formatIndianVolume, rankTopMovers } from '../../utils/heatmapAnalytics';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface TopMoversStripProps {
  stocks: StockHeatmapItem[];
  panels: TopMoverPanelConfig[];
  onSavePanels: (next: TopMoverPanelConfig[]) => void;
  onSelectStock: (symbol: string) => void;
}

function renderPanelMetric(stock: StockHeatmapItem, panelId: TopMoverPanelId): React.ReactNode {
  switch (panelId) {
    case 'gainers':
    case 'losers':
      return (
        <span className={`mono ${stock.changePercent >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {stock.changePercent >= 0 ? '+' : ''}
          {stock.changePercent.toFixed(2)}%
        </span>
      );
    case 'volume':
      return <span className="mono" style={{ fontWeight: 600 }}>{formatIndianVolume(stock.volume)}</span>;
    case 'value':
      return <span className="mono" style={{ fontWeight: 600 }}>{formatCrores(stock.tradedValueCr)}</span>;
    case 'unusual_volume':
      return (
        <StatusBadge
          label={`${stock.volumeRatio.toFixed(2)}x`}
          tone={stock.volumeRatio >= 1.5 ? 'warning' : 'info'}
        />
      );
    case 'rs_top':
    case 'rs_weak':
      return (
        <span className={`mono ${stock.relativeStrength >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {stock.relativeStrength >= 0 ? '+' : ''}
          {stock.relativeStrength.toFixed(2)}%
        </span>
      );
  }
}

export const TopMoversStrip: React.FC<TopMoversStripProps> = ({
  stocks,
  panels,
  onSavePanels,
  onSelectStock,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [draft, setDraft] = useState<TopMoverPanelConfig[]>([]);

  const enabledPanels = useMemo(
    () => [...panels].filter((p) => p.enabled).sort((a, b) => a.order - b.order),
    [panels]
  );

  const openConfig = () => {
    setDraft([...panels].sort((a, b) => a.order - b.order).map((p) => ({ ...p })));
    setConfigOpen(true);
  };

  const scrollByDir = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * 310, behavior: 'smooth' });
  };

  const moveDraft = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= draft.length) return;
    const copy = [...draft];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setDraft(copy.map((p, i) => ({ ...p, order: i })));
  };

  const toggleDraft = (id: TopMoverPanelId) => {
    setDraft((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)));
  };

  const changeLimit = (id: TopMoverPanelId, limit: number) => {
    setDraft((prev) => prev.map((p) => (p.id === id ? { ...p, limit } : p)));
  };

  const handleSave = () => {
    onSavePanels(draft.map((p, i) => ({ ...p, order: i })));
    setConfigOpen(false);
  };

  const handleReset = () => {
    onSavePanels(DEFAULT_TOP_MOVER_PANELS.map((p) => ({ ...p })));
    setConfigOpen(false);
  };

  if (stocks.length === 0) return null;

  return (
    <section className="index-strip-wrapper" aria-label="Top Market Movers">
      <div className="index-strip-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Top Movers Discovery</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {enabledPanels.length} active panels · Click any stock to analyze
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn-icon hide-mobile"
            onClick={() => scrollByDir(-1)}
            aria-label="Scroll movers left"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="btn-icon hide-mobile"
            onClick={() => scrollByDir(1)}
            aria-label="Scroll movers right"
          >
            <ChevronRight size={15} />
          </button>
          <button type="button" className="btn btn-sm" onClick={openConfig}>
            <SlidersHorizontal size={13} />
            Configure Panels
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="movers-scroll">
        {enabledPanels.map((panel) => {
          const items = rankTopMovers(stocks, panel.id, panel.limit);
          return (
            <div key={panel.id} className="mover-panel-card">
              <div className="mover-panel-head">
                <strong style={{ fontSize: 12.5 }}>{panel.label}</strong>
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                  Top {panel.limit}
                </span>
              </div>
              <div className="mover-panel-list">
                {items.map((stock) => (
                  <button
                    key={stock.symbol}
                    type="button"
                    className="mover-row-btn"
                    onClick={() => onSelectStock(stock.symbol)}
                  >
                    <div style={{ textAlign: 'left', minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{stock.symbol}</div>
                      <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        ₹{stock.lastPrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })} ·{' '}
                        <span className={stock.changePercent >= 0 ? 'text-up' : 'text-down'}>
                          {stock.changePercent >= 0 ? '+' : ''}
                          {stock.changePercent.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    {renderPanelMetric(stock, panel.id)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <Modal isOpen={configOpen} title="Configure Top Movers Panels" onClose={() => setConfigOpen(false)} size="md">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
            Enable, disable, reorder, or adjust the number of displayed stocks for each discovery panel. Saved automatically in your workstation preferences.
          </p>

          <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, overflow: 'hidden' }}>
            {draft.map((panel, idx) => (
              <div
                key={panel.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 10px',
                  borderBottom: idx === draft.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
                  <input
                    type="checkbox"
                    checked={panel.enabled}
                    onChange={() => toggleDraft(panel.id)}
                  />
                  <span style={{ fontWeight: 500, fontSize: 13 }}>{panel.label}</span>
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    className="select"
                    style={{ width: 82, padding: '4px 6px', fontSize: 12 }}
                    value={panel.limit}
                    onChange={(e) => changeLimit(panel.id, Number(e.target.value))}
                    aria-label={`${panel.label} row count`}
                  >
                    <option value={5}>Top 5</option>
                    <option value={8}>Top 8</option>
                    <option value={10}>Top 10</option>
                  </select>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={idx === 0}
                    onClick={() => moveDraft(idx, -1)}
                    aria-label={`Move ${panel.label} up`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={idx === draft.length - 1}
                    onClick={() => moveDraft(idx, 1)}
                    aria-label={`Move ${panel.label} down`}
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={handleReset}>
              <RotateCcw size={14} />
              Reset Defaults
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setConfigOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSave}>
                Save Panels
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </section>
  );
};
