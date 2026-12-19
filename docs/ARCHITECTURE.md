# Workstation Architecture (`v1.4.0` — Phase 13 Automated Paper Trading Engine)

## 1. End-to-End Automated Paper Trading Workflow
`Market Data → Position Management Engine (Partial Fill Completion, Gap-Aware SL, TP1–T3 Partial Booking, Trailing SL, Strategy Invalidation, 15:15 IST Session-End Exit) → MultiStrategyEngine (8 Strategies) → SignalValidator (12 Gates) → SignalPriorityEngine (10 Factors + Queue Revalidation) → CapitalAllocationManager & DailyTradeLimitManager → ExecutionLockManager → AutomatedPaperExecutionEngine (Spread, Slippage, Latency, Partial Fills, Gaps, Charges) → Trade Journal & 14-State Lifecycle Log`

## 2. Phase 13 Safety & Persistence Guarantees
- **Strict Paper Isolation:** `AutomatedPaperExecutionEngine.ts` has zero references to `liveBrokerClient` or `/api/broker/*`.
- **WAIT Policy Enforcement:** Stronger signals never close or replace an active position; after confirmed closure, the Priority Queue is revalidated immediately and at most ONE eligible setup executes.
- **IndexedDB Schema (`india_market_workstation_db`, v10 — 17 Object Stores):** Non-destructively adds `autoLifecycleLog` (included in full JSON Backup Export/Import).
