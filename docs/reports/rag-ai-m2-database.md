# Kiểm thử RAG-AI với PostgreSQL của M2

Ngày đối chiếu 02/12/2026. Dùng backend M1/M2 trên `develop@620ea22` và adapter RAG đang có trong workspace. M2 sở hữu học liệu, M4 đọc học liệu qua HTTP rồi ghi chỉ mục vào schema `m4_rag` trong **cùng database thử nghiệm**. Cách này kiểm tra được cả điều kiện xuất bản của M2 lẫn truy xuất vector, đồng thời giữ nguyên các bảng nghiệp vụ. [Export M2](../../apps/api/src/modules/m2-learning/internal/internal.service.ts) · [DDL của M4](../../apps/rag-service/src/integrations/lms/vector/schema.local.sql)

## Chạy lại trên máy này

Từ gốc repo, chạy:

```bash
bash scripts/test-rag-m2.sh
```

Script dùng Docker Compose, Bun và `GEMINI_API_KEY` trong `apps/rag-service/.env`. Nó khởi động PostgreSQL, Redis và API, chờ export M2 sẵn sàng, tạo schema M4 nếu cần, rồi nạp khóa CS1QA vào `lurnkode_db` local trong một transaction. Các UUID khớp corpus nên lần chạy sau tái sử dụng khóa và chỉ mục. Mỗi lần đánh giá live có thể tiêu thụ quota Gemini. Khoảng nghỉ mặc định giữa hai câu là 5 giây, điều chỉnh qua `RAG_EVAL_INTERVAL_MS`. [Script](../../scripts/test-rag-m2.sh)

Kết quả mỗi lần chạy nằm ở `apps/rag-service/evaluation-results/m2-cs1qa-<timestamp>.report.json`. Đọc `testResults.errors` trước, rồi xem `retrieval.evidenceRecallAtK`, `finalDecision` và `answerCitationValidity` bên trong `testResults`. File `.traces.json` chứa từng câu và nguồn. File `.review-template.json` đặt câu trả lời cạnh đáp án tham chiếu để chấm nội dung. Khi muốn tạm dừng các dịch vụ, chạy `docker compose stop api redis postgres` tại gốc repo. Volume vẫn giữ dữ liệu.

## Phạm vi đối chiếu nhánh

Đã đối chiếu HEAD của cả 9 nhánh bằng `git ls-remote --heads origin`, cây mã nguồn và các tệp liên quan ở từng ref. Ba nhánh local là `feature/rag-ai`, `integration/rag-m1-m2` (cùng ở `620ea22`) và `main` (ở `a267f50`).

| Nhánh remote | Commit | Kết quả liên quan đến bài thử |
|---|---|---|
| develop | 620ea22 | Có backend M1/M2, export, compose PostgreSQL 16 có pgvector. RAG chỉ có .gitkeep. |
| demo | 0f53cf2 | Cùng cây apps/api với develop. |
| feature/m2-course-management | 27aa972 | Cùng route và truy vấn export. Có thêm migration danh mục, prerequisites và báo cáo nội dung. Dùng migration của nhánh này nếu chạy backend tại commit này. |
| feature/m1-backend | baee375 | Có auth và cùng contract export M2. |
| integration/m1-m2 | d109557 | Đã ghép M1/M2 và có cùng contract export. |
| feature/m3-assessment | 0a90a77 | Cùng cây apps/api với develop. Bài thử truy xuất học liệu không cần chạy assessment. |
| feature/m5-ui | 64eb084 | Có cùng route và truy vấn export. Có thể kiểm tra bằng CLI trước khi nối giao diện. |
| feature/rag-ai | 1237cfe | Có prototype pgvector. Client gọi GET theo ID ở /internal/rag-materials/:id, trong khi M2 chỉ khai báo GET danh sách. Chưa có lệnh integration:eval. |
| main | a267f50 | apps/api và apps/rag-service chỉ có .gitkeep. |

Tại thời điểm khảo sát, commit `1237cfe` chỉ có client lấy material theo ID. Nhánh tích hợp sau khi merge `develop@f8defc2` có client đọc danh sách từ M2 và tìm material theo UUID. [Client ban đầu](https://github.com/VP2802/LurnKode/blob/1237cfe/apps/rag-service/src/infra/clients/lmsMaterialClient.ts) · [Client tích hợp](../../apps/rag-service/src/integrations/lms/clients/lmsMaterialClient.ts)

## Chuẩn bị một bản M2 dùng cho kiểm thử

1. Dùng môi trường local dành riêng cho bài thử. Từ gốc repo, `docker compose up -d --build postgres redis api` dựng PostgreSQL, Redis và API cổng 8000. API chạy `db:migrate` trước khi khởi động. Compose gốc dùng volume bền và tên container cố định, nên kiểm tra đích kết nối trước khi chạy trên máy đã có M2. [Compose](../../docker-compose.yml) · [API Dockerfile](../../apps/api/Dockerfile)
2. Đặt `M2_BASE_URL=http://localhost:8000`, `M2_INTERNAL_SERVICE_KEY` bằng `INTERNAL_SERVICE_KEY` của API và `M4_DATABASE_URL` trỏ tới **lurnkode_db** trên cổng 5432 của stack thử. Dùng tài khoản owner local khi khởi tạo và chạy bài thử bên dưới. DDL bật RLS và thu hồi quyền PUBLIC. Để chạy live cần `GEMINI_API_KEY` và RAG ở chế độ local. [Cấu hình eval](../../apps/rag-service/scripts/integration/evaluate.ts) · [Quyền schema](../../apps/rag-service/src/integrations/lms/vector/schema.local.sql)
3. Từ gốc repo, kiểm tra trạng thái rồi chạy DDL trong một transaction nếu schema chưa tồn tại. Nếu đã có schema, đối chiếu bảng, cột vector(768) và migration hiện có trước khi tái sử dụng. Script demo có thao tác reset schema. [DDL](../../apps/rag-service/src/integrations/lms/vector/schema.local.sql) · [pgvector](https://github.com/pgvector/pgvector#getting-started)

```bash
docker compose exec -T postgres psql -U lurnkode_user -d lurnkode_db \
  -c "SELECT current_database(), to_regnamespace('m4_rag');"
# Chạy một lần khi m4_rag chưa tồn tại
docker compose exec -T postgres psql -X -1 -v ON_ERROR_STOP=1 -U lurnkode_user -d lurnkode_db \
  < apps/rag-service/src/integrations/lms/vector/schema.local.sql
```

## Bài thử nhanh với một học liệu

Nếu DB đã có seed demo, chọn khóa *Introduction to Programming*, bài *What Is a Program?*, material *Programming Foundations Notes*. Văn bản chứa câu “A program is a sequence of instructions that transforms input into output.” Tệp seed có điều kiện riêng về môi trường Docker Desktop/Windows. Trên DB mới, dùng tài khoản Instructor sở hữu khóa để tạo course → chapter → lesson → material Markdown với đoạn văn trên và `isRagSource: true`; sau đó PATCH trạng thái course thành `published`. Đăng nhập bằng Learner và POST `/api/v1/courses/:id/enroll` để kiểm tra quyền hỏi. [Mẫu payload, route và seed](../../apps/api/scripts/seed-e2e-demo.ts) · [Điều kiện seed](../../apps/api/src/scripts/demo-seed-guard.ts)

Từ thư mục `apps/rag-service`, export các biến môi trường đã nêu. Lấy UUID thật qua export. Dùng `M1_ACCESS_TOKEN` của Learner đã đăng ký cho bước hỏi đáp. [Route M2](../../apps/api/src/modules/m2-learning/internal/internal.routes.ts) · [CLI ingest](../../apps/rag-service/scripts/integration/ingest.ts) · [CLI hỏi đáp](../../apps/rag-service/scripts/integration/answer.ts)

```bash
curl -fsS -H "x-internal-service-key: $M2_INTERNAL_SERVICE_KEY" \
  "$M2_BASE_URL/internal/rag-materials" |
  jq '.data[] | {courseId, chapterId, lessonId, materialId, title}'
# Đặt COURSE_ID và MATERIAL_ID theo dòng vừa chọn
bun scripts/integration/ingest.ts "$MATERIAL_ID"
bun scripts/integration/ingest.ts "$MATERIAL_ID"
bun scripts/integration/answer.ts "$COURSE_ID" 'What does a program transform?'
```

Lần đầu kỳ vọng `indexed`, lần hai `unchanged` nếu nội dung và cấu hình giữ nguyên. Đáp án phải diễn đạt “input into output”; đối chiếu ID và đoạn trích citation với export. Có thể xác minh bằng SQL dưới đây trên DB thử. [Quản lý phiên bản và truy xuất](../../apps/rag-service/src/integrations/lms/vector/pgvectorStore.ts)

```sql
SELECT s.course_id, s.material_id, s.status, count(c.id) AS active_chunks
FROM m4_rag.rag_sources s
LEFT JOIN m4_rag.rag_chunks c
  ON c.material_id = s.material_id AND c.version_key = s.active_version
GROUP BY s.course_id, s.material_id, s.status;
```

| Ca bổ sung | Dấu hiệu đạt |
|---|---|
| Markdown chưa bật RAG, video, slide, hoặc Markdown đã bật nhưng khóa còn draft | Material vắng trong export và không sinh chunk mới. |
| Sửa nội dung rồi ingest lại cùng ID | Version active đổi; trả lời và citation phản ánh nội dung mới. |
| Tắt cờ RAG rồi ingest lại ID cũ | Nguồn thành inactive; truy vấn mới không còn hit từ nguồn đó. Cần kích hoạt ingest lại hoặc đối soát các ID cũ để xử lý việc rút nguồn. |
| Learner chưa enroll hoặc hỏi khóa khác | Truy cập khóa chưa enroll bị từ chối. Với hai khóa đã enroll, mọi hit phải thuộc đúng khóa đang hỏi. |
| Câu hỏi ngoài nội dung | Kỳ vọng out_of_scope, không gắn citation giả. Lỗi provider hoặc DB phải được ghi là lỗi lần chạy. |

Quyền hiện được kiểm tra theo khóa qua `/api/v1/auth/me` và `/api/v1/my/enrollments`. Nếu yêu cầu ẩn nội dung bài còn khóa theo tiến độ, cần kiểm thêm quyền theo lesson trước khi trả chunk cho learner. [Kiểm tra enrollment](../../apps/rag-service/src/integrations/lms/clients/lmsCourseAccessClient.ts) · [Kiểm thử tiến độ M2](../../apps/api/scripts/seed-e2e-demo.ts)

## Đánh giá bằng bộ câu hỏi cố định

Trong một khóa thử riêng, tạo 12 material Markdown từ `datasets/cs1qa-mini/corpus.json` qua API M2, giữ nguyên `title` và `textContent`, bật RAG và publish khóa. Với mỗi lần tạo, lưu `material-map.json` dạng `{"<materialId trong corpus>":"<UUID M2 trả về>"}`. Cờ `--corpus` chỉ xác nhận dữ liệu tham chiếu. CLI kiểm tra câu trích mẫu khớp với văn bản M2 trước khi gọi model. [Corpus](../../apps/rag-service/datasets/cs1qa-mini/corpus.json) · [Đối chiếu nguồn](../../apps/rag-service/src/integrations/lms/evaluationSession.ts)

```bash
# Trong apps/rag-service, COURSE_ID là UUID của khóa chứa đủ corpus
bun run integration:eval --live --m2-only \
  --dataset datasets/cs1qa-mini/dataset.json --corpus datasets/cs1qa-mini/corpus.json \
  --course-id "$COURSE_ID" --material-map material-map.json \
  --out evaluation-results/m2-cs1qa
```

Xem `.traces.json` để đối chiếu từng retrieval, `.report.json` để đọc kết quả và `.review-template.json` để chấm câu trả lời theo bằng chứng. Có 10 câu calibration và 10 câu test. Chế độ `--m2-only` dùng danh tính đánh giá nội bộ và chỉ ingest tài liệu xuất hiện trong gold evidence. Muốn đo trên toàn khóa có nguồn gây nhiễu, ingest toàn bộ material hợp lệ của khóa thử, sau đó chạy lại cùng tham số, bỏ `--m2-only` và cung cấp token Learner. [Evaluator](../../apps/rag-service/scripts/integration/evaluate.ts)

## Kết quả đã kiểm chứng

Trong workspace, `bun run typecheck` thành công. `bun test` trả 93 pass, 4 skip, 0 fail. Riêng ba tệp kiểm tra adapter M2, session đánh giá và HTTP integration có 11/11 pass. `integration:eval --check` xác thực 12 tài liệu và 20 câu hỏi (12 có đáp án, 8 ngoài phạm vi), với `measuredQuality: false`. Các số trên thuộc lần kiểm tra offline. Kết quả live dùng PostgreSQL và Gemini được ghi bên dưới. [Bộ test](../../apps/rag-service/tests) · [Dataset](../../apps/rag-service/datasets/cs1qa-mini/dataset.json)

### Kết quả live ngày 02/12/2026

Chạy `cs1qa-mini20-v1` qua export M2 trên PostgreSQL 16.16, pgvector 0.8.7, 12 nguồn active và 12 chunks. Lần đầu 6/20 câu lỗi sau bước retrieval. Lần chạy lại cách nhau 5 giây hoàn thành 20/20 với Gemini 3.5 Flash Lite, topK=5, minScore=0.55. Lần chạy có ID `m2-cs1qa-20261202-213244`. Kết quả bên dưới chỉ tính trên 10 câu test giữ riêng.

| Chỉ số | Kết quả |
|---|---|
| Truy xuất đúng evidence trong top 5 | 6/6 câu có đáp án, MRR 0,917 |
| Từ chối đúng câu ngoài phạm vi | 4/4 |
| Từ chối nhầm câu có bằng chứng | 3/6 |
| Quyết định trả lời hoặc từ chối đúng | 7/10 |
| Citation đúng định danh, phiên bản và đoạn trích ở các câu đã trả lời | 3/3 |

Đối chiếu nội dung 3 câu đã trả lời với mã nguồn được trích, cả ba mô tả đúng hành vi chính của `move_and_drop`, `calculate` và `merge`. Đây là rà soát của trợ lý trên 3 câu. Chưa có điểm faithfulness độc lập do giảng viên hoặc người chấm cung cấp. Bộ test là corpus công khai nạp vào một khóa M2 phục vụ kiểm thử. [Báo cáo máy](m4-cs1qa-eval.json)

### Rà soát ba ca từ chối nhầm ngày 04/12/2026

Trong trace `m2-cs1qa-20261202-213244`, cả ba đoạn chuẩn đều nằm trong top 5 và vượt ngưỡng 0,55 trước khi sinh câu trả lời.

| Câu test | Chủ đề | Hạng đoạn có bằng chứng | Điểm cosine |
|---|---|---:|---:|
| cs1qa-test-000147 | Giải thích mã task 5 | 1 | 0,698 |
| cs1qa-test-000214 | Vì sao phân biệt hai tình huống harvest | 2 | 0,728 |
| cs1qa-test-000047 | Số 0 tăng khi đổi cơ số | 1 | 0,686 |

Trace cũ chỉ lưu câu trả lời cuối. Có thể xác định việc từ chối xảy ra sau bước chọn nguồn; dữ liệu lưu lại chưa đủ để phân biệt model chủ động từ chối với trường hợp đoạn trích bị bộ kiểm tra loại. CLI tích hợp hiện ghi `diagnostic.outcome` cho mỗi ca, gồm `model_refusal`, `invalid_evidence` hoặc `no_hits`. Một lần gọi lại đo hành vi hiện tại và có thể cho kết quả khác lần trước.

Đối với câu tổng quan, CLI và bước chấm replay sử dụng các đoạn theo thứ tự tài liệu mà web chuyển cho model. Điểm giữ chỗ 0 của các đoạn này không tham gia lọc cosine. Đối với câu tìm kiếm ngữ nghĩa, CLI vẫn áp dụng top K và ngưỡng. Replay 20 câu của trace trên tái tạo đúng báo cáo gốc.

### Đọc mã và kiểm tra nguyên nhân từ chối ngày 05/12/2026

Khi gửi lại đúng câu hỏi và các đoạn vượt ngưỡng từ trace cũ, Gemini 3.5 Flash Lite chủ động từ chối cả ba ca 000147, 000214 và 000047. Cả ba lần dừng trước bước kiểm tra citation. Đây là lý do quan sát được khi chạy lại. Trace tháng 12 ban đầu chỉ lưu trạng thái cuối.

Thử nghiệm giữ top K = 5, cosine tối thiểu 0,55 và bộ kiểm tra trích nguyên văn. Prompt mới hướng dẫn lần theo thao tác và luồng điều khiển trong mã, làm rõ tên gọi khác biệt khi có căn cứ và chỉ giải thích ý định tác giả khi nguồn ghi rõ. Với 000147, Tutor mô tả đúng vòng zigzag. Với 000047, Tutor chỉ ra phép chia tạo số thực và gợi ý chia nguyên. Với 000214, Tutor vẫn từ chối câu hỏi về “harvest1” dù mã có hai hàm tên “harvest” và “harvest2”.

| Bộ câu hỏi | Prompt trước | Prompt đọc mã |
|---|---:|---:|
| 10 câu test CS1QA, quyết định đúng trên ngữ cảnh đã lưu | 7/10 (lượt gốc) | 9/10, gồm 5/6 câu có đáp án và 4/4 câu thiếu nguồn |
| 5 câu mới với ngữ cảnh cố định từ ba ca lỗi | 5/5 | 5/5 |
| 5 câu mới về các tài liệu khác trong cùng khóa, truy xuất mới | 5/5 | 5/5 |

Bộ cuối chạy bằng CLI M2 internal trên PostgreSQL và Gemini. Prompt đối chứng dùng lại đúng các đoạn đã lấy cho từng câu. Đoạn chuẩn đứng đầu ở cả ba câu có đáp án. Đọc lại các câu trả lời của bản mới cho thấy kết quả khớp mã nguồn (Fibonacci trả [0], robot quay đầu sau khi thả beeper, hàm kiểm tra tam giác trả 0). Hai câu hỏi về giá báo và tên giảng viên đều được từ chối. Mỗi biến thể chạy một lần mỗi câu; chưa có điểm chấm độc lập hoặc dữ liệu từ khóa mới. [Bộ câu hỏi](../../apps/rag-service/datasets/cs1qa-mini/code-reading-probes.json) · [Quyết định, câu trả lời, nguồn và trích dẫn](m4-code-reading-eval.json)
