-- Quests. Each goal feeds a character stat (NULL = guessed from the goal's name), and each
-- day's quests are kept so they stay put while you log time. XP, levels and streaks are
-- always recomputed from blocks and these rows, never stored.

ALTER TABLE goals ADD COLUMN stat TEXT CHECK (stat IS NULL OR stat IN ('str', 'sta', 'int', 'wis', 'cha', 'craft'));

CREATE TABLE day_quests (
  day         TEXT PRIMARY KEY CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- JSON: [{"goalId": "…", "minutes": 45}, …]
  items       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items)),
  -- JSON: goal ids rerolled away that day
  rerolled    TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(rerolled)),
  recapped_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TRIGGER sync_day_quests_ins AFTER INSERT ON day_quests
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1'
BEGIN INSERT INTO sync_outbox (tbl, key) VALUES ('dayQuests', NEW.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1; END;

CREATE TRIGGER sync_day_quests_upd AFTER UPDATE ON day_quests
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1'
BEGIN
  INSERT INTO sync_outbox (tbl, key) VALUES ('dayQuests', NEW.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1;
  INSERT INTO sync_outbox (tbl, key) VALUES ('dayQuests', OLD.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1;
END;

CREATE TRIGGER sync_day_quests_del AFTER DELETE ON day_quests
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1'
BEGIN INSERT INTO sync_outbox (tbl, key) VALUES ('dayQuests', OLD.day) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1; END;

-- New device-only preferences (quest nudges and their times, sounds) join the settings
-- that never sync. Matches LOCAL_SETTING_KEYS in syncLocal.ts.
DROP TRIGGER sync_settings_ins;
DROP TRIGGER sync_settings_upd;
DROP TRIGGER sync_settings_del;

CREATE TRIGGER sync_settings_ins AFTER INSERT ON settings
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1' AND NEW.key NOT IN ('theme', 'notifyNextBlock', 'notifyUnconfirmed', 'notifyWeeklyReview', 'closeToTray', 'autoCheckUpdates', 'notifyQuests', 'morningMinute', 'eveningMinute', 'sounds')
BEGIN INSERT INTO sync_outbox (tbl, key) VALUES ('settings', NEW.key) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1; END;

CREATE TRIGGER sync_settings_upd AFTER UPDATE ON settings
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1' AND NEW.key NOT IN ('theme', 'notifyNextBlock', 'notifyUnconfirmed', 'notifyWeeklyReview', 'closeToTray', 'autoCheckUpdates', 'notifyQuests', 'morningMinute', 'eveningMinute', 'sounds')
BEGIN
  INSERT INTO sync_outbox (tbl, key) VALUES ('settings', NEW.key) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1;
  INSERT INTO sync_outbox (tbl, key) VALUES ('settings', OLD.key) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1;
END;

CREATE TRIGGER sync_settings_del AFTER DELETE ON settings
WHEN (SELECT value FROM sync_meta WHERE key = 'capture') = '1' AND OLD.key NOT IN ('theme', 'notifyNextBlock', 'notifyUnconfirmed', 'notifyWeeklyReview', 'closeToTray', 'autoCheckUpdates', 'notifyQuests', 'morningMinute', 'eveningMinute', 'sounds')
BEGIN INSERT INTO sync_outbox (tbl, key) VALUES ('settings', OLD.key) ON CONFLICT (tbl, key) DO UPDATE SET ver = ver + 1; END;
