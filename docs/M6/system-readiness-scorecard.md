# LurnKode LMS — System Readiness Scorecard (Render Free Tier)

> **Nguyên tắc báo cáo:** Mọi số liệu trong tài liệu này đều được đo trực tiếp trên môi trường Docker local (`localhost`) và container mô phỏng giới hạn tài nguyên Render Free (`--cpus="0.1" --memory="512m"`). Các kết luận chỉ áp dụng trong đúng phạm vi các kịch bản đã kiểm thử, **không** ngoại suy thành đảm bảo an ninh tuyệt đối hay độ trễ mạng internet thực tế.

---

## 1. Chấm điểm từng phân hệ (M1–M6)

| Phân hệ | Trạng thái | Phạm vi đã kiểm thử & bằng chứng |
|---|---|---|
| **M1 — Auth, RBAC & Gateway** | **PASS** | Đạt các kịch bản kiểm thử đã chạy: đăng ký trùng email (`409`), mật khẩu yếu, đăng nhập sai (`401` lỗi chung), F5 giữ session qua HttpOnly refresh cookie, Sign Out (`204`), Guest redirect giữ `?redirect=...`, chuyển đổi 3 role không dính cache UI, chặn IDOR giữa 2 Instructor (`403 NOT_COURSE_OWNER`). |
| **M2 — LMS Core, Studio & Admin** | **PASS** | Catalog ẩn khóa `Draft`/`Unpublished`, Pagination 3 trang + reset về Page 1 khi đổi Filter/Search, pill `All Courses` hiển thị đúng `paginationMeta.totalItems` (`16`), biên `?page=0`/`999` & kiểm thử XSS cơ bản (`<script>`, `%`, `'`), Enroll idempotent (`201`/`409`, 0 `500`), Unenrolled chặn `403` + không bắn API con, Sequential Lock & Progress F5 chuẩn, Discussion hiện tên thật + `(Instructor)` & nested replies giữ sau F5, Admin xóa Category trống và Category có khóa học trả `204` (0 `500 FK`), 6/6 Content Reports hiển thị đủ `reason + details`. |
| **M3 — Assessment & Quiz Studio** | **PASS** | Đã sửa dứt điểm các lỗi Major ở vòng trước: Timer anti-cheat tính theo `attempt.startedAt` (sau F5 tiếp tục từ `29:25`, không reset về `30:00`), lưu tạm đáp án MCQ vào `sessionStorage` giữ nguyên sau F5, poll window nâng lên `60s` + trạng thái `"Still grading..."` kèm nút `"Refresh Result"` (không gắn nhầm `Failed`), Single/Multiple-choice + Python/C++ chấm chuẩn, `409 ATTEMPT_LIMIT_REACHED` hiện alert + disable nút, không lộ `correctOptionIds`/`hiddenTestCases` trong các response đã kiểm tra, Quiz Studio inline validation + Learner Preview (0 attempt rác) + IDOR `403`. Unit tests M3: **63/63 PASS**. |
| **M4 — RAG AI Tutor** | **PASS** | Đạt 5/5 kịch bản kiểm thử (Course A grounded + Citations đúng bài, **Course Isolation** hỏi WAL/MVCC Khóa B trong Khóa A không rò rỉ context, OOS thời tiết, Prompt Injection cơ bản, Helpful + lịch sử F5, **Cross-Learner Isolation** giữa `learner01` và `learner02`). *Lưu ý vận hành:* phụ thuộc quota & độ ổn định của Gemini free tier (từng ghi nhận 1 lần tạm `503 MODEL_UNAVAILABLE`). |
| **M5 — Web Frontend & Admin UI** | **PASS** | `next build` 17/17 routes (0 lỗi TypeScript), **30/30 Unit Tests PASS (`bun test`, 1.67s)**, 100% giao diện tiếng Anh, 0 lỗi console `403`/`404`/`500` trên các luồng đã test. |
| **M6 — Code Judge (`subprocess` + `combined` @ `0.1 vCPU, 512MB`)** | **PASS WITH WARNINGS** | **101/101 Unit Tests PASS**. Trên container giới hạn cứng `--cpus="0.1" --memory="512m"`: `Python AC/WA/RTE/TLE`, `C++ AC/CE/RTE`, `hiddenLeaked=false`, `os.environ` ẩn secrets, `prlimit` chặn OOM & Fork Bomb không làm sập container, `/tmp` sạch 100%, **Peak RAM thật trong lúc biên dịch `#include <bits/stdc++.h>` là `325.2 MiB / 512 MiB` (an toàn dưới 512MB)**. **Cảnh báo hiệu năng 0.1 vCPU:** Biên dịch C++ `#include <bits/stdc++.h>` mất **`41.2s`/bài**; khi 5 Learner nộp đồng thời (có 3 bài C++ `<bits/stdc++.h>`), 1 bài bị compile timeout ở ngưỡng `45s` (đã nâng `M6_COMPILE_TIMEOUT_MS=60000` trong `Dockerfile.render` & `render.yaml`) và tổng wall time 5 bài tuần tự là **`132.8s`** (người dùng thứ 4–5 cần bấm `Refresh Result` sau 60s). |

---

## 2. Danh sách lỗi & giới hạn kỹ thuật còn lại

- **Critical / Blocker:** **0**.
- **Hạn chế hạ tầng Render Free Tier (cần hiểu rõ trước khi vận hành):**
  1. **C++ `#include <bits/stdc++.h>` rất chậm ở `0.1 vCPU` (~41s/bài):** Nếu nhiều học viên nộp C++ dùng `<bits/stdc++.h>` cùng lúc, hàng đợi `concurrency = 1` sẽ kéo thời gian chờ lên 1–2 phút. Khuyến nghị dùng header cụ thể (`#include <iostream>`, `#include <vector>`) hoặc nâng cấp riêng `lurnkode-judge` lên gói Starter (0.5 vCPU) nếu tổ chức thi đông người cùng lúc.
  2. **Cold start & Sleep 15 phút trên Render Free:** Request đầu tiên sau khi service ngủ có thể trễ 30–60s; cần cấu hình timeout/retry hợp lý.
  3. **M6 `subprocess` mode không có Linux namespace/network isolation như Docker:** Đã áp dụng hardening (`concurrency=1`, `prlimit --as/--nproc/--fsize`, sanitized `env`, non-root `bun`, dọn `/tmp`), đủ cho môi trường demo/đồ án nhưng nếu chạy production quy mô lớn nên chuyển `lurnkode-judge` sang VPS có Docker (`M6_SANDBOX_MODE=docker`).

---

## 3. Bảng chỉ số hiệu năng & tài nguyên thực đo

### A. Môi trường Docker `localhost` (KHÔNG đại diện cho độ trễ mạng internet / cold start trên Render Free)
| Endpoint / Luồng đo trên `localhost` | Trung bình (Avg) | Chậm nhất (Max) | Ghi chú môi trường |
|---|---|---|---|
| Page Load (Catalog, Learn, Studio, Admin) | `< 1000ms` | `< 1200ms` | Docker `localhost` |
| `GET /health` (M1 API) | `1ms` | `1ms` | Docker `localhost` |
| `GET /api/v1/categories` | `2ms` | `4ms` | Docker `localhost` |
| `GET /api/v1/courses?page=1&limit=6` | `6ms` | `8ms` | Docker `localhost` |
| `GET /api/v1/courses/:id` | `7ms` | `8ms` | Docker `localhost` |
| `GET /api/v1/assessments/learner/assessments/course/:id` | `2ms` | `3ms` | Docker `localhost` |

### B. Benchmark thực tế M6 trong container giới hạn đúng Render Free (`--cpus="0.1" --memory="512m"`)

#### B1. Kịch bản C++ nặng (`#include <bits/stdc++.h>`) — 5 Learner đồng thời
| Chỉ số đo thực tế (`--cpus="0.1" --memory="512m"`) | Kết quả đo | So sánh ngưỡng |
|---|---|---|
| **Peak RAM lúc compile `<bits/stdc++.h>` (`cgroup memory.peak`)** | **`325.2 MiB`** (`341,000,192 bytes`) | `< 512 MiB` (`63.5%`, còn dư ~187 MiB) |
| Thời gian compile + chạy 1 bài C++ `#include <bits/stdc++.h>` | **`41.2s`** (`41,192ms`) | Đã nâng `M6_COMPILE_TIMEOUT_MS=60000` |
| Tổng wall time 5 Learner nộp đồng thời (3 C++ `<bits/stdc++.h>` + 2 Python) | **`132.8s`** (`132,751ms`) | UI poll `60s` + nút `Refresh Result` |
| Độ trễ `GET /ready` trong lúc đang compile C++ (355 mẫu) | **`avg 67ms`, `max 289ms`** (`355/355` = `100%` `200 OK`) | Dưới Render healthcheck timeout 5s |
| Dọn dẹp thư mục tạm `/tmp/judge-*` sau benchmark | **`CLEAN_TMP`** (0 file rác) | Đạt |

#### B2. Stress-Test chịu tải hàng đợi: 10 Users nộp đồng thời × 15 Testcases/bài (150 runs)
*(6 C++ header gọn `#include <iostream>/<vector>/<algorithm>` + 4 Python 3; 15 testcases/bài đến 20,000 phần tử; `lockDuration = 180,000ms`, `concurrency = 1`, `--cpus="0.1" --memory="512m"`)*

| Chỉ số sống còn | Kết quả đo thực tế | Đánh giá & Giới hạn quan sát được |
|---|---|---|
| **1. Độ bền hàng đợi (Queue Durability)** | **`10/10` hoàn thành đúng verdict** (4 C++ `AC`, 1 C++ `WA`, 1 C++ `RTE`, 2 Python `AC`, 1 Python `WA`, 1 Python `RTE`), **0 stalled jobs**, **0 retries ngoài ý muốn**, **0 lẫn kết quả** | BullMQ `lockDuration: 180,000ms` giữ hàng đợi ổn định xuyên suốt 150 lần spawn tiến trình. |
| **2. Peak RAM & Dọn dẹp `/tmp`** | **`cgroup memory.peak = 147.2 MiB / 512 MiB`** (`154,345,472 bytes`, `28.7%`); `/tmp` = **`CLEAN_TMP`** | Dùng header C++ gọn giảm Peak RAM hơn 2.2 lần so với `<bits/stdc++.h>` (`147.2 MiB` vs `325.2 MiB`). |
| **3. Healthcheck `/ready`** | Đạt `100%` `200 OK` (đo lúc compile ở B1: `355/355` mẫu `avg 67ms / max 289ms`; đo sau tải B2: `20/20` mẫu `avg 1ms / max 2ms`) | Healthcheck Render không bị block bởi worker/compile. |
| **4. Tail Latency & Điểm giới hạn (Breaking Point)** | **User #1 (Min):** `15.5s` (`15,494ms`) • **Avg:** `60.5s` (`60,544ms`) • **User #10 (Max/Tail):** **`104.8s`** (`104,796ms`) | **Breaking point của poll 60s là ~5 user đồng thời** (5/10 user đầu xong trong `15.5s–53.7s`; 5/10 user cuối xong trong `66.4s–104.8s` cần dùng luồng `"Still grading..."` + `"Refresh Result"` — đã kiểm chứng `GET .../judge-submissions/:id` trả `200 OK` verdict cuối cùng). *Ghi nhận thêm:* nếu client poll quá dày (400ms × 10 users) sẽ chạm `RATE_LIMIT_PER_MIN=600` (`429`); UI thực tế poll `1000ms` qua M3 nên an toàn hơn, nhưng khi mở rộng > 10 user nên dùng callback M6→M3 (đã có sẵn) thay vì poll trực tiếp M6. |

### C. RAM khi hoạt động bình thường của các service khác (`docker stats` trên local)
| Render Service | RAM đo được (local) | Trần Render Free |
|---|---|---|
| `lurnkode-api` (M1+M2) | `~65 MiB` | `512 MiB` |
| `lurnkode-assessment` (M3) | `~53 MiB` | `512 MiB` |
| `lurnkode-ui` (M5 Next.js Standalone) | `~52 MiB` | `512 MiB` |
| `lurnkode-rag` (M4 RAG Service) | `~24 MiB` | `512 MiB` |

---

## 4. Kết luận triển khai Render Free Tier

- **Kết luận:** **SẴN SÀNG DEPLOY DEMO / STAGING LÊN RENDER FREE TIER.**
  - Toàn bộ bộ test tự động đã **xanh 100%**: M3 (`63/63`), M5 UI (`30/30`), M6 (`101/101`), `next build` (`17/17` routes, 0 lỗi TypeScript).
  - Đạt toàn bộ các kịch bản kiểm thử đã chạy cho RBAC/IDOR, XSS cơ bản, chống rò rỉ hidden testcases/đáp án, cô lập khóa học & người học ở M4 RAG, timer anti-cheat & `Still grading...` ở M3, và chống OOM/fork bomb ở M6 dưới giới hạn cứng `0.1 vCPU / 512MB RAM` (`cgroup memory.peak = 325.2 MiB`).
  - **Khuyến nghị vận hành trên Render Free:** Giữ `M6_COMPILE_TIMEOUT_MS=60000` và `M6_TIMEOUT_MULTIPLIER=2` (đã cập nhật trong [render.yaml](file:///d:/LurnKode/render.yaml) và [Dockerfile.render](file:///d:/LurnKode/m6-judge/Dockerfile.render)), khuyến khích dùng header C++ gọn thay vì `<bits/stdc++.h>` khi demo trên gói Free `0.1 vCPU`.
