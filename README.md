# India Market Intelligence & Trading Workstation (`v1.7.0` — Phase 16 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, realistic paper trading, Combined Portfolio Backtesting, secure multi-broker API integration, and **Controlled Live Trading Preparation**.

> **Current Status:** **Phases 0–16 Complete** (Separate Controlled Live Trading Environment — Disabled by Default — with Explicit User Activation, Broker Account Confirmation, 5-Point SEBI/Exchange & Broker Compliance Checklist, 12-Point Mandatory Live Pre-Entry Validation, Partial-Fill / Timeout / Restart / Mismatch Safety Handling, Emergency Stop-All-New-Orders & Manual Live Square-Off).
> Only **Phase 17 (Final Integration, 16 Critical Test Scenarios & Deployment Sign-Off)** remains.

---

## What Was Added in Phase 16

- **Separate Controlled Live Trading Environment (`ControlledLivePanel.tsx`, `DEFAULT_LIVE_MODE_CONFIG`):**
  - Strictly **disabled by default (`enabled: false`)** — requires explicit activation (`ENABLE LIVE`), Broker Account User ID confirmation, all 5 SEBI/exchange & broker compliance acknowledgements, and backend `ENABLE_LIVE_TRADING=true`.
  - Isolated live capital, max allocation %, max risk %, daily/weekly loss limits, **1 simultaneous position (WAIT policy)**, **3 daily completed entries**, **Emergency Stop All New Orders** toggle, **Manual Square-Off** (`POST /api/broker/square-off`), and persistent **Live Execution History** (`liveExecutionLog` in IndexedDB v12).
- **12-Point Mandatory Live Pre-Entry Validation (`ControlledLiveTradingEngine.ts`):**
  - Verifies Broker Connection Active, Fresh LIVE Data, Valid Instrument, Open Exchange Session, Valid Unexpired Signal, Freshly Revalidated Priority Queue, Zero Open/Partially-Filled Exposure, Zero Uncertain Pending/Mismatch/Restart Locks, Daily Trade Limit, Broker Margin Sufficiency, Risk & Emergency Stop Limits, and Valid Lot-Size Quantity before every live entry.
- **Execution Safety & Fault Recovery (`ControlledLiveTradingEngine.ts`, `UpstoxBrokerAdapter.ts`, `FyersBrokerAdapter.ts`):**
  - **Never assumes API ACK = filled:** Live submissions return `OPEN` / `SUBMITTED` awaiting broker order-book reconciliation.
  - **Partial Fill Exposure Protection:** Partially filled entries are treated as active exposure blocking new entries until closed and reconciled.
  - **Restart & Mismatch Protection:** Persists `liveSessionState` checkpoints across browser/PWA restarts (`IndexedDB v12`) and blocks new live entries whenever a restart or broker-position quantity mismatch is detected until reconciled.

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase16.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 16: Controlled Live Trading Preparation & 12-Point Live Safety` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
