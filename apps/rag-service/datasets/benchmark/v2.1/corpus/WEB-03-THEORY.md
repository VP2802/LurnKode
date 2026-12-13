Bài giảng JWT — WEB.
JWT ký số giúp kiểm tra tính toàn vẹn của claims.
JWT ký số không mặc nhiên mã hóa nội dung.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: CSRF. CSRF lợi dụng thông tin xác thực tự động gửi bởi trình duyệt. Đây là chủ đề khác, không phải quy tắc thay thế cho JWT.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
JWT dạng JWS chứa claim role=student và được ký hợp lệ.
Kết quả quan sát: Payload có thể đọc được; chữ ký bảo vệ tính toàn vẹn.
Giải thích: Không; ký không đồng nghĩa mã hóa.