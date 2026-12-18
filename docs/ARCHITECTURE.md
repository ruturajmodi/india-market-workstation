# Workstation Architecture (Phases 0 – 4)

## 1. Pure Quantitative Engines (`frontend/src/utils/`)
- `indicators.ts`: VWAP (IST), EMA (8/13/20/50/200), Wilder RSI, MACD, Wilder ATR, Supertrend, Bollinger Bands.
- `scannerEngine.ts`: 19 predefined technical scanner filters, candlestick patterns, IST Opening Range (ORH/ORL), custom conditions, and non-repainting chart markers.
- `signalEngine.ts`: Independently testable Phase 4 rule-based engine implementing all 11 strategies, higher-timeframe candle resampling, market structure detection, 10-pillar confirmation scoring (0–100), 10-gate rejection checklist, ATR+structure ₹0.05-tick SL/T1–T3 calculator, and signal lifecycle reconciliation (`CONFIRMED`, `PROVISIONAL`, `TRIGGERED`, `INVALIDATED`, `COMPLETED`, `REJECTED`).
- `stockAnalysisEngine.ts`: Classic Floor Pivots, 60-bar Swing S/R, and Scalping/Intraday/Swing playbooks.
- `treemapLayout.ts` & `heatmapAnalytics.ts`: Squarified Treemap geometry and Top Movers ranking.

## 2. Persistence Schema (`india_market_workstation_db`, v4)
- Additive non-destructive v3 -> v4 migration preserves all existing user data and adds:
  - `tradingSignals`: Persisted tracked signals across `CONFIRMED`, `TRIGGERED`, `INVALIDATED`, and `COMPLETED` lifecycle states, fully backed up via JSON Export/Import.
