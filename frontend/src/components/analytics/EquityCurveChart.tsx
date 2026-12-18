import React, { useState } from 'react';
import { EquityCurvePoint } from '../../types/backtesting';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';

interface EquityCurveChartProps {
  title?: string;
  subtitle?: string;
  points: EquityCurvePoint[];
  startingCapital: number;
  maxDrawdownRs: number;
  maxDrawdownPct: number;
}

export const EquityCurveChart: React.FC<EquityCurveChartProps> = ({
  title = 'Equity Curve & Drawdown',
  subtitle = 'Cumulative net P&L progression after charges and slippage.',
  points,
  startingCapital,
  maxDrawdownRs,
  maxDrawdownPct,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <Card title={title} subtitle={subtitle}>
        <EmptyState
          title="Insufficient Trade History"
          description="At least 1 closed trade is required to plot the equity curve and drawdown progression."
        />
      </Card>
    );
  }

  const width = 760;
  const height = 250;
  const padL = 68;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = points.map((p) => p.equity);
  const rawMin = Math.min(...vals, startingCapital);
  const rawMax = Math.max(...vals, startingCapital);
  const span = Math.max(rawMax - rawMin, 500);
  const minY = rawMin - span * 0.08;
  const maxY = rawMax + span * 0.08;
  const yRange = Math.max(maxY - minY, 1);

  const mapX = (idx: number) => padL + (idx / Math.max(points.length - 1, 1)) * plotW;
  const mapY = (v: number) => padT + ((maxY - v) / yRange) * plotH;
  const baseY = mapY(startingCapital);

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(i).toFixed(1)} ${mapY(p.equity).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${mapX(points.length - 1).toFixed(1)} ${baseY.toFixed(1)} L ${mapX(0).toFixed(
    1
  )} ${baseY.toFixed(1)} Z`;

  const lastPt = points[points.length - 1];
  const isNetPositive = lastPt.equity >= startingCapital;
  const strokeColor = isNetPositive ? '#15803d' : '#b91c1c';
  const fillColor = isNetPositive ? 'rgba(21, 128, 61, 0.14)' : 'rgba(185, 28, 28, 0.14)';

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const yTicks = [maxY, (maxY + minY) / 2, minY];

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * width;
    const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
    setHoverIdx(Math.round(frac * (points.length - 1)));
  };

  return (
    <Card
      title={title}
      subtitle={subtitle}
      headerRight={
        <div className="mono" style={{ fontSize: 12 }}>
          Max DD:{' '}
          <strong className="text-down">
            -₹{maxDrawdownRs.toLocaleString('en-IN')} (-{maxDrawdownPct.toFixed(2)}%)
          </strong>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="mono" style={{ fontSize: 11.5, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>
            Start ₹{startingCapital.toLocaleString('en-IN')} → End{' '}
            <strong className={isNetPositive ? 'text-up' : 'text-down'}>
              ₹{lastPt.equity.toLocaleString('en-IN')}
            </strong>{' '}
            ({lastPt.cumulativePnl >= 0 ? '+' : ''}₹{lastPt.cumulativePnl.toLocaleString('en-IN')})
          </span>
          {hovered ? (
            <span>
              Trade #{hovered.index} ({hovered.dateLabel}): Equity{' '}
              <strong>₹{hovered.equity.toLocaleString('en-IN')}</strong> · DD{' '}
              <span className="text-down">-{hovered.drawdownPct.toFixed(2)}%</span>
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>Hover to inspect trade-by-trade equity &amp; drawdown</span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="payoff-svg"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label="Equity Curve"
        >
          {yTicks.map((val, i) => {
            const y = mapY(val);
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--border-subtle)" strokeWidth="1" />
                <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)" className="mono">
                  ₹{Math.round(val).toLocaleString('en-IN')}
                </text>
              </g>
            );
          })}

          {/* Starting Capital Baseline */}
          <line
            x1={padL}
            y1={baseY}
            x2={width - padR}
            y2={baseY}
            stroke="var(--border-strong)"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />

          <path d={areaPath} fill={fillColor} />
          <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.3" />

          {hovered ? (
            <g>
              <line
                x1={mapX(hovered.index)}
                y1={padT}
                x2={mapX(hovered.index)}
                y2={height - padB}
                stroke="var(--accent-primary)"
                strokeWidth="1"
              />
              <circle cx={mapX(hovered.index)} cy={mapY(hovered.equity)} r="4" fill={strokeColor} />
            </g>
          ) : null}

          <text x={padL} y={height - 6} fontSize="10" fill="var(--text-muted)" className="mono">
            {points[0].dateLabel}
          </text>
          <text x={width - padR} y={height - 6} textAnchor="end" fontSize="10" fill="var(--text-muted)" className="mono">
            {lastPt.dateLabel} ({points.length - 1} trades)
          </text>
        </svg>
      </div>
    </Card>
  );
};
