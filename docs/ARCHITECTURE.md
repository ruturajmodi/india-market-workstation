# Workstation Architecture (Phases 0 – 7)

## 1. Backtesting Engine (`frontend/src/utils/backtestEngine.ts`)
- **Zero Look-Ahead / Non-Repainting Protocol:**
  1. Indicators (IST VWAP, EMA 8/13/20, RSI 14, ATR 14, Supertrend 10/3, trailing 20-bar volume average, causal IST Opening Range) are evaluated strictly using bars `0..i`.
  2. Valid triggers on bar `i` close execute entry on bar `i + 1` open plus adverse slippage rounded to NSE `₹0.05` tick size.
  3. Simultaneous SL/TP intrabar touches default strictly to **Conservative SL-First** (`CONSERVATIVE_SL_FIRST`), never assuming a favourable intrabar sequence when tick data is unavailable.
- Calculates Total/Winning/Losing Trades, Win Rate, Net P&L, Profit Factor, Avg R:R, Max Drawdown (₹ & %), Avg Profit/Loss, Expectancy (₹ & R), MFE/MAE, and Setup × Outcome matrices.

## 2. Analytics & P&L Calendar Engine (`frontend/src/utils/analyticsEngine.ts`)
- Consumes normalized `AnalyticsTradeRecord[]` from either IndexedDB `tradeJournal` or saved `backtestRuns`.
- Aggregates Daily, Weekly (ISO week), and Monthly P&L, Equity Curve, Strategy/Symbol/Long-Short/IST Time-of-Day breakdowns, R-multiple distribution, and Monthly P&L Calendars integrated with verified 2026 official NSE Holidays (`frontend/src/config/marketHours.ts`).

## 3. Persistence Schema (`india_market_workstation_db`, v7)
- Non-destructive v6 -> v7 migration adds `backtestRuns` store (included in full JSON Backup Export/Import).
