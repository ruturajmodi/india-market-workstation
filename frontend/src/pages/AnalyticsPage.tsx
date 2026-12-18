import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FlaskConical, RefreshCw } from 'lucide-react';
import { indexedDbService } from '../services/storage';
import { AnalyticsTradeRecord, BacktestRunResult } from '../types/backtesting';
import { UserPreferences } from '../types/preferences';
import { TradeJournalEntry } from '../types/trading';
import {
  backtestOutcomesToAnalyticsRecords,
  buildDemoAnalyticsSampleTrades,
  computeTradingAnalytics,
  journalToAnalyticsRecords,
} from '../utils/analyticsEngine';
import { EquityCurveChart } from '../components/analytics/EquityCurveChart';
import { PerformanceBreakdowns } from '../components/analytics/PerformanceBreakdowns';
import { PnlCalendarPanel } from '../components/analytics/PnlCalendarPanel';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';

type AnalyticsTab = 'overview' | 'calendar';

interface AnalyticsPageProps {
  initialBacktestRunId?: string | null;
  onClearInitialBacktestRunId?: () => void;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  initialBacktestRunId,
  onClearInitialBacktestRunId,
  preferences,
  onUpdatePreferences,
}) => {
  const [sourceId, setSourceId] = useState<string>(initialBacktestRunId || 'PAPER_JOURNAL');
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [journalEntries, setJournalEntries] = useState<TradeJournalEntry[]>([]);
  const [backtestRuns, setBacktestRuns] = useState<BacktestRunResult[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      await indexedDbService.initialize();
      const [jrn, runs] = await Promise.all([
        indexedDbService.getTradeJournal(),
        indexedDbService.getBacktestRuns(),
      ]);
      setJournalEntries(jrn);
      setBacktestRuns(runs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialBacktestRunId) {
      setSourceId(initialBacktestRunId);
      onClearInitialBacktestRunId?.();
    }
  }, [initialBacktestRunId, onClearInitialBacktestRunId]);

  const { trades, startingCapital, isDemoSample, sourceLabel } = useMemo((): {
    trades: AnalyticsTradeRecord[];
    startingCapital: number;
    isDemoSample: boolean;
    sourceLabel: string;
  } => {
    if (sourceId === 'PAPER_JOURNAL') {
      if (journalEntries.length > 0) {
        return {
          trades: journalToAnalyticsRecords(journalEntries),
          startingCapital: preferences.riskLimits.paperStartingCapital,
          isDemoSample: false,
          sourceLabel: `Paper Trade Journal (${journalEntries.length} exits)`,
        };
      }
      if (preferences.demoModeEnabled) {
        return {
          trades: buildDemoAnalyticsSampleTrades(),
          startingCapital: preferences.riskLimits.paperStartingCapital,
          isDemoSample: true,
          sourceLabel: 'DEMO Sample Journal (Preview)',
        };
      }
      return {
        trades: [],
        startingCapital: preferences.riskLimits.paperStartingCapital,
        isDemoSample: false,
        sourceLabel: 'Paper Trade Journal (0 exits)',
      };
    }

    const run = backtestRuns.find((r) => r.id === sourceId);
    if (run) {
      return {
        trades: backtestOutcomesToAnalyticsRecords(run.outcomes),
        startingCapital: run.config.initialCapital,
        isDemoSample: run.freshness === 'DEMO',
        sourceLabel: `Backtest: ${run.name}`,
      };
    }

    return {
      trades: [],
      startingCapital: preferences.riskLimits.paperStartingCapital,
      isDemoSample: false,
      sourceLabel: 'No Dataset Selected',
    };
  }, [sourceId, journalEntries, backtestRuns, preferences.riskLimits.paperStartingCapital, preferences.demoModeEnabled]);

  const analytics = useMemo(
    () => computeTradingAnalytics(trades, startingCapital),
    [trades, startingCapital]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Dataset Selector & Controls */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 'auto', minWidth: 240, padding: '6px 8px', fontWeight: 600 }}
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            aria-label="Analytics dataset source"
          >
            <option value="PAPER_JOURNAL">
              Paper Trade Journal ({journalEntries.length} recorded exits)
            </option>
            {backtestRuns.length > 0 ? (
              <optgroup label="Saved Backtest Runs">
                {backtestRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    Backtest: {r.name} ({r.metrics.totalTrades}T)
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>

          <StatusBadge
            label={isDemoSample ? 'DEMO SAMPLE' : sourceLabel}
            tone={isDemoSample ? 'warning' : 'info'}
          />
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

          <button type="button" className="btn btn-sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </div>

      {isDemoSample ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO ANALYTICS PREVIEW:</strong> Showing synthetic sample trade records because no real Paper Trade Journal exits exist yet (or a DEMO backtest is selected). Your IndexedDB journal remains untouched.
          </span>
        </div>
      ) : null}

      {/* Section Tabs */}
      <div className="filter-pill-row" role="tablist" aria-label="Analytics Views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`filter-pill ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          Performance Analytics &amp; Equity Curve
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'calendar'}
          className={`filter-pill ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveTab('calendar')}
        >
          P&amp;L Calendar (NSE Holidays &amp; Monthly Totals)
        </button>
      </div>

      {/* Top Performance KPIs */}
      <div className="signal-kpi-strip">
        <div className="metric-box">
          <span className="metric-label">Total Net P&amp;L</span>
          <strong className={`metric-value mono ${analytics.netPnl >= 0 ? 'text-up' : 'text-down'}`}>
            {analytics.netPnl >= 0 ? '+' : ''}₹{analytics.netPnl.toLocaleString('en-IN')}
          </strong>
          <span className="metric-sub mono">
            Ending Equity: ₹{analytics.endingEquity.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Win Rate &amp; Trades</span>
          <strong className="metric-value mono">{analytics.winRate.toFixed(1)}%</strong>
          <span className="metric-sub mono">
            {analytics.totalTrades} trades ({analytics.wins}W / {analytics.losses}L)
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Profit Factor / Expectancy</span>
          <strong className="metric-value mono">
            PF {analytics.profitFactor === null ? '∞' : analytics.profitFactor.toFixed(2)} ·{' '}
            {analytics.expectancyR >= 0 ? '+' : ''}{analytics.expectancyR}R
          </strong>
          <span className="metric-sub mono">
            Avg R:R 1 : {analytics.avgRewardRisk.toFixed(2)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Maximum Drawdown</span>
          <strong className="metric-value mono text-down">
            -₹{analytics.maxDrawdownRs.toLocaleString('en-IN')}
          </strong>
          <span className="metric-sub mono">-{analytics.maxDrawdownPct.toFixed(2)}% peak-to-trough</span>
        </div>
      </div>

      {activeTab === 'calendar' ? (
        <PnlCalendarPanel trades={trades} />
      ) : trades.length === 0 ? (
        <Card title="No Trading Data Recorded Yet">
          <EmptyState
            title="Analytics Awaiting Closed Trades"
            description='Close trades in Positions (Paper Trading), save a run in Backtesting, or toggle "Preview DEMO Data" to inspect the Equity Curve, Strategy/Symbol/Time-of-Day breakdowns, and P&L Calendar.'
          />
        </Card>
      ) : (
        <>
          <EquityCurveChart
            title={`Equity Curve — ${sourceLabel}`}
            points={analytics.equityCurve}
            startingCapital={startingCapital}
            maxDrawdownRs={analytics.maxDrawdownRs}
            maxDrawdownPct={analytics.maxDrawdownPct}
          />
          <PerformanceBreakdowns analytics={analytics} />
        </>
      )}
    </div>
  );
};
