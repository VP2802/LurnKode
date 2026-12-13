# Hướng dẫn Deploy LurnKode lên Render (100% Free Tier)

Tài liệu này hướng dẫn từng bước triển khai toàn bộ hệ thống **LurnKode LMS (M1 → M6)** lên **Render Free Tier** bằng Blueprint [`render.yaml`](../../render.yaml) đã được tối ưu sẵn (0 USD/tháng, chịu tải dưới trần `512 MB RAM / 0.1 vCPU`).

---

## 1. Kiến trúc triển khai trên Render Free Tier

| Thành phần | Tên Service trên Render | Runtime / Dockerfile | Healthcheck | Ghi chú |
|---|---|---|---|---|
| **Database** | `lurnkode-db` | Render PostgreSQL (Free) | — | Dùng chung 1 DB cho M1/M2 (`public`), M3 (`assessments`, `manual_assignment_submissions`, ...), M4 (`m4_rag` schema + `pgvector`), M6 (`judge_*`) — không trùng bảng. |
| **Queue / Cache** | `lurnkode-redis` | Render Key Value (Free) | — | Dùng chung, M6 cô lập bằng `M6_REDIS_PREFIX=m6`. |
| **M1/M2 Gateway & LMS** | `lurnkode-api` | `apps/api/Dockerfile` | `/health` | Auth RS256 JWT, Course/Chapter/Lesson/Material, Catalog, Admin, Gateway proxy sang M3 & M4. |
| **M3 Assessment** | `lurnkode-assessment` | `apps/assessment-service/Dockerfile` | `/health/live` | Drizzle PostgreSQL persistence, auto-migrate khi khởi động, MCQ + Programming + Manual Assignment Grading. |
| **M4 AI Tutor (RAG)** | `lurnkode-rag` | `apps/rag-service/Dockerfile` | `/health` | `pgvector` + Gemini API (`gemini-embedding-2` + `gemini-3.5-flash-lite`). |
| **M6 Code Judge** | `lurnkode-judge` | `m6-judge/Dockerfile.render` | `/ready` | Chế độ **Combined Mode** (`API + Dispatcher + Hardened Subprocess Worker`, `concurrency=1`, `prlimit`, `g++` + `python3`). |
| **M5 Next.js UI** | `lurnkode-ui` | `apps/web/lurnkode-ui/Dockerfile` | `/api/health` | Next.js standalone build, proxy backend qua `/api/backend/*`. |

> [!IMPORTANT]
> Render Free Web Services sẽ tự **ngủ đông (spin down)** sau 15 phút không có request và mất ~30–50 giây để cold-start lại. Hệ thống đã cấu hình sẵn `CALLBACK_TIMEOUT_MS=15000`, retry exponential backoff 8 lần ở M6, và Smart Polling 60s ở M5 UI để thích nghi mượt với cold-start.

---

## 2. Chuẩn bị trước khi Deploy (Tạo Keys & Secrets)

Chạy các lệnh sau trên máy cá nhân để sinh sẵn các khóa bảo mật (tuyệt đối **không** commit khóa lên Git):

### 2.1. Sinh cặp khóa RS256 JWT cho M1 (`JWT_PRIVATE_KEY_BASE64` & `JWT_PUBLIC_KEY_BASE64`)

**Trên Linux / macOS / Git Bash:**
```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out jwt_private.pem
openssl rsa -pubout -in jwt_private.pem -out jwt_public.pem

echo "JWT_PRIVATE_KEY_BASE64=$(base64 -w 0 jwt_private.pem)"
echo "JWT_PUBLIC_KEY_BASE64=$(base64 -w 0 jwt_public.pem)"

# Xóa file tạm sau khi copy
rm -f jwt_private.pem jwt_public.pem
```

**Trên Windows PowerShell (dùng Node/Bun có sẵn):**
```powershell
bun -e '
import { generateKeyPairSync } from "node:crypto";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
console.log("JWT_PRIVATE_KEY_BASE64=" + Buffer.from(privateKey).toString("base64"));
console.log("JWT_PUBLIC_KEY_BASE64=" + Buffer.from(publicKey).toString("base64"));
'
```

### 2.2. Sinh 2 token nội bộ giữa M3 ↔ M6
```powershell
bun -e '
import { randomBytes } from "node:crypto";
console.log("M3_TO_M6_TOKEN=" + randomBytes(24).toString("hex"));
console.log("M6_TO_M3_CALLBACK_TOKEN=" + randomBytes(24).toString("hex"));
'
```

### 2.3. Lấy Gemini API Key (cho M4 AI Tutor)
- Tạo API Key tại Google AI Studio (`GEMINI_API_KEY`).
- Model mặc định trong `render.yaml`: `GEMINI_LLM_MODEL=gemini-3.5-flash-lite` (nhẹ, tiết kiệm quota Free Tier).

---

## 3. Bước 1 — Tạo Blueprint trên Render Dashboard

1. Truy cập [dashboard.render.com](https://dashboard.render.com) → bấm **New +** → chọn **Blueprint**.
2. Kết nối repository GitHub `VP2802/LurnKode` và chọn nhánh **`develop`** (hoặc `main` sau khi merge).
3. Render sẽ tự động đọc file [`render.yaml`](../../render.yaml) và liệt kê:
   - 1 PostgreSQL (`lurnkode-db`)
   - 1 Key Value Redis (`lurnkode-redis`)
   - 5 Web Services (`lurnkode-api`, `lurnkode-assessment`, `lurnkode-rag`, `lurnkode-judge`, `lurnkode-ui`)
4. Ở màn hình nhập biến `sync: false` ban đầu, bạn có thể điền tạm các khóa đã sinh ở Bước 2 (với các URL `*.onrender.com`, tạm điền giá trị dự kiến hoặc cập nhật ngay ở Bước 3 sau khi Render cấp domain chính thức).
5. Bấm **Apply** để Render tạo tài nguyên và cấp URL thật cho từng service.

---

## 4. Bước 2 — Bật extension `pgvector` trên `lurnkode-db` (Bắt buộc cho M4 RAG)

Sau khi `lurnkode-db` ở trạng thái **Available**:
1. Mở **`lurnkode-db`** trên Render Dashboard → tab **Connect** → copy **External Database URL** (hoặc **PSQL Command**).
2. Chạy lệnh kích hoạt extension `vector` (chỉ cần làm **1 lần duy nhất**):
```bash
psql "<EXTERNAL_DATABASE_URL>" -c "CREATE EXTENSION IF NOT EXISTS vector;"
```
3. Kiểm tra lại:
```bash
psql "<EXTERNAL_DATABASE_URL>" -c "\dx"
```
Xác nhận thấy dòng `vector` trong danh sách extensions.

---

## 5. Bước 3 — Cấu hình đầy đủ Environment Variables cho từng Service

Giả sử sau khi tạo Blueprint, Render cấp các domain thật (thay đúng tên miền thực tế của bạn):
- `API_HOST` = `https://lurnkode-api.onrender.com`
- `ASSESSMENT_HOST` = `https://lurnkode-assessment.onrender.com`
- `RAG_HOST` = `https://lurnkode-rag.onrender.com`
- `JUDGE_HOST` = `https://lurnkode-judge.onrender.com`
- `UI_HOST` = `https://lurnkode-ui.onrender.com`

Kiểm tra & điền chính xác bảng biến môi trường dưới đây (vào từng Service → **Environment** → **Save Changes**):

### 5.1. `lurnkode-api` (M1 Auth & M2 LMS Gateway)
| Biến môi trường | Giá trị cấu hình |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | *(Tự động nối từ `lurnkode-db`)* |
| `ALLOWED_ORIGINS` | `https://lurnkode-ui.onrender.com` *(không có dấu `/` ở cuối)* |
| `INTERNAL_SERVICE_KEY` | *(Render tự sinh — dùng chung với M3 & M4)* |
| `JWT_KEY_ID` | `m1-auth-key-v1` |
| `JWT_ISSUER` | `https://lurnkode.render/m1` *(phải khớp 100% ở M1, M3, M4)* |
| `JWT_AUDIENCE` | `lurnkode-api` |
| `JWT_PRIVATE_KEY_BASE64` | `<giá trị sinh ở mục 2.1>` |
| `JWT_PUBLIC_KEY_BASE64` | `<giá trị sinh ở mục 2.1>` |
| `M3_ASSESSMENT_SERVICE_URL` | `https://lurnkode-assessment.onrender.com` |
| `M4_RAG_SERVICE_URL` | `https://lurnkode-rag.onrender.com` |

### 5.2. `lurnkode-assessment` (M3 Assessment Service)
| Biến môi trường | Giá trị cấu hình |
|---|---|
| `NODE_ENV` | `production` |
| `ASSESSMENT_STORAGE` | `postgres` *(bắt buộc ở production — tự chạy Drizzle migrations khi start)* |
| `DATABASE_URL` | *(Tự động nối từ `lurnkode-db`)* |
| `REDIS_URL` | *(Tự động nối từ `lurnkode-redis`)* |
| `M2_COURSE_SERVICE_URL` | `https://lurnkode-api.onrender.com` |
| `M2_REQUEST_TIMEOUT_MS` | `5000` |
| `M2_INTERNAL_SERVICE_KEY` | *(Tự động lấy từ `lurnkode-api.INTERNAL_SERVICE_KEY`)* |
| `INTERNAL_SERVICE_TOKEN` | *(Render tự sinh)* |
| `M1_JWKS_URL` | `https://lurnkode-api.onrender.com/.well-known/jwks.json` |
| `JWT_ISSUER` | `https://lurnkode.render/m1` |
| `JWT_AUDIENCE` | `lurnkode-api` |
| `JUDGE_API_URL` | `https://lurnkode-judge.onrender.com` |
| `JUDGE_API_TOKEN` | `<M3_TO_M6_TOKEN sinh ở mục 2.2>` |
| `JUDGE_CALLBACK_TOKEN` | `<M6_TO_M3_CALLBACK_TOKEN sinh ở mục 2.2>` |

> [!CAUTION]
> Tuyệt đối **không** đặt `JUDGE_CALLBACK_TOKEN=dev-callback-token` ở `NODE_ENV=production` — M3 sẽ chủ động chặn khởi động để bảo vệ production.

### 5.3. `lurnkode-rag` (M4 AI Tutor)
| Biến môi trường | Giá trị cấu hình |
|---|---|
| `NODE_ENV` | `production` |
| `M4_DATABASE_URL` | *(Tự động nối từ `lurnkode-db`)* |
| `M2_BASE_URL` | `https://lurnkode-api.onrender.com` |
| `M1_JWKS_URL` | `https://lurnkode-api.onrender.com/.well-known/jwks.json` |
| `JWT_ISSUER` | `https://lurnkode.render/m1` |
| `JWT_AUDIENCE` | `lurnkode-api` |
| `INTERNAL_SERVICE_KEY` | *(Tự động lấy từ `lurnkode-api.INTERNAL_SERVICE_KEY`)* |
| `GEMINI_API_KEY` | `<Gemini API Key của bạn>` |
| `GEMINI_LLM_MODEL` | `gemini-3.5-flash-lite` |
| `RAG_MIN_SCORE` | `0.55` *(tùy chọn, mặc định 0.55)* |

### 5.4. `lurnkode-judge` (M6 Combined Code Judge)
| Biến môi trường | Giá trị cấu hình |
|---|---|
| `NODE_ENV` | `production` |
| `M6_COMBINED_MODE` | `true` |
| `M6_SANDBOX_MODE` | `subprocess` |
| `M6_TIMEOUT_MULTIPLIER` | `2` |
| `M6_COMPILE_TIMEOUT_MS` | `60000` |
| `CALLBACK_TIMEOUT_MS` | `15000` |
| `DB_POOL_MAX` | `5` |
| `M6_REDIS_PREFIX` | `m6` |
| `DATABASE_URL` | *(Tự động nối từ `lurnkode-db`)* |
| `REDIS_URL` | *(Tự động nối từ `lurnkode-redis`)* |
| `SERVICE_TOKENS` | `m3:<M3_TO_M6_TOKEN>:submit,read` |
| `CALLBACK_URL` | `https://lurnkode-assessment.onrender.com/internal/v1/judge-results` |
| `CALLBACK_TOKEN` | `<M6_TO_M3_CALLBACK_TOKEN sinh ở mục 2.2>` |

### 5.5. `lurnkode-ui` (M5 Next.js Frontend)
| Biến môi trường | Giá trị cấu hình |
|---|---|
| `NODE_ENV` | `production` |
| `API_URL` | `https://lurnkode-api.onrender.com` |
| `INTERNAL_API_URL` | `https://lurnkode-api.onrender.com` |
| `NEXT_PUBLIC_API_URL` | `/api/backend` |

---

## 6. Bước 4 — Thứ tự khởi động & Seed dữ liệu mẫu (Tùy chọn)

### 6.1. Kiểm tra Healthcheck từng service
Sau khi lưu biến môi trường, Render sẽ tự redeploy. Kiểm tra lần lượt theo đúng thứ tự phụ thuộc:
1. **M1/M2 API:** `GET https://lurnkode-api.onrender.com/health` → `200 OK` và `GET /.well-known/jwks.json` → trả JSON `keys`.
2. **M3 Assessment:** `GET https://lurnkode-assessment.onrender.com/health/ready` → `{"status":"ready","storage":"postgres","database":"connected"}`.
3. **M4 RAG:** `GET https://lurnkode-rag.onrender.com/health` → `200 OK`.
4. **M6 Judge:** `GET https://lurnkode-judge.onrender.com/ready` → `{"status":"ready"}`.
5. **M5 UI:** `GET https://lurnkode-ui.onrender.com/api/health` → `{"status":"ok"}`.

### 6.2. Tạo tài khoản Admin đầu tiên hoặc chạy Seed Demo Production
Bạn có thể chạy seed dữ liệu mẫu (2 Admin, 3 Instructor, 16 Learner, 18 Courses, 43 Markdown RAG materials, M3 Lab 10 testcases/bài) **từ máy local trỏ thẳng tới Render** (idempotent — chạy lại không lỗi trùng):

```powershell
$env:DATABASE_URL="<EXTERNAL_DATABASE_URL_CUA_RENDER>"
$env:API_URL="https://lurnkode-api.onrender.com"
$env:RAG_URL="https://lurnkode-rag.onrender.com"
$env:INTERNAL_SERVICE_KEY="<INTERNAL_SERVICE_KEY_CUA_lurnkode-api>"

bun run scripts/seed-production-demo.ts
```

> [!NOTE]
> Nhớ đổi mật khẩu mặc định của tài khoản Admin/Instructor demo sau khi seed nếu bạn dùng bản deploy này cho môi trường công khai.

---

## 7. Checklist kiểm thử sau khi Deploy (Smoke Test Production)

1. **Auth & RBAC:**
   - Đăng nhập **Admin** → mở được cả `/admin` lẫn `/studio/courses` và `/studio/courses/<id>/quizzes`.
   - Đăng nhập **Instructor** → vào `/studio/courses`, thử upload ảnh Cover (`<= 1 MB`) + `Reset to Default`, mở `Submissions` trên bài M3 kiểm tra sổ điểm.
   - Đăng nhập **Learner** → thử truy cập `/admin` và `/studio/courses` phải bị redirect về `/course/catalog`.
2. **M3 + M6 Code Judge:**
   - Vào khóa học → `MCQ + Code Lab` → nộp bài có câu Python/C++.
   - Xác nhận Smart Polling dừng sạch khi có kết quả, hiển thị bảng **`Test Case Breakdown`** (`Input / Expected / Result / Verdict` cho Public test, che I/O cho Hidden test).
   - Nếu `lurnkode-judge` đang cold-start > 60s, UI hiện `"Still grading..."` kèm nút **`Refresh Result`** (không báo lỗi `Failed`).
3. **Manual Assignment:**
   - Chuyển sang tab **`Assignment`** (badge `Manual Instructor Grading`), nộp bài 2 lần, F5 reload kiểm tra lịch sử còn đủ 2 lần nộp, rồi dùng Instructor/Admin chấm điểm + feedback trong Studio.
4. **M4 AI Tutor:**
   - Chuyển sang tab **`AI Tutor`**, hỏi 1 câu đúng nội dung bài học → kiểm tra trả lời kèm **Citations**; hỏi 1 câu ngoài phạm vi → trả `out_of_scope`.

---

## 8. Xử lý sự cố thường gặp (Troubleshooting)

| Triệu chứng | Nguyên nhân phổ biến | Cách xử lý |
|---|---|---|
| `lurnkode-api` / `lurnkode-rag` báo lỗi SSL PostgreSQL | DB Render yêu cầu SSL | Code đã có sẵn `shouldUseSsl()` tự bật SSL khi `RENDER=true` hoặc `sslmode=require`. Nếu kết nối ngoài Render, thêm `?sslmode=require` vào `DATABASE_URL`. |
| `lurnkode-rag` lỗi `type "vector" does not exist` | Chưa bật extension `pgvector` | Chạy `CREATE EXTENSION IF NOT EXISTS vector;` ở Bước 2 rồi restart `lurnkode-rag`. |
| `lurnkode-assessment` crash khi start với `JUDGE_CALLBACK_TOKEN` | Đang để `dev-callback-token` ở `production` | Đổi sang chuỗi ngẫu nhiên mạnh giống nhau ở `lurnkode-assessment.JUDGE_CALLBACK_TOKEN` và `lurnkode-judge.CALLBACK_TOKEN`. |
| M5 UI gọi API bị CORS error | `ALLOWED_ORIGINS` ở `lurnkode-api` sai domain hoặc dư dấu `/` cuối | Đặt chính xác `https://lurnkode-ui.onrender.com` (không có `/` cuối). |
| Nộp code kẹt `Still grading...` lâu | `lurnkode-judge` hoặc `lurnkode-assessment` đang cold-start | Chờ 30–50s rồi bấm **`Refresh Result`**; kiểm tra log `lurnkode-judge` xác nhận `CALLBACK_URL` và `CALLBACK_TOKEN` khớp với M3. |
| AI Tutor trả toàn `out_of_scope` | Học liệu chưa được reindex vào `m4_rag` hoặc hết quota Gemini | Chạy lại `seed-production-demo.ts` (hoặc gọi `POST /internal/rag/reindex`) và kiểm tra quota `GEMINI_API_KEY`. |
