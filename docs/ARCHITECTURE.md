# Workstation Architecture (Phase 0 + Phase 1)

## 1. Frontend / Backend Separation
- **Frontend (`frontend/`)**: React 18 + Vite 5 + TypeScript 5 PWA. Contains zero API secrets.
- **Backend (`backend/`)**: Express + TypeScript Node.js proxy with `helmet`, `cors`, `express-rate-limit`, and `node-cache`.

## 2. Backend Market Data Endpoints (Phase 1)
- `GET /api/health` — Backend status, cache statistics, and provider configuration health.
- `GET /api/market/providers` — Provider availability & freshness capabilities.
- `GET /api/market/quote/:symbol?provider=` — Single normalized quote.
- `GET /api/market/quotes?symbols=A,B,C&provider=` — Batch normalized quotes with sparklines where available.
- `GET /api/market/candles/:symbol?timeframe=5m&provider=` — OHLCV candles across 10 timeframes (`1m` to `1M`).
- `GET /api/market/overview?provider=` — Market breadth, extremes, volume, sectoral performance, and major moves.
- `GET /api/market/fii-dii` — Official NSE provisional cash FII/DII endpoint with honest `UNAVAILABLE` fallback.

## 3. Pure Quantitative & Intelligence Modules (`frontend/src/utils/`)
- `indicators.ts`: Pure deterministic implementations of IST session-resetting VWAP, EMA (8/13/20/50/200), Wilder RSI(14), MACD(12,26,9), Wilder ATR(14), Supertrend(10,3), and Bollinger Bands(20,2).
- `marketCommentary.ts`: Deterministic rule-based market commentary derived exclusively from loaded market metrics.
- `demoMarketData.ts`: Opt-in synthetic dataset strictly tagged `DEMO` for UI/calculation testing without live broker credentials.

## 4. Persistence Schema (`india_market_workstation_db`, v2)
- Additive v1 -> v2 IndexedDB migration preserves all existing user records and adds:
  - `indexCards`: Customizable/reordered index watchbar cards.
  - `fiiDiiEntries`: User-verified official EOD FII/DII cash records.
