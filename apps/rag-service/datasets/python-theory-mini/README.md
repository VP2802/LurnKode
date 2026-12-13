# Python Theory Mini — tiếng Việt

Bộ mặc định để thử RAG bằng câu hỏi lý thuyết, không yêu cầu đọc code hoặc nhớ
snippet ID. Có 8 bài ngắn (~709 từ), tạo 8 chunks và 12 câu hỏi có nhãn:
8 câu có nguồn, 4 câu thiếu thông tin trong corpus. Mỗi split có 6 câu
(4 có nguồn + 2 thiếu nguồn); nhóm chủ đề không qua cả hai split.

Học liệu tiếng Việt được biên soạn/diễn giải từ tài liệu Python 3.14 chính thức.
Câu hỏi, reference và nhãn do dự án soạn; đây không phải bộ QA người học thật,
bản dịch chính thức hay điểm benchmark Python công khai. Đã chạy Gemini đủ 12 câu qua các lượt có chạy tiếp; xem
[báo cáo live](../../evaluation-results/python-theory-live-v1-final.review.md).
Chưa có human review độc lập; kết quả chỉ đại diện cho mẫu nhỏ này.

## Các bài học

- Biến và phép gán.
- Đối tượng mutable và immutable.
- List và tuple.
- Dictionary và khóa.
- Hàm và giá trị trả về.
- Ngoại lệ và xử lý lỗi.
- Namespace và phạm vi tên.
- Module và import.

Mỗi bài có một đoạn văn lý thuyết, không có code block. File dễ đọc:
[corpus.json](corpus.json); câu hỏi và đáp án tham chiếu ở [dataset.json](dataset.json).
Chỉ corpus được index; câu hỏi/reference/provenance không đi vào context model.

## Dùng thử

Từ `apps/rag-service`:

```bash
bun run rag:check
bun run rag:ask --question "Mutable và immutable khác nhau thế nào?"
bun run rag:ask --question "Một hàm không có return trả về gì?"
bun run rag:eval --out evaluation-results/python-theory
```

Check và tests không gọi Gemini. Lần hỏi đầu với corpus mới cần tạo embedding
cho 8 chunks nếu cache chưa có. Eval có tối đa 12 query embedding mới và 12
logical generation calls, mỗi provider request một attempt; query cache có thể
làm giảm embedding calls. Không có AI judge tự động.

Câu ngoài phạm vi cũng thuộc Python: garbage collection, asyncio, GIL và độ phức
tạp tra cứu dictionary. Chúng cố ý chưa có trong học liệu; model biết câu trả
lời bằng kiến thức chung vẫn phải từ chối khi nguồn hiện tại không hỗ trợ.
Không dùng các nhãn này nếu tự bổ sung thêm bài về các chủ đề trên.

## Nguồn và attribution

- [Assignment statements](https://docs.python.org/3.14/reference/simple_stmts.html#assignment-statements).
- [Objects, values and types](https://docs.python.org/3.14/reference/datamodel.html#objects-values-and-types).
- [Data structures](https://docs.python.org/3.14/tutorial/datastructures.html).
- [Defining functions](https://docs.python.org/3.14/tutorial/controlflow.html#defining-functions).
- [Errors and exceptions](https://docs.python.org/3.14/tutorial/errors.html).
- [Scopes and namespaces](https://docs.python.org/3.14/tutorial/classes.html#python-scopes-and-namespaces).
- [Modules](https://docs.python.org/3.14/tutorial/modules.html).

Copyright © 2001 Python Software Foundation; All Rights Reserved.
Nguồn được phát hành theo PSF License Version 2; giữ bản license upstream trong
[LICENSE](LICENSE). Các thay đổi ở đây: chọn chủ đề, viết lại giải thích ngắn bằng
tiếng Việt, bỏ ví dụ code và bổ sung câu hỏi/reference/nhãn đánh giá riêng.
[provenance.json](provenance.json) ghi URL theo từng bài, hash nội dung local và
URL/hash bản license lấy từ tag v3.14.0. URL docs thuộc series 3.14, không phải
snapshot nội dung bất biến.

## Dataset trước đây

CS1QA vẫn ở `datasets/cs1qa-mini/`. Để chạy lại cần chọn cả corpus và dataset:

```bash
bun run rag:eval --corpus datasets/cs1qa-mini/corpus.json \
  --dataset datasets/cs1qa-mini/dataset.json --out evaluation-results/cs1qa
```

Đổi corpus mặc định không xóa SQLite/cache. Hội thoại cũ gắn với collection cũ;
chọn lại corpus CS1QA để truy cập lịch sử đó. Điểm/threshold của CS1QA không tự
chuyển thành điểm/threshold đã hiệu chỉnh cho bộ lý thuyết mới.
