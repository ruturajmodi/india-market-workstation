import { useCallback, useEffect, useState } from 'react';
import { apiHealthService } from '../services/apiHealthService';
import { ApiHealthSnapshot } from '../types/market';

export function useApiHealth() {
  const [health, setHealth] = useState<ApiHealthSnapshot>(() => apiHealthService.getSnapshot());
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const unsubscribe = apiHealthService.subscribe(setHealth);
    apiHealthService.startPolling();
    return () => {
      unsubscribe();
    };
  }, []);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      await apiHealthService.checkHealth();
    } finally {
      setChecking(false);
    }
  }, []);

  return { health, checking, refresh };
}
