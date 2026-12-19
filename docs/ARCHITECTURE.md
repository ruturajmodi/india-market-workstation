# Workstation Architecture (`v1.7.0` — Phase 16 Controlled Live Trading Preparation)

## 1. Dual-Environment Separation (Paper vs. Controlled Live)
- **Paper Trading** remains the default safe mode on boot (`DEFAULT_LIVE_MODE_CONFIG.enabled = false`, backend `ENABLE_LIVE_TRADING = false`).
- **Controlled Live Environment (`ControlledLiveTradingEngine.ts` + `LiveExecutionSafetyController.ts`):** Requires explicit user activation (`ENABLE LIVE`), Broker Account User ID verification, all 5 SEBI/exchange & broker compliance items, backend `ENABLE_LIVE_TRADING=true`, Central Execution Controller lock token, and all 12 Mandatory Live Validation gates before any order can be transmitted.
- **Fault Handling Invariants:** API acknowledgements never assume a fill (`OPEN`/`SUBMITTED` until reconciled); partially filled entries are treated as active exposure; HTTP timeouts enter `TIMEOUT_UNCERTAIN` and lock retries; application restarts during open/pending live trades and broker-position mismatches mandate reconciliation before resuming live entries.

## 2. Persistence Schema (`india_market_workstation_db`, v12 — 20 Object Stores)
Non-destructively migrates `v11 → v12` adding `liveExecutionLog` and `liveSessionState` (restart checkpoint), both included in full JSON Backup Export/Import.
