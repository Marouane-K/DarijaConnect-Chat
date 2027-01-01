import pg from 'pg';

export const DIMENSIONS = 768;

export function createPool(): pg.Pool {
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 8_000 });
}

export const SCHEMA = `
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS documents (
  id serial PRIMARY KEY,
  url text UNIQUE NOT NULL,
  title text NOT NULL,
  organism text NOT NULL,
  topic text NOT NULL,
  method text NOT NULL,
  collected_at date NOT NULL,
  hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS chunks (
  id serial PRIMARY KEY,
  document_id integer NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  position integer NOT NULL,
  content text NOT NULL,
  embedding vector(${DIMENSIONS}) NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS newsletter boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'fr';
CREATE TABLE IF NOT EXISTS login_attempts (
  email_hash text PRIMARY KEY,
  attempts integer NOT NULL,
  since timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS admins (
  email text PRIMARY KEY,
  added_at timestamptz NOT NULL DEFAULT now()
);
-- Personnes sans compte qui ne veulent plus de messages : une empreinte, jamais l'adresse.
CREATE TABLE IF NOT EXISTS mail_refusals (
  id uuid PRIMARY KEY,
  refused_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS login_codes (
  email text PRIMARY KEY,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NOT NULL,
  attempts integer NOT NULL
);
-- Emails demandés par visiteur, par adresse et pour tout le site : des empreintes, effacées après un jour.
CREATE TABLE IF NOT EXISTS mail_quotas (
  key_hash text PRIMARY KEY,
  count integer NOT NULL,
  since timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user_idx ON conversations (user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  content text NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, id);
CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
`;
