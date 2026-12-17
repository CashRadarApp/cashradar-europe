# Cache Radar — Telegram Mini App starter

Interface and backend starter matching the supplied visual direction (dark navy, violet, gold).
This is a **development MVP**, not a production-ready money/payment service.

## Included
- Telegram Mini App frontend (React + Vite) with Telegram user identity display.
- FastAPI backend with Telegram `initData` signature verification.
- SQLite persistence for users, quiz attempts, referrals and withdrawal requests.
- Free quiz feed (15/day) and VIP feed (30/day); server-side daily limits.
- Quiz answer endpoint awards points only once per quiz/day.
- Referral code creation and referral application endpoint.
- VIP activation endpoint protected by an admin secret.
- Wallet and withdrawal request endpoint; minimum threshold configured as €2,000.
- Clear separation between demo ledger balances and actual payouts.

## Important financial configuration
The requested economics (1 point = €2; €50 referral bonuses to both parties; 10% referral commission) can create large liabilities. Defaults are **disabled** until reviewed. Do not promise or pay rewards until you have a funded, legally reviewed rewards program, published terms, anti-fraud controls and a verified payout provider. Referral commissions are calculated only from eligible credited quiz rewards, not deposits or arbitrary activity.

## Run locally
1. Create a Telegram bot with BotFather and set its Mini App URL.
2. Copy `.env.example` to `.env`, set `BOT_TOKEN`, `ADMIN_SECRET`, `VIP_JOIN_URL`.
3. Backend:
   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app:app --reload --port 8000
   ```
4. frontend (another terminal):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Set `VITE_API_URL=http://localhost:8000` in `frontend/.env.local`.
6. Telegram identity verification requires opening through Telegram. For local UI preview, the app uses a clearly marked demo profile when Telegram WebApp data is absent.

## Deploy
Host frontend and backend on HTTPS. Set `WEBAPP_URL` to the frontend URL. Set Telegram bot menu button / Mini App URL using BotFather. Configure CORS to your exact frontend origin. Use managed PostgreSQL, backups, rate limiting, monitoring, HTTPS, secrets management, and an audited payout integration before launch.

## Admin VIP activation
Call `POST /admin/users/{telegram_id}/vip` with header `X-Admin-Secret: <ADMIN_SECRET>` and JSON `{"enabled": true}`.

## Routes
- `GET /health`
- `POST /auth/telegram`
- `GET /me`
- `GET /quizzes?kind=free|vip`
- `POST /quizzes/{quiz_id}/answer`
- `POST /referrals/apply`
- `GET /wallet`
- `POST /withdrawals`
- `POST /admin/users/{telegram_id}/vip`

Seed quiz content is intentionally sample content. Replace with reviewed, licensed question content.


## VIP automatic access and admin endpoints
The backend now includes:
- `POST /vip/payment-confirmation` to record a unique Telegram Stars charge ID and activate VIP.
- `GET /admin/overview`
- `GET /admin/users`
- `GET /admin/withdrawals`
- `POST /admin/withdrawals/{id}/status?status=approved|rejected|paid`
- `POST /admin/quizzes`

**Payment integration still needs the Telegram bot webhook.** The webhook must verify Telegram's successful payment update, persist the payment once, then call the internal VIP activation flow. Never accept a client-side claim that payment succeeded. The sample confirmation route must be restricted to trusted server-to-server use in production; do not expose it directly to the Mini App. Telegram Stars invoice creation and webhook handling are not included yet.

The automatic VIP flow assumes the VIP is a paid digital service. Confirm the price, duration/renewal policy, refund terms and Telegram bot setup before enabling checkout. A subscription period and renewal/cancellation handling must be added before selling recurring access.

## Admin UI
Open `/admin.html` on the deployed frontend. Enter `ADMIN_SECRET` to load the dashboard, grant/revoke VIP, inspect users, and review withdrawal requests. Keep the secret private; use HTTPS and rotate it regularly. This starter dashboard is intentionally basic and should be hardened with separate admin authentication, MFA, audit logs, CSRF/origin controls and role-based permissions before production.


## Telegram Stars recurring VIP — integration status
The backend now creates a recurring Stars invoice link with `createInvoiceLink`, `currency=XTR`, one price line, and `subscription_period=2592000` (30 days). It answers `pre_checkout_query`, and activates VIP only after a signed Telegram webhook delivers `successful_payment`. The Telegram charge ID is unique to prevent replay. The `subscription_expiration_date` is stored and VIP access is checked against it. The Mini App opens the invoice using Telegram WebApp `openInvoice`.

### Required configuration before testing
- `BOT_TOKEN`: the bot token from @BotFather.
- `TELEGRAM_WEBHOOK_SECRET`: a long random secret; set the webhook with Telegram's `secret_token` parameter so requests carry `X-Telegram-Bot-Api-Secret-Token`.
- `VIP_PRICE_STARS`: 500 Telegram Stars (XTR) for each 30-day VIP period.
- Configure Telegram webhook URL to `https://YOUR_API/telegram/webhook`, allowed updates including `message`, `pre_checkout_query`, and `subscription`.

**VIP price selected:** 500 Telegram Stars (XTR) for 30 days. The number of Stars is fixed, but the amount a buyer pays in euros can vary by country, platform, taxes and payment provider. Do not advertise this as an exact €9.99 in every country.

The Mini App does not grant VIP based on its payment callback. Only the server webhook activates access. In production, run migrations for existing databases (the starter uses `create_all`, which does not alter existing SQLite tables), test initial purchase, renewal, insufficient Stars, cancellation, refunds, and webhook retries in Telegram's test environment, and reconcile Telegram subscription events before launch.

Webhook registration helper: after setting `API_BASE_URL` to your deployed HTTPS backend, run `python backend/set_webhook.py`. This calls Telegram `setWebhook` with the configured secret token and the required update types.


## Publier le projet sur GitHub
1. GitHub → New repository → name it `cache-radar` → Private → Create repository.
2. Upload the contents of this ZIP (the files inside the `cache-radar/` folder, not the enclosing folder) using Add file → Upload files.
3. Check that `.env` is NOT uploaded. Only `.env.example` is safe to commit.
4. Commit the files to the main branch.
5. For deployment, connect the repository to a host that supports a Python API and a Node/Vite frontend. Set secrets in the host's environment-variable dashboard, never in GitHub files.

### Secrets to configure privately on the backend host
`BOT_TOKEN`, `ADMIN_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `VIP_PRICE_STARS`, `DATABASE_URL`, `API_BASE_URL`, `ENABLE_REAL_REWARDS`.
The frontend host needs `VITE_API_URL`.

### Important: EUR vs Stars
A fixed Stars price is the same number of XTR worldwide, but it cannot guarantee that every buyer pays the same euro amount in their local currency. Telegram's purchase price can vary by platform, taxes, region and payment provider. Telegram also sets the developer's Star reward value independently from the user's purchase cost. See Telegram's official Stars terms and Bot API documentation. The checkout must clearly show the XTR amount before the buyer confirms.
