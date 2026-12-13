Bài giảng Dictionary — PY.
Khóa dictionary phải hashable.
List không thể làm khóa dictionary.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Context manager. with gọi giao thức quản lý ngữ cảnh để dọn tài nguyên. Đây là chủ đề khác, không phải quy tắc thay thế cho Dictionary.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
d={'a': 0}; d.get('a',9); d.get('b',9)
Kết quả quan sát: Hai kết quả lần lượt là 0 và 9.
Giải thích: Giá trị 0 vẫn là giá trị tồn tại; mặc định chỉ dùng khi thiếu khóa.