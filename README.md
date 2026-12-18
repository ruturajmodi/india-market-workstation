# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 0 Complete** (Project Setup, Architecture, PWA Shell, Storage, Adapters & Diagnostics).
> Phases 1–9 are intentionally unimplemented until Phase 0 passes local & GitHub Actions verification.

---

## Project Structure

```text
india-market-workstation/
├── .github/workflows/deploy-pages.yml   # CI typecheck/build + GitHub Pages deploy
├── docs/ARCHITECTURE.md                 # Module contracts, safety & PWA design
├── frontend/                            # React + Vite + TypeScript PWA
│   ├── public/icons/                    # PNG + SVG PWA icons (192, 512, maskable, Apple)
│   └── src/
│       ├── components/common/           # BaseChart, Card, DataTable, Modal, ErrorBoundary, StatusBadge, Loading/Empty
│       ├── components/layout/           # AppShell (12 menus), TopMarketBar, PwaBanners
│       ├── config/                      # appConfig.ts, marketHours.ts (IST / NSE / BSE)
│       ├── hooks/                       # useMarketSession, useApiHealth, usePwaLifecycle, usePreferences, useNetworkStatus
│       ├── pages/                       # SystemDiagnosticsPage, SettingsPage, PhaseShellPage
│       ├── services/marketData/         # Modular IMarketDataAdapter, BackendProxyAdapter, MarketDataManager
│       ├── services/storage/            # IndexedDB (idb + JSON backup/restore) & LocalStorage (UI prefs only)
│       └── styles/                      # Light-default fintech tokens + responsive CSS
└── backend/                             # Independent Node.js API proxy & caching service
    └── src/
        ├── config/env.ts                # Server-side secrets (never in frontend/GitHub)
        ├── middleware/                  # Rate limiter & structured error handler
        ├── routes/                      # /api/health, /api/market/*
        └── services/providers/          # UpstoxProvider, YahooProvider, ProviderRegistry
```

---

## Local Quick Start (Phase 0 Completion Test)

**Prerequisites:** Node.js `>= 20.x` and npm `>= 10.x`.

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```
2. **Create environment files (never commit `.env`):**
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
3. **Run backend and frontend locally (in two terminals):**
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
4. **Verify TypeScript & Production Builds:**
   ```bash
   npm run typecheck
   npm run build
   ```
5. **Verify PWA & Diagnostics in Browser:**
   - Open `http://localhost:5173`.
   - Confirm the IST clock & NSE/BSE session state updates live every second.
   - Click **Test Connection** / **Re-check API** to confirm frontend-to-backend health polling (`/api/health`).
   - Click **Test IndexedDB Write** and export/import a JSON backup in **Settings**.
   - Toggle **Load DEMO Test Series** to verify `lightweight-charts` pan, zoom, crosshair, series switching, and fullscreen modal.
   - Resize to mobile width (e.g., 390px) to verify bottom navigation, 12-module drawer, stacked mobile table cards, and zero horizontal overflow.

---

## GitHub Pages Deployment

1. Push this repository to GitHub (`main` branch).
2. In GitHub Repository **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. Optional: Under **Settings → Secrets and variables → Actions → Variables**, add `VITE_API_BASE_URL` pointing to your independently hosted Node.js backend HTTPS URL (e.g., Render, Railway, Fly.io, or VPS).
4. Push to `main` (or trigger `.github/workflows/deploy-pages.yml` manually). The workflow typechecks both backend and frontend, builds the PWA with the repository's base path, and publishes `frontend/dist` to GitHub Pages over HTTPS.

---

## Core Safety & Data Integrity Guarantees

- **No fabricated market data:** Missing credentials or unavailable feeds return honest `UNAVAILABLE` / `503` responses.
- **Offline safety:** The PWA Service Worker caches the application shell only and enforces `NetworkOnly` for `/api/*` routes, preventing old offline prices from ever appearing as live data.
- **Paper-first trading safety:** Default mode is strictly `PAPER TRADING`; live mode cannot be enabled without explicit broker authorization.
- **Secrets isolation:** All broker API keys and access tokens reside exclusively in `backend/.env` or server-side secret managers.
- **Update persistence:** IndexedDB uses additive versioned migrations (`india_market_workstation_db`) plus full JSON export/import backup so PWA updates never erase user data.
