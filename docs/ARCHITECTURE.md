# Workstation Architecture (Phases 0 – 6)

## 1. Backend Option Chain Integration (`backend/src/services/optionsService.ts`)
- `GET /api/market/option-chain/:symbol?expiry=YYYY-MM-DD` — Queries official Upstox v2 `/v2/option/contract` (upcoming expiries) and `/v2/option/chain` (live Calls/Puts market data + Greeks), cached for 15 seconds. Returns honest `503 PROVIDER_UNAVAILABLE` when credentials are unconfigured.

## 2. Pure Options Quantitative Engine (`frontend/src/utils/optionsEngine.ts`)
- **Black-Scholes-Merton Pricer & Greeks:** Exact European Call/Put pricing and `Delta`, `Gamma`, `Theta` (daily), `Vega` (per 1% IV) using Abramowitz & Stegun normal CDF (`RISK_FREE_RATE = 6.8%`).
- **Max Pain Solver:** Exact writer intrinsic payout minimization across all strikes.
- **Positioning Analytics:** OI PCR, Volume PCR, OI Buildup/Unwinding classification, ATM Straddle range, and 1-SD IV expected range.
- **Multi-Leg Payoff Engine:** Piecewise-linear exact breakeven root finder, finite/unlimited Max Profit & Max Loss detection, Net Portfolio Greeks, and 75-point Expiry + T+0 BSM payoff curve.
- **Dual Signal Separation:** Generates isolated `UNDERLYING_PRICE` vs. `OPTION_PREMIUM` signals for every inspected option contract.

## 3. Persistence Schema (`india_market_workstation_db`, v6)
- Non-destructive v5 -> v6 migration adds `savedOptionStrategies`, included in JSON Backup Export/Import.
