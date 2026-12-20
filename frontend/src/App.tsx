import React, { useCallback, useEffect, useState } from 'react';
import { NAVIGATION_ITEMS } from './config/appConfig';
import { useApiHealth } from './hooks/useApiHealth';
import { useLiveMarketTicker } from './hooks/useLiveMarketTicker';
import { useMarketSession } from './hooks/useMarketSession';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { usePreferences } from './hooks/usePreferences';
import { usePwaLifecycle } from './hooks/usePwaLifecycle';
import { indexedDbService } from './services/storage';
import { AppShell } from './components/layout/AppShell';
import { LiveTickerBar } from './components/layout/LiveTickerBar';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AutoTradingPage } from './pages/AutoTradingPage';
import { BacktestingPage } from './pages/BacktestingPage';
import { DashboardPage } from './pages/DashboardPage';
import { HeatmapPage } from './pages/HeatmapPage';
import { MarketsPage } from './pages/MarketsPage';
import { NewsEventsPage } from './pages/NewsEventsPage';
import { OptionsPage } from './pages/OptionsPage';
import { PhaseShellPage } from './pages/PhaseShellPage';
import { PositionsPage } from './pages/PositionsPage';
import { ScannerPage } from './pages/ScannerPage';
import { SettingsPage } from './pages/SettingsPage';
import { SignalsPage } from './pages/SignalsPage';
import { StockAnalysisPage } from './pages/StockAnalysisPage';
import { Timeframe } from './types/market';
import { NavRouteId } from './types/navigation';
import { TradingSignal } from './types/signals';
import { OrderPrefillPayload } from './types/trading';

export const App: React.FC = () => {
  const [activeRoute, setActiveRoute] = useState<NavRouteId>('dashboard');
  const [newsInitialTab, setNewsInitialTab] = useState<'news' | 'alerts'>('news');
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(0);
  const [analysisReturnRoute, setAnalysisReturnRoute] = useState<'scanner' | 'heatmap' | 'dashboard' | 'signals'>('heatmap');
  const [focusedSignal, setFocusedSignal] = useState<TradingSignal | null>(null);
  const [pendingOrderPrefill, setPendingOrderPrefill] = useState<OrderPrefillPayload | null>(null);
  const [pendingOptionSymbol, setPendingOptionSymbol] = useState<string | null>(null);
  const [analyticsBacktestId, setAnalyticsBacktestId] = useState<string | null>(null);

  const { preferences, updatePreferences, resetPreferences } = usePreferences();
  const sessionInfo = useMarketSession();
  const isOnline = useNetworkStatus();
  const pwa = usePwaLifecycle();
  const { health, checking, refresh } = useApiHealth();
  const extraLiveSymbols = React.useMemo(
    () => [preferences.activeChartSymbol, preferences.selectedAnalysisSymbol].filter(Boolean),
    [preferences.activeChartSymbol, preferences.selectedAnalysisSymbol]
  );
  const liveTicker = useLiveMarketTicker({
    enabled: preferences.liveTickerEnabled,
    intervalMs: preferences.liveTickIntervalMs,
    demoMode: preferences.demoModeEnabled,
    isOnline,
    activeProvider: preferences.activeProvider,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride,
    workerBaseUrl: preferences.workerBaseUrl,
    extraSymbols: extraLiveSymbols,
  });

  const handleCycleTickInterval = useCallback(() => {
    const next: 500 | 1000 | 2000 | 5000 =
      preferences.liveTickIntervalMs === 500
        ? 1000
        : preferences.liveTickIntervalMs === 1000
        ? 2000
        : preferences.liveTickIntervalMs === 2000
        ? 5000
        : 500;
    updatePreferences({ liveTickIntervalMs: next });
  }, [preferences.liveTickIntervalMs, updatePreferences]);

  useEffect(() => {
    void indexedDbService
      .getAlertHistory()
      .then((logs) => setUnreadAlertsCount(logs.filter((l) => !l.read).length))
      .catch(() => undefined);
  }, []);

  const currentNav = NAVIGATION_ITEMS.find((item) => item.id === activeRoute) || NAVIGATION_ITEMS[0];

  const handleOpenStockAnalysis = useCallback(
    (symbol: string, source: 'scanner' | 'heatmap' | 'dashboard' = 'heatmap', tf?: Timeframe) => {
      setFocusedSignal(null);
      updatePreferences({
        selectedAnalysisSymbol: symbol,
        ...(tf ? { defaultTimeframe: tf } : {}),
      });
      setAnalysisReturnRoute(source);
      setActiveRoute('analysis');
    },
    [updatePreferences]
  );

  const handleOpenSignalChart = useCallback(
    (signal: TradingSignal) => {
      setFocusedSignal(signal);
      updatePreferences({
        selectedAnalysisSymbol: signal.symbol,
        defaultTimeframe: signal.signalTimeframe,
      });
      setAnalysisReturnRoute('signals');
      setActiveRoute('analysis');
    },
    [updatePreferences]
  );

  const handlePaperTradePrefill = useCallback((prefill: OrderPrefillPayload) => {
    setPendingOrderPrefill(prefill);
    setActiveRoute('positions');
  }, []);

  const handleOpenOptionChain = useCallback((symbol: string) => {
    setPendingOptionSymbol(symbol);
    setActiveRoute('options');
  }, []);

  const handleInspectBacktestInAnalytics = useCallback((runId: string) => {
    setAnalyticsBacktestId(runId);
    setActiveRoute('analytics');
  }, []);

  const handlePaperTradeSignal = useCallback(
    (signal: TradingSignal) => {
      handlePaperTradePrefill({
        symbol: signal.symbol,
        side: signal.direction === 'BULLISH' ? 'BUY' : 'SELL',
        marketPrice: signal.entryPrice,
        stopLoss: signal.stopLoss,
        target1: signal.target1,
        target2: signal.target2,
        target3: signal.target3,
        strategyName: signal.strategyName,
        strategyId: signal.strategyId,
        signalId: signal.id,
        timeframe: signal.signalTimeframe,
      });
    },
    [handlePaperTradePrefill]
  );

  const renderPage = () => {
    if (activeRoute === 'dashboard') {
      return (
        <DashboardPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          sessionInfo={sessionInfo}
          apiHealth={health}
          isOnline={isOnline}
          liveTicks={liveTicker.ticksBySymbol}
          wsStreaming={liveTicker.wsStreaming}
          onCycleTickInterval={handleCycleTickInterval}
          onOpenStockAnalysis={(sym) => handleOpenStockAnalysis(sym, 'dashboard')}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'markets') {
      return (
        <MarketsPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          sessionInfo={sessionInfo}
          isOnline={isOnline}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'heatmap') {
      return (
        <HeatmapPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          apiHealth={health}
          isOnline={isOnline}
          onOpenStockAnalysis={(sym) => handleOpenStockAnalysis(sym, 'heatmap')}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'scanner') {
      return (
        <ScannerPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          apiHealth={health}
          isOnline={isOnline}
          onOpenStockAnalysis={(sym, src) => handleOpenStockAnalysis(sym, src)}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'signals') {
      return (
        <SignalsPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          sessionInfo={sessionInfo}
          apiHealth={health}
          isOnline={isOnline}
          onOpenSignalChart={handleOpenSignalChart}
          onPaperTradeSignal={handlePaperTradeSignal}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'options') {
      return (
        <OptionsPage
          initialUnderlying={pendingOptionSymbol}
          onClearInitialUnderlying={() => setPendingOptionSymbol(null)}
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          apiHealth={health}
          isOnline={isOnline}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'auto_trading') {
      return (
        <AutoTradingPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          sessionInfo={sessionInfo}
          apiHealth={health}
          isOnline={isOnline}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'positions') {
      return (
        <PositionsPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          sessionInfo={sessionInfo}
          isOnline={isOnline}
          pendingOrderPrefill={pendingOrderPrefill}
          onClearOrderPrefill={() => setPendingOrderPrefill(null)}
          onOpenStockChart={(sym, tf) => handleOpenStockAnalysis(sym, 'dashboard', tf)}
        />
      );
    }

    if (activeRoute === 'analysis') {
      return (
        <StockAnalysisPage
          symbol={preferences.selectedAnalysisSymbol}
          returnRoute={analysisReturnRoute}
          focusedSignal={focusedSignal}
          onClearFocusedSignal={() => setFocusedSignal(null)}
          sessionInfo={sessionInfo}
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          isOnline={isOnline}
          liveTicks={liveTicker.ticksBySymbol}
          wsStreaming={liveTicker.wsStreaming}
          onCycleTickInterval={handleCycleTickInterval}
          onPaperTrade={handlePaperTradePrefill}
          onOpenOptionChain={handleOpenOptionChain}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'backtesting') {
      return (
        <BacktestingPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          apiHealth={health}
          isOnline={isOnline}
          onInspectInAnalytics={handleInspectBacktestInAnalytics}
          onNavigate={setActiveRoute}
        />
      );
    }

    if (activeRoute === 'news') {
      return (
        <NewsEventsPage
          initialTab={newsInitialTab}
          preferences={preferences}
          sessionInfo={sessionInfo}
          isOnline={isOnline}
          onSelectStock={(sym) => handleOpenStockAnalysis(sym, 'dashboard')}
          onNavigate={setActiveRoute}
          onUnreadCountChange={setUnreadAlertsCount}
        />
      );
    }

    if (activeRoute === 'analytics') {
      return (
        <AnalyticsPage
          initialBacktestRunId={analyticsBacktestId}
          onClearInitialBacktestRunId={() => setAnalyticsBacktestId(null)}
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
        />
      );
    }

    if (activeRoute === 'settings') {
      return (
        <SettingsPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          onResetPreferences={resetPreferences}
          apiHealth={health}
          checkingHealth={checking}
          onRefreshHealth={() => void refresh()}
          sessionInfo={sessionInfo}
          isOnline={isOnline}
          pwa={pwa}
          onNavigate={setActiveRoute}
        />
      );
    }

    return (
      <PhaseShellPage
        navItem={currentNav}
        onReturnToDashboard={() => setActiveRoute('dashboard')}
      />
    );
  };

  return (
    <AppShell
      activeRoute={activeRoute}
      onSelectRoute={(route) => {
        if (route === 'news') setNewsInitialTab('news');
        setActiveRoute(route);
      }}
      sidebarCollapsed={preferences.sidebarCollapsed}
      onToggleSidebar={() => updatePreferences({ sidebarCollapsed: !preferences.sidebarCollapsed })}
      sessionInfo={sessionInfo}
      apiHealth={health}
      checkingHealth={checking}
      onRefreshHealth={() => void refresh()}
      tradingMode={preferences.tradingMode}
      theme={preferences.theme}
      onToggleTheme={() =>
        updatePreferences({ theme: preferences.theme === 'light' ? 'dark' : 'light' })
      }
      isOnline={isOnline}
      pwa={pwa}
      unreadAlertsCount={unreadAlertsCount}
      onOpenAlerts={() => {
        setNewsInitialTab('alerts');
        setActiveRoute('news');
      }}
      tickerSlot={
        <LiveTickerBar
          symbols={liveTicker.tickerSymbols}
          ticksBySymbol={liveTicker.ticksBySymbol}
          enabled={preferences.liveTickerEnabled}
          intervalMs={preferences.liveTickIntervalMs}
          wsStreaming={liveTicker.wsStreaming}
          demoMode={preferences.demoModeEnabled}
          isOnline={isOnline}
          onToggleEnabled={() => updatePreferences({ liveTickerEnabled: !preferences.liveTickerEnabled })}
          onCycleInterval={handleCycleTickInterval}
          onSelectSymbol={(sym) => {
            if (activeRoute === 'dashboard') {
              updatePreferences({ activeChartSymbol: sym });
            } else {
              handleOpenStockAnalysis(sym, 'dashboard');
            }
          }}
        />
      }
    >
      {renderPage()}
    </AppShell>
  );
};

export default App;
