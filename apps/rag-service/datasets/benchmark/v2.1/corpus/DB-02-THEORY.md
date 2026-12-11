Bài giảng Index — DB.
Chỉ mục hỗ trợ tìm kiếm nhưng làm tăng chi phí ghi.
Chỉ mục không đảm bảo luôn được optimizer chọn.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Normalization. 3NF yêu cầu với mỗi phụ thuộc hàm không tầm thường X→A, X là siêu khóa hoặc A là thuộc tính khóa. Đây là chủ đề khác, không phải quy tắc thay thế cho Index.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Bảng có 100000 hàng; truy vấn lấy 95000 hàng; chỉ mục trên cột lọc.
Kết quả quan sát: Optimizer có thể chọn quét bảng thay vì chỉ mục.
Giải thích: Chi phí đọc nhiều hàng qua index có thể lớn hơn quét tuần tự.