# Workstation Architecture (Phases 0 – 5)

## 1. Backend Live Broker Architecture (`backend/src/routes/brokerRoutes.ts`)
- `GET /api/broker/status` — Checks server-side Upstox token validity and `ENABLE_LIVE_TRADING` flag (strictly `false` by default).
- `POST /api/broker/validate-order` — Dry-run pre-order validation (instrument key mapping, tick size, quantity, user confirmation flag, duplicate idempotency check).
- `POST /api/broker/orders` — Transmits live order only when `ENABLE_LIVE_TRADING=true`, token valid, `confirmedByUser=true`, and duplicate checks pass.
- `GET /api/broker/orders` & `GET /api/broker/positions` & `POST /api/broker/reconcile` — Broker order book and position reconciliation.
- `POST /api/broker/emergency-cancel` — Cancels all open live broker orders in an emergency.

## 2. Paper Trading & Risk Engine (`frontend/src/utils/paperTradingEngine.ts`)
- Pure, deterministic, independently testable module handling:
  - Adverse market slippage rounded to NSE ₹0.05 tick size.
  - Realistic Indian NSE Intraday (MIS) and Delivery (CNC) statutory charges breakdown.
  - 13-point pre-order risk validation (kill switch, daily lock, daily loss/profit limits, max trades, max open positions, max qty, SL/target orientation, risk-per-trade cap, margin sufficiency, duplicate position/order guard).
  - Automatic price reconciliation for pending Limit/SL/SL-M fills and open position SL / Trailing SL / T1 / T2 / T3 exits.
  - Automated Paper Trading strategy selector strictly enforcing per-strategy rules and global risk limits.

## 3. Persistence Schema (`india_market_workstation_db`, v5)
- Non-destructive v4 -> v5 migration adds `paperOrders` alongside typed `paperPositions` and `tradeJournal`, all included in JSON Backup Export/Import.
