import { serverConfig } from '../config/env';

export interface NotificationChannelStatus {
  telegram: {
    configured: boolean;
    note: string;
  };
  webhook: {
    configured: boolean;
    note: string;
  };
}

export function getNotificationChannelsStatus(): NotificationChannelStatus {
  const tgConfigured = Boolean(
    serverConfig.notifications.telegramBotToken && serverConfig.notifications.telegramChatId
  );
  const whConfigured = Boolean(serverConfig.notifications.customWebhookUrl);

  return {
    telegram: {
      configured: tgConfigured,
      note: tgConfigured
        ? 'Telegram Bot token & chat ID configured server-side.'
        : 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in backend/.env to enable.',
    },
    webhook: {
      configured: whConfigured,
      note: whConfigured
        ? 'Custom webhook URL configured server-side.'
        : 'Set CUSTOM_WEBHOOK_URL in backend/.env to enable.',
    },
  };
}

export async function dispatchServerNotification(payload: {
  channel: 'telegram' | 'webhook';
  title: string;
  message: string;
  symbol?: string;
  severity?: 'info' | 'warning' | 'critical';
}): Promise<{ delivered: boolean; channel: string; detail: string; timestamp: string }> {
  const nowIso = new Date().toISOString();
  const safeTitle = String(payload.title || 'Market Workstation Alert').slice(0, 140);
  const safeBody = String(payload.message || '').slice(0, 900);

  if (payload.channel === 'telegram') {
    const { telegramBotToken, telegramChatId } = serverConfig.notifications;
    if (!telegramBotToken || !telegramChatId) {
      throw new Error('Telegram Bot is not configured in backend/.env (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID).');
    }

    const text = `[IMW Alert] ${safeTitle}\n${safeBody}`;
    const resp = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: telegramChatId,
        text,
        disable_web_page_preview: true,
      }),
    });

    const data = (await resp.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!resp.ok || !data?.ok) {
      throw new Error(data?.description || `Telegram API HTTP ${resp.status}`);
    }

    return {
      delivered: true,
      channel: 'telegram',
      detail: 'Alert delivered to configured Telegram chat.',
      timestamp: nowIso,
    };
  }

  if (payload.channel === 'webhook') {
    const url = serverConfig.notifications.customWebhookUrl;
    if (!url) {
      throw new Error('Custom webhook is not configured in backend/.env (CUSTOM_WEBHOOK_URL).');
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: 'india-market-workstation',
        title: safeTitle,
        message: safeBody,
        symbol: payload.symbol || null,
        severity: payload.severity || 'info',
        timestamp: nowIso,
      }),
    });

    if (!resp.ok) {
      throw new Error(`Webhook endpoint returned HTTP ${resp.status}`);
    }

    return {
      delivered: true,
      channel: 'webhook',
      detail: 'Alert delivered to custom webhook endpoint.',
      timestamp: nowIso,
    };
  }

  throw new Error(`Unsupported notification channel: ${String(payload.channel)}`);
}
