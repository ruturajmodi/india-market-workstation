import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Info,
  Lock,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { AUTO_TRADING_SUBMENU } from '../config/autoTradingConfig';
import { formatIstTimestamp } from '../config/marketHours';
import { useAutoTrading } from '../hooks/useAutoTrading';
import {
  AutoExecutionRecord,
  AutoTradingSubTab,
} from '../types/autoTrading';
import { ApiHealthSnapshot, MarketSessionInfo } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { PaperPosition } from '../types/trading';
import {
  computeTradingAnalytics,
  journalToAnalyticsRecords,
} from '../utils/analyticsEngine';
import { PerformanceBreakdowns } from '../components/analytics/PerformanceBreakdowns';
import { AutoTradingDashboard } from '../components/autoTrading/AutoTradingDashboard';
import { CapitalAllocationPanel } from '../components/autoTrading/CapitalAllocationPanel';
import { PriorityQueuePanel } from '../components/autoTrading/PriorityQueuePanel';
import { EntryExitValidationPanel } from '../components/autoTrading/EntryExitValidationPanel';
import { StrategyConfigPanel } from '../components/autoTrading/StrategyConfigPanel';
import { Card } from '../components/common/Card';
import { DataTable, DataTableColumn } from '../components/common/DataTable';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';
import { RiskManagementPanel } from '../components/positions/RiskManagementPanel';
import { indexedDbService } from '../services/storage';

interface AutoTradingPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  onNavigate: (route: NavRouteId) => void;
}

export const AutoTradingPage: React.FC<AutoTradingPageProps> = ({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  apiHealth,
  isOnline,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<AutoTradingSubTab>('dashboard');

  const auto = useAutoTrading({
    preferences,
    onUpdatePreferences,
    sessionInfo,
    isOnline,
  });

  const analytics = useMemo(
    () =>
      computeTradingAnalytics(
        journalToAnalyticsRecords(auto.journal),
        preferences.autoCapitalConfig.totalTradingCapital
      ),
    [auto.journal, preferences.autoCapitalConfig.totalTradingCapital]
  );

  const execLogCols: DataTableColumn<AutoExecutionRecord>[] = [
    {
      key: 'time',
      header: 'Time (IST)',
      render: (r) => <span className="mono" style={{ fontSize: 11 }}>{formatIstTimestamp(r.timestamp)}</span>,
    },
    {
      key: 'symbol',
      header: 'Symbol & Strategy',
      render: (r) => (
        <div>
          <strong>{r.symbol}</strong> · <span style={{ fontSize: 12 }}>{r.strategyName}</span>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {r.mode} · Priority {r.priorityScore} · Qty {r.quantity} @ ₹{r.entryPrice.toFixed(2)}
          </div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Controller Action',
      render: (r) => (
        <StatusBadge
          label={r.action.replace(/_/g, ' ')}
          tone={
            r.action === 'EXECUTED_PAPER'
              ? 'positive'
              : r.action === 'QUEUED_WAIT_POLICY'
              ? 'warning'
              : 'negative'
          }
        />
      ),
    },
    {
      key: 'reason',
      header: 'Decision Audit Reason',
      render: (r) => <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.reason}</span>,
    },
  ];

  const activePosCols: DataTableColumn<PaperPosition>[] = [
    {
      key: 'symbol',
      header: 'Instrument',
      render: (p) => (
        <div>
          <strong>{p.symbol}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {p.strategyName} · {p.timeframe} · {p.source}
          </div>
        </div>
      ),
    },
    {
      key: 'dir',
      header: 'Side / Qty',
      render: (p) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <StatusBadge label={p.direction} tone={p.direction === 'LONG' ? 'positive' : 'negative'} />
          <span className="mono">{p.openQuantity}</span>
        </div>
      ),
    },
    {
      key: 'entry',
      header: 'Entry / LTP',
      align: 'right',
      render: (p) => (
        <span className="mono">
          ₹{p.averageEntry.toFixed(2)} / <strong>₹{p.lastPrice.toFixed(2)}</strong>
        </span>
      ),
    },
    {
      key: 'sltp',
      header: 'SL / T1 / T2 / T3',
      align: 'right',
      render: (p) => (
        <span className="mono" style={{ fontSize: 11.5 }}>
          <span className="text-down">{p.stopLoss.toFixed(1)}</span> / {p.target1.toFixed(1)} /{' '}
          {p.target2.toFixed(1)} / {p.target3.toFixed(1)}
        </span>
      ),
    },
    {
      key: 'pnl',
      header: 'MTM P&L',
      align: 'right',
      render: (p) => (
        <span className={`mono ${p.unrealizedPnl >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {p.unrealizedPnl >= 0 ? '+' : ''}₹{p.unrealizedPnl.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'close',
      header: 'Action',
      align: 'right',
      render: (p) => (
        <button
          type="button"
          className="btn btn-sm btn-danger"
          onClick={() => void auto.closeOpenPositionManually(p.id)}
        >
          Square Off
        </button>
      ),
    },
  ];

  // Informational Paper-to-Live Readiness checks
  const readinessChecks = useMemo(() => {
    const minSample = 30;
    const uniqueDays = new Set(auto.journal.map((j) => j.exitTime.slice(0, 10))).size;
    return [
      {
        label: 'Adequate Paper Trade Sample (>= 30 closed trades)',
        passed: analytics.totalTrades >= minSample,
        detail: `${analytics.totalTrades} / ${minSample} closed paper trades logged.`,
      },
      {
        label: 'Forward-Testing Duration (>= 10 active trading days)',
        passed: uniqueDays >= 10,
        detail: `${uniqueDays} / 10 distinct trading sessions logged.`,
      },
      {
        label: 'Positive Net Expectancy After Statutory Costs',
        passed: analytics.totalTrades > 0 && analytics.expectancyRs > 0,
        detail: `Current expectancy: ₹${analytics.expectancyRs.toFixed(2)} / trade (${analytics.expectancyR}R).`,
      },
      {
        label: 'Controlled Maximum Drawdown (< 10% of capital)',
        passed: analytics.maxDrawdownPct < 10,
        detail: `Max drawdown: -${analytics.maxDrawdownPct.toFixed(2)}% (-₹${analytics.maxDrawdownRs.toLocaleString('en-IN')}).`,
      },
      {
        label: 'Central Execution Controller & WAIT Policy Verified',
        passed: preferences.autoCapitalConfig.operatingPolicy === 'WAIT',
        detail: `Max Simultaneous Positions = ${preferences.autoCapitalConfig.maxSimultaneousPositions}, Max Daily Entries = ${preferences.autoCapitalConfig.maxDailyCompletedEntries}.`,
      },
      {
        label: 'Live Broker Authentication & Explicit User Authorisation',
        passed: false,
        detail: 'Locked OFF by default in Phase 10 (controlled live preparation unlocks only in Phase 16).',
      },
    ];
  }, [analytics, auto.journal, preferences.autoCapitalConfig]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Toolbar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge
            label={preferences.demoModeEnabled ? 'DEMO DATA FEED' : `PROVIDER: ${preferences.activeProvider.toUpperCase()}`}
            tone={preferences.demoModeEnabled ? 'warning' : 'neutral'}
          />
          <StatusBadge label="PHASE 12 CAPITAL & PRIORITY ENGINE" tone="info" />
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Mode: {auto.safetyCheck.effectiveMode} · TF: {preferences.defaultTimeframe}
          </span>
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
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void auto.reload()}
            disabled={auto.loading}
          >
            <RefreshCw size={13} />
            Reload
          </button>
        </div>
      </div>

      {/* 10-Item Auto Trading Submenu (Horizontally Scrollable on Mobile) */}
      <div className="news-cat-scroll" role="tablist" aria-label="Auto Trading Submenu">
        {AUTO_TRADING_SUBMENU.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeSubTab === item.id}
            className={`filter-pill ${activeSubTab === item.id ? 'active' : ''}`}
            style={{ flexShrink: 0 }}
            onClick={() => setActiveSubTab(item.id)}
            title={item.description}
          >
            {item.order}. {item.label}
            {item.id === 'priority_queue' && auto.queue.length > 0 ? (
              <span className="mono" style={{ marginLeft: 5 }}>({auto.queue.length})</span>
            ) : null}
            {item.id === 'active_trades' && auto.openPositions.length > 0 ? (
              <span className="mono" style={{ marginLeft: 5 }}>({auto.openPositions.length})</span>
            ) : null}
          </button>
        ))}
      </div>

      {auto.notice ? (
        <div className="system-banner info" style={{ borderRadius: 8, border: '1px solid var(--status-info-border)' }}>
          <span>{auto.notice}</span>
          <button type="button" className="btn-icon" onClick={auto.clearNotice} aria-label="Dismiss notice">
            <X size={14} />
          </button>
        </div>
      ) : null}

      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO MODE ACTIVE:</strong> Central Execution Controller scans synthetic DEMO candles and executes simulated paper trades only. Live broker endpoints are never touched.
          </span>
        </div>
      ) : null}

      {/* 1. AUTO TRADING DASHBOARD */}
      {activeSubTab === 'dashboard' ? (
        <AutoTradingDashboard
          automationStatus={auto.automationStatus}
          autoTradingEnabled={preferences.autoTradingEnabled}
          effectiveMode={auto.safetyCheck.effectiveMode}
          enabledStrategies={preferences.autoStrategies.filter((s) => s.enabled)}
          openPositions={auto.openPositions}
          dailyCounter={auto.dailyCounter}
          capitalSnapshot={auto.capitalSnapshot}
          capitalConfig={preferences.autoCapitalConfig}
          realizedTodayNet={auto.todayStats.realizedTodayNet}
          unrealizedTotal={auto.todayStats.unrealizedTotal}
          rejectedTodayCount={auto.rejectedTodayCount}
          queue={auto.queue}
          apiHealth={apiHealth}
          brokerStatus={auto.brokerStatus}
          sessionInfo={sessionInfo}
          runningCycle={auto.runningCycle}
          onToggleAutomation={auto.toggleAutomation}
          onRunCycle={() => void auto.runCentralEvaluationCycle()}
          onClosePosition={(id) => void auto.closeOpenPositionManually(id)}
          onSelectSubTab={setActiveSubTab}
        />
      ) : null}

      {/* 2. PHASE 11 STRATEGY CONFIGURATION (8 Independent Strategies) */}
      {activeSubTab === 'strategies' ? (
        <StrategyConfigPanel
          strategies={preferences.autoStrategies}
          globalMaxDailyEntries={preferences.autoCapitalConfig.maxDailyCompletedEntries}
          scanSummaries={auto.strategySummaries}
          onChangeStrategies={(next) => onUpdatePreferences({ autoStrategies: next })}
        />
      ) : null}

      {/* 3. PHASE 11 ENTRY & EXIT RULES + 12-POINT SIGNAL VALIDATION INSPECTOR */}
      {activeSubTab === 'entry_exit' ? (
        <EntryExitValidationPanel
          capitalConfig={preferences.autoCapitalConfig}
          candidates={auto.evaluatedCandidates}
        />
      ) : null}

      {/* 4. PHASE 12 CAPITAL & TRADE ALLOCATION */}
      {activeSubTab === 'capital' ? (
        <CapitalAllocationPanel
          config={preferences.autoCapitalConfig}
          snapshot={auto.capitalSnapshot}
          weeklyLoss={auto.weeklyLoss}
          dailyCounter={auto.dailyCounter}
          dailyHistory={auto.dailyHistory}
          onChangeConfig={(next) => onUpdatePreferences({ autoCapitalConfig: next })}
        />
      ) : null}

      {/* 5. RISK MANAGEMENT (Reuses Phase 5 RiskManagementPanel cleanly) */}
      {activeSubTab === 'risk' ? (
        <RiskManagementPanel
          limits={preferences.riskLimits}
          guard={preferences.riskGuardState}
          onUpdateLimits={(next) => onUpdatePreferences({ riskLimits: next })}
          onUpdateGuard={(next) => onUpdatePreferences({ riskGuardState: next })}
          onResetPaperAccount={async () => {
            await indexedDbService.resetPaperAccountData();
            await auto.reload();
          }}
        />
      ) : null}

      {/* 6. ACTIVE AUTOMATED TRADES */}
      {activeSubTab === 'active_trades' ? (
        <Card
          title={`Active Automated & Paper Positions (${auto.openPositions.length})`}
          subtitle="Managed according to original entry strategy SL/Targets. Stronger queued signals never interrupt an open trade."
        >
          <DataTable
            columns={activePosCols}
            rows={auto.openPositions}
            rowKey={(p) => p.id}
            emptyTitle="No Active Open Positions"
            emptyDescription='Run a Central Evaluation Cycle from the Auto Trading Dashboard (with DEMO Data or connected live feed) to open an automated paper trade.'
          />
        </Card>
      ) : null}

      {/* 7. PHASE 12 TRADE PRIORITY QUEUE & ATOMIC EXECUTION LOCK */}
      {activeSubTab === 'priority_queue' ? (
        <PriorityQueuePanel
          queue={auto.queue}
          weights={preferences.autoCapitalConfig.priorityWeights}
          lockState={auto.lockState}
          runningCycle={auto.runningCycle}
          onChangeWeights={(nextWeights) =>
            onUpdatePreferences({
              autoCapitalConfig: {
                ...preferences.autoCapitalConfig,
                priorityWeights: nextWeights,
              },
            })
          }
          onRevalidateQueueNow={() => void auto.runCentralEvaluationCycle()}
          onClearQueue={() => void auto.clearQueue()}
          onClearUncertainLock={auto.clearUncertainLock}
        />
      ) : null}

      {/* 8. EXECUTION HISTORY */}
      {activeSubTab === 'execution_history' ? (
        <Card
          title={`Central Execution Controller Audit History (${auto.executionLog.length})`}
          subtitle="Persistent IndexedDB log of every automated entry, WAIT-policy hold, rejection, and queue expiry."
          headerRight={
            auto.executionLog.length > 0 ? (
              <button type="button" className="btn btn-sm" onClick={() => void auto.clearExecutionHistory()}>
                <Trash2 size={13} />
                Clear History
              </button>
            ) : null
          }
        >
          <DataTable
            columns={execLogCols}
            rows={auto.executionLog.slice(0, 60)}
            rowKey={(r) => r.id}
            emptyTitle="No Automated Executions Logged Yet"
            emptyDescription='Click "Run Central Cycle" on the Auto Trading Dashboard to log real controller decisions.'
          />
        </Card>
      ) : null}

      {/* 9. STRATEGY PERFORMANCE (Reuses Phase 7 Analytics Engine) */}
      {activeSubTab === 'performance' ? (
        auto.journal.length === 0 ? (
          <Card title="Strategy Performance Analytics">
            <EmptyState
              title="No Closed Automated Trades Yet"
              description="Close trades from Active Automated Trades or Positions to view strategy-wise win rate, profit factor, expectancy, and time-of-day breakdowns."
            />
          </Card>
        ) : (
          <PerformanceBreakdowns analytics={analytics} />
        )
      ) : null}

      {/* 10. PAPER-TO-LIVE READINESS */}
      {activeSubTab === 'readiness' ? (
        <Card
          title="Paper-to-Live Readiness Scorecard (Informational Only)"
          subtitle="Evaluates forward-testing sample size, net expectancy after costs, drawdown, and risk integrity. Live automated execution remains strictly disabled by default."
          headerRight={
            <StatusBadge label="LIVE AUTOMATION LOCKED" tone="warning" />
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {readinessChecks.map((chk, idx) => (
              <div key={idx} className={`audit-row ${chk.passed ? '' : ''}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12.5 }}>
                    {chk.passed ? (
                      <CheckCircle2 size={14} className="text-up" />
                    ) : idx === readinessChecks.length - 1 ? (
                      <Lock size={14} style={{ color: 'var(--status-warn)' }} />
                    ) : (
                      <XCircle size={14} className="text-down" />
                    )}
                    {chk.label}
                  </span>
                  <StatusBadge label={chk.passed ? 'MET' : 'PENDING'} tone={chk.passed ? 'positive' : 'neutral'} />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{chk.detail}</div>
              </div>
            ))}

            <div className="disclaimer-strip">
              <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Readiness metrics are informational only and never guarantee future profitability. Always verify broker &amp; SEBI/exchange requirements before enabling controlled live trading in Phase 16.
              </span>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
};
