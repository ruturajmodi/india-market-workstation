export interface FnoUnderlyingSpec {
  symbol: string;
  displayName: string;
  exchange: 'NSE' | 'BSE';
  kind: 'INDEX' | 'STOCK';
  lotSize: number;
  strikeStep: number;
  weeklyExpiryWeekday: number | null; // 0=Sun, 2=Tue, 4=Thu, null=monthly only
  upstoxKey: string;
}

/**
 * Central NSE/BSE F&O underlying registry (updated lot sizes & Tuesday NIFTY / Thursday SENSEX conventions).
 */
export const FNO_UNDERLYINGS: FnoUnderlyingSpec[] = [
  { symbol: 'NIFTY 50', displayName: 'NIFTY 50', exchange: 'NSE', kind: 'INDEX', lotSize: 75, strikeStep: 50, weeklyExpiryWeekday: 2, upstoxKey: 'NSE_INDEX|Nifty 50' },
  { symbol: 'BANK NIFTY', displayName: 'BANK NIFTY', exchange: 'NSE', kind: 'INDEX', lotSize: 30, strikeStep: 100, weeklyExpiryWeekday: null, upstoxKey: 'NSE_INDEX|Nifty Bank' },
  { symbol: 'SENSEX', displayName: 'BSE SENSEX', exchange: 'BSE', kind: 'INDEX', lotSize: 20, strikeStep: 100, weeklyExpiryWeekday: 4, upstoxKey: 'BSE_INDEX|SENSEX' },
  { symbol: 'FINNIFTY', displayName: 'NIFTY FIN SERVICE', exchange: 'NSE', kind: 'INDEX', lotSize: 65, strikeStep: 50, weeklyExpiryWeekday: null, upstoxKey: 'NSE_INDEX|Nifty Fin Service' },
  { symbol: 'MIDCAP NIFTY', displayName: 'MIDCAP SELECT', exchange: 'NSE', kind: 'INDEX', lotSize: 120, strikeStep: 25, weeklyExpiryWeekday: null, upstoxKey: 'NSE_INDEX|NIFTY MID SELECT' },
  { symbol: 'RELIANCE', displayName: 'Reliance Industries', exchange: 'NSE', kind: 'STOCK', lotSize: 500, strikeStep: 20, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE002A01018' },
  { symbol: 'HDFCBANK', displayName: 'HDFC Bank', exchange: 'NSE', kind: 'STOCK', lotSize: 550, strikeStep: 20, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE040A01034' },
  { symbol: 'ICICIBANK', displayName: 'ICICI Bank', exchange: 'NSE', kind: 'STOCK', lotSize: 700, strikeStep: 20, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE090A01021' },
  { symbol: 'SBIN', displayName: 'State Bank of India', exchange: 'NSE', kind: 'STOCK', lotSize: 750, strikeStep: 10, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE062A01020' },
  { symbol: 'INFY', displayName: 'Infosys', exchange: 'NSE', kind: 'STOCK', lotSize: 400, strikeStep: 20, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE009A01021' },
  { symbol: 'TCS', displayName: 'Tata Consultancy Services', exchange: 'NSE', kind: 'STOCK', lotSize: 175, strikeStep: 50, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE467B01029' },
  { symbol: 'BAJFINANCE', displayName: 'Bajaj Finance', exchange: 'NSE', kind: 'STOCK', lotSize: 125, strikeStep: 100, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE296A01024' },
  { symbol: 'TATASTEEL', displayName: 'Tata Steel', exchange: 'NSE', kind: 'STOCK', lotSize: 5500, strikeStep: 5, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE081A01020' },
  { symbol: 'LT', displayName: 'Larsen & Toubro', exchange: 'NSE', kind: 'STOCK', lotSize: 150, strikeStep: 50, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE018A01030' },
  { symbol: 'M&M', displayName: 'Mahindra & Mahindra', exchange: 'NSE', kind: 'STOCK', lotSize: 200, strikeStep: 50, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE101A01026' },
  { symbol: 'AXISBANK', displayName: 'Axis Bank', exchange: 'NSE', kind: 'STOCK', lotSize: 625, strikeStep: 20, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE238A01034' },
  { symbol: 'TATAMOTORS', displayName: 'Tata Motors', exchange: 'NSE', kind: 'STOCK', lotSize: 550, strikeStep: 10, weeklyExpiryWeekday: null, upstoxKey: 'NSE_EQ|INE155A01022' },
];

export const FNO_UNDERLYING_MAP: Record<string, FnoUnderlyingSpec> = Object.fromEntries(
  FNO_UNDERLYINGS.map((u) => [u.symbol, u])
);
