-- Highlights: one line a day, the thing worth remembering about it. The goal is only there
-- for its colour, so it is not a foreign key: deleting a goal leaves the day's line alone.

CREATE TABLE highlights (
  day        TEXT PRIMARY KEY CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  text       TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 200),
  goal_id    TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TRIGGER sync_highlights_ins AFTER INSERT ON highlights
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1'
BEGIN INSERT INTO sync_outbox (tbl, key) VALUES ('highlights', NEW.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1; END;

CREATE TRIGGER sync_highlights_upd AFTER UPDATE ON highlights
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1'
BEGIN
  INSERT INTO sync_outbox (tbl, key) VALUES ('highlights', NEW.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1;
  INSERT INTO sync_outbox (tbl, key) VALUES ('highlights', OLD.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1;
END;

CREATE TRIGGER sync_highlights_del AFTER DELETE ON highlights
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1'
BEGIN INSERT INTO sync_outbox (tbl, key) VALUES ('highlights', OLD.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1; END;

-- A device on the previous version skips highlights pulled from the server, but still moves
-- its sync position past them. Start over once after upgrading, so none are missed: pulling
-- everything again changes nothing else, and edits that aren't pushed yet are kept.
UPDATE sync_meta SET value = '0' WHERE key = 'seq';
