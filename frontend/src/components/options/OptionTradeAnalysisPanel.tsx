import React, { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { marketDataManager } from '../../services/marketData';
import { CandlesResponse, Timeframe } from '../../types/market';
import {
  OptionChainSnapshot,
  OptionLegQuote,
} from '../../types/options';
import { ThemeMode } from '../../types/preferences';
import { buildDemoCandles } from '../../utils/demoMarketData';
import { buildDemoOptionPremiumCandles } from '../../utils/demoOptionsData';
import { formatIndianVolume } from '../../utils/heatmapAnalytics';
import {
  classifyOiBuildup,
  evaluateOptionContractSignals,
  formatBuildupLabel,
  resolveLegGreeks,
} from '../../utils/optionsEngine';
import { BaseChart, ChartSeriesType } from '../common/BaseChart';
import { Card } from '../common/Card';
import { LoadingState } from '../common/LoadingState';
import { StatusBadge } from '../common/StatusBadge';

interface OptionTradeAnalysisPanelProps {
  snapshot: OptionChainSnapshot;
  leg: OptionLegQuote;
  timeframe: Timeframe;
  demoMode: boolean;
  isOnline: boolean;
  theme: ThemeMode;
  onAddLegToBuilder: (leg: OptionLegQuote, side: 'BUY' | 'SELL') => void;
  onClose: () => void;
}

export const OptionTradeAnalysisPanel: React.FC<OptionTradeAnalysisPanelProps> = ({
  snapshot,
  leg,
  timeframe,
  demoMode,
  isOnline,
  theme,
  onAddLegToBuilder,
  onClose,
}) => {
  const [underlyingCandles, setUnderlyingCandles] = useState<CandlesResponse | null>(null);
  const [optionCandles, setOptionCandles] = useState<CandlesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [uSeriesType, setUSeriesType] = useState<ChartSeriesType>('candlestick');
  const [oSeriesType, setOSeriesType] = useState<ChartSeriesType>('candlestick');

  const contractLabel = `${snapshot.underlying} ${snapshot.expiryDate} ${leg.strike} ${leg.optionType}`;
  const greeks = useMemo(
    () => resolveLegGreeks(leg, snapshot.spotPrice, snapshot.daysToExpiry),
    [leg, snapshot.spotPrice, snapshot.daysToExpiry]
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        if (demoMode) {
          const uRes = buildDemoCandles(snapshot.underlying, timeframe);
          const oRes = buildDemoOptionPremiumCandles(
            uRes.candles,
            leg.strike,
            leg.optionType,
            leg.iv ?? 14.5,
            snapshot.daysToExpiry,
            timeframe,
            contractLabel
          );
          if (active) {
            setUnderlyingCandles(uRes);
            setOptionCandles(oRes);
          }
          return;
        }

        if (!isOnline) {
          if (active) {
            setUnderlyingCandles(null);
            setOptionCandles(null);
          }
          return;
        }

        const uRes = await marketDataManager
          .getHistoricalCandles(snapshot.underlying, timeframe)
          .catch(() => null);
        if (active) {
          setUnderlyingCandles(uRes);
          // Live option contract historical candles depend on broker option-token subscription;
          // never fabricate live option candles when unavailable
          setOptionCandles(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [snapshot.underlying, snapshot.daysToExpiry, leg.strike, leg.optionType, leg.iv, timeframe, demoMode, isOnline, contractLabel]);

  const intrinsic =
    leg.optionType === 'CE'
      ? Math.max(0, Number((snapshot.spotPrice - leg.strike).toFixed(2)))
      : Math.max(0, Number((leg.strike - snapshot.spotPrice).toFixed(2)));
  const timeValue = Math.max(0, Number((leg.ltp - intrinsic).toFixed(2)));
  const moneyness =
    Math.abs(leg.strike - snapshot.spotPrice) <= snapshot.strikeStep * 0.5
      ? 'ATM'
      : intrinsic > 0
      ? 'ITM'
      : 'OTM';

  const buildup = leg.buildup || classifyOiBuildup(leg.change, leg.changeInOi);

  const { underlyingSignals, optionPremiumSignals } = useMemo(
    () =>
      evaluateOptionContractSignals(
        leg,
        snapshot.spotPrice,
        snapshot.daysToExpiry,
        underlyingCandles?.candles || [],
        optionCandles?.candles || [],
        greeks
      ),
    [leg, snapshot.spotPrice, snapshot.daysToExpiry, underlyingCandles, optionCandles, greeks]
  );

  return (
    <Card
      title={`Option Trade Analysis — ${contractLabel}`}
      subtitle={`Spot ₹${snapshot.spotPrice.toFixed(2)} · Lot Size ${snapshot.lotSize} · DTE ${snapshot.daysToExpiry}d · Underlying-Price vs Option-Premium signals strictly separated`}
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <StatusBadge label={moneyness} tone={moneyness === 'ATM' ? 'info' : moneyness === 'ITM' ? 'positive' : 'neutral'} />
          <button
            type="button"
            className="btn btn-sm btn-buy-active"
            onClick={() => onAddLegToBuilder(leg, 'BUY')}
          >
            <Plus size={12} /> Buy in Builder
          </button>
          <button
            type="button"
            className="btn btn-sm btn-sell-active"
            onClick={() => onAddLegToBuilder(leg, 'SELL')}
          >
            <Plus size={12} /> Sell in Builder
          </button>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close option trade analysis">
            <X size={16} />
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Premium Movement, Greeks, Volume & OI Summary */}
        <div className="signal-kpi-strip">
          <div className="metric-box">
            <span className="metric-label">Option Premium Movement</span>
            <strong className="metric-value mono">
              ₹{leg.ltp.toFixed(2)}{' '}
              <span className={leg.change >= 0 ? 'text-up' : 'text-down'} style={{ fontSize: 12 }}>
                ({leg.change >= 0 ? '+' : ''}
                {leg.change.toFixed(2)} / {leg.changePercent}%)
              </span>
            </strong>
            <span className="metric-sub mono">
              Intrinsic ₹{intrinsic.toFixed(2)} · Time Val ₹{timeValue.toFixed(2)}
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-label">Option Greeks (BSM / Feed)</span>
            <strong className="metric-value mono" style={{ fontSize: 13 }}>
              Δ {greeks.delta.toFixed(3)} · Γ {greeks.gamma.toFixed(5)}
            </strong>
            <span className="metric-sub mono">
              Θ {greeks.theta.toFixed(2)}/day · ν {greeks.vega.toFixed(2)}/1% IV
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-label">Volume &amp; Open Interest</span>
            <strong className="metric-value mono" style={{ fontSize: 13 }}>
              OI {formatIndianVolume(leg.oi)} · Vol {formatIndianVolume(leg.volume)}
            </strong>
            <span className="metric-sub mono">
              Chg OI: {leg.changeInOi >= 0 ? '+' : ''}
              {formatIndianVolume(leg.changeInOi)} · {formatBuildupLabel(buildup)}
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-label">Bid / Ask &amp; Implied Vol</span>
            <strong className="metric-value mono" style={{ fontSize: 13 }}>
              {leg.bid !== null && leg.ask !== null
                ? `₹${leg.bid.toFixed(2)} / ₹${leg.ask.toFixed(2)}`
                : 'Bid/Ask N/A'}
            </strong>
            <span className="metric-sub mono">
              IV: {leg.iv !== null ? `${leg.iv.toFixed(2)}%` : 'N/A'} · Lot Value: ₹
              {Math.round(leg.ltp * snapshot.lotSize).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Dual Synchronized Charts: Underlying Chart + Option Premium Chart */}
        {loading ? (
          <LoadingState lines={5} label="Loading underlying and option charts" />
        ) : (
          <div className="grid-auto-2">
            <div className="commentary-item">
              <BaseChart
                title={`Underlying Chart — ${snapshot.underlying} (${timeframe})`}
                candles={underlyingCandles?.candles || []}
                freshness={underlyingCandles?.freshness || 'UNAVAILABLE'}
                theme={theme}
                height={250}
                seriesType={uSeriesType}
                onSeriesTypeChange={setUSeriesType}
                emptyMessage="Connect backend market feed or enable DEMO Mode to view the underlying chart."
              />
            </div>

            <div className="commentary-item">
              <BaseChart
                title={`Option Premium Chart — ${leg.strike} ${leg.optionType} (${timeframe})`}
                candles={optionCandles?.candles || []}
                freshness={optionCandles?.freshness || 'UNAVAILABLE'}
                theme={theme}
                height={250}
                seriesType={oSeriesType}
                onSeriesTypeChange={setOSeriesType}
                emptyMessage="Live historical option contract candles require an active broker option-token feed (never fabricated). Enable DEMO Mode to test synchronized BSM option charts."
              />
            </div>
          </div>
        )}

        {/* Strictly Separated Underlying-Price Signals vs Option-Premium Signals */}
        <div className="grid-auto-2">
          <div className="commentary-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Underlying-Price Signals</strong>
              <StatusBadge label="SPOT STRUCTURE" tone="info" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {underlyingSignals.map((sig) => (
                <div key={sig.id} className="audit-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>{sig.title}</strong>
                    <StatusBadge
                      label={sig.bias}
                      tone={
                        sig.bias === 'BULLISH'
                          ? 'positive'
                          : sig.bias === 'BEARISH'
                          ? 'negative'
                          : sig.bias === 'CAUTION'
                          ? 'warning'
                          : 'neutral'
                      }
                    />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{sig.detail}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="commentary-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Option-Premium Signals</strong>
              <StatusBadge label="CONTRACT PREMIUM & GREEKS" tone="warning" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {optionPremiumSignals.map((sig) => (
                <div key={sig.id} className="audit-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>{sig.title}</strong>
                    <StatusBadge
                      label={sig.bias}
                      tone={
                        sig.bias === 'BULLISH'
                          ? 'positive'
                          : sig.bias === 'BEARISH'
                          ? 'negative'
                          : sig.bias === 'CAUTION'
                          ? 'warning'
                          : 'neutral'
                      }
                    />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{sig.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};
