#!/usr/bin/env bash
# Run against the repository's local Docker Compose stack.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build postgres redis api
db=(docker compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -U lurnkode_user -d lurnkode_db)
export M2_BASE_URL=http://127.0.0.1:8000
export M2_INTERNAL_SERVICE_KEY
M2_INTERNAL_SERVICE_KEY=$(docker compose exec -T api printenv INTERNAL_SERVICE_KEY)
ready=false
for ((i=0; i<30; i++)); do
  if curl -fs -H "x-internal-service-key: $M2_INTERNAL_SERVICE_KEY" "$M2_BASE_URL/internal/rag-materials" >/dev/null; then
    ready=true
    break
  fi
  sleep 1
done
if [[ $ready != true ]]; then echo 'M2 export unavailable. Check docker compose logs api.' >&2; exit 1; fi

schema=$("${db[@]}" -Atc "SELECT to_regnamespace('m4_rag') IS NOT NULL")
if [[ $schema == f ]]; then
  "${db[@]}" -1 < apps/rag-service/src/integrations/lms/vector/schema.local.sql
fi

cd apps/rag-service
# Keep the corpus UUIDs so the evaluator can match its gold evidence directly.
fixture=$(base64 -w0 datasets/cs1qa-mini/corpus.json)
"${db[@]}" -1 -v fixture="$fixture" <<'SQL'
CREATE TEMP TABLE corpus ON COMMIT DROP AS
SELECT * FROM jsonb_to_recordset(convert_from(decode(:'fixture','base64'),'UTF8')::jsonb)
AS r("materialId" uuid, "courseId" uuid, title text, "textContent" text);
SELECT DISTINCT "courseId" AS course_id FROM corpus \gset
SELECT NOT EXISTS (SELECT FROM courses WHERE id=:'course_id') AS fresh \gset
\if :fresh
INSERT INTO users (email,password_hash,full_name,role)
VALUES ('cs1qa-m2-fixture@local.invalid','disabled','CS1QA fixture','Instructor') RETURNING id AS owner_id \gset
INSERT INTO instructors(id) VALUES (:'owner_id');
INSERT INTO courses(id,instructor_id,title,status) VALUES (:'course_id',:'owner_id','CS1QA RAG test','published');
INSERT INTO chapters(course_id,title,order_index) VALUES (:'course_id','CS1QA',1) RETURNING id AS chapter_id \gset
INSERT INTO lessons(chapter_id,title,order_index) VALUES (:'chapter_id','Corpus',1) RETURNING id AS lesson_id \gset
INSERT INTO materials(id,lesson_id,type,title,text_content,is_rag_source)
SELECT "materialId", :'lesson_id', 'markdown', title, "textContent", true FROM corpus;
\endif
SQL

export M4_DATABASE_URL
M4_DATABASE_URL=$(docker compose exec -T api printenv DATABASE_URL)
M4_DATABASE_URL=${M4_DATABASE_URL/@postgres:/@127.0.0.1:}
bun install --frozen-lockfile
out="evaluation-results/m2-cs1qa-$(date +%Y%m%d-%H%M%S)"
export RAG_EVAL_INTERVAL_MS=${RAG_EVAL_INTERVAL_MS:-5000}
bun run integration:eval --live --m2-only \
  --dataset datasets/cs1qa-mini/dataset.json --corpus datasets/cs1qa-mini/corpus.json \
  --out "$out"
