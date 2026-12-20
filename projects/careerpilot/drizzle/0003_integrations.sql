CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  verifier TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS portal_links (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  linked_at TEXT NOT NULL,
  PRIMARY KEY (user_id,provider)
);
