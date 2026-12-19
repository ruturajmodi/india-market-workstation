import dotenv from 'dotenv';

dotenv.config();

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  allowedOrigins: string[];
  frontendAppUrl: string;
  cacheTtlSeconds: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  defaultProvider: 'upstox' | 'yahoo';
  defaultBrokerId: 'upstox' | 'fyers';
  brokerOrderTimeoutMs: number;
  upstox: {
    apiKey: string;
    apiSecret: string;
    redirectUri: string;
    accessToken: string;
  };
  fyers: {
    appId: string;
    secretId: string;
    redirectUri: string;
    accessToken: string;
  };
  enableYahooFallback: boolean;
  enableNseOptionChainFallback: boolean;
  enableNewsFeeds: boolean;
  notifications: {
    telegramBotToken: string;
    telegramChatId: string;
    customWebhookUrl: string;
  };
  enableLiveTrading: boolean;
}

const rawOrigins = process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173';

export const serverConfig: ServerConfig = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  allowedOrigins: rawOrigins.split(',').map((o) => o.trim()).filter(Boolean),
  frontendAppUrl: (process.env.FRONTEND_APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS || 15),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 120),
  defaultProvider: process.env.DEFAULT_DATA_PROVIDER === 'yahoo' ? 'yahoo' : 'upstox',
  defaultBrokerId: process.env.DEFAULT_BROKER_ID === 'fyers' ? 'fyers' : 'upstox',
  brokerOrderTimeoutMs: Math.max(2000, Number(process.env.BROKER_ORDER_TIMEOUT_MS || 8000)),
  upstox: {
    apiKey: process.env.UPSTOX_API_KEY || '',
    apiSecret: process.env.UPSTOX_API_SECRET || '',
    redirectUri: process.env.UPSTOX_REDIRECT_URI || '',
    accessToken: process.env.UPSTOX_ACCESS_TOKEN || '',
  },
  fyers: {
    appId: process.env.FYERS_APP_ID || '',
    secretId: process.env.FYERS_SECRET_ID || '',
    redirectUri: process.env.FYERS_REDIRECT_URI || '',
    accessToken: process.env.FYERS_ACCESS_TOKEN || '',
  },
  enableYahooFallback: process.env.ENABLE_YAHOO_FALLBACK === 'true',
  enableNseOptionChainFallback: process.env.ENABLE_NSE_OPTION_CHAIN_FALLBACK === 'true',
  enableNewsFeeds: process.env.ENABLE_NEWS_FEEDS !== 'false',
  notifications: {
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
    telegramChatId: process.env.TELEGRAM_CHAT_ID || '',
    customWebhookUrl: process.env.CUSTOM_WEBHOOK_URL || '',
  },
  enableLiveTrading: process.env.ENABLE_LIVE_TRADING === 'true',
};
