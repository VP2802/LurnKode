Bài giảng Context manager — PY.
with gọi giao thức quản lý ngữ cảnh để dọn tài nguyên.
Không giả định with tự xử lý mọi ngoại lệ.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Asyncio. await nhường quyền thực thi khi chờ thao tác bất đồng bộ phù hợp. Đây là chủ đề khác, không phải quy tắc thay thế cho Context manager.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
with open('sample.txt') as f: raise ValueError('bad')
Kết quả quan sát: File được đóng khi thoát khối; ValueError vẫn lan ra ngoài.
Giải thích: Context manager của file dọn tài nguyên nhưng không nuốt lỗi này.