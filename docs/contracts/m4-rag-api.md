# M4 AI Tutor HTTP API cho M5

Máy local dùng `http://127.0.0.1:4004`. Service trên Docker network dùng `http://rag-service:4004`. M5 có thể gọi từ server qua network này và chuyển tiếp Bearer token của học viên. Trình duyệt nên gọi qua proxy cùng origin của M5. Gửi JSON với `Content-Type: application/json`.

| Method và path | Xác thực và input | Kết quả trong data |
|---|---|---|
| GET /health | Công khai | HTTP 200, `{"success":true}` |
| POST /conversations | Bearer M1, `{"courseId":"<uuid>","title":"Ôn Python"}`; title tùy chọn | 201, hội thoại gồm id, courseId, learnerId, title, archived và timestamps |
| GET /conversations | Bearer M1, query limit, offset tùy chọn | Danh sách hội thoại của learner trong các khóa còn quyền |
| POST /conversations/:id/messages | Bearer M1, `{"question":"Hàm này trả về gì?"}` | `{message,citations}`. Đọc message.content và message.status |
| GET /conversations/:id/messages | Bearer M1, query limit, offset tùy chọn | Tin nhắn theo thứ tự, gồm role, content, status, citations, rating |
| POST /messages/:id/feedback | Bearer M1, `{"rating":"helpful"}` hoặc `unhelpful` | Rating sau cập nhật cho tin nhắn assistant |
| DELETE /conversations/:id | Bearer M1 | `{"archived":true}` |
| POST /internal/rag/reindex | Header x-internal-service-key, `{"materialId":"<uuid>"}` | status indexed / unchanged / skipped và số chunks |

Các route nghiệp vụ trả `{"success":true,"data":...}`. Khi `status=answered`, UI có thể mở bài theo courseId/chapterId/lessonId trong citation, hiển thị materialTitle và snippet. Citation còn có materialId, chunkId, versionKey và có thể có quotes. Khi `status=out_of_scope`, hiển thị message.content và citations rỗng. Cả hai kết quả được lưu vào lịch sử.

Lỗi trả `{"success":false,"error":{"code":"...","message":"..."}}`. HTTP 401 cho token thiếu, sai hoặc hết hạn; 403 cho role, enrollment hoặc tài nguyên chat không truy cập được; 422 cho body sai schema; 409 khi nguồn đổi đồng thời; 429 khi model giới hạn tốc độ. Lỗi phụ thuộc có thể trả 502/503/504. Sử dụng tài khoản Learner thực và mỗi request dùng token riêng. Internal key chỉ đặt ở server M2/M4.
