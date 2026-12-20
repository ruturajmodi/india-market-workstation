import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { FiiDiiDataset, FiiDiiDayEntry } from '../../types/market';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface FiiDiiPanelProps {
  data: FiiDiiDataset | null;
  loading: boolean;
  onSaveManualEntry: (entry: FiiDiiDayEntry) => Promise<void>;
  onDeleteManualEntry: (id: string) => Promise<void>;
}

function formatCr(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}₹${val.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
}

function sourceToBadge(source: FiiDiiDataset['source']): { label: string; tone: 'positive' | 'info' | 'warning' | 'negative' } {
  switch (source) {
    case 'OFFICIAL_NSE':
      return { label: 'OFFICIAL NSE', tone: 'positive' };
    case 'MANUAL_VERIFIED':
      return { label: 'VERIFIED EOD LOG', tone: 'info' };
    case 'ESTIMATE':
      return { label: 'ESTIMATE', tone: 'warning' };
    case 'DEMO':
      return { label: 'DEMO', tone: 'warning' };
    default:
      return { label: 'UNAVAILABLE', tone: 'negative' };
  }
}

export const FiiDiiPanel: React.FC<FiiDiiPanelProps> = ({
  data,
  loading,
  onSaveManualEntry,
  onDeleteManualEntry,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [isoDate, setIsoDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [fiiBuy, setFiiBuy] = useState('');
  const [fiiSell, setFiiSell] = useState('');
  const [diiBuy, setDiiBuy] = useState('');
  const [diiSell, setDiiSell] = useState('');

  const entries = data?.entries || [];
  const latest = entries[0] || null;

  const weeklySummary = useMemo(() => {
    const slice = entries.slice(0, 5);
    const fiiNet = slice.reduce((acc, e) => acc + e.fiiNetCr, 0);
    const diiNet = slice.reduce((acc, e) => acc + e.diiNetCr, 0);
    return {
      sessions: slice.length,
      fiiNet: Number(fiiNet.toFixed(1)),
      diiNet: Number(diiNet.toFixed(1)),
      combinedNet: Number((fiiNet + diiNet).toFixed(1)),
    };
  }, [entries]);

  const maxAbsFlow = useMemo(() => {
    const vals = entries.slice(0, 5).flatMap((e) => [Math.abs(e.fiiNetCr), Math.abs(e.diiNetCr)]);
    return Math.max(...vals, 100);
  }, [entries]);

  const badge = sourceToBadge(data?.source || 'UNAVAILABLE');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isoDate || !isoDate.includes('-')) return;
    const fb = Number(fiiBuy) || 0;
    const fs = Number(fiiSell) || 0;
    const db = Number(diiBuy) || 0;
    const ds = Number(diiSell) || 0;
    const [yyyy, mm, dd] = isoDate.split('-');
    const formattedDate = `${dd}-${mm}-${yyyy}`;

    await onSaveManualEntry({
      id: isoDate,
      date: formattedDate,
      fiiBuyCr: fb,
      fiiSellCr: fs,
      fiiNetCr: Number((fb - fs).toFixed(2)),
      diiBuyCr: db,
      diiSellCr: ds,
      diiNetCr: Number((db - ds).toFixed(2)),
      source: 'MANUAL_VERIFIED',
      note: 'User-entered official NSE provisional cash EOD figures',
    });

    setModalOpen(false);
    setFiiBuy('');
    setFiiSell('');
    setDiiBuy('');
    setDiiSell('');
  };

  return (
    <>
      <Card
        title="FII / DII Cash Activity (₹ Crore)"
        subtitle={
          data?.note || 'Institutional equity cash segment flows with daily & 5-session comparison.'
        }
        loading={loading}
        headerRight={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <StatusBadge label={badge.label} tone={badge.tone} />
            <button type="button" className="btn btn-sm" onClick={() => setModalOpen(true)}>
              <Plus size={13} />
              Log EOD
            </button>
          </div>
        }
      >
        {!latest ? (
          <EmptyState
            title="Official FII/DII Data Unavailable"
            description={
              data?.note ||
              'NSE provisional FII/DII data could not be fetched automatically. Log official EOD figures manually into IndexedDB or enable DEMO preview.'
            }
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Daily Latest Summary */}
            <div className="fii-grid">
              <div className="metric-box">
                <span className="metric-label">FII Cash Net ({latest.date})</span>
                <strong className={`metric-value mono ${latest.fiiNetCr >= 0 ? 'text-up' : 'text-down'}`}>
                  {formatCr(latest.fiiNetCr)}
                </strong>
                <span className="metric-sub mono">
                  Buy {latest.fiiBuyCr.toLocaleString('en-IN')} · Sell {latest.fiiSellCr.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="metric-box">
                <span className="metric-label">DII Cash Net ({latest.date})</span>
                <strong className={`metric-value mono ${latest.diiNetCr >= 0 ? 'text-up' : 'text-down'}`}>
                  {formatCr(latest.diiNetCr)}
                </strong>
                <span className="metric-sub mono">
                  Buy {latest.diiBuyCr.toLocaleString('en-IN')} · Sell {latest.diiSellCr.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="metric-box">
                <span className="metric-label">
                  {weeklySummary.sessions}-Session Cumulative Net
                </span>
                <strong
                  className={`metric-value mono ${weeklySummary.combinedNet >= 0 ? 'text-up' : 'text-down'}`}
                >
                  {formatCr(weeklySummary.combinedNet)}
                </strong>
                <span className="metric-sub mono">
                  FII {formatCr(weeklySummary.fiiNet)} · DII {formatCr(weeklySummary.diiNet)}
                </span>
              </div>
            </div>

            {/* Historical 5-Day Comparison Table & Visual Flow Bars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Recent Daily Trend (FII vs DII Net Flow)
              </div>
              {entries.slice(0, 5).map((row) => {
                const fiiWidth = Math.min(100, Math.round((Math.abs(row.fiiNetCr) / maxAbsFlow) * 100));
                const diiWidth = Math.min(100, Math.round((Math.abs(row.diiNetCr) / maxAbsFlow) * 100));
                return (
                  <div key={row.id} className="fii-history-row">
                    <div className="mono" style={{ fontSize: 12, fontWeight: 600, minWidth: 82 }}>
                      {row.date}
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div className="flow-bar-line">
                        <span style={{ fontSize: 11, width: 26, color: 'var(--text-muted)' }}>FII</span>
                        <div className="flow-bar-track">
                          <div
                            className={`flow-bar-fill ${row.fiiNetCr >= 0 ? 'up' : 'down'}`}
                            style={{ width: `${fiiWidth}%` }}
                          />
                        </div>
                        <span
                          className={`mono ${row.fiiNetCr >= 0 ? 'text-up' : 'text-down'}`}
                          style={{ fontSize: 11, minWidth: 84, textAlign: 'right' }}
                        >
                          {formatCr(row.fiiNetCr)}
                        </span>
                      </div>
                      <div className="flow-bar-line">
                        <span style={{ fontSize: 11, width: 26, color: 'var(--text-muted)' }}>DII</span>
                        <div className="flow-bar-track">
                          <div
                            className={`flow-bar-fill ${row.diiNetCr >= 0 ? 'up' : 'down'}`}
                            style={{ width: `${diiWidth}%` }}
                          />
                        </div>
                        <span
                          className={`mono ${row.diiNetCr >= 0 ? 'text-up' : 'text-down'}`}
                          style={{ fontSize: 11, minWidth: 84, textAlign: 'right' }}
                        >
                          {formatCr(row.diiNetCr)}
                        </span>
                      </div>
                    </div>
                    {row.source === 'MANUAL_VERIFIED' ? (
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => void onDeleteManualEntry(row.id)}
                        title="Delete manual entry"
                        aria-label={`Delete ${row.date}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Updated: {formatIstTimestamp(data?.lastUpdated)} · Source: {badge.label}
            </div>
          </div>
        )}
      </Card>

      <Modal isOpen={modalOpen} title="Log Official NSE FII/DII EOD Data" onClose={() => setModalOpen(false)} size="sm">
        <form noValidate onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
            Enter official NSE provisional cash values (₹ Crore). Stored persistently in IndexedDB and clearly tagged as{' '}
            <strong>VERIFIED EOD LOG</strong>.
          </p>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>Trading Date</label>
            <input className="input" type="date" value={isoDate} onChange={(e) => setIsoDate(e.target.value)} required />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>FII Buy (₹ Cr)</label>
              <input className="input mono" type="number" step="any" value={fiiBuy} onChange={(e) => setFiiBuy(e.target.value)} required />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>FII Sell (₹ Cr)</label>
              <input className="input mono" type="number" step="any" value={fiiSell} onChange={(e) => setFiiSell(e.target.value)} required />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>DII Buy (₹ Cr)</label>
              <input className="input mono" type="number" step="any" value={diiBuy} onChange={(e) => setDiiBuy(e.target.value)} required />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, marginBottom: 4 }}>DII Sell (₹ Cr)</label>
              <input className="input mono" type="number" step="any" value={diiSell} onChange={(e) => setDiiSell(e.target.value)} required />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Record
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
