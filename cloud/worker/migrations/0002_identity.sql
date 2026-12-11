-- Additive migration. Does not change daily_usage or existing Firebase history.
CREATE TABLE IF NOT EXISTS aura_sessions (
 id TEXT PRIMARY KEY NOT NULL,
 uid TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 auth_time INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 last_seen INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS aura_sessions_uid_created ON aura_sessions(uid, created_at DESC);
CREATE INDEX IF NOT EXISTS aura_sessions_uid_expiry ON aura_sessions(uid, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS aura_sessions_uid_auth ON aura_sessions(uid, auth_time);
