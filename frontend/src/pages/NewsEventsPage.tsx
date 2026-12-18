import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Newspaper, Settings } from 'lucide-react';
import { useAlertsManager } from '../hooks/useAlertsManager';
import { newsService } from '../services/newsService';
import { MarketSessionInfo } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { NewsFeedResponse } from '../types/newsAlerts';
import { UserPreferences } from '../types/preferences';
import { AlertsManagerSection } from '../components/news/AlertsManagerSection';
import { NewsFeedSection } from '../components/news/NewsFeedSection';

type NewsPageTab = 'news' | 'alerts';

interface NewsEventsPageProps {
  initialTab?: NewsPageTab;
  preferences: UserPreferences;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
  onSelectStock: (symbol: string) => void;
  onNavigate: (route: NavRouteId) => void;
  onUnreadCountChange?: (count: number) => void;
}

export const NewsEventsPage: React.FC<NewsEventsPageProps> = ({
  initialTab = 'news',
  preferences,
  sessionInfo,
  isOnline,
  onSelectStock,
  onNavigate,
  onUnreadCountChange,
}) => {
  const [activeTab, setActiveTab] = useState<NewsPageTab>(initialTab);
  const [feed, setFeed] = useState<NewsFeedResponse | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);

  const alerts = useAlertsManager({
    preferences,
    sessionInfo,
    isOnline,
  });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    onUnreadCountChange?.(alerts.unreadCount);
  }, [alerts.unreadCount, onUnreadCountChange]);

  const loadNews = useCallback(
    async (forceRefresh = false) => {
      setLoadingNews(true);
      try {
        const res = await newsService.fetchVerifiedNews({
          apiBaseUrl: preferences.apiBaseUrlOverride,
          workerBaseUrl: preferences.workerBaseUrl,
          forceRefresh,
        });
        setFeed(res);
      } finally {
        setLoadingNews(false);
      }
    },
    [preferences.apiBaseUrlOverride, preferences.workerBaseUrl]
  );

  useEffect(() => {
    void loadNews(false);
  }, [loadNews]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="dashboard-toolbar">
        <div className="filter-pill-row" role="tablist" aria-label="News & Alerts Sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'news'}
            className={`filter-pill ${activeTab === 'news' ? 'active' : ''}`}
            onClick={() => setActiveTab('news')}
          >
            <Newspaper size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            News &amp; Events ({feed?.articles.length ?? 0})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'alerts'}
            className={`filter-pill ${activeTab === 'alerts' ? 'active' : ''}`}
            onClick={() => setActiveTab('alerts')}
          >
            <Bell size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Alerts &amp; Notifications ({alerts.rules.filter((r) => r.enabled).length} Active
            {alerts.unreadCount > 0 ? ` · ${alerts.unreadCount} New` : ''})
          </button>
        </div>

        <button type="button" className="btn btn-sm" onClick={() => onNavigate('settings')}>
          <Settings size={13} />
          Notification Channels &amp; API
        </button>
      </div>

      {activeTab === 'news' ? (
        <NewsFeedSection
          feed={feed}
          loading={loadingNews}
          onRefresh={() => void loadNews(true)}
          onSelectStock={onSelectStock}
        />
      ) : (
        <AlertsManagerSection
          rules={alerts.rules}
          history={alerts.history}
          serverChannels={alerts.serverChannels}
          evaluating={alerts.evaluating}
          evalNotice={alerts.evalNotice}
          onAddRule={alerts.addRule}
          onToggleRule={alerts.toggleRule}
          onDeleteRule={alerts.deleteRule}
          onEvaluateNow={alerts.evaluateAllNow}
          onMarkAllRead={alerts.markAllRead}
          onClearHistory={alerts.clearHistory}
        />
      )}
    </div>
  );
};
