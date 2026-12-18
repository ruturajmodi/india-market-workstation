import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  FlaskConical,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { NSE_SECTOR_MAP, NSE_STOCKS, NSE_STOCK_MAP } from '../config/nseUniverse';
import { formatIstTimestamp } from '../config/marketHours';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import {
  CandlesResponse,
  IndicatorId,
  NormalizedQuote,
  StockPlaybookSection,
  Timeframe,
} from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences, WatchlistRecord } from '../types/preferences';
import { buildDemoBatchQuotes, buildDemoCandles } from '../utils/demoMarketData';
import { formatCrores, formatIndianVolume } from '../utils/heatmapAnalytics';
import {
  buildStockPlaybooks,
  computeSupportResistanceLevels,
  computeTechnicalSnapshot,
  evaluateQuickSignals,
} from '../utils/stockAnalysisEngine';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';
import { MarketChartPanel } from '../components/dashboard/MarketChartPanel';

interface StockAnalysisPageProps {
  symbol: string;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  isOnline: boolean;
  onNavigate: (route: NavRouteId) => void;
}

export const StockAnalysisPage: React.FC<StockAnalysisPageProps> = ({
  symbol,
  preferences,
  onUpdatePreferences,
  isOnline,
  onNavigate,
}) => {
  const [quote, setQuote] = useState<NormalizedQuote | null>(null);
  const [candlesData, setCandlesData] = useState<CandlesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeHorizon, setActiveHorizon] = useState<StockPlaybookSection['horizon']>('INTRADAY');

  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [wlModalOpen, setWlModalOpen] = useState(false);
  const [newWlName, setNewWlName] = useState('');
  const [wlFeedback, setWlFeedback] = useState<string | null>(null);

  const stockMeta = NSE_STOCK_MAP[symbol];
  const sectorMeta = stockMeta ? NSE_SECTOR_MAP[stockMeta.sectorId] : null;
  const allStockSymbols = useMemo(() => NSE_STOCKS.map((s) => s.symbol), []);

  const loadWatchlists = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const lists = await indexedDbService.getWatchlists();
      setWatchlists(lists);
    } catch {
      setWatchlists([]);
    }
  }, []);

  const loadSymbolData = useCallback(
    async (bypassCache = false) => {
      if (preferences.demoModeEnabled) {
        const demoQuotes = buildDemoBatchQuotes([symbol]);
        setQuote(demoQuotes[symbol] || null);
        setCandlesData(buildDemoCandles(symbol, preferences.defaultTimeframe));
        setError(null);
        setLoading(false);
        return;
      }

      if (!isOnline) {
        setQuote(null);
        setCandlesData(null);
        setError('Offline mode active: live/delayed stock data is unavailable while disconnected.');
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const [q, c] = await Promise.all([
          marketDataManager.getQuote(symbol),
          marketDataManager.getHistoricalCandles(symbol, preferences.defaultTimeframe, bypassCache),
        ]);
        setQuote(q);
        setCandlesData(c);
      } catch (err) {
        setQuote(null);
        setCandlesData(null);
        setError(err instanceof Error ? err.message : 'Unable to fetch stock data.');
      } finally {
        setLoading(false);
      }
    },
    [symbol, preferences.defaultTimeframe, preferences.demoModeEnabled, isOnline]
  );

  useEffect(() => {
    void loadWatchlists();
  }, [loadWatchlists]);

  useEffect(() => {
    void loadSymbolData(false);
  }, [loadSymbolData, preferences.activeProvider, preferences.apiBaseUrlOverride]);

  const candles = candlesData?.candles || [];
  const techSnapshot = useMemo(() => computeTechnicalSnapshot(candles), [candles]);
  const srLevels = useMemo(() => computeSupportResistanceLevels(candles), [candles]);
  const quickSignals = useMemo(() => evaluateQuickSignals(candles, techSnapshot), [candles, techSnapshot]);
  const playbooks = useMemo(() => buildStockPlaybooks(candles, techSnapshot), [candles, techSnapshot]);

  const activePlaybook = playbooks.find((p) => p.horizon === activeHorizon) || playbooks[0];

  const isInAnyWatchlist = useMemo(
    () => watchlists.some((w) => w.symbols.includes(symbol)),
    [watchlists, symbol]
  );

  const handleToggleInWatchlist = async (wl: WatchlistRecord) => {
    const exists = wl.symbols.includes(symbol);
    const nextSymbols = exists ? wl.symbols.filter((s) => s !== symbol) : [...wl.symbols, symbol];
    await indexedDbService.saveWatchlist({ ...wl, symbols: nextSymbols });
    await loadWatchlists();
    setWlFeedback(exists ? `Removed ${symbol} from "${wl.name}".` : `Added ${symbol} to "${wl.name}".`);
  };

  const handleCreateWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newWlName.trim();
    if (!name) return;
    await indexedDbService.saveWatchlist({
      id: `wl-${Date.now()}`,
      name,
      symbols: [symbol],
      updatedAt: new Date().toISOString(),
    });
    setNewWlName('');
    await loadWatchlists();
    setWlFeedback(`Created watchlist "${name}" with ${symbol}.`);
  };

  const handleToggleIndicator = (id: IndicatorId) => {
    const exists = preferences.enabledIndicators.includes(id);
    const next = exists
      ? preferences.enabledIndicators.filter((i) => i !== id)
      : [...preferences.enabledIndicators, id];
    onUpdatePreferences({ enabledIndicators: next });
  };

  const freshness = quote?.freshness || candlesData?.freshness || 'UNAVAILABLE';
  const tradedValueCr = quote ? Number(((quote.lastPrice * quote.volume) / 1e7).toFixed(2)) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Action Bar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate('heatmap')}>
            <ArrowLeft size={13} />
            Back to Heatmap
          </button>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 165, padding: '5px 8px', fontWeight: 600 }}
            value={symbol}
            onChange={(e) => onUpdatePreferences({ selectedAnalysisSymbol: e.target.value })}
            aria-label="Select stock for analysis"
          >
            {Array.from(new Set([symbol, ...allStockSymbols])).map((s) => (
              <option key={s} value={s}>
                {s} {NSE_STOCK_MAP[s] ? `— ${NSE_STOCK_MAP[s].name}` : ''}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${isInAnyWatchlist ? 'btn-primary' : ''}`}
            onClick={() => {
              setWlFeedback(null);
              setWlModalOpen(true);
            }}
          >
            {isInAnyWatchlist ? <BookmarkCheck size={13} /> : <BookmarkPlus size={13} />}
            {isInAnyWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
            onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
          >
            <FlaskConical size={13} />
            {preferences.demoModeEnabled ? 'Exit DEMO' : 'DEMO Preview'}
          </button>

          <button type="button" className="btn btn-sm" onClick={() => void loadSymbolData(true)} disabled={loading}>
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </div>

      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO DATA ACTIVE:</strong> Price, candles, support/resistance, signals, and playbooks for {symbol} are calculated from synthetic DEMO bars.
          </span>
        </div>
      ) : null}

      {/* Stock Price & Metadata Header Card */}
      <Card>
        <div className="stock-header-bar">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 20, letterSpacing: '-0.02em' }}>{symbol}</h2>
              <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />
              {stockMeta?.isFno ? <StatusBadge label="NSE F&O" tone="info" /> : null}
              {sectorMeta ? <StatusBadge label={sectorMeta.name} tone="neutral" /> : null}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              {stockMeta?.name || symbol}
              {stockMeta?.marketCapCr ? ` · Est. Market Cap: ₹${stockMeta.marketCapCr.toLocaleString('en-IN')} Cr` : ''}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
              {quote ? `₹${quote.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
            </div>
            <div
              className={`mono ${quote ? (quote.change >= 0 ? 'text-up' : 'text-down') : ''}`}
              style={{ fontSize: 13, fontWeight: 600 }}
            >
              {quote ? (
                <>
                  {quote.change >= 0 ? '+' : ''}
                  {quote.change.toFixed(2)} ({quote.changePercent >= 0 ? '+' : ''}
                  {quote.changePercent.toFixed(2)}%)
                </>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>Quote unavailable</span>
              )}
            </div>
            {quote ? (
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                O {quote.open.toFixed(2)} · H {quote.high.toFixed(2)} · L {quote.low.toFixed(2)} · Vol{' '}
                {formatIndianVolume(quote.volume)} {tradedValueCr !== null ? `(${formatCrores(tradedValueCr)})` : ''} ·{' '}
                {formatIstTimestamp(quote.timestamp)}
              </div>
            ) : null}
          </div>
        </div>
      </Card>

      {/* Interactive Chart (Maintains consistent selected stock & timeframe) */}
      <MarketChartPanel
        symbol={symbol}
        availableSymbols={allStockSymbols}
        timeframe={preferences.defaultTimeframe}
        enabledIndicators={preferences.enabledIndicators}
        candlesData={candlesData}
        loading={loading}
        error={error}
        theme={preferences.theme}
        onChangeSymbol={(sym) => onUpdatePreferences({ selectedAnalysisSymbol: sym })}
        onChangeTimeframe={(tf: Timeframe) => onUpdatePreferences({ defaultTimeframe: tf })}
        onToggleIndicator={handleToggleIndicator}
      />

      {/* Technical Indicators + Support & Resistance */}
      <div className="grid-auto-2">
        <Card
          title={`Technical Indicators Snapshot (${preferences.defaultTimeframe})`}
          subtitle="Computed strictly from loaded OHLCV candles."
        >
          {techSnapshot.lastClose === null ? (
            <EmptyState
              title="Indicators Unavailable"
              description="Load live/delayed or DEMO candles to compute VWAP, EMAs, RSI, MACD, Supertrend and ATR."
            />
          ) : (
            <div>
              <div className="kv-row">
                <span className="kv-label">Session VWAP</span>
                <span className="kv-value mono">
                  {techSnapshot.vwap !== null ? `₹${techSnapshot.vwap.toFixed(2)}` : '—'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">EMA 8 / EMA 13 / EMA 20</span>
                <span className="kv-value mono">
                  {techSnapshot.ema8?.toFixed(2) ?? '—'} / {techSnapshot.ema13?.toFixed(2) ?? '—'} /{' '}
                  {techSnapshot.ema20?.toFixed(2) ?? '—'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">EMA 50 / EMA 200</span>
                <span className="kv-value mono">
                  {techSnapshot.ema50?.toFixed(2) ?? '—'} / {techSnapshot.ema200?.toFixed(2) ?? '—'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Supertrend (10, 3)</span>
                <span
                  className={`kv-value mono ${
                    techSnapshot.supertrend?.direction === 1 ? 'text-up' : 'text-down'
                  }`}
                >
                  {techSnapshot.supertrend
                    ? `${techSnapshot.supertrend.direction === 1 ? 'BULLISH' : 'BEARISH'} (₹${techSnapshot.supertrend.value.toFixed(2)})`
                    : '—'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">RSI (14)</span>
                <span className="kv-value mono">{techSnapshot.rsi14?.toFixed(2) ?? '—'}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">MACD (12, 26, 9)</span>
                <span className="kv-value mono">
                  {techSnapshot.macd
                    ? `${techSnapshot.macd.macd.toFixed(2)} / Sig ${techSnapshot.macd.signal.toFixed(2)} (H: ${techSnapshot.macd.histogram.toFixed(2)})`
                    : '—'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">ATR (14) Volatility</span>
                <span className="kv-value mono">
                  {techSnapshot.atr14 !== null ? `₹${techSnapshot.atr14.toFixed(2)}` : '—'}
                </span>
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Support & Resistance Map"
          subtitle="Classic Floor Pivots + recent 60-bar structural swing highs/lows."
        >
          {srLevels.length === 0 ? (
            <EmptyState
              title="Levels Unavailable"
              description="Support and resistance levels calculate automatically once candles are loaded."
            />
          ) : (
            <div>
              {srLevels.map((lvl) => (
                <div key={lvl.label} className="kv-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <StatusBadge
                      label={lvl.kind === 'RESISTANCE' ? 'RES' : lvl.kind === 'SUPPORT' ? 'SUP' : 'PIV'}
                      tone={lvl.kind === 'RESISTANCE' ? 'negative' : lvl.kind === 'SUPPORT' ? 'positive' : 'info'}
                    />
                    <span style={{ fontSize: 12.5 }}>{lvl.label}</span>
                  </div>
                  <div className="mono" style={{ textAlign: 'right' }}>
                    <strong>₹{lvl.price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                    <span
                      style={{
                        marginLeft: 8,
                        fontSize: 11,
                        color: lvl.distancePercent >= 0 ? 'var(--market-up)' : 'var(--market-down)',
                      }}
                    >
                      ({lvl.distancePercent >= 0 ? '+' : ''}
                      {lvl.distancePercent.toFixed(2)}%)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Trading Signals & Stock-Level Strategy Playbook */}
      <div className="grid-auto-2">
        <Card
          title="Rule-Based Signal Check"
          subtitle="Honest multi-factor confirmation status. Full 11-strategy scoring engine launches in Phase 4."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {quickSignals.map((sig) => (
              <div key={sig.id} className="commentary-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <strong style={{ fontSize: 13 }}>{sig.strategy}</strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <StatusBadge
                      label={sig.direction}
                      tone={sig.direction === 'BULLISH' ? 'positive' : sig.direction === 'BEARISH' ? 'negative' : 'neutral'}
                    />
                    <StatusBadge
                      label={sig.status.replace('_', ' ')}
                      tone={sig.status === 'CONFIRMED' ? 'positive' : sig.status === 'PROVISIONAL' ? 'warning' : 'neutral'}
                    />
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{sig.reason}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card
          title="Stock Strategy Playbook"
          subtitle="Never issues a trade recommendation unless all underlying rules are satisfied."
          headerRight={
            <div style={{ display: 'flex', gap: 4 }}>
              {(['SCALPING', 'INTRADAY', 'SWING'] as StockPlaybookSection['horizon'][]).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`btn btn-sm ${activeHorizon === h ? 'btn-primary' : ''}`}
                  onClick={() => setActiveHorizon(h)}
                >
                  {h}
                </button>
              ))}
            </div>
          }
        >
          {activePlaybook ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <strong>{activePlaybook.strategy}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <StatusBadge
                    label={activePlaybook.direction}
                    tone={
                      activePlaybook.direction === 'BULLISH'
                        ? 'positive'
                        : activePlaybook.direction === 'BEARISH'
                        ? 'negative'
                        : 'neutral'
                    }
                  />
                  <StatusBadge
                    label={activePlaybook.status === 'READY' ? 'CONDITIONS MET' : 'NO VALID SETUP'}
                    tone={activePlaybook.status === 'READY' ? 'positive' : 'neutral'}
                  />
                </div>
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--text-primary)' }}>Entry Conditions:</div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {activePlaybook.entryConditions.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>

              {activePlaybook.status === 'READY' && activePlaybook.stopLoss !== null ? (
                <div>
                  <div className="kv-row">
                    <span className="kv-label">Reference Entry Zone</span>
                    <span className="kv-value mono">{activePlaybook.entryZone}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">ATR Stop-Loss</span>
                    <span className="kv-value mono text-down">₹{activePlaybook.stopLoss.toFixed(2)}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">Targets (T1 / T2 / T3)</span>
                    <span className="kv-value mono text-up">
                      ₹{activePlaybook.target1?.toFixed(2)} / ₹{activePlaybook.target2?.toFixed(2)} / ₹
                      {activePlaybook.target3?.toFixed(2)}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">Risk : Reward</span>
                    <span className="kv-value mono">{activePlaybook.riskReward}</span>
                  </div>
                </div>
              ) : (
                <div className="disclaimer-strip">
                  <span>{activePlaybook.invalidation}</span>
                </div>
              )}

              {activePlaybook.status === 'READY' ? (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  <strong>Invalidation:</strong> {activePlaybook.invalidation}
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>

      {/* Add to Watchlist Modal (Persisted in IndexedDB) */}
      <Modal
        isOpen={wlModalOpen}
        title={`Manage Watchlists — ${symbol}`}
        onClose={() => setWlModalOpen(false)}
        size="sm"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, overflow: 'hidden' }}>
            {watchlists.map((wl, idx) => {
              const present = wl.symbols.includes(symbol);
              return (
                <div
                  key={wl.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 10px',
                    borderBottom: idx === watchlists.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 13 }}>{wl.name}</strong>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {wl.symbols.length} symbols
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${present ? 'btn-primary' : ''}`}
                    onClick={() => void handleToggleInWatchlist(wl)}
                  >
                    {present ? 'Added ✓' : '+ Add'}
                  </button>
                </div>
              );
            })}
          </div>

          <form onSubmit={(e) => void handleCreateWatchlist(e)} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="New watchlist name..."
              value={newWlName}
              onChange={(e) => setNewWlName(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={14} /> Create
            </button>
          </form>

          {wlFeedback ? <div style={{ fontSize: 12, color: 'var(--status-info)' }}>{wlFeedback}</div> : null}
        </div>
      </Modal>
    </div>
  );
};
