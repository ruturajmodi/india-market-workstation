import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { AVAILABLE_INDEX_PRESETS } from '../../config/appConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import { ExchangeCode, IndexCardConfig, MarketSessionInfo, NormalizedQuote } from '../../types/market';
import { Modal } from '../common/Modal';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface IndexCardsStripProps {
  cards: IndexCardConfig[];
  quotes: Record<string, NormalizedQuote | null>;
  activeSymbol: string;
  sessionInfo: MarketSessionInfo;
  loading: boolean;
  onSelectSymbol: (symbol: string) => void;
  onSaveCards: (cards: IndexCardConfig[]) => Promise<void>;
  onResetCards: () => Promise<void>;
}

const SparklineSvg: React.FC<{ values?: number[]; positive: boolean }> = ({ values, positive }) => {
  if (!values || values.length < 2) {
    return (
      <svg width="72" height="26" viewBox="0 0 72 26" aria-hidden="true">
        <line x1="2" y1="13" x2="70" y2="13" stroke="var(--border-strong)" strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 68 + 2;
      const y = 24 - ((v - min) / range) * 20;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const stroke = positive ? 'var(--market-up)' : 'var(--market-down)';
  return (
    <svg width="72" height="26" viewBox="0 0 72 26" aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" points={pts} />
    </svg>
  );
};

export const IndexCardsStrip: React.FC<IndexCardsStripProps> = ({
  cards,
  quotes,
  activeSymbol,
  sessionInfo,
  loading,
  onSelectSymbol,
  onSaveCards,
  onResetCards,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [draftCards, setDraftCards] = useState<IndexCardConfig[]>([]);
  const [newSymbol, setNewSymbol] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newExchange, setNewExchange] = useState<ExchangeCode>('NSE');
  const [editingId, setEditingId] = useState<string | null>(null);

  const openManageModal = () => {
    setDraftCards(cards.map((c) => ({ ...c })));
    setEditingId(null);
    setNewSymbol('');
    setNewLabel('');
    setManageOpen(true);
  };

  const scrollStrip = (dir: -1 | 1) => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftCards.length) return;
    const copy = [...draftCards];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setDraftCards(copy.map((c, idx) => ({ ...c, order: idx })));
  };

  const handleRemove = (id: string) => {
    setDraftCards((prev) => prev.filter((c) => c.id !== id).map((c, idx) => ({ ...c, order: idx })));
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = newSymbol.trim().toUpperCase();
    if (!sym) return;
    const label = newLabel.trim() || sym;
    if (editingId) {
      setDraftCards((prev) =>
        prev.map((c) => (c.id === editingId ? { ...c, symbol: sym, label, exchange: newExchange } : c))
      );
      setEditingId(null);
    } else {
      setDraftCards((prev) => [
        ...prev,
        {
          id: `idx-custom-${Date.now()}`,
          symbol: sym,
          label,
          exchange: newExchange,
          order: prev.length,
        },
      ]);
    }
    setNewSymbol('');
    setNewLabel('');
  };

  const handleAddPreset = (preset: { symbol: string; label: string; exchange: ExchangeCode }) => {
    if (draftCards.some((c) => c.symbol === preset.symbol)) return;
    setDraftCards((prev) => [
      ...prev,
      {
        id: `idx-preset-${preset.symbol.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
        symbol: preset.symbol,
        label: preset.label,
        exchange: preset.exchange,
        order: prev.length,
      },
    ]);
  };

  const handleStartEdit = (card: IndexCardConfig) => {
    setEditingId(card.id);
    setNewSymbol(card.symbol);
    setNewLabel(card.label);
    setNewExchange(card.exchange);
  };

  const handleSave = async () => {
    await onSaveCards(draftCards);
    setManageOpen(false);
  };

  return (
    <section className="index-strip-wrapper" aria-label="Indian Market Indices">
      <div className="index-strip-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Indices Watchbar</strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Click any index to load its chart
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="btn-icon hide-mobile" onClick={() => scrollStrip(-1)} aria-label="Scroll indices left">
            <ChevronLeft size={15} />
          </button>
          <button type="button" className="btn-icon hide-mobile" onClick={() => scrollStrip(1)} aria-label="Scroll indices right">
            <ChevronRight size={15} />
          </button>
          <button type="button" className="btn btn-sm" onClick={openManageModal}>
            <SlidersHorizontal size={13} />
            Customize Cards
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="index-cards-scroll">
        {cards.map((card) => {
          const q = quotes[card.symbol];
          const isSelected = activeSymbol === card.symbol;
          const isUp = q ? q.change >= 0 : true;
          const isVix = card.symbol === 'INDIA VIX';
          // For India VIX, rising volatility is caution/red while falling is calm/green, still show standard numeric sign
          const moveClass = !q ? '' : isUp ? (isVix ? 'text-down' : 'text-up') : isVix ? 'text-up' : 'text-down';

          return (
            <button
              key={card.id}
              type="button"
              className={`index-card ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectSymbol(card.symbol)}
            >
              <div className="index-card-top">
                <div style={{ minWidth: 0, textAlign: 'left' }}>
                  <div className="index-card-name">{card.label}</div>
                  <div className="index-card-meta">
                    <span>{card.exchange}</span>
                    <span>·</span>
                    <span>{sessionInfo.isTradingOpen ? 'OPEN' : sessionInfo.session}</span>
                  </div>
                </div>
                <StatusBadge
                  label={q ? q.freshness : loading ? '...' : 'N/A'}
                  tone={q ? freshnessToTone(q.freshness) : 'neutral'}
                />
              </div>

              <div className="index-card-mid">
                <div style={{ textAlign: 'left' }}>
                  <div className="index-card-price mono">
                    {q ? q.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
                  </div>
                  <div className={`index-card-change mono ${moveClass}`}>
                    {q ? (
                      <>
                        {q.change >= 0 ? '+' : ''}
                        {q.change.toFixed(2)} ({q.changePercent >= 0 ? '+' : ''}
                        {q.changePercent.toFixed(2)}%)
                      </>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>Data unavailable</span>
                    )}
                  </div>
                </div>
                <SparklineSvg values={q?.sparkline} positive={isUp} />
              </div>

              <div className="index-card-foot mono">
                {q ? formatIstTimestamp(q.timestamp).split(' ')[1] + ' IST' : 'Awaiting feed'}
              </div>
            </button>
          );
        })}
      </div>

      <Modal isOpen={manageOpen} title="Customize Index Cards" onClose={() => setManageOpen(false)} size="md">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={handleAddCard} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px auto', gap: 8 }}>
            <input
              className="input"
              placeholder="Symbol (e.g. NIFTY IT)"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value)}
              required
            />
            <input
              className="input"
              placeholder="Display Label"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
            <select
              className="select"
              value={newExchange}
              onChange={(e) => setNewExchange(e.target.value as ExchangeCode)}
            >
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
              <option value="GLOBAL">GLOBAL</option>
              <option value="MCX">MCX</option>
            </select>
            <button type="submit" className="btn btn-primary">
              <Plus size={14} />
              {editingId ? 'Save' : 'Add'}
            </button>
          </form>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
              Quick Add Presets
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {AVAILABLE_INDEX_PRESETS.filter((p) => !draftCards.some((c) => c.symbol === p.symbol)).map((preset) => (
                <button
                  key={preset.symbol}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleAddPreset(preset)}
                >
                  + {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, overflow: 'hidden' }}>
            {draftCards.map((card, idx) => (
              <div
                key={card.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '8px 10px',
                  borderBottom: idx === draftCards.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                  background: editingId === card.id ? 'var(--accent-primary-soft)' : 'transparent',
                }}
              >
                <div>
                  <strong style={{ fontSize: 13 }}>{card.label}</strong>
                  <span className="mono" style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                    {card.symbol} · {card.exchange}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label={`Move ${card.label} up`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={idx === draftCards.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label={`Move ${card.label} down`}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => handleStartEdit(card)}
                    aria-label={`Edit ${card.label}`}
                  >
                    <Edit2 size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => handleRemove(card.id)}
                    aria-label={`Remove ${card.label}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void onResetCards();
                setManageOpen(false);
              }}
            >
              <RotateCcw size={14} />
              Reset Defaults
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setManageOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleSave()}>
                Save Layout
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </section>
  );
};
