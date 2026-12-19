# Environment Variables Documentation

> **Security Rule:** NEVER place broker API secrets, Upstox access tokens, or Telegram bot tokens in `frontend/.env`, browser storage, or GitHub commits. All secrets belong strictly in `backend/.env` (self-hosted server) or **Cloudflare Worker encrypted Secrets**.

---

## 1. Frontend Variables (`frontend/.env` or GitHub Repository Variables)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `http://localhost:4000` | Public HTTPS URL of your Node.js backend API (optional if using GitHub Pages + Cloudflare Worker / DEMO mode). |
| `VITE_BASE_PATH` | `/` | Base URL path; GitHub Actions automatically sets `/${{ github.event.repository.name }}/` for GitHub Pages. |
| `VITE_APP_ENV` | `development` | Build environment tag (`development` or `production`). |

---

## 2. Backend Variables (`backend/.env` — Server-Side Only)

| Variable | Default | Required For | Notes |
| :--- | :--- | :--- | :--- |
| `PORT` | `4000` | Backend server | Listening HTTP port. |
| `NODE_ENV` | `development` | Backend server | Set `production` on hosted servers. |
| `ALLOWED_ORIGINS` | `http://localhost:5173,...` | CORS security | Comma-separated origins (include your `https://USERNAME.github.io` URL when hosting backend remotely). |
| `CACHE_TTL_SECONDS` | `15` | API caching | Default in-memory cache TTL in seconds. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Abuse protection | Rate limit sliding window (ms). |
| `RATE_LIMIT_MAX_REQUESTS` | `120` | Abuse protection | Max requests per IP per window. |
| `DEFAULT_DATA_PROVIDER` | `upstox` | Market data | `upstox` (LIVE) or `yahoo` (DELAYED). |
| `UPSTOX_API_KEY` | *(empty)* | Live NSE/BSE data & Option Chain | Official Upstox Developer App API Key. |
| `UPSTOX_API_SECRET` | *(empty)* | Live broker OAuth | Official Upstox API Secret. |
| `UPSTOX_REDIRECT_URI` | *(empty)* | Live broker OAuth | Registered redirect URL in Upstox app console. |
| `UPSTOX_ACCESS_TOKEN` | *(empty)* | Live quotes, candles & option chain | Daily Upstox OAuth Bearer token. |
| `ENABLE_YAHOO_FALLBACK` | `false` | Supplementary delayed quotes | Set `true` to enable delayed Yahoo Finance chart feeds (strictly tagged `DELAYED`). |
| `ENABLE_NSE_OPTION_CHAIN_FALLBACK` | `false` | Local-PC NSE option chain | Optional delayed fallback; works best on residential IPs. |
| `ENABLE_NEWS_FEEDS` | `true` | Verified News RSS | Fetches real RBI, Economic Times & Livemint RSS XML feeds. |
| `TELEGRAM_BOT_TOKEN` | *(empty)* | Telegram Alerts | Bot token from `@BotFather` (strictly server-side). |
| `TELEGRAM_CHAT_ID` | *(empty)* | Telegram Alerts | Target Telegram chat/user ID. |
| `CUSTOM_WEBHOOK_URL` | *(empty)* | Webhook Alerts | Discord / ntfy / custom JSON webhook endpoint. |
| `FRONTEND_APP_URL` | `http://localhost:5173` | OAuth callback redirect | Safe frontend redirect target after `/api/broker/auth/callback` (zero tokens in URL). |
| `DEFAULT_BROKER_ID` | `upstox` | Multi-broker registry | Active default broker adapter (`upstox` or `fyers`). |
| `BROKER_ORDER_TIMEOUT_MS` | `8000` | Broker HTTP timeout | Timeout threshold before marking uncertain orders `TIMEOUT_UNCERTAIN`. |
| `FYERS_APP_ID` / `FYERS_SECRET_ID` | *(empty)* | FYERS API v3 (extensible) | Server-side FYERS OAuth credentials (never expose to frontend). |
| `FYERS_REDIRECT_URI` / `FYERS_ACCESS_TOKEN` | *(empty)* | FYERS API v3 | OAuth callback URI & optional session token. |
| `ENABLE_LIVE_TRADING` | `false` | Live Broker Orders | **Keep `false` unless explicitly authorizing real-money Upstox order routing.** |

---

## 3. Cloudflare Worker Variables & Secrets (`worker/option-chain-worker.js`)

Configure inside **Cloudflare Dashboard → Workers & Pages → Your Worker → Settings → Variables and Secrets**:

| Name | Type | Purpose |
| :--- | :--- | :--- |
| `UPSTOX_ACCESS_TOKEN` | **Secret (Encrypted)** | Live Option Chains + Greeks for all 200+ NSE/BSE F&O stocks & indices. |
| `TELEGRAM_BOT_TOKEN` | **Secret (Encrypted)** | Optional serverless Telegram alert delivery (`POST /notify/telegram`). |
| `TELEGRAM_CHAT_ID` | **Secret (Encrypted)** | Target Telegram chat ID for alerts. |
| `ALLOWED_ORIGIN` | Text Variable | `*` or your exact GitHub Pages origin (`https://USERNAME.github.io`). |
| `ENABLE_NSE_FALLBACK` | Text Variable | `"false"` by default. |
