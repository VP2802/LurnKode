Bài giảng HSRP — NET.
HSRP cung cấp địa chỉ gateway ảo dự phòng.
HSRP không thay thế giao thức định tuyến.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: DNS. DNS phân giải tên thành bản ghi tương ứng. Đây là chủ đề khác, không phải quy tắc thay thế cho HSRP.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Gateway ảo 10.0.0.1; R1 active, R2 standby; R1 mất kết nối HSRP.
Kết quả quan sát: R2 có thể tiếp quản gateway ảo; host giữ nguyên gateway.
Giải thích: Không; địa chỉ gateway ảo được giữ nguyên.