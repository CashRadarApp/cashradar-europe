// CashRadar Europe — API des missions de visite
// À importer dans src/worker.js puis à appeler après l'authentification Telegram.
function visitJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

export async function handleVisitRoutes(request, env, userId) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!["/api/visits", "/api/visits/start", "/api/visits/complete"].includes(path)) return null;

  const user = await env.DB.prepare(
    "SELECT country, membership FROM users WHERE telegram_id=?"
  ).bind(userId).first();
  if (!user) return visitJson({ error: "user_not_found" }, 404);

  const limit = user.membership === "vip" ? 41 : 15;

  if (path === "/api/visits" && request.method === "GET") {
    const usage = await env.DB.prepare(`
      SELECT
        (SELECT COUNT(*) FROM mission_daily_claims
         WHERE telegram_id=? AND window_start >= datetime('now','-24 hours')) +
        (SELECT COUNT(*) FROM visit_claims
         WHERE telegram_id=? AND started_at >= datetime('now','-24 hours')) AS used
    `).bind(userId, userId).first();

    const rows = await env.DB.prepare(`
      SELECT id, title, description, platform, country, tier, points, url, category
      FROM visit_missions
      WHERE active=1
        AND (country='ALL' OR country=?)
        AND (tier='free' OR ?='vip')
      ORDER BY id ASC
    `).bind(user.country, user.membership).all();

    const used = Number(usage?.used || 0);
    return visitJson({
      missions: rows.results || [],
      daily_limit: limit,
      used_today: used,
      remaining: Math.max(0, limit - used),
      membership: user.membership,
      reward_type: "declared_visit"
    });
  }

  if (path === "/api/visits/start" && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { return visitJson({ error: "invalid_json" }, 400); }
    const missionId = Number(body.visit_mission_id);
    if (!Number.isInteger(missionId) || missionId < 1) return visitJson({ error: "invalid_mission_id" }, 400);

    const mission = await env.DB.prepare(
      "SELECT * FROM visit_missions WHERE id=? AND active=1"
    ).bind(missionId).first();
    if (!mission) return visitJson({ error: "visit_not_found" }, 404);
    if (mission.country !== "ALL" && mission.country !== user.country) return visitJson({ error: "country_not_eligible" }, 403);
    if (mission.tier === "vip" && user.membership !== "vip") return visitJson({ error: "vip_required" }, 403);

    const usage = await env.DB.prepare(`
      SELECT
        (SELECT COUNT(*) FROM mission_daily_claims
         WHERE telegram_id=? AND window_start >= datetime('now','-24 hours')) +
        (SELECT COUNT(*) FROM visit_claims
         WHERE telegram_id=? AND started_at >= datetime('now','-24 hours')) AS used
    `).bind(userId, userId).first();
    const used = Number(usage?.used || 0);
    if (used >= limit) return visitJson({ error: "daily_mission_limit_reached" }, 429);

    try {
      await env.DB.prepare(`
        INSERT INTO visit_claims (telegram_id, visit_mission_id, status)
        VALUES (?, ?, 'started')
      `).bind(userId, missionId).run();
    } catch {
      return visitJson({ error: "visit_already_claimed_today" }, 409);
    }

    return visitJson({
      ok: true,
      visit_mission_id: missionId,
      url: mission.url,
      minimum_seconds: 5,
      remaining: Math.max(0, limit - used - 1),
      note: "Visite déclarative : le clic et le retour ne prouvent pas le visionnage, l'abonnement ou le suivi."
    });
  }

  if (path === "/api/visits/complete" && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { return visitJson({ error: "invalid_json" }, 400); }
    const missionId = Number(body.visit_mission_id);
    if (!Number.isInteger(missionId) || missionId < 1) return visitJson({ error: "invalid_mission_id" }, 400);

    const claim = await env.DB.prepare(`
      SELECT vc.id, vc.status, vc.started_at, vm.points, vm.title
      FROM visit_claims vc
      JOIN visit_missions vm ON vm.id=vc.visit_mission_id
      WHERE vc.telegram_id=? AND vc.visit_mission_id=? AND vc.claim_day=date('now')
    `).bind(userId, missionId).first();

    if (!claim) return visitJson({ error: "visit_not_started" }, 404);
    if (claim.status === "completed") return visitJson({ error: "visit_already_completed" }, 409);

    const elapsed = (Date.now() - Date.parse(claim.started_at.replace(" ", "T") + "Z")) / 1000;
    if (!Number.isFinite(elapsed) || elapsed < 5) {
      return visitJson({ error: "wait_five_seconds_before_returning", seconds_remaining: Math.max(1, Math.ceil(5 - elapsed)) }, 429);
    }

    const eventId = `visit-${claim.id}`;
    try {
      await env.DB.batch([
        env.DB.prepare(`
          UPDATE visit_claims
          SET status='completed', completed_at=CURRENT_TIMESTAMP, event_id=?
          WHERE id=? AND status='started'
        `).bind(eventId, claim.id),
        env.DB.prepare(`
          INSERT INTO points_ledger (telegram_id, mission_id, event_id, points, description)
          SELECT ?, NULL, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM visit_claims
            WHERE id=? AND status='completed' AND event_id=?
          )
        `).bind(userId, eventId, Number(claim.points), `Visite déclarée : ${claim.title}`, claim.id, eventId)
      ]);
    } catch {
      return visitJson({ error: "visit_already_completed_or_database_error" }, 409);
    }

    return visitJson({
      ok: true,
      credited_points: Number(claim.points),
      euros: (Number(claim.points) * 2.5).toFixed(2),
      note: "Récompense d'une visite déclarée. Aucun visionnage, like ou abonnement n'est vérifié."
    });
  }

  return visitJson({ error: "method_not_allowed" }, 405);
}
