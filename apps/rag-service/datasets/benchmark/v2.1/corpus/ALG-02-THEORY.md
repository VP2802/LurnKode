Bài giảng BFS — ALG.
BFS duyệt theo lớp khoảng cách trên đồ thị không trọng số.
BFS không tối ưu đường đi theo trọng số tùy ý.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Binary search. Tìm kiếm nhị phân cần miền tìm kiếm có tính đơn điệu phù hợp. Đây là chủ đề khác, không phải quy tắc thay thế cho BFS.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
A nối B và C; B nối D; C nối E; E nối D; mọi cạnh không trọng số.
Kết quả quan sát: Khoảng cách BFS từ A đến D là 2 qua B.
Giải thích: A-B-D, hai cạnh.