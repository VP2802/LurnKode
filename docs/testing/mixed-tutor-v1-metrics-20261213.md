# Mixed Tutor v1 · Kết quả tập test cuối cùng

Lượt `mixed-tutor-v1-idrerank-20261213-0629` gồm 16 ca thuộc split `test`: 4 câu lý thuyết, 4 câu đọc code và 8 câu ngoài phạm vi. Cấu hình dùng K=5, ngưỡng 0,55, embedding Gemini 768 chiều và mô hình trả lời `gemini-3.5-flash-lite`.

## 1. Điểm do LLM chấm

Codex đối chiếu câu hỏi, câu trả lời đã lưu, đáp án mẫu và nội dung các chunk. Bảng đầu lấy trung bình trên 8 câu có đáp án.

| Chỉ số | Test |
| --- | ---: |
| Context relevance | 0.213 |
| Context precision (AP theo nhãn judge) | 0.917 |
| Context recall (mệnh đề chuẩn) | 1.000 |
| Context entities recall | 1.000 |
| Answer correctness (ý chính) | 1.000 |
| Response relevancy | 1.000 |
| Groundedness | 1.000 |
| Lỗi do nội dung nhiễu, quan sát trong trace ↓ | 0.000 |

| Chỉ số | Test |
| --- | ---: |
| Response relevancy của câu từ chối | 0.750 |
| Đúng quyết định trả lời/từ chối | 1.000 |
| Cùng ngôn ngữ câu hỏi | 0.375 |

- **Context relevance** là trung bình điểm từng chunk trong ngữ cảnh thực nhận. Judge cho 1 nếu trực tiếp giải quyết câu hỏi, 0,5 nếu cung cấp kiến thức nền hữu ích, 0 nếu không giúp. **Context precision** là trung bình precision tại các hạng có chunk trực tiếp trả lời.
- **Context recall** là tỷ lệ mệnh đề trong đáp án mẫu có thể suy ra từ context. **Entities recall** kiểm tra các thực thể/khái niệm được nêu hoặc có biểu đạt tương đương trong context. JSON ghi các khái niệm được chấm cho từng câu.
- **Answer correctness** đo ý chính so với đáp án mẫu. **Response relevancy** đo mức trả lời đúng nhu cầu. Với câu ngoài phạm vi, từ chối phù hợp đạt 1; một câu chung chung về thiếu học liệu cho yêu cầu bảo mật/quyền riêng tư đạt 0,5 vì bỏ qua lý do cụ thể. **Groundedness** đạt 1 khi các khẳng định chuyên môn đều có căn cứ trong ngữ cảnh; loại các câu từ chối khỏi mẫu số. Chấm ngôn ngữ riêng nên một câu trả lời đúng bằng tiếng Anh vẫn có thể đạt correctness.
- **Noise sensitivity** trong bảng là tỷ lệ câu trả lời có ít nhất một lỗi nội dung quy được về chunk không liên quan, trong các câu có đáp án và có ít nhất một chunk điểm 0 (8 câu). Giá trị 0 chỉ mô tả đầu ra đã quan sát. Độ nhạy nhân quả khi thêm/bớt nhiễu chưa đo vì trace không chứa cặp đầu ra cho cùng câu hỏi với điều kiện nhiễu được kiểm soát.

## 2. Automatic metrics

### 2.1. Semantic retrieval

Cosine đo độ tương đồng câu hỏi–chunk trong lượt cuối. Với mỗi câu, lấy trung bình các chunk thực nhận rồi lấy trung bình theo câu. Dòng ngoài phạm vi có 7 câu nhận được context.

| Chỉ số | Test |
| --- | ---: |
| Cosine Q–chunk chuẩn (lượt chính) | 0.724 |
| Cosine Q–context, trong phạm vi | 0.659 |
| Cosine Q–context, ngoài phạm vi | 0.570 |

### 2.2. Rule-based: đối chiếu câu trả lời mẫu

Trung bình theo câu, chỉ gồm 8 câu có đáp án. Token hóa NFC, casefold và lấy các cụm ký tự chữ/số/gạch dưới. BLEU-4 tính ở mức câu, áp dụng brevity penalty và add-one cho bậc 2–4. ROUGE dùng F1. Exact match so toàn bộ dãy token. String presence kiểm tra toàn bộ đáp án mẫu có nằm liên tiếp trong câu trả lời. Keyword presence kiểm tra một cụm neo tự chọn theo đáp án cho mỗi câu, có lưu trong JSON. Khác biệt ngôn ngữ và độ dài giải thích có thể làm giảm các chỉ số này.

| Chỉ số | Test |
| --- | ---: |
| BLEU-4 | 0.169 |
| ROUGE-1 | 0.339 |
| ROUGE-2 | 0.233 |
| ROUGE-L | 0.324 |
| Exact match | 0.000 |
| String presence | 0.000 |
| Keyword presence (1 neo/câu) | 1.000 |

### 2.3. Thứ hạng tài liệu trong top 5 cuối cùng

Một hit đúng cần trùng course, material ID và chứa nguyên văn ít nhất một evidence span được gắn nhãn. Mỗi câu có đáp án có đúng một tài liệu chuẩn. Vì thế Hit và Recall trùng nhau; MRR và MAP cũng trùng nhau. Precision@5 dùng mẫu số cố định 5. nDCG dùng relevance nhị phân và chiết khấu log₂. Bảng chỉ dùng các câu có tài liệu chuẩn; các câu ngoài phạm vi được đánh giá ở cổng truy xuất và quyết định cuối.

| Chỉ số | Test |
| --- | ---: |
| Hit@5 / Recall@5 | 1.000 |
| Precision@5 | 0.200 |
| nDCG@5 | 0.938 |
| MRR@5 / MAP@5 | 0.917 |

## 3. Kết luận trên test

- Cả 8 câu có đáp án đều tìm thấy tài liệu chuẩn. Trong 7 câu, tài liệu đứng hạng 1. Riêng câu `code-test-move-before-harvest` có tài liệu chuẩn ở hạng 3.
- Có 7/8 câu ngoài phạm vi vẫn nhận ít nhất một chunk sau ngưỡng 0,55. Cả 7 được model từ chối; câu còn lại dừng vì thiếu hit. Do đó 16/16 quyết định cuối đúng vẫn đi kèm nhiều context thừa.
- Trong 8 câu test có đáp án, hai câu đọc code được trả lời bằng tiếng Anh dù câu hỏi bằng tiếng Việt. Cả 8 câu ngoài phạm vi cũng dùng cùng lời từ chối tiếng Anh. Đây là điểm cần phân biệt khi đánh giá tutor bằng correctness và chất lượng tương tác.

[Bảng điểm từng ca](./mixed-tutor-v1-metrics-20261213.json)
