# India Market Intelligence & Trading Workstation (`v1.5.0` — Phase 14 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, realistic paper trading, **Combined Portfolio Backtesting**, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Current Status:** **Phases 0–14 Complete** (Combined Central-Controller Portfolio Backtesting simulating the 1-Position WAIT Rule, Daily Trade Cap, Capital Constraints, Priority Ranking, Expiry, Gaps & Costs; 13-Metric & 7-Filter Performance Analytics; and 7-Pillar Informational Paper-to-Live Readiness).
> Phases 15–17 proceed sequentially upon approval.

---

## What Was Added in Phase 14

- **Combined Portfolio Backtest Engine (`PortfolioBacktestEngine.ts`):**
  - Walks chronologically across a synchronized multi-symbol, multi-strategy timeline to simulate which signals would **actually** execute under limited capital, the **1-simultaneous-position WAIT rule**, **3-entry IST daily limit**, **daily/weekly loss circuit breakers**, **priority queue ranking**, **signal expiry**, **entry deviation & gap-past-SL rejection**, **TP1/TP2/TP3 partial exits**, **trailing stops**, **gap-through SL fills**, **session-end exit (`15:15` IST)**, **Bid/Ask spread**, **adverse slippage**, and **NSE statutory charges**.
  - Never backtests strategies independently and adds their profits; enforces zero look-ahead bias (signals evaluated strictly on bar `t` close execute on bar `>= t + 1` open).
- **13-Metric & 7-Filter Historical + Forward Analytics (`StrategyPerformancePanel.tsx`):**
  - Computes Total Trades, Wins/Losses, Win Rate, Gross Profit/Loss, Net Profit, Avg Profit/Loss, Profit Factor, Max Drawdown, Expectancy, Avg Achieved R:R, **Max Consecutive Wins & Losses**, **Average Holding Duration (minutes & bars)**, and **Brokerage & Slippage Impact** (separately & % drag).
  - Filters both Combined Portfolio Backtest and Forward Paper Trade Journal across **Strategy, Instrument, Timeframe, Date Range, Long/Short Direction, IST Trading Session, and Market Condition** (`Trending`, `Range-Bound`, `High Volatility`).
  - Persists saved portfolio backtest runs in IndexedDB (`portfolioBacktestRuns`, schema `v11`) with full JSON backup support.
- **7-Pillar Informational Paper-to-Live Readiness (`PaperToLiveReadinessPanel.tsx`):**
  - Evaluates Adequate Trade Sample, Forward-Testing Duration, Net Expectancy After Costs, Drawdown Control, Execution Reliability, Strategy Consistency, and Risk-Control Integrity — strictly informational only, with live automation remaining locked until Phase 16.

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase14.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 14: Combined Portfolio Backtesting, Analytics & Live Readiness` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
