# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend) and **Node.js + Express + TypeScript** (backend).

> **Current Status:** **Phase 1 Complete** (Main Market Dashboard, Live/Delayed Market Adapters, Customizable Index Cards, FII/DII Panel, 10-Timeframe Interactive Chart with 12 Non-Reloading Indicators, Market Breadth/Sectors Overview & Rule-Based Market Commentary).
> Phases 2–9 are scheduled sequentially after Phase 1 verification.

---

## Implemented Phases

- **Phase 0 — Foundation & Architecture:** Frontend/Backend separation, PWA manifest & service worker (`NetworkOnly` for `/api/*`), IndexedDB + LocalStorage persistence with JSON backup/restore, IST session engine, reusable UI library, GitHub Actions CI/CD.
- **Phase 1 — Main Market Dashboard & Markets Directory:**
  - **Index Cards Watchbar:** Horizontally scrollable cards for `NIFTY 50`, `BANK NIFTY`, `SENSEX`, `FINNIFTY`, `MIDCAP NIFTY`, `INDIA VIX`, `GIFT NIFTY` with value, absolute/% change, market status, IST timestamp, intraday SVG sparkline, and **Add / Edit / Remove / Reorder** modal persisted in IndexedDB.
  - **FII/DII Cash Panel:** Daily FII/DII buy/sell/net cash flows, 5-session cumulative trend comparison, visual flow bars, official NSE endpoint integration, and manual verified EOD logging into IndexedDB with strict source labeling (`OFFICIAL NSE`, `VERIFIED EOD LOG`, `DEMO`, `UNAVAILABLE`).
  - **Main Interactive Market Chart:** `lightweight-charts` v4 supporting Candlestick, Line, Area, Volume, all 10 timeframes (`1m`, `3m`, `5m`, `15m`, `30m`, `1h`, `4h`, `1D`, `1W`, `1M`), crosshair OHLCV legend, pan/zoom, fullscreen expansion, and **12 live-toggleable indicators without chart reload**: `VWAP (IST)`, `EMA 8`, `EMA 13`, `EMA 20`, `EMA 50`, `EMA 200`, `RSI (14)`, `MACD (12,26,9)`, `Supertrend (10,3)`, `Bollinger Bands (20,2)`, `Volume`, `ATR (14)`.
  - **Market Overview Panels:** Advance/Decline ratio, visual breadth bar, 52-week highs/lows, intraday new highs/lows, tracked volume, sectoral performance grid, and major market movements.
  - **Rule-Based Market Commentary:** Deterministic observations generated strictly from loaded VWAP, EMA, RSI, VIX, breadth, sector, and FII/DII metrics — never treated as trading signals.
  - **Backend Market Providers:** Implemented Upstox API v3 (`/v3/market-quote/quotes`, `/v3/historical-candle`, intraday merge) and supplementary delayed Yahoo Finance (`v8/finance/chart`, strictly tagged `DELAYED`).
  - **Explicit DEMO Preview Mode:** Opt-in toggle with visible amber warning banner so all Phase 1 charts, indicators, and dashboards can be verified even before configuring live broker credentials.

---

## Local Quick Start

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```
2. **Configure environment variables (keep secrets outside GitHub):**
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
   - For **live NSE/BSE data**, add `UPSTOX_API_KEY` and `UPSTOX_ACCESS_TOKEN` in `backend/.env`.
   - For **free supplementary delayed testing (~15 min delay)**, set `ENABLE_YAHOO_FALLBACK=true` and `DEFAULT_DATA_PROVIDER=yahoo` in `backend/.env`.
3. **Run locally:**
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
4. **Typecheck & Production Build:**
   ```bash
   npm run typecheck
   npm run build
   ```

---

## Updating Your GitHub Repository (GitHub Desktop)

1. Extract `india-market-workstation-phase1.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. In GitHub Desktop, write `Phase 1: Main Market Dashboard & Providers` in the commit summary, click **Commit to main**, then click **Push origin**.
4. GitHub Actions will automatically typecheck, build, and deploy the updated PWA to GitHub Pages.
