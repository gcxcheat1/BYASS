// ONYXAUTH — Hardened Cloudflare Pages Function Backend (D1-backed)
// Non-crackable: No public signup, rate-limited, strict session tokens, HMAC-SHA256 signed responses

const SUPERADMIN_EMAIL = "opjit01@gmail.com";
const SUPERADMIN_DEFAULT_PASS = "OnyxCore@2026";
const DEFAULT_PANEL = "Rich Eagle UID bypass";
const DAY_MS = 86400000;
const HMAC_SHARED_SECRET = "ONYX_CORE_2026_9F4A7C2E8B1D503A6E9C4F2B8D1A7E3C";

const MULTI_LOADER_APP = {
  name: "MULTI LOADER",
  ownerid: "Bcby6RAA3V",
  secret: "938bf2a49943790bfce12cefd73d8e39554cd9e5d6b7875bbcc001326c1b671f",
  ver: "1.0",
  apiUrl: "https://onyxauth.pages.dev/api/1.3/",
};

let seededThisIsolate = false;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

async function signPayload(message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(HMAC_SHARED_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(new Uint8Array(sig));
}

async function hashPassword(password, saltHex = null) {
  const enc = new TextEncoder();
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMat = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMat,
    256
  );
  return `pbkdf2$100000$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const candidate = await hashPassword(password, parts[2]);
  if (candidate.length !== stored.length) return false;
  let diff = 0;
  for (let i = 0; i < candidate.length; i++) {
    diff |= candidate.charCodeAt(i) ^ stored.charCodeAt(i);
  }
  return diff === 0;
}

function generateToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

function generateLicenseKey(prefix = "ONYX") {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const seg = (len) => {
    const rnd = crypto.getRandomValues(new Uint8Array(len));
    let out = "";
    for (let i = 0; i < len; i++) out += chars[rnd[i] % chars.length];
    return out;
  };
  const cleanPrefix = (prefix || "ONYX").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "ONYX";
  return `${cleanPrefix}-${seg(4)}-${seg(4)}-${seg(4)}`;
}

function cleanUid(raw) {
  if (typeof raw !== "string") return "";
  const digits = raw.replace(/\s+/g, "");
  if (!/^\d{5,20}$/.test(digits)) return "";
  return digits;
}

function parseUidList(raw) {
  if (!raw || typeof raw !== "string") return [];
  const parts = raw.split(/[\s,;]+/);
  const out = [];
  for (const p of parts) {
    const c = cleanUid(p);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

function computeDaysRemaining(expiresAt) {
  if (expiresAt === null || expiresAt === undefined) return 9999;
  const diff = Math.ceil((Number(expiresAt) - Date.now()) / DAY_MS);
  return diff > 0 ? diff : 0;
}

function isDeviceHwid(hwid) {
  return typeof hwid === "string" && hwid.trim().length > 0 && !hwid.startsWith("WEB-");
}

function getClientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "unknown";
}

async function ensureSeeded(env) {
  if (seededThisIsolate) return;
  const existing = await env.DB.prepare(
    "SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)"
  )
    .bind(SUPERADMIN_EMAIL, SUPERADMIN_EMAIL)
    .first();

  if (!existing) {
    const pwHash = await hashPassword(SUPERADMIN_DEFAULT_PASS);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO users (username, email, password_hash, role, panel, license_type, expires_at, max_uids, uid_whitelist_enabled, banned, created_at)
       VALUES (?, ?, ?, 'superadmin', ?, 'Lifetime', NULL, 0, 0, 0, ?)`
    )
      .bind(SUPERADMIN_EMAIL, SUPERADMIN_EMAIL, pwHash, DEFAULT_PANEL, now)
      .run();
  }
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS claim_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      panel TEXT NOT NULL DEFAULT 'Rich Eagle UID bypass',
      duration_days INTEGER NOT NULL DEFAULT 1,
      max_claims INTEGER NOT NULL DEFAULT 50,
      claims_used INTEGER NOT NULL DEFAULT 0,
      uid_whitelist_enabled INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT DEFAULT '',
      created_at INTEGER NOT NULL
    )`
  ).run();
  const migrations = [
    "ALTER TABLE licenses ADD COLUMN hwid_lock INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE users ADD COLUMN hwid_lock INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE uid_bindings ADD COLUMN expires_at INTEGER",
    "ALTER TABLE uid_bindings ADD COLUMN note TEXT DEFAULT ''",
    "ALTER TABLE claim_links ADD COLUMN hwid_lock INTEGER NOT NULL DEFAULT 1",
  ];
  for (const sql of migrations) {
    try { await env.DB.prepare(sql).run(); } catch (_) {}
  }
  seededThisIsolate = true;
}

async function isRateLimited(env, ip) {
  try {
    const since = Date.now() - 5 * 60 * 1000;
    const res = await env.DB.prepare(
      "SELECT COUNT(*) as cnt FROM audit_logs WHERE ip = ? AND status IN ('FAIL','DENY') AND created_at > ?"
    )
      .bind(ip, since)
      .first();
    return (res?.cnt || 0) >= 15;
  } catch {
    return false;
  }
}

async function logAudit(env, { event, actor, panel = "", uid = "", hwid = "", ip = "", status = "OK", detail = "" }) {
  try {
    await env.DB.prepare(
      `INSERT INTO audit_logs (event, actor, panel, uid, hwid, ip, status, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(event, actor || "anonymous", panel, uid, hwid, ip, status, detail, Date.now())
      .run();
  } catch (_) {}
}

async function getUidBindings(env, ownerType, ownerId) {
  const now = Date.now();
  const res = await env.DB.prepare(
    "SELECT id, owner_type, owner_id, uid, nickname, region, expires_at, note, created_at, updated_at FROM uid_bindings WHERE owner_type = ? AND owner_id = ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY id ASC"
  )
    .bind(ownerType, ownerId, now)
    .all();
  return res.results || [];
}

async function createSession(env, subjectType, subjectId, role, hwid = "", ttlDays = 30) {
  const token = generateToken();
  const now = Date.now();
  const exp = now + ttlDays * DAY_MS;
  await env.DB.prepare(
    "INSERT INTO sessions (token, subject_type, subject_id, role, hwid, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(token, subjectType, subjectId, role, hwid || "", exp, now)
    .run();
  return token;
}

async function parseJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

// Strict session-token authentication (prevents offline/bare-key spoofing)
async function resolveSession(request, body, env, requireDeviceHwidMatch = true) {
  const authHdr = request.headers.get("Authorization") || "";
  const bearer = authHdr.startsWith("Bearer ") ? authHdr.slice(7).trim() : "";
  const token = (body && body.token) || bearer;

  if (!token) return null;

  const sess = await env.DB.prepare("SELECT * FROM sessions WHERE token = ?").bind(token).first();
  if (!sess || sess.expires_at <= Date.now()) return null;

  const reqHwid = (body && body.hwid ? String(body.hwid) : "").trim();
  if (requireDeviceHwidMatch && isDeviceHwid(sess.hwid) && isDeviceHwid(reqHwid) && sess.hwid !== reqHwid) {
    return null;
  }

  if (sess.subject_type === "user") {
    const user = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(sess.subject_id).first();
    if (user && !user.banned) {
      return { type: "user", id: user.username, record: user, role: user.role, session: sess };
    }
  } else if (sess.subject_type === "key") {
    const lic = await env.DB.prepare("SELECT * FROM licenses WHERE license_key = ?").bind(sess.subject_id).first();
    if (lic && !lic.banned) {
      return { type: "key", id: lic.license_key, record: lic, role: "user", session: sess };
    }
  }
  return null;
}

function checkSubjectValidity(subj, hwid) {
  const rec = subj.record;
  if (rec.banned) return "Account or license is banned.";
  if (rec.expires_at !== null && rec.expires_at !== undefined && Number(rec.expires_at) < Date.now()) {
    return "License expired.";
  }
  const hwidLocked = rec.hwid_lock === undefined || rec.hwid_lock === null ? true : Boolean(rec.hwid_lock);
  if (hwidLocked && isDeviceHwid(hwid) && subj.role !== "superadmin") {
    if (rec.hwid && rec.hwid !== hwid) {
      return "HWID mismatch. Reset HWID from OnyxAuth panel.";
    }
  }
  return null;
}

async function verifyWithMultiLoaderUpstream(key, hwid) {
  try {
    const hdrs = {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
      "User-Agent": "KeyAuth/1.3",
    };
    const initBody = new URLSearchParams({
      type: "init",
      ver: MULTI_LOADER_APP.ver,
      name: MULTI_LOADER_APP.name,
      ownerid: MULTI_LOADER_APP.ownerid,
    });
    const initRes = await fetch(MULTI_LOADER_APP.apiUrl, {
      method: "POST",
      headers: hdrs,
      body: initBody.toString(),
    });
    const initText = await initRes.text();
    let initJson = null;
    try { initJson = JSON.parse(initText); } catch (_) {}
    if (!initJson || !initJson.success || !initJson.sessionid) {
      return {
        ok: false,
        error: initJson?.message || `Upstream init failed (HTTP ${initRes.status}): ${initText.slice(0, 80)}`,
      };
    }

    const licBody = new URLSearchParams({
      type: "license",
      key: key,
      hwid: hwid || "WEB-PORTAL",
      sessionid: initJson.sessionid,
      name: MULTI_LOADER_APP.name,
      ownerid: MULTI_LOADER_APP.ownerid,
    });
    const licRes = await fetch(MULTI_LOADER_APP.apiUrl, {
      method: "POST",
      headers: hdrs,
      body: licBody.toString(),
    });
    const licText = await licRes.text();
    let licJson = null;
    try { licJson = JSON.parse(licText); } catch (_) {}
    if (!licJson || !licJson.success) {
      return { ok: false, error: licJson?.message || `Invalid license key (HTTP ${licRes.status}).` };
    }
    return { ok: true, data: licJson };
  } catch (e) {
    return { ok: false, error: `Upstream license check failed: ${e?.message || "network"}` };
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  }

  if (!path.startsWith("/api/")) {
    return context.next();
  }

  if (!env.DB) {
    return jsonResponse({ success: false, error: "D1 database binding (DB) not configured." }, 500);
  }

  await ensureSeeded(env);
  const ip = getClientIp(request);

  // ---------- KEYAUTH 1.3 COMPATIBLE ENDPOINT (/api/1.3/) ----------
  if (path === "/api/1.3" || path === "/api/1.3/") {
    const ct = request.headers.get("Content-Type") || "";
    let params = new URLSearchParams(url.search);
    if (request.method === "POST") {
      if (ct.includes("application/json")) {
        const j = await parseJson(request);
        for (const [k, v] of Object.entries(j)) params.set(k, String(v ?? ""));
      } else {
        const txt = await request.text().catch(() => "");
        params = new URLSearchParams(txt);
      }
    }
    const type = (params.get("type") || "").trim();
    const name = (params.get("name") || "").trim();
    const ownerid = (params.get("ownerid") || "").trim();
    const ver = (params.get("ver") || "1.0").trim();

    if (name !== MULTI_LOADER_APP.name || ownerid !== MULTI_LOADER_APP.ownerid) {
      return jsonResponse({ success: false, message: "Invalid application name or ownerid." }, 401);
    }

    if (type === "init") {
      const sid = generateToken();
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO sessions (token, subject_type, subject_id, role, hwid, expires_at, created_at) VALUES (?, 'app13', ?, 'app', '', ?, ?)"
      )
        .bind(sid, ownerid, now + 3600000, now)
        .run();
      return jsonResponse({
        success: true,
        message: "Initialized",
        sessionid: sid,
        newSession: true,
        appinfo: { version: ver, numUsers: "1", numKeys: "1", numOnlineUsers: "0" },
        ownerid,
      });
    }

    const sid = (params.get("sessionid") || "").trim();
    const sess = sid ? await env.DB.prepare("SELECT * FROM sessions WHERE token = ?").bind(sid).first() : null;
    if (!sess || sess.expires_at <= Date.now()) {
      return jsonResponse({ success: false, message: "Invalid or expired sessionid." }, 401);
    }

    if (type === "license") {
      const key = (params.get("key") || "").trim();
      const hwid = (params.get("hwid") || "").trim();
      if (!key) return jsonResponse({ success: false, message: "License key required." }, 400);

      let lic = await env.DB.prepare("SELECT * FROM licenses WHERE license_key = ?").bind(key).first();
      if (!lic) {
        const up = await verifyWithMultiLoaderUpstream(key, hwid);
        if (!up.ok) return jsonResponse({ success: false, message: up.error }, 401);
        const now = Date.now();
        await env.DB.prepare(
          `INSERT OR IGNORE INTO licenses (license_key, panel, license_type, duration_days, expires_at, hwid, max_uids, uid_whitelist_enabled, banned, note, created_by, created_at, last_used_at)
           VALUES (?, ?, 'MULTI LOADER', 30, ?, ?, 1, 1, 0, 'Synced from MULTI LOADER', 'upstream', ?, ?)`
        )
          .bind(key, DEFAULT_PANEL, now + 30 * DAY_MS, isDeviceHwid(hwid) ? hwid : null, now, now)
          .run();
        lic = await env.DB.prepare("SELECT * FROM licenses WHERE license_key = ?").bind(key).first();
      }
      if (!lic || lic.banned) return jsonResponse({ success: false, message: "License is banned." }, 403);
      if (isDeviceHwid(hwid)) {
        if (!lic.hwid) await env.DB.prepare("UPDATE licenses SET hwid = ? WHERE id = ?").bind(hwid, lic.id).run();
        else if (lic.hwid !== hwid) return jsonResponse({ success: false, message: "HWID mismatch." }, 403);
      }
      const expSec = lic.expires_at ? Math.floor(Number(lic.expires_at) / 1000) : Math.floor(Date.now() / 1000) + 315360000;
      return jsonResponse({
        success: true,
        message: "Logged in!",
        info: {
          username: lic.bound_username || lic.license_key,
          hwid: lic.hwid || hwid,
          subscriptions: [{ subscription: lic.license_type || "default", expiry: String(expSec), timeleft: computeDaysRemaining(lic.expires_at) * 86400 }],
        },
      });
    }

    if (type === "login") {
      const username = (params.get("username") || "").trim();
      const pass = params.get("pass") || "";
      const user = await env.DB.prepare("SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)")
        .bind(username, username)
        .first();
      if (!user || user.banned || !(await verifyPassword(pass, user.password_hash))) {
        return jsonResponse({ success: false, message: "Invalid credentials." }, 401);
      }
      const expSec = user.expires_at ? Math.floor(Number(user.expires_at) / 1000) : Math.floor(Date.now() / 1000) + 315360000;
      return jsonResponse({
        success: true,
        message: "Logged in!",
        info: {
          username: user.username,
          hwid: user.hwid || "",
          subscriptions: [{ subscription: user.license_type || "default", expiry: String(expSec), timeleft: computeDaysRemaining(user.expires_at) * 86400 }],
        },
      });
    }

    if (type === "check") {
      return jsonResponse({ success: true, message: "Session valid." });
    }

    return jsonResponse({ success: false, message: "Unsupported type." }, 400);
  }

  // ---------- PUBLIC ----------
  if (path === "/api/v1/public/panels" && request.method === "GET") {
    return jsonResponse({
      success: true,
      brand: "ONYX CORE",
      service: "OnyxAuth",
      signupEnabled: false,
      panels: [DEFAULT_PANEL],
    });
  }

  // ---------- PUBLIC FREE CLAIM LINK ----------
  if (path === "/api/v1/public/claim" && request.method === "GET") {
    const code = (url.searchParams.get("code") || "").trim();
    if (!code) return jsonResponse({ success: false, error: "Missing claim code." }, 400);
    const link = await env.DB.prepare("SELECT slug, title, panel, duration_days, max_claims, claims_used, active FROM claim_links WHERE slug = ?").bind(code).first();
    if (!link || !link.active) return jsonResponse({ success: false, error: "Claim link not found or inactive." }, 404);
    return jsonResponse({ success: true, claim: link });
  }

  if (path === "/api/v1/public/claim" && request.method === "POST") {
    const body = await parseJson(request);
    const code = (body.code || "").trim();
    const link = await env.DB.prepare("SELECT * FROM claim_links WHERE slug = ?").bind(code).first();
    if (!link || !link.active) return jsonResponse({ success: false, error: "Claim link not found or inactive." }, 404);
    if (link.max_claims > 0 && link.claims_used >= link.max_claims) {
      return jsonResponse({ success: false, error: "All claims exhausted for this link." }, 410);
    }
    const since = Date.now() - DAY_MS;
    const recent = await env.DB.prepare("SELECT id FROM audit_logs WHERE event = 'CLAIM_LINK' AND ip = ? AND detail = ? AND created_at > ?")
      .bind(ip, code, since).first();
    if (recent) return jsonResponse({ success: false, error: "24h cooldown active on this device." }, 429);

    const k = generateLicenseKey("FREE");
    const now = Date.now();
    const hwidLock = link.hwid_lock === undefined || link.hwid_lock === null ? 1 : link.hwid_lock;
    await env.DB.prepare(
      `INSERT INTO licenses (license_key, panel, license_type, duration_days, expires_at, hwid_lock, max_uids, uid_whitelist_enabled, banned, note, created_by, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, 1, ?, 0, ?, ?, ?)`
    )
      .bind(k, link.panel, `${link.duration_days} Day Trial`, link.duration_days, hwidLock, link.uid_whitelist_enabled, `Claim:${code}`, link.created_by, now)
      .run();
    await env.DB.prepare("UPDATE claim_links SET claims_used = claims_used + 1 WHERE id = ?").bind(link.id).run();
    await logAudit(env, { event: "CLAIM_LINK", actor: k, panel: link.panel, ip, status: "OK", detail: code });
    return jsonResponse({ success: true, key: k, durationDays: link.duration_days, panel: link.panel });
  }

  // ---------- AUTH: SIGNUP DISABLED ----------
  if (path === "/api/v1/auth/register") {
    return jsonResponse({
      success: false,
      error: "Public signup is disabled. Contact Administrator.",
    }, 403);
  }

  // ---------- AUTH: LOGIN (ADMIN-ALLOWED ACCOUNTS & GMAIL) ----------
  if (path === "/api/v1/auth/login" && request.method === "POST") {
    if (await isRateLimited(env, ip)) {
      return jsonResponse({ success: false, error: "Too many failed attempts. Wait 5 minutes." }, 429);
    }

    const body = await parseJson(request);
    const identifier = (body.username || body.email || "").trim();
    const password = body.password || "";
    const hwid = (body.hwid || "").trim();
    const panel = (body.panel || DEFAULT_PANEL).trim();

    if (!identifier || !password) {
      return jsonResponse({ success: false, error: "Email/Username and password are required." }, 400);
    }

    const user = await env.DB.prepare(
      "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)"
    )
      .bind(identifier, identifier)
      .first();

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      await logAudit(env, { event: "LOGIN", actor: identifier, panel, hwid, ip, status: "FAIL", detail: "Invalid credentials" });
      return jsonResponse({ success: false, error: "Invalid credentials or account not allowed by Admin." }, 401);
    }

    if (user.banned) {
      await logAudit(env, { event: "LOGIN", actor: user.username, panel, hwid, ip, status: "DENY", detail: "User banned" });
      return jsonResponse({ success: false, error: "Account is banned." }, 403);
    }

    if (user.role !== "superadmin" && user.panel !== "ALL" && panel && user.panel !== panel && panel !== "ONYX CORE") {
      await logAudit(env, { event: "LOGIN", actor: user.username, panel, hwid, ip, status: "DENY", detail: "Panel mismatch" });
      return jsonResponse({ success: false, error: "Account not authorized for this panel." }, 403);
    }

    if (user.expires_at !== null && user.expires_at !== undefined && Number(user.expires_at) < Date.now()) {
      await logAudit(env, { event: "LOGIN", actor: user.username, panel, hwid, ip, status: "DENY", detail: "Expired" });
      return jsonResponse({ success: false, error: "Subscription expired." }, 403);
    }

    const userHwidLocked = user.hwid_lock === undefined || user.hwid_lock === null ? true : Boolean(user.hwid_lock);
    if (userHwidLocked && isDeviceHwid(hwid) && user.role !== "superadmin") {
      if (!user.hwid) {
        await env.DB.prepare("UPDATE users SET hwid = ? WHERE id = ?").bind(hwid, user.id).run();
        user.hwid = hwid;
      } else if (user.hwid !== hwid) {
        await logAudit(env, { event: "LOGIN", actor: user.username, panel, hwid, ip, status: "DENY", detail: "HWID mismatch" });
        return jsonResponse({ success: false, error: "HWID mismatch. Reset HWID from panel." }, 403);
      }
    }

    await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(Date.now(), user.id).run();
    const ttl = user.role === "superadmin" ? 30 : 7;
    const token = await createSession(env, "user", user.username, user.role, hwid, ttl);
    const bindings = await getUidBindings(env, "user", user.username);
    const allowedUids = bindings.map((b) => b.uid);
    const daysRemaining = computeDaysRemaining(user.expires_at);
    const ts = Math.floor(Date.now() / 1000);
    const sig = await signPayload(`LOGIN|${ts}|${user.username}|${token}|${hwid}`);

    await logAudit(env, { event: "LOGIN", actor: user.username, panel, hwid, ip, status: "OK", detail: `role=${user.role}` });

    return jsonResponse({
      success: true,
      token,
      ts,
      sig,
      username: user.username,
      email: user.email || "",
      role: user.role,
      licenseKey: user.license_key || "",
      licenseType: user.license_type || "Lifetime",
      daysRemaining,
      allowedUids,
      maxUids: user.max_uids,
      uidWhitelistEnabled: Boolean(user.uid_whitelist_enabled),
    });
  }

  // ---------- AUTH: KEY LOGIN ----------
  if (path === "/api/v1/auth/key-login" && request.method === "POST") {
    if (await isRateLimited(env, ip)) {
      return jsonResponse({ success: false, error: "Too many failed attempts. Wait 5 minutes." }, 429);
    }

    const body = await parseJson(request);
    const key = (body.key || "").trim();
    const hwid = (body.hwid || "").trim();
    const panel = (body.panel || DEFAULT_PANEL).trim();

    if (!key) {
      return jsonResponse({ success: false, error: "License key is required." }, 400);
    }

    let lic = await env.DB.prepare("SELECT * FROM licenses WHERE license_key = ?").bind(key).first();
    if (!lic) {
      // Bridge to MULTI LOADER (onyxauth.pages.dev/api/1.3/)
      const up = await verifyWithMultiLoaderUpstream(key, hwid);
      if (up.ok) {
        const nowSync = Date.now();
        const sub = up.data?.info?.subscriptions?.[0];
        const expMs = sub?.expiry ? Number(sub.expiry) * 1000 : nowSync + 30 * DAY_MS;
        await env.DB.prepare(
          `INSERT INTO licenses (license_key, panel, license_type, duration_days, expires_at, hwid, bound_username, max_uids, uid_whitelist_enabled, banned, note, created_by, created_at, last_used_at)
           VALUES (?, ?, ?, 30, ?, ?, ?, 1, 1, 0, 'Synced from MULTI LOADER', 'upstream', ?, ?)`
        )
          .bind(
            key,
            DEFAULT_PANEL,
            sub?.subscription || "MULTI LOADER",
            expMs,
            isDeviceHwid(hwid) ? hwid : null,
            up.data?.info?.username || key,
            nowSync,
            nowSync
          )
          .run();
        lic = await env.DB.prepare("SELECT * FROM licenses WHERE license_key = ?").bind(key).first();
      } else {
        await logAudit(env, { event: "KEY_LOGIN", actor: key, panel, hwid, ip, status: "FAIL", detail: up.error || "Key not found" });
        return jsonResponse({ success: false, error: up.error || "Invalid license key." }, 401);
      }
    }

    if (lic.banned) {
      await logAudit(env, { event: "KEY_LOGIN", actor: key, panel, hwid, ip, status: "DENY", detail: "Key banned" });
      return jsonResponse({ success: false, error: "License key is banned." }, 403);
    }

    if (lic.panel !== "ALL" && panel && lic.panel !== panel && panel !== "ONYX CORE") {
      await logAudit(env, { event: "KEY_LOGIN", actor: key, panel, hwid, ip, status: "DENY", detail: "Panel mismatch" });
      return jsonResponse({ success: false, error: "License key not valid for this panel." }, 403);
    }

    const now = Date.now();
    if ((lic.expires_at === null || lic.expires_at === undefined) && lic.duration_days > 0) {
      lic.expires_at = now + lic.duration_days * DAY_MS;
      await env.DB.prepare("UPDATE licenses SET expires_at = ? WHERE id = ?").bind(lic.expires_at, lic.id).run();
    }

    if (lic.expires_at !== null && lic.expires_at !== undefined && Number(lic.expires_at) < now) {
      await logAudit(env, { event: "KEY_LOGIN", actor: key, panel, hwid, ip, status: "DENY", detail: "Key expired" });
      return jsonResponse({ success: false, error: "License key expired." }, 403);
    }

    const licHwidLocked = lic.hwid_lock === undefined || lic.hwid_lock === null ? true : Boolean(lic.hwid_lock);
    if (licHwidLocked && isDeviceHwid(hwid)) {
      if (!lic.hwid) {
        await env.DB.prepare("UPDATE licenses SET hwid = ? WHERE id = ?").bind(hwid, lic.id).run();
        lic.hwid = hwid;
      } else if (lic.hwid !== hwid) {
        await logAudit(env, { event: "KEY_LOGIN", actor: key, panel, hwid, ip, status: "DENY", detail: "HWID mismatch" });
        return jsonResponse({ success: false, error: "HWID mismatch. Reset HWID from panel." }, 403);
      }
    }

    await env.DB.prepare("UPDATE licenses SET last_used_at = ? WHERE id = ?").bind(now, lic.id).run();
    const token = await createSession(env, "key", lic.license_key, "user", hwid, 7);
    const bindings = await getUidBindings(env, "key", lic.license_key);
    const allowedUids = bindings.map((b) => b.uid);
    const daysRemaining = computeDaysRemaining(lic.expires_at);
    const ts = Math.floor(now / 1000);
    const sig = await signPayload(`KEY|${ts}|${lic.license_key}|${token}|${hwid}`);

    await logAudit(env, { event: "KEY_LOGIN", actor: lic.license_key, panel, hwid, ip, status: "OK", detail: lic.license_type });

    return jsonResponse({
      success: true,
      valid: true,
      token,
      ts,
      sig,
      key: lic.license_key,
      username: lic.bound_username || lic.license_key,
      role: "user",
      type: lic.license_type || "License",
      daysRemaining,
      allowedUids,
      maxUids: lic.max_uids,
      uidWhitelistEnabled: Boolean(lic.uid_whitelist_enabled),
    });
  }

  // ---------- UID STATUS / BIND / CHECK / REPORT (STRICT SESSION TOKEN) ----------
  if (path === "/api/v1/auth/uid-status" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env);
    if (!subj) return jsonResponse({ success: false, error: "Active session token required." }, 401);
    const err = checkSubjectValidity(subj, body.hwid || "");
    if (err) return jsonResponse({ success: false, error: err }, 403);

    const bindings = await getUidBindings(env, subj.type, subj.id);
    return jsonResponse({
      success: true,
      allowedUids: bindings.map((b) => b.uid),
      uidDetails: bindings,
      maxUids: subj.record.max_uids,
      uidWhitelistEnabled: Boolean(subj.record.uid_whitelist_enabled),
    });
  }

  if (path === "/api/v1/auth/bind-uid" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env);
    if (!subj) return jsonResponse({ success: false, error: "Active session token required." }, 401);
    const err = checkSubjectValidity(subj, body.hwid || "");
    if (err) return jsonResponse({ success: false, error: err }, 403);

    const uid = cleanUid(String(body.uid || ""));
    if (!uid) return jsonResponse({ success: false, error: "Enter a valid numeric Game UID (5-20 digits)." }, 400);

    const bindings = await getUidBindings(env, subj.type, subj.id);
    const already = bindings.some((b) => b.uid === uid);
    if (!already) {
      const maxUids = Number(subj.record.max_uids);
      if (maxUids > 0 && bindings.length >= maxUids) {
        return jsonResponse({ success: false, error: `UID limit reached (${bindings.length}/${maxUids}).` }, 403);
      }
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO uid_bindings (owner_type, owner_id, uid, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      )
        .bind(subj.type, subj.id, uid, now, now)
        .run();
    }

    const updated = await getUidBindings(env, subj.type, subj.id);
    await logAudit(env, { event: "BIND_UID", actor: subj.id, uid, hwid: body.hwid || "", ip, status: "OK" });

    return jsonResponse({
      success: true,
      allowedUids: updated.map((b) => b.uid),
      uidDetails: updated,
      maxUids: subj.record.max_uids,
      message: `UID ${uid} bound.`,
    });
  }

  if (path === "/api/v1/auth/check-uid" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env);
    if (!subj) return jsonResponse({ success: false, error: "Active session token required." }, 401);
    const err = checkSubjectValidity(subj, body.hwid || "");
    if (err) return jsonResponse({ success: false, error: err }, 403);

    const uid = cleanUid(String(body.uid || ""));
    if (!uid) return jsonResponse({ success: false, error: "Invalid Game UID format." }, 400);

    const bindings = await getUidBindings(env, subj.type, subj.id);
    const directBindings = await getUidBindings(env, "direct", DEFAULT_PANEL);
    const allowedUids = Array.from(new Set([...bindings.map((b) => b.uid), ...directBindings.map((b) => b.uid)]));
    const wlEnabled = Boolean(subj.record.uid_whitelist_enabled);
    const authorized = !wlEnabled || allowedUids.includes(uid);
    const reason = !wlEnabled
      ? "UID Whitelist OFF (Unrestricted)."
      : authorized
      ? "UID authorized by OnyxAuth."
      : "UID not whitelisted in OnyxAuth.";

    const ts = Math.floor(Date.now() / 1000);
    const sig = await signPayload(`UID|${ts}|${subj.id}|${uid}|${authorized ? "1" : "0"}`);

    await logAudit(env, {
      event: "CHECK_UID",
      actor: subj.id,
      uid,
      hwid: body.hwid || "",
      ip,
      status: authorized ? "ALLOW" : "BLOCK",
      detail: reason,
    });

    return jsonResponse({
      success: true,
      ts,
      sig,
      allowedUids,
      maxUids: subj.record.max_uids,
      uidWhitelistEnabled: wlEnabled,
      authorized,
      reason,
    });
  }

  if (path === "/api/v1/auth/report-uid-profile" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env);
    if (!subj) return jsonResponse({ success: false, error: "Active session token required." }, 401);

    const uid = cleanUid(String(body.uid || ""));
    if (!uid) return jsonResponse({ success: false, error: "Invalid UID." }, 400);
    const nickname = String(body.nickname || "").slice(0, 48);
    const region = String(body.region || "").slice(0, 12);

    await env.DB.prepare(
      "UPDATE uid_bindings SET nickname = ?, region = ?, updated_at = ? WHERE owner_type = ? AND owner_id = ? AND uid = ?"
    )
      .bind(nickname, region, Date.now(), subj.type, subj.id, uid)
      .run();

    await logAudit(env, {
      event: "UID_PROFILE",
      actor: subj.id,
      uid,
      ip,
      status: "OK",
      detail: `${nickname} (${region})`,
    });
    return jsonResponse({ success: true });
  }

  // ---------- PORTAL (AUTHENTICATED) ----------
  if (path === "/api/v1/portal/me" && request.method === "GET") {
    const subj = await resolveSession(request, {}, env, false);
    if (!subj) return jsonResponse({ success: false, error: "Unauthorized" }, 401);
    const bindings = await getUidBindings(env, subj.type, subj.id);
    return jsonResponse({
      success: true,
      type: subj.type,
      id: subj.id,
      role: subj.role,
      email: subj.record.email || "",
      hwid: subj.record.hwid || "",
      panel: subj.record.panel || DEFAULT_PANEL,
      licenseType: subj.record.license_type || "License",
      daysRemaining: computeDaysRemaining(subj.record.expires_at),
      maxUids: subj.record.max_uids,
      uidWhitelistEnabled: Boolean(subj.record.uid_whitelist_enabled),
      allowedUids: bindings.map((b) => b.uid),
      uidDetails: bindings,
    });
  }

  if (path === "/api/v1/portal/unbind-uid" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env, false);
    if (!subj) return jsonResponse({ success: false, error: "Active session required." }, 401);
    const uid = cleanUid(String(body.uid || ""));
    if (!uid) return jsonResponse({ success: false, error: "Valid UID required." }, 400);
    await env.DB.prepare("DELETE FROM uid_bindings WHERE owner_type = ? AND owner_id = ? AND uid = ?")
      .bind(subj.type, subj.id, uid)
      .run();
    const updated = await getUidBindings(env, subj.type, subj.id);
    await logAudit(env, { event: "UNBIND_UID", actor: subj.id, uid, ip, status: "OK" });
    return jsonResponse({ success: true, allowedUids: updated.map((b) => b.uid), uidDetails: updated });
  }

  if (path === "/api/v1/portal/link-account" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env, false);
    if (!subj || subj.type !== "key") return jsonResponse({ success: false, error: "License key session required." }, 401);
    const username = (body.username || "").trim();
    const password = body.password || "";
    if (username.length < 3 || password.length < 6) {
      return jsonResponse({ success: false, error: "Username (>=3) and password (>=6) required." }, 400);
    }
    const existing = await env.DB.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)").bind(username).first();
    if (existing) return jsonResponse({ success: false, error: "Username already taken." }, 409);

    const pwHash = await hashPassword(password);
    const lic = subj.record;
    await env.DB.prepare(
      `INSERT INTO users (username, email, password_hash, role, panel, hwid, license_key, license_type, expires_at, max_uids, uid_whitelist_enabled, banned, created_at)
       VALUES (?, ?, ?, 'user', ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
      .bind(
        username,
        username.includes("@") ? username.toLowerCase() : null,
        pwHash,
        lic.panel || DEFAULT_PANEL,
        lic.hwid || null,
        lic.license_key,
        lic.license_type || "License",
        lic.expires_at || null,
        lic.max_uids ?? 1,
        lic.uid_whitelist_enabled ?? 1,
        Date.now()
      )
      .run();
    await env.DB.prepare("UPDATE licenses SET bound_username = ? WHERE id = ?").bind(username, lic.id).run();
    // Mirror existing key UIDs to the linked user so both Key and User+Pass see identical UIDs
    const keyUids = await getUidBindings(env, "key", lic.license_key);
    const now = Date.now();
    for (const u of keyUids) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO uid_bindings (owner_type, owner_id, uid, nickname, region, created_at, updated_at) VALUES ('user', ?, ?, ?, ?, ?, ?)"
      )
        .bind(username, u.uid, u.nickname || "", u.region || "", now, now)
        .run();
    }
    await logAudit(env, { event: "LINK_ACCOUNT", actor: lic.license_key, ip, status: "OK", detail: username });
    return jsonResponse({ success: true, message: `Account '${username}' linked to license.` });
  }

  if (path === "/api/v1/portal/change-password" && request.method === "POST") {
    const body = await parseJson(request);
    const subj = await resolveSession(request, body, env, false);
    if (!subj || subj.type !== "user") return jsonResponse({ success: false, error: "User session required." }, 401);
    const currentPassword = body.currentPassword || "";
    const newPassword = body.newPassword || "";
    if (newPassword.length < 6) {
      return jsonResponse({ success: false, error: "New password must be at least 6 characters." }, 400);
    }
    if (!(await verifyPassword(currentPassword, subj.record.password_hash))) {
      return jsonResponse({ success: false, error: "Current password is incorrect." }, 403);
    }
    const newHash = await hashPassword(newPassword);
    await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(newHash, subj.record.id).run();
    await logAudit(env, { event: "CHANGE_PASSWORD", actor: subj.id, ip, status: "OK" });
    return jsonResponse({ success: true, message: "Password updated." });
  }

  // ---------- ADMIN / RESELLER ROUTES ----------
  if (path.startsWith("/api/v1/admin/")) {
    const subj = await resolveSession(request, {}, env, false);
    if (!subj || !["superadmin", "admin", "reseller"].includes(subj.role)) {
      return jsonResponse({ success: false, error: "Admin or Reseller privileges required." }, 403);
    }

    if (path === "/api/v1/admin/overview" && request.method === "GET") {
      const [keysRes, usersRes, uidsRes, hwidsRes, claimsRes, logsRes] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN banned = 0 THEN 1 ELSE 0 END) as active FROM licenses").first(),
        env.DB.prepare("SELECT COUNT(*) as total FROM users").first(),
        env.DB.prepare("SELECT COUNT(*) as total FROM uid_bindings").first(),
        env.DB.prepare("SELECT COUNT(*) as total FROM licenses WHERE hwid IS NOT NULL AND hwid != ''").first(),
        env.DB.prepare("SELECT COUNT(*) as total FROM claim_links").first(),
        env.DB.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 15").all(),
      ]);
      return jsonResponse({
        success: true,
        stats: {
          totalKeys: keysRes?.total || 0,
          activeKeys: keysRes?.active || 0,
          totalUsers: usersRes?.total || 0,
          totalUids: uidsRes?.total || 0,
          boundHwids: hwidsRes?.total || 0,
          totalClaims: claimsRes?.total || 0,
        },
        recentLogs: logsRes.results || [],
      });
    }

    if (path === "/api/v1/admin/keys" && request.method === "GET") {
      const rows = await env.DB.prepare(
        `SELECT l.*, (SELECT COUNT(*) FROM uid_bindings u WHERE u.owner_type = 'key' AND u.owner_id = l.license_key) as uid_count
         FROM licenses l ORDER BY l.id DESC LIMIT 200`
      ).all();
      return jsonResponse({ success: true, keys: rows.results || [] });
    }

    if (path === "/api/v1/admin/keys/generate" && request.method === "POST") {
      const body = await parseJson(request);
      const count = Math.min(Math.max(parseInt(body.count || 1, 10) || 1, 1), 50);
      const prefix = body.prefix || "ONYX";
      const durationDays = Math.max(parseInt(body.durationDays ?? 30, 10) || 0, 0);
      const maxUids = Math.max(parseInt(body.maxUids ?? 1, 10) || 0, 0);
      const wl = body.uidWhitelistEnabled === false ? 0 : 1;
      const hwidLock = body.hwidLock === false ? 0 : 1;
      const panel = (body.panel || DEFAULT_PANEL).trim();
      const note = String(body.note || "").slice(0, 120);
      const preUids = parseUidList(String(body.preBindUid || ""));
      const licenseType = durationDays === 0 ? "Lifetime" : `${durationDays} Days`;
      const now = Date.now();
      const generated = [];

      for (let i = 0; i < count; i++) {
        const k = generateLicenseKey(prefix);
        await env.DB.prepare(
          `INSERT INTO licenses (license_key, panel, license_type, duration_days, expires_at, hwid_lock, max_uids, uid_whitelist_enabled, banned, note, created_by, created_at)
           VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 0, ?, ?, ?)`
        )
          .bind(k, panel, licenseType, durationDays, hwidLock, maxUids, wl, note, subj.id, now)
          .run();
        for (const pUid of preUids) {
          await env.DB.prepare(
            "INSERT OR IGNORE INTO uid_bindings (owner_type, owner_id, uid, note, created_at, updated_at) VALUES ('key', ?, ?, ?, ?, ?)"
          ).bind(k, pUid, note, now, now).run();
        }
        generated.push(k);
      }

      await logAudit(env, { event: "KEYGEN", actor: subj.id, panel, ip, status: "OK", detail: `count=${count} type=${licenseType}` });
      return jsonResponse({ success: true, keys: generated });
    }

    if (path === "/api/v1/admin/keys/action" && request.method === "POST") {
      const body = await parseJson(request);
      const id = parseInt(body.id, 10);
      const action = body.action;
      if (!id || !action) return jsonResponse({ success: false, error: "Invalid request." }, 400);

      const lic = await env.DB.prepare("SELECT * FROM licenses WHERE id = ?").bind(id).first();
      if (!lic) return jsonResponse({ success: false, error: "Key not found." }, 404);

      if (action === "ban") {
        await env.DB.prepare("UPDATE licenses SET banned = 1 WHERE id = ?").bind(id).run();
      } else if (action === "unban") {
        await env.DB.prepare("UPDATE licenses SET banned = 0 WHERE id = ?").bind(id).run();
      } else if (action === "reset_hwid") {
        await env.DB.prepare("UPDATE licenses SET hwid = NULL WHERE id = ?").bind(id).run();
      } else if (action === "toggle_hwid_lock") {
        const cur = lic.hwid_lock === undefined || lic.hwid_lock === null ? 1 : lic.hwid_lock;
        await env.DB.prepare("UPDATE licenses SET hwid_lock = ? WHERE id = ?").bind(cur ? 0 : 1, id).run();
      } else if (action === "set_hwid") {
        const newHwid = String(body.hwid || "").trim();
        await env.DB.prepare("UPDATE licenses SET hwid = ? WHERE id = ?").bind(newHwid || null, id).run();
      } else if (action === "toggle_whitelist") {
        await env.DB.prepare("UPDATE licenses SET uid_whitelist_enabled = ? WHERE id = ?")
          .bind(lic.uid_whitelist_enabled ? 0 : 1, id)
          .run();
      } else if (action === "edit") {
        const maxUids = Math.max(parseInt(body.maxUids ?? lic.max_uids, 10) || 0, 0);
        const note = String(body.note ?? lic.note ?? "").slice(0, 120);
        const days = parseInt(body.durationDays ?? -1, 10);
        let exp = lic.expires_at;
        let ltype = lic.license_type;
        if (days === 0) { exp = null; ltype = "Lifetime"; }
        else if (days > 0) { exp = Date.now() + days * DAY_MS; ltype = `${days} Days`; }
        await env.DB.prepare("UPDATE licenses SET max_uids = ?, note = ?, expires_at = ?, license_type = ? WHERE id = ?")
          .bind(maxUids, note, exp, ltype, id)
          .run();
      } else if (action === "delete") {
        await env.DB.prepare("DELETE FROM uid_bindings WHERE owner_type = 'key' AND owner_id = ?").bind(lic.license_key).run();
        await env.DB.prepare("DELETE FROM licenses WHERE id = ?").bind(id).run();
      }
      await logAudit(env, { event: "ADMIN_KEY_" + action.toUpperCase(), actor: subj.id, ip, status: "OK", detail: lic.license_key });
      return jsonResponse({ success: true });
    }

    if (path === "/api/v1/admin/users" && request.method === "GET") {
      const rows = await env.DB.prepare(
        `SELECT id, username, email, role, panel, hwid, hwid_lock, license_key, license_type, expires_at, max_uids, uid_whitelist_enabled, banned, created_at, last_login_at,
         (SELECT COUNT(*) FROM uid_bindings u WHERE u.owner_type = 'user' AND u.owner_id = users.username) as uid_count
         FROM users ORDER BY id DESC LIMIT 200`
      ).all();
      return jsonResponse({ success: true, users: rows.results || [] });
    }

    if (path === "/api/v1/admin/users/create" && request.method === "POST") {
      const body = await parseJson(request);
      const emailRaw = (body.email || "").trim().toLowerCase();
      const username = (body.username || emailRaw || "").trim();
      const email = emailRaw || (username.includes("@") ? username.toLowerCase() : null);
      const password = body.password || "";
      const role = (body.role === "admin" || body.role === "reseller") && subj.role === "superadmin" ? body.role : "user";
      const durationDays = Math.max(parseInt(body.durationDays ?? 30, 10) || 0, 0);
      const maxUids = Math.max(parseInt(body.maxUids ?? 1, 10) || 0, 0);
      const wl = body.uidWhitelistEnabled === false ? 0 : 1;
      const hwidLock = body.hwidLock === false ? 0 : 1;
      const allowedHwid = String(body.hwid || "").trim() || null;
      const panel = (body.panel || DEFAULT_PANEL).trim();
      const preUids = parseUidList(String(body.preBindUid || ""));

      if (!username || password.length < 6) {
        return jsonResponse({ success: false, error: "Gmail/Username and password (>=6 chars) required." }, 400);
      }
      const pwHash = await hashPassword(password);
      const expiresAt = durationDays === 0 ? null : Date.now() + durationDays * DAY_MS;
      const licenseType = durationDays === 0 ? "Lifetime" : `${durationDays} Days`;

      try {
        const now = Date.now();
        await env.DB.prepare(
          `INSERT INTO users (username, email, password_hash, role, panel, hwid, hwid_lock, license_type, expires_at, max_uids, uid_whitelist_enabled, banned, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
          .bind(username, email, pwHash, role, panel, allowedHwid, hwidLock, licenseType, expiresAt, maxUids, wl, now)
          .run();
        for (const pUid of preUids) {
          await env.DB.prepare(
            "INSERT OR IGNORE INTO uid_bindings (owner_type, owner_id, uid, created_at, updated_at) VALUES ('user', ?, ?, ?, ?)"
          ).bind(username, pUid, now, now).run();
        }
      } catch (e) {
        return jsonResponse({ success: false, error: "Account or Gmail already exists." }, 409);
      }
      await logAudit(env, { event: "ADMIN_ALLOW_USER", actor: subj.id, ip, status: "OK", detail: email || username });
      return jsonResponse({ success: true });
    }

    if (path === "/api/v1/admin/users/action" && request.method === "POST") {
      const body = await parseJson(request);
      const id = parseInt(body.id, 10);
      const action = body.action;
      const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
      if (!user) return jsonResponse({ success: false, error: "User not found." }, 404);
      if (user.role === "superadmin" && (action === "ban" || action === "delete")) {
        return jsonResponse({ success: false, error: "Cannot ban or delete SuperAdmin." }, 403);
      }

      if (action === "ban") await env.DB.prepare("UPDATE users SET banned = 1 WHERE id = ?").bind(id).run();
      else if (action === "unban") await env.DB.prepare("UPDATE users SET banned = 0 WHERE id = ?").bind(id).run();
      else if (action === "reset_hwid") await env.DB.prepare("UPDATE users SET hwid = NULL WHERE id = ?").bind(id).run();
      else if (action === "toggle_hwid_lock") {
        const cur = user.hwid_lock === undefined || user.hwid_lock === null ? 1 : user.hwid_lock;
        await env.DB.prepare("UPDATE users SET hwid_lock = ? WHERE id = ?").bind(cur ? 0 : 1, id).run();
      } else if (action === "set_hwid") {
        const newHwid = String(body.hwid || "").trim();
        await env.DB.prepare("UPDATE users SET hwid = ? WHERE id = ?").bind(newHwid || null, id).run();
      } else if (action === "toggle_whitelist") {
        await env.DB.prepare("UPDATE users SET uid_whitelist_enabled = ? WHERE id = ?")
          .bind(user.uid_whitelist_enabled ? 0 : 1, id)
          .run();
      } else if (action === "edit") {
        const maxUids = Math.max(parseInt(body.maxUids ?? user.max_uids, 10) || 0, 0);
        const days = parseInt(body.durationDays ?? -1, 10);
        let exp = user.expires_at;
        let ltype = user.license_type;
        if (days === 0) { exp = null; ltype = "Lifetime"; }
        else if (days > 0) { exp = Date.now() + days * DAY_MS; ltype = `${days} Days`; }
        await env.DB.prepare("UPDATE users SET max_uids = ?, expires_at = ?, license_type = ? WHERE id = ?")
          .bind(maxUids, exp, ltype, id)
          .run();
      } else if (action === "delete") {
        await env.DB.prepare("DELETE FROM uid_bindings WHERE owner_type = 'user' AND owner_id = ?").bind(user.username).run();
        await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
      }
      await logAudit(env, { event: "ADMIN_USER_" + action.toUpperCase(), actor: subj.id, ip, status: "OK", detail: user.username });
      return jsonResponse({ success: true });
    }

    if (path === "/api/v1/admin/uids" && request.method === "GET") {
      const rows = await env.DB.prepare("SELECT * FROM uid_bindings ORDER BY id DESC LIMIT 300").all();
      return jsonResponse({ success: true, uids: rows.results || [] });
    }

    if (path === "/api/v1/admin/uids/manage" && request.method === "POST") {
      const body = await parseJson(request);
      if (body.action === "delete" && body.id) {
        await env.DB.prepare("DELETE FROM uid_bindings WHERE id = ?").bind(parseInt(body.id, 10)).run();
        return jsonResponse({ success: true });
      }
      if (body.action === "add") {
        const ownerType = ["user", "key", "direct"].includes(body.ownerType) ? body.ownerType : "key";
        const ownerId = ownerType === "direct" ? DEFAULT_PANEL : String(body.ownerId || "").trim();
        const uids = parseUidList(String(body.uid || ""));
        if (!ownerId || uids.length === 0) {
          return jsonResponse({ success: false, error: "Owner and at least one valid 5-20 digit UID required." }, 400);
        }
        const days = Math.max(parseInt(body.durationDays ?? 0, 10) || 0, 0);
        const expAt = days > 0 ? Date.now() + days * DAY_MS : null;
        const note = String(body.note || "").slice(0, 100);
        const now = Date.now();
        for (const uid of uids) {
          await env.DB.prepare(
            "INSERT OR REPLACE INTO uid_bindings (owner_type, owner_id, uid, nickname, region, expires_at, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
          )
            .bind(ownerType, ownerId, uid, String(body.nickname || ""), String(body.region || ""), expAt, note, now, now)
            .run();
        }
        return jsonResponse({ success: true, count: uids.length });
      }
      return jsonResponse({ success: false, error: "Unknown action." }, 400);
    }

    if (path === "/api/v1/admin/claims" && request.method === "GET") {
      const rows = await env.DB.prepare("SELECT * FROM claim_links ORDER BY id DESC LIMIT 100").all();
      return jsonResponse({ success: true, claims: rows.results || [] });
    }

    if (path === "/api/v1/admin/claims/create" && request.method === "POST") {
      const body = await parseJson(request);
      const title = String(body.title || "Promo Trial").trim().slice(0, 64);
      const durationDays = Math.max(parseInt(body.durationDays ?? 1, 10) || 1, 1);
      const maxClaims = Math.max(parseInt(body.maxClaims ?? 50, 10) || 0, 0);
      const wl = body.uidWhitelistEnabled === false ? 0 : 1;
      const hwidLock = body.hwidLock === false ? 0 : 1;
      const slug = toHex(crypto.getRandomValues(new Uint8Array(4))).toUpperCase();
      await env.DB.prepare(
        `INSERT INTO claim_links (slug, title, panel, duration_days, max_claims, claims_used, hwid_lock, uid_whitelist_enabled, active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, 1, ?, ?)`
      )
        .bind(slug, title, DEFAULT_PANEL, durationDays, maxClaims, hwidLock, wl, subj.id, Date.now())
        .run();
      await logAudit(env, { event: "CREATE_CLAIM", actor: subj.id, ip, status: "OK", detail: slug });
      return jsonResponse({ success: true, slug });
    }

    if (path === "/api/v1/admin/claims/action" && request.method === "POST") {
      const body = await parseJson(request);
      const id = parseInt(body.id, 10);
      if (!id) return jsonResponse({ success: false, error: "Invalid ID" }, 400);
      if (body.action === "delete") await env.DB.prepare("DELETE FROM claim_links WHERE id = ?").bind(id).run();
      else if (body.action === "toggle") await env.DB.prepare("UPDATE claim_links SET active = 1 - active WHERE id = ?").bind(id).run();
      return jsonResponse({ success: true });
    }

    if (path === "/api/v1/admin/logs" && request.method === "GET") {
      const rows = await env.DB.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200").all();
      return jsonResponse({ success: true, logs: rows.results || [] });
    }
  }

  return jsonResponse({ success: false, error: "Endpoint not found." }, 404);
}
