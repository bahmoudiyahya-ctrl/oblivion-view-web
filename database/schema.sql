-- OBLIVION VIEW WEB — complete PostgreSQL schema (generated from database/migrations/001_init.sql).
-- Apply with: npm run db:migrate   or   psql "$DATABASE_URL" -f database/schema.sql

-- OBLIVION VIEW WEB — initial PostgreSQL schema
-- Runs with: npm run db:migrate

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('ADMIN', 'CHECKER')),
  password_hash text NOT NULL,
  password_salt text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  label text NOT NULL,
  player_name text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'SCANNING', 'COMPLETED', 'CLOSED')),
  verdict text CHECK (verdict IN ('CLEAN', 'REVIEW', 'SUSPICIOUS')),
  score integer,
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  closed_at timestamptz,
  closed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  player_token_hash text,
  device_id text,
  device_name text,
  agent_version text,
  progress jsonb NOT NULL DEFAULT '{"done":0,"total":0,"percent":0,"category":null,"probe":null}'::jsonb,
  facts jsonb NOT NULL DEFAULT '{}'::jsonb,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  fingerprint text,
  hidden boolean NOT NULL DEFAULT false,
  excluded boolean NOT NULL DEFAULT false,
  exclusion_match jsonb
);

CREATE INDEX IF NOT EXISTS sessions_created_at_idx ON sessions (created_at DESC);
CREATE INDEX IF NOT EXISTS sessions_assigned_idx ON sessions (assigned_to);
CREATE INDEX IF NOT EXISTS sessions_fingerprint_idx ON sessions (fingerprint);

CREATE TABLE IF NOT EXISTS codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  code text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS codes_session_idx ON codes (session_id, created_at DESC);

CREATE TABLE IF NOT EXISTS events (
  id bigserial PRIMARY KEY,
  session_id text NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS events_session_idx ON events (session_id, id DESC);

CREATE TABLE IF NOT EXISTS rules (
  id text PRIMARY KEY,
  key text NOT NULL,
  op text NOT NULL,
  value jsonb,
  name text NOT NULL,
  category text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
  enabled boolean NOT NULL DEFAULT true,
  description text NOT NULL DEFAULT '',
  sort integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS exclusions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern text NOT NULL,
  reason text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
