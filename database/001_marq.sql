CREATE TABLE IF NOT EXISTS marq_accounts (
  user_id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS marq_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES marq_accounts(user_id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS marq_sessions_user ON marq_sessions(user_id, expires_at);
CREATE TABLE IF NOT EXISTS marq_favorites (
  user_id TEXT NOT NULL REFERENCES marq_accounts(user_id) ON DELETE CASCADE,
  car_id TEXT NOT NULL,
  PRIMARY KEY (user_id, car_id)
);

-- These tables are accessed by the server, never through the browser's API key.
ALTER TABLE marq_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE marq_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE marq_favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON marq_accounts, marq_sessions, marq_favorites FROM anon, authenticated;
