const EUROS_PER_POINT = 2;
const FREE_DAILY_LIMIT = 15;
const VIP_DAILY_LIMIT = 41;
const MIN_WITHDRAWAL_POINTS = 800;

const COUNTRIES = new Set(["FR", "BE", "ES", "DE"]);
const LANGUAGES = new Set(["fr", "en", "es", "de"]);
const PLATFORMS = new Set([
  "YouTube",
  "TikTok",
  "Instagram",
  "Snapchat",
  "Telegram",
  "Partenaire"
]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function cors(response) {
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", "*");
  headers.set("access-control-allow-methods", "GET,POST,OPTIONS");
  headers.set(
    "access-control-allow-headers",
    "content-type,authorization,x-admin-secret,x-partner-signature"
  );
  return new Response(response.body, {
    status: response.status,
    headers
  });
}

function hex(bytes) {
  return [...new Uint8Array(bytes)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message)
  );
  return hex(signature);
}

function safeEqual(a, b) {
  if (
    typeof a !== "string" ||
    typeof b !== "string" ||
    a.length !== b.length
  ) return false;

  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function telegramUser(request, env) {
  const authorization = request.headers.get("authorization") || "";
  const initData = authorization.startsWith("tma ")
    ? authorization.slice(4)
    : "";

  if (!initData || !env.TELEGRAM_BOT_TOKEN) {
    throw new Error("telegram_auth_required");
  }

  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  if (!receivedHash) throw new Error("telegram_auth_invalid");

  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const secret = await crypto.subtle.sign(
    "HMAC",
    secretKey,
    new TextEncoder().encode(env.TELEGRAM_BOT_TOKEN)
  );

  const validationKey = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const calculatedHash = hex(
    await crypto.subtle.sign(
      "HMAC",
      validationKey,
      new TextEncoder().encode(dataCheckString)
    )
  );

  if (!safeEqual(calculatedHash, receivedHash)) {
    throw new Error("telegram_auth_invalid");
  }

  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) {
    throw new Error("telegram_auth_expired");
  }

  let user;
  try {
    user = JSON.parse(params.get("user") || "{}");
  } catch {
    throw new Error("telegram_user_invalid");
  }

  if (!user.id) throw new Error("telegram_user_invalid");
  return user;
}

async function requireUser(request, env) {
  const telegram = await telegramUser(request, env);
  const telegramId = String(telegram.id);

  await env.DB.prepare(`
    INSERT INTO users (telegram_id, username, first_name)
    VALUES (?, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username=excluded.username,
      first_name=excluded.first_name,
      updated_at=CURRENT_TIMESTAMP
  `).bind(
    telegramId,
    telegram.username || null,
    telegram.first_name || null
  ).run();

  return telegramId;
}

async function balance(env, telegramId) {
  const row = await env.DB.prepare(`
    SELECT
      COALESCE(
        (SELECT SUM(points)
         FROM points_ledger
         WHERE telegram_id=?), 0
      )
      -
      COALESCE(
        (SELECT SUM(points)
         FROM withdrawals
         WHERE telegram_id=?
           AND status IN ('pending','approved','paid')), 0
      ) AS points
  `).bind(telegramId, telegramId).first();

  return Number(row?.points || 0);
}

function isAdmin(request, env) {
  return Boolean(
    env.ADMIN_SECRET &&
    safeEqual(
      request.headers.get("x-admin-secret") || "",
      env.ADMIN_SECRET
    )
  );
}

function validHttpsUrl(value) {
  try {
    return new URL(String(value || "")).protocol === "https:";
  } catch {
    return false;
  }
}

async function dailyUsage(env, telegramId, tier = null) {
  let missionRows;
  let visitRows;

  if (tier) {
    missionRows = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM mission_daily_claims c
      JOIN missions m ON m.id=c.mission_id
      WHERE c.telegram_id=?
        AND c.window_start >= datetime('now','-24 hours')
        AND m.tier=?
    `).bind(telegramId, tier).first();

    visitRows = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM visit_claims c
      JOIN visit_missions m ON m.id=c.visit_mission_id
      WHERE c.telegram_id=?
        AND c.started_at >= datetime('now','-24 hours')
        AND m.category='visit'
        AND m.tier=?
    `).bind(telegramId, tier).first();
  } else {
    missionRows = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM mission_daily_claims
      WHERE telegram_id=?
        AND window_start >= datetime('now','-24 hours')
    `).bind(telegramId).first();

    visitRows = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM visit_claims c
      JOIN visit_missions m ON m.id=c.visit_mission_id
      WHERE c.telegram_id=?
        AND c.started_at >= datetime('now','-24 hours')
        AND m.category='visit'
    `).bind(telegramId).first();
  }

    let quizRows = await env.DB.prepare(`
    SELECT COUNT(*) AS n
    FROM vip_quiz_claims
    WHERE telegram_id=?
      AND completed_at >= datetime('now','-24 hours')
      AND status='completed'
  `).bind(telegramId).first();

  return Number(missionRows?.n || 0) +
    Number(visitRows?.n || 0) +
    Number(quizRows?.n || 0);
}

async function getUser(env, telegramId) {
  return env.DB.prepare(`
    SELECT telegram_id, username, first_name,
           language, country, membership, created_at
    FROM users
    WHERE telegram_id=?
  `).bind(telegramId).first();
}

// =========================================================
// PARRAINAGE
// =========================================================

async function getOrCreateReferralCode(env, telegramId) {
  const existing = await env.DB.prepare(`
    SELECT code FROM referral_codes WHERE telegram_id=?
  `).bind(telegramId).first();

  if (existing?.code) return String(existing.code);

  const code = crypto.randomUUID()
    .replaceAll("-", "")
    .slice(0, 12)
    .toUpperCase();

  await env.DB.prepare(`
    INSERT OR IGNORE INTO referral_codes (telegram_id, code)
    VALUES (?, ?)
  `).bind(telegramId, code).run();

  const saved = await env.DB.prepare(`
    SELECT code FROM referral_codes WHERE telegram_id=?
  `).bind(telegramId).first();

  return String(saved.code);
}

async function referralEuroBalance(env, telegramId) {
  const credits = await env.DB.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM referral_euro_ledger WHERE telegram_id=?
  `).bind(telegramId).first();
  const withdrawals = await env.DB.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM referral_withdrawals
    WHERE telegram_id=? AND status IN ('pending','approved','paid')
  `).bind(telegramId).first();
  return Math.max(0, Number(credits?.total || 0) - Number(withdrawals?.total || 0));
}

async function creditReferralCommission(env, referredTelegramId, eventId, earnedPoints) {
  const referral = await env.DB.prepare(`
    SELECT referrer_telegram_id FROM referrals
    WHERE referred_telegram_id=? LIMIT 1
  `).bind(referredTelegramId).first();
  if (!referral) return 0;
  const cents = Math.round(Number(earnedPoints) * EUROS_PER_POINT * 10);
  if (cents <= 0) return 0;
  await env.DB.prepare(`
    INSERT OR IGNORE INTO referral_euro_ledger
      (telegram_id, event_id, amount_cents, description)
    VALUES (?, ?, ?, ?)
  `).bind(referral.referrer_telegram_id, `commission-${eventId}`, cents,
    "Commission de parrainage (10 %)").run();
  return cents;
}

// =========================================================
// ROUTES API
// =========================================================

async function handle(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/health" && method === "GET") {
    return json({
      ok: true,
      app: "CashRadar Europe",
      version: "1.3.0"
    });
  }

  if (path === "/api/partner/complete" && method === "POST") {
    const raw = await request.text();
    const signature =
      request.headers.get("x-partner-signature") || "";

    if (
      !env.PARTNER_WEBHOOK_SECRET ||
      !safeEqual(
        await hmacHex(env.PARTNER_WEBHOOK_SECRET, raw),
        signature
      )
    ) {
      return json({ error: "invalid_partner_signature" }, 401);
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    if (
      !body.event_id ||
      !body.telegram_user_id ||
      !Number.isInteger(Number(body.mission_id)) ||
      !COUNTRIES.has(body.country)
    ) {
      return json({ error: "invalid_event" }, 400);
    }

    const mission = await env.DB.prepare(`
      SELECT *
      FROM missions
      WHERE id=? AND active=1
    `).bind(Number(body.mission_id)).first();

    if (
      !mission ||
      (mission.country !== "ALL" &&
       mission.country !== body.country)
    ) {
      return json({ error: "mission_not_eligible" }, 404);
    }

    const telegramId = String(body.telegram_user_id);

    const start = await env.DB.prepare(`
      SELECT *
      FROM mission_starts
      WHERE telegram_id=?
        AND mission_id=?
        AND status='started'
    `).bind(telegramId, mission.id).first();

    if (!start) return json({ error: "mission_not_started" }, 409);

    if (
      Number(mission.awarded_points) + Number(mission.points) >
      Number(mission.budget_points)
    ) {
      return json({ error: "mission_budget_exhausted" }, 409);
    }

    try {
      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO partner_events(event_id) VALUES(?)
        `).bind(String(body.event_id)),

        env.DB.prepare(`
          INSERT INTO points_ledger
            (telegram_id, mission_id, event_id, points, description)
          VALUES (?, ?, ?, ?, ?)
        `).bind(
          telegramId,
          mission.id,
          String(body.event_id),
          mission.points,
          `Mission : ${mission.title}`
        ),

        env.DB.prepare(`
          UPDATE mission_starts
          SET status='completed', completed_at=CURRENT_TIMESTAMP
          WHERE telegram_id=? AND mission_id=? AND status='started'
        `).bind(telegramId, mission.id),

        env.DB.prepare(`
          UPDATE missions
          SET awarded_points=awarded_points+?
          WHERE id=?
        `).bind(mission.points, mission.id)
      ]);
    } catch {
      return json({ error: "duplicate_or_database_error" }, 409);
    }

    await creditReferralCommission(env, telegramId, String(body.event_id), Number(mission.points));

    return json({
      ok: true,
      credited_points: Number(mission.points)
    });
  }

  if (path.startsWith("/api/admin/")) {
    let adminTelegramId;

    try {
      adminTelegramId = await requireUser(request, env);
    } catch {
      return json({ error: "admin_unauthorized" }, 401);
    }

    if (
      !env.ADMIN_TELEGRAM_ID ||
      String(adminTelegramId) !== String(env.ADMIN_TELEGRAM_ID)
    ) {
      return json({ error: "admin_forbidden" }, 403);
    }

    if (path === "/api/admin/missions" && method === "GET") {
      const rows = await env.DB.prepare(`
        SELECT * FROM missions ORDER BY id DESC
      `).all();
      return json(rows.results || []);
    }

    if (path === "/api/admin/missions" && method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }

      const valid =
        typeof body.title === "string" &&
        body.title.trim() &&
        typeof body.description === "string" &&
        body.description.trim() &&
        ["FR", "BE", "ES", "DE", "ALL"].includes(body.country) &&
        ["free", "vip"].includes(body.tier) &&
        Number.isInteger(body.points) &&
        body.points > 0 &&
        typeof body.partner === "string" &&
        body.partner.trim() &&
        validHttpsUrl(body.url) &&
        Number.isInteger(body.budget_points) &&
        body.budget_points >= body.points;

      if (!valid) return json({ error: "invalid_mission_fields" }, 400);

      const result = await env.DB.prepare(`
        INSERT INTO missions
          (title, description, country, tier, points, partner,
           url, budget_points, verification, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'partner_webhook', ?)
      `).bind(
        body.title.trim(),
        body.description.trim(),
        body.country,
        body.tier,
        body.points,
        body.partner.trim(),
        body.url,
        body.budget_points,
        body.active === true ? 1 : 0
      ).run();

      return json({ ok: true, id: result.meta.last_row_id });
    }

    if (path === "/api/admin/visit-missions" && method === "GET") {
      const rows = await env.DB.prepare(`
        SELECT * FROM visit_missions ORDER BY id DESC
      `).all();
      return json(rows.results || []);
    }

    if (path === "/api/admin/visit-missions" && method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }

      const country = body.country || "ALL";
      const tier = body.tier || "free";
      const category = body.category || "visit";

      const valid =
        typeof body.title === "string" &&
        body.title.trim() &&
        typeof body.description === "string" &&
        body.description.trim() &&
        PLATFORMS.has(body.platform) &&
        ["FR", "BE", "ES", "DE", "ALL"].includes(country) &&
        ["free", "vip"].includes(tier) &&
        validHttpsUrl(body.url) &&
        ["visit", "discovery"].includes(category);

      if (!valid) return json({ error: "invalid_visit_mission_fields" }, 400);

      const points = Number(body.points || 1);
      if (!Number.isInteger(points) || points < 1) {
        return json({ error: "invalid_points" }, 400);
      }

      const result = await env.DB.prepare(`
        INSERT INTO visit_missions
          (title, description, platform, country, tier,
           points, url, category, active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        body.title.trim(),
        body.description.trim(),
        body.platform,
        country,
        tier,
        points,
        body.url,
        category,
        body.active === false ? 0 : 1
      ).run();

      return json({
        ok: true,
        id: result.meta.last_row_id,
        points
      });
    }

    const visitActive = path.match(
      /^\/api\/admin\/visit-missions\/(\d+)\/active$/
    );

    if (visitActive && method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }

      if (![0, 1, false, true].includes(body.active)) {
        return json({ error: "invalid_active" }, 400);
      }

      const result = await env.DB.prepare(`
        UPDATE visit_missions SET active=? WHERE id=?
      `).bind(body.active ? 1 : 0, Number(visitActive[1])).run();

      return json({
        ok: true,
        changed: result.meta.changes || 0
      });
    }

    if (path === "/api/admin/withdrawals" && method === "GET") {
      const rows = await env.DB.prepare(`
        SELECT * FROM withdrawals ORDER BY id DESC LIMIT 200
      `).all();
      return json(rows.results || []);
    }

    const withdrawalStatus = path.match(
      /^\/api\/admin\/withdrawals\/(\d+)\/status$/
    );

    if (withdrawalStatus && method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }

      if (!["approved", "rejected", "paid"].includes(body.status)) {
        return json({ error: "invalid_status" }, 400);
      }

      const result = await env.DB.prepare(`
        UPDATE withdrawals SET status=? WHERE id=?
      `).bind(body.status, Number(withdrawalStatus[1])).run();

      return json({
        ok: true,
        changed: result.meta.changes || 0,
        note: "Le changement de statut ne déclenche aucun paiement."
      });
    }
    // =======================================================
    // GESTION ADMINISTRATEUR DES RETRAITS DE PARRAINAGE
    // =======================================================

    if (path === "/api/admin/referral-withdrawals" && method === "GET") {
      const rows = await env.DB.prepare(`
        SELECT
          id,
          telegram_id,
          amount_cents,
          payout_method,
          payout_details,
          status,
          created_at
        FROM referral_withdrawals
        ORDER BY id DESC
        LIMIT 200
      `).all();

      return json(rows.results || []);
    }

    const referralWithdrawalStatus = path.match(
      /^\/api\/admin\/referral-withdrawals\/(\d+)\/status$/
    );

    if (referralWithdrawalStatus && method === "POST") {
      let body;

      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }

      if (!["approved", "rejected", "paid"].includes(body.status)) {
        return json({ error: "invalid_status" }, 400);
      }

      const result = await env.DB.prepare(`
        UPDATE referral_withdrawals
        SET status=?
        WHERE id=?
      `).bind(
        body.status,
        Number(referralWithdrawalStatus[1])
      ).run();

      return json({
        ok: true,
        changed: result.meta.changes || 0,
        note: "Statut modifié. Aucun paiement automatique n'est effectué."
      });
    }
    return json({ error: "admin_route_not_found" }, 404);
  }

  let userId;
  try {
    userId = await requireUser(request, env);
  } catch (error) {
    return json({
      error: error.message || "authentication_failed"
    }, 401);
  }

  // =======================================================
  // ROUTES PARRAINAGE
  // =======================================================

  if (path === "/api/referral" && method === "GET") {
    const code = await getOrCreateReferralCode(env, userId);

    const counts = await env.DB.prepare(`
      SELECT
        COUNT(*) AS total_referrals,
        SUM(CASE WHEN rewarded_at IS NOT NULL THEN 1 ELSE 0 END)
          AS rewarded_referrals
      FROM referrals
      WHERE referrer_telegram_id=?
    `).bind(userId).first();

    return json({
      code,
      total_referrals: Number(counts?.total_referrals || 0),
      rewarded_referrals: Number(counts?.rewarded_referrals || 0),
      reward_each_euros: 50,
      referral_euros: (await referralEuroBalance(env, userId) / 100).toFixed(2)
    });
  }

  if (path === "/api/referral/apply" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const code = String(body.code || "").trim().toUpperCase();

    if (!/^[A-Z0-9]{6,20}$/.test(code)) {
      return json({ error: "invalid_referral_code" }, 400);
    }

    const owner = await env.DB.prepare(`
      SELECT telegram_id
      FROM referral_codes
      WHERE code=?
    `).bind(code).first();

    if (!owner) return json({ error: "referral_code_not_found" }, 404);

    if (String(owner.telegram_id) === userId) {
      return json({ error: "cannot_refer_yourself" }, 400);
    }

    const existing = await env.DB.prepare(`
      SELECT id FROM referrals WHERE referred_telegram_id=?
    `).bind(userId).first();

    if (existing) {
      return json({ error: "referral_already_applied" }, 409);
    }

    let referralId;
    try {
      const inserted = await env.DB.prepare(`
        INSERT INTO referrals
          (referrer_telegram_id, referred_telegram_id, referral_code)
        VALUES (?, ?, ?)
      `).bind(String(owner.telegram_id), userId, code).run();
      referralId = inserted.meta.last_row_id;
    } catch {
      return json({ error: "referral_already_applied" }, 409);
    }

    await env.DB.batch([
      env.DB.prepare(`
        INSERT OR IGNORE INTO referral_euro_ledger
          (telegram_id, event_id, amount_cents, description)
        VALUES (?, ?, 5000, ?)
      `).bind(String(owner.telegram_id), `referral-${referralId}-referrer-welcome`, "Bonus de bienvenue parrainage"),
      env.DB.prepare(`
        INSERT OR IGNORE INTO referral_euro_ledger
          (telegram_id, event_id, amount_cents, description)
        VALUES (?, ?, 5000, ?)
      `).bind(userId, `referral-${referralId}-referred-welcome`, "Bonus de bienvenue filleul"),
      env.DB.prepare(`
        UPDATE referrals SET rewarded_at=CURRENT_TIMESTAMP WHERE id=?
      `).bind(referralId)
    ]);

    return json({
      ok: true,
      referrer_bonus_euros: "50.00",
      referred_bonus_euros: "50.00",
      message: "Code activé. 50 € ont été crédités à chacun."
    });
  }

  if (path === "/api/me" && method === "GET") {
    const user = await getUser(env, userId);
    const points = await balance(env, userId);
    const pointsEuros = points * EUROS_PER_POINT;
    const referralEuros = await referralEuroBalance(env, userId);
    return json({
      user,
      points,
      points_euros: pointsEuros.toFixed(2),
      referral_euros: (referralEuros / 100).toFixed(2),
      euros: (pointsEuros + referralEuros / 100).toFixed(2),
      euros_per_point: EUROS_PER_POINT
    });
  }

  if (path === "/api/vip/progress" && method === "GET") {
    const user = await getUser(env, userId);

    if (user.membership !== "vip") {
      return json({ error: "vip_required" }, 403);
    }

    const youtubeTotal = await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM visit_missions
      WHERE active=1
        AND category='visit'
        AND tier='vip'
        AND platform='YouTube'
        AND (country=? OR country='ALL')
    `).bind(user.country).first();

    const youtubeCompleted = await env.DB.prepare(`
      SELECT COUNT(DISTINCT c.visit_mission_id) AS completed
      FROM visit_claims c
      JOIN visit_missions m ON m.id=c.visit_mission_id
      WHERE c.telegram_id=?
        AND c.status='completed'
        AND m.active=1
        AND m.category='visit'
        AND m.tier='vip'
        AND m.platform='YouTube'
        AND (m.country=? OR m.country='ALL')
    `).bind(userId, user.country).first();

    const quizTotal = await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM vip_quizzes
      WHERE active=1
    `).first();

    const quizCompleted = await env.DB.prepare(`
      SELECT COUNT(DISTINCT c.quiz_id) AS completed
      FROM vip_quiz_claims c
      JOIN vip_quizzes q ON q.id=c.quiz_id
      WHERE c.telegram_id=?
        AND c.status='completed'
        AND q.active=1
    `).bind(userId).first();

    return json({
      youtube: {
        completed: Number(youtubeCompleted?.completed || 0),
        total: Number(youtubeTotal?.total || 0)
      },
      quizzes: {
        completed: Number(quizCompleted?.completed || 0),
        total: Number(quizTotal?.total || 0)
      }
    });
  }

  if (path === "/api/profile" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    if (!COUNTRIES.has(body.country) || !LANGUAGES.has(body.language)) {
      return json({ error: "invalid_profile" }, 400);
    }

    await env.DB.prepare(`
      UPDATE users
      SET country=?, language=?, updated_at=CURRENT_TIMESTAMP
      WHERE telegram_id=?
    `).bind(body.country, body.language, userId).run();

    return json({ ok: true });
  }

  if (path === "/api/missions" && method === "GET") {
    const user = await getUser(env, userId);
    const cap = user.membership === "vip"
      ? VIP_DAILY_LIMIT
      : FREE_DAILY_LIMIT;

    const usage = await env.DB.prepare(`
      SELECT COUNT(*) AS used
      FROM mission_daily_claims
      WHERE telegram_id=?
        AND window_start >= datetime('now','-24 hours')
    `).bind(userId).first();

    const rows = await env.DB.prepare(`
      SELECT id, title, description, country, tier,
             points, partner, url
      FROM missions
      WHERE active=1
        AND (country=? OR country='ALL')
        AND (tier='free' OR ?='vip')
      ORDER BY id DESC
    `).bind(user.country, user.membership).all();

    const used = Number(usage?.used || 0);
    return json({
      missions: rows.results || [],
      daily_limit: cap,
      used_today: used,
      remaining: Math.max(0, cap - used),
      membership: user.membership
    });
  }

  if (path === "/api/missions/start" && method === "POST") {
        let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const missionId = Number(body.mission_id);
    if (!Number.isInteger(missionId) || missionId < 1) {
      return json({ error: "invalid_mission_id" }, 400);
    }

    const mission = await env.DB.prepare(`
      SELECT * FROM missions WHERE id=? AND active=1
    `).bind(missionId).first();

    if (!mission) return json({ error: "mission_not_found" }, 404);

    const user = await getUser(env, userId);
    if (
      mission.country !== "ALL" &&
      mission.country !== user.country
    ) return json({ error: "country_not_eligible" }, 403);

    if (mission.tier === "vip" && user.membership !== "vip") {
      return json({ error: "vip_required" }, 403);
    }

    const cap = user.membership === "vip"
      ? VIP_DAILY_LIMIT
      : FREE_DAILY_LIMIT;
    const used = await dailyUsage(env, userId);

    if (used >= cap) {
      return json({ error: "daily_mission_limit_reached" }, 429);
    }

    try {
      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO mission_starts (telegram_id, mission_id)
          VALUES (?, ?)
        `).bind(userId, mission.id),
        env.DB.prepare(`
          INSERT INTO mission_daily_claims (telegram_id, mission_id)
          VALUES (?, ?)
        `).bind(userId, mission.id)
      ]);
    } catch {
      return json({ error: "mission_already_started_or_claimed" }, 409);
    }

    return json({
      ok: true,
      partner_url: mission.url,
      remaining: Math.max(0, cap - used - 1),
      note: "Mission démarrée. Les points sont crédités après confirmation authentifiée du partenaire."
    });
  }

  if (path === "/api/quizzes" && method === "GET") {
    const user = await getUser(env, userId);
    if (user.membership !== "vip") {
      return json({ error: "vip_required" }, 403);
    }

    const used = await dailyUsage(env, userId, "vip");

    const result = await env.DB.prepare(`
      SELECT q.id, q.title, q.question, q.options_json, q.points
      FROM vip_quizzes q
      WHERE q.active=1
        AND NOT EXISTS (
          SELECT 1
          FROM vip_quiz_claims c
          WHERE c.telegram_id=?
            AND c.quiz_id=q.id
            AND c.claim_day=date('now')
        )
      ORDER BY q.id ASC
    `).bind(userId).all();

    const quizzes = (result.results || []).map(q => {
      let options = [];
      try {
        options = JSON.parse(q.options_json);
      } catch {
        options = [];
      }
      return {
        id: q.id,
        title: q.title,
        question: q.question,
        options,
        points: Number(q.points || 1)
      };
    });

    return json({
      quizzes,
      daily_limit: VIP_DAILY_LIMIT,
      used_today: used,
      remaining: Math.max(0, VIP_DAILY_LIMIT - used)
    });
  }

  if (path === "/api/quizzes/answer" && method === "POST") {
    const user = await getUser(env, userId);
    if (user.membership !== "vip") {
      return json({ error: "vip_required" }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const quizId = Number(body.quiz_id);
    const answer = String(body.answer || "").trim();

    if (!Number.isInteger(quizId) || quizId < 1 || !answer) {
      return json({ error: "invalid_answer" }, 400);
    }

    const used = await dailyUsage(env, userId, "vip");
    if (used >= VIP_DAILY_LIMIT) {
      return json({ error: "daily_mission_limit_reached" }, 429);
    }

    const quiz = await env.DB.prepare(`
      SELECT id, title, correct_answer, points
      FROM vip_quizzes
      WHERE id=? AND active=1
    `).bind(quizId).first();

    if (!quiz) return json({ error: "quiz_not_found" }, 404);

    const alreadyClaimed = await env.DB.prepare(`
      SELECT id
      FROM vip_quiz_claims
      WHERE telegram_id=?
        AND quiz_id=?
        AND claim_day=date('now')
    `).bind(userId, quizId).first();

    if (alreadyClaimed) {
      return json({ error: "quiz_already_completed" }, 409);
    }

    if (answer !== String(quiz.correct_answer)) {
      return json({
        ok: true,
        correct: false,
        message: "Mauvaise réponse. Réessaie."
      });
    }

    const eventId =
      `vip-quiz-${userId}-${quizId}-${new Date().toISOString().slice(0, 10)}`;

    try {
      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO vip_quiz_claims
            (telegram_id, quiz_id, selected_answer, status,
             points_awarded, completed_at)
          VALUES (?, ?, ?, 'completed', ?, CURRENT_TIMESTAMP)
        `).bind(
          userId,
          quizId,
          answer,
          Number(quiz.points || 1)
        ),

        env.DB.prepare(`
          INSERT INTO points_ledger
            (telegram_id, mission_id, event_id, points, description)
          VALUES (?, NULL, ?, ?, ?)
        `).bind(
          userId,
          eventId,
          Number(quiz.points || 1),
          `Quiz VIP : ${quiz.title}`
        )
      ]);
    } catch {
      return json({
        error: "quiz_already_completed_or_database_error"
      }, 409);
    }

    await creditReferralCommission(env, userId, eventId, Number(quiz.points || 1));

    return json({
      ok: true,
      correct: true,
      credited_points: Number(quiz.points || 1),
      remaining: Math.max(0, VIP_DAILY_LIMIT - used - 1)
    });
  }

  if (path === "/api/visits" && method === "GET") {
    const user = await getUser(env, userId);
    const category = url.searchParams.get("category") || "visit";
    const requestedTier = url.searchParams.get("tier") || "free";

    if (
      !["visit", "discovery"].includes(category) ||
      !["free", "vip"].includes(requestedTier)
    ) {
      return json({ error: "invalid_category" }, 400);
    }

    const cap = requestedTier === "vip"
      ? VIP_DAILY_LIMIT
      : FREE_DAILY_LIMIT;

    const used = category === "visit"
      ? await dailyUsage(env, userId, requestedTier)
      : 0;    let missions = [];

    if (category === "discovery") {
      const result = await env.DB.prepare(`
        SELECT
          m.id, m.title, m.description, m.platform,
          m.country, m.tier, m.points, m.url, m.category
        FROM visit_missions m
        WHERE m.active=1
          AND m.category='discovery'
          AND (m.country=? OR m.country='ALL')
          AND (m.tier='free' OR ?='vip')
          AND NOT EXISTS (
            SELECT 1
            FROM discovery_claims d
            WHERE d.telegram_id=?
              AND d.visit_mission_id=m.id
          )
        ORDER BY m.id ASC
        LIMIT 5
      `).bind(user.country, user.membership, userId).all();

      missions = result.results || [];
    } else if (
      requestedTier === "vip" &&
      user.membership !== "vip"
    ) {
      missions = [];
    } else {
      const result = await env.DB.prepare(`
        SELECT
          id, title, description, platform,
          country, tier, points, url, category
        FROM visit_missions
        WHERE active=1
          AND category='visit'
          AND tier=?
          AND (country=? OR country='ALL')
        ORDER BY id ASC
      `).bind(requestedTier, user.country).all();

      const catalogue = result.results || [];
      const day = Math.floor(Date.now() / 86400000);
      const offset = catalogue.length ? day % catalogue.length : 0;
      const rotated = catalogue.length
        ? catalogue.slice(offset).concat(catalogue.slice(0, offset))
        : [];
      const todaySet = rotated.slice(0, cap);

      const claimResult = await env.DB.prepare(`
        SELECT visit_mission_id, status
        FROM visit_claims
        WHERE telegram_id=?
          AND started_at >= datetime('now','-24 hours')
      `).bind(userId).all();

      const claims = claimResult.results || [];

      const completedIds = new Set(
        claims.filter(row => row.status === "completed")
          .map(row => Number(row.visit_mission_id))
      );

      const startedIds = new Set(
        claims.filter(row => row.status === "started")
          .map(row => Number(row.visit_mission_id))
      );

      missions = todaySet
        .filter(mission => !completedIds.has(Number(mission.id)))
        .filter((mission, index) =>
          startedIds.has(Number(mission.id)) ||
          index < Math.max(0, cap - used) + startedIds.size
        )
        .map(mission => ({
          ...mission,
          status: startedIds.has(Number(mission.id))
            ? "started"
            : "todo"
        }));
    }

    const now = new Date();
    const nextRefresh = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1
    ));

    return json({
      missions,
      daily_limit: cap,
      used_today: used,
      remaining: Math.max(0, cap - used),
      membership: user.membership,
      category,
      next_refresh_at: Math.floor(nextRefresh.getTime() / 1000)
    });
  }

  if (path === "/api/visits/start" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const missionId = Number(
      body.visit_mission_id ?? body.mission_id
    );

    if (!Number.isInteger(missionId) || missionId < 1) {
      return json({ error: "invalid_mission_id" }, 400);
    }

    const mission = await env.DB.prepare(`
      SELECT *
      FROM visit_missions
      WHERE id=? AND active=1
    `).bind(missionId).first();

    if (!mission) return json({ error: "visit_not_found" }, 404);

    const user = await getUser(env, userId);

    if (
      mission.country !== "ALL" &&
      mission.country !== user.country
    ) {
      return json({ error: "country_not_eligible" }, 403);
    }

    if (mission.tier === "vip" && user.membership !== "vip") {
      return json({ error: "vip_required" }, 403);
    }

    if (!validHttpsUrl(mission.url)) {
      return json({ error: "invalid_mission_url" }, 400);
    }

    if (mission.category === "discovery") {
      const alreadyClaimed = await env.DB.prepare(`
        SELECT id
        FROM discovery_claims
        WHERE telegram_id=? AND visit_mission_id=?
      `).bind(userId, missionId).first();

      if (alreadyClaimed) {
        return json({ error: "discovery_already_completed" }, 409);
      }
    }

    const used = mission.category === "visit"
      ? await dailyUsage(env, userId, mission.tier)
      : 0;

    const cap = mission.tier === "vip"
      ? VIP_DAILY_LIMIT
      : FREE_DAILY_LIMIT;

    if (mission.category === "visit" && used >= cap) {
      return json({ error: "daily_mission_limit_reached" }, 429);
    }

    try {
      await env.DB.prepare(`
        INSERT INTO visit_claims
          (telegram_id, visit_mission_id, status)
        VALUES (?, ?, 'started')
      `).bind(userId, missionId).run();
    } catch {
      return json({ error: "visit_already_claimed_today" }, 409);
    }

    return json({
      ok: true,
      visit_mission_id: missionId,
      url: mission.url,
      partner_url: mission.url,
      minimum_seconds: 5,
      remaining: Math.max(0, cap - used - 1)
    });
  }

  if (path === "/api/visits/complete" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const missionId = Number(
      body.visit_mission_id ?? body.mission_id
    );

    if (!Number.isInteger(missionId) || missionId < 1) {
      return json({ error: "invalid_mission_id" }, 400);
    }

    const claim = await env.DB.prepare(`
      SELECT
        c.id, c.status, c.started_at, c.event_id,
        m.points, m.title, m.category
      FROM visit_claims c
      JOIN visit_missions m ON m.id=c.visit_mission_id
      WHERE c.telegram_id=? AND c.visit_mission_id=?
      ORDER BY c.id DESC
      LIMIT 1
    `).bind(userId, missionId).first();

    if (!claim) return json({ error: "visit_not_started" }, 404);
    if (claim.status === "completed") {
      return json({ error: "visit_already_completed" }, 409);
    }

    const startedAt = Date.parse(
      String(claim.started_at).replace(" ", "T") + "Z"
    );
    const elapsed = (Date.now() - startedAt) / 1000;

    if (!Number.isFinite(elapsed)) {
      return json({ error: "invalid_start_time" }, 400);
    }

    if (elapsed < 5) {
      return json({
        error: "wait_five_seconds_before_returning",
        seconds_remaining: Math.max(1, Math.ceil(5 - elapsed))
      }, 429);
    }

    const eventId = `visit-${claim.id}`;

    try {
      await env.DB.batch([
        env.DB.prepare(`
          UPDATE visit_claims
          SET status='completed',
              completed_at=CURRENT_TIMESTAMP,
              event_id=?
          WHERE id=? AND status='started'
        `).bind(eventId, claim.id),

        env.DB.prepare(`
          INSERT INTO points_ledger
            (telegram_id, mission_id, event_id, points, description)
          SELECT ?, NULL, ?, ?, ?
          WHERE EXISTS (
            SELECT 1
            FROM visit_claims
            WHERE id=? AND status='completed' AND event_id=?
          )
        `).bind(
          userId,
          eventId,
          Number(claim.points),
          `Visite déclarée : ${claim.title}`,
          claim.id,
          eventId
        ),

        ...(claim.category === "discovery"
          ? [
              env.DB.prepare(`
                INSERT OR IGNORE INTO discovery_claims
                  (telegram_id, visit_mission_id)
                VALUES (?, ?)
              `).bind(userId, missionId)
            ]
          : [])
      ]);
    } catch {
      return json({
        error: "visit_already_completed_or_database_error"
      }, 409);
    }

    // Commission de 10 % versée au parrain sur chaque mission terminée.
    await creditReferralCommission(env, userId, eventId, Number(claim.points));

    return json({
      ok: true,
      credited_points: Number(claim.points),
      euros: (
        Number(claim.points) * EUROS_PER_POINT
      ).toFixed(2),
      note: "Mission confirmée."
    });
  }

  if (path === "/api/referral-withdrawals" && method === "GET") {
    const rows = await env.DB.prepare(`
      SELECT id, amount_cents, payout_method, payout_details, status, created_at
      FROM referral_withdrawals WHERE telegram_id=? ORDER BY id DESC
    `).bind(userId).all();
    return json({
      withdrawals: rows.results || [],
      balance_euros: (await referralEuroBalance(env, userId) / 100).toFixed(2)
    });
  }

  if (path === "/api/referral-withdrawals" && method === "POST") {
    let body;
    try { body = await request.json(); }
    catch { return json({ error: "invalid_json" }, 400); }

    const amount = Number(body.amount_euros);
    const amountCents = Math.round(amount * 100);
    const payoutMethod = String(body.payout_method || "").trim();
    const details = String(body.payout_details || "").trim();

    if (!Number.isFinite(amount) || amountCents <= 0 ||
        Math.abs(amount * 100 - amountCents) > 0.000001 ||
        !payoutMethod || !details) {
      return json({ error: "invalid_referral_withdrawal" }, 400);
    }

    const available = await referralEuroBalance(env, userId);
    if (amountCents > available) {
      return json({
        error: "insufficient_referral_euros",
        available_euros: (available / 100).toFixed(2)
      }, 400);
    }

    const pending = await env.DB.prepare(`
      SELECT id FROM referral_withdrawals
      WHERE telegram_id=? AND status IN ('pending','approved') LIMIT 1
    `).bind(userId).first();
    if (pending) return json({ error: "referral_withdrawal_already_pending" }, 409);

    const result = await env.DB.prepare(`
      INSERT INTO referral_withdrawals
        (telegram_id, amount_cents, payout_method, payout_details)
      VALUES (?, ?, ?, ?)
    `).bind(userId, amountCents, payoutMethod, details).run();

    return json({
      ok: true,
      withdrawal_id: result.meta.last_row_id,
      status: "pending",
      note: "Demande enregistrée. Aucun paiement automatique n'est effectué."
    });
  }

  if (path === "/api/withdrawals" && method === "GET") {
    const rows = await env.DB.prepare(`
      SELECT id, points, payout_method, payout_details,
             status, created_at
      FROM withdrawals
      WHERE telegram_id=?
      ORDER BY id DESC
    `).bind(userId).all();

    return json({
      withdrawals: rows.results || [],
      balance: await balance(env, userId),
      minimum_points: MIN_WITHDRAWAL_POINTS
    });
  }

  if (path === "/api/withdrawals" && method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const points = Number(body.points);
    const payoutMethod = String(body.payout_method || "").trim();
    const details = String(
      body.payout_details ?? body.demo_reference ?? ""
    ).trim();

    if (
      !Number.isInteger(points) ||
      points < MIN_WITHDRAWAL_POINTS ||
      !payoutMethod ||
      !details
    ) {
      return json({
        error: "invalid_withdrawal",
        minimum_points: MIN_WITHDRAWAL_POINTS
      }, 400);
    }

    const currentBalance = await balance(env, userId);
    if (points > currentBalance) {
      return json({
        error: "insufficient_points",
        available_points: currentBalance
      }, 400);
    }

    const pending = await env.DB.prepare(`
      SELECT id
      FROM withdrawals
      WHERE telegram_id=?
        AND status IN ('pending','approved')
      LIMIT 1
    `).bind(userId).first();

    if (pending) {
      return json({ error: "withdrawal_already_pending" }, 409);
    }

    const result = await env.DB.prepare(`
      INSERT INTO withdrawals
        (telegram_id, points, payout_method, payout_details)
      VALUES (?, ?, ?, ?)
    `).bind(userId, points, payoutMethod, details).run();

    return json({
      ok: true,
      withdrawal_id: result.meta.last_row_id,
      status: "pending",
      note: "Demande enregistrée. Aucun paiement automatique n'est effectué."
    });
  }

  if (path === "/api/ledger" && method === "GET") {
    const rows = await env.DB.prepare(`
      SELECT id, points, description, created_at
      FROM points_ledger
      WHERE telegram_id=?
      ORDER BY id DESC
      LIMIT 200
    `).bind(userId).all();

    return json({
      entries: rows.results || [],
      balance: await balance(env, userId)
    });
  }

  return json({ error: "route_not_found" }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return cors(await handle(request, env));
    } catch (error) {
      return cors(json({
        error: "internal_error",
        message: error?.message || "unknown_error"
      }, 500));
    }
  }
};
