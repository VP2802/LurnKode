Bài giảng Generator — PY.
Generator sinh giá trị theo nhu cầu bằng yield.
Generator đã cạn không tự khởi động lại.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Dictionary. Khóa dictionary phải hashable. Đây là chủ đề khác, không phải quy tắc thay thế cho Generator.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
g=(x*x for x in range(3)); next(g); list(g); list(g)
Kết quả quan sát: next trả 0; list lần đầu là [1,4]; lần sau là [].
Giải thích: Iterator đã tiêu thụ không tự đặt lại.