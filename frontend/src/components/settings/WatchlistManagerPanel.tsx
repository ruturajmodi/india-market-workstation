import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { NSE_STOCKS } from '../../config/nseUniverse';
import { indexedDbService } from '../../services/storage';
import { WatchlistRecord } from '../../types/preferences';
import { Card } from '../common/Card';

export const WatchlistManagerPanel: React.FC = () => {
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [newName, setNewName] = useState('');
  const [symbolInputs, setSymbolInputs] = useState<Record<string, string>>({});
  const [wlNotice, setWlNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    await indexedDbService.initialize();
    const list = await indexedDbService.getWatchlists();
    setWatchlists(list);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    await indexedDbService.saveWatchlist({
      id: `wl-${Date.now()}`,
      name,
      symbols: [],
      updatedAt: new Date().toISOString(),
    });
    setNewName('');
    await load();
  };

  const handleAddSymbol = async (wl: WatchlistRecord) => {
    const sym = (symbolInputs[wl.id] || '').trim().toUpperCase();
    if (!sym) {
      setWlNotice('Enter a stock or index symbol first.');
      return;
    }
    if (wl.symbols.includes(sym)) {
      setWlNotice(`${sym} is already in "${wl.name}".`);
      return;
    }
    await indexedDbService.saveWatchlist({
      ...wl,
      symbols: [...wl.symbols, sym],
    });
    setSymbolInputs((prev) => ({ ...prev, [wl.id]: '' }));
    setWlNotice(`Added ${sym} to "${wl.name}".`);
    await load();
  };

  const handleRemoveSymbol = async (wl: WatchlistRecord, sym: string) => {
    await indexedDbService.saveWatchlist({
      ...wl,
      symbols: wl.symbols.filter((s) => s !== sym),
    });
    await load();
  };

  const handleDeleteWatchlist = async (id: string) => {
    await indexedDbService.deleteWatchlist(id);
    await load();
  };

  return (
    <Card
      title={`Watchlist Management (${watchlists.length})`}
      subtitle="Custom watchlists sync directly with Heatmap, Stock Scanner, F&O Picker, and Stock Analysis via IndexedDB."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <form noValidate onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', gap: 8, maxWidth: 420 }}>
          <input
            className="input"
            placeholder="New watchlist name (e.g. Swing Leaders)..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary">
            <Plus size={14} /> Create
          </button>
        </form>

        {wlNotice ? (
          <div className="disclaimer-strip" role="status" style={{ fontSize: 12 }}>
            <span>{wlNotice}</span>
          </div>
        ) : null}

        <datalist id="wl-all-symbols">
          <option value="NIFTY 50" />
          <option value="BANK NIFTY" />
          <option value="SENSEX" />
          {NSE_STOCKS.map((s) => (
            <option key={s.symbol} value={s.symbol} />
          ))}
        </datalist>

        <div className="grid-auto-2">
          {watchlists.map((wl) => (
            <div key={wl.id} className="commentary-item" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>{wl.name}</strong>
                  <span className="mono" style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-muted)' }}>
                    ({wl.symbols.length} symbols)
                  </span>
                </div>
                {watchlists.length > 1 ? (
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => void handleDeleteWatchlist(wl.id)}
                    aria-label={`Delete watchlist ${wl.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>

              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAddSymbol(wl);
                }}
                style={{ display: 'flex', gap: 6 }}
              >
                <input
                  className="input mono"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                  list="wl-all-symbols"
                  placeholder="Add symbol (e.g. RELIANCE)"
                  value={symbolInputs[wl.id] || ''}
                  onChange={(e) => setSymbolInputs((prev) => ({ ...prev, [wl.id]: e.target.value }))}
                />
                <button type="submit" className="btn btn-sm">
                  + Add
                </button>
              </form>

              <div className="drawing-chips-row">
                {wl.symbols.length === 0 ? (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>No symbols yet.</span>
                ) : (
                  wl.symbols.map((sym) => (
                    <span key={sym} className="drawing-chip mono">
                      {sym}
                      <button
                        type="button"
                        className="drawing-del-btn"
                        onClick={() => void handleRemoveSymbol(wl, sym)}
                        aria-label={`Remove ${sym}`}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
};
