# Workstation Architecture (`v1.5.0` — Phase 14 Portfolio Backtesting & Analytics)

## 1. Combined Portfolio Backtesting Architecture (`PortfolioBacktestEngine.ts`)
- Precomputes strictly causal per-symbol indicators (`VWAP`, `EMA 8/13/20`, `RSI 14`, `ATR 14`, `Supertrend 10/3`, trailing 20-bar volume, `9:30–9:35` IST ORB, and causal market regime).
- Walks chronologically across a unified timestamp timeline enforcing the **exact central controller rules** (1 simultaneous open position under WAIT policy, 3 daily entries/IST session, live capital & risk sizing, daily/weekly loss locks, priority ranking, expiry, entry deviation, gap handling, partial TP exits, trailing stops, spread, slippage & NSE statutory charges).
- Prevents look-ahead bias (`entryTime > signalTime` strictly on every executed trade) and avoids naive addition of independent strategy profits.

## 2. Persistence Schema (`india_market_workstation_db`, v11 — 18 Object Stores)
Non-destructively migrates `v10 → v11` by adding `portfolioBacktestRuns`, included in full JSON Backup Export/Import.
