# Nghiệm thu M4

| Hạng mục | Cách xác minh |
|---|---|
| HTTP và phân quyền | m4Http.test.ts, m1Identity.test.ts, chatService.test.ts và Docker smoke với JWT do M1 phát hành |
| Enrollment, refusal, feedback và lịch sử trên PostgreSQL | dockerM4.test.ts với M4_DOCKER_TEST=1 và khóa CS1QA đã seed |
| Giao dịch, truy cập chéo, ghi đồng thời | conversationRepository.test.ts với RAG_TEST_DATABASE_URL của database demo |
| Cách ly khóa, thay phiên bản và rút nguồn | vectorLifecycle.test.ts với pgvector thật |
| Citation bịa hoặc chỉ thị độc hại trong Markdown | answerEvidence.test.ts và llmHistory.test.ts |
| Chất lượng truy xuất và câu trả lời | [Kết quả chạy Gemini](../reports/rag-ai-m2-database.md) |

Các việc phối hợp tiếp theo gồm M5 nối proxy giao diện, M2 kích hoạt reindex sau thay đổi nguồn, và đánh giá trên khóa học giảng dạy thực tế của nhóm. Bộ số liệu hiện tại dùng khóa thử CS1QA được nạp vào M2.

Ngày 03/12/2026, `bun run typecheck` thành công và `bun test` chạy đủ **104/104** test trên 24 tệp khi bật cả `M4_DOCKER_TEST=1` và `RAG_TEST_DATABASE_URL`. Bộ chạy có PostgreSQL/pgvector cổng 55435 cho test dữ liệu tạm và stack M1/M2/M4 cổng 8000/4004 cho Docker smoke.
