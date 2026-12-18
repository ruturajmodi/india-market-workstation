import React, { useEffect, useState } from 'react';
import { Bell, RefreshCw, Send } from 'lucide-react';
import { notificationService } from '../../services/notificationService';
import {
  NotificationPreferences,
  ServerNotifyChannelsStatus,
} from '../../types/newsAlerts';
import { Card } from '../common/Card';
import { StatusBadge } from '../common/StatusBadge';

interface NotificationSettingsPanelProps {
  prefs: NotificationPreferences;
  apiBaseUrl: string;
  workerBaseUrl: string;
  onChangePrefs: (next: NotificationPreferences) => void;
}

export const NotificationSettingsPanel: React.FC<NotificationSettingsPanelProps> = ({
  prefs,
  apiBaseUrl,
  workerBaseUrl,
  onChangePrefs,
}) => {
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    notificationService.getBrowserPermission()
  );
  const [serverStatus, setServerStatus] = useState<ServerNotifyChannelsStatus | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const checkChannels = async () => {
    const res = await notificationService.checkServerChannels(apiBaseUrl, workerBaseUrl);
    setServerStatus(res);
  };

  useEffect(() => {
    void checkChannels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl, workerBaseUrl]);

  const handleRequestBrowserPerm = async () => {
    const p = await notificationService.requestBrowserPermission();
    setBrowserPerm(p);
    if (p === 'granted') {
      onChangePrefs({ ...prefs, browserEnabled: true });
    }
  };

  const handleSendTest = async (channel: 'in_app' | 'browser' | 'telegram' | 'webhook') => {
    setBusy(true);
    setTestNotice(null);
    try {
      const res = await notificationService.dispatch({
        channels: [channel],
        prefs: { ...prefs, inAppEnabled: true, browserEnabled: true, telegramEnabled: true, webhookEnabled: true },
        title: `Test Alert (${channel.toUpperCase()})`,
        message: 'India Market Workstation notification channel test succeeded.',
        severity: 'info',
        apiBaseUrl,
        workerBaseUrl,
      });
      if (res.delivered.length > 0) {
        setTestNotice(`Delivered test alert via: ${res.delivered.join(', ')}.`);
      } else {
        setTestNotice(`Test failed: ${res.errors.join(' ')}`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Notification Channels & Delivery Preferences"
      subtitle="Telegram bot tokens and webhook URLs are stored strictly server-side (backend/.env or Cloudflare Worker Secrets) — never in browser storage."
      headerRight={
        <button type="button" className="btn btn-sm" onClick={() => void checkChannels()}>
          <RefreshCw size={13} />
          Check Server Channels
        </button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="grid-auto-2">
          {/* In-App */}
          <div className="commentary-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={prefs.inAppEnabled}
                  onChange={(e) => onChangePrefs({ ...prefs, inAppEnabled: e.target.checked })}
                />
                In-App Toasts &amp; Alert Bell
              </label>
              <button type="button" className="btn btn-sm" onClick={() => void handleSendTest('in_app')} disabled={busy}>
                <Send size={12} /> Test
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Displays live alert banners inside the workstation and records trigger history in IndexedDB.
            </div>
          </div>

          {/* Browser Push */}
          <div className="commentary-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={prefs.browserEnabled}
                  onChange={(e) => onChangePrefs({ ...prefs, browserEnabled: e.target.checked })}
                />
                Browser / OS Notifications
              </label>
              <StatusBadge
                label={browserPerm.toUpperCase()}
                tone={browserPerm === 'granted' ? 'positive' : browserPerm === 'denied' ? 'negative' : 'neutral'}
              />
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {browserPerm !== 'granted' && browserPerm !== 'unsupported' ? (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleRequestBrowserPerm()}>
                  <Bell size={12} /> Enable Browser Permission
                </button>
              ) : null}
              <button type="button" className="btn btn-sm" onClick={() => void handleSendTest('browser')} disabled={busy || browserPerm !== 'granted'}>
                <Send size={12} /> Test
              </button>
            </div>
          </div>

          {/* Telegram Bot */}
          <div className="commentary-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={prefs.telegramEnabled}
                  onChange={(e) => onChangePrefs({ ...prefs, telegramEnabled: e.target.checked })}
                />
                Telegram Bot (Server / Worker)
              </label>
              <StatusBadge
                label={serverStatus?.telegram.configured ? 'CONFIGURED' : 'NOT SET'}
                tone={serverStatus?.telegram.configured ? 'positive' : 'neutral'}
              />
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              {serverStatus?.telegram.note || 'Configure TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID server-side.'}
            </div>
            <div style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => void handleSendTest('telegram')} disabled={busy}>
                <Send size={12} /> Send Telegram Test
              </button>
            </div>
          </div>

          {/* Custom Webhook */}
          <div className="commentary-item">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={prefs.webhookEnabled}
                  onChange={(e) => onChangePrefs({ ...prefs, webhookEnabled: e.target.checked })}
                />
                Custom Webhook (Discord / ntfy)
              </label>
              <StatusBadge
                label={serverStatus?.webhook.configured ? 'CONFIGURED' : 'NOT SET'}
                tone={serverStatus?.webhook.configured ? 'positive' : 'neutral'}
              />
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
              {serverStatus?.webhook.note || 'Configure CUSTOM_WEBHOOK_URL in backend/.env.'}
            </div>
            <div style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => void handleSendTest('webhook')} disabled={busy}>
                <Send size={12} /> Send Webhook Test
              </button>
            </div>
          </div>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={prefs.muteOutsideMarketHours}
            onChange={(e) => onChangePrefs({ ...prefs, muteOutsideMarketHours: e.target.checked })}
          />
          Mute automated live alerts outside NSE/BSE equity trading hours (09:15–15:30 IST)
        </label>

        {testNotice ? (
          <div className="disclaimer-strip" style={{ fontSize: 12 }}>
            <span>{testNotice}</span>
          </div>
        ) : null}
      </div>
    </Card>
  );
};
