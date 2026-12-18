import React from 'react';
import { Info } from 'lucide-react';
import { OptionChainSnapshot, OptionsAnalyticsSummary } from '../../types/options';
import { formatBuildupLabel } from '../../utils/optionsEngine';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface OptionsAnalysisPanelProps {
  snapshot: OptionChainSnapshot;
  analytics: OptionsAnalyticsSummary;
}

function fmtOi(v: number): string {
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 1e7) return `${sign}${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}${(abs / 1e5).toFixed(2)} L`;
  return `${sign}${abs.toLocaleString('en-IN')}`;
}

export const OptionsAnalysisPanel: React.FC<OptionsAnalysisPanelProps> = ({
  snapshot,
  analytics,
}) => {
  const maxPainPeak = Math.max(...analytics.maxPainCurve.map((p) => p.totalWriterPayoutCr), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Explicit Rule 6B Warning Banner */}
      <div className="disclaimer-strip">
        <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>Contextual Positioning Telemetry Only:</strong> PCR, Max Pain, Open Interest buildup/unwinding, and expected ranges describe derivatives positioning —{' '}
          <strong>never treat PCR, Max Pain, or OI as standalone trading signals</strong>. Confirm direction using underlying price structure and risk rules.
        </span>
      </div>

      {/* Top 4 Quantitative KPIs */}
      <div className="signal-kpi-strip">
        <div className="metric-box">
          <span className="metric-label">Put-Call Ratio (OI / Vol)</span>
          <strong className="metric-value mono">
            {analytics.oiPcr.toFixed(2)}{' '}
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              / Vol {analytics.volumePcr.toFixed(2)}
            </span>
          </strong>
          <span className="metric-sub mono">
            PE OI {fmtOi(analytics.totalPutOi)} vs CE OI {fmtOi(analytics.totalCallOi)}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">Max Pain Strike</span>
          <strong className="metric-value mono">{analytics.maxPainStrike.toLocaleString('en-IN')}</strong>
          <span className="metric-sub mono">
            Spot ₹{snapshot.spotPrice.toFixed(1)} (Δ {(analytics.maxPainStrike - snapshot.spotPrice).toFixed(1)} pts)
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">ATM Implied Volatility</span>
          <strong className="metric-value mono">
            {analytics.atmIv !== null ? `${analytics.atmIv.toFixed(2)}%` : 'Unavailable'}
          </strong>
          <span className="metric-sub mono">
            {analytics.atmIvChange !== null
              ? `IV Change: ${analytics.atmIvChange >= 0 ? '+' : ''}${analytics.atmIvChange.toFixed(2)}%`
              : `ATM Strike: ${analytics.atmStrike}`}
          </span>
        </div>

        <div className="metric-box">
          <span className="metric-label">ATM Straddle Expected Range</span>
          <strong className="metric-value mono" style={{ fontSize: 13 }}>
            {analytics.straddleRangeLow.toLocaleString('en-IN')} –{' '}
            {analytics.straddleRangeHigh.toLocaleString('en-IN')}
          </strong>
          <span className="metric-sub mono">
            Straddle ±₹{analytics.atmStraddlePremium.toFixed(1)}
            {analytics.iv1SdLow !== null && analytics.iv1SdHigh !== null
              ? ` · 1SD: ${analytics.iv1SdLow.toFixed(0)}–${analytics.iv1SdHigh.toFixed(0)}`
              : ''}
          </span>
        </div>
      </div>

      {/* Detailed Activity & Buildup / Max Pain Distribution */}
      <div className="grid-auto-2">
        <Card
          title="Call / Put Activity, OI Buildup & Unwinding"
          subtitle="Aggregate open interest shifts and dominant strike concentrations."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div className="kv-row">
                <span className="kv-label">Call Side Aggregate Regime</span>
                <StatusBadge
                  label={formatBuildupLabel(analytics.callBuildupSummary)}
                  tone={
                    analytics.callBuildupSummary === 'LONG_BUILDUP' ||
                    analytics.callBuildupSummary === 'SHORT_COVERING'
                      ? 'positive'
                      : analytics.callBuildupSummary === 'SHORT_BUILDUP'
                      ? 'negative'
                      : 'neutral'
                  }
                />
              </div>
              <div className="kv-row">
                <span className="kv-label">Put Side Aggregate Regime</span>
                <StatusBadge
                  label={formatBuildupLabel(analytics.putBuildupSummary)}
                  tone={
                    analytics.putBuildupSummary === 'SHORT_BUILDUP' ||
                    analytics.putBuildupSummary === 'LONG_UNWINDING'
                      ? 'positive'
                      : analytics.putBuildupSummary === 'LONG_BUILDUP'
                      ? 'negative'
                      : 'neutral'
                  }
                />
              </div>
              <div className="kv-row">
                <span className="kv-label">Total Call / Put Change in OI</span>
                <span className="kv-value mono">
                  CE {analytics.totalCallChgOi >= 0 ? '+' : ''}
                  {fmtOi(analytics.totalCallChgOi)} · PE {analytics.totalPutChgOi >= 0 ? '+' : ''}
                  {fmtOi(analytics.totalPutChgOi)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Highest Call OI (Resistance Wall)</span>
                <span className="kv-value mono text-down">
                  <strong>{analytics.highestCallOiStrike}</strong> (Max ΔOI: {analytics.highestCallChgOiStrike})
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Highest Put OI (Support Wall)</span>
                <span className="kv-value mono text-up">
                  <strong>{analytics.highestPutOiStrike}</strong> (Max ΔOI: {analytics.highestPutChgOiStrike})
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">Most Active Volume Strikes (CE / PE)</span>
                <span className="kv-value mono">
                  {analytics.highestCallVolStrike} CE / {analytics.highestPutVolStrike} PE
                </span>
              </div>
            </div>

            <div className="buildup-pill-grid mono">
              <div className="buildup-stat">
                <span>Long Buildup</span>
                <strong className="text-up">{analytics.buildupCounts.LONG_BUILDUP}</strong>
              </div>
              <div className="buildup-stat">
                <span>Short Buildup</span>
                <strong className="text-down">{analytics.buildupCounts.SHORT_BUILDUP}</strong>
              </div>
              <div className="buildup-stat">
                <span>Short Covering</span>
                <strong style={{ color: 'var(--status-info)' }}>{analytics.buildupCounts.SHORT_COVERING}</strong>
              </div>
              <div className="buildup-stat">
                <span>Long Unwinding</span>
                <strong style={{ color: 'var(--status-warn)' }}>{analytics.buildupCounts.LONG_UNWINDING}</strong>
              </div>
            </div>
          </div>
        </Card>

        <Card
          title="Max Pain Payout Distribution by Strike"
          subtitle="Lowest bar indicates the expiry settlement level with minimum total intrinsic writer payout."
        >
          <div className="maxpain-bars">
            {analytics.maxPainCurve.map((pt) => {
              const hPct = Math.max(6, Math.round((pt.totalWriterPayoutCr / maxPainPeak) * 100));
              const isMp = pt.strike === analytics.maxPainStrike;
              const isAtm = pt.strike === analytics.atmStrike;
              return (
                <div
                  key={pt.strike}
                  className="maxpain-col"
                  title={`Strike ${pt.strike}: Writer Payout ₹${pt.totalWriterPayoutCr.toLocaleString('en-IN')} Cr`}
                >
                  <div className="maxpain-bar-track">
                    <div
                      className={`maxpain-bar-fill ${isMp ? 'mp' : isAtm ? 'atm' : ''}`}
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className={`maxpain-label mono ${isMp ? 'mp' : ''}`}>
                    {String(pt.strike).slice(-4)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, display: 'flex', justifyContent: 'space-between' }}>
            <span>Green bar = Max Pain ({analytics.maxPainStrike})</span>
            <span>Blue bar = ATM ({analytics.atmStrike})</span>
          </div>
        </Card>
      </div>
    </div>
  );
};
