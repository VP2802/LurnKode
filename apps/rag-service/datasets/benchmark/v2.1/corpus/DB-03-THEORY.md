Bài giảng Normalization — DB.
3NF yêu cầu với mỗi phụ thuộc hàm không tầm thường X→A, X là siêu khóa hoặc A là thuộc tính khóa.
Kiểm tra nối không mất mát sau khi phân rã.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Foreign key. Khóa ngoại bảo vệ toàn vẹn tham chiếu. Đây là chủ đề khác, không phải quy tắc thay thế cho Normalization.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
R(A,B,C), A→B, B→C, khóa A; phân rã AB và BC.
Kết quả quan sát: AB và BC nối không mất mát vì B xác định BC.
Giải thích: Giao hai quan hệ là B, và B→BC.