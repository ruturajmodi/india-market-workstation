import NodeCache from 'node-cache';
import { serverConfig } from '../config/env';

export interface CacheEntry<T> {
  data: T;
  cachedAt: string;
  ttlSeconds: number;
}

class CacheService {
  private cache: NodeCache;

  constructor() {
    this.cache = new NodeCache({
      stdTTL: serverConfig.cacheTtlSeconds,
      checkperiod: 30,
      useClones: false,
    });
  }

  get<T>(key: string): CacheEntry<T> | undefined {
    return this.cache.get<CacheEntry<T>>(key);
  }

  set<T>(key: string, data: T, ttlSeconds = serverConfig.cacheTtlSeconds): void {
    const entry: CacheEntry<T> = {
      data,
      cachedAt: new Date().toISOString(),
      ttlSeconds,
    };
    this.cache.set(key, entry, ttlSeconds);
  }

  stats() {
    const s = this.cache.getStats();
    return {
      keys: s.keys,
      hits: s.hits,
      misses: s.misses,
      ttlSeconds: serverConfig.cacheTtlSeconds,
    };
  }
}

export const cacheService = new CacheService();
