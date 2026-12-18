# Phase 0 Architecture Specification

## 1. Frontend / Backend Separation
- **Frontend (`frontend/`)**: Static SPA + PWA built with React 18, Vite 5, and TypeScript 5. Deployable to GitHub Pages or any static HTTPS host. Contains zero secrets.
- **Backend (`backend/`)**: Lightweight Express + TypeScript Node.js service. Handles broker authentication, server-side API keys, response normalization, TTL caching (`node-cache`), CORS allowlisting, and rate limiting (`express-rate-limit`).

## 2. Market Data Adapter Layer
- `IMarketDataAdapter` defines normalized contracts (`NormalizedQuote`, `CandlesResponse`, `ProviderHealth`).
- Every payload carries an explicit `DataFreshness` stamp: `LIVE | DELAYED | CACHED | DEMO | UNAVAILABLE`.
- `MarketDataManager` coordinates active source switching (`upstox` / `yahoo`), client short-TTL caching, bounded retries with backoff, client rate protection, and offline withholding.

## 3. Persistence Layer
- **IndexedDB (`india_market_workstation_db`, v1)**: Primary local store for `watchlists`, `paperTrades`, `paperPositions`, `tradeJournal`, `alerts`, `marketCache`, and `appMeta`. Includes JSON backup export & restore.
- **LocalStorage (`imw_user_preferences_v1`)**: Strictly limited to lightweight UI preferences (`theme`, `sidebarCollapsed`, `activeProvider`, `apiBaseUrlOverride`, `defaultTimeframe`, `tradingMode`).

## 4. Indian Market Session & Timezone Engine
- All date/time displays normalize to `Asia/Kolkata` (IST) and `DD-MM-YYYY`.
- Session state machine distinguishes `PRE_OPEN` (09:00–09:15 IST), `OPEN` (09:15–15:30 IST), `CLOSING` (15:30–16:00 IST), `CLOSED`, `WEEKEND`, and configurable `HOLIDAY` dates.

## 5. PWA Strategy
- Managed via `vite-plugin-pwa` with `registerType: 'prompt'`.
- App shell assets precached for instant startup and offline shell availability.
- `/api/*` endpoints strictly set to `NetworkOnly` in Workbox so stale market quotes are never served silently offline.
