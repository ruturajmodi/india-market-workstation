import React, { useEffect, useState } from 'react';
import { ExitReason, PaperPosition } from '../../types/trading';
import { Modal } from '../common/Modal';

interface ModifyExitModalProps {
  position: PaperPosition | null;
  mode: 'MODIFY' | 'EXIT';
  currentLtp: number;
  onClose: () => void;
  onSaveModify: (
    positionId: string,
    patch: { stopLoss: number; target1: number; target2: number; target3: number; trailingSlEnabled: boolean }
  ) => Promise<void>;
  onConfirmExit: (
    positionId: string,
    exitQty: number,
    exitPrice: number,
    reason: ExitReason,
    notes?: string
  ) => Promise<void>;
}

export const ModifyExitModal: React.FC<ModifyExitModalProps> = ({
  position,
  mode,
  currentLtp,
  onClose,
  onSaveModify,
  onConfirmExit,
}) => {
  const [slStr, setSlStr] = useState('');
  const [t1Str, setT1Str] = useState('');
  const [t2Str, setT2Str] = useState('');
  const [t3Str, setT3Str] = useState('');
  const [trailingSl, setTrailingSl] = useState(true);

  const [exitQtyStr, setExitQtyStr] = useState('');
  const [exitPriceStr, setExitPriceStr] = useState('');
  const [exitNotes, setExitNotes] = useState('');

  useEffect(() => {
    if (!position) return;
    setSlStr(position.stopLoss.toFixed(2));
    setT1Str(position.target1.toFixed(2));
    setT2Str(position.target2.toFixed(2));
    setT3Str(position.target3.toFixed(2));
    setTrailingSl(position.trailingSlEnabled);
    setExitQtyStr(String(position.openQuantity));
    setExitPriceStr((currentLtp || position.lastPrice).toFixed(2));
    setExitNotes('');
  }, [position, currentLtp]);

  if (!position) return null;

  const handleModifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveModify(position.id, {
      stopLoss: Number(slStr) || position.stopLoss,
      target1: Number(t1Str) || position.target1,
      target2: Number(t2Str) || position.target2,
      target3: Number(t3Str) || position.target3,
      trailingSlEnabled: trailingSl,
    });
    onClose();
  };

  const handleExitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.min(position.openQuantity, Math.floor(Number(exitQtyStr) || 0)));
    const price = Number(exitPriceStr) || currentLtp || position.lastPrice;
    const reason: ExitReason = qty < position.openQuantity ? 'PARTIAL_EXIT' : 'MANUAL_EXIT';
    await onConfirmExit(position.id, qty, price, reason, exitNotes.trim() || undefined);
    onClose();
  };

  return (
    <Modal
      isOpen={Boolean(position)}
      title={
        mode === 'MODIFY'
          ? `Modify Position — ${position.symbol} (${position.direction})`
          : `Exit / Partial Book — ${position.symbol} (${position.openQuantity} qty)`
      }
      onClose={onClose}
      size="sm"
    >
      {mode === 'MODIFY' ? (
        <form noValidate onSubmit={(e) => void handleModifySubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Avg Entry: ₹{position.averageEntry.toFixed(2)} · LTP: ₹{(currentLtp || position.lastPrice).toFixed(2)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div className="control-field">
              <label>Stop-Loss (₹)</label>
              <input className="input mono" type="number" step="any" value={slStr} onChange={(e) => setSlStr(e.target.value)} required />
            </div>
            <div className="control-field">
              <label>Target 1 (₹)</label>
              <input className="input mono" type="number" step="any" value={t1Str} onChange={(e) => setT1Str(e.target.value)} required />
            </div>
            <div className="control-field">
              <label>Target 2 (₹)</label>
              <input className="input mono" type="number" step="any" value={t2Str} onChange={(e) => setT2Str(e.target.value)} required />
            </div>
            <div className="control-field">
              <label>Target 3 (₹)</label>
              <input className="input mono" type="number" step="any" value={t3Str} onChange={(e) => setT3Str(e.target.value)} required />
            </div>
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={trailingSl} onChange={(e) => setTrailingSl(e.target.checked)} />
            Auto-trail SL to breakeven after T1
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Changes
            </button>
          </div>
        </form>
      ) : (
        <form noValidate onSubmit={(e) => void handleExitSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[25, 50, 75, 100].map((pct) => {
              const q = pct === 100 ? position.openQuantity : Math.max(1, Math.floor((position.openQuantity * pct) / 100));
              return (
                <button
                  key={pct}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setExitQtyStr(String(q))}
                >
                  {pct}% ({q})
                </button>
              );
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div className="control-field">
              <label>Exit Quantity (Max {position.openQuantity})</label>
              <input
                className="input mono"
                type="number"
                min={1}
                max={position.openQuantity}
                value={exitQtyStr}
                onChange={(e) => setExitQtyStr(e.target.value)}
                required
              />
            </div>
            <div className="control-field">
              <label>Market Exit Ref Price (₹)</label>
              <input
                className="input mono"
                type="number"
                step="any"
                value={exitPriceStr}
                onChange={(e) => setExitPriceStr(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="control-field">
            <label>Journal Exit Note (Optional)</label>
            <input
              className="input"
              placeholder="e.g. Partial profit booked near resistance"
              value={exitNotes}
              onChange={(e) => setExitNotes(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger">
              Confirm Exit
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
