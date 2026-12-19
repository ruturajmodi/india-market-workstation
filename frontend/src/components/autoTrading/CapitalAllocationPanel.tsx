import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Info, RotateCcw, XCircle } from 'lucide-react';
import {
  DEFAULT_AUTO_CAPITAL_CONFIG,
  DEFAULT_PRIORITY_WEIGHTS,
} from '../../config/autoTradingConfig';
import { capitalAllocationManager } from '../../services/autoTrading';
import {
  AutoCapitalConfig,
  AutoDailySessionCounter,
  CapitalAllocationSnapshot,
  SizingInstrumentType,
  WeeklyLossStatus,
} from '../../types/autoTrading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface CapitalAllocationPanelProps {
  config: AutoCapitalConfig;
  snapshot: CapitalAllocationSnapshot;
  weeklyLoss: WeeklyLossStatus;
  dailyCounter: AutoDailySessionCounter;
  dailyHistory: AutoDailySessionCounter[];
  onChangeConfig: (next: AutoCapitalConfig) => void;
}

export const CapitalAllocationPanel: React.FC<CapitalAllocationPanelProps> = ({
  config,
  snapshot,
  weeklyLoss,
  dailyCounter,
  dailyHistory,
  onChangeConfig,
}) => {
  // Interactive Equity / Options Position Sizing Calculator state
  const [simType, setSimType] = useState<SizingInstrumentType>('EQUITY');
  const [simSymbol, setSimSymbol] = useState('RELIANCE');
  const [simEntry, setSimEntry] = useState('1280');
  const [simSl, setSimSl] = useState('1268');
  const [simLotSize, setSimLotSize] = useState('1');
  const [simOptPremium, setSimOptPremium] = useState('140');
  const [simOptSl, setSimOptSl] = useState('120');
  const [simOptLot, setSimOptLot] = useState('75');

  const patch = (p: Partial<AutoCapitalConfig>) => {
    onChangeConfig({
      ...config,
      ...p,
      operatingPolicy: 'WAIT',
    });
  };

  const sizingPreview = useMemo(() => {
    if (simType === 'OPTIONS') {
      return capitalAllocationManager.calculatePositionSize({
        instrumentType: 'OPTIONS',
        symbol: simSymbol,
        entryPrice: Number(simOptPremium) || 140,
        stopLoss: Number(simOptSl) || 120,
        optionPremium: Number(simOptPremium) || 140,
        optionStopLossPremium: Number(simOptSl) || 120,
        lotSize: Math.max(1, Number(simOptLot) || 75),
        config,
        snapshot,
      });
    }
    return capitalAllocationManager.calculatePositionSize({
      instrumentType: 'EQUITY',
      symbol: simSymbol,
      entryPrice: Number(simEntry) || 1280,
      stopLoss: Number(simSl) || 1268,
      lotSize: Math.max(1, Number(simLotSize) || 1),
      config,
      snapshot,
    });
  }, [simType, simSymbol, simEntry, simSl, simLotSize, simOptPremium, simOptSl, simOptLot, config, snapshot]);

  const dailyCols: DataTableColumn<AutoDailySessionCounter>[] = [
    {
      key: 'date',
      header: 'IST Session Date',
      render: (d) => <strong className="mono">{d.sessionDateIst}</strong>,
    },
    {
      key: 'completed',
      header: 'Completed / Limit',
      align: 'right',
      render: (d) => (
        <span className="mono">
          {d.globalCompletedEntries} / {d.maxDailyCompletedEntries}
        </span>
      ),
    },
    {
      key: 'rem',
      header: 'Remaining',
      align: 'right',
      render: (d) => <span className="mono">{d.remainingDailySlots}</span>,
    },
    {
      key: 'pend',
      header: 'Pending / Rej',
      align: 'right',
      render: (d) => (
        <span className="mono">
          {d.pendingEntriesCount} / {d.rejectedEntriesCount}
        </span>
      ),
    },
    {
      key: 'pnl',
      header: 'Realised Net P&L',
      align: 'right',
      render: (d) => (
        <span className={`mono ${d.realizedPnlNet >= 0 ? 'text-up' : 'text-down'}`} style={{ fontWeight: 700 }}>
          {d.realizedPnlNet >= 0 ? '+' : ''}₹{d.realizedPnlNet.toFixed(2)}
        </span>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Live Capital & Weekly Loss Telemetry */}
      <div className="auto-kpi-grid">
        <div className="metric-box">
          <span className="metric-label">Total Trading Capital</span>
          <strong className="metric-value mono">
            ₹{snapshot.totalCapital.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Max Alloc ({config.maxAllocationPctPerTrade}%): ₹{snapshot.maxAllocationPerTradeRs.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Available for New Entries</span>
          <strong className="metric-value mono text-up">
            ₹{snapshot.availableCapitalForNewEntries.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub mono">
            Reserved ₹{snapshot.totalReservedCapital.toFixed(0)} · Other ₹{snapshot.otherRequiredReserves.toFixed(0)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Max Risk Per Trade ({config.maxRiskPctPerTrade}%)</span>
          <strong className="metric-value mono">
            ₹{snapshot.maxRiskPerTradeRs.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </strong>
          <span className="metric-sub">Strictly separated from capital allocation %</span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Daily Completed Entries ({dailyCounter.sessionDateIst})</span>
          <strong className="metric-value mono">
            {dailyCounter.globalCompletedEntries} / {dailyCounter.maxDailyCompletedEntries}
          </strong>
          <span className="metric-sub mono">
            Remaining: {dailyCounter.remainingDailySlots} · Pending: {dailyCounter.pendingEntriesCount}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Weekly Loss Guard ({weeklyLoss.weekKey})</span>
          <strong className={`metric-value mono ${weeklyLoss.breached ? 'text-down' : weeklyLoss.weeklyRealizedNetPnl >= 0 ? 'text-up' : ''}`}>
            {weeklyLoss.weeklyRealizedNetPnl >= 0 ? '+' : ''}₹{weeklyLoss.weeklyRealizedNetPnl.toFixed(2)}
          </strong>
          <span className="metric-sub mono">
            Cap: -₹{weeklyLoss.maxWeeklyLossRs.toLocaleString('en-IN')} · Buffer: ₹{Math.max(0, weeklyLoss.remainingWeeklyBufferRs).toFixed(0)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">One-Trade-at-a-Time Policy</span>
          <strong className="metric-value mono">MAX {config.maxSimultaneousPositions} OPEN</strong>
          <span className="metric-sub">WAIT Policy: never replaces open trade</span>
        </div>
      </div>

      {/* Capital & Risk Configuration Form (Phase 12A) */}
      <Card
        title="Phase 12 Central Capital & Trade Allocation Configuration"
        subtitle="Illustrative editable defaults (₹20,000 capital, 50% max allocation, 1% risk, 1 simultaneous position, 3 daily entries). Not mandatory trading recommendations."
        headerRight={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onChangeConfig({
                ...DEFAULT_AUTO_CAPITAL_CONFIG,
                priorityWeights: { ...DEFAULT_PRIORITY_WEIGHTS },
                restrictedInstruments: [],
              })
            }
          >
            <RotateCcw size={13} />
            Reset Defaults
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Total Trading Capital (₹)</label>
              <input
                className="input mono"
                type="number"
                min={5000}
                step={1000}
                value={config.totalTradingCapital}
                onChange={(e) => patch({ totalTradingCapital: Math.max(5000, Number(e.target.value) || 20000) })}
              />
            </div>

            <div className="control-field">
              <label>Max Capital Allocation / Trade (%)</label>
              <input
                className="input mono"
                type="number"
                min={5}
                max={100}
                value={config.maxAllocationPctPerTrade}
                onChange={(e) =>
                  patch({ maxAllocationPctPerTrade: Math.max(5, Math.min(100, Number(e.target.value) || 50)) })
                }
              />
            </div>

            <div className="control-field">
              <label>Max Risk Per Trade (%)</label>
              <input
                className="input mono"
                type="number"
                step="0.1"
                min={0.1}
                max={5}
                value={config.maxRiskPctPerTrade}
                onChange={(e) =>
                  patch({ maxRiskPctPerTrade: Math.max(0.1, Math.min(5, Number(e.target.value) || 1)) })
                }
              />
            </div>

            <div className="control-field">
              <label>Max Instrument Exposure (%)</label>
              <input
                className="input mono"
                type="number"
                min={5}
                max={100}
                value={config.maxInstrumentExposurePct}
                onChange={(e) =>
                  patch({ maxInstrumentExposurePct: Math.max(5, Math.min(100, Number(e.target.value) || 50)) })
                }
              />
            </div>

            <div className="control-field">
              <label>Max Daily Loss (₹)</label>
              <input
                className="input mono"
                type="number"
                min={100}
                step={100}
                value={config.maxDailyLossRs}
                onChange={(e) => patch({ maxDailyLossRs: Math.max(100, Number(e.target.value) || 1000) })}
              />
            </div>

            <div className="control-field">
              <label>Max Weekly Loss (₹)</label>
              <input
                className="input mono"
                type="number"
                min={200}
                step={250}
                value={config.maxWeeklyLossRs}
                onChange={(e) => patch({ maxWeeklyLossRs: Math.max(200, Number(e.target.value) || 2500) })}
              />
            </div>

            <div className="control-field">
              <label>Max Simultaneous Positions (Default 1)</label>
              <input
                className="input mono"
                type="number"
                min={1}
                max={5}
                value={config.maxSimultaneousPositions}
                onChange={(e) =>
                  patch({ maxSimultaneousPositions: Math.max(1, Math.min(5, Number(e.target.value) || 1)) })
                }
              />
            </div>

            <div className="control-field">
              <label>Max Daily Completed Entries (Default 3)</label>
              <input
                className="input mono"
                type="number"
                min={1}
                max={20}
                value={config.maxDailyCompletedEntries}
                onChange={(e) =>
                  patch({ maxDailyCompletedEntries: Math.max(1, Math.min(20, Number(e.target.value) || 3)) })
                }
              />
            </div>

            <div className="control-field">
              <label>Other Required Reserves (₹)</label>
              <input
                className="input mono"
                type="number"
                min={0}
                step={500}
                value={config.otherRequiredReserves}
                onChange={(e) => patch({ otherRequiredReserves: Math.max(0, Number(e.target.value) || 0) })}
              />
            </div>

            <div className="control-field">
              <label>Signal Expiry (min) / Max Dev (%)</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={120}
                  value={config.signalExpiryMinutes}
                  onChange={(e) => patch({ signalExpiryMinutes: Math.max(1, Number(e.target.value) || 15) })}
                />
                <input
                  className="input mono"
                  type="number"
                  step="0.05"
                  min={0.05}
                  max={3}
                  value={config.maxEntryDeviationPct}
                  onChange={(e) => patch({ maxEntryDeviationPct: Math.max(0.05, Number(e.target.value) || 0.35) })}
                />
              </div>
            </div>

            <div className="control-field" style={{ gridColumn: 'span 2' }}>
              <label>Restricted Instruments (comma-separated, blocked from automation)</label>
              <input
                className="input mono"
                placeholder="e.g. ZEEL, IDEA"
                value={(config.restrictedInstruments || []).join(', ')}
                onChange={(e) =>
                  patch({
                    restrictedInstruments: e.target.value
                      .split(',')
                      .map((x) => x.trim().toUpperCase())
                      .filter(Boolean),
                  })
                }
              />
            </div>
          </div>

          <div className="disclaimer-strip mono" style={{ fontSize: 11.5 }}>
            <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Available Capital (₹{snapshot.availableCapitalForNewEntries.toLocaleString('en-IN')}) = Total (₹{snapshot.totalCapital.toLocaleString('en-IN')}) − Open Reserved (₹{snapshot.reservedForOpenPositions.toFixed(0)}) − Pending Reserved (₹{snapshot.reservedForPendingOrders.toFixed(0)}) − Other Reserves (₹{snapshot.otherRequiredReserves.toFixed(0)}). Waiting queued signals do NOT reserve capital.
            </span>
          </div>
        </div>
      </Card>

      {/* Interactive Phase 12C Equity & Options Position Sizing Simulator */}
      <Card
        title="Position Sizing & Lot-Risk Validator (Equity & Options)"
        subtitle="For Options, calculates risk strictly from actual Option Premium, SL Premium, Lot Size & Charges — never underlying index points. Rejects trade if minimum lot exceeds configured risk."
        headerRight={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calculator size={14} style={{ color: 'var(--text-muted)' }} />
            <div className="tf-bar">
              <button
                type="button"
                className={`tf-btn ${simType === 'EQUITY' ? 'active' : ''}`}
                onClick={() => {
                  setSimType('EQUITY');
                  setSimSymbol('RELIANCE');
                }}
              >
                Equity
              </button>
              <button
                type="button"
                className={`tf-btn ${simType === 'OPTIONS' ? 'active' : ''}`}
                onClick={() => {
                  setSimType('OPTIONS');
                  setSimSymbol('NIFTY 50 CE');
                }}
              >
                Options (Premium Risk)
              </button>
            </div>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Instrument Symbol</label>
              <input className="input mono" value={simSymbol} onChange={(e) => setSimSymbol(e.target.value)} />
            </div>

            {simType === 'EQUITY' ? (
              <>
                <div className="control-field">
                  <label>Entry Price (₹)</label>
                  <input className="input mono" type="number" step="0.05" value={simEntry} onChange={(e) => setSimEntry(e.target.value)} />
                </div>
                <div className="control-field">
                  <label>Stop-Loss Price (₹)</label>
                  <input className="input mono" type="number" step="0.05" value={simSl} onChange={(e) => setSimSl(e.target.value)} />
                </div>
                <div className="control-field">
                  <label>Trading Lot Size</label>
                  <input className="input mono" type="number" min={1} value={simLotSize} onChange={(e) => setSimLotSize(e.target.value)} />
                </div>
              </>
            ) : (
              <>
                <div className="control-field">
                  <label>Option Entry Premium (₹)</label>
                  <input className="input mono" type="number" step="0.05" value={simOptPremium} onChange={(e) => setSimOptPremium(e.target.value)} />
                </div>
                <div className="control-field">
                  <label>Option SL Premium (₹)</label>
                  <input className="input mono" type="number" step="0.05" value={simOptSl} onChange={(e) => setSimOptSl(e.target.value)} />
                </div>
                <div className="control-field">
                  <label>Option Lot Size (e.g. NIFTY 75 / SENSEX 20)</label>
                  <input className="input mono" type="number" min={1} value={simOptLot} onChange={(e) => setSimOptLot(e.target.value)} />
                </div>
              </>
            )}
          </div>

          <div
            className="commentary-item"
            style={{
              borderColor: sizingPreview.allowed ? 'var(--market-up-border)' : 'var(--market-down-border)',
              background: sizingPreview.allowed ? 'var(--market-up-bg)' : 'var(--market-down-bg)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 13 }}>
                {sizingPreview.allowed
                  ? `APPROVED: ${sizingPreview.quantity} qty (${sizingPreview.lots} lot × ${sizingPreview.lotSize})`
                  : 'REJECTED — Trade Blocked to Protect Capital & Risk Cap'}
              </strong>
              <StatusBadge
                label={sizingPreview.allowed ? `RISK ₹${sizingPreview.riskRequired.toFixed(0)} (${sizingPreview.effectiveRiskPct}%)` : 'REJECTED'}
                tone={sizingPreview.allowed ? 'positive' : 'negative'}
              />
            </div>
            <div className="mono" style={{ fontSize: 11.5, marginTop: 4 }}>
              {sizingPreview.allowed
                ? `Margin ₹${sizingPreview.marginRequired.toLocaleString('en-IN')} (${sizingPreview.effectiveAllocationPct}% alloc) · Est. Charges ₹${sizingPreview.estimatedCharges.toFixed(2)} · Risk/Unit ₹${sizingPreview.riskPerUnit.toFixed(2)}`
                : sizingPreview.reason}
            </div>
          </div>

          <div className="grid-auto-2">
            {sizingPreview.checks.map((chk, idx) => (
              <div key={idx} className={`audit-row ${chk.passed ? '' : 'failed'}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12 }}>
                  {chk.passed ? <CheckCircle2 size={13} className="text-up" /> : <XCircle size={13} className="text-down" />}
                  <span>{chk.label}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{chk.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Persisted Daily Exchange Session History */}
      <Card
        title={`Persisted Daily Trade Limit History (${dailyHistory.length} Session(s))`}
        subtitle="Resets strictly according to IST exchange trading sessions — never browser midnight. Partial exits & cancelled orders never count as new entries."
      >
        <DataTable
          columns={dailyCols}
          rows={dailyHistory.slice(0, 14)}
          rowKey={(d) => d.id}
          emptyTitle="No Daily Session Records Persisted Yet"
          emptyDescription='Run a Central Cycle on the Auto Trading Dashboard to log daily trade limits and strategy counts.'
        />
      </Card>
    </div>
  );
};
