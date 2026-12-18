import { useCallback, useEffect, useMemo, useState } from 'react';
import { marketDataManager } from '../services/marketData';
import { notificationService } from '../services/notificationService';
import { indexedDbService } from '../services/storage';
import { MarketSessionInfo, NormalizedQuote } from '../types/market';
import { AlertRule, AlertTriggerLog, ServerNotifyChannelsStatus } from '../types/newsAlerts';
import { UserPreferences } from '../types/preferences';
import { evaluateAlertRules } from '../utils/alertEngine';
import { buildDemoBatchQuotes, buildDemoScannerDataset } from '../utils/demoMarketData';
import { evaluateStockScan } from '../utils/scannerEngine';
import { evaluateSignalEngine } from '../utils/signalEngine';

interface UseAlertsManagerParams {
  preferences: UserPreferences;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
}

export function useAlertsManager({
  preferences,
  sessionInfo,
  isOnline,
}: UseAlertsManagerParams) {
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [history, setHistory] = useState<AlertTriggerLog[]>([]);
  const [serverChannels, setServerChannels] = useState<ServerNotifyChannelsStatus | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalNotice, setEvalNotice] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    try {
      await indexedDbService.initialize();
      const [r, h] = await Promise.all([
        indexedDbService.getAlertRules(),
        indexedDbService.getAlertHistory(),
      ]);
      setRules(r);
      setHistory(h);
    } catch {
      setRules([]);
      setHistory([]);
    }
  }, []);

  const refreshChannelStatus = useCallback(async () => {
    const status = await notificationService.checkServerChannels(
      preferences.apiBaseUrlOverride,
      preferences.workerBaseUrl
    );
    setServerChannels(status);
  }, [preferences.apiBaseUrlOverride, preferences.workerBaseUrl]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  useEffect(() => {
    void refreshChannelStatus();
  }, [refreshChannelStatus]);

  const addRule = useCallback(
    async (rule: Omit<AlertRule, 'id' | 'triggerCount' | 'lastTriggeredAt' | 'createdAt'>) => {
      const created: AlertRule = {
        ...rule,
        id: `alrt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        triggerCount: 0,
        lastTriggeredAt: null,
        createdAt: new Date().toISOString(),
      };
      await indexedDbService.saveAlertRule(created);
      await loadAlerts();
      return created;
    },
    [loadAlerts]
  );

  const toggleRule = useCallback(
    async (id: string) => {
      const target = rules.find((r) => r.id === id);
      if (!target) return;
      await indexedDbService.saveAlertRule({ ...target, enabled: !target.enabled });
      await loadAlerts();
    },
    [rules, loadAlerts]
  );

  const deleteRule = useCallback(
    async (id: string) => {
      await indexedDbService.deleteAlertRule(id);
      await loadAlerts();
    },
    [loadAlerts]
  );

  const markAllRead = useCallback(async () => {
    await indexedDbService.markAllAlertHistoryRead();
    await loadAlerts();
  }, [loadAlerts]);

  const clearHistory = useCallback(async () => {
    await indexedDbService.clearAlertHistory();
    await loadAlerts();
  }, [loadAlerts]);

  const evaluateAllNow = useCallback(async () => {
    const activeRules = rules.filter((r) => r.enabled);
    if (activeRules.length === 0) {
      setEvalNotice('No active alert rules to evaluate. Create and enable a rule first.');
      return;
    }

    if (
      preferences.notificationPrefs.muteOutsideMarketHours &&
      !preferences.demoModeEnabled &&
      !sessionInfo.isTradingOpen
    ) {
      setEvalNotice(`Alerts muted outside NSE/BSE trading hours (${sessionInfo.label}).`);
      return;
    }

    setEvaluating(true);
    setEvalNotice(null);
    try {
      const symbols = Array.from(
        new Set(activeRules.map((r) => r.symbol.toUpperCase()).filter((s) => s !== '*'))
      );

      let quotes: Record<string, NormalizedQuote | null> = {};
      const dataset = preferences.demoModeEnabled
        ? buildDemoScannerDataset(preferences.defaultTimeframe)
        : isOnline
        ? await marketDataManager.getScannerDataset(preferences.defaultTimeframe).catch(() => null)
        : null;

      if (preferences.demoModeEnabled) {
        quotes = buildDemoBatchQuotes(symbols.length > 0 ? symbols : ['NIFTY 50', 'RELIANCE']);
      } else if (isOnline && symbols.length > 0) {
        quotes = await marketDataManager.getBatchQuotes(symbols, true).catch(() => ({}));
      }

      const scannerRows =
        dataset && dataset.available
          ? dataset.items.map((item) => evaluateStockScan(item, dataset.benchmarkChangePercent))
          : [];

      const signals =
        dataset && dataset.available
          ? evaluateSignalEngine({
              items: dataset.items,
              timeframe: preferences.defaultTimeframe,
              benchmarkChangePercent: dataset.benchmarkChangePercent,
              sessionInfo,
              config: preferences.signalEngineConfig,
              isDemoMode: preferences.demoModeEnabled,
            })
          : [];

      const positions = await indexedDbService.getPaperPositions().catch(() => []);

      const matches = evaluateAlertRules(activeRules, {
        quotes,
        scannerRows,
        signals,
        positions,
      });

      if (matches.length === 0) {
        setEvalNotice(`Checked ${activeRules.length} active rule(s): 0 triggers met right now.`);
        return;
      }

      const nowIso = new Date().toISOString();
      const updatedRules: AlertRule[] = [];
      const newLogs: AlertTriggerLog[] = [];

      for (const m of matches) {
        const dispatchRes = await notificationService.dispatch({
          channels: m.rule.channels,
          prefs: preferences.notificationPrefs,
          title: m.title,
          message: m.message,
          symbol: m.symbol,
          severity: m.severity,
          apiBaseUrl: preferences.apiBaseUrlOverride,
          workerBaseUrl: preferences.workerBaseUrl,
        });

        updatedRules.push({
          ...m.rule,
          triggerCount: m.rule.triggerCount + 1,
          lastTriggeredAt: nowIso,
        });

        newLogs.push({
          id: `alog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ruleId: m.rule.id,
          ruleName: m.rule.name,
          type: m.rule.type,
          symbol: m.symbol,
          title: m.title,
          message: m.message,
          severity: m.severity,
          channelsDelivered: dispatchRes.delivered,
          channelErrors: dispatchRes.errors,
          triggeredAt: nowIso,
          read: false,
        });
      }

      await Promise.all([
        indexedDbService.saveAlertRulesBulk(updatedRules),
        indexedDbService.saveAlertHistoryBulk(newLogs),
      ]);

      await loadAlerts();
      setEvalNotice(`Triggered ${matches.length} alert(s) and dispatched to enabled channels.`);
    } finally {
      setEvaluating(false);
    }
  }, [rules, preferences, sessionInfo, isOnline, loadAlerts]);

  const unreadCount = useMemo(() => history.filter((h) => !h.read).length, [history]);

  return {
    rules,
    history,
    unreadCount,
    serverChannels,
    evaluating,
    evalNotice,
    addRule,
    toggleRule,
    deleteRule,
    markAllRead,
    clearHistory,
    evaluateAllNow,
    refreshChannelStatus,
  };
}
