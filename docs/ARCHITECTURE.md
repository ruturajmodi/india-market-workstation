# Workstation Architecture (`v1.2.0` — Phase 11 Multi-Strategy Engine & Signal Validation)

## 1. Centralised Multi-Strategy Execution Pipeline
`Market Data → MultiStrategyEngine (8 Independent Strategies + 9:30–9:35 IST ORB) → SignalValidator (12 Mandatory Gates) → SignalPriorityEngine → CapitalAllocationManager → DailyTradeLimitManager (Global Overrides Per-Strategy) → CentralExecutionController (Atomic Lock & WAIT Policy) → Paper Execution Engine → Position Management → Trade Journal`

## 2. Phase 11 Validation Invariants
- All 8 enabled strategies evaluate simultaneously on non-repainting completed candles.
- Every candidate signal receives a structured 12-gate pass/fail audit (`ValidationGateResult[]`) before any signal can enter the Priority Queue.
- Exact rejection reasons are surfaced in the **Entry & Exit Rules → Live 12-Point Signal Validation & Rejection Audit** table and persisted to IndexedDB `autoExecutionLog`.
