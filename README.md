# LurnKode — AI-Assisted Programming Learning LMS

> **CO3103 · HK261 · HCMUT** | Đồ án Tổng hợp / Cloud Programming  
> **Nhóm 6 thành viên** | Kiến trúc Microservices: **Next.js · Bun + ElysiaJS · PostgreSQL (`pgvector`) · Redis (`BullMQ`) · Isolated Code Judge**  
> **Live Demo (Render):** https://lurnkode-ui.onrender.com/

**LurnKode** là hệ thống Quản lý Học tập (LMS) chuyên biệt cho đào tạo lập trình, kết hợp quản lý khóa học theo lộ trình (Sequential Lock), gia sư AI dựa trên học liệu khóa học (Evidence-Based RAG Tutor), đánh giá trắc nghiệm & lập trình tự động (Auto Judge với hidden testcases), chấm bài tự luận thủ công, và giám sát liêm chính học thuật.

---

## ✨ Tính năng chính theo Phân hệ (M1 – M6)

| Phân hệ | Vai trò | Tính năng đã triển khai |
|---|---|---|
| **M1 — Auth & RBAC** | Danh tính & Bảo mật | Xác thực **RS256 JWT + JWKS**, HttpOnly Refresh Token rotation, phân quyền 3 vai trò (**Learner**, **Instructor**, **Admin**), bảo vệ RBAC & chống IDOR trên cả API lẫn UI. |
| **M2 — LMS Core** | Quản lý khóa học & học tập | Danh mục (Categories), vòng đời khóa học (`Draft → Published → Unpublished`), ảnh bìa khóa học (upload `<= 1 MB` + fallback mặc định theo danh mục), cấu trúc `Course → Chapter → Lesson → Material`, đăng ký học (idempotent), khóa tuần tự (**Sequential Lock**), theo dõi % tiến độ, Markdown an toàn, thảo luận đa tầng (nested replies), báo cáo nội dung (Content Reports) và thông báo. |
| **M3 — Assessment Service** | Đánh giá & Chấm điểm | Lưu trữ bền vững trên **PostgreSQL (Drizzle ORM)**; hỗ trợ câu hỏi Single-choice, Multiple-choice, Programming (chấm điểm theo tỷ lệ testcase), và **Manual Assignment** (nộp file/link cho giảng viên chấm tay); chống gian lận thời gian làm bài (`startedAt` + `sessionStorage`), giới hạn lượt làm (`maxAttempts`), xem trước bài kiểm tra (**Learner Preview**), và sổ điểm thật (**Live M3 Gradebook**). |
| **M4 — AI Tutor (RAG)** | Gia sư AI có căn cứ | Chỉ lập chỉ mục học liệu Markdown đã publish (`is_rag_source=true`); truy hồi ngữ cảnh theo từng khóa học qua **`pgvector`**; trả lời kèm **Citations** trỏ đúng bài học nguồn; cô lập chéo khóa học (**Course Isolation**); từ chối an toàn câu hỏi ngoài phạm vi (`out_of_scope`) và chống Prompt Injection; lưu lịch sử hội thoại & phản hồi Helpful/Unhelpful. |
| **M5 — Frontend UI** | Giao diện Web (Next.js) | Giao diện 100% tiếng Anh nhất quán cho cả 3 vai trò: Catalog (Search/Filter/Pagination), không gian học tập (`MCQ + Code Lab`, `Assignment`, `AI Tutor`), **Instructor Studio**, **Admin Console**; cơ chế **Smart Polling** (`2s → 4s`, cửa sổ `60s`, tạm dừng khi ẩn tab, trạng thái `"Still grading..."` + `"Refresh Result"`). |
| **M6 — Code Judge & Integrity** | Chấm code tự động & Giám sát | Hàng đợi bất đồng bộ **Redis + BullMQ**; hỗ trợ **Python 3** và **C++ (`g++`)**; trả kết quả chi tiết từng testcase (**`Test Case Breakdown`**: hiện public I/O, ẩn hoàn toàn hidden I/O); phân loại đủ `AC`, `WA`, `CE`, `TLE`, `RTE`; cô lập môi trường (`os.environ`) & giới hạn tài nguyên (`Docker Sandbox` / `prlimit` + `ulimit`); callback có chữ ký & retry exponential backoff về M3; ghi nhận sự kiện liêm chính. |

> **Ngoài phạm vi MVP:** Thanh toán trực tuyến (Payment) và phát trực tiếp (Livestreaming).

---

## 🏗️ Kiến trúc Hệ thống

```mermaid
graph TD
    UI["M5: Next.js Web UI<br/>(Port 3001 / 3000)"] -->|REST API / HTTPS| API["M1/M2: Core API<br/>Bun + ElysiaJS (Port 8000)"]
    UI -->|REST API / Smart Poll| M3["M3: Assessment Service<br/>Bun + ElysiaJS (Port 4003)"]
    UI -->|REST API| M4["M4: RAG Service<br/>Bun + ElysiaJS (Port 4004)"]

    API --> PG[("PostgreSQL 16 + pgvector<br/>(Drizzle ORM)")]
    M3 --> PG
    M4 --> PG
    M4 -->|Gemini API| LLM["LLM & Embedding Provider"]
    M4 -->|Internal Sync| API

    M3 -->|Submit Code Job| M6API["M6: Judge API & Worker<br/>(Port 4000)"]
    M6API --> REDIS[("Redis 7<br/>Cache + BullMQ Queue")]
    M6API -->|Isolated Execution| SBX["Sandbox<br/>(Docker / Subprocess + prlimit)"]
    SBX -->|Verdicts + Per-Testcase Results| M6API
    M6API -.->|Async Webhook Callback + Retry| M3
    M3 -.->|Unlock Lesson Progress| API
```

### Ranh giới kiến trúc quan trọng
- **Next.js (`apps/web/lurnkode-ui`)** chỉ là lớp giao diện, không kết nối trực tiếp cơ sở dữ liệu.
- **Tách biệt luồng Poll chấm bài:** Frontend chỉ poll trạng thái từ DB của **M3**; **M6** chủ động gửi webhook callback (kèm retry exponential backoff và idempotency) về M3 ngay khi chấm xong.
- **Thực thi mã nguồn an toàn:** Mã nguồn học viên là untrusted code — tuyệt đối không chạy trong tiến trình API chính; luôn thực thi cô lập qua Docker Sandbox (môi trường local) hoặc hardened Subprocess + `prlimit`/`ulimit` (chế độ `M6_COMBINED_MODE=true` cho Render Free Tier).
- **Cô lập dữ liệu RAG:** Mọi truy vấn vector ở M4 đều lọc theo `course_id` hợp lệ sau khi xác thực quyền truy cập khóa học từ M1/M2.

---

## 📂 Cấu trúc Thư mục (Monorepo)

```text
LurnKode/
├── apps/
│   ├── api/                    # M1 (Auth/RBAC/JWKS) & M2 (LMS Core API) - Bun + ElysiaJS
│   ├── assessment-service/     # M3 (Assessments, Attempts, Gradebook, Assignments) - Bun + Drizzle
│   ├── rag-service/            # M4 (Chunking, pgvector Retrieval, AI Tutor) - Bun + ElysiaJS
│   └── web/
│       └── lurnkode-ui/        # M5 (Frontend Web Application) - Next.js App Router + Tailwind
├── m6-judge/                   # M6 (Code Judge API, BullMQ Worker, Sandbox Runner, Integrity)
├── packages/                   # Shared schemas / utilities
├── scripts/
│   └── seed-production-demo.ts # Script seed dữ liệu mẫu đầy đủ (idempotent) + index RAG
├── infra/                      # Hạ tầng & cấu hình hỗ trợ
├── docs/
│   ├── guides/                 # Hướng dẫn cài đặt, .env, và Deploy lên Render Free Tier
│   ├── testing/                # Báo cáo kiểm thử hệ thống chuẩn CNPM
│   ├── M6/                     # Kiến trúc M6, ADRs, Contracts & System Readiness Scorecard
│   ├── architecture/           # Tài liệu kiến trúc M4 RAG
│   └── contracts/              # Đặc tả hợp đồng API liên phân hệ
├── docker-compose.yml          # Khởi chạy toàn bộ stack trên local
├── render.yaml                 # Render Blueprint triển khai 5 services + PostgreSQL/Redis
└── DEVELOPER_GUIDE.md          # Hướng dẫn chi tiết cho lập trình viên
```

---

## 🧱 Tech Stack

| Tầng | Công nghệ | Mục đích |
|---|---|---|
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS | Giao diện LMS, Studio, Admin, Code Lab, AI Tutor |
| **Backend Services** | Bun, ElysiaJS, TypeScript | REST API hiệu năng cao cho M1/M2, M3, M4, M6 |
| **Database & ORM** | PostgreSQL 16, Drizzle ORM, `pgvector` | Lưu trữ quan hệ, migration, tìm kiếm vector cosine |
| **Queue & Cache** | Redis 7, BullMQ | Hàng đợi chấm code bất đồng bộ (`concurrency=1`, `lockDuration=180s`) |
| **AI / RAG** | Google Gemini API (LLM + Embedding) | Gia sư AI trích dẫn nguồn theo khóa học |
| **Code Execution** | Docker Sandbox / Subprocess (`g++`, `python3`, `prlimit`) | Thực thi mã nguồn cô lập, giới hạn CPU/RAM/thời gian |
| **CI/CD & Hosting** | GitHub Actions (`.github/workflows/ci.yml`), Docker, Render | Tự động hóa test/lint/typecheck và triển khai |

---

## 🚀 Hướng dẫn Khởi chạy Nhanh (Local Docker)

### 1. Yêu cầu môi trường
- **Docker Desktop** (đang chạy)
- **Bun** `>= 1.2` (để chạy script seed và test cục bộ)
- *(Tùy chọn cho M4 AI Tutor)* **Gemini API Key** cấu hình trong `apps/rag-service/.env`

### 2. Khởi động toàn bộ hệ thống bằng Docker Compose

```bash
# 1. Sao chép file cấu hình mẫu (nếu chưa có)
cp .env.example .env

# 2. Khởi chạy Core (PostgreSQL, Redis, M1/M2 API, M5 UI) kèm M3 Assessment & M4 RAG
docker compose --profile assess --profile rag up -d --build

# 3. Khởi chạy M6 Code Judge (trong thư mục m6-judge)
cd m6-judge
docker compose up -d --build
cd ..
```

### 3. Nạp dữ liệu mẫu (Production-Like Seed)
Script `scripts/seed-production-demo.ts` có tính **idempotent** (chạy lại nhiều lần không lỗi trùng), khởi tạo đầy đủ 2 Admin, 3 Instructor, 15+ Learner, 6–7 Categories, 20 Courses (Published/Draft/Unpublished), 43 tài liệu Markdown đã index RAG, thảo luận lồng nhau, báo cáo nội dung, và bài kiểm tra MCQ + Coding (4 public + 6 hidden testcases/câu):

```bash
bun run scripts/seed-production-demo.ts
```

### 4. Địa chỉ truy cập cục bộ

| Service | URL | Ghi chú |
|---|---|---|
| **Web UI (M5)** | `http://localhost:3001` | Giao diện chính (Learner / Instructor / Admin) |
| **Core API (M1/M2)** | `http://localhost:8000` | Auth, Courses, Enrollment, Admin API (`/api/v1/...`) |
| **Assessment Service (M3)** | `http://localhost:4003` | Healthcheck: `GET /health/ready` (`storage: postgres`) |
| **RAG Service (M4)** | `http://localhost:4004` | AI Tutor & Material Indexing |
| **Code Judge (M6)** | `http://localhost:4000` | Healthcheck: `GET /ready` |

> Chi tiết tài khoản demo và cấu hình biến môi trường xem thêm tại [`docs/guides/e2e-demo-seed.md`](./docs/guides/e2e-demo-seed.md) và [`docs/guides/environment-setup.md`](./docs/guides/environment-setup.md).

---

## 🧪 Kiểm thử & Đảm bảo Chất lượng

### Chạy bộ kiểm thử tự động theo từng phân hệ

```bash
# M1 & M2 Core API
cd apps/api && bunx tsc --noEmit && bun test tests/unit/

# M3 Assessment Service (Unit + PostgreSQL Integration)
cd apps/assessment-service && bunx tsc --noEmit && bun test
# (Với PostgreSQL đang chạy):
# TEST_DATABASE_URL="postgresql://lurnkode_user:lurnkode_password@127.0.0.1:5432/lurnkode_db" bun run test:db

# M5 Frontend UI (Typecheck + Lint + Unit Tests)
cd apps/web/lurnkode-ui && bunx tsc --noEmit && bun run lint && bun test

# M6 Code Judge
cd m6-judge && bunx tsc --noEmit && bun test tests/unit/

# M4 RAG Service (Typecheck)
cd apps/rag-service && bun run typecheck
```

### Kết quả kiểm thử hồi quy mới nhất (nhánh `develop`)
- **Automated Unit & DB Integration Tests:** **420 / 420 PASS (100%)** (`apps/api`: 202, `assessment-service`: 80, `lurnkode-ui`: 37, `m6-judge`: 101).
- **Static Checks:** **0 lỗi TypeScript** trên cả 5 package; **0 lỗi ESLint** ở M5 UI.
- **E2E & Security (Chrome + API):** Pass đầy đủ 3 vai trò (**Learner / Instructor / Admin**), RBAC/IDOR (`403`), chống rò rỉ đáp án/hidden testcase, XSS/SQLi/Prompt Injection cơ bản, `0 console.error`, `0 pageerror`, `0` lỗi `5xx`.
- **Benchmark M6 sát Render Free (`--cpus="0.1" --memory="512m"`):** Chạy tải 10 học viên nộp đồng thời × 15 testcases (150 lượt thực thi) đạt **10/10** đúng verdict, `0 stalled`, `memory.peak = 147.2 MiB / 512 MiB`, `/tmp` sạch 100%, Breaking Point của cửa sổ poll `60s` ở mức ~5 bài nộp đồng thời (các bài sau tự chuyển sang `"Still grading..."` + `"Refresh Result"`).

Xem báo cáo đầy đủ tại:
- [`docs/testing/cnpm-system-test-report.md`](./docs/testing/cnpm-system-test-report.md) — Báo cáo kiểm thử hệ thống chuẩn 4 phần CNPM (Test Plan, Test Cases Matrix, Bug Log, Test Summary).
- [`docs/M6/system-readiness-scorecard.md`](./docs/M6/system-readiness-scorecard.md) — Bảng điểm sẵn sàng hệ thống & chi tiết benchmark tài nguyên.

---

## ☁️ Triển khai lên Render Free Tier

- **Live Demo URL:** https://lurnkode-ui.onrender.com/

Hệ thống đã cấu hình sẵn Blueprint [`render.yaml`](./render.yaml) cho 5 dịch vụ (`lurnkode-ui`, `lurnkode-api`, `assessment-service`, `rag-service`, `m6-judge` ở chế độ `M6_COMBINED_MODE=true` + `M6_SANDBOX_MODE=subprocess`) kết hợp PostgreSQL (`pgvector`) và Redis.

Xem hướng dẫn cấu hình từng bước (biến môi trường, JWT keys, SSL, cold start, và post-deploy smoke test) tại:
👉 **[`docs/guides/deploy-render.md`](./docs/guides/deploy-render.md)**

---

## 👥 Thành viên & Phân công (6 thành viên)

| Module | Vai trò | Trách nhiệm chính |
|---|---|---|
| **M1** | Tech Lead / Auth & Security | Kiến trúc tổng thể, JWT RS256/JWKS, RBAC, bảo mật API |
| **M2** | Core LMS Backend | Quản lý khóa học, Category, Enrollment, Progress, Discussion, Reports |
| **M3** | Assessment Backend | Question bank, Quiz/Assignment, Attempts, Auto/Manual Grading, Gradebook |
| **M4** | AI / RAG Engineer | Chunking Markdown, Embedding, `pgvector` retrieval, Citations, Guardrails |
| **M5** | Frontend / UX Engineer | Next.js UI cho Learner/Instructor/Admin, Code Lab, AI Chat, Smart Polling |
| **M6** | Judge / QA / DevOps | BullMQ Judge Worker, Sandbox hardening, Integrity monitoring, CI/CD, Testing |

---

## 📚 Tài liệu Tham khảo

| Tài liệu | Nội dung |
|---|---|
| [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md) | Hướng dẫn toàn diện cho lập trình viên (setup, kiến trúc, API, testing) |
| [`docs/guides/deploy-render.md`](./docs/guides/deploy-render.md) | Hướng dẫn deploy chi tiết lên Render Free Tier |
| [`docs/testing/cnpm-system-test-report.md`](./docs/testing/cnpm-system-test-report.md) | Báo cáo kiểm thử hồi quy & hệ thống chuẩn CNPM (4 phần) |
| [`docs/M6/system-readiness-scorecard.md`](./docs/M6/system-readiness-scorecard.md) | System Readiness Scorecard & Benchmark M6 trên `0.1 vCPU / 512 MiB` |
| [`docs/guides/getting-started.md`](./docs/guides/getting-started.md) | Thiết lập môi trường phát triển từ đầu |
| [`docs/guides/environment-setup.md`](./docs/guides/environment-setup.md) | Danh mục biến môi trường `.env` cho các dịch vụ |
| [`docs/guides/e2e-demo-seed.md`](./docs/guides/e2e-demo-seed.md) | Hướng dẫn seed dữ liệu demo & danh sách tài khoản kiểm thử |
| [`docs/architecture/m4-rag.md`](./docs/architecture/m4-rag.md) | Kiến trúc chi tiết và quy tắc an toàn của phân hệ M4 RAG |
| [`docs/M6/architecture.md`](./docs/M6/architecture.md) | Kiến trúc phân hệ M6 Code Judge & Sandbox |
| [`docs/README.md`](./docs/README.md) | Mục lục toàn bộ tài liệu dự án |
