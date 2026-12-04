-- LingoLive optional Cloudflare D1 sync table (ADR-005, FR-19)
-- Stores delta-JSON metadata only; raw audioBlobs WAV are never uploaded.
CREATE TABLE IF NOT EXISTS sync_items (
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  payload_json      TEXT NOT NULL,
  client_updated_at INTEGER NOT NULL,
  server_updated_at INTEGER NOT NULL,
  deleted_at        INTEGER,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_cursor
  ON sync_items(server_updated_at, entity_type, entity_id);
