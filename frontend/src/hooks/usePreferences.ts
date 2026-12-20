import { useCallback, useEffect, useState } from 'react';
import { resolveEffectiveApiUrl } from '../config/appConfig';
import { localStorageService } from '../services/storage';
import { apiHealthService } from '../services/apiHealthService';
import { liveBrokerClient } from '../services/broker/liveBrokerClient';
import { marketDataManager } from '../services/marketData';
import { UserPreferences } from '../types/preferences';

function applyEndpointPreferencesSync(prefs: UserPreferences): void {
  const effectiveApiUrl = resolveEffectiveApiUrl(
    prefs.apiBaseUrlOverride,
    prefs.workerBaseUrl
  );
  marketDataManager.configure({
    apiBaseUrl: effectiveApiUrl,
    activeProvider: prefs.activeProvider,
    workerBaseUrl: prefs.workerBaseUrl,
    optionChainSource: prefs.optionChainSource,
  });
  apiHealthService.setApiBaseUrl(effectiveApiUrl);
  liveBrokerClient.setBaseUrl(effectiveApiUrl);
}

export function usePreferences() {
  const [preferences, setPreferences] = useState<UserPreferences>(() => {
    const loaded = localStorageService.getPreferences();
    applyEndpointPreferencesSync(loaded);
    return loaded;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', preferences.theme);
  }, [preferences.theme]);

  useEffect(() => {
    applyEndpointPreferencesSync(preferences);
  }, [
    preferences.apiBaseUrlOverride,
    preferences.activeProvider,
    preferences.workerBaseUrl,
    preferences.optionChainSource,
  ]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    const updated = localStorageService.savePreferences(patch);
    applyEndpointPreferencesSync(updated);
    setPreferences(updated);
    return updated;
  }, []);

  const resetPreferences = useCallback(() => {
    const fresh = localStorageService.resetPreferences();
    applyEndpointPreferencesSync(fresh);
    setPreferences(fresh);
    return fresh;
  }, []);

  return { preferences, updatePreferences, resetPreferences };
}
