import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Info,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { DEFAULT_AUTO_STRATEGIES } from '../../config/autoTradingConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  DEFAULT_PERFORMANCE_FILTERS,
  DEFAULT_PORTFOLIO_BACKTEST_CONFIG,
  MARKET_CONDITION_LABELS,
  SESSION_WINDOW_LABELS,
  computeExtendedPerformanceMetrics,
  filterPortfolioTrades,
  journalEntriesToPortfolioTrades,
  runCombinedPortfolioBacktest,
} from '../../services/autoTrading';
import { marketDataManager } from '../../services/marketData';
import { indexedDbService } from '../../services/storage';
import {
  AutoCapitalConfig,
  AutoStrategyId,
  MarketConditionRegime,
  PaperSimulationConfig,
  PerformanceFilterState,
  PortfolioBacktestConfig,
  PortfolioBacktestResult,
  PortfolioBacktestTrade,
  PortfolioBreakdownRow,
  TradingSessionWindow,
} from '../../types/autoTrading';
import { DataFreshness, NormalizedCandle, Timeframe } from '../../types/market';
import { TradeJournalEntry } from '../../types/trading';
import { buildDemoHistoricalRangeCandles } from '../../utils/backtestEngine';
import { EquityCurveChart } from '../analytics/EquityCurveChart';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

const PORTFOLIO_UNIVERSE_SYMBOLS = [
  'NIFTY 50',
  'BANK NIFTY',
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'SBIN',
  'INFY',
  'TCS',
  'TATASTEEL',
  'M&M',
  'LT',
  'BAJFINANCE',
];

interface StrategyPerformancePanelProps {
  journal: TradeJournalEntry[];
  capitalConfig: AutoCapitalConfig;
  simConfig: PaperSimulationConfig;
  defaultTimeframe: Timeframe;
  demoModeEnabled: boolean;
  activeProvider: string;
  isOnline: boolean;
  onLatestBacktestChange?: (run: PortfolioBacktestResult | null) => void;
}

export const StrategyPerformancePanel: React.FC<StrategyPerformancePanelProps> = ({
  journal,
  capitalConfig,
  simConfig,
  defaultTimeframe,
  demoModeEnabled,
  activeProvider,
  isOnline,
  onLatestBacktestChange,
}) => {
  const [mode, setMode] = useState<'portfolio_backtest' | 'forward_paper'>('portfolio_backtest');
  const [btConfig, setBtConfig] = useState<PortfolioBacktestConfig>(() => ({
    ...DEFAULT_PORTFOLIO_BACKTEST_CONFIG,
    timeframe: defaultTimeframe === '5m' || defaultTimeframe === '15m' || defaultTimeframe === '30m' || defaultTimeframe === '1h' || defaultTimeframe === '1D' ? defaultTimeframe : '15m',
    totalTradingCapital: Math.max(capitalConfig.totalTradingCapital, 20000),
    maxAllocationPctPerTrade: capitalConfig.maxAllocationPctPerTrade,
    maxRiskPctPerTrade: capitalConfig.maxRiskPctPerTrade,
    maxDailyLossRs: capitalConfig.maxDailyLossRs,
    maxWeeklyLossRs: capitalConfig.maxWeeklyLossRs,
    maxSimultaneousPositions: capitalConfig.maxSimultaneousPositions,
    maxDailyCompletedEntries: capitalConfig.maxDailyCompletedEntries,
    signalExpiryMinutes: capitalConfig.signalExpiryMinutes,
    maxEntryDeviationPct: Math.max(capitalConfig.maxEntryDeviationPct, 0.5),
    bidAskSpreadBps: simConfig.bidAskSpreadBps,
    slippageBps: simConfig.slippageBps,
    tp1BookPct: simConfig.tp1BookPct,
    tp2BookPct: simConfig.tp2BookPct,
    tp3BookPct: simConfig.tp3BookPct,
    trailSlAfterT1: simConfig.trailSlAfterT1,
    enableGapHandling: simConfig.enableGapSimulation,
    enableSessionEndExit: simConfig.enableSessionEndExit,
    sessionEndExitIst: simConfig.sessionEndExitIst,
  }));

  const [filters, setFilters] = useState<PerformanceFilterState>({ ...DEFAULT_PERFORMANCE_FILTERS });
  const [running, setRunning] = useState(false);
  const [btError, setBtError] = useState<string | null>(null);
  const [btResult, setBtResult] = useState<PortfolioBacktestResult | null>(null);
  const [savedRuns, setSavedRuns] = useState<PortfolioBacktestResult[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [breakdownTab, setBreakdownTab] = useState<'strategy' | 'symbol' | 'session' | 'condition'>('strategy');

  const loadSaved = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const runs = await indexedDbService.getPortfolioBacktestRuns();
      setSavedRuns(runs);
      if (runs.length > 0 && !btResult) {
        onLatestBacktestChange?.(runs[0]);
      }
    } catch {
      setSavedRuns([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const toggleSymbol = (sym: string) => {
    setBtConfig((prev) => {
      const exists = prev.symbols.includes(sym);
      if (exists && prev.symbols.length <= 1) return prev;
      return {
        ...prev,
        symbols: exists ? prev.symbols.filter((s) => s !== sym) : [...prev.symbols, sym],
      };
    });
  };

  const toggleStrategy = (id: AutoStrategyId) => {
    setBtConfig((prev) => {
      const exists = prev.enabledAutoStrategies.includes(id);
      if (exists && prev.enabledAutoStrategies.length <= 1) return prev;
      return {
        ...prev,
        enabledAutoStrategies: exists
          ? prev.enabledAutoStrategies.filter((s) => s !== id)
          : [...prev.enabledAutoStrategies, id],
      };
    });
  };

  const executePortfolioBacktest = useCallback(async () => {
    setRunning(true);
    setBtError(null);
    setSaveNotice(null);
    try {
      const candlesBySymbol: Record<string, NormalizedCandle[]> = {};
      let freshness: DataFreshness = 'UNAVAILABLE';
      let provider: string = activeProvider;

      if (demoModeEnabled) {
        for (const sym of btConfig.symbols) {
          candlesBySymbol[sym] = buildDemoHistoricalRangeCandles(
            sym,
            btConfig.timeframe,
            btConfig.startDate,
            btConfig.endDate
          );
        }
        freshness = 'DEMO';
        provider = 'demo-portfolio-historical';
      } else {
        if (!isOnline) {
          throw new Error('Offline mode active: connect network or enable Preview DEMO Data.');
        }
        const results = await Promise.allSettled(
          btConfig.symbols.map(async (sym) => {
            const res = await marketDataManager.getHistoricalCandles(sym, btConfig.timeframe, false);
            return { sym, res };
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value.res.candles.length >= 30) {
            candlesBySymbol[r.value.sym] = r.value.res.candles;
            freshness = r.value.res.freshness;
            provider = r.value.res.provider;
          }
        }
      }

      const loadedCount = Object.keys(candlesBySymbol).length;
      if (loadedCount === 0) {
        throw new Error(
          'No sufficient historical candles (>= 30 bars) returned for selected portfolio symbols. Connect Upstox/Worker or enable Preview DEMO Data.'
        );
      }

      const result = runCombinedPortfolioBacktest(candlesBySymbol, btConfig, {
        freshness,
        provider,
      });
      setBtResult(result);
      onLatestBacktestChange?.(result);
    } catch (err) {
      setBtResult(null);
      setBtError(err instanceof Error ? err.message : 'Combined portfolio backtest failed.');
    } finally {
      setRunning(false);
    }
  }, [btConfig, demoModeEnabled, activeProvider, isOnline, onLatestBacktestChange]);

  const handleSaveRun = async () => {
    if (!btResult) return;
    await indexedDbService.savePortfolioBacktestRun(btResult);
    await loadSaved();
    setSaveNotice(`Saved "${btResult.name}" to IndexedDB.`);
  };

  const handleDeleteRun = async (id: string) => {
    await indexedDbService.deletePortfolioBacktestRun(id);
    await loadSaved();
  };

  // Normalize active dataset (Combined Portfolio Backtest vs Forward Paper Journal)
  const rawTrades = useMemo(() => {
    if (mode === 'portfolio_backtest') return btResult?.trades || [];
    return journalEntriesToPortfolioTrades(journal, simConfig.slippageBps);
  }, [mode, btResult, journal, simConfig.slippageBps]);

  const filteredTrades = useMemo(
    () => filterPortfolioTrades(rawTrades, filters),
    [rawTrades, filters]
  );

  const startingCapital =
    mode === 'portfolio_backtest'
      ? btResult?.config.totalTradingCapital ?? btConfig.totalTradingCapital
      : capitalConfig.totalTradingCapital;

  const { metrics, equityCurve } = useMemo(
    () => computeExtendedPerformanceMetrics(filteredTrades, startingCapital),
    [filteredTrades, startingCapital]
  );

  // Dynamic breakdowns over filtered trades
  const activeBreakdownRows = useMemo((): PortfolioBreakdownRow[] => {
    const map = new Map<string, { label: string; rows: PortfolioBacktestTrade[] }>();
    for (const t of filteredTrades) {
      const pair =
        breakdownTab === 'strategy'
          ? { k: t.strategyName, l: t.strategyName }
          : breakdownTab === 'symbol'
          ? { k: t.symbol, l: t.symbol }
          : breakdownTab === 'session'
          ? { k: t.sessionWindow, l: SESSION_WINDOW_LABELS[t.sessionWindow] }
          : { k: t.marketCondition, l: MARKET_CONDITION_LABELS[t.marketCondition] };
      const ex = map.get(pair.k);
      if (ex) ex.rows.push(t);
      else map.set(pair.k, { label: pair.l, rows: [t] });
    }

    return Array.from(map.entries())
      .map(([key, { label, rows }]) => {
        const wins = rows.filter((r) => r.netPnl > 0);
        const losses = rows.filter((r) => r.netPnl < 0);
        const winSum = wins.reduce((a, r) => a + r.netPnl, 0);
        const lossAbs = Math.abs(losses.reduce((a, r) => a + r.netPnl, 0));
        return {
          key,
          label,
          trades: rows.length,
          wins: wins.length,
          losses: losses.length,
          winRate: rows.length > 0 ? Number(((wins.length / rows.length) * 100).toFixed(1)) : 0,
          grossPnl: Number(rows.reduce((a, r) => a + r.grossPnl, 0).toFixed(2)),
          charges: Number(rows.reduce((a, r) => a + r.charges, 0).toFixed(2)),
          slippageCost: Number(rows.reduce((a, r) => a + r.slippageAndSpreadCost, 0).toFixed(2)),
          netPnl: Number(rows.reduce((a, r) => a + r.netPnl, 0).toFixed(2)),
          profitFactor: lossAbs > 0 ? Number((winSum / lossAbs).toFixed(2)) : winSum > 0 ? null : 0,
          avgR: rows.length > 0 ? Number((rows.reduce((a, r) => a + r.rMultiple, 0) / rows.length).toFixed(2)) : 0,
          avgHoldMin:
            rows.length > 0
              ? Number((rows.reduce((a, r) => a + r.holdingMinutes, 0) / rows.length).toFixed(1))
              : 0,
        };
      })
      .sort((a, b) => b.netPnl - a.netPnl);
  }, [filteredTrades, breakdownTab]);

  const distinctStrategies = useMemo(
    () => Array.from(new Set(rawTrades.map((t) => t.strategyName))).sort(),
    [rawTrades]
  );
  const distinctSymbols = useMemo(
    () => Array.from(new Set(rawTrades.map((t) => t.symbol))).sort(),
    [rawTrades]
  );

  const breakdownCols: DataTableColumn<PortfolioBreakdownRow>[] = [
    { key: 'label', header: 'Segment', sortable: true, sortValue: (r) => r.label, render: (r) => <strong>{r.label}</strong> },
    { key: 'trades', header: 'Trades (W/L)', align: 'right', sortable: true, sortValue: (r) => r.trades, render: (r) => <span className="mono">{r.trades} ({r.wins}/{r.losses})</span> },
    { key: 'wr', header: 'Win Rate', align: 'right', sortable: true, sortValue: (r) => r.winRate, render: (r) => <span className="mono">{r.winRate.toFixed(1)}%</span> },
    { key: 'pf', header: 'PF', align: 'right', sortable: true, sortValue: (r) => r.profitFactor ?? 99, render: (r) => <span className="mono">{r.profitFactor === null ? '∞' : r.profitFactor.toFixed(2)}</span> },
    { key: 'hold', header: 'Avg Hold', align: 'right', render: (r) => <span className="mono">{r.avgHoldMin}m</span> },
    { key: 'cost', header: 'Brok / Slip', align: 'right', render: (r) => <span className="mono" style={{ fontSize: 11 }}>₹{r.charges.toFixed(0)} / ₹{r.slippageCost.toFixed(0)}</span> },
    {
      key: 'net',
      header: 'Net P&L',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.netPnl,
      render: (r) => (
        <span className={`mono ${r.netPnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {r.netPnl >= 0 ? '+' : ''}₹{r.netPnl.toLocaleString('en-IN')}
        </span>
      ),
    },
  ];

  const tradeCols: DataTableColumn<PortfolioBacktestTrade>[] = [
    {
      key: 'entry',
      header: 'Entry (IST) & Symbol',
      render: (t) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <strong>{t.symbol}</strong>
            <StatusBadge label={t.direction} tone={t.direction === 'LONG' ? 'positive' : 'negative'} />
          </div>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {t.entryDateIst} · {t.strategyName}
          </div>
        </div>
      ),
    },
    {
      key: 'regime',
      header: 'Session & Market',
      render: (t) => (
        <div style={{ fontSize: 11 }}>
          <div>{SESSION_WINDOW_LABELS[t.sessionWindow]}</div>
          <span className="mini-tag">{MARKET_CONDITION_LABELS[t.marketCondition]}</span>
        </div>
      ),
    },
    {
      key: 'px',
      header: 'In / Out / Qty',
      align: 'right',
      render: (t) => (
        <div className="mono" style={{ fontSize: 11, textAlign: 'right' }}>
          <div>₹{t.entryPrice.toFixed(2)} → ₹{t.exitPrice.toFixed(2)}</div>
          <div style={{ color: 'var(--text-muted)' }}>
            Qty {t.quantity} · Hold {t.holdingMinutes}m ({t.barsHeld}b)
          </div>
        </div>
      ),
    },
    {
      key: 'exit',
      header: 'Exit Reason',
      render: (t) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'flex-start' }}>
          <StatusBadge
            label={t.exitReason.replace(/_/g, ' ')}
            tone={t.netPnl >= 0 ? 'positive' : 'negative'}
          />
          {t.gapHandled ? <span className="mono" style={{ fontSize: 9.5, color: 'var(--status-warn)' }}>Gap Handled</span> : null}
        </div>
      ),
    },
    {
      key: 'costs',
      header: 'Brok + Slip',
      align: 'right',
      render: (t) => (
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          ₹{t.charges.toFixed(1)} + ₹{t.slippageAndSpreadCost.toFixed(1)}
        </span>
      ),
    },
    {
      key: 'net',
      header: 'Net P&L (R)',
      align: 'right',
      sortable: true,
      sortValue: (t) => t.netPnl,
      render: (t) => (
        <div className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
          <span className={t.netPnl >= 0 ? 'text-up' : 'text-down'}>
            {t.netPnl >= 0 ? '+' : ''}₹{t.netPnl.toFixed(2)}
          </span>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {t.rMultiple >= 0 ? '+' : ''}{t.rMultiple}R
          </div>
        </div>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Mode Switch: Combined Portfolio Backtest vs Forward Paper Testing */}
      <div className="dashboard-toolbar">
        <div className="filter-pill-row" role="tablist" aria-label="Performance Mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'portfolio_backtest'}
            className={`filter-pill ${mode === 'portfolio_backtest' ? 'active' : ''}`}
            onClick={() => setMode('portfolio_backtest')}
          >
            Combined Portfolio Backtest (Central Rules)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'forward_paper'}
            className={`filter-pill ${mode === 'forward_paper' ? 'active' : ''}`}
            onClick={() => setMode('forward_paper')}
          >
            Forward Paper Testing Analytics ({journal.length} Exits)
          </button>
        </div>

        {mode === 'portfolio_backtest' && btResult ? (
          <button type="button" className="btn btn-sm" onClick={() => void handleSaveRun()}>
            <Bookmark size={13} /> Save Portfolio Run
          </button>
        ) : null}
      </div>

      {saveNotice ? (
        <div className="system-banner info" style={{ borderRadius: 8, border: '1px solid var(--status-info-border)' }}>
          <span>{saveNotice}</span>
        </div>
      ) : null}

      {/* COMBINED PORTFOLIO BACKTEST CONFIGURATOR */}
      {mode === 'portfolio_backtest' ? (
        <>
          <Card
            title="Combined Portfolio Backtest — Central Controller Simulation"
            subtitle="Simulates which signals would ACTUALLY execute chronologically under limited capital, the 1-position WAIT rule, daily trade limit (3/day), priority queue expiry, gap handling & realistic costs. Never naively adds independent strategy profits."
            headerRight={
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setBtConfig({ ...DEFAULT_PORTFOLIO_BACKTEST_CONFIG })}
                >
                  <RotateCcw size={13} /> Defaults
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void executePortfolioBacktest()}
                  disabled={running}
                >
                  <Play size={13} /> {running ? 'Simulating...' : 'Run Portfolio Backtest'}
                </button>
              </div>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Portfolio Symbols Selector */}
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 6 }}>
                  Portfolio Instruments ({btConfig.symbols.length} selected)
                </label>
                <div className="filter-pill-row">
                  {PORTFOLIO_UNIVERSE_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      className={`filter-pill ${btConfig.symbols.includes(sym) ? 'active' : ''}`}
                      onClick={() => toggleSymbol(sym)}
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>

              {/* 8 Auto Strategies Selector */}
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 6 }}>
                  Enabled Multi-Strategy Families ({btConfig.enabledAutoStrategies.length} / 8)
                </label>
                <div className="filter-pill-row">
                  {DEFAULT_AUTO_STRATEGIES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`filter-pill ${btConfig.enabledAutoStrategies.includes(s.id) ? 'active' : ''}`}
                      onClick={() => toggleStrategy(s.id)}
                    >
                      {s.shortName}
                    </button>
                  ))}
                </div>
              </div>

              {/* Timeframe, Date Range, Central Constraints */}
              <div className="scanner-controls-grid">
                <div className="control-field">
                  <label>Timeframe</label>
                  <select
                    className="select"
                    value={btConfig.timeframe}
                    onChange={(e) => setBtConfig({ ...btConfig, timeframe: e.target.value as Timeframe })}
                  >
                    {APP_CONFIG.supportedTimeframes.slice(0, 8).map((tf) => (
                      <option key={tf} value={tf}>{tf}</option>
                    ))}
                  </select>
                </div>

                <div className="control-field">
                  <label>Date Range (Start → End)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    <input
                      className="input mono"
                      type="date"
                      value={btConfig.startDate}
                      onChange={(e) => setBtConfig({ ...btConfig, startDate: e.target.value })}
                    />
                    <input
                      className="input mono"
                      type="date"
                      value={btConfig.endDate}
                      onChange={(e) => setBtConfig({ ...btConfig, endDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className="control-field">
                  <label>Capital (₹) / Risk % / Alloc %</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.85fr 0.85fr', gap: 5 }}>
                    <input
                      className="input mono"
                      type="number"
                      min={10000}
                      step={10000}
                      value={btConfig.totalTradingCapital}
                      onChange={(e) =>
                        setBtConfig({ ...btConfig, totalTradingCapital: Math.max(10000, Number(e.target.value) || 100000) })
                      }
                    />
                    <input
                      className="input mono"
                      type="number"
                      step="0.1"
                      min={0.2}
                      max={5}
                      value={btConfig.maxRiskPctPerTrade}
                      onChange={(e) =>
                        setBtConfig({ ...btConfig, maxRiskPctPerTrade: Math.max(0.2, Number(e.target.value) || 1) })
                      }
                    />
                    <input
                      className="input mono"
                      type="number"
                      min={10}
                      max={100}
                      value={btConfig.maxAllocationPctPerTrade}
                      onChange={(e) =>
                        setBtConfig({ ...btConfig, maxAllocationPctPerTrade: Math.max(10, Number(e.target.value) || 50) })
                      }
                    />
                  </div>
                </div>

                <div className="control-field">
                  <label>Max Pos / Daily Cap / Expiry(m)</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                    <input
                      className="input mono"
                      type="number"
                      min={1}
                      max={5}
                      value={btConfig.maxSimultaneousPositions}
                      onChange={(e) =>
                        setBtConfig({ ...btConfig, maxSimultaneousPositions: Math.max(1, Number(e.target.value) || 1) })
                      }
                    />
                    <input
                      className="input mono"
                      type="number"
                      min={1}
                      max={20}
                      value={btConfig.maxDailyCompletedEntries}
                      onChange={(e) =>
                        setBtConfig({ ...btConfig, maxDailyCompletedEntries: Math.max(1, Number(e.target.value) || 3) })
                      }
                    />
                    <input
                      className="input mono"
                      type="number"
                      min={5}
                      max={180}
                      value={btConfig.signalExpiryMinutes}
                      onChange={(e) =>
                        setBtConfig({ ...btConfig, signalExpiryMinutes: Math.max(5, Number(e.target.value) || 30) })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {savedRuns.length > 0 ? (
            <Card title={`Saved Portfolio Backtest Runs (${savedRuns.length})`}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {savedRuns.map((run) => (
                  <span key={run.id} className="saved-scan-pill">
                    <button
                      type="button"
                      className="saved-scan-load"
                      onClick={() => {
                        setBtResult(run);
                        setBtConfig(run.config);
                        onLatestBacktestChange?.(run);
                      }}
                    >
                      {run.name} ({run.metrics.totalTrades}T ·{' '}
                      {run.metrics.netPnl >= 0 ? '+' : ''}₹{Math.round(run.metrics.netPnl).toLocaleString('en-IN')})
                    </button>
                    <button
                      type="button"
                      className="drawing-del-btn"
                      onClick={() => void handleDeleteRun(run.id)}
                      aria-label={`Delete run ${run.name}`}
                    >
                      <Trash2 size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </Card>
          ) : null}

          {btError ? (
            <Card title="Portfolio Backtest Error">
              <EmptyState title="Could Not Execute Portfolio Backtest" description={btError} />
            </Card>
          ) : null}

          {btResult ? (
            <Card
              title="Central Execution Rules Simulation Audit (Non-Additive Proof)"
              subtitle={btResult.policyNote}
              headerRight={
                <StatusBadge label={btResult.freshness} tone={freshnessToTone(btResult.freshness)} />
              }
            >
              <div className="auto-kpi-grid">
                <div className="metric-box">
                  <span className="metric-label">Raw Signals → Executed</span>
                  <strong className="metric-value mono">
                    {btResult.audit.totalRawSignalsDetected} → {btResult.audit.executedTradesCount}
                  </strong>
                  <span className="metric-sub mono">
                    {btResult.audit.simultaneousConflictBars} multi-signal conflict bar(s) ranked
                  </span>
                </div>
                <div className="metric-box">
                  <span className="metric-label">WAIT Policy / Queue Expiry</span>
                  <strong className="metric-value mono">
                    {btResult.audit.queuedUnderWaitPolicy} Queued · {btResult.audit.expiredInQueueCount} Exp
                  </strong>
                  <span className="metric-sub">Never replaced active position</span>
                </div>
                <div className="metric-box">
                  <span className="metric-label">Skipped (Daily Cap / Capital)</span>
                  <strong className="metric-value mono">
                    {btResult.audit.skippedDueToDailyLimit} Cap · {btResult.audit.skippedDueToCapitalOrRisk} Funds
                  </strong>
                  <span className="metric-sub mono">
                    Dev: {btResult.audit.skippedDueToEntryDeviation} · Gap: {btResult.audit.skippedDueToGapPastSl} · LossLock: {btResult.audit.skippedDueToLossCircuitBreaker}
                  </span>
                </div>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}

      {/* SHARED 7-FILTER BAR (Strategy, Instrument, Timeframe, Date Range, Direction, Session, Market Condition) */}
      {rawTrades.length > 0 ? (
        <Card
          title={`7-Dimension Performance Filters (${filteredTrades.length} of ${rawTrades.length} Trades)`}
          subtitle="Filter by Strategy, Instrument, Timeframe, Date Range, Long/Short Direction, IST Trading Session, and Market Condition."
          headerRight={
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setFilters({ ...DEFAULT_PERFORMANCE_FILTERS })}
            >
              <RotateCcw size={12} /> Reset Filters
            </button>
          }
        >
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Strategy</label>
              <select
                className="select"
                value={filters.strategy}
                onChange={(e) => setFilters({ ...filters, strategy: e.target.value })}
              >
                <option value="ALL">All Strategies</option>
                {distinctStrategies.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="control-field">
              <label>Instrument</label>
              <select
                className="select"
                value={filters.symbol}
                onChange={(e) => setFilters({ ...filters, symbol: e.target.value })}
              >
                <option value="ALL">All Instruments</option>
                {distinctSymbols.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="control-field">
              <label>Timeframe &amp; Direction</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                <select
                  className="select"
                  value={filters.timeframe}
                  onChange={(e) => setFilters({ ...filters, timeframe: e.target.value as PerformanceFilterState['timeframe'] })}
                >
                  <option value="ALL">All TF</option>
                  {APP_CONFIG.supportedTimeframes.map((tf) => (
                    <option key={tf} value={tf}>{tf}</option>
                  ))}
                </select>
                <select
                  className="select"
                  value={filters.direction}
                  onChange={(e) => setFilters({ ...filters, direction: e.target.value as PerformanceFilterState['direction'] })}
                >
                  <option value="ALL">Both</option>
                  <option value="LONG">Long</option>
                  <option value="SHORT">Short</option>
                </select>
              </div>
            </div>

            <div className="control-field">
              <label>Trading Session (IST)</label>
              <select
                className="select"
                value={filters.session}
                onChange={(e) => setFilters({ ...filters, session: e.target.value as 'ALL' | TradingSessionWindow })}
              >
                <option value="ALL">All Sessions</option>
                {(Object.keys(SESSION_WINDOW_LABELS) as TradingSessionWindow[]).map((k) => (
                  <option key={k} value={k}>{SESSION_WINDOW_LABELS[k]}</option>
                ))}
              </select>
            </div>

            <div className="control-field">
              <label>Market Condition</label>
              <select
                className="select"
                value={filters.marketCondition}
                onChange={(e) => setFilters({ ...filters, marketCondition: e.target.value as 'ALL' | MarketConditionRegime })}
              >
                <option value="ALL">All Market Conditions</option>
                {(Object.keys(MARKET_CONDITION_LABELS) as MarketConditionRegime[]).map((k) => (
                  <option key={k} value={k}>{MARKET_CONDITION_LABELS[k]}</option>
                ))}
              </select>
            </div>

            <div className="control-field" style={{ gridColumn: 'span 2' }}>
              <label>Date Range Filter (Start → End)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="date"
                  value={filters.startDate}
                  onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                />
                <input
                  className="input mono"
                  type="date"
                  value={filters.endDate}
                  onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                />
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {/* ALL 13 PHASE 14 METRICS + EQUITY CURVE + BREAKDOWNS */}
      {filteredTrades.length === 0 ? (
        <Card title={mode === 'portfolio_backtest' ? 'Run Combined Portfolio Backtest' : 'Forward Paper Analytics'}>
          <EmptyState
            title={mode === 'portfolio_backtest' ? 'No Portfolio Backtest Results Yet' : 'No Matching Forward Paper Trades'}
            description={
              mode === 'portfolio_backtest'
                ? 'Select portfolio symbols & strategies above and click "Run Portfolio Backtest" (enable Preview DEMO Data if offline) to evaluate central execution rules.'
                : 'Close paper trades or adjust the 7 filters above to inspect forward performance.'
            }
          />
        </Card>
      ) : (
        <>
          <Card
            title={`13-Metric Performance Summary (${mode === 'portfolio_backtest' ? 'Portfolio Backtest' : 'Forward Paper Testing'})`}
            subtitle={
              mode === 'portfolio_backtest' && btResult
                ? `Evaluated ${btResult.barsEvaluated} synchronized timeline bars · Generated ${formatIstTimestamp(btResult.createdAt)}`
                : 'Computed from persisted IndexedDB Paper Trade Journal.'
            }
          >
            <div className="auto-kpi-grid">
              <div className="metric-box">
                <span className="metric-label">Total Trades (W / L) &amp; Win Rate</span>
                <strong className="metric-value mono">
                  {metrics.totalTrades} ({metrics.winningTrades}W / {metrics.losingTrades}L)
                </strong>
                <span className="metric-sub mono">Win Rate: <strong>{metrics.winRate.toFixed(1)}%</strong></span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Net Profit vs. Gross Profit</span>
                <strong className={`metric-value mono ${metrics.netPnl >= 0 ? 'text-up' : 'text-down'}`}>
                  {metrics.netPnl >= 0 ? '+' : ''}₹{metrics.netPnl.toLocaleString('en-IN')} ({metrics.returnPct >= 0 ? '+' : ''}{metrics.returnPct}%)
                </strong>
                <span className="metric-sub mono">
                  Gross P&amp;L: ₹{metrics.grossPnl.toLocaleString('en-IN')} (GP ₹{metrics.grossProfit.toFixed(0)} / GL -₹{metrics.grossLoss.toFixed(0)})
                </span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Avg Profit / Avg Loss &amp; Avg R:R</span>
                <strong className="metric-value mono" style={{ fontSize: 13 }}>
                  <span className="text-up">+₹{metrics.avgProfit.toFixed(0)}</span> /{' '}
                  <span className="text-down">-₹{metrics.avgLoss.toFixed(0)}</span>
                </strong>
                <span className="metric-sub mono">Avg Achieved R:R: <strong>1 : {metrics.avgAchievedRR.toFixed(2)}</strong></span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Profit Factor &amp; Expectancy</span>
                <strong className="metric-value mono">
                  PF {metrics.profitFactor === null ? '∞' : metrics.profitFactor.toFixed(2)} ·{' '}
                  <span className={metrics.expectancyRs >= 0 ? 'text-up' : 'text-down'}>
                    {metrics.expectancyRs >= 0 ? '+' : ''}₹{metrics.expectancyRs.toFixed(0)}
                  </span>
                </strong>
                <span className="metric-sub mono">
                  Expectancy: {metrics.expectancyR >= 0 ? '+' : ''}{metrics.expectancyR}R / trade
                </span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Max Drawdown &amp; Streaks</span>
                <strong className="metric-value mono text-down">
                  -₹{metrics.maxDrawdownRs.toLocaleString('en-IN')} (-{metrics.maxDrawdownPct.toFixed(2)}%)
                </strong>
                <span className="metric-sub mono">
                  Max Streak: <span className="text-up">{metrics.maxConsecutiveWins}W</span> /{' '}
                  <span className="text-down">{metrics.maxConsecutiveLosses}L</span>
                </span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Avg Hold &amp; Brokerage/Slippage Impact</span>
                <strong className="metric-value mono" style={{ fontSize: 13 }}>
                  {metrics.avgHoldingMinutes}m ({metrics.avgHoldingBars}b) · Cost ₹{metrics.totalCostImpact.toFixed(0)}
                </strong>
                <span className="metric-sub mono">
                  Brok/Tax ₹{metrics.totalBrokerageCharges.toFixed(0)} · Slip/Spr ₹{metrics.totalSlippageImpact.toFixed(0)} ({metrics.costImpactPctOfGross}% drag)
                </span>
              </div>
            </div>
          </Card>

          <EquityCurveChart
            title={mode === 'portfolio_backtest' ? 'Combined Portfolio Equity Curve' : 'Forward Paper Equity Curve'}
            points={equityCurve}
            startingCapital={startingCapital}
            maxDrawdownRs={metrics.maxDrawdownRs}
            maxDrawdownPct={metrics.maxDrawdownPct}
          />

          <Card
            title="Segmented Performance Attribution"
            subtitle="Analyze net P&L, holding duration, and brokerage/slippage impact across strategies, symbols, sessions & market regimes."
            headerRight={
              <div className="tf-bar">
                {(['strategy', 'symbol', 'session', 'condition'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`tf-btn ${breakdownTab === t ? 'active' : ''}`}
                    onClick={() => setBreakdownTab(t)}
                  >
                    {t === 'strategy'
                      ? 'Strategy'
                      : t === 'symbol'
                      ? 'Instrument'
                      : t === 'session'
                      ? 'Session'
                      : 'Market Cond.'}
                  </button>
                ))}
              </div>
            }
          >
            <DataTable columns={breakdownCols} rows={activeBreakdownRows} rowKey={(r) => r.key} />
          </Card>

          <Card
            title={`Executed Trades Ledger (${filteredTrades.length})`}
            subtitle="Chronological log showing exact IST entry, session, causal market regime, holding duration, brokerage, slippage & net P&L."
          >
            <DataTable columns={tradeCols} rows={filteredTrades.slice(0, 80)} rowKey={(t) => t.id} />
          </Card>

          <div className="disclaimer-strip">
            <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Historical backtesting and paper performance are strictly analytical tools and do not guarantee future market results.
            </span>
          </div>
        </>
      )}
    </div>
  );
};
