export interface InstrumentDefinition {
  symbol: string;
  displayName: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'GLOBAL';
  category: 'INDEX' | 'SECTOR' | 'EQUITY';
  upstoxKey: string | null;
  yahooSymbol: string | null;
}

export const INSTRUMENT_CATALOG: Record<string, InstrumentDefinition> = {
  'NIFTY 50': {
    symbol: 'NIFTY 50',
    displayName: 'NIFTY 50',
    exchange: 'NSE',
    category: 'INDEX',
    upstoxKey: 'NSE_INDEX|Nifty 50',
    yahooSymbol: '^NSEI',
  },
  'BANK NIFTY': {
    symbol: 'BANK NIFTY',
    displayName: 'BANK NIFTY',
    exchange: 'NSE',
    category: 'INDEX',
    upstoxKey: 'NSE_INDEX|Nifty Bank',
    yahooSymbol: '^NSEBANK',
  },
  SENSEX: {
    symbol: 'SENSEX',
    displayName: 'BSE SENSEX',
    exchange: 'BSE',
    category: 'INDEX',
    upstoxKey: 'BSE_INDEX|SENSEX',
    yahooSymbol: '^BSESN',
  },
  FINNIFTY: {
    symbol: 'FINNIFTY',
    displayName: 'NIFTY FIN SERVICE',
    exchange: 'NSE',
    category: 'INDEX',
    upstoxKey: 'NSE_INDEX|Nifty Fin Service',
    yahooSymbol: 'NIFTY_FIN_SERVICE.NS',
  },
  'MIDCAP NIFTY': {
    symbol: 'MIDCAP NIFTY',
    displayName: 'MIDCAP SELECT',
    exchange: 'NSE',
    category: 'INDEX',
    upstoxKey: 'NSE_INDEX|NIFTY MID SELECT',
    yahooSymbol: 'NIFTY_MID_SELECT.NS',
  },
  'INDIA VIX': {
    symbol: 'INDIA VIX',
    displayName: 'INDIA VIX',
    exchange: 'NSE',
    category: 'INDEX',
    upstoxKey: 'NSE_INDEX|India VIX',
    yahooSymbol: '^INDIAVIX',
  },
  'GIFT NIFTY': {
    symbol: 'GIFT NIFTY',
    displayName: 'GIFT NIFTY',
    exchange: 'GLOBAL',
    category: 'INDEX',
    upstoxKey: null,
    yahooSymbol: null,
  },
  // Sectoral Indices
  'NIFTY IT': {
    symbol: 'NIFTY IT',
    displayName: 'NIFTY IT',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty IT',
    yahooSymbol: '^CNXIT',
  },
  'NIFTY AUTO': {
    symbol: 'NIFTY AUTO',
    displayName: 'NIFTY AUTO',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty Auto',
    yahooSymbol: '^CNXAUTO',
  },
  'NIFTY PHARMA': {
    symbol: 'NIFTY PHARMA',
    displayName: 'NIFTY PHARMA',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty Pharma',
    yahooSymbol: '^CNXPHARMA',
  },
  'NIFTY FMCG': {
    symbol: 'NIFTY FMCG',
    displayName: 'NIFTY FMCG',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty FMCG',
    yahooSymbol: '^CNXFMCG',
  },
  'NIFTY METAL': {
    symbol: 'NIFTY METAL',
    displayName: 'NIFTY METAL',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty Metal',
    yahooSymbol: '^CNXMETAL',
  },
  'NIFTY ENERGY': {
    symbol: 'NIFTY ENERGY',
    displayName: 'NIFTY ENERGY',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty Energy',
    yahooSymbol: '^CNXENERGY',
  },
  'NIFTY REALTY': {
    symbol: 'NIFTY REALTY',
    displayName: 'NIFTY REALTY',
    exchange: 'NSE',
    category: 'SECTOR',
    upstoxKey: 'NSE_INDEX|Nifty Realty',
    yahooSymbol: '^CNXREALTY',
  },
  // Major Large-Cap Equities (for quick overview & symbol lookup)
  RELIANCE: {
    symbol: 'RELIANCE',
    displayName: 'Reliance Industries',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE002A01018',
    yahooSymbol: 'RELIANCE.NS',
  },
  HDFCBANK: {
    symbol: 'HDFCBANK',
    displayName: 'HDFC Bank',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE040A01034',
    yahooSymbol: 'HDFCBANK.NS',
  },
  ICICIBANK: {
    symbol: 'ICICIBANK',
    displayName: 'ICICI Bank',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE090A01021',
    yahooSymbol: 'ICICIBANK.NS',
  },
  INFY: {
    symbol: 'INFY',
    displayName: 'Infosys',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE009A01021',
    yahooSymbol: 'INFY.NS',
  },
  TCS: {
    symbol: 'TCS',
    displayName: 'Tata Consultancy Services',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE467B01029',
    yahooSymbol: 'TCS.NS',
  },
  SBIN: {
    symbol: 'SBIN',
    displayName: 'State Bank of India',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE062A01020',
    yahooSymbol: 'SBIN.NS',
  },
  LT: {
    symbol: 'LT',
    displayName: 'Larsen & Toubro',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE018A01030',
    yahooSymbol: 'LT.NS',
  },
  BHARTIARTL: {
    symbol: 'BHARTIARTL',
    displayName: 'Bharti Airtel',
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: 'NSE_EQ|INE397D01024',
    yahooSymbol: 'BHARTIARTL.NS',
  },
};

const ALIAS_MAP: Record<string, string> = {
  NIFTY: 'NIFTY 50',
  NIFTY50: 'NIFTY 50',
  BANKNIFTY: 'BANK NIFTY',
  'NIFTY BANK': 'BANK NIFTY',
  MIDCPNIFTY: 'MIDCAP NIFTY',
  INDIAVIX: 'INDIA VIX',
  GIFTNIFTY: 'GIFT NIFTY',
};

export function resolveInstrument(rawSymbol: string): InstrumentDefinition {
  const cleaned = rawSymbol.toUpperCase().trim();
  const canonical = ALIAS_MAP[cleaned] || cleaned;
  if (INSTRUMENT_CATALOG[canonical]) {
    return INSTRUMENT_CATALOG[canonical];
  }
  // Fallback for arbitrary NSE equities when using Yahoo (.NS)
  const yahooFallback = canonical.includes('.') || canonical.startsWith('^')
    ? canonical
    : `${canonical}.NS`;
  return {
    symbol: canonical,
    displayName: canonical,
    exchange: 'NSE',
    category: 'EQUITY',
    upstoxKey: null,
    yahooSymbol: yahooFallback,
  };
}

export const SECTOR_SYMBOLS = [
  'BANK NIFTY',
  'NIFTY IT',
  'NIFTY AUTO',
  'NIFTY PHARMA',
  'NIFTY FMCG',
  'NIFTY METAL',
  'NIFTY ENERGY',
  'NIFTY REALTY',
];

export const BREADTH_SAMPLE_SYMBOLS = [
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'INFY',
  'TCS',
  'SBIN',
  'LT',
  'BHARTIARTL',
];
