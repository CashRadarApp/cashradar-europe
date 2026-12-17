-- CashRadar Europe - migration additive 004
-- À exécuter une seule fois dans D1 cashradar-db.
CREATE TABLE IF NOT EXISTS visit_missions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  platform TEXT NOT NULL CHECK(platform IN ('YouTube','TikTok','Instagram','Partenaire')),
  country TEXT NOT NULL DEFAULT 'ALL' CHECK(country IN ('FR','BE','ES','DE','ALL')),
  tier TEXT NOT NULL DEFAULT 'free' CHECK(tier IN ('free','vip')),
  points INTEGER NOT NULL DEFAULT 1 CHECK(points = 1),
  url TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'visit' CHECK(category IN ('visit','discovery')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS visit_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  visit_mission_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK(status IN ('started','completed')),
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  claim_day TEXT NOT NULL DEFAULT (date('now')),
  event_id TEXT UNIQUE,
  UNIQUE(telegram_id, visit_mission_id, claim_day),
  FOREIGN KEY(telegram_id) REFERENCES users(telegram_id),
  FOREIGN KEY(visit_mission_id) REFERENCES visit_missions(id)
);
CREATE INDEX IF NOT EXISTS idx_visit_missions_active ON visit_missions(active,country,tier,category);
CREATE INDEX IF NOT EXISTS idx_visit_claims_user_date ON visit_claims(telegram_id,started_at);

INSERT INTO visit_missions(title,description,platform,country,tier,points,url,category,active)
SELECT 'Découverte vidéo 1','Ouvre la vidéo, découvre son contenu puis reviens dans CashRadar pour réclamer 1 point.','YouTube','ALL','free',1,'https://youtu.be/t4fgBTdGYUc?is=tFaisfKNfApqisJ6','discovery',1
WHERE NOT EXISTS(SELECT 1 FROM visit_missions WHERE url='https://youtu.be/t4fgBTdGYUc?is=tFaisfKNfApqisJ6');
INSERT INTO visit_missions(title,description,platform,country,tier,points,url,category,active)
SELECT 'Découverte vidéo 2','Ouvre la vidéo, découvre son contenu puis reviens dans CashRadar pour réclamer 1 point.','YouTube','ALL','free',1,'https://youtu.be/y-ECySXZMrg?is=xBZoiLfoauPqe_w-','discovery',1
WHERE NOT EXISTS(SELECT 1 FROM visit_missions WHERE url='https://youtu.be/y-ECySXZMrg?is=xBZoiLfoauPqe_w-');
INSERT INTO visit_missions(title,description,platform,country,tier,points,url,category,active)
SELECT 'Découverte vidéo 3','Ouvre la vidéo, découvre son contenu puis reviens dans CashRadar pour réclamer 1 point.','YouTube','ALL','free',1,'https://youtu.be/67hSLXwWrxA?is=goElTibAt-fredcV','discovery',1
WHERE NOT EXISTS(SELECT 1 FROM visit_missions WHERE url='https://youtu.be/67hSLXwWrxA?is=goElTibAt-fredcV');
INSERT INTO visit_missions(title,description,platform,country,tier,points,url,category,active)
SELECT 'Découverte vidéo 4','Ouvre la vidéo, découvre son contenu puis reviens dans CashRadar pour réclamer 1 point.','YouTube','ALL','free',1,'https://youtu.be/QyV-QZufZKk?is=NGaL74T2anIgqke2','discovery',1
WHERE NOT EXISTS(SELECT 1 FROM visit_missions WHERE url='https://youtu.be/QyV-QZufZKk?is=NGaL74T2anIgqke2');
INSERT INTO visit_missions(title,description,platform,country,tier,points,url,category,active)
SELECT 'Découverte vidéo 5','Ouvre la vidéo, découvre son contenu puis reviens dans CashRadar pour réclamer 1 point.','YouTube','ALL','free',1,'https://youtu.be/-6_Uuuq1Q2w?is=Iz6K0NFyx0UG_wzq','discovery',1
WHERE NOT EXISTS(SELECT 1 FROM visit_missions WHERE url='https://youtu.be/-6_Uuuq1Q2w?is=Iz6K0NFyx0UG_wzq');
