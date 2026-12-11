Bài giảng VLAN — NET.
VLAN phân tách miền quảng bá lớp 2.
Trunk không tự thực hiện định tuyến liên VLAN.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: OSPF. OSPF tính đường đi dựa trên chi phí liên kết. Đây là chủ đề khác, không phải quy tắc thay thế cho VLAN.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Hai máy ở VLAN 10 và 20; trunk mang cả hai VLAN; không có router hay SVI định tuyến.
Kết quả quan sát: Hai máy không giao tiếp IP liên VLAN chỉ nhờ trunk.
Giải thích: Cần chức năng định tuyến lớp 3 giữa VLAN.