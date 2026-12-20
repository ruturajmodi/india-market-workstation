import React from 'react';
import { Activity, Bell, Moon, RefreshCw, Sun } from 'lucide-react';
import { APP_CONFIG } from '../../config/appConfig';
import { ApiHealthSnapshot, MarketSessionInfo } from '../../types/market';
import { ThemeMode, TradingMode } from '../../types/preferences';
import { StatusBadge } from '../common/StatusBadge';

interface TopMarketBarProps {
  pageTitle: string;
  sessionInfo: MarketSessionInfo;
  apiHealth: ApiHealthSnapshot;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
  tradingMode: TradingMode;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  unreadAlertsCount?: number;
  onOpenAlerts?: () => void;
}

export const TopMarketBar: React.FC<TopMarketBarProps> = ({
  pageTitle,
  sessionInfo,
  apiHealth,
  checkingHealth,
  onRefreshHealth,
  tradingMode,
  theme,
  onToggleTheme,
  onOpenSettings,
  unreadAlertsCount = 0,
  onOpenAlerts,
}) => {
  const sessionTone =
    sessionInfo.session === 'OPEN'
      ? 'positive'
      : sessionInfo.session === 'PRE_OPEN' || sessionInfo.session === 'CLOSING'
      ? 'warning'
      : 'neutral';

  const healthTone =
    apiHealth.status === 'ONLINE'
      ? 'positive'
      : apiHealth.status === 'DEGRADED'
      ? 'warning'
      : 'negative';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="page-title-compact">{pageTitle}</span>
        <StatusBadge
          label={sessionInfo.label}
          tone={sessionTone}
          title={sessionInfo.detail}
        />
        <span className="mono hide-mobile" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {sessionInfo.istDateFormatted} · {sessionInfo.istTimeFormatted}
        </span>
      </div>

      <div className="topbar-right">
        <StatusBadge
          label={tradingMode === 'PAPER' ? 'PAPER MODE' : 'LIVE MODE'}
          tone={tradingMode === 'PAPER' ? 'info' : 'negative'}
          title="Paper trading is the default safe mode. Live trading stays disabled until explicitly authorized."
        />

        {onOpenAlerts ? (
          <button
            type="button"
            className="btn-icon alert-bell-btn"
            onClick={onOpenAlerts}
            title="Open Alerts & Notifications Center"
            aria-label="Open Alerts and Notifications Center"
          >
            <Bell size={15} />
            {unreadAlertsCount > 0 ? (
              <span className="alert-bell-badge mono">{unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}</span>
            ) : null}
          </button>
        ) : null}

        <button
          type="button"
          className="btn btn-sm hide-mobile"
          onClick={onOpenSettings}
          title={apiHealth.lastError || 'View API and provider health'}
        >
          <Activity size={13} />
          <span>API: {apiHealth.status}</span>
          {apiHealth.latencyMs !== null ? (
            <span className="mono" style={{ color: 'var(--text-muted)' }}>
              {apiHealth.latencyMs}ms
            </span>
          ) : null}
        </button>

        <button
          type="button"
          className="btn-icon"
          onClick={onRefreshHealth}
          disabled={checkingHealth}
          title="Check backend & provider status"
          aria-label="Check backend and provider status"
        >
          <RefreshCw size={15} className={checkingHealth ? 'icon-spin' : undefined} />
        </button>

        <button
          type="button"
          className="btn-icon"
          onClick={onToggleTheme}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          aria-label="Toggle color theme"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>

        <span className="hide-mobile" title={`Phase ${APP_CONFIG.currentPhase} active`}>
          <StatusBadge label={`Phase ${APP_CONFIG.currentPhase}`} tone={healthTone === 'positive' ? 'positive' : 'neutral'} />
        </span>
      </div>
    </header>
  );
};
