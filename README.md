# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend), **Node.js + Express + TypeScript** (backend), and a serverless **Cloudflare Worker** (`worker/option-chain-worker.js`).

> **Current Status:** **Phase 8 Complete** (All 12 Application Modules Active: Verified Indian RSS News & Events across 7 Scrollable Categories, 9-Type Alert Engine with Modular In-App/Browser/Telegram/Webhook Channels, Unified 12-Area Settings Workstation & Enhanced API Health Monitoring).
> Only **Phase 9 (Final Integration, Testing & Deployment Sign-Off)** remains.

---

## Implemented Phases (0 – 8)

- **Phase 0:** React + Vite + TypeScript PWA shell, Node.js backend separation, IndexedDB + LocalStorage, IST session engine, GitHub Actions CI/CD.
- **Phase 1:** Customizable Index Cards watchbar, FII/DII Cash Activity, 10-timeframe chart with 12 non-reloading indicators, Market Overview & Rule-Based Commentary.
- **Phase 2:** 12-sector Squarified Treemap, Sector drill-down, 4-mode Stock Heatmap across 7 filters, 7 configurable Top Movers panels.
- **Phase 3:** 19 predefined technical scanner filters, custom rule builder + saved scans, expandable Stock Analysis chart with S/R lines, Signal markers, drawings & risk sizing.
- **Phase 4:** 11-strategy Trading Signal Engine, HTF confirmation, 10-pillar transparent quality scoring, 10-gate rejection checklist, ATR + structure ₹0.05-tick SL/T1–T3 planning.
- **Phase 5:** Paper vs. Live separation, realistic slippage & NSE charges, risk circuit breakers, Emergency Kill Switch, 11-strategy Auto-Paper runner, Trade Journal & live broker architecture.
- **Phase 6:** All-Stocks NSE/BSE Option Chain (210+ built-in + dynamic `NSE.json.gz` master via API or Cloudflare Worker), PCR, Max Pain, 12-preset Payoff Builder & dual-chart Option Trade Analysis.
- **Phase 7:** Non-repainting Backtesting Engine, Setup × SL/TP1/TP2/TP3/No-Touch Signal Outcome Table with MFE/MAE, Trading Analytics & Monthly P&L Calendar with verified 2026 NSE holidays.
- **Phase 8 — News, Events, Alerts & Settings:**
  - **Verified News & Events (`NewsEventsPage`, `newsService.ts`):** Scrollable 7 categories (**Stocks, Policies, RBI, Coming up, Corporate results, Economic events, Global markets**) powered by genuine official RSS feeds (RBI Press Releases & Notifications, Economic Times, Livemint Markets/Companies/News) via Backend or Cloudflare Worker. Never fabricates news; tags relevant stocks & sectors with direct links to original articles.
  - **9-Type Alert Engine & Modular Channels (`alertEngine.ts`, `AlertsManagerSection.tsx`):** Price, % Movement, Volume Surge, VWAP Breakout, ORB, EMA Crossover, Support/Resistance, Strategy Signal, and Position SL/TP alerts — delivering via **In-App Toasts + Bell Badge**, **Browser Notifications**, **Server/Worker Telegram Bot** (tokens kept strictly server-side), and **Custom Webhook**.
  - **Unified 12-Area Settings & API Health Monitor (`SettingsPage.tsx`, `ApiHealthMonitorPanel.tsx`):** Data Providers & Worker, Live Broker Connection, Watchlist Manager, Strategy & Risk Settings, Chart/Theme/Notification Preferences, Full JSON Backup Export/Import + Trade Journal CSV Export, Application Version, and Provider-level API Health Monitoring (connection status, IST update time, data delay, request status, and errors).

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase8.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 8: News, Events, Alerts & Unified Settings` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
