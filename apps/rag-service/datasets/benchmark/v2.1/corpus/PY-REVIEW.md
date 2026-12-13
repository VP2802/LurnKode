## Phiếu ôn tập tổng hợp — câu hỏi chưa có lời giải
Tài liệu này chỉ chứa đề luyện tập, không phải đáp án chính thức. Sinh viên cần đối chiếu bài giảng tương ứng.

### Tình huống PY-01
a=[1,2]; b=a; b.append(3); c=a.copy(); c.append(4)
Sau bốn thao tác trong ví dụ, ba biến chứa gì? Giải thích vì sao c khác a.
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống PY-02
def f():
    try: return 7
    finally: print('done')
Hàm f trong ví dụ trả về gì và thông báo xuất hiện lúc nào?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống PY-03
g=(x*x for x in range(3)); next(g); list(g); list(g)
Ba phép đọc liên tiếp trên g cho kết quả nào?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống PY-04
d={'a': 0}; d.get('a',9); d.get('b',9)
Tại sao hai lần gọi get trong ví dụ cho kết quả khác nhau?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống PY-05
with open('sample.txt') as f: raise ValueError('bad')
Khi lỗi bad xảy ra, file và ngoại lệ được xử lý ra sao?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống PY-06
async def job(): await asyncio.sleep(1)
# hai job được chạy đồng thời bằng gather
Hai job có bắt buộc mất đúng hai giây không?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.
