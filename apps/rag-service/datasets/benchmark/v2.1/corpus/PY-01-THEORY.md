Bài giảng List alias — PY.
Gán b = a không sao chép list; hai tên cùng tham chiếu một đối tượng.
List lồng nhau vẫn chia sẻ đối tượng con khi sao chép nông.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: Exception finally. finally chạy khi rời khối try, kể cả khi có return trong try. Đây là chủ đề khác, không phải quy tắc thay thế cho List alias.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
a=[1,2]; b=a; b.append(3); c=a.copy(); c.append(4)
Kết quả quan sát: a và b đều là [1,2,3]; c là [1,2,3,4].
Giải thích: a và b chia sẻ đối tượng; c là bản sao nông độc lập ở cấp ngoài.