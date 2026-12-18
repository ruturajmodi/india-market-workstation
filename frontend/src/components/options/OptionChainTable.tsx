import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  OptionChainSnapshot,
  OptionLegQuote,
  OptionsAnalyticsSummary,
} from '../../types/options';
import { formatIndianVolume } from '../../utils/heatmapAnalytics';
import { resolveLegGreeks } from '../../utils/optionsEngine';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface OptionChainTableProps {
  snapshot: OptionChainSnapshot | null;
  analytics: OptionsAnalyticsSummary | null;
  selectedContractKey: string | null;
  loading: boolean;
  error: string | null;
  onSelectContract: (leg: OptionLegQuote) => void;
  onAddLegToBuilder: (leg: OptionLegQuote, side: 'BUY' | 'SELL') => void;
}

function formatOiCompact(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}${(abs / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${sign}${(abs / 1e5).toFixed(2)}L`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return String(val);
}

export const OptionChainTable: React.FC<OptionChainTableProps> = ({
  snapshot,
  analytics,
  selectedContractKey,
  loading,
  error,
  onSelectContract,
  onAddLegToBuilder,
}) => {
  const [strikeWindow, setStrikeWindow] = useState<'6' | '10' | 'ALL'>('10');
  const [showGreeks, setShowGreeks] = useState(true);
  const [showBidAsk, setShowBidAsk] = useState(false);

  const visibleRows = useMemo(() => {
    if (!snapshot) return [];
    if (strikeWindow === 'ALL') return snapshot.rows;
    const half = Number(strikeWindow);
    const atmIdx = Math.max(
      0,
      snapshot.rows.findIndex((r) => r.isAtm)
    );
    const start = Math.max(0, atmIdx - half);
    const end = Math.min(snapshot.rows.length, atmIdx + half + 1);
    return snapshot.rows.slice(start, end);
  }, [snapshot, strikeWindow]);

  const maxCallOiVal = useMemo(() => {
    if (!snapshot) return 1;
    return Math.max(...snapshot.rows.map((r) => r.call?.oi ?? 0), 1);
  }, [snapshot]);

  const maxPutOiVal = useMemo(() => {
    if (!snapshot) return 1;
    return Math.max(...snapshot.rows.map((r) => r.put?.oi ?? 0), 1);
  }, [snapshot]);

  return (
    <Card
      title={
        snapshot
          ? `${snapshot.displayName} Option Chain · Expiry ${snapshot.expiryDate}`
          : 'NSE / BSE Option Chain'
      }
      subtitle={
        snapshot
          ? `Spot ₹${snapshot.spotPrice.toLocaleString('en-IN')} · Lot Size ${snapshot.lotSize} · DTE ${snapshot.daysToExpiry}d · Click any CE or PE LTP to inspect Option Trade Analysis`
          : 'Calls & Puts with OI, Change in OI, Volume, IV, Bid/Ask and Greeks.'
      }
      loading={loading}
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="tf-bar" role="group" aria-label="Strike window">
            {(['6', '10', 'ALL'] as const).map((w) => (
              <button
                key={w}
                type="button"
                className={`tf-btn ${strikeWindow === w ? 'active' : ''}`}
                onClick={() => setStrikeWindow(w)}
              >
                {w === 'ALL' ? 'All' : `±${w}`}
              </button>
            ))}
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={showGreeks} onChange={(e) => setShowGreeks(e.target.checked)} />
            Greeks
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={showBidAsk} onChange={(e) => setShowBidAsk(e.target.checked)} />
            Bid/Ask
          </label>
          {snapshot ? (
            <StatusBadge label={snapshot.freshness} tone={freshnessToTone(snapshot.freshness)} />
          ) : null}
        </div>
      }
    >
      {!snapshot || !analytics || visibleRows.length === 0 ? (
        <EmptyState
          title="Option Chain Unavailable"
          description={
            error ||
            'Connect your Upstox API credentials in backend/.env for official live Option Chain data, or click Preview DEMO Data to inspect Black-Scholes-calibrated chains, Greeks, Max Pain, and Payoff Builder.'
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Highlight Legend */}
          <div className="heatmap-legend" style={{ fontSize: 11 }}>
            <span className="oc-tag atm">ATM</span>
            <span className="oc-tag itm">ITM Shaded</span>
            <span className="oc-tag max-oi">MAX OI</span>
            <span className="oc-tag max-choi">MAX ΔOI</span>
            <span className="oc-tag sig-vol">HIGH VOL</span>
            <span className="mono" style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>
              Max CE OI: <strong>{analytics.highestCallOiStrike}</strong> · Max PE OI:{' '}
              <strong>{analytics.highestPutOiStrike}</strong>
            </span>
          </div>

          <div className="table-wrap oc-scroll-box">
            <table className="oc-table mono">
              <thead>
                <tr className="oc-group-head">
                  <th colSpan={showGreeks ? (showBidAsk ? 9 : 8) : showBidAsk ? 7 : 6} className="oc-ce-header">
                    CALLS (CE)
                  </th>
                  <th className="oc-strike-header">STRIKE</th>
                  <th colSpan={showGreeks ? (showBidAsk ? 9 : 8) : showBidAsk ? 7 : 6} className="oc-pe-header">
                    PUTS (PE)
                  </th>
                </tr>
                <tr>
                  <th>+Leg</th>
                  <th>OI</th>
                  <th>Chg OI</th>
                  <th>Vol</th>
                  <th>IV%</th>
                  {showGreeks ? <th>Δ / Θ</th> : null}
                  {showBidAsk ? <th>Bid/Ask</th> : null}
                  <th>Chg</th>
                  <th>LTP</th>
                  <th className="oc-strike-col">Strike</th>
                  <th>LTP</th>
                  <th>Chg</th>
                  {showBidAsk ? <th>Bid/Ask</th> : null}
                  {showGreeks ? <th>Δ / Θ</th> : null}
                  <th>IV%</th>
                  <th>Vol</th>
                  <th>Chg OI</th>
                  <th>OI</th>
                  <th>+Leg</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const ce = row.call;
                  const pe = row.put;
                  const ceItm = row.strike < snapshot.spotPrice;
                  const peItm = row.strike > snapshot.spotPrice;

                  const ceIsMaxOi = ce && row.strike === analytics.highestCallOiStrike;
                  const peIsMaxOi = pe && row.strike === analytics.highestPutOiStrike;
                  const ceIsMaxChgOi = ce && row.strike === analytics.highestCallChgOiStrike;
                  const peIsMaxChgOi = pe && row.strike === analytics.highestPutChgOiStrike;
                  const ceSigVol = ce && ce.volume >= analytics.significantVolumeThreshold && ce.volume > 0;
                  const peSigVol = pe && pe.volume >= analytics.significantVolumeThreshold && pe.volume > 0;

                  const ceGreeks = ce ? resolveLegGreeks(ce, snapshot.spotPrice, snapshot.daysToExpiry) : null;
                  const peGreeks = pe ? resolveLegGreeks(pe, snapshot.spotPrice, snapshot.daysToExpiry) : null;

                  const ceOiWidth = ce ? Math.min(100, Math.round((ce.oi / maxCallOiVal) * 100)) : 0;
                  const peOiWidth = pe ? Math.min(100, Math.round((pe.oi / maxPutOiVal) * 100)) : 0;

                  return (
                    <tr key={row.strike} className={row.isAtm ? 'oc-atm-row' : ''}>
                      {/* CALL SIDE */}
                      <td className={ceItm ? 'oc-itm' : ''}>
                        {ce ? (
                          <div className="oc-leg-btns">
                            <button
                              type="button"
                              className="oc-mini-act buy"
                              title="Add BUY CE to Strategy Builder"
                              onClick={() => onAddLegToBuilder(ce, 'BUY')}
                            >
                              B
                            </button>
                            <button
                              type="button"
                              className="oc-mini-act sell"
                              title="Add SELL CE to Strategy Builder"
                              onClick={() => onAddLegToBuilder(ce, 'SELL')}
                            >
                              S
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className={`oc-oi-cell ${ceItm ? 'oc-itm' : ''} ${ceIsMaxOi ? 'oc-hl-oi' : ''}`}>
                        {ce ? (
                          <div className="oc-oi-wrap">
                            <div className="oc-oi-bar ce" style={{ width: `${ceOiWidth}%` }} />
                            <span>{formatOiCompact(ce.oi)}</span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td
                        className={`${ceItm ? 'oc-itm' : ''} ${ceIsMaxChgOi ? 'oc-hl-choi' : ''} ${
                          ce && ce.changeInOi > 0 ? 'text-up' : ce && ce.changeInOi < 0 ? 'text-down' : ''
                        }`}
                      >
                        {ce ? `${ce.changeInOi >= 0 ? '+' : ''}${formatOiCompact(ce.changeInOi)}` : '—'}
                      </td>

                      <td className={`${ceItm ? 'oc-itm' : ''} ${ceSigVol ? 'oc-hl-vol' : ''}`}>
                        {ce ? formatIndianVolume(ce.volume) : '—'}
                      </td>

                      <td className={ceItm ? 'oc-itm' : ''}>
                        {ce && ce.iv !== null ? ce.iv.toFixed(1) : '—'}
                      </td>

                      {showGreeks ? (
                        <td className={ceItm ? 'oc-itm' : ''} style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                          {ceGreeks ? `${ceGreeks.delta.toFixed(2)} / ${ceGreeks.theta.toFixed(1)}` : '—'}
                        </td>
                      ) : null}

                      {showBidAsk ? (
                        <td className={ceItm ? 'oc-itm' : ''} style={{ fontSize: 10.5 }}>
                          {ce && ce.bid !== null && ce.ask !== null ? `${ce.bid.toFixed(1)}/${ce.ask.toFixed(1)}` : '—'}
                        </td>
                      ) : null}

                      <td
                        className={`${ceItm ? 'oc-itm' : ''} ${
                          ce && ce.change >= 0 ? 'text-up' : 'text-down'
                        }`}
                      >
                        {ce ? `${ce.change >= 0 ? '+' : ''}${ce.change.toFixed(1)}` : '—'}
                      </td>

                      <td className={ceItm ? 'oc-itm' : ''}>
                        {ce ? (
                          <button
                            type="button"
                            className={`oc-ltp-btn ${selectedContractKey === ce.instrumentKey ? 'active' : ''}`}
                            onClick={() => onSelectContract(ce)}
                            title="Inspect Call contract chart, Greeks & signals"
                          >
                            {ce.ltp.toFixed(2)}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* CENTER STRIKE */}
                      <td className="oc-strike-col">
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.15 }}>
                          <strong>{row.strike}</strong>
                          {row.isAtm ? <span className="oc-atm-pill">ATM</span> : null}
                        </div>
                      </td>

                      {/* PUT SIDE */}
                      <td className={peItm ? 'oc-itm' : ''}>
                        {pe ? (
                          <button
                            type="button"
                            className={`oc-ltp-btn ${selectedContractKey === pe.instrumentKey ? 'active' : ''}`}
                            onClick={() => onSelectContract(pe)}
                            title="Inspect Put contract chart, Greeks & signals"
                          >
                            {pe.ltp.toFixed(2)}
                          </button>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td
                        className={`${peItm ? 'oc-itm' : ''} ${
                          pe && pe.change >= 0 ? 'text-up' : 'text-down'
                        }`}
                      >
                        {pe ? `${pe.change >= 0 ? '+' : ''}${pe.change.toFixed(1)}` : '—'}
                      </td>

                      {showBidAsk ? (
                        <td className={peItm ? 'oc-itm' : ''} style={{ fontSize: 10.5 }}>
                          {pe && pe.bid !== null && pe.ask !== null ? `${pe.bid.toFixed(1)}/${pe.ask.toFixed(1)}` : '—'}
                        </td>
                      ) : null}

                      {showGreeks ? (
                        <td className={peItm ? 'oc-itm' : ''} style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                          {peGreeks ? `${peGreeks.delta.toFixed(2)} / ${peGreeks.theta.toFixed(1)}` : '—'}
                        </td>
                      ) : null}

                      <td className={peItm ? 'oc-itm' : ''}>
                        {pe && pe.iv !== null ? pe.iv.toFixed(1) : '—'}
                      </td>

                      <td className={`${peItm ? 'oc-itm' : ''} ${peSigVol ? 'oc-hl-vol' : ''}`}>
                        {pe ? formatIndianVolume(pe.volume) : '—'}
                      </td>

                      <td
                        className={`${peItm ? 'oc-itm' : ''} ${peIsMaxChgOi ? 'oc-hl-choi' : ''} ${
                          pe && pe.changeInOi > 0 ? 'text-up' : pe && pe.changeInOi < 0 ? 'text-down' : ''
                        }`}
                      >
                        {pe ? `${pe.changeInOi >= 0 ? '+' : ''}${formatOiCompact(pe.changeInOi)}` : '—'}
                      </td>

                      <td className={`oc-oi-cell ${peItm ? 'oc-itm' : ''} ${peIsMaxOi ? 'oc-hl-oi' : ''}`}>
                        {pe ? (
                          <div className="oc-oi-wrap pe">
                            <div className="oc-oi-bar pe" style={{ width: `${peOiWidth}%` }} />
                            <span>{formatOiCompact(pe.oi)}</span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className={peItm ? 'oc-itm' : ''}>
                        {pe ? (
                          <div className="oc-leg-btns">
                            <button
                              type="button"
                              className="oc-mini-act buy"
                              title="Add BUY PE to Strategy Builder"
                              onClick={() => onAddLegToBuilder(pe, 'BUY')}
                            >
                              B
                            </button>
                            <button
                              type="button"
                              className="oc-mini-act sell"
                              title="Add SELL PE to Strategy Builder"
                              onClick={() => onAddLegToBuilder(pe, 'SELL')}
                            >
                              S
                            </button>
                          </div>
                        ) : (
                          <Plus size={11} style={{ opacity: 0.25 }} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
};
