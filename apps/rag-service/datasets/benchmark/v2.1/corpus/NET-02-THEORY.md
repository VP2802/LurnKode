Bài giảng OSPF — NET.
OSPF tính đường đi dựa trên chi phí liên kết.
DR không nhất thiết là next hop của mọi gói tin.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: HSRP. HSRP cung cấp địa chỉ gateway ảo dự phòng. Đây là chủ đề khác, không phải quy tắc thay thế cho OSPF.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Đường A-B-D có cost 10+10; A-C-D có cost 5+30.
Kết quả quan sát: OSPF chọn A-B-D với tổng cost 20 nếu không có ràng buộc khác.
Giải thích: So sánh tổng cost 20 với 35.