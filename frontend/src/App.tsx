import React, { useState } from 'react';
import { NAVIGATION_ITEMS } from './config/appConfig';
import { useApiHealth } from './hooks/useApiHealth';
import { useMarketSession } from './hooks/useMarketSession';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { usePreferences } from './hooks/usePreferences';
import { usePwaLifecycle } from './hooks/usePwaLifecycle';
import { AppShell } from './components/layout/AppShell';
import { PhaseShellPage } from './pages/PhaseShellPage';
import { SettingsPage } from './pages/SettingsPage';
import { SystemDiagnosticsPage } from './pages/SystemDiagnosticsPage';
import { NavRouteId } from './types/navigation';

export const App: React.FC = () => {
  const [activeRoute, setActiveRoute] = useState<NavRouteId>('dashboard');
  const { preferences, updatePreferences, resetPreferences } = usePreferences();
  const sessionInfo = useMarketSession();
  const isOnline = useNetworkStatus();
  const pwa = usePwaLifecycle();
  const { health, checking, refresh } = useApiHealth();

  const currentNav = NAVIGATION_ITEMS.find((item) => item.id === activeRoute) || NAVIGATION_ITEMS[0];

  const renderPage = () => {
    if (activeRoute === 'dashboard') {
      return (
        <SystemDiagnosticsPage
          sessionInfo={sessionInfo}
          apiHealth={health}
          checkingHealth={checking}
          onRefreshHealth={() => void refresh()}
          theme={preferences.theme}
          isOnline={isOnline}
          pwa={pwa}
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
          pwa={pwa}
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
