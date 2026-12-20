import React, { useMemo } from 'react';
import { AlertTriangle, FlaskConical, RefreshCw, Settings } from 'lucide-react';
import { AVAILABLE_INDEX_PRESETS } from '../config/appConfig';
import { useDashboardData } from '../hooks/useDashboardData';
import {
  ApiHealthSnapshot,
  IndicatorId,
  MarketSessionInfo,
  Timeframe,
} from '../types/market';
import { NavRouteId } from '../types/navigation';
import { UserPreferences } from '../types/preferences';
import { LivePriceTick } from '../utils/liveCandleEngine';
import { generateRuleBasedCommentary } from '../utils/marketCommentary';
import { StatusBadge } from '../components/common/StatusBadge';
import { FiiDiiPanel } from '../components/dashboard/FiiDiiPanel';
import { IndexCardsStrip } from '../components/dashboard/IndexCardsStrip';
import { MarketChartPanel } from '../components/dashboard/MarketChartPanel';
import { MarketCommentaryPanel } from '../components/dashboard/MarketCommentaryPanel';
import { MarketOverviewPanels } from '../components/dashboard/MarketOverviewPanels';

interface DashboardPageProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  liveTicks?: Record<string, LivePriceTick>;
  wsStreaming?: boolean;
  onCycleTickInterval?: () => void;
  onOpenStockAnalysis: (symbol: string) => void;
  onNavigate: (route: NavRouteId) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  apiHealth,
  isOnline,
  liveTicks = {},
  wsStreaming = false,
  onCycleTickInterval,
  onOpenStockAnalysis,
  onNavigate,
}) => {
  const {
    indexCards,
    updateIndexCards,
    resetIndexCards,
    quotes,
    quotesLoading,
    quotesError,
    candlesData,
    candlesLoading,
    candlesError,
    overview,
    overviewLoading,
    overviewError,
    fiiDii,
    fiiDiiLoading,
    saveFiiDiiManualEntry,
    deleteFiiDiiManualEntry,
    refreshAll,
  } = useDashboardData({
    chartSymbol: preferences.activeChartSymbol,
    timeframe: preferences.defaultTimeframe,
    demoMode: preferences.demoModeEnabled,
    isOnline,
    activeProvider: preferences.activeProvider,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride || preferences.workerBaseUrl,
  });

  const handleToggleIndicator = (id: IndicatorId) => {
    const exists = preferences.enabledIndicators.includes(id);
    const next = exists
      ? preferences.enabledIndicators.filter((i) => i !== id)
      : [...preferences.enabledIndicators, id];
    onUpdatePreferences({ enabledIndicators: next });
  };

  const mergedQuotes = useMemo(() => {
    const merged = { ...quotes };
    for (const [sym, tick] of Object.entries(liveTicks)) {
      const existing = merged[sym];
      if (existing) {
        merged[sym] = {
          ...existing,
          lastPrice: tick.price,
          change: tick.change,
          changePercent: tick.changePercent,
          freshness: tick.freshness,
        };
      }
    }
    return merged;
  }, [quotes, liveTicks]);

  const availableChartSymbols = useMemo(() => {
    const fromCards = indexCards.map((c) => c.symbol);
    const fromPresets = AVAILABLE_INDEX_PRESETS.map((p) => p.symbol);
    return Array.from(new Set([...fromCards, ...fromPresets]));
  }, [indexCards]);

  const commentaryItems = useMemo(
    () =>
      generateRuleBasedCommentary({
        chartSymbol: preferences.activeChartSymbol,
        candles: candlesData?.candles || [],
        quotes,
        overview,
        fiiDii,
        sessionInfo,
      }),
    [preferences.activeChartSymbol, candlesData, quotes, overview, fiiDii, sessionInfo]
  );

  const overallFreshness = preferences.demoModeEnabled
    ? 'DEMO'
    : candlesData?.freshness || overview?.freshness || 'UNAVAILABLE';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Data Mode & Controls Strip */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <StatusBadge
            label={preferences.demoModeEnabled ? 'DEMO PREVIEW MODE' : `PROVIDER: ${preferences.activeProvider.toUpperCase()}`}
            tone={preferences.demoModeEnabled ? 'warning' : apiHealth.status === 'ONLINE' ? 'positive' : 'neutral'}
          />
          {!preferences.demoModeEnabled && quotesError ? (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {quotesError}
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
            onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
            title="Toggle explicitly labeled synthetic DEMO data to preview charts, indicators, breadth & FII/DII without a live broker key"
          >
            <FlaskConical size={13} />
            {preferences.demoModeEnabled ? 'Exit DEMO Mode' : 'Preview DEMO Data'}
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void refreshAll()}
            disabled={quotesLoading || candlesLoading}
          >
            <RefreshCw size={13} />
            Refresh
          </button>

          <button type="button" className="btn btn-sm" onClick={() => onNavigate('settings')}>
            <Settings size={13} />
            Providers
          </button>
        </div>
      </div>

      {/* Explicit DEMO Warning Banner whenever DEMO mode is active */}
      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO DATA ACTIVE:</strong> Prices, candles, breadth, and FII/DII figures shown below are synthetic development samples — never real-time NSE/BSE quotes. Turn off DEMO Mode and configure Upstox or Yahoo Finance in your backend for live/delayed data.
          </span>
        </div>
      ) : null}

      {/* A. Horizontally Scrollable Customizable Index Cards */}
      <IndexCardsStrip
        cards={indexCards}
        quotes={mergedQuotes}
        activeSymbol={preferences.activeChartSymbol}
        sessionInfo={sessionInfo}
        loading={quotesLoading}
        onSelectSymbol={(sym) => onUpdatePreferences({ activeChartSymbol: sym })}
        onSaveCards={updateIndexCards}
        onResetCards={resetIndexCards}
      />

      {/* C & D. Main Interactive Market Chart + All 12 Selectable Indicators */}
      <MarketChartPanel
        symbol={preferences.activeChartSymbol}
        availableSymbols={availableChartSymbols}
        timeframe={preferences.defaultTimeframe}
        enabledIndicators={preferences.enabledIndicators}
        indicatorSettings={preferences.indicatorSettings}
        candlesData={candlesData}
        loading={candlesLoading}
        error={candlesError}
        theme={preferences.theme}
        onChangeSymbol={(sym) => onUpdatePreferences({ activeChartSymbol: sym })}
        onChangeTimeframe={(tf: Timeframe) => onUpdatePreferences({ defaultTimeframe: tf })}
        onToggleIndicator={handleToggleIndicator}
        onUpdateIndicatorSettings={(next) => onUpdatePreferences({ indicatorSettings: next })}
        liveTick={liveTicks[preferences.activeChartSymbol.toUpperCase()] || liveTicks[preferences.activeChartSymbol] || null}
        liveFormingEnabled={preferences.liveTickerEnabled}
        onToggleLiveForming={() => onUpdatePreferences({ liveTickerEnabled: !preferences.liveTickerEnabled })}
        liveTickIntervalMs={preferences.liveTickIntervalMs}
        wsStreaming={wsStreaming}
        onCycleLiveTickInterval={onCycleTickInterval}
      />

      {/* B & F. FII/DII Panel + Rule-Based Market Overview */}
      <div className="grid-auto-2">
        <FiiDiiPanel
          data={fiiDii}
          loading={fiiDiiLoading}
          onSaveManualEntry={saveFiiDiiManualEntry}
          onDeleteManualEntry={deleteFiiDiiManualEntry}
        />
        <MarketCommentaryPanel items={commentaryItems} freshness={overallFreshness} />
      </div>

      {/* E. Market Overview (Breadth, 52W, Volume, Sector Performance, Major Movements) */}
      <MarketOverviewPanels
        overview={overview}
        loading={overviewLoading}
        error={overviewError}
        onSelectSymbol={(sym) => onUpdatePreferences({ activeChartSymbol: sym })}
        onSelectStock={onOpenStockAnalysis}
      />
    </div>
  );
};
