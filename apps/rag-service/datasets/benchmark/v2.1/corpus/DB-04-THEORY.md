Bài giảng Foreign key — DB.
Khóa ngoại bảo vệ toàn vẹn tham chiếu.
Không vô hiệu hóa kiểm tra khóa ngoại để che lỗi dữ liệu.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Isolation. Isolation kiểm soát ảnh hưởng giữa các giao dịch đồng thời. Đây là chủ đề khác, không phải quy tắc thay thế cho Foreign key.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Order.customer_id tham chiếu Customer.id; không có khách hàng 42.
Kết quả quan sát: INSERT order với customer_id=42 bị từ chối khi FK được thực thi.
Giải thích: Không tồn tại bản ghi cha tương ứng.