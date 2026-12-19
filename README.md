# India Market Intelligence & Trading Workstation (`v1.3.0` — Phase 12 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, paper trading, backtesting, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Current Status:** **Phases 0–12 Complete** (Advanced Risk & Capital Allocation, Equity & Actual-Premium Options Position Sizing, Exchange-Session Daily & Weekly Loss Limits, 10-Factor Configurable Priority Engine, Pre-Execution Queue Revalidation, and Dedicated Atomic Execution Lock).
> Phases 13–17 proceed sequentially upon approval.

---

## What Was Added in Phase 12

- **Advanced Capital Allocation & Equity/Options Position Sizing (`CapitalAllocationManager.ts`, `CapitalAllocationPanel.tsx`):**
  - Editable central capital settings (`₹20,000` capital, `50%` max allocation, `1%` risk per trade, `₹1,000` daily loss, `₹2,500` weekly loss, `1` max simultaneous position, `3` max daily entries, `50%` max instrument exposure, other reserves, and restricted instruments).
  - Exact formula: `Available Capital = Total Capital − Reserved Capital (open positions + pending orders) − Other Required Reserves` (waiting queued signals never reserve capital).
  - **Options Premium Risk Sizing:** Calculates risk strictly from **actual option premium, stop-loss premium, lot size, and statutory charges** — never assuming underlying index SL points equal option risk. Rounds down to valid lot sizes and **rejects the trade** if 1 minimum lot exceeds configured risk.
  - **Weekly Loss Guard:** Tracks realized net P&L across the IST exchange ISO week and halts new entries if `maxWeeklyLossRs` is breached.
- **Exchange-Session Daily Trade Limit (`DailyTradeLimitManager.ts`):** Deduplicates multiple partial fills on the same `clientOrderId`, excludes partial exits & cancelled orders, reserves capacity for pending orders, detects uncertain/unreconciled orders, and persists daily history.
- **Configurable 10-Factor Signal Priority Engine & Queue Revalidation (`SignalPriorityEngine.ts`, `PriorityQueuePanel.tsx`):**
  - Scores 10 orthogonal factors without double-counting correlated indicators: Confirmation Strength, Trend Alignment, Volume Confirmation, Market Structure, Entry Quality, Risk-Reward Ratio, Stop-Loss Distance, Execution Cost Impact, Signal Freshness, and Strategy Historical Performance (active only when `>= 5` closed trades exist).
  - Strictly revalidates queued signals immediately before execution — rejecting expired, deviated (`> maxEntryDeviationPct`), SL-breached, or T1-passed signals and executing at most ONE eligible trade.
- **Dedicated Atomic Execution Lock (`ExecutionLockManager.ts`):** Enforces 7 mandatory pre-checks before granting an execution lock, prevents multi-strategy race conditions, and blocks further entries whenever execution state is uncertain until reconciliation completes.

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase12.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 12: Advanced Risk, Capital Allocation & Trade Priority Engine` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
