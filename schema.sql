-- =========================================================
-- CASHRADAR EUROPE : QUIZ VIP ET PARRAINAGE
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
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK(status IN ('completed')),
  points_awarded INTEGER NOT NULL DEFAULT 0,
  claim_day TEXT NOT NULL DEFAULT (date('now')),
  completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(telegram_id, quiz_id, claim_day),
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(quiz_id) REFERENCES vip_quizzes(id)
);

CREATE INDEX IF NOT EXISTS idx_vip_quizzes_active
ON vip_quizzes(active);

CREATE INDEX IF NOT EXISTS idx_vip_quiz_claims_user
ON vip_quiz_claims(telegram_id, completed_at);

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

CREATE INDEX IF NOT EXISTS idx_referrals_referrer
ON referrals(referrer_telegram_id);

CREATE INDEX IF NOT EXISTS idx_referrals_rewarded
ON referrals(rewarded_at);

-- =========================================================
-- CRÉDITS EN EUROS DU PARRAINAGE
-- Les montants sont enregistrés en centimes.
-- =========================================================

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

-- =========================================================
-- DEMANDES DE RETRAIT DES EUROS DE PARRAINAGE
-- Aucun minimum de 800 points pour ces crédits.
-- =========================================================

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
-- FIN
-- =========================================================
