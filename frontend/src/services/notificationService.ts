import { APP_CONFIG } from '../config/appConfig';
import {
  InAppToastMessage,
  NotificationChannelId,
  NotificationPreferences,
  ServerNotifyChannelsStatus,
} from '../types/newsAlerts';

type ToastListener = (toasts: InAppToastMessage[]) => void;

class NotificationService {
  private toasts: InAppToastMessage[] = [];
  private listeners: Set<ToastListener> = new Set();

  public subscribeToasts(listener: ToastListener): () => void {
    this.listeners.add(listener);
    listener(this.toasts);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitToasts(): void {
    for (const l of this.listeners) l(this.toasts);
  }

  public pushInAppToast(toast: Omit<InAppToastMessage, 'id' | 'timestamp'>): void {
    const item: InAppToastMessage = {
      ...toast,
      id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    this.toasts = [item, ...this.toasts].slice(0, 5);
    this.emitToasts();

    window.setTimeout(() => {
      this.dismissToast(item.id);
    }, 6500);
  }

  public dismissToast(id: string): void {
    this.toasts = this.toasts.filter((t) => t.id !== id);
    this.emitToasts();
  }

  public getBrowserPermission(): NotificationPermission | 'unsupported' {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  }

  public async requestBrowserPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.requestPermission();
  }

  public async checkServerChannels(
    apiBaseUrl: string,
    workerBaseUrl: string
  ): Promise<ServerNotifyChannelsStatus> {
    const cleanApi = (apiBaseUrl || APP_CONFIG.defaultApiBaseUrl).trim().replace(/\/+$/, '');
    const cleanWorker = workerBaseUrl.trim().replace(/\/+$/, '');

    // Check Backend first
    if (cleanApi) {
      try {
        const resp = await fetch(`${cleanApi}/api/notify/status`, {
          headers: { Accept: 'application/json' },
        });
        if (resp.ok) {
          const body = (await resp.json()) as { data?: ServerNotifyChannelsStatus };
          if (body.data) return body.data;
        }
      } catch {
        // Fall through to Worker check
      }
    }

    if (cleanWorker) {
      try {
        const resp = await fetch(`${cleanWorker}/health`, {
          headers: { Accept: 'application/json' },
        });
        if (resp.ok) {
          const body = (await resp.json()) as { telegramConfigured?: boolean };
          return {
            telegram: {
              configured: Boolean(body.telegramConfigured),
              note: body.telegramConfigured
                ? 'Telegram configured via Cloudflare Worker Secrets.'
                : 'Set TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID as Worker Secrets.',
            },
            webhook: {
              configured: false,
              note: 'Webhook delivery requires Node.js backend CUSTOM_WEBHOOK_URL.',
            },
          };
        }
      } catch {
        // Ignore
      }
    }

    return {
      telegram: {
        configured: false,
        note: 'Backend & Worker unreachable. Configure server-side secrets to enable Telegram alerts.',
      },
      webhook: {
        configured: false,
        note: 'Backend unreachable. Set CUSTOM_WEBHOOK_URL in backend/.env.',
      },
    };
  }

  public async dispatch(params: {
    channels: NotificationChannelId[];
    prefs: NotificationPreferences;
    title: string;
    message: string;
    symbol?: string;
    severity?: 'info' | 'warning' | 'critical';
    apiBaseUrl: string;
    workerBaseUrl: string;
  }): Promise<{ delivered: string[]; errors: string[] }> {
    const delivered: string[] = [];
    const errors: string[] = [];
    const severity = params.severity || 'info';

    // 1. In-App Channel
    if (params.channels.includes('in_app') && params.prefs.inAppEnabled) {
      this.pushInAppToast({
        title: params.title,
        message: params.message,
        symbol: params.symbol,
        severity,
      });
      delivered.push('in_app');
    }

    // 2. Browser Notification API
    if (params.channels.includes('browser') && params.prefs.browserEnabled) {
      const perm = this.getBrowserPermission();
      if (perm === 'granted') {
        try {
          new window.Notification(params.title, {
            body: params.message,
            icon: './icons/icon-192.png',
          });
          delivered.push('browser');
        } catch (err) {
          errors.push(`Browser: ${err instanceof Error ? err.message : 'Notification failed'}`);
        }
      } else {
        errors.push(`Browser notification permission is "${perm}".`);
      }
    }

    // 3. Telegram Bot (strictly server/worker-side; zero secrets in frontend)
    if (params.channels.includes('telegram') && params.prefs.telegramEnabled) {
      const cleanApi = (params.apiBaseUrl || APP_CONFIG.defaultApiBaseUrl).trim().replace(/\/+$/, '');
      const cleanWorker = params.workerBaseUrl.trim().replace(/\/+$/, '');
      const endpoint = cleanWorker
        ? `${cleanWorker}/notify/telegram`
        : cleanApi
        ? `${cleanApi}/api/notify/send`
        : '';

      if (!endpoint) {
        errors.push('Telegram: No Backend API or Cloudflare Worker URL configured.');
      } else {
        try {
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              channel: 'telegram',
              title: params.title,
              message: params.message,
              symbol: params.symbol,
              severity,
            }),
          });
          const body = await resp.json().catch(() => null);
          if (!resp.ok) {
            throw new Error(body?.message || `HTTP ${resp.status}`);
          }
          delivered.push('telegram');
        } catch (err) {
          errors.push(`Telegram: ${err instanceof Error ? err.message : 'Delivery failed'}`);
        }
      }
    }

    // 4. Custom Webhook (server-side)
    if (params.channels.includes('webhook') && params.prefs.webhookEnabled) {
      const cleanApi = (params.apiBaseUrl || APP_CONFIG.defaultApiBaseUrl).trim().replace(/\/+$/, '');
      if (!cleanApi) {
        errors.push('Webhook: No Backend API URL configured.');
      } else {
        try {
          const resp = await fetch(`${cleanApi}/api/notify/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              channel: 'webhook',
              title: params.title,
              message: params.message,
              symbol: params.symbol,
              severity,
            }),
          });
          const body = await resp.json().catch(() => null);
          if (!resp.ok) {
            throw new Error(body?.message || `HTTP ${resp.status}`);
          }
          delivered.push('webhook');
        } catch (err) {
          errors.push(`Webhook: ${err instanceof Error ? err.message : 'Delivery failed'}`);
        }
      }
    }

    return { delivered, errors };
  }
}

export const notificationService = new NotificationService();
