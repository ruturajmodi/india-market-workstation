import { IndexCardConfig, IndicatorMeta, Timeframe, TopMoverPanelConfig } from '../types/market';
import { NavItem } from '../types/navigation';

export const APP_CONFIG = {
  appName: 'India Market Workstation',
  shortName: 'Market Desk',
  version: '0.3.0-phase2',
  currentPhase: 2,
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD-MM-YYYY',
  defaultApiBaseUrl: (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000').replace(/\/$/, ''),
  requestTimeoutMs: 8000,
  maxRetryAttempts: 2,
  clientCacheTtlMs: 10000,
  healthPollIntervalMs: 30000,
  safety: {
    defaultTradingMode: 'PAPER' as const,
    liveTradingEnabledByDefault: false,
    allowOfflineStaleAsLive: false,
  },
  supportedTimeframes: ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1D', '1W', '1M'] as Timeframe[],
} as const;

export const DEFAULT_INDEX_CARDS: IndexCardConfig[] = [
  { id: 'idx-nifty50', symbol: 'NIFTY 50', label: 'NIFTY 50', exchange: 'NSE', order: 0 },
  { id: 'idx-banknifty', symbol: 'BANK NIFTY', label: 'BANK NIFTY', exchange: 'NSE', order: 1 },
  { id: 'idx-sensex', symbol: 'SENSEX', label: 'SENSEX', exchange: 'BSE', order: 2 },
  { id: 'idx-finnifty', symbol: 'FINNIFTY', label: 'FINNIFTY', exchange: 'NSE', order: 3 },
  { id: 'idx-midcap', symbol: 'MIDCAP NIFTY', label: 'MIDCAP NIFTY', exchange: 'NSE', order: 4 },
  { id: 'idx-indiavix', symbol: 'INDIA VIX', label: 'INDIA VIX', exchange: 'NSE', order: 5 },
  { id: 'idx-giftnifty', symbol: 'GIFT NIFTY', label: 'GIFT NIFTY', exchange: 'GLOBAL', order: 6 },
];

export const DEFAULT_TOP_MOVER_PANELS: TopMoverPanelConfig[] = [
  { id: 'gainers', label: 'Top Gainers', enabled: true, limit: 5, order: 0 },
  { id: 'losers', label: 'Top Losers', enabled: true, limit: 5, order: 1 },
  { id: 'volume', label: 'Highest Traded Volume', enabled: true, limit: 5, order: 2 },
  { id: 'value', label: 'Highest Traded Value', enabled: true, limit: 5, order: 3 },
  { id: 'unusual_volume', label: 'Unusual Volume', enabled: true, limit: 5, order: 4 },
  { id: 'rs_top', label: 'Top Relative Strength', enabled: true, limit: 5, order: 5 },
  { id: 'rs_weak', label: 'Top Relative Weakness', enabled: true, limit: 5, order: 6 },
];

export const AVAILABLE_INDEX_PRESETS: Array<{ symbol: string; label: string; exchange: IndexCardConfig['exchange'] }> = [
  { symbol: 'NIFTY 50', label: 'NIFTY 50', exchange: 'NSE' },
  { symbol: 'BANK NIFTY', label: 'BANK NIFTY', exchange: 'NSE' },
  { symbol: 'SENSEX', label: 'SENSEX', exchange: 'BSE' },
  { symbol: 'FINNIFTY', label: 'FINNIFTY', exchange: 'NSE' },
  { symbol: 'MIDCAP NIFTY', label: 'MIDCAP NIFTY', exchange: 'NSE' },
  { symbol: 'INDIA VIX', label: 'INDIA VIX', exchange: 'NSE' },
  { symbol: 'GIFT NIFTY', label: 'GIFT NIFTY', exchange: 'GLOBAL' },
  { symbol: 'NIFTY IT', label: 'NIFTY IT', exchange: 'NSE' },
  { symbol: 'NIFTY AUTO', label: 'NIFTY AUTO', exchange: 'NSE' },
  { symbol: 'NIFTY PHARMA', label: 'NIFTY PHARMA', exchange: 'NSE' },
  { symbol: 'NIFTY FMCG', label: 'NIFTY FMCG', exchange: 'NSE' },
  { symbol: 'NIFTY METAL', label: 'NIFTY METAL', exchange: 'NSE' },
  { symbol: 'NIFTY ENERGY', label: 'NIFTY ENERGY', exchange: 'NSE' },
  { symbol: 'NIFTY REALTY', label: 'NIFTY REALTY', exchange: 'NSE' },
  { symbol: 'NIFTY MEDIA', label: 'NIFTY MEDIA', exchange: 'NSE' },
  { symbol: 'NIFTY PSU BANK', label: 'NIFTY PSU BANK', exchange: 'NSE' },
  { symbol: 'NIFTY INFRA', label: 'NIFTY INFRA', exchange: 'NSE' },
];

export const INDICATOR_CATALOG: IndicatorMeta[] = [
  { id: 'VWAP', label: 'VWAP (IST Session)', shortLabel: 'VWAP', placement: 'overlay', color: '#7c3aed', description: 'Volume Weighted Average Price reset daily in IST' },
  { id: 'EMA8', label: 'EMA 8', shortLabel: 'EMA 8', placement: 'overlay', color: '#0284c7', description: '8-period Exponential Moving Average' },
  { id: 'EMA13', label: 'EMA 13', shortLabel: 'EMA 13', placement: 'overlay', color: '#ea580c', description: '13-period Exponential Moving Average' },
  { id: 'EMA20', label: 'EMA 20', shortLabel: 'EMA 20', placement: 'overlay', color: '#0d9488', description: '20-period Exponential Moving Average' },
  { id: 'EMA50', label: 'EMA 50', shortLabel: 'EMA 50', placement: 'overlay', color: '#d97706', description: '50-period Exponential Moving Average' },
  { id: 'EMA200', label: 'EMA 200', shortLabel: 'EMA 200', placement: 'overlay', color: '#475569', description: '200-period Exponential Moving Average' },
  { id: 'SUPERTREND', label: 'Supertrend (10, 3)', shortLabel: 'Supertrend', placement: 'overlay', color: '#15803d', description: 'ATR(10) x 3 trend following overlay' },
  { id: 'BB', label: 'Bollinger Bands (20, 2)', shortLabel: 'BB (20,2)', placement: 'overlay', color: '#6366f1', description: '20 SMA +/- 2 Standard Deviations' },
  { id: 'VOLUME', label: 'Volume', shortLabel: 'Volume', placement: 'overlay', color: '#64748b', description: 'Candle trading volume histogram' },
  { id: 'RSI', label: 'RSI (14)', shortLabel: 'RSI 14', placement: 'oscillator', color: '#9333ea', description: 'Wilder 14-period Relative Strength Index' },
  { id: 'MACD', label: 'MACD (12, 26, 9)', shortLabel: 'MACD', placement: 'oscillator', color: '#2563eb', description: 'Moving Average Convergence Divergence' },
  { id: 'ATR', label: 'ATR (14)', shortLabel: 'ATR 14', placement: 'oscillator', color: '#b45309', description: '14-period Average True Range volatility' },
];

export const NAVIGATION_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    phase: 1,
    description: 'Market overview, index strip, FII/DII flows, interactive chart and breadth summary.',
    mobilePrimary: true,
  },
  {
    id: 'markets',
    label: 'Markets',
    shortLabel: 'Markets',
    phase: 1,
    description: 'Broad NSE/BSE indices, GIFT NIFTY, India VIX, market breadth and session telemetry.',
  },
  {
    id: 'heatmap',
    label: 'Heatmap',
    shortLabel: 'Heatmap',
    phase: 2,
    description: 'Interactive NSE sectoral treemap, stock heatmaps and top movers drill-down.',
    mobilePrimary: true,
  },
  {
    id: 'scanner',
    label: 'Stock Scanner',
    shortLabel: 'Scanner',
    phase: 3,
    description: 'Multi-factor VWAP, EMA 8/13, ORB, volume expansion and relative strength scanner.',
  },
  {
    id: 'analysis',
    label: 'Stock Analysis',
    shortLabel: 'Analysis',
    phase: 2,
    description: 'Dedicated symbol workstation with multi-timeframe charts, S/R and scalping/intraday/swing playbooks.',
  },
  {
    id: 'signals',
    label: 'Trading Signals',
    shortLabel: 'Signals',
    phase: 4,
    description: 'Rule-based multi-strategy signal engine with transparent quality scoring and rejection logs.',
    mobilePrimary: true,
  },
  {
    id: 'positions',
    label: 'Positions',
    shortLabel: 'Positions',
    phase: 5,
    description: 'Broker-like Paper Trading terminal, risk limits, kill switch and future Live adapter.',
    mobilePrimary: true,
  },
  {
    id: 'options',
    label: 'Options',
    shortLabel: 'Options',
    phase: 6,
    description: 'NSE Option Chain, PCR, Max Pain, OI buildup, Greeks and multi-leg payoff builder.',
  },
  {
    id: 'backtesting',
    label: 'Backtesting',
    shortLabel: 'Backtest',
    phase: 7,
    description: 'Non-repainting strategy backtester with slippage, costs and SL/TP1/TP2/TP3 outcome tracking.',
  },
  {
    id: 'news',
    label: 'News & Events',
    shortLabel: 'News',
    phase: 8,
    description: 'Categorised market news, RBI/policy calendars, corporate results and alert channels.',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    shortLabel: 'Analytics',
    phase: 7,
    description: 'Trade journal analytics, equity curve, strategy breakdown and P&L calendar.',
  },
  {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Settings',
    phase: 0,
    description: 'Data providers, API health, diagnostics, theme, backup/restore and workstation configuration.',
  },
];
