import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  Calculator,
  ClipboardList,
  ExternalLink,
  FlaskConical,
  Newspaper,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { NSE_SECTOR_MAP, NSE_STOCKS, NSE_STOCK_MAP, SPOT_INDEX_MAP, SPOT_INDEX_UNIVERSE, isSpotIndexSymbol } from '../config/nseUniverse';
import { formatIstTimestamp } from '../config/marketHours';
import { marketDataManager } from '../services/marketData';
import { newsService } from '../services/newsService';
import { NewsArticle } from '../types/newsAlerts';
import { indexedDbService } from '../services/storage';
import {
  CandlesResponse,
  ChartDrawingLine,
  IndicatorId,
  IndicatorSettings,
  MarketSessionInfo,
  NormalizedQuote,
  StockPlaybookSection,
  Timeframe,
} from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences, WatchlistRecord } from '../types/preferences';
import { TradingSignal } from '../types/signals';
import { OrderPrefillPayload } from '../types/trading';
import { buildDemoBatchQuotes, buildDemoCandles } from '../utils/demoMarketData';
import { formatCrores, formatIndianVolume } from '../utils/heatmapAnalytics';
import { generateChartSignalMarkers } from '../utils/scannerEngine';
import { LivePriceTick } from '../utils/liveCandleEngine';
import { evaluateSignalEngine } from '../utils/signalEngine';
import {
  buildStockPlaybooks,
  computeSupportResistanceLevels,
  computeTechnicalSnapshot,
} from '../utils/stockAnalysisEngine';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { Modal } from '../components/common/Modal';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';
import { MarketChartPanel } from '../components/dashboard/MarketChartPanel';
import { SignalDetailModal } from '../components/signals/SignalDetailModal';

interface StockAnalysisPageProps {
  symbol: string;
  returnRoute: 'scanner' | 'heatmap' | 'dashboard' | 'signals';
  focusedSignal: TradingSignal | null;
  onClearFocusedSignal: () => void;
  sessionInfo: MarketSessionInfo;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  isOnline: boolean;
  liveTicks?: Record<string, LivePriceTick>;
  wsStreaming?: boolean;
  onCycleTickInterval?: () => void;
  onPaperTrade: (prefill: OrderPrefillPayload) => void;
  onOpenOptionChain?: (symbol: string) => void;
  onNavigate: (route: NavRouteId) => void;
}

export const StockAnalysisPage: React.FC<StockAnalysisPageProps> = ({
  symbol,
  returnRoute,
  focusedSignal,
  onClearFocusedSignal,
  sessionInfo,
  preferences,
  onUpdatePreferences,
  isOnline,
  liveTicks = {},
  wsStreaming = false,
  onCycleTickInterval,
  onPaperTrade,
  onOpenOptionChain,
  onNavigate,
}) => {
  const [quote, setQuote] = useState<NormalizedQuote | null>(null);
  const [candlesData, setCandlesData] = useState<CandlesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeHorizon, setActiveHorizon] = useState<StockPlaybookSection['horizon']>('INTRADAY');
  const [auditSignal, setAuditSignal] = useState<TradingSignal | null>(null);

  const [capitalStr, setCapitalStr] = useState('100000');
  const [riskPctStr, setRiskPctStr] = useState('1');

  const [drawings, setDrawings] = useState<ChartDrawingLine[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  const [wlModalOpen, setWlModalOpen] = useState(false);
  const [newWlName, setNewWlName] = useState('');
  const [wlFeedback, setWlFeedback] = useState<string | null>(null);
  const [symbolNews, setSymbolNews] = useState<NewsArticle[]>([]);

  const spotIndexMeta = SPOT_INDEX_MAP[symbol.toUpperCase()];
  const stockMeta = NSE_STOCK_MAP[symbol];
  const sectorMeta = stockMeta ? NSE_SECTOR_MAP[stockMeta.sectorId] : null;
  const allStockSymbols = useMemo(
    () => [...SPOT_INDEX_UNIVERSE.map((idx) => idx.symbol), ...NSE_STOCKS.map((s) => s.symbol)],
    []
  );

  const activeFocusedSignal =
    focusedSignal && focusedSignal.symbol === symbol ? focusedSignal : null;

  const loadLocalAssets = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const [lists, symbolDrawings] = await Promise.all([
        indexedDbService.getWatchlists(),
        indexedDbService.getChartDrawings(symbol),
      ]);
      setWatchlists(lists);
      setDrawings(symbolDrawings);
    } catch {
      setWatchlists([]);
      setDrawings([]);
    }
  }, [symbol]);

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
    void loadLocalAssets();
  }, [loadLocalAssets]);

  useEffect(() => {
    void loadSymbolData(false);
  }, [loadSymbolData, preferences.activeProvider, preferences.apiBaseUrlOverride, preferences.workerBaseUrl]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const feed = await newsService.fetchVerifiedNews({
        apiBaseUrl: preferences.apiBaseUrlOverride,
        workerBaseUrl: preferences.workerBaseUrl,
      });
      if (!active) return;
      const symUpper = symbol.toUpperCase();
      const matched = feed.articles
        .filter(
          (a) =>
            a.relevantSymbols.includes(symUpper) ||
            a.headline.toUpperCase().includes(symUpper) ||
            (stockMeta && stockMeta.name.length >= 5 && a.headline.toUpperCase().includes(stockMeta.name.toUpperCase()))
        )
        .slice(0, 5);
      setSymbolNews(matched);
    })();
    return () => {
      active = false;
    };
  }, [symbol, stockMeta, preferences.apiBaseUrlOverride, preferences.workerBaseUrl]);

  const activeLiveTick = liveTicks[symbol.toUpperCase()] || liveTicks[symbol] || null;
  const displayQuote = useMemo(() => {
    if (!quote) return null;
    if (!activeLiveTick || !preferences.liveTickerEnabled) return quote;
    return {
      ...quote,
      lastPrice: activeLiveTick.price,
      change: activeLiveTick.change,
      changePercent: activeLiveTick.changePercent,
      freshness: activeLiveTick.freshness,
    };
  }, [quote, activeLiveTick, preferences.liveTickerEnabled]);

  const candles = candlesData?.candles || [];
  const techSnapshot = useMemo(() => computeTechnicalSnapshot(candles), [candles]);
  const srLevels = useMemo(() => computeSupportResistanceLevels(candles), [candles]);
  const playbooks = useMemo(() => buildStockPlaybooks(candles, techSnapshot), [candles, techSnapshot]);
  const signalMarkers = useMemo(
    () =>
      generateChartSignalMarkers(
        candles,
        preferences.indicatorSettings.supertrendAtrPeriod,
        preferences.indicatorSettings.supertrendMultiplier
      ),
    [candles, preferences.indicatorSettings.supertrendAtrPeriod, preferences.indicatorSettings.supertrendMultiplier]
  );

  // Evaluate full Phase 4 11-strategy signal engine on this symbol's loaded candles
  const engineSignalsForSymbol = useMemo(() => {
    if (!quote || candles.length < 30) return [];
    return evaluateSignalEngine({
      items: [
        {
          symbol,
          name: spotIndexMeta?.name || stockMeta?.name || symbol,
          sectorId: spotIndexMeta ? 'INDEX' : stockMeta?.sectorId || 'OTHER',
          sectorName: spotIndexMeta ? 'SPOT INDEX' : sectorMeta?.name || 'NSE Equity',
          isFno: Boolean(spotIndexMeta || stockMeta?.isFno),
          isSpotIndex: isSpotIndexSymbol(symbol),
          universes: spotIndexMeta?.universes || stockMeta?.universes || ['NIFTY_500'],
          avgVolume: spotIndexMeta ? 0 : stockMeta?.avgVolume || 1000000,
          quote,
          candles,
        },
      ],
      timeframe: preferences.defaultTimeframe,
      benchmarkChangePercent: 0.64,
      sessionInfo,
      config: preferences.signalEngineConfig,
      isDemoMode: preferences.demoModeEnabled,
    });
  }, [
    quote,
    candles,
    symbol,
    spotIndexMeta,
    stockMeta,
    sectorMeta,
    preferences.defaultTimeframe,
    preferences.signalEngineConfig,
    preferences.demoModeEnabled,
    sessionInfo,
  ]);

  const activePlaybook = playbooks.find((p) => p.horizon === activeHorizon) || playbooks[0];

  const riskPlan = useMemo(() => {
    const capital = Math.max(0, Number(capitalStr) || 0);
    const riskPct = Math.max(0.1, Math.min(10, Number(riskPctStr) || 1));
    const maxRiskRs = (capital * riskPct) / 100;

    // Prefer focused Phase 4 signal if opened from Signals page; otherwise use active Playbook
    const entry = activeFocusedSignal?.entryPrice ?? techSnapshot.lastClose ?? displayQuote?.lastPrice ?? null;
    const sl = activeFocusedSignal?.stopLoss ?? (activePlaybook.status === 'READY' ? activePlaybook.stopLoss : null);
    const t1 = activeFocusedSignal?.target1 ?? activePlaybook.target1;
    const t2 = activeFocusedSignal?.target2 ?? activePlaybook.target2;
    const t3 = activeFocusedSignal?.target3 ?? activePlaybook.target3;

    if (entry === null || sl === null) {
      return {
        valid: false,
        maxRiskRs,
        entry,
        sl: null,
        riskPerShare: null,
        qty: 0,
        capitalRequired: 0,
        t1Profit: 0,
        t2Profit: 0,
        t3Profit: 0,
      };
    }

    const riskPerShare = Math.abs(entry - sl);
    if (riskPerShare <= 0) {
      return {
        valid: false,
        maxRiskRs,
        entry,
        sl,
        riskPerShare: 0,
        qty: 0,
        capitalRequired: 0,
        t1Profit: 0,
        t2Profit: 0,
        t3Profit: 0,
      };
    }

    const qtyByRisk = Math.floor(maxRiskRs / riskPerShare);
    const maxAffordableQty = entry > 0 ? Math.floor(capital / entry) : qtyByRisk;
    const qty = Math.max(0, Math.min(qtyByRisk, maxAffordableQty));
    const capitalRequired = Number((qty * entry).toFixed(2));
    const t1Profit = t1 !== null ? Number((Math.abs(t1 - entry) * qty).toFixed(2)) : 0;
    const t2Profit = t2 !== null ? Number((Math.abs(t2 - entry) * qty).toFixed(2)) : 0;
    const t3Profit = t3 !== null ? Number((Math.abs(t3 - entry) * qty).toFixed(2)) : 0;

    return {
      valid: true,
      maxRiskRs: Number(maxRiskRs.toFixed(2)),
      entry,
      sl,
      riskPerShare: Number(riskPerShare.toFixed(2)),
      qty,
      capitalRequired,
      t1Profit,
      t2Profit,
      t3Profit,
    };
  }, [capitalStr, riskPctStr, activeFocusedSignal, techSnapshot.lastClose, displayQuote?.lastPrice, activePlaybook]);

  const isInAnyWatchlist = useMemo(
    () => watchlists.some((w) => w.symbols.includes(symbol)),
    [watchlists, symbol]
  );

  const handleToggleInWatchlist = async (wl: WatchlistRecord) => {
    const exists = wl.symbols.includes(symbol);
    const nextSymbols = exists ? wl.symbols.filter((s) => s !== symbol) : [...wl.symbols, symbol];
    await indexedDbService.saveWatchlist({ ...wl, symbols: nextSymbols });
    await loadLocalAssets();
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
    await loadLocalAssets();
    setWlFeedback(`Created watchlist "${name}" with ${symbol}.`);
  };

  const handleAddDrawing = async (line: Omit<ChartDrawingLine, 'id' | 'createdAt'>) => {
    await indexedDbService.saveChartDrawing({
      ...line,
      id: `draw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    });
    await loadLocalAssets();
  };

  const handleDeleteDrawing = async (id: string) => {
    await indexedDbService.deleteChartDrawing(id);
    await loadLocalAssets();
  };

  const handleToggleIndicator = (id: IndicatorId) => {
    const exists = preferences.enabledIndicators.includes(id);
    const next = exists
      ? preferences.enabledIndicators.filter((i) => i !== id)
      : [...preferences.enabledIndicators, id];
    onUpdatePreferences({ enabledIndicators: next });
  };

  const freshness = quote?.freshness || candlesData?.freshness || 'UNAVAILABLE';
  const tradedValueCr = quote ? Number(((displayQuote ? displayQuote.lastPrice : quote.lastPrice * quote.volume) / 1e7).toFixed(2)) : null;
  const backLabel =
    returnRoute === 'signals'
      ? 'Back to Signals'
      : returnRoute === 'scanner'
      ? 'Back to Scanner'
      : returnRoute === 'heatmap'
      ? 'Back to Heatmap'
      : 'Back to Dashboard';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Action Bar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate(returnRoute)}>
            <ArrowLeft size={13} />
            {backLabel}
          </button>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 175, padding: '5px 8px', fontWeight: 600 }}
            value={symbol}
            onChange={(e) => {
              onClearFocusedSignal();
              onUpdatePreferences({ selectedAnalysisSymbol: e.target.value });
            }}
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
          {stockMeta?.isFno && onOpenOptionChain ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenOptionChain(symbol)}
              title="Open Option Chain for this F&O stock"
            >
              Option Chain
            </button>
          ) : null}

          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() =>
              onPaperTrade({
                symbol,
                side: activeFocusedSignal?.direction === 'BEARISH' || activePlaybook.direction === 'BEARISH' ? 'SELL' : 'BUY',
                marketPrice: displayQuote?.lastPrice,
                stopLoss: activeFocusedSignal?.stopLoss ?? activePlaybook.stopLoss ?? undefined,
                target1: activeFocusedSignal?.target1 ?? activePlaybook.target1 ?? undefined,
                target2: activeFocusedSignal?.target2 ?? activePlaybook.target2 ?? undefined,
                target3: activeFocusedSignal?.target3 ?? activePlaybook.target3 ?? undefined,
                strategyName: activeFocusedSignal?.strategyName ?? activePlaybook.strategy,
                strategyId: activeFocusedSignal?.strategyId,
                signalId: activeFocusedSignal?.id,
                timeframe: preferences.defaultTimeframe,
              })
            }
          >
            Paper Trade
          </button>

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
            <strong>DEMO DATA ACTIVE:</strong> Price, candles, support/resistance lines, 11-strategy signals, risk sizing, and playbooks for {symbol} are calculated from synthetic DEMO bars.
          </span>
        </div>
      ) : null}

      {/* Focused Signal Playbook Card (shown when clicking a signal from SignalsPage) */}
      {activeFocusedSignal ? (
        <Card
          title={`Selected Signal Playbook — ${activeFocusedSignal.strategyName}`}
          subtitle={`Signal TF: ${activeFocusedSignal.signalTimeframe} · Confirm TF: ${activeFocusedSignal.confirmationTimeframe} · Entry, SL & T1–T3 lines plotted on chart below`}
          headerRight={
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <StatusBadge
                label={activeFocusedSignal.direction}
                tone={activeFocusedSignal.direction === 'BULLISH' ? 'positive' : 'negative'}
              />
              <StatusBadge
                label={`Score ${activeFocusedSignal.qualityScore}/100 (${activeFocusedSignal.qualityGrade})`}
                tone="info"
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAuditSignal(activeFocusedSignal)}
              >
                <ClipboardList size={12} /> Full 10-Point Audit
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={onClearFocusedSignal}
                aria-label="Clear focused signal overlay"
              >
                <X size={15} />
              </button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="signal-levels-grid mono">
              <div className="signal-level-cell">
                <span className="signal-level-label">Entry Zone</span>
                <strong>
                  ₹{activeFocusedSignal.entryZoneLow.toFixed(2)} – ₹{activeFocusedSignal.entryZoneHigh.toFixed(2)}
                </strong>
              </div>
              <div className="signal-level-cell">
                <span className="signal-level-label">Stop-Loss ({activeFocusedSignal.riskPercent}%)</span>
                <strong className="text-down">₹{activeFocusedSignal.stopLoss.toFixed(2)}</strong>
              </div>
              <div className="signal-level-cell">
                <span className="signal-level-label">Target 1 (1:{activeFocusedSignal.rrT1})</span>
                <strong className="text-up">₹{activeFocusedSignal.target1.toFixed(2)}</strong>
              </div>
              <div className="signal-level-cell">
                <span className="signal-level-label">Target 2 (1:{activeFocusedSignal.rrT2})</span>
                <strong className="text-up">₹{activeFocusedSignal.target2.toFixed(2)}</strong>
              </div>
              <div className="signal-level-cell">
                <span className="signal-level-label">Target 3 (1:{activeFocusedSignal.rrT3})</span>
                <strong className="text-up">₹{activeFocusedSignal.target3.toFixed(2)}</strong>
              </div>
              <div className="signal-level-cell">
                <span className="signal-level-label">Status</span>
                <strong>{activeFocusedSignal.status}</strong>
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              <strong>Exit Plan:</strong> {activeFocusedSignal.exitCondition} · <strong>Invalidation:</strong>{' '}
              {activeFocusedSignal.invalidationRule}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Stock Price & Metadata Header Card */}
      <Card>
        <div className="stock-header-bar">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 20, letterSpacing: '-0.02em' }}>{symbol}</h2>
              <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />
              <StatusBadge label={`TF: ${preferences.defaultTimeframe}`} tone="info" />
              {spotIndexMeta ? <StatusBadge label="SPOT INDEX" tone="info" /> : null}
              {stockMeta?.isFno ? <StatusBadge label="NSE F&O" tone="info" /> : null}
              {sectorMeta ? <StatusBadge label={sectorMeta.name} tone="neutral" /> : null}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              {spotIndexMeta?.name || stockMeta?.name || symbol}
              {stockMeta?.marketCapCr ? ` · Est. Market Cap: ₹${stockMeta.marketCapCr.toLocaleString('en-IN')} Cr` : ''}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
              {displayQuote ? `₹${displayQuote.lastPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
            </div>
            <div
              className={`mono ${displayQuote ? (displayQuote.change >= 0 ? 'text-up' : 'text-down') : ''}`}
              style={{ fontSize: 13, fontWeight: 600 }}
            >
              {displayQuote ? (
                <>
                  {displayQuote.change >= 0 ? '+' : ''}
                  {displayQuote.change.toFixed(2)} ({displayQuote.changePercent >= 0 ? '+' : ''}
                  {displayQuote.changePercent.toFixed(2)}%)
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

      {/* Expandable Interactive Chart with S/R Lines, Signal Markers, Drawings & Focused Signal Plan */}
      <MarketChartPanel
        symbol={symbol}
        availableSymbols={allStockSymbols}
        timeframe={preferences.defaultTimeframe}
        enabledIndicators={preferences.enabledIndicators}
        indicatorSettings={preferences.indicatorSettings}
        candlesData={candlesData}
        loading={loading}
        error={error}
        theme={preferences.theme}
        onChangeSymbol={(sym) => {
          onClearFocusedSignal();
          onUpdatePreferences({ selectedAnalysisSymbol: sym });
        }}
        onChangeTimeframe={(tf: Timeframe) => onUpdatePreferences({ defaultTimeframe: tf })}
        onToggleIndicator={handleToggleIndicator}
        onUpdateIndicatorSettings={(next: IndicatorSettings) =>
          onUpdatePreferences({ indicatorSettings: next })
        }
        supportResistanceLevels={srLevels}
        signalMarkers={signalMarkers}
        drawings={drawings}
        onAddDrawing={handleAddDrawing}
        onDeleteDrawing={handleDeleteDrawing}
        showAnalysisTools
        activeSignal={activeFocusedSignal}
        liveTick={liveTicks[symbol.toUpperCase()] || liveTicks[symbol] || null}
        liveFormingEnabled={preferences.liveTickerEnabled}
        onToggleLiveForming={() => onUpdatePreferences({ liveTickerEnabled: !preferences.liveTickerEnabled })}
        liveTickIntervalMs={preferences.liveTickIntervalMs}
        wsStreaming={wsStreaming}
        onCycleLiveTickInterval={onCycleTickInterval}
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

      {/* Phase 4 11-Strategy Engine Signals for This Stock + Horizon Playbooks */}
      <div className="grid-auto-2">
        <Card
          title={`11-Strategy Engine Output (${engineSignalsForSymbol.length})`}
          subtitle="Evaluated live on this symbol's candles across all enabled quantitative strategies."
        >
          {engineSignalsForSymbol.length === 0 ? (
            <EmptyState
              title="No Qualifying Strategy Trigger"
              description={`None of the 11 independent strategies triggered a setup on ${symbol} (${preferences.defaultTimeframe}) right now.`}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {engineSignalsForSymbol.map((sig) => (
                <div key={sig.id} className="commentary-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13 }}>{sig.strategyName}</strong>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <StatusBadge
                        label={sig.direction}
                        tone={sig.direction === 'BULLISH' ? 'positive' : 'negative'}
                      />
                      <StatusBadge
                        label={sig.status}
                        tone={
                          sig.status === 'CONFIRMED'
                            ? 'positive'
                            : sig.status === 'PROVISIONAL'
                            ? 'warning'
                            : 'negative'
                        }
                      />
                      <StatusBadge label={`${sig.qualityScore}/100`} tone="info" />
                    </div>
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, marginTop: 4, color: 'var(--text-secondary)' }}>
                    Entry ₹{sig.entryPrice.toFixed(2)} · SL ₹{sig.stopLoss.toFixed(2)} · T1 ₹{sig.target1.toFixed(2)} (1:{sig.rrT1})
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {sig.rejectionReasons.length > 0 ? sig.rejectionReasons[0] : sig.supportingReasons[0]}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setAuditSignal(sig)}
                    >
                      Audit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Stock-Level Strategy Playbook"
          subtitle="Never issues a trade recommendation when underlying conditions are not satisfied."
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
                    <span className="kv-label">Entry Zone</span>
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
            </div>
          ) : null}
        </Card>
      </div>

      {/* Risk/Reward Position Calculator + News & Events Panel */}
      <div className="grid-auto-2">
        <Card
          title="Risk / Reward & Position Sizing"
          subtitle={
            activeFocusedSignal
              ? `Auto-linked to ${activeFocusedSignal.strategyName} Entry & SL.`
              : `Auto-calibrated to the active ${activeHorizon} playbook stop-loss and targets.`
          }
          headerRight={<Calculator size={15} style={{ color: 'var(--text-muted)' }} />}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 500, marginBottom: 4 }}>
                  Account Capital (₹)
                </label>
                <input
                  className="input mono"
                  type="number"
                  min={1000}
                  step={1000}
                  value={capitalStr}
                  onChange={(e) => setCapitalStr(e.target.value)}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 500, marginBottom: 4 }}>
                  Risk Per Trade (%)
                </label>
                <input
                  className="input mono"
                  type="number"
                  min={0.1}
                  max={5}
                  step={0.1}
                  value={riskPctStr}
                  onChange={(e) => setRiskPctStr(e.target.value)}
                />
              </div>
            </div>

            {riskPlan.valid ? (
              <div>
                <div className="kv-row">
                  <span className="kv-label">Max Rupee Risk Allowed</span>
                  <span className="kv-value mono text-down">₹{riskPlan.maxRiskRs.toLocaleString('en-IN')}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Risk Per Share (|Entry − SL|)</span>
                  <span className="kv-value mono">₹{riskPlan.riskPerShare?.toFixed(2)}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Recommended Quantity</span>
                  <span className="kv-value mono"><strong>{riskPlan.qty} shares</strong></span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Capital Required (Cash 1x)</span>
                  <span className="kv-value mono">₹{riskPlan.capitalRequired.toLocaleString('en-IN')}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Projected Gross Profit (T1 / T2 / T3)</span>
                  <span className="kv-value mono text-up">
                    +₹{riskPlan.t1Profit.toLocaleString('en-IN')} / +₹{riskPlan.t2Profit.toLocaleString('en-IN')} / +₹
                    {riskPlan.t3Profit.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            ) : (
              <div className="disclaimer-strip">
                <span>
                  Position sizing activates only when a valid signal or <strong>{activeHorizon}</strong> playbook satisfies all entry rules.
                </span>
              </div>
            )}
          </div>
        </Card>

        <Card
          title="News & Corporate Events"
          subtitle="Verified official RSS headlines matching this stock — never fabricated."
          headerRight={
            <StatusBadge
              label={symbolNews.length > 0 ? `${symbolNews.length} Verified` : 'RSS Feed'}
              tone={symbolNews.length > 0 ? 'positive' : 'neutral'}
            />
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {symbolNews.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {symbolNews.map((art) => (
                  <div key={art.id} className="commentary-item">
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="news-headline-link"
                      style={{ fontSize: 12.5 }}
                    >
                      {art.headline} <ExternalLink size={11} style={{ marginLeft: 4 }} />
                    </a>
                    <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 3 }}>
                      {art.source} · {formatIstTimestamp(art.publishedAt)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: 'var(--text-secondary)', fontSize: 12.5 }}>
                <Newspaper size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--text-muted)' }} />
                <span>
                  No recent verified RSS headlines specifically mention <strong>{symbol}</strong> (or backend/Worker RSS is offline). Check official exchange filings below or open News &amp; Events.
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
              <a
                className="btn btn-sm"
                href={`https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(symbol)}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: 'none' }}
              >
                NSE Quote &amp; Filings <ExternalLink size={12} />
              </a>
              <a
                className="btn btn-sm"
                href="https://www.bseindia.com/stock-share-price/"
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: 'none' }}
              >
                BSE Corporate Events <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </Card>
      </div>

      {/* Add to Watchlist Modal */}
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

          <form noValidate onSubmit={(e) => void handleCreateWatchlist(e)} style={{ display: 'flex', gap: 8 }}>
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

      <SignalDetailModal
        signal={auditSignal}
        onClose={() => setAuditSignal(null)}
        onOpenChart={() => setAuditSignal(null)}
      />
    </div>
  );
};
