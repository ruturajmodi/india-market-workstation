import { OptionStrategyPresetId } from '../types/options';

export interface FnoUnderlyingSpec {
  symbol: string;
  displayName: string;
  exchange: 'NSE' | 'BSE';
  kind: 'INDEX' | 'STOCK';
  lotSize: number;
  strikeStep: number;
  weeklyExpiryWeekday: number | null; // 2=Tuesday (NIFTY), 4=Thursday (SENSEX), null=monthly
}

export const FNO_UNDERLYINGS: FnoUnderlyingSpec[] = [
  { symbol: 'NIFTY 50', displayName: 'NIFTY 50', exchange: 'NSE', kind: 'INDEX', lotSize: 75, strikeStep: 50, weeklyExpiryWeekday: 2 },
  { symbol: 'BANK NIFTY', displayName: 'BANK NIFTY', exchange: 'NSE', kind: 'INDEX', lotSize: 30, strikeStep: 100, weeklyExpiryWeekday: null },
  { symbol: 'SENSEX', displayName: 'BSE SENSEX', exchange: 'BSE', kind: 'INDEX', lotSize: 20, strikeStep: 100, weeklyExpiryWeekday: 4 },
  { symbol: 'FINNIFTY', displayName: 'NIFTY FIN SERVICE', exchange: 'NSE', kind: 'INDEX', lotSize: 65, strikeStep: 50, weeklyExpiryWeekday: null },
  { symbol: 'MIDCAP NIFTY', displayName: 'MIDCAP SELECT', exchange: 'NSE', kind: 'INDEX', lotSize: 120, strikeStep: 25, weeklyExpiryWeekday: null },
  { symbol: 'RELIANCE', displayName: 'Reliance Industries', exchange: 'NSE', kind: 'STOCK', lotSize: 500, strikeStep: 20, weeklyExpiryWeekday: null },
  { symbol: 'HDFCBANK', displayName: 'HDFC Bank', exchange: 'NSE', kind: 'STOCK', lotSize: 550, strikeStep: 20, weeklyExpiryWeekday: null },
  { symbol: 'ICICIBANK', displayName: 'ICICI Bank', exchange: 'NSE', kind: 'STOCK', lotSize: 700, strikeStep: 20, weeklyExpiryWeekday: null },
  { symbol: 'SBIN', displayName: 'State Bank of India', exchange: 'NSE', kind: 'STOCK', lotSize: 750, strikeStep: 10, weeklyExpiryWeekday: null },
  { symbol: 'INFY', displayName: 'Infosys', exchange: 'NSE', kind: 'STOCK', lotSize: 400, strikeStep: 20, weeklyExpiryWeekday: null },
  { symbol: 'TCS', displayName: 'Tata Consultancy Services', exchange: 'NSE', kind: 'STOCK', lotSize: 175, strikeStep: 50, weeklyExpiryWeekday: null },
  { symbol: 'BAJFINANCE', displayName: 'Bajaj Finance', exchange: 'NSE', kind: 'STOCK', lotSize: 125, strikeStep: 100, weeklyExpiryWeekday: null },
  { symbol: 'TATASTEEL', displayName: 'Tata Steel', exchange: 'NSE', kind: 'STOCK', lotSize: 5500, strikeStep: 5, weeklyExpiryWeekday: null },
  { symbol: 'LT', displayName: 'Larsen & Toubro', exchange: 'NSE', kind: 'STOCK', lotSize: 150, strikeStep: 50, weeklyExpiryWeekday: null },
  { symbol: 'M&M', displayName: 'Mahindra & Mahindra', exchange: 'NSE', kind: 'STOCK', lotSize: 200, strikeStep: 50, weeklyExpiryWeekday: null },
  { symbol: 'AXISBANK', displayName: 'Axis Bank', exchange: 'NSE', kind: 'STOCK', lotSize: 625, strikeStep: 20, weeklyExpiryWeekday: null },
  { symbol: 'TATAMOTORS', displayName: 'Tata Motors', exchange: 'NSE', kind: 'STOCK', lotSize: 550, strikeStep: 10, weeklyExpiryWeekday: null },
];

export const FNO_UNDERLYING_MAP: Record<string, FnoUnderlyingSpec> = Object.fromEntries(
  FNO_UNDERLYINGS.map((u) => [u.symbol, u])
);

export interface OptionStrategyPresetMeta {
  id: OptionStrategyPresetId;
  label: string;
  outlook: 'BULLISH' | 'BEARISH' | 'VOLATILE' | 'RANGE_BOUND';
  description: string;
}

export const OPTION_STRATEGY_PRESETS: OptionStrategyPresetMeta[] = [
  { id: 'LONG_CALL', label: 'Long Call', outlook: 'BULLISH', description: 'Buy ATM Call for defined-risk upside momentum.' },
  { id: 'LONG_PUT', label: 'Long Put', outlook: 'BEARISH', description: 'Buy ATM Put for defined-risk downside protection/move.' },
  { id: 'BULL_CALL_SPREAD', label: 'Bull Call Spread', outlook: 'BULLISH', description: 'Buy ATM Call + Sell OTM Call (debit spread).' },
  { id: 'BEAR_PUT_SPREAD', label: 'Bear Put Spread', outlook: 'BEARISH', description: 'Buy ATM Put + Sell OTM Put (debit spread).' },
  { id: 'BULL_PUT_SPREAD', label: 'Bull Put Spread', outlook: 'BULLISH', description: 'Sell ATM/OTM Put + Buy further OTM Put (credit spread).' },
  { id: 'BEAR_CALL_SPREAD', label: 'Bear Call Spread', outlook: 'BEARISH', description: 'Sell ATM/OTM Call + Buy further OTM Call (credit spread).' },
  { id: 'LONG_STRADDLE', label: 'Long Straddle', outlook: 'VOLATILE', description: 'Buy ATM Call + Buy ATM Put (profits from big move either way).' },
  { id: 'SHORT_STRADDLE', label: 'Short Straddle', outlook: 'RANGE_BOUND', description: 'Sell ATM Call + Sell ATM Put (collects theta in tight range).' },
  { id: 'LONG_STRANGLE', label: 'Long Strangle', outlook: 'VOLATILE', description: 'Buy OTM Call + Buy OTM Put (lower cost volatility expansion play).' },
  { id: 'SHORT_STRANGLE', label: 'Short Strangle', outlook: 'RANGE_BOUND', description: 'Sell OTM Call + Sell OTM Put (wider range credit play).' },
  { id: 'IRON_CONDOR', label: 'Iron Condor', outlook: 'RANGE_BOUND', description: 'Defined-risk short strangle hedged with outer wings.' },
  { id: 'IRON_BUTTERFLY', label: 'Iron Butterfly', outlook: 'RANGE_BOUND', description: 'Sell ATM Straddle + Buy protective OTM Call & Put wings.' },
];
