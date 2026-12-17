import os, json, hmac, hashlib, time, urllib.parse, secrets
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import httpx
from sqlalchemy import create_engine, Column, Integer, String, Boolean, DateTime, ForeignKey, Numeric, UniqueConstraint
from sqlalchemy.orm import declarative_base, sessionmaker, Session

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
BOT_TOKEN = os.getenv("BOT_TOKEN", "")
ADMIN_SECRET = os.getenv("ADMIN_SECRET", "change-me")
VIP_JOIN_URL = os.getenv("VIP_JOIN_URL", "https://t.me/")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://cashradar-frontend.onrender.com").rstrip("/")
BOT_USERNAME = os.getenv("BOT_USERNAME", "CashRadarEuropeBot").lstrip("@")
POINT_VALUE = Decimal(os.getenv("POINT_VALUE_EUR", "2"))
MIN_WITHDRAWAL = Decimal(os.getenv("WITHDRAWAL_MIN_EUR", "2000"))
REF_BONUS = Decimal(os.getenv("REFERRAL_BONUS_EUR", "50"))
REF_RATE = Decimal(os.getenv("REFERRAL_COMMISSION_RATE", "0.10"))
REAL_REWARDS = os.getenv("ENABLE_REAL_REWARDS", "false").lower() == "true"
VIP_PRICE_STARS = int(os.getenv("VIP_PRICE_STARS", "0"))
TELEGRAM_WEBHOOK_SECRET = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./cache_radar.db")

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()

def utc_now(): return datetime.now(timezone.utc)
def as_utc(value):
    if value is None: return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)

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
    points = Column(Integer, default=0)
    euro_balance = Column(Numeric(12, 2), default=0)
    created_at = Column(DateTime, default=utc_now)

class Quiz(Base):
    __tablename__ = "quizzes"
    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    question = Column(String, nullable=False)
    options_json = Column(String, nullable=False)
    correct_index = Column(Integer, nullable=False)
    kind = Column(String, default="free")
    active = Column(Boolean, default=True)

class Attempt(Base):
    __tablename__ = "attempts"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    quiz_id = Column(Integer, ForeignKey("quizzes.id"), nullable=False)
    correct = Column(Boolean, default=False)
    created_at = Column(DateTime, default=utc_now)
    day_key = Column(String, default=lambda: utc_now().isoformat())
    __table_args__ = (UniqueConstraint("user_id", "quiz_id", "day_key", name="uq_attempt_day"),)

class Ledger(Base):
    __tablename__ = "ledger"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    amount_eur = Column(Numeric(12, 2), nullable=False)
    kind = Column(String, nullable=False)
    note = Column(String, default="")
    created_at = Column(DateTime, default=utc_now)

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

Base.metadata.create_all(engine)
app = FastAPI(title="Cache Radar API", version="0.3.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def db():
    s = SessionLocal()
    try: yield s
    finally: s.close()

def verify_init_data(init_data: str):
    if not BOT_TOKEN: raise HTTPException(503, "BOT_TOKEN non configuré : authentification Telegram indisponible.")
    parsed = dict(urllib.parse.parse_qsl(init_data, keep_blank_values=True))
    received = parsed.pop("hash", None)
    if not received: raise HTTPException(401, "Données Telegram manquantes.")
    check = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, received): raise HTTPException(401, "Signature Telegram invalide.")
    try: auth_date = int(parsed.get("auth_date", "0"))
    except (TypeError, ValueError): raise HTTPException(401, "Date de session Telegram invalide.")
    if abs(time.time() - auth_date) > 86400: raise HTTPException(401, "Session Telegram expirée.")
    try: return json.loads(parsed["user"])
    except Exception: raise HTTPException(401, "Profil Telegram illisible.")

def new_user(tg):
    return User(telegram_id=str(tg["id"]), username=tg.get("username", ""),
                first_name=tg.get("first_name", ""), referral_code="CR"+secrets.token_hex(4).upper())

def current_user(x_telegram_init_data: str = Header(default=""), s: Session = Depends(db)):
    if not x_telegram_init_data: raise HTTPException(401, "Ouvre Cache Radar depuis Telegram.")
    tg = verify_init_data(x_telegram_init_data)
    u = s.query(User).filter_by(telegram_id=str(tg["id"])).first()
    if not u:
        u = new_user(tg); s.add(u); s.commit(); s.refresh(u)
    else:
        u.username=tg.get("username",""); u.first_name=tg.get("first_name","")
        if not u.referral_code: u.referral_code="CR"+secrets.token_hex(4).upper()
        s.commit()
    return u

def seed(s):
    if s.query(Quiz).count(): return
    samples=[
      ("Culture générale","Quelle est la capitale de l'Italie ?",["Rome","Milan","Naples","Florence"],0),
      ("Sciences","Quelle planète est surnommée la planète rouge ?",["Vénus","Mars","Jupiter","Mercure"],1),
      ("Histoire","En quelle année le mur de Berlin est-il tombé ?",["1987","1989","1991","1993"],1),
      ("Géographie","Quel est le plus grand océan ?",["Atlantique","Indien","Pacifique","Arctique"],2),
      ("Technologie","Que signifie HTML ?",["HyperText Markup Language","High Transfer Machine Link","Home Tool Markup Language","Hyperlink Text Mode"],0)]
    for i in range(45):
        t,q,o,c=samples[i%len(samples)]
        s.add(Quiz(title=t,question=q,options_json=json.dumps(o,ensure_ascii=False),correct_index=c,kind="vip" if i>=15 else "free"))
    s.commit()
with SessionLocal() as s: seed(s)

class AnswerIn(BaseModel): option_index: int = Field(ge=0, le=10)
class ReferralIn(BaseModel): code: str
class AdminQuizIn(BaseModel):
    title: str = Field(min_length=2,max_length=100)
    question: str = Field(min_length=5,max_length=1000)
    options: list[str] = Field(min_length=2,max_length=6)
    correct_index: int = Field(ge=0,le=5)
    kind: str = Field(pattern="^(free|vip)$")
class WithdrawalIn(BaseModel):
    amount_eur: Decimal = Field(gt=0)
    method: str = Field(min_length=2,max_length=40)
    destination: str = Field(min_length=4,max_length=180)

def vip_is_active(u): return bool(u.vip and u.vip_until and as_utc(u.vip_until)>utc_now())
def attempts_in_last_24h(s,uid,kind):
    return s.query(Attempt).join(Quiz,Attempt.quiz_id==Quiz.id).filter(
        Attempt.user_id==uid,Quiz.kind==kind,Attempt.created_at>=utc_now()-timedelta(hours=24)).count()

def profile(u):
    return {"telegram_id":u.telegram_id,"username":u.username,"first_name":u.first_name,
      "vip":vip_is_active(u),"vip_until":as_utc(u.vip_until).isoformat() if u.vip_until else None,
      "points":u.points,"balance_eur":str(u.euro_balance),"referral_code":u.referral_code}

@app.get("/health")
def health(): return {"ok":True,"service":"Cache Radar API"}
@app.post("/auth/telegram")
def auth_telegram(x_telegram_init_data:str=Header(default=""),s:Session=Depends(db)): return profile(current_user(x_telegram_init_data,s))
@app.get("/me")
def me(u:User=Depends(current_user)): return profile(u)

@app.get("/quizzes")
def quizzes(kind:str="free",s:Session=Depends(db),u:User=Depends(current_user)):
    if kind not in ("free","vip"): raise HTTPException(400,"Catégorie invalide.")
    if kind=="vip" and not vip_is_active(u): return {"locked":True,"join_url":VIP_JOIN_URL,"quizzes":[]}
    limit=15 if kind=="free" else 30; cutoff=utc_now()-timedelta(hours=24)
    rows=s.query(Quiz).filter_by(kind=kind,active=True).order_by(Quiz.id.asc()).limit(limit).all()
    recent=s.query(Attempt).filter(Attempt.user_id==u.id,Attempt.created_at>=cutoff).all()
    ids={a.quiz_id for a in recent}; used=attempts_in_last_24h(s,u.id,kind)
    return {"locked":False,"limit":limit,"completed":used,"remaining":max(0,limit-used),
      "quizzes":[{"id":q.id,"title":q.title,"question":q.question,"options":json.loads(q.options_json),"done":q.id in ids} for q in rows]}

@app.post("/quizzes/{quiz_id}/answer")
def answer(quiz_id:int,payload:AnswerIn,s:Session=Depends(db),u:User=Depends(current_user)):
    q=s.query(Quiz).filter_by(id=quiz_id,active=True).first()
    if not q: raise HTTPException(404,"Quiz introuvable.")
    if q.kind=="vip" and not vip_is_active(u): raise HTTPException(403,"Accès VIP requis.")
    cutoff=utc_now()-timedelta(hours=24)
    if s.query(Attempt).filter(Attempt.user_id==u.id,Attempt.quiz_id==q.id,Attempt.created_at>=cutoff).first():
        raise HTTPException(409,"Quiz déjà répondu au cours des dernières 24 heures.")
    limit=15 if q.kind=="free" else 30
    if attempts_in_last_24h(s,u.id,q.kind)>=limit: raise HTTPException(429,f"Limite de {limit} quiz atteinte sur les dernières 24 heures.")
    ok=payload.option_index==q.correct_index; now=utc_now()
    s.add(Attempt(user_id=u.id,quiz_id=q.id,correct=ok,created_at=now,day_key=now.isoformat())); u.points+=1
    if REAL_REWARDS:
        u.euro_balance=Decimal(u.euro_balance or 0)+POINT_VALUE
        s.add(Ledger(user_id=u.id,amount_eur=POINT_VALUE,kind="quiz_reward",note=f"Quiz #{q.id}"))
        if u.referred_by:
            sponsor=s.query(User).filter_by(id=u.referred_by).first()
            if sponsor:
                commission=(POINT_VALUE*REF_RATE).quantize(Decimal("0.01"))
                sponsor.euro_balance=Decimal(sponsor.euro_balance or 0)+commission
                s.add(Ledger(user_id=sponsor.id,amount_eur=commission,kind="referral_commission",note=f"Commission 10% — filleul {u.telegram_id}"))
    s.commit()
    return {"correct":ok,"correct_index":q.correct_index,"points":u.points,"balance_eur":str(u.euro_balance),
      "reward_eur":str(POINT_VALUE) if REAL_REWARDS else "0.00","rewards_enabled":REAL_REWARDS}

@app.post("/referrals/apply")
def apply_referral(payload:ReferralIn,s:Session=Depends(db),u:User=Depends(current_user)):
    if u.referred_by: raise HTTPException(409,"Un code de parrainage a déjà été utilisé.")
    ref=s.query(User).filter_by(referral_code=payload.code.strip().upper()).first()
    if not ref or ref.id==u.id: raise HTTPException(400,"Code invalide.")
    u.referred_by=ref.id
    if REAL_REWARDS:
        for who,note in ((u,"Bonus de bienvenue parrainage"),(ref,"Bonus de parrainage")):
            who.euro_balance=Decimal(who.euro_balance or 0)+REF_BONUS
            s.add(Ledger(user_id=who.id,amount_eur=REF_BONUS,kind="referral_bonus",note=note))
    s.commit()
    return {"ok":True,"message":"Parrainage enregistré. Les éventuels bonus sont soumis aux règles de l'offre."}

@app.post("/vip/create-invoice")
async def create_vip_invoice(u:User=Depends(current_user)):
    if vip_is_active(u): raise HTTPException(409,"Ton accès VIP est déjà actif.")
    if not BOT_TOKEN: raise HTTPException(503,"BOT_TOKEN non configuré.")
    if VIP_PRICE_STARS<=0: raise HTTPException(503,"Configure VIP_PRICE_STARS après avoir fixé le prix exact en Telegram Stars.")
    payload=f"cache-radar-vip-monthly:{u.telegram_id}:{secrets.token_urlsafe(12)}"
    body={"title":"Cache Radar VIP","description":"Accès VIP Cache Radar pendant 30 jours, renouvellement automatique mensuel.",
      "payload":payload,"currency":"XTR","prices":[{"label":"Abonnement VIP mensuel","amount":VIP_PRICE_STARS}],"subscription_period":2592000}
    async with httpx.AsyncClient(timeout=15) as client:
        response=await client.post(f"https://api.telegram.org/bot{BOT_TOKEN}/createInvoiceLink",json=body)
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

async def send_bot_message(chat_id,text,app_button=True):
    data={"chat_id":chat_id,"text":text,"disable_web_page_preview":True}
    if app_button: data["reply_markup"]={"inline_keyboard":[[{"text":"🚀 Ouvrir Cache Radar","web_app":{"url":WEBAPP_URL}}]]}
    try: await telegram_call("sendMessage",data)
    except Exception as exc: print(f"Échec envoi message Telegram: {exc}")

def get_or_create_bot_user(tg,s):
    if not tg.get("id"): return None
    u=s.query(User).filter_by(telegram_id=str(tg["id"])).first()
    if not u:
        u=new_user(tg); s.add(u); s.commit(); s.refresh(u)
    else:
        u.username=tg.get("username",""); u.first_name=tg.get("first_name","")
        if not u.referral_code: u.referral_code="CR"+secrets.token_hex(4).upper()
        s.commit()
    return u

async def handle_bot_message(message,s):
    tg=message.get("from") or {}; chat_id=(message.get("chat") or {}).get("id")
    if not chat_id or tg.get("is_bot"): return
    u=get_or_create_bot_user(tg,s); raw=(message.get("text") or "").strip()
    if not raw: return
    parts=raw.split(maxsplit=1); cmd=parts[0].split("@")[0].lower(); arg=parts[1].strip() if len(parts)>1 else ""
    if cmd=="/start":
        if arg and u and not u.referred_by:
            ref=s.query(User).filter_by(referral_code=arg.upper()).first()
            if ref and ref.id!=u.id:
                u.referred_by=ref.id
                if REAL_REWARDS:
                    for who,note in ((u,"Bonus de bienvenue parrainage"),(ref,"Bonus de parrainage")):
                        who.euro_balance=Decimal(who.euro_balance or 0)+REF_BONUS
                        s.add(Ledger(user_id=who.id,amount_eur=REF_BONUS,kind="referral_bonus",note=note))
                s.commit()
        await send_bot_message(chat_id,f"Bonjour {tg.get('first_name') or ''} ! Bienvenue sur Cache Radar.\\n\\nRéponds aux quiz quotidiens, cumule des points et découvre l'espace VIP.")
    elif cmd in ("/app","/quiz"):
        await send_bot_message(chat_id,"Ouvre Cache Radar pour accéder à tes quiz quotidiens, consulter tes points et suivre ton compte.")
    elif cmd=="/vip":
        price=f"{VIP_PRICE_STARS} Stars" if VIP_PRICE_STARS>0 else "prix à configurer"
        await send_bot_message(chat_id,f"⭐ Cache Radar VIP\\nAccès VIP pendant 30 jours. Tarif configuré : {price}.\\nL'achat se fait dans l'application avec Telegram Stars.")
    elif cmd=="/wallet":
        if u:
            status="Les récompenses en euros sont activées." if REAL_REWARDS else "Les récompenses en euros et les retraits réels sont désactivés pour le moment."
            await send_bot_message(chat_id,f"👛 Ton portefeuille Cache Radar\\nPoints : {u.points}\\nSolde : {Decimal(u.euro_balance or 0):.2f} €\\n{status}")
    elif cmd=="/referral":
        if u:
            link=f"https://t.me/{BOT_USERNAME}?start={u.referral_code}"
            await send_bot_message(chat_id,f"🤝 Ton code : {u.referral_code}\\nTon lien : {link}",app_button=False)
    elif cmd=="/help":
        await send_bot_message(chat_id,"Commandes Cache Radar :\\n/start — démarrer\\n/app — ouvrir l'application\\n/quiz — accéder aux quiz\\n/vip — découvrir VIP\\n/wallet — portefeuille\\n/referral — lien de parrainage\\n/help — aide")
    else:
        await send_bot_message(chat_id,"Commande inconnue. Envoie /help pour voir les commandes disponibles.")

@app.post("/telegram/webhook")
async def telegram_webhook(request:Request,x_telegram_bot_api_secret_token:str=Header(default=""),s:Session=Depends(db)):
    if not TELEGRAM_WEBHOOK_SECRET or not secrets.compare_digest(x_telegram_bot_api_secret_token,TELEGRAM_WEBHOOK_SECRET):
        raise HTTPException(403,"Webhook Telegram non autorisé.")
    update=await request.json(); checkout=update.get("pre_checkout_query")
    if checkout:
        payload=checkout.get("invoice_payload",""); valid_user=False
        if payload.startswith("cache-radar-vip-monthly:"):
            p=payload.split(":"); valid_user=len(p)>=3 and p[1]==str(checkout.get("from",{}).get("id"))
        valid=valid_user and checkout.get("currency")=="XTR" and checkout.get("total_amount")==VIP_PRICE_STARS and VIP_PRICE_STARS>0
        await telegram_call("answerPreCheckoutQuery",{"pre_checkout_query_id":checkout["id"],"ok":bool(valid),
          **({"error_message":"Facture VIP invalide. Recommence depuis Cache Radar."} if not valid else {})})
        return {"ok":True,"checkout_answered":bool(valid)}
    message=update.get("message") or update.get("edited_message") or {}
    payment=message.get("successful_payment")
    if payment:
        uid=str(message.get("from",{}).get("id",""))
        if payment.get("currency")!="XTR" or not uid: raise HTTPException(400,"Paiement Telegram invalide.")
        if payment.get("total_amount")!=VIP_PRICE_STARS: raise HTTPException(400,"Montant du paiement VIP invalide.")
        payload=payment.get("invoice_payload","")
        if not payload.startswith(f"cache-radar-vip-monthly:{uid}:"): raise HTTPException(400,"Référence de facture invalide.")
        charge=payment.get("telegram_payment_charge_id")
        if not charge: raise HTTPException(400,"Identifiant de paiement manquant.")
        if s.query(VipPayment).filter_by(telegram_charge_id=charge).first(): return {"ok":True,"duplicate":True}
        u=s.query(User).filter_by(telegram_id=uid).first()
        if not u: u=new_user(message.get("from",{})); s.add(u); s.flush()
        ts=payment.get("subscription_expiration_date")
        expiry=datetime.fromtimestamp(ts,timezone.utc) if ts else utc_now()+timedelta(days=30)
        u.vip=True; u.vip_until=expiry; u.vip_charge_id=payment.get("provider_payment_charge_id","")
        s.add(VipPayment(user_id=u.id,telegram_charge_id=charge,provider_charge_id=payment.get("provider_payment_charge_id",""),
          currency=payment["currency"],total_amount=payment["total_amount"],is_recurring=bool(payment.get("is_recurring",False)),
          is_first_recurring=bool(payment.get("is_first_recurring",False)),subscription_expiration=expiry,status="paid"))
        s.commit(); return {"ok":True,"vip_activated":True,"vip_until":expiry.isoformat()}
    if message:
        await handle_bot_message(message,s)
        return {"ok":True,"message_handled":True}
    sub=update.get("subscription")
    if sub: return {"ok":True,"subscription_state":sub.get("state")}
    return {"ok":True,"ignored":True}

def require_admin(secret):
    if not ADMIN_SECRET or ADMIN_SECRET=="change-me" or not secrets.compare_digest(secret,ADMIN_SECRET):
        raise HTTPException(403,"Accès administrateur refusé.")

@app.get("/admin/overview")
def admin_overview(s:Session=Depends(db),x_admin_secret:str=Header(default="")):
    require_admin(x_admin_secret)
    return {"users":s.query(User).count(),"vip_users":s.query(User).filter_by(vip=True).count(),
      "quiz_count":s.query(Quiz).count(),"pending_withdrawals":s.query(Withdrawal).filter_by(status="pending").count(),"rewards_enabled":REAL_REWARDS}

@app.post("/admin/quizzes")
def admin_create_quiz(payload:AdminQuizIn,s:Session=Depends(db),x_admin_secret:str=Header(default="")):
    require_admin(x_admin_secret)
    if payload.correct_index>=len(payload.options): raise HTTPException(400,"La bonne réponse doit correspondre à une option.")
    q=Quiz(title=payload.title,question=payload.question,options_json=json.dumps(payload.options,ensure_ascii=False),correct_index=payload.correct_index,kind=payload.kind)
    s.add(q); s.commit(); s.refresh(q); return {"ok":True,"quiz_id":q.id}

@app.get("/admin/users")
def admin_users(s:Session=Depends(db),x_admin_secret:str=Header(default="")):
    require_admin(x_admin_secret)
    return [{"telegram_id":u.telegram_id,"username":u.username,"first_name":u.first_name,"vip":vip_is_active(u),
      "points":u.points,"balance_eur":str(u.euro_balance),"referral_code":u.referral_code}
      for u in s.query(User).order_by(User.id.desc()).limit(500).all()]

@app.get("/admin/withdrawals")
def admin_withdrawals(s:Session=Depends(db),x_admin_secret:str=Header(default="")):
    require_admin(x_admin_secret); out=[]
    for w in s.query(Withdrawal).order_by(Withdrawal.created_at.desc()).limit(500).all():
        u=s.query(User).filter_by(id=w.user_id).first()
        out.append({"id":w.id,"telegram_id":u.telegram_id if u else "","amount_eur":str(w.amount_eur),
          "method":w.method,"destination":w.destination,"status":w.status,
          "created_at":as_utc(w.created_at).isoformat() if w.created_at else None})
    return out

@app.post("/admin/withdrawals/{withdrawal_id}/status")
def admin_withdrawal_status(withdrawal_id:int,status:str,s:Session=Depends(db),x_admin_secret:str=Header(default="")):
    require_admin(x_admin_secret)
    if status not in ("approved","rejected","paid"): raise HTTPException(400,"Statut invalide.")
    w=s.query(Withdrawal).filter_by(id=withdrawal_id).first()
    if not w: raise HTTPException(404,"Demande introuvable.")
    if w.status!="pending": raise HTTPException(409,"Cette demande a déjà été traitée.")
    w.status=status
    if status=="rejected":
        u=s.query(User).filter_by(id=w.user_id).first()
        if u:
            u.euro_balance=Decimal(u.euro_balance or 0)+Decimal(w.amount_eur)
            s.add(Ledger(user_id=u.id,amount_eur=w.amount_eur,kind="withdrawal_refund",note=f"Remboursement du retrait #{w.id}"))
    s.commit(); return {"ok":True,"status":w.status}

@app.get("/wallet")
def wallet(s:Session=Depends(db),u:User=Depends(current_user)):
    ledger=s.query(Ledger).filter_by(user_id=u.id).order_by(Ledger.created_at.desc()).limit(50).all()
    withdrawals=s.query(Withdrawal).filter_by(user_id=u.id).order_by(Withdrawal.created_at.desc()).limit(20).all()
    return {"balance_eur":str(u.euro_balance),"points":u.points,"minimum_withdrawal_eur":str(MIN_WITHDRAWAL),"rewards_enabled":REAL_REWARDS,
      "ledger":[{"amount_eur":str(x.amount_eur),"kind":x.kind,"note":x.note,"date":as_utc(x.created_at).isoformat()} for x in ledger],
      "withdrawals":[{"amount_eur":str(x.amount_eur),"status":x.status,"method":x.method,"date":as_utc(x.created_at).isoformat()} for x in withdrawals]}

@app.post("/withdrawals")
def request_withdrawal(p:WithdrawalIn,s:Session=Depends(db),u:User=Depends(current_user)):
    amount=p.amount_eur.quantize(Decimal("0.01"))
    if not REAL_REWARDS: raise HTTPException(503,"Les paiements réels ne sont pas activés.")
    if amount<MIN_WITHDRAWAL: raise HTTPException(400,f"Le retrait minimum est de {MIN_WITHDRAWAL} €.")
    if amount>Decimal(u.euro_balance or 0): raise HTTPException(400,"Solde insuffisant.")
    u.euro_balance=Decimal(u.euro_balance or 0)-amount
    s.add(Withdrawal(user_id=u.id,amount_eur=amount,method=p.method,destination=p.destination)); s.commit()
    return {"ok":True,"status":"pending","message":"Demande enregistrée pour vérification."}

@app.post("/admin/users/{telegram_id}/vip")
def set_vip(telegram_id:str,enabled:bool,days:int=30,s:Session=Depends(db),x_admin_secret:str=Header(default="")):
    require_admin(x_admin_secret); u=s.query(User).filter_by(telegram_id=telegram_id).first()
    if not u: raise HTTPException(404,"Utilisateur introuvable.")
    u.vip=enabled; u.vip_until=(utc_now()+timedelta(days=max(1,min(days,3650)))) if enabled else None
    s.commit()
    return {"ok":True,"telegram_id":telegram_id,"vip":profile(u)["vip"],"vip_until":as_utc(u.vip_until).isoformat() if u.vip_until else None}
