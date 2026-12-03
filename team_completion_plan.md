# Kế hoạch hoàn thiện dự án LurnKode cho từng thành viên (M1 → M6)

> **Cơ sở lập kế hoạch**: Khảo sát trực tiếp mã nguồn, bộ test và tài liệu trên nhánh `develop` (`f8defc2`).  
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
| **M3** (`apps/assessment-service`) | 🟡 ~75% | 🟢 63/63 pass (in-memory) | 🟢 Khá đầy đủ | **`assessment.repository.ts` đang dùng `Map` in-memory**, chưa nối Postgres |
| **M4** (`apps/rag-service`) | 🔴 ~50% | 🟡 18/18 unit/demo pass | 🔴 Đang bị `.gitignore` chặn | **`createRagApp()` trong `src/app.ts` vẫn `NotImplemented`**, chưa có HTTP API/Dockerfile |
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
  * Với **M4**: Xác minh endpoint lấy tài liệu đủ điều kiện RAG (`published`, `markdown`, `is_rag_source=true`) và kiểm tra quyền truy cập khóa học khớp với `apps/rag-service/src/infra/clients/*`.
* **Dọn dẹp cấu trúc**: Kiểm tra và xử lý các file rỗng vừa merge vào (`infra/db/init.sql`, `packages/shared-types/package.json`, `packages/shared-types/src/index.ts`, `packages/shared-types/src/m2-learning.types.ts`) — điền nội dung thực tế hoặc xóa nếu không dùng.

#### 2. Kiểm thử (Testing)
* Đảm bảo `apps/api/tests/m2-learning/m2.test.ts` chạy xanh 100% sau khi chạy migrations `0002_parallel_misty_knight.sql` và `0003_simple_bedlam.sql`.
* Bổ sung unit/integration test cho các tính năng mới thêm: **course categories**, **prerequisites enforcement khi enroll**, **content moderation reports**, **lesson notifications**, **admin learning stats**, và **internal RAG materials endpoint**.

#### 3. Tài liệu (Docs)
* Cập nhật [M2-Course-Management-Plan.md](file:///d:/LurnKode/docs/M2-Course-Management-Plan.md) thành tài liệu đặc tả API hoàn chỉnh (request/response + status codes cho tất cả endpoints, đặc biệt các endpoints mới để M5 nối UI).
* Cập nhật hướng dẫn seed dữ liệu demo ([e2e-demo-seed.md](file:///d:/LurnKode/docs/guides/e2e-demo-seed.md)) bao gồm cả categories, prerequisites và markdown materials cho M4.

---

### M3 — Assessment & Grading Service (`apps/assessment-service`)

#### 1. Tính năng (Features)
* **🔴 P0 — Chuyển Repository từ In-Memory `Map` sang PostgreSQL + Drizzle**:
  * Hiện tại [assessment.repository.ts](file:///d:/LurnKode/apps/assessment-service/src/repositories/assessment.repository.ts) đang lưu toàn bộ `assessments`, `items`, `attempts`, `answers`, `codeSubmissions`, `testResults` trong `new Map()` → mất sạch dữ liệu khi restart container.
  * Cần triển khai Drizzle repository dựa trên [schema.ts](file:///d:/LurnKode/apps/assessment-service/src/db/schema.ts), tạo migration và chạy tự động khi khởi động (giữ `InMemoryAssessmentRepository` cho unit test nhanh).
* **Sửa script `typecheck` & lockfile**:
  * Trong [package.json](file:///d:/LurnKode/apps/assessment-service/package.json), đổi `"typecheck": "bun check"` thành `"typecheck": "tsc --noEmit"` (hiện đang lỗi `Script not found "check"`).
  * Đồng bộ `bun.lock` tương thích Bun hiện tại của nhóm.
* **Bật cấu hình gọi M6 thật**: Mở 3 biến `JUDGE_API_URL`, `JUDGE_API_TOKEN`, `JUDGE_CALLBACK_TOKEN` trong [apps/assessment-service/docker-compose.yml](file:///d:/LurnKode/apps/assessment-service/docker-compose.yml) (hỗ trợ env override để vẫn giữ fallback `fake-judge` khi dev offline).

#### 2. Kiểm thử (Testing)
* Bổ sung **DB integration tests** cho Drizzle repository (kiểm tra persistence qua restart, idempotency callback với concurrent requests).
* Chạy **E2E test thật với M1 + M2 + M6** (không dùng dev-fallback) cho cả MCQ và Programming (`python` & `cpp`: `AC`, `WA`, `TLE`, `CE`, `RTE`).
* Kiểm tra coverage (`bun test --coverage`) đạt ≥ 80%.

#### 3. Tài liệu (Docs)
* Cùng M6 chốt và đổi trạng thái `OPEN` → `APPROVED` cho mục **A (`M3-01` → `M3-11`)** trong [review-checklist-for-m1-m3.md](file:///d:/LurnKode/docs/M6/review-checklist-for-m1-m3.md).
* Nâng cấp [report_work_m3.md](file:///d:/LurnKode/apps/assessment-service/report_work_m3.md) và [apps/assessment-service/README.md](file:///d:/LurnKode/apps/assessment-service/README.md) thành tài liệu nghiệm thu cuối cùng (kèm hướng dẫn chạy DB migration và tích hợp M6).

---

### M4 — RAG AI Tutor (`apps/rag-service`)

#### 1. Tính năng (Features)
* **🔴 P0 — Hoàn thiện HTTP Server (`createRagApp`)**:
  * Hiện tại [apps/rag-service/src/app.ts](file:///d:/LurnKode/apps/rag-service/src/app.ts) vẫn đang `throw new NotImplemented("createRagApp")`.
  * Cần triển khai đầy đủ Elysia routes: `GET /health`, `POST /conversations`, `GET /conversations`, `POST /conversations/:id/messages`, `POST /messages/:id/feedback`, và internal endpoint `POST /internal/rag/reindex` (bảo vệ bằng `INTERNAL_SERVICE_KEY`).
* **Xác thực & Phân quyền server-side**:
  * Nối `IdentityVerifier` xác thực Bearer JWT từ M1 JWKS (tuyệt đối không tin `userId`/`role` từ body).
  * Kiểm tra quyền truy cập khóa học (course enrollment/ownership qua M2) và quyền sở hữu conversation/message.
* **Persistence cho Conversations/Messages/Feedback**:
  * Triển khai repository lưu hội thoại, câu trả lời có citations, các ca từ chối `out_of_scope` và feedback helpful/unhelpful vào PostgreSQL.
* **Đóng gói Docker & tích hợp stack**:
  * Tạo `apps/rag-service/Dockerfile`, script init `pgvector` schema ([schema.local.sql](file:///d:/LurnKode/apps/rag-service/src/infra/vector/schema.local.sql)), và đưa `rag-service` vào root `docker-compose.yml` (hoặc compose riêng nối `lurnkode-network`), giữ production startup guard không cho chạy ở chế độ MOCK nếu thiếu provider thật.

#### 2. Kiểm thử (Testing)
* Bổ sung **Security & Regression Tests** (theo yêu cầu trong `AGENTS.md`):
  * Cross-course isolation (tuyệt đối không rò rỉ chunk từ khóa học khác).
  * Prompt injection & fabricated citation rejection (citation ID phải tồn tại trong retrieved chunks).
  * Out-of-scope refusal (`out_of_scope`, 0 citations, có lưu refusal).
  * Reindex / unpublish source version (deactivate chunk cũ cho retrieval nhưng giữ nguyên lịch sử citation đã dẫn).
  * Auth/RBAC (401/403 khi thiếu token, sai chủ sở hữu conversation, hoặc dùng internal key để gọi route learner).
* Chạy bộ **Evaluation** (groundedness / faithfulness / refusal accuracy) trên tập câu hỏi mẫu của khóa học thực tế và lưu kết quả.

#### 3. Tài liệu (Docs)
* Kiểm tra lại [.gitignore](file:///d:/LurnKode/.gitignore) (hiện đang ignore `/docs/architecture/m4-*.md`, `/docs/contracts/m4-*.md`, `/docs/plans/m4-*.md`, `/apps/rag-service/**/*.md`) để quyết định những tài liệu chính thức cần commit lên repo cho đợt nộp cuối kỳ.
* Viết `apps/rag-service/README.md`, đặc tả API M4 (để M5 nối UI AI Tutor), và báo cáo kết quả đánh giá (eval report).

---

### M5 — Frontend Web UI (`apps/web/lurnkode-ui`)

#### 1. Tính năng (Features)
* **Nối M4 AI Tutor UI**:
  * Tạo `apps/web/lurnkode-ui/lib/api/rag.ts` gọi `rag-service`.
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
| **Chặng 1 — Đóng các lỗ hổng P0** | M3 nối Postgres; M4 hoàn thiện `createRagApp` + auth; M6 tạo `docker-compose.integration.yml` nối M3 thật; M1 chốt env/gateway | Toàn bộ 4 backend (`api`, `assessment-service`, `rag-service`, `m6-judge`) chạy song song không đụng port và gọi được nhau trên `lurnkode-network` |
| **Chặng 2 — Nối UI, Testing & Docs** | M5 nối M4 + M2 mới + polling M3/M6; M1 hoàn thiện 75 test `todo`; M5/M6 hoàn thiện E2E & CI tổng; Cả nhóm hoàn thiện Docs & báo cáo nghiệm thu | CI xanh 100% cho cả 6 phân hệ trên `develop`, merge lên `main`, có đầy đủ kịch bản & bằng chứng demo End-to-End |
