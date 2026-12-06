Bài giảng HTTP cache — WEB.
Cache-Control quy định hành vi cache HTTP.
no-cache không đồng nghĩa với no-store.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: CORS. CORS là cơ chế trình duyệt kiểm soát truy cập cross-origin. Đây là chủ đề khác, không phải quy tắc thay thế cho HTTP cache.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Phản hồi có Cache-Control: no-cache và ETag.
Kết quả quan sát: Cache có thể lưu nhưng phải xác thực lại trước khi tái sử dụng.
Giải thích: Không; no-cache khác no-store.