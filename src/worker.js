/**
 * CashRadar Europe — Worker Cloudflare (version complète)
 * Runtime: Cloudflare Workers + D1
 *
 * Règles importantes :
 * - Les missions partenaires ne sont récompensées QUE via webhook HMAC
 * - Les visites déclaratives sont désactivées par défaut (sécurité)
 * - Auth Telegram WebApp obligatoire
 */

const VERSION = "3.0.0";
const EUR_PER_POINT_CENTS = 200; // 1 point = 2.00 €
const FREE_LIMIT = 15;
const VIP_LIMIT = 41;
const MIN_POINTS_WITHDRAWAL = 800;
const ADMIN_ID = "1825884250";
const COUNTRIES = new Set(["FR", "BE", "ES", "DE"]);
const TIERS = new Set(["free", "vip"]);
const STATUSES = new Set(["pending", "approved", "rejected", "paid"]);

// ========== HELPERS ==========
const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

const fail = (error, status = 400, extra = {}) =>
  response({ ok: false, error, ...extra }, status);

const nowIso = () => new Date().toISOString();
const asInt = (v) => (Number.isSafeInteger(Number(v)) ? Number(v) : NaN);
const validHttps = (v) => {
  try {
    return new URL(String(v)).protocol === "https:";
  } catch {
    return false;
  }
};

const enc = new TextEncoder();
const hex = (b) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length)
    return false;
  let n = 0;
  for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(value)));
}

async function sha256(value) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

// ========== AUTH TELEGRAM ==========
async function telegramIdentity(request, env) {
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("tma ") || !env.TELEGRAM_BOT_TOKEN) {
    throw Object.assign(new Error("telegram_auth_required"), { status: 401 });
  }

  const raw = auth.slice(4);
  const p = new URLSearchParams(raw);
  const received = p.get("hash");
  if (!received) {
    throw Object.assign(new Error("telegram_auth_invalid"), { status: 401 });
  }

  p.delete("hash");
  const check = [...p.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = await crypto.subtle.sign(
    "HMAC",
    await crypto.subtle.importKey(
      "raw",
      enc.encode("WebAppData"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    ),
    enc.encode(env.TELEGRAM_BOT_TOKEN)
  );

  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(check)));
  if (!constantTimeEqual(expected, received)) {
    throw Object.assign(new Error("telegram_auth_invalid"), { status: 401 });
  }

  const authDate = Number(p.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 3600) {
    throw Object.assign(new Error("telegram_auth_expired"), { status: 401 });
  }

  let user;
  try {
    user = JSON.parse(p.get("user") || "{}");
  } catch {
    throw Object.assign(new Error("telegram_user_invalid"), { status: 401 });
  }

  if (!/^\d+$/.test(String(user.id || ""))) {
    throw Object.assign(new Error("telegram_user_invalid"), { status: 401 });
  }

  return {
    id: String(user.id),
    username: user.username || null,
    first_name: user.first_name || null,
  };
}

async function ensureUser(env, u) {
  await env.DB.prepare(
    `
    INSERT INTO users (telegram_id, username, first_name, language, country, membership)
    VALUES (?, ?, ?, 'fr', 'FR', 'free')
    ON CONFLICT(telegram_id) DO UPDATE SET
      username = excluded.username,
      first_name = excluded.first_name,
      updated_at = CURRENT_TIMESTAMP
  `
  )
    .bind(u.id, u.username, u.first_name)
    .run();
  return u.id;
}

async function currentUser(env, id) {
  return env.DB.prepare(
    `SELECT telegram_id, username, first_name, language, country, membership, created_at
     FROM users WHERE telegram_id = ?`
  )
    .bind(id)
    .first();
}

async function requireAuth(request, env) {
  const u = await telegramIdentity(request, env);
  const id = await ensureUser(env, u);
  return { id, user: await currentUser(env, id) };
}

async function requireAdmin(request, env) {
  const ctx = await requireAuth(request, env);
  if (
    !env.ADMIN_TELEGRAM_ID ||
    ctx.id !== String(env.ADMIN_TELEGRAM_ID) ||
    ctx.id !== ADMIN_ID
  ) {
    throw Object.assign(new Error("admin_forbidden"), { status: 403 });
  }
  return ctx;
}

// ========== BALANCES ==========
async function pointsBalance(env, id) {
  const r = await env.DB.prepare(
    `
    SELECT COALESCE((SELECT SUM(points) FROM points_ledger WHERE telegram_id = ?), 0)
         - COALESCE((SELECT SUM(points) FROM withdrawals WHERE telegram_id = ? AND status IN ('pending','approved','paid')), 0)
         AS balance
  `
  )
    .bind(id, id)
    .first();
  return Number(r?.balance || 0);
}

async function missionResetSeconds(env, id) {
  const r = await env.DB.prepare(
    `SELECT MAX(strftime('%s', window_start)) AS last_claim
     FROM mission_daily_claims WHERE telegram_id = ?`
  ).bind(id).first();
  if (!r?.last_claim) return 0;
  return Math.max(0, Number(r.last_claim) + 86400 - Math.floor(Date.now() / 1000));
}

async function referralBalanceCents(env, id) {
  const r = await env.DB.prepare(
    `
    SELECT COALESCE((SELECT SUM(amount_cents) FROM referral_euro_ledger WHERE telegram_id = ?), 0)
         - COALESCE((SELECT SUM(amount_cents) FROM referral_withdrawals WHERE telegram_id = ? AND status IN ('pending','approved','paid')), 0)
         AS balance
  `
  )
    .bind(id, id)
    .first();
  return Number(r?.balance || 0);
}

async function recordReferralCommission(env, referredId, eventId, points) {
  const ref = await env.DB.prepare(
    `SELECT referrer_telegram_id FROM referrals WHERE referred_telegram_id = ?`
  )
    .bind(referredId)
    .first();
  if (!ref) return;

  const cents = Math.round(Number(points) * EUR_PER_POINT_CENTS * 0.1); // 10%
  if (cents <= 0) return;

  await env.DB.prepare(
    `INSERT OR IGNORE INTO referral_euro_ledger (telegram_id, event_id, amount_cents, description)
     VALUES (?, ?, ?, ?)`
  )
    .bind(
      ref.referrer_telegram_id,
      `commission:${eventId}`,
      cents,
      "Commission de parrainage — 10 %"
    )
    .run();
}

async function jsonBody(request) {
  try {
    return await request.json();
  } catch {
    throw Object.assign(new Error("invalid_json"), { status: 400 });
  }
}

async function adminOverview(env) {
  const [users, missions, visits, withdrawals, refWithdrawals, referrals, ledger] =
    await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) n, SUM(CASE WHEN membership = 'vip' THEN 1 ELSE 0 END) vip_count FROM users`
      ).first(),
      env.DB.prepare(`SELECT COUNT(*) n, SUM(active) active FROM missions`).first(),
      env.DB.prepare(
        `SELECT COUNT(*) n, SUM(active) active FROM visit_missions`
      ).first(),
      env.DB.prepare(
        `SELECT status, COUNT(*) n, SUM(points) amount FROM withdrawals GROUP BY status`
      ).all(),
      env.DB.prepare(
        `SELECT status, COUNT(*) n, SUM(amount_cents) amount_cents FROM referral_withdrawals GROUP BY status`
      ).all(),
      env.DB.prepare(
        `SELECT COUNT(*) n, SUM(CASE WHEN rewarded_at IS NOT NULL THEN 1 ELSE 0 END) rewarded FROM referrals`
      ).first(),
      env.DB.prepare(`SELECT COALESCE(SUM(points), 0) points FROM points_ledger`).first(),
    ]);

  return {
    users: users || {},
    missions: missions || {},
    visit_missions: visits || {},
    withdrawals: withdrawals.results || [],
    referral_withdrawals: refWithdrawals.results || [],
    referrals: referrals || {},
    points_issued: Number(ledger?.points || 0),
  };
}

// ========== ROUTES ==========
async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // CORS preflight
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "https://web.telegram.org",
        "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
        "access-control-allow-headers":
          "content-type,authorization,x-partner-signature",
      },
    });
  }

  // Health check
  if (path === "/api/health" && method === "GET") {
    return response({ ok: true, app: "CashRadar Europe", version: VERSION });
  }

  // ========== PARTNER WEBHOOK (pas d'auth utilisateur) ==========
  if (path === "/api/partner/complete" && method === "POST") {
    const raw = await request.text();
    const sig = request.headers.get("x-partner-signature") || "";

    if (
      !env.PARTNER_WEBHOOK_SECRET ||
      !constantTimeEqual(await hmac(env.PARTNER_WEBHOOK_SECRET, raw), sig)
    ) {
      return fail("invalid_partner_signature", 401);
    }

    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      return fail("invalid_json", 400);
    }

    const event = String(b.event_id || "");
    const userId = String(b.telegram_user_id || "");
    const missionId = asInt(b.mission_id);

    if (!event || !/^\d+$/.test(userId) || !Number.isInteger(missionId) || missionId < 1) {
      return fail("invalid_event", 400);
    }

    const m = await env.DB.prepare(
      `SELECT * FROM missions WHERE id = ? AND active = 1`
    )
      .bind(missionId)
      .first();

    if (!m || (m.country !== "ALL" && m.country !== b.country)) {
      return fail("mission_not_eligible", 404);
    }

    const start = await env.DB.prepare(
      `SELECT * FROM mission_starts WHERE telegram_id = ? AND mission_id = ? AND status = 'started'`
    )
      .bind(userId, missionId)
      .first();

    if (!start) return fail("mission_not_started", 409);

    if (Number(m.awarded_points) + Number(m.points) > Number(m.budget_points)) {
      return fail("mission_budget_exhausted", 409);
    }

    try {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO partner_events(event_id) VALUES (?)`).bind(event),
        env.DB.prepare(
          `INSERT INTO points_ledger(telegram_id, mission_id, event_id, points, description)
           VALUES (?, ?, ?, ?, ?)`
        ).bind(userId, missionId, event, m.points, `Mission : ${m.title}`),
        env.DB.prepare(
          `UPDATE mission_starts SET status = 'completed', completed_at = CURRENT_TIMESTAMP
           WHERE telegram_id = ? AND mission_id = ? AND status = 'started'`
        ).bind(userId, missionId),
        env.DB.prepare(
          `UPDATE missions SET awarded_points = awarded_points + ? WHERE id = ?`
        ).bind(m.points, missionId),
      ]);
    } catch {
      return fail("duplicate_or_database_conflict", 409);
    }

    await recordReferralCommission(env, userId, event, Number(m.points));
    return response({
      ok: true,
      credited_points: Number(m.points),
      euros: Number(m.points) * 2,
    });
  }

  // ========== AUTH REQUISE À PARTIR D'ICI ==========
  let ctx;
  try {
    ctx = await requireAuth(request, env);
  } catch (e) {
    return fail(e.message || "unauthorized", e.status || 401);
  }

  const id = ctx.id;
  const user = ctx.user;

  // /api/me
  if (path === "/api/me" && method === "GET") {
    const [points, referral_euros] = await Promise.all([
      pointsBalance(env, id),
      referralBalanceCents(env, id),
    ]);
    return response({
      ...user,
      points,
      points_euros: points * 2,
      euro_balance_cents: referral_euros,
      euro_balance: referral_euros / 100,
      euros: referral_euros / 100,
    });
  }

  // /api/profile
  if (path === "/api/profile" && method === "POST") {
    const b = await jsonBody(request);
    if (!COUNTRIES.has(b.country) || !["fr", "en", "es", "de"].includes(b.language)) {
      return fail("invalid_profile", 400);
    }
    await env.DB.prepare(
      `UPDATE users SET country = ?, language = ?, updated_at = CURRENT_TIMESTAMP WHERE telegram_id = ?`
    )
      .bind(b.country, b.language, id)
      .run();
    return response({ ok: true });
  }

  // ========== MISSIONS ==========
  if (path === "/api/missions" && method === "GET") {
    const used = await env.DB.prepare(
      `SELECT COUNT(*) n FROM mission_daily_claims
       WHERE telegram_id = ? AND window_start >= datetime('now', '-24 hours')`
    )
      .bind(id)
      .first();

    const requestedTier = url.searchParams.get("tier") === "vip" ? "vip" : "free";
    if (requestedTier === "vip" && user.membership !== "vip") return fail("vip_required", 403);
    const limit = user.membership === "vip" ? VIP_LIMIT : FREE_LIMIT;

    const rows = await env.DB.prepare(
      `
      SELECT id, title, description, country, tier, points, partner, url, budget_points, verification
      FROM missions
      WHERE active = 1
        AND tier = ?
        AND (country = 'ALL' OR country = ?)
      ORDER BY id ASC
    `
    ).bind(requestedTier, user.country).all();

    return response({
      missions: rows.results || [],
      tier: requestedTier,
      daily_limit: limit,
      used_today: Number(used?.n || 0),
      remaining: Math.max(0, limit - Number(used?.n || 0)),
      resets_in_seconds: await missionResetSeconds(env, id),
      membership: user.membership
    });
  }

  if (path === "/api/missions/start" && method === "POST") {
    const b = await jsonBody(request);
    const mid = asInt(b.mission_id);
    if (!Number.isInteger(mid) || mid < 1) return fail("invalid_mission_id", 400);

    const m = await env.DB.prepare(
      `SELECT * FROM missions WHERE id = ? AND active = 1`
    )
      .bind(mid)
      .first();

    if (!m) return fail("mission_not_found", 404);
    if (m.tier === "vip" && user.membership !== "vip") return fail("vip_required", 403);
    if (m.country !== "ALL" && m.country !== user.country)
      return fail("country_not_eligible", 403);

    const limit = user.membership === "vip" ? VIP_LIMIT : FREE_LIMIT;
    const usage = await env.DB.prepare(
      `SELECT COUNT(*) n FROM mission_daily_claims
       WHERE telegram_id = ? AND window_start >= datetime('now', '-24 hours')`
    )
      .bind(id)
      .first();

    if (Number(usage?.n || 0) >= limit) return fail("daily_mission_limit_reached", 429);

    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO mission_daily_claims (telegram_id, mission_id, window_start)
           VALUES (?, ?, CURRENT_TIMESTAMP)`
        ).bind(id, mid),
        env.DB.prepare(
          `INSERT INTO mission_starts (telegram_id, mission_id, status)
           VALUES (?, ?, 'started')`
        ).bind(id, mid),
      ]);
    } catch {
      const latestUsage = await env.DB.prepare(
        `SELECT COUNT(*) n FROM mission_daily_claims
         WHERE telegram_id = ? AND window_start >= datetime('now', '-24 hours')`
      ).bind(id).first();
      if (Number(latestUsage?.n || 0) >= limit) return fail("daily_mission_limit_reached", 429);
      return fail("mission_already_started_or_claimed", 409);
    }

    return response({
      ok: true,
      url: m.url,
      mission_id: mid,
      verification: m.verification,
    });
  }

  // ========== VISITES (désactivées côté reward) ==========
  if (path === "/api/visits" && method === "GET") {
    const limit = user.membership === "vip" ? VIP_LIMIT : FREE_LIMIT;
    const rows = await env.DB.prepare(
      `
      SELECT id, title, description, platform, country, tier, points, url, category
      FROM visit_missions
      WHERE active = 1
        AND (country = 'ALL' OR country = ?)
        AND (tier = 'free' OR ? = 'vip')
      ORDER BY id DESC
    `
    )
      .bind(user.country, user.membership)
      .all();

    return response({
      missions: rows.results || [],
      daily_limit: limit,
      membership: user.membership,
      reward_type: "partner_webhook_only",
    });
  }

  if (path === "/api/visits/start" && method === "POST") {
    const b = await jsonBody(request);
    const mid = asInt(b.visit_mission_id);
    if (!Number.isInteger(mid) || mid < 1) return fail("invalid_mission_id", 400);

    const m = await env.DB.prepare(
      `SELECT * FROM visit_missions WHERE id = ? AND active = 1`
    )
      .bind(mid)
      .first();

    if (!m) return fail("visit_not_found", 404);
    if (m.tier === "vip" && user.membership !== "vip") return fail("vip_required", 403);
    if (m.country !== "ALL" && m.country !== user.country)
      return fail("country_not_eligible", 403);

    const claimDay = new Date().toISOString().slice(0, 10);
    try {
      await env.DB.prepare(
        `INSERT INTO visit_claims (telegram_id, visit_mission_id, status, claim_day)
         VALUES (?, ?, 'started', ?)`
      )
        .bind(id, mid, claimDay)
        .run();
    } catch {
      return fail("visit_already_claimed_today", 409);
    }

    return response({
      ok: true,
      url: m.url,
      visit_mission_id: mid,
      verification: "partner_webhook_required",
      message:
        "La récompense sera créditée uniquement après confirmation du partenaire.",
    });
  }

  if (path === "/api/visits/complete" && method === "POST") {
    return fail("partner_confirmation_required", 409);
  }

  // ========== QUIZ (FREE + VIP) ==========
  if (path === "/api/quizzes" && method === "GET") {
    const isVip = user.membership === "vip";
    const rows = await env.DB.prepare(
      isVip
        ? `SELECT id, title, question, options_json, points, COALESCE(tier,'vip') as tier FROM vip_quizzes WHERE active = 1 ORDER BY id ASC`
        : `SELECT id, title, question, options_json, points, COALESCE(tier,'vip') as tier FROM vip_quizzes WHERE active = 1 AND tier = 'free' ORDER BY id ASC`
    ).all();
    const used = await env.DB.prepare(
      `SELECT COUNT(*) n FROM vip_quiz_claims WHERE telegram_id = ? AND claim_day = date('now')`
    ).bind(id).first();
    const limit = isVip ? VIP_LIMIT : FREE_LIMIT;
    return response({
      quizzes: rows.results || [],
      daily_limit: limit,
      used_today: Number(used?.n || 0),
      remaining: Math.max(0, limit - Number(used?.n || 0)),
      membership: user.membership
    });
  }

  if (path === "/api/quizzes/answer" && method === "POST") {
    const b = await jsonBody(request);
    const qid = asInt(b.quiz_id);
    if (!Number.isInteger(qid) || qid < 1 || typeof b.answer !== "string") {
      return fail("invalid_answer", 400);
    }

    const q = await env.DB.prepare(
      `SELECT * FROM vip_quizzes WHERE id = ? AND active = 1`
    ).bind(qid).first();

    if (!q) return fail("quiz_not_found", 404);

    const qTier = q.tier || "vip";
    if (qTier === "vip" && user.membership !== "vip") return fail("vip_required", 403);

    const limit = user.membership === "vip" ? VIP_LIMIT : FREE_LIMIT;
    const usage = await env.DB.prepare(
      `SELECT COUNT(*) n FROM vip_quiz_claims WHERE telegram_id = ? AND claim_day = date('now')`
    ).bind(id).first();
    if (Number(usage?.n || 0) >= limit) return fail("daily_mission_limit_reached", 429);

    const correct = String(b.answer) === String(q.correct_answer);
    const points = correct ? Number(q.points) : 0;
    const event = `quiz:${id}:${qid}:${new Date().toISOString().slice(0, 10)}`;

    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO vip_quiz_claims
           (telegram_id, quiz_id, selected_answer, status, points_awarded, claim_day)
           VALUES (?, ?, ?, 'completed', ?, date('now'))`
        ).bind(id, qid, b.answer, points),
        ...(points > 0
          ? [
              env.DB.prepare(
                `INSERT INTO points_ledger
                 (telegram_id, mission_id, event_id, points, description)
                 VALUES (?, NULL, ?, ?, ?)`
              ).bind(id, event, points, `Quiz : ${q.title}`),
            ]
          : []),
      ]);
    } catch {
      return fail("quiz_already_answered_today", 409);
    }

    if (points > 0) await recordReferralCommission(env, id, event, points);
    return response({ ok: true, correct, points_awarded: points });
  }

  // ========== PARRAINAGE ==========
  if (path === "/api/referral" && method === "GET") {
    let codeRow = await env.DB.prepare(
      `SELECT code FROM referral_codes WHERE telegram_id = ?`
    )
      .bind(id)
      .first();

    if (!codeRow) {
      const code = crypto
        .randomUUID()
        .replaceAll("-", "")
        .slice(0, 12)
        .toUpperCase();
      await env.DB.prepare(
        `INSERT OR IGNORE INTO referral_codes (telegram_id, code) VALUES (?, ?)`
      )
        .bind(id, code)
        .run();
      codeRow = await env.DB.prepare(
        `SELECT code FROM referral_codes WHERE telegram_id = ?`
      )
        .bind(id)
        .first();
    }

    const stats = await env.DB.prepare(
      `SELECT COUNT(*) total,
              SUM(CASE WHEN rewarded_at IS NOT NULL THEN 1 ELSE 0 END) rewarded
       FROM referrals WHERE referrer_telegram_id = ?`
    )
      .bind(id)
      .first();

    return response({
      code: codeRow.code,
      total_referrals: Number(stats?.total || 0),
      rewarded_referrals: Number(stats?.rewarded || 0),
    });
  }

  if (path === "/api/referral/apply" && method === "POST") {
    const b = await jsonBody(request);
    const code = String(b.code || "").trim().toUpperCase();

    if (!/^[A-Z0-9]{6,20}$/.test(code)) return fail("invalid_referral_code", 400);

    const owner = await env.DB.prepare(
      `SELECT telegram_id FROM referral_codes WHERE code = ?`
    )
      .bind(code)
      .first();

    if (!owner) return fail("referral_code_not_found", 404);
    if (String(owner.telegram_id) === id) return fail("cannot_refer_yourself", 409);

    const event = `referral-welcome:${id}`;

    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO referrals
           (referrer_telegram_id, referred_telegram_id, referral_code, rewarded_at)
           VALUES (?, ?, ?, CURRENT_TIMESTAMP)`
        ).bind(owner.telegram_id, id, code),
        env.DB.prepare(
          `INSERT INTO referral_euro_ledger
           (telegram_id, event_id, amount_cents, description)
           VALUES (?, ?, 5000, 'Bonus de bienvenue parrainage')`
        ).bind(id, event),
        env.DB.prepare(
          `INSERT INTO referral_euro_ledger
           (telegram_id, event_id, amount_cents, description)
           VALUES (?, ?, 5000, 'Bonus de bienvenue parrainage')`
        ).bind(owner.telegram_id, `${event}:referrer`),
      ]);
    } catch {
      return fail("referral_already_applied", 409);
    }

    return response({
      ok: true,
      message: "Code activé : le bonus a été crédité directement sur le solde en euros.",
    });
  }

  // ========== RETRAITS POINTS ==========
  if (path === "/api/withdrawals" && method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT id, points, payout_method, status, created_at
       FROM withdrawals WHERE telegram_id = ?
       ORDER BY id DESC LIMIT 100`
    )
      .bind(id)
      .all();

    return response({
      balance: await pointsBalance(env, id),
      withdrawals: rows.results || [],
    });
  }

  if (path === "/api/withdrawals" && method === "POST") {
    const b = await jsonBody(request);
    const points = asInt(b.points);

    if (
      !Number.isInteger(points) ||
      points < MIN_POINTS_WITHDRAWAL ||
      !String(b.payout_method || "").trim() ||
      !String(b.payout_details || "").trim()
    ) {
      return fail("invalid_withdrawal", 400);
    }

    if ((await pointsBalance(env, id)) < points) {
      return fail("insufficient_points", 409);
    }

    const pending = await env.DB.prepare(
      `SELECT id FROM withdrawals
       WHERE telegram_id = ? AND status IN ('pending', 'approved')`
    )
      .bind(id)
      .first();

    if (pending) return fail("withdrawal_already_pending", 409);

    try {
      await env.DB.prepare(
        `INSERT INTO withdrawals
         (telegram_id, points, payout_method, payout_details, status)
         VALUES (?, ?, ?, ?, 'pending')`
      )
        .bind(
          id,
          points,
          String(b.payout_method).slice(0, 80),
          String(b.payout_details).slice(0, 500)
        )
        .run();
    } catch {
      return fail("withdrawal_conflict", 409);
    }

    return response({ ok: true });
  }

  // ========== RETRAITS EUROS PARRAINAGE ==========
  if (path === "/api/referral-withdrawals" && method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT id, amount_cents, payout_method, status, created_at
       FROM referral_withdrawals WHERE telegram_id = ?
       ORDER BY id DESC LIMIT 100`
    )
      .bind(id)
      .all();

    return response({
      balance_cents: await referralBalanceCents(env, id),
      withdrawals: rows.results || [],
    });
  }

  if (path === "/api/referral-withdrawals" && method === "POST") {
    const b = await jsonBody(request);
    const cents = asInt(b.amount_cents);

    if (
      !Number.isInteger(cents) ||
      cents < 1 ||
      !String(b.payout_method || "").trim() ||
      !String(b.payout_details || "").trim()
    ) {
      return fail("invalid_referral_withdrawal", 400);
    }

    if ((await referralBalanceCents(env, id)) < cents) {
      return fail("insufficient_referral_euros", 409);
    }

    const pending = await env.DB.prepare(
      `SELECT id FROM referral_withdrawals
       WHERE telegram_id = ? AND status IN ('pending', 'approved')`
    )
      .bind(id)
      .first();

    if (pending) return fail("referral_withdrawal_already_pending", 409);

    try {
      await env.DB.prepare(
        `INSERT INTO referral_withdrawals
         (telegram_id, amount_cents, payout_method, payout_details, status)
         VALUES (?, ?, ?, ?, 'pending')`
      )
        .bind(
          id,
          cents,
          String(b.payout_method).slice(0, 80),
          String(b.payout_details).slice(0, 500)
        )
        .run();
    } catch {
      return fail("referral_withdrawal_conflict", 409);
    }

    return response({ ok: true });
  }

  // ========== ADMIN ==========
  if (path.startsWith("/api/admin/")) {
    let admin;
    try {
      admin = await requireAdmin(request, env);
    } catch (e) {
      return fail(e.message || "admin_forbidden", e.status || 403);
    }

    if (path === "/api/admin/overview" && method === "GET") {
      return response(await adminOverview(env));
    }

    if (path === "/api/admin/users" && method === "GET") {
      const rows = await env.DB.prepare(
        `
        SELECT u.telegram_id, u.username, u.first_name, u.country, u.language, u.membership, u.created_at,
          (SELECT COALESCE(SUM(points),0) FROM points_ledger p WHERE p.telegram_id = u.telegram_id)
          - (SELECT COALESCE(SUM(points),0) FROM withdrawals w WHERE w.telegram_id = u.telegram_id AND w.status IN ('pending','approved','paid')) AS points,
          (SELECT COALESCE(SUM(amount_cents),0) FROM referral_euro_ledger r WHERE r.telegram_id = u.telegram_id)
          - (SELECT COALESCE(SUM(amount_cents),0) FROM referral_withdrawals rw WHERE rw.telegram_id = u.telegram_id AND rw.status IN ('pending','approved','paid')) AS referral_cents
        FROM users u
        ORDER BY u.created_at DESC
        LIMIT 1000
      `
      ).all();
      return response(rows.results || []);
    }

    if (path === "/api/admin/missions" && method === "GET") {
      return response(
        (await env.DB.prepare(`SELECT * FROM missions ORDER BY id DESC`).all())
          .results || []
      );
    }

    if (path === "/api/admin/visit-missions" && method === "GET") {
      return response(
        (
          await env.DB.prepare(`SELECT * FROM visit_missions ORDER BY id DESC`).all()
        ).results || []
      );
    }

    if (path === "/api/admin/missions" && method === "POST") {
      const b = await jsonBody(request);
      if (
        typeof b.title !== "string" ||
        !b.title.trim() ||
        typeof b.description !== "string" ||
        !b.description.trim() ||
        !["FR", "BE", "ES", "DE", "ALL"].includes(b.country) ||
        !TIERS.has(b.tier) ||
        !Number.isInteger(b.points) ||
        b.points < 1 ||
        !validHttps(b.url) ||
        !Number.isInteger(b.budget_points) ||
        b.budget_points < b.points ||
        !String(b.partner || "").trim()
      ) {
        return fail("invalid_mission_fields", 400);
      }

      const r = await env.DB.prepare(
        `INSERT INTO missions
         (title, description, country, tier, points, partner, url, budget_points, verification, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'partner_webhook', ?)`
      )
        .bind(
          b.title.trim(),
          b.description.trim(),
          b.country,
          b.tier,
          b.points,
          b.partner.trim(),
          b.url,
          b.budget_points,
          b.active === false ? 0 : 1
        )
        .run();

      return response({ ok: true, id: r.meta.last_row_id });
    }

    if (path === "/api/admin/visit-missions" && method === "POST") {
      const b = await jsonBody(request);
      const country = b.country || "ALL";
      const tier = b.tier || "free";
      const category = b.category || "visit";

      if (
        typeof b.title !== "string" ||
        !b.title.trim() ||
        typeof b.description !== "string" ||
        !b.description.trim() ||
        !["YouTube", "TikTok", "Instagram", "Snapchat", "Telegram", "Partenaire"].includes(
          b.platform
        ) ||
        !["FR", "BE", "ES", "DE", "ALL"].includes(country) ||
        !TIERS.has(tier) ||
        !validHttps(b.url) ||
        !["visit", "discovery"].includes(category) ||
        !Number.isInteger(b.points) ||
        b.points < 1
      ) {
        return fail("invalid_visit_mission_fields", 400);
      }

      const r = await env.DB.prepare(
        `INSERT INTO visit_missions
         (title, description, platform, country, tier, points, url, category, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          b.title.trim(),
          b.description.trim(),
          b.platform,
          country,
          tier,
          b.points,
          b.url,
          category,
          b.active === false ? 0 : 1
        )
        .run();

      return response({ ok: true, id: r.meta.last_row_id });
    }

    // Toggle active
    const activeMatch = path.match(
      /^\/api\/admin\/(missions|visit-missions)\/(\d+)\/active$/
    );
    if (activeMatch && method === "POST") {
      const b = await jsonBody(request);
      if (typeof b.active !== "boolean") return fail("invalid_active", 400);

      const table = activeMatch[1] === "missions" ? "missions" : "visit_missions";
      const r = await env.DB.prepare(
        `UPDATE ${table} SET active = ? WHERE id = ?`
      )
        .bind(b.active ? 1 : 0, Number(activeMatch[2]))
        .run();

      return response({ ok: true, changed: r.meta.changes || 0 });
    }

    if (path === "/api/admin/withdrawals" && method === "GET") {
      return response(
        (
          await env.DB.prepare(
            `SELECT * FROM withdrawals ORDER BY id DESC LIMIT 500`
          ).all()
        ).results || []
      );
    }

    if (path === "/api/admin/referral-withdrawals" && method === "GET") {
      return response(
        (
          await env.DB.prepare(
            `SELECT * FROM referral_withdrawals ORDER BY id DESC LIMIT 500`
          ).all()
        ).results || []
      );
    }

    // Change status of withdrawals
    const statusMatch = path.match(
      /^\/api\/admin\/(withdrawals|referral-withdrawals)\/(\d+)\/status$/
    );
    if (statusMatch && method === "POST") {
      const b = await jsonBody(request);
      if (!STATUSES.has(b.status)) return fail("invalid_status", 400);

      const table = statusMatch[1];
      const idNum = Number(statusMatch[2]);

      const row = await env.DB.prepare(
        `SELECT status FROM ${table} WHERE id = ?`
      )
        .bind(idNum)
        .first();

      if (!row) return fail("not_found", 404);

      const allowed = {
        pending: ["approved", "rejected"],
        approved: ["paid", "rejected"],
        rejected: [],
        paid: [],
      };

      if (!allowed[row.status]?.includes(b.status)) {
        return fail("invalid_status_transition", 409);
      }

      const r = await env.DB.prepare(
        `UPDATE ${table} SET status = ? WHERE id = ? AND status = ?`
      )
        .bind(b.status, idNum, row.status)
        .run();

      return response({
        ok: true,
        changed: r.meta.changes || 0,
        note: "Aucun paiement automatique n'est déclenché.",
      });
    }

    // Passer un utilisateur en VIP
    if (path === "/api/admin/users/set-vip" && method === "POST") {
      const b = await jsonBody(request);
      const targetId = String(b.telegram_id || "");
      if (!/^\d+$/.test(targetId)) return fail("invalid_telegram_id", 400);

      const r = await env.DB.prepare(
        `UPDATE users SET membership = 'vip', updated_at = CURRENT_TIMESTAMP
         WHERE telegram_id = ?`
      )
        .bind(targetId)
        .run();

      return response({ ok: true, changed: r.meta.changes || 0 });
    }

    return fail("admin_route_not_found", 404);
  }

  return fail("not_found", 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      return fail(e.message || "internal_error", e.status || 500);
    }
  },
};
