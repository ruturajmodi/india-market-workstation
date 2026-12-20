import React from 'react';
import { Pause, Play, Radio } from 'lucide-react';
import { LivePriceTick } from '../../utils/liveCandleEngine';

interface LiveTickerBarProps {
  symbols: string[];
  ticksBySymbol: Record<string, LivePriceTick>;
  enabled: boolean;
  intervalSec: 2 | 5 | 10;
  demoMode: boolean;
  isOnline: boolean;
  onToggleEnabled: () => void;
  onCycleInterval: () => void;
  onSelectSymbol: (symbol: string) => void;
}

export const LiveTickerBar: React.FC<LiveTickerBarProps> = ({
  symbols,
  ticksBySymbol,
  enabled,
  intervalSec,
  demoMode,
  isOnline,
  onToggleEnabled,
  onCycleInterval,
  onSelectSymbol,
}) => {
  const firstTick = symbols.map((s) => ticksBySymbol[s]).find(Boolean);
  const feedLabel = !isOnline && !demoMode
    ? 'OFFLINE'
    : !enabled
    ? 'PAUSED'
    : demoMode
    ? 'DEMO LIVE'
    : firstTick?.freshness === 'LIVE'
    ? 'LIVE'
    : firstTick?.freshness === 'DELAYED'
    ? 'YAHOO 15m'
    : 'TICKER';

  return (
    <div className="live-ticker-bar" role="region" aria-label="Live Market Ticker">
      <div className="live-ticker-controls">
        <span
          className={`live-ticker-badge ${
            enabled && (isOnline || demoMode)
              ? demoMode
                ? 'is-demo'
                : 'is-live'
              : 'is-paused'
          }`}
        >
          <Radio size={11} className={enabled && (isOnline || demoMode) ? 'pulse-dot-icon' : undefined} />
          {feedLabel}
        </span>

        <button
          type="button"
          className="ticker-ctrl-btn"
          onClick={onToggleEnabled}
          title={enabled ? 'Pause live ticker & forming candles' : 'Resume live ticker & forming candles'}
          aria-label={enabled ? 'Pause live ticker' : 'Resume live ticker'}
        >
          {enabled ? <Pause size={11} /> : <Play size={11} />}
        </button>

        <button
          type="button"
          className="ticker-ctrl-btn mono"
          onClick={onCycleInterval}
          title="Change live tick refresh interval (2s / 5s / 10s)"
        >
          {intervalSec}s
        </button>
      </div>

      <div className="live-ticker-strip">
        {symbols.map((sym) => {
          const t = ticksBySymbol[sym];
          const isUp = (t?.changePercent ?? 0) >= 0;
          const flashClass =
            t?.direction === 'UP'
              ? 'tick-flash-up'
              : t?.direction === 'DOWN'
              ? 'tick-flash-down'
              : '';

          return (
            <button
              key={sym}
              type="button"
              className={`live-ticker-chip ${flashClass}`}
              onClick={() => onSelectSymbol(sym)}
              title={`Open ${sym} live chart & analysis`}
            >
              <span className="ticker-sym">{sym}</span>
              {t ? (
                <>
                  <span className="ticker-ltp mono">
                    {t.price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className={`ticker-chg mono ${isUp ? 'text-up' : 'text-down'}`}>
                    {isUp ? '+' : ''}
                    {t.changePercent.toFixed(2)}%
                  </span>
                </>
              ) : (
                <span className="ticker-chg mono" style={{ color: 'var(--text-muted)' }}>
                  —
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
