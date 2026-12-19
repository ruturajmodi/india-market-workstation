import { useCallback, useEffect, useState } from 'react';
import { resolveEffectiveApiUrl } from '../config/appConfig';
import { localStorageService } from '../services/storage';
import { apiHealthService } from '../services/apiHealthService';
import { liveBrokerClient } from '../services/broker/liveBrokerClient';
import { marketDataManager } from '../services/marketData';
import { UserPreferences } from '../types/preferences';

export function usePreferences() {
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    localStorageService.getPreferences()
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', preferences.theme);
  }, [preferences.theme]);

  useEffect(() => {
    const effectiveApiUrl = resolveEffectiveApiUrl(
      preferences.apiBaseUrlOverride,
      preferences.workerBaseUrl
    );
    marketDataManager.configure({
      apiBaseUrl: effectiveApiUrl,
      activeProvider: preferences.activeProvider,
      workerBaseUrl: preferences.workerBaseUrl,
      optionChainSource: preferences.optionChainSource,
    });
    apiHealthService.setApiBaseUrl(effectiveApiUrl);
    liveBrokerClient.setBaseUrl(effectiveApiUrl);
  }, [
    preferences.apiBaseUrlOverride,
    preferences.activeProvider,
    preferences.workerBaseUrl,
    preferences.optionChainSource,
  ]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    const updated = localStorageService.savePreferences(patch);
    // Apply endpoint changes synchronously before any immediate health check fires
    const effectiveApiUrl = resolveEffectiveApiUrl(
      updated.apiBaseUrlOverride,
      updated.workerBaseUrl
    );
    marketDataManager.configure({
      apiBaseUrl: effectiveApiUrl,
      activeProvider: updated.activeProvider,
      workerBaseUrl: updated.workerBaseUrl,
      optionChainSource: updated.optionChainSource,
    });
    apiHealthService.setApiBaseUrl(effectiveApiUrl);
    liveBrokerClient.setBaseUrl(effectiveApiUrl);
    setPreferences(updated);
    return updated;
  }, []);

  const resetPreferences = useCallback(() => {
    const fresh = localStorageService.resetPreferences();
    setPreferences(fresh);
    return fresh;
  }, []);

  return { preferences, updatePreferences, resetPreferences };
}
