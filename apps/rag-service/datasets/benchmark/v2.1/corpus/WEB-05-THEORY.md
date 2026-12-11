Bài giảng REST — WEB.
HTTP GET có ngữ nghĩa an toàn và idempotent.
Idempotent không có nghĩa mọi phản hồi phải giống nhau.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: SQL injection. SQL injection xảy ra khi dữ liệu đầu vào làm thay đổi cấu trúc câu SQL. Đây là chủ đề khác, không phải quy tắc thay thế cho REST.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
DELETE /items/7 lần đầu trả 204, lần sau trả 404.
Kết quả quan sát: Hai lần có thể vẫn idempotent vì trạng thái cuối đều là item không tồn tại.
Giải thích: Không; xét tác động lên trạng thái server.