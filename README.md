# India Market Intelligence & Trading Workstation (`v1.0.0`)

A personal-use, fast, responsive, installable **Progressive Web App (PWA)** and modular full-stack Indian stock market intelligence, technical analysis, F&O option chain, paper trading, and quantitative backtesting workstation.

Built with **React 18 + Vite 5 + TypeScript 5** (`frontend/`), **Node.js + Express + TypeScript** (`backend/`), and an optional zero-cost serverless **Cloudflare Worker** (`worker/option-chain-worker.js`) for live All-Stocks NSE/BSE Option Chains, verified RSS news, and Telegram alerts.

---

## Complete Feature Matrix (All 12 Modules Live)

| # | Module | Key Capabilities |
| :- | :--- | :--- |
| 1 | **Dashboard** | Scrollable customizable Index Cards (`NIFTY 50`, `BANK NIFTY`, `SENSEX`, `FINNIFTY`, `MIDCAP NIFTY`, `INDIA VIX`, `GIFT NIFTY`), FII/DII Cash Panel (NSE + manual EOD log), 10-timeframe chart with 12 non-reloading indicators, Market Breadth/Sectors Overview & Rule-Based Commentary |
| 2 | **Markets** | Sortable NSE/BSE broad & sectoral index directory with one-click chart launch & live IST trading session telemetry |
| 3 | **Heatmap** | 12-sector Squarified Treemap, Sector constituent drill-down, 4-mode Stock Heatmap (`Treemap / Grid / Bars / Table`) across 7 filters & 7 configurable Top Movers strips |
| 4 | **Stock Scanner** | 19 predefined technical filters (VWAP, EMA 8/13/20/50, ORB, Volume, RSI, RS, S/R, Candlesticks), Custom Numerical Rule Builder & Saved Scans in IndexedDB |
| 5 | **Stock Analysis** | Dedicated symbol workstation with expandable chart, S/R price lines, Signal markers, persistent horizontal drawing lines, Indicator Settings, Scalping/Intraday/Swing Playbooks, Risk/Reward Sizer, Verified RSS News, Option Chain jump & Watchlists |
| 6 | **Trading Signals** | 11 independent strategies, lookahead-free Higher-Timeframe confirmation, 10-pillar transparent Quality Score (0–100, never win probability), 10-gate rejection checklist, ATR + structure ₹0.05-tick SL/T1–T3, strictly separated Confirmed vs. Provisional feeds |
| 7 | **Positions (Paper & Live)** | Paper-first default (`LIVE` locked until backend auth + explicit opt-in), Market/Limit/SL/SL-M simulation with adverse slippage & NSE statutory charges, Partial & Target exits, Risk Circuit Breakers, Emergency Kill Switch, 11-strategy Auto-Paper runner, Automatic Trade Journal & Server-side Upstox Live Broker adapter |
| 8 | **Options** | All-Stocks NSE/BSE Option Chain (210+ built-in + dynamic `NSE.json.gz` discovery via Backend API or Cloudflare Worker), PCR, exact Max Pain, OI buildup/unwinding, 12-preset Strategy Builder + Expiry/T+0 Payoff Graph & dual-chart Option Trade Analysis |
| 9 | **Backtesting** | Non-repainting 11-strategy engine (bar `i` close → bar `i+1` open + slippage), Conservative SL-First simultaneous intrabar resolution, all 11 performance metrics, Equity Curve & Setup × `SL first / TP1 / TP2 / TP3 / No touch` Signal Outcome Table with MFE/MAE |
| 10 | **News & Events** | Verified Indian RSS News across 7 scrollable categories (`Stocks`, `Policies`, `RBI`, `Coming up`, `Corporate results`, `Economic events`, `Global markets`) + 9-type Alert Engine with In-App, Browser, Telegram & Webhook channels |
| 11 | **Analytics** | Paper Journal & Saved Backtest analytics: Daily/Weekly/Monthly P&L, Equity Curve & Max Drawdown, Strategy/Symbol/Long-Short/IST Time-of-Day breakdowns, R-Distribution & Monthly P&L Calendar with verified 2026 official NSE Holidays |
| 12 | **Settings & QA** | Data Providers & Worker config, Live Broker status, Watchlist Manager, Strategy/Risk settings, Theme/Chart/Notification prefs, Full JSON Backup Export/Import, Trade Journal CSV export, API Health Monitor & Phase 9 Automated QA Suite |

---

## Quick Start — Option A: GitHub Pages (GitHub Desktop — No Terminal Required)

1. Open **GitHub Desktop** and point to your repository folder (or create a new public repo named `india-market-workstation`).
2. Copy all files from the extracted `india-market-workstation` folder into your repo folder (including `.github/workflows/deploy-pages.yml`).
3. Commit to `main` and click **Push origin**.
4. On GitHub.com, go to **Settings → Pages → Source** and choose **GitHub Actions**.
5. Open the **Actions** tab and wait ~2 minutes for **Typecheck & Build Backend**, **Typecheck, Test & Build Frontend PWA**, and **Deploy to GitHub Pages** to turn green.
6. Open your live URL `https://YOUR-USERNAME.github.io/india-market-workstation/` in Chrome (Android or Desktop) and tap **Install App** to install as a standalone PWA.

---

## Quick Start — Option B: Local Development (Windows / macOS / Linux)

**Prerequisites:** Node.js `>= 20.x` and npm `>= 10.x`.

```bash
# 1. Install frontend & backend dependencies
npm run install:all

# 2. Create local environment files (NEVER commit .env to GitHub)
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 3. Verify TypeScript, Automated Vitest Suite & Production Builds
npm run typecheck
npm run test
npm run build

# 4. Run Backend (Terminal 1) and Frontend (Terminal 2)
npm run dev:backend
npm run dev:frontend
```

Open **`http://localhost:5173`** in your browser.

---

## Documentation Index

- **[Architecture Overview](docs/ARCHITECTURE.md)** — Frontend/Backend/Worker separation, IndexedDB v8 schema, quantitative engines, and PWA caching rules.
- **[Environment Variables Reference](docs/ENVIRONMENT_VARIABLES.md)** — Every frontend, backend, GitHub Actions, and Cloudflare Worker variable.
- **[API & Cloudflare Worker Configuration Guide](docs/API_CONFIGURATION_GUIDE.md)** — Step-by-step setup for Upstox API, Yahoo Finance delayed mode, Cloudflare Worker (All-Stocks Option Chain + RSS News + Telegram), and Live Broker safety.
- **[Troubleshooting Guide](docs/TROUBLESHOOTING.md)** — Solutions for common CI, CORS, token expiry, PWA cache, and data backup issues.
- **[Phase 9 QA & Acceptance Report](docs/PHASE9_QA_REPORT.md)** — Automated test coverage and final acceptance matrix.
