import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { marketDataManager } from '../../services/marketData';
import { ApiHealthSnapshot, ProviderHealth } from '../../types/market';
import { WorkerHealthStatus } from '../../types/options';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface ApiHealthMonitorPanelProps {
  apiHealth: ApiHealthSnapshot;
  workerBaseUrl: string;
  checking: boolean;
  onRefresh: () => void;
}

interface UnifiedProviderRow {
  id: string;
  providerName: string;
  connectionStatus: string;
  tone: 'positive' | 'warning' | 'negative' | 'neutral';
  lastSuccessfulUpdate: string | null;
  lastError: string | null;
  dataDelay: string;
  requestStatus: string;
}

export const ApiHealthMonitorPanel: React.FC<ApiHealthMonitorPanelProps> = ({
  apiHealth,
  workerBaseUrl,
  checking,
  onRefresh,
}) => {
  const [workerHealth, setWorkerHealth] = useState<WorkerHealthStatus | null>(null);

  const checkWorker = async () => {
    if (!workerBaseUrl) {
      setWorkerHealth(null);
      return;
    }
    const res = await marketDataManager.checkWorkerHealth(workerBaseUrl);
    setWorkerHealth(res);
  };

  useEffect(() => {
    void checkWorker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workerBaseUrl]);

  const rows: UnifiedProviderRow[] = [
    ...apiHealth.providers.map((p: ProviderHealth) => ({
      id: p.id,
      providerName: p.name,
      connectionStatus: p.status,
      tone: (p.status === 'CONNECTED'
        ? 'positive'
        : p.status === 'DEGRADED'
        ? 'warning'
        : p.status === 'ERROR'
        ? 'negative'
        : 'neutral') as UnifiedProviderRow['tone'],
      lastSuccessfulUpdate: p.lastSuccessfulUpdate,
      lastError: p.lastError,
      dataDelay:
        p.freshnessCapability === 'LIVE'
          ? '0s (Real-Time Live)'
          : `~${Math.round((p.dataDelaySeconds ?? 900) / 60)} min (Delayed)`,
      requestStatus: p.requestStatus || (p.configured ? 'OK' : 'IDLE'),
    })),
    {
      id: 'cloudflare-worker',
      providerName: 'Cloudflare Worker (All-in-One: Yahoo / Upstox / Option Chain / RSS)',
      connectionStatus: !workerBaseUrl
        ? 'UNCONFIGURED'
        : workerHealth?.ok
        ? workerHealth.configured
          ? 'CONNECTED (LIVE)'
          : 'CONNECTED (YAHOO DELAYED)'
        : 'OFFLINE',
      tone: !workerBaseUrl
        ? 'neutral'
        : workerHealth?.ok
        ? 'positive'
        : 'negative',
      lastSuccessfulUpdate: workerHealth?.ok ? workerHealth.timestamp : null,
      lastError: !workerBaseUrl
        ? 'No Worker URL set in Settings.'
        : workerHealth?.error || (workerHealth && !workerHealth.configured ? 'Yahoo Delayed + RSS active; add UPSTOX_ACCESS_TOKEN Secret for LIVE quotes & Option Chain.' : null),
      dataDelay: workerHealth?.configured ? '0s (Upstox Live / 15s cache)' : workerHealth?.ok ? '~15 min (Yahoo Delayed)' : 'N/A',
      requestStatus: workerHealth?.latencyMs !== undefined ? `200 OK (${workerHealth.latencyMs}ms)` : workerBaseUrl ? 'FAILED' : 'IDLE',
    },
  ];

  const columns: DataTableColumn<UnifiedProviderRow>[] = [
    {
      key: 'provider',
      header: 'Provider Name',
      render: (r) => <strong>{r.providerName}</strong>,
    },
    {
      key: 'status',
      header: 'Connection Status',
      render: (r) => <StatusBadge label={r.connectionStatus} tone={r.tone} />,
    },
    {
      key: 'updated',
      header: 'Last Successful Update',
      render: (r) => <span className="mono" style={{ fontSize: 11.5 }}>{formatIstTimestamp(r.lastSuccessfulUpdate)}</span>,
    },
    {
      key: 'delay',
      header: 'Data Delay',
      render: (r) => <span className="mono" style={{ fontSize: 11.5 }}>{r.dataDelay}</span>,
    },
    {
      key: 'req',
      header: 'Request Status',
      render: (r) => <span className="mono" style={{ fontSize: 11.5 }}>{r.requestStatus}</span>,
    },
    {
      key: 'err',
      header: 'Last Error',
      render: (r) => (
        <span style={{ fontSize: 11.5, color: r.lastError ? 'var(--market-down)' : 'var(--text-muted)' }}>
          {r.lastError || 'None'}
        </span>
      ),
    },
  ];

  return (
    <Card
      title="API Health & Data Reliability Monitor"
      subtitle="Tracks every provider's connection state, IST update time, data delay, request status, and errors. Failed live feeds are NEVER silently replaced with dummy data."
      headerRight={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <StatusBadge
            label={`Backend: ${apiHealth.status}`}
            tone={apiHealth.status === 'ONLINE' ? 'positive' : apiHealth.status === 'DEGRADED' ? 'warning' : 'negative'}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              onRefresh();
              void checkWorker();
            }}
            disabled={checking}
          >
            <RefreshCw size={13} />
            Check Health
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="signal-kpi-strip">
          <div className="metric-box">
            <span className="metric-label">Backend Latency</span>
            <strong className="metric-value mono">
              {apiHealth.latencyMs !== null ? `${apiHealth.latencyMs} ms` : 'Offline'}
            </strong>
            <span className="metric-sub mono">{apiHealth.apiBaseUrl || 'Unconfigured'}</span>
          </div>

          <div className="metric-box">
            <span className="metric-label">Health Checks (Total / Failed)</span>
            <strong className="metric-value mono">
              {apiHealth.totalChecks ?? 0} / {apiHealth.failedChecks ?? 0}
            </strong>
            <span className="metric-sub mono">Last: {formatIstTimestamp(apiHealth.lastCheckedAt)}</span>
          </div>

          <div className="metric-box">
            <span className="metric-label">Server Cache (Hits / Misses)</span>
            <strong className="metric-value mono">
              {apiHealth.cacheStats
                ? `${apiHealth.cacheStats.hits} / ${apiHealth.cacheStats.misses}`
                : 'N/A'}
            </strong>
            <span className="metric-sub mono">
              {apiHealth.cacheStats ? `${apiHealth.cacheStats.keys} keys · TTL ${apiHealth.cacheStats.ttlSeconds}s` : 'Backend offline'}
            </span>
          </div>

          <div className="metric-box">
            <span className="metric-label">Strict Honesty Policy</span>
            <strong className="metric-value" style={{ fontSize: 13 }}>Zero Silent Fallback</strong>
            <span className="metric-sub">DEMO data requires explicit opt-in</span>
          </div>
        </div>

        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />

        {apiHealth.lastError ? (
          <div className="audit-row failed" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <ShieldAlert size={15} className="text-down" style={{ flexShrink: 0 }} />
            <span>
              <strong>Backend Health Notice:</strong> {apiHealth.lastError}
            </span>
          </div>
        ) : null}
      </div>
    </Card>
  );
};
