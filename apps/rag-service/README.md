# M4 RAG AI Tutor

Từ gốc repo, sao chép `apps/rag-service/.env.example` thành `apps/rag-service/.env` trên máy mới, điền `GEMINI_API_KEY`, rồi chạy:

```bash
docker compose up -d --build rag-service
curl -fsS http://127.0.0.1:4004/health
```

Docker chạy HTTP API với JWT của M1, enrollment của M2 và PostgreSQL có pgvector. Container chạy migrations của M4 trước khi mở cổng. Để tạo khóa CS1QA và đo retrieval/answer trên 20 câu, chạy `bash scripts/test-rag-m2.sh` từ gốc repo. Để kiểm tra Learner thực sau khi seed, chạy `cd apps/rag-service && M4_DOCKER_TEST=1 bun test tests/dockerM4.test.ts`. Test tạo tài khoản Learner local và tiêu thụ quota Gemini khi hỏi đáp. [API cho M5](../../docs/contracts/m4-rag-api.md) · [Kết quả đánh giá](../../docs/reports/rag-ai-m2-database.md)

## Chạy standalone

RAG local cho corpus Markdown/code từ dataset công khai. Luồng mặc định hoạt động
độc lập với M1/M2: không cần token học viên, course/material mapping, PostgreSQL,
Docker hay Redis. Gemini chỉ được gọi để tạo embedding và sinh đáp án.

## Bắt đầu

```bash
cd apps/rag-service
bun install --frozen-lockfile
bun run rag:check
```

Điền `GEMINI_API_KEY` vào `.env` trên máy. Các biến M1/M2/database không cần cho
standalone. Model generation có thể cấu hình qua `GEMINI_LLM_MODEL`.

```bash
# Hỏi, lưu hội thoại và xuất đáp án/citation
bun run rag:ask --question "Mutable và immutable khác nhau thế nào?"

# Khởi động API local
bun start

# Đánh giá 12 câu lý thuyết, xuất kết quả chi tiết
bun run rag:eval --out evaluation-results/python-theory
```

`bun start` chạy `src/index.ts`, mặc định bind `127.0.0.1:8004`.
Dùng `bun start --port 8005` để đổi cổng, `bun dev` để chạy watch.
`bun run rag:ask --help` liệt kê các tùy chọn CLI.

## Các phần trong code

```text
src/
  server.ts                   HTTP LMS, JWT M1 và PostgreSQL (4004)
  index.ts                    HTTP standalone, SQLite (8004)
  cli/                        điều phối CLI, options, help
  http/                       app/routes/server local và schema/error dùng chung
  standalone/                 ghép runtime local, RAG facade và hội thoại local
  services/                   retrieval, answers, chat, corpus và validation
    ports/                    interface provider, storage và quyền truy cập
  domain/                     kiểu dữ liệu và lỗi nghiệp vụ
  infra/
    index/                    local vector search và index file
    embeddings/               Gemini + cache file
    llm/                      Gemini generation
    conversations/            SQLite local
    files/                    ghi JSON atomic
    http/                     transport gọi provider
    chunkers/                 thuật toán chia tài liệu
    parsers/                  text/Markdown và adapter định dạng để mở rộng
  evaluation/                 dataset, metrics, runner, report và artifacts
  integrations/lms/           adapter M1/M2 và PostgreSQL
    http/                     app/routes, bearer auth và schema riêng LMS
scripts/
  standalone.ts               wrapper CLI mỏng
  retrievalAudit.ts           đo retrieval riêng
  integration/                CLI ingest, query, answer và eval với LMS
datasets/
  python-theory-mini/         mặc định: 8 bài lý thuyết, 12 câu tiếng Việt
  cs1qa-mini/                 bộ code cũ để chạy lại khi cần
```

Luồng HTTP standalone bắt đầu ở `index.ts`. Bootstrap trong `standalone/` khởi tạo các dependency rồi đăng ký route từ `http/chatRoutes.ts`.
Route gọi `services/chatService.ts → answerService.ts → retrievalService.ts`.
CLI bắt đầu từ `scripts/standalone.ts → cli/run.ts`; chế độ `--serve` cũng dùng
bootstrap chung. `http/` nhận request vào; `infra/http/` gọi provider ra ngoài.

Runtime không import code từ `scripts/`. CLI và API dùng cùng lõi hỏi đáp/chat;
eval quan sát cùng retrieval và answer pipeline. Các interface được giữ để có
thể dùng cùng nghiệp vụ với PostgreSQL hoặc SQLite.

## Hỏi đáp và lịch sử

Mỗi lệnh `rag:ask` tạo một conversation mới và lưu cặp câu hỏi/đáp án vào SQLite.
Đầu ra có `conversationId` và `messageId`; hỏi tiếp trong hội thoại đó bằng:

```bash
bun run rag:ask --conversation-id UUID_HOI_THOAI --question "Explain this further"
```

Kết quả mặc định xuất thêm vào `standalone-data/answer.json`; dùng `--out` để
chọn prefix khác. Cùng một prefix sẽ ghi đè file export, nhưng lịch sử SQLite
vẫn giữ các exchange trước. Hội thoại được lưu theo collection; không thể chuyển
collection của hội thoại cũ bằng request mới.

Hệ thống lấy tối đa 8 message gần nhất, giới hạn 6.000 ký tự, để hiểu câu hỏi
tiếp nối. Các từ như “this”, “it”, “nó”, “giải thích thêm” giúp ghép chủ đề từ
câu hỏi trước vào truy vấn retrieval, không cần thêm lượt gọi model để rewrite.
Model nhận câu hỏi gốc và lịch sử riêng; chỉ chunk vừa retrieve được dùng làm
bằng chứng và citation. Đây là heuristic, chưa phải bộ giải quyết tham chiếu
đầy đủ; hội thoại dài hoặc đổi chủ đề mơ hồ nên nhắc lại tên snippet.

Trước khi trả lời, [answerService](./src/services/answerService.ts) kiểm tra
quote evidence có khớp nguyên văn với chunk đã retrieve hay không. Nếu chunk ID
hợp lệ nhưng quote sai chính tả, service yêu cầu model thử sửa đúng một lần;
quote vẫn không khớp thì từ chối an toàn với `out_of_scope` và không tạo citation.

## API

API local cho một người dùng, không yêu cầu Bearer token. Dùng API hội thoại
hoặc `/ask` để lưu lịch sử; không cần truyền learnerId/role từ client.

| Method | Path                                            | Body / nội dung                                                                   |
| ------ | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/health`                                       | Trạng thái index đã nạp                                                           |
| GET    | `/collections`                                  | ID các collection trong corpus                                                    |
| POST   | `/ask`                                          | `{ "question": "...", "conversationId": "optional", "collectionId": "optional" }` |
| POST   | `/conversations`                                | `{ "title": "optional", "collectionId": "optional" }`                             |
| GET    | `/conversations?limit=50&offset=0`              | Danh sách hội thoại chưa archive                                                  |
| GET    | `/conversations/:id/messages?limit=50&offset=0` | Lịch sử, citation và rating                                                       |
| POST   | `/conversations/:id/messages`                   | `{ "question": "..." }`                                                           |
| PUT    | `/messages/:id/feedback`                        | `{ "rating": "helpful" }` hoặc `unhelpful`                                        |
| GET    | `/messages/:id/source?chunkId=...`              | Nguồn đã được trích trong tin nhắn đó                                             |
| DELETE | `/conversations/:id`                            | Archive, không xóa vật lý lịch sử                                                 |

Nếu corpus chỉ có một collection thì không cần truyền collectionId. Nếu có
nhiều collection, chọn rõ ID khi tạo hội thoại hoặc hỏi mới. Giới hạn phân trang
mặc định 50, tối đa 100.

```bash
curl http://127.0.0.1:8004/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"Mutable và immutable khác nhau thế nào?"}'
```

Câu hỏi và đáp án/citation được commit trong một transaction. Lỗi lưu trữ sẽ
rollback cả cặp, không để lại tin nhắn user đơn lẻ. Lỗi model không tạo message,
nhưng một conversation vừa tạo có thể còn trống để thử lại. Feedback chỉ áp dụng
cho tin nhắn assistant. Conversation đã archive không thể đọc/đánh giá qua API.

Citation là snapshot metadata + quote. Mỗi chunk có thể có nhiều quote đúng;
`snippet` giữ quote đầu để tương thích và `quotes` chứa đầy đủ khi có nhiều
quote. Mỗi quote đều được kiểm tra nguyên văn trong chunk đã retrieve. Khi chunk gốc vẫn có trong index, endpoint
source trả nội dung chunk; sau khi bỏ/thay nguồn, nó trả supporting quote đã lưu
và `isSnapshot: true`. Không giả định quote đúng là toàn bộ đáp án đúng ngữ nghĩa.

## Dataset và index

Mặc định dùng [Python Theory Mini](datasets/python-theory-mini/README.md): 8 bài
lý thuyết ngắn tiếng Việt, không có code block, dựa trên tài liệu Python 3.14
chính thức. Có 12 câu tự soạn: 8 câu có nguồn và 4 câu thiếu bằng chứng; mỗi
split calibration/test có 6 câu. Không index câu hỏi/đáp án chuẩn. Đây là bộ
khởi tạo để thử chức năng, chưa phải benchmark người dùng thật hay kết quả đã đo.
Bộ code [CS1QA](datasets/cs1qa-mini/README.md) vẫn được giữ để chọn bằng flags.
Cho một lượt đánh giá kết hợp code, lý thuyết và ranh giới ngoài phạm vi, xem
[Mixed Tutor v2 (40 câu tiếng Anh)](datasets/mixed-tutor-v2/README.md).

```bash
# Đổi corpus và kiểm tra mà không gọi model
bun run rag:check --corpus path/to/corpus.json

# Đánh giá dataset khác cùng corpus tương ứng
bun run rag:eval --corpus path/to/corpus.json --dataset path/to/dataset.json
```

Corpus có dạng array `{ materialId, courseId, title, textContent }` như file mẫu.
Các UUID là ID nhóm nguồn local; không cần tồn tại trong LMS. Nếu dùng corpus
riêng với `rag:check`, truyền thêm `--dataset` nếu muốn kiểm tra gold evidence.

Vector search dùng exact cosine trong RAM, phù hợp corpus nhỏ. Index lưu trên
file và được xây lại khi corpus/chunker/embedding profile thay đổi. Tài liệu bị
bỏ khỏi corpus không còn được retrieval, nhưng quote trong lịch sử vẫn được giữ.

| File local                             | Vai trò                                              |
| -------------------------------------- | ---------------------------------------------------- |
| `standalone-data/index.json`           | Chunk và vector đã index                             |
| `standalone-data/embeddings.json`      | Cache embedding theo model/profile/purpose/text hash |
| `standalone-data/conversations.sqlite` | Hội thoại, message, citation snapshot và feedback    |
| `standalone-data/answer.json`          | Export đáp án CLI gần nhất                           |

`--data-dir` đổi nơi lưu index/cache/SQLite. Backup cả directory khi server đã
ngừng. Index và cache JSON ghi bằng atomic replace; SQLite dùng transaction/WAL.
Không chạy nhiều writer của index/cache trên cùng data directory. File local và
`.env` được Git bỏ qua.

## Đánh giá và chi phí

Xem [EVALUATION.md](EVALUATION.md). Corpus mặc định có 8 chunks cần embedding
khi cache chưa có; retry chat có thể tăng số request nếu gặp lỗi. Cache giúp tái
sử dụng qua các lần chạy. Một lần eval đầy đủ có tối đa 12 query embeddings
và 12 generation requests với chính sách một attempt của eval. Request đồng thời cho
cùng một embedding được gộp. Generation không cache. Không gọi AI giám khảo.

Nếu index/cache đã có, health và lịch sử không cần gọi model. Key chỉ cần khi
thực sự phải embed hoặc sinh đáp án. `rag:check`, replay và tests không gọi model.

## Kiểm tra và phạm vi

```bash
bun test
bun run typecheck
```

Test mặc định kiểm tra standalone bằng provider fixtures và SQLite thật. Các test
PostgreSQL của luồng tích hợp chỉ chạy khi đặt `RAG_TEST_DATABASE_URL`; standalone
không cần biến này. Không tự gọi Gemini trong bộ test.

Bản này là MVP local cho Markdown/code: index, retrieval, grounded answer,
citation, lưu/đọc hội thoại, feedback và eval. Đã có chat nhiều lượt với lịch sử giới hạn. Chưa có UI hay PDF/PPTX/video. Đây chưa phải server nhiều người dùng để public.
Xem hướng dẫn chạy LMS, kiểm tra enrollment và test PostgreSQL trong [INTEGRATION.md](INTEGRATION.md).

## Retry, quota và hủy request

Chat thử lại tối đa một lần với lỗi mạng, 408, 429 hoặc 500/502/503/504.
Có backoff/jitter và deadline chung 30 giây cho mỗi request provider.
Nếu Retry-After dài hơn 2 giây, trả lỗi ngay để client quyết định thử lại sau;
không retry lỗi quyền truy cập, input hoặc output JSON không hợp lệ.
API trả 429 `MODEL_RATE_LIMITED` (kèm Retry-After nếu provider cung cấp),
503 khi dịch vụ/mạng không sẵn sàng, 504 khi timeout. Chính sách này xử lý
quota từ provider; chưa có quota/rate limiter riêng cho người dùng local.

Request.signal được truyền từ HTTP qua retrieval, cache, embedding và generation.
Hủy một người chờ embedding không hủy những người khác đang dùng chung request;
người chờ cuối cùng hủy thì transport được abort. Hủy trước khi lưu exchange
không để lại cặp message dở dang. Hủy sau khi provider đã nhận request vẫn có
thể bị tính phí. CLI hỏi/eval nhận Ctrl+C khi đang xử lý câu hỏi; eval lưu kết
quả đã hoàn thành và đánh dấu phần còn lại skipped.

Eval dùng đúng một attempt/provider request, giãn cách 6 giây giữa các case.
`RAG_EVAL_INTERVAL_MS` đổi khoảng chờ (0–60000); giãn cách không bảo đảm tránh
mọi giới hạn RPM/TPM. Không dùng retry chat cho benchmark để giữ chi phí giới hạn.

## Shared benchmark quick start

See [datasets/benchmark/README.md](datasets/benchmark/README.md) for the team workflow, Lite dataset and quota notes.
