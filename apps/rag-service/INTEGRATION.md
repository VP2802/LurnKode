# Tích hợp M1, M2 và PostgreSQL

Chạy `docker compose up -d --build rag-service` từ gốc repo sau khi cấu hình Gemini trong `apps/rag-service/.env`. M4 mở HTTP ở cổng 4004, tự tạo schema và kiểm tra JWT qua JWKS. Các route dành cho M5 và cấu trúc citation có trong [đặc tả API](../../docs/contracts/m4-rag-api.md).

Để seed corpus CS1QA vào database M2 local và chạy evaluation bằng Gemini, dùng `bash scripts/test-rag-m2.sh`. Để chạy test Learner với M1 cấp token, dùng `M4_DOCKER_TEST=1 bun test tests/dockerM4.test.ts` trong thư mục này sau khi seed. [Kết quả và cách đọc số liệu](../../docs/reports/rag-ai-m2-database.md)

## PostgreSQL riêng cho test repository

Từ `apps/rag-service`, khởi động database tạm và nạp schema một lần cho mỗi volume tmpfs mới:

```bash
docker compose -f compose.demo.yml up -d --wait postgres
cat src/integrations/lms/vector/schema.local.sql src/integrations/lms/conversations/migrations/0001_conversations.sql | docker compose -f compose.demo.yml exec -T postgres psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d m4_rag_demo
RAG_TEST_DATABASE_URL=postgres://postgres:rag_demo_local@127.0.0.1:55435/m4_rag_demo M4_DOCKER_TEST=1 bun test
```

`bun run integration` vẫn chạy adapter local cổng 8004 cho các client đang dùng prefix `/api/v1/rag`. `bun start` chạy standalone. [Hướng dẫn standalone](README.md)
