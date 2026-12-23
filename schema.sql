-- ONYXAUTH D1 Schema (uidonyx-db)

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    panel TEXT NOT NULL DEFAULT 'Rich Eagle UID bypass',
    hwid TEXT,
    license_key TEXT,
    license_type TEXT NOT NULL DEFAULT '30 Days',
    expires_at INTEGER,
    max_uids INTEGER NOT NULL DEFAULT 1,
    uid_whitelist_enabled INTEGER NOT NULL DEFAULT 1,
    banned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS licenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    license_key TEXT UNIQUE NOT NULL,
    panel TEXT NOT NULL DEFAULT 'Rich Eagle UID bypass',
    license_type TEXT NOT NULL DEFAULT '30 Days',
    duration_days INTEGER NOT NULL DEFAULT 30,
    expires_at INTEGER,
    hwid TEXT,
    bound_username TEXT,
    max_uids INTEGER NOT NULL DEFAULT 1,
    uid_whitelist_enabled INTEGER NOT NULL DEFAULT 1,
    banned INTEGER NOT NULL DEFAULT 0,
    note TEXT DEFAULT '',
    created_by TEXT DEFAULT '',
    created_at INTEGER NOT NULL,
    last_used_at INTEGER
);

CREATE TABLE IF NOT EXISTS uid_bindings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    uid TEXT NOT NULL,
    nickname TEXT DEFAULT '',
    region TEXT DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(owner_type, owner_id, uid)
);

CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    hwid TEXT DEFAULT '',
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL,
    actor TEXT NOT NULL,
    panel TEXT DEFAULT '',
    uid TEXT DEFAULT '',
    hwid TEXT DEFAULT '',
    ip TEXT DEFAULT '',
    status TEXT NOT NULL,
    detail TEXT DEFAULT '',
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_uid_bindings_owner ON uid_bindings(owner_type, owner_id);
CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
