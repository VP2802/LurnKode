# Nghiên cứu cấu trúc thư mục RAG

Ngày: 2026-11-22. Phần phân tích dưới đây ghi trạng thái trước khi di chuyển.
Đã chuyển CLI, HTTP, local index, corpus chung, auth/schema riêng LMS và tách
bootstrap server theo đề xuất. Các link file đã cập nhật sang vị trí mới.
Xem [README](README.md) để đọc cây thư mục hiện tại. Các nhận xét về tên port,
validation và phân nhóm tests vẫn là đề xuất cho lần sau. Đánh giá dưới đây kết hợp quan sát code với nhận định
thiết kế, không phải điểm benchmark hay quy định bắt buộc của framework.

**Kết luận:** nền tảng phân lớp khá rõ và dùng tiếp được. Phần làm người mới
khó đọc nhất là `standalone/` gom nhiều loại trách nhiệm, một số tên dùng chung
vẫn mang ngữ cảnh LMS, và luồng khởi động HTTP phải đi qua CLI. Nên chỉnh vị trí
và tên một số nhóm; chưa cần viết lại theo DDD hoặc tạo thêm nhiều tầng.

## Những phần đã tốt

- [domain](src/domain/) chứa kiểu dữ liệu và lỗi nghiệp vụ; các
  [services](src/services/) hỏi đáp/chat/retrieval làm việc qua
  [ports](src/services/ports/), không import implementation Gemini, SQLite,
  PostgreSQL hay HTTP framework. Đây là phần nên giữ.
- [runtime.ts](src/standalone/runtime.ts) ghép provider, cache, index và SQLite
  ở một chỗ. CLI và HTTP sử dụng cùng nghiệp vụ, thay provider bằng fixtures
  trong test được. Cách này phù hợp mục tiêu ports/adapters: chạy ứng dụng qua
  các đầu vào khác nhau và kiểm tra độc lập với thiết bị/storage bên ngoài.
  [Nguồn gốc mẫu kiến trúc: Cockburn](https://alistair.cockburn.us/hexagonal-architecture).
- [integrations/lms](src/integrations/lms/) và
  [scripts/integration](scripts/integration/) đã giữ phần nối LMS riêng.
  Kiểm tra AST import tĩnh của lượt audit cho thấy closure từ `src/index.ts` gồm
  41 file và không đi qua `integrations/lms`; chưa phát hiện chu trình runtime
  import tĩnh trong 76 file TypeScript nguồn. Phép đo này không bao gồm dynamic
  import, re-export hoặc chu trình chỉ có type. Không nên xóa adapter chỉ
  vì standalone chưa dùng; chúng còn là implementation để tích hợp sau.
- [evaluation](src/evaluation/) có nhóm riêng, tách dataset/traces/report khỏi
  dữ liệu runtime. [README](README.md) đã có lệnh bắt đầu và sơ đồ các nhóm.

## Các chỗ còn gây khó đọc

| Ưu tiên | Bằng chứng hiện tại                                                                                                                                                                                                                            | Hệ quả / đề xuất                                                                                                                                                                                                                                                                                                                                                                        |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1      | [standalone](src/standalone/) có CLI/options/server/routes, runtime wiring, corpus/indexing và file/vector storage trong cùng thư mục.                                                                                                         | Tên mode không giúp biết file thuộc HTTP, storage hay nghiệp vụ. Tách CLI sang `cli/`, routes sang `http/`, file/vector index sang `infra/index/`; giữ `standalone/` cho việc ghép cấu hình local.                                                                                                                                                                                      |
| P1      | [index.ts](src/index.ts) gọi `runStandaloneCli(["--serve", ...])`; CLI điều phối nhiều mode, khởi tạo runtime và khởi động server; riêng `--serve` không tải bộ câu hỏi đánh giá.                                                              | Người tìm entrypoint HTTP phải đọc điều phối CLI. Có thể dùng một bootstrap server chung; `index.ts` và nhánh `--serve` đều gọi nó. Giữ hành vi flags/cấu hình và lệnh `bun start`.                                                                                                                                                                                                     |
| P1      | [authentication.ts](src/integrations/lms/http/authentication.ts) chỉ được app/chatRoutes LMS import. [schemas.ts](src/http/schemas.ts) có cả schema dùng chung và schema chỉ dành cho LMS.                                                     | Đưa bearer helper và schema riêng LMS vào `integrations/lms/http/`; giữ pagination/question/feedback dùng chung. **Không chuyển hoặc xóa toàn bộ schemas.ts**: standalone chat routes đang dùng nó. [errors.ts](src/http/errors.ts) cũng được cả hai mode dùng.                                                                                                                         |
| P2      | [lmsClient.ts](src/services/ports/lmsClient.ts) chứa `CourseAccessClient` được cả standalone và LMS dùng; [serviceContracts.ts](src/services/ports/serviceContracts.ts) gom chat/retrieval/ingestion.                                          | Tên port làm người đọc tưởng core cần backend LMS. Đổi tên theo khả năng, ví dụ `courseAccess.ts`; tách contracts theo nghiệp vụ khi chúng cần sửa độc lập, không chỉ vì file có nhiều interface. Đây chủ yếu là coupling về khái niệm/types, không chứng minh standalone đang gọi LMS.                                                                                                 |
| P2      | [validation.ts](src/services/validation.ts) chứa validation cho ID/text, vector, retrieval options và chunk snapshots.                                                                                                                         | Tên quá rộng; khi cần sửa vector phải dò nhiều hàm không liên quan. Chuyển validation chuyên biệt gần module sử dụng; giữ phần ID/text thực sự dùng chung. Không cần biến mỗi hàm thành một file.                                                                                                                                                                                       |
| P2      | [evaluation/corpus.ts](src/evaluation/corpus.ts) import parser/type corpus từ `standalone/`; [cliOptions.ts](src/cli/options.ts) import hằng số thresholds từ [artifacts.ts](src/evaluation/artifacts.ts), nơi cũng import report/file writer. | Khái niệm dữ liệu chung đang nằm trong thư mục mode; parser CLI kéo theo module ghi artifacts chỉ để lấy một hằng số. Đặt corpus parser/validation ở `services/corpus.ts` hoặc module dữ liệu chung; chỉ tách type thuần vào domain nếu cần. Parser hiện dùng `services/validation.ts`, không chuyển nguyên file vào domain để tạo phụ thuộc ngược. Đặt thresholds ở module config nhỏ. |
| P3      | [tests](tests/) đặt test core, HTTP, SQLite, PostgreSQL và integration cùng một cấp.                                                                                                                                                           | Với quy mô hiện tại vẫn tìm bằng tên được, nhưng người mới khó phân biệt test offline với test cần DB. Chia `unit/`, `standalone/`, `integration/` theo dependency thật; giữ quy tắc skip PostgreSQL hiện có.                                                                                                                                                                           |

Các thứ trên là vấn đề tìm kiếm và locality, không tự đồng nghĩa code đang có
bug. Đặc biệt, [indexing.ts](src/standalone/indexing.ts) import thuật toán
`chunkMarkdown` từ `infra/chunkers/documentChunker.ts`, nhưng **không có bằng
chứng core services phụ thuộc trực tiếp concrete infra**. Nếu chuyển thuật toán
chunk thuần ra module chung thì adapter có thể gọi lại; không cần thêm interface
mới khi chưa có nhu cầu thay implementation.

## Cấu trúc tối thiểu đáng hướng tới

Đây là bản phác thảo, không phải đề nghị đổi mọi file ngay hoặc giữ tên y hệt:

```text
src/
  index.ts                    khởi động HTTP
  config.ts
  domain/                     dữ liệu/lỗi nghiệp vụ
  services/                   chat, retrieval, answer, ingestion
    ports/                    contracts theo khả năng
  http/                       app, routes, schemas/errors dùng chung
  cli/                        điều phối lệnh, options
  standalone/                 ghép provider/index/storage cho mode local
  infra/
    index/                    localVectorIndex, fileIndex
    embeddings/
    llm/
    conversations/
    files/
    chunkers/
    parsers/
    http/
  evaluation/                 scoring, runner, artifacts, config
  integrations/lms/           auth/routes/client/PostgreSQL cho LMS
scripts/                      wrapper CLI và công cụ integration
tests/                       unit, standalone, integration
datasets/                    corpus và câu hỏi có nhãn
docs/                        tài liệu dài khi số tài liệu tiếp tục tăng
```

Giữ thư mục `infra/http/` cho transport đến provider, còn `http/` là HTTP server
nhận request; README cần nói rõ hai hướng. Không cần ép dùng `adapters/` thay
`infra/` hoặc `application/` thay `services/` nếu tên hiện tại nhóm đã hiểu.

Elysia cho phép tự chọn cấu trúc và gợi ý feature-based khi chưa có phương án;
đó không phải yêu cầu phải đổi toàn repo sang `modules/chat/...`. Ở đây giữ nền
phân lớp đang hoạt động và sửa các nhóm bị trộn là lựa chọn ít xáo trộn hơn.
[Nguồn: Elysia best practice](https://elysiajs.com/essential/best-practice).
TypeScript dùng import/export để tạo module theo file; tên thư mục chỉ là quy
ước tổ chức, không tự bảo vệ hướng phụ thuộc.
[Nguồn: TypeScript Modules](https://www.typescriptlang.org/docs/handbook/2/modules.html).

## Thứ tự nên làm và kiểm tra

1. Ghi đường đọc hiện tại trong README: `index → standalone/cli (--serve) →
runtime → server → app/chatRoutes → chat → answer → retrieval/provider`,
   còn chat lưu kết quả qua repository. Sau refactor mới đổi đường đọc sang
   bootstrap HTTP riêng. Chỉ rõ file nào dùng chung, file nào dành riêng cho LMS.
2. Chuyển ba nhóm rõ nhất: CLI, HTTP, local index; sửa import và tài liệu cùng
   lượt. Không đổi schema/endpoint, đường dẫn dữ liệu hoặc hành vi trả lời.
3. Dọn tên port và hằng số/validation có coupling không cần thiết. Tránh đồng
   thời sửa thuật toán retrieval hoặc prompt để còn biết nguyên nhân nếu lỗi.
4. Sau mỗi lượt, chạy `bun test`, `bun run typecheck`, `bun run rag:check` và
   replay một trace có sẵn. Các kiểm tra này không cần gọi Gemini. Nếu chuyển
   tests vào subfolder, sửa relative imports và xác nhận runner còn tìm đủ test;
   Bun hỗ trợ các file test qua quy tắc khám phá của nó, không bắt buộc một cây
   thư mục duy nhất. [Nguồn: Bun tìm tests](https://bun.com/docs/test/discovery).

Lượt nghiên cứu này chưa chứng minh tốc độ onboarding bằng người dùng thật.
Tiêu chí dễ kiểm tra sau refactor: một người đọc README tìm được HTTP route,
provider, storage và luồng trả lời mà không phải dò qua thư mục của mode khác;
core services vẫn độc lập với concrete adapters và bộ kiểm tra giữ nguyên hành vi.
