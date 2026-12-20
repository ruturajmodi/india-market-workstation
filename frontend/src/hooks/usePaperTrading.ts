import { useCallback, useEffect, useMemo, useState } from 'react';
import { liveBrokerClient } from '../services/broker/liveBrokerClient';
import { marketDataManager } from '../services/marketData';
import { indexedDbService } from '../services/storage';
import { MarketSessionInfo, NormalizedQuote, Timeframe } from '../types/market';
import { UserPreferences } from '../types/preferences';
import {
  BrokerConnectionStatus,
  ExitReason,
  PaperOrder,
  PaperOrderRequest,
  PaperPosition,
  RiskGuardState,
  TradeJournalEntry,
} from '../types/trading';
import { buildDemoBatchQuotes, buildDemoScannerDataset } from '../utils/demoMarketData';
import {
  computeTodayStats,
  executePositionExit,
  getIstDateKey,
  placeSimulatedPaperOrder,
  reconcilePaperBookWithPrices,
  selectAutoPaperOrdersFromSignals,
  validatePaperOrderRisk,
} from '../utils/paperTradingEngine';
import { evaluateSignalEngine } from '../utils/signalEngine';

interface UsePaperTradingParams {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  sessionInfo: MarketSessionInfo;
  isOnline: boolean;
}

export interface AutoRunAuditEntry {
  symbol: string;
  strategy: string;
  action: 'QUEUED' | 'SKIPPED';
  reason: string;
}

export function usePaperTrading({
  preferences,
  onUpdatePreferences,
  sessionInfo,
  isOnline,
}: UsePaperTradingParams) {
  const [positions, setPositions] = useState<PaperPosition[]>([]);
  const [orders, setOrders] = useState<PaperOrder[]>([]);
  const [journal, setJournal] = useState<TradeJournalEntry[]>([]);
  const [quotes, setQuotes] = useState<Record<string, NormalizedQuote | null>>({});
  const [loading, setLoading] = useState(false);
  const [syncingPrices, setSyncingPrices] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [autoAuditLog, setAutoAuditLog] = useState<AutoRunAuditEntry[]>([]);
  const [brokerStatus, setBrokerStatus] = useState<BrokerConnectionStatus | null>(null);
  const [brokerChecking, setBrokerChecking] = useState(false);

  const loadBook = useCallback(async () => {
    setLoading(true);
    try {
      await indexedDbService.initialize();
      const [pos, ord, jrn] = await Promise.all([
        indexedDbService.getPaperPositions(),
        indexedDbService.getPaperOrders(),
        indexedDbService.getTradeJournal(),
      ]);
      setPositions(pos);
      setOrders(ord);
      setJournal(jrn);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBook();
  }, [loadBook]);

  // Auto-reset expired daily lock when a new IST trading day begins
  useEffect(() => {
    const todayIst = getIstDateKey();
    if (
      preferences.riskGuardState.dailyLocked &&
      preferences.riskGuardState.lockedDateIst &&
      preferences.riskGuardState.lockedDateIst !== todayIst
    ) {
      onUpdatePreferences({
        riskGuardState: {
          ...preferences.riskGuardState,
          dailyLocked: false,
          lockReason: null,
          lockedDateIst: null,
          manualOverrideActive: false,
          manualOverrideReason: null,
        },
      });
    }
  }, [preferences.riskGuardState, onUpdatePreferences]);

  const checkBrokerStatus = useCallback(async () => {
    if (!isOnline) {
      setBrokerStatus(null);
      return;
    }
    setBrokerChecking(true);
    try {
      const status = await liveBrokerClient.getStatus();
      setBrokerStatus(status);
      // Enforce safety invariant: disable live authorization if backend reports not authorized
      if (preferences.liveBrokerAuthorized !== status.authorizedForLiveOrders) {
        onUpdatePreferences({
          liveBrokerAuthorized: status.authorizedForLiveOrders,
          tradingMode: status.authorizedForLiveOrders ? preferences.tradingMode : 'PAPER',
        });
      }
    } catch {
      setBrokerStatus(null);
      if (preferences.liveBrokerAuthorized) {
        onUpdatePreferences({ liveBrokerAuthorized: false, tradingMode: 'PAPER' });
      }
    } finally {
      setBrokerChecking(false);
    }
  }, [isOnline, preferences.liveBrokerAuthorized, preferences.tradingMode, onUpdatePreferences]);

  useEffect(() => {
    void checkBrokerStatus();
  }, [checkBrokerStatus, preferences.apiBaseUrlOverride, preferences.workerBaseUrl]);

  const refreshMarketPricesAndReconcile = useCallback(
    async (explicitSymbols: string[] = [], simulateTickJitter = false) => {
      const trackedSymbols = Array.from(
        new Set([
          ...explicitSymbols,
          ...positions
            .filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT')
            .map((p) => p.symbol),
          ...orders.filter((o) => o.status === 'PENDING').map((o) => o.symbol),
        ])
      );

      if (trackedSymbols.length === 0) {
        setStatusMessage('No open paper positions or pending orders to sync. Place a Paper Order first.');
        return;
      }

      setSyncingPrices(true);
      try {
        let fetched: Record<string, NormalizedQuote | null> = {};
        if (preferences.demoModeEnabled) {
          const demo = buildDemoBatchQuotes(trackedSymbols);
          if (simulateTickJitter) {
            // Optional explicit user-triggered price tick simulation in DEMO mode to test MTM / SL / TP triggers
            for (const sym of trackedSymbols) {
              const q = demo[sym];
              if (q) {
                const factor = 1 + (Math.random() - 0.48) * 0.012;
                const nextPrice = Number((q.lastPrice * factor).toFixed(2));
                demo[sym] = {
                  ...q,
                  lastPrice: nextPrice,
                  change: Number((nextPrice - q.previousClose).toFixed(2)),
                  changePercent: Number((((nextPrice - q.previousClose) / Math.max(q.previousClose, 1)) * 100).toFixed(2)),
                  timestamp: new Date().toISOString(),
                };
              }
            }
          }
          fetched = demo;
        } else if (isOnline) {
          fetched = await marketDataManager.getBatchQuotes(trackedSymbols, true).catch(() => ({}));
        }

        setQuotes((prev) => ({ ...prev, ...fetched }));

        const priceMap: Record<string, number> = {};
        for (const [sym, q] of Object.entries(fetched)) {
          if (q && Number.isFinite(q.lastPrice) && q.lastPrice > 0) {
            priceMap[sym] = q.lastPrice;
          }
        }

        if (Object.keys(priceMap).length === 0) {
          setStatusMessage('No live/delayed quotes returned for open positions. Check Worker/Backend or toggle DEMO Mode.');
          return;
        }

        const reconciled = reconcilePaperBookWithPrices(
          positions,
          orders,
          priceMap,
          preferences.riskLimits.slippageBps
        );

        if (reconciled.changed) {
          await Promise.all([
            indexedDbService.savePaperPositionsBulk(reconciled.nextPositions),
            indexedDbService.savePaperOrdersBulk(reconciled.nextOrders),
            reconciled.newJournalEntries.length > 0
              ? indexedDbService.saveTradeJournalBulk(reconciled.newJournalEntries)
              : Promise.resolve(),
          ]);
          setPositions(reconciled.nextPositions);
          setOrders(reconciled.nextOrders);
          if (reconciled.newJournalEntries.length > 0) {
            setJournal((prev) => [...reconciled.newJournalEntries, ...prev]);
            setStatusMessage(
              `Reconciled prices: ${reconciled.newJournalEntries.length} automatic SL/Target exit(s) recorded in Trade Journal.`
            );
          } else {
            setStatusMessage(
              `Synced live LTP across ${Object.keys(priceMap).length} tracked symbol(s).`
            );
          }
        } else {
          setStatusMessage(
            `Synced LTP for ${Object.keys(priceMap).length} symbol(s) — no SL/Target triggers hit yet.`
          );
        }
      } finally {
        setSyncingPrices(false);
      }
    },
    [positions, orders, preferences.demoModeEnabled, preferences.riskLimits.slippageBps, isOnline]
  );

  // Place a manual or auto-paper order through strict risk validation
  const submitPaperOrder = useCallback(
    async (req: PaperOrderRequest): Promise<{ ok: boolean; reasons: string[]; order?: PaperOrder }> => {
      const validation = validatePaperOrderRisk(
        req,
        positions,
        orders,
        journal,
        preferences.riskLimits,
        preferences.riskGuardState
      );

      if (validation.shouldAutoLock && !preferences.riskGuardState.dailyLocked) {
        onUpdatePreferences({
          riskGuardState: {
            ...preferences.riskGuardState,
            dailyLocked: true,
            lockReason: validation.autoLockReason,
            lockedDateIst: getIstDateKey(),
          },
        });
      }

      if (!validation.allowed) {
        const rejectedOrder: PaperOrder = {
          id: `pord-rej-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          clientOrderId: `REJ-${req.symbol.slice(0, 6)}-${Date.now().toString(36).toUpperCase()}`,
          symbol: req.symbol.toUpperCase().trim(),
          side: req.side,
          orderType: req.orderType,
          product: req.product,
          quantity: req.quantity,
          requestedPrice: req.limitPrice ?? req.triggerPrice ?? req.marketPrice,
          limitPrice: req.limitPrice,
          triggerPrice: req.triggerPrice,
          slippageApplied: 0,
          stopLoss: req.stopLoss,
          target1: req.target1,
          target2: req.target2,
          target3: req.target3,
          trailingSlEnabled: req.trailingSlEnabled,
          strategyName: req.strategyName,
          strategyId: req.strategyId,
          signalId: req.signalId,
          timeframe: req.timeframe,
          source: req.source,
          status: 'REJECTED',
          rejectionReason: validation.reasons.join(' | '),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await indexedDbService.savePaperOrder(rejectedOrder);
        setOrders((prev) => [rejectedOrder, ...prev]);
        setStatusMessage(`Order rejected by risk guard: ${validation.reasons[0]}`);
        return { ok: false, reasons: validation.reasons, order: rejectedOrder };
      }

      const { order, position } = placeSimulatedPaperOrder(req, preferences.riskLimits.slippageBps);
      await indexedDbService.savePaperOrder(order);
      setOrders((prev) => [order, ...prev]);

      if (position) {
        await indexedDbService.savePaperPosition(position);
        setPositions((prev) => [position, ...prev]);
        setStatusMessage(
          `Paper ${order.side} FILLED: ${order.quantity} ${order.symbol} @ ₹${order.filledPrice?.toFixed(2)} (slippage ₹${order.slippageApplied.toFixed(2)}).`
        );
      } else {
        setStatusMessage(
          `Paper ${order.orderType} ${order.side} queued as PENDING for ${order.quantity} ${order.symbol} @ ₹${order.requestedPrice.toFixed(2)}.`
        );
      }

      return { ok: true, reasons: [], order };
    },
    [positions, orders, journal, preferences.riskLimits, preferences.riskGuardState, onUpdatePreferences]
  );

  const cancelPendingOrder = useCallback(async (orderId: string) => {
    const target = orders.find((o) => o.id === orderId && o.status === 'PENDING');
    if (!target) return;
    const cancelled: PaperOrder = {
      ...target,
      status: 'CANCELLED',
      updatedAt: new Date().toISOString(),
    };
    await indexedDbService.savePaperOrder(cancelled);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? cancelled : o)));
    setStatusMessage(`Cancelled pending order for ${target.symbol}.`);
  }, [orders]);

  const modifyPosition = useCallback(
    async (
      positionId: string,
      patch: { stopLoss: number; target1: number; target2: number; target3: number; trailingSlEnabled: boolean }
    ) => {
      const target = positions.find((p) => p.id === positionId);
      if (!target) return;
      const updated: PaperPosition = {
        ...target,
        stopLoss: patch.stopLoss,
        target1: patch.target1,
        target2: patch.target2,
        target3: patch.target3,
        trailingSlEnabled: patch.trailingSlEnabled,
        updatedAt: new Date().toISOString(),
      };
      await indexedDbService.savePaperPosition(updated);
      setPositions((prev) => prev.map((p) => (p.id === positionId ? updated : p)));
      setStatusMessage(`Updated SL/Targets for ${target.symbol}.`);
    },
    [positions]
  );

  const exitPosition = useCallback(
    async (
      positionId: string,
      exitQuantity: number,
      exitPrice: number,
      reason: ExitReason,
      notes?: string
    ) => {
      const target = positions.find((p) => p.id === positionId);
      if (!target || target.openQuantity <= 0) return;

      const { updatedPosition, journalEntry } = executePositionExit(
        target,
        exitQuantity,
        exitPrice,
        reason,
        preferences.riskLimits.slippageBps,
        notes
      );

      await Promise.all([
        indexedDbService.savePaperPosition(updatedPosition),
        indexedDbService.saveTradeJournalEntry(journalEntry),
      ]);

      setPositions((prev) => prev.map((p) => (p.id === positionId ? updatedPosition : p)));
      setJournal((prev) => [journalEntry, ...prev]);

      setStatusMessage(
        `${reason === 'PARTIAL_EXIT' ? 'Partial exit' : 'Closed'} ${journalEntry.quantity} ${
          target.symbol
        } @ ₹${journalEntry.exitPrice.toFixed(2)} · Net P&L: ${
          journalEntry.netPnl >= 0 ? '+' : ''
        }₹${journalEntry.netPnl.toLocaleString('en-IN')}.`
      );
    },
    [positions, preferences.riskLimits.slippageBps]
  );

  const updateJournalNotes = useCallback(
    async (entryId: string, notes: string, screenshotUrl?: string) => {
      const target = journal.find((j) => j.id === entryId);
      if (!target) return;
      const updated: TradeJournalEntry = {
        ...target,
        notes,
        chartReference: {
          ...target.chartReference,
          screenshotUrl: screenshotUrl?.trim() || undefined,
        },
      };
      await indexedDbService.saveTradeJournalEntry(updated);
      setJournal((prev) => prev.map((j) => (j.id === entryId ? updated : j)));
    },
    [journal]
  );

  // Emergency Kill Switch: cancels all pending paper orders, squares off all open paper positions, engages lock
  const triggerEmergencyKillSwitch = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const openPositions = positions.filter((p) => p.status === 'OPEN' || p.status === 'PARTIAL_EXIT');
    const pendingOrders = orders.filter((o) => o.status === 'PENDING');

    const updatedOrders = orders.map((o) =>
      o.status === 'PENDING' ? { ...o, status: 'CANCELLED' as const, updatedAt: nowIso } : o
    );

    const newJournals: TradeJournalEntry[] = [];
    const updatedPositions = positions.map((pos) => {
      if (pos.status !== 'OPEN' && pos.status !== 'PARTIAL_EXIT') return pos;
      const ltp = quotes[pos.symbol]?.lastPrice ?? pos.lastPrice;
      const res = executePositionExit(
        pos,
        pos.openQuantity,
        ltp,
        'KILL_SWITCH',
        preferences.riskLimits.slippageBps,
        'Squared off immediately by Emergency Kill Switch.'
      );
      newJournals.push(res.journalEntry);
      return res.updatedPosition;
    });

    await Promise.all([
      indexedDbService.savePaperOrdersBulk(updatedOrders),
      indexedDbService.savePaperPositionsBulk(updatedPositions),
      newJournals.length > 0 ? indexedDbService.saveTradeJournalBulk(newJournals) : Promise.resolve(),
    ]);

    setOrders(updatedOrders);
    setPositions(updatedPositions);
    if (newJournals.length > 0) {
      setJournal((prev) => [...newJournals, ...prev]);
    }

    const nextGuard: RiskGuardState = {
      dailyLocked: true,
      lockReason: 'Emergency Kill Switch Activated',
      lockedDateIst: getIstDateKey(),
      manualOverrideActive: false,
      manualOverrideReason: null,
      killSwitchActive: true,
      killSwitchTriggeredAt: nowIso,
    };
    onUpdatePreferences({ riskGuardState: nextGuard, tradingMode: 'PAPER' });

    // If live broker is connected, also invoke backend emergency-cancel safety endpoint
    if (brokerStatus?.connected) {
      await liveBrokerClient.emergencyCancelAll().catch(() => null);
    }

    setStatusMessage(
      `EMERGENCY KILL SWITCH EXECUTED: Squared off ${openPositions.length} open position(s), cancelled ${pendingOrders.length} pending order(s), and locked trading.`
    );
  }, [positions, orders, quotes, preferences.riskLimits.slippageBps, onUpdatePreferences, brokerStatus]);

  // Automated Paper Trading Runner (only executes for explicitly enabled strategies passing ALL gates)
  const runAutomatedPaperCycle = useCallback(async () => {
    const enabledRules = preferences.autoPaperRules.filter((r) => r.enabled);
    if (enabledRules.length === 0) {
      setStatusMessage('No strategies are enabled for Automated Paper Trading. Enable at least one strategy first.');
      setAutoAuditLog([]);
      return;
    }

    setSyncingPrices(true);
    try {
      const targetTf: Timeframe = enabledRules[0].timeframe || preferences.defaultTimeframe;
      const dataset = preferences.demoModeEnabled
        ? buildDemoScannerDataset(targetTf)
        : isOnline
        ? await marketDataManager.getScannerDataset(targetTf, undefined, true)
        : null;

      if (!dataset || !dataset.available) {
        setStatusMessage('Auto-Paper cycle skipped: market data unavailable (enable DEMO or connect backend provider).');
        return;
      }

      const signals = evaluateSignalEngine({
        items: dataset.items,
        timeframe: targetTf,
        benchmarkChangePercent: dataset.benchmarkChangePercent,
        sessionInfo,
        config: preferences.signalEngineConfig,
        isDemoMode: preferences.demoModeEnabled,
      });

      const { approvedRequests, auditLog } = selectAutoPaperOrdersFromSignals(
        signals,
        preferences.autoPaperRules,
        positions,
        orders,
        journal,
        preferences.riskLimits,
        preferences.riskGuardState
      );

      setAutoAuditLog(auditLog);

      if (approvedRequests.length === 0) {
        setStatusMessage(
          `Auto-Paper cycle checked ${signals.length} candidate signal(s): 0 orders placed (see audit log below).`
        );
        return;
      }

      const placedOrders: PaperOrder[] = [];
      const placedPositions: PaperPosition[] = [];

      for (const req of approvedRequests) {
        const { order, position } = placeSimulatedPaperOrder(req, preferences.riskLimits.slippageBps);
        placedOrders.push(order);
        if (position) placedPositions.push(position);
      }

      await Promise.all([
        indexedDbService.savePaperOrdersBulk(placedOrders),
        indexedDbService.savePaperPositionsBulk(placedPositions),
      ]);

      setOrders((prev) => [...placedOrders, ...prev]);
      setPositions((prev) => [...placedPositions, ...prev]);
      setStatusMessage(
        `Auto-Paper executed ${placedOrders.length} paper order(s) after passing all strategy and risk gates.`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Automated paper trading cycle failed.');
    } finally {
      setSyncingPrices(false);
    }
  }, [
    preferences.autoPaperRules,
    preferences.defaultTimeframe,
    preferences.demoModeEnabled,
    preferences.signalEngineConfig,
    preferences.riskLimits,
    preferences.riskGuardState,
    isOnline,
    sessionInfo,
    positions,
    orders,
    journal,
  ]);

  const resetPaperAccount = useCallback(async () => {
    await indexedDbService.resetPaperAccountData();
    setPositions([]);
    setOrders([]);
    setJournal([]);
    setAutoAuditLog([]);
    onUpdatePreferences({
      riskGuardState: {
        dailyLocked: false,
        lockReason: null,
        lockedDateIst: null,
        manualOverrideActive: false,
        manualOverrideReason: null,
        killSwitchActive: false,
        killSwitchTriggeredAt: null,
      },
    });
    setStatusMessage('Paper trading account reset cleanly to starting capital.');
  }, [onUpdatePreferences]);

  const stats = useMemo(
    () => computeTodayStats(positions, journal, orders),
    [positions, journal, orders]
  );

  const paperEquity = Number((preferences.riskLimits.paperStartingCapital + stats.allRealizedNet).toFixed(2));
  const availableCapital = Number((paperEquity - stats.deployedCapital).toFixed(2));

  return {
    positions,
    orders,
    journal,
    quotes,
    stats,
    paperEquity,
    availableCapital,
    loading,
    syncingPrices,
    statusMessage,
    clearStatusMessage: () => setStatusMessage(null),
    autoAuditLog,
    brokerStatus,
    brokerChecking,
    checkBrokerStatus,
    refreshMarketPricesAndReconcile,
    submitPaperOrder,
    cancelPendingOrder,
    modifyPosition,
    exitPosition,
    updateJournalNotes,
    triggerEmergencyKillSwitch,
    runAutomatedPaperCycle,
    resetPaperAccount,
  };
}
