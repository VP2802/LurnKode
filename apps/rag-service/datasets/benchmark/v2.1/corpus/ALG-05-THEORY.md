Bài giảng Heap — ALG.
Heap duy trì quan hệ thứ tự giữa cha và con.
Heap không phải mảng đã sắp xếp hoàn toàn.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Topological sort. Thứ tự topo chỉ tồn tại cho đồ thị có hướng không chu trình. Đây là chủ đề khác, không phải quy tắc thay thế cho Heap.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
Min-heap dạng mảng [1,4,2,9,7,3].
Kết quả quan sát: Phần tử nhỏ nhất là 1; mảng chưa sắp xếp toàn bộ.
Giải thích: Không; chỉ có quan hệ cha-con, phần tử gốc là nhỏ nhất.