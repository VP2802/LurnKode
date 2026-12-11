Bài giảng Transaction — DB.
COMMIT xác nhận giao dịch; ROLLBACK hoàn tác thay đổi chưa xác nhận.
Không giả định mọi DDL đều rollback được.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Index. Chỉ mục hỗ trợ tìm kiếm nhưng làm tăng chi phí ghi. Đây là chủ đề khác, không phải quy tắc thay thế cho Transaction.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
BEGIN; UPDATE account SET balance=90 WHERE id=1; ROLLBACK; -- số dư ban đầu 100
Kết quả quan sát: Số dư trở lại 100 nếu UPDATE thuộc giao dịch có thể hoàn tác.
Giải thích: UPDATE phải thuộc giao dịch chưa commit và engine hỗ trợ rollback.