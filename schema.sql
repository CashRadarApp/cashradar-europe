-- =========================================================
-- CASHRADAR EUROPE - SCHÉMA COMPLET
-- =========================================================

-- Utilisateurs
CREATE TABLE IF NOT EXISTS users (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  language TEXT NOT NULL DEFAULT 'fr',
  country TEXT NOT NULL DEFAULT 'FR',
  membership TEXT NOT NULL DEFAULT 'free' CHECK(membership IN ('free', 'vip')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_membership ON users(membership);
CREATE INDEX IF NOT EXISTS idx_users_country ON users(country);

-- Missions partenaires (CPA / Offers)
CREATE TABLE IF NOT EXISTS missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'ALL',
  tier TEXT NOT NULL DEFAULT 'free' CHECK(tier IN ('free', 'vip')),
  points INTEGER NOT NULL CHECK(points > 0),
  partner TEXT NOT NULL,
  url TEXT NOT NULL,
  budget_points INTEGER NOT NULL,
  awarded_points INTEGER NOT NULL DEFAULT 0,
  verification TEXT NOT NULL DEFAULT 'partner_webhook',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_missions_active ON missions(active);
CREATE INDEX IF NOT EXISTS idx_missions_country_tier ON missions(country, tier);

-- Démarrage des missions
CREATE TABLE IF NOT EXISTS mission_starts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  mission_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started', 'completed')),
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  UNIQUE(telegram_id, mission_id),
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(mission_id) REFERENCES missions(id)
);

-- Limite quotidienne de missions
CREATE TABLE IF NOT EXISTS mission_daily_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  mission_id INTEGER NOT NULL,
  window_start TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_mission_daily_claims_user 
ON mission_daily_claims(telegram_id, window_start);

-- Events partenaires (anti-doublon)
CREATE TABLE IF NOT EXISTS partner_events (
  event_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Ledger des points
CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  mission_id INTEGER,
  event_id TEXT NOT NULL UNIQUE,
  points INTEGER NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_points_ledger_user 
ON points_ledger(telegram_id, created_at);

-- Retraits de points
CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points > 0),
  payout_method TEXT NOT NULL,
  payout_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' 
    CHECK(status IN ('pending', 'approved', 'rejected', 'paid')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(telegram_id, created_at);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status);

-- =========================================================
-- MISSIONS DE VISITE
-- =========================================================

CREATE TABLE IF NOT EXISTS visit_missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  platform TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'ALL',
  tier TEXT NOT NULL DEFAULT 'free' CHECK(tier IN ('free', 'vip')),
  points INTEGER NOT NULL CHECK(points > 0),
  url TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'visit',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS visit_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  visit_mission_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started', 'completed')),
  claim_day TEXT NOT NULL DEFAULT (date('now')),
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  event_id TEXT,
  UNIQUE(telegram_id, visit_mission_id, claim_day),
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(visit_mission_id) REFERENCES visit_missions(id)
);

-- =========================================================
-- QUIZ VIP
-- =========================================================

CREATE TABLE IF NOT EXISTS vip_quizzes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  question TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_answer TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1 CHECK(points > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vip_quiz_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  quiz_id INTEGER NOT NULL,
  selected_answer TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed')),
  points_awarded INTEGER NOT NULL DEFAULT 0,
  claim_day TEXT NOT NULL DEFAULT (date('now')),
  completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(telegram_id, quiz_id, claim_day),
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(quiz_id) REFERENCES vip_quizzes(id)
);

CREATE INDEX IF NOT EXISTS idx_vip_quizzes_active ON vip_quizzes(active);
CREATE INDEX IF NOT EXISTS idx_vip_quiz_claims_user ON vip_quiz_claims(telegram_id, completed_at);

-- =========================================================
-- PARRAINAGE
-- =========================================================

CREATE TABLE IF NOT EXISTS referral_codes (
  telegram_id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_telegram_id TEXT NOT NULL,
  referred_telegram_id TEXT NOT NULL UNIQUE,
  referral_code TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  rewarded_at TEXT,
  CHECK(referrer_telegram_id <> referred_telegram_id),
  FOREIGN KEY(referrer_telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(referred_telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_telegram_id);
CREATE INDEX IF NOT EXISTS idx_referrals_rewarded ON referrals(rewarded_at);

-- Crédits en euros du parrainage (en centimes)
CREATE TABLE IF NOT EXISTS referral_euro_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_euro_ledger_user 
ON referral_euro_ledger(telegram_id, created_at);

-- Demandes de retrait des euros de parrainage
CREATE TABLE IF NOT EXISTS referral_withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  payout_method TEXT NOT NULL,
  payout_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','approved','rejected','paid')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawals_user 
ON referral_withdrawals(telegram_id, created_at);

CREATE INDEX IF NOT EXISTS idx_referral_withdrawals_status 
ON referral_withdrawals(status);

-- =========================================================
-- FIN DU SCHÉMA
-- =========================================================
