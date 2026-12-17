# CashRadar Europe

Application Telegram Mini App (Cloudflare Workers + D1) pour gagner des points via des missions partenaires et un système de parrainage.

## Stack

- **Frontend** : Telegram WebApp (HTML/JS)
- **Backend** : Cloudflare Workers
- **Base de données** : Cloudflare D1 (SQLite)
- **Auth** : Telegram WebApp initData (HMAC)

## Fonctionnalités

- Authentification Telegram sécurisée
- Missions partenaires (récompense uniquement via webhook HMAC)
- Système de points + retraits
- Parrainage avec bonus en euros
- Espace VIP (quizzes)
- Panel Admin

## Installation

### 1. Cloner le repo

```bash
git clone https://github.com/CashRadarApp/cashradar-europe.git
cd cashradar-europe
```

### 2. Installer Wrangler

```bash
npm install -g wrangler
```

### 3. Configurer la base D1

```bash
# Créer la base (si pas déjà fait)
wrangler d1 create cashradar-db

# Appliquer le schéma
wrangler d1 execute cashradar-db --file=./schema.sql
```

### 4. Secrets

```bash
wrangler secret put TELEGRAM_BOT_TOKEN
wrangler secret put PARTNER_WEBHOOK_SECRET
wrangler secret put ADMIN_TELEGRAM_ID
```

### 5. Déployer

```bash
wrangler deploy
```

## Structure

```
cashradar-europe/
├── public/
│   └── index.html          # Frontend Telegram
├── src/
│   └── worker.js           # API complète
├── schema.sql              # Schéma D1 complet
├── wrangler.toml
└── README.md
```

## Endpoints principaux

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/me` | Profil + balances |
| GET | `/api/missions` | Liste des missions |
| POST | `/api/missions/start` | Démarrer une mission |
| POST | `/api/partner/complete` | Webhook partenaire (HMAC) |
| GET | `/api/referral` | Code de parrainage |
| POST | `/api/referral/apply` | Activer un code |
| POST | `/api/withdrawals` | Demande de retrait points |
| POST | `/api/referral-withdrawals` | Demande de retrait euros |
| GET | `/api/admin/overview` | Stats admin |

## Notes importantes

- Les missions ne sont **jamais** récompensées côté client.
- Seul le webhook partenaire signé crédite les points.
- L’ID admin est `1825884250` (à synchroniser avec le secret `ADMIN_TELEGRAM_ID`).

## Licence

Projet privé — CashRadarApp
