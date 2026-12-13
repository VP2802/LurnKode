# Kiến trúc M4 đã triển khai

M4 HTTP dùng Bun/Elysia và kiểm tra chữ ký RS256 của M1 qua JWKS, issuer, audience, thời hạn và role Learner. Mỗi request có client M2 riêng theo Bearer token. Chat service kiểm tra course enrollment, trạng thái published và chủ sở hữu trước khi đọc/ghi dữ liệu. Quyền hiện ở cấp khóa học.

Reindex lấy danh sách Markdown đã publish và bật RAG từ M2 qua internal HTTP. M4 phân đoạn, gọi Gemini embedding 768 chiều và ghi vào schema m4_rag. Retrieval lọc theo course và version đang active. Khi M2 rút tài liệu, gọi lại reindex bằng ID cũ để ngừng truy xuất và giữ bản trích dẫn lịch sử. Việc gọi reindex hiện cần phía vận hành hoặc M2 kích hoạt.

PostgreSQL lưu cặp câu hỏi/câu trả lời trong một transaction, bao gồm citation hoặc refusal, và cập nhật feedback theo message. Docker khởi tạo schema dưới advisory lock trước khi listen. CLI standalone dùng SQLite và chỉ phục vụ local. [Entrypoint HTTP](../../apps/rag-service/src/server.ts) · [Hợp đồng M5](../contracts/m4-rag-api.md)

Khi câu hỏi chỉ rõ tên học liệu, M4 đối chiếu tên với nguồn đang hoạt động trong khóa học đã xác thực. Với nguồn ngắn, M4 đưa các chunk của tài liệu vào ngữ cảnh theo thứ tự. Với nguồn dài, M4 xếp hạng trong phạm vi materialId đã xác định. Tham chiếu snippet hoặc tên học liệu tường minh trong dấu ngoặc kép phải xác định được duy nhất một nguồn. Nếu không, M4 trả ngữ cảnh rỗng. Câu hỏi mở tiếp tục dùng truy xuất theo độ tương đồng.
