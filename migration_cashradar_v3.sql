-- CASHRADAR EUROPE — GARDE-FOUS MISSIONS (à exécuter une seule fois)
-- Prérequis : schema.sql + migration_quizzes_free.sql déjà appliqués.
-- Cette règle protège aussi contre deux démarrages simultanés qui dépasseraient le quota.

CREATE INDEX IF NOT EXISTS idx_mission_claims_user_window
ON mission_daily_claims(telegram_id, window_start);

CREATE TRIGGER IF NOT EXISTS trg_mission_daily_limit
BEFORE INSERT ON mission_daily_claims
WHEN (
  SELECT COUNT(*)
  FROM mission_daily_claims c
  WHERE c.telegram_id = NEW.telegram_id
    AND c.window_start >= datetime('now', '-24 hours')
) >= (
  SELECT CASE WHEN u.membership = 'vip' THEN 41 ELSE 15 END
  FROM users u
  WHERE u.telegram_id = NEW.telegram_id
)
BEGIN
  SELECT RAISE(ABORT, 'daily_mission_limit_reached');
END;

-- Vérification rapide après migration :
-- SELECT tier, COUNT(*) AS total FROM missions WHERE active = 1 GROUP BY tier;
-- SELECT tier, COUNT(*) AS total FROM vip_quizzes WHERE active = 1 GROUP BY tier;
