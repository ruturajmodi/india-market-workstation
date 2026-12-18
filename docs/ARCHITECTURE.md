# Workstation Architecture (Phases 0 – 6 + All-Stocks F&O Worker)

## 1. Option Chain Transport Architecture
- **Frontend `MarketDataManager`:** Routes `getFnoUnderlyings()` and `getOptionChain()` across `WorkerOptionChainAdapter` and `BackendProxyAdapter` based on `preferences.optionChainSource` (`auto` | `worker` | `backend`).
- **Cloudflare Worker (`worker/option-chain-worker.js`):** Serverless edge proxy exposing `/health`, `/fno-underlyings`, and `/option-chain?symbol=...&expiry=...`. Dynamically decompresses Upstox `NSE.json.gz` using native Web `DecompressionStream('gzip')` to resolve ISIN `underlying_key`, lot size, and strike step for **every active NSE F&O stock**.
- **Node.js Backend (`backend/src/services/fnoMasterService.ts` + `optionsService.ts`):** Uses Node's built-in `zlib.gunzipSync` to dynamically cache Upstox `NSE.json.gz` for 6 hours, resolving any F&O stock for Upstox v2 Option Chain, with optional `ENABLE_NSE_OPTION_CHAIN_FALLBACK=true` delayed fallback.
- **Security:** Broker tokens stay strictly in `backend/.env` or Cloudflare Worker encrypted Secrets — never in frontend code, LocalStorage, or GitHub.
