import React, { useEffect, useRef, useState } from 'react';
import {
  createChart,
  ColorType,
  CrosshairMode,
  IChartApi,
  CandlestickData,
  LineData,
  AreaData,
  Time,
  TickMarkType,
  UTCTimestamp,
} from 'lightweight-charts';
import { formatIstCrosshairTime, formatIstTickMark } from '../../utils/chartTimeFormatters';
import { Maximize2 } from 'lucide-react';
import { DataFreshness, NormalizedCandle } from '../../types/market';
import { ThemeMode } from '../../types/preferences';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';
import { StatusBadge, freshnessToTone } from './StatusBadge';

export type ChartSeriesType = 'candlestick' | 'line' | 'area';

interface BaseChartProps {
  title: string;
  candles: NormalizedCandle[];
  freshness: DataFreshness;
  theme: ThemeMode;
  height?: number;
  seriesType?: ChartSeriesType;
  onSeriesTypeChange?: (type: ChartSeriesType) => void;
  emptyMessage?: string;
}

const ChartCanvas: React.FC<{
  candles: NormalizedCandle[];
  theme: ThemeMode;
  height: number;
  seriesType: ChartSeriesType;
}> = ({ candles, theme, height, seriesType }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    // Deduplicate by timestamp & sort strictly ascending to prevent lightweight-charts assertion crashes
    const cleanMap = new Map<number, NormalizedCandle>();
    for (const c of candles) {
      if (Number.isFinite(c.time) && Number.isFinite(c.close)) cleanMap.set(c.time, c);
    }
    const safeCandles = Array.from(cleanMap.values()).sort((a, b) => a.time - b.time);
    if (safeCandles.length === 0) return;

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
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: isDark ? '#334155' : '#e2e8f0',
      },
      localization: {
        timeFormatter: (time: Time) => formatIstCrosshairTime(time, true),
      },
      timeScale: {
        borderColor: isDark ? '#334155' : '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatIstTickMark(time, tickMarkType, true),
      },
    });
    chartRef.current = chart;

    if (seriesType === 'candlestick') {
      const series = chart.addCandlestickSeries({
        upColor: '#15803d',
        downColor: '#b91c1c',
        borderVisible: false,
        wickUpColor: '#15803d',
        wickDownColor: '#b91c1c',
      });
      const data: CandlestickData<UTCTimestamp>[] = safeCandles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }));
      series.setData(data);
    } else if (seriesType === 'line') {
      const series = chart.addLineSeries({
        color: '#1e40af',
        lineWidth: 2,
      });
      const data: LineData<UTCTimestamp>[] = safeCandles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.close,
      }));
      series.setData(data);
    } else {
      const series = chart.addAreaSeries({
        lineColor: '#1e40af',
        topColor: 'rgba(30, 64, 175, 0.22)',
        bottomColor: 'rgba(30, 64, 175, 0.01)',
        lineWidth: 2,
      });
      const data: AreaData<UTCTimestamp>[] = safeCandles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.close,
      }));
      series.setData(data);
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = Math.floor(entry.contentRect.width);
        if (width > 0) {
          chart.applyOptions({ width });
        }
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [candles, height, seriesType, theme]);

  return <div ref={containerRef} style={{ width: '100%', height }} />;
};

export const BaseChart: React.FC<BaseChartProps> = ({
  title,
  candles,
  freshness,
  theme,
  height = 300,
  seriesType = 'candlestick',
  onSeriesTypeChange,
  emptyMessage = 'No live or historical candles loaded yet. Configure your Worker/Backend in Settings or toggle Preview DEMO Data.',
}) => {
  const [fullscreen, setFullscreen] = useState(false);

  return (
    <div className="chart-shell">
      <div className="chart-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 13 }}>{title}</strong>
          <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {onSeriesTypeChange ? (
            <>
              {(['candlestick', 'line', 'area'] as ChartSeriesType[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`btn btn-sm ${seriesType === mode ? 'btn-primary' : ''}`}
                  onClick={() => onSeriesTypeChange(mode)}
                >
                  {mode === 'candlestick' ? 'Candles' : mode === 'line' ? 'Line' : 'Area'}
                </button>
              ))}
            </>
          ) : null}
          <button
            type="button"
            className="btn-icon"
            onClick={() => setFullscreen(true)}
            title="Expand chart fullscreen"
            aria-label="Expand chart fullscreen"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>

      {candles.length === 0 ? (
        <EmptyState title="No Chart Data" description={emptyMessage} />
      ) : (
        <ChartCanvas candles={candles} theme={theme} height={height} seriesType={seriesType} />
      )}

      <Modal
        isOpen={fullscreen}
        title={`${title} (${freshness})`}
        onClose={() => setFullscreen(false)}
        size="full"
      >
        {candles.length === 0 ? (
          <EmptyState title="No Chart Data" description={emptyMessage} />
        ) : (
          <ChartCanvas candles={candles} theme={theme} height={520} seriesType={seriesType} />
        )}
      </Modal>
    </div>
  );
};
