import { StockUniverseTier } from '../types/market';

export interface NseSectorMeta {
  id: string;
  symbol: string;
  name: string;
  weight: number;
}

export interface NseStockMeta {
  symbol: string;
  name: string;
  sectorId: string;
  isFno: boolean;
  universes: StockUniverseTier[];
  weight: number;
  avgVolume: number;
  marketCapCr?: number;
}

export const NSE_SECTORS: NseSectorMeta[] = [
  { id: 'BANK', symbol: 'BANK NIFTY', name: 'NIFTY BANK', weight: 22 },
  { id: 'IT', symbol: 'NIFTY IT', name: 'NIFTY IT', weight: 16 },
  { id: 'FIN_SERV', symbol: 'FINNIFTY', name: 'NIFTY FINANCIAL SERVICES', weight: 15 },
  { id: 'ENERGY', symbol: 'NIFTY ENERGY', name: 'NIFTY ENERGY', weight: 12 },
  { id: 'AUTO', symbol: 'NIFTY AUTO', name: 'NIFTY AUTO', weight: 9 },
  { id: 'FMCG', symbol: 'NIFTY FMCG', name: 'NIFTY FMCG', weight: 9 },
  { id: 'PHARMA', symbol: 'NIFTY PHARMA', name: 'NIFTY PHARMA', weight: 8 },
  { id: 'METAL', symbol: 'NIFTY METAL', name: 'NIFTY METAL', weight: 7 },
  { id: 'INFRA', symbol: 'NIFTY INFRA', name: 'NIFTY INFRA', weight: 7 },
  { id: 'PSU_BANK', symbol: 'NIFTY PSU BANK', name: 'NIFTY PSU BANK', weight: 6 },
  { id: 'REALTY', symbol: 'NIFTY REALTY', name: 'NIFTY REALTY', weight: 5 },
  { id: 'MEDIA', symbol: 'NIFTY MEDIA', name: 'NIFTY MEDIA', weight: 4 },
];

export const NSE_STOCKS: NseStockMeta[] = [
  // BANK
  { symbol: 'HDFCBANK', name: 'HDFC Bank', sectorId: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 11.4, avgVolume: 14500000, marketCapCr: 1380000 },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', sectorId: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 8.6, avgVolume: 12800000, marketCapCr: 945000 },
  { symbol: 'KOTAKBANK', name: 'Kotak Mahindra Bank', sectorId: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 3.1, avgVolume: 4600000, marketCapCr: 365000 },
  { symbol: 'AXISBANK', name: 'Axis Bank', sectorId: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 3.3, avgVolume: 7900000, marketCapCr: 362000 },
  { symbol: 'INDUSINDBK', name: 'IndusInd Bank', sectorId: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.4, avgVolume: 5100000, marketCapCr: 82000 },
  { symbol: 'AUBANK', name: 'AU Small Finance Bank', sectorId: 'BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 2400000, marketCapCr: 48000 },

  // PSU BANK
  { symbol: 'SBIN', name: 'State Bank of India', sectorId: 'PSU_BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.5, avgVolume: 15200000, marketCapCr: 765000 },
  { symbol: 'BANKBARODA', name: 'Bank of Baroda', sectorId: 'PSU_BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.7, avgVolume: 11200000, marketCapCr: 132000 },
  { symbol: 'PNB', name: 'Punjab National Bank', sectorId: 'PSU_BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.5, avgVolume: 24500000, marketCapCr: 118000 },
  { symbol: 'CANBK', name: 'Canara Bank', sectorId: 'PSU_BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 16800000, marketCapCr: 94000 },

  // FINANCIAL SERVICES
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance', sectorId: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 3.4, avgVolume: 1350000, marketCapCr: 445000 },
  { symbol: 'BAJAJFINSV', name: 'Bajaj Finserv', sectorId: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.1, avgVolume: 1900000, marketCapCr: 278000 },
  { symbol: 'JIOFIN', name: 'Jio Financial Services', sectorId: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.9, avgVolume: 16400000, marketCapCr: 205000 },
  { symbol: 'SHRIRAMFIN', name: 'Shriram Finance', sectorId: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.5, avgVolume: 1800000, marketCapCr: 118000 },
  { symbol: 'SBILIFE', name: 'SBI Life Insurance', sectorId: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 1450000, marketCapCr: 152000 },
  { symbol: 'HDFCLIFE', name: 'HDFC Life Insurance', sectorId: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 2800000, marketCapCr: 142000 },

  // IT
  { symbol: 'TCS', name: 'Tata Consultancy Services', sectorId: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 5.8, avgVolume: 2400000, marketCapCr: 1540000 },
  { symbol: 'INFY', name: 'Infosys', sectorId: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 6.1, avgVolume: 7100000, marketCapCr: 795000 },
  { symbol: 'HCLTECH', name: 'HCL Technologies', sectorId: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.5, avgVolume: 2900000, marketCapCr: 512000 },
  { symbol: 'WIPRO', name: 'Wipro', sectorId: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.4, avgVolume: 8600000, marketCapCr: 315000 },
  { symbol: 'TECHM', name: 'Tech Mahindra', sectorId: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 2100000, marketCapCr: 168000 },
  { symbol: 'LTIM', name: 'LTIMindtree', sectorId: 'IT', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 520000, marketCapCr: 175000 },
  { symbol: 'PERSISTENT', name: 'Persistent Systems', sectorId: 'IT', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 640000, marketCapCr: 92000 },

  // ENERGY
  { symbol: 'RELIANCE', name: 'Reliance Industries', sectorId: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 9.4, avgVolume: 10800000, marketCapCr: 1785000 },
  { symbol: 'NTPC', name: 'NTPC', sectorId: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.3, avgVolume: 13500000, marketCapCr: 368000 },
  { symbol: 'ONGC', name: 'Oil & Natural Gas Corp', sectorId: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.9, avgVolume: 14200000, marketCapCr: 328000 },
  { symbol: 'POWERGRID', name: 'Power Grid Corp', sectorId: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.8, avgVolume: 11800000, marketCapCr: 298000 },
  { symbol: 'COALINDIA', name: 'Coal India', sectorId: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 8400000, marketCapCr: 258000 },
  { symbol: 'BPCL', name: 'Bharat Petroleum Corp', sectorId: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 7600000, marketCapCr: 134000 },

  // AUTO
  { symbol: 'M&M', name: 'Mahindra & Mahindra', sectorId: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.9, avgVolume: 2800000, marketCapCr: 386000 },
  { symbol: 'MARUTI', name: 'Maruti Suzuki India', sectorId: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.4, avgVolume: 480000, marketCapCr: 364000 },
  { symbol: 'TATAMOTORS', name: 'Tata Motors', sectorId: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.2, avgVolume: 12100000, marketCapCr: 295000 },
  { symbol: 'BAJAJ-AUTO', name: 'Bajaj Auto', sectorId: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 420000, marketCapCr: 256000 },
  { symbol: 'EICHERMOT', name: 'Eicher Motors', sectorId: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 560000, marketCapCr: 138000 },
  { symbol: 'HEROMOTOCO', name: 'Hero MotoCorp', sectorId: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 620000, marketCapCr: 94000 },

  // FMCG
  { symbol: 'ITC', name: 'ITC', sectorId: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.1, avgVolume: 13200000, marketCapCr: 585000 },
  { symbol: 'HINDUNILVR', name: 'Hindustan Unilever', sectorId: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.7, avgVolume: 1850000, marketCapCr: 562000 },
  { symbol: 'NESTLEIND', name: 'Nestle India', sectorId: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 740000, marketCapCr: 224000 },
  { symbol: 'BRITANNIA', name: 'Britannia Industries', sectorId: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 380000, marketCapCr: 122000 },
  { symbol: 'TATACONSUM', name: 'Tata Consumer Products', sectorId: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 1950000, marketCapCr: 98000 },
  { symbol: 'VBL', name: 'Varun Beverages', sectorId: 'FMCG', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 4600000, marketCapCr: 196000 },

  // PHARMA
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical', sectorId: 'PHARMA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.6, avgVolume: 2450000, marketCapCr: 438000 },
  { symbol: 'CIPLA', name: 'Cipla', sectorId: 'PHARMA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 1850000, marketCapCr: 124000 },
  { symbol: 'DRREDDY', name: 'Dr. Reddys Laboratories', sectorId: 'PHARMA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 1650000, marketCapCr: 108000 },
  { symbol: 'DIVISLAB', name: 'Divis Laboratories', sectorId: 'PHARMA', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 480000, marketCapCr: 158000 },
  { symbol: 'LUPIN', name: 'Lupin', sectorId: 'PHARMA', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 1200000, marketCapCr: 96000 },

  // METAL
  { symbol: 'TATASTEEL', name: 'Tata Steel', sectorId: 'METAL', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.1, avgVolume: 34200000, marketCapCr: 208000 },
  { symbol: 'JSWSTEEL', name: 'JSW Steel', sectorId: 'METAL', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.7, avgVolume: 2650000, marketCapCr: 236000 },
  { symbol: 'HINDALCO', name: 'Hindalco Industries', sectorId: 'METAL', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.5, avgVolume: 5800000, marketCapCr: 148000 },
  { symbol: 'VEDL', name: 'Vedanta', sectorId: 'METAL', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 11200000, marketCapCr: 184000 },
  { symbol: 'JINDALSTEL', name: 'Jindal Steel & Power', sectorId: 'METAL', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 1950000, marketCapCr: 98000 },

  // INFRA
  { symbol: 'LT', name: 'Larsen & Toubro', sectorId: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.3, avgVolume: 2450000, marketCapCr: 518000 },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', sectorId: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.5, avgVolume: 6400000, marketCapCr: 965000 },
  { symbol: 'ULTRACEMCO', name: 'UltraTech Cement', sectorId: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.0, avgVolume: 360000, marketCapCr: 342000 },
  { symbol: 'ADANIPORTS', name: 'Adani Ports & SEZ', sectorId: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 3400000, marketCapCr: 278000 },
  { symbol: 'SIEMENS', name: 'Siemens India', sectorId: 'INFRA', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 480000, marketCapCr: 262000 },

  // REALTY
  { symbol: 'DLF', name: 'DLF', sectorId: 'REALTY', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 4100000, marketCapCr: 212000 },
  { symbol: 'GODREJPROP', name: 'Godrej Properties', sectorId: 'REALTY', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 960000, marketCapCr: 82000 },
  { symbol: 'OBEROIRLTY', name: 'Oberoi Realty', sectorId: 'REALTY', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 680000, marketCapCr: 74000 },
  { symbol: 'LODHA', name: 'Macrotech Developers', sectorId: 'REALTY', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 1150000, marketCapCr: 132000 },

  // MEDIA
  { symbol: 'ZEEL', name: 'Zee Entertainment', sectorId: 'MEDIA', isFno: false, universes: ['NIFTY_500'], weight: 0.7, avgVolume: 9400000, marketCapCr: 13500 },
  { symbol: 'SUNTV', name: 'Sun TV Network', sectorId: 'MEDIA', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.8, avgVolume: 720000, marketCapCr: 28500 },
  { symbol: 'PVRINOX', name: 'PVR INOX', sectorId: 'MEDIA', isFno: false, universes: ['NIFTY_500'], weight: 0.6, avgVolume: 840000, marketCapCr: 14200 },
  { symbol: 'NAZARA', name: 'Nazara Technologies', sectorId: 'MEDIA', isFno: false, universes: ['NIFTY_500'], weight: 0.5, avgVolume: 560000, marketCapCr: 8400 },
];

export const NSE_STOCK_MAP: Record<string, NseStockMeta> = Object.fromEntries(
  NSE_STOCKS.map((s) => [s.symbol, s])
);

export const NSE_SECTOR_MAP: Record<string, NseSectorMeta> = Object.fromEntries(
  NSE_SECTORS.map((s) => [s.id, s])
);

export interface SpotIndexSpec {
  symbol: string;
  name: string;
  exchange: 'NSE' | 'BSE';
  sectorId: 'INDEX';
  sectorName: string;
  lotSize: number;
  strikeStep: number;
  isFno: true;
  universes: StockUniverseTier[];
}

export const SPOT_INDEX_UNIVERSE: SpotIndexSpec[] = [
  {
    symbol: 'NIFTY 50',
    name: 'NIFTY 50 Spot Index',
    exchange: 'NSE',
    sectorId: 'INDEX',
    sectorName: 'SPOT INDEX',
    lotSize: 75,
    strikeStep: 50,
    isFno: true,
    universes: ['SPOT_INDICES', 'NIFTY_50'],
  },
  {
    symbol: 'BANK NIFTY',
    name: 'BANK NIFTY Spot Index',
    exchange: 'NSE',
    sectorId: 'INDEX',
    sectorName: 'SPOT INDEX',
    lotSize: 30,
    strikeStep: 100,
    isFno: true,
    universes: ['SPOT_INDICES', 'NIFTY_50'],
  },
  {
    symbol: 'SENSEX',
    name: 'BSE SENSEX Spot Index',
    exchange: 'BSE',
    sectorId: 'INDEX',
    sectorName: 'SPOT INDEX',
    lotSize: 20,
    strikeStep: 100,
    isFno: true,
    universes: ['SPOT_INDICES', 'NIFTY_50'],
  },
  {
    symbol: 'FINNIFTY',
    name: 'NIFTY FIN SERVICE Spot Index',
    exchange: 'NSE',
    sectorId: 'INDEX',
    sectorName: 'SPOT INDEX',
    lotSize: 65,
    strikeStep: 50,
    isFno: true,
    universes: ['SPOT_INDICES'],
  },
  {
    symbol: 'MIDCAP NIFTY',
    name: 'NIFTY MIDCAP SELECT Spot Index',
    exchange: 'NSE',
    sectorId: 'INDEX',
    sectorName: 'SPOT INDEX',
    lotSize: 120,
    strikeStep: 25,
    isFno: true,
    universes: ['SPOT_INDICES'],
  },
];

export const SPOT_INDEX_MAP: Record<string, SpotIndexSpec> = Object.fromEntries(
  SPOT_INDEX_UNIVERSE.map((idx) => [idx.symbol, idx])
);

export function isSpotIndexSymbol(symbol: string): boolean {
  const s = (symbol || '').toUpperCase().trim();
  return Boolean(SPOT_INDEX_MAP[s]) || s === 'INDIA VIX' || s === 'GIFT NIFTY';
}
