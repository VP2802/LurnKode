Bài giảng Asyncio — PY.
await nhường quyền thực thi khi chờ thao tác bất đồng bộ phù hợp.
Tác vụ CPU nặng vẫn có thể chặn event loop.
Mục tiêu: phân biệt nguyên lý với giả định triển khai. Khi giải thích, nêu điều kiện áp dụng và giới hạn; không suy diễn kết quả từ tên công nghệ.
Ví dụ đối chiếu trong học phần: List alias. Gán b = a không sao chép list; hai tên cùng tham chiếu một đối tượng. Đây là chủ đề khác, không phải quy tắc thay thế cho Asyncio.
Bài tự kiểm tra: sinh viên giải thích nguyên lý, đưa phản ví dụ và đối chiếu với tài liệu thực hành.

## Ví dụ phân tích tình huống
async def job(): await asyncio.sleep(1)
# hai job được chạy đồng thời bằng gather
Kết quả quan sát: Hai job có thể chờ chồng lấp; không suy ra thời gian chính xác.
Giải thích: Không; await cho phép event loop chạy tác vụ khác trong lúc chờ.