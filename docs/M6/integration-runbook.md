# M6 Integration & QA Runbook (Root + M3 + M6)

Hướng dẫn dựng đồng thời toàn bộ stack **Root (M1/M2/M5)**, **M3 Assessment**, và **M6 Judge** trên cùng máy phát triển, kèm quy trình smoke test và E2E verification.

## 1. Bảng phân bổ cổng (Port Allocation)

| Stack | Compose file | Postgres Host Port | Redis Host Port | HTTP Port |
|---|---|---|---|---|
| **Root (M1/M2/M5)** | `docker-compose.yml` | `5432` | `6379` | `api: 8000`, `ui: 3001` |
| **M3 Assessment** | `apps/assessment-service/docker-compose.yml` | `5433` | `6380` | `assessment-service: 4003` |
| **M6 Judge** | `m6-judge/docker-compose.yml` + `docker-compose.integration.yml` | `5434` *(env `M6_PG_PORT`)* | `6381` *(env `M6_REDIS_PORT`)* | `judge-api: 4000` |

**Ranh giới bảo mật mạng**:
- `lurnkode-network` (bridge external): chỉ nối `api`, `ui`, `assessment-service`, `judge-api`, và `judge-dispatcher`.
- `m6-judge` Postgres, Redis và `judge-worker` (có mount `/var/run/docker.sock`) nằm hoàn toàn trên mạng nội bộ của M6; các container sandbox chạy với `--network none`.

---

## 2. Khởi chạy chế độ Standalone (chỉ M6 + Mock M3 UI)

Dùng khi phát triển/demo riêng M6 mà không cần bật Root hay M3:

```bash
cd m6-judge
docker compose up -d --build
# Mở http://localhost:3000 để test giao diện Mock M3
# Chạy smoke test CLI:
bun run smoke
# Chạy E2E với Mock M3:
bun test tests/e2e/e2e.test.ts
```

---

## 3. Khởi chạy chế độ Integration (Root + M3 + M6 thật)

Thực hiện theo đúng thứ tự (Root tạo `lurnkode-network` trước):

```bash
# 1. Dựng Root stack (tạo lurnkode-network, api:8000, ui:3001)
docker compose up -d --build

# 2. Dựng M3 Assessment Service (assessment-service:4003, nối sẵn JUDGE_API_URL=http://judge-api:4000)
docker compose -f apps/assessment-service/docker-compose.yml up -d --build

# 3. Dựng M6 Judge với integration overlay (tắt mock-m3, CALLBACK_URL -> assessment-service:4003)
docker compose -f m6-judge/docker-compose.yml -f m6-judge/docker-compose.integration.yml up -d --build
```

---

## 4. Xác minh tự động (Verification Commands)

### A. Kiểm tra Readiness & Smoke Test M6
```bash
cd m6-judge
curl http://localhost:4000/health
curl http://localhost:4000/ready
bun run smoke
```

### B. Kiểm tra Integration Tests M6 (Postgres + Redis + Docker Sandbox)
```bash
cd m6-judge
DATABASE_URL=postgres://judge:judge@localhost:5434/judge \
REDIS_URL=redis://localhost:6381 \
bun test tests/integration
```

### C. Kiểm tra Cross-Module E2E (M3 ↔ M6 thật)
```bash
cd m6-judge
M3_E2E_URL=http://localhost:4003 \
JUDGE_API_URL=http://localhost:4000 \
bun test tests/e2e/m3-m6.e2e.test.ts
```

### D. Kiểm tra Ops Summary & Integrity Events
```bash
curl -H "Authorization: Bearer dev-ops-token" http://localhost:4000/internal/v1/ops/summary
curl -H "Authorization: Bearer dev-ops-token" http://localhost:4000/internal/v1/judge-submissions/<judgeSubmissionId>/events
```

---

## 5. Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân & Cách xử lý |
|---|---|
| `network lurnkode-network declared as external, but could not be found` | Chưa chạy root `docker compose up -d` (hoặc tạo tay `docker network create lurnkode-network`). |
| `callbackDead > 0` trong `/internal/v1/ops/summary` | Kiểm tra `CALLBACK_TOKEN` giữa M6 (`docker-compose.integration.yml`) và M3 (`JUDGE_CALLBACK_TOKEN`) có khớp nhau (`dev-callback-token`) hay không; kiểm tra log `judge-dispatcher`. |
| `SANDBOX_UNAVAILABLE` | Docker daemon chưa chạy hoặc image `m6-python-runner:local` / `m6-cpp-runner:local` chưa được build (`docker compose up -d --build`). |
| Port `5434` hoặc `6381` bị chiếm | Truyền `M6_PG_PORT` / `M6_REDIS_PORT` khác khi chạy `docker compose`. |
