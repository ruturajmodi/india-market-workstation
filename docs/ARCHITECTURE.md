# Workstation Architecture (`v1.1.0` — Phase 10 Auto Trading Foundation)

## 1. Centralised Multi-Strategy Execution Pipeline
All automated strategy signals flow strictly through **ONE** authoritative controller (`CentralExecutionController.ts`):
`Market Data → Multiple Strategy Scanners → SignalValidator → Duplicate & Exposure Checks → SignalPriorityEngine → CapitalAllocationManager → DailyTradeLimitManager → Atomic Execution Lock → Paper Execution (paperTradingEngine) → Position Manager → Trade Journal`

No individual strategy may bypass this pipeline or access broker order endpoints directly.

## 2. Core Operating Invariants
- **WAIT Policy Default:** Maximum 1 simultaneous open position by default; stronger signals enter the persistent Priority Queue (`WAITING_POSITION_CLOSE`) and are revalidated only after the active trade fully closes.
- **Daily Entry Cap:** Default 3 completed filled entries per IST exchange trading session; partial exits and cancelled orders never count as new entries.
- **Paper-Only Foundation:** `LiveExecutionSafetyController` guarantees all automated execution runs strictly in Paper Mode until Phase 16 controlled live activation.

## 3. Persistence Schema (`india_market_workstation_db`, v9 — 16 Object Stores)
Preserves all v8 stores and adds `autoTradingQueue`, `autoExecutionLog`, and `autoDailyStats`, all included in full JSON Backup Export/Import.
