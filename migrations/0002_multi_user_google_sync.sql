-- LingoLive multi-user Google-authenticated Cloudflare D1 sync table
-- Keeps legacy single-tenant `sync_items` intact for `SYNC_TOKEN` and self-hosted setups.
CREATE TABLE IF NOT EXISTS user_sync_items (
  user_id           TEXT NOT NULL,
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  payload_json      TEXT NOT NULL,
  client_updated_at INTEGER NOT NULL,
  server_updated_at INTEGER NOT NULL,
  deleted_at        INTEGER,
  PRIMARY KEY (user_id, entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_user_sync_cursor
  ON user_sync_items(user_id, server_updated_at, entity_type, entity_id);
