# Workstation Architecture (Phases 0 – 8)

## 1. News & Events Architecture (Zero-Fabrication Policy)
- **Backend (`backend/src/services/newsService.ts`) & Cloudflare Worker (`worker/option-chain-worker.js`):** Aggregate real XML RSS feeds from official Indian financial sources (`rbi.org.in`, `livemint.com`, `economictimes.indiatimes.com`), classify across 7 categories, tag matching NSE symbols/sectors, cache for 3–5 minutes, and link directly to original articles.
- **Strict Honesty:** When offline or unconfigured, no synthetic headlines are ever generated; official exchange links are offered instead.

## 2. Alert Engine & Modular Notification Channels
- **Pure Evaluator (`frontend/src/utils/alertEngine.ts`):** Evaluates all 9 alert rule types (`PRICE`, `PERCENT_MOVE`, `VOLUME`, `VWAP_BREAKOUT`, `ORB`, `EMA_CROSSOVER`, `SUPPORT_RESISTANCE`, `STRATEGY_SIGNAL`, `POSITION_SL_TP`) with per-rule cooldown suppression.
- **Modular Dispatcher (`frontend/src/services/notificationService.ts` + `backend/src/services/notificationService.ts`):** Routes alerts to In-App Toasts, Browser `Notification` API, server/worker-side Telegram Bot (`TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` strictly in `.env` / Worker Secrets), and Custom Webhook (`CUSTOM_WEBHOOK_URL`).

## 3. Persistence Schema (`india_market_workstation_db`, v8)
- Non-destructive v7 -> v8 migration upgrades `alerts` to typed `AlertRule` records and adds `alertHistory` (`AlertTriggerLog`), fully backed up via JSON Export/Import alongside Trade Journal CSV export.
