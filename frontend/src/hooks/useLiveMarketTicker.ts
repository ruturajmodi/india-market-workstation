import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveEffectiveApiUrl } from '../config/appConfig';
import { isSpotIndexSymbol } from '../config/nseUniverse';
import { marketDataManager } from '../services/marketData';
import {
  marketWebSocketClient,
  resolveSymbolFromUpstoxKey,
} from '../services/broker/MarketWebSocketClient';
import { NormalizedQuote } from '../types/market';
import { buildDemoBatchQuotes } from '../utils/demoMarketData';
import { LivePriceTick, simulateDemoLiveTick } from '../utils/liveCandleEngine';

export const DEFAULT_TICKER_SYMBOLS = [
  'NIFTY 50',
  'BANK NIFTY',
  'SENSEX',
  'FINNIFTY',
  'MIDCAP NIFTY',
  'INDIA VIX',
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'INFY',
  'TCS',
  'SBIN',
];

interface UseLiveMarketTickerParams {
  enabled: boolean;
  intervalMs: 500 | 1000 | 2000 | 5000;
  demoMode: boolean;
  isOnline: boolean;
  activeProvider: 'upstox' | 'yahoo';
  apiBaseUrlOverride: string;
  workerBaseUrl: string;
  extraSymbols?: string[];
}

export function useLiveMarketTicker({
  enabled,
  intervalMs,
  demoMode,
  isOnline,
  activeProvider,
  apiBaseUrlOverride,
  workerBaseUrl,
  extraSymbols = [],
}: UseLiveMarketTickerParams) {
  const [ticksBySymbol, setTicksBySymbol] = useState<Record<string, LivePriceTick>>({});
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [tickSeq, setTickSeq] = useState(0);
  const [wsStreaming, setWsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prevPriceRef = useRef<Record<string, number>>({});
  const prevVolRef = useRef<Record<string, number>>({});
  const demoBaseQuotesRef = useRef<Record<string, NormalizedQuote | null>>({});
  const seqRef = useRef(0);
  const inFlightRef = useRef(false);

  const symbols = useMemo(() => {
    const cleanExtra = extraSymbols
      .map((s) => (s || '').toUpperCase().trim())
      .filter(Boolean);
    return Array.from(new Set([...DEFAULT_TICKER_SYMBOLS, ...cleanExtra])).slice(0, 20);
  }, [extraSymbols]);

  const effectiveUrl = resolveEffectiveApiUrl(apiBaseUrlOverride, workerBaseUrl);

  useEffect(() => {
    marketWebSocketClient.setSubscribedSymbols(symbols);

    const unsubStatus = marketWebSocketClient.subscribe((snap) => {
      setWsStreaming(snap.state === 'CONNECTED');
    });

    const unsubTicks = marketWebSocketClient.onTick((decodedTicks) => {
      if (!enabled || demoMode) return;
      const nowSec = Math.floor(Date.now() / 1000);
      const patch: Record<string, LivePriceTick> = {};

      for (const dt of decodedTicks) {
        const sym = resolveSymbolFromUpstoxKey(dt.instrumentKey);
        if (!sym) continue;
        const prevPx = prevPriceRef.current[sym];
        const direction: LivePriceTick['direction'] =
          prevPx === undefined ? 'FLAT' : dt.ltp > prevPx ? 'UP' : dt.ltp < prevPx ? 'DOWN' : 'FLAT';
        const change = Number((dt.ltp - dt.cp).toFixed(2));
        const changePercent = dt.cp > 0 ? Number(((change / dt.cp) * 100).toFixed(2)) : 0;

        prevPriceRef.current[sym] = dt.ltp;
        const nextVol = (prevVolRef.current[sym] ?? 0) + Math.max(0, dt.ltq);
        prevVolRef.current[sym] = nextVol;

        patch[sym] = {
          symbol: sym,
          price: dt.ltp,
          change,
          changePercent,
          volume: nextVol,
          volumeDelta: Math.max(0, dt.ltq),
          timestampSec: dt.lttMs > 1e11 ? Math.floor(dt.lttMs / 1000) : nowSec,
          freshness: 'LIVE',
          direction,
        };
      }

      if (Object.keys(patch).length > 0) {
        seqRef.current += 1;
        setTicksBySymbol((prev) => ({ ...prev, ...patch }));
        setLastUpdatedAt(new Date().toISOString());
        setTickSeq(seqRef.current);
        setError(null);
      }
    });

    return () => {
      unsubStatus();
      unsubTicks();
    };
  }, [enabled, demoMode, symbols]);

  useEffect(() => {
    if (!enabled || demoMode || !isOnline || !effectiveUrl || activeProvider !== 'upstox') return;
    const st = marketWebSocketClient.getStatus().state;
    if (st === 'DISCONNECTED') {
      void marketWebSocketClient.connect('upstox', symbols).catch(() => undefined);
    }
  }, [enabled, demoMode, isOnline, effectiveUrl, activeProvider, symbols]);

  useEffect(() => {
    let active = true;

    const runTick = async () => {
      if (!active || inFlightRef.current) return;

      if (demoMode) {
        seqRef.current += 1;
        const seq = seqRef.current;
        const nowSec = Math.floor(Date.now() / 1000);
        const seedQuotes = buildDemoBatchQuotes(symbols);
        const nextMap: Record<string, LivePriceTick> = {};

        for (const sym of symbols) {
          const base = demoBaseQuotesRef.current[sym] || seedQuotes[sym];
          if (!base) continue;
          demoBaseQuotesRef.current[sym] = base;

          const prevPx = prevPriceRef.current[sym] ?? base.lastPrice;
          const { price, volumeDelta } = simulateDemoLiveTick(
            prevPx,
            sym,
            seq,
            isSpotIndexSymbol(sym)
          );
          const change = Number((price - base.previousClose).toFixed(2));
          const changePercent =
            base.previousClose > 0 ? Number(((change / base.previousClose) * 100).toFixed(2)) : 0;
          const direction: LivePriceTick['direction'] =
            price > prevPx ? 'UP' : price < prevPx ? 'DOWN' : 'FLAT';

          prevPriceRef.current[sym] = price;
          const nextVol = (prevVolRef.current[sym] ?? base.volume) + volumeDelta;
          prevVolRef.current[sym] = nextVol;

          nextMap[sym] = {
            symbol: sym,
            price,
            change,
            changePercent,
            volume: nextVol,
            volumeDelta,
            timestampSec: nowSec,
            freshness: 'DEMO',
            direction,
          };
        }

        if (!active) return;
        setTicksBySymbol(nextMap);
        setLastUpdatedAt(new Date().toISOString());
        setTickSeq(seq);
        setError(null);
        return;
      }

      if (!isOnline) {
        setError('Offline');
        return;
      }
      if (!effectiveUrl) {
        setError('Configure Worker or Backend URL in Settings');
        return;
      }

      if (wsStreaming) return;

      inFlightRef.current = true;
      try {
        const batch = await marketDataManager.getBatchQuotes(symbols, true, true);
        if (!active) return;

        seqRef.current += 1;
        const nowSec = Math.floor(Date.now() / 1000);
        const nextMap: Record<string, LivePriceTick> = {};

        for (const sym of symbols) {
          const q = batch[sym];
          if (!q || !Number.isFinite(q.lastPrice)) continue;

          const prevPx = prevPriceRef.current[sym];
          const direction: LivePriceTick['direction'] =
            prevPx === undefined
              ? 'FLAT'
              : q.lastPrice > prevPx
              ? 'UP'
              : q.lastPrice < prevPx
              ? 'DOWN'
              : 'FLAT';
          const prevVol = prevVolRef.current[sym];
          const volumeDelta =
            prevVol !== undefined && q.volume >= prevVol ? q.volume - prevVol : 0;

          prevPriceRef.current[sym] = q.lastPrice;
          prevVolRef.current[sym] = q.volume;

          const parsedTs = Date.parse(q.timestamp);
          const timestampSec = !Number.isNaN(parsedTs) ? Math.floor(parsedTs / 1000) : nowSec;

          nextMap[sym] = {
            symbol: sym,
            price: q.lastPrice,
            change: q.change,
            changePercent: q.changePercent,
            volume: q.volume,
            volumeDelta,
            timestampSec: Math.max(timestampSec, nowSec - 15),
            freshness: q.freshness,
            direction,
          };
        }

        if (Object.keys(nextMap).length > 0) {
          setTicksBySymbol((prev) => ({ ...prev, ...nextMap }));
          setLastUpdatedAt(new Date().toISOString());
          setTickSeq(seqRef.current);
          setError(null);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ticker fetch paused');
      } finally {
        inFlightRef.current = false;
      }
    };

    void runTick();
    if (!enabled) {
      return () => {
        active = false;
      };
    }

    const ms = Math.max(500, intervalMs);
    const timer = window.setInterval(() => {
      void runTick();
    }, ms);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled, intervalMs, demoMode, isOnline, activeProvider, effectiveUrl, symbols, wsStreaming]);

  return {
    tickerSymbols: DEFAULT_TICKER_SYMBOLS,
    ticksBySymbol,
    lastUpdatedAt,
    tickSeq,
    wsStreaming,
    error,
  };
}
