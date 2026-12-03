# Đánh giá RAG standalone

Phân tích nguyên nhân từ chối nhầm và kế hoạch đánh giá tiết kiệm:
[nghiên cứu RAG](RESEARCH-RAG-EVALUATION.md).

Bộ mặc định hiện tại là [Python Theory Mini](datasets/python-theory-mini/README.md):
8 bài lý thuyết, 12 câu tiếng Việt (8 có nguồn, 4 thiếu nguồn), chia mỗi split
4 dương + 2 âm. Đã đo đủ 12 câu qua các lượt có chạy tiếp; xem
[báo cáo Python Theory](evaluation-results/python-theory-live-v1-final.review.md).
Chưa có human review độc lập.
Các kết quả `standalone.*` và `multi-quote-v1-*` bên dưới thuộc CS1QA cũ;
không dùng chúng làm điểm cho dataset lý thuyết.

Phân tích nguyên nhân từ chối nhầm và kế hoạch đánh giá tiết kiệm:
[nghiên cứu RAG](RESEARCH-RAG-EVALUATION.md).
Đo riêng retrieval, không gọi generation: `bun scripts/retrievalAudit.ts`.

Luồng mặc định không cần M1/M2 hay database server. CS1QA cũ vẫn được giữ, nhưng
cần truyền cả `--dataset datasets/cs1qa-mini/dataset.json` và
`--corpus datasets/cs1qa-mini/corpus.json` khi chạy live/resume. Khi replay trace
CS1QA chỉ cần `--dataset` cũ vì replay không nạp corpus.

## Chuẩn bị, chạy và lưu

Từ `apps/rag-service`:

```bash
bun run rag:check --out evaluation-results/theory-check
bun run rag:eval --out evaluation-results/theory-live
```

Lệnh check không gọi API. Lệnh eval dùng Gemini thật; chỉ cần key trong `.env`.
Corpus và file câu hỏi được kiểm tra trước khi khởi tạo provider. Có thể đổi bằng
`--corpus path.json --dataset path.json`. Dataset riêng theo định dạng file mẫu;
gold quote phải đến từ đúng course/material của corpus, không lấy từ answer.

Đầu ra:

- `*.traces.json`: từng câu, raw top K chunks/scores, answer/citation và lỗi.
- `*.report.json`: metrics, quét ngưỡng calibration và kết quả test riêng.
- `*.review-template.json`: câu hỏi, đáp án chuẩn, evidence, answer và nhãn chấm.
- `*.dataset-check.json`: chỉ kiểm tra dữ liệu, không phải kết quả model.

Traces có dataset SHA-256, model/config và source versions; report/review-template
có run hash. Đây không
phải snapshot toàn bộ model hay database. Giữ corpus/index cố định khi so sánh.
Thư mục kết quả mặc định được Git bỏ qua vì chứa nội dung nguồn.
Các lượt thử cũ và ghi chú của chúng đã được gom vào
`evaluation-results/archive/early-runs-2026-11-22.tar.gz`. Muốn xem lại, giải nén
sang một thư mục riêng bằng `tar -xzf <archive> -C <directory>`.

## Chi phí

Corpus mặc định có 8 bài lý thuyết, tạo 8 chunks. Index và document/query embeddings được
cache, có thể tái sử dụng. Eval thực hiện một retrieval và tối đa một generation
mỗi case: tối đa 12 query embeddings + 12 generation calls khi chưa có cache.
Quét ngưỡng không gọi model thêm. Mỗi request chỉ thử một lần, không retry.
Giãn cách mặc định 6 giây giữa các case, đổi bằng `RAG_EVAL_INTERVAL_MS`
(0–60000). Ctrl+C trong eval giữ traces đã có và đánh dấu các câu sau skipped. Nếu một dependency thất bại, các câu sau được
đánh dấu skipped để tránh gọi lặp. Generation không cache: chạy live lần nữa
có thể tốn thêm 12 lượt generation.

## Retrieval và từ chối

| Metric                | Ý nghĩa                                                               |
| --------------------- | --------------------------------------------------------------------- |
| Evidence Recall@K     | Phần gold spans được lấy về trong top K, trung bình trên câu có nguồn |
| Chunk Precision@K     | Phần chunk trả về có ít nhất một gold span; không có chunk tính 0     |
| MRR                   | Nghịch đảo hạng của chunk đúng đầu tiên, trung bình trên câu có nguồn |
| False refusal rate    | Số câu có thể trả lời bị từ chối / số câu có thể trả lời              |
| False acceptance rate | Số câu thiếu nguồn bị trả lời / số câu thiếu nguồn                    |
| Balanced accuracy     | Trung bình tỷ lệ chấp nhận đúng và từ chối đúng                       |
| Citation validity     | ID/version/quote hợp lệ; không chứng minh đáp án đúng nghĩa           |

Gold matching dùng exact quote trong đúng course và material nếu được gắn ID.
Đây là span-based recall, không phải điểm context recall do LLM chấm. Thay nội
dung hoặc chunk boundary có thể cần sửa annotation. Mẫu số rỗng trả null.
Lỗi API không được tính thành refusal đúng. Luôn xem `errors`, `generated`,
`complete` cùng score; không công bố partial run như kết quả hoàn chỉnh.

Grid mặc định: 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85. Chỉ calibration được
chọn candidate bằng balanced accuracy của retrieval gate. Hòa điểm ưu tiên ít
false acceptance, rồi ngưỡng cao hơn. Không đề xuất khi calibration thiếu case
hoặc thiếu một lớp. Các nhóm lab/task CS1QA không đi qua cả hai split.

Gate chỉ dự đoán có thể trả lời nếu có chunk vượt ngưỡng. LLM vẫn có thể từ chối
hoặc bị kiểm tra citation loại bỏ, nên report tách gate khỏi final decision.
Ngưỡng 0.55 hiện là default chưa được tuyên bố hiệu chỉnh. Script không tự sửa
`.env`; chạy lại live với `RAG_MIN_SCORE` mới để đo final decision. Không dùng
test labels để chọn ngưỡng, và thay test set sau nhiều vòng tuning.

## Chấm độ đúng đáp án

Mỗi nhãn là 0 hoặc 1; chưa chấm để null:

- **Correctness**: đúng các ý cần thiết, không có lỗi kiến thức.
- **Faithfulness**: mọi factual claim được nguồn retrieve hỗ trợ.
- **Relevance**: trả lời trực tiếp câu hỏi, không lạc đề.

Score chỉ lấy những answer đã chấm và có reviewed/total counts. Citation đúng
không tự nhận điểm ở ba mục này. Nên nhờ giảng viên/người chấm độc lập rà lại.
Bộ runner không cài RAGAS hay tự tạo điểm RAGAS. Cách tách các tiêu chí tham khảo
[RAGAS context recall](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/context_recall/)
và [faithfulness](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/faithfulness/).

Lưu bản đã chấm sang tên khác, rồi rescore mà không gọi API:

```bash
bun run eval --replay evaluation-results/theory-live.traces.json \
  --reviews evaluation-results/theory-reviewed.json \
  --out evaluation-results/theory-rescored
```

Dùng `--thresholds 0.35,0.45,0.55,0.65` để đổi grid trong replay. Dataset hash/run
hash ngăn nhầm nhãn của run khác. Nếu trace thuộc dataset khác, truyền đúng
`--dataset`. Mẫu Python cũ ở `datasets/python-baseline.json` vẫn có thể dùng với
corpus tương ứng; đây không phải dataset mặc định của standalone nữa.

## Chẩn đoán và chạy tiếp khi provider lỗi

Trace mới có `retrievalCompleted`, `generationCompleted`, `diagnostic` và
`errorCode`. `diagnostic.outcome` phân biệt `answered`, `no_hits`,
`model_refusal`, `invalid_evidence` và `invalid_output`. Candidate lưu đáp án và
evidence đã parse từ model, không chứa API key/headers. Candidate chỉ là dữ liệu
để điều tra/replay, chưa phải đáp án đã được server chấp nhận.

Report có `completion` cho từng bước, `decisionReasons` cho các kết quả cuối
và `answerCitationValidity` chỉ trên câu answered. `citationValidity` được giữ
để đọc report cũ: nó kiểm tra protocol citation, kể cả refusal rỗng. Cả hai
chỉ số đều chưa kiểm tra claim có được quote hỗ trợ về ngữ nghĩa hay không.
`generated` cũ đếm kết quả cuối gồm answered/refused; số model outputs quan sát
được nằm ở `completion.modelOutputs`. Với trace cũ chưa có marker, xem thêm
`modelOutputTracking`, không suy luận số request từ giá trị 0.

Nếu generation lỗi sau retrieval, retrieval đã xong vẫn được tính riêng; lỗi
không trở thành từ chối đúng. Những câu skipped chưa retrieval không được tính.

```bash
bun run rag:eval --out evaluation-results/run-1
bun run rag:eval --resume evaluation-results/run-1.traces.json \
  --out evaluation-results/run-2
```

Resume giữ các case đã có kết quả cuối (kể cả refusal), chỉ thử case error/skipped.
Cần cùng dataset, corpus fingerprint, model, ngưỡng và phiên bản pipeline.
Kiểm tra tương thích trước cold indexing; dùng prefix output mới để giữ trace
trước. Trace mới có `continuedFrom` với hash bản trước và danh sách case giữ lại.
Đây là kết quả ghép qua các lượt, không phải một lượt live liên tục; độ ngẫu nhiên
của model vẫn có thể ảnh hưởng so sánh. Không dùng resume để chọn lại những đáp
án mình không thích. Muốn đo phiên bản khác phải tạo lượt mới.

## Lượt kiểm tra CS1QA sau sửa nhiều quote — 2026-11-22

Artifacts mới nhất của bản sửa:

- [Trace có candidate và lý do](evaluation-results/multi-quote-v1-resumed.traces.json).
- [Report](evaluation-results/multi-quote-v1-resumed.report.json).
- [Review template, các điểm human còn null](evaluation-results/multi-quote-v1-resumed.review-template.json).

Đã hoàn thành 4/20 case; cả bốn thuộc calibration và đều có nguồn theo nhãn.
Hai answered, hai model_refusal. Case thứ năm đã retrieval xong nhưng generation
báo MODEL_UNAVAILABLE; 15 case còn lại skipped. Resume giữ nguyên bốn đáp án,
chỉ thử phần chưa xong và vẫn gặp lỗi dịch vụ tại case thứ năm. Không gọi thêm.
Report giữ kết quả retrieval của case thứ năm nhưng không tính nó vào final
decision. Chưa có kết quả câu âm hoặc test trong lượt mới; không kết luận chất
lượng tổng thể và không so tỷ lệ 2/4 với baseline khác mẫu.

Rà soát sơ bộ bởi Codex, không phải nhãn human review chính thức:

| Case       | Kết quả / nhận xét                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| dev-000018 | Model từ chối; gold snippet không có trong top-5. Vẫn là ca retrieval cần cải thiện.                                                                                                             |
| dev-000073 | Giải thích đủ ý ba lần rẽ trái tương đương rẽ phải; quote đúng hàm được yêu cầu.                                                                                                                 |
| dev-000204 | Giải thích đúng vòng lặp nhặt beeper khi còn beeper; quote hỗ trợ trực tiếp.                                                                                                                     |
| dev-000455 | Model tự trả out_of_scope dù gold đứng top-1. Đây là bằng chứng mới về model_refusal cho lượt này, không suy ngược cho lượt cũ. Cần rà độ đủ ngữ cảnh/API semantics trước khi điều chỉnh prompt. |

Test offline đã xác nhận hai quote cùng chunk được chấp nhận, quote bịa hoặc
chunk lạ bị loại, quotes được lưu trong SQLite và đọc lại sau khi bỏ nguồn.
Chưa quan sát được một đáp án live có nhiều quote/chunk trong bốn case trên;
không tuyên bố việc sửa này đã cải thiện điểm benchmark thực tế.

Có thể tiếp tục khi provider ổn định bằng:

```bash
bun run rag:eval \
  --corpus datasets/cs1qa-mini/corpus.json \
  --dataset datasets/cs1qa-mini/dataset.json \
  --resume evaluation-results/multi-quote-v1-resumed.traces.json \
  --out evaluation-results/multi-quote-v1-next
```

Đầu ra là bản ghép cùng cấu hình/corpus, không phải một lượt live liên tục.
Nếu sửa prompt/model/corpus hoặc pipeline, cần tạo lượt mới và cập nhật phiên
bản pipeline; không tái sử dụng đáp án cũ để đo thay đổi đó.

## Python Theory Mini — kết quả live ngày 2026-11-22

Model generation `gemini-3.5-flash-lite`, embedding `gemini-embedding-2`,
topK=5 và ngưỡng 0.55. Kết quả cuối ghép có đủ 12/12 case: 8/8 câu dương
answered, 4/4 câu âm model_refusal; gold Recall@5=100%, MRR=1,
gold Precision@5=20%, citation ID/quote hợp lệ 8/8 answered. Mỗi split
calibration/test đều hoàn thành 6/6; các điểm humanAnswerQuality vẫn null.

Rà sơ bộ bởi Codex: chưa thấy phát biểu sai rõ ràng ở 8 đáp án, nhưng câu hàm
và module còn thiếu ý giải thích; câu scope có lỗi chữ “tån” thay “tên”.
Không suy điểm quyết định 12/12 thành độ đúng ngữ nghĩa hoàn hảo.

Có 2 generation attempt lỗi MODEL_UNAVAILABLE trước khi khôi phục được câu hàm.
Tổng 14 generation attempts; không sinh lại đáp án đã xong, không gọi paid judge.
Kết quả cuối có lineage/batch trong trace, không phải một lượt liên tục ổn định.
Không áp dụng candidate threshold 0.85 vì nó loại nhầm 2 câu dương ở test.

- [Báo cáo và rà từng đáp án](evaluation-results/python-theory-live-v1-final.review.md).
- [Trace đầy đủ](evaluation-results/python-theory-live-v1-final.traces.json).
- [Report metrics](evaluation-results/python-theory-live-v1-final.report.json).
- [Nhận xét assistant, tách khỏi human labels](evaluation-results/python-theory-live-v1-final.assistant-review.json).

Đây là bộ nhỏ tự soạn, câu hỏi gần cách diễn đạt nguồn. Chưa dùng để kết luận
về câu hỏi học viên thật, multi-turn hay so sánh trực tiếp với điểm CS1QA.
