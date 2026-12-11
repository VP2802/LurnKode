Bài giảng Dijkstra — ALG.
Dijkstra yêu cầu trọng số cạnh không âm.
Không dùng Dijkstra chuẩn cho đồ thị có cạnh âm.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: BFS. BFS duyệt theo lớp khoảng cách trên đồ thị không trọng số. Đây là chủ đề khác, không phải quy tắc thay thế cho Dijkstra.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
A→B=2, A→C=5, B→C=1.
Kết quả quan sát: Đường ngắn nhất A→B→C có độ dài 3.
Giải thích: 2+1 nhỏ hơn 5.