# Workstation Architecture (Phase 0 + Phase 1 + Phase 2 + Phase 3)

## 1. Backend Market Data Endpoints
- `GET /api/health` — Backend status, cache statistics, and provider health.
- `GET /api/market/providers` — Provider availability & freshness capabilities.
- `GET /api/market/quote/:symbol?provider=` — Single normalized quote.
- `GET /api/market/quotes?symbols=A,B,C&provider=` — Batch normalized quotes.
- `GET /api/market/candles/:symbol?timeframe=5m&provider=` — OHLCV candles across 10 timeframes (`1m` to `1M`).
- `GET /api/market/overview?provider=` — Breadth, 52W extremes, volume, sectoral performance, and major moves.
- `GET /api/market/heatmap?provider=` — 12 NSE sectors & 64 NSE stocks with relative strength, traded value, and unusual volume ratios.
- `GET /api/market/scanner?timeframe=5m&symbols=...&provider=` — Rate-limit-safe concurrent quote + candle dataset for multi-factor stock scanning.
- `GET /api/market/fii-dii` — Official NSE provisional cash FII/DII endpoint with honest `UNAVAILABLE` fallback.

## 2. Pure Calculation & Scanner Modules (`frontend/src/utils/`)
- `indicators.ts`: VWAP (IST), EMA (8/13/20/50/200), Wilder RSI, MACD, Wilder ATR, Supertrend, Bollinger Bands.
- `scannerEngine.ts`: Deterministic evaluator for all 19 predefined scanner filters, candlestick pattern detectors (Engulfing, Hammer, Shooting Star, Marubozu, 3-bar reversal), IST Opening Range (ORH/ORL), custom condition evaluator, and non-repainting chart Entry/Exit signal markers.
- `stockAnalysisEngine.ts`: Classic Floor Pivot & Swing S/R levels, technical snapshot, rule-based signals, and ATR-calibrated Scalping/Intraday/Swing playbooks.
- `treemapLayout.ts` & `heatmapAnalytics.ts`: Squarified treemap geometry, color intensity scaling, universe filters, and Top Movers ranking.

## 3. Persistence Schema (`india_market_workstation_db`, v3)
- Additive non-destructive v2 -> v3 migration preserves all user data and adds:
  - `chartDrawings`: User-drawn horizontal Support, Resistance, Alert, and Custom price lines per symbol.
  - `customScans`: Saved user scanner presets (predefined filters + custom conditions + universe).
