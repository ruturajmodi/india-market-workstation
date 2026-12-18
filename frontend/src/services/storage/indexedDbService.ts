import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { APP_CONFIG } from '../../config/appConfig';
import { StorageBackupPayload, WatchlistRecord } from '../../types/preferences';
import { localStorageService } from './localStorageService';

export const DB_NAME = 'india_market_workstation_db';
export const DB_SCHEMA_VERSION = 1;

interface WorkstationDB extends DBSchema {
  watchlists: {
    key: string;
    value: WatchlistRecord;
  };
  paperTrades: {
    key: string;
    value: Record<string, unknown> & { id: string };
  };
  paperPositions: {
    key: string;
    value: Record<string, unknown> & { id: string };
  };
  tradeJournal: {
    key: string;
    value: Record<string, unknown> & { id: string };
  };
  alerts: {
    key: string;
    value: Record<string, unknown> & { id: string };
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
        // Additive non-destructive migrations preserve user data across PWA updates
        if (!db.objectStoreNames.contains('watchlists')) {
          db.createObjectStore('watchlists', { keyPath: 'id' });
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
        symbols: ['NIFTY 50', 'BANKNIFTY', 'SENSEX', 'RELIANCE', 'HDFCBANK', 'ICICIBANK', 'INFY', 'TCS'],
        updatedAt: new Date().toISOString(),
      });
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
    await db.put('watchlists', {
      ...record,
      updatedAt: new Date().toISOString(),
    });
  },

  async deleteWatchlist(id: string): Promise<void> {
    const db = await getDb();
    await db.delete('watchlists', id);
  },

  async getStoreCounts(): Promise<Record<string, number>> {
    const db = await getDb();
    return {
      watchlists: await db.count('watchlists'),
      paperTrades: await db.count('paperTrades'),
      paperPositions: await db.count('paperPositions'),
      tradeJournal: await db.count('tradeJournal'),
      alerts: await db.count('alerts'),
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
        paperTrades: await db.getAll('paperTrades'),
        paperPositions: await db.getAll('paperPositions'),
        tradeJournal: await db.getAll('tradeJournal'),
        alerts: await db.getAll('alerts'),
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
      ['watchlists', 'paperTrades', 'paperPositions', 'tradeJournal', 'alerts'],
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
        if (typeof item?.id === 'string') {
          await tx.objectStore('paperPositions').put(item as Record<string, unknown> & { id: string });
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.tradeJournal)) {
      for (const item of payload.stores.tradeJournal) {
        if (typeof item?.id === 'string') {
          await tx.objectStore('tradeJournal').put(item as Record<string, unknown> & { id: string });
          restoredRecords += 1;
        }
      }
    }
    if (Array.isArray(payload.stores.alerts)) {
      for (const item of payload.stores.alerts) {
        if (typeof item?.id === 'string') {
          await tx.objectStore('alerts').put(item as Record<string, unknown> & { id: string });
          restoredRecords += 1;
        }
      }
    }

    await tx.done;
    return { restoredRecords };
  },
};
