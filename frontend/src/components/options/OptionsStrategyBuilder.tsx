import React, { useMemo, useState } from 'react';
import { Bookmark, Plus, Trash2 } from 'lucide-react';
import { OPTION_STRATEGY_PRESETS } from '../../config/fnoInstruments';
import {
  OptionChainSnapshot,
  OptionStrategyPresetId,
  OptionType,
  PayoffCurvePoint,
  SavedOptionStrategy,
  StrategyLeg,
} from '../../types/options';
import {
  buildStrategyPresetLegs,
  evaluateOptionStrategy,
} from '../../utils/optionsEngine';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { StatusBadge } from '../common/StatusBadge';

interface OptionsStrategyBuilderProps {
  snapshot: OptionChainSnapshot | null;
  legs: StrategyLeg[];
  savedStrategies: SavedOptionStrategy[];
  onChangeLegs: (next: StrategyLeg[]) => void;
  onSaveStrategy: (strategy: SavedOptionStrategy) => Promise<void>;
  onDeleteStrategy: (id: string) => Promise<void>;
}

const PayoffSvgGraph: React.FC<{
  curve: PayoffCurvePoint[];
  spotPrice: number;
  breakevens: number[];
}> = ({ curve, spotPrice, breakevens }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (curve.length < 2) return null;

  const width = 760;
  const height = 270;
  const padL = 62;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minSpot = curve[0].spot;
  const maxSpot = curve[curve.length - 1].spot;
  const spotRange = Math.max(maxSpot - minSpot, 1);

  const allY = curve.flatMap((c) => [c.expiryPnl, c.todayPnl, 0]);
  const rawMinY = Math.min(...allY);
  const rawMaxY = Math.max(...allY);
  const yPad = Math.max((rawMaxY - rawMinY) * 0.12, 500);
  const minY = rawMinY - yPad;
  const maxY = rawMaxY + yPad;
  const yRange = Math.max(maxY - minY, 1);

  const mapX = (s: number) => padL + ((s - minSpot) / spotRange) * plotW;
  const mapY = (pnl: number) => padT + ((maxY - pnl) / yRange) * plotH;
  const zeroY = mapY(0);

  const expiryPath = curve
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(p.spot).toFixed(1)} ${mapY(p.expiryPnl).toFixed(1)}`)
    .join(' ');
  const todayPath = curve
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(p.spot).toFixed(1)} ${mapY(p.todayPnl).toFixed(1)}`)
    .join(' ');

  // Area polygon relative to zero line for subtle green/red shading
  const expiryArea = `${expiryPath} L ${mapX(curve[curve.length - 1].spot).toFixed(1)} ${zeroY.toFixed(
    1
  )} L ${mapX(curve[0].spot).toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const hovered = hoverIdx !== null ? curve[hoverIdx] : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * width;
    const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
    setHoverIdx(Math.round(frac * (curve.length - 1)));
  };

  const yTicks = [maxY, (maxY + 0) / 2, 0, (minY + 0) / 2, minY];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="mono" style={{ fontSize: 11.5, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span>
          <span style={{ color: '#1e40af', fontWeight: 700 }}>━━ Expiry P&amp;L</span> ·{' '}
          <span style={{ color: '#d97706', fontWeight: 700 }}>┄┄ Today (T+0 BSM)</span> ·{' '}
          <span style={{ color: 'var(--text-muted)' }}>│ Spot ₹{spotPrice.toFixed(1)}</span>
        </span>
        {hovered ? (
          <span>
            At Spot <strong>₹{hovered.spot.toLocaleString('en-IN')}</strong>: Expiry{' '}
            <strong className={hovered.expiryPnl >= 0 ? 'text-up' : 'text-down'}>
              {hovered.expiryPnl >= 0 ? '+' : ''}₹{hovered.expiryPnl.toLocaleString('en-IN')}
            </strong>{' '}
            · Today{' '}
            <strong className={hovered.todayPnl >= 0 ? 'text-up' : 'text-down'}>
              {hovered.todayPnl >= 0 ? '+' : ''}₹{hovered.todayPnl.toLocaleString('en-IN')}
            </strong>
          </span>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>Hover over payoff chart to inspect exact P&amp;L</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="payoff-svg"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Options Strategy Payoff Graph"
      >
        <defs>
          <clipPath id="clip-profit">
            <rect x={padL} y={padT} width={plotW} height={Math.max(0, zeroY - padT)} />
          </clipPath>
          <clipPath id="clip-loss">
            <rect x={padL} y={zeroY} width={plotW} height={Math.max(0, padT + plotH - zeroY)} />
          </clipPath>
        </defs>

        {/* Horizontal Gridlines & Y-Axis Labels */}
        {yTicks.map((val, i) => {
          const y = mapY(val);
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={Math.abs(val) < 1e-3 ? 'var(--border-strong)' : 'var(--border-subtle)'}
                strokeWidth={Math.abs(val) < 1e-3 ? 1.5 : 1}
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
                className="mono"
              >
                {val >= 0 ? '+' : ''}
                {Math.abs(val) >= 1000 ? `${(val / 1000).toFixed(1)}k` : Math.round(val)}
              </text>
            </g>
          );
        })}

        {/* Profit / Loss Shaded Areas */}
        <path d={expiryArea} fill="rgba(21, 128, 61, 0.14)" clipPath="url(#clip-profit)" />
        <path d={expiryArea} fill="rgba(185, 28, 28, 0.14)" clipPath="url(#clip-loss)" />

        {/* Current Spot Vertical Line */}
        {spotPrice >= minSpot && spotPrice <= maxSpot ? (
          <g>
            <line
              x1={mapX(spotPrice)}
              y1={padT}
              x2={mapX(spotPrice)}
              y2={height - padB}
              stroke="var(--text-muted)"
              strokeDasharray="4 4"
              strokeWidth="1.2"
            />
            <text
              x={mapX(spotPrice)}
              y={height - 16}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill="var(--text-primary)"
              className="mono"
            >
              Spot {spotPrice.toFixed(0)}
            </text>
          </g>
        ) : null}

        {/* Expiry & Today Payoff Curves */}
        <path d={todayPath} fill="none" stroke="#d97706" strokeWidth="1.8" strokeDasharray="5 3" />
        <path d={expiryPath} fill="none" stroke="#1e40af" strokeWidth="2.4" />

        {/* Breakeven Markers */}
        {breakevens.map((be, i) =>
          be >= minSpot && be <= maxSpot ? (
            <g key={i}>
              <circle cx={mapX(be)} cy={zeroY} r="4.5" fill="#ffffff" stroke="#1e40af" strokeWidth="2" />
              <text
                x={mapX(be)}
                y={zeroY - 8}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill="#1e40af"
                className="mono"
              >
                BE {be.toFixed(0)}
              </text>
            </g>
          ) : null
        )}

        {/* Interactive Hover Crosshair */}
        {hovered ? (
          <g>
            <line
              x1={mapX(hovered.spot)}
              y1={padT}
              x2={mapX(hovered.spot)}
              y2={height - padB}
              stroke="var(--accent-primary)"
              strokeWidth="1"
            />
            <circle cx={mapX(hovered.spot)} cy={mapY(hovered.expiryPnl)} r="4" fill="#1e40af" />
            <circle cx={mapX(hovered.spot)} cy={mapY(hovered.todayPnl)} r="3.5" fill="#d97706" />
          </g>
        ) : null}

        {/* X-Axis Min/Max Labels */}
        <text x={padL} y={height - 4} fontSize="10" fill="var(--text-muted)" className="mono">
          {minSpot.toFixed(0)}
        </text>
        <text x={width - padR} y={height - 4} textAnchor="end" fontSize="10" fill="var(--text-muted)" className="mono">
          {maxSpot.toFixed(0)}
        </text>
      </svg>
    </div>
  );
};

export const OptionsStrategyBuilder: React.FC<OptionsStrategyBuilderProps> = ({
  snapshot,
  legs,
  savedStrategies,
  onChangeLegs,
  onSaveStrategy,
  onDeleteStrategy,
}) => {
  const [strategyName, setStrategyName] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<OptionStrategyPresetId | null>(null);

  const analysis = useMemo(() => {
    if (!snapshot) return null;
    return evaluateOptionStrategy(legs, snapshot.spotPrice, snapshot.lotSize, snapshot.daysToExpiry);
  }, [legs, snapshot]);

  const strikes = useMemo(() => (snapshot ? snapshot.rows.map((r) => r.strike) : []), [snapshot]);

  const applyPreset = (presetId: OptionStrategyPresetId) => {
    if (!snapshot) return;
    setActivePreset(presetId);
    onChangeLegs(buildStrategyPresetLegs(presetId, snapshot));
  };

  const lookupLegQuote = (strike: number, type: OptionType) => {
    const row = snapshot?.rows.find((r) => r.strike === strike);
    const q = type === 'CE' ? row?.call : row?.put;
    return {
      premium: q ? q.ltp : 50,
      iv: q?.iv ?? 15,
    };
  };

  const updateLeg = (id: string, patch: Partial<StrategyLeg>) => {
    setActivePreset(null);
    onChangeLegs(
      legs.map((leg) => {
        if (leg.id !== id) return leg;
        const next = { ...leg, ...patch };
        if (patch.strike !== undefined || patch.optionType !== undefined) {
          const refreshed = lookupLegQuote(next.strike, next.optionType);
          next.premium = refreshed.premium;
          next.iv = refreshed.iv;
        }
        return next;
      })
    );
  };

  const addCustomLeg = () => {
    if (!snapshot || snapshot.rows.length === 0) return;
    const atmRow = snapshot.rows.find((r) => r.isAtm) || snapshot.rows[0];
    const q = lookupLegQuote(atmRow.strike, 'CE');
    setActivePreset(null);
    onChangeLegs([
      ...legs,
      {
        id: `leg-custom-${Date.now()}`,
        side: 'BUY',
        optionType: 'CE',
        strike: atmRow.strike,
        lots: 1,
        premium: q.premium,
        iv: q.iv,
      },
    ]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || legs.length === 0) {
      setSaveNotice('Add at least 1 option leg first.');
      return;
    }
    const finalName =
      strategyName.trim() || `${snapshot.underlying} ${legs.length}-Leg Strategy`;
    await onSaveStrategy({
      id: `optstrat-${Date.now()}`,
      name: finalName,
      underlying: snapshot.underlying,
      expiryDate: snapshot.expiryDate,
      lotSize: snapshot.lotSize,
      legs,
      updatedAt: new Date().toISOString(),
    });
    setStrategyName('');
    setSaveNotice(`Saved "${finalName}" to IndexedDB.`);
  };

  if (!snapshot) {
    return (
      <Card title="Options Strategy & Spread Builder">
        <EmptyState
          title="Load an Option Chain First"
          description="Connect Upstox in backend/.env or click Preview DEMO Data to build multi-leg spreads and inspect payoff graphs."
        />
      </Card>
    );
  }

  const fmtPnl = (v: number | 'UNLIMITED') =>
    v === 'UNLIMITED' ? 'Unlimited' : `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* 12 Preset Templates */}
      <Card
        title={`Options Spread & Strategy Builder — ${snapshot.displayName} (Lot ${snapshot.lotSize})`}
        subtitle="Select a multi-leg preset or customize any strike, side, option type, lot count, and premium."
        headerRight={
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={addCustomLeg}>
              <Plus size={13} />
              Add Custom Leg
            </button>
            {legs.length > 0 ? (
              <button type="button" className="btn btn-sm" onClick={() => onChangeLegs([])}>
                Clear Legs
              </button>
            ) : null}
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="scanner-chip-row">
            {OPTION_STRATEGY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`scanner-chip ${activePreset === preset.id ? 'active' : ''}`}
                onClick={() => applyPreset(preset.id)}
                title={preset.description}
              >
                <span>{preset.label}</span>
              </button>
            ))}
          </div>

          {/* Strategy Legs Editor */}
          {legs.length === 0 ? (
            <EmptyState
              title="No Strategy Legs Selected"
              description="Click any preset above (e.g., Bull Call Spread, Iron Condor, Straddle) or press B/S directly on any strike in the Option Chain."
            />
          ) : (
            <div className="strategy-legs-list">
              {legs.map((leg) => (
                <div key={leg.id} className="strategy-leg-row">
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${leg.side === 'BUY' ? 'btn-buy-active' : ''}`}
                      onClick={() => updateLeg(leg.id, { side: 'BUY' })}
                    >
                      BUY
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${leg.side === 'SELL' ? 'btn-sell-active' : ''}`}
                      onClick={() => updateLeg(leg.id, { side: 'SELL' })}
                    >
                      SELL
                    </button>
                  </div>

                  <select
                    className="select mono"
                    value={leg.strike}
                    onChange={(e) => updateLeg(leg.id, { strike: Number(e.target.value) })}
                    aria-label="Leg strike"
                  >
                    {strikes.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <select
                    className="select mono"
                    value={leg.optionType}
                    onChange={(e) => updateLeg(leg.id, { optionType: e.target.value as OptionType })}
                    aria-label="Leg option type"
                  >
                    <option value="CE">CE</option>
                    <option value="PE">PE</option>
                  </select>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Lots</span>
                    <input
                      className="input mono"
                      type="number"
                      min={1}
                      max={100}
                      value={leg.lots}
                      onChange={(e) => updateLeg(leg.id, { lots: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Prem ₹</span>
                    <input
                      className="input mono"
                      type="number"
                      step="any"
                      min={0.05}
                      value={leg.premium}
                      onChange={(e) => updateLeg(leg.id, { premium: Math.max(0.05, Number(e.target.value) || 0.05) })}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => onChangeLegs(legs.filter((l) => l.id !== leg.id))}
                    aria-label="Remove leg"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Save / Load Custom Strategies */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
            <form noValidate onSubmit={(e) => void handleSave(e)} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ width: 200, padding: '5px 8px', fontSize: 12 }}
                placeholder="Save strategy preset as..."
                value={strategyName}
                onChange={(e) => setStrategyName(e.target.value)}
                disabled={legs.length === 0}
              />
              <button type="submit" className="btn btn-sm btn-primary" disabled={legs.length === 0}>
                <Bookmark size={12} />
                Save Strategy
              </button>
            </form>
            {saveNotice ? (
              <span style={{ fontSize: 11.5, color: 'var(--market-up)', fontWeight: 600 }}>{saveNotice}</span>
            ) : null}

            {savedStrategies.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Saved:</span>
                {savedStrategies.map((st) => (
                  <span key={st.id} className="saved-scan-pill">
                    <button
                      type="button"
                      className="saved-scan-load"
                      onClick={() => onChangeLegs(st.legs)}
                    >
                      {st.name}
                    </button>
                    <button
                      type="button"
                      className="drawing-del-btn"
                      onClick={() => void onDeleteStrategy(st.id)}
                      aria-label={`Delete ${st.name}`}
                    >
                      <Trash2 size={11} />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </Card>

      {/* Payoff Metrics + Interactive Graph */}
      {analysis && legs.length > 0 ? (
        <>
          <div className="signal-kpi-strip">
            <div className="metric-box">
              <span className="metric-label">Maximum Profit</span>
              <strong className="metric-value mono text-up">{fmtPnl(analysis.maxProfit)}</strong>
              <span className="metric-sub mono">Risk : Reward {analysis.riskRewardRatio}</span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Maximum Loss</span>
              <strong className="metric-value mono text-down">{fmtPnl(analysis.maxLoss)}</strong>
              <span className="metric-sub mono">
                Lot Size: {snapshot.lotSize} ({legs.length} leg{legs.length > 1 ? 's' : ''})
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Net Premium ({analysis.isNetCredit ? 'Credit' : 'Debit'})</span>
              <strong className={`metric-value mono ${analysis.isNetCredit ? 'text-up' : 'text-down'}`}>
                {analysis.netPremiumTotal >= 0 ? '+' : ''}₹{analysis.netPremiumTotal.toLocaleString('en-IN')}
              </strong>
              <span className="metric-sub mono">
                Per unit: {analysis.netPremiumPerUnit >= 0 ? '+' : ''}₹{analysis.netPremiumPerUnit.toFixed(2)}
              </span>
            </div>

            <div className="metric-box">
              <span className="metric-label">Breakeven Point(s)</span>
              <strong className="metric-value mono" style={{ fontSize: 13.5 }}>
                {analysis.breakevens.length > 0
                  ? analysis.breakevens.map((b) => b.toLocaleString('en-IN')).join(' / ')
                  : 'None in range'}
              </strong>
              <span className="metric-sub mono">
                Δ {analysis.netGreeks.delta} · Θ ₹{analysis.netGreeks.theta.toFixed(0)}/d · ν ₹{analysis.netGreeks.vega.toFixed(0)}
              </span>
            </div>
          </div>

          <Card
            title="Strategy Payoff Diagram (Expiry vs Today T+0)"
            subtitle="Computed using exact multi-leg intrinsic payoff at expiry and Black-Scholes theoretical valuation for T+0."
            headerRight={
              <StatusBadge
                label={analysis.isNetCredit ? 'NET CREDIT' : 'NET DEBIT'}
                tone={analysis.isNetCredit ? 'positive' : 'info'}
              />
            }
          >
            <PayoffSvgGraph
              curve={analysis.curve}
              spotPrice={snapshot.spotPrice}
              breakevens={analysis.breakevens}
            />
          </Card>
        </>
      ) : null}
    </div>
  );
};
