Bài giảng Topological sort — ALG.
Thứ tự topo chỉ tồn tại cho đồ thị có hướng không chu trình.
Nếu còn đỉnh chưa xử lý thì đồ thị có chu trình.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Dijkstra. Dijkstra yêu cầu trọng số cạnh không âm. Đây là chủ đề khác, không phải quy tắc thay thế cho Topological sort.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
A→B, B→C, C→A.
Kết quả quan sát: Không tồn tại thứ tự topo vì có chu trình.
Giải thích: Không; phải loại bỏ chu trình phụ thuộc.