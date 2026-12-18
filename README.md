# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend), **Node.js + Express + TypeScript** (backend), and a serverless **Cloudflare Worker** (`worker/option-chain-worker.js`).

> **Current Status:** **Phase 7 Complete** (Non-Repainting 11-Strategy Backtesting Engine, Setup × SL/TP1/TP2/TP3/No-Touch Signal Outcome Table with MFE/MAE & Conservative Intrabar Resolution, Trading Analytics across Daily/Weekly/Monthly/Strategy/Symbol/Long-Short/Time-of-Day/R-Distribution, Equity Curve & Monthly P&L Calendar with Verified Official 2026 NSE Holidays).
> Phases 8–9 are scheduled sequentially after Phase 7 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker, IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:** Customizable Index Cards, FII/DII flows, 10-timeframe chart with 12 non-reloading indicators, Market Overview, Rule-Based Commentary, Upstox v3 & Yahoo Finance adapters.
- **Phase 2 — Sector & Stock Heatmap:** 12-sector Squarified Treemap, Sector drill-down, 4-mode Stock Heatmap across 7 filters, 7 configurable Top Movers panels.
- **Phase 3 — Stock Scanner & Full Stock Analysis:** 19 predefined technical filters, custom rule builder + saved scans, expandable chart with S/R overlays, Entry/Exit markers, persistent horizontal drawings, indicator settings & risk sizing.
- **Phase 4 — Trading Signal Engine & Strategy Playbook:** 11 independent strategies, higher-timeframe confirmation, 10-pillar transparent quality scoring, 10-gate rejection checklist, ATR + structure ₹0.05-tick SL/T1–T3 planning.
- **Phase 5 — Positions & Paper Trading Terminal:** Paper vs. Live separation, Market/Limit/SL/SL-M order simulation with slippage & NSE charges, risk circuit breakers, Emergency Kill Switch, 11-strategy Auto-Paper runner, Trade Journal & live broker architecture.
- **Phase 6 — Options & Option Chain (All NSE/BSE F&O Stocks):** 210+ built-in F&O underlyings + dynamic Upstox `NSE.json.gz` discovery via Backend API or Cloudflare Worker, PCR, Max Pain, OI buildup, 12-preset Payoff Builder & dual-chart Option Trade Analysis.
- **Phase 7 — Backtesting, Signal Outcomes & Trading Analytics:**
  - **Non-Repainting Backtesting (`BacktestingPage`, `backtestEngine.ts`):** Select any of the 11 strategies (or combined matrix), Stock/Index, Date Range, Timeframe, Entry Filters, ATR Stop-Loss, TP1/TP2/TP3 ladder, Trailing SL, NSE Statutory Costs, and Slippage. Strictly evaluates signals on bar `i` close and enters on bar `i+1` open + slippage (zero look-ahead bias).
  - **Signal Outcome Table (`SignalOutcomeTable.tsx`):** Aggregated **Setup | Signal | SL first | TP1 | TP2 | TP3 | No touch** matrix plus full per-signal log recording Symbol, Strategy, Timeframe, IST Date/Time, Entry, SL, Targets, **MFE**, **MAE**, and Final Outcome. Defaults to **Conservative SL-First** whenever SL and TP touch within the same candle range.
  - **Trading Analytics (`AnalyticsPage`, `analyticsEngine.ts`):** Works seamlessly on your **Paper Trade Journal** or any **Saved Backtest Run** — displaying Daily/Weekly/Monthly P&L, interactive Equity Curve & Drawdown, Strategy-wise, Symbol-wise, Long vs. Short, IST Time-of-Day performance, Win/Loss R-Distribution, and Risk/Reward Expectancy.
  - **P&L Calendar (`PnlCalendarPanel.tsx`):** Interactive monthly calendar highlighting Profitable Days, Losing Days, verified official 2026 NSE Trading Holidays, Weekly Offs (Sat/Sun), Monthly Totals, and clickable day trade drill-down.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase7.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, commit with summary `Phase 7: Backtesting, Signal Outcomes & Trading Analytics` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions to build and deploy your updated PWA.
