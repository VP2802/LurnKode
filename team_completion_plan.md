# Kế hoạch hoàn thiện dự án LurnKode cho từng thành viên (M1 → M6)

> **Cơ sở lập kế hoạch**: Khảo sát trực tiếp mã nguồn, bộ test và tài liệu trên nhánh `develop` (`f8defc2`).  
> **Cập nhật M4 ngày 04/12/2026.** Backend đã có trên nhánh `feature/rag-ai` tại `e9745b8`. Phần tổng quan khóa học và các thí nghiệm reranker đang ở workspace local. Các phân hệ khác dùng mốc khảo sát ban đầu.
> **Mục tiêu**: Đưa toàn bộ 6 phân hệ đạt mức hoàn chỉnh để tích hợp End-to-End, đạt chuẩn kiểm thử (`tdd-workflow`) và đủ tài liệu nghiệm thu cuối kỳ.

```mermaid
flowchart TD
    M1["M1: Auth, Gateway & CI Env"] --> M2["M2: Learning & Internal APIs"]
    M1 --> M3["M3: Assessment + Postgres"]
    M1 --> M4["M4: RAG HTTP API + Auth"]
    M2 --> M3
    M2 --> M4
    M3 <--> M6["M6: Judge Sandbox + E2E + CI"]
    M2 --> M5["M5: Web UI (M2/M3/M4)"]
    M3 --> M5
    M4 --> M5
```

---

## Tổng quan mức độ hoàn thiện hiện tại

| Module | Tính năng (Features) | Kiểm thử (Testing) | Tài liệu (Docs) | Điểm nghẽn lớn nhất (P0) |
|---|---|---|---|---|
| **M1** (`apps/api`) | 🟡 ~85% | 🟡 125 pass / **75 `todo`** | 🟡 Tương đối tốt | Hoàn thiện 75 test `todo`, chuẩn hóa `.env` test & routing gateway |
| **M2** (`apps/api/m2-learning`) | 🟢 ~95% | 🟡 Có `m2.test.ts` (cần DB/.env) | 🟡 Có plan, thiếu API ref | Chạy xanh `m2.test.ts` trên CI + dọn file rỗng |
| **M3** (`apps/assessment-service`) | 🟢 100% (PostgreSQL + Drizzle + M1/M2/M6 live) | 🟢 78/78 unit+DB pass (95.1% lines) + 4/4 live E2E pass | 🟢 Hoàn thiện nghiệm thu + chốt M3-01..M3-11 | Đã hoàn thành trên nhánh `feature/m3-assessment` |
| **M4** (`apps/rag-service`) | HTTP, JWT M1, enrollment M2, PostgreSQL/pgvector và Docker đã tích hợp | 104/104 test trên bản backend, gồm E2E local | [API cho M5](docs/contracts/m4-rag-api.md) | Giảm từ chối nhầm và nối giao diện học viên |
| **M5** (`apps/web/lurnkode-ui`) | 🟡 ~75% | 🔴 Chỉ có **1 file test** | 🟡 Thiếu UI guide | Chưa nối M4 AI Tutor UI, chưa nối M2 mới (categories/reports/stats), thiếu test UI |
| **M6** (`m6-judge`) | 🟢 ~90% | 🟢 84/84 unit pass | 🟢 Rất tốt (ADR + Contracts) | Nối Docker `lurnkode-network` với M3 thật, đóng checklist M1/M3, chạy E2E & CI tổng |

---

## Chi tiết công việc từng thành viên (M1 → M6)

### M1 — Auth, Identity, Gateway & Security (`apps/api`)

#### 1. Tính năng (Features)
* **Chuẩn hóa Gateway / Proxy & CORS**: Xác nhận quy ước route/proxy tới M3 (`:4003`), M4 (`:4004`) và thống nhất `ALLOWED_ORIGINS`, `INTERNAL_SERVICE_KEY` giữa root `docker-compose.yml` và các service con.
* **Integrity Events / Audit endpoint**: Thống nhất với M6 (`M1-06` trong [review-checklist-for-m1-m3.md](file:///d:/LurnKode/docs/M6/review-checklist-for-m1-m3.md)) xem M1 có tiếp nhận technical integrity events hay để M6 lưu trữ/truy vấn nội bộ.
* **Kiểm tra lệch contract với M5**: Đóng toàn bộ các điểm còn mở trong [m1-backend-vs-m5-ui.md](file:///d:/LurnKode/docs/reports/m1-backend-vs-m5-ui.md).

#### 2. Kiểm thử (Testing)
* **Hoàn thiện 75 test đang ở trạng thái `todo`** trong `apps/api/tests/unit` (Auth login/register/changePassword, Session create/rotate/revoke/reuse-detection, User profile & Admin role/status management).
* **Tạo test harness độc lập cho Integration Tests**: Tự động sinh RSA test key pair trong test setup (không phụ thuộc file `.env` thủ công) để `jwks.test.ts`, `auth`, `users`, `admin-bootstrap` chạy xanh 100% trong CI.
* Chạy `bun test --coverage` và đạt ngưỡng **≥ 80%** cho các service bảo mật (token, session, RBAC).

#### 3. Tài liệu (Docs)
* Cập nhật tài liệu **M1 Auth & RBAC Contract** (JWKS URL, JWT claims `sub`/`role`/`iss`/`aud`, internal service auth headers) để M3/M4/M6/M5 tham chiếu thống nhất.
* Cập nhật [environment-setup.md](file:///d:/LurnKode/docs/guides/environment-setup.md) với đầy đủ biến môi trường của cả hệ thống.

---

### M2 — Course Management & Learning (`apps/api/src/modules/m2-learning`)

#### 1. Tính năng (Features)
* **Khớp hợp đồng nội bộ (Internal Contracts)**:
  * Với **M3**: Xác minh `GET /api/v1/my/enrollments` và `GET /api/v1/courses/:id` (course ownership) trả đúng schema mà `apps/assessment-service/src/clients/course.client.ts` mong đợi.
  * **Với M4**, đã kiểm tra export học liệu và enrollment trên stack local. Việc còn lại là gọi reindex bằng material ID khi sửa nội dung, tắt cờ RAG hoặc rút xuất bản. [Luồng M2–M4](docs/architecture/m4-rag.md)
* **Dọn dẹp cấu trúc**: Kiểm tra và xử lý các file rỗng vừa merge vào (`infra/db/init.sql`, `packages/shared-types/package.json`, `packages/shared-types/src/index.ts`, `packages/shared-types/src/m2-learning.types.ts`) — điền nội dung thực tế hoặc xóa nếu không dùng.

#### 2. Kiểm thử (Testing)
* Đảm bảo `apps/api/tests/m2-learning/m2.test.ts` chạy xanh 100% sau khi chạy migrations `0002_parallel_misty_knight.sql` và `0003_simple_bedlam.sql`.
* Bổ sung unit/integration test cho các tính năng mới thêm: **course categories**, **prerequisites enforcement khi enroll**, **content moderation reports**, **lesson notifications**, **admin learning stats**, và **internal RAG materials endpoint**.

#### 3. Tài liệu (Docs)
* Cập nhật [M2-Course-Management-Plan.md](file:///d:/LurnKode/docs/M2-Course-Management-Plan.md) thành tài liệu đặc tả API hoàn chỉnh (request/response + status codes cho tất cả endpoints, đặc biệt các endpoints mới để M5 nối UI).
* Cập nhật hướng dẫn seed dữ liệu demo ([e2e-demo-seed.md](file:///d:/LurnKode/docs/guides/e2e-demo-seed.md)) bao gồm cả categories, prerequisites và markdown materials cho M4.

---

### M3 — Assessment & Grading Service (`apps/assessment-service`)

#### Đã hoàn thiện trên nhánh `feature/m3-assessment` (11/12/2026)

* **✅ P0 — Repository PostgreSQL + Drizzle & Auto-Migration**:
  * Đã triển khai `DrizzleAssessmentRepository` dựa trên 6 bảng trong `src/db/schema.ts`, giữ lại `InMemoryAssessmentRepository` cho unit test offline (`ASSESSMENT_STORAGE=postgres|memory`, production bắt buộc `postgres`).
  * Đã sinh SQL migration chính thức bằng `drizzle-kit` (`src/db/migrations/0000_glorious_the_leader.sql`) và tự động chạy migration khi khởi động qua `src/db/migrate.ts` (có `pg_advisory_lock` + startup retry).
  * Nâng cấp `GET /health/ready` kiểm tra kết nối PostgreSQL thực tế (`SELECT 1`), bổ sung `recordJudgeResult` với PostgreSQL row lock (`SELECT ... FOR UPDATE`) và `completeAttemptAtomically` chống duplicate test results / duplicate domain events khi callback đến đồng thời.
* **✅ Script `typecheck`, `bun.lock`, Docker & CI**:
  * Đã sửa `"typecheck": "tsc --noEmit"` (0 lỗi), đồng bộ `bun.lock` (`lockfileVersion: 1`, tương thích Bun `1.3.14` của CI và Docker với `--frozen-lockfile`).
  * Đã bật `JUDGE_API_URL`, `JUDGE_API_TOKEN`, `JUDGE_CALLBACK_TOKEN` trong `apps/assessment-service/docker-compose.yml` (hỗ trợ `JUDGE_API_URL=""` để fallback về `scripts/fake-judge.ts`), thêm `.dockerignore` và `HEALTHCHECK` trong `Dockerfile`.
  * Đã nâng cấp job `assessment-m3` trong `.github/workflows/ci.yml` chạy `bun install --frozen-lockfile`, `bun run typecheck`, `bun test --coverage`, và `bun run test:db` với container `postgres:16-alpine`.
* **✅ Kiểm thử & Độ phủ**:
  * `bun run typecheck`: 0 lỗi.
  * Unit + Contract + PostgreSQL Drizzle integration tests: **78/78 pass (293 assertions)**, coverage đạt **89.15% Functions / 95.08% Lines** (vượt ngưỡng ≥ 80%), kiểm chứng persistence qua restart và 8 concurrent callbacks idempotent.
  * Live Full-Stack E2E (`M1 + M2 + M3 Postgres + M6 Docker sandboxes`, không dùng dev-fallback): **3/3 pass (221 assertions)** trong `src/tests/e2e/full-stack.e2e.test.ts` (MCQ + Python `AC`/`WA`/`TLE`/`RTE` + C++ `AC`/`CE`/`RTE` + M1 JWKS/Gateway + M2 ownership/enrollment) và **1/1 pass** cho `m6-judge/tests/e2e/m3-m6.e2e.test.ts` (`callbackDead: 0`, dữ liệu bền vững sau `docker restart lurnkode-assessment-service`).
* **✅ Tài liệu & Chốt hợp đồng**:
  * Đã chốt và chuyển toàn bộ mục **A (`M3-01` → `M3-11`, bao gồm chính sách retention 90 ngày `M3-10`)** sang `APPROVED` trong `docs/M6/review-checklist-for-m1-m3.md`.
  * Đã nâng cấp `apps/assessment-service/README.md` và `apps/assessment-service/report_work_m3.md` thành tài liệu nghiệm thu cuối cùng.

---

### M4 — RAG AI Tutor (`apps/rag-service`)

#### Đã tích hợp trên nhánh M4

- M4 chạy bằng Docker ở cổng 4004. API xác minh JWT qua JWKS của M1, kiểm tra enrollment qua M2 và quyền sở hữu hội thoại/tin nhắn. PostgreSQL lưu câu trả lời, trích dẫn, lượt từ chối và feedback. Nhóm có thể chạy backend và nối giao diện theo [README M4](apps/rag-service/README.md) và [hợp đồng HTTP](docs/contracts/m4-rag-api.md).
- Ngày 03/12, typecheck thành công và **104/104 test** qua trên bản backend với PostgreSQL thật và Docker. Phạm vi gồm cách ly khóa, từ chối citation bịa, giữ nguồn lịch sử sau reindex, và luồng Learner từ đăng ký khóa đến hỏi đáp và gửi feedback. [Checklist nghiệm thu](docs/plans/m4-rag-checklist.md)

#### Chất lượng trả lời và quyết định về reranker

| Phép đo | Kết quả và quyết định |
|---|---|
| Gemini trên 12 học liệu CS1QA đã index trong M2 | Trong 10 câu test giữ riêng, top 5 có đủ bằng chứng cho 6/6 câu có đáp án. Tutor vẫn từ chối 3/6 câu này và từ chối đúng 4/4 câu ngoài phạm vi. Quyết định trả lời hoặc từ chối đúng **7/10**. [Báo cáo live](docs/reports/rag-ai-m2-database.md) |
| Pilot local trên 7 khóa giả lập, 56 câu | Train bằng 96 cặp. Trên hai khóa test, TF-IDF và reranker cùng chọn đúng nguồn đầu tiên cho **7/8** câu Hệ điều hành và **8/8** câu Digital Images. [Kết quả pilot](apps/rag-service/datasets/course-transfer-pilot/result.json) |
| Xếp lại đúng 5 đoạn M4 đã truy xuất, giữ riêng nguyên khóa để test | Train trên CS1QA, test Python Theory đạt **8/8** cho cả hai cách. Ở chiều ngược lại, vector đạt **9/12**, reranker đạt **8/12**. M4 tiếp tục dùng thứ hạng vector. Thí nghiệm này chỉ đo chọn nguồn. [Kết quả từng câu](docs/reports/m4-cross-course-reranker.json) |

#### Việc tiếp theo

1. **M4** đã tái hiện ba ca do Gemini chủ động từ chối. Hướng dẫn đọc mã mới khắc phục hai ca trên cùng ngữ cảnh, đưa quyết định đúng lên 9/10. Ca còn lại hỏi về tên hàm khác với tên trong học liệu. [Chi tiết từng ca](docs/reports/rag-ai-m2-database.md)
2. **M4** đã sửa CLI và replay ở workspace để giữ danh sách nguồn tổng quan của web. Test hồi quy kiểm tra thứ tự và số đoạn khi top K nhỏ hơn số nguồn. Bước tiếp theo là chấm độ phủ ý trong câu trả lời trên khóa mới.
3. **M4 và người phụ trách học liệu** lập đáp án chuẩn cho một khóa mới, giữ kín câu test và chấm độ đúng, độ bám nguồn, độ phủ ý khi tổng hợp. Dùng CS1QA làm bộ hồi quy. [Kế hoạch đánh giá](docs/plans/m4-evaluation-cycle.md)
4. **M5** nối màn hình học với API M4 và chạy E2E từ giao diện cho cả câu có trích dẫn, câu ngoài phạm vi và thao tác feedback. **M2** kích hoạt reindex khi học liệu thay đổi.

---

### M5 — Frontend Web UI (`apps/web/lurnkode-ui`)

#### 1. Tính năng (Features)
* **Nối M4 AI Tutor UI**:
  * Tạo `apps/web/lurnkode-ui/lib/api/rag.ts` gọi M4 qua proxy của M5, chuyển tiếp Bearer token của học viên. [Hợp đồng API đã có](docs/contracts/m4-rag-api.md)
  * Xây dựng khung chat AI Tutor trong trang học (`/learn/[courseId]/[lessonId]`) hiển thị câu trả lời, danh sách trích dẫn (citations có link/vị trí bài học), trạng thái từ chối ngoài phạm vi (`out_of_scope`), và nút feedback (👍/👎).
* **Hoàn thiện luồng M3 ↔ M6 trên UI**:
  * Trong `lesson-quiz-card.tsx`, bổ sung polling (hoặc refresh trạng thái) khi bài nộp code trả về `202 Accepted` / `grading` cho đến khi M6 callback hoàn tất và hiển thị verdict (`AC`/`WA`/`TLE`/`CE`/`RTE`) + chi tiết public test cases.
  * Đảm bảo chọn ngôn ngữ khớp M6 (`python`, `cpp`) và hiển thị giới hạn CPU/RAM/Time.
* **Nối các tính năng M2 mới vào UI**:
  * Bộ lọc **Categories** ở trang catalog (`/course/catalog`), hiển thị **Prerequisites** ở trang khóa học, nút báo cáo vi phạm (**Reports**), **Lesson Notifications**, và trang **Admin Learning Stats** / quản trị categories & reports.
* **Bảo mật Dependency**: Nâng cấp Next.js từ `16.4.3` lên bản vá mới nhất để hết cảnh báo security vulnerability khi `bun run build`.

#### 2. Kiểm thử (Testing)
* Hiện tại frontend chỉ có đúng **1 file test** ([lib/auth-routing.test.ts](file:///d:/LurnKode/apps/web/lurnkode-ui/lib/auth-routing.test.ts)).
* Bổ sung **Unit/Component Tests** (Vitest / Bun test + Testing Library) cho: Auth forms & guards, `assessments.ts` / `rag.ts` API clients, `lesson-quiz-card.tsx` (MCQ + Code editor + loading/error states).
* Bổ sung **E2E Smoke Tests (Playwright)** cho 4 luồng cốt lõi:
  1. Learner đăng ký/đăng nhập → duyệt catalog → đăng ký khóa học → học bài.
  2. Learner làm MCQ + nộp code bài lập trình → nhận điểm.
  3. Learner hỏi AI Tutor → nhận câu trả lời có citation & ca bị từ chối `out_of_scope`.
  4. Instructor tạo khóa học/bài học/quiz → publish.

#### 3. Tài liệu (Docs)
* Viết `apps/web/lurnkode-ui/README.md` (biến môi trường `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_ASSESSMENT_API_URL`, `NEXT_PUBLIC_RAG_API_URL`, cách chạy dev/build).
* Bổ sung tài liệu hướng dẫn sử dụng (User Guide + screenshots các luồng Learner / Instructor / Admin) cho báo cáo cuối kỳ.

---

### M6 — Code Judge, Sandbox, Integrity & CI/QA (`m6-judge` + `.github/workflows`) *(Vai trò của bạn)*

#### 1. Tính năng & Tích hợp (Features & Integration)
* **Nối Docker & Network với M3 thật** (tách nhánh từ `develop`):
  * Sửa [m6-judge/docker-compose.yml](file:///d:/LurnKode/m6-judge/docker-compose.yml) dùng port có thể override (`5434:5432` cho Postgres, `6381:6379` cho Redis) để không đụng root stack (`5432`/`6379`) và M3 (`5433`/`6380`).
  * Tạo `m6-judge/docker-compose.integration.yml` gắn `judge-api` và `judge-dispatcher` vào external network `lurnkode-network`, trỏ `CALLBACK_URL=http://assessment-service:4003/internal/v1/judge-results`, giữ `judge-worker`/DB/Redis cô lập nội bộ.
* **Xác minh thực tế hợp đồng M3 ↔ M6**:
  * Test chạy thật các verdict: `AC`, `WA`, `TLE`, `CE` (C++), `RTE` và `MLE` (exit 137 / OOM — chốt rõ mapping `MLE` vs `RTE` với M3).
  * Kiểm tra cơ chế retry callback (khi M3 tạm dừng rồi bật lại → dispatcher tự gửi lại và M3 xử lý idempotent).
* **Nâng cấp CI tổng toàn dự án (`.github/workflows/ci.yml`)**:
  * Bổ sung job kiểm tra tự động cho **tất cả** phân hệ trên mỗi PR vào `develop`/`main`: `apps/api` (typecheck + unit tests), `apps/assessment-service` (typecheck + tests), `apps/rag-service` (typecheck + tests), `apps/web/lurnkode-ui` (build), và `m6-judge` (typecheck + unit/integration tests).

#### 2. Kiểm thử (Testing)
* Chạy toàn bộ bộ **Integration & E2E tests** của M6 với Docker daemon (`bun test tests/integration` và `bun test tests/e2e/e2e.test.ts` — sandbox isolation, network disabled, read-only FS, OOM/TLE kill, cleanup container).
* Viết thêm **Cross-module E2E Test script (M3 ↔ M6)**: gọi API M3 nộp code Python & C++ → M6 chấm trong Docker sandbox → callback về M3 → xác nhận điểm số & trạng thái attempt `completed`.
* Chạy `bun run test:cov` đảm bảo coverage ≥ 80% và thêm stress/concurrency test nhỏ (nhiều bài nộp đồng thời vào Redis/BullMQ queue).

#### 3. Tài liệu (Docs)
* Cùng M1 và M3 rà soát và ký chốt toàn bộ bảng [review-checklist-for-m1-m3.md](file:///d:/LurnKode/docs/M6/review-checklist-for-m1-m3.md) (chuyển trạng thái từ `OPEN` sang `APPROVED` / `DECIDED`).
* Viết **Integration & QA Runbook** hướng dẫn dựng toàn bộ hệ thống (Root + M3 + M4 + M6) bằng Docker Compose cho buổi demo cuối kỳ.
* Tổng hợp **Báo cáo QA / Test Evidence cuối kỳ** (CI badges/logs, kết quả E2E toàn hệ thống, minh chứng sandbox security).

---

## Lộ trình phối hợp đề xuất (2 chặng)

| Chặng | Trọng tâm | Đầu ra bắt buộc (Definition of Done) |
|---|---|---|
| **Chặng 1 — Đóng các lỗ hổng P0** | M3 nối Postgres; tích hợp backend M4 đã kiểm thử từ `feature/rag-ai` vào `develop`; M6 tạo `docker-compose.integration.yml` nối M3 thật; M1 chốt env/gateway | Toàn bộ 4 backend (`api`, `assessment-service`, `rag-service`, `m6-judge`) chạy song song không đụng port và gọi được nhau trên `lurnkode-network` |
| **Chặng 2 — Nối UI, Testing & Docs** | M5 nối M4 + M2 mới + polling M3/M6; M1 hoàn thiện 75 test `todo`; M5/M6 hoàn thiện E2E & CI tổng; Cả nhóm hoàn thiện Docs & báo cáo nghiệm thu | CI xanh 100% cho cả 6 phân hệ trên `develop`, merge lên `main`, có đầy đủ kịch bản & bằng chứng demo End-to-End |
