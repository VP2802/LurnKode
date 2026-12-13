-- Additive migration: only M4 tables; no changes to M1/M2 or historical chunks.
CREATE TABLE IF NOT EXISTS m4_rag.ai_conversations (
  id uuid PRIMARY KEY,
  learner_id uuid NOT NULL,
  course_id uuid NOT NULL,
  title text CHECK (title IS NULL OR (length(btrim(title)) > 0 AND length(title) <= 200)),
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS conversation_learner_updated
  ON m4_rag.ai_conversations (learner_id, updated_at DESC, id);
CREATE TABLE IF NOT EXISTS m4_rag.ai_messages (
  id uuid PRIMARY KEY,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  conversation_id uuid NOT NULL REFERENCES m4_rag.ai_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL CHECK (length(btrim(content)) > 0),
  status text CHECK (status IN ('answered', 'out_of_scope')),
  citations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(citations) = 'array'),
  rating text CHECK (rating IN ('helpful', 'unhelpful')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((role = 'user' AND status IS NULL AND rating IS NULL AND citations = '[]'::jsonb)
    OR (role = 'assistant' AND status IS NOT NULL)),
  CHECK (status IS DISTINCT FROM 'out_of_scope' OR citations = '[]'::jsonb)
);
CREATE INDEX IF NOT EXISTS message_conversation_sequence
  ON m4_rag.ai_messages (conversation_id, sequence);
ALTER TABLE m4_rag.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE m4_rag.ai_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON m4_rag.ai_conversations, m4_rag.ai_messages FROM PUBLIC;
-- Only the trusted M4 server accesses these tables. Learner authorization is
-- enforced in ChatService; never expose this DB connection directly to clients.
