import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  ISeriesApi,
  LineStyle,
  LineWidth,
  LogicalRange,
  MouseEventParams,
  Time,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import { Maximize2, Sliders } from 'lucide-react';
import { APP_CONFIG, INDICATOR_CATALOG } from '../../config/appConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  CandlesResponse,
  IndicatorId,
  NormalizedCandle,
  Timeframe,
} from '../../types/market';
import { ThemeMode } from '../../types/preferences';
import {
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSupertrend,
  calculateVWAP,
} from '../../utils/indicators';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { LoadingState } from '../common/LoadingState';
import { Modal } from '../common/Modal';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

type MainSeriesKind = 'candlestick' | 'line' | 'area';
type BasePriceSeriesApi = ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | ISeriesApi<'Area'>;

interface MarketChartPanelProps {
  symbol: string;
  availableSymbols: string[];
  timeframe: Timeframe;
  enabledIndicators: IndicatorId[];
  candlesData: CandlesResponse | null;
  loading: boolean;
  error: string | null;
  theme: ThemeMode;
  onChangeSymbol: (sym: string) => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onToggleIndicator: (id: IndicatorId) => void;
}

interface InteractiveChartCanvasProps {
  candles: NormalizedCandle[];
  seriesKind: MainSeriesKind;
  enabledIndicators: IndicatorId[];
  theme: ThemeMode;
  height: number;
}

const InteractiveChartCanvas: React.FC<InteractiveChartCanvasProps> = ({
  candles,
  seriesKind,
  enabledIndicators,
  theme,
  height,
}) => {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const oscContainerRef = useRef<HTMLDivElement | null>(null);
  const mainChartRef = useRef<IChartApi | null>(null);
  const oscChartRef = useRef<IChartApi | null>(null);

  const baseSeriesRef = useRef<BasePriceSeriesApi | null>(null);
  const lineOverlayMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const oscLineMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const oscHistRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const [hoveredCandle, setHoveredCandle] = useState<NormalizedCandle | null>(null);

  const hasOscillator = useMemo(
    () => enabledIndicators.some((id) => id === 'RSI' || id === 'MACD' || id === 'ATR'),
    [enabledIndicators]
  );

  // Precompute all active indicator values cleanly
  const computed = useMemo(() => {
    return {
      VWAP: enabledIndicators.includes('VWAP') ? calculateVWAP(candles).points : [],
      EMA8: enabledIndicators.includes('EMA8') ? calculateEMA(candles, 8) : [],
      EMA13: enabledIndicators.includes('EMA13') ? calculateEMA(candles, 13) : [],
      EMA20: enabledIndicators.includes('EMA20') ? calculateEMA(candles, 20) : [],
      EMA50: enabledIndicators.includes('EMA50') ? calculateEMA(candles, 50) : [],
      EMA200: enabledIndicators.includes('EMA200') ? calculateEMA(candles, 200) : [],
      SUPERTREND: enabledIndicators.includes('SUPERTREND') ? calculateSupertrend(candles, 10, 3) : [],
      BB: enabledIndicators.includes('BB') ? calculateBollingerBands(candles, 20, 2) : [],
      RSI: enabledIndicators.includes('RSI') ? calculateRSI(candles, 14) : [],
      MACD: enabledIndicators.includes('MACD') ? calculateMACD(candles, 12, 26, 9) : [],
      ATR: enabledIndicators.includes('ATR') ? calculateATR(candles, 14) : [],
    };
  }, [candles, enabledIndicators]);

  // 1. Mount main chart instance ONCE per theme/height (NOT on indicator toggle!)
  useEffect(() => {
    const el = mainContainerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#111827' : '#ffffff' },
        textColor: isDark ? '#cbd5e1' : '#334155',
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: isDark ? '#1e293b' : '#f1f5f9' },
        horzLines: { color: isDark ? '#1e293b' : '#f1f5f9' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: isDark ? '#334155' : '#e2e8f0' },
      timeScale: {
        borderColor: isDark ? '#334155' : '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    mainChartRef.current = chart;
    lineOverlayMapRef.current.clear();
    volumeSeriesRef.current = null;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) chart.applyOptions({ width: w });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      lineOverlayMapRef.current.clear();
      volumeSeriesRef.current = null;
      baseSeriesRef.current = null;
      chart.remove();
      mainChartRef.current = null;
    };
  }, [theme, height]);

  // 2. Update base price series (Candlestick / Line / Area) & crosshair hover readout
  useEffect(() => {
    const chart = mainChartRef.current;
    if (!chart) return;

    if (baseSeriesRef.current) {
      chart.removeSeries(baseSeriesRef.current);
      baseSeriesRef.current = null;
    }

    if (candles.length === 0) return;

    if (seriesKind === 'candlestick') {
      const s = chart.addCandlestickSeries({
        upColor: '#15803d',
        downColor: '#b91c1c',
        borderVisible: false,
        wickUpColor: '#15803d',
        wickDownColor: '#b91c1c',
      });
      s.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      baseSeriesRef.current = s;
    } else if (seriesKind === 'line') {
      const s = chart.addLineSeries({ color: '#1e40af', lineWidth: 2 });
      s.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
      baseSeriesRef.current = s;
    } else {
      const s = chart.addAreaSeries({
        lineColor: '#1e40af',
        topColor: 'rgba(30, 64, 175, 0.20)',
        bottomColor: 'rgba(30, 64, 175, 0.01)',
        lineWidth: 2,
      });
      s.setData(candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
      baseSeriesRef.current = s;
    }

    chart.timeScale().fitContent();

    const candleByTime = new Map(candles.map((c) => [c.time, c]));
    const handleCrosshair = (param: MouseEventParams<Time>) => {
      if (typeof param.time === 'number') {
        const hit = candleByTime.get(param.time);
        if (hit) {
          setHoveredCandle(hit);
          return;
        }
      }
      setHoveredCandle(null);
    };

    chart.subscribeCrosshairMove(handleCrosshair);
    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
    };
  }, [candles, seriesKind]);

  // 3. Dynamically add/remove overlay indicators WITHOUT reloading the main chart!
  useEffect(() => {
    const chart = mainChartRef.current;
    if (!chart) return;

    const map = lineOverlayMapRef.current;
    const syncLineSeries = (
      key: string,
      enabled: boolean,
      points: Array<{ time: number; value: number }>,
      color: string,
      lineWidth: LineWidth = 1,
      lineStyle: LineStyle = LineStyle.Solid
    ) => {
      const existing = map.get(key);
      if (!enabled || points.length === 0) {
        if (existing) {
          chart.removeSeries(existing);
          map.delete(key);
        }
        return;
      }
      const series =
        existing ||
        chart.addLineSeries({
          color,
          lineWidth,
          lineStyle,
          priceLineVisible: false,
          lastValueVisible: true,
        });
      series.setData(points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      map.set(key, series);
    };

    syncLineSeries('VWAP', enabledIndicators.includes('VWAP'), computed.VWAP, '#7c3aed', 2, LineStyle.Solid);
    syncLineSeries('EMA8', enabledIndicators.includes('EMA8'), computed.EMA8, '#0284c7', 1, LineStyle.Solid);
    syncLineSeries('EMA13', enabledIndicators.includes('EMA13'), computed.EMA13, '#ea580c', 1, LineStyle.Solid);
    syncLineSeries('EMA20', enabledIndicators.includes('EMA20'), computed.EMA20, '#0d9488', 1, LineStyle.Solid);
    syncLineSeries('EMA50', enabledIndicators.includes('EMA50'), computed.EMA50, '#d97706', 2, LineStyle.Solid);
    syncLineSeries('EMA200', enabledIndicators.includes('EMA200'), computed.EMA200, '#475569', 2, LineStyle.Solid);

    // Bollinger Bands (upper, middle, lower)
    const bbEnabled = enabledIndicators.includes('BB') && computed.BB.length > 0;
    syncLineSeries(
      'BB_UPPER',
      bbEnabled,
      computed.BB.map((p) => ({ time: p.time, value: p.upper })),
      '#6366f1',
      1,
      LineStyle.Dashed
    );
    syncLineSeries(
      'BB_MID',
      bbEnabled,
      computed.BB.map((p) => ({ time: p.time, value: p.middle })),
      '#818cf8',
      1,
      LineStyle.Dotted
    );
    syncLineSeries(
      'BB_LOWER',
      bbEnabled,
      computed.BB.map((p) => ({ time: p.time, value: p.lower })),
      '#6366f1',
      1,
      LineStyle.Dashed
    );

    // Supertrend (per-point dynamic bullish/bearish color)
    const stEnabled = enabledIndicators.includes('SUPERTREND') && computed.SUPERTREND.length > 0;
    const existingSt = map.get('SUPERTREND');
    if (!stEnabled) {
      if (existingSt) {
        chart.removeSeries(existingSt);
        map.delete('SUPERTREND');
      }
    } else {
      const series =
        existingSt ||
        chart.addLineSeries({
          color: '#15803d',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
        });
      series.setData(
        computed.SUPERTREND.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
          color: p.direction === 1 ? '#15803d' : '#b91c1c',
        }))
      );
      map.set('SUPERTREND', series);
    }

    // Volume histogram on bottom 20% overlay scale
    const volEnabled = enabledIndicators.includes('VOLUME') && candles.length > 0;
    if (!volEnabled) {
      if (volumeSeriesRef.current) {
        chart.removeSeries(volumeSeriesRef.current);
        volumeSeriesRef.current = null;
      }
    } else {
      const series =
        volumeSeriesRef.current ||
        chart.addHistogramSeries({
          priceFormat: { type: 'volume' },
          priceScaleId: 'volume-overlay',
        });
      chart.priceScale('volume-overlay').applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      series.setData(
        candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(21, 128, 61, 0.30)' : 'rgba(185, 28, 28, 0.30)',
        }))
      );
      volumeSeriesRef.current = series;
    }
  }, [candles, computed, enabledIndicators]);

  // 4. Mount synchronized oscillator sub-chart only when RSI / MACD / ATR is toggled on
  useEffect(() => {
    const el = oscContainerRef.current;
    if (!hasOscillator || !el) return;

    const isDark = theme === 'dark';
    const oscChart = createChart(el, {
      width: el.clientWidth,
      height: 135,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#111827' : '#ffffff' },
        textColor: isDark ? '#cbd5e1' : '#334155',
        fontFamily: "'Inter', sans-serif",
      },
      grid: {
        vertLines: { color: isDark ? '#1e293b' : '#f1f5f9' },
        horzLines: { color: isDark ? '#1e293b' : '#f1f5f9' },
      },
      rightPriceScale: { borderColor: isDark ? '#334155' : '#e2e8f0' },
      timeScale: {
        borderColor: isDark ? '#334155' : '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
      },
    });
    oscChartRef.current = oscChart;
    oscLineMapRef.current.clear();
    oscHistRef.current = null;

    const mainChart = mainChartRef.current;
    const syncRange = (range: LogicalRange | null) => {
      if (range) {
        oscChart.timeScale().setVisibleLogicalRange(range);
      }
    };
    if (mainChart) {
      const currentRange = mainChart.timeScale().getVisibleLogicalRange();
      if (currentRange) syncRange(currentRange);
      mainChart.timeScale().subscribeVisibleLogicalRangeChange(syncRange);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) oscChart.applyOptions({ width: w });
      }
    });
    ro.observe(el);

    return () => {
      if (mainChart) {
        mainChart.timeScale().unsubscribeVisibleLogicalRangeChange(syncRange);
      }
      ro.disconnect();
      oscLineMapRef.current.clear();
      oscHistRef.current = null;
      oscChart.remove();
      oscChartRef.current = null;
    };
  }, [hasOscillator, theme]);

  // 5. Populate oscillator series dynamically without reloading main chart
  useEffect(() => {
    const oscChart = oscChartRef.current;
    if (!oscChart || !hasOscillator) return;

    for (const series of oscLineMapRef.current.values()) {
      oscChart.removeSeries(series);
    }
    oscLineMapRef.current.clear();
    if (oscHistRef.current) {
      oscChart.removeSeries(oscHistRef.current);
      oscHistRef.current = null;
    }

    if (enabledIndicators.includes('RSI') && computed.RSI.length > 0) {
      const rsiSeries = oscChart.addLineSeries({
        color: '#9333ea',
        lineWidth: 2,
        priceScaleId: 'right',
      });
      rsiSeries.setData(computed.RSI.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      rsiSeries.createPriceLine({
        price: 70,
        color: '#ef4444',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '70',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: '#22c55e',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '30',
      });
      oscLineMapRef.current.set('RSI', rsiSeries);
    }

    if (enabledIndicators.includes('MACD') && computed.MACD.length > 0) {
      const scaleId = enabledIndicators.includes('RSI') ? 'macd-scale' : 'right';
      const hist = oscChart.addHistogramSeries({ priceScaleId: scaleId });
      hist.setData(
        computed.MACD.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.histogram,
          color: p.histogram >= 0 ? 'rgba(21, 128, 61, 0.45)' : 'rgba(185, 28, 28, 0.45)',
        }))
      );
      oscHistRef.current = hist;

      const macdLine = oscChart.addLineSeries({ color: '#2563eb', lineWidth: 2, priceScaleId: scaleId });
      macdLine.setData(computed.MACD.map((p) => ({ time: p.time as UTCTimestamp, value: p.macd })));
      const sigLine = oscChart.addLineSeries({ color: '#f97316', lineWidth: 1, priceScaleId: scaleId });
      sigLine.setData(computed.MACD.map((p) => ({ time: p.time as UTCTimestamp, value: p.signal })));
      oscLineMapRef.current.set('MACD_L', macdLine);
      oscLineMapRef.current.set('MACD_S', sigLine);
    }

    if (enabledIndicators.includes('ATR') && computed.ATR.length > 0) {
      const scaleId = enabledIndicators.includes('RSI') || enabledIndicators.includes('MACD') ? 'atr-scale' : 'right';
      const atrSeries = oscChart.addLineSeries({ color: '#b45309', lineWidth: 2, priceScaleId: scaleId });
      atrSeries.setData(computed.ATR.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      oscLineMapRef.current.set('ATR', atrSeries);
    }

    const mainRange = mainChartRef.current?.timeScale().getVisibleLogicalRange();
    if (mainRange) {
      oscChart.timeScale().setVisibleLogicalRange(mainRange);
    } else {
      oscChart.timeScale().fitContent();
    }
  }, [computed, enabledIndicators, hasOscillator]);

  const activeBar = hoveredCandle || candles[candles.length - 1] || null;
  const lastVwap = computed.VWAP[computed.VWAP.length - 1]?.value;
  const lastRsi = computed.RSI[computed.RSI.length - 1]?.value;
  const lastAtr = computed.ATR[computed.ATR.length - 1]?.value;
  const lastSt = computed.SUPERTREND[computed.SUPERTREND.length - 1];

  return (
    <div>
      {activeBar ? (
        <div className="chart-ohlc-strip mono">
          <span>O <strong>{activeBar.open.toFixed(2)}</strong></span>
          <span>H <strong>{activeBar.high.toFixed(2)}</strong></span>
          <span>L <strong>{activeBar.low.toFixed(2)}</strong></span>
          <span className={activeBar.close >= activeBar.open ? 'text-up' : 'text-down'}>
            C <strong>{activeBar.close.toFixed(2)}</strong>
          </span>
          <span>Vol <strong>{activeBar.volume.toLocaleString('en-IN')}</strong></span>
          {lastVwap !== undefined ? <span style={{ color: '#7c3aed' }}>VWAP {lastVwap.toFixed(2)}</span> : null}
          {lastSt ? (
            <span className={lastSt.direction === 1 ? 'text-up' : 'text-down'}>
              ST {lastSt.value.toFixed(2)}
            </span>
          ) : null}
          {lastRsi !== undefined ? <span style={{ color: '#9333ea' }}>RSI {lastRsi.toFixed(1)}</span> : null}
          {lastAtr !== undefined ? <span style={{ color: '#b45309' }}>ATR {lastAtr.toFixed(2)}</span> : null}
        </div>
      ) : null}

      <div ref={mainContainerRef} style={{ width: '100%', height }} />

      {hasOscillator ? (
        <div style={{ marginTop: 6, borderTop: '1px solid var(--border-subtle)', paddingTop: 6 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, display: 'flex', gap: 10 }}>
            {enabledIndicators.includes('RSI') ? <span style={{ color: '#9333ea' }}>● RSI (14)</span> : null}
            {enabledIndicators.includes('MACD') ? <span style={{ color: '#2563eb' }}>● MACD (12,26,9)</span> : null}
            {enabledIndicators.includes('ATR') ? <span style={{ color: '#b45309' }}>● ATR (14)</span> : null}
          </div>
          <div ref={oscContainerRef} style={{ width: '100%', height: 135 }} />
        </div>
      ) : null}
    </div>
  );
};

export const MarketChartPanel: React.FC<MarketChartPanelProps> = ({
  symbol,
  availableSymbols,
  timeframe,
  enabledIndicators,
  candlesData,
  loading,
  error,
  theme,
  onChangeSymbol,
  onChangeTimeframe,
  onToggleIndicator,
}) => {
  const [seriesKind, setSeriesKind] = useState<MainSeriesKind>('candlestick');
  const [fullscreen, setFullscreen] = useState(false);
  const [showIndicatorDrawer, setShowIndicatorDrawer] = useState(true);

  const candles = candlesData?.candles || [];
  const freshness = candlesData?.freshness || 'UNAVAILABLE';

  const renderControls = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
      <div className="chart-toolbar" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 'auto', minWidth: 138, padding: '5px 8px', fontWeight: 600 }}
            value={symbol}
            onChange={(e) => onChangeSymbol(e.target.value)}
            aria-label="Chart symbol"
          >
            {Array.from(new Set([symbol, ...availableSymbols])).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <div className="tf-bar" role="group" aria-label="Chart timeframes">
            {APP_CONFIG.supportedTimeframes.map((tf) => (
              <button
                key={tf}
                type="button"
                className={`tf-btn ${timeframe === tf ? 'active' : ''}`}
                onClick={() => onChangeTimeframe(tf)}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {(['candlestick', 'line', 'area'] as MainSeriesKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              className={`btn btn-sm ${seriesKind === kind ? 'btn-primary' : ''}`}
              onClick={() => setSeriesKind(kind)}
            >
              {kind === 'candlestick' ? 'Candles' : kind === 'line' ? 'Line' : 'Area'}
            </button>
          ))}
          <button
            type="button"
            className={`btn btn-sm ${showIndicatorDrawer ? 'btn-primary' : ''}`}
            onClick={() => setShowIndicatorDrawer((v) => !v)}
          >
            <Sliders size={13} />
            Indicators ({enabledIndicators.length})
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setFullscreen(true)}
            title="Expand chart full screen"
            aria-label="Expand chart full screen"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>

      {showIndicatorDrawer ? (
        <div className="indicator-chip-bar" aria-label="Technical Indicators">
          {INDICATOR_CATALOG.map((ind) => {
            const active = enabledIndicators.includes(ind.id);
            return (
              <button
                key={ind.id}
                type="button"
                className={`indicator-chip ${active ? 'active' : ''}`}
                onClick={() => onToggleIndicator(ind.id)}
                title={ind.description}
              >
                <span className="indicator-dot" style={{ backgroundColor: ind.color }} />
                {ind.shortLabel}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <Card
        title={`${symbol} — Main Market Chart (${timeframe})`}
        subtitle={
          candlesData
            ? `Provider: ${candlesData.provider} · Updated: ${formatIstTimestamp(candlesData.lastUpdated)} · ${candles.length} bars`
            : 'Interactive candlestick, line & area chart with instant non-reloading indicator overlays.'
        }
        headerRight={<StatusBadge label={freshness} tone={freshnessToTone(freshness)} />}
      >
        {renderControls()}

        {loading ? (
          <LoadingState lines={6} label="Loading chart candles" />
        ) : candles.length === 0 ? (
          <EmptyState
            title="No Chart Data Available"
            description={
              error ||
              'Connect Upstox or Yahoo Finance in your backend `.env`, or toggle DEMO Preview Mode in the top bar to test all 10 timeframes and 12 indicators.'
            }
          />
        ) : (
          <InteractiveChartCanvas
            candles={candles}
            seriesKind={seriesKind}
            enabledIndicators={enabledIndicators}
            theme={theme}
            height={380}
          />
        )}
      </Card>

      <Modal
        isOpen={fullscreen}
        title={`${symbol} (${timeframe}) — Fullscreen Chart [${freshness}]`}
        onClose={() => setFullscreen(false)}
        size="full"
      >
        {renderControls()}
        {candles.length === 0 ? (
          <EmptyState title="No Chart Data Available" description={error || 'No candles available.'} />
        ) : (
          <InteractiveChartCanvas
            candles={candles}
            seriesKind={seriesKind}
            enabledIndicators={enabledIndicators}
            theme={theme}
            height={520}
          />
        )}
      </Modal>
    </>
  );
};
