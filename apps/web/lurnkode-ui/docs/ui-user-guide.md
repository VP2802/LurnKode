# LurnKode Web UI — User Guide

Hướng dẫn sử dụng giao diện **LurnKode** dành cho 3 vai trò: **Learner (Học viên)**, **Instructor (Giảng viên)** và **Admin (Quản trị viên)**.

## Tổng quan Luồng Điều hướng theo Vai trò

```mermaid
flowchart LR
  Login["Sign In / Register (/auth/login)"] -->|"Role: Learner"| Catalog["Course Catalog (/course/catalog)"]
  Login -->|"Role: Instructor"| Studio["Instructor Studio (/studio/courses)"]
  Login -->|"Role: Admin"| Admin["Admin Portal (/admin)"]
  Catalog --> Detail["Course Detail (/course/:id)"]
  Detail -->|"Enroll"| Learn["Learning Workspace (/learn/:courseId/:lessonId)"]
  Studio --> QuizMgr["Quiz & Submissions (/studio/courses/:id/quizzes)"]
```

---

## 1. Learner (Học viên)

### 1.1. Đăng nhập & Khám phá Catalog (`/course/catalog`)
1. Truy cập `/auth/register` để tạo tài khoản Learner hoặc `/auth/login` để đăng nhập.
2. Tại `/course/catalog`:
   - Tìm kiếm khóa học theo từ khóa (`Search`).
   - Lọc theo **Category**, **Instructor**, hoặc trạng thái đăng ký (`All`, `Enrolled`, `Not Enrolled`).
   - Chuyển trang qua thanh phân trang ở cuối danh sách (hỗ trợ > 20 khóa học theo `meta` từ backend).

### 1.2. Xem Chi tiết Khóa học & Đăng ký (`/course/[courseId]`)
1. Xem mô tả, danh sách chương/bài học, và mục **Prerequisites** (các khóa học tiên quyết).
2. Nhấn **Enroll** để đăng ký. Nếu chưa hoàn thành khóa tiên quyết, hệ thống hiển thị cảnh báo kèm liên kết tới khóa tiên quyết.
3. Nhấn **Report** nếu cần báo cáo nội dung vi phạm tới đội ngũ quản trị.

### 1.3. Học bài, Làm MCQ, Chấm Code & Hỏi AI Tutor (`/learn/[courseId]/[lessonId]`)
- **Nội dung bài học:** Đọc tài liệu Markdown/Video/Slide và tham gia thảo luận. Hệ thống mở khóa tuần tự từng bài sau khi hoàn thành bài trước.
- **MCQ Quiz (`LessonQuizCard`):** Nhấn **Start Quiz**, chọn đáp án, nhấn **Submit Quiz** để xem điểm và giải thích từng câu.
- **Coding Assignment (`LessonSubmissionCard`):**
  1. Chọn ngôn ngữ (`Python 3`, `C++`, v.v.) và kiểm tra giới hạn `timeLimitMs` / `memoryLimitMb`.
  2. Nhấn **Run Sample** để chạy thử test công khai hoặc **Submit Code** để gửi vào hàng đợi Redis & Docker Sandbox.
  3. Theo dõi trạng thái (`Queued in Redis...` → `Running in Docker Sandbox...`) cho tới khi nhận verdict (`AC`, `WA`, `TLE`, `CE`, `RTE`, `MLE`).
- **AI Course Tutor (`LessonAiTutorCard`):**
  - Đặt câu hỏi về nội dung bài học; AI trả lời kèm danh sách **Sources (Citations)** có liên kết nhảy tới bài học nguồn.
  - Câu hỏi ngoài phạm vi khóa học sẽ hiển thị cảnh báo **Outside course scope** (không bịa trích dẫn).
  - Đánh giá chất lượng câu trả lời bằng nút 👍 (`helpful`) hoặc 👎 (`unhelpful`).

---

## 2. Instructor (Giảng viên)

### 2.1. Quản lý Khóa học (`/studio/courses`)
1. Nhấn **Create Course**, nhập tiêu đề, mô tả, và chọn **Category** (hoặc **Uncategorized**).
2. Mở trình dựng nội dung để thêm/sửa/xóa **Chapters**, **Lessons**, và **Materials** (`markdown`, `video`, `slide`, bật `isRagSource` cho tài liệu Markdown để AI Tutor sử dụng).
3. Chuyển trạng thái khóa học sang **Published** để hiển thị trên `/course/catalog`.

### 2.2. Quản lý Quiz & Chấm bài (`/studio/courses/[courseId]/quizzes`)
1. Tạo/sửa/xóa câu hỏi trắc nghiệm (**MCQ**: nội dung, các lựa chọn, đáp án đúng, giải thích).
2. Tạo/sửa/xóa **Coding Assignment** (ngôn ngữ hỗ trợ, starter code, test cases input/expected output, giới hạn thời gian/bộ nhớ).
3. Mở danh sách **Submissions** để xem bài nộp của học viên theo trang, chi tiết kết quả test case từ Sandbox, và phản hồi/chấm điểm.

---

## 3. Admin (Quản trị viên)

### 3.1. Tổng quan & Thống kê Học tập (`/admin`)
- Xem các chỉ số toàn hệ thống (số khóa học, lượt đăng ký, tiến độ hoàn thành) từ M2 Admin Learning Stats.

### 3.2. Quản lý Danh mục (`/admin/categories`)
- Tạo mới, đổi tên (`PATCH`), và xóa (`DELETE`) danh mục khóa học. Khi xóa danh mục, các khóa học liên quan vẫn được giữ nguyên với `categoryId = null`.

### 3.3. Xử lý Báo cáo Vi phạm (`/admin/reports`)
- Lọc danh sách moderation reports theo trạng thái, xem chi tiết nội dung bị báo cáo, và cập nhật trạng thái xử lý.
