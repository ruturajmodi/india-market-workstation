# API & Cloudflare Worker Configuration Guide

This workstation uses a modular adapter layer so you can combine **GitHub Pages (free HTTPS PWA)** with either a **Cloudflare Worker (free edge proxy)**, a **local/VPS Node.js backend**, or **opt-in DEMO Preview Mode**.

---

## 1. Upstox Official API Setup (Recommended for Live NSE/BSE & Option Chain)

1. Sign in to the [Upstox Developer Portal](https://account.upstox.com/developer/apps) and create an API app to get your `UPSTOX_API_KEY` and `UPSTOX_API_SECRET`.
2. Generate your daily OAuth Bearer `UPSTOX_ACCESS_TOKEN` using Upstox's standard login flow.
3. **If using the Node.js Backend (`backend/.env`):**
   ```env
   DEFAULT_DATA_PROVIDER=upstox
   UPSTOX_API_KEY=your_api_key
   UPSTOX_ACCESS_TOKEN=your_daily_access_token
   ```
   Restart `npm run dev:backend` and verify **Settings → API Health Monitor** shows **Upstox Official API v3: CONNECTED**.
4. **If using the Cloudflare Worker (`worker/option-chain-worker.js`):**
   - Deploy `worker/option-chain-worker.js` in Cloudflare Dashboard.
   - Add `UPSTOX_ACCESS_TOKEN` under **Settings → Variables and Secrets** as an **Encrypted Secret**.
   - Paste your Worker URL (e.g. `https://imw-option-chain-worker.yourname.workers.dev`) into the app under **Options → Source** (or **Settings → Data Providers & Broker**).
   - Click **Test Worker `/health`** to verify `WORKER ONLINE` and `UPSTOX SECRET READY`.

---

## 2. Supplementary Delayed Yahoo Finance Setup (Free Testing Without Broker Key)

> **Important:** Yahoo Finance is an unofficial, delayed (~15 min) data source. The app always displays a `DELAYED` badge and never labels Yahoo feeds as `LIVE`.

In `backend/.env`:
```env
DEFAULT_DATA_PROVIDER=yahoo
ENABLE_YAHOO_FALLBACK=true
```
Restart the backend server and select **Yahoo Finance (Supplementary DELAYED)** under **Settings → Data Providers & Broker**.

---

## 3. Verified Indian Market RSS News & Telegram Alerts

- **Node.js Backend:** Verified RSS news (`GET /api/news`) is enabled by default (`ENABLE_NEWS_FEEDS=true`). For Telegram alerts, add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` to `backend/.env`.
- **Cloudflare Worker:** `worker/option-chain-worker.js` automatically serves verified RBI, Livemint, and Economic Times RSS at `GET /news`, and relays Telegram alerts at `POST /notify/telegram` when `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` are set as Worker Secrets.
- Verify delivery inside **Settings → Charts, Theme & Notifications → Send Telegram Test**.

---

## 4. Live Broker Order Routing Safety Lock

- By default, **`PAPER TRADING`** is always active and `ENABLE_LIVE_TRADING=false` on the backend.
- Real-money automatic trading is permanently locked off by architecture.
- To test order validation safely without placing real trades, go to **Positions → Live Broker Architecture → Test Order Validator (Dry-Run)**.
