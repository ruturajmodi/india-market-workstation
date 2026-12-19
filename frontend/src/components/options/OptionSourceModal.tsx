import React, { useEffect, useState } from 'react';
import { Cloud, RefreshCw, Server, ShieldCheck } from 'lucide-react';
import { normalizeEndpointUrl } from '../../config/appConfig';
import { marketDataManager } from '../../services/marketData';
import { OptionChainSourceMode, WorkerHealthStatus } from '../../types/options';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';

interface OptionSourceModalProps {
  isOpen: boolean;
  sourceMode: OptionChainSourceMode;
  workerBaseUrl: string;
  apiBaseUrl: string;
  onClose: () => void;
  onSave: (patch: { optionChainSource: OptionChainSourceMode; workerBaseUrl: string }) => void;
}

export const OptionSourceModal: React.FC<OptionSourceModalProps> = ({
  isOpen,
  sourceMode,
  workerBaseUrl,
  apiBaseUrl,
  onClose,
  onSave,
}) => {
  const [draftMode, setDraftMode] = useState<OptionChainSourceMode>(sourceMode);
  const [draftWorkerUrl, setDraftWorkerUrl] = useState(workerBaseUrl);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<WorkerHealthStatus | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDraftMode(sourceMode);
    setDraftWorkerUrl(workerBaseUrl);
    setHealth(null);
  }, [isOpen, sourceMode, workerBaseUrl]);

  const handleTestWorker = async () => {
    setTesting(true);
    try {
      const normalized = normalizeEndpointUrl(draftWorkerUrl);
      setDraftWorkerUrl(normalized);
      const res = await marketDataManager.checkWorkerHealth(normalized);
      setHealth(res);
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      optionChainSource: draftMode,
      workerBaseUrl: normalizeEndpointUrl(draftWorkerUrl),
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      title="Option Chain Data Source — API & Cloudflare Worker"
      onClose={onClose}
      size="md"
    >
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
          Fetch live Option Chains for <strong>all 200+ NSE/BSE F&amp;O stocks &amp; indices</strong> from either your
          deployed <strong>Cloudflare Worker</strong> (<code>worker/option-chain-worker.js</code>) or your{' '}
          <strong>Node.js Backend API</strong>. Broker tokens remain strictly server-side.
        </p>

        <div className="control-field">
          <label>Routing Mode</label>
          <select
            className="select"
            value={draftMode}
            onChange={(e) => setDraftMode(e.target.value as OptionChainSourceMode)}
          >
            <option value="auto">Auto (Try Cloudflare Worker first → Fallback to Backend API)</option>
            <option value="worker">Cloudflare Worker Only</option>
            <option value="backend">Node.js Backend API Only</option>
          </select>
        </div>

        <div className="control-field">
          <label htmlFor="worker-url-input">Cloudflare Worker URL</label>
          <input
            id="worker-url-input"
            className="input mono"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="https://imw-option-chain-worker.your-name.workers.dev"
            value={draftWorkerUrl}
            onChange={(e) => setDraftWorkerUrl(e.target.value)}
          />
          <small style={{ color: 'var(--text-muted)' }}>
            Deploy <code>worker/option-chain-worker.js</code> in Cloudflare Dashboard and set{' '}
            <code>UPSTOX_ACCESS_TOKEN</code> as an encrypted Worker Secret.
          </small>
        </div>

        <div className="commentary-item" style={{ fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Cloud size={14} /> Worker Connection Test
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleTestWorker()}
              disabled={testing || !draftWorkerUrl.trim()}
            >
              <RefreshCw size={12} />
              {testing ? 'Testing...' : 'Test Worker /health'}
            </button>
          </div>

          {health ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <StatusBadge label={health.ok ? 'WORKER ONLINE' : 'UNREACHABLE'} tone={health.ok ? 'positive' : 'negative'} />
                {health.ok ? (
                  <StatusBadge
                    label={health.configured ? 'UPSTOX SECRET READY' : 'MISSING SECRET'}
                    tone={health.configured ? 'positive' : 'warning'}
                  />
                ) : null}
                {health.latencyMs !== undefined ? (
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {health.latencyMs}ms
                  </span>
                ) : null}
              </div>
              {health.error ? <div className="text-down">{health.error}</div> : null}
            </div>
          ) : (
            <div style={{ color: 'var(--text-muted)' }}>
              Enter your Worker URL and click Test to verify CORS &amp; secret configuration.
            </div>
          )}
        </div>

        <div className="commentary-item" style={{ fontSize: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 3 }}>
            <Server size={14} /> Node.js Backend API Endpoint
          </div>
          <div className="mono" style={{ color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
            {apiBaseUrl || 'Not configured (configure in Settings)'}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--text-muted)' }}>
            <ShieldCheck size={13} /> Zero tokens stored in browser
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Source Config
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
