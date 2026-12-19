# India Market Intelligence & Trading Workstation (`v1.4.0` — Phase 13 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, realistic paper trading, backtesting, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Current Status:** **Phases 0–13 Complete** (Full Automated Paper Trading Engine with Bid/Ask Spread, Slippage, Order Latency, Partial Fills, Price Gaps, Strategy Invalidation Exit, Session-End Exit `15:15` IST, Explicit 14-State Trade Lifecycle Machine & WAIT-Policy Auto-Promotion).
> Phases 14–17 proceed sequentially upon approval.

---

## What Was Added in Phase 13

- **Realistic Automated Paper Execution Engine (`AutomatedPaperExecutionEngine.ts`):**
  - Strictly paper-only — **never accesses live broker order endpoints**.
  - Simulates **Bid/Ask Spread** (`BUY` lifts Ask, `SELL` hits Bid), **Adverse Slippage** (₹0.05 tick rounded), **NSE Statutory Brokerage & Charges**, **Order Latency (ms)**, **Partial Fills** (with remainder liquidity completion), **Order Rejection & Insufficient Funds**, and **Price Gaps** (gap-through Stop-Loss fills at actual gapped market price rather than optimistic SL).
  - Full automated position management: **Automatic Stop-Loss**, **Target 1/2/3 Partial Booking**, **Trailing Stop-Loss**, **Strategy Invalidation Exit** (VWAP + EMA 13 + Supertrend flip), **Session-End Intraday Square-Off** (`15:15` IST default), **Manual Close**, and **Order Cancellation**.
- **Explicit 14-State Trade Lifecycle Machine (`autoLifecycleLog` in IndexedDB v10):**
  - Records timestamped transitions across `SIGNAL_DETECTED`, `SIGNAL_VALIDATED`, `QUEUED`, `WAITING_CAPITAL`, `WAITING_POSITION_CLOSE`, `READY_FOR_EXECUTION`, `ORDER_SUBMITTED`, `PARTIALLY_FILLED`, `FILLED`, `POSITION_ACTIVE`, `EXIT_PENDING`, `CLOSED`, `REJECTED`, and `EXPIRED`.
- **WAIT-Policy Auto-Revalidation & Scheduled Polling:**
  - When armed, automatically polls on your configured interval, manages open positions without replacing them for stronger new signals, and immediately revalidates the Priority Queue upon confirmed position closure to execute at most ONE eligible queued setup.
- **Paper Trading Dashboard & Execution Audit UI (`ActivePaperTradesPanel.tsx`, `ExecutionHistoryPanel.tsx`):**
  - Full active trade telemetry, editable simulation parameters, pending/partial order cancellation, one-click Paper Exit Scenario Simulator (TP1 + Trail SL, Hit SL, Gap-Past SL, Strategy Invalidation, 15:15 Exit), and 3-tab Execution History (Controller Decisions, 14-State Lifecycle Log, and Paper Order Book).

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase13.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 13: Automated Paper Trading Engine & 14-State Lifecycle` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
