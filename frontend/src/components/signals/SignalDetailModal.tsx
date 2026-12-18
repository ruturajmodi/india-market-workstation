import React from 'react';
import { ArrowUpRight, CheckCircle2, Info, XCircle } from 'lucide-react';
import { TradingSignal } from '../../types/signals';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface SignalDetailModalProps {
  signal: TradingSignal | null;
  onClose: () => void;
  onOpenChart: (signal: TradingSignal) => void;
}

export const SignalDetailModal: React.FC<SignalDetailModalProps> = ({
  signal,
  onClose,
  onOpenChart,
}) => {
  if (!signal) return null;

  return (
    <Modal
      isOpen={Boolean(signal)}
      title={`${signal.symbol} — ${signal.strategyName} (${signal.direction})`}
      onClose={onClose}
      size="lg"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="disclaimer-strip">
          <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            Quality Score (<strong>{signal.qualityScore}/100</strong>, Grade{' '}
            <strong>{signal.qualityGrade}</strong>) measures deterministic alignment across 10 technical confirmation criteria. It is{' '}
            <strong>not a probability of profit</strong>.
          </span>
        </div>

        {/* Stop-Loss & Targets Methodology */}
        <div className="grid-auto-2">
          <div className="commentary-item">
            <strong style={{ fontSize: 12.5 }}>Stop-Loss Construction</strong>
            <div className="mono text-down" style={{ fontSize: 14, fontWeight: 700, margin: '4px 0' }}>
              ₹{signal.stopLoss.toFixed(2)} (Risk: ₹{signal.riskPerShare.toFixed(2)} / {signal.riskPercent}%)
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{signal.slBasis}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              <strong>Invalidation:</strong> {signal.invalidationRule}
            </div>
          </div>

          <div className="commentary-item">
            <strong style={{ fontSize: 12.5 }}>Targets &amp; Exit Plan</strong>
            <div className="mono text-up" style={{ fontSize: 13, fontWeight: 700, margin: '4px 0' }}>
              T1 ₹{signal.target1.toFixed(2)} (1:{signal.rrT1}) · T2 ₹{signal.target2.toFixed(2)} (1:{signal.rrT2}) · T3 ₹{signal.target3.toFixed(2)} (1:{signal.rrT3})
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{signal.targetsBasis}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              <strong>Exit Rule:</strong> {signal.exitCondition}
            </div>
          </div>
        </div>

        {/* 10 Confirmation Pillars + 10 Rejection Checklist Gates */}
        <div className="grid-auto-2">
          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: 13 }}>
              10 Confirmation Pillars ({signal.qualityScore}/100)
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {signal.confirmations.map((c) => (
                <div key={c.key} className="audit-row">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, fontSize: 12 }}>
                      {c.passed ? (
                        <CheckCircle2 size={13} className="text-up" />
                      ) : (
                        <XCircle size={13} className="text-down" />
                      )}
                      {c.label}
                    </span>
                    <span className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                      {c.points}/{c.maxPoints}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>{c.detail}</div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h4 style={{ margin: '0 0 8px', fontSize: 13 }}>
              10 Mandatory Rejection Gates
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {signal.rejectionChecklist.map((g) => (
                <div key={g.code} className={`audit-row ${g.failed ? 'failed' : ''}`}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 12 }}>{g.label}</span>
                    <StatusBadge
                      label={g.failed ? 'REJECTED' : 'PASS'}
                      tone={g.failed ? 'negative' : 'positive'}
                    />
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>{g.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onClose();
              onOpenChart(signal);
            }}
          >
            Open Stock Chart &amp; Playbook <ArrowUpRight size={14} />
          </button>
        </div>
      </div>
    </Modal>
  );
};
