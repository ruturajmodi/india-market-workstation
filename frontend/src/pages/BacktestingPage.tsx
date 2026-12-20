import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  FlaskConical,
  Trash2,
} from 'lucide-react';
import { formatIstTimestamp } from '../config/marketHours';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import { BacktestConfig, BacktestRunResult } from '../types/backtesting';
import { ApiHealthSnapshot, DataFreshness, NormalizedCandle } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import {
  DEFAULT_BACKTEST_CONFIG,
  buildDemoHistoricalRangeCandles,
  runBacktest,
} from '../utils/backtestEngine';
import { EquityCurveChart } from '../components/analytics/EquityCurveChart';
import { BacktestConfigPanel } from '../components/backtesting/BacktestConfigPanel';
import { SignalOutcomeTable } from '../components/backtesting/SignalOutcomeTable';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';

interface BacktestingPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  onInspectInAnalytics: (runId: string) => void;
  onNavigate: (route: NavRouteId) => void;
}

export const BacktestingPage: React.FC<BacktestingPageProps> = ({
  preferences,
  onUpdatePreferences,
  apiHealth,
  isOnline,
  onInspectInAnalytics,
}) => {
  const [config, setConfig] = useState<BacktestConfig>(() => ({
    ...DEFAULT_BACKTEST_CONFIG,
    timeframe: preferences.defaultTimeframe,
    initialCapital: preferences.riskLimits.paperStartingCapital,
    riskPerTradeRs: preferences.riskLimits.riskPerTradeRs,
    slippageBps: preferences.riskLimits.slippageBps,
  }));
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<BacktestRunResult | null>(null);
  const [savedRuns, setSavedRuns] = useState<BacktestRunResult[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const loadSavedRuns = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const runs = await indexedDbService.getBacktestRuns();
      setSavedRuns(runs);
    } catch {
      setSavedRuns([]);
    }
  }, []);

  useEffect(() => {
    void loadSavedRuns();
  }, [loadSavedRuns]);

  const executeBacktest = useCallback(async () => {
    setRunning(true);
    setError(null);
    setSaveNotice(null);

    try {
      let candles: NormalizedCandle[] = [];
      let freshness: DataFreshness = 'UNAVAILABLE';
      let provider: string = preferences.activeProvider;

      if (preferences.demoModeEnabled) {
        candles = buildDemoHistoricalRangeCandles(
          config.symbol,
          config.timeframe,
          config.startDate,
          config.endDate
        );
        freshness = 'DEMO';
        provider = 'demo-historical';
      } else {
        if (!isOnline) {
          throw new Error('Offline mode active: live/delayed historical candles cannot be fetched.');
        }
        const res = await marketDataManager.getHistoricalCandles(
          config.symbol,
          config.timeframe,
          false
        );
        candles = res.candles;
        freshness = res.freshness;
        provider = res.provider;
      }

      if (candles.length < 30) {
        throw new Error(
          `Not enough historical candles (${candles.length}) returned for ${config.symbol} (${config.timeframe}). Widen the date range or enable DEMO Preview Mode.`
        );
      }

      const result = runBacktest(candles, config, { freshness, provider });
      setCurrentResult(result);
    } catch (err) {
      setCurrentResult(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Backtest failed. Connect Upstox/Yahoo backend or enable DEMO Preview Mode.'
      );
    } finally {
      setRunning(false);
    }
  }, [config, preferences.demoModeEnabled, preferences.activeProvider, isOnline]);

  // Auto-run once when DEMO mode is already active so user sees immediate live calculations
  useEffect(() => {
    if (preferences.demoModeEnabled && !currentResult && !running) {
      void executeBacktest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences.demoModeEnabled]);

  const handleSaveRun = async () => {
    if (!currentResult) return;
    await indexedDbService.saveBacktestRun(currentResult);
    await loadSavedRuns();
    setSaveNotice(`Saved backtest "${currentResult.name}" to IndexedDB (now selectable in Analytics).`);
  };

  const handleDeleteRun = async (id: string) => {
    await indexedDbService.deleteBacktestRun(id);
    await loadSavedRuns();
  };

  const m = currentResult?.metrics;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Action Bar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge
            label={
              preferences.demoModeEnabled
                ? 'DEMO HISTORICAL FEED'
                : `PROVIDER: ${preferences.activeProvider.toUpperCase()}`
            }
            tone={preferences.demoModeEnabled ? 'warning' : apiHealth.status === 'ONLINE' ? 'positive' : 'neutral'}
          />
          {currentResult ? (
            <StatusBadge
              label={`${currentResult.barsEvaluated} Bars · ${currentResult.metrics.totalTrades} Trades`}
              tone="info"
            />
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
            onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
          >
            <FlaskConical size={13} />
            {preferences.demoModeEnabled ? 'Exit DEMO Mode' : 'Preview DEMO Data'}
          </button>

          {currentResult ? (
            <>
              <button type="button" className="btn btn-sm" onClick={() => void handleSaveRun()}>
                <Bookmark size={13} />
                Save Run
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={async () => {
                  try {
                    await indexedDbService.saveBacktestRun(currentResult);
                    await loadSavedRuns();
                    onInspectInAnalytics(currentResult.id);
                  } catch (err) {
                    setSaveNotice(err instanceof Error ? err.message : 'Unable to save run before opening Analytics.');
                  }
                }}
              >
                <BarChart3 size={13} />
                Open in Analytics &amp; Calendar
              </button>
            </>
          ) : null}
        </div>
      </div>

      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO BACKTEST FEED ACTIVE:</strong> Backtest metrics and signal outcomes below run on deterministic synthetic IST OHLCV candles spanning your selected date range. Turn off DEMO Mode with a configured Upstox/Yahoo backend to backtest real historical exchange bars.
          </span>
        </div>
      ) : null}

      {saveNotice ? (
        <div className="system-banner info" style={{ borderRadius: 8, border: '1px solid var(--status-info-border)' }}>
          <span>{saveNotice}</span>
        </div>
      ) : null}

      {/* Phase 7A: Backtest Configuration Panel */}
      <BacktestConfigPanel
        config={config}
        running={running}
        onChange={setConfig}
        onRun={() => void executeBacktest()}
      />

      {/* Saved Backtest Runs Strip */}
      {savedRuns.length > 0 ? (
        <Card
          title={`Saved Backtest Runs (${savedRuns.length})`}
          subtitle="Persisted in IndexedDB across PWA updates. Click any run to reload or compare."
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {savedRuns.map((run) => (
              <span key={run.id} className="saved-scan-pill">
                <button
                  type="button"
                  className="saved-scan-load"
                  onClick={() => {
                    setCurrentResult(run);
                    setConfig(run.config);
                  }}
                >
                  {run.name} ({run.metrics.totalTrades}T ·{' '}
                  {run.metrics.netPnl >= 0 ? '+' : ''}₹{Math.round(run.metrics.netPnl).toLocaleString('en-IN')})
                </button>
                <button
                  type="button"
                  className="drawing-del-btn"
                  onClick={() => void handleDeleteRun(run.id)}
                  aria-label={`Delete backtest ${run.name}`}
                >
                  <Trash2 size={11} />
                </button>
              </span>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Error or Empty Prompt */}
      {error ? (
        <Card title="Backtest Could Not Run">
          <EmptyState title="Historical Data Required" description={error} />
        </Card>
      ) : !currentResult || !m ? (
        <Card title="Ready to Backtest">
          <EmptyState
            title="Select Strategy, Symbol & Date Range"
            description='Configure your parameters above and click "Run Backtest" (or enable Preview DEMO Data) to inspect win rate, profit factor, max drawdown, expectancy, equity curve, and SL/TP1/TP2/TP3 signal outcomes.'
          />
        </Card>
      ) : (
        <>
          {/* Core Backtest Performance KPIs (All 11 Required Metrics) */}
          <Card
            title={`Backtest Results — ${currentResult.name}`}
            subtitle={`Range ${currentResult.config.startDate} to ${currentResult.config.endDate} · Provider: ${
              currentResult.provider
            } · Executed ${formatIstTimestamp(currentResult.createdAt)}`}
            headerRight={
              <StatusBadge
                label={currentResult.freshness}
                tone={freshnessToTone(currentResult.freshness)}
              />
            }
          >
            <div className="backtest-kpi-grid">
              <div className="metric-box">
                <span className="metric-label">Total Trades (W / L)</span>
                <strong className="metric-value mono">
                  {m.totalTrades}{' '}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    ({m.winningTrades}W / {m.losingTrades}L)
                  </span>
                </strong>
                <span className="metric-sub mono">Win Rate: {m.winRate.toFixed(1)}%</span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Net P&amp;L (After Costs)</span>
                <strong className={`metric-value mono ${m.netPnl >= 0 ? 'text-up' : 'text-down'}`}>
                  {m.netPnl >= 0 ? '+' : ''}₹{m.netPnl.toLocaleString('en-IN')}
                </strong>
                <span className="metric-sub mono">
                  Return {m.returnPct >= 0 ? '+' : ''}{m.returnPct}% · Charges ₹{m.totalCharges.toFixed(0)}
                </span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Profit Factor</span>
                <strong className="metric-value mono">
                  {m.profitFactor === null ? '∞' : m.profitFactor.toFixed(2)}
                </strong>
                <span className="metric-sub mono">Avg R:R 1 : {m.avgRewardRisk.toFixed(2)}</span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Maximum Drawdown</span>
                <strong className="metric-value mono text-down">
                  -₹{m.maxDrawdownRs.toLocaleString('en-IN')}
                </strong>
                <span className="metric-sub mono">-{m.maxDrawdownPct.toFixed(2)}% peak-to-trough</span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Average Profit / Loss</span>
                <strong className="metric-value mono" style={{ fontSize: 13 }}>
                  <span className="text-up">+₹{m.avgProfit.toLocaleString('en-IN')}</span> /{' '}
                  <span className="text-down">-₹{m.avgLoss.toLocaleString('en-IN')}</span>
                </strong>
                <span className="metric-sub mono">Gross P&amp;L: ₹{m.grossPnl.toLocaleString('en-IN')}</span>
              </div>

              <div className="metric-box">
                <span className="metric-label">Expectancy (₹ / R)</span>
                <strong className={`metric-value mono ${m.expectancyRs >= 0 ? 'text-up' : 'text-down'}`}>
                  {m.expectancyRs >= 0 ? '+' : ''}₹{m.expectancyRs.toLocaleString('en-IN')}
                </strong>
                <span className="metric-sub mono">
                  {m.expectancyR >= 0 ? '+' : ''}{m.expectancyR.toFixed(2)}R per trade
                </span>
              </div>
            </div>
          </Card>

          {/* Backtest Equity Curve */}
          <EquityCurveChart
            title={`Backtest Equity Curve — ${currentResult.config.symbol} (${currentResult.config.timeframe})`}
            points={currentResult.equityCurve}
            startingCapital={currentResult.config.initialCapital}
            maxDrawdownRs={m.maxDrawdownRs}
            maxDrawdownPct={m.maxDrawdownPct}
          />

          {/* Phase 7B: Signal Outcome Table (Setup | Signal | SL first | TP1 | TP2 | TP3 | No touch + MFE/MAE) */}
          <SignalOutcomeTable
            setupSummary={currentResult.setupSummary}
            outcomes={currentResult.outcomes}
            policyNote={currentResult.policyNote}
            ambiguousBarsCount={m.ambiguousBarsCount}
          />
        </>
      )}
    </div>
  );
};
