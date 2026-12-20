import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  LineWidth,
  LogicalRange,
  MouseEventParams,
  SeriesMarker,
  TickMarkType,
  Time,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import {
  FastForward,
  GitCommitHorizontal,
  Maximize2,
  PencilLine,
  Radio,
  Settings2,
  Sliders,
  Trash2,
} from 'lucide-react';
import { APP_CONFIG, DEFAULT_INDICATOR_SETTINGS, INDICATOR_CATALOG } from '../../config/appConfig';
import { formatIstTimestamp } from '../../config/marketHours';
import {
  formatIstCrosshairTime,
  formatIstTickMark,
  isIntradayTimeframe,
} from '../../utils/chartTimeFormatters';
import {
  LivePriceTick,
  applyLiveTickToCandles,
  getCandleCountdownText,
} from '../../utils/liveCandleEngine';
import {
  CandlesResponse,
  ChartDrawingLine,
  ChartSignalMarker,
  IndicatorId,
  IndicatorSettings,
  NormalizedCandle,
  SupportResistanceLevel,
  Timeframe,
} from '../../types/market';
import { ThemeMode } from '../../types/preferences';
import { TradingSignal } from '../../types/signals';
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
  indicatorSettings?: IndicatorSettings;
  candlesData: CandlesResponse | null;
  loading: boolean;
  error: string | null;
  theme: ThemeMode;
  onChangeSymbol: (sym: string) => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onToggleIndicator: (id: IndicatorId) => void;
  onUpdateIndicatorSettings?: (next: IndicatorSettings) => void;
  // Phase 3 Optional Analysis Overlays & Drawing Tools
  supportResistanceLevels?: SupportResistanceLevel[];
  signalMarkers?: ChartSignalMarker[];
  drawings?: ChartDrawingLine[];
  onAddDrawing?: (line: Omit<ChartDrawingLine, 'id' | 'createdAt'>) => Promise<void> | void;
  onDeleteDrawing?: (id: string) => Promise<void> | void;
  showAnalysisTools?: boolean;
  activeSignal?: TradingSignal | null;
  liveTick?: LivePriceTick | null;
  liveFormingEnabled?: boolean;
  onToggleLiveForming?: () => void;
  liveTickIntervalMs?: 500 | 1000 | 2000 | 5000;
  wsStreaming?: boolean;
  onCycleLiveTickInterval?: () => void;
}

interface InteractiveChartCanvasProps {
  symbol: string;
  timeframe: Timeframe;
  candles: NormalizedCandle[];
  seriesKind: MainSeriesKind;
  liveFormingActive: boolean;
  countdownText: string;
  enabledIndicators: IndicatorId[];
  indicatorSettings: IndicatorSettings;
  theme: ThemeMode;
  height: number;
  showSrLines: boolean;
  supportResistanceLevels: SupportResistanceLevel[];
  showSignalMarkers: boolean;
  signalMarkers: ChartSignalMarker[];
  drawings: ChartDrawingLine[];
  activeSignal?: TradingSignal | null;
}

const InteractiveChartCanvas: React.FC<InteractiveChartCanvasProps> = ({
  symbol,
  timeframe,
  candles,
  seriesKind,
  liveFormingActive,
  countdownText,
  enabledIndicators,
  indicatorSettings,
  theme,
  height,
  showSrLines,
  supportResistanceLevels,
  showSignalMarkers,
  signalMarkers,
  drawings,
  activeSignal,
}) => {
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const oscContainerRef = useRef<HTMLDivElement | null>(null);
  const mainChartRef = useRef<IChartApi | null>(null);
  const oscChartRef = useRef<IChartApi | null>(null);

  const baseSeriesRef = useRef<BasePriceSeriesApi | null>(null);
  const loadedSeriesKeyRef = useRef<string>('');
  const lastBarTimeRef = useRef<number>(0);
  const candleByTimeRef = useRef<Map<number, NormalizedCandle>>(new Map());
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lineOverlayMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const oscLineMapRef = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const oscHistRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const [hoveredCandle, setHoveredCandle] = useState<NormalizedCandle | null>(null);

  const hasOscillator = useMemo(
    () => enabledIndicators.some((id) => id === 'RSI' || id === 'MACD' || id === 'ATR'),
    [enabledIndicators]
  );

  // Precompute all active indicator values using customizable indicator settings
  const computed = useMemo(() => {
    return {
      VWAP: enabledIndicators.includes('VWAP') ? calculateVWAP(candles).points : [],
      EMA8: enabledIndicators.includes('EMA8') ? calculateEMA(candles, 8) : [],
      EMA13: enabledIndicators.includes('EMA13') ? calculateEMA(candles, 13) : [],
      EMA20: enabledIndicators.includes('EMA20') ? calculateEMA(candles, 20) : [],
      EMA50: enabledIndicators.includes('EMA50') ? calculateEMA(candles, 50) : [],
      EMA200: enabledIndicators.includes('EMA200') ? calculateEMA(candles, 200) : [],
      SUPERTREND: enabledIndicators.includes('SUPERTREND')
        ? calculateSupertrend(
            candles,
            indicatorSettings.supertrendAtrPeriod,
            indicatorSettings.supertrendMultiplier
          )
        : [],
      BB: enabledIndicators.includes('BB')
        ? calculateBollingerBands(candles, indicatorSettings.bbPeriod, indicatorSettings.bbStdDev)
        : [],
      RSI: enabledIndicators.includes('RSI')
        ? calculateRSI(candles, indicatorSettings.rsiPeriod)
        : [],
      MACD: enabledIndicators.includes('MACD') ? calculateMACD(candles, 12, 26, 9) : [],
      ATR: enabledIndicators.includes('ATR')
        ? calculateATR(candles, indicatorSettings.atrPeriod)
        : [],
    };
  }, [candles, enabledIndicators, indicatorSettings]);

  // 1. Mount main chart instance ONCE per theme/height (never reloads on indicator/overlay toggles)
  useEffect(() => {
    const el = mainContainerRef.current;
    if (!el) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: Math.max(260, el.clientWidth || 320),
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
      localization: {
        timeFormatter: (time: Time) => formatIstCrosshairTime(time, isIntradayTimeframe(timeframe)),
      },
      timeScale: {
        borderColor: isDark ? '#334155' : '#e2e8f0',
        timeVisible: isIntradayTimeframe(timeframe),
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatIstTickMark(time, tickMarkType, isIntradayTimeframe(timeframe)),
      },
    });

    mainChartRef.current = chart;
    lineOverlayMapRef.current.clear();
    volumeSeriesRef.current = null;
    priceLinesRef.current = [];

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
      loadedSeriesKeyRef.current = '';
      lastBarTimeRef.current = 0;
      priceLinesRef.current = [];
      chart.remove();
      mainChartRef.current = null;
    };
  }, [theme, height]);

  // 2. Update base price series (Candlestick / Line / Area) with zero-reload live .update() forming candles!
  useEffect(() => {
    const chart = mainChartRef.current;
    if (!chart) return;

    if (candles.length === 0) {
      if (baseSeriesRef.current) {
        chart.removeSeries(baseSeriesRef.current);
        baseSeriesRef.current = null;
        loadedSeriesKeyRef.current = '';
        lastBarTimeRef.current = 0;
        priceLinesRef.current = [];
      }
      candleByTimeRef.current = new Map();
      return;
    }

    const dedupMap = new Map<number, NormalizedCandle>();
    for (const c of candles) {
      if (Number.isFinite(c.time) && Number.isFinite(c.close)) dedupMap.set(c.time, c);
    }
    const safeCandles = Array.from(dedupMap.values()).sort((a, b) => a.time - b.time);
    if (safeCandles.length === 0) return;

    candleByTimeRef.current = new Map(safeCandles.map((c) => [c.time, c]));
    const firstBar = safeCandles[0];
    const lastBar = safeCandles[safeCandles.length - 1];
    const nextSeriesKey = `${symbol}|${timeframe}|${seriesKind}|${firstBar.time}`;

    // Fast path: Live forming candle update in place via series.update() — preserves user zoom & scroll!
    if (
      baseSeriesRef.current &&
      loadedSeriesKeyRef.current === nextSeriesKey &&
      lastBar.time >= lastBarTimeRef.current
    ) {
      if (seriesKind === 'candlestick') {
        (baseSeriesRef.current as ISeriesApi<'Candlestick'>).update({
          time: lastBar.time as UTCTimestamp,
          open: lastBar.open,
          high: lastBar.high,
          low: lastBar.low,
          close: lastBar.close,
        });
      } else {
        (baseSeriesRef.current as ISeriesApi<'Line'> | ISeriesApi<'Area'>).update({
          time: lastBar.time as UTCTimestamp,
          value: lastBar.close,
        });
      }
      lastBarTimeRef.current = lastBar.time;
      return;
    }

    // Full reload path: symbol, timeframe, seriesKind, or dataset start changed
    if (baseSeriesRef.current) {
      chart.removeSeries(baseSeriesRef.current);
      baseSeriesRef.current = null;
      priceLinesRef.current = [];
    }

    if (seriesKind === 'candlestick') {
      const s = chart.addCandlestickSeries({
        upColor: '#15803d',
        downColor: '#b91c1c',
        borderVisible: false,
        wickUpColor: '#15803d',
        wickDownColor: '#b91c1c',
      });
      s.setData(
        safeCandles.map((c) => ({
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
      s.setData(safeCandles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
      baseSeriesRef.current = s;
    } else {
      const s = chart.addAreaSeries({
        lineColor: '#1e40af',
        topColor: 'rgba(30, 64, 175, 0.20)',
        bottomColor: 'rgba(30, 64, 175, 0.01)',
        lineWidth: 2,
      });
      s.setData(safeCandles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
      baseSeriesRef.current = s;
    }

    loadedSeriesKeyRef.current = nextSeriesKey;
    lastBarTimeRef.current = lastBar.time;
    const intra = isIntradayTimeframe(timeframe);
    chart.applyOptions({
      localization: {
        timeFormatter: (time: Time) => formatIstCrosshairTime(time, intra),
      },
      timeScale: {
        timeVisible: intra,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatIstTickMark(time, tickMarkType, intra),
      },
    });
    chart.timeScale().fitContent();
  }, [candles, seriesKind, symbol, timeframe]);

  // 2a. Stable crosshair subscription reading live candleByTimeRef
  useEffect(() => {
    const chart = mainChartRef.current;
    if (!chart) return;

    const handleCrosshair = (param: MouseEventParams<Time>) => {
      if (typeof param.time === 'number') {
        const hit = candleByTimeRef.current.get(param.time);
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
  }, [theme, height]);

  // 2b. Sync Horizontal Support/Resistance Lines, User Drawing Lines & Signal Markers without reloading chart
  useEffect(() => {
    const series = baseSeriesRef.current;
    if (!series) return;

    // Clear existing horizontal price lines
    for (const pl of priceLinesRef.current) {
      try {
        series.removePriceLine(pl);
      } catch {
        // Ignore if series was recreated
      }
    }
    priceLinesRef.current = [];

    if (showSrLines && supportResistanceLevels.length > 0) {
      for (const lvl of supportResistanceLevels) {
        const color =
          lvl.kind === 'RESISTANCE'
            ? 'rgba(185, 28, 28, 0.72)'
            : lvl.kind === 'SUPPORT'
            ? 'rgba(21, 128, 61, 0.72)'
            : 'rgba(3, 105, 161, 0.78)';
        const pl = series.createPriceLine({
          price: lvl.price,
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: lvl.label.replace(' (60 bars)', '').replace('Resistance ', '').replace('Support ', ''),
        });
        priceLinesRef.current.push(pl);
      }
    }

    // Always render user-drawn horizontal lines for this symbol
    for (const drawing of drawings) {
      const pl = series.createPriceLine({
        price: drawing.price,
        color: drawing.color || '#1e40af',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: drawing.label,
      });
      priceLinesRef.current.push(pl);
    }

    // Plot active Phase 4 Signal Entry / SL / T1 / T2 / T3 levels when drilling down from Signals
    if (activeSignal) {
      const planLines: Array<{ price: number; color: string; title: string; style: LineStyle }> = [
        { price: activeSignal.entryPrice, color: '#1e40af', title: 'ENTRY', style: LineStyle.Solid },
        { price: activeSignal.stopLoss, color: '#b91c1c', title: 'SL', style: LineStyle.Solid },
        { price: activeSignal.target1, color: '#15803d', title: 'T1', style: LineStyle.Dashed },
        { price: activeSignal.target2, color: '#15803d', title: 'T2', style: LineStyle.Dashed },
        { price: activeSignal.target3, color: '#15803d', title: 'T3', style: LineStyle.Dotted },
      ];
      for (const plCfg of planLines) {
        const pl = series.createPriceLine({
          price: plCfg.price,
          color: plCfg.color,
          lineWidth: 2,
          lineStyle: plCfg.style,
          axisLabelVisible: true,
          title: plCfg.title,
        });
        priceLinesRef.current.push(pl);
      }
    }

    // Signal entry/exit markers
    if (showSignalMarkers && signalMarkers.length > 0) {
      const formatted: SeriesMarker<Time>[] = signalMarkers
        .slice()
        .sort((a, b) => a.time - b.time)
        .map((m) => ({
          time: m.time as UTCTimestamp,
          position: m.position,
          color: m.color,
          shape: m.shape,
          text: m.text,
        }));
      series.setMarkers(formatted);
    } else {
      series.setMarkers([]);
    }
  }, [
    candles,
    seriesKind,
    showSrLines,
    supportResistanceLevels,
    showSignalMarkers,
    signalMarkers,
    drawings,
    activeSignal,
  ]);

  // 3. Dynamically add/remove overlay indicators WITHOUT reloading the main chart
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
      width: Math.max(260, el.clientWidth || 320),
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
      localization: {
        timeFormatter: (time: Time) => formatIstCrosshairTime(time, isIntradayTimeframe(timeframe)),
      },
      timeScale: {
        borderColor: isDark ? '#334155' : '#e2e8f0',
        timeVisible: isIntradayTimeframe(timeframe),
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatIstTickMark(time, tickMarkType, isIntradayTimeframe(timeframe)),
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
          {liveFormingActive ? (
            <span className="forming-pill" title="Live forming candle updating in place">
              <span className="forming-dot" />
              FORMING · {countdownText}
            </span>
          ) : null}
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
              ST({indicatorSettings.supertrendAtrPeriod},{indicatorSettings.supertrendMultiplier}) {lastSt.value.toFixed(2)}
            </span>
          ) : null}
          {lastRsi !== undefined ? (
            <span style={{ color: '#9333ea' }}>RSI({indicatorSettings.rsiPeriod}) {lastRsi.toFixed(1)}</span>
          ) : null}
          {lastAtr !== undefined ? (
            <span style={{ color: '#b45309' }}>ATR({indicatorSettings.atrPeriod}) {lastAtr.toFixed(2)}</span>
          ) : null}
          <button
            type="button"
            className="btn-inline-rt"
            onClick={() => mainChartRef.current?.timeScale().scrollToRealTime()}
            title="Scroll back to latest live forming candle"
          >
            <FastForward size={11} /> Live Bar
          </button>
        </div>
      ) : null}

      <div ref={mainContainerRef} style={{ width: '100%', height }} />

      {hasOscillator ? (
        <div style={{ marginTop: 6, borderTop: '1px solid var(--border-subtle)', paddingTop: 6 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, display: 'flex', gap: 10 }}>
            {enabledIndicators.includes('RSI') ? (
              <span style={{ color: '#9333ea' }}>● RSI ({indicatorSettings.rsiPeriod})</span>
            ) : null}
            {enabledIndicators.includes('MACD') ? <span style={{ color: '#2563eb' }}>● MACD (12,26,9)</span> : null}
            {enabledIndicators.includes('ATR') ? (
              <span style={{ color: '#b45309' }}>● ATR ({indicatorSettings.atrPeriod})</span>
            ) : null}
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
  indicatorSettings = DEFAULT_INDICATOR_SETTINGS,
  candlesData,
  loading,
  error,
  theme,
  onChangeSymbol,
  onChangeTimeframe,
  onToggleIndicator,
  onUpdateIndicatorSettings,
  supportResistanceLevels = [],
  signalMarkers = [],
  drawings = [],
  onAddDrawing,
  onDeleteDrawing,
  showAnalysisTools = false,
  activeSignal = null,
  liveTick = null,
  liveFormingEnabled = true,
  onToggleLiveForming,
  liveTickIntervalMs = 1000,
  wsStreaming = false,
  onCycleLiveTickInterval,
}) => {
  const [seriesKind, setSeriesKind] = useState<MainSeriesKind>('candlestick');
  const [fullscreen, setFullscreen] = useState(false);
  const [showIndicatorDrawer, setShowIndicatorDrawer] = useState(true);
  const [showSrLines, setShowSrLines] = useState(showAnalysisTools);
  const [showSignalMarkers, setShowSignalMarkers] = useState(showAnalysisTools);
  const [showDrawingsBar, setShowDrawingsBar] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Drawing form state
  const [drawPrice, setDrawPrice] = useState('');
  const [drawLabel, setDrawLabel] = useState('');
  const [drawKind, setDrawKind] = useState<ChartDrawingLine['kind']>('SUPPORT');

  // Indicator settings modal draft
  const [draftSettings, setDraftSettings] = useState<IndicatorSettings>(indicatorSettings);

  const [liveCandles, setLiveCandles] = useState<NormalizedCandle[]>(() => candlesData?.candles || []);
  const [countdownText, setCountdownText] = useState<string>(() => getCandleCountdownText(timeframe));

  useEffect(() => {
    setLiveCandles(candlesData?.candles || []);
  }, [candlesData]);

  useEffect(() => {
    if (!liveFormingEnabled || !liveTick) return;
    if (liveTick.symbol.toUpperCase() !== symbol.toUpperCase()) return;
    if (!Number.isFinite(liveTick.price) || liveTick.price <= 0) return;

    setLiveCandles((prev) => {
      if (prev.length === 0) return prev;
      const res = applyLiveTickToCandles(
        prev,
        {
          price: liveTick.price,
          timestampSec: liveTick.timestampSec,
          volumeDelta: liveTick.volumeDelta,
        },
        timeframe
      );
      return res.candles;
    });
  }, [liveTick, liveFormingEnabled, symbol, timeframe]);

  useEffect(() => {
    setCountdownText(getCandleCountdownText(timeframe));
    if (!liveFormingEnabled) return;
    const timer = window.setInterval(() => {
      setCountdownText(getCandleCountdownText(timeframe));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [timeframe, liveFormingEnabled]);

  const candles = liveCandles;
  const freshness = candlesData?.freshness || 'UNAVAILABLE';
  const latestClose = candles[candles.length - 1]?.close;
  const liveFormingActive = Boolean(liveFormingEnabled && candles.length > 0 && liveTick);

  const openSettingsModal = () => {
    setDraftSettings({ ...indicatorSettings });
    setSettingsOpen(true);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateIndicatorSettings?.({
      rsiPeriod: Math.max(2, Math.min(50, Number(draftSettings.rsiPeriod) || 14)),
      supertrendAtrPeriod: Math.max(2, Math.min(50, Number(draftSettings.supertrendAtrPeriod) || 10)),
      supertrendMultiplier: Math.max(0.5, Math.min(10, Number(draftSettings.supertrendMultiplier) || 3)),
      bbPeriod: Math.max(5, Math.min(100, Number(draftSettings.bbPeriod) || 20)),
      bbStdDev: Math.max(0.5, Math.min(5, Number(draftSettings.bbStdDev) || 2)),
      atrPeriod: Math.max(2, Math.min(50, Number(draftSettings.atrPeriod) || 14)),
    });
    setSettingsOpen(false);
  };

  const handleAddDrawingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddDrawing) return;
    const priceNum = Number(drawPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return;

    const color =
      drawKind === 'SUPPORT'
        ? '#15803d'
        : drawKind === 'RESISTANCE'
        ? '#b91c1c'
        : drawKind === 'ALERT'
        ? '#d97706'
        : '#1e40af';

    await onAddDrawing({
      symbol,
      price: Number(priceNum.toFixed(2)),
      label: drawLabel.trim() || `${drawKind} ₹${priceNum.toFixed(2)}`,
      color,
      kind: drawKind,
    });
    setDrawPrice('');
    setDrawLabel('');
  };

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
          {onToggleLiveForming ? (
            <button
              type="button"
              className={`btn btn-sm ${liveFormingEnabled ? 'btn-live-on' : ''}`}
              onClick={onToggleLiveForming}
              title="Toggle live forming candle updates without reloading chart"
            >
              <Radio size={12} className={liveFormingEnabled ? 'pulse-dot-icon' : undefined} />
              {liveFormingEnabled ? (wsStreaming ? 'WS Live' : 'Live') : 'Paused'}
            </button>
          ) : null}
          {onCycleLiveTickInterval && liveFormingEnabled && !wsStreaming ? (
            <button
              type="button"
              className="btn btn-sm mono"
              onClick={onCycleLiveTickInterval}
              title="Cycle live tick speed (0.5s / 1s / 2s / 5s)"
            >
              {liveTickIntervalMs < 1000 ? `${(liveTickIntervalMs / 1000).toFixed(1)}s` : `${liveTickIntervalMs / 1000}s`}
            </button>
          ) : null}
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

          {showAnalysisTools ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${showSrLines ? 'btn-primary' : ''}`}
                onClick={() => setShowSrLines((v) => !v)}
                title="Toggle horizontal Pivot & Swing Support/Resistance overlays"
              >
                <GitCommitHorizontal size={13} />
                S/R Lines
              </button>
              <button
                type="button"
                className={`btn btn-sm ${showSignalMarkers ? 'btn-primary' : ''}`}
                onClick={() => setShowSignalMarkers((v) => !v)}
                title="Toggle historical Entry & Exit signal markers"
              >
                Signals
              </button>
              {onAddDrawing ? (
                <button
                  type="button"
                  className={`btn btn-sm ${showDrawingsBar ? 'btn-primary' : ''}`}
                  onClick={() => setShowDrawingsBar((v) => !v)}
                  title="Draw and manage horizontal price levels"
                >
                  <PencilLine size={13} />
                  Draw ({drawings.length})
                </button>
              ) : null}
            </>
          ) : null}

          <button
            type="button"
            className={`btn btn-sm ${showIndicatorDrawer ? 'btn-primary' : ''}`}
            onClick={() => setShowIndicatorDrawer((v) => !v)}
          >
            <Sliders size={13} />
            Indicators ({enabledIndicators.length})
          </button>

          {onUpdateIndicatorSettings ? (
            <button
              type="button"
              className="btn-icon"
              onClick={openSettingsModal}
              title="Indicator parameter settings"
              aria-label="Indicator parameter settings"
            >
              <Settings2 size={15} />
            </button>
          ) : null}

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

      {/* Interactive Horizontal Price-Level Drawing Toolbar */}
      {showAnalysisTools && showDrawingsBar && onAddDrawing ? (
        <div className="drawing-toolbar">
          <form noValidate onSubmit={(e) => void handleAddDrawingSubmit(e)} className="drawing-form">
            <select
              className="select"
              style={{ width: 122, padding: '5px 8px', fontSize: 12 }}
              value={drawKind}
              onChange={(e) => setDrawKind(e.target.value as ChartDrawingLine['kind'])}
              aria-label="Drawing level type"
            >
              <option value="SUPPORT">Support Line</option>
              <option value="RESISTANCE">Resistance Line</option>
              <option value="ALERT">Trigger / Alert</option>
              <option value="CUSTOM">Custom Level</option>
            </select>
            <input
              className="input mono"
              style={{ width: 118, padding: '5px 8px', fontSize: 12 }}
              type="number"
              step="any"
              placeholder={latestClose ? `₹${latestClose.toFixed(2)}` : 'Price ₹'}
              value={drawPrice}
              onChange={(e) => setDrawPrice(e.target.value)}
              required
            />
            <input
              className="input"
              style={{ width: 150, padding: '5px 8px', fontSize: 12 }}
              placeholder="Label (optional)"
              value={drawLabel}
              onChange={(e) => setDrawLabel(e.target.value)}
            />
            {latestClose ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDrawPrice(latestClose.toFixed(2))}
              >
                Use LTP
              </button>
            ) : null}
            <button type="submit" className="btn btn-sm btn-primary">
              + Plot Line
            </button>
          </form>

          {drawings.length > 0 ? (
            <div className="drawing-chips-row">
              {drawings.map((d) => (
                <span key={d.id} className="drawing-chip mono">
                  <span className="indicator-dot" style={{ backgroundColor: d.color }} />
                  {d.label}: ₹{d.price.toFixed(2)}
                  {onDeleteDrawing ? (
                    <button
                      type="button"
                      className="drawing-del-btn"
                      onClick={() => void onDeleteDrawing(d.id)}
                      aria-label={`Remove ${d.label}`}
                    >
                      <Trash2 size={11} />
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <Card
        title={`${symbol} — Interactive Chart (${timeframe})`}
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
              'Connect Upstox or Yahoo Finance in your backend `.env`, or toggle DEMO Preview Mode to inspect charts, indicators, S/R lines and markers.'
            }
          />
        ) : (
          <InteractiveChartCanvas
            symbol={symbol}
            timeframe={timeframe}
            candles={candles}
            liveFormingActive={liveFormingActive}
            countdownText={countdownText}
            seriesKind={seriesKind}
            enabledIndicators={enabledIndicators}
            indicatorSettings={indicatorSettings}
            theme={theme}
            height={380}
            showSrLines={showSrLines}
            supportResistanceLevels={supportResistanceLevels}
            showSignalMarkers={showSignalMarkers}
            signalMarkers={signalMarkers}
            drawings={drawings}
            activeSignal={activeSignal}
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
            symbol={symbol}
            timeframe={timeframe}
            candles={candles}
            liveFormingActive={liveFormingActive}
            countdownText={countdownText}
            seriesKind={seriesKind}
            enabledIndicators={enabledIndicators}
            indicatorSettings={indicatorSettings}
            theme={theme}
            height={520}
            showSrLines={showSrLines}
            supportResistanceLevels={supportResistanceLevels}
            showSignalMarkers={showSignalMarkers}
            signalMarkers={signalMarkers}
            drawings={drawings}
            activeSignal={activeSignal}
          />
        )}
      </Modal>

      <Modal
        isOpen={settingsOpen}
        title="Indicator Parameter Settings"
        onClose={() => setSettingsOpen(false)}
        size="sm"
      >
        <form noValidate onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>RSI Period</label>
              <input
                className="input mono"
                type="number"
                min={2}
                max={50}
                value={draftSettings.rsiPeriod}
                onChange={(e) => setDraftSettings({ ...draftSettings, rsiPeriod: Number(e.target.value) })}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>ATR Period</label>
              <input
                className="input mono"
                type="number"
                min={2}
                max={50}
                value={draftSettings.atrPeriod}
                onChange={(e) => setDraftSettings({ ...draftSettings, atrPeriod: Number(e.target.value) })}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>Supertrend ATR</label>
              <input
                className="input mono"
                type="number"
                min={2}
                max={50}
                value={draftSettings.supertrendAtrPeriod}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, supertrendAtrPeriod: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>
                Supertrend Factor
              </label>
              <input
                className="input mono"
                type="number"
                step="any"
                min={0.5}
                max={10}
                value={draftSettings.supertrendMultiplier}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, supertrendMultiplier: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>
                Bollinger Period
              </label>
              <input
                className="input mono"
                type="number"
                min={5}
                max={100}
                value={draftSettings.bbPeriod}
                onChange={(e) => setDraftSettings({ ...draftSettings, bbPeriod: Number(e.target.value) })}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>
                Bollinger StdDev
              </label>
              <input
                className="input mono"
                type="number"
                step="any"
                min={0.5}
                max={5}
                value={draftSettings.bbStdDev}
                onChange={(e) => setDraftSettings({ ...draftSettings, bbStdDev: Number(e.target.value) })}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setDraftSettings({ ...DEFAULT_INDICATOR_SETTINGS })}
            >
              Reset Defaults
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setSettingsOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-sm btn-primary">
                Apply Parameters
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
};
