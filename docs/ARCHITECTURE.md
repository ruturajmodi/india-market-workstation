# Workstation Architecture (Phase 0 + Phase 1 + Phase 2)

## 1. Backend Market Data Endpoints
- `GET /api/health` — Backend status, cache statistics, and provider health.
- `GET /api/market/providers` — Provider availability & freshness capabilities.
- `GET /api/market/quote/:symbol?provider=` — Single normalized quote.
- `GET /api/market/quotes?symbols=A,B,C&provider=` — Batch normalized quotes.
- `GET /api/market/candles/:symbol?timeframe=5m&provider=` — OHLCV candles across 10 timeframes (`1m` to `1M`).
- `GET /api/market/overview?provider=` — Breadth, 52W extremes, volume, sectoral performance, and major moves.
- `GET /api/market/heatmap?provider=` — Chunked multi-stock fetch across 12 NSE sectors & 60 NSE stocks with computed relative strength, traded value (₹ Cr), unusual volume ratio, and sector breadth.
- `GET /api/market/fii-dii` — Official NSE provisional cash FII/DII endpoint with honest `UNAVAILABLE` fallback.

## 2. Pure Calculation & Layout Modules (`frontend/src/utils/`)
- `indicators.ts`: VWAP (IST), EMA (8/13/20/50/200), Wilder RSI(14), MACD(12,26,9), Wilder ATR(14), Supertrend(10,3), Bollinger Bands(20,2).
- `treemapLayout.ts`: Pure Bruls-Huizing-van Wijk Squarified Treemap layout in percentage coordinates + institutional green/red color intensity scale.
- `heatmapAnalytics.ts`: Universe/sector/watchlist/search filtering and 7 Top Movers ranking engines.
- `stockAnalysisEngine.ts`: Classic Floor Pivot & 60-bar Swing Support/Resistance calculator, technical snapshot, honest rule-based signal check, and ATR-calibrated Scalping/Intraday/Swing playbooks.
- `marketCommentary.ts`: Rule-based market overview commentary.
- `demoMarketData.ts`: Opt-in `DEMO`-tagged dataset covering indices, 12 sectors, and 60 NSE stocks.
