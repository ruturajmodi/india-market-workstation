# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 5 Complete** (Broker-Like Paper Trading Terminal, Paper vs. Live Mode Separation, Market/Limit/SL/SL-M Order Simulation with Realistic Slippage & NSE Statutory Charges, Partial & Target-Based Exits, Risk Circuit Breakers & Emergency Kill Switch, Automated Paper Trading across all 11 Strategies, Automatic Trade Journal, and Server-Side Live Broker Architecture).
> Phases 6–9 are scheduled sequentially after Phase 5 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker, IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:** Customizable Index Cards, FII/DII flows, 10-timeframe chart with 12 non-reloading indicators, Market Overview, Rule-Based Commentary, Upstox v3 & Yahoo Finance adapters.
- **Phase 2 — Sector & Stock Heatmap:** 12-sector Squarified Treemap, Sector drill-down, 4-mode Stock Heatmap across 7 filters, 7 configurable Top Movers panels.
- **Phase 3 — Stock Scanner & Full Stock Analysis:** 19 predefined technical filters, custom rule builder + saved scans, expandable chart with S/R overlays, Entry/Exit markers, persistent horizontal drawings, indicator settings & risk sizing.
- **Phase 4 — Trading Signal Engine & Strategy Playbook:** 11 independent strategies, higher-timeframe confirmation, 10-pillar transparent quality scoring, 10-gate rejection checklist, ATR + structure ₹0.05-tick SL/T1–T3 planning.
- **Phase 5 — Positions & Paper Trading Terminal:**
  - **Trading Mode Safety:** Prominent `PAPER TRADING` / `LIVE TRADING` selector defaulting strictly to `PAPER TRADING`. Live trading remains locked until server-side broker authentication and explicit `ENABLE_LIVE_TRADING=true` are active.
  - **Positions Dashboard & Order Book:** Live MTM P&L, Avg Entry, LTP, Stop-Loss, Target 1/2/3, Trailing SL, Position Status, Modify modal, Partial/Full Exit modal, and Pending/Filled/Rejected Order Book.
  - **Realistic Order Execution:** Supports `MARKET`, `LIMIT`, `SL`, and `SL-M` orders with configurable adverse slippage (bps), ₹0.05 tick rounding, automatic target/SL exit reconciliation, and realistic Indian NSE Intraday/Delivery statutory charges (Brokerage, STT, Exchange Txn, SEBI, Stamp Duty, 18% GST).
  - **Risk Management & Emergency Kill Switch:** Enforces Max Daily Loss, Max Daily Profit Lock, Max Trades/Day, Max Open Positions, Risk Per Trade, Max Quantity, Duplicate Position/Order protection, Daily Trading Lock with explicit Manual Override, and one-click **Emergency Kill Switch** (squares off all open paper positions, cancels pending orders, engages lock, and triggers live backend emergency-cancel if connected).
  - **Automated Paper Trading (11 Strategies):** Independently toggle and configure universe, timeframe, min quality score, SL/trailing rules, target splits, max trades/day, and risk/trade per strategy; executes only when every entry & risk gate passes.
  - **Automatic Trade Journal:** Logs every full & partial exit with IST entry/exit timestamps, gross P&L, full NSE charges breakdown, net P&L, R-multiple, chart reference link, and review notes.
  - **Live Broker Architecture (`/api/broker/*`):** Server-side Upstox live adapter with zero frontend secrets, idempotent duplicate-order protection, pre-order validation, position reconciliation, and emergency cancel-all.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase5.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 5: Positions & Paper Trading Terminal` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
