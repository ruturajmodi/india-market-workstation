import {
  IndexCardConfig,
  IndicatorMeta,
  IndicatorSettings,
  ScannerFilterMeta,
  Timeframe,
  TopMoverPanelConfig,
} from '../types/market';
import { NavItem } from '../types/navigation';

export const APP_CONFIG = {
  appName: 'India Market Workstation',
  shortName: 'Market Desk',
  version: '2.1.0',
  currentPhase: 17,
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD-MM-YYYY',
  defaultApiBaseUrl: (
    import.meta.env.VITE_API_BASE_URL ||
    (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'http://localhost:4000'
      : '')
  ).replace(/\/$/, ''),
  requestTimeoutMs: 12000,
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

/**
 * Normalizes a user-entered Backend or Cloudflare Worker URL:
 * - Trims whitespace
 * - Auto-prepends http:// for localhost/127.0.0.1 or https:// for remote domains if protocol is omitted
 * - Strips trailing slashes
 */
export function normalizeEndpointUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let withProto = trimmed;
  if (!/^https?:\/\//i.test(withProto)) {
    const isLocal = /^(localhost|127\.0\.0\.1|192\.168\.|10\.)/i.test(withProto);
    withProto = `${isLocal ? 'http' : 'https'}://${withProto}`;
  }
  return withProto.replace(/\/+$/, '');
}

/**
 * Resolves the effective market/health API base URL:
 * 1. Explicit Node.js Backend API Base URL (if provided)
 * 2. Cloudflare Worker URL (enables full Worker-Only Mode with automatic Yahoo Finance fallback!)
 * 3. Build-time VITE_API_BASE_URL (if set) or http://localhost:4000 ONLY when running on localhost
 */
export function resolveEffectiveApiUrl(apiBaseUrlOverride: string, workerBaseUrl: string): string {
  const cleanApi = normalizeEndpointUrl(apiBaseUrlOverride);
  if (cleanApi) return cleanApi;

  const cleanWorker = normalizeEndpointUrl(workerBaseUrl);
  if (cleanWorker) return cleanWorker;

  const envUrl = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:4000';
    }
    return '';
  }

  return APP_CONFIG.defaultApiBaseUrl;
}

export const DEFAULT_INDICATOR_SETTINGS: IndicatorSettings = {
  rsiPeriod: 14,
  supertrendAtrPeriod: 10,
  supertrendMultiplier: 3,
  bbPeriod: 20,
  bbStdDev: 2,
  atrPeriod: 14,
};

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
  { id: 'SUPERTREND', label: 'Supertrend', shortLabel: 'Supertrend', placement: 'overlay', color: '#15803d', description: 'ATR x Multiplier trend following overlay' },
  { id: 'BB', label: 'Bollinger Bands', shortLabel: 'BB', placement: 'overlay', color: '#6366f1', description: 'SMA +/- Standard Deviation envelope' },
  { id: 'VOLUME', label: 'Volume', shortLabel: 'Volume', placement: 'overlay', color: '#64748b', description: 'Candle trading volume histogram' },
  { id: 'RSI', label: 'RSI', shortLabel: 'RSI', placement: 'oscillator', color: '#9333ea', description: 'Wilder Relative Strength Index' },
  { id: 'MACD', label: 'MACD (12, 26, 9)', shortLabel: 'MACD', placement: 'oscillator', color: '#2563eb', description: 'Moving Average Convergence Divergence' },
  { id: 'ATR', label: 'ATR', shortLabel: 'ATR', placement: 'oscillator', color: '#b45309', description: 'Wilder Average True Range volatility' },
];

export const SCANNER_FILTER_CATALOG: ScannerFilterMeta[] = [
  // VWAP
  { id: 'PRICE_ABOVE_VWAP', label: 'Price Above VWAP', category: 'VWAP', bias: 'BULLISH', description: 'Latest close is trading above IST session VWAP.' },
  { id: 'PRICE_BELOW_VWAP', label: 'Price Below VWAP', category: 'VWAP', bias: 'BEARISH', description: 'Latest close is trading below IST session VWAP.' },
  { id: 'PULLBACK_TO_VWAP', label: 'Pullback to VWAP', category: 'VWAP', bias: 'NEUTRAL', description: 'Price pulled back within 0.35% of session VWAP or wicked into VWAP.' },
  // EMA
  { id: 'EMA_8_13_BULL', label: 'EMA 8/13 Bullish Cross', category: 'EMA', bias: 'BULLISH', description: 'EMA 8 crossed above EMA 13 within the last 3 bars or freshly aligned.' },
  { id: 'EMA_8_13_BEAR', label: 'EMA 8/13 Bearish Cross', category: 'EMA', bias: 'BEARISH', description: 'EMA 8 crossed below EMA 13 within the last 3 bars or freshly aligned.' },
  { id: 'EMA_20_50_CROSS', label: 'EMA 20/50 Crossover', category: 'EMA', bias: 'NEUTRAL', description: 'Recent bullish or bearish EMA 20 / EMA 50 crossover within last 5 bars.' },
  { id: 'EMA_REJECTION', label: 'EMA Rejection', category: 'EMA', bias: 'NEUTRAL', description: 'Candle wicked into EMA 8/13/20 and rejected strongly back in trend direction.' },
  // ORB
  { id: 'ORB_BREAKOUT', label: 'ORB Breakout', category: 'ORB', bias: 'BULLISH', description: 'Price closed above the Opening Range High (ORH).' },
  { id: 'ORB_BREAKDOWN', label: 'ORB Breakdown', category: 'ORB', bias: 'BEARISH', description: 'Price closed below the Opening Range Low (ORL).' },
  // Volume
  { id: 'VOLUME_EXPANSION', label: 'Volume Expansion', category: 'VOLUME', bias: 'NEUTRAL', description: 'Latest bar volume exceeds 1.4x of the trailing 20-bar average.' },
  { id: 'UNUSUAL_VOLUME', label: 'Unusual Volume', category: 'VOLUME', bias: 'NEUTRAL', description: 'Daily traded volume exceeds 1.5x of baseline average daily volume.' },
  // Momentum & RS
  { id: 'RSI_STRENGTH', label: 'RSI Strength (>= 60)', category: 'MOMENTUM', bias: 'BULLISH', description: 'Wilder RSI(14) >= 60 showing sustained buying momentum.' },
  { id: 'RSI_WEAKNESS', label: 'RSI Weakness (<= 40)', category: 'MOMENTUM', bias: 'BEARISH', description: 'Wilder RSI(14) <= 40 showing sustained selling pressure.' },
  { id: 'RELATIVE_STRENGTH', label: 'Relative Strength', category: 'MOMENTUM', bias: 'BULLISH', description: 'Outperforming NIFTY 50 benchmark by at least +0.75%.' },
  { id: 'RELATIVE_WEAKNESS', label: 'Relative Weakness', category: 'MOMENTUM', bias: 'BEARISH', description: 'Underperforming NIFTY 50 benchmark by at least -0.75%.' },
  // Structure
  { id: 'RESISTANCE_BREAKOUT', label: 'Resistance Breakout', category: 'STRUCTURE', bias: 'BULLISH', description: 'Latest close broke above prior 20-bar structural resistance high.' },
  { id: 'SUPPORT_BREAKOUT', label: 'Support Breakdown', category: 'STRUCTURE', bias: 'BEARISH', description: 'Latest close broke below prior 20-bar structural support low.' },
  // Candlesticks
  { id: 'BULLISH_CANDLESTICK', label: 'Bullish Candlestick', category: 'CANDLESTICK', bias: 'BULLISH', description: 'Bullish Engulfing, Hammer / Pin Bar, or Strong Bullish Marubozu.' },
  { id: 'BEARISH_CANDLESTICK', label: 'Bearish Candlestick', category: 'CANDLESTICK', bias: 'BEARISH', description: 'Bearish Engulfing, Shooting Star, or Strong Bearish Marubozu.' },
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
    description: 'Multi-factor VWAP, EMA 8/13, ORB, volume expansion, candlestick and custom scanner.',
    mobilePrimary: true,
  },
  {
    id: 'analysis',
    label: 'Stock Analysis',
    shortLabel: 'Analysis',
    phase: 3,
    description: 'Dedicated symbol workstation with S/R overlays, drawings, risk/reward and playbooks.',
  },
  {
    id: 'signals',
    label: 'Trading Signals',
    shortLabel: 'Signals',
    phase: 4,
    description: 'Rule-based multi-strategy signal engine with transparent quality scoring and rejection logs.',
  },
  {
    id: 'auto_trading',
    label: 'Auto Trading',
    shortLabel: 'Auto',
    phase: 10,
    description: 'Centralised multi-strategy automated trading controller, WAIT-policy priority queue & capital allocation.',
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
