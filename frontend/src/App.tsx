import React, { useCallback, useState } from 'react';
import { NAVIGATION_ITEMS } from './config/appConfig';
import { useApiHealth } from './hooks/useApiHealth';
import { useMarketSession } from './hooks/useMarketSession';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { usePreferences } from './hooks/usePreferences';
import { usePwaLifecycle } from './hooks/usePwaLifecycle';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { HeatmapPage } from './pages/HeatmapPage';
import { MarketsPage } from './pages/MarketsPage';
import { PhaseShellPage } from './pages/PhaseShellPage';
import { ScannerPage } from './pages/ScannerPage';
import { SettingsPage } from './pages/SettingsPage';
import { SignalsPage } from './pages/SignalsPage';
import { StockAnalysisPage } from './pages/StockAnalysisPage';
import { NavRouteId } from './types/navigation';
import { TradingSignal } from './types/signals';

export const App: React.FC = () => {
  const [activeRoute, setActiveRoute] = useState<NavRouteId>('dashboard');
  const [analysisReturnRoute, setAnalysisReturnRoute] = useState<'scanner' | 'heatmap' | 'dashboard' | 'signals'>('heatmap');
  const [focusedSignal, setFocusedSignal] = useState<TradingSignal | null>(null);
  const { preferences, updatePreferences, resetPreferences } = usePreferences();
  const sessionInfo = useMarketSession();
  const isOnline = useNetworkStatus();
  const pwa = usePwaLifecycle();
  const { health, checking, refresh } = useApiHealth();

  const currentNav = NAVIGATION_ITEMS.find((item) => item.id === activeRoute) || NAVIGATION_ITEMS[0];

  const handleOpenStockAnalysis = useCallback(
    (symbol: string, source: 'scanner' | 'heatmap' | 'dashboard' = 'heatmap') => {
      setFocusedSignal(null);
      updatePreferences({ selectedAnalysisSymbol: symbol });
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

  const renderPage = () => {
    if (activeRoute === 'dashboard') {
      return (
        <DashboardPage
          preferences={preferences}
          onUpdatePreferences={updatePreferences}
          sessionInfo={sessionInfo}
          apiHealth={health}
          isOnline={isOnline}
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
          onNavigate={setActiveRoute}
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
          onNavigate={setActiveRoute}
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
      onSelectRoute={setActiveRoute}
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
    >
      {renderPage()}
    </AppShell>
  );
};

export default App;
