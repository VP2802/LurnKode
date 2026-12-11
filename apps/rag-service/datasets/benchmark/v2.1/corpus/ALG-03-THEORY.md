Bài giảng Binary search — ALG.
Tìm kiếm nhị phân cần miền tìm kiếm có tính đơn điệu phù hợp.
Không áp dụng trực tiếp cho mảng chưa sắp xếp.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Dynamic programming. Quy hoạch động lưu kết quả bài toán con có thể tái sử dụng. Đây là chủ đề khác, không phải quy tắc thay thế cho Binary search.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Mảng [2,5,9,12,18], tìm 12; mid lấy floor.
Kết quả quan sát: So sánh 9 rồi 12; chỉ số kết quả là 3 (đếm từ 0).
Giải thích: Sau 9, bỏ nửa trái; mid tiếp theo là 12.