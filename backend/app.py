import os, json, hmac, hashlib, time, urllib.parse, secrets, re, random, html, threading
from datetime import date, datetime, timezone, timedelta
from zoneinfo import ZoneInfo
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Depends, Request, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import httpx
from sqlalchemy import create_engine, Column, Integer, String, Boolean, DateTime, ForeignKey, Numeric, UniqueConstraint, text, func
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from sqlalchemy.exc import IntegrityError

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
BOT_TOKEN = os.getenv("BOT_TOKEN", "")
ADMIN_SECRET = os.getenv("ADMIN_SECRET", "change-me")
ADMIN_TELEGRAM_IDS = {v.strip() for v in os.getenv("ADMIN_TELEGRAM_IDS", "1825884250").split(",") if v.strip()}
PARIS_TZ = ZoneInfo("Europe/Paris")
VIP_JOIN_URL = os.getenv("VIP_JOIN_URL", "https://t.me/")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://cashradar-frontend.onrender.com").rstrip("/")
BOT_USERNAME = os.getenv("BOT_USERNAME", "CashRadarEuropeBot").lstrip("@")
POINT_VALUE = Decimal("0.33")
POINTS_PER_CONVERSION = 100
POINTS_CONVERSION_REWARD = Decimal("10.00")
MIN_WITHDRAWAL = max(Decimal(os.getenv("WITHDRAWAL_MIN_EUR", "2000")), Decimal("2000.00"))
TELEGRAM_MISSION_CHANNEL = os.getenv("TELEGRAM_MISSION_CHANNEL", "@cashradarfr")
TELEGRAM_MISSION_REWARD = Decimal("200.00")
REF_BONUS = Decimal(os.getenv("REFERRAL_BONUS_EUR", "50"))
REF_RATE = Decimal(os.getenv("REFERRAL_COMMISSION_RATE", "0.10"))
PARTNER_REFERRER_BONUS = Decimal("100.00")
PARTNER_NEW_MEMBER_BONUS = Decimal("50.00")
PARTNER_COMMISSION_RATE = Decimal("0.50")
WITHDRAWALS_ENABLED = os.getenv("ENABLE_REAL_REWARDS", "false").lower() == "true"
VIP_PRICE_STARS = int(os.getenv("VIP_PRICE_STARS", "1500"))
TELEGRAM_WEBHOOK_SECRET = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./cache_radar.db")
CENT = Decimal("0.01")

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()

def utc_now():
    return datetime.now(timezone.utc)

def as_utc(value):
    if value is None: return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)

def paris_day_start_utc(now=None):
    local = (now or utc_now()).astimezone(PARIS_TZ)
    return local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)

def next_paris_midnight_utc(now=None):
    local = (now or utc_now()).astimezone(PARIS_TZ)
    return (local.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)).astimezone(timezone.utc)

def paris_day_key(now=None):
    return (now or utc_now()).astimezone(PARIS_TZ).date().isoformat()

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    telegram_id = Column(String, unique=True, index=True, nullable=False)
    username = Column(String, default="")
    first_name = Column(String, default="")
    referral_code = Column(String, unique=True, index=True)
    referred_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    vip = Column(Boolean, default=False)
    vip_until = Column(DateTime, nullable=True)
    vip_charge_id = Column(String, default="")
    partner_status = Column(String(20), nullable=False, default="free")
    points = Column(Integer, default=0)
    xp_bonus = Column(Integer, nullable=False, default=0)
    euro_balance = Column(Numeric(12, 2), default=0)
    created_at = Column(DateTime, default=utc_now)

class LoginEvent(Base):
    __tablename__ = "login_events"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    telegram_auth_date = Column(Integer, nullable=False)
    connected_at = Column(DateTime, nullable=False, default=utc_now)
    user_agent = Column(String(300), nullable=False, default="")
    source = Column(String(30), nullable=False, default="telegram_webapp")
    __table_args__ = (UniqueConstraint("user_id", "telegram_auth_date", name="uq_login_user_auth_date"),)


class Quiz(Base):
    __tablename__ = "quizzes"
    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    question = Column(String, nullable=False)
    options_json = Column(String, nullable=False)
    correct_index = Column(Integer, nullable=False)
    kind = Column(String, default="free")
    active = Column(Boolean, default=True)

class QuizDailySelection(Base):
    __tablename__ = "quiz_daily_selections"
    id = Column(Integer, primary_key=True)
    day_key = Column(String, nullable=False, index=True)
    kind = Column(String, nullable=False)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    position = Column(Integer, nullable=False)
    __table_args__ = (UniqueConstraint("day_key", "kind", "quiz_id", name="uq_daily_quiz"),
                      UniqueConstraint("day_key", "kind", "position", name="uq_daily_quiz_position"))

class Attempt(Base):
    __tablename__ = "attempts"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    correct = Column(Boolean, default=False)
    created_at = Column(DateTime, default=utc_now)
    day_key = Column(String, default=lambda: paris_day_key())
    __table_args__ = (UniqueConstraint("user_id", "quiz_id", "day_key", name="uq_attempt_day"),)

class Ledger(Base):
    __tablename__ = "ledger"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    amount_eur = Column(Numeric(12, 2), nullable=False)
    kind = Column(String, nullable=False)
    note = Column(String, default="")
    created_at = Column(DateTime, default=utc_now)

class PointsLedger(Base):
    __tablename__ = "points_ledger"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    points_delta = Column(Integer, nullable=False)
    kind = Column(String, nullable=False)
    note = Column(String, default="")
    created_at = Column(DateTime, default=utc_now, nullable=False)


class UserNotification(Base):
    __tablename__ = "user_notifications"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(120), nullable=False, default="Mouvement sur ton compte")
    message = Column(String(500), nullable=False)
    euro_delta = Column(Numeric(12, 2), nullable=False, default=Decimal("0.00"))
    points_delta = Column(Integer, nullable=False, default=0)
    notification_type = Column(String(30), nullable=False, default="general")
    related_id = Column(Integer, nullable=True)
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

class VipPayment(Base):
    __tablename__ = "vip_payments"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    telegram_charge_id = Column(String, unique=True, nullable=False)
    provider_charge_id = Column(String, default="")
    currency = Column(String, default="XTR")
    total_amount = Column(Integer, nullable=False)
    is_recurring = Column(Boolean, default=False)
    is_first_recurring = Column(Boolean, default=False)
    subscription_expiration = Column(DateTime, nullable=True)
    status = Column(String, default="paid")
    created_at = Column(DateTime, default=utc_now)

class Withdrawal(Base):
    __tablename__ = "withdrawals"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    amount_eur = Column(Numeric(12, 2), nullable=False)
    method = Column(String, nullable=False)
    destination = Column(String, nullable=False)
    status = Column(String, default="pending")
    created_at = Column(DateTime, default=utc_now)

class TelegramMissionClaim(Base):
    __tablename__ = "telegram_mission_claims"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    channel = Column(String, nullable=False, default="@cashradarfr")
    reward_eur = Column(Numeric(12, 2), nullable=False, default=Decimal("200.00"))
    created_at = Column(DateTime, default=utc_now)
    __table_args__ = (UniqueConstraint("user_id", name="uq_telegram_mission_user"),)


# Une ligne par flamme réclamée : la progression survit aux jours manqués.
class FlameClaim(Base):
    __tablename__ = "flame_claims"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    day_key = Column(String, nullable=False)
    sequence_day = Column(Integer, nullable=False)  # 1 à 7, puis le cycle recommence
    reward_eur = Column(Numeric(12, 2), nullable=False)
    created_at = Column(DateTime, default=utc_now)
    __table_args__ = (UniqueConstraint("user_id", "day_key", name="uq_flame_user_day"),)



class SupportTicket(Base):
    __tablename__ = "support_tickets"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    subject = Column(String(120), nullable=False)
    category = Column(String(40), nullable=False, default="Autre")
    status = Column(String(20), nullable=False, default="received", index=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, nullable=False)


class SupportMessage(Base):
    __tablename__ = "support_messages"
    id = Column(Integer, primary_key=True)
    ticket_id = Column(Integer, ForeignKey("support_tickets.id"), nullable=False, index=True)
    sender_type = Column(String(10), nullable=False)  # user ou admin
    message = Column(String(4000), nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)


class NewsArticle(Base):
    __tablename__ = "news_articles"
    id = Column(Integer, primary_key=True)
    title = Column(String(140), nullable=False)
    summary = Column(String(300), nullable=False, default="")
    content = Column(String(6000), nullable=False)
    category = Column(String(30), nullable=False, default="actualite")
    is_published = Column(Boolean, nullable=False, default=False, index=True)
    is_pinned = Column(Boolean, nullable=False, default=False)
    published_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, nullable=False)

class PartnerApplication(Base):
    __tablename__ = "partner_applications"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True, index=True)
    message = Column(String(1000), nullable=False, default="")
    status = Column(String(20), nullable=False, default="pending", index=True)
    admin_note = Column(String(500), nullable=False, default="")
    created_at = Column(DateTime, default=utc_now, nullable=False)
    reviewed_at = Column(DateTime, nullable=True)


class CosmeticOwnership(Base):
    __tablename__ = "cosmetic_ownership"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    item_id = Column(String(60), nullable=False)
    slot = Column(String(20), nullable=False)
    equipped = Column(Boolean, nullable=False, default=False)
    purchased_at = Column(DateTime, nullable=False, default=utc_now)
    __table_args__ = (
        UniqueConstraint("user_id", "item_id", name="uq_cosmetic_user_item"),
    )


class CosmeticPurchaseIn(BaseModel):
    item_id: str = Field(min_length=1, max_length=60)


class CosmeticEquipIn(BaseModel):
    item_id: str = Field(min_length=1, max_length=60)
    equipped: bool = True


FLAME_REWARDS = tuple(Decimal(value) for value in ("5.00", "10.00", "15.00", "20.00", "25.00", "30.00", "50.00"))


class MysteryChestOpening(Base):
    __tablename__ = "mystery_chest_openings"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    day_key = Column(String(10), nullable=False, index=True)
    rarity = Column(String(20), nullable=False)
    reward_type = Column(String(20), nullable=False)
    # XP/points are stored as whole units; money is stored in cents.
    reward_value = Column(Integer, nullable=False)
    is_first_opening = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=utc_now)
    __table_args__ = (UniqueConstraint("user_id", "day_key", name="uq_mystery_chest_user_day"),)


class ChristmasWheelDraw(Base):
    __tablename__ = "christmas_wheel_draws"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    day_key = Column(String(10), nullable=False, index=True)
    prize_id = Column(String(60), nullable=False)
    prize_name = Column(String(100), nullable=False)
    prize_type = Column(String(20), nullable=False)
    prize_value = Column(Integer, nullable=False, default=0)
    status = Column(String(20), nullable=False, default="pending")
    created_at = Column(DateTime, nullable=False, default=utc_now)
    claimed_at = Column(DateTime, nullable=True)
    __table_args__ = (UniqueConstraint("user_id", "day_key", name="uq_christmas_wheel_user_day"),)

Base.metadata.create_all(engine)

def migrate_partner_schema():
    """Migration additive : conserve les comptes et toutes les données déjà présentes."""
    with engine.begin() as connection:
        if DATABASE_URL.startswith("sqlite"):
            columns = {row[1] for row in connection.execute(text("PRAGMA table_info(users)")).fetchall()}
        else:
            columns = {row[0] for row in connection.execute(text(
                "SELECT column_name FROM information_schema.columns WHERE table_name = 'users'"
            )).fetchall()}
        if "partner_status" not in columns:
            connection.execute(text(
                "ALTER TABLE users ADD COLUMN partner_status VARCHAR(20) NOT NULL DEFAULT 'free'"
            ))

migrate_partner_schema()

def migrate_news_schema():
    """Ajoute les champs de notifications liés aux actualités sans toucher aux données existantes."""
    with engine.begin() as connection:
        if DATABASE_URL.startswith("sqlite"):
            columns = {row[1] for row in connection.execute(text("PRAGMA table_info(user_notifications)")).fetchall()}
        else:
            columns = {row[0] for row in connection.execute(text(
                "SELECT column_name FROM information_schema.columns WHERE table_name = 'user_notifications'"
            )).fetchall()}
        if "notification_type" not in columns:
            connection.execute(text("ALTER TABLE user_notifications ADD COLUMN notification_type VARCHAR(30) NOT NULL DEFAULT 'general'"))
        if "related_id" not in columns:
            connection.execute(text("ALTER TABLE user_notifications ADD COLUMN related_id INTEGER"))

migrate_news_schema()

def migrate_mystery_chest_schema():
    """Ajoute le compteur XP bonus sans modifier les données existantes."""
    with engine.begin() as connection:
        if DATABASE_URL.startswith("sqlite"):
            columns = {row[1] for row in connection.execute(text("PRAGMA table_info(users)")).fetchall()}
        else:
            columns = {row[0] for row in connection.execute(text(
                "SELECT column_name FROM information_schema.columns WHERE table_name = 'users'"
            )).fetchall()}
        if "xp_bonus" not in columns:
            connection.execute(text(
                "ALTER TABLE users ADD COLUMN xp_bonus INTEGER NOT NULL DEFAULT 0"
            ))

migrate_mystery_chest_schema()

app = FastAPI(title="Cache Radar API", version="0.8.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def db():
    s = SessionLocal()
    try: yield s
    finally: s.close()

def verify_init_data(init_data):
    if not BOT_TOKEN: raise HTTPException(503, "BOT_TOKEN non configuré : authentification Telegram indisponible.")
    pairs = urllib.parse.parse_qsl(init_data, keep_blank_values=True)
    parsed = {}
    for key, value in pairs:
        if key in parsed: raise HTTPException(401, "Données Telegram ambiguës.")
        parsed[key] = value
    received = parsed.pop("hash", None)
    if not received: raise HTTPException(401, "Données Telegram manquantes.")
    check = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, received): raise HTTPException(401, "Signature Telegram invalide.")
    try: auth_date = int(parsed.get("auth_date", "0"))
    except (TypeError, ValueError): raise HTTPException(401, "Date de session Telegram invalide.")
    if auth_date <= 0 or time.time() - auth_date > 86400 or auth_date - time.time() > 60:
        raise HTTPException(401, "Session Telegram expirée ou invalide.")
    try: return json.loads(parsed["user"])
    except Exception: raise HTTPException(401, "Profil Telegram illisible.")

def new_user(tg):
    return User(telegram_id=str(tg["id"]), username=tg.get("username", ""),
                first_name=tg.get("first_name", ""), referral_code="CR" + secrets.token_hex(4).upper())

def current_user(request: Request, x_telegram_init_data: str = Header(default=""), session: Session = Depends(db)):
    if not x_telegram_init_data: raise HTTPException(401, "Ouvre Cache Radar depuis Telegram.")
    tg = verify_init_data(x_telegram_init_data)
    user = session.query(User).filter_by(telegram_id=str(tg["id"])).first()
    if not user:
        user = new_user(tg); session.add(user)
        try: session.commit()
        except IntegrityError:
            session.rollback(); user = session.query(User).filter_by(telegram_id=str(tg["id"])).first()
        if user is None: raise HTTPException(500, "Création du compte impossible.")
    else:
        user.username = tg.get("username", ""); user.first_name = tg.get("first_name", "")
        if not user.referral_code: user.referral_code = "CR" + secrets.token_hex(4).upper()
        session.commit()

    # Enregistre une seule fois chaque session Telegram WebApp (auth_date),
    # même si le frontend effectue plusieurs appels API pendant cette session.
    auth_date = int(json.loads(urllib.parse.parse_qs(x_telegram_init_data).get("user", ["{}"])[0]) and
                    dict(urllib.parse.parse_qsl(x_telegram_init_data, keep_blank_values=True)).get("auth_date", "0"))
    if auth_date > 0:
        already_recorded = session.query(LoginEvent.id).filter_by(
            user_id=user.id, telegram_auth_date=auth_date
        ).first()
        if not already_recorded:
            agent = (request.headers.get("user-agent") or "")[:300]
            session.add(LoginEvent(
                user_id=user.id,
                telegram_auth_date=auth_date,
                connected_at=datetime.fromtimestamp(auth_date, tz=timezone.utc).replace(tzinfo=None),
                user_agent=agent,
                source="telegram_webapp",
            ))
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
    return user

@app.get("/security/logins")
def security_login_history(user: User = Depends(current_user), session: Session = Depends(db)):
    events = (
        session.query(LoginEvent)
        .filter_by(user_id=user.id)
        .order_by(LoginEvent.connected_at.desc(), LoginEvent.id.desc())
        .limit(30)
        .all()
    )
    return {
        "items": [
            {
                "id": event.id,
                "connected_at": event.connected_at.isoformat() + "Z",
                "device": event.user_agent or "Appareil non identifié",
                "source": "Telegram",
            }
            for event in events
        ],
        "note": "Historique des sessions Telegram WebApp observées par Cache Radar. La déconnexion des sessions Telegram se gère depuis Telegram."
    }


def seed(session):
    samples = [
        ("Culture générale", "Quelle est la capitale de l'Italie ?", ["Rome", "Milan", "Naples", "Florence"], 0),
        ("Sciences", "Quelle planète est surnommée la planète rouge ?", ["Vénus", "Mars", "Jupiter", "Mercure"], 1),
        ("Histoire", "En quelle année le mur de Berlin est-il tombé ?", ["1987", "1989", "1991", "1993"], 1),
        ("Géographie", "Quel est le plus grand océan ?", ["Atlantique", "Indien", "Pacifique", "Arctique"], 2),
        ("Technologie", "Que signifie HTML ?", ["HyperText Markup Language", "High Transfer Machine Link", "Home Tool Markup Language", "Hyperlink Text Mode"], 0)]
    existing = {q.strip().casefold() for (q,) in session.query(Quiz.question).all()}
    for i, (title, question, options, correct) in enumerate(samples):
        if question.casefold() not in existing:
            session.add(Quiz(title=title, question=question, options_json=json.dumps(options, ensure_ascii=False),
                             correct_index=correct, kind="free" if i < 3 else "vip"))
    session.commit()

with SessionLocal() as s: seed(s)

class AnswerIn(BaseModel):
    option_index: int = Field(ge=0, le=10)
class ReferralIn(BaseModel):
    code: str


class SupportTicketIn(BaseModel):
    subject: str = Field(min_length=3, max_length=120)
    category: str = Field(default="Autre", pattern="^(Compte|Quiz|Portefeuille|Retrait|VIP|Parrainage|Autre)$")
    message: str = Field(min_length=10, max_length=4000)


class SupportMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class AdminSupportReplyIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    status: str = Field(default="answered", pattern="^(in_progress|answered|closed)$")


class AdminQuizIn(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    question: str = Field(min_length=5, max_length=1000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0, le=5)
    kind: str = Field(pattern="^(free|vip)$")

class NewsArticleIn(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    summary: str = Field(default="", max_length=300)
    content: str = Field(min_length=5, max_length=6000)
    category: str = Field(default="actualite", pattern="^(actualite|nouveaute|evenement|important)$")
    is_published: bool = False
    is_pinned: bool = False

class WithdrawalIn(BaseModel):
    amount_eur: Decimal = Field(ge=Decimal("2000"))
    method: str = Field(pattern="^(IBAN|PayPal|iban|paypal)$")
    destination: str = Field(min_length=4, max_length=180)
class AdminUserAdjustmentIn(BaseModel):
    euro_delta: Decimal = Field(default=Decimal("0"), ge=Decimal("-1000000000"), le=Decimal("1000000000"))
    points_delta: int = Field(default=0, ge=-1000000000, le=1000000000)
    note: str = Field(default="Ajustement administrateur", max_length=200)

def normalize_withdrawal_destination(method, destination):
    method = (method or "").strip().lower().replace(" ", "_")
    method = {"iban":"iban", "bank":"iban", "bank_transfer":"iban", "virement":"iban",
              "virement_bancaire":"iban", "paypal":"paypal"}.get(method)
    if not method: raise HTTPException(400, "Choisis un moyen de retrait : IBAN ou PayPal.")
    destination = (destination or "").strip()
    if method == "iban":
        iban = re.sub(r"\s+", "", destination).upper()
        if not re.fullmatch(r"[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}", iban): raise HTTPException(400, "IBAN invalide. Vérifie le pays, la clé et le numéro.")
        rearranged = iban[4:] + iban[:4]
        numeric = "".join(str(ord(c)-55) if c.isalpha() else c for c in rearranged)
        remainder = 0
        for digit in numeric: remainder = (remainder * 10 + int(digit)) % 97
        if remainder != 1: raise HTTPException(400, "La clé de contrôle de cet IBAN est invalide.")
        return method, iban
    email = destination.lower()
    if len(email) > 180 or not re.fullmatch(r"[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+", email, re.I):
        raise HTTPException(400, "Adresse e-mail PayPal invalide.")
    return method, email

def vip_is_active(user):
    return bool(user.vip and user.vip_until and as_utc(user.vip_until) > utc_now())
def attempts_in_last_24h(session, user_id, kind):
    return session.query(Attempt).join(Quiz, Attempt.quiz_id == Quiz.id).filter(
        Attempt.user_id == user_id, Quiz.kind == kind, Attempt.created_at >= paris_day_start_utc()).count()
def profile(user):
    return {"telegram_id": user.telegram_id, "username": user.username, "first_name": user.first_name,
            "vip": vip_is_active(user), "vip_until": as_utc(user.vip_until).isoformat() if user.vip_until else None,
            "points": user.points, "balance_eur": str(user.euro_balance), "referral_code": user.referral_code,
            "partner_status": getattr(user, "partner_status", "free"),
            "badges": (["PARTENAIRE"] if getattr(user, "partner_status", "free") == "approved" else [])
                      + (["VIP"] if vip_is_active(user) else
                         ([] if getattr(user, "partner_status", "free") == "approved" else ["GRATUIT"]))}
def credit_referral_bonus(session, new_user_record, sponsor):
    is_partner = getattr(sponsor, "partner_status", "free") == "approved"
    member_bonus = PARTNER_NEW_MEMBER_BONUS if is_partner else REF_BONUS
    sponsor_bonus = PARTNER_REFERRER_BONUS if is_partner else REF_BONUS
    new_user_record.euro_balance = (Decimal(new_user_record.euro_balance or 0) + member_bonus).quantize(CENT)
    sponsor.euro_balance = (Decimal(sponsor.euro_balance or 0) + sponsor_bonus).quantize(CENT)
    session.add(Ledger(user_id=new_user_record.id, amount_eur=member_bonus, kind="referral_bonus",
        note="Bonus de bienvenue partenaire" if is_partner else "Bonus de bienvenue parrainage"))
    session.add(Ledger(user_id=sponsor.id, amount_eur=sponsor_bonus, kind="referral_bonus",
        note="Bonus partenaire" if is_partner else "Bonus de parrainage"))

def credit_partner_commission(session, earning_user, amount, source_label):
    amount = Decimal(amount or 0).quantize(CENT, rounding=ROUND_HALF_UP)
    if amount <= 0 or not earning_user.referred_by:
        return Decimal("0.00")
    sponsor = session.query(User).filter_by(id=earning_user.referred_by).first()
    if not sponsor or getattr(sponsor, "partner_status", "free") != "approved":
        return Decimal("0.00")
    commission = (amount * PARTNER_COMMISSION_RATE).quantize(CENT, rounding=ROUND_HALF_UP)
    if commission <= 0:
        return Decimal("0.00")
    sponsor.euro_balance = (Decimal(sponsor.euro_balance or 0) + commission).quantize(CENT)
    session.add(Ledger(user_id=sponsor.id, amount_eur=commission, kind="referral_commission",
        note=f"Commission partenaire 50 % — {source_label} — filleul {earning_user.telegram_id}"))
    return commission

# Import externe volontairement limité par requête pour éviter de bloquer le chargement des quiz.
QUIZZAPI_CATEGORIES = ("culture_generale", "histoire", "geographie", "science", "art_litterature",
                       "tv_cinema", "sport", "musique", "jeux_videos", "gastronomie")
QUIZZAPI_DIFFICULTIES = ("facile", "moyen", "difficile")
QUIZ_BANK_TARGET = max(1000, int(os.getenv("QUIZ_BANK_TARGET", "1000")))
QUIZ_IMPORT_LOCK = threading.Lock()
QUIZ_IMPORT_CURSOR = 0

def import_external_quizzes(session, preferred_kind="free", batch_requests=2):
    global QUIZ_IMPORT_CURSOR
    total = session.query(Quiz).filter_by(active=True).count()
    if total >= QUIZ_BANK_TARGET: return 0
    counts = {kind: session.query(Quiz).filter_by(kind=kind, active=True).count() for kind in ("free", "vip")}
    existing = {(question or "").strip().casefold() for (question,) in session.query(Quiz.question).all() if question}
    imported = 0
    for _ in range(max(1, min(int(batch_requests), 2))):
        if total + imported >= QUIZ_BANK_TARGET: break
        category_index = QUIZ_IMPORT_CURSOR % len(QUIZZAPI_CATEGORIES)
        difficulty_index = (QUIZ_IMPORT_CURSOR // len(QUIZZAPI_CATEGORIES)) % len(QUIZZAPI_DIFFICULTIES)
        category = QUIZZAPI_CATEGORIES[category_index]
        difficulty = QUIZZAPI_DIFFICULTIES[difficulty_index]
        QUIZ_IMPORT_CURSOR += 1
        if counts[preferred_kind] < 30: destination_kind = preferred_kind
        else: destination_kind = "free" if counts["free"] <= counts["vip"] else "vip"
        try:
            response = httpx.get("https://quizzapi.fr/api/v2/quiz",
                params={"limit": 50, "category": category, "difficulty": difficulty}, timeout=5.0)
            response.raise_for_status()
            payload = response.json()
            questions = payload.get("quizzes", []) if isinstance(payload, dict) else []
            if not isinstance(questions, list): continue
            for item in questions:
                if not isinstance(item, dict): continue
                question = html.unescape(str(item.get("question") or "").strip())
                answer_text = html.unescape(str(item.get("answer") or "").strip())
                bad_raw = item.get("badAnswers", [])
                bad_answers = [html.unescape(str(value).strip()) for value in bad_raw
                    if isinstance(value, (str, int, float)) and str(value).strip()] if isinstance(bad_raw, list) else []
                if not question or not answer_text or question.casefold() in existing: continue
                options = []
                for value in [answer_text] + bad_answers:
                    if value and value.casefold() not in {option.casefold() for option in options}: options.append(value)
                if len(options) < 4: continue
                options = options[:4]; random.shuffle(options)
                session.add(Quiz(title=str(item.get("category") or category).replace("_", " ").title(),
                    question=question, options_json=json.dumps(options, ensure_ascii=False),
                    correct_index=options.index(answer_text), kind=destination_kind, active=True))
                existing.add(question.casefold()); imported += 1; counts[destination_kind] += 1
                if total + imported >= QUIZ_BANK_TARGET: break
            session.commit()
        except Exception as exc:
            session.rollback(); print(f"Import QuizzAPI ({category}/{difficulty}) indisponible : {exc}")
    return imported

def import_quiz_bank_task(preferred_kind="free"):
    if not QUIZ_IMPORT_LOCK.acquire(blocking=False): return
    session = SessionLocal()
    try:
        added = import_external_quizzes(session, preferred_kind=preferred_kind, batch_requests=2)
        if added:
            total = session.query(Quiz).filter_by(active=True).count()
            print(f"Banque de quiz : +{added} questions ; total {total}/{QUIZ_BANK_TARGET}.")
    except Exception as exc:
        session.rollback(); print(f"Import de la banque interrompu sans bloquer l'application : {exc}")
    finally:
        session.close(); QUIZ_IMPORT_LOCK.release()

def get_daily_quiz_ids(session, kind, limit, day_key):
    selected = session.query(QuizDailySelection).filter_by(day_key=day_key, kind=kind).order_by(QuizDailySelection.position.asc()).all()
    selected_ids = [row.quiz_id for row in selected]
    if len(selected_ids) < limit:
        candidates = session.query(Quiz).filter_by(kind=kind, active=True).all()
        already_selected = set(selected_ids)
        recent_rows = session.query(QuizDailySelection.quiz_id).filter(
            QuizDailySelection.kind == kind,
            QuizDailySelection.day_key >= (datetime.now(PARIS_TZ).date() - timedelta(days=90)).isoformat()).all()
        recent_ids = {row[0] for row in recent_rows}
        fresh = [quiz for quiz in candidates if quiz.id not in recent_ids and quiz.id not in already_selected]
        recently_used = [quiz for quiz in candidates if quiz.id in recent_ids and quiz.id not in already_selected]
        random.shuffle(fresh); random.shuffle(recently_used)
        additions = (fresh + recently_used)[:limit - len(selected_ids)]
        next_position = max((row.position for row in selected), default=-1) + 1
        try:
            for offset, quiz in enumerate(additions):
                session.add(QuizDailySelection(day_key=day_key, kind=kind, quiz_id=quiz.id, position=next_position + offset))
            if additions:
                session.commit(); selected_ids.extend(quiz.id for quiz in additions)
        except IntegrityError:
            session.rollback()
            selected_ids = [row.quiz_id for row in session.query(QuizDailySelection).filter_by(
                day_key=day_key, kind=kind).order_by(QuizDailySelection.position.asc()).all()]
        return selected_ids
    if selected_ids: return selected_ids
    candidates = session.query(Quiz).filter_by(kind=kind, active=True).all()
    recent_rows = session.query(QuizDailySelection.quiz_id).filter(
        QuizDailySelection.kind == kind,
        QuizDailySelection.day_key >= (datetime.now(PARIS_TZ).date() - timedelta(days=90)).isoformat()).all()
    recent_ids = {row[0] for row in recent_rows}
    fresh = [quiz for quiz in candidates if quiz.id not in recent_ids]
    recently_used = [quiz for quiz in candidates if quiz.id in recent_ids]
    random.shuffle(fresh); random.shuffle(recently_used); chosen = (fresh + recently_used)[:limit]
    try:
        for position, quiz in enumerate(chosen):
            session.add(QuizDailySelection(day_key=day_key, kind=kind, quiz_id=quiz.id, position=position))
        session.commit()
    except IntegrityError:
        session.rollback()
        return [row.quiz_id for row in session.query(QuizDailySelection).filter_by(
            day_key=day_key, kind=kind).order_by(QuizDailySelection.position.asc()).all()]
    return [quiz.id for quiz in chosen]

@app.get("/health")
def health(): return {"ok": True, "service": "Cache Radar API"}
@app.post("/auth/telegram")
def auth_telegram(x_telegram_init_data: str = Header(default=""), session: Session = Depends(db)):
    return profile(current_user(x_telegram_init_data, session))
@app.get("/me")
def me(user: User = Depends(current_user)): return profile(user)

@app.get("/leaderboard/weekly")
def weekly_leaderboard(session: Session = Depends(db), user: User = Depends(current_user)):
    """Classement hebdomadaire symbolique basé sur les bonnes réponses."""
    now = utc_now()
    paris_now = now.astimezone(PARIS_TZ)
    week_start_local = paris_now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=paris_now.weekday())
    next_week_start_local = week_start_local + timedelta(days=7)
    week_start_utc = week_start_local.astimezone(timezone.utc)
    next_week_start_utc = next_week_start_local.astimezone(timezone.utc)

    rows = (session.query(
                User.id,
                User.username,
                User.first_name,
                func.count(Attempt.id).label("correct_answers"),
                func.max(Attempt.created_at).label("reached_at")
            )
            .join(Attempt, Attempt.user_id == User.id)
            .filter(
                Attempt.correct.is_(True),
                Attempt.created_at >= week_start_utc,
                Attempt.created_at < next_week_start_utc
            )
            .group_by(User.id, User.username, User.first_name)
            .all())

    ranked = sorted(rows, key=lambda row: (
        -int(row.correct_answers or 0),
        as_utc(row.reached_at) if row.reached_at else datetime.max.replace(tzinfo=timezone.utc),
        row.id
    ))

    entries = []
    my_rank = None
    my_correct_answers = 0
    for position, row in enumerate(ranked, start=1):
        name = (row.first_name or "").strip() or (("@" + row.username.strip()) if row.username else "Membre")
        badge = ("Champion de la semaine" if position == 1 else
                 "Vice-champion" if position == 2 else
                 "Podium" if position == 3 else None)
        entry = {
            "rank": position,
            "name": name,
            "username": row.username or "",
            "correct_answers": int(row.correct_answers or 0),
            "badge": badge,
            "is_me": row.id == user.id
        }
        if row.id == user.id:
            my_rank = position
            my_correct_answers = entry["correct_answers"]
        if position <= 10:
            entries.append(entry)

    return {
        "timezone": "Europe/Paris",
        "period_start": week_start_local.isoformat(),
        "period_end": next_week_start_local.isoformat(),
        "leaderboard": entries,
        "total_players": len(ranked),
        "my_rank": my_rank,
        "my_correct_answers": my_correct_answers
    }

@app.get("/quizzes")
def quizzes(kind: str = "free", background_tasks: BackgroundTasks = None,
            session: Session = Depends(db), user: User = Depends(current_user)):
    if kind not in ("free","vip"): raise HTTPException(400, "Catégorie invalide.")
    total_bank = session.query(Quiz).filter_by(active=True).count()
    if total_bank < QUIZ_BANK_TARGET and background_tasks is not None: background_tasks.add_task(import_quiz_bank_task, kind)
    if kind == "vip" and not vip_is_active(user): return {"locked": True, "join_url": VIP_JOIN_URL, "quizzes": []}
    limit = 15 if kind == "free" else 30
    now = utc_now(); day_key = paris_day_key(now); used = attempts_in_last_24h(session, user.id, kind)
    remaining = max(0, limit-used)
    selected_ids = get_daily_quiz_ids(session, kind, limit, day_key) if remaining else []
    answered = {r[0] for r in session.query(Attempt.quiz_id).join(Quiz, Attempt.quiz_id == Quiz.id).filter(
        Attempt.user_id == user.id, Quiz.kind == kind, Attempt.created_at >= paris_day_start_utc(now)).all()}
    rows = session.query(Quiz).filter(Quiz.id.in_(selected_ids), Quiz.active.is_(True)).all() if selected_ids else []
    rows = [q for q in rows if q.id not in answered]; rows.sort(key=lambda q: selected_ids.index(q.id))
    reset = next_paris_midnight_utc(now).isoformat()
    return {"locked":False, "limit":limit, "completed":used, "remaining":remaining, "renewal_hours":24,
            "renewal_timezone":"Europe/Paris", "next_renewal_at":reset, "next_reset_at":reset,
            "quizzes":[{"id":q.id,"title":q.title,"question":q.question,"options":json.loads(q.options_json),"done":False} for q in rows]}

@app.post("/quizzes/{quiz_id}/answer")
def answer(quiz_id: int, payload: AnswerIn, session: Session = Depends(db), user: User = Depends(current_user)):
    quiz = session.query(Quiz).filter_by(id=quiz_id, active=True).first()
    if not quiz: raise HTTPException(404, "Quiz introuvable.")
    if quiz.kind not in ("free","vip"): raise HTTPException(400, "Catégorie de quiz invalide.")
    if quiz.kind == "vip" and not vip_is_active(user): raise HTTPException(403, "Accès VIP requis.")
    now = utc_now(); cutoff = paris_day_start_utc(now); day_key = paris_day_key(now)
    if not session.query(QuizDailySelection).filter_by(day_key=day_key, kind=quiz.kind, quiz_id=quiz.id).first():
        raise HTTPException(403, "Ce quiz ne fait pas partie de ta sélection du jour.")
    if session.query(Attempt).filter(Attempt.user_id==user.id, Attempt.quiz_id==quiz.id, Attempt.created_at>=cutoff).first():
        raise HTTPException(409, "Quiz déjà répondu aujourd'hui. De nouvelles questions seront disponibles à minuit (heure de Paris).")
    limit = 15 if quiz.kind=="free" else 30
    used = attempts_in_last_24h(session,user.id,quiz.kind)
    if used >= limit: raise HTTPException(429, f"Limite quotidienne de {limit} quiz atteinte. Le compteur sera renouvelé à minuit (heure de Paris).")
    options = json.loads(quiz.options_json)
    if payload.option_index >= len(options): raise HTTPException(400,"Réponse invalide.")
    correct = payload.option_index == quiz.correct_index
    attempt = Attempt(user_id=user.id, quiz_id=quiz.id, correct=correct, created_at=now, day_key=day_key)
    session.add(attempt); reward = Decimal("0.00"); commission = Decimal("0.00")
    conversion_eur = Decimal("0.00")
    converted_points = 0
    if correct:
        reward = POINT_VALUE.quantize(CENT, rounding=ROUND_HALF_UP)
        user.points = int(user.points or 0) + 1
        session.add(PointsLedger(user_id=user.id, points_delta=1, kind="quiz_point",
            note=f"Point gagné au quiz #{quiz.id}"))
        user.euro_balance = (Decimal(user.euro_balance or 0) + reward).quantize(CENT)
        session.add(Ledger(user_id=user.id, amount_eur=reward, kind="quiz_reward", note=f"Récompense du quiz #{quiz.id}"))

        # Convertit automatiquement chaque tranche complète de 100 points.
        conversion_count = int(user.points or 0) // POINTS_PER_CONVERSION
        if conversion_count:
            converted_points = conversion_count * POINTS_PER_CONVERSION
            conversion_eur = (POINTS_CONVERSION_REWARD * conversion_count).quantize(CENT)
            user.points = int(user.points or 0) - converted_points
            session.add(PointsLedger(user_id=user.id, points_delta=-converted_points,
                kind="points_conversion", note=f"Conversion automatique de {converted_points} points en {conversion_eur:.2f} €"))
            user.euro_balance = (Decimal(user.euro_balance or 0) + conversion_eur).quantize(CENT)
            session.add(Ledger(
                user_id=user.id,
                amount_eur=conversion_eur,
                kind="points_conversion",
                note=f"Conversion automatique de {converted_points} points en {conversion_eur:.2f} €",
            ))
            credit_partner_commission(session, user, conversion_eur, "conversion de points")

        if user.referred_by:
            sponsor = session.query(User).filter_by(id=user.referred_by).first()
            if sponsor and getattr(sponsor, "partner_status", "free") == "approved":
                commission = credit_partner_commission(session, user, reward, f"quiz #{quiz.id}")
            elif sponsor:
                commission = (reward * REF_RATE).quantize(CENT, rounding=ROUND_HALF_UP)
                if commission:
                    sponsor.euro_balance = (Decimal(sponsor.euro_balance or 0) + commission).quantize(CENT)
                    session.add(Ledger(user_id=sponsor.id, amount_eur=commission, kind="referral_commission",
                        note=f"Commission {REF_RATE*100:g} % — filleul {user.telegram_id}"))
    try: session.commit()
    except IntegrityError:
        session.rollback(); raise HTTPException(409, "Réponse déjà enregistrée. Ce quiz ne peut être joué qu'une fois aujourd'hui.")
    session.refresh(user); completed = attempts_in_last_24h(session,user.id,quiz.kind); reset = next_paris_midnight_utc(now).isoformat()
    return {"correct":correct,"correct_index":quiz.correct_index,"points":user.points,"balance_eur":str(user.euro_balance),
        "reward_eur":str(reward),"commission_eur":str(commission),
        "converted_points":converted_points,"conversion_eur":str(conversion_eur),
        "points_per_conversion":POINTS_PER_CONVERSION,"conversion_reward_eur":str(POINTS_CONVERSION_REWARD),
        "rewards_enabled":True,"completed":completed,
        "remaining":max(0,limit-completed),"limit":limit,"renewal_timezone":"Europe/Paris","next_renewal_at":reset,"next_reset_at":reset}

@app.post("/referrals/apply")
def apply_referral(payload: ReferralIn, session: Session = Depends(db), user: User = Depends(current_user)):
    if user.referred_by: raise HTTPException(409,"Un code de parrainage a déjà été utilisé.")
    sponsor = session.query(User).filter_by(referral_code=payload.code.strip().upper()).first()
    if not sponsor or sponsor.id==user.id: raise HTTPException(400,"Code invalide.")
    user.referred_by=sponsor.id; credit_referral_bonus(session,user,sponsor); session.commit()
    return {"ok":True,"message":"Parrainage enregistré."}



class PartnerApplicationIn(BaseModel):
    message: str = Field(default="", max_length=1000)

class PartnerDecisionIn(BaseModel):
    status: str = Field(pattern="^(approved|rejected)$")
    admin_note: str = Field(default="", max_length=500)

@app.get("/partners/status")
def partner_status(session: Session = Depends(db), user: User = Depends(current_user)):
    application = session.query(PartnerApplication).filter_by(user_id=user.id).first()
    approved = getattr(user, "partner_status", "free") == "approved"

    # Le tableau de bord reprend uniquement les filleuls et mouvements réellement enregistrés.
    referral_users = (session.query(User)
                      .filter(User.referred_by == user.id)
                      .order_by(User.created_at.desc(), User.id.desc())
                      .all())
    commission_rows = (session.query(Ledger)
                       .filter(Ledger.user_id == user.id,
                               Ledger.kind == "referral_commission",
                               Ledger.amount_eur > 0)
                       .order_by(Ledger.created_at.desc(), Ledger.id.desc())
                       .all())
    bonus_rows = (session.query(Ledger)
                  .filter(Ledger.user_id == user.id,
                          Ledger.kind == "referral_bonus",
                          Ledger.amount_eur > 0)
                  .order_by(Ledger.created_at.desc(), Ledger.id.desc())
                  .all())

    total_commission = sum((Decimal(row.amount_eur or 0) for row in commission_rows), Decimal("0.00"))
    total_bonus = sum((Decimal(row.amount_eur or 0) for row in bonus_rows), Decimal("0.00"))

    # Evolution sur les six derniers mois calendaires, selon l'heure de Paris.
    local_today = utc_now().astimezone(PARIS_TZ).date()
    month_cursor = local_today.replace(day=1)
    month_starts = []
    for _ in range(6):
        month_starts.append(month_cursor)
        month_cursor = (month_cursor - timedelta(days=1)).replace(day=1)
    month_starts.reverse()
    evolution = []
    for month_start in month_starts:
        if month_start.month == 12:
            next_month = month_start.replace(year=month_start.year + 1, month=1)
        else:
            next_month = month_start.replace(month=month_start.month + 1)
        start_utc = datetime.combine(month_start, datetime.min.time(), tzinfo=PARIS_TZ).astimezone(timezone.utc)
        end_utc = datetime.combine(next_month, datetime.min.time(), tzinfo=PARIS_TZ).astimezone(timezone.utc)
        new_referrals = sum(
            1 for referred in referral_users
            if referred.created_at and start_utc <= as_utc(referred.created_at) < end_utc
        )
        month_commission = sum(
            (Decimal(row.amount_eur or 0) for row in commission_rows
             if row.created_at and start_utc <= as_utc(row.created_at) < end_utc),
            Decimal("0.00")
        )
        month_bonus = sum(
            (Decimal(row.amount_eur or 0) for row in bonus_rows
             if row.created_at and start_utc <= as_utc(row.created_at) < end_utc),
            Decimal("0.00")
        )
        evolution.append({
            "month": month_start.strftime("%Y-%m"),
            "referrals": new_referrals,
            "commission_eur": str(month_commission.quantize(CENT)),
            "bonus_eur": str(month_bonus.quantize(CENT)),
        })

    recent_referrals = []
    for referred in referral_users[:50]:
        display_name = (referred.first_name or "").strip() or (
            ("@" + referred.username.lstrip("@")) if referred.username else "Membre"
        )
        recent_referrals.append({
            "name": display_name,
            "joined_at": as_utc(referred.created_at).isoformat() if referred.created_at else None,
            "vip": vip_is_active(referred),
            "partner": getattr(referred, "partner_status", "free") == "approved",
        })

    return {
        "partner_status": getattr(user, "partner_status", "free"),
        "application": None if not application else {
            "status": application.status, "message": application.message,
            "admin_note": application.admin_note,
            "created_at": as_utc(application.created_at).isoformat() if application.created_at else None,
        },
        "referral_code": user.referral_code if approved else None,
        "referral_link": f"https://t.me/{BOT_USERNAME}?start={user.referral_code}" if approved else None,
        "referrals_count": len(referral_users),
        "referrals": recent_referrals,
        "commission_total_eur": str(total_commission.quantize(CENT)),
        "bonus_total_eur": str(total_bonus.quantize(CENT)),
        "referral_gains_total_eur": str((total_commission + total_bonus).quantize(CENT)),
        "commission_rate": str(PARTNER_COMMISSION_RATE if approved else REF_RATE),
        "referrer_bonus_eur": str(PARTNER_REFERRER_BONUS if approved else REF_BONUS),
        "new_member_bonus_eur": str(PARTNER_NEW_MEMBER_BONUS if approved else REF_BONUS),
        "evolution": evolution,
    }

@app.get("/partners/commissions")
def partner_commissions_history(
    limit: int = 20,
    offset: int = 0,
    session: Session = Depends(db),
    user: User = Depends(current_user),
):
    """Historique paginé des commissions et bonus réellement crédités au partenaire."""
    if getattr(user, "partner_status", "free") != "approved":
        raise HTTPException(403, "Cet historique est réservé aux comptes partenaires approuvés.")

    limit = max(1, min(int(limit), 50))
    offset = max(0, int(offset))

    base_query = session.query(Ledger).filter(
        Ledger.user_id == user.id,
        Ledger.kind.in_(("referral_commission", "referral_bonus")),
        Ledger.amount_eur > 0,
    )
    total_count = base_query.count()
    rows = (base_query
            .order_by(Ledger.created_at.desc(), Ledger.id.desc())
            .offset(offset)
            .limit(limit)
            .all())

    total_commissions = (session.query(Ledger)
                         .filter(Ledger.user_id == user.id,
                                 Ledger.kind == "referral_commission",
                                 Ledger.amount_eur > 0)
                         .with_entities(Ledger.amount_eur)
                         .all())
    total_bonuses = (session.query(Ledger)
                     .filter(Ledger.user_id == user.id,
                             Ledger.kind == "referral_bonus",
                             Ledger.amount_eur > 0)
                     .with_entities(Ledger.amount_eur)
                     .all())
    commission_total = sum((Decimal(row[0] or 0) for row in total_commissions), Decimal("0.00"))
    bonus_total = sum((Decimal(row[0] or 0) for row in total_bonuses), Decimal("0.00"))

    # Résout les identifiants Telegram présents dans les notes historiques,
    # sans exposer ces identifiants bruts dans la réponse API.
    referred_ids = set()
    for row in rows:
        match = re.search(r"filleul\\s+([^\\s]+)", row.note or "", flags=re.IGNORECASE)
        if match:
            referred_ids.add(match.group(1))
    referred_users = {}
    if referred_ids:
        found_users = session.query(User).filter(User.telegram_id.in_(list(referred_ids))).all()
        for referred in found_users:
            referred_users[str(referred.telegram_id)] = (
                (referred.first_name or "").strip()
                or (("@" + referred.username.lstrip("@")) if referred.username else "Membre")
            )

    items = []
    for row in rows:
        note = row.note or ""
        match = re.search(r"filleul\\s+([^\\s]+)", note, flags=re.IGNORECASE)
        referred_label = referred_users.get(match.group(1)) if match else None
        is_commission = row.kind == "referral_commission"
        if is_commission:
            label = "Commission partenaire"
            source = note.split("—", 2)[1].strip() if "—" in note else "Commission"
        else:
            label = "Bonus partenaire"
            source = "Bonus de parrainage"

        items.append({
            "id": row.id,
            "type": "commission" if is_commission else "bonus",
            "label": label,
            "source": source,
            "referral_name": referred_label,
            "amount_eur": str(Decimal(row.amount_eur or 0).quantize(CENT)),
            "status": "credited",
            "status_label": "Créditée au portefeuille",
            "created_at": as_utc(row.created_at).isoformat() if row.created_at else None,
        })

    return {
        "items": items,
        "total_count": total_count,
        "limit": limit,
        "offset": offset,
        "has_more": offset + len(items) < total_count,
        "commission_total_eur": str(commission_total.quantize(CENT)),
        "bonus_total_eur": str(bonus_total.quantize(CENT)),
        "total_eur": str((commission_total + bonus_total).quantize(CENT)),
    }


@app.get("/referrals/dashboard")
def referrals_dashboard(session: Session = Depends(db), user: User = Depends(current_user)):
    """Tableau de bord des invitations entre amis, distinct des commissions partenaires."""
    referral_users = (session.query(User)
                      .filter(User.referred_by == user.id)
                      .order_by(User.created_at.desc(), User.id.desc())
                      .all())
    bonus_rows = (session.query(Ledger)
                  .filter(Ledger.user_id == user.id,
                          Ledger.kind == "referral_bonus",
                          Ledger.amount_eur > 0)
                  .order_by(Ledger.created_at.desc(), Ledger.id.desc())
                  .all())
    total_bonus = sum((Decimal(row.amount_eur or 0) for row in bonus_rows), Decimal("0.00"))

    # Evolution sur les six derniers mois calendaires, heure de Paris.
    local_today = utc_now().astimezone(PARIS_TZ).date()
    month_cursor = local_today.replace(day=1)
    month_starts = []
    for _ in range(6):
        month_starts.append(month_cursor)
        month_cursor = (month_cursor - timedelta(days=1)).replace(day=1)
    month_starts.reverse()

    evolution = []
    for month_start in month_starts:
        next_month = (month_start.replace(year=month_start.year + 1, month=1)
                      if month_start.month == 12
                      else month_start.replace(month=month_start.month + 1))
        start_utc = datetime.combine(month_start, datetime.min.time(), tzinfo=PARIS_TZ).astimezone(timezone.utc)
        end_utc = datetime.combine(next_month, datetime.min.time(), tzinfo=PARIS_TZ).astimezone(timezone.utc)
        monthly_referrals = sum(
            1 for referred in referral_users
            if referred.created_at and start_utc <= as_utc(referred.created_at) < end_utc
        )
        monthly_bonus = sum(
            (Decimal(row.amount_eur or 0) for row in bonus_rows
             if row.created_at and start_utc <= as_utc(row.created_at) < end_utc),
            Decimal("0.00")
        )
        evolution.append({
            "month": month_start.strftime("%Y-%m"),
            "referrals": monthly_referrals,
            "bonus_eur": str(monthly_bonus.quantize(CENT)),
        })

    recent_referrals = []
    for referred in referral_users[:50]:
        display_name = (referred.first_name or "").strip() or (
            ("@" + referred.username.lstrip("@")) if referred.username else "Ami"
        )
        recent_referrals.append({
            "name": display_name,
            "joined_at": as_utc(referred.created_at).isoformat() if referred.created_at else None,
            "vip": vip_is_active(referred),
            "partner": getattr(referred, "partner_status", "free") == "approved",
        })

    return {
        "referral_code": user.referral_code,
        "referral_link": f"https://t.me/{BOT_USERNAME}?start={user.referral_code}",
        "referrals_count": len(referral_users),
        "referrals": recent_referrals,
        "bonus_total_eur": str(total_bonus.quantize(CENT)),
        "referrer_bonus_eur": str(REF_BONUS),
        "new_member_bonus_eur": str(REF_BONUS),
        "evolution": evolution,
    }


@app.post("/partners/apply")
def apply_to_partner_program(payload: PartnerApplicationIn, session: Session = Depends(db), user: User = Depends(current_user)):
    if getattr(user, "partner_status", "free") == "approved":
        raise HTTPException(409, "Tu es déjà partenaire.")
    existing = session.query(PartnerApplication).filter_by(user_id=user.id).first()
    if existing and existing.status == "pending":
        raise HTTPException(409, "Ta candidature est déjà en attente.")
    if existing:
        existing.message = payload.message.strip()
        existing.status = "pending"
        existing.admin_note = ""
        existing.created_at = utc_now()
        existing.reviewed_at = None
    else:
        session.add(PartnerApplication(user_id=user.id, message=payload.message.strip()))
    session.commit()
    return {"ok": True, "status": "pending", "message": "Ta candidature partenaire a été envoyée."}

@app.post("/vip/create-invoice")
async def create_vip_invoice(user: User = Depends(current_user)):
    if vip_is_active(user): raise HTTPException(409,"Ton accès VIP est déjà actif.")
    if not BOT_TOKEN: raise HTTPException(503,"BOT_TOKEN non configuré.")
    payload=f"cache-radar-vip-monthly:{user.telegram_id}:{secrets.token_urlsafe(12)}"
    body={"title":"Cache Radar VIP","description":"Accès VIP Cache Radar pendant 30 jours.","payload":payload,
        "currency":"XTR","prices":[{"label":"Accès VIP 30 jours","amount":VIP_PRICE_STARS}],"subscription_period":2592000}
    async with httpx.AsyncClient(timeout=15) as client: response=await client.post(f"https://api.telegram.org/bot{BOT_TOKEN}/createInvoiceLink",json=body)
    data=response.json()
    if not response.is_success or not data.get("ok"): raise HTTPException(502,"Telegram n'a pas pu créer la facture VIP.")
    return {"invoice_url":data["result"],"currency":"XTR","price_stars":VIP_PRICE_STARS,"period_days":30}

async def telegram_call(method,payload):
    if not BOT_TOKEN: raise RuntimeError("BOT_TOKEN non configuré.")
    async with httpx.AsyncClient(timeout=10) as client:
        response=await client.post(f"https://api.telegram.org/bot{BOT_TOKEN}/{method}",json=payload)
    data=response.json()
    if not response.is_success or not data.get("ok"): raise RuntimeError(f"Telegram {method}: {data.get('description','erreur inconnue')}")
    return data.get("result")
async def send_bot_message(chat_id,message_text,app_button=True):
    data={"chat_id":chat_id,"text":message_text,"disable_web_page_preview":True}
    if app_button: data["reply_markup"]={"inline_keyboard":[[{"text":"🚀 Ouvrir Cache Radar","web_app":{"url":WEBAPP_URL}}]]}
    try: await telegram_call("sendMessage",data)
    except Exception as exc: print(f"Échec envoi message Telegram: {exc}")
def get_or_create_bot_user(tg,session):
    if not tg.get("id"): return None
    user=session.query(User).filter_by(telegram_id=str(tg["id"])).first()
    if not user:
        user=new_user(tg); session.add(user); session.commit(); session.refresh(user)
    else:
        user.username=tg.get("username",""); user.first_name=tg.get("first_name","")
        if not user.referral_code: user.referral_code="CR"+secrets.token_hex(4).upper()
        session.commit()
    return user
async def handle_bot_message(message,session):
    tg=message.get("from") or {}; chat_id=(message.get("chat") or {}).get("id")
    if not chat_id or tg.get("is_bot"): return
    user=get_or_create_bot_user(tg,session); raw=(message.get("text") or "").strip()
    if not raw: return
    parts=raw.split(maxsplit=1); command=parts[0].split("@")[0].lower(); argument=parts[1].strip() if len(parts)>1 else ""
    if command=="/start":
        if argument and user and not user.referred_by:
            sponsor=session.query(User).filter_by(referral_code=argument.upper()).first()
            if sponsor and sponsor.id!=user.id: user.referred_by=sponsor.id; credit_referral_bonus(session,user,sponsor); session.commit()
        await send_bot_message(chat_id,f"Bonjour {tg.get('first_name') or ''} ! Bienvenue sur Cache Radar.\n\nRéponds aux quiz, cumule des points et découvre l'espace VIP.")
    elif command in ("/app","/quiz"): await send_bot_message(chat_id,"Ouvre Cache Radar pour accéder aux quiz, consulter tes points et suivre ton compte.")
    elif command=="/vip": await send_bot_message(chat_id,f"⭐ Cache Radar VIP\nAccès VIP pendant 30 jours. Tarif : {VIP_PRICE_STARS} Stars.\nL'achat se fait dans l'application avec Telegram Stars.")
    elif command=="/wallet" and user: await send_bot_message(chat_id,f"👛 Ton portefeuille Cache Radar\nPoints : {user.points}\nSolde comptabilisé : {Decimal(user.euro_balance or 0):.2f} €\nRetraits manuels : {'activés' if WITHDRAWALS_ENABLED else 'en attente de configuration'}")
    elif command=="/referral" and user:
        link=f"https://t.me/{BOT_USERNAME}?start={user.referral_code}"
        await send_bot_message(chat_id,f"🤝 Ton code : {user.referral_code}\nTon lien : {link}",app_button=False)
    elif command=="/help": await send_bot_message(chat_id,"Commandes Cache Radar :\n/start — démarrer\n/app — ouvrir l'application\n/quiz — accéder aux quiz\n/vip — découvrir VIP\n/wallet — portefeuille\n/referral — lien de parrainage\n/help — aide")
    else: await send_bot_message(chat_id,"Commande inconnue. Envoie /help pour voir les commandes disponibles.")

@app.post("/telegram/webhook")
async def telegram_webhook(request: Request,x_telegram_bot_api_secret_token: str=Header(default=""),session: Session=Depends(db)):
    if not TELEGRAM_WEBHOOK_SECRET or not secrets.compare_digest(x_telegram_bot_api_secret_token,TELEGRAM_WEBHOOK_SECRET):
        raise HTTPException(403,"Webhook Telegram non autorisé.")
    update=await request.json(); checkout=update.get("pre_checkout_query")
    if checkout:
        payload=checkout.get("invoice_payload",""); parts=payload.split(":")
        valid_user=len(parts)>=3 and parts[0]=="cache-radar-vip-monthly" and parts[1]==str(checkout.get("from",{}).get("id"))
        valid=valid_user and checkout.get("currency")=="XTR" and checkout.get("total_amount")==VIP_PRICE_STARS
        await telegram_call("answerPreCheckoutQuery",{"pre_checkout_query_id":checkout["id"],"ok":bool(valid),
            **({"error_message":"Facture VIP invalide. Recommence depuis Cache Radar."} if not valid else {})})
        return {"ok":True,"checkout_answered":bool(valid)}
    message=update.get("message") or update.get("edited_message") or {}; payment=message.get("successful_payment")
    if payment:
        uid=str(message.get("from",{}).get("id",""))
        if payment.get("currency")!="XTR" or not uid or payment.get("total_amount")!=VIP_PRICE_STARS: raise HTTPException(400,"Paiement Telegram invalide.")
        payload=payment.get("invoice_payload","")
        if not payload.startswith(f"cache-radar-vip-monthly:{uid}:"): raise HTTPException(400,"Référence de facture invalide.")
        charge=payment.get("telegram_payment_charge_id")
        if not charge: raise HTTPException(400,"Identifiant de paiement manquant.")
        if session.query(VipPayment).filter_by(telegram_charge_id=charge).first(): return {"ok":True,"duplicate":True}
        user=session.query(User).filter_by(telegram_id=uid).first()
        if not user: user=new_user(message.get("from",{})); session.add(user); session.flush()
        ts=payment.get("subscription_expiration_date"); expiry=datetime.fromtimestamp(ts,timezone.utc) if ts else utc_now()+timedelta(days=30)
        user.vip=True; user.vip_until=expiry; user.vip_charge_id=payment.get("provider_payment_charge_id","")
        session.add(VipPayment(user_id=user.id,telegram_charge_id=charge,provider_charge_id=payment.get("provider_payment_charge_id",""),
            currency=payment["currency"],total_amount=payment["total_amount"],is_recurring=bool(payment.get("is_recurring",False)),
            is_first_recurring=bool(payment.get("is_first_recurring",False)),subscription_expiration=expiry,status="paid"))
        session.commit(); return {"ok":True,"vip_activated":True,"vip_until":expiry.isoformat()}
    if message: await handle_bot_message(message,session); return {"ok":True,"message_handled":True}
    subscription=update.get("subscription")
    if subscription: return {"ok":True,"subscription_state":subscription.get("state")}
    return {"ok":True,"ignored":True}

def require_admin(secret="",init_data=""):
    if init_data:
        tg=verify_init_data(init_data)
        if str(tg.get("id","")) in ADMIN_TELEGRAM_IDS: return tg
        raise HTTPException(403,"Accès administrateur refusé.")
    if secret and ADMIN_SECRET and ADMIN_SECRET!="change-me" and secrets.compare_digest(secret,ADMIN_SECRET): return None
    raise HTTPException(403,"Accès administrateur refusé.")
@app.get("/admin/auth")
def admin_auth(x_telegram_init_data: str=Header(default="")):
    tg=require_admin(init_data=x_telegram_init_data); return {"ok":True,"is_admin":True,"telegram_id":str(tg["id"])}
@app.get("/admin/overview")
def admin_overview(session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data)
    return {"users":session.query(User).count(),"vip_users":sum(1 for u in session.query(User).all() if vip_is_active(u)),
        "quiz_count":session.query(Quiz).count(),"pending_withdrawals":session.query(Withdrawal).filter_by(status="pending").count(),
        "withdrawal_requests_enabled":WITHDRAWALS_ENABLED,"withdrawals_enabled":WITHDRAWALS_ENABLED,
        "pending_partner_applications":session.query(PartnerApplication).filter_by(status="pending").count(),
        "partner_users":session.query(User).filter_by(partner_status="approved").count()}
@app.post("/admin/quizzes")
def admin_create_quiz(payload: AdminQuizIn,session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data)
    if payload.correct_index>=len(payload.options): raise HTTPException(400,"La bonne réponse doit correspondre à une option.")
    quiz=Quiz(title=payload.title,question=payload.question,options_json=json.dumps(payload.options,ensure_ascii=False),correct_index=payload.correct_index,kind=payload.kind)
    session.add(quiz); session.commit(); session.refresh(quiz); return {"ok":True,"quiz_id":quiz.id}
@app.get("/admin/users")
def admin_users(session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data)
    return [{"telegram_id":u.telegram_id,"username":u.username,"first_name":u.first_name,"vip":vip_is_active(u),
        "points":u.points,"balance_eur":str(u.euro_balance),"referral_code":u.referral_code}
        for u in session.query(User).order_by(User.id.desc()).limit(500).all()]
@app.get("/admin/withdrawals")
def admin_withdrawals(session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data); result=[]
    for w in session.query(Withdrawal).order_by(Withdrawal.created_at.desc()).limit(500).all():
        u=session.query(User).filter_by(id=w.user_id).first()
        result.append({"id":w.id,"telegram_id":u.telegram_id if u else "","amount_eur":str(w.amount_eur),"method":w.method,
            "destination":w.destination,"status":w.status,"created_at":as_utc(w.created_at).isoformat() if w.created_at else None})
    return result
@app.post("/admin/withdrawals/{withdrawal_id}/status")
def admin_withdrawal_status(withdrawal_id: int,status: str,session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data)
    if status not in ("approved","rejected","paid"): raise HTTPException(400,"Statut invalide.")
    w=session.query(Withdrawal).filter_by(id=withdrawal_id).first()
    if not w: raise HTTPException(404,"Demande introuvable.")
    if w.status in ("paid","rejected"): raise HTTPException(409,"Cette demande est déjà clôturée.")
    if status=="approved" and w.status!="pending": raise HTTPException(409,"Seule une demande en attente peut être approuvée.")
    if status=="paid" and w.status!="approved": raise HTTPException(409,"Approuve la demande avant de confirmer le paiement réel.")
    if status=="rejected":
        u=session.query(User).filter_by(id=w.user_id).with_for_update().first()
        if u:
            refund=Decimal(w.amount_eur).quantize(CENT); u.euro_balance=(Decimal(u.euro_balance or 0)+refund).quantize(CENT)
            session.add(Ledger(user_id=u.id,amount_eur=refund,kind="withdrawal_refund",note=f"Remboursement du retrait #{w.id} — demande refusée"))
    w.status=status; session.commit(); return {"ok":True,"status":w.status}



SUPPORT_FAQ = [
    {"category": "Compte", "question": "Comment accéder à mon compte ?",
     "answer": "Ouvre Cache Radar depuis le bot Telegram officiel. Ton compte est associé à ton profil Telegram."},
    {"category": "Quiz", "question": "Quand les quiz sont-ils renouvelés ?",
     "answer": "Les sélections et limites quotidiennes sont renouvelées à minuit, heure de Paris."},
    {"category": "Points", "question": "Comment fonctionnent les points ?",
     "answer": "Chaque bonne réponse rapporte 1 point. Chaque tranche complète de 100 points est automatiquement convertie selon les règles affichées dans l'application."},
    {"category": "Portefeuille", "question": "Où consulter mes gains ?",
     "answer": "Consulte l'onglet Portefeuille pour voir ton solde et l'historique des mouvements réellement enregistrés."},
    {"category": "Retrait", "question": "Puis-je demander un retrait ?",
     "answer": "Les retraits sont soumis aux conditions et au seuil minimum affichés dans l'application. Ils ne sont disponibles que lorsque les demandes de retrait sont activées."},
    {"category": "VIP", "question": "Combien de temps dure l'accès VIP ?",
     "answer": "L'accès VIP acheté dans l'application dure 30 jours, selon les conditions de l'abonnement Telegram Stars."},
    {"category": "Parrainage", "question": "Où trouver mon lien de parrainage ?",
     "answer": "Ouvre l'onglet Inviter des amis pour retrouver ton code et ton lien personnel."},
    {"category": "Support", "question": "Comment suivre une demande ?",
     "answer": "Dans Profil, ouvre Centre d'aide puis Mes demandes. Tu peux consulter les réponses et l'état de chaque demande."},
]


def support_ticket_payload(ticket, messages=None):
    data = {
        "id": ticket.id,
        "subject": ticket.subject,
        "category": ticket.category,
        "status": ticket.status,
        "created_at": as_utc(ticket.created_at).isoformat() if ticket.created_at else None,
        "updated_at": as_utc(ticket.updated_at).isoformat() if ticket.updated_at else None,
    }
    if messages is not None:
        data["messages"] = [{
            "sender": row.sender_type,
            "message": row.message,
            "created_at": as_utc(row.created_at).isoformat() if row.created_at else None,
        } for row in messages]
    return data


@app.get("/support/faq")
def support_faq():
    return {"faq": SUPPORT_FAQ}


@app.get("/support/tickets")
def support_tickets(session: Session = Depends(db), user: User = Depends(current_user)):
    rows = (session.query(SupportTicket)
            .filter_by(user_id=user.id)
            .order_by(SupportTicket.updated_at.desc(), SupportTicket.id.desc())
            .limit(100).all())
    return {"tickets": [support_ticket_payload(row) for row in rows]}


@app.post("/support/tickets")
def create_support_ticket(payload: SupportTicketIn, session: Session = Depends(db),
                          user: User = Depends(current_user)):
    ticket = SupportTicket(user_id=user.id, subject=payload.subject.strip(),
                           category=payload.category, status="received",
                           created_at=utc_now(), updated_at=utc_now())
    session.add(ticket)
    session.flush()
    session.add(SupportMessage(ticket_id=ticket.id, sender_type="user",
                               message=payload.message.strip(), created_at=utc_now()))
    session.commit()
    session.refresh(ticket)
    return {"ok": True, "ticket": support_ticket_payload(ticket)}


@app.get("/support/tickets/{ticket_id}")
def get_support_ticket(ticket_id: int, session: Session = Depends(db),
                       user: User = Depends(current_user)):
    ticket = session.query(SupportTicket).filter_by(id=ticket_id, user_id=user.id).first()
    if not ticket:
        raise HTTPException(404, "Demande introuvable.")
    messages = (session.query(SupportMessage).filter_by(ticket_id=ticket.id)
                .order_by(SupportMessage.created_at.asc(), SupportMessage.id.asc()).all())
    return {"ticket": support_ticket_payload(ticket, messages)}


@app.post("/support/tickets/{ticket_id}/messages")
def reply_support_ticket(ticket_id: int, payload: SupportMessageIn,
                         session: Session = Depends(db), user: User = Depends(current_user)):
    ticket = session.query(SupportTicket).filter_by(id=ticket_id, user_id=user.id).first()
    if not ticket:
        raise HTTPException(404, "Demande introuvable.")
    if ticket.status == "closed":
        raise HTTPException(409, "Cette demande est clôturée. Crée une nouvelle demande si nécessaire.")
    message = SupportMessage(ticket_id=ticket.id, sender_type="user",
                             message=payload.message.strip(), created_at=utc_now())
    session.add(message)
    ticket.status = "received"
    ticket.updated_at = utc_now()
    session.commit()
    return {"ok": True, "message": "Message ajouté à ta demande."}


@app.get("/admin/support/tickets")
def admin_support_tickets(status: str = "", session: Session = Depends(db),
                          x_admin_secret: str = Header(default=""),
                          x_telegram_init_data: str = Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    query = session.query(SupportTicket)
    if status:
        if status not in ("received", "in_progress", "answered", "closed"):
            raise HTTPException(400, "Statut de demande invalide.")
        query = query.filter(SupportTicket.status == status)
    rows = query.order_by(SupportTicket.updated_at.desc(), SupportTicket.id.desc()).limit(500).all()
    result = []
    for ticket in rows:
        account = session.query(User).filter_by(id=ticket.user_id).first()
        messages = (session.query(SupportMessage).filter_by(ticket_id=ticket.id)
                    .order_by(SupportMessage.created_at.asc(), SupportMessage.id.asc()).all())
        item = support_ticket_payload(ticket, messages)
        item.update({
            "telegram_id": account.telegram_id if account else "",
            "username": account.username if account else "",
            "first_name": account.first_name if account else "",
        })
        result.append(item)
    return result


@app.post("/admin/support/tickets/{ticket_id}/reply")
def admin_reply_support_ticket(ticket_id: int, payload: AdminSupportReplyIn,
                               session: Session = Depends(db),
                               x_admin_secret: str = Header(default=""),
                               x_telegram_init_data: str = Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    ticket = session.query(SupportTicket).filter_by(id=ticket_id).first()
    if not ticket:
        raise HTTPException(404, "Demande introuvable.")
    ticket.status = payload.status
    ticket.updated_at = utc_now()
    session.add(SupportMessage(ticket_id=ticket.id, sender_type="admin",
                               message=payload.message.strip(), created_at=utc_now()))
    session.add(UserNotification(
        user_id=ticket.user_id,
        title="Réponse de l'administration",
        message=f"Une réponse est disponible pour ta demande « {ticket.subject} ».",
        euro_delta=Decimal("0.00"),
        points_delta=0,
    ))
    session.commit()
    return {"ok": True, "status": ticket.status}


@app.get("/news")
def list_published_news(session: Session=Depends(db), user: User=Depends(current_user)):
    rows = session.query(NewsArticle).filter_by(is_published=True).order_by(
        NewsArticle.is_pinned.desc(), NewsArticle.published_at.desc(), NewsArticle.id.desc()
    ).limit(50).all()
    return {"articles": [{
        "id": row.id, "title": row.title, "summary": row.summary,
        "content": row.content, "category": row.category,
        "is_pinned": row.is_pinned,
        "published_at": as_utc(row.published_at or row.created_at).isoformat()
    } for row in rows]}

@app.get("/news/{article_id}")
def get_published_news(article_id: int, session: Session=Depends(db), user: User=Depends(current_user)):
    row = session.query(NewsArticle).filter_by(id=article_id, is_published=True).first()
    if not row:
        raise HTTPException(404, "Actualité introuvable.")
    return {"article": {
        "id": row.id, "title": row.title, "summary": row.summary,
        "content": row.content, "category": row.category,
        "is_pinned": row.is_pinned,
        "published_at": as_utc(row.published_at or row.created_at).isoformat()
    }}

@app.get("/admin/news")
def admin_list_news(session: Session=Depends(db), x_admin_secret: str=Header(default=""),
                    x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    rows = session.query(NewsArticle).order_by(NewsArticle.created_at.desc()).limit(200).all()
    return {"articles": [{
        "id": row.id, "title": row.title, "summary": row.summary, "content": row.content,
        "category": row.category, "is_published": row.is_published,
        "is_pinned": row.is_pinned,
        "published_at": as_utc(row.published_at).isoformat() if row.published_at else None,
        "created_at": as_utc(row.created_at).isoformat()
    } for row in rows]}

@app.post("/admin/news")
def admin_create_news(payload: NewsArticleIn, session: Session=Depends(db),
                      x_admin_secret: str=Header(default=""),
                      x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    now = utc_now()
    article = NewsArticle(title=payload.title.strip(), summary=payload.summary.strip(),
        content=payload.content.strip(), category=payload.category,
        is_published=payload.is_published, is_pinned=payload.is_pinned,
        published_at=now if payload.is_published else None, created_at=now, updated_at=now)
    session.add(article)
    session.flush()
    if article.is_published:
        for member in session.query(User.id).all():
            session.add(UserNotification(user_id=member.id, title="Actualité Cache Radar",
                message=article.title, euro_delta=Decimal("0.00"), points_delta=0,
                notification_type="news", related_id=article.id))
    session.commit()
    return {"ok": True, "article_id": article.id}

@app.put("/admin/news/{article_id}")
def admin_update_news(article_id: int, payload: NewsArticleIn, session: Session=Depends(db),
                      x_admin_secret: str=Header(default=""),
                      x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    article = session.query(NewsArticle).filter_by(id=article_id).first()
    if not article:
        raise HTTPException(404, "Actualité introuvable.")
    was_published = article.is_published
    article.title, article.summary, article.content = payload.title.strip(), payload.summary.strip(), payload.content.strip()
    article.category, article.is_pinned = payload.category, payload.is_pinned
    article.is_published, article.updated_at = payload.is_published, utc_now()
    if payload.is_published and not article.published_at:
        article.published_at = utc_now()
    if payload.is_published and not was_published:
        for member in session.query(User.id).all():
            session.add(UserNotification(user_id=member.id, title="Actualité Cache Radar",
                message=article.title, euro_delta=Decimal("0.00"), points_delta=0,
                notification_type="news", related_id=article.id))
    session.commit()
    return {"ok": True, "article_id": article.id}

@app.delete("/admin/news/{article_id}")
def admin_delete_news(article_id: int, session: Session=Depends(db),
                      x_admin_secret: str=Header(default=""),
                      x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    article = session.query(NewsArticle).filter_by(id=article_id).first()
    if not article:
        raise HTTPException(404, "Actualité introuvable.")
    session.query(UserNotification).filter_by(notification_type="news", related_id=article.id).delete(synchronize_session=False)
    session.delete(article)
    session.commit()
    return {"ok": True}

@app.get("/notifications")
def get_user_notifications(session: Session=Depends(db), user: User=Depends(current_user)):
    rows = session.query(UserNotification).filter_by(
        user_id=user.id, is_read=False
    ).order_by(UserNotification.created_at.asc(), UserNotification.id.asc()).limit(20).all()
    return {
        "notifications": [
            {
                "id": row.id,
                "title": row.title,
                "message": row.message,
                "euro_delta": str(row.euro_delta),
                "points_delta": row.points_delta,
                "notification_type": row.notification_type,
                "related_id": row.related_id,
                "created_at": as_utc(row.created_at).isoformat() if row.created_at else None,
            }
            for row in rows
        ]
    }

@app.post("/notifications/{notification_id}/read")
def mark_user_notification_read(notification_id: int, session: Session=Depends(db),
                                user: User=Depends(current_user)):
    row = session.query(UserNotification).filter_by(
        id=notification_id, user_id=user.id
    ).first()
    if not row:
        raise HTTPException(404, "Notification introuvable.")
    if not row.is_read:
        row.is_read = True
        session.commit()
    return {"ok": True, "read": True}

@app.get("/wallet")
def wallet(session: Session=Depends(db),user: User=Depends(current_user)):
    ledger=session.query(Ledger).filter_by(user_id=user.id).order_by(Ledger.created_at.desc(), Ledger.id.desc()).limit(100).all()
    points_ledger=session.query(PointsLedger).filter_by(user_id=user.id).order_by(PointsLedger.created_at.desc(), PointsLedger.id.desc()).limit(100).all()
    withdrawals=session.query(Withdrawal).filter_by(user_id=user.id).order_by(Withdrawal.created_at.desc(), Withdrawal.id.desc()).limit(50).all()
    mission_claim = session.query(TelegramMissionClaim).filter_by(user_id=user.id).first()
    return {
        "balance_eur":str(user.euro_balance),
        "points":int(user.points or 0),
        "point_value_eur":str(POINT_VALUE),
        "points_per_conversion":POINTS_PER_CONVERSION,
        "conversion_reward_eur":str(POINTS_CONVERSION_REWARD),
        "minimum_withdrawal_eur":str(MIN_WITHDRAWAL),
        "rewards_enabled":True,
        "withdrawals_enabled":WITHDRAWALS_ENABLED,
        "telegram_mission_completed": bool(mission_claim),
        "ledger":[{"id":x.id,"amount_eur":str(x.amount_eur),"kind":x.kind,"note":x.note,
            "date":as_utc(x.created_at).isoformat() if x.created_at else None} for x in ledger],
        "points_ledger":[{"id":x.id,"points_delta":x.points_delta,"kind":x.kind,"note":x.note,
            "date":as_utc(x.created_at).isoformat() if x.created_at else None} for x in points_ledger],
        "withdrawals":[{"id":x.id,"amount_eur":str(x.amount_eur),"status":x.status,"method":x.method,
            "destination":x.destination,"date":as_utc(x.created_at).isoformat() if x.created_at else None} for x in withdrawals],
    }




# Coffres mystères quotidiens.
# Le premier coffre est légendaire côté serveur, sans annonce préalable dans le statut.
MYSTERY_CHEST_RARITY_WEIGHTS = {"rare": 75, "epique": 20, "legendaire": 5}
MYSTERY_CHEST_REWARDS = {
    "rare": {
        "xp": (250, 1000),
        "points": (50, 200),
        "money_cents": (10, 50),       # 0,10 € à 0,50 €
    },
    "epique": {
        "xp": (1000, 3000),
        "points": (200, 600),
        "money_cents": (50, 200),      # 0,50 € à 2,00 €
    },
    "legendaire": {
        "xp": (3000, 10000),
        "points": (600, 2000),
        "money_cents": (200, 500),     # 2,00 € à 5,00 €
    },
}
MYSTERY_CHEST_REWARD_TYPES = ("xp", "points", "money")


def mystery_chest_payload(draw):
    if not draw:
        return None
    if draw.reward_type == "money":
        reward_amount = str((Decimal(draw.reward_value) / Decimal("100")).quantize(CENT))
        reward_label = f"{reward_amount} €"
    elif draw.reward_type == "points":
        reward_amount = int(draw.reward_value)
        reward_label = f"{reward_amount} points"
    else:
        reward_amount = int(draw.reward_value)
        reward_label = f"{reward_amount} XP"
    return {
        "id": draw.id,
        "day": draw.day_key,
        "rarity": draw.rarity,
        "reward_type": draw.reward_type,
        "reward_value": reward_amount,
        "reward_label": reward_label,
        "opened_at": as_utc(draw.created_at).isoformat() if draw.created_at else None,
    }


@app.get("/chests/status")
def mystery_chest_status(session: Session = Depends(db), user: User = Depends(current_user)):
    today = paris_day_key()
    draw = session.query(MysteryChestOpening).filter_by(
        user_id=user.id, day_key=today
    ).first()
    # Ne jamais révéler si le prochain coffre sera garanti légendaire.
    return {
        "available": draw is None,
        "day": today,
        "timezone": "Europe/Paris",
        "draw": mystery_chest_payload(draw),
        "next_reset_at": next_paris_midnight_utc().isoformat(),
    }


@app.post("/chests/open")
def open_mystery_chest(session: Session = Depends(db), user: User = Depends(current_user)):
    today = paris_day_key()
    existing = session.query(MysteryChestOpening).filter_by(
        user_id=user.id, day_key=today
    ).first()
    if existing:
        return {
            "ok": True,
            "already_opened": True,
            "draw": mystery_chest_payload(existing),
            "levels": level_progress_payload(session, user),
        }

    # Le tout premier coffre de l'utilisateur est légendaire, sans l'annoncer au préalable.
    has_opened_before = session.query(MysteryChestOpening.id).filter_by(
        user_id=user.id
    ).first() is not None
    if not has_opened_before:
        rarity = "legendaire"
    else:
        rarity = random.choices(
            list(MYSTERY_CHEST_RARITY_WEIGHTS.keys()),
            weights=list(MYSTERY_CHEST_RARITY_WEIGHTS.values()),
            k=1,
        )[0]

    reward_type = random.choice(MYSTERY_CHEST_REWARD_TYPES)
    minimum, maximum = MYSTERY_CHEST_REWARDS[rarity][
        "money_cents" if reward_type == "money" else reward_type
    ]
    reward_value = random.randint(minimum, maximum)

    # Créditer la récompense dans la même transaction que l'enregistrement du tirage.
    if reward_type == "xp":
        user.xp_bonus = int(user.xp_bonus or 0) + reward_value
    elif reward_type == "points":
        user.points = int(user.points or 0) + reward_value
        session.add(PointsLedger(
            user_id=user.id,
            points_delta=reward_value,
            kind="mystery_chest",
            note=f"Coffre mystère {rarity} — {reward_value} points",
        ))
    else:
        reward_eur = (Decimal(reward_value) / Decimal("100")).quantize(CENT)
        user.euro_balance = (Decimal(user.euro_balance or 0) + reward_eur).quantize(CENT)
        session.add(Ledger(
            user_id=user.id,
            amount_eur=reward_eur,
            kind="mystery_chest",
            note=f"Coffre mystère {rarity} — {reward_eur:.2f} €",
        ))

    draw = MysteryChestOpening(
        user_id=user.id,
        day_key=today,
        rarity=rarity,
        reward_type=reward_type,
        reward_value=reward_value,
        is_first_opening=not has_opened_before,
    )
    session.add(draw)
    try:
        session.flush()
        payload = mystery_chest_payload(draw)
        session.add(UserNotification(
            user_id=user.id,
            title="🎁 Ton coffre mystère est ouvert !",
            message=f"Tu as gagné {payload['reward_label']} dans un coffre {rarity}.",
            euro_delta=(Decimal(reward_value) / Decimal("100")).quantize(CENT)
                if reward_type == "money" else Decimal("0.00"),
            points_delta=reward_value if reward_type == "points" else 0,
            notification_type="mystery_chest",
            related_id=draw.id,
        ))
        session.commit()
    except IntegrityError:
        session.rollback()
        # Un double clic ou deux requêtes simultanées ne doivent jamais créditer deux gains.
        existing = session.query(MysteryChestOpening).filter_by(
            user_id=user.id, day_key=today
        ).first()
        if not existing:
            raise HTTPException(409, "Le coffre n'a pas pu être ouvert. Réessaie.")
        return {
            "ok": True,
            "already_opened": True,
            "draw": mystery_chest_payload(existing),
            "levels": level_progress_payload(session, user),
        }

    session.refresh(user)
    return {
        "ok": True,
        "already_opened": False,
        "draw": payload,
        "balance_eur": str(Decimal(user.euro_balance or 0).quantize(CENT)),
        "points": int(user.points or 0),
        "levels": level_progress_payload(session, user),
    }


CHRISTMAS_WHEEL_START = date(2026, 12, 21)
CHRISTMAS_WHEEL_END = date(2026, 12, 25)
CHRISTMAS_WHEEL_PRIZES = [
    {"id":"points_10","name":"10 points","type":"points","value":10,"weight":24,"emoji":"⭐"},
    {"id":"points_25","name":"25 points","type":"points","value":25,"weight":20,"emoji":"🎁"},
    {"id":"points_50","name":"50 points","type":"points","value":50,"weight":13,"emoji":"💎"},
    {"id":"points_100","name":"100 points","type":"points","value":100,"weight":5,"emoji":"🌟"},
    {"id":"christmas_frame_snow","name":"Cadre Flocons de Noël","type":"cosmetic","value":0,"weight":12,"emoji":"❄️"},
    {"id":"christmas_banner_winter","name":"Bannière Hiver Magique","type":"cosmetic","value":0,"weight":10,"emoji":"🧣"},
    {"id":"level5_frame_bronze","name":"Cadre Bronze","type":"cosmetic","value":0,"weight":9,"emoji":"🏆"},
    {"id":"banner_aurore","name":"Bannière Aurore Boréale","type":"cosmetic","value":0,"weight":7,"emoji":"✨"},
]
CHRISTMAS_WHEEL_PRIZE_BY_ID = {item["id"]: item for item in CHRISTMAS_WHEEL_PRIZES}

def christmas_wheel_payload(draw):
    if not draw:
        return None
    prize = CHRISTMAS_WHEEL_PRIZE_BY_ID.get(draw.prize_id, {})
    return {"day":draw.day_key,"prize_id":draw.prize_id,"prize_name":draw.prize_name,
            "prize_type":draw.prize_type,"prize_value":draw.prize_value,
            "emoji":prize.get("emoji","🎁"),"prize_index":next((i for i,item in enumerate(CHRISTMAS_WHEEL_PRIZES) if item["id"]==draw.prize_id),0),"status":draw.status,"claimed":draw.status=="claimed"}

@app.get("/events/christmas-wheel/status")
def christmas_wheel_status(session: Session = Depends(db), user: User = Depends(current_user)):
    today = date.fromisoformat(paris_day_key())
    active = CHRISTMAS_WHEEL_START <= today <= CHRISTMAS_WHEEL_END
    if not active:
        return {"active":False,"available":False,"day":today.isoformat(),"draw":None}
    draw = session.query(ChristmasWheelDraw).filter_by(user_id=user.id,day_key=today.isoformat()).first()
    return {"active":True,"available":draw is None or draw.status!="claimed",
            "day":today.isoformat(),"draw":christmas_wheel_payload(draw),
            "start_date":CHRISTMAS_WHEEL_START.isoformat(),"end_date":CHRISTMAS_WHEEL_END.isoformat()}

@app.post("/events/christmas-wheel/spin")
def christmas_wheel_spin(session: Session = Depends(db), user: User = Depends(current_user)):
    today = date.fromisoformat(paris_day_key())
    if not (CHRISTMAS_WHEEL_START <= today <= CHRISTMAS_WHEEL_END):
        raise HTTPException(403,"La roue de Noël n'est pas disponible aujourd'hui.")
    day_key=today.isoformat()
    existing=session.query(ChristmasWheelDraw).filter_by(user_id=user.id,day_key=day_key).first()
    if existing:
        return {"ok":True,"draw":christmas_wheel_payload(existing),"already_spun":True}
    prize=random.choices(CHRISTMAS_WHEEL_PRIZES,weights=[p["weight"] for p in CHRISTMAS_WHEEL_PRIZES],k=1)[0]
    draw=ChristmasWheelDraw(user_id=user.id,day_key=day_key,prize_id=prize["id"],prize_name=prize["name"],
                           prize_type=prize["type"],prize_value=prize["value"],status="pending")
    session.add(draw)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        draw=session.query(ChristmasWheelDraw).filter_by(user_id=user.id,day_key=day_key).first()
        if not draw: raise HTTPException(409,"Le tirage n'a pas pu être enregistré. Réessaie.")
        return {"ok":True,"draw":christmas_wheel_payload(draw),"already_spun":True}
    return {"ok":True,"draw":christmas_wheel_payload(draw),"already_spun":False}

@app.post("/events/christmas-wheel/claim")
def christmas_wheel_claim(session: Session = Depends(db), user: User = Depends(current_user)):
    day_key=paris_day_key()
    draw=session.query(ChristmasWheelDraw).filter_by(user_id=user.id,day_key=day_key).with_for_update().first()
    if not draw: raise HTTPException(404,"Aucun cadeau tiré aujourd'hui.")
    if draw.status=="claimed":
        return {"ok":True,"already_claimed":True,"draw":christmas_wheel_payload(draw)}
    prize=CHRISTMAS_WHEEL_PRIZE_BY_ID.get(draw.prize_id)
    if not prize: raise HTTPException(500,"Cette récompense n'est plus disponible.")
    if prize["type"]=="points":
        updated=session.query(User).filter_by(id=user.id).update(
            {User.points:User.points+int(prize["value"])},synchronize_session=False)
        if updated!=1:
            session.rollback()
            raise HTTPException(404,"Compte introuvable.")
        session.add(PointsLedger(user_id=user.id,points_delta=int(prize["value"]),
            kind="christmas_wheel",note=f"Cadeau roue de Noël du {day_key}"))
    else:
        item=COSMETIC_BY_ID.get(prize["id"])
        if not item: raise HTTPException(500,"Objet cadeau introuvable.")
        owned=session.query(CosmeticOwnership).filter_by(user_id=user.id,item_id=item["id"]).first()
        if not owned:
            session.add(CosmeticOwnership(user_id=user.id,item_id=item["id"],slot=item["slot"],equipped=False))
    draw.status="claimed"
    draw.claimed_at=utc_now()
    session.add(UserNotification(user_id=user.id,title="🎄 Cadeau de Noël récupéré !",
        message=f"Tu as récupéré : {draw.prize_name}.",
        points_delta=int(prize["value"]) if prize["type"]=="points" else 0,
        notification_type="christmas_wheel"))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        draw=session.query(ChristmasWheelDraw).filter_by(user_id=user.id,day_key=day_key).first()
        if not draw or draw.status!="claimed":
            raise HTTPException(409,"Le cadeau n'a pas pu être ajouté. Réessaie.")
    return {"ok":True,"already_claimed":False,"draw":christmas_wheel_payload(draw)}

# Boutique cosmétique : catalogue fixe côté serveur, prix et droits jamais fournis par le client.
COSMETIC_CATALOG = [
    {"id": "frame_france_tricolore", "name": "France Tricolore", "description": "Cadre bleu, blanc, rouge aux reflets métalliques.", "category": "cadre", "slot": "frame", "price_eur": "4.99", "rarity": "rare", "vip_only": False, "visual": "france"},
    {"id": "frame_tour_eiffel", "name": "Paris Lumière", "description": "Cadre inspiré de la Tour Eiffel et des lumières de Paris.", "category": "cadre", "slot": "frame", "price_eur": "6.99", "rarity": "epique", "vip_only": False, "visual": "paris"},
    {"id": "frame_coq_royal", "name": "Coq Royal", "description": "Emblème français avec finitions dorées.", "category": "cadre", "slot": "frame", "price_eur": "8.99", "rarity": "epique", "vip_only": False, "visual": "royal"},
    {"id": "frame_diamant", "name": "Diamant Absolu", "description": "Contour cristal aux reflets glacés.", "category": "cadre", "slot": "frame", "price_eur": "12.99", "rarity": "legendaire", "vip_only": True, "visual": "diamond"},
    {"id": "frame_flammes", "name": "Brasier", "description": "Cadre flamboyant rouge et orange.", "category": "cadre", "slot": "frame", "price_eur": "9.99", "rarity": "legendaire", "vip_only": False, "visual": "fire"},
    {"id": "frame_neon_loup", "name": "Loup Néon", "description": "Silhouette de loup et halo électrique.", "category": "cadre", "slot": "frame", "price_eur": "10.99", "rarity": "epique", "vip_only": False, "visual": "wolf"},
    {"id": "banner_galaxie", "name": "Galaxie Infinie", "description": "Bannière cosmique aux nuances violettes.", "category": "banniere", "slot": "banner", "price_eur": "5.99", "rarity": "rare", "vip_only": False, "visual": "galaxy"},
    {"id": "banner_france_elite", "name": "Élite Française", "description": "Bannière tricolore édition prestige.", "category": "banniere", "slot": "banner", "price_eur": "7.99", "rarity": "epique", "vip_only": False, "visual": "tricolor"},
    {"id": "banner_aurore", "name": "Aurore Boréale", "description": "Dégradé lumineux vert et bleu.", "category": "banniere", "slot": "banner", "price_eur": "8.99", "rarity": "epique", "vip_only": False, "visual": "aurora"},
    {"id": "banner_royal_gold", "name": "Empire Doré", "description": "Bannière noire et or réservée aux VIP.", "category": "banniere", "slot": "banner", "price_eur": "14.99", "rarity": "legendaire", "vip_only": True, "visual": "gold"},
    {"id": "effect_electricite", "name": "Électricité", "description": "Halo électrique autour de l'avatar.", "category": "effet", "slot": "effect", "price_eur": "6.99", "rarity": "rare", "vip_only": False, "visual": "electric"},
    {"id": "effect_holographique", "name": "Holographique", "description": "Reflets holographiques exclusifs VIP.", "category": "effet", "slot": "effect", "price_eur": "11.99", "rarity": "legendaire", "vip_only": True, "visual": "holo"},
    # Récompenses événement Noël : attribuées uniquement par la roue.
    {"id": "christmas_frame_snow", "name": "Cadre Flocons de Noël", "description": "Cadre festif édition limitée Noël 2026.", "category": "cadre", "slot": "frame", "price_eur": "0.00", "rarity": "epique", "vip_only": False, "visual": "christmas_snow", "reward_only": True},
    {"id": "christmas_banner_winter", "name": "Bannière Hiver Magique", "description": "Bannière spéciale de l'événement de Noël 2026.", "category": "banniere", "slot": "banner", "price_eur": "0.00", "rarity": "rare", "vip_only": False, "visual": "christmas_winter", "reward_only": True},
    # Récompenses de niveaux : visibles dans l'inventaire après réclamation, jamais vendues en boutique.
    {"id": "level5_frame_bronze", "name": "Cadre Bronze", "description": "Récompense du niveau 5.", "category": "cadre", "slot": "frame", "price_eur": "0.00", "rarity": "rare", "vip_only": False, "visual": "level_bronze", "reward_only": True},
    {"id": "level10_banner_france", "name": "Bannière France", "description": "Récompense du niveau 10.", "category": "banniere", "slot": "banner", "price_eur": "0.00", "rarity": "rare", "vip_only": False, "visual": "level_france", "reward_only": True},
    {"id": "level15_frame_diamond", "name": "Cadre Diamant", "description": "Récompense du niveau 15.", "category": "cadre", "slot": "frame", "price_eur": "0.00", "rarity": "epique", "vip_only": False, "visual": "level_diamond", "reward_only": True},
    {"id": "level20_effect_fire", "name": "Effet Flammes", "description": "Récompense du niveau 20.", "category": "effet", "slot": "effect", "price_eur": "0.00", "rarity": "epique", "vip_only": False, "visual": "level_fire", "reward_only": True},
    {"id": "level25_title_elite", "name": "Titre Élite", "description": "Récompense du niveau 25.", "category": "titre", "slot": "title", "price_eur": "0.00", "rarity": "epique", "vip_only": False, "visual": "level_elite", "reward_only": True},
    {"id": "level30_banner_prestige", "name": "Bannière Prestige", "description": "Récompense du niveau 30.", "category": "banniere", "slot": "banner", "price_eur": "0.00", "rarity": "legendaire", "vip_only": False, "visual": "level_prestige", "reward_only": True},
    {"id": "level35_banner_galaxy", "name": "Bannière Galaxie", "description": "Récompense du niveau 35.", "category": "banniere", "slot": "banner", "price_eur": "0.00", "rarity": "legendaire", "vip_only": False, "visual": "level_galaxy", "reward_only": True},
    {"id": "level40_frame_wolf", "name": "Cadre Loup Royal", "description": "Récompense du niveau 40.", "category": "cadre", "slot": "frame", "price_eur": "0.00", "rarity": "legendaire", "vip_only": False, "visual": "level_wolf", "reward_only": True},
    {"id": "level45_effect_holo", "name": "Effet Holographique", "description": "Récompense du niveau 45.", "category": "effet", "slot": "effect", "price_eur": "0.00", "rarity": "legendaire", "vip_only": False, "visual": "level_holo", "reward_only": True},
    {"id": "level50_trophy_legend", "name": "Trophée Légende", "description": "Récompense du niveau 50.", "category": "trophee", "slot": "trophy", "price_eur": "0.00", "rarity": "legendaire", "vip_only": False, "visual": "level_legend", "reward_only": True},
]
COSMETIC_BY_ID = {item["id"]: item for item in COSMETIC_CATALOG}


def cosmetic_item_payload(item, owned=False, equipped=False):
    return {**item, "owned": bool(owned), "equipped": bool(equipped)}


@app.get("/cosmetics/shop")
def cosmetics_shop(session: Session = Depends(db), user: User = Depends(current_user)):
    owned_ids = {
        row.item_id: row.equipped
        for row in session.query(CosmeticOwnership).filter_by(user_id=user.id).all()
    }
    is_vip = vip_is_active(user)
    return {
        "items": [
            cosmetic_item_payload(item, item["id"] in owned_ids, owned_ids.get(item["id"], False))
            for item in COSMETIC_CATALOG
            if not item.get("reward_only", False) and (not item["vip_only"] or is_vip)
        ],
        "balance_eur": str(Decimal(user.euro_balance or 0).quantize(CENT)),
        "vip": is_vip,
    }


@app.get("/cosmetics/inventory")
def cosmetics_inventory(session: Session = Depends(db), user: User = Depends(current_user)):
    rows = session.query(CosmeticOwnership).filter_by(user_id=user.id).order_by(
        CosmeticOwnership.purchased_at.desc(), CosmeticOwnership.id.desc()
    ).all()
    return {
        "items": [
            cosmetic_item_payload(COSMETIC_BY_ID[row.item_id], True, row.equipped)
            for row in rows if row.item_id in COSMETIC_BY_ID
        ]
    }


@app.post("/cosmetics/purchase")
def purchase_cosmetic(payload: CosmeticPurchaseIn, session: Session = Depends(db),
                      user: User = Depends(current_user)):
    item = COSMETIC_BY_ID.get(payload.item_id)
    if not item:
        raise HTTPException(404, "Cet objet cosmétique n'existe pas.")
    if item.get("reward_only", False):
        raise HTTPException(403, "Cette récompense se débloque uniquement avec la progression des niveaux.")
    if item["vip_only"] and not vip_is_active(user):
        raise HTTPException(403, "Cet objet est réservé aux membres VIP.")
    if session.query(CosmeticOwnership.id).filter_by(user_id=user.id, item_id=item["id"]).first():
        raise HTTPException(409, "Tu possèdes déjà cet objet.")

    price = Decimal(item["price_eur"]).quantize(CENT)
    # Débit atomique : le solde ne peut pas devenir négatif en cas de clics simultanés.
    updated = session.query(User).filter(
        User.id == user.id,
        User.euro_balance >= price
    ).update(
        {User.euro_balance: User.euro_balance - price},
        synchronize_session=False
    )
    if updated != 1:
        session.rollback()
        raise HTTPException(400, "Solde insuffisant pour acheter cet objet.")

    ownership = CosmeticOwnership(
        user_id=user.id, item_id=item["id"], slot=item["slot"], equipped=False
    )
    session.add(ownership)
    session.add(Ledger(
        user_id=user.id, amount_eur=-price, kind="cosmetic_purchase",
        note=f"Achat cosmétique : {item['name']} ({item['id']})"
    ))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Cet objet est déjà présent dans ton inventaire.")
    refreshed = session.query(User).filter_by(id=user.id).first()
    return {
        "ok": True, "message": f"{item['name']} a été ajouté à ton inventaire.",
        "item": cosmetic_item_payload(item, True, False),
        "balance_eur": str(Decimal(refreshed.euro_balance or 0).quantize(CENT)),
    }


@app.post("/cosmetics/equip")
def equip_cosmetic(payload: CosmeticEquipIn, session: Session = Depends(db),
                   user: User = Depends(current_user)):
    item = COSMETIC_BY_ID.get(payload.item_id)
    if not item:
        raise HTTPException(404, "Cet objet cosmétique n'existe pas.")
    owned = session.query(CosmeticOwnership).filter_by(
        user_id=user.id, item_id=item["id"]
    ).first()
    if not owned:
        raise HTTPException(403, "Tu dois posséder cet objet avant de l'équiper.")
    if payload.equipped:
        session.query(CosmeticOwnership).filter(
            CosmeticOwnership.user_id == user.id,
            CosmeticOwnership.slot == item["slot"]
        ).update({CosmeticOwnership.equipped: False}, synchronize_session=False)
        owned.equipped = True
    else:
        owned.equipped = False
    session.commit()
    return {"ok": True, "item_id": item["id"], "equipped": bool(owned.equipped)}


# Progression : 10 bonnes réponses cumulées = 1 niveau.
# On compte les tentatives correctes historiques, pas le solde de points qui peut être converti.
LEVEL_XP_PER_LEVEL = 10
LEVEL_MILESTONE_REWARDS = {
    5: "level5_frame_bronze",
    10: "level10_banner_france",
    15: "level15_frame_diamond",
    20: "level20_effect_fire",
    25: "level25_title_elite",
    30: "level30_banner_prestige",
    35: "level35_banner_galaxy",
    40: "level40_frame_wolf",
    45: "level45_effect_holo",
    50: "level50_trophy_legend",
}


def level_progress_payload(session: Session, user: User):
    quiz_xp = int(
        session.query(func.count(Attempt.id))
        .filter(Attempt.user_id == user.id, Attempt.correct.is_(True))
        .scalar() or 0
    )
    # Les XP gagnés dans les coffres s'ajoutent à la progression historique des quiz.
    xp_total = quiz_xp + int(getattr(user, "xp_bonus", 0) or 0)
    level = max(1, (xp_total // LEVEL_XP_PER_LEVEL) + 1)
    xp_in_level = xp_total % LEVEL_XP_PER_LEVEL
    claimed_ids = {
        row.item_id for row in session.query(CosmeticOwnership)
        .filter(CosmeticOwnership.user_id == user.id,
                CosmeticOwnership.item_id.in_(list(LEVEL_MILESTONE_REWARDS.values())))
        .all()
    }
    milestones = []
    for milestone, item_id in LEVEL_MILESTONE_REWARDS.items():
        item = COSMETIC_BY_ID[item_id]
        milestones.append({
            "level": milestone,
            "item": cosmetic_item_payload(item, item_id in claimed_ids, False),
            "status": "claimed" if item_id in claimed_ids else ("available" if level >= milestone else "locked"),
        })
    return {
        "xp_total": xp_total,
        "level": level,
        "xp_in_level": xp_in_level,
        "xp_per_level": LEVEL_XP_PER_LEVEL,
        "xp_to_next_level": LEVEL_XP_PER_LEVEL - xp_in_level,
        "next_level": level + 1,
        "next_milestone": next((m for m in LEVEL_MILESTONE_REWARDS if m > level), None),
        "milestones": milestones,
    }


@app.get("/levels/progress")
def levels_progress(session: Session = Depends(db), user: User = Depends(current_user)):
    return level_progress_payload(session, user)


@app.post("/levels/rewards/{level}/claim")
def claim_level_reward(level: int, session: Session = Depends(db),
                       user: User = Depends(current_user)):
    item_id = LEVEL_MILESTONE_REWARDS.get(level)
    if not item_id:
        raise HTTPException(404, "Aucune récompense n'est prévue à ce niveau.")
    progress = level_progress_payload(session, user)
    if int(progress["level"]) < level:
        raise HTTPException(403, "Ce cadeau n'est pas encore débloqué.")
    existing = session.query(CosmeticOwnership).filter_by(
        user_id=user.id, item_id=item_id
    ).first()
    if existing:
        return {"ok": True, "already_claimed": True, "item": cosmetic_item_payload(COSMETIC_BY_ID[item_id], True, existing.equipped)}
    item = COSMETIC_BY_ID[item_id]
    session.add(CosmeticOwnership(
        user_id=user.id, item_id=item_id, slot=item["slot"], equipped=False
    ))
    session.add(UserNotification(
        user_id=user.id,
        title="🎁 Nouveau cadeau de niveau !",
        message=f"Tu as débloqué {item['name']} au niveau {level}. Retrouve-le dans ton inventaire.",
        notification_type="level_reward",
    ))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        existing = session.query(CosmeticOwnership).filter_by(
            user_id=user.id, item_id=item_id
        ).first()
        if not existing:
            raise HTTPException(409, "La récompense n'a pas pu être attribuée. Réessaie.")
    return {"ok": True, "already_claimed": False, "item": cosmetic_item_payload(item, True, False)}


@app.get("/activity")
def public_activity(session: Session = Depends(db)):
    """Retourne uniquement des récompenses réellement créditées et des retraits payés."""
    labels = {
        "quiz_reward": ("gain", "Gain de quiz"),
        "points_conversion": ("gain", "Conversion de points"),
        "daily_flame_reward": ("flame", "Flamme récupérée"),
        "telegram_subscription_mission": ("gain", "Mission Telegram"),
        "referral_bonus": ("gain", "Bonus de parrainage"),
        "referral_commission": ("gain", "Commission de parrainage"),
    }
    events = []

    ledger_rows = (
        session.query(Ledger, User)
        .join(User, Ledger.user_id == User.id)
        .filter(Ledger.amount_eur > 0)
        .order_by(Ledger.created_at.desc(), Ledger.id.desc())
        .limit(100)
        .all()
    )
    for entry, account in ledger_rows:
        definition = labels.get(entry.kind)
        if not definition:
            continue
        event_type, label = definition
        events.append({
            "username": ("@" + account.username.lstrip("@")) if account.username else "Un membre",
            "event_type": event_type,
            "label": label,
            "amount_eur": str(Decimal(entry.amount_eur).quantize(CENT)),
            "created_at": as_utc(entry.created_at).isoformat() if entry.created_at else None,
            "_sort": as_utc(entry.created_at) if entry.created_at else datetime.min.replace(tzinfo=timezone.utc),
            "_id": entry.id,
        })

    # Une demande n'est jamais présentée comme un paiement : seul le statut paid apparaît.
    paid_rows = (
        session.query(Withdrawal, User)
        .join(User, Withdrawal.user_id == User.id)
        .filter(Withdrawal.status == "paid")
        .order_by(Withdrawal.created_at.desc(), Withdrawal.id.desc())
        .limit(100)
        .all()
    )
    for withdrawal, account in paid_rows:
        events.append({
            "username": ("@" + account.username.lstrip("@")) if account.username else "Un membre",
            "event_type": "withdrawal",
            "label": "Retrait effectué",
            "amount_eur": str(Decimal(withdrawal.amount_eur).quantize(CENT)),
            "created_at": as_utc(withdrawal.created_at).isoformat() if withdrawal.created_at else None,
            "_sort": as_utc(withdrawal.created_at) if withdrawal.created_at else datetime.min.replace(tzinfo=timezone.utc),
            "_id": withdrawal.id,
        })

    events.sort(key=lambda item: (item["_sort"], item["_id"]), reverse=True)
    for item in events[:20]:
        item.pop("_sort", None)
        item.pop("_id", None)
    return events[:20]

@app.get("/missions/telegram/status")
def telegram_mission_status(session: Session=Depends(db),user: User=Depends(current_user)):
    claim = session.query(TelegramMissionClaim).filter_by(user_id=user.id).first()
    return {"completed": bool(claim), "reward_eur": str(TELEGRAM_MISSION_REWARD),
        "channel": TELEGRAM_MISSION_CHANNEL, "join_url": "https://t.me/cashradarfr"}

@app.post("/missions/telegram/claim")
async def claim_telegram_mission(session: Session=Depends(db),user: User=Depends(current_user)):
    existing = session.query(TelegramMissionClaim).filter_by(user_id=user.id).first()
    if existing:
        return {"ok": True, "success": True, "completed": True, "already_claimed": True,
            "message": "Cette mission a déjà été validée sur ton compte."}
    if not BOT_TOKEN:
        raise HTTPException(503, "La vérification Telegram n'est pas configurée.")
    try:
        member = await telegram_call("getChatMember", {
            "chat_id": TELEGRAM_MISSION_CHANNEL,
            "user_id": int(user.telegram_id)
        })
    except Exception as exc:
        print(f"Vérification mission Telegram impossible : {exc}")
        raise HTTPException(502, "Impossible de vérifier l'abonnement Telegram. Réessaie dans un instant.")
    status = (member or {}).get("status")
    is_member = status in ("creator", "administrator", "member") or (
        status == "restricted" and bool((member or {}).get("is_member"))
    )
    if not is_member:
        raise HTTPException(403, "Tu dois d'abord rejoindre le canal @cashradarfr.")
    try:
        claim = TelegramMissionClaim(user_id=user.id, channel=TELEGRAM_MISSION_CHANNEL,
            reward_eur=TELEGRAM_MISSION_REWARD)
        session.add(claim)
        user.euro_balance = (Decimal(user.euro_balance or 0) + TELEGRAM_MISSION_REWARD).quantize(CENT)
        session.add(Ledger(user_id=user.id, amount_eur=TELEGRAM_MISSION_REWARD,
            kind="telegram_subscription_mission", note="Mission abonnement au canal Telegram @cashradarfr"))
        credit_partner_commission(session, user, TELEGRAM_MISSION_REWARD, "mission Telegram")
        session.commit()
    except IntegrityError:
        session.rollback()
        return {"ok": True, "success": True, "completed": True, "already_claimed": True,
            "message": "Cette mission a déjà été validée sur ton compte."}
    return {"ok": True, "success": True, "completed": True, "reward_eur": str(TELEGRAM_MISSION_REWARD),
        "message": "Abonnement vérifié : 200,00 € ont été ajoutés à ton solde."}

@app.get("/missions/flames/status")
def flames_status(session: Session=Depends(db), user: User=Depends(current_user)):
    today = paris_day_key()
    today_claim = session.query(FlameClaim).filter_by(user_id=user.id, day_key=today).first()
    last_claim = session.query(FlameClaim).filter_by(user_id=user.id).order_by(FlameClaim.id.desc()).first()
    next_day = 1 if last_claim is None else (last_claim.sequence_day % 7) + 1
    completed_free = attempts_in_last_24h(session, user.id, "free")
    eligible = completed_free >= 15
    return {
        "eligible": eligible,
        "completed_free_quizzes": min(completed_free, 15),
        "required_free_quizzes": 15,
        "claimed_today": today_claim is not None,
        "claimed_day": today_claim.sequence_day if today_claim else None,
        "next_flame_day": next_day,
        "next_reward_eur": str(FLAME_REWARDS[next_day - 1]),
        "rewards_eur": [str(value) for value in FLAME_REWARDS],
        "timezone": "Europe/Paris",
        "day_key": today,
    }

@app.post("/missions/flames/claim")
def claim_daily_flame(session: Session=Depends(db), user: User=Depends(current_user)):
    today = paris_day_key()
    # Verrouille le compte pour éviter deux réclamations simultanées.
    locked_user = session.query(User).filter_by(id=user.id).with_for_update().first()
    if not locked_user:
        raise HTTPException(404, "Compte introuvable.")
    existing = session.query(FlameClaim).filter_by(user_id=locked_user.id, day_key=today).first()
    if existing:
        raise HTTPException(409, "Ta flamme du jour a déjà été récupérée.")
    completed_free = attempts_in_last_24h(session, locked_user.id, "free")
    if completed_free < 15:
        raise HTTPException(403, "Termine d'abord tes 15 quiz gratuits pour débloquer ta flamme.")
    last_claim = session.query(FlameClaim).filter_by(user_id=locked_user.id).order_by(FlameClaim.id.desc()).first()
    sequence_day = 1 if last_claim is None else (last_claim.sequence_day % 7) + 1
    reward = FLAME_REWARDS[sequence_day - 1]
    claim = FlameClaim(user_id=locked_user.id, day_key=today, sequence_day=sequence_day, reward_eur=reward)
    locked_user.euro_balance = (Decimal(locked_user.euro_balance or 0) + reward).quantize(CENT)
    session.add(claim)
    session.add(Ledger(user_id=locked_user.id, amount_eur=reward, kind="daily_flame_reward",
        note=f"Flamme quotidienne {sequence_day}/7 — récompense {reward:.2f} €"))
    credit_partner_commission(session, locked_user, reward, "flamme quotidienne")
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Ta flamme du jour a déjà été récupérée.")
    session.refresh(locked_user)
    next_day = (sequence_day % 7) + 1
    return {
        "ok": True,
        "claimed": True,
        "flame_day": sequence_day,
        "reward_eur": str(reward),
        "balance_eur": str(locked_user.euro_balance),
        "next_flame_day": next_day,
        "next_reward_eur": str(FLAME_REWARDS[next_day - 1]),
        "message": f"Flamme {sequence_day}/7 récupérée : {reward:.2f} € ajoutés à ton solde !",
    }

@app.post("/withdrawals")
def request_withdrawal(payload: WithdrawalIn,session: Session=Depends(db),user: User=Depends(current_user)):
    if not WITHDRAWALS_ENABLED: raise HTTPException(503,"Les gains sont comptabilisés, mais les demandes de retrait ne sont pas encore activées.")
    amount=payload.amount_eur.quantize(CENT,rounding=ROUND_HALF_UP)
    if amount<MIN_WITHDRAWAL: raise HTTPException(400,f"Le retrait minimum est de {MIN_WITHDRAWAL} €.")
    method,destination=normalize_withdrawal_destination(payload.method,payload.destination)
    locked=session.query(User).filter_by(id=user.id).with_for_update().first()
    if not locked: raise HTTPException(404,"Compte introuvable.")
    if amount>Decimal(locked.euro_balance or 0): raise HTTPException(400,"Solde insuffisant.")
    locked.euro_balance=(Decimal(locked.euro_balance or 0)-amount).quantize(CENT)
    w=Withdrawal(user_id=locked.id,amount_eur=amount,method=method,destination=destination,status="pending")
    session.add(w); session.flush()
    session.add(Ledger(user_id=locked.id,amount_eur=-amount,kind="withdrawal_request",note=f"Demande de retrait #{w.id} — paiement manuel à effectuer"))
    session.commit(); session.refresh(w)
    return {"ok":True,"withdrawal_id":w.id,"status":"pending","message":"Demande enregistrée. L'administration vérifiera les coordonnées et effectuera le virement IBAN ou le paiement PayPal manuellement. Le statut payé ne sera indiqué qu'après le paiement réel."}

@app.post("/admin/users/{telegram_id}/adjust")
def admin_adjust_user(telegram_id: str,payload: AdminUserAdjustmentIn,session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data)
    euro=Decimal(payload.euro_delta).quantize(CENT,rounding=ROUND_HALF_UP); points=int(payload.points_delta)
    if euro==0 and points==0: raise HTTPException(400,"Indique un montant en euros ou un nombre de points à modifier.")
    u=session.query(User).filter_by(telegram_id=telegram_id).with_for_update().first()
    if not u: raise HTTPException(404,"Utilisateur introuvable.")
    balance=(Decimal(u.euro_balance or 0)+euro).quantize(CENT); new_points=int(u.points or 0)+points
    if balance<0: raise HTTPException(400,"Le solde en euros ne peut pas devenir négatif.")
    if new_points<0: raise HTTPException(400,"Le nombre de points ne peut pas devenir négatif.")
    u.euro_balance=balance; u.points=new_points; note=payload.note.strip() or "Ajustement administrateur"; details=[]
    if euro:
        details.append(f"Euros {euro:+.2f} €"); session.add(Ledger(user_id=u.id,amount_eur=euro,kind="admin_balance_adjustment",note=f"{note} — {euro:+.2f} €"))
    if points:
        details.append(f"Points {points:+d}")
        session.add(Ledger(user_id=u.id,amount_eur=Decimal("0.00"),kind="admin_points_adjustment",note=f"{note} — {points:+d} point(s)"))
        session.add(PointsLedger(user_id=u.id, points_delta=points, kind="admin_adjustment",
            note=f"{note} — {points:+d} point(s)"))

    # Notification persistante : elle reste disponible jusqu'à son affichage
    # puis son accusé de lecture explicite par le frontend.
    change_lines = []
    if euro:
        verb = "ajoutés" if euro > 0 else "retirés"
        change_lines.append(f"{abs(euro):.2f} € {verb} sur ton portefeuille")
    if points:
        verb = "ajoutés" if points > 0 else "retirés"
        change_lines.append(f"{abs(points)} point(s) {verb}")
    notification_message = f"Motif : {note}. " + " ; ".join(change_lines) + "."
    session.add(UserNotification(
        user_id=u.id,
        title="Mouvement sur ton compte",
        message=notification_message[:500],
        euro_delta=euro,
        points_delta=points,
    ))
    session.commit(); session.refresh(u)
    return {"ok":True,"telegram_id":u.telegram_id,"euro_delta":str(euro),"balance_eur":str(u.euro_balance),
        "points_delta":points,"points":u.points,"message":" et ".join(details)+" appliqué(s)."}


@app.get("/admin/partner-applications")
def admin_partner_applications(session: Session = Depends(db), x_admin_secret: str = Header(default=""),
                               x_telegram_init_data: str = Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    rows = session.query(PartnerApplication).order_by(PartnerApplication.created_at.desc()).limit(500).all()
    result = []
    for application in rows:
        account = session.query(User).filter_by(id=application.user_id).first()
        result.append({
            "id": application.id,
            "telegram_id": account.telegram_id if account else "",
            "username": account.username if account else "",
            "first_name": account.first_name if account else "",
            "message": application.message,
            "status": application.status,
            "admin_note": application.admin_note,
            "created_at": as_utc(application.created_at).isoformat() if application.created_at else None,
        })
    return result

@app.post("/admin/partner-applications/{application_id}/decision")
def admin_decide_partner_application(application_id: int, payload: PartnerDecisionIn,
                                     session: Session = Depends(db), x_admin_secret: str = Header(default=""),
                                     x_telegram_init_data: str = Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    application = session.query(PartnerApplication).filter_by(id=application_id).first()
    if not application:
        raise HTTPException(404, "Candidature partenaire introuvable.")
    account = session.query(User).filter_by(id=application.user_id).with_for_update().first()
    if not account:
        raise HTTPException(404, "Utilisateur introuvable.")
    application.status = payload.status
    application.admin_note = payload.admin_note.strip()
    application.reviewed_at = utc_now()
    account.partner_status = "approved" if payload.status == "approved" else "free"
    session.commit()
    return {"ok": True, "status": application.status, "partner_status": account.partner_status,
            "referral_code": account.referral_code if account.partner_status == "approved" else None}

@app.post("/admin/users/{telegram_id}/partner")
def admin_set_partner(telegram_id: str, enabled: bool, session: Session = Depends(db),
                      x_admin_secret: str = Header(default=""), x_telegram_init_data: str = Header(default="")):
    require_admin(x_admin_secret, x_telegram_init_data)
    account = session.query(User).filter_by(telegram_id=telegram_id).first()
    if not account:
        raise HTTPException(404, "Utilisateur introuvable.")
    account.partner_status = "approved" if enabled else "free"
    session.commit()
    return {"ok": True, "telegram_id": telegram_id, "partner_status": account.partner_status}

@app.post("/admin/users/{telegram_id}/vip")
def set_vip(telegram_id: str,enabled: bool,days: int=30,session: Session=Depends(db),x_admin_secret: str=Header(default=""),x_telegram_init_data: str=Header(default="")):
    require_admin(x_admin_secret,x_telegram_init_data)
    u=session.query(User).filter_by(telegram_id=telegram_id).first()
    if not u: raise HTTPException(404,"Utilisateur introuvable.")
    u.vip=enabled; u.vip_until=(utc_now()+timedelta(days=max(1,min(days,3650)))) if enabled else None
    session.commit()
    return {"ok":True,"telegram_id":telegram_id,"vip":profile(u)["vip"],"vip_until":as_utc(u.vip_until).isoformat() if u.vip_until else None}
