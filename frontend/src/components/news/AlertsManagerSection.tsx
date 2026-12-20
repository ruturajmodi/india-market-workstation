import React, { useState } from 'react';
import { Bell, CheckCheck, Play, Plus, Trash2 } from 'lucide-react';
import { formatIstTimestamp } from '../../config/marketHours';
import { NSE_STOCKS } from '../../config/nseUniverse';
import {
  AlertComparison,
  AlertRule,
  AlertRuleType,
  AlertTriggerLog,
  NotificationChannelId,
  ServerNotifyChannelsStatus,
} from '../../types/newsAlerts';
import { ALERT_TYPE_LABELS } from '../../utils/alertEngine';
import { Card } from '../common/Card';
import { DataTable, DataTableColumn } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';

interface AlertsManagerSectionProps {
  rules: AlertRule[];
  history: AlertTriggerLog[];
  serverChannels: ServerNotifyChannelsStatus | null;
  evaluating: boolean;
  evalNotice: string | null;
  onAddRule: (rule: Omit<AlertRule, 'id' | 'triggerCount' | 'lastTriggeredAt' | 'createdAt'>) => Promise<unknown>;
  onToggleRule: (id: string) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
  onEvaluateNow: () => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onClearHistory: () => Promise<void>;
}

const ALL_ALERT_TYPES = Object.keys(ALERT_TYPE_LABELS) as AlertRuleType[];

export const AlertsManagerSection: React.FC<AlertsManagerSectionProps> = ({
  rules,
  history,
  serverChannels,
  evaluating,
  evalNotice,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onEvaluateNow,
  onMarkAllRead,
  onClearHistory,
}) => {
  const [alertType, setAlertType] = useState<AlertRuleType>('PRICE');
  const [symbol, setSymbol] = useState('RELIANCE');
  const [comparison, setComparison] = useState<AlertComparison>('ABOVE');
  const [thresholdStr, setThresholdStr] = useState('1300');
  const [cooldownStr, setCooldownStr] = useState('15');
  const [createNotice, setCreateNotice] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [channels, setChannels] = useState<NotificationChannelId[]>(['in_app', 'browser']);

  const toggleChannel = (ch: NotificationChannelId) => {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch]
    );
  };

  const handleTypeChange = (nextType: AlertRuleType) => {
    setAlertType(nextType);
    if (nextType === 'STRATEGY_SIGNAL') {
      setSymbol('*');
      setThresholdStr('75');
      setComparison('ABOVE');
    } else if (nextType === 'POSITION_SL_TP') {
      setSymbol('*');
      setThresholdStr('0');
      setComparison('ANY');
    } else if (nextType === 'PERCENT_MOVE') {
      setThresholdStr('2');
      setComparison('ANY');
    } else if (nextType === 'VOLUME') {
      setThresholdStr('1.5');
      setComparison('ABOVE');
    } else if (nextType === 'VWAP_BREAKOUT' || nextType === 'ORB' || nextType === 'EMA_CROSSOVER') {
      setThresholdStr('0');
      setComparison('ANY');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const thr = Number(thresholdStr) || 0;
    const cleanSym = symbol.trim().toUpperCase() || '*';
    const autoName =
      ruleName.trim() || `${cleanSym} · ${ALERT_TYPE_LABELS[alertType]}${thr > 0 ? ` (${thr})` : ''}`;

    await onAddRule({
      name: autoName,
      type: alertType,
      symbol: cleanSym,
      comparison,
      threshold: thr,
      channels,
      enabled: true,
      cooldownMinutes: Math.max(0, Number(cooldownStr) || 15),
    });
    setRuleName('');
    setCreateNotice(`Created alert rule "${autoName}".`);
  };

  const ruleCols: DataTableColumn<AlertRule>[] = [
    {
      key: 'name',
      header: 'Alert Rule',
      render: (r) => (
        <div>
          <strong>{r.name}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {ALERT_TYPE_LABELS[r.type]} · Cooldown {r.cooldownMinutes}m
          </div>
        </div>
      ),
    },
    {
      key: 'symbol',
      header: 'Symbol',
      render: (r) => <span className="mono">{r.symbol === '*' ? 'ALL (*)' : r.symbol}</span>,
    },
    {
      key: 'cond',
      header: 'Condition',
      render: (r) => (
        <span className="mono" style={{ fontSize: 12 }}>
          {r.comparison} {r.threshold > 0 ? r.threshold : ''}
        </span>
      ),
    },
    {
      key: 'channels',
      header: 'Channels',
      render: (r) => (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {r.channels.map((ch) => (
            <span key={ch} className="mini-tag mono">
              {ch}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'triggers',
      header: 'Triggered',
      align: 'right',
      render: (r) => (
        <div className="mono" style={{ fontSize: 11.5 }}>
          <strong>{r.triggerCount}x</strong>
          {r.lastTriggeredAt ? (
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              {formatIstTimestamp(r.lastTriggeredAt).split(' ')[1]} IST
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className={`btn btn-sm ${r.enabled ? 'btn-primary' : ''}`}
            onClick={() => void onToggleRule(r.id)}
          >
            {r.enabled ? 'Active' : 'Paused'}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => void onDeleteRule(r.id)}
            aria-label={`Delete alert ${r.name}`}
          >
            <Trash2 size={13} />
          </button>
        </div>
      ),
    },
  ];

  const histCols: DataTableColumn<AlertTriggerLog>[] = [
    {
      key: 'time',
      header: 'Triggered (IST)',
      render: (h) => <span className="mono" style={{ fontSize: 11 }}>{formatIstTimestamp(h.triggeredAt)}</span>,
    },
    {
      key: 'title',
      header: 'Alert Event',
      render: (h) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <strong>{h.title}</strong>
            {!h.read ? <StatusBadge label="NEW" tone="warning" /> : null}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{h.message}</div>
        </div>
      ),
    },
    {
      key: 'channels',
      header: 'Delivery',
      render: (h) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {h.channelsDelivered.map((c) => (
              <StatusBadge key={c} label={c} tone="positive" />
            ))}
          </div>
          {h.channelErrors.length > 0 ? (
            <span className="text-down" style={{ fontSize: 10.5 }}>
              {h.channelErrors[0]}
            </span>
          ) : null}
        </div>
      ),
    },
  ];

  const thresholdLabel =
    alertType === 'PRICE' || alertType === 'SUPPORT_RESISTANCE'
      ? 'Level Price (₹)'
      : alertType === 'PERCENT_MOVE'
      ? 'Threshold (%)'
      : alertType === 'VOLUME'
      ? 'Volume Ratio (x avg)'
      : alertType === 'STRATEGY_SIGNAL'
      ? 'Min Quality Score (0–100)'
      : 'Threshold (0 = Auto)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Create Alert Form */}
      <Card
        title="Create Market / Signal / Position Alert"
        subtitle="Supports all 9 alert types with modular delivery across In-App, Browser Notifications, Telegram Bot, and Webhook."
        headerRight={
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              if (rules.filter((r) => r.enabled).length === 0) {
                setCreateNotice('Create or enable at least 1 alert rule below before evaluating.');
                return;
              }
              setCreateNotice(null);
              void onEvaluateNow();
            }}
            disabled={evaluating}
          >
            <Play size={13} />
            {evaluating ? 'Checking...' : 'Evaluate Active Alerts Now'}
          </button>
        }
      >
        {createNotice ? (
          <div className="disclaimer-strip" role="status" style={{ fontSize: 12, marginBottom: 10 }}>
            <span>{createNotice}</span>
          </div>
        ) : null}
        <form noValidate onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="scanner-controls-grid">
            <div className="control-field">
              <label>Alert Type (9 Supported)</label>
              <select
                className="select"
                value={alertType}
                onChange={(e) => handleTypeChange(e.target.value as AlertRuleType)}
              >
                {ALL_ALERT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ALERT_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="control-field">
              <label>Symbol (or * for All)</label>
              <input
                className="input mono"
                list="alert-symbol-list"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                required
              />
              <datalist id="alert-symbol-list">
                <option value="*" />
                <option value="NIFTY 50" />
                <option value="BANK NIFTY" />
                <option value="SENSEX" />
                {NSE_STOCKS.map((s) => (
                  <option key={s.symbol} value={s.symbol} />
                ))}
              </datalist>
            </div>

            <div className="control-field">
              <label>Direction / Condition</label>
              <select
                className="select"
                value={comparison}
                onChange={(e) => setComparison(e.target.value as AlertComparison)}
              >
                <option value="ABOVE">Above / Bullish</option>
                <option value="BELOW">Below / Bearish</option>
                <option value="CROSS_UP">Cross Up / Breakout</option>
                <option value="CROSS_DOWN">Cross Down / Breakdown</option>
                <option value="ANY">Any Direction</option>
              </select>
            </div>

            <div className="control-field">
              <label>{thresholdLabel}</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 82px', gap: 6 }}>
                <input
                  className="input mono"
                  type="number"
                  step="any"
                  value={thresholdStr}
                  onChange={(e) => setThresholdStr(e.target.value)}
                />
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  max={1440}
                  value={cooldownStr}
                  onChange={(e) => setCooldownStr(e.target.value)}
                  title="Cooldown minutes between repeated triggers"
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
              <strong>Channels:</strong>
              {([
                { id: 'in_app', label: 'In-App' },
                { id: 'browser', label: 'Browser Push' },
                {
                  id: 'telegram',
                  label: `Telegram${serverChannels?.telegram.configured ? ' ✓' : ''}`,
                },
                {
                  id: 'webhook',
                  label: `Webhook${serverChannels?.webhook.configured ? ' ✓' : ''}`,
                },
              ] as Array<{ id: NotificationChannelId; label: string }>).map((ch) => (
                <label key={ch.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={channels.includes(ch.id)}
                    onChange={() => toggleChannel(ch.id)}
                  />
                  {ch.label}
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ width: 200, padding: '5px 8px', fontSize: 12 }}
                placeholder="Custom alert label (optional)"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
              />
              <button type="submit" className="btn btn-sm btn-primary">
                <Plus size={13} />
                Add Alert Rule
              </button>
            </div>
          </div>

          {evalNotice ? (
            <div className="commentary-item" style={{ fontSize: 12 }}>
              <Bell size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              {evalNotice}
            </div>
          ) : null}
        </form>
      </Card>

      {/* Active Rules Table */}
      <Card
        title={`Configured Alert Rules (${rules.filter((r) => r.enabled).length} Active / ${rules.length} Total)`}
        subtitle="Stored persistently in IndexedDB (alerts store) across PWA updates."
      >
        <DataTable
          columns={ruleCols}
          rows={rules}
          rowKey={(r) => r.id}
          emptyTitle="No Alert Rules Configured"
          emptyDescription="Create a Price, % Move, Volume, VWAP, ORB, EMA Crossover, S/R, Strategy Signal, or Position SL/TP alert above."
        />
      </Card>

      {/* Trigger History */}
      <Card
        title={`Alert Trigger History (${history.length})`}
        subtitle="Audit log of fired alerts and channel delivery status."
        headerRight={
          history.length > 0 ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => void onMarkAllRead()}>
                <CheckCheck size={13} />
                Mark All Read
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void onClearHistory()}>
                Clear Log
              </button>
            </div>
          ) : null
        }
      >
        <DataTable
          columns={histCols}
          rows={history.slice(0, 40)}
          rowKey={(h) => h.id}
          emptyTitle="No Alerts Triggered Yet"
          emptyDescription='Add an active alert rule above and click "Evaluate Active Alerts Now" to test delivery.'
        />
      </Card>
    </div>
  );
};
