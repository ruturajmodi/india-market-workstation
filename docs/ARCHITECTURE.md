# Workstation Architecture (`v2.0.0` Final Release — Phases 0 to 17)

## 1. Three-Tier Modular Design
- **Frontend PWA (`frontend/`):** React 18 + Vite 5 + TypeScript 5 + `lightweight-charts` v4 + `idb` + `vite-plugin-pwa` + `vitest`. Static HTTPS PWA with zero private secrets.
- **Node.js Backend (`backend/`):** Express + TypeScript API proxy with `helmet`, `cors`, `express-rate-limit`, `node-cache`, market data adapters (Upstox v3 + Yahoo delayed), verified RSS news, server-side Telegram/Webhook notifications, and multi-broker isolation (`BrokerRegistry`: `UpstoxBrokerAdapter` + `FyersBrokerAdapter`, `BrokerTokenStore` CSRF OAuth, `BrokerOrderStateMachine`).
- **Cloudflare Worker (`worker/option-chain-worker.js`):** Optional zero-cost edge proxy supporting All-Stocks Option Chains, verified RSS news, and Telegram alerts.

## 2. Single Authoritative Auto Trading Pipeline (`frontend/src/services/autoTrading/`)
`Market Data → MultiStrategyEngine (8 Families + 9:30–9:35 IST ORB) → SignalValidator (12 Gates) → SignalPriorityEngine (10 Configurable Factors + Queue Revalidation) → CapitalAllocationManager (Equity & Options Premium Risk + Weekly Loss) → DailyTradeLimitManager (IST 3-Entry Cap) → ExecutionLockManager (Atomic 7-Check Lock) → CentralExecutionController (WAIT Policy) → AutomatedPaperExecutionEngine (Paper) OR ControlledLiveTradingEngine (12-Point Live Pre-Check, Disabled by Default) → Trade Journal & 14-State Lifecycle Log`

## 3. Persistence Schema (`india_market_workstation_db`, v12 — 20 Object Stores)
`watchlists`, `indexCards`, `fiiDiiEntries`, `chartDrawings`, `customScans`, `tradingSignals`, `savedOptionStrategies`, `backtestRuns`, `portfolioBacktestRuns`, `paperOrders`, `paperTrades`, `paperPositions`, `tradeJournal`, `alerts`, `alertHistory`, `autoTradingQueue`, `autoExecutionLog`, `autoDailyStats`, `autoLifecycleLog`, `liveExecutionLog`, `liveSessionState`, `marketCache`, `appMeta` — with additive non-destructive migrations and full JSON Export/Import backup.
