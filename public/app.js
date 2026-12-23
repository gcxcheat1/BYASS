// ONYX CORE — Hardened OnyxAuth Console + ParticleRays + xenomods.bond Feature Parity

const API_BASE = "";
const state = {
  token: localStorage.getItem("onyx_token") || "",
  me: null,
  activeTab: "overview",
  counts: { keys: 0, users: 0, uids: 0, claims: 0, logs: 0 },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function toast(msg, isErr = false) {
  const el = document.createElement("div");
  el.className = "toast" + (isErr ? " err" : "");
  el.textContent = msg;
  $("#toast-root").appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function api(path, opts = {}) {
  const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  const res = await fetch(API_BASE + path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDate(ms) {
  if (!ms) return "—";
  return new Date(Number(ms)).toLocaleString();
}

// ---------- Auto-Logo Generator ----------
function buildAutoLogoHtml(identifier, email = "", role = "user", small = false) {
  const idStr = String(identifier || email || "OX").trim();
  const clean = idStr.replace(/@.*/, "").replace(/[^a-zA-Z0-9]/g, "");
  const initials = (clean.slice(0, 2) || "OX").toUpperCase();
  const isGmail = idStr.toLowerCase().endsWith("@gmail.com") || String(email).toLowerCase().endsWith("@gmail.com");
  const isAdmin = role === "superadmin" || role === "admin";
  let hash = 0;
  for (let i = 0; i < idStr.length; i++) hash = ((hash << 5) - hash + idStr.charCodeAt(i)) | 0;
  const angle = Math.abs(hash) % 360;

  return `
    <div class="auto-logo ${small ? "auto-logo-sm" : ""}" title="${escapeHtml(idStr)}">
      <svg viewBox="0 0 36 36" width="100%" height="100%">
        <defs>
          <linearGradient id="g${Math.abs(hash)}" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(${angle} .5 .5)">
            <stop offset="0%" stop-color="#0096ff" stop-opacity="${isAdmin ? "0.75" : "0.45"}" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0.25" />
          </linearGradient>
        </defs>
        <circle cx="18" cy="18" r="16" fill="none" stroke="url(#g${Math.abs(hash)})" stroke-width="1.5" />
        <text x="18" y="21.5" text-anchor="middle" fill="#ffffff" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">${escapeHtml(initials)}</text>
      </svg>
      ${isGmail ? `<span class="gmail-dot" title="Verified Gmail">G</span>` : ""}
    </div>
  `;
}

// ---------- Halftone Dot-Matrix Cat / Core Canvas ----------
function initDotMatrix() {
  const canvas = $("#dot-matrix-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let w = 0, h = 0, mx = 0.5, my = 0.5, t = 0;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    w = canvas.width = Math.max(rect.width, 300);
    h = canvas.height = Math.max(rect.height, 240);
  }
  resize();
  window.addEventListener("resize", resize);
  canvas.parentElement.addEventListener("mousemove", (e) => {
    const r = canvas.getBoundingClientRect();
    mx = (e.clientX - r.left) / r.width;
    my = (e.clientY - r.top) / r.height;
  });

  function catDensity(nx, ny) {
    const head = Math.hypot(nx * 1.05, (ny - 0.12) * 1.15);
    let d = head < 0.54 ? 1 - head / 0.54 : 0;
    if (ny < -0.1 && ny > -0.78 && nx < -0.08 && nx > -0.58) {
      const slopeL = (ny + 0.78) / 0.68;
      const cx = -0.44 + slopeL * 0.12;
      if (Math.abs(nx - cx) < 0.18 * slopeL + 0.04) d = Math.max(d, 0.75);
    }
    if (ny < -0.1 && ny > -0.78 && nx > 0.08 && nx < 0.58) {
      const slopeR = (ny + 0.78) / 0.68;
      const cx = 0.44 - slopeR * 0.12;
      if (Math.abs(nx - cx) < 0.18 * slopeR + 0.04) d = Math.max(d, 0.75);
    }
    if (ny > 0.35 && Math.abs(nx) < 0.62) {
      const torso = 1 - Math.abs(nx) / 0.62;
      d = Math.max(d, torso * 0.65);
    }
    const eyeL = Math.hypot(nx + 0.2, ny - 0.05);
    const eyeR = Math.hypot(nx - 0.2, ny - 0.05);
    if (eyeL < 0.065 || eyeR < 0.065) d = 0.12;
    return Math.min(1, Math.max(0, d));
  }

  function frame() {
    t += 0.025;
    ctx.clearRect(0, 0, w, h);
    const step = 9;
    const ox = (mx - 0.5) * 14;
    const oy = (my - 0.5) * 14;
    for (let y = step; y < h; y += step) {
      for (let x = step; x < w; x += step) {
        const nx = (x - w * 0.52 + ox) / (Math.min(w, h) * 0.42);
        const ny = (y - h * 0.52 + oy) / (Math.min(w, h) * 0.42);
        const sil = catDensity(nx, ny);
        const wave = 0.5 + 0.5 * Math.sin(nx * 4.5 - t + Math.cos(ny * 3.5 + t * 0.7));
        const alpha = sil > 0.05 ? 0.16 + sil * 0.58 * (0.75 + 0.25 * wave) : 0.03 + 0.04 * wave;
        const r = sil > 0.05 ? 1.1 + sil * 1.9 : 0.8;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    requestAnimationFrame(frame);
  }
  frame();
}

// ---------- Public Claim Page (?claim=CODE) ----------
async function handleClaimRoute(code) {
  $("#auth-view").classList.add("hidden");
  $("#dash-view").classList.add("hidden");
  $("#claim-view").classList.remove("hidden");
  try {
    const res = await api(`/api/v1/public/claim?code=${encodeURIComponent(code)}`);
    const c = res.claim;
    $("#claim-title").textContent = c.title;
    $("#claim-sub").textContent = `${c.duration_days} Day Trial • ${c.panel} • ${c.max_claims ? (c.max_claims - c.claims_used) + " left" : "Unlimited"}`;
    $("#btn-claim-now").onclick = async () => {
      $("#btn-claim-now").disabled = true;
      try {
        const claimed = await api("/api/v1/public/claim", { method: "POST", body: { code } });
        $("#claim-result").innerHTML = `<div class="badge ok mono" style="padding:12px 16px;font-size:14px;cursor:pointer" onclick="copyText('${escapeHtml(claimed.key)}')">${escapeHtml(claimed.key)} (Click to Copy)</div>`;
        toast("Trial key claimed!");
      } catch (err) {
        $("#claim-result").innerHTML = `<p style="color:#fca5a5;font-size:12.5px">${escapeHtml(err.message)}</p>`;
      } finally {
        $("#btn-claim-now").disabled = false;
      }
    };
  } catch (err) {
    $("#claim-sub").textContent = err.message;
    $("#btn-claim-now").classList.add("hidden");
  }
}

// ---------- Auth UI Logic ----------
function setAuthMode(mode) {
  const tabs = $$(".mode-tab");
  const idx = tabs.findIndex((b) => b.dataset.mode === mode);
  tabs.forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("#mode-indicator").style.transform = `translateX(${idx * 100}%)`;
  $$(".auth-form").forEach((f) => f.classList.remove("active"));
  $(`#form-${mode}`).classList.add("active");
  const titles = {
    login: ["Sign In", "Continue with an Admin-allowed Gmail or Account"],
    key: ["License Key", "Authenticate with a single OnyxAuth key"],
  };
  $("#auth-title").textContent = titles[mode][0];
  $("#auth-subtitle").textContent = titles[mode][1];
  $("#auth-feedback").textContent = "";
}

function showAuthFeedback(msg, isErr) {
  const el = $("#auth-feedback");
  el.textContent = msg;
  el.className = "auth-feedback " + (isErr ? "error" : "ok");
}

function updateLoginPreview() {
  const val = $("#login-user").value.trim();
  const logoWrap = $("#login-preview-logo");
  if (val.length >= 2) {
    logoWrap.classList.remove("hidden");
    logoWrap.innerHTML = buildAutoLogoHtml(val, val.includes("@") ? val : "", "user");
  } else {
    logoWrap.classList.add("hidden");
  }
}

function setupAuthEvents() {
  $$(".mode-tab").forEach((btn) => btn.addEventListener("click", () => setAuthMode(btn.dataset.mode)));
  $$(".eye-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById(btn.dataset.toggle);
      inp.type = inp.type === "password" ? "text" : "password";
    });
  });

  const savedEmail = localStorage.getItem("onyx_saved_email");
  if (savedEmail) {
    $("#login-user").value = savedEmail;
    updateLoginPreview();
  }
  $("#login-user").addEventListener("input", updateLoginPreview);

  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#btn-login");
    btn.disabled = true;
    const userVal = $("#login-user").value.trim();
    try {
      const res = await api("/api/v1/auth/login", {
        method: "POST",
        body: { username: userVal, password: $("#login-pass").value, hwid: "WEB-PORTAL" },
      });
      state.token = res.token;
      if ($("#remember-session").checked) {
        localStorage.setItem("onyx_token", res.token);
        localStorage.setItem("onyx_saved_email", userVal);
      } else {
        localStorage.removeItem("onyx_token");
        localStorage.removeItem("onyx_saved_email");
      }
      toast("Welcome to ONYX CORE");
      await enterDashboard();
    } catch (err) {
      showAuthFeedback(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("#form-key").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#btn-key");
    btn.disabled = true;
    try {
      const res = await api("/api/v1/auth/key-login", {
        method: "POST",
        body: { key: $("#key-input").value.trim(), hwid: "WEB-PORTAL" },
      });
      state.token = res.token;
      localStorage.setItem("onyx_token", res.token);
      toast("License authenticated");
      await enterDashboard();
    } catch (err) {
      showAuthFeedback(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $("#btn-logout").addEventListener("click", () => {
    state.token = "";
    state.me = null;
    localStorage.removeItem("onyx_token");
    $("#dash-view").classList.add("hidden");
    $("#auth-view").classList.remove("hidden");
  });

  $("#btn-sync-data").addEventListener("click", () => {
    toast("Syncing with ONYX CORE Edge...");
    switchDashTab(state.activeTab);
  });
}

// ---------- Sidebar Console ----------
async function enterDashboard() {
  try {
    const me = await api("/api/v1/portal/me");
    state.me = me;
    $("#auth-view").classList.add("hidden");
    $("#dash-view").classList.remove("hidden");
    $("#nav-user").textContent = me.id;
    $("#nav-role").textContent = me.role.toUpperCase();
    $("#nav-avatar").outerHTML = `<div id="nav-avatar">${buildAutoLogoHtml(me.id, me.email, me.role)}</div>`;

    const isAdmin = ["superadmin", "admin", "reseller"].includes(me.role);
    if (isAdmin) {
      const ov = await api("/api/v1/admin/overview").catch(() => null);
      if (ov?.stats) {
        state.counts = {
          keys: ov.stats.totalKeys,
          users: ov.stats.totalUsers,
          uids: ov.stats.totalUids,
          claims: ov.stats.totalClaims || 0,
          logs: (ov.recentLogs || []).length,
        };
      }
    }

    const tabs = isAdmin
      ? [
          { id: "overview", label: "Overview", count: "" },
          { id: "keys", label: "Create Key", count: state.counts.keys },
          { id: "users", label: "Create User", count: state.counts.users },
          { id: "uids", label: "UID Whitelist", count: state.counts.uids },
          { id: "claims", label: "Free Claim Links", count: state.counts.claims },
          { id: "logs", label: "Portal Login Log", count: state.counts.logs },
          { id: "settings", label: "Settings & API", count: "" },
        ]
      : [
          { id: "license", label: "My License", count: me.allowedUids.length },
          { id: "settings", label: "Settings & API", count: "" },
        ];

    const nav = $("#dash-tabs");
    nav.innerHTML = tabs
      .map(
        (t, i) => `
      <button type="button" class="side-tab ${i === 0 ? "active" : ""}" data-tab="${t.id}">
        <span>${t.label}</span>
        ${t.count !== "" ? `<span class="side-count">${t.count}</span>` : ""}
      </button>`
      )
      .join("");

    $$(".side-tab").forEach((b) => b.addEventListener("click", () => switchDashTab(b.dataset.tab)));
    switchDashTab(tabs[0].id);
  } catch (err) {
    state.token = "";
    localStorage.removeItem("onyx_token");
    $("#dash-view").classList.add("hidden");
    $("#auth-view").classList.remove("hidden");
  }
}

window.switchDashTab = async function (tabId) {
  state.activeTab = tabId;
  $$(".side-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  const titles = {
    overview: "OnyxAuth / Partner Overview",
    keys: "OnyxAuth / Create & Manage License Keys",
    users: "OnyxAuth / Create & Manage Customer Users",
    uids: "OnyxAuth / UID Whitelist Management",
    claims: "OnyxAuth / Free Claim Links (Dispenser)",
    logs: "OnyxAuth / Portal Login Log",
    license: "OnyxAuth / My License & UID Binding",
    settings: "OnyxAuth / Settings & API",
  };
  $("#dash-crumb").textContent = titles[tabId] || "OnyxAuth";

  const root = $("#dash-content");
  root.innerHTML = `<div class="glass-card"><p class="hint-text">Loading...</p></div>`;

  try {
    if (tabId === "overview") await renderOverview(root);
    else if (tabId === "keys") await renderKeys(root);
    else if (tabId === "users") await renderUsers(root);
    else if (tabId === "uids") await renderUids(root);
    else if (tabId === "claims") await renderClaims(root);
    else if (tabId === "logs") await renderLogs(root);
    else if (tabId === "license") await renderMyLicense(root);
    else if (tabId === "settings") await renderSettings(root);
  } catch (err) {
    root.innerHTML = `<div class="glass-card"><p style="color:#fca5a5">${escapeHtml(err.message)}</p></div>`;
  }
};

async function renderOverview(root) {
  const data = await api("/api/v1/admin/overview");
  const s = data.stats;
  root.innerHTML = `
    <div class="stats-grid">
      <div class="glass-card"><div class="stat-label">Issued Keys</div><div class="stat-value">${s.totalKeys}</div><div class="stat-sub">${s.activeKeys} active</div></div>
      <div class="glass-card"><div class="stat-label">Users Created</div><div class="stat-value">${s.totalUsers}</div><div class="stat-sub">Customer EXE logins</div></div>
      <div class="glass-card"><div class="stat-label">Bound UIDs</div><div class="stat-value">${s.totalUids}</div><div class="stat-sub">Active bypass whitelist</div></div>
      <div class="glass-card"><div class="stat-label">Claim Links</div><div class="stat-value">${s.totalClaims || 0}</div><div class="stat-sub">1-click promo dispensers</div></div>
    </div>

    <div class="split-2" style="margin-bottom:16px">
      <div class="glass-card">
        <div class="card-title"><span>My Assigned Allowed Panels</span><span class="badge ok">SCOPE LOCKED</span></div>
        <div class="badge ok" style="padding:10px 14px;width:100%;display:flex;justify-content:space-between">
          <span>ONYX CORE</span>
          <span>ALLOWED</span>
        </div>
      </div>
      <div class="glass-card">
        <div class="card-title"><span>Quick Actions</span></div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button class="quick-action" onclick="switchDashTab('keys')"><span>Generate License Keys</span><span>&rarr;</span></button>
          <button class="quick-action" onclick="switchDashTab('users')"><span>Create Customer User</span><span>&rarr;</span></button>
          <button class="quick-action" onclick="switchDashTab('uids')"><span>Manage UID Whitelist</span><span>&rarr;</span></button>
          <button class="quick-action" onclick="switchDashTab('claims')"><span>Free Claim Links</span><span>&rarr;</span></button>
        </div>
      </div>
    </div>
  `;
}

async function renderKeys(root) {
  const data = await api("/api/v1/admin/keys");
  root.innerHTML = `
    <div class="split-2">
      <div class="glass-card">
        <div class="card-head-row">
          <div>
            <div class="eyebrow eyebrow-blue">LICENSE DISPENSER</div>
            <div class="card-h2">Generate License Keys</div>
          </div>
          <span class="unlimited-pill">&infin; Unlimited</span>
        </div>
        <form id="keygen-form" style="display:flex;flex-direction:column;gap:12px">
          <div class="form-grid">
            <div><label class="stat-label">QUANTITY (1-50)</label><input class="input-box mono" id="kg-count" type="number" min="1" max="50" value="1" /></div>
            <div><label class="stat-label">DURATION TIER</label>
              <select class="select-box" id="kg-days">
                <option value="1">1 Day</option>
                <option value="7">7 Days</option>
                <option value="30" selected>30 Days</option>
                <option value="90">90 Days</option>
                <option value="0">Lifetime</option>
              </select>
            </div>
          </div>
          <div>
            <label class="stat-label" style="display:block;margin-bottom:6px">TARGET PANEL(S) (YOUR ASSIGNED SCOPE)</label>
            <div class="panel-scope-box">
              <label class="panel-pill-check"><input type="checkbox" checked disabled /><span>ONYX CORE</span></label>
            </div>
          </div>
          <div class="form-grid">
            <label class="toggle-tile"><span>HWID Lock</span><input type="checkbox" id="kg-hwidlock" checked /></label>
            <label class="toggle-tile teal"><span>UID Whitelist ON</span><input type="checkbox" id="kg-wl" checked /></label>
          </div>
          <div class="prebind-box">
            <div class="form-grid">
              <div><label class="stat-label">OPTIONAL PRE-BIND GAME UID(S)</label><input class="input-box mono" id="kg-preuid" placeholder="e.g. 1234567890" /></div>
              <div><label class="stat-label">UID SLOTS</label><input class="input-box mono" id="kg-maxuids" type="number" min="0" value="1" /></div>
            </div>
          </div>
          <div class="form-grid">
            <div><label class="stat-label">PREFIX</label><input class="input-box mono" id="kg-prefix" value="ONYX" /></div>
            <div><label class="stat-label">NOTE (OPTIONAL)</label><input class="input-box" id="kg-note" placeholder="Customer tag / order note" /></div>
          </div>
          <button type="submit" class="btn-blue">&#9889; GENERATE LICENSE KEY(S)</button>
        </form>
        <div id="kg-output"></div>
      </div>

      <div class="glass-card">
        <div class="card-title">
          <div>
            <div style="font-size:16px;font-weight:700">Issued License Keys</div>
            <div style="font-size:11.5px;color:var(--text-muted);font-weight:400">All license keys created under your OnyxAuth console.</div>
          </div>
          <input id="key-search" class="input-box" style="max-width:220px;padding:7px 12px" placeholder="Search key, panel, user..." />
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>LICENSE KEY</th><th>PANEL &amp; TIER</th><th>STATUS</th><th>UID MODE</th><th>DELIVER</th></tr></thead>
            <tbody id="keys-tbody">
              ${data.keys.map((k) => {
                const hl = k.hwid_lock === undefined || k.hwid_lock === null ? 1 : k.hwid_lock;
                const isUnused = !k.last_used_at && !k.hwid;
                const statusHtml = k.banned
                  ? `<span class="status-pill ban">BANNED</span>`
                  : isUnused
                  ? `<span class="status-pill unused">UNUSED</span>`
                  : `<span class="status-pill active">USED: ${escapeHtml(k.bound_username || "Active")}</span>`;
                const hwidBadge = k.hwid
                  ? `<span class="hwid-bound">BOUND</span>`
                  : `<span class="hwid-open">${hl ? "OPEN" : "ANY PC"}</span>`;
                const expText = k.expires_at ? new Date(Number(k.expires_at)).toLocaleDateString() : (k.duration_days > 0 ? `${k.duration_days}d on redeem` : "Lifetime");
                return `
                <tr data-search="${escapeHtml((k.license_key + " " + (k.note || "") + " " + (k.hwid || "") + " " + (k.bound_username || "")).toLowerCase())}">
                  <td>
                    <div class="mono" style="font-weight:600;display:flex;align-items:center;gap:6px">
                      <span>${escapeHtml(k.license_key)}</span>
                      <button class="icon-btn" title="Copy Key" onclick="copyText('${escapeHtml(k.license_key)}')">&#128203;</button>
                    </div>
                    <div style="font-size:11px;color:var(--text-muted)">${new Date(Number(k.created_at)).toLocaleDateString()} &bull; HWID: ${hwidBadge}</div>
                  </td>
                  <td>
                    <div style="font-size:12px;font-weight:600">${escapeHtml((k.panel === "Rich Eagle UID bypass" || !k.panel) ? "ONYX CORE" : k.panel)}</div>
                    <div style="font-size:11px;color:#fbbf24">${escapeHtml(k.license_type)} &bull; ${escapeHtml(expText)}</div>
                  </td>
                  <td>${statusHtml}</td>
                  <td>
                    <div><span class="wl-pill ${k.uid_whitelist_enabled ? "" : "off"}">WL: ${k.uid_whitelist_enabled ? "ON" : "OFF"}</span></div>
                    <div><span class="panel-count-pill">ONYX CORE: ${k.uid_count}/${k.max_uids === 0 ? "&infin;" : k.max_uids}</span></div>
                  </td>
                  <td>
                    <div class="icon-actions">
                      <button class="icon-btn blue" title="Reset / Allow PC HWID" onclick="setKeyHwid(${k.id},'${escapeHtml(k.hwid || "")}')">&#128187;</button>
                      <button class="icon-btn green" title="Edit / Extend Key" onclick="editKeyPrompt(${k.id},${k.max_uids},'${escapeHtml(k.note || "")}')">&#9201;</button>
                      <button class="icon-btn amber" title="${k.banned ? "Unban" : "Pause / Ban"}" onclick="keyAction(${k.id},'${k.banned ? "unban" : "ban"}')">${k.banned ? "&#9654;" : "&#9208;"}</button>
                      <button class="icon-btn teal" title="Copy Delivery Message" onclick="deliverKey('${escapeHtml(k.license_key)}','${escapeHtml(k.license_type)}')">&#128172;</button>
                      <button class="icon-btn red" title="Delete Key" onclick="keyAction(${k.id},'delete')">&#128465;</button>
                    </div>
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  $("#key-search").addEventListener("input", (e) => {
    const q = e.target.value.toLowerCase();
    $$("#keys-tbody tr").forEach((tr) => { tr.style.display = tr.dataset.search.includes(q) ? "" : "none"; });
  });

  $("#keygen-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/v1/admin/keys/generate", {
        method: "POST",
        body: {
          prefix: $("#kg-prefix").value.trim(),
          count: parseInt($("#kg-count").value, 10),
          durationDays: parseInt($("#kg-days").value, 10),
          maxUids: parseInt($("#kg-maxuids").value, 10),
          hwidLock: $("#kg-hwidlock").checked,
          uidWhitelistEnabled: $("#kg-wl").checked,
          preBindUid: $("#kg-preuid").value.trim(),
          note: $("#kg-note").value.trim(),
        },
      });
      toast(`Generated ${res.keys.length} key(s)`);
      await renderKeys(root);
      $("#kg-output").innerHTML = `
        <div class="gen-success-box">
          <div class="gen-success-head">
            <span>&#10004; Generated Successfully</span>
            <button type="button" class="copy-all-btn" onclick="copyText(document.getElementById('kg-gen-ta').value)">Copy All</button>
          </div>
          <textarea id="kg-gen-ta" class="gen-textarea" readonly>${escapeHtml(res.keys.join("\n"))}</textarea>
        </div>`;
    } catch (err) { toast(err.message, true); }
  });
}

window.deliverKey = async (key, tier) => {
  const msg = `ONYX CORE — License Delivery\nKey: ${key}\nPlan: ${tier}\nPortal: https://uidonyx.pages.dev\nLoader: ONYX CORE.exe`;
  await navigator.clipboard.writeText(msg);
  toast("Delivery message copied!");
};

window.setKeyHwid = async (id, cur) => {
  const val = prompt("Enter PC HWID to allow (leave blank to unbind):", cur);
  if (val === null) return;
  try {
    await api("/api/v1/admin/keys/action", { method: "POST", body: { id, action: "set_hwid", hwid: val.trim() } });
    toast("PC HWID updated");
    await switchDashTab("keys");
  } catch (err) { toast(err.message, true); }
};

window.editKeyPrompt = async (id, curMax, curNote) => {
  const days = prompt("New duration in days (0 = Lifetime, leave empty to keep):", "");
  if (days === null) return;
  const maxUids = prompt("Max UIDs (0 = Unlimited):", String(curMax));
  if (maxUids === null) return;
  const note = prompt("Note:", curNote);
  if (note === null) return;
  try {
    await api("/api/v1/admin/keys/action", {
      method: "POST",
      body: { id, action: "edit", durationDays: days === "" ? -1 : parseInt(days, 10), maxUids: parseInt(maxUids, 10), note },
    });
    toast("Key updated");
    await switchDashTab("keys");
  } catch (err) { toast(err.message, true); }
};

window.copyText = async (txt) => {
  await navigator.clipboard.writeText(txt);
  toast("Copied to clipboard");
};

window.keyAction = async (id, action) => {
  try {
    await api("/api/v1/admin/keys/action", { method: "POST", body: { id, action } });
    toast(`Key ${action} complete`);
    await switchDashTab("keys");
  } catch (err) { toast(err.message, true); }
};

async function renderUsers(root) {
  const data = await api("/api/v1/admin/users");
  const isSuper = state.me?.role === "superadmin";
  root.innerHTML = `
    <div class="split-2">
      <div class="glass-card">
        <div class="card-head-row">
          <div>
            <div class="eyebrow eyebrow-amber">EXE CUSTOMER ACCOUNT</div>
            <div class="card-h2">Create User Login</div>
          </div>
          <span class="unlimited-pill">&infin; Unlimited</span>
        </div>
        <form id="user-create-form" style="display:flex;flex-direction:column;gap:12px">
          <div><label class="stat-label">CUSTOMER USERNAME OR GMAIL</label><input class="input-box" id="uc-email" placeholder="e.g. client_rahim or client@gmail.com" required /></div>
          <div><label class="stat-label">CUSTOMER PASSWORD</label>
            <div style="display:flex;gap:6px">
              <input class="input-box" id="uc-pass" placeholder="Password for EXE login" required />
              <button type="button" class="btn-sm" title="Generate Random Password" onclick="document.getElementById('uc-pass').value='Onyx'+Math.random().toString(36).slice(2,8)">&#127922;</button>
            </div>
          </div>
          <div><label class="stat-label">SUBSCRIPTION TIER</label>
            <select class="select-box" id="uc-days">
              <option value="1">1 Day</option>
              <option value="7">7 Days</option>
              <option value="30" selected>30 Days</option>
              <option value="90">90 Days</option>
              <option value="0">Lifetime</option>
            </select>
          </div>
          <div>
            <label class="stat-label" style="display:block;margin-bottom:6px">ALLOWED PANEL(S) (YOUR ASSIGNED SCOPE)</label>
            <div class="panel-scope-box">
              <label class="panel-pill-check"><input type="checkbox" checked disabled /><span>ONYX CORE</span></label>
            </div>
          </div>
          ${isSuper ? `<div><label class="stat-label">ACCOUNT ROLE</label><select class="select-box" id="uc-role"><option value="user" selected>Customer User</option><option value="reseller">Reseller / Partner</option></select></div>` : ""}
          <div class="form-grid">
            <label class="toggle-tile"><span>HWID Lock</span><input type="checkbox" id="uc-hwidlock" checked /></label>
            <label class="toggle-tile teal"><span>UID Whitelist ON</span><input type="checkbox" id="uc-wl" checked /></label>
          </div>
          <div class="prebind-box">
            <div class="form-grid">
              <div><label class="stat-label">OPTIONAL PRE-BIND GAME UID(S)</label><input class="input-box mono" id="uc-preuid" placeholder="e.g. 1234567890" /></div>
              <div><label class="stat-label">UID SLOTS</label><input class="input-box mono" id="uc-maxuids" type="number" min="0" value="1" /></div>
            </div>
          </div>
          <div><label class="stat-label">ALLOW SPECIFIC PC HWID (OPTIONAL)</label><input class="input-box mono" id="uc-hwid" placeholder="e.g. XENO-... (auto-binds if empty)" /></div>
          <button type="submit" class="btn-amber">&#128100; CREATE CUSTOMER USER</button>
        </form>
      </div>

      <div class="glass-card">
        <div class="card-title">
          <span>My Users &amp; Customers (${data.users.length})</span>
          <input id="user-search" class="input-box" style="max-width:210px;padding:6px 10px" placeholder="Search user, hwid..." />
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Logo</th><th>User &amp; Plan</th><th>HWID / PC</th><th>UID Control</th><th>Actions</th></tr></thead>
            <tbody id="users-tbody">
              ${data.users.map((u) => {
                const hl = u.hwid_lock === undefined || u.hwid_lock === null ? 1 : u.hwid_lock;
                return `
                <tr data-search="${escapeHtml((u.username + " " + (u.email || "") + " " + (u.hwid || "")).toLowerCase())}">
                  <td>${buildAutoLogoHtml(u.username, u.email, u.role, true)}</td>
                  <td><div class="mono">${escapeHtml(u.username)}</div><div style="font-size:11px;color:var(--text-muted)">${escapeHtml(u.role)} &middot; ${escapeHtml(u.license_type)}</div></td>
                  <td><div class="mono" style="font-size:11px">${escapeHtml(u.hwid ? u.hwid.slice(0, 16) : "Unbound")}</div><span class="badge">${hl ? "HWID: LOCKED" : "HWID: ANY PC"}</span></td>
                  <td><span class="badge">${u.uid_whitelist_enabled ? "WL: ON" : "WL: OFF"} (${u.uid_count}/${u.max_uids === 0 ? "∞" : u.max_uids})</span></td>
                  <td class="actions-row">
                    <button class="btn-sm" onclick="setUserHwid(${u.id},'${escapeHtml(u.hwid || "")}')">Allow PC</button>
                    <button class="btn-sm" onclick="userAction(${u.id},'reset_hwid')">Reset HWID</button>
                    <button class="btn-sm" onclick="userAction(${u.id},'toggle_hwid_lock')">Lock</button>
                    <button class="btn-sm" onclick="userAction(${u.id},'toggle_whitelist')">WL</button>
                    <button class="btn-sm" onclick="editUserPrompt(${u.id},${u.max_uids})">Edit</button>
                    ${u.role !== "superadmin" ? `<button class="btn-sm" onclick="userAction(${u.id},'${u.banned ? "unban" : "ban"}')">${u.banned ? "Unban" : "Ban"}</button><button class="btn-sm danger" onclick="userAction(${u.id},'delete')">Del</button>` : ""}
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  $("#user-search").addEventListener("input", (e) => {
    const q = e.target.value.toLowerCase();
    $$("#users-tbody tr").forEach((tr) => { tr.style.display = tr.dataset.search.includes(q) ? "" : "none"; });
  });

  $("#user-create-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const val = $("#uc-email").value.trim();
      await api("/api/v1/admin/users/create", {
        method: "POST",
        body: {
          username: val,
          email: val.includes("@") ? val : "",
          password: $("#uc-pass").value,
          role: $("#uc-role") ? $("#uc-role").value : "user",
          durationDays: parseInt($("#uc-days").value, 10),
          maxUids: parseInt($("#uc-maxuids").value, 10),
          hwidLock: $("#uc-hwidlock").checked,
          uidWhitelistEnabled: $("#uc-wl").checked,
          hwid: $("#uc-hwid").value.trim(),
          preBindUid: $("#uc-preuid").value.trim(),
        },
      });
      toast("Customer user created");
      await switchDashTab("users");
    } catch (err) { toast(err.message, true); }
  });
}

window.setUserHwid = async (id, cur) => {
  const val = prompt("Enter PC HWID to allow (leave blank to unbind):", cur);
  if (val === null) return;
  try {
    await api("/api/v1/admin/users/action", { method: "POST", body: { id, action: "set_hwid", hwid: val.trim() } });
    toast("PC HWID updated");
    await switchDashTab("users");
  } catch (err) { toast(err.message, true); }
};

window.editUserPrompt = async (id, curMax) => {
  const days = prompt("New duration in days (0 = Lifetime, leave empty to keep):", "");
  if (days === null) return;
  const maxUids = prompt("Max UIDs (0 = Unlimited):", String(curMax));
  if (maxUids === null) return;
  try {
    await api("/api/v1/admin/users/action", {
      method: "POST",
      body: { id, action: "edit", durationDays: days === "" ? -1 : parseInt(days, 10), maxUids: parseInt(maxUids, 10) },
    });
    toast("User updated");
    await switchDashTab("users");
  } catch (err) { toast(err.message, true); }
};

window.userAction = async (id, action) => {
  try {
    await api("/api/v1/admin/users/action", { method: "POST", body: { id, action } });
    toast(`User ${action} complete`);
    await switchDashTab("users");
  } catch (err) { toast(err.message, true); }
};

async function renderUids(root) {
  const data = await api("/api/v1/admin/uids");
  const uids = data.uids || [];
  const directCount = uids.filter((u) => u.owner_type === "direct").length;
  const userCount = uids.filter((u) => u.owner_type === "user").length;
  const keyCount = uids.filter((u) => u.owner_type === "key").length;
  root.innerHTML = `
    <div class="stats-grid">
      <div class="glass-card"><div class="stat-label">My Total UIDs</div><div class="stat-value">${uids.length}</div></div>
      <div class="glass-card"><div class="stat-label">Direct UIDs</div><div class="stat-value">${directCount}</div></div>
      <div class="glass-card"><div class="stat-label">User Bound</div><div class="stat-value">${userCount}</div></div>
      <div class="glass-card"><div class="stat-label">Key Bound</div><div class="stat-value">${keyCount}</div></div>
    </div>
    <div class="split-2">
      <div class="glass-card">
        <div class="card-title"><span>Add / Bind Game UID</span></div>
        <form id="uid-add-form" style="display:flex;flex-direction:column;gap:12px">
          <div><label class="stat-label">Target Assignment</label>
            <select class="select-box" id="ua-type" onchange="document.getElementById('ua-owner-wrap').style.display=this.value==='direct'?'none':'block'">
              <option value="direct">My Direct UID Whitelist (Global)</option>
              <option value="key">License Key</option>
              <option value="user">Customer User</option>
            </select>
          </div>
          <div id="ua-owner-wrap" style="display:none"><label class="stat-label">Key or Username</label><input class="input-box mono" id="ua-owner" /></div>
          <div><label class="stat-label">Pre-Bind Game UID(s)</label><input class="input-box mono" id="ua-uid" placeholder="e.g. 2708489218, 1951175696" required /></div>
          <div class="form-grid">
            <div><label class="stat-label">Days (0 = Lifetime)</label><input class="input-box mono" id="ua-days" type="number" value="0" /></div>
            <div><label class="stat-label">Note (Optional)</label><input class="input-box" id="ua-nick" placeholder="Player tag" /></div>
          </div>
          <button type="submit" class="btn-obsidian">+ Add UID to Active Bypass</button>
        </form>
      </div>
      <div class="glass-card">
        <div class="card-title">
          <span>My Active Bypass UIDs (${uids.length})</span>
          <input id="uid-search" class="input-box" style="max-width:210px;padding:6px 10px" placeholder="Filter UID, user, key..." />
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>UID</th><th>Assignment</th><th>Note / Nick</th><th>Expiry</th><th>Action</th></tr></thead>
            <tbody id="uids-tbody">
              ${uids.map((u) => `
                <tr data-search="${escapeHtml((u.uid + " " + u.owner_id + " " + (u.note || "") + " " + (u.nickname || "")).toLowerCase())}">
                  <td class="mono">${escapeHtml(u.uid)}</td>
                  <td><span class="badge">${escapeHtml(u.owner_type)}</span> <span class="mono">${escapeHtml(u.owner_type === "direct" ? "Direct Whitelist" : u.owner_id)}</span></td>
                  <td>${escapeHtml(u.note || u.nickname || "—")}</td>
                  <td class="mono">${u.expires_at ? fmtDate(u.expires_at) : "Lifetime"}</td>
                  <td><button class="btn-sm danger" onclick="deleteUid(${u.id})">Remove</button></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  $("#uid-search").addEventListener("input", (e) => {
    const q = e.target.value.toLowerCase();
    $$("#uids-tbody tr").forEach((tr) => { tr.style.display = tr.dataset.search.includes(q) ? "" : "none"; });
  });
  $("#uid-add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/v1/admin/uids/manage", {
        method: "POST",
        body: {
          action: "add",
          ownerType: $("#ua-type").value,
          ownerId: $("#ua-owner").value.trim(),
          uid: $("#ua-uid").value.trim(),
          durationDays: parseInt($("#ua-days").value, 10),
          note: $("#ua-nick").value.trim(),
          nickname: $("#ua-nick").value.trim(),
        },
      });
      toast("UID(s) bound to active bypass");
      await switchDashTab("uids");
    } catch (err) { toast(err.message, true); }
  });
}

window.deleteUid = async (id) => {
  try {
    await api("/api/v1/admin/uids/manage", { method: "POST", body: { action: "delete", id } });
    toast("UID removed");
    await switchDashTab("uids");
  } catch (err) { toast(err.message, true); }
};

async function renderClaims(root) {
  const data = await api("/api/v1/admin/claims");
  const baseUrl = window.location.origin;
  root.innerHTML = `
    <div class="split-2">
      <div class="glass-card">
        <div class="card-head-row">
          <div>
            <div class="eyebrow eyebrow-pink">1-CLICK PROMOTIONAL DISPENSER</div>
            <div class="card-h2">Create Free Claim Link</div>
          </div>
          <span class="unlimited-pill">&infin; Unlimited</span>
        </div>
        <p class="hint-text" style="margin-bottom:14px">Links are strictly locked to your assigned panels. Whenever a visitor claims from your link, a 1-click trial key is issued with 24h device cooldown.</p>
        <form id="claim-form" style="display:flex;flex-direction:column;gap:12px">
          <div><label class="stat-label">CAMPAIGN TITLE</label><input class="input-box" id="cl-title" placeholder="e.g. YouTube Promo 1-Day Trial" required /></div>
          <div><label class="stat-label">TARGET ALLOWED PANEL / SCOPE</label>
            <select class="select-box" disabled><option>&#128273; Free Key: ONYX CORE</option></select>
          </div>
          <div class="form-grid">
            <div><label class="stat-label">CLAIM TIER (PER CLAIM)</label>
              <select class="select-box" id="cl-days"><option value="1" selected>1 Day</option><option value="3">3 Days</option><option value="7">7 Days</option></select>
            </div>
            <div><label class="stat-label">MAX CLAIMS (0 = &infin;)</label><input class="input-box mono" id="cl-max" type="number" value="50" /></div>
          </div>
          <div class="form-grid">
            <label class="toggle-tile"><span>HWID Lock</span><input type="checkbox" id="cl-hwidlock" checked /></label>
            <label class="toggle-tile teal"><span>UID Whitelist</span><input type="checkbox" id="cl-wl" checked /></label>
          </div>
          <button type="submit" class="btn-pink">&#128279; GENERATE FREE CLAIM LINK</button>
        </form>
      </div>
      <div class="glass-card">
        <div class="card-title"><span>My Free Claim Campaigns (${data.claims.length})</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>Tier</th><th>Claims</th><th>Status</th><th>Share &amp; Manage</th></tr></thead>
            <tbody>
              ${data.claims.map((c) => `
                <tr>
                  <td>${escapeHtml(c.title)}</td>
                  <td>${c.duration_days} Day(s)</td>
                  <td class="mono">${c.claims_used}/${c.max_claims === 0 ? "∞" : c.max_claims}</td>
                  <td><span class="badge ${c.active ? "ok" : "ban"}">${c.active ? "ACTIVE" : "PAUSED"}</span></td>
                  <td class="actions-row">
                    <button class="btn-sm" onclick="copyText('${baseUrl}/?claim=${escapeHtml(c.slug)}')">Copy Link</button>
                    <button class="btn-sm" onclick="claimAction(${c.id},'toggle')">${c.active ? "Pause" : "Resume"}</button>
                    <button class="btn-sm danger" onclick="claimAction(${c.id},'delete')">Del</button>
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  $("#claim-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/v1/admin/claims/create", {
        method: "POST",
        body: {
          title: $("#cl-title").value.trim(),
          durationDays: parseInt($("#cl-days").value, 10),
          maxClaims: parseInt($("#cl-max").value, 10),
          hwidLock: $("#cl-hwidlock").checked,
          uidWhitelistEnabled: $("#cl-wl").checked,
        },
      });
      toast("Claim link created");
      await switchDashTab("claims");
    } catch (err) { toast(err.message, true); }
  });
}

window.claimAction = async (id, action) => {
  try {
    await api("/api/v1/admin/claims/action", { method: "POST", body: { id, action } });
    toast("Updated claim link");
    await switchDashTab("claims");
  } catch (err) { toast(err.message, true); }
};

async function renderLogs(root) {
  const data = await api("/api/v1/admin/logs");
  const logs = data.logs || [];
  const alerts = logs.filter((l) => l.status === "FAIL" || l.status === "DENY").length;
  root.innerHTML = `
    ${alerts > 0 ? `
    <div class="glass-card" style="margin-bottom:16px;border-color:rgba(239,68,68,0.45);background:rgba(239,68,68,0.08)">
      <div style="font-weight:600;color:#fca5a5;margin-bottom:4px">SECURITY ALERT: ${alerts} Failed / HWID-Blocked Attempt(s) Logged</div>
      <div style="font-size:12px;color:var(--text-secondary)">Review unrecognized IP or HWID login attempts below.</div>
    </div>` : ""}
    <div class="glass-card">
      <div class="card-title"><span>My Portal Login History</span><button class="btn-sm" onclick="switchDashTab('logs')">Refresh</button></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Timestamp</th><th>Event</th><th>Actor</th><th>IP</th><th>HWID</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody>
            ${logs.map((l) => `
              <tr>
                <td class="mono">${fmtDate(l.created_at)}</td>
                <td class="mono">${escapeHtml(l.event)}</td>
                <td class="mono">${escapeHtml(l.actor)}</td>
                <td class="mono">${escapeHtml(l.ip || "—")}</td>
                <td class="mono">${escapeHtml(l.hwid ? l.hwid.slice(0, 14) : "—")}</td>
                <td><span class="badge ${l.status === "FAIL" || l.status === "DENY" || l.status === "BLOCK" ? "ban" : "ok"}">${escapeHtml(l.status)}</span></td>
                <td>${escapeHtml(l.detail || "—")}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

async function renderMyLicense(root) {
  const me = await api("/api/v1/portal/me");
  root.innerHTML = `
    <div class="stats-grid">
      <div class="glass-card"><div class="stat-label">License Plan</div><div class="stat-value" style="font-size:22px">${escapeHtml(me.licenseType)}</div><div class="stat-sub">${me.daysRemaining >= 3000 ? "Lifetime" : me.daysRemaining + " days remaining"}</div></div>
      <div class="glass-card"><div class="stat-label">Bound UIDs</div><div class="stat-value">${me.allowedUids.length}/${me.maxUids === 0 ? "∞" : me.maxUids}</div><div class="stat-sub">Whitelist: ${me.uidWhitelistEnabled ? "ON" : "OFF"}</div></div>
      <div class="glass-card"><div class="stat-label">Hardware ID</div><div class="stat-value" style="font-size:14px">${escapeHtml(me.hwid || "Unbound")}</div><div class="stat-sub">Synced with ONYX CORE.exe</div></div>
    </div>
    <div class="glass-card" style="margin-bottom:16px">
      <div class="card-title"><span>Bind Game UID</span><button class="btn-sm" onclick="switchDashTab('license')">Sync with EXE</button></div>
      <form id="self-bind-form" class="form-grid" style="margin-bottom:16px">
        <div><label class="stat-label">Game UID</label><input class="input-box mono" id="sb-uid" placeholder="Enter 5-20 digit UID" required /></div>
        <div><button type="submit" class="btn-obsidian" style="margin:0">Bind UID</button></div>
      </form>
      <div class="table-wrap">
        <table>
          <thead><tr><th>UID</th><th>Nickname</th><th>Region</th><th>Bound At</th><th>Action</th></tr></thead>
          <tbody>
            ${(me.uidDetails || []).map((u) => `<tr><td class="mono">${escapeHtml(u.uid)}</td><td>${escapeHtml(u.nickname || "—")}</td><td class="mono">${escapeHtml(u.region || "—")}</td><td class="mono">${fmtDate(u.created_at)}</td><td><button class="btn-sm danger" onclick="selfUnbindUid('${escapeHtml(u.uid)}')">Unbind</button></td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
    ${me.type === "key" ? `
    <div class="glass-card">
      <div class="card-title"><span>Create Account Login (User &amp; Pass for EXE)</span></div>
      <form id="link-acc-form" class="form-grid">
        <div><label class="stat-label">Username or Gmail</label><input class="input-box" id="la-user" placeholder="Choose username or Gmail" required /></div>
        <div><label class="stat-label">Password</label><input class="input-box" id="la-pass" type="password" placeholder="Min. 6 characters" required /></div>
        <div><button type="submit" class="btn-obsidian" style="margin:0">Link User &amp; Pass</button></div>
      </form>
    </div>` : ""}
  `;
  $("#self-bind-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/v1/auth/bind-uid", { method: "POST", body: { uid: $("#sb-uid").value.trim() } });
      toast("UID bound & synced");
      await switchDashTab("license");
    } catch (err) { toast(err.message, true); }
  });
  if (me.type === "key" && $("#link-acc-form")) {
    $("#link-acc-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await api("/api/v1/portal/link-account", {
          method: "POST",
          body: { username: $("#la-user").value.trim(), password: $("#la-pass").value },
        });
        toast(res.message || "Account linked");
      } catch (err) { toast(err.message, true); }
    });
  }
}

window.selfUnbindUid = async (uid) => {
  try {
    await api("/api/v1/portal/unbind-uid", { method: "POST", body: { uid } });
    toast("UID unbound");
    await switchDashTab("license");
  } catch (err) { toast(err.message, true); }
};

async function renderSettings(root) {
  const isUser = state.me && state.me.type === "user";
  root.innerHTML = `
    <div class="glass-card" style="margin-bottom:16px">
      <div class="card-title"><span>ONYX CORE.exe &amp; MULTI LOADER Integration</span></div>
      <p class="hint-text" style="margin-bottom:10px">Primary API Endpoint (HMAC-SHA256 + KeyAuth 1.3 Bridge):</p>
      <div class="badge ok mono" style="padding:10px 14px">https://uidonyx.pages.dev</div>
    </div>
    ${isUser ? `
    <div class="glass-card">
      <div class="card-title"><span>Change Password</span></div>
      <form id="pw-form" class="form-grid">
        <div><label class="stat-label">Current Password</label><input class="input-box" id="pw-cur" type="password" required /></div>
        <div><label class="stat-label">New Password</label><input class="input-box" id="pw-new" type="password" required /></div>
        <div><button type="submit" class="btn-obsidian" style="margin:0">Update Password</button></div>
      </form>
    </div>` : ""}
  `;
  if (isUser) {
    $("#pw-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await api("/api/v1/portal/change-password", {
          method: "POST",
          body: { currentPassword: $("#pw-cur").value, newPassword: $("#pw-new").value },
        });
        toast("Password updated");
        $("#pw-cur").value = "";
        $("#pw-new").value = "";
      } catch (err) { toast(err.message, true); }
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if (typeof window.initParticleRays === "function") {
    window.initParticleRays($("#particle-rays-canvas"), {
      color: "#0096ff",
      particleColor: "#ffffff",
      angle: 52,
      spread: 2,
      particleCount: 18000,
      sparkle: 1.6,
      rippleStrength: 1.35,
      intro: true,
      intensity: 1.45,
      length: 1.65,
      originX: 0,
      rayCount: 13,
      particleSize: 0.65,
      speed: 1.65,
      rippleSpeed: 2.8,
      introDuration: 2.3,
    });
  }
  initDotMatrix();
  setupAuthEvents();

  const params = new URLSearchParams(window.location.search);
  const claimCode = params.get("claim");
  if (claimCode) {
    handleClaimRoute(claimCode);
  } else if (state.token) {
    enterDashboard();
  }
});
