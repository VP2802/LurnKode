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

Ngày 05/12/2026, sau khi hợp nhất các CLI và adapter LMS trùng lặp, `bun run typecheck` thành công. Bộ test với PostgreSQL/pgvector demo đạt 109/110, gồm test hồi quy cho đường dẫn import LMS cũ. Test Docker end-to-end M1/M2/M4 được bỏ qua trong lượt này.

Test hồi quy trong `courseOverview.test.ts` kiểm tra đường truy xuất cho 5 câu tổng quan tiếng Anh và 4 câu hỏi cụ thể, gồm trường hợp từ “class” chỉ lớp trong Python. Lượt chạy local sau thay đổi đạt 105 test, 6 test tích hợp được bỏ qua.

Ngày 05/12, thử prompt đọc mã với Gemini live và cùng các đoạn CS1QA cho kết quả quyết định đúng 9/10 trên bộ hồi quy. Bộ 5 câu mới chạy qua M2 internal, PostgreSQL và Gemini có 3 câu trả lời kèm nguồn và 2 lần từ chối đúng. [Đối chiếu](../reports/rag-ai-m2-database.md)

Kiểm tra trước khi push ngày 05/12/2026 trên nhánh `feature/rag-ai` đạt 112/112 test Bun khi bật cả Docker smoke và PostgreSQL demo, 5/5 test Python và typecheck. Các test hồi quy bao phủ câu hỏi tiếp nối sau khi tóm tắt khóa và việc loại nguồn có cấu hình embedding khác ở chế độ tổng quan.

Kiểm tra truy xuất theo tên bằng `cs1qaMini.test.ts` (12 nguồn đúng và 8 snippet thiếu), `courseOverview.test.ts` (trùng tên, câu tiếp nối, xếp hạng trong nguồn dài) và `vectorLifecycle.test.ts` (phạm vi khóa, phiên bản hiện hành và nguồn đã rút).

Với prompt `course-tutor-v5`, kiểm tra phần giải thích dùng đúng ngôn ngữ của câu hỏi và trích dẫn giữ nguyên văn nguồn; kiểm tra lời giải thích của ca CS1QA 000455 có nối dòng khởi tạo với dòng sử dụng và trích đúng cả hai. Chấm đối chứng trên các ca thiếu snippet.

Với `course-tutor-v6`, so sánh trên cùng câu hỏi và snippet của 001270 và 000214. Kiểm tra phần giải thích đính chính cách gọi chưa chính xác của sinh viên, bám vào luồng chạy thật và có trích dẫn đúng. Đểm retrieval không đánh giá được bước này.

Prompt v7 truyền tên nguồn đã được bộ truy xuất xác định và yêu cầu trả bằng chứng trước kết luận. Cần kiểm tra live hai ca từ chối nhầm của v6 và đối chứng nguồn không đủ.
