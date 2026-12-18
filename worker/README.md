# Cloudflare Worker — All-Stocks NSE/BSE Option Chain Proxy

Deploy this single-file Worker for free on Cloudflare Workers so your GitHub Pages PWA can fetch **live Option Chains + Greeks for ALL 200+ NSE F&O stocks and indices** without running a local Node.js server.

## Zero-Terminal Setup (Cloudflare Dashboard — ~2 Minutes)

1. Sign in to [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Create Worker**.
2. Name it `imw-option-chain-worker` and click **Deploy**.
3. Click **Edit code**, delete the sample code, paste the entire contents of `worker/option-chain-worker.js`, and click **Deploy**.
4. Go to your Worker's **Settings → Variables and Secrets → Add**:
   - **Type:** `Secret`
   - **Variable name:** `UPSTOX_ACCESS_TOKEN`
   - **Value:** Your daily Upstox OAuth access token (never stored in GitHub or browser).
   - Click **Save and deploy**.
5. Copy your Worker URL (e.g. `https://imw-option-chain-worker.YOUR-SUBDOMAIN.workers.dev`).
6. Open your app → **Options → Data Source / Worker** (or **Settings**), paste the Worker URL, select **Cloudflare Worker** or **Auto (Worker → API)**, and click **Test Connection**.

## What It Supports Automatically
- Dynamically downloads Upstox's official `NSE.json.gz` instrument master (cached 6h on Cloudflare's edge) to discover **every active NSE F&O stock, its ISIN `underlying_key`, lot size, and strike step** — plus NIFTY 50, BANK NIFTY, SENSEX, FINNIFTY, and MIDCAP NIFTY.
- Never fabricates prices if the token expires or is missing; returns honest HTTP `503` / `502` diagnostics.
