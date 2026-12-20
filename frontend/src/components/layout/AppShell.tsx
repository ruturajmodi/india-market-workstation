import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Briefcase,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Compass,
  Filter,
  FlaskConical,
  Grid2x2,
  Layers,
  LayoutDashboard,
  Menu,
  Newspaper,
  Settings,
  X,
} from 'lucide-react';
import { APP_CONFIG, NAVIGATION_ITEMS } from '../../config/appConfig';
import { PwaLifecycleState } from '../../hooks/usePwaLifecycle';
import { ApiHealthSnapshot, MarketSessionInfo } from '../../types/market';
import { NavRouteId } from '../../types/navigation';
import { ThemeMode, TradingMode } from '../../types/preferences';
import { InAppToastHost } from './InAppToastHost';
import { PwaBanners } from './PwaBanners';
import { TopMarketBar } from './TopMarketBar';

const ROUTE_ICONS: Record<NavRouteId, React.ReactNode> = {
  dashboard: <LayoutDashboard size={17} />,
  markets: <Compass size={17} />,
  heatmap: <Grid2x2 size={17} />,
  scanner: <Filter size={17} />,
  analysis: <CandlestickChart size={17} />,
  signals: <Activity size={17} />,
  auto_trading: <Bot size={17} />,
  positions: <Briefcase size={17} />,
  options: <Layers size={17} />,
  backtesting: <FlaskConical size={17} />,
  news: <Newspaper size={17} />,
  analytics: <BarChart3 size={17} />,
  settings: <Settings size={17} />,
};

interface AppShellProps {
  activeRoute: NavRouteId;
  onSelectRoute: (route: NavRouteId) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  sessionInfo: MarketSessionInfo;
  apiHealth: ApiHealthSnapshot;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
  tradingMode: TradingMode;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isOnline: boolean;
  pwa: PwaLifecycleState;
  unreadAlertsCount?: number;
  onOpenAlerts?: () => void;
  tickerSlot?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeRoute,
  onSelectRoute,
  sidebarCollapsed,
  onToggleSidebar,
  sessionInfo,
  apiHealth,
  checkingHealth,
  onRefreshHealth,
  tradingMode,
  theme,
  onToggleTheme,
  isOnline,
  pwa,
  unreadAlertsCount,
  onOpenAlerts,
  tickerSlot,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentNav = NAVIGATION_ITEMS.find((item) => item.id === activeRoute) || NAVIGATION_ITEMS[0];
  const mobilePrimaryItems = NAVIGATION_ITEMS.filter((item) => item.mobilePrimary);

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`} aria-label="Primary Navigation">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <img src="./favicon.svg" alt="Workstation Logo" width={26} height={26} />
            {!sidebarCollapsed ? (
              <div style={{ minWidth: 0 }}>
                <span className="brand-title">{APP_CONFIG.shortName}</span>
                <span className="brand-sub">NSE · BSE · F&amp;O</span>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAVIGATION_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-btn ${activeRoute === item.id ? 'active' : ''}`}
              onClick={() => onSelectRoute(item.id)}
              title={sidebarCollapsed ? item.label : undefined}
            >
              {ROUTE_ICONS[item.id]}
              {!sidebarCollapsed ? (
                <>
                  <span>{item.label}</span>
                  {item.phase > APP_CONFIG.currentPhase ? (
                    <span className="phase-tag">P{item.phase}</span>
                  ) : null}
                </>
              ) : null}
            </button>
          ))}
        </nav>

        {!sidebarCollapsed ? (
          <div className="sidebar-footer">
            <div className="mono">v{APP_CONFIG.version}</div>
            <div>Personal Workstation</div>
          </div>
        ) : null}
      </aside>

      {/* Main Column */}
      <div className="workspace-column">
        <TopMarketBar
          pageTitle={currentNav.label}
          sessionInfo={sessionInfo}
          apiHealth={apiHealth}
          checkingHealth={checkingHealth}
          onRefreshHealth={onRefreshHealth}
          tradingMode={tradingMode}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onOpenSettings={() => onSelectRoute('settings')}
          unreadAlertsCount={unreadAlertsCount}
          onOpenAlerts={onOpenAlerts}
        />
        {tickerSlot}
        <PwaBanners isOnline={isOnline} pwa={pwa} />
        <main className="main-content">{children}</main>
        <InAppToastHost />
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        {mobilePrimaryItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-item ${activeRoute === item.id ? 'active' : ''}`}
            onClick={() => {
              onSelectRoute(item.id);
              setMobileMenuOpen(false);
            }}
          >
            {ROUTE_ICONS[item.id]}
            <span>{item.shortLabel}</span>
          </button>
        ))}
        <button
          type="button"
          className={`mobile-nav-item ${mobileMenuOpen ? 'active' : ''}`}
          onClick={() => setMobileMenuOpen((v) => !v)}
        >
          <Menu size={17} />
          <span>All (13)</span>
        </button>
      </nav>

      {/* Mobile Full 12-Menu Drawer */}
      {mobileMenuOpen ? (
        <div
          className="mobile-drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="mobile-drawer-sheet">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <strong style={{ fontSize: 15 }}>Workstation Modules</strong>
                <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {sessionInfo.istDateFormatted} · {sessionInfo.istTimeFormatted}
                </div>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mobile-menu-grid">
              {NAVIGATION_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-btn ${activeRoute === item.id ? 'active' : ''}`}
                  style={{ border: '1px solid var(--border-subtle)' }}
                  onClick={() => {
                    onSelectRoute(item.id);
                    setMobileMenuOpen(false);
                  }}
                >
                  {ROUTE_ICONS[item.id]}
                  <span style={{ fontSize: 13 }}>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
