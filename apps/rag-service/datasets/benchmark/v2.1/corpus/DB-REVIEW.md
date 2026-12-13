## Phiếu ôn tập tổng hợp — câu hỏi chưa có lời giải
Tài liệu này chỉ chứa đề luyện tập, không phải đáp án chính thức. Sinh viên cần đối chiếu bài giảng tương ứng.

### Tình huống DB-01
BEGIN; UPDATE account SET balance=90 WHERE id=1; ROLLBACK; -- số dư ban đầu 100
Sau chuỗi lệnh, số dư là bao nhiêu và cần giả định gì?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống DB-02
Bảng có 100000 hàng; truy vấn lấy 95000 hàng; chỉ mục trên cột lọc.
Vì sao có index nhưng truy vấn lấy 95% bảng vẫn có thể quét bảng?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống DB-03
R(A,B,C), A→B, B→C, khóa A; phân rã AB và BC.
Phân rã trong ví dụ có nối không mất mát không? Nêu căn cứ.
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống DB-04
Order.customer_id tham chiếu Customer.id; không có khách hàng 42.
Vì sao không thể tạo đơn cho khách hàng 42 trong ví dụ?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống DB-05
T1 đọc số dư 100; T2 cập nhật 120 và commit; T1 đọc lại dưới READ COMMITTED.
Hai lần đọc của T1 có thể khác nhau không? Gọi tên hiện tượng.
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.

### Tình huống DB-06
Ba hàng có score lần lượt 10, NULL, 20.
Ba phép tổng hợp trên score cho kết quả gì?
Hãy ghi giả định, lập luận và kết quả; phân biệt dữ kiện quan sát được với suy đoán.
