# Workstation Architecture (`v1.6.0` — Phase 15 Secure Broker API Integration)

## 1. Server-Side Broker Isolation (`backend/src/services/broker/`)
- **`BrokerRegistry`:** Routes requests cleanly to `UpstoxBrokerAdapter` (primary official v2/v3) or `FyersBrokerAdapter` (extensible v3) via `ILiveBrokerAdapter`.
- **`BrokerTokenStore`:** Issues one-time cryptographically random OAuth CSRF `state` tokens (10-minute TTL), holds session access tokens strictly in server memory (never serialized to API responses or logged), and revokes sessions cleanly on `/api/broker/auth/logout`.
- **`BrokerOrderStateMachine` & `BrokerOrderManager`:** Enforces unique `clientOrderId` idempotency, 15-second duplicate-signature suppression, Central Execution Controller token governance, and `TIMEOUT_UNCERTAIN` retry blocking until `/api/broker/reconcile` verifies the broker order book.
- **WebSocket Streaming (`MarketWebSocketClient.ts`):** Requests one-time authorized WSS redirect URIs via `/api/broker/ws-authorize` (Bearer token stays server-side) with exponential-backoff reconnection and graceful polling fallback.
- **Phase 15 Safety Lock:** Actual live broker order placement remains strictly disabled (`PHASE_15_LIVE_EXECUTION_LOCKED`) until Phase 16 controlled live activation.
