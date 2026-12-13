Bài giảng Aggregation — DB.
WHERE lọc hàng trước nhóm; HAVING lọc nhóm sau tổng hợp.
COUNT(cột) bỏ qua NULL, khác COUNT(*).
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Transaction. COMMIT xác nhận giao dịch; ROLLBACK hoàn tác thay đổi chưa xác nhận. Đây là chủ đề khác, không phải quy tắc thay thế cho Aggregation.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Ba hàng có score lần lượt 10, NULL, 20.
Kết quả quan sát: COUNT(*)=3; COUNT(score)=2; AVG(score)=15.
Giải thích: COUNT(score) và AVG bỏ qua NULL.