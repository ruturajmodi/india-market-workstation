import React, { useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  RefreshCw,
  X,
} from 'lucide-react';
import { AUTO_TRADING_SUBMENU } from '../config/autoTradingConfig';
import { useAutoTrading } from '../hooks/useAutoTrading';
import { AutoTradingSubTab, PortfolioBacktestResult } from '../types/autoTrading';
import { ApiHealthSnapshot, MarketSessionInfo } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { ActivePaperTradesPanel } from '../components/autoTrading/ActivePaperTradesPanel';
import { AutoTradingDashboard } from '../components/autoTrading/AutoTradingDashboard';
import { ControlledLivePanel } from '../components/autoTrading/ControlledLivePanel';
import { PaperToLiveReadinessPanel } from '../components/autoTrading/PaperToLiveReadinessPanel';
import { StrategyPerformancePanel } from '../components/autoTrading/StrategyPerformancePanel';
import { ExecutionHistoryPanel } from '../components/autoTrading/ExecutionHistoryPanel';
import { CapitalAllocationPanel } from '../components/autoTrading/CapitalAllocationPanel';
import { PriorityQueuePanel } from '../components/autoTrading/PriorityQueuePanel';
import { EntryExitValidationPanel } from '../components/autoTrading/EntryExitValidationPanel';
import { StrategyConfigPanel } from '../components/autoTrading/StrategyConfigPanel';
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
  const [latestPortfolioBacktest, setLatestPortfolioBacktest] = useState<PortfolioBacktestResult | null>(null);
  const [readinessView, setReadinessView] = useState<'scorecard' | 'controlled_live'>('scorecard');

  const auto = useAutoTrading({
    preferences,
    onUpdatePreferences,
    sessionInfo,
    isOnline,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Toolbar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge
            label={preferences.demoModeEnabled ? 'DEMO DATA FEED' : `PROVIDER: ${preferences.activeProvider.toUpperCase()}`}
            tone={preferences.demoModeEnabled ? 'warning' : 'neutral'}
          />
          <StatusBadge label="PHASE 16 CONTROLLED LIVE PREPARATION" tone="info" />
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

      {/* 6. PHASE 13 ACTIVE AUTOMATED PAPER TRADES & SIMULATION DASHBOARD */}
      {activeSubTab === 'active_trades' ? (
        <ActivePaperTradesPanel
          openPositions={auto.openPositions}
          pendingOrders={auto.pendingOrders}
          queue={auto.queue}
          dailyCounter={auto.dailyCounter}
          capitalSnapshot={auto.capitalSnapshot}
          simConfig={preferences.paperSimConfig}
          autoTradingEnabled={preferences.autoTradingEnabled}
          onChangeSimConfig={(next) => onUpdatePreferences({ paperSimConfig: next })}
          onClosePosition={(id) => void auto.closeOpenPositionManually(id)}
          onCancelOrder={(id) => void auto.cancelAutomatedOrder(id)}
          onSimulateScenario={(id, sc) => void auto.simulatePaperScenario(id, sc)}
        />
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

      {/* 8. PHASE 13 EXECUTION HISTORY, 14-STATE LIFECYCLE & ORDER BOOK */}
      {activeSubTab === 'execution_history' ? (
        <ExecutionHistoryPanel
          executionLog={auto.executionLog}
          lifecycleLog={auto.lifecycleLog}
          orders={auto.orders}
          onCancelOrder={(id) => void auto.cancelAutomatedOrder(id)}
          onClearExecutionHistory={() => void auto.clearExecutionHistory()}
          onClearLifecycleHistory={() => void auto.clearLifecycleHistory()}
        />
      ) : null}

      {/* 9. PHASE 14 COMBINED PORTFOLIO BACKTEST & STRATEGY PERFORMANCE */}
      {activeSubTab === 'performance' ? (
        <StrategyPerformancePanel
          journal={auto.journal}
          capitalConfig={preferences.autoCapitalConfig}
          simConfig={preferences.paperSimConfig}
          defaultTimeframe={preferences.defaultTimeframe}
          demoModeEnabled={preferences.demoModeEnabled}
          activeProvider={preferences.activeProvider}
          isOnline={isOnline}
          onLatestBacktestChange={setLatestPortfolioBacktest}
        />
      ) : null}

      {/* 10. PHASE 14/16 PAPER-TO-LIVE READINESS & CONTROLLED LIVE TRADING ENVIRONMENT */}
      {activeSubTab === 'readiness' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="filter-pill-row" role="tablist" aria-label="Readiness and Controlled Live Views">
            <button
              type="button"
              role="tab"
              aria-selected={readinessView === 'scorecard'}
              className={`filter-pill ${readinessView === 'scorecard' ? 'active' : ''}`}
              onClick={() => setReadinessView('scorecard')}
            >
              7-Pillar Paper-to-Live Readiness (Informational)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={readinessView === 'controlled_live'}
              className={`filter-pill ${readinessView === 'controlled_live' ? 'active' : ''}`}
              onClick={() => setReadinessView('controlled_live')}
            >
              Controlled Live Trading Environment (Phase 16 · {preferences.liveModeConfig.enabled ? 'ACTIVE' : 'LOCKED'})
            </button>
          </div>

          {readinessView === 'scorecard' ? (
            <PaperToLiveReadinessPanel
              journal={auto.journal}
              executionLog={auto.executionLog}
              capitalConfig={preferences.autoCapitalConfig}
              riskGuard={preferences.riskGuardState}
              latestPortfolioBacktest={latestPortfolioBacktest}
            />
          ) : (
            <ControlledLivePanel
              liveConfig={preferences.liveModeConfig}
              brokerStatus={auto.brokerStatus}
              sessionInfo={sessionInfo}
              isOnline={isOnline}
              queue={auto.queue}
              onChangeLiveConfig={(next) => onUpdatePreferences({ liveModeConfig: next })}
            />
          )}
        </div>
      ) : null}
    </div>
  );
};
