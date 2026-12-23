-- Secret Santa: registration, pairs of exactly two, and the private messages
-- between them. Safe to run more than once. Touches no balance, inventory,
-- purchase or receipt table.
--
-- How the rules are held by the database itself, not only by the code:
--  * a player is in one row per event (primary key), so never twice;
--  * a pair has two slots, 1 and 2 (unique per pair), so never more than two;
--  * a row is paired or unpaired as a whole (pair_id and pair_slot together);
--  * a player cannot be paired with themselves: both slots of one pair are
--    different rows, and a row belongs to exactly one player.
CREATE TABLE IF NOT EXISTS secret_santa_events (
  id text PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  registration_changed_at timestamptz NOT NULL DEFAULT now(),
  last_paired_at timestamptz
);

CREATE TABLE IF NOT EXISTS secret_santa_pairs (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES secret_santa_events (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, event_id)
);
CREATE INDEX IF NOT EXISTS secret_santa_pairs_event_idx
  ON secret_santa_pairs (event_id);

CREATE TABLE IF NOT EXISTS secret_santa_participants (
  event_id text NOT NULL REFERENCES secret_santa_events (id),
  player_id text NOT NULL REFERENCES players (id),
  joined_at timestamptz NOT NULL DEFAULT now(),
  pair_id text,
  pair_slot smallint CHECK (pair_slot IN (1, 2)),
  PRIMARY KEY (event_id, player_id),
  FOREIGN KEY (pair_id, event_id)
    REFERENCES secret_santa_pairs (id, event_id),
  CONSTRAINT secret_santa_slot_with_pair
    CHECK ((pair_id IS NULL) = (pair_slot IS NULL)),
  CONSTRAINT secret_santa_one_per_slot UNIQUE (pair_id, pair_slot)
);
CREATE INDEX IF NOT EXISTS secret_santa_participants_player_idx
  ON secret_santa_participants (player_id, event_id);

CREATE TABLE IF NOT EXISTS secret_santa_messages (
  seq bigserial PRIMARY KEY,
  id text NOT NULL UNIQUE,
  pair_id text NOT NULL REFERENCES secret_santa_pairs (id),
  sender_id text NOT NULL REFERENCES players (id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by text
);
CREATE INDEX IF NOT EXISTS secret_santa_messages_pair_idx
  ON secret_santa_messages (pair_id, seq);
CREATE INDEX IF NOT EXISTS secret_santa_messages_sender_idx
  ON secret_santa_messages (sender_id, created_at DESC);

CREATE TABLE IF NOT EXISTS secret_santa_reports (
  id text PRIMARY KEY,
  message_id text NOT NULL REFERENCES secret_santa_messages (id),
  reporter_id text NOT NULL REFERENCES players (id),
  reason text NOT NULL CHECK (reason IN ('spam', 'harassment', 'unsafe', 'other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text,
  UNIQUE (message_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS secret_santa_reports_status_idx
  ON secret_santa_reports (status, created_at);
