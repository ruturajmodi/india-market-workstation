import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { APP_CONFIG, DEFAULT_INDEX_CARDS } from '../../config/appConfig';
import { ChartDrawingLine, FiiDiiDayEntry, IndexCardConfig, SavedCustomScan } from '../../types/market';
import { StorageBackupPayload, WatchlistRecord } from '../../types/preferences';
import {
  AutoDailySessionCounter,
  AutoExecutionRecord,
  PortfolioBacktestResult,
  QueuedAutoSignal,
  TradeLifecycleTransition,
} from '../../types/autoTrading';
import { BacktestRunResult } from '../../types/backtesting';
import { LiveExecutionHistoryRecord, LiveRestartCheckpoint } from '../../types/liveTrading';
import { AlertRule, AlertTriggerLog } from '../../types/newsAlerts';
import { SavedOptionStrategy } from '../../types/options';
import { TradingSignal } from '../../types/signals';
import { PaperOrder, PaperPosition, TradeJournalEntry } from '../../types/trading';
import { localStorageService } from './localStorageService';

export const DB_NAME = 'india_market_workstation_db';
export const DB_SCHEMA_VERSION = 12;

interface WorkstationDB extends DBSchema {
  watchlists: {
    key: string;
    value: WatchlistRecord;
  };
  indexCards: {
    key: string;
    value: IndexCardConfig;
  };
  fiiDiiEntries: {
    key: string;
    value: FiiDiiDayEntry;
  };
  chartDrawings: {
    key: string;
    value: ChartDrawingLine;
  };
  customScans: {
    key: string;
    value: SavedCustomScan;
  };
  tradingSignals: {
    key: string;
    value: TradingSignal;
  };
  savedOptionStrategies: {
    key: string;
    value: SavedOptionStrategy;
  };
  backtestRuns: {
    key: string;
    value: BacktestRunResult;
  };
  paperOrders: {
    key: string;
    value: PaperOrder;
  };
  paperTrades: {
    key: string;
    value: Record<string, unknown> & { id: string };
  };
  paperPositions: {
    key: string;
    value: PaperPosition;
  };
  tradeJournal: {
    key: string;
    value: TradeJournalEntry;
  };
  alerts: {
    key: string;
    value: AlertRule;
  };
  alertHistory: {
    key: string;
    value: AlertTriggerLog;
  };
  autoTradingQueue: {
    key: string;
    value: QueuedAutoSignal;
  };
  autoExecutionLog: {
    key: string;
    value: AutoExecutionRecord;
  };
  autoDailyStats: {
    key: string;
    value: AutoDailySessionCounter;
  };
  autoLifecycleLog: {
    key: string;
    value: TradeLifecycleTransition;
  };
  portfolioBacktestRuns: {
    key: string;
    value: PortfolioBacktestResult;
  };
  liveExecutionLog: {
    key: string;
    value: LiveExecutionHistoryRecord;
  };
  liveSessionState: {
    key: string;
    value: LiveRestartCheckpoint;
  };
  marketCache: {
    key: string;
    value: {
      cacheKey: string;
      payload: unknown;
      cachedAt: string;
      provider: string;
    };
  };
  appMeta: {
    key: string;
    value: {
      key: string;
      value: string | number | boolean;
      updatedAt: string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<WorkstationDB>> | null = null;

function getDb(): Promise<IDBPDatabase<WorkstationDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WorkstationDB>(DB_NAME, DB_SCHEMA_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('watchlists')) {
          db.createObjectStore('watchlists', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('indexCards')) {
          db.createObjectStore('indexCards', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('fiiDiiEntries')) {
          db.createObjectStore('fiiDiiEntries', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('chartDrawings')) {
          db.createObjectStore('chartDrawings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customScans')) {
          db.createObjectStore('customScans', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('tradingSignals')) {
          db.createObjectStore('tradingSignals', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('savedOptionStrategies')) {
          db.createObjectStore('savedOptionStrategies', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('backtestRuns')) {
          db.createObjectStore('backtestRuns', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('paperOrders')) {
          db.createObjectStore('paperOrders', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('paperTrades')) {
          db.createObjectStore('paperTrades', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('paperPositions')) {
          db.createObjectStore('paperPositions', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('tradeJournal')) {
          db.createObjectStore('tradeJournal', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('alerts')) {
          db.createObjectStore('alerts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('alertHistory')) {
          db.createObjectStore('alertHistory', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('autoTradingQueue')) {
          db.createObjectStore('autoTradingQueue', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('autoExecutionLog')) {
          db.createObjectStore('autoExecutionLog', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('autoDailyStats')) {
          db.createObjectStore('autoDailyStats', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('autoLifecycleLog')) {
          db.createObjectStore('autoLifecycleLog', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('portfolioBacktestRuns')) {
          db.createObjectStore('portfolioBacktestRuns', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('liveExecutionLog')) {
          db.createObjectStore('liveExecutionLog', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('liveSessionState')) {
          db.createObjectStore('liveSessionState', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('marketCache')) {
          db.createObjectStore('marketCache', { keyPath: 'cacheKey' });
        }
        if (!db.objectStoreNames.contains('appMeta')) {
          db.createObjectStore('appMeta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export const indexedDbService = {
  async initialize(): Promise<{ ready: boolean; schemaVersion: number; storeCount: number }> {
    const db = await getDb();
    const existingWatchlists = await db.getAll('watchlists');
    if (existingWatchlists.length === 0) {
      await db.put('watchlists', {
        id: 'default-nifty-core',
        name: 'Core Indices & Leaders',
        symbols: ['NIFTY 50', 'BANK NIFTY', 'SENSEX', 'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS'],
        updatedAt: new Date().toISOString(),
      });
    }

    const existingCards = await db.getAll('indexCards');
    if (existingCards.length === 0) {
      const tx = db.transaction('indexCards', 'readwrite');
      for (const card of DEFAULT_INDEX_CARDS) {
        await tx.store.put(card);
      }
      await tx.done;
    }

    await db.put('appMeta', {
      key: 'lastOpenedVersion',
      value: APP_CONFIG.version,
      updatedAt: new Date().toISOString(),
    });
    return {
      ready: true,
      schemaVersion: DB_SCHEMA_VERSION,
      storeCount: db.objectStoreNames.length,
    };
  },

  async getWatchlists(): Promise<WatchlistRecord[]> {
    const db = await getDb();
    return db.getAll('watchlists');
  },

  async saveWatchlist(record: WatchlistRecord): Promise<void> {
    const db = await getDb();
    await db.put('watchlists', { ...record, updatedAt: new Date().toISOString() });
  },

  async deleteWatchlist(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('watchlists', id);
  },

  async getIndexCards(): Promise<IndexCardConfig[]> {
    const db = await getDb();
    const cards = await db.getAll('indexCards');
    if (cards.length === 0) {
      const tx = db.transaction('indexCards', 'readwrite');
      for (const card of DEFAULT_INDEX_CARDS) {
        await tx.store.put(card);
      }
      await tx.done;
      return [...DEFAULT_INDEX_CARDS];
    }
    return cards.sort((a, b) => a.order - b.order);
  },

  async saveIndexCards(cards: IndexCardConfig[]): Promise<IndexCardConfig[]> {
    const db = await getDb();
    const normalized = cards.map((card, idx) => ({ ...card, order: idx }));
    const tx = db.transaction('indexCards', 'readwrite');
    await tx.store.clear();
    for (const card of normalized) {
      await tx.store.put(card);
    }
    await tx.done;
    return normalized;
  },

  async resetIndexCards(): Promise<IndexCardConfig[]> {
    return this.saveIndexCards([...DEFAULT_INDEX_CARDS]);
  },

  async getFiiDiiEntries(): Promise<FiiDiiDayEntry[]> {
    const db = await getDb();
    const entries = await db.getAll('fiiDiiEntries');
    return entries.sort((a, b) => b.id.localeCompare(a.id));
  },

  async saveFiiDiiEntry(entry: FiiDiiDayEntry): Promise<void> {
    const db = await getDb();
    await db.put('fiiDiiEntries', entry);
  },

  async deleteFiiDiiEntry(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('fiiDiiEntries', id);
  },

  async getChartDrawings(symbol?: string): Promise<ChartDrawingLine[]> {
    const db = await getDb();
    const all = await db.getAll('chartDrawings');
    const filtered = symbol ? all.filter((d) => d.symbol === symbol) : all;
    return filtered.sort((a, b) => b.price - a.price);
  },

  async saveChartDrawing(line: ChartDrawingLine): Promise<void> {
    const db = await getDb();
    await db.put('chartDrawings', line);
  },

  async deleteChartDrawing(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('chartDrawings', id);
  },

  async getCustomScans(): Promise<SavedCustomScan[]> {
    const db = await getDb();
    const all = await db.getAll('customScans');
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveCustomScan(scan: SavedCustomScan): Promise<void> {
    const db = await getDb();
    await db.put('customScans', { ...scan, updatedAt: new Date().toISOString() });
  },

  async deleteCustomScan(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('customScans', id);
  },

  async getTradingSignals(): Promise<TradingSignal[]> {
    const db = await getDb();
    const all = await db.getAll('tradingSignals');
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveTradingSignal(signal: TradingSignal): Promise<void> {
    const db = await getDb();
    await db.put('tradingSignals', { ...signal, updatedAt: new Date().toISOString() });
  },

  async deleteTradingSignal(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('tradingSignals', id);
  },

  async clearTradingSignals(): Promise<void> {
    const db = await getDb();
    await db.clear('tradingSignals');
  },

  // --- Phase 10 Auto Trading Queue, Execution History & Daily Counters ---
  async getAutoTradingQueue(): Promise<QueuedAutoSignal[]> {
    const db = await getDb();
    const all = await db.getAll('autoTradingQueue');
    return all.sort((a, b) => b.priorityScore - a.priorityScore);
  },

  async replaceAutoTradingQueue(items: QueuedAutoSignal[]): Promise<void> {
    const db = await getDb();
    const tx = db.transaction('autoTradingQueue', 'readwrite');
    await tx.store.clear();
    for (const item of items) {
      await tx.store.put(item);
    }
    await tx.done;
  },

  async getAutoExecutionLog(): Promise<AutoExecutionRecord[]> {
    const db = await getDb();
    const all = await db.getAll('autoExecutionLog');
    return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  },

  async appendAutoExecutionRecords(records: AutoExecutionRecord[]): Promise<void> {
    if (records.length === 0) return;
    const db = await getDb();
    const tx = db.transaction('autoExecutionLog', 'readwrite');
    for (const r of records) {
      await tx.store.put(r);
    }
    await tx.done;
  },

  async clearAutoExecutionLog(): Promise<void> {
    const db = await getDb();
    await db.clear('autoExecutionLog');
  },

  async getAutoDailyStats(): Promise<AutoDailySessionCounter[]> {
    const db = await getDb();
    const all = await db.getAll('autoDailyStats');
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveAutoDailyStat(stat: AutoDailySessionCounter): Promise<void> {
    const db = await getDb();
    await db.put('autoDailyStats', stat);
  },

  async getAutoLifecycleLog(): Promise<TradeLifecycleTransition[]> {
    const db = await getDb();
    const all = await db.getAll('autoLifecycleLog');
    return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  },

  async appendAutoLifecycleTransitions(items: TradeLifecycleTransition[]): Promise<void> {
    if (items.length === 0) return;
    const db = await getDb();
    const tx = db.transaction('autoLifecycleLog', 'readwrite');
    for (const item of items) {
      await tx.store.put(item);
    }
    await tx.done;
  },

  async clearAutoLifecycleLog(): Promise<void> {
    const db = await getDb();
    await db.clear('autoLifecycleLog');
  },

  // --- Phase 14 Combined Portfolio Backtest Runs ---
  async getPortfolioBacktestRuns(): Promise<PortfolioBacktestResult[]> {
    const db = await getDb();
    const all = await db.getAll('portfolioBacktestRuns');
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async savePortfolioBacktestRun(run: PortfolioBacktestResult): Promise<void> {
    const db = await getDb();
    await db.put('portfolioBacktestRuns', run);
  },

  async deletePortfolioBacktestRun(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('portfolioBacktestRuns', id);
  },

  // --- Phase 16 Controlled Live Execution History & Restart Checkpoint ---
  async getLiveExecutionLog(): Promise<LiveExecutionHistoryRecord[]> {
    const db = await getDb();
    const all = await db.getAll('liveExecutionLog');
    return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  },

  async appendLiveExecutionRecord(record: LiveExecutionHistoryRecord): Promise<void> {
    const db = await getDb();
    await db.put('liveExecutionLog', record);
  },

  async clearLiveExecutionLog(): Promise<void> {
    const db = await getDb();
    await db.clear('liveExecutionLog');
  },

  async getLiveRestartCheckpoint(): Promise<LiveRestartCheckpoint | null> {
    const db = await getDb();
    return (await db.get('liveSessionState', 'active_live_checkpoint')) || null;
  },

  async saveLiveRestartCheckpoint(checkpoint: LiveRestartCheckpoint): Promise<void> {
    const db = await getDb();
    await db.put('liveSessionState', checkpoint);
  },

  // --- Phase 8 Alerts & Trigger History ---
  async getAlertRules(): Promise<AlertRule[]> {
    const db = await getDb();
    const all = await db.getAll('alerts');
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveAlertRule(rule: AlertRule): Promise<void> {
    const db = await getDb();
    await db.put('alerts', rule);
  },

  async saveAlertRulesBulk(rules: AlertRule[]): Promise<void> {
    const db = await getDb();
    const tx = db.transaction('alerts', 'readwrite');
    for (const r of rules) {
      await tx.store.put(r);
    }
    await tx.done;
  },

  async deleteAlertRule(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('alerts', id);
  },

  async getAlertHistory(): Promise<AlertTriggerLog[]> {
    const db = await getDb();
    const all = await db.getAll('alertHistory');
    return all.sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt));
  },

  async saveAlertHistoryBulk(logs: AlertTriggerLog[]): Promise<void> {
    const db = await getDb();
    const tx = db.transaction('alertHistory', 'readwrite');
    for (const l of logs) {
      await tx.store.put(l);
    }
    await tx.done;
  },

  async markAllAlertHistoryRead(): Promise<void> {
    const db = await getDb();
    const all = await db.getAll('alertHistory');
    const tx = db.transaction('alertHistory', 'readwrite');
    for (const item of all) {
      if (!item.read) {
        await tx.store.put({ ...item, read: true });
      }
    }
    await tx.done;
  },

  async clearAlertHistory(): Promise<void> {
    const db = await getDb();
    await db.clear('alertHistory');
  },

  // --- Phase 7 Saved Backtest Runs ---
  async getBacktestRuns(): Promise<BacktestRunResult[]> {
    const db = await getDb();
    const all = await db.getAll('backtestRuns');
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async saveBacktestRun(run: BacktestRunResult): Promise<void> {
    const db = await getDb();
    await db.put('backtestRuns', run);
  },

  async deleteBacktestRun(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('backtestRuns', id);
  },

  // --- Phase 6 Saved Option Strategies ---
  async getSavedOptionStrategies(): Promise<SavedOptionStrategy[]> {
    const db = await getDb();
    const all = await db.getAll('savedOptionStrategies');
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async saveOptionStrategy(strategy: SavedOptionStrategy): Promise<void> {
    const db = await getDb();
    await db.put('savedOptionStrategies', { ...strategy, updatedAt: new Date().toISOString() });
  },

  async deleteOptionStrategy(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('savedOptionStrategies', id);
  },

  // --- Phase 5 Paper Trading & Trade Journal Methods ---
  async getPaperOrders(): Promise<PaperOrder[]> {
    const db = await getDb();
    const all = await db.getAll('paperOrders');
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async savePaperOrdersBulk(orders: PaperOrder[]): Promise<void> {
    const db = await getDb();
    const tx = db.transaction('paperOrders', 'readwrite');
    for (const o of orders) {
      await tx.store.put(o);
    }
    await tx.done;
  },

  async savePaperOrder(order: PaperOrder): Promise<void> {
    const db = await getDb();
    await db.put('paperOrders', order);
  },

  async getPaperPositions(): Promise<PaperPosition[]> {
    const db = await getDb();
    const all = await db.getAll('paperPositions');
    return all.sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  },

  async savePaperPositionsBulk(positions: PaperPosition[]): Promise<void> {
    const db = await getDb();
    const tx = db.transaction('paperPositions', 'readwrite');
    for (const p of positions) {
      await tx.store.put(p);
    }
    await tx.done;
  },

  async savePaperPosition(position: PaperPosition): Promise<void> {
    const db = await getDb();
    await db.put('paperPositions', position);
  },

  async getTradeJournal(): Promise<TradeJournalEntry[]> {
    const db = await getDb();
    const all = await db.getAll('tradeJournal');
    return all.sort((a, b) => b.exitTime.localeCompare(a.exitTime));
  },

  async saveTradeJournalEntry(entry: TradeJournalEntry): Promise<void> {
    const db = await getDb();
    await db.put('tradeJournal', entry);
  },

  async saveTradeJournalBulk(entries: TradeJournalEntry[]): Promise<void> {
    const db = await getDb();
    const tx = db.transaction('tradeJournal', 'readwrite');
    for (const e of entries) {
      await tx.store.put(e);
    }
    await tx.done;
  },

  async deleteTradeJournalEntry(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('tradeJournal', id);
  },

  async resetPaperAccountData(): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(['paperOrders', 'paperPositions', 'tradeJournal'], 'readwrite');
    await tx.objectStore('paperOrders').clear();
    await tx.objectStore('paperPositions').clear();
    await tx.objectStore('tradeJournal').clear();
    await tx.done;
  },

  async getStoreCounts(): Promise<Record<string, number>> {
    const db = await getDb();
    return {
      watchlists: await db.count('watchlists'),
      indexCards: await db.count('indexCards'),
      fiiDiiEntries: await db.count('fiiDiiEntries'),
      chartDrawings: await db.count('chartDrawings'),
      customScans: await db.count('customScans'),
      tradingSignals: await db.count('tradingSignals'),
      savedOptionStrategies: await db.count('savedOptionStrategies'),
      backtestRuns: await db.count('backtestRuns'),
      paperOrders: await db.count('paperOrders'),
      paperTrades: await db.count('paperTrades'),
      paperPositions: await db.count('paperPositions'),
      tradeJournal: await db.count('tradeJournal'),
      alerts: await db.count('alerts'),
      alertHistory: await db.count('alertHistory'),
      autoTradingQueue: await db.count('autoTradingQueue'),
      autoExecutionLog: await db.count('autoExecutionLog'),
      autoDailyStats: await db.count('autoDailyStats'),
      autoLifecycleLog: await db.count('autoLifecycleLog'),
      portfolioBacktestRuns: await db.count('portfolioBacktestRuns'),
      liveExecutionLog: await db.count('liveExecutionLog'),
      liveSessionState: await db.count('liveSessionState'),
      marketCache: await db.count('marketCache'),
    };
  },

  async exportBackup(): Promise<StorageBackupPayload> {
    const db = await getDb();
    return {
      schemaVersion: DB_SCHEMA_VERSION,
      appVersion: APP_CONFIG.version,
      exportedAt: new Date().toISOString(),
      preferences: localStorageService.getPreferences(),
      stores: {
        watchlists: await db.getAll('watchlists'),
        indexCards: await db.getAll('indexCards'),
        fiiDiiEntries: await db.getAll('fiiDiiEntries'),
        chartDrawings: await db.getAll('chartDrawings'),
        customScans: await db.getAll('customScans'),
        tradingSignals: await db.getAll('tradingSignals'),
        savedOptionStrategies: await db.getAll('savedOptionStrategies'),
        backtestRuns: await db.getAll('backtestRuns'),
        paperOrders: await db.getAll('paperOrders'),
        paperTrades: await db.getAll('paperTrades'),
        paperPositions: await db.getAll('paperPositions'),
        tradeJournal: await db.getAll('tradeJournal'),
        alerts: await db.getAll('alerts'),
        alertHistory: await db.getAll('alertHistory'),
        autoTradingQueue: await db.getAll('autoTradingQueue'),
        autoExecutionLog: await db.getAll('autoExecutionLog'),
        autoDailyStats: await db.getAll('autoDailyStats'),
        autoLifecycleLog: await db.getAll('autoLifecycleLog'),
        portfolioBacktestRuns: await db.getAll('portfolioBacktestRuns'),
        liveExecutionLog: await db.getAll('liveExecutionLog'),
        liveSessionState: await db.getAll('liveSessionState'),
      },
    };
  },

  async importBackup(payload: StorageBackupPayload): Promise<{ restoredRecords: number }> {
    if (!payload || typeof payload !== 'object' || !payload.stores) {
      throw new Error('Invalid backup file structure.');
    }
    const db = await getDb();
    let restoredRecords = 0;

    if (payload.preferences) {
      localStorageService.savePreferences(payload.preferences);
    }

    const tx = db.transaction(
      [
        'watchlists',
        'indexCards',
        'fiiDiiEntries',
        'chartDrawings',
        'customScans',
        'tradingSignals',
        'savedOptionStrategies',
        'backtestRuns',
        'paperOrders',
        'paperTrades',
        'paperPositions',
        'tradeJournal',
        'alerts',
        'alertHistory',
        'autoTradingQueue',
        'autoExecutionLog',
        'autoDailyStats',
        'autoLifecycleLog',
        'portfolioBacktestRuns',
        'liveExecutionLog',
        'liveSessionState',
      ],
      'readwrite'
    );

    if (Array.isArray(payload.stores.watchlists)) {
      for (const item of payload.stores.watchlists) {
        if (item?.id) {
          await tx.objectStore('watchlists').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.indexCards)) {
      for (const item of payload.stores.indexCards) {
        if (item?.id) {
          await tx.objectStore('indexCards').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.fiiDiiEntries)) {
      for (const item of payload.stores.fiiDiiEntries) {
        if (item?.id) {
          await tx.objectStore('fiiDiiEntries').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.chartDrawings)) {
      for (const item of payload.stores.chartDrawings) {
        if (item?.id) {
          await tx.objectStore('chartDrawings').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.customScans)) {
      for (const item of payload.stores.customScans) {
        if (item?.id) {
          await tx.objectStore('customScans').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.tradingSignals)) {
      for (const item of payload.stores.tradingSignals) {
        if (item?.id) {
          await tx.objectStore('tradingSignals').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.backtestRuns)) {
      for (const item of payload.stores.backtestRuns) {
        if (item?.id) {
          await tx.objectStore('backtestRuns').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.savedOptionStrategies)) {
      for (const item of payload.stores.savedOptionStrategies) {
        if (item?.id) {
          await tx.objectStore('savedOptionStrategies').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.paperOrders)) {
      for (const item of payload.stores.paperOrders) {
        if (item?.id) {
          await tx.objectStore('paperOrders').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.paperTrades)) {
      for (const item of payload.stores.paperTrades) {
        if (typeof item?.id === 'string') {
          await tx.objectStore('paperTrades').put(item as Record<string, unknown> & { id: string });
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.paperPositions)) {
      for (const item of payload.stores.paperPositions) {
        if (item?.id) {
          await tx.objectStore('paperPositions').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.tradeJournal)) {
      for (const item of payload.stores.tradeJournal) {
        if (item?.id) {
          await tx.objectStore('tradeJournal').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.alerts)) {
      for (const item of payload.stores.alerts) {
        if (item?.id) {
          await tx.objectStore('alerts').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.autoTradingQueue)) {
      for (const item of payload.stores.autoTradingQueue) {
        if (item?.id) {
          await tx.objectStore('autoTradingQueue').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.autoExecutionLog)) {
      for (const item of payload.stores.autoExecutionLog) {
        if (item?.id) {
          await tx.objectStore('autoExecutionLog').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.liveExecutionLog)) {
      for (const item of payload.stores.liveExecutionLog) {
        if (item?.id) {
          await tx.objectStore('liveExecutionLog').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.liveSessionState)) {
      for (const item of payload.stores.liveSessionState) {
        if (item?.id) {
          await tx.objectStore('liveSessionState').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.portfolioBacktestRuns)) {
      for (const item of payload.stores.portfolioBacktestRuns) {
        if (item?.id) {
          await tx.objectStore('portfolioBacktestRuns').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.autoLifecycleLog)) {
      for (const item of payload.stores.autoLifecycleLog) {
        if (item?.id) {
          await tx.objectStore('autoLifecycleLog').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.autoDailyStats)) {
      for (const item of payload.stores.autoDailyStats) {
        if (item?.id) {
          await tx.objectStore('autoDailyStats').put(item);
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.alertHistory)) {
      for (const item of payload.stores.alertHistory) {
        if (item?.id) {
          await tx.objectStore('alertHistory').put(item);
          restoredRecords += 1;
        }
      }
    }

    await tx.done;
    return { restoredRecords };
  },
};
