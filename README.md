# India Market Intelligence & Trading Workstation

Personal-use, installable PWA and modular Indian stock market analysis & trading workstation built with **React + Vite + TypeScript** (frontend), **Node.js + Express + TypeScript** (backend), and an optional serverless **Cloudflare Worker** (`worker/option-chain-worker.js`) for **All-Stocks NSE/BSE Option Chains**.

> **Current Status:** **Phase 6 Complete (Upgraded with All-Stocks F&O Option Chain + API & Cloudflare Worker Support)**.
> Phases 7–9 are scheduled sequentially after your approval.

---

## All-Stocks Option Chain (API + Cloudflare Worker)

- **210+ Built-in NSE/BSE F&O Underlyings + Dynamic Master Sync:** Includes all 5 indices (`NIFTY 50`, `BANK NIFTY`, `SENSEX`, `FINNIFTY`, `MIDCAP NIFTY`) and **205+ active NSE F&O stocks**, automatically synced against Upstox's official daily `NSE.json.gz` instrument master (`GET /fno-underlyings` / `GET /api/market/fno-underlyings`) so newly added F&O stocks and revised lot sizes work automatically.
- **Dual Transport Routing (`Auto` / `Cloudflare Worker` / `Backend API`):**
  1. **Cloudflare Worker (`worker/option-chain-worker.js`):** Paste into Cloudflare Dashboard, add `UPSTOX_ACCESS_TOKEN` as an encrypted Worker Secret, and paste your Worker URL inside **Options → Source** (or **Settings**). Works directly with GitHub Pages with zero local server required.
  2. **Node.js Backend API (`backend/`):** Supports Upstox v2 Option Chain for all NSE/BSE F&O stocks (via dynamic `fnoMasterService.ts`) plus optional local-IP NSE public fallback (`ENABLE_NSE_OPTION_CHAIN_FALLBACK=true`, strictly tagged `DELAYED`).
- **Searchable All-F&O Picker:** Filter across **All F&O, Indices, F&O Stocks, My Watchlists, and Sectors**, search any ticker instantly, type any custom NSE F&O symbol directly, or jump into **Option Chain** straight from **Stock Analysis**.

---

## Updating Your App via GitHub Desktop

1. Extract `india-market-workstation-phase6-all-fno.zip`.
2. Copy all files from the extracted `india-market-workstation` folder into your local GitHub Desktop repository folder (replace existing files when prompted).
3. Commit with summary `Phase 6 Upgrade: All-Stocks Option Chain via API & Cloudflare Worker` → **Commit to main** → **Push origin**.
4. Optional: Follow `worker/README.md` (takes ~2 minutes) to deploy `worker/option-chain-worker.js` on Cloudflare Workers and paste the URL in **Options → Source**.
