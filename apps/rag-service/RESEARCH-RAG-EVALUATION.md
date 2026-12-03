# Nghiên cứu đánh giá và từ chối nhầm của RAG standalone

Ngày kiểm tra: 2026-11-22. Phần chẩn đoán dưới đây ghi trạng thái trước sửa.
Đã triển khai hỗ trợ nhiều quote/chunk và trace lý do từ chối; xem
[EVALUATION.md](EVALUATION.md) để đọc định dạng mới và lệnh resume.

Ngày nghiên cứu: 2026-11-22. Phạm vi: RAG standalone, không thay runtime, không nối
M1/M2, không gọi Gemini. Kết luận dựa trên code, traces local và nguồn sơ cấp.

**Kết luận:** chưa nên chỉ chạy thêm benchmark hoặc tăng similarity threshold.
Cần quan sát được bước nào từ chối, sửa một giới hạn citation đã tái hiện được,
rồi đánh giá riêng retrieval, quyết định trả lời và nội dung đáp án. Bộ 20 câu
hiện tại đủ làm smoke benchmark có nhãn, chưa đủ chứng minh chất lượng chung.

## 1. Những gì quan sát được tại repo

Nguồn: [trace hiện tại](evaluation-results/standalone.traces.json),
[report hiện tại](evaluation-results/standalone.report.json) và
[dataset](datasets/cs1qa-mini/dataset.json). Đây là lượt hiện tại, không phải các lượt cũ
đã nén vào archive.

- 14/20 câu có kết quả cuối pipeline; 6 câu error/skipped; cả hai split
  `complete: false`. Các điểm formal human review hiện vẫn `null`.
- Cả 12 câu dương đã chạy: 6 answered và 6 bị từ chối, tức false refusal 6/12.
- Chỉ 2/8 câu âm đã có kết quả và đều bị từ chối. Không suy rộng thành tỷ lệ từ
  chối đúng 100% trên cả 8 câu; độ bao phủ câu âm mới 25%.
- Trong 6 câu dương bị từ chối, chỉ `dev-000018` không lấy được gold trong top-5.
  Năm câu còn lại có gold ở hạng sau:

| Case        | Hạng chunk chứa gold evidence |
| ----------- | ----------------------------- |
| dev-000455  | 1                             |
| dev-001270  | 4                             |
| test-000147 | 1                             |
| test-000214 | 2                             |
| test-000047 | 1                             |

Suy luận giới hạn: chỉ cải thiện recall không đủ giải thích cả sáu ca. Traces
chỉ giữ `CourseAnswer` cuối; chưa có raw output/reason ở ranh giới generation và
citation validation. Chưa thể kết luận năm ca trên là model tự từ chối hay server
loại evidence. Gold hiện diện cũng không tự bảo đảm context đủ giải thích mọi
khía cạnh của câu hỏi.

### Một hành vi citation đã tái hiện bằng thí nghiệm offline

Trong [answerService](src/services/answerService.ts), server tạo citation duy nhất theo chunk ID,
nhưng yêu cầu số evidence bằng số citation và đúng một evidence cho mỗi chunk.
Thí nghiệm dùng chunk thật `dev-000455`, generator giả lập, không gọi API:

- Một evidence với quote `hubo=Robot(beepers=1)` → `answered`.
- Hai evidence cùng chunk, quote trên và `hubo.drop_beeper()` → `out_of_scope`.
- Cả hai quote đều có nguyên văn trong chunk.

Thí nghiệm chứng minh server có thể từ chối một cấu trúc evidence chứa nhiều
quote hợp lệ. Nó **không chứng minh** đây là nguyên nhân của năm đáp án Gemini
trong lịch sử, vì không có raw output để đối chiếu. Nhánh một quote được chấp nhận
cũng không phải chứng nhận nội dung đáp án đúng/đủ.

### Một số giới hạn báo cáo

[Citation verifier](src/evaluation/citations.ts) xác thực ID, metadata và quote; refusal có citations
rỗng cũng được coi là hợp lệ. Vì vậy `citationValidity: 1` hiện có nghĩa kiểm tra
cấu trúc/nguồn đạt, không phải 100% factual claims được citation hỗ trợ.

[Report builder](src/evaluation/report.ts) loại toàn bộ observation có error khỏi các metrics,
kể cả khi retrieval đã hoàn thành trước lỗi generation. Giữ cách loại lỗi khỏi
final-decision score, nhưng nên có trạng thái hoàn thành từng bước để tính
retrieval độc lập. [Retrieval-only audit](evaluation-results/retrieval-only.json) hiện giúp kiểm tra riêng đủ 20 query.

**Giả thuyết cần kiểm tra riêng:** corpus có code import `cs1robots` nhưng không
bundled tài liệu API/world. Một số giải thích reference có thể cần ngữ nghĩa
API ngoài đoạn code, trong khi system prompt yêu cầu chỉ dùng nguồn được cấp.
Cần người chấm rà độ đủ của evidence/reference trước khi quy mọi refusal cho
model. Chưa xác nhận đây là nguyên nhân; nếu thêm tài liệu phải đổi corpus và
rà lại nhãn câu âm.

## 2. Đánh giá đúng thứ gì?

RAGAs phân biệt khả năng tìm context phù hợp, dùng context trung thành và chất
lượng generation; không nên gộp thành một điểm pass/fail duy nhất.
[Nguồn: bài RAGAs, EACL 2024](https://aclanthology.org/2024.eacl-demo.16/).

| Lớp đánh giá       | Câu hỏi cần trả lời                                                        | Cách tiết kiệm phù hợp repo                                                     |
| ------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Retrieval          | Có lấy đúng và đủ nguồn, nguồn đúng đứng hạng nào?                         | Gold material ID + quote; Recall@K, Precision@K, MRR; không cần LLM judge       |
| Quyết định trả lời | Câu có nguồn có bị từ chối nhầm, câu thiếu nguồn có bị nhận nhầm?          | Confusion matrix trên các ca hoàn thành; kèm coverage/error counts của từng lớp |
| Độ đúng và đủ      | Có trả lời đúng các ý quan trọng so với reference?                         | Người chấm đối chiếu đáp án chuẩn và code, ghi lỗi/ý thiếu                      |
| Faithfulness       | Từng factual claim có được context hỗ trợ?                                 | Đối chiếu claim với retrieved chunks; không chỉ nhìn quote có tồn tại           |
| Citation           | Nguồn được trích có hỗ trợ claim, và các claim cần nguồn đã được trích đủ? | Tách validity cấu trúc khỏi support/coverage về ngữ nghĩa                       |

Ragas có metrics retrieval dựa trên ID và non-LLM; đánh giá retrieval bằng gold
đã gắn nhãn không bắt buộc tốn một lượt judge mỗi câu. Metrics exact quote của
repo là phương pháp riêng, không gọi nhầm là điểm RAGAS chính thức.
[Nguồn: Context Precision](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_precision/),
[Context Recall](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_recall/).

Faithfulness kiểm tra response với retrieved context; factual correctness so
response với reference. Đáp án có thể bám nguồn nhưng thiếu ý, hoặc đúng theo
kiến thức ngoài mà không được nguồn retrieve hỗ trợ. Vì vậy chấm hai tiêu chí
riêng. [Nguồn: Faithfulness](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/faithfulness/),
[Factual Correctness](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/factual_correctness/).

ALCE cũng tách correctness và citation quality. Kiểm tra substring không thay
được việc kiểm tra citation hỗ trợ câu trả lời; áp dụng điều này ở repo là đề
xuất phương pháp, chưa phải repo đã triển khai ALCE.
[Nguồn: ALCE, EMNLP 2023](https://aclanthology.org/2023.emnlp-main.398/).

## 3. Retrieval bằng snippet ID và ngưỡng từ chối

Tất cả câu hiện tại chỉ định snippet ID. ID là ràng buộc nguồn chính xác, trong
khi cosine tìm nội dung gần nghĩa. Elastic phân biệt lexical search cho từ/cụm
chính xác với semantic search cho nghĩa, và hybrid kết hợp hai hướng.
[Nguồn: Elastic search approaches](https://www.elastic.co/docs/solutions/search/search-approaches).

**Đề xuất cho corpus nhỏ, chưa cần Elasticsearch:** nếu user chỉ định ID hợp lệ,
lookup metadata/material ID trong collection đang hỏi trước; ID không tồn tại
thì báo thiếu nguồn. Câu không có ID vẫn đi semantic retrieval. Nếu hỗ trợ nhiều
ID, cần quy định rõ chúng là ràng buộc hay chỉ là nội dung được nhắc tới; luôn giữ
course/collection scope, không cho ID vượt quyền.

Đây là đề xuất thiết kế từ đặc điểm query, không phải bằng chứng rằng lookup đã
cải thiện điểm. Cần tách hai nhóm đánh giá: có ID và hỏi tự nhiên không có ID.
Nếu chỉ đo nhóm có ID sau khi lookup trực tiếp, điểm cao không chứng minh năng
lực semantic search; không hardcode ID/gold riêng của benchmark.

Cosine score là mức tương tự vector, không tự là xác suất câu trả lời đúng.
Tài liệu Sentence Transformers mô tả semantic search xếp theo cosine scores,
không có ánh xạ xác suất đúng cho corpus của repo.
[Nguồn: semantic retrieval](https://www.sbert.net/docs/package_reference/util/retrieval.html).

Không có ngưỡng phổ quát nên lấy từ một tutorial. Tuning cần chọn mục tiêu rõ
(ví dụ giảm false acceptance nhưng theo dõi false refusal), dùng validation/
calibration, tránh chọn bằng test. Đây là áp dụng nguyên tắc threshold tuning,
không giả định cosine giống xác suất classifier.
[Nguồn: scikit-learn threshold tuning](https://scikit-learn.org/stable/modules/classification_threshold.html).

Local audit hiện chọn candidate 0.75 trên grid calibration nhưng từ chối nhầm
5/6 câu dương ở calibration; trên test nó từ chối nhầm 6/6 và cho qua 2/4 câu âm.
Giữ default 0.55 như hiện tại, chưa tuyên bố đã hiệu chỉnh đạt yêu cầu. Grid chỉ
là vài giá trị, không chứng minh mọi threshold khác đều vô dụng. Test đã được
xem nhiều lần nên các kết quả cải tiến trên bộ này mang tính phát triển; trước
báo cáo cuối cần thêm một nhóm câu giữ kín độc lập.

## 4. Thứ tự triển khai đề xuất

Đây là kế hoạch, chưa phải các thay đổi đã được thực hiện trong lượt nghiên cứu.

1. **Ghi lý do từ chối và trạng thái từng bước.** Phân biệt `no_hits`,
   `model_refusal`, `invalid_evidence`, provider failure và cancellation. Lưu
   candidate/evidence đủ để replay trong artifact local có kiểm soát; không log
   key hoặc headers. Thêm retrievalCompleted/generationCompleted để tách lỗi.
2. **Sửa hợp đồng nhiều quote/chunk.** Group theo chunk ID, xác minh từng quote
   đều thuộc chunk đã retrieve, giữ source/version/collection checks; có thể
   biểu diễn nhiều supporting quotes cho một citation. Test trường hợp nhiều
   quote đúng và quote bịa. Không giải quyết bằng bỏ kiểm tra evidence.
3. **Thử exact-ID routing bằng metadata.** So A/B với semantic baseline, báo điểm
   riêng nhóm có ID. Sau đó thêm câu hỏi tự nhiên và câu âm gần chủ đề nhưng
   thiếu bằng chứng. Chưa cần thêm vector DB/reranker/agent mới trước bằng chứng.
4. **Hoàn thành đánh giá và human review.** Giữ retrieval-only để thử rẻ; chỉ
   chạy generation ở ca cần điều tra trước, rồi chạy bản đã chốt đủ bộ câu.
   Reference không đi vào prompt/index; calibration và test không lẫn nhóm lab.
5. **Báo cáo đầy đủ mẫu số.** Số case hoàn thành/tổng, lỗi/skipped theo lớp,
   false refusal/acceptance, retrieval metrics, nội dung được chấm/tổng answered.
   Nếu không có đủ lớp dương/âm, balanced accuracy hoặc tỷ lệ tương ứng để null.

## 5. Ngân sách và tiêu chí bàn giao

Ưu tiên replay trace và test provider giả lập: không gọi Gemini. Retrieval audit
dùng lại embedding cache; truy vấn mới có thể cần embedding. Với điều tra live,
chọn 3–5 ca calibration có gold nhưng bị từ chối và lưu output một lần để replay;
số 3–5 là đề xuất tiết kiệm, không phải yêu cầu trong proposal. Trace cũ không
ghi `providerMaxAttempts`, nên không suy ra số transport attempts thực tế chỉ
từ số case; cần ghi policy/attempts cho các lượt mới.

Bản chốt 20 case dùng tối đa một generation attempt/case, query embedding từ
cache nếu có. Retry và cold indexing có thể tăng số transport requests nên báo
attempt thực tế, không chỉ logical cases. Không cần LLM judge trả phí cho bộ nhỏ:
người chấm có thể dùng review-template, đối chiếu code và giải thích từng nhãn.
RAGAS là tài liệu/phương án hỗ trợ, không bắt buộc cài để đạt yêu cầu đề tài.

Proposal mục 4.1 và Interim mục 4.5 yêu cầu đo retrieval, grounding/citation
và từ chối trên câu có/thiếu nguồn; không quy định mục tiêu điểm số cụ thể.
Một bản đánh giá có thể bàn giao khi đủ các lớp câu, có giải trình lỗi, có review
độ đúng/bám nguồn, cấu hình/corpus/run được định danh để tái lập. Việc pipeline
chạy đủ 20 câu là điều kiện bao phủ, không tự là chất lượng đạt. Mọi mục tiêu số
cho quality cần được nhóm/giảng viên thống nhất trước khi dùng nghiệm thu; không
tự nhận proposal đã yêu cầu một tỷ lệ cụ thể hoặc tuyên bố production-ready.
