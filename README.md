# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 2 Complete** (Interactive Sector & Stock Heatmaps, Squarified Treemap, 4 Stock Viewing Modes, 7 Universe Filters, Sector Drill-Down, 7 Configurable Top Movers Panels, and Full Stock Analysis & Playbook Drill-Down with IndexedDB Watchlists).
> Phases 3–9 are scheduled sequentially after Phase 2 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker (`NetworkOnly` for `/api/*`), IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, reusable UI library, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:** Customizable Index Cards watchbar, FII/DII Cash Activity panel (official NSE + manual EOD log), 10-timeframe interactive chart with 12 non-reloading indicators, Market Overview (breadth/52W/volume/sectors/movers), Rule-Based Commentary, Upstox v3 & Yahoo Finance delayed backend adapters.
- **Phase 2 — Sector & Stock Heatmap + Stock Drill-Down:**
  - **Sector Treemap:** Squarified treemap covering **12 NSE sectors** (`NIFTY BANK`, `NIFTY IT`, `NIFTY FINANCIAL SERVICES`, `NIFTY ENERGY`, `NIFTY AUTO`, `NIFTY FMCG`, `NIFTY PHARMA`, `NIFTY METAL`, `NIFTY INFRA`, `NIFTY PSU BANK`, `NIFTY REALTY`, `NIFTY MEDIA`) with `% change`, absolute change, Relative Performance vs NIFTY 50, and Advancing/Declining counts.
  - **Sector Drill-Down:** Clicking any sector opens its full constituent stock list in a sortable table (sort by `% change`, LTP, Volume, Traded Value, Vol Ratio, RS vs NIFTY) plus Sector Top Gainers & Losers.
  - **Stock Heatmap Explorer (4 Views × 7 Filters):** Switch seamlessly between **Treemap**, **Grid**, **Bar Chart**, and **List/Table** across **NIFTY 50, NIFTY 100, NIFTY 200, NIFTY 500, F&O Stocks, Individual Sectors, and Custom Watchlists** with search and green/red intensity scaling.
  - **Configurable Top Movers Strip:** 7 horizontally scrollable panels (**Top Gainers, Top Losers, Highest Traded Volume, Highest Traded Value, Unusual Volume, Top Relative Strength, Top Relative Weakness**) with a modal to enable/disable, reorder, and set Top 5 / 8 / 10 counts.
  - **Stock Analysis Drill-Down (`StockAnalysisPage`):** Clicking any stock opens its dedicated workstation with price, interactive multi-timeframe chart, 12 indicators, Classic Pivot + Swing Support/Resistance map, honest rule-based signals, Scalping/Intraday/Swing playbooks, and working **Add to Watchlist** stored in IndexedDB.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase2.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 2: Sector & Stock Heatmap + Analysis Drill-Down` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
