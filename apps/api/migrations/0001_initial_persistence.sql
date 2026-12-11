CREATE TABLE IF NOT EXISTS players (
  id text PRIMARY KEY,
  auth_uid text NOT NULL UNIQUE,
  college_email text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  avatar_id text NOT NULL,
  eligibility_status text NOT NULL,
  account_status text NOT NULL,
  onboarding_completed_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS player_balances (
  player_id text NOT NULL,
  resource text NOT NULL,
  quantity bigint NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (player_id, resource)
);

CREATE TABLE IF NOT EXISTS resource_ledger_entries (
  sequence bigserial UNIQUE NOT NULL,
  id text PRIMARY KEY,
  player_id text NOT NULL,
  resource text NOT NULL,
  delta bigint NOT NULL CHECK (delta <> 0),
  balance_after bigint NOT NULL CHECK (balance_after >= 0),
  source_type text NOT NULL,
  source_id text NOT NULL,
  reason text NOT NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS resource_ledger_player_created_idx
  ON resource_ledger_entries (player_id, created_at DESC, id);

CREATE TABLE IF NOT EXISTS resource_operations (
  player_id text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('credit', 'debit')),
  idempotency_key text NOT NULL,
  entry_ids jsonb NOT NULL,
  PRIMARY KEY (player_id, operation, idempotency_key)
);

CREATE TABLE IF NOT EXISTS activity_completions (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  activity_id text NOT NULL,
  bucket_date date NOT NULL,
  idempotency_key text NOT NULL,
  data jsonb NOT NULL,
  completed_at timestamptz NOT NULL,
  UNIQUE (player_id, activity_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS quest_claims (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  quest_id text NOT NULL,
  bucket_date text NOT NULL,
  idempotency_key text NOT NULL,
  data jsonb NOT NULL,
  claimed_at timestamptz NOT NULL,
  UNIQUE (player_id, quest_id, bucket_date, idempotency_key)
);

CREATE TABLE IF NOT EXISTS player_gameplay_points (
  player_id text PRIMARY KEY,
  points bigint NOT NULL DEFAULT 0 CHECK (points >= 0)
);

CREATE TABLE IF NOT EXISTS tree_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  total_community_points bigint NOT NULL DEFAULT 0 CHECK (total_community_points >= 0),
  total_contributions_count bigint NOT NULL DEFAULT 0 CHECK (total_contributions_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO tree_state (singleton) VALUES (true) ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS tree_contributions (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  idempotency_key text NOT NULL,
  resource text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  points_awarded bigint NOT NULL CHECK (points_awarded > 0),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (player_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS achievement_unlocks (
  player_id text NOT NULL,
  achievement_id text NOT NULL,
  unlocked_at timestamptz NOT NULL,
  PRIMARY KEY (player_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS inventory_grants (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  item_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  source_purchase_id text NOT NULL UNIQUE,
  granted_at timestamptz NOT NULL,
  leaderboard_points_awarded integer NOT NULL DEFAULT 0
    CHECK (leaderboard_points_awarded = 0)
);
CREATE INDEX IF NOT EXISTS inventory_grants_player_item_idx
  ON inventory_grants (player_id, item_id);

CREATE TABLE IF NOT EXISTS cottage_configurations (
  player_id text PRIMARY KEY,
  anchors jsonb NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS diary_entries (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'saved')),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS diary_entries_owner_updated_idx
  ON diary_entries (player_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS wishes (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  content text NOT NULL,
  visibility text NOT NULL
    CHECK (visibility IN ('private', 'public', 'anonymous_public')),
  hidden_from_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS wishes_public_created_idx
  ON wishes (created_at DESC)
  WHERE visibility IN ('public', 'anonymous_public') AND NOT hidden_from_public;
CREATE INDEX IF NOT EXISTS wishes_owner_created_idx
  ON wishes (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_quotes (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  payment_reference text NOT NULL UNIQUE,
  item_id text NOT NULL,
  wallet_address text NOT NULL,
  recipient_address text NOT NULL,
  amount_wei numeric(78, 0) NOT NULL,
  chain_id integer NOT NULL CHECK (chain_id = 80002),
  status text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS purchase_quotes_owner_created_idx
  ON purchase_quotes (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchases (
  id text PRIMARY KEY,
  quote_id text NOT NULL UNIQUE,
  player_id text NOT NULL,
  payment_reference text NOT NULL UNIQUE,
  item_id text NOT NULL,
  status text NOT NULL,
  hinted_transaction_hash text,
  verified_transaction_hash text UNIQUE,
  block_number bigint,
  leaderboard_points_awarded integer NOT NULL DEFAULT 0
    CHECK (leaderboard_points_awarded = 0),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS purchases_owner_created_idx
  ON purchases (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_observations (
  transaction_hash text PRIMARY KEY,
  payment_reference text UNIQUE,
  observation jsonb NOT NULL,
  reason text,
  observed_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_audit_events (
  id text PRIMARY KEY,
  actor_id text NOT NULL,
  purchase_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('reconcile', 'fulfilled')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS purchase_audit_created_idx
  ON purchase_audit_events (created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_bindings (
  player_id text PRIMARY KEY,
  address text NOT NULL UNIQUE,
  chain_id integer NOT NULL CHECK (chain_id = 80002),
  verified_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS siwe_nonces (
  nonce text PRIMARY KEY,
  player_id text NOT NULL,
  address text NOT NULL,
  domain text NOT NULL,
  uri text NOT NULL,
  chain_id integer NOT NULL CHECK (chain_id = 80002),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
