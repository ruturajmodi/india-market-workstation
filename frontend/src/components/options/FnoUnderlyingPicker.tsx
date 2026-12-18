import React, { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { FnoUnderlyingSpec, resolveFnoUnderlying } from '../../config/fnoInstruments';
import { WatchlistRecord } from '../../types/preferences';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

type PickerTab = 'ALL' | 'INDEX' | 'STOCK' | 'WATCHLIST';

interface FnoUnderlyingPickerProps {
  selectedSymbol: string;
  underlyings: FnoUnderlyingSpec[];
  directorySource: string;
  watchlists: WatchlistRecord[];
  onSelect: (symbol: string) => void;
}

export const FnoUnderlyingPicker: React.FC<FnoUnderlyingPickerProps> = ({
  selectedSymbol,
  underlyings,
  directorySource,
  watchlists,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PickerTab>('ALL');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [query, setQuery] = useState('');

  const activeSpec = useMemo(
    () => resolveFnoUnderlying(selectedSymbol, underlyings),
    [selectedSymbol, underlyings]
  );

  const sectors = useMemo(() => {
    const s = new Set<string>();
    for (const u of underlyings) {
      if (u.sector) s.add(u.sector);
    }
    return Array.from(s).sort();
  }, [underlyings]);

  const watchlistSymbols = useMemo(() => {
    const set = new Set<string>();
    for (const wl of watchlists) {
      for (const sym of wl.symbols) set.add(sym.toUpperCase().trim());
    }
    return set;
  }, [watchlists]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return underlyings.filter((u) => {
      if (tab === 'INDEX' && u.kind !== 'INDEX') return false;
      if (tab === 'STOCK' && u.kind !== 'STOCK') return false;
      if (tab === 'WATCHLIST' && !watchlistSymbols.has(u.symbol.toUpperCase())) return false;
      if (sectorFilter !== 'ALL' && u.sector !== sectorFilter) return false;
      if (q) {
        return (
          u.symbol.toUpperCase().includes(q) ||
          u.displayName.toUpperCase().includes(q) ||
          u.sector.toUpperCase().includes(q)
        );
      }
      return true;
    });
  }, [underlyings, tab, sectorFilter, query, watchlistSymbols]);

  const trimmedQuery = query.trim().toUpperCase();
  const exactMatchExists = useMemo(
    () => Boolean(trimmedQuery) && underlyings.some((u) => u.symbol === trimmedQuery),
    [trimmedQuery, underlyings]
  );

  const handleChoose = (sym: string) => {
    onSelect(sym);
    setOpen(false);
    setQuery('');
  };

  return (
    <>
      <button
        type="button"
        className="fno-picker-trigger"
        onClick={() => setOpen(true)}
        title="Browse or search all NSE/BSE F&O indices and stocks"
      >
        <div style={{ textAlign: 'left', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <strong style={{ fontSize: 13.5 }}>{activeSpec.symbol}</strong>
            <span className="mini-tag mono">Lot {activeSpec.lotSize}</span>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {activeSpec.displayName} · {underlyings.length} F&amp;O symbols
          </div>
        </div>
        <ChevronDown size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      </button>

      <Modal
        isOpen={open}
        title={`Select F&O Underlying (${underlyings.length} Available)`}
        onClose={() => setOpen(false)}
        size="lg"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="filter-pill-row">
              {([
                { id: 'ALL', label: `All F&O (${underlyings.length})` },
                { id: 'INDEX', label: `Indices (${underlyings.filter((u) => u.kind === 'INDEX').length})` },
                { id: 'STOCK', label: `F&O Stocks (${underlyings.filter((u) => u.kind === 'STOCK').length})` },
                { id: 'WATCHLIST', label: 'My Watchlists' },
              ] as Array<{ id: PickerTab; label: string }>).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`filter-pill ${tab === t.id ? 'active' : ''}`}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <StatusBadge label={directorySource} tone="neutral" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 165px', gap: 8 }}>
            <div className="search-input-wrap" style={{ width: '100%' }}>
              <Search size={14} className="search-icon" />
              <input
                className="input search-input"
                type="search"
                autoFocus
                placeholder="Search any NSE F&O stock (e.g. RELIANCE, HAL, TRENT, DLF, ZOMATO)..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <select
              className="select"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              aria-label="Filter F&O stocks by sector"
            >
              <option value="ALL">All Sectors</option>
              {sectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          {/* Allow loading ANY newly listed or arbitrary NSE F&O ticker directly */}
          {trimmedQuery.length >= 2 && !exactMatchExists ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 6,
                background: 'var(--status-info-bg)',
                border: '1px solid var(--status-info-border)',
                fontSize: 12,
              }}
            >
              <span>
                Query custom NSE F&amp;O symbol <strong>{trimmedQuery}</strong> directly via Worker / API?
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => handleChoose(trimmedQuery)}
              >
                Load {trimmedQuery}
              </button>
            </div>
          ) : null}

          <div className="fno-picker-grid">
            {filtered.map((item) => {
              const isSelected = item.symbol === selectedSymbol;
              return (
                <button
                  key={item.symbol}
                  type="button"
                  className={`fno-picker-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleChoose(item.symbol)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <strong style={{ fontSize: 12.5 }}>{item.symbol}</strong>
                    <span className="mini-tag mono">
                      {item.kind === 'INDEX' ? item.exchange : item.sector}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      textAlign: 'left',
                    }}
                  >
                    {item.displayName}
                  </div>
                  <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Lot: {item.lotSize}</span>
                    <span>Step: {item.strikeStep}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 18, fontSize: 12.5, color: 'var(--text-muted)' }}>
              No matching F&amp;O underlyings in current filter. Type any NSE F&amp;O symbol above to query it directly.
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
};
