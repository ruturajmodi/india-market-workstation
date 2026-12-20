import React, { useMemo, useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { Timeframe } from '../../types/market';
import { TradeJournalEntry } from '../../types/trading';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface TradeJournalPanelProps {
  entries: TradeJournalEntry[];
  onOpenChartRef: (symbol: string, timeframe: Timeframe) => void;
  onSaveNotes: (entryId: string, notes: string, screenshotUrl?: string) => Promise<void>;
}

export const TradeJournalPanel: React.FC<TradeJournalPanelProps> = ({
  entries,
  onOpenChartRef,
  onSaveNotes,
}) => {
  const [selectedEntry, setSelectedEntry] = useState<TradeJournalEntry | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [screenshotInput, setScreenshotInput] = useState('');

  const summary = useMemo(() => {
    const total = entries.length;
    const wins = entries.filter((e) => e.netPnl > 0).length;
    const gross = Number(entries.reduce((acc, e) => acc + e.grossPnl, 0).toFixed(2));
    const charges = Number(entries.reduce((acc, e) => acc + e.chargesEstimate, 0).toFixed(2));
    const net = Number(entries.reduce((acc, e) => acc + e.netPnl, 0).toFixed(2));
    const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 0;
    return { total, wins, winRate, gross, charges, net };
  }, [entries]);

  const openDetail = (entry: TradeJournalEntry) => {
    setSelectedEntry(entry);
    setNotesInput(entry.notes || '');
    setScreenshotInput(entry.chartReference.screenshotUrl || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntry) return;
    await onSaveNotes(selectedEntry.id, notesInput, screenshotInput);
    setSelectedEntry(null);
  };

  const columns: DataTableColumn<TradeJournalEntry>[] = [
    {
      key: 'exitTime',
      header: 'Entry / Exit (IST)',
      sortable: true,
      sortValue: (r) => r.exitTime,
      render: (r) => (
        <div className="mono" style={{ fontSize: 11 }}>
          <div>In: {formatIstTimestamp(r.entryTime)}</div>
          <div style={{ color: 'var(--text-muted)' }}>Out: {formatIstTimestamp(r.exitTime)}</div>
        </div>
      ),
    },
    {
      key: 'symbol',
      header: 'Symbol & Strategy',
      sortable: true,
      sortValue: (r) => r.symbol,
      render: (r) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <strong>{r.symbol}</strong>
            <StatusBadge label={r.direction} tone={r.direction === 'LONG' ? 'positive' : 'negative'} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {r.strategy} · {r.timeframe} · {r.source}
          </div>
        </div>
      ),
    },
    {
      key: 'prices',
      header: 'Entry → Exit (Qty)',
      align: 'right',
      render: (r) => (
        <div className="mono" style={{ fontSize: 12 }}>
          ₹{r.entryPrice.toFixed(2)} → ₹{r.exitPrice.toFixed(2)}
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            Qty {r.quantity} · SL ₹{r.stopLoss.toFixed(2)}
          </div>
        </div>
      ),
    },
    {
      key: 'exitReason',
      header: 'Exit Reason',
      sortable: true,
      sortValue: (r) => r.exitReason,
      render: (r) => (
        <StatusBadge
          label={r.exitReason.replace('_', ' ')}
          tone={
            r.exitReason.startsWith('TARGET')
              ? 'positive'
              : r.exitReason === 'STOP_LOSS' || r.exitReason === 'KILL_SWITCH'
              ? 'negative'
              : 'info'
          }
        />
      ),
    },
    {
      key: 'grossPnl',
      header: 'Gross P&L',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.grossPnl,
      render: (r) => (
        <span className={`mono ${r.grossPnl >= 0 ? 'text-up' : 'text-down'}`}>
          {r.grossPnl >= 0 ? '+' : ''}₹{r.grossPnl.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'charges',
      header: 'Charges',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.chargesEstimate,
      render: (r) => <span className="mono">₹{r.chargesEstimate.toFixed(2)}</span>,
    },
    {
      key: 'netPnl',
      header: 'Net P&L',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.netPnl,
      render: (r) => (
        <div className="mono" style={{ fontWeight: 700 }}>
          <span className={r.netPnl >= 0 ? 'text-up' : 'text-down'}>
            {r.netPnl >= 0 ? '+' : ''}₹{r.netPnl.toFixed(2)}
          </span>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{r.rMultiple >= 0 ? '+' : ''}{r.rMultiple}R</div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Chart / Log',
      align: 'right',
      render: (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              openDetail(r);
            }}
          >
            <FileText size={12} />
            Details
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChartRef(r.chartReference.symbol, r.chartReference.timeframe);
            }}
            title="Open Stock Analysis chart on this timeframe"
          >
            <ArrowUpRight size={12} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <Card
        title={`Automatic Trade Journal (${summary.total} Exits Logged)`}
        subtitle="Automatically records every full and partial paper trade exit with realistic NSE statutory charges breakdown."
        headerRight={
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <StatusBadge label={`Win Rate: ${summary.winRate}%`} tone={summary.winRate >= 50 ? 'positive' : 'neutral'} />
            <StatusBadge
              label={`Net P&L: ${summary.net >= 0 ? '+' : ''}₹${summary.net.toLocaleString('en-IN')}`}
              tone={summary.net >= 0 ? 'positive' : 'negative'}
            />
            <StatusBadge label={`Charges: ₹${summary.charges.toFixed(2)}`} tone="neutral" />
          </div>
        }
      >
        <DataTable
          columns={columns}
          rows={entries}
          rowKey={(r) => r.id}
          onRowClick={openDetail}
          emptyTitle="No Closed Trades Logged Yet"
          emptyDescription="Close or partially exit any open paper position to automatically record entry/exit timestamps, realistic NSE charges, net P&L, and chart reference."
        />
      </Card>

      <Modal
        isOpen={Boolean(selectedEntry)}
        title={selectedEntry ? `Trade Audit — ${selectedEntry.symbol} (${selectedEntry.direction})` : 'Trade Audit'}
        onClose={() => setSelectedEntry(null)}
        size="md"
      >
        {selectedEntry ? (
          <form noValidate onSubmit={(e) => void handleSave(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="grid-auto-2">
              <div className="commentary-item mono" style={{ fontSize: 12 }}>
                <div className="kv-row">
                  <span className="kv-label">Entry / Exit</span>
                  <span>₹{selectedEntry.entryPrice.toFixed(2)} → ₹{selectedEntry.exitPrice.toFixed(2)}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">SL / T1 / T2 / T3</span>
                  <span>
                    {selectedEntry.stopLoss} / {selectedEntry.target1} / {selectedEntry.target2} / {selectedEntry.target3}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Gross / Net P&amp;L</span>
                  <strong className={selectedEntry.netPnl >= 0 ? 'text-up' : 'text-down'}>
                    ₹{selectedEntry.grossPnl.toFixed(2)} / ₹{selectedEntry.netPnl.toFixed(2)}
                  </strong>
                </div>
              </div>

              <div className="commentary-item mono" style={{ fontSize: 11.5 }}>
                <strong style={{ display: 'block', marginBottom: 4 }}>NSE Charges Estimate Breakdown</strong>
                <div className="kv-row">
                  <span className="kv-label">Brokerage</span>
                  <span>₹{selectedEntry.chargesBreakdown.brokerage.toFixed(2)}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">STT + Stamp Duty</span>
                  <span>
                    ₹{(selectedEntry.chargesBreakdown.stt + selectedEntry.chargesBreakdown.stampDuty).toFixed(2)}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">NSE Txn + SEBI + GST (18%)</span>
                  <span>
                    ₹
                    {(
                      selectedEntry.chargesBreakdown.exchangeTxn +
                      selectedEntry.chargesBreakdown.sebiCharges +
                      selectedEntry.chargesBreakdown.gst
                    ).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="control-field">
              <label>Chart Screenshot URL / Reference (Optional)</label>
              <input
                className="input"
                type="url"
                placeholder="https://..."
                value={screenshotInput}
                onChange={(e) => setScreenshotInput(e.target.value)}
              />
            </div>

            <div className="control-field">
              <label>Execution Review Notes</label>
              <textarea
                className="input"
                rows={3}
                placeholder="Record execution discipline, slippage observation, or setup quality notes..."
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onOpenChartRef(selectedEntry.chartReference.symbol, selectedEntry.chartReference.timeframe);
                  setSelectedEntry(null);
                }}
              >
                Open Chart ({selectedEntry.chartReference.symbol} {selectedEntry.chartReference.timeframe})
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setSelectedEntry(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-sm btn-primary">
                  Save Journal Note
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
};
