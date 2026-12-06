Bài giảng Isolation — DB.
Isolation kiểm soát ảnh hưởng giữa các giao dịch đồng thời.
Không coi mọi mức isolation đều loại bỏ mọi anomaly.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Aggregation. WHERE lọc hàng trước nhóm; HAVING lọc nhóm sau tổng hợp. Đây là chủ đề khác, không phải quy tắc thay thế cho Isolation.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
T1 đọc số dư 100; T2 cập nhật 120 và commit; T1 đọc lại dưới READ COMMITTED.
Kết quả quan sát: T1 có thể thấy 120 ở lần đọc thứ hai.
Giải thích: Có; non-repeatable read.