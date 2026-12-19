# Troubleshooting Guide

### 1. GitHub Actions Build Fails
- Open the failed step in your repository's **Actions** tab to inspect exact line numbers.
- Ensure the hidden `.github/workflows/deploy-pages.yml` file is present in the root of your repository.
- Verify GitHub Repository **Settings → Pages → Source** is set to **GitHub Actions** (not "Deploy from a branch").

### 2. App Shows "API: OFFLINE" on GitHub Pages
- GitHub Pages hosts only the static frontend PWA (`frontend/dist`).
- To connect real market feeds from GitHub Pages:
  - Either deploy `worker/option-chain-worker.js` to Cloudflare Workers (free HTTPS) and enter its URL in **Settings → Data Providers & Broker**,
  - Or host `backend/` on an HTTPS Node.js host (Render / Railway / Fly.io / VPS), add your `https://USERNAME.github.io` origin to `ALLOWED_ORIGINS` in `backend/.env`, and enter the backend URL in **Settings**.
- For instant UI & calculation testing without a server, click **Preview DEMO Data** (explicitly labeled `DEMO`).

### 3. Mixed Content / CORS Errors in Browser Console
- An HTTPS GitHub Pages site cannot call a plain `http://` remote server (browsers block mixed content). Use an `https://` backend or Cloudflare Worker URL, or run locally at `http://localhost:5173`.
- Ensure your backend `ALLOWED_ORIGINS` includes your exact frontend origin without a trailing slash (e.g., `https://username.github.io`).

### 4. Upstox Quotes or Option Chain Return HTTP 401 / 502
- Upstox OAuth access tokens expire daily (around 03:30 IST). Refresh `UPSTOX_ACCESS_TOKEN` in `backend/.env` or your Cloudflare Worker Secret and click **Refresh** in the app.

### 5. Official NSE FII/DII Shows "UNAVAILABLE"
- NSE India frequently rate-limits cloud/datacenter IP addresses. The workstation intentionally never fabricates FII/DII numbers — use **Dashboard → FII/DII → Log EOD** to store official provisional NSE figures persistently in IndexedDB (`VERIFIED EOD LOG`).

### 6. PWA Update Did Not Appear or Old Version Cached
- When a new version deploys, an **Update Now** banner appears at the top of the app. Clicking it updates the Service Worker while keeping all IndexedDB data intact.
- If your browser holds an older shell, perform a hard reload (`Ctrl + Shift + R` on desktop) or close and reopen the installed Android PWA.

### 7. Backing Up or Moving Data Between Devices
- Open **Settings → Backup, Export & Version → Export Full JSON Backup**.
- Copy the `.json` file to your other device (Android/PC) and click **Import JSON Backup** to restore all watchlists, index cards, drawings, custom scans, paper positions, orders, trade journal, saved option spreads, backtests, and alerts.

### 8. Rolling Back a GitHub Deployment
- First export a full backup from **Settings → Backup, Export & Version → Export Full JSON Backup**.
- In **GitHub Desktop → History**, right-click the commit to undo → **Revert changes in commit** → **Push origin** (or via CLI: `git revert HEAD --no-edit && git push origin main`).
- GitHub Actions will automatically redeploy the previous release within ~2 minutes.

### 9. Controlled Live Mode Shows "Execution Safety Hold Active"
- This safety lock triggers automatically after a browser/app restart during an open live position, an HTTP timeout (`TIMEOUT_UNCERTAIN`), a partially filled order, or a broker-vs-local quantity mismatch.
- Click **Reconcile Broker Books** inside **Auto Trading → 10. Paper-to-Live Readiness → Controlled Live Trading Environment** to synchronize authoritative broker positions and order book records before resuming.
