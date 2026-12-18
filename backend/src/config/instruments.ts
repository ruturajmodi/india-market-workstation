export interface InstrumentDefinition {
  symbol: string;
  displayName: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'GLOBAL';
  category: 'INDEX' | 'SECTOR' | 'EQUITY';
  sector?: string;
  isFno?: boolean;
  universes?: Array<'NIFTY_50' | 'NIFTY_100' | 'NIFTY_200' | 'NIFTY_500'>;
  weight?: number;
  avgVolume?: number;
  upstoxKey: string | null;
  yahooSymbol: string | null;
}

export interface SectorCatalogItem {
  id: string;
  symbol: string;
  name: string;
  weight: number;
  upstoxKey: string | null;
  yahooSymbol: string | null;
}

export const NSE_SECTORS_CATALOG: SectorCatalogItem[] = [
  { id: 'BANK', symbol: 'BANK NIFTY', name: 'NIFTY BANK', weight: 22, upstoxKey: 'NSE_INDEX|Nifty Bank', yahooSymbol: '^NSEBANK' },
  { id: 'IT', symbol: 'NIFTY IT', name: 'NIFTY IT', weight: 16, upstoxKey: 'NSE_INDEX|Nifty IT', yahooSymbol: '^CNXIT' },
  { id: 'FIN_SERV', symbol: 'FINNIFTY', name: 'NIFTY FINANCIAL SERVICES', weight: 15, upstoxKey: 'NSE_INDEX|Nifty Fin Service', yahooSymbol: 'NIFTY_FIN_SERVICE.NS' },
  { id: 'ENERGY', symbol: 'NIFTY ENERGY', name: 'NIFTY ENERGY', weight: 12, upstoxKey: 'NSE_INDEX|Nifty Energy', yahooSymbol: '^CNXENERGY' },
  { id: 'AUTO', symbol: 'NIFTY AUTO', name: 'NIFTY AUTO', weight: 9, upstoxKey: 'NSE_INDEX|Nifty Auto', yahooSymbol: '^CNXAUTO' },
  { id: 'FMCG', symbol: 'NIFTY FMCG', name: 'NIFTY FMCG', weight: 9, upstoxKey: 'NSE_INDEX|Nifty FMCG', yahooSymbol: '^CNXFMCG' },
  { id: 'PHARMA', symbol: 'NIFTY PHARMA', name: 'NIFTY PHARMA', weight: 8, upstoxKey: 'NSE_INDEX|Nifty Pharma', yahooSymbol: '^CNXPHARMA' },
  { id: 'METAL', symbol: 'NIFTY METAL', name: 'NIFTY METAL', weight: 7, upstoxKey: 'NSE_INDEX|Nifty Metal', yahooSymbol: '^CNXMETAL' },
  { id: 'INFRA', symbol: 'NIFTY INFRA', name: 'NIFTY INFRA', weight: 7, upstoxKey: 'NSE_INDEX|Nifty Infra', yahooSymbol: '^CNXINFRA' },
  { id: 'PSU_BANK', symbol: 'NIFTY PSU BANK', name: 'NIFTY PSU BANK', weight: 6, upstoxKey: 'NSE_INDEX|Nifty PSU Bank', yahooSymbol: '^CNXPSUBANK' },
  { id: 'REALTY', symbol: 'NIFTY REALTY', name: 'NIFTY REALTY', weight: 5, upstoxKey: 'NSE_INDEX|Nifty Realty', yahooSymbol: '^CNXREALTY' },
  { id: 'MEDIA', symbol: 'NIFTY MEDIA', name: 'NIFTY MEDIA', weight: 4, upstoxKey: 'NSE_INDEX|Nifty Media', yahooSymbol: '^CNXMEDIA' },
];

export const NSE_EQUITY_UNIVERSE: InstrumentDefinition[] = [
  // BANK & PSU BANK
  { symbol: 'HDFCBANK', displayName: 'HDFC Bank', exchange: 'NSE', category: 'EQUITY', sector: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 11.4, avgVolume: 14500000, upstoxKey: 'NSE_EQ|INE040A01034', yahooSymbol: 'HDFCBANK.NS' },
  { symbol: 'ICICIBANK', displayName: 'ICICI Bank', exchange: 'NSE', category: 'EQUITY', sector: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 8.6, avgVolume: 12800000, upstoxKey: 'NSE_EQ|INE090A01021', yahooSymbol: 'ICICIBANK.NS' },
  { symbol: 'KOTAKBANK', displayName: 'Kotak Mahindra Bank', exchange: 'NSE', category: 'EQUITY', sector: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 3.1, avgVolume: 4600000, upstoxKey: 'NSE_EQ|INE237A01028', yahooSymbol: 'KOTAKBANK.NS' },
  { symbol: 'AXISBANK', displayName: 'Axis Bank', exchange: 'NSE', category: 'EQUITY', sector: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 3.3, avgVolume: 7900000, upstoxKey: 'NSE_EQ|INE238A01034', yahooSymbol: 'AXISBANK.NS' },
  { symbol: 'INDUSINDBK', displayName: 'IndusInd Bank', exchange: 'NSE', category: 'EQUITY', sector: 'BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.4, avgVolume: 5100000, upstoxKey: 'NSE_EQ|INE095A01012', yahooSymbol: 'INDUSINDBK.NS' },
  { symbol: 'AUBANK', displayName: 'AU Small Finance Bank', exchange: 'NSE', category: 'EQUITY', sector: 'BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 2400000, upstoxKey: 'NSE_EQ|INE949L01017', yahooSymbol: 'AUBANK.NS' },

  // PSU BANK
  { symbol: 'SBIN', displayName: 'State Bank of India', exchange: 'NSE', category: 'EQUITY', sector: 'PSU_BANK', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.5, avgVolume: 15200000, upstoxKey: 'NSE_EQ|INE062A01020', yahooSymbol: 'SBIN.NS' },
  { symbol: 'BANKBARODA', displayName: 'Bank of Baroda', exchange: 'NSE', category: 'EQUITY', sector: 'PSU_BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.7, avgVolume: 11200000, upstoxKey: 'NSE_EQ|INE028A01039', yahooSymbol: 'BANKBARODA.NS' },
  { symbol: 'PNB', displayName: 'Punjab National Bank', exchange: 'NSE', category: 'EQUITY', sector: 'PSU_BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.5, avgVolume: 24500000, upstoxKey: 'NSE_EQ|INE160A01022', yahooSymbol: 'PNB.NS' },
  { symbol: 'CANBK', displayName: 'Canara Bank', exchange: 'NSE', category: 'EQUITY', sector: 'PSU_BANK', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 16800000, upstoxKey: 'NSE_EQ|INE476A01022', yahooSymbol: 'CANBK.NS' },

  // FINANCIAL SERVICES
  { symbol: 'BAJFINANCE', displayName: 'Bajaj Finance', exchange: 'NSE', category: 'EQUITY', sector: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 3.4, avgVolume: 1350000, upstoxKey: 'NSE_EQ|INE296A01024', yahooSymbol: 'BAJFINANCE.NS' },
  { symbol: 'BAJAJFINSV', displayName: 'Bajaj Finserv', exchange: 'NSE', category: 'EQUITY', sector: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.1, avgVolume: 1900000, upstoxKey: 'NSE_EQ|INE918I01026', yahooSymbol: 'BAJAJFINSV.NS' },
  { symbol: 'JIOFIN', displayName: 'Jio Financial Services', exchange: 'NSE', category: 'EQUITY', sector: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.9, avgVolume: 16400000, upstoxKey: 'NSE_EQ|INE758E01017', yahooSymbol: 'JIOFIN.NS' },
  { symbol: 'SHRIRAMFIN', displayName: 'Shriram Finance', exchange: 'NSE', category: 'EQUITY', sector: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.5, avgVolume: 1800000, upstoxKey: 'NSE_EQ|INE721A01013', yahooSymbol: 'SHRIRAMFIN.NS' },
  { symbol: 'SBILIFE', displayName: 'SBI Life Insurance', exchange: 'NSE', category: 'EQUITY', sector: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 1450000, upstoxKey: 'NSE_EQ|INE123W01016', yahooSymbol: 'SBILIFE.NS' },
  { symbol: 'HDFCLIFE', displayName: 'HDFC Life Insurance', exchange: 'NSE', category: 'EQUITY', sector: 'FIN_SERV', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 2800000, upstoxKey: 'NSE_EQ|INE795G01014', yahooSymbol: 'HDFCLIFE.NS' },

  // IT
  { symbol: 'TCS', displayName: 'Tata Consultancy Services', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 5.8, avgVolume: 2400000, upstoxKey: 'NSE_EQ|INE467B01029', yahooSymbol: 'TCS.NS' },
  { symbol: 'INFY', displayName: 'Infosys', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 6.1, avgVolume: 7100000, upstoxKey: 'NSE_EQ|INE009A01021', yahooSymbol: 'INFY.NS' },
  { symbol: 'HCLTECH', displayName: 'HCL Technologies', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.5, avgVolume: 2900000, upstoxKey: 'NSE_EQ|INE860A01027', yahooSymbol: 'HCLTECH.NS' },
  { symbol: 'WIPRO', displayName: 'Wipro', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.4, avgVolume: 8600000, upstoxKey: 'NSE_EQ|INE075A01022', yahooSymbol: 'WIPRO.NS' },
  { symbol: 'TECHM', displayName: 'Tech Mahindra', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 2100000, upstoxKey: 'NSE_EQ|INE669C01036', yahooSymbol: 'TECHM.NS' },
  { symbol: 'LTIM', displayName: 'LTIMindtree', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 520000, upstoxKey: 'NSE_EQ|INE214T01019', yahooSymbol: 'LTIM.NS' },
  { symbol: 'PERSISTENT', displayName: 'Persistent Systems', exchange: 'NSE', category: 'EQUITY', sector: 'IT', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 640000, upstoxKey: 'NSE_EQ|INE262H01021', yahooSymbol: 'PERSISTENT.NS' },

  // ENERGY
  { symbol: 'RELIANCE', displayName: 'Reliance Industries', exchange: 'NSE', category: 'EQUITY', sector: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 9.4, avgVolume: 10800000, upstoxKey: 'NSE_EQ|INE002A01018', yahooSymbol: 'RELIANCE.NS' },
  { symbol: 'NTPC', displayName: 'NTPC', exchange: 'NSE', category: 'EQUITY', sector: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.3, avgVolume: 13500000, upstoxKey: 'NSE_EQ|INE733E01010', yahooSymbol: 'NTPC.NS' },
  { symbol: 'ONGC', displayName: 'Oil & Natural Gas Corp', exchange: 'NSE', category: 'EQUITY', sector: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.9, avgVolume: 14200000, upstoxKey: 'NSE_EQ|INE213A01029', yahooSymbol: 'ONGC.NS' },
  { symbol: 'POWERGRID', displayName: 'Power Grid Corp', exchange: 'NSE', category: 'EQUITY', sector: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.8, avgVolume: 11800000, upstoxKey: 'NSE_EQ|INE752E01010', yahooSymbol: 'POWERGRID.NS' },
  { symbol: 'COALINDIA', displayName: 'Coal India', exchange: 'NSE', category: 'EQUITY', sector: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 8400000, upstoxKey: 'NSE_EQ|INE522F01014', yahooSymbol: 'COALINDIA.NS' },
  { symbol: 'BPCL', displayName: 'Bharat Petroleum Corp', exchange: 'NSE', category: 'EQUITY', sector: 'ENERGY', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 7600000, upstoxKey: 'NSE_EQ|INE029A01011', yahooSymbol: 'BPCL.NS' },

  // AUTO
  { symbol: 'M&M', displayName: 'Mahindra & Mahindra', exchange: 'NSE', category: 'EQUITY', sector: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.9, avgVolume: 2800000, upstoxKey: 'NSE_EQ|INE101A01026', yahooSymbol: 'M&M.NS' },
  { symbol: 'MARUTI', displayName: 'Maruti Suzuki India', exchange: 'NSE', category: 'EQUITY', sector: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.4, avgVolume: 480000, upstoxKey: 'NSE_EQ|INE585B01010', yahooSymbol: 'MARUTI.NS' },
  { symbol: 'TATAMOTORS', displayName: 'Tata Motors', exchange: 'NSE', category: 'EQUITY', sector: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.2, avgVolume: 12100000, upstoxKey: 'NSE_EQ|INE155A01022', yahooSymbol: 'TATAMOTORS.NS' },
  { symbol: 'BAJAJ-AUTO', displayName: 'Bajaj Auto', exchange: 'NSE', category: 'EQUITY', sector: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 420000, upstoxKey: 'NSE_EQ|INE917I01010', yahooSymbol: 'BAJAJ-AUTO.NS' },
  { symbol: 'EICHERMOT', displayName: 'Eicher Motors', exchange: 'NSE', category: 'EQUITY', sector: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 560000, upstoxKey: 'NSE_EQ|INE066A01021', yahooSymbol: 'EICHERMOT.NS' },
  { symbol: 'HEROMOTOCO', displayName: 'Hero MotoCorp', exchange: 'NSE', category: 'EQUITY', sector: 'AUTO', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 620000, upstoxKey: 'NSE_EQ|INE158A01026', yahooSymbol: 'HEROMOTOCO.NS' },

  // FMCG
  { symbol: 'ITC', displayName: 'ITC', exchange: 'NSE', category: 'EQUITY', sector: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.1, avgVolume: 13200000, upstoxKey: 'NSE_EQ|INE154A01025', yahooSymbol: 'ITC.NS' },
  { symbol: 'HINDUNILVR', displayName: 'Hindustan Unilever', exchange: 'NSE', category: 'EQUITY', sector: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.7, avgVolume: 1850000, upstoxKey: 'NSE_EQ|INE030A01027', yahooSymbol: 'HINDUNILVR.NS' },
  { symbol: 'NESTLEIND', displayName: 'Nestle India', exchange: 'NSE', category: 'EQUITY', sector: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 740000, upstoxKey: 'NSE_EQ|INE239A01024', yahooSymbol: 'NESTLEIND.NS' },
  { symbol: 'BRITANNIA', displayName: 'Britannia Industries', exchange: 'NSE', category: 'EQUITY', sector: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 380000, upstoxKey: 'NSE_EQ|INE216A01030', yahooSymbol: 'BRITANNIA.NS' },
  { symbol: 'TATACONSUM', displayName: 'Tata Consumer Products', exchange: 'NSE', category: 'EQUITY', sector: 'FMCG', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 1950000, upstoxKey: 'NSE_EQ|INE192A01025', yahooSymbol: 'TATACONSUM.NS' },
  { symbol: 'VBL', displayName: 'Varun Beverages', exchange: 'NSE', category: 'EQUITY', sector: 'FMCG', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 4600000, upstoxKey: 'NSE_EQ|INE200M01039', yahooSymbol: 'VBL.NS' },

  // PHARMA
  { symbol: 'SUNPHARMA', displayName: 'Sun Pharmaceutical', exchange: 'NSE', category: 'EQUITY', sector: 'PHARMA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.6, avgVolume: 2450000, upstoxKey: 'NSE_EQ|INE044A01036', yahooSymbol: 'SUNPHARMA.NS' },
  { symbol: 'CIPLA', displayName: 'Cipla', exchange: 'NSE', category: 'EQUITY', sector: 'PHARMA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 1850000, upstoxKey: 'NSE_EQ|INE059A01026', yahooSymbol: 'CIPLA.NS' },
  { symbol: 'DRREDDY', displayName: 'Dr. Reddys Laboratories', exchange: 'NSE', category: 'EQUITY', sector: 'PHARMA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 1650000, upstoxKey: 'NSE_EQ|INE089A01031', yahooSymbol: 'DRREDDY.NS' },
  { symbol: 'DIVISLAB', displayName: 'Divis Laboratories', exchange: 'NSE', category: 'EQUITY', sector: 'PHARMA', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 480000, upstoxKey: 'NSE_EQ|INE361B01024', yahooSymbol: 'DIVISLAB.NS' },
  { symbol: 'LUPIN', displayName: 'Lupin', exchange: 'NSE', category: 'EQUITY', sector: 'PHARMA', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 1200000, upstoxKey: 'NSE_EQ|INE326A01037', yahooSymbol: 'LUPIN.NS' },

  // METAL
  { symbol: 'TATASTEEL', displayName: 'Tata Steel', exchange: 'NSE', category: 'EQUITY', sector: 'METAL', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.1, avgVolume: 34200000, upstoxKey: 'NSE_EQ|INE081A01020', yahooSymbol: 'TATASTEEL.NS' },
  { symbol: 'JSWSTEEL', displayName: 'JSW Steel', exchange: 'NSE', category: 'EQUITY', sector: 'METAL', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.7, avgVolume: 2650000, upstoxKey: 'NSE_EQ|INE019A01038', yahooSymbol: 'JSWSTEEL.NS' },
  { symbol: 'HINDALCO', displayName: 'Hindalco Industries', exchange: 'NSE', category: 'EQUITY', sector: 'METAL', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.5, avgVolume: 5800000, upstoxKey: 'NSE_EQ|INE038A01020', yahooSymbol: 'HINDALCO.NS' },
  { symbol: 'VEDL', displayName: 'Vedanta', exchange: 'NSE', category: 'EQUITY', sector: 'METAL', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.3, avgVolume: 11200000, upstoxKey: 'NSE_EQ|INE205A01025', yahooSymbol: 'VEDL.NS' },
  { symbol: 'JINDALSTEL', displayName: 'Jindal Steel & Power', exchange: 'NSE', category: 'EQUITY', sector: 'METAL', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 1950000, upstoxKey: 'NSE_EQ|INE749A01030', yahooSymbol: 'JINDALSTEL.NS' },

  // INFRA
  { symbol: 'LT', displayName: 'Larsen & Toubro', exchange: 'NSE', category: 'EQUITY', sector: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.3, avgVolume: 2450000, upstoxKey: 'NSE_EQ|INE018A01030', yahooSymbol: 'LT.NS' },
  { symbol: 'BHARTIARTL', displayName: 'Bharti Airtel', exchange: 'NSE', category: 'EQUITY', sector: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 4.5, avgVolume: 6400000, upstoxKey: 'NSE_EQ|INE397D01024', yahooSymbol: 'BHARTIARTL.NS' },
  { symbol: 'ULTRACEMCO', displayName: 'UltraTech Cement', exchange: 'NSE', category: 'EQUITY', sector: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 2.0, avgVolume: 360000, upstoxKey: 'NSE_EQ|INE481G01011', yahooSymbol: 'ULTRACEMCO.NS' },
  { symbol: 'ADANIPORTS', displayName: 'Adani Ports & SEZ', exchange: 'NSE', category: 'EQUITY', sector: 'INFRA', isFno: true, universes: ['NIFTY_50', 'NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 3400000, upstoxKey: 'NSE_EQ|INE742F01042', yahooSymbol: 'ADANIPORTS.NS' },
  { symbol: 'SIEMENS', displayName: 'Siemens India', exchange: 'NSE', category: 'EQUITY', sector: 'INFRA', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.2, avgVolume: 480000, upstoxKey: 'NSE_EQ|INE003A01024', yahooSymbol: 'SIEMENS.NS' },

  // REALTY
  { symbol: 'DLF', displayName: 'DLF', exchange: 'NSE', category: 'EQUITY', sector: 'REALTY', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.6, avgVolume: 4100000, upstoxKey: 'NSE_EQ|INE271C01023', yahooSymbol: 'DLF.NS' },
  { symbol: 'GODREJPROP', displayName: 'Godrej Properties', exchange: 'NSE', category: 'EQUITY', sector: 'REALTY', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 1.1, avgVolume: 960000, upstoxKey: 'NSE_EQ|INE484J01027', yahooSymbol: 'GODREJPROP.NS' },
  { symbol: 'OBEROIRLTY', displayName: 'Oberoi Realty', exchange: 'NSE', category: 'EQUITY', sector: 'REALTY', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.9, avgVolume: 680000, upstoxKey: 'NSE_EQ|INE093I01010', yahooSymbol: 'OBEROIRLTY.NS' },
  { symbol: 'LODHA', displayName: 'Macrotech Developers', exchange: 'NSE', category: 'EQUITY', sector: 'REALTY', isFno: true, universes: ['NIFTY_100', 'NIFTY_200', 'NIFTY_500'], weight: 1.0, avgVolume: 1150000, upstoxKey: 'NSE_EQ|INE670K01029', yahooSymbol: 'LODHA.NS' },

  // MEDIA
  { symbol: 'ZEEL', displayName: 'Zee Entertainment', exchange: 'NSE', category: 'EQUITY', sector: 'MEDIA', isFno: false, universes: ['NIFTY_500'], weight: 0.7, avgVolume: 9400000, upstoxKey: 'NSE_EQ|INE256A01028', yahooSymbol: 'ZEEL.NS' },
  { symbol: 'SUNTV', displayName: 'Sun TV Network', exchange: 'NSE', category: 'EQUITY', sector: 'MEDIA', isFno: true, universes: ['NIFTY_200', 'NIFTY_500'], weight: 0.8, avgVolume: 720000, upstoxKey: 'NSE_EQ|INE424H01027', yahooSymbol: 'SUNTV.NS' },
  { symbol: 'PVRINOX', displayName: 'PVR INOX', exchange: 'NSE', category: 'EQUITY', sector: 'MEDIA', isFno: false, universes: ['NIFTY_500'], weight: 0.6, avgVolume: 840000, upstoxKey: 'NSE_EQ|INE191H01014', yahooSymbol: 'PVRINOX.NS' },
  { symbol: 'NAZARA', displayName: 'Nazara Technologies', exchange: 'NSE', category: 'EQUITY', sector: 'MEDIA', isFno: false, universes: ['NIFTY_500'], weight: 0.5, avgVolume: 560000, upstoxKey: 'NSE_EQ|INE418L01021', yahooSymbol: 'NAZARA.NS' },
];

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
};

for (const sec of NSE_SECTORS_CATALOG) {
  if (!INSTRUMENT_CATALOG[sec.symbol]) {
    INSTRUMENT_CATALOG[sec.symbol] = {
      symbol: sec.symbol,
      displayName: sec.name,
      exchange: 'NSE',
      category: 'SECTOR',
      upstoxKey: sec.upstoxKey,
      yahooSymbol: sec.yahooSymbol,
    };
  }
}

for (const eq of NSE_EQUITY_UNIVERSE) {
  INSTRUMENT_CATALOG[eq.symbol] = eq;
}

const ALIAS_MAP: Record<string, string> = {
  NIFTY: 'NIFTY 50',
  NIFTY50: 'NIFTY 50',
  BANKNIFTY: 'BANK NIFTY',
  'NIFTY BANK': 'BANK NIFTY',
  'NIFTY FINANCIAL SERVICES': 'FINNIFTY',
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
  'NIFTY MEDIA',
  'FINNIFTY',
  'NIFTY PSU BANK',
  'NIFTY INFRA',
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
