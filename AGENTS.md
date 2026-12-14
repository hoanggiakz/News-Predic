# AGENTS.md

Quy tắc chung cho mọi AI coding agent làm việc trong repo này (Codex, Claude Code, Antigravity…).
File này là **nguồn chuẩn duy nhất**. Các file riêng của từng công cụ như `CLAUDE.md` chỉ trỏ về đây, không chứa quy tắc riêng.

## 1. Dự án

**Hot Topic Radar**: phát hiện chủ đề đang hot theo ngách từ YouTube, Threads và RSS, dùng AI tóm tắt và gợi ý góc nội dung, gửi về Telegram cho content creator.

Trước khi làm bất kỳ task nào, đọc theo thứ tự:
1. `docs/product/glossary.md`: tên gọi chuẩn
2. `docs/product/business-rules.md`: quy tắc nghiệp vụ (BR-xxx)
3. `docs/product/prd-mvp.md`: phạm vi MVP và những gì ngoài phạm vi
4. Spec của task hiện tại trong `specs/NNN-*/`

## 2. Quy tắc bắt buộc

1. **Chỉ làm đúng phạm vi task.** Không thêm tính năng, không refactor ngoài phạm vi, không "tiện tay sửa luôn". Thấy vấn đề khác thì ghi vào mục *Ghi chú bàn giao* (mục 7).
2. **Tuân thủ business rules.** Code hiện thực một quy tắc ghi mã trong comment (`// BR-204`). Mỗi BR liên quan phải có test, tên test chứa mã BR.
3. **Dùng đúng thuật ngữ** trong glossary. Cần khái niệm mới thì bổ sung glossary trong cùng commit.
4. **Chỉ dùng nguồn dữ liệu chính thức** (BR-101). Không cào HTML, không dùng cookie hay phiên đăng nhập, không dùng scraper bên thứ ba.
5. **Không thêm dependency mới** khi chưa được người dùng đồng ý. Đề xuất kèm lý do và phương án thay thế.
6. **Không hard-code giá trị cấu hình** (ngưỡng, khung giờ, trọng số, giới hạn). Đọc từ config, giá trị mặc định lấy theo business-rules.
7. **Không đụng vào bí mật** (BR-503). Không đọc, in, log hay commit giá trị trong `.env`. Biến mới thì thêm tên vào `.env.example`. **Thông tin quản trị** (Supabase access token, mật khẩu DB) không bao giờ được code ứng dụng đọc. Chỉ script công cụ và workflow migration dùng (spec 000 R8b, R9b).
8. **Có xung đột hoặc mơ hồ thì dừng và hỏi.** Ví dụ spec mâu thuẫn với BR, hoặc không rõ hành vi mong muốn. Không tự đoán rồi làm.
9. **Đổi quy tắc nghiệp vụ hay kiến trúc** phải cập nhật tài liệu (`business-rules.md` hoặc ADR) **trước**, rồi mới sửa code.

## 3. Ngôn ngữ

| Phạm vi | Ngôn ngữ |
|---|---|
| Code, tên biến, tên file, commit message, tên nhánh | Tiếng Anh |
| Comment trong code | Tiếng Anh, ngắn gọn, giải thích *vì sao* chứ không phải *làm gì* |
| Tài liệu trong `docs/` và `specs/` | Tiếng Việt |
| Văn bản hiển thị cho người dùng (UI, tin nhắn Telegram) | Tiếng Việt, đặt tập trung trong file messages, không viết rải trong component |
| Prompt AI | Tiếng Anh hoặc tiếng Việt, nhưng đầu ra cho creator luôn là tiếng Việt (BR-305) |

## 4. Stack và kiến trúc

| Phần | Công nghệ |
|---|---|
| Ngôn ngữ | TypeScript, `strict: true` |
| Package manager | pnpm workspaces |
| Web dashboard | Next.js (App Router) + Tailwind CSS + shadcn/ui |
| Database, đăng nhập | Supabase (Postgres) |
| Validate dữ liệu | Zod |
| Telegram | grammY |
| Test | Vitest (unit/integration), Playwright (E2E) |
| Pipeline thu thập | Worker TypeScript (`apps/worker`) chạy bằng GitHub Actions theo lịch (ADR-002, đã chấp nhận) |

Cấu trúc thư mục:
```
apps/web/            Next.js dashboard + webhook Telegram. Chỉ UI và route, không chứa logic nghiệp vụ.
apps/worker/         CLI chạy job theo lịch: quét, gửi bản tổng hợp, dọn dữ liệu (ADR-002).
packages/core/       Logic nghiệp vụ thuần: điểm hot, chống trùng, gom chủ đề, khung giờ.
                     Không gọi mạng, không truy cập DB, chỉ nhận dữ liệu và trả kết quả.
packages/sources/    Kết nối YouTube, Threads, RSS. Mỗi nguồn trả về Item[] đã validate.
packages/ai/         Gọi LLM, load prompt, validate đầu ra.
packages/bot/        Telegram: định dạng và gửi tin, nhận phản hồi.
packages/db/         Schema, migration, truy vấn.
packages/config/     Đọc và validate cấu hình (Zod).
packages/format/     Định dạng số, ngày giờ, thời gian tương đối cho web và bot. Hàm thuần.
packages/tsconfig/   tsconfig dùng chung (base.json, nextjs.json).
packages/eslint-config/  Cấu hình ESLint dùng chung, gồm rule chặn import sai chiều cho core.
prompts/             Prompt có phiên bản: enrich-v1.md, …
config/seed/         Dữ liệu cấu hình khởi tạo (niches.yaml).
docs/                Tài liệu sản phẩm, kiến trúc, ADR, design.
specs/               Spec theo từng tính năng.
```

Nguyên tắc phụ thuộc: `apps/*` → `packages/*`. `packages/core` và `packages/format` không phụ thuộc package nào khác trong repo. Không import ngược chiều. Code cần dùng chung giữa `apps/web` và một package thì đặt trong `packages/*`, không bao giờ đặt trong `apps/*`.

## 5. Quy tắc code

- Không dùng `any`. Kiểu chưa rõ thì dùng `unknown` rồi thu hẹp bằng Zod.
- **Mọi dữ liệu từ bên ngoài phải validate bằng Zod** trước khi dùng: phản hồi API, RSS, đầu ra LLM, form, biến môi trường.
- Hàm trong `packages/core` là hàm thuần, nhận thời gian hiện tại qua tham số (`now: Date`) thay vì gọi `new Date()` bên trong, để test được.
- Thời gian lưu theo UTC. Chỉ chuyển `Asia/Ho_Chi_Minh` khi hiển thị hoặc so khung giờ (BR-504).
- Xử lý lỗi rõ ràng: không nuốt lỗi im lặng. Lỗi có thể phục hồi thì log và tiếp tục (BR-105).
- Log có cấu trúc (JSON), không log bí mật hay nội dung prompt đầy đủ ở môi trường production.
- Hàm dài quá 50 dòng hoặc file dài quá 300 dòng là dấu hiệu nên tách.
- Không để code chết, code comment-out hay `console.log` gỡ lỗi khi commit.

## 6. Quy tắc UI

- Chỉ dùng component trong `apps/web/components/ui` (shadcn/ui) và các component dự án đã định nghĩa trong `docs/design/`.
- Chỉ dùng design token (màu, cỡ chữ, khoảng cách, bo góc) đã khai báo trong cấu hình Tailwind. Không viết giá trị tùy ý như `text-[13px]` hay `#ff0000`.
- Mỗi màn hình phải có đủ 4 trạng thái: đang tải, rỗng, lỗi, có dữ liệu.
- Thiết kế mobile trước. Kiểm tra ở độ rộng 375px.
- Đảm bảo truy cập được: có label cho input, đủ độ tương phản, điều khiển được bằng bàn phím.
- Chưa có tài liệu design cho phần đang làm thì hỏi trước khi tự thiết kế.

## 7. Quy trình làm việc

Mỗi tính năng đi theo vòng: **spec → plan → tasks → implement → review**.

1. **Spec** (`specs/NNN-ten/spec.md`): người dùng viết hoặc duyệt. Agent không tự sửa spec đã duyệt.
2. **Plan** (`plan.md`): agent đề xuất cách làm, file sẽ đổi, rủi ro. **Chờ người dùng duyệt rồi mới code.**
3. **Tasks** (`tasks.md`): danh sách checkbox, mỗi task làm và kiểm tra được trong 15–30 phút.
4. **Implement**: làm từng task. Xong task nào thì đánh dấu `[x]` và chạy kiểm tra (mục 8).
5. **Ghi chú bàn giao**: cuối phiên, ghi vào cuối `tasks.md`:
   ```
   ## Ghi chú bàn giao — YYYY-MM-DD — <tên agent>
   - Đã xong: …
   - Đang dở: …
   - Vấn đề phát hiện ngoài phạm vi: …
   - Câu hỏi cho người dùng: …
   ```
   Repo có nhiều agent làm việc nên agent sau đọc ghi chú này trước khi tiếp tục.

**Git:**
- Mỗi spec một nhánh: `feat/NNN-ten-ngan`. Mỗi task một commit.
- Commit theo Conventional Commits, có mã spec/BR khi liên quan: `feat(core): add hot score v1 (spec 003, BR-204)`.
- Không commit thẳng vào `main`. Không force-push. Không sửa lịch sử commit đã đẩy lên.
- Không thay đổi file trong `docs/product/` trừ khi task yêu cầu rõ.

## 8. Định nghĩa "Xong"

Một task chỉ được đánh dấu xong khi:
- [ ] `pnpm lint` pass
- [ ] `pnpm typecheck` pass
- [ ] `pnpm test` pass, có test mới cho hành vi mới và cho mọi BR liên quan
- [ ] Không còn TODO chưa ghi vào ghi chú bàn giao
- [ ] Tài liệu được cập nhật nếu hành vi thay đổi (glossary, BR, ADR, README)
- [ ] Không có bí mật trong diff

Không được tắt rule lint, thêm `@ts-ignore` hay `skip` test để cho qua. Thật sự cần thì ghi lý do ngay tại chỗ và báo người dùng.

## 9. Lệnh

```bash
pnpm install       # cài đặt
pnpm dev           # chạy dashboard
pnpm lint          # ESLint + Prettier check
pnpm typecheck     # tsc --noEmit cho toàn repo
pnpm test          # Vitest
pnpm test:e2e      # Playwright
pnpm db:migrate    # chạy migration
pnpm eval          # chạy bộ đánh giá AI (spec 005)
```
Các lệnh có hiệu lực sau spec `000-scaffold`. Lệnh chưa tồn tại thì báo người dùng, không tự tạo script khác tên.

## 10. AI và prompt trong sản phẩm

- Prompt nằm trong `prompts/`, tên có phiên bản (`enrich-v1.md`). Không viết prompt dài trực tiếp trong code.
- Sửa prompt thì tạo phiên bản mới, không sửa đè phiên bản đã dùng ở production.
- Đổi prompt hoặc model phải chạy `pnpm eval` và ghi kết quả vào mô tả commit/PR.
- Đầu ra LLM luôn validate bằng Zod và kiểm tra số liệu (BR-301, BR-302).
- Test không gọi LLM thật. Dùng fixture đầu ra đã ghi sẵn.

## 11. Tài liệu tham chiếu

| Tài liệu | Đường dẫn |
|---|---|
| Vision | `docs/product/vision.md` |
| Thuật ngữ | `docs/product/glossary.md` |
| Quy tắc nghiệp vụ | `docs/product/business-rules.md` |
| Phạm vi MVP | `docs/product/prd-mvp.md` |
| Kiến trúc | `docs/architecture/` |
| Quyết định kỹ thuật | `docs/adr/` |
| Design system | `docs/design/` |
