Bài giảng TCP — NET.
TCP cung cấp luồng byte tin cậy và có thứ tự.
TCP không bảo đảm thời gian truyền cố định.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: VLAN. VLAN phân tách miền quảng bá lớp 2. Đây là chủ đề khác, không phải quy tắc thay thế cho TCP.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Ứng dụng gửi hai lần 4 byte qua một kết nối TCP.
Kết quả quan sát: Bên nhận có thể đọc 8 byte một lần hoặc nhiều lần.
Giải thích: Không; TCP là luồng byte, không giữ ranh giới thông điệp.