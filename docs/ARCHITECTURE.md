# Workstation Architecture (`v1.3.0` — Phase 12 Risk, Capital Allocation & Priority Engine)

## 1. Centralised Multi-Strategy Execution Pipeline
`Market Data → MultiStrategyEngine (8 Strategies) → SignalValidator (12 Gates) → SignalPriorityEngine (10 Configurable Weights + Historical Stats) → Persistent Trade Priority Queue → Pre-Execution Revalidation → CapitalAllocationManager (Equity + Options Premium Sizing & Weekly Loss Guard) → DailyTradeLimitManager (IST Session Cap) → ExecutionLockManager (Atomic 7-Check Lock & Uncertain-State Guard) → Paper Execution Engine → Position Manager → Trade Journal`

## 2. Phase 12 Core Guarantees
- **Allocation % ≠ Risk %:** Capital allocation and per-trade risk percentage are computed and validated independently.
- **Strict Minimum-Lot Rejection:** If even 1 minimum trading lot (equity or option) exceeds the configured risk cap (including estimated charges), the trade is rejected rather than increasing risk.
- **Pre-Execution Revalidation:** Queued signals never reserve capital and are strictly revalidated right before execution against expiry, live price deviation, SL/T1 invalidation, and live sizing.
- **Atomic Execution Lock:** `ExecutionLockManager` guarantees only one execution request passes at a time and halts all entries whenever execution state is uncertain.
