PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  language TEXT NOT NULL DEFAULT 'fr',
  country TEXT NOT NULL DEFAULT 'FR' CHECK(country IN ('FR','BE','ES','DE')),
  membership TEXT NOT NULL DEFAULT 'free' CHECK(membership IN ('free','vip')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  country TEXT NOT NULL CHECK(country IN ('FR','BE','ES','DE','ALL')),
  tier TEXT NOT NULL DEFAULT 'free' CHECK(tier IN ('free','vip')),
  points INTEGER NOT NULL CHECK(points > 0),
  partner TEXT NOT NULL,
  url TEXT NOT NULL,
  budget_points INTEGER NOT NULL CHECK(budget_points >= points),
  awarded_points INTEGER NOT NULL DEFAULT 0,
  verification TEXT NOT NULL DEFAULT 'partner_webhook' CHECK(verification IN ('partner_webhook')),
  active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS mission_starts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  mission_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started','completed','rejected')),
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  UNIQUE(telegram_id, mission_id),
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(mission_id) REFERENCES missions(id)
);

CREATE TABLE IF NOT EXISTS partner_events (
  event_id TEXT PRIMARY KEY,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  mission_id INTEGER,
  event_id TEXT UNIQUE,
  points INTEGER NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(mission_id) REFERENCES missions(id)
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points >= 5000),
  payout_method TEXT NOT NULL,
  payout_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','paid')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id)
);

CREATE INDEX IF NOT EXISTS idx_missions_country_active ON missions(country, active);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON points_ledger(telegram_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status);
