const EUROS_PER_POINT = 2.50;
const FREE_DAILY_LIMIT = 15;
const VIP_DAILY_LIMIT = 41;
const DEMO_WITHDRAWAL_MIN_POINTS = 800;
const COUNTRIES = new Set(["FR", "BE", "ES", "DE"]);
const LANGUAGES = new Set(["fr", "en", "es", "de"]);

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
  const h = new Headers(response.headers);
  h.set("access-control-allow-origin", "*");
  h.set("access-control-allow-methods", "GET,POST,OPTIONS");
  h.set("access-control-allow-headers", "content-type,authorization,x-admin-secret,x-partner-signature");
  return new Response(response.body, {
    status: response.status,
    headers: h
  });
}

function hex(bytes) {
  return [...new Uint8Array(bytes)]
    .map(b => b.toString(16).padStart(2, "0"))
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

  return hex(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(message)
    )
  );
}

function safeEqual(a, b) {
  if (
    typeof a !== "string" ||
    typeof b !== "string" ||
    a.length !== b.length
  ) return false;

  let out = 0;

  for (let i = 0; i < a.length; i++) {
    out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return out === 0;
}

async function telegramUser(request, env) {
  const raw = request.headers.get("authorization") || "";
  const initData = raw.startsWith("tma ") ? raw.slice(4) : "";

  if (!initData || !env.TELEGRAM_BOT_TOKEN) {
    throw new Error("telegram_auth_required");
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");

  if (!hash) throw new Error("telegram_auth_invalid");

  params.delete("hash");

  const pairs = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`);

  const dataCheckString = pairs.join("\n");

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

  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const calculated = hex(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(dataCheckString)
    )
  );

  if (!safeEqual(calculated, hash)) {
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
  const u = await telegramUser(request, env);

  await env.DB.prepare(`
    INSERT INTO users (telegram_id, username, first_name)
    VALUES (?, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      username=excluded.username,
      first_name=excluded.first_name,
      updated_at=CURRENT_TIMESTAMP
  `)
    .bind(String(u.id), u.username || null, u.first_name || null)
    .run();

  return String(u.id);
}

async function balance(env, id) {
  const row = await env.DB.prepare(
    "SELECT COALESCE(SUM(points),0) AS points FROM points_ledger WHERE telegram_id=?"
  )
    .bind(id)
    .first();

  return Number(row?.points || 0);
}

function admin(request, env) {
  return !!env.ADMIN_SECRET &&
    safeEqual(
      request.headers.get("x-admin-secret") || "",
      env.ADMIN_SECRET
    );
}

async function dailyUsage(env, userId, tier = null) {
  let verified, visits;

  if (tier) {
    verified = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM mission_daily_claims c
      JOIN missions m ON m.id=c.mission_id
      WHERE c.telegram_id=?
        AND c.window_start>=datetime('now','-24 hours')
        AND m.tier=?
    `)
      .bind(userId, tier)
      .first();

    visits = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM visit_claims c
      JOIN visit_missions m ON m.id=c.visit_mission_id
      WHERE c.telegram_id=?
        AND c.started_at>=datetime('now','-24 hours')
        AND m.category='visit'
        AND m.tier=?
    `)
      .bind(userId, tier)
      .first();

  } else {
    verified = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM mission_daily_claims
      WHERE telegram_id=?
        AND window_start>=datetime('now','-24 hours')
    `)
      .bind(userId)
      .first();

    visits = await env.DB.prepare(`
      SELECT COUNT(*) AS n
      FROM visit_claims c
      JOIN visit_missions m ON m.id=c.visit_mission_id
      WHERE c.telegram_id=?
        AND c.started_at>=datetime('now','-24 hours')
        AND m.category='visit'
    `)
      .bind(userId)
      .first();
  }

  return Number(verified?.n || 0) + Number(visits?.n || 0);
}

async function handle(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/api/health") {
    return json({
      ok: true,
      app: "CashRadar Europe",
      version: "1.2.0"
    });
  }

  if (path === "/api/partner/complete" && request.method === "POST") {
    const raw = await request.text();
    const sig = request.headers.get("x-partner-signature") || "";

    if (
      !env.PARTNER_WEBHOOK_SECRET ||
      !safeEqual(await hmacHex(env.PARTNER_WEBHOOK_SECRET, raw), sig)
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

    const mission = await env.DB.prepare(
      "SELECT * FROM missions WHERE id=? AND active=1"
    )
      .bind(Number(body.mission_id))
      .first();

    if (
      !mission ||
      (mission.country !== "ALL" && mission.country !== body.country)
    ) {
      return json({ error: "mission_not_eligible" }, 404);
    }

    const start = await env.DB.prepare(`
      SELECT * FROM mission_starts
      WHERE telegram_id=? AND mission_id=? AND status='started'
    `)
      .bind(String(body.telegram_user_id), mission.id)
      .first();

    if (!start) return json({ error: "mission_not_started" }, 409);

    if (mission.awarded_points + mission.points > mission.budget_points) {
      return json({ error: "mission_budget_exhausted" }, 409);
    }

    try {
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO partner_events(event_id) VALUES(?)"
        ).bind(String(body.event_id)),

        env.DB.prepare(`
          INSERT INTO points_ledger
          (telegram_id,mission_id,event_id,points,description)
          VALUES(?,?,?,?,?)
        `).bind(
          String(body.telegram_user_id),
          mission.id,
          String(body.event_id),
          mission.points,
          `Mission: ${mission.title}`
        ),

        env.DB.prepare(`
          UPDATE mission_starts
          SET status='completed', completed_at=CURRENT_TIMESTAMP
          WHERE telegram_id=? AND mission_id=?
        `).bind(String(body.telegram_user_id), mission.id),

        env.DB.prepare(`
          UPDATE missions
          SET awarded_points=awarded_points+?
          WHERE id=?
        `).bind(mission.points, mission.id)
      ]);

    } catch {
      return json({ error: "duplicate_or_database_error" }, 409);
    }

    return json({
      ok: true,
      credited_points: mission.points
    });
  }
    if (path.startsWith("/api/admin/")) {
    if (!admin(request, env)) {
      return json({ error: "admin_unauthorized" }, 401);
    }

    if (path === "/api/admin/missions" && request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT * FROM missions ORDER BY id DESC"
      ).all();

      return json(rows.results || []);
    }

    if (path === "/api/admin/missions" && request.method === "POST") {
      const b = await request.json();

      const valid =
        b.title &&
        b.description &&
        ["FR", "BE", "ES", "DE", "ALL"].includes(b.country) &&
        ["free", "vip"].includes(b.tier) &&
        Number.isInteger(b.points) &&
        b.points > 0 &&
        b.partner &&
        /^https:\/\/.*/.test(b.url || "") &&
        Number.isInteger(b.budget_points) &&
        b.budget_points >= b.points;

      if (!valid) {
        return json({ error: "invalid_mission_fields" }, 400);
      }

      const r = await env.DB.prepare(`
        INSERT INTO missions
        (title,description,country,tier,points,partner,url,budget_points,verification,active)
        VALUES(?,?,?,?,?,?,?,?, 'partner_webhook', ?)
      `)
        .bind(
          b.title,
          b.description,
          b.country,
          b.tier,
          b.points,
          b.partner,
          b.url,
          b.budget_points,
          b.active === true ? 1 : 0
        )
        .run();

      return json({ ok: true, id: r.meta.last_row_id });
    }

    if (path === "/api/admin/visit-missions" && request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT * FROM visit_missions ORDER BY id DESC"
      ).all();

      return json(rows.results || []);
    }

    if (path === "/api/admin/visit-missions" && request.method === "POST") {
      const b = await request.json();

      const valid =
        typeof b.title === "string" && b.title.trim() &&
        typeof b.description === "string" && b.description.trim() &&
        ["YouTube", "TikTok", "Instagram", "Partenaire"].includes(b.platform) &&
        ["FR", "BE", "ES", "DE", "ALL"].includes(b.country || "ALL") &&
        ["free", "vip"].includes(b.tier || "free") &&
        /^https:\/\/\S+$/i.test(b.url || "") &&
        ["visit", "discovery"].includes(b.category || "visit");

      if (!valid) {
        return json({ error: "invalid_visit_mission_fields" }, 400);
      }

      const r = await env.DB.prepare(`
        INSERT INTO visit_missions
        (title,description,platform,country,tier,points,url,category,active)
        VALUES(?,?,?,?,?,1,?,?,?)
      `)
        .bind(
          b.title.trim(),
          b.description.trim(),
          b.platform,
          b.country || "ALL",
          b.tier || "free",
          b.url,
          b.category || "visit",
          b.active === false ? 0 : 1
        )
        .run();

      return json({
        ok: true,
        id: r.meta.last_row_id,
        points: 1
      });
    }

    const visitActive = path.match(
      /^\/api\/admin\/visit-missions\/(\d+)\/active$/
    );

    if (visitActive && request.method === "POST") {
      const b = await request.json();

      if (![0, 1, false, true].includes(b.active)) {
        return json({ error: "invalid_active" }, 400);
      }

      await env.DB.prepare(
        "UPDATE visit_missions SET active=? WHERE id=?"
      )
        .bind(b.active ? 1 : 0, Number(visitActive[1]))
        .run();

      return json({ ok: true });
    }

    if (path === "/api/admin/withdrawals" && request.method === "GET") {
      const rows = await env.DB.prepare(
        "SELECT * FROM withdrawals ORDER BY id DESC LIMIT 200"
      ).all();

      return json(rows.results || []);
    }

    const match = path.match(
      /^\/api\/admin\/withdrawals\/(\d+)\/status$/
    );

    if (match && request.method === "POST") {
      const b = await request.json();

      if (!["approved", "rejected", "paid"].includes(b.status)) {
        return json({ error: "invalid_status" }, 400);
      }

      await env.DB.prepare(
        "UPDATE withdrawals SET status=? WHERE id=?"
      )
        .bind(b.status, Number(match[1]))
        .run();

      return json({
        ok: true,
        note: "Status only; no payment was executed."
      });
    }

    return json({ error: "admin_route_not_found" }, 404);
  }

  let userId;

  try {
    userId = await requireUser(request, env);
  } catch (e) {
    return json({
      error: e.message || "authentication_failed"
    }, 401);
  }

  if (path === "/api/me" && request.method === "GET") {
    const user = await env.DB.prepare(`
      SELECT telegram_id,username,first_name,language,country,membership,created_at
      FROM users WHERE telegram_id=?
    `)
      .bind(userId)
      .first();

    const points = await balance(env, userId);

    return json({
      user,
      points,
      euros: (points * EUROS_PER_POINT).toFixed(2),
      euros_per_point: EUROS_PER_POINT
    });
  }

  if (path === "/api/profile" && request.method === "POST") {
    const b = await request.json();

    if (!COUNTRIES.has(b.country) || !LANGUAGES.has(b.language)) {
      return json({ error: "invalid_profile" }, 400);
    }

    await env.DB.prepare(`
      UPDATE users
      SET country=?,language=?,updated_at=CURRENT_TIMESTAMP
      WHERE telegram_id=?
    `)
      .bind(b.country, b.language, userId)
      .run();

    return json({ ok: true });
  }

  if (path === "/api/missions" && request.method === "GET") {
    const user = await env.DB.prepare(
      "SELECT country,membership FROM users WHERE telegram_id=?"
    )
      .bind(userId)
      .first();

    const cap =
      user.membership === "vip"
        ? VIP_DAILY_LIMIT
        : FREE_DAILY_LIMIT;

    const usage = await env.DB.prepare(`
      SELECT COUNT(*) AS used
      FROM mission_daily_claims
      WHERE telegram_id=?
        AND window_start>=datetime('now','-24 hours')
    `)
      .bind(userId)
      .first();

    const rows = await env.DB.prepare(`
      SELECT id,title,description,country,tier,points,partner,url
      FROM missions
      WHERE active=1
        AND (country=? OR country='ALL')
        AND (tier='free' OR ?='vip')
      ORDER BY id DESC
    `)
      .bind(user.country, user.membership)
      .all();

    return json({
      missions: rows.results || [],
      daily_limit: cap,
      used_today: Number(usage?.used || 0),
      remaining: Math.max(0, cap - Number(usage?.used || 0)),
      membership: user.membership
    });
  }

  if (path === "/api/missions/start" && request.method === "POST") {
    const b = await request.json();

    const mission = await env.DB.prepare(
      "SELECT * FROM missions WHERE id=? AND active=1"
    )
      .bind(Number(b.mission_id))
      .first();

    if (!mission) return json({ error: "mission_not_found" }, 404);

    const user = await env.DB.prepare(
      "SELECT country,membership FROM users WHERE telegram_id=?"
    )
      .bind(userId)
      .first();

    if (mission.country !== "ALL" && mission.country !== user.country) {
      return json({ error: "country_not_eligible" }, 403);
    }

    if (mission.tier === "vip" && user.membership !== "vip") {
      return json({ error: "vip_required" }, 403);
    }

    const cap =
      user.membership === "vip"
        ? VIP_DAILY_LIMIT
        : FREE_DAILY_LIMIT;

    const usage = await dailyUsage(env, userId);

    if (usage >= cap) {
      return json({ error: "daily_mission_limit_reached" }, 429);
    }

    try {
      await env.DB.batch([
        env.DB.prepare(`
          INSERT INTO mission_starts(telegram_id,mission_id)
          VALUES(?,?)
        `).bind(userId, mission.id),

        env.DB.prepare(`
          INSERT INTO mission_daily_claims(telegram_id,mission_id)
          VALUES(?,?)
        `).bind(userId, mission.id)
      ]);

    } catch {
      return json({
        error: "mission_already_started_or_claimed"
      }, 409);
    }

    return json({
      ok: true,
      partner_url: mission.url,
      remaining: cap - usage - 1,
      note: "Mission démarrée. Les points seront crédités uniquement après confirmation authentifiée du partenaire."
    });
  }
  if (path === "/api/visits" && request.method === "GET") {
  const user = await env.DB.prepare(
    "SELECT country,membership FROM users WHERE telegram_id=?"
  )
    .bind(userId)
    .first();

  const category = url.searchParams.get("category") || "visit";
  const requestedTier = url.searchParams.get("tier") || "free";

  if (
    !["visit", "discovery"].includes(category) ||
    !["free", "vip"].includes(requestedTier)
  ) {
    return json({ error: "invalid_category" }, 400);
  }

  const cap =
    requestedTier === "vip"
      ? VIP_DAILY_LIMIT
      : FREE_DAILY_LIMIT;

  const used =
    category === "visit"
      ? await dailyUsage(env, userId, requestedTier)
      : 0;

  let rows = [];

  if (category === "discovery") {
    const all = await env.DB.prepare(`
      SELECT id,title,description,platform,country,tier,points,url,category
      FROM visit_missions m
      WHERE active=1
        AND category='discovery'
        AND (country=? OR country='ALL')
        AND (tier='free' OR ?='vip')
        AND NOT EXISTS (
          SELECT 1
          FROM discovery_claims d
          WHERE d.telegram_id=?
            AND d.visit_mission_id=m.id
        )
      ORDER BY id ASC
      LIMIT 5
    `)
      .bind(user.country, user.membership, userId)
      .all();

    rows = all.results || [];

  } else if (
    requestedTier === "vip" &&
    user.membership !== "vip"
  ) {
    rows = [];

  } else {
    const all = await env.DB.prepare(`
      SELECT id,title,description,platform,country,tier,points,url,category
      FROM visit_missions
      WHERE active=1
        AND category='visit'
        AND tier=?
        AND (country=? OR country='ALL')
      ORDER BY id ASC
    `)
      .bind(requestedTier, user.country)
      .all();

    const catalogue = all.results || [];
    const day = Math.floor(Date.now() / 86400000);
    const offset = catalogue.length ? day % catalogue.length : 0;

    const todaySet = catalogue.length
      ? catalogue
          .slice(offset)
          .concat(catalogue.slice(0, offset))
          .slice(0, cap)
      : [];

    // Missions déjà commencées ou terminées sur les dernières 24 heures.
    const claims = await env.DB.prepare(`
      SELECT visit_mission_id,status
      FROM visit_claims
      WHERE telegram_id=?
        AND started_at>=datetime('now','-24 hours')
    `)
      .bind(userId)
      .all();

    const completedIds = new Set(
      (claims.results || [])
        .filter(x => x.status === "completed")
        .map(x => Number(x.visit_mission_id))
    );

    const startedIds = new Set(
      (claims.results || [])
        .filter(x => x.status === "started")
        .map(x => Number(x.visit_mission_id))
    );

    rows = todaySet
      .filter(m => !completedIds.has(Number(m.id)))
      .filter((m, index) =>
        startedIds.has(Number(m.id)) ||
        index < Math.max(0, cap - used) + startedIds.size
      )
      .map(m => ({
        ...m,
        status: startedIds.has(Number(m.id)) ? "started" : "todo"
      }));
  }

  const now = new Date();

  const nextRefresh = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1
    )
  );

  return json({
    missions: rows,
    daily_limit: cap,
    used_today: used,
    remaining: Math.max(0, cap - used),
    membership: user.membership,
    category,
    next_refresh_at: Math.floor(nextRefresh.getTime() / 1000)
  });
}

  if (
    path === "/api/visits/start" &&
    request.method === "POST"
  ) {
    let b;
    try {
      b = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const missionId = Number(b.visit_mission_id);
    if (!Number.isInteger(missionId) || missionId < 1) {
      return json({ error: "invalid_mission_id" }, 400);
    }

    const mission = await env.DB.prepare(`
      SELECT *
      FROM visit_missions
      WHERE id=? AND active=1
    `).bind(missionId).first();

    if (!mission) {
      return json({ error: "visit_not_found" }, 404);
    }

    const user = await env.DB.prepare(`
      SELECT country,membership
      FROM users
      WHERE telegram_id=?
    `).bind(userId).first();

    if (
      mission.country !== "ALL" &&
      mission.country !== user.country
    ) {
      return json({ error: "country_not_eligible" }, 403);
    }

    if (
      mission.tier === "vip" &&
      user.membership !== "vip"
    ) {
      return json({ error: "vip_required" }, 403);
    }

    const used = await dailyUsage(
      env,
      userId,
      mission.tier
    );

    const cap =
      mission.tier === "vip"
        ? VIP_DAILY_LIMIT
        : FREE_DAILY_LIMIT;

    if (used >= cap) {
      return json({
        error: "daily_mission_limit_reached"
      }, 429);
    }

    try {
      const result = await env.DB.prepare(`
        INSERT INTO visit_claims
          (telegram_id,visit_mission_id,status)
        VALUES (?,?,'started')
      `).bind(userId, missionId).run();

      return json({
        ok: true,
        visit_mission_id: missionId,
        url: mission.url,
        minimum_seconds: 5,
        remaining: Math.max(0, cap - used - 1)
      });
    } catch {
      return json({
        error: "visit_already_claimed_today"
      }, 409);
    }
  }

  if (
    path === "/api/visits/complete" &&
    request.method === "POST"
  ) {
    let b;
    try {
      b = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const missionId = Number(b.visit_mission_id);
    if (!Number.isInteger(missionId) || missionId < 1) {
      return json({ error: "invalid_mission_id" }, 400);
    }

    const claim = await env.DB.prepare(`
      SELECT
        c.id,
        c.status,
        c.started_at,
        m.points,
        m.title,
        m.category
      FROM visit_claims c
      JOIN visit_missions m
        ON m.id=c.visit_mission_id
      WHERE c.telegram_id=?
        AND c.visit_mission_id=?
        AND c.claim_day=date('now')
    `).bind(userId, missionId).first();

    if (!claim) {
      return json({ error: "visit_not_started" }, 404);
    }

    if (claim.status === "completed") {
      return json({ error: "visit_already_completed" }, 409);
    }

    const startedAt = Date.parse(
      claim.started_at.replace(" ", "T") + "Z"
    );

    const elapsed = (Date.now() - startedAt) / 1000;

    if (!Number.isFinite(elapsed) || elapsed < 5) {
      return json({
        error: "wait_five_seconds_before_returning",
        seconds_remaining: Math.max(
          1,
          Math.ceil(5 - elapsed)
        )
      }, 429);
    }

    const eventId = `visit-${claim.id}`;

    try {
      await env.DB.batch([
        env.DB.prepare(`
          UPDATE visit_claims
          SET
            status='completed',
            completed_at=CURRENT_TIMESTAMP,
            event_id=?
          WHERE id=?
            AND status='started'
        `).bind(eventId, claim.id),

        env.DB.prepare(`
          INSERT INTO points_ledger
            (telegram_id,mission_id,event_id,points,description)
          SELECT ?,NULL,?,?,?
          WHERE EXISTS (
            SELECT 1
            FROM visit_claims
            WHERE id=?
              AND status='completed'
              AND event_id=?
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
                  (telegram_id,visit_mission_id)
                VALUES (?,?)
              `).bind(userId, missionId)
            ]
          : [])
      ]);
    } catch {
      return json({
        error: "visit_already_completed_or_database_error"
      }, 409);
    }

    return json({
      ok: true,
      credited_points: Number(claim.points),
      euros: (
        Number(claim.points) * EUROS_PER_POINT
      ).toFixed(2),
      note: "Visite déclarée. Le visionnage ou l'abonnement n'est pas vérifié."
    });
  }

  if (
    path === "/api/withdrawals" &&
    request.method === "GET"
  ) {
    const rows = await env.DB.prepare(`
      SELECT id,points,payout_method,payout_details,
             status,created_at
      FROM withdrawals
      WHERE telegram_id=?
      ORDER BY id DESC
    `).bind(userId).all();

    return json({
      withdrawals: rows.results || [],
      balance: await balance(env, userId)
    });
  }

  if (
    path === "/api/withdrawals" &&
    request.method === "POST"
  ) {
    let b;
    try {
      b = await request.json();
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const points = Number(b.points);
    const method = String(b.payout_method || "").trim();
    const details = String(b.payout_details || "").trim();

    if (
      !Number.isInteger(points) ||
      points < 5000 ||
      !method ||
      !details
    ) {
      return json({
        error: "invalid_withdrawal",
        minimum_points: 5000
      }, 400);
    }

    const currentBalance = await balance(env, userId);

    if (points > currentBalance) {
      return json({ error: "insufficient_points" }, 400);
    }

    const pending = await env.DB.prepare(`
      SELECT id
      FROM withdrawals
      WHERE telegram_id=?
        AND status IN ('pending','approved')
      LIMIT 1
    `).bind(userId).first();

    if (pending) {
      return json({
        error: "withdrawal_already_pending"
      }, 409);
    }

    const result = await env.DB.prepare(`
      INSERT INTO withdrawals
        (telegram_id,points,payout_method,payout_details)
      VALUES (?,?,?,?)
    `).bind(
      userId,
      points,
      method,
      details
    ).run();

    return json({
      ok: true,
      withdrawal_id: result.meta.last_row_id,
      status: "pending",
      note: "Demande enregistrée. Le paiement n'est pas automatique."
    });
  }

  if (
    path === "/api/ledger" &&
    request.method === "GET"
  ) {
    const rows = await env.DB.prepare(`
      SELECT id,points,description,created_at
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
    } catch (e) {
      return cors(json({
        error: "internal_error",
        message: e.message || "unknown_error"
      }, 500));
    }
  }
};
