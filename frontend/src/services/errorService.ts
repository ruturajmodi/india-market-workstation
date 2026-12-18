export interface AppErrorRecord {
  id: string;
  source: 'UI' | 'NETWORK' | 'STORAGE' | 'MARKET_DATA' | 'SYSTEM';
  message: string;
  detail?: string;
  timestamp: string;
}

type ErrorListener = (errors: AppErrorRecord[]) => void;

class ErrorService {
  private errors: AppErrorRecord[] = [];
  private listeners: Set<ErrorListener> = new Set();
  private readonly maxErrors = 30;

  report(source: AppErrorRecord['source'], error: unknown, detail?: string): AppErrorRecord {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
        ? error
        : 'Unexpected application error';

    const record: AppErrorRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source,
      message,
      detail,
      timestamp: new Date().toISOString(),
    };

    this.errors = [record, ...this.errors].slice(0, this.maxErrors);
    console.error(`[IMW:${source}] ${message}`, detail || '');
    this.notify();
    return record;
  }

  getErrors(): AppErrorRecord[] {
    return this.errors;
  }

  clear(): void {
    this.errors = [];
    this.notify();
  }

  subscribe(listener: ErrorListener): () => void {
    this.listeners.add(listener);
    listener(this.errors);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.errors);
    }
  }
}

export const errorService = new ErrorService();
