import React, { useEffect, useState } from 'react';
import { AlertTriangle, Cloud, FlaskConical, RefreshCw } from 'lucide-react';
import { formatIstTimestamp } from '../config/marketHours';
import { useOptionsData } from '../hooks/useOptionsData';
import { ApiHealthSnapshot } from '../types/market';
import { NavRouteId } from '../types/navigation';
import { OptionLegQuote, StrategyLeg } from '../types/options';
import { UserPreferences } from '../types/preferences';
import { buildStrategyPresetLegs } from '../utils/optionsEngine';
import { StatusBadge, freshnessToTone } from '../components/common/StatusBadge';
import { FnoUnderlyingPicker } from '../components/options/FnoUnderlyingPicker';
import { OptionChainTable } from '../components/options/OptionChainTable';
import { OptionSourceModal } from '../components/options/OptionSourceModal';
import { OptionTradeAnalysisPanel } from '../components/options/OptionTradeAnalysisPanel';
import { OptionsAnalysisPanel } from '../components/options/OptionsAnalysisPanel';
import { OptionsStrategyBuilder } from '../components/options/OptionsStrategyBuilder';

type OptionsTab = 'chain' | 'analysis' | 'builder';

interface OptionsPageProps {
  initialUnderlying?: string | null;
  onClearInitialUnderlying?: () => void;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  apiHealth: ApiHealthSnapshot;
  isOnline: boolean;
  onNavigate: (route: NavRouteId) => void;
}

export const OptionsPage: React.FC<OptionsPageProps> = ({
  initialUnderlying,
  onClearInitialUnderlying,
  preferences,
  onUpdatePreferences,
  apiHealth,
  isOnline,
}) => {
  const [underlying, setUnderlying] = useState(initialUnderlying || 'NIFTY 50');
  const [expiryDate, setExpiryDate] = useState('');
  const [activeTab, setActiveTab] = useState<OptionsTab>('chain');
  const [selectedContract, setSelectedContract] = useState<OptionLegQuote | null>(null);
  const [strategyLegs, setStrategyLegs] = useState<StrategyLeg[]>([]);
  const [sourceModalOpen, setSourceModalOpen] = useState(false);

  // Sync if navigated here from Stock Analysis for a specific F&O stock
  useEffect(() => {
    if (initialUnderlying) {
      setUnderlying(initialUnderlying);
      setExpiryDate('');
      setSelectedContract(null);
      setStrategyLegs([]);
      onClearInitialUnderlying?.();
    }
  }, [initialUnderlying, onClearInitialUnderlying]);

  const {
    snapshot,
    underlyings,
    directorySource,
    watchlists,
    analytics,
    loading,
    error,
    savedStrategies,
    saveStrategy,
    deleteStrategy,
    refresh,
  } = useOptionsData({
    underlying,
    expiryDate,
    demoMode: preferences.demoModeEnabled,
    isOnline,
    apiBaseUrlOverride: preferences.apiBaseUrlOverride || preferences.workerBaseUrl,
    workerBaseUrl: preferences.workerBaseUrl,
    optionChainSource: preferences.optionChainSource,
  });

  useEffect(() => {
    setSelectedContract(null);
  }, [underlying, expiryDate]);

  useEffect(() => {
    if (snapshot && snapshot.available && strategyLegs.length === 0) {
      setStrategyLegs(buildStrategyPresetLegs('BULL_CALL_SPREAD', snapshot));
    }
  }, [snapshot, strategyLegs.length]);

  const handleChangeUnderlying = (nextSym: string) => {
    setUnderlying(nextSym);
    setExpiryDate('');
    setSelectedContract(null);
    setStrategyLegs([]);
  };

  const handleAddLegToBuilder = (leg: OptionLegQuote, side: 'BUY' | 'SELL') => {
    setStrategyLegs((prev) => [
      ...prev,
      {
        id: `leg-${leg.strike}-${leg.optionType}-${side}-${Date.now()}`,
        side,
        optionType: leg.optionType,
        strike: leg.strike,
        lots: 1,
        premium: leg.ltp,
        iv: leg.iv ?? 15,
      },
    ]);
    setActiveTab('builder');
  };

  const freshness = snapshot?.freshness || (preferences.demoModeEnabled ? 'DEMO' : 'UNAVAILABLE');
  const sourceLabel = preferences.demoModeEnabled
    ? 'DEMO'
    : preferences.optionChainSource === 'worker'
    ? 'WORKER'
    : preferences.optionChainSource === 'backend'
    ? 'API'
    : preferences.workerBaseUrl
    ? 'AUTO (WORKER→API)'
    : 'AUTO (API)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Controls Bar */}
      <div className="dashboard-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* Searchable All 210+ NSE/BSE F&O Stocks & Indices Picker */}
          <FnoUnderlyingPicker
            selectedSymbol={underlying}
            underlyings={underlyings}
            directorySource={directorySource}
            watchlists={watchlists}
            onSelect={handleChangeUnderlying}
          />

          <select
            className="select mono"
            style={{ width: 'auto', minWidth: 138, padding: '6px 8px' }}
            value={snapshot?.expiryDate || expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            disabled={!snapshot || snapshot.availableExpiries.length === 0}
            aria-label="Option Expiry Date"
          >
            {snapshot && snapshot.availableExpiries.length > 0 ? (
              snapshot.availableExpiries.map((exp) => (
                <option key={exp} value={exp}>
                  Exp: {exp}
                </option>
              ))
            ) : (
              <option value="">Nearest Expiry</option>
            )}
          </select>

          <StatusBadge label={freshness} tone={freshnessToTone(freshness)} />

          {snapshot ? (
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Spot <strong>₹{snapshot.spotPrice.toLocaleString('en-IN')}</strong> · DTE{' '}
              {snapshot.daysToExpiry}d · {snapshot.provider} · {formatIstTimestamp(snapshot.lastUpdated)}
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSourceModalOpen(true)}
            title="Configure Cloudflare Worker URL or Node.js Backend API source for All-Stocks Option Chain"
          >
            <Cloud size={13} />
            Source: {sourceLabel}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${preferences.demoModeEnabled ? 'btn-primary' : ''}`}
            onClick={() => onUpdatePreferences({ demoModeEnabled: !preferences.demoModeEnabled })}
          >
            <FlaskConical size={13} />
            {preferences.demoModeEnabled ? 'Exit DEMO Mode' : 'Preview DEMO Data'}
          </button>

          <button type="button" className="btn btn-sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </div>

      {preferences.demoModeEnabled ? (
        <div className="demo-callout" role="status">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            <strong>DEMO OPTION CHAIN ACTIVE ({underlyings.length} F&amp;O Underlyings):</strong> Strikes, premiums, Greeks, IV skew, and option charts below are Black-Scholes-calibrated synthetic DEMO samples. Click <strong>Source</strong> to paste your Cloudflare Worker URL or Backend API for live all-stocks option chains.
          </span>
        </div>
      ) : null}

      {/* Section Navigation Pills */}
      <div className="filter-pill-row" role="tablist" aria-label="Options Workstation Sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chain'}
          className={`filter-pill ${activeTab === 'chain' ? 'active' : ''}`}
          onClick={() => setActiveTab('chain')}
        >
          Option Chain
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'analysis'}
          className={`filter-pill ${activeTab === 'analysis' ? 'active' : ''}`}
          onClick={() => setActiveTab('analysis')}
        >
          OI, PCR &amp; Max Pain Analysis
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'builder'}
          className={`filter-pill ${activeTab === 'builder' ? 'active' : ''}`}
          onClick={() => setActiveTab('builder')}
        >
          Strategy Builder &amp; Payoff ({strategyLegs.length} Legs)
        </button>
      </div>

      {/* Selected Option Contract Trade Analysis Panel */}
      {snapshot && selectedContract ? (
        <OptionTradeAnalysisPanel
          snapshot={snapshot}
          leg={selectedContract}
          timeframe={preferences.defaultTimeframe}
          demoMode={preferences.demoModeEnabled}
          isOnline={isOnline}
          theme={preferences.theme}
          onAddLegToBuilder={handleAddLegToBuilder}
          onClose={() => setSelectedContract(null)}
        />
      ) : null}

      {/* TAB 1: OPTION CHAIN */}
      {activeTab === 'chain' ? (
        <OptionChainTable
          snapshot={snapshot}
          analytics={analytics}
          selectedContractKey={selectedContract?.instrumentKey ?? null}
          loading={loading}
          error={error}
          onSelectContract={(leg) => setSelectedContract(leg)}
          onAddLegToBuilder={handleAddLegToBuilder}
        />
      ) : null}

      {/* TAB 2: OPTIONS ANALYSIS */}
      {activeTab === 'analysis' ? (
        snapshot && analytics ? (
          <OptionsAnalysisPanel snapshot={snapshot} analytics={analytics} />
        ) : (
          <OptionChainTable
            snapshot={null}
            analytics={null}
            selectedContractKey={null}
            loading={loading}
            error={error}
            onSelectContract={() => undefined}
            onAddLegToBuilder={() => undefined}
          />
        )
      ) : null}

      {/* TAB 3: STRATEGY BUILDER & PAYOFF */}
      {activeTab === 'builder' ? (
        <OptionsStrategyBuilder
          snapshot={snapshot}
          legs={strategyLegs}
          savedStrategies={savedStrategies}
          onChangeLegs={setStrategyLegs}
          onSaveStrategy={saveStrategy}
          onDeleteStrategy={deleteStrategy}
        />
      ) : null}

      <OptionSourceModal
        isOpen={sourceModalOpen}
        sourceMode={preferences.optionChainSource}
        workerBaseUrl={preferences.workerBaseUrl}
        apiBaseUrl={apiHealth.apiBaseUrl}
        onClose={() => setSourceModalOpen(false)}
        onSave={(patch) => onUpdatePreferences(patch)}
      />
    </div>
  );
};
