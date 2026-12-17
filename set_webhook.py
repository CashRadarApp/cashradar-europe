"""Register the Telegram Bot API webhook for Cache Radar."""
import os
import httpx
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
token = os.getenv("BOT_TOKEN")
secret = os.getenv("TELEGRAM_WEBHOOK_SECRET")
base_url = os.getenv("API_BASE_URL", "").rstrip("/")
if not token or not secret or not base_url.startswith("https://"):
    raise SystemExit("Set BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and HTTPS API_BASE_URL in .env")
response = httpx.post(
    f"https://api.telegram.org/bot{token}/setWebhook",
    json={
        "url": f"{base_url}/telegram/webhook",
        "secret_token": secret,
        "allowed_updates": ["message", "pre_checkout_query", "subscription"],
        "drop_pending_updates": False,
    },
    timeout=15,
)
print(response.json())
