Bài giảng CORS — WEB.
CORS là cơ chế trình duyệt kiểm soát truy cập cross-origin.
CORS không thay thế xác thực hoặc phân quyền server.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: JWT. JWT ký số giúp kiểm tra tính toàn vẹn của claims. Đây là chủ đề khác, không phải quy tắc thay thế cho CORS.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Frontend origin A gọi API origin B; API không gửi header CORS phù hợp.
Kết quả quan sát: Trình duyệt có thể chặn JavaScript đọc phản hồi; server vẫn cần phân quyền.
Giải thích: Chưa; CORS không thay thế authorization.