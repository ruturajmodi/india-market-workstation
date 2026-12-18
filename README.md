# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 4 Complete** (11-Strategy Rule-Based Trading Signal Engine, Higher-Timeframe Resampling Confirmation, 10-Pillar Transparent Quality Scoring, 10-Gate Rejection Checklist, ATR + Structure Stop-Loss & 3-Target Planning with ₹0.05 Tick Alignment, Strictly Separated Confirmed vs. Provisional Feed & Chart Playbook Drill-Down).
> Phases 5–9 are scheduled sequentially after Phase 4 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker (`NetworkOnly` for `/api/*`), IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, reusable UI library, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:** Customizable Index Cards watchbar, FII/DII Cash Activity panel, 10-timeframe interactive chart with 12 non-reloading indicators, Market Overview, Rule-Based Commentary, Upstox v3 & Yahoo Finance delayed backend adapters.
- **Phase 2 — Sector & Stock Heatmap:** 12-sector Squarified Treemap, Sector constituent drill-down, 4-mode Stock Heatmap across 7 filters, 7 configurable Top Movers panels.
- **Phase 3 — Stock Scanner & Full Stock Analysis:** 19 predefined technical filters, custom numerical condition builder + saved scans, expandable chart with S/R overlays, Entry/Exit markers, persistent horizontal drawings, indicator settings, and risk/reward position sizing.
- **Phase 4 — Trading Signal Engine & Strategy Playbook:**
  - **11 Independent Strategies:** VWAP Rejection, VWAP Breakout, ORB Breakout, ORB Breakdown, EMA 8/13 Trend Continuation, EMA Pullback, Support Breakout, Resistance Rejection, Volume Expansion Breakout, Momentum & Relative Strength, Candlestick Reversal at Key Levels.
  - **10 Confirmation Pillars & Transparent 0–100 Quality Score:** Evaluates higher-timeframe trend (via lookahead-free candle resampling), market structure (HH/HL vs LH/LL), VWAP position, EMA alignment, volume confirmation, relative strength, S/R headroom, ATR volatility, candle confirmation, and R:R feasibility. Explicitly labeled as rule alignment — **not a probability of profit**.
  - **ATR + Structure Stop-Loss & 3 Targets:** Dynamic ATR min/max bounds combined with swing/S&R structure, rounded to NSE equity ₹0.05 tick size, with 3 targets (T1/T2/T3) calibrated to opposing S/R and liquidity zones.
  - **10 Mandatory Rejection Gates & Strict Provisional Separation:** Rejects stale data, low liquidity, extended entries, overly wide stops, inadequate R:R, opposing S/R walls, missing required volume, invalidated structure, closed live market sessions, and duplicate active signals. Confirmed opportunities are strictly separated from Provisional Early Alerts.
  - **Signal Lifecycle Feed & Chart Playbook Integration:** Dedicated tabs for **Latest Confirmed, Active Setups, Provisional Alerts, Triggered Entries, Invalidated, Completed, Rejected, and Strategy Library (11)**. Clicking any signal opens Stock Analysis on the exact timeframe with Entry, SL, and T1–T3 lines plotted on the chart.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase4.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 4: 11-Strategy Trading Signal Engine` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
