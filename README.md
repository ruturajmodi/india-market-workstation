# India Market Intelligence & Trading Workstation (`v1.6.0` — Phase 15 Complete)

Personal-use, responsive, installable **PWA** and modular full-stack Indian stock market intelligence, F&O option chain, realistic paper trading, Combined Portfolio Backtesting, and **Centralised Multi-Strategy Automated Trading Workstation**.

> **Current Status:** **Phases 0–15 Complete** (Secure Server-Side Broker API Integration for Official Upstox v2/v3 + Extensible FYERS v3 Adapter, CSRF-Protected OAuth Callback & Secure Logout, Account/Funds/Positions/Holdings/Order Book/Trade Book, WebSocket Feed Authorization & Reconnection, Order State Machine, Idempotency & Timeout Reconciliation — with Live Order Execution kept safely disabled during Phase 15).
> Phases 16–17 proceed sequentially upon approval.

---

## What Was Added in Phase 15

- **Broker-Independent Multi-Broker Architecture (`BrokerInterface.ts`, `BrokerRegistry.ts`, `UpstoxBrokerAdapter.ts`, `FyersBrokerAdapter.ts`):**
  - Full official **Upstox v2/v3** integration plus extensible **FYERS API v3** adapter selectable cleanly via `?broker=upstox|fyers`.
  - **CSRF-Protected OAuth2 Flow & Secure Logout (`BrokerTokenStore.ts`):** Generates cryptographically random one-time OAuth `state` tokens (10m TTL), exchanges authorization codes strictly server-side, stores tokens in backend memory only (never sent to browser, never logged, never committed to GitHub), and revokes sessions via Upstox `DELETE /v2/logout` on logout.
  - **Full Read-Only Broker Telemetry:** Account Profile, Funds & Margin, Short-Term Positions, Long-Term Holdings, Order Book, Trade Book, and official Upstox v3 WebSocket Market Data Feed authorization (`/v3/feed/market-data-feed/authorize`).
  - **Instrument & F&O Lot-Size Validation:** Verifies official instrument keys, ₹0.05 tick alignment, and exact NSE/BSE F&O lot multiples.
- **Order State Machine, Idempotency & Timeout Reconciliation (`BrokerOrderStateMachine.ts`, `BrokerOrderManager.ts`):**
  - Enforces unique `clientOrderId` idempotency, 15s duplicate-signature blocking, and explicit state transitions (`NEW → VALIDATED → SUBMITTED → OPEN / PARTIALLY_FILLED / COMPLETE / CANCELLED / REJECTED / TIMEOUT_UNCERTAIN`).
  - **Timeout Safety:** Timed-out orders transition to `TIMEOUT_UNCERTAIN` and lock `ExecutionLockManager`, blocking all retries until broker order-book reconciliation confirms whether the order landed.
  - **Central Controller Governance:** Direct strategy calls without a `CentralExecutionController` lock token are rejected (`DIRECT_STRATEGY_CALL_BLOCKED`); actual live order execution remains strictly locked during Phase 15.
- **Reconnectable WebSocket Market Data Manager (`MarketWebSocketClient.ts`) & Phase 15 Broker Console (`LiveBrokerPanel.tsx`):**
  - Authorizes one-time WSS streams server-side with automatic exponential-backoff connection recovery (`1s → 2s → 4s → 8s → 16s`) and clean teardown on logout.

---

## Updating Your Repository via GitHub Desktop

1. Extract `india-market-workstation-phase15.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files).
3. Commit with summary `Phase 15: Secure Broker API Integration (Upstox + FYERS Extensible)` → **Commit to main** → **Push origin**.
4. Wait ~2 minutes for GitHub Actions (`Typecheck & Build Backend`, `Typecheck, Test & Build Frontend PWA`, and `Deploy to GitHub Pages`) to turn green.
