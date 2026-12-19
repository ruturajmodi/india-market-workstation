import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Lock,
  XCircle,
} from 'lucide-react';
import { evaluatePaperToLiveReadiness } from '../../services/autoTrading';
import {
  AutoCapitalConfig,
  AutoExecutionRecord,
  PortfolioBacktestResult,
} from '../../types/autoTrading';
import { RiskGuardState, TradeJournalEntry } from '../../types/trading';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface PaperToLiveReadinessPanelProps {
  journal: TradeJournalEntry[];
  executionLog: AutoExecutionRecord[];
  capitalConfig: AutoCapitalConfig;
  riskGuard: RiskGuardState;
  latestPortfolioBacktest: PortfolioBacktestResult | null;
}

export const PaperToLiveReadinessPanel: React.FC<PaperToLiveReadinessPanelProps> = ({
  journal,
  executionLog,
  capitalConfig,
  riskGuard,
  latestPortfolioBacktest,
}) => {
  const report = useMemo(
    () =>
      evaluatePaperToLiveReadiness({
        journal,
        executionLog,
        capitalConfig,
        riskGuard,
        latestPortfolioBacktest,
      }),
    [journal, executionLog, capitalConfig, riskGuard, latestPortfolioBacktest]
  );

  const verdictTone =
    report.verdictLabel === 'INFORMATIONAL_CRITERIA_MET'
      ? 'positive'
      : report.verdictLabel === 'IN_PROGRESS'
      ? 'warning'
      : 'neutral';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card
        title="Phase 14 Paper-to-Live Readiness Evaluation (7 Pillars — Informational Only)"
        subtitle="Evaluates forward paper sample size, duration, net expectancy after costs, drawdown control, execution reliability, strategy consistency & risk integrity."
        headerRight={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <StatusBadge
              label={`SCORE ${report.overallScore}/100 (${report.metCount}/${report.totalPillars} MET)`}
              tone={verdictTone}
            />
            <StatusBadge label="LIVE AUTOMATION LOCKED" tone="warning" />
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="signal-kpi-strip">
            <div className="metric-box">
              <span className="metric-label">Informational Readiness Score</span>
              <strong className="metric-value mono">{report.overallScore} / 100</strong>
              <span className="metric-sub">{report.verdictLabel.replace(/_/g, ' ')}</span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Pillars Satisfied</span>
              <strong className="metric-value mono">
                {report.metCount} / {report.totalPillars}
              </strong>
              <span className="metric-sub">Based on live Paper Journal &amp; Execution Log</span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Latest Portfolio Backtest</span>
              <strong className="metric-value mono" style={{ fontSize: 13 }}>
                {latestPortfolioBacktest
                  ? `${latestPortfolioBacktest.metrics.totalTrades}T · PF ${
                      latestPortfolioBacktest.metrics.profitFactor === null
                        ? '∞'
                        : latestPortfolioBacktest.metrics.profitFactor.toFixed(2)
                    }`
                  : 'Not Run Yet'}
              </strong>
              <span className="metric-sub">
                {latestPortfolioBacktest
                  ? `Net ${latestPortfolioBacktest.metrics.netPnl >= 0 ? '+' : ''}₹${Math.round(
                      latestPortfolioBacktest.metrics.netPnl
                    ).toLocaleString('en-IN')}`
                  : 'Run Combined Backtest in Tab 9'}
              </span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Live Activation Gate</span>
              <strong className="metric-value" style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Lock size={13} /> Locked (Phase 16)
              </strong>
              <span className="metric-sub">Never enabled automatically</span>
            </div>
          </div>

          <div className="grid-auto-2">
            {report.pillars.map((p) => (
              <div
                key={p.id}
                className={`audit-row ${p.status === 'NOT_MET' ? 'failed' : ''}`}
                style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12.5 }}>
                    {p.status === 'MET' ? (
                      <CheckCircle2 size={14} className="text-up" />
                    ) : p.status === 'PARTIAL' ? (
                      <AlertTriangle size={14} style={{ color: 'var(--status-warn)' }} />
                    ) : (
                      <XCircle size={14} className="text-down" />
                    )}
                    {p.label}
                  </span>
                  <StatusBadge
                    label={`${p.status} (${p.score}%)`}
                    tone={p.status === 'MET' ? 'positive' : p.status === 'PARTIAL' ? 'warning' : 'neutral'}
                  />
                </div>
                <div className="mono" style={{ fontSize: 11 }}>
                  <strong>Observed:</strong> {p.observedText} ·{' '}
                  <span style={{ color: 'var(--text-muted)' }}>Target: {p.targetText}</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{p.detail}</div>
              </div>
            ))}
          </div>

          <div className="disclaimer-strip">
            <Info size={14} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              <strong>Informational Only:</strong> {report.disclaimer}
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
};
