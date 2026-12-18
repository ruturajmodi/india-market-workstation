# Workstation Architecture (`v1.0.0` Final Release)

## 1. Three-Tier Modular Design
- **Frontend PWA (`frontend/`):** React 18 + Vite 5 + TypeScript 5 + `lightweight-charts` v4 + `idb` + `vite-plugin-pwa`. Deployable as a static HTTPS PWA to GitHub Pages. Contains zero private API keys or broker secrets.
- **Node.js Backend (`backend/`):** Express + TypeScript API proxy with `helmet`, `cors`, `express-rate-limit`, and `node-cache`. Handles Upstox v2/v3 authentication, Yahoo Finance delayed adapter, dynamic `NSE.json.gz` F&O master discovery, verified RSS news aggregation, server-side Telegram/Webhook notifications, and isolated Live Broker order architecture (`ENABLE_LIVE_TRADING=false` by default).
- **Cloudflare Worker (`worker/option-chain-worker.js`):** Optional zero-cost serverless edge proxy exposing `/health`, `/fno-underlyings`, `/option-chain`, `/news`, and `/notify/telegram` so the GitHub Pages PWA can stream live All-Stocks Option Chains, verified RSS news, and Telegram alerts without a local PC backend.

## 2. Offline & PWA Safety Guarantees
- Workbox precaches the application shell (`js`, `css`, `html`, `png`, `svg`, `woff2`) with `registerType: 'prompt'` so updates notify the user without erasing IndexedDB data.
- `/api/*` routes are strictly configured as `NetworkOnly`, and `MarketDataManager` actively withholds cached quotes when `navigator.onLine === false` so offline mode never displays old prices as live.

## 3. Persistence Schema (`india_market_workstation_db`, v8 — 13 Object Stores)
`watchlists`, `indexCards`, `fiiDiiEntries`, `chartDrawings`, `customScans`, `tradingSignals`, `savedOptionStrategies`, `backtestRuns`, `paperOrders`, `paperTrades`, `paperPositions`, `tradeJournal`, `alerts`, `alertHistory`, `marketCache`, `appMeta` — with additive non-destructive migrations and full JSON Export/Import backup.
