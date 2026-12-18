export type NewsCategory =
  | 'STOCKS'
  | 'POLICIES'
  | 'RBI'
  | 'COMING_UP'
  | 'CORPORATE_RESULTS'
  | 'ECONOMIC_EVENTS'
  | 'GLOBAL_MARKETS';

export interface NewsArticle {
  id: string;
  headline: string;
  source: string;
  publishedAt: string;
  category: NewsCategory;
  relevantSymbols: string[];
  relevantSector: string | null;
  url: string;
}

export interface NewsFeedResponse {
  available: boolean;
  provider: string;
  lastUpdated: string;
  sourcesChecked: number;
  sourcesSucceeded: number;
  errors: string[];
  articles: NewsArticle[];
}

export type AlertRuleType =
  | 'PRICE'
  | 'PERCENT_MOVE'
  | 'VOLUME'
  | 'VWAP_BREAKOUT'
  | 'ORB'
  | 'EMA_CROSSOVER'
  | 'SUPPORT_RESISTANCE'
  | 'STRATEGY_SIGNAL'
  | 'POSITION_SL_TP';

export type AlertComparison = 'ABOVE' | 'BELOW' | 'CROSS_UP' | 'CROSS_DOWN' | 'ANY';

export type NotificationChannelId = 'in_app' | 'browser' | 'telegram' | 'webhook';

export interface AlertRule {
  id: string;
  name: string;
  type: AlertRuleType;
  symbol: string; // e.g. 'NIFTY 50', 'RELIANCE', or '*' for all tracked signals/positions
  comparison: AlertComparison;
  threshold: number; // Price ₹, % move, Vol ratio (x), S/R price ₹, or Min Quality Score
  channels: NotificationChannelId[];
  enabled: boolean;
  cooldownMinutes: number;
  triggerCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  notes?: string;
}

export interface AlertTriggerLog {
  id: string;
  ruleId: string;
  ruleName: string;
  type: AlertRuleType;
  symbol: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  channelsDelivered: string[];
  channelErrors: string[];
  triggeredAt: string;
  read: boolean;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  browserEnabled: boolean;
  telegramEnabled: boolean;
  webhookEnabled: boolean;
  muteOutsideMarketHours: boolean;
}

export interface InAppToastMessage {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  symbol?: string;
  timestamp: string;
}

export interface ServerNotifyChannelsStatus {
  telegram: { configured: boolean; note: string };
  webhook: { configured: boolean; note: string };
}
