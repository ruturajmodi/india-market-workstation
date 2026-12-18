import { useEffect, useState } from 'react';
import { getIndianMarketSession } from '../config/marketHours';
import { MarketSessionInfo } from '../types/market';

export function useMarketSession(): MarketSessionInfo {
  const [sessionInfo, setSessionInfo] = useState<MarketSessionInfo>(() => getIndianMarketSession());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setSessionInfo(getIndianMarketSession());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  return sessionInfo;
}
