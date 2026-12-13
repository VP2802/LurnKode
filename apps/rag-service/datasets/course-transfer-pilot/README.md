# Pilot xếp hạng học liệu giữa các khóa

Bộ dữ liệu tạm gồm 6 khóa tiếng Việt và 1 khóa tiếng Anh do trợ lý soạn cho thử nghiệm local. Mỗi khóa có bốn đoạn học liệu và tám câu hỏi có đáp án. Nhãn của mỗi câu là ID đoạn có bằng chứng. Câu hỏi không chứa ID bài. Đây là dữ liệu giả lập do cùng một tác giả soạn; cần kiểm chứng thêm bằng câu hỏi sinh viên thật.

| Khóa | Vai trò |
|---|---|
| SQL, Git, Cấu trúc dữ liệu, Kiểm thử phần mềm | Train trên 32 câu tiếng Việt, mỗi câu so một đoạn đúng với ba đoạn khác trong khóa |
| HTTP | Validation trên 8 câu |
| Hệ điều hành | Test trên 8 câu tiếng Việt |
| Digital Images | Test trên 8 câu tiếng Anh với học liệu tiếng Anh |

Từ thư mục này chạy:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest test_training
PYTHONDONTWRITEBYTECODE=1 python3 train.py
```

Script học ba trọng số từ 96 cặp theo mục tiêu logistic pairwise. Nó so thứ hạng với cosine TF-IDF trên cùng bốn đoạn mỗi khóa. Thống kê TF-IDF tính trên nội dung khóa được truy xuất như khi index một khóa mới; nhãn validation/test chỉ dùng để chấm. Test kiểm tra thay câu hỏi giữ riêng không đổi trọng số và phát hiện đoạn trùng sau chuẩn hóa.

File result.json lưu trọng số, số cặp, thứ hạng theo thứ tự câu trong courses.json, top-1 và MRR. Benchmark này đo chọn nguồn cho câu có đáp án; chất lượng sinh, từ chối và trả lời tổng quan nhiều nguồn cần phép đo riêng. Chưa đưa model vào M4 hoặc nạp corpus này vào M2.

Sau khi bổ sung ba khóa, baseline TF-IDF, trọng số trước khi mở rộng và trọng số mới đều chọn đúng nguồn đầu tiên cho 7/8 câu Hệ điều hành và 8/8 câu Digital Images. Mỗi câu chọn trong bốn đoạn cùng khóa. Thử nghiệm Digital Images dùng cùng ngôn ngữ cho câu hỏi và tài liệu.

### Tái lập phép đo trên hai khóa CS1QA và Python Theory

Từ `apps/rag-service`, dùng Python 3 để chạy lại benchmark trên năm ứng viên đã truy xuất cho mỗi câu hỏi. Hai tệp `reranker-candidates.json` trong thư mục của từng khóa lưu điểm cosine và vị trí đoạn trích trong corpus cùng phiên bản. Script kiểm tra SHA-256 của corpus trước khi khôi phục văn bản.

```sh
python3 scripts/integration/train_transfer_reranker.py /tmp/m4-cross-course-reranker.json
python3 -m unittest discover -s scripts/integration -p 'test_*.py'
```

Để dùng kết quả truy xuất từ lượt chạy khác, truyền đường dẫn tới tệp `.traces.json` của từng khóa qua `--cs1qa-trace` và `--python-theory-trace`. Báo cáo lưu hash của các trace dùng trong từng lượt. [Kết quả đối chiếu đã lưu](../../../../docs/reports/m4-cross-course-reranker.json)
