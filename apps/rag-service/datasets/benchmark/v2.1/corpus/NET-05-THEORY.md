Bài giảng ACL — NET.
ACL lọc lưu lượng theo điều kiện và thứ tự quy tắc.
ACL có thể có implicit deny ở cuối.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: TCP. TCP cung cấp luồng byte tin cậy và có thứ tự. Đây là chủ đề khác, không phải quy tắc thay thế cho ACL.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
ACL xử lý từ trên xuống: deny host 10.0.0.8; permit 10.0.0.0/24.
Kết quả quan sát: Gói từ 10.0.0.8 bị chặn dù khớp cả quy tắc permit.
Giải thích: Quy tắc khớp đầu tiên quyết định.