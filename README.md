# India Market Intelligence & Trading Workstation (`v1.1.0` — Phase 10 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, paper trading, backtesting, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Current Status:** **Phases 0–9 Complete + Phase 10 (Existing Project Audit & Centralised Auto Trading Foundation) Complete.**
> Phases 11–17 proceed sequentially upon approval.

---

## What Was Added in Phase 10

- **Complete 12-Area Project Audit:** Documented in [`docs/PHASE10_AUDIT_REPORT.md`](docs/PHASE10_AUDIT_REPORT.md).
- **Auto Trading Menu (10-Item Submenu):** Integrated cleanly into `AppShell` navigation covering:
  1. Auto Trading Dashboard
  2. Strategy Configuration
  3. Entry & Exit Rules
  4. Capital & Trade Allocation
  5. Risk Management
  6. Active Automated Trades
  7. Trade Priority Queue
  8. Execution History
  9. Strategy Performance
  10. Paper-to-Live Readiness
- **Single Authoritative Central Execution Controller (`frontend/src/services/autoTrading/`):**
  - Enforces the mandatory **WAIT Policy** (default **1 open position** at a time; stronger new signals queue by priority score and never replace an active trade).
  - Enforces **Capital Allocation Manager** (`Available = Total − Reserved − Other Reserves`; separates Allocation % from Risk %; rejects trades whose minimum lot exceeds configured risk).
  - Enforces **Daily Trade Limit Manager** (default **3 completed entries** per IST exchange session).
  - Enforces **Atomic Execution Lock** and **Live Execution Safety Controller** (all automated execution strictly locked to Paper Mode).
- **Non-Destructive IndexedDB Upgrade (`v8 → v9`):** Adds `autoTradingQueue`, `autoExecutionLog`, and `autoDailyStats` stores with full JSON Backup Export/Import support.

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase10.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 10: Project Audit & Centralised Auto Trading Foundation` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
