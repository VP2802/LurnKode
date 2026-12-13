Bài giảng CSRF — WEB.
CSRF lợi dụng thông tin xác thực tự động gửi bởi trình duyệt.
Không coi CORS là biện pháp chống CSRF duy nhất.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: REST. HTTP GET có ngữ nghĩa an toàn và idempotent. Đây là chủ đề khác, không phải quy tắc thay thế cho CSRF.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Ứng dụng dùng cookie phiên; endpoint đổi email nhận POST.
Kết quả quan sát: Trang khác có thể lợi dụng cookie tự gửi nếu thiếu phòng vệ CSRF phù hợp.
Giải thích: POST không tự ngăn trình duyệt gửi cookie; cần kiểm soát CSRF.