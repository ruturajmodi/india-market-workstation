import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Play,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { TradingSignal } from '../../types/signals';
import { StatusBadge, freshnessToTone } from '../common/StatusBadge';

interface SignalCardProps {
  signal: TradingSignal;
  isTracked: boolean;
  onOpenChart: (signal: TradingSignal) => void;
  onPaperTrade?: (signal: TradingSignal) => void;
  onInspectAudit: (signal: TradingSignal) => void;
  onTransition?: (
    signal: TradingSignal,
    nextStatus: 'CONFIRMED' | 'TRIGGERED' | 'INVALIDATED' | 'COMPLETED',
    note?: string
  ) => void;
  onDelete?: (id: string) => void;
}

function statusBadgeMeta(
  status: TradingSignal['status']
): { label: string; tone: 'positive' | 'negative' | 'warning' | 'info' | 'neutral' } {
  switch (status) {
    case 'CONFIRMED':
      return { label: 'CONFIRMED SETUP', tone: 'positive' };
    case 'PROVISIONAL':
      return { label: 'PROVISIONAL EARLY ALERT', tone: 'warning' };
    case 'TRIGGERED':
      return { label: 'ENTRY TRIGGERED', tone: 'info' };
    case 'COMPLETED':
      return { label: 'COMPLETED', tone: 'positive' };
    case 'INVALIDATED':
      return { label: 'INVALIDATED', tone: 'negative' };
    case 'REJECTED':
    default:
      return { label: 'REJECTED', tone: 'negative' };
  }
}

export const SignalCard: React.FC<SignalCardProps> = ({
  signal,
  isTracked,
  onOpenChart,
  onPaperTrade,
  onInspectAudit,
  onTransition,
  onDelete,
}) => {
  const isBull = signal.direction === 'BULLISH';
  const badge = statusBadgeMeta(signal.status);
  const scoreTone =
    signal.qualityScore >= 80
      ? 'positive'
      : signal.qualityScore >= 65
      ? 'info'
      : signal.qualityScore >= 50
      ? 'warning'
      : 'negative';

  return (
    <article
      className={`signal-card ${signal.status.toLowerCase()}`}
      onClick={() => onOpenChart(signal)}
    >
      {/* Header */}
      <div className="signal-card-head">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 15 }}>{signal.symbol}</strong>
            {signal.isSpotIndex ? <StatusBadge label="SPOT INDEX" tone="info" /> : null}
            <StatusBadge
              label={signal.direction}
              tone={isBull ? 'positive' : 'negative'}
            />
            <StatusBadge label={badge.label} tone={badge.tone} />
            <StatusBadge label={signal.freshness} tone={freshnessToTone(signal.freshness)} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            <strong>{signal.strategyName}</strong> · Signal{' '}
            <span className="mono">{signal.signalTimeframe}</span> · Confirm{' '}
            <span className="mono">{signal.confirmationTimeframe}</span> · {signal.sectorName.replace('NIFTY ', '')}
          </div>
        </div>

        <div className="signal-score-box" title="Rule alignment score (0–100 across 10 pillars). NOT a probability of profit.">
          <span style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Quality Score
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <strong className="mono" style={{ fontSize: 16 }}>
              {signal.qualityScore}
            </strong>
            <StatusBadge label={signal.qualityGrade} tone={scoreTone} />
          </div>
        </div>
      </div>

      {/* Key Trade Levels Grid */}
      <div className="signal-levels-grid mono">
        <div className="signal-level-cell">
          <span className="signal-level-label">Entry Zone</span>
          <strong>
            ₹{signal.entryZoneLow.toFixed(2)} – ₹{signal.entryZoneHigh.toFixed(2)}
          </strong>
        </div>
        <div className="signal-level-cell">
          <span className="signal-level-label">Stop-Loss ({signal.riskPercent}%)</span>
          <strong className="text-down">₹{signal.stopLoss.toFixed(2)}</strong>
        </div>
        <div className="signal-level-cell">
          <span className="signal-level-label">Target 1 (1:{signal.rrT1})</span>
          <strong className="text-up">₹{signal.target1.toFixed(2)}</strong>
        </div>
        <div className="signal-level-cell">
          <span className="signal-level-label">Target 2 (1:{signal.rrT2})</span>
          <strong className="text-up">₹{signal.target2.toFixed(2)}</strong>
        </div>
        <div className="signal-level-cell">
          <span className="signal-level-label">Target 3 (1:{signal.rrT3})</span>
          <strong className="text-up">₹{signal.target3.toFixed(2)}</strong>
        </div>
        <div className="signal-level-cell">
          <span className="signal-level-label">ATR(14) / Tick</span>
          <strong>
            ₹{signal.atr14.toFixed(2)} / ₹{signal.tickSize.toFixed(2)}
          </strong>
        </div>
      </div>

      {/* Supporting & Rejecting Reasons */}
      <div className="signal-reasons-grid">
        <div className="signal-reason-col">
          <div className="signal-reason-title text-up">
            <CheckCircle2 size={13} /> Supporting Factors ({signal.supportingReasons.length})
          </div>
          <ul>
            {signal.supportingReasons.slice(0, 3).map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>

        <div className="signal-reason-col">
          <div
            className={`signal-reason-title ${
              signal.rejectionReasons.length > 0 ? 'text-down' : ''
            }`}
            style={signal.rejectionReasons.length === 0 ? { color: 'var(--text-muted)' } : undefined}
          >
            <ShieldAlert size={13} /> Rejection / Caution Checks ({signal.rejectionReasons.length})
          </div>
          {signal.rejectionReasons.length === 0 ? (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              All mandatory entry validation &amp; risk gates passed cleanly.
            </div>
          ) : (
            <ul>
              {signal.rejectionReasons.slice(0, 3).map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {signal.outcomeNote ? (
        <div className="signal-outcome-note">{signal.outcomeNote}</div>
      ) : null}

      {/* Footer Actions */}
      <div
        className="signal-card-foot"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {formatIstTimestamp(signal.updatedAt)} · Score ≠ win probability
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onInspectAudit(signal)}
          >
            <ClipboardList size={12} />
            10-Point Audit
          </button>

          {onTransition && signal.status === 'CONFIRMED' ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onTransition(
                  signal,
                  'TRIGGERED',
                  `Entry marked triggered near ₹${signal.entryPrice.toFixed(2)}.`
                )
              }
            >
              <Play size={12} />
              Mark Triggered
            </button>
          ) : null}

          {onTransition && (signal.status === 'CONFIRMED' || signal.status === 'TRIGGERED') ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onTransition(
                    signal,
                    'COMPLETED',
                    `Marked completed at target/exit review.`
                  )
                }
              >
                <CheckCircle2 size={12} />
                Complete
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onTransition(
                    signal,
                    'INVALIDATED',
                    `Marked invalidated: setup structure broken.`
                  )
                }
              >
                <XCircle size={12} />
                Invalidate
              </button>
            </>
          ) : null}

          {isTracked && onDelete ? (
            <button
              type="button"
              className="btn-icon"
              onClick={() => onDelete(signal.id)}
              title="Remove tracked record"
              aria-label={`Delete signal ${signal.symbol}`}
            >
              <Trash2 size={13} />
            </button>
          ) : null}

          {onPaperTrade && (signal.status === 'CONFIRMED' || signal.status === 'TRIGGERED') ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onPaperTrade(signal)}
              title="Open pre-filled Paper Trading Order Ticket (requires explicit confirmation)"
            >
              Paper Trade
            </button>
          ) : null}

          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onOpenChart(signal)}
          >
            Chart &amp; Playbook <ArrowUpRight size={12} />
          </button>
        </div>
      </div>
    </article>
  );
};
