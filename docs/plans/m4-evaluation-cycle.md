# Kế hoạch đánh giá và cải thiện AI Tutor M4

## Mục tiêu nghiệm thu trên khóa mới

Khi một giảng viên publish khóa mới và M4 lập chỉ mục học liệu, Tutor phải trả lời được câu hỏi tự nhiên, tổng hợp nhiều bài, trích đúng nguồn và nhận ra khi tài liệu thiếu bằng chứng. Quy trình nhận khóa mới chỉ cần ingest và index. Việc train dành cho các hành vi có thể dùng lại giữa nhiều khóa.

- **CS1QA là bộ hồi quy đã xem kết quả.** Thử nghiệm reranker local trên 20 cặp có cùng kết quả top-1 (5/6) như baseline. Duy trì bộ này để phát hiện lỗi quay lại. Dùng một bộ kín mới để đo khả năng tổng quát hóa.
- **Chia theo nguồn trước khi tạo câu hỏi.** Khi có nhiều khóa, dành nguyên khóa cho train, validation và test. Gom các bài dùng lại cùng đoạn mã, tài liệu sao chép, các bản diễn đạt và chuỗi hội thoại vào cùng một phía. Khi mới có một khóa, có thể giữ riêng từng chương để đo chuyển giao giữa các bài; kết luận chỉ áp dụng trong khóa đó.
- **Đánh giá đúng tình huống triển khai.** Đóng băng model, prompt, ngưỡng và cấu hình retrieval sau validation. Sau đó mới ingest học liệu của khóa test như khi triển khai thật. Model được truy xuất học liệu để trả lời; câu hỏi, đáp án chuẩn và nhãn chấm của khóa test phải được giữ kín khi huấn luyện và chọn cấu hình. Nếu đã xem lỗi test để sửa, cần một khóa test mới cho lần nghiệm thu kế tiếp.
- **Quyết định theo từng khóa.** Chấm cùng câu hỏi cho bản đang chạy và bản đề xuất. Báo điểm mỗi khóa và trung bình đều theo khóa cho độ đúng, độ bám nguồn, độ phủ ý khi tổng hợp và tỷ lệ từ chối. Ghi riêng lỗi citation hoặc truy cập chéo khóa. Chỉ triển khai bản train khi có lợi ích trên khóa chưa thấy và đáp ứng tiêu chí đã chốt trước khi mở test.

## Quyết định cho vòng tới

Ưu tiên giảm số lần Tutor từ chối dù học liệu đã có câu trả lời. Lần chạy CS1QA có 10 câu test: hệ thống tìm thấy bằng chứng cho 6/6 câu có đáp án, nhưng từ chối 3 trong 6 câu đó. Cả 4 câu thiếu bằng chứng đều được từ chối đúng. Kết quả này có trước thay đổi xử lý câu tổng quan. Một câu tổng quan chạy thành công qua web mới chỉ xác nhận luồng hoạt động. [Báo cáo gốc](../reports/m4-cs1qa-eval.json)

## Pilot trong một khóa trước khi nghiệm thu liên khóa

1. **M2 và giảng viên chọn một khóa đang dạy.** Chốt phiên bản học liệu đã publish, đủ điều kiện RAG. Lập danh sách bài, chủ đề và ví dụ nào có bằng chứng trong bản export. Ghi nhận riêng phần đề cương chưa có học liệu để tránh quy lỗi cho model.
2. **Soạn 60 câu tiếng Việt làm mục tiêu ban đầu.** Đề xuất 20 câu hỏi kiến thức trực tiếp, 15 câu diễn đạt tự nhiên hoặc hỏi tiếp, 10 câu tổng hợp nhiều bài và 15 câu thiếu bằng chứng. Đưa vào những câu như “Trước kỳ thi em nên ôn gì?” mà người viết câu hỏi không cần biết ID học liệu. Với câu hỏi tiếp, lưu cả lượt trước. Với câu tổng hợp, giảng viên ghi các ý chính bắt buộc và đoạn nguồn cho từng ý. Với câu thiếu nguồn, ghi lý do phải từ chối. Dùng UUID, phiên bản và nguyên văn trích dẫn để đối chiếu.
3. **Tách 30 câu hiệu chỉnh và 30 câu test kín** trước khi sửa hệ thống. Chia theo nhóm ý định/bài tập để các cách diễn đạt của cùng một câu nằm cùng phía. Cả hai phần đều có đủ bốn loại câu hỏi và có câu cần từ chối. Giữ bộ CS1QA cũ để kiểm tra hồi quy. Nếu dùng dữ liệu để huấn luyện về sau, tạo tập train riêng.
4. **Đối chiếu với đường đi thật của web.** Chạy câu đơn qua M1/M2/M4, câu hỏi tiếp trong cùng conversation. CLI local hiện giữ thứ tự nguồn tổng quan của web; test hồi quy bao phủ trường hợp điểm giữ chỗ bằng 0 và số tài liệu vượt top K. Với nhiều lượt, dùng HTTP để giữ lịch sử thật. Khi chạy trên toàn khóa, index cả tài liệu gây nhiễu ngoài các đoạn đáp án mẫu. [CLI tích hợp](../../apps/rag-service/scripts/integration/evaluate.ts)
5. **So sánh trên cùng điều kiện.** Giữ cố định corpus, bộ câu hỏi, phiên bản model và cấu hình. A là bản RAG đã commit ở e9745b8, B là bản bổ sung tổng quan, C là cùng model trả lời trực tiếp để có đường cơ sở về độ đúng. Chấm grounding và citation trên A/B. Người chấm đọc câu trả lời đã ẩn tên biến thể; giảng viên rà lại các trường hợp bất đồng. Chọn cấu hình trên phần hiệu chỉnh, sau đó mới mở test kín một lần.

| Phép đo | Cách dùng để ra quyết định |
|---|---|
| Evidence recall và độ phủ ý chính | Với câu đơn, đo bằng chứng đúng có được truy xuất. Với tổng quan, đếm số ý chuẩn được giải thích đúng và có nguồn trên tổng số ý bắt buộc. |
| Đúng, bám nguồn, liên quan | Chấm riêng ba nhãn theo review template. Kiểm tra từng khẳng định chính với đoạn trích. Ghi cả số câu đã được chấm và số câu được trả lời. |
| Từ chối nhầm và trả lời khi thiếu nguồn | Báo cả tử số/mẫu số riêng cho câu có và thiếu bằng chứng. So sánh A/B theo từng câu. |
| Lỗi hệ thống, độ trễ, chi phí | Ghi số ca hoàn thành, lỗi/quota, p95 và số lượt gọi. Tách lỗi nhà cung cấp khỏi quyết định từ chối. |

**Tiêu chí đề xuất cho pilot:** B giảm số câu từ chối nhầm so với A, tăng độ phủ ý có nguồn ở nhóm tổng quan, và không tăng số câu trả lời khi thiếu nguồn. Mọi citation phải truy được đúng khóa, tài liệu và phiên bản. Báo riêng số mẫu theo nhóm để giảng viên quyết định bộ thử đã đủ đại diện hay chưa.

## Cải thiện hoặc huấn luyện sau khi có nhãn

- Nếu M2 thiếu nội dung, bổ sung học liệu, publish và reindex. Nếu bằng chứng có trong nguồn nhưng không vào context, thử thay đổi cách chia đoạn, chọn đoạn hoặc phân loại ý định. Mỗi lượt chỉ thay một yếu tố và lưu danh sách câu chuyển từ sai sang đúng hoặc ngược lại.
- Nếu bằng chứng đã vào context mà Tutor vẫn từ chối, xem riêng quyết định của Gemini và kết quả bộ kiểm tra citation. Thử prompt hoặc ví dụ mẫu trên phần hiệu chỉnh; giữ kiểm tra citation khi xuất câu trả lời.
- Nếu lỗi hành vi còn lặp lại sau các bước trên, gom câu lỗi thành cặp câu hỏi, bằng chứng, câu trả lời đã được giảng viên duyệt. Feedback helpful/unhelpful chỉ giúp ưu tiên ca cần xem lại. Chỉ dùng hội thoại có quyền sử dụng và đã loại thông tin cá nhân. Có thể thử bộ phân loại ý định cho câu tổng quan trước khi cân nhắc fine-tune model sinh. Chọn model hỗ trợ huấn luyện và so với bản RAG tốt nhất trên tập kín mới trước khi triển khai.
- Mỗi vòng lưu commit, cấu hình, hash bộ dữ liệu, kết quả theo từng nhóm, ví dụ lỗi và quyết định giữ hay bỏ thay đổi. Trạng thái hiện tại là **đã có baseline CS1QA; chưa chấm độc lập trên môn học thật và chưa fine-tune**.

**Cập nhật 05/12/2026.** Thử nghiệm prompt đọc mã đã tái hiện nguyên nhân từ chối và khắc phục 2/3 ca trên CS1QA. Giữ bộ 5 câu mới làm hồi quy kể từ lượt này. Mốc đánh giá kế tiếp vẫn cần một khóa chưa dùng để chỉnh hệ thống và nhãn chấm độc lập. [Kết quả từng câu](../reports/m4-code-reading-eval.json)
