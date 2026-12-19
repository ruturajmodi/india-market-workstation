# India Market Intelligence & Multi-Strategy Automated Trading Workstation (`v2.0.0`)

A personal-use, fast, responsive, installable **Progressive Web App (PWA)** and modular full-stack Indian stock market intelligence, F&O option chain, realistic paper trading, combined portfolio backtesting, secure multi-broker API, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Release Status:** **All 17 Phases Complete (`v2.0.0` Final Release)** — 13 Primary Navigation Modules, 10-Item Auto Trading Submenu, 8 Simultaneous Multi-Strategy Families, Single Authoritative Central Execution Controller (WAIT Policy), Upstox v2/v3 + FYERS v3 Broker Adapters, Controlled Live Preparation (Disabled by Default), and Automated CI Coverage for All 16 Critical Test Scenarios.

---

## Complete Module Map (13 Modules)

1. **Dashboard:** Customizable Index Cards, FII/DII Cash Activity + manual EOD log, 10-timeframe chart with 12 non-reloading indicators, Market Overview & Rule-Based Commentary.
2. **Markets:** Broad & sectoral NSE/BSE directory with direct chart launch & IST sessions.
3. **Heatmap:** 12-sector Squarified Treemap, sector drill-down, 4-mode Stock Heatmap across 7 filters & 7 Top Movers strips.
4. **Stock Scanner:** 19 predefined technical filters, custom numerical rule builder & saved scans.
5. **Stock Analysis:** Expandable chart with S/R overlays, signal markers, persistent drawings, playbooks, risk sizer, verified RSS news & option chain jump.
6. **Trading Signals:** 11-strategy quantitative signal engine, HTF confirmation, 10-pillar score, 10-gate rejection audit & Confirmed vs. Provisional separation.
7. **Auto Trading (10-Item Submenu — Phases 10–16):**
   - `1. Auto Trading Dashboard` · `2. Strategy Configuration (8 Families + 9:30–9:35 ORB)` · `3. Entry & Exit Rules (12-Point Validator)` · `4. Capital & Trade Allocation (Equity + Options Premium Sizing)` · `5. Risk Management` · `6. Active Automated Trades (Paper Simulation)` · `7. Trade Priority Queue (10-Factor Weights + Atomic Execution Lock)` · `8. Execution History (Decisions, 14-State Lifecycle, Order Book)` · `9. Strategy Performance (Combined Portfolio Backtesting + 13 Metrics & 7 Filters)` · `10. Paper-to-Live Readiness (7 Pillars + Controlled Live Environment)`.
8. **Positions:** Paper vs. Live terminal, manual order ticket, risk circuit breakers, Kill Switch, Trade Journal & Phase 15 Multi-Broker Console (Upstox + FYERS).
9. **Options:** All-Stocks NSE/BSE Option Chain (210+ built-in + dynamic `NSE.json.gz` via Backend or Cloudflare Worker), PCR, Max Pain, 12-preset Payoff Builder & dual-chart Option Trade Analysis.
10. **Backtesting:** Non-repainting single-instrument backtester & Setup × `SL/TP1/TP2/TP3/No-Touch` Signal Outcome Table with MFE/MAE.
11. **News & Events:** Verified official Indian RSS News across 7 scrollable categories + 9-type Alert Engine (In-App, Browser, Server Telegram, Webhook).
12. **Analytics:** Daily/Weekly/Monthly P&L, Equity Curve, Strategy/Symbol/Long-Short/IST Time-of-Day breakdowns, R-Distribution & Monthly P&L Calendar with 18 official 2026 NSE holidays.
13. **Settings & Final QA:** Data Providers & Worker, Live Broker, Watchlists, Strategies/Risk, Theme/Charts/Notifications, Full JSON Backup Export/Import + CSV Export, API Health Monitor, **Final QA & 16 Scenarios (v2.0)**, and System Diagnostics.

---

## Core Automation Operating Policy (WAIT)

- **One Authoritative Controller:** All 8 strategies scan simultaneously, but every entry routes through ONE `CentralExecutionController` protected by an atomic `ExecutionLockManager`.
- **Default Limits:** Max **1 simultaneous open position**, max **3 completed entries per IST exchange session**, separated Capital Allocation % (`50%`) vs. Risk % (`1%`), and **WAIT policy** (stronger new signals wait in the ranked Priority Queue and never replace an active open trade).
- **Safety Default:** Paper Trading is always active by default; Controlled Live Mode stays disabled (`enabled: false`, `ENABLE_LIVE_TRADING=false`) until explicitly activated with Broker Account ID confirmation, all 5 SEBI/exchange compliance acknowledgements, and 12-point pre-entry live validation.

---

## Deployment & Rollback Quick Guide

### Deploy via GitHub Desktop (Zero Terminal)
1. Extract `india-market-workstation-v2.0.0-final.zip` and copy all files inside `india-market-workstation` into your GitHub Desktop repository folder (replace existing files).
2. Commit to `main` and click **Push origin**.
3. Verify GitHub **Actions** runs all 3 jobs (**Backend Typecheck/Build**, **Frontend Typecheck/Vitest/PWA Build**, **Deploy to GitHub Pages**) cleanly.
4. Open your deployed HTTPS URL on Desktop & Android Chrome → install as PWA → run **Settings → Final QA & 16 Scenarios (v2.0)**.

### Local Development
```bash
npm run install:all
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
npm run typecheck
npm run test
npm run build
npm run dev:backend   # Terminal 1
npm run dev:frontend  # Terminal 2
```

### Rollback
In **GitHub Desktop → History**, right-click the commit → **Revert changes in commit** → **Push origin** (or run `git revert HEAD && git push origin main`). Always export a JSON backup from **Settings → Backup, Export & Version** before rolling back.

---

## Documentation Index
- [`docs/PHASE17_FINAL_RELEASE_REPORT.md`](docs/PHASE17_FINAL_RELEASE_REPORT.md) — Complete Phase 17 audit, 16-scenario verification, security audit, broker status, backup/recovery & sign-off.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Full-stack architecture, central execution pipeline & IndexedDB v12 schema.
- [`docs/ENVIRONMENT_VARIABLES.md`](docs/ENVIRONMENT_VARIABLES.md) — Frontend, Backend (Upstox, FYERS, Telegram, Live Lock) & Cloudflare Worker variables.
- [`docs/API_CONFIGURATION_GUIDE.md`](docs/API_CONFIGURATION_GUIDE.md) — Upstox, FYERS, Yahoo delayed & Cloudflare Worker setup.
- [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) — Common CI, CORS, OAuth, PWA update, backup & rollback solutions.
