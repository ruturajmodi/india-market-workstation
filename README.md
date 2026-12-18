# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 3 Complete** (Multi-Factor Stock Scanner with all 19 Predefined Filters, Custom Numerical Condition Builder, Saved Scans in IndexedDB, Full Stock Analysis Workstation with Expandable Chart, S/R Lines, Signal Markers, Persistent Horizontal Drawing Lines, Indicator Parameter Settings & Risk/Reward Position Sizing).
> Phases 4–9 are scheduled sequentially after Phase 3 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker (`NetworkOnly` for `/api/*`), IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, reusable UI library, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:** Customizable Index Cards watchbar, FII/DII Cash Activity panel, 10-timeframe interactive chart with 12 non-reloading indicators, Market Overview (breadth/52W/volume/sectors/movers), Rule-Based Commentary, Upstox v3 & Yahoo Finance delayed backend adapters.
- **Phase 2 — Sector & Stock Heatmap:** 12-sector Squarified Treemap, Sector constituent drill-down, 4-mode Stock Heatmap (Treemap/Grid/Bars/Table) across 7 filters, 7 configurable Top Movers panels.
- **Phase 3 — Stock Scanner & Full Stock Analysis:**
  - **19 Predefined Technical Scanner Filters:** Price Above/Below VWAP, Pullback to VWAP, EMA 8/13 Bullish & Bearish Crossovers, EMA 20/50 Crossover, EMA Rejection, ORB Breakout & Breakdown, Volume Expansion, Unusual Volume, RSI Strength & Weakness, Relative Strength & Weakness vs NIFTY 50, Support Breakdown, Resistance Breakout, Bullish & Bearish Candlestick Patterns — with live match counts and `Match ALL` / `Match ANY` modes.
  - **Scanner Controls & Custom Conditions:** Universe, Sector, F&O-only, Price Range, Volume / Volume Ratio, `% Change`, Timeframe (`1m`–`1M`), Watchlist filter, plus an `AND`/`OR` Custom Condition Builder with persistent Saved Scans in IndexedDB (`customScans` store).
  - **Full Stock Analysis Workstation:** Dedicated symbol view with LTP, movement, volume, estimated market cap, interactive fullscreen chart with **S/R horizontal overlays**, **Entry/Exit signal markers**, **persistent user-drawn horizontal price lines** (`chartDrawings` store), **customizable indicator settings**, **Scalping/Intraday/Swing playbooks**, **Risk/Reward & Position Sizing calculator**, honest **News & Events** links, and **Watchlist management**.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase3.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 3: Stock Scanner & Full Stock Analysis` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
