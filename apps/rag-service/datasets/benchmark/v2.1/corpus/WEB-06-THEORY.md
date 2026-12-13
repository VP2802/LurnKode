Bài giảng SQL injection — WEB.
SQL injection xảy ra khi dữ liệu đầu vào làm thay đổi cấu trúc câu SQL.
Không nối trực tiếp dữ liệu người dùng vào câu SQL.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: HTTP cache. Cache-Control quy định hành vi cache HTTP. Đây là chủ đề khác, không phải quy tắc thay thế cho SQL injection.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Truy vấn SELECT * FROM users WHERE id = ? với tham số được bind.
Kết quả quan sát: Giá trị id được xử lý như dữ liệu thay vì ghép vào cấu trúc SQL.
Giải thích: Tách dữ liệu đầu vào khỏi cấu trúc câu lệnh.