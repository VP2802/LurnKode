Bài giảng DNS — NET.
DNS phân giải tên thành bản ghi tương ứng.
Ping IP thành công không chứng minh DNS hoạt động.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: ACL. ACL lọc lưu lượng theo điều kiện và thứ tự quy tắc. Đây là chủ đề khác, không phải quy tắc thay thế cho DNS.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
ping 192.0.2.10 thành công; truy vấn tên lab.example trả NXDOMAIN.
Kết quả quan sát: Kết nối IP có thể tốt trong khi tên không tồn tại trong DNS.
Giải thích: Không; kiểm tra bản ghi và vùng DNS thay vì kết luận mất kết nối IP.