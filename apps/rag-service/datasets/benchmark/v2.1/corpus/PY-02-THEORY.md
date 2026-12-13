Bài giảng Exception finally — PY.
finally chạy khi rời khối try, kể cả khi có return trong try.
Không đặt return trong finally vì có thể ghi đè kết quả trước đó.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Generator. Generator sinh giá trị theo nhu cầu bằng yield. Đây là chủ đề khác, không phải quy tắc thay thế cho Exception finally.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
def f():
    try: return 7
    finally: print('done')
Kết quả quan sát: In done trước khi người gọi nhận 7.
Giải thích: finally chạy trước khi hoàn tất return.