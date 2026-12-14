-- RelayRoom initial PostgreSQL schema (Neon & standard PostgreSQL 16+ compatible)

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  key TEXT PRIMARY KEY,
  tokens DOUBLE PRECISION NOT NULL,
  capacity INTEGER NOT NULL,
  refill_rate_per_sec DOUBLE PRECISION NOT NULL,
  last_refill_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  transaction_id TEXT,
  replay_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'COMMITTED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS transactions_created_at_idx ON transactions (created_at DESC);

CREATE TABLE IF NOT EXISTS outbox_events (
  id TEXT PRIMARY KEY,
  aggregate_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  last_http_status INTEGER,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS outbox_status_next_attempt_idx ON outbox_events (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS outbox_created_at_idx ON outbox_events (created_at DESC);

CREATE TABLE IF NOT EXISTS activity_logs (
  id SERIAL PRIMARY KEY,
  module TEXT NOT NULL,
  kind TEXT NOT NULL,
  http_status INTEGER,
  summary TEXT NOT NULL,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS activity_logs_created_at_idx ON activity_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS simulation_settings (
  key TEXT PRIMARY KEY,
  chaos_mode BOOLEAN NOT NULL DEFAULT FALSE,
  total_rate_limited INTEGER NOT NULL DEFAULT 0,
  total_replays INTEGER NOT NULL DEFAULT 0,
  total_conflicts INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO simulation_settings (key, chaos_mode, total_rate_limited, total_replays, total_conflicts)
VALUES ('default', FALSE, 0, 0, 0)
ON CONFLICT (key) DO NOTHING;

INSERT INTO rate_limit_buckets (key, tokens, capacity, refill_rate_per_sec)
VALUES ('global_api', 12, 12, 2)
ON CONFLICT (key) DO NOTHING;
