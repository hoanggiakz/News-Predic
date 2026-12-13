# Hot Topic Radar

Phát hiện chủ đề đang hot theo ngách từ YouTube, Threads và RSS, dùng AI tóm tắt và gợi ý góc nội dung, rồi gửi về Telegram cho content creator.

> Trạng thái: **spec 000 (scaffold)**. Repo đã có đủ rào chắn (lint, typecheck, test, ranh giới package, quét bí mật) nhưng chưa có tính năng nghiệp vụ. Phạm vi MVP xem ở [docs/product/prd-mvp.md](docs/product/prd-mvp.md).

## Yêu cầu môi trường

| Công cụ | Phiên bản                                                             |
| ------- | --------------------------------------------------------------------- |
| Node.js | 26 LTS (ghi trong [.nvmrc](.nvmrc))                                   |
| pnpm    | 12.29.0 (ghi trong `packageManager` của [package.json](package.json)) |
| Git     | bất kỳ bản mới                                                        |

Node 26 không còn kèm corepack, nên cài pnpm bằng npm:

```bash
npm install -g pnpm@12.29.0
```

## Chạy ở máy local

```bash
git clone https://github.com/hoanggiakz/News-Predic.git
cd News-Predic
pnpm install          # cài gói và git hooks (husky)

pnpm lint && pnpm typecheck && pnpm test   # mọi thứ phải pass

pnpm dev              # dashboard tại http://localhost:3000
pnpm --filter worker job:scan-trending     # chạy thử một job, in một dòng log JSON
```

Spec 000 chưa đọc biến môi trường nào. Danh sách biến nằm trong [.env.example](.env.example); spec nào cần biến nào sẽ hướng dẫn cách điền. Không bao giờ commit giá trị thật (BR-503).

Test E2E cần trình duyệt Chromium của Playwright, chỉ phải cài một lần:

```bash
pnpm --filter web exec playwright install chromium
pnpm test:e2e
```

## Lệnh

| Lệnh                                 | Việc                                                                  |
| ------------------------------------ | --------------------------------------------------------------------- |
| `pnpm install`                       | Cài gói, cài git hooks                                                |
| `pnpm dev`                           | Chạy dashboard (`apps/web`)                                           |
| `pnpm lint`                          | ESLint, Prettier (chế độ check) và dependency-cruiser                 |
| `pnpm typecheck`                     | `tsc --noEmit` cho toàn workspace                                     |
| `pnpm test`                          | Vitest cho toàn repo, kèm báo cáo coverage                            |
| `pnpm test:e2e`                      | Playwright cho `apps/web` (không chạy trong pre-commit và CI)         |
| `pnpm --filter web build`            | Build dashboard                                                       |
| `pnpm --filter worker job:<tên job>` | Chạy một job: `scan-trending`, `scan-niche`, `send-digest`, `cleanup` |

`pnpm db:migrate` sẽ có từ spec 001 và `pnpm eval` từ spec 005.

## Cấu trúc thư mục

```
apps/web/              Next.js dashboard và webhook Telegram (chỉ UI và route)
apps/worker/           CLI chạy job theo lịch (ADR-002)
packages/core/         Logic nghiệp vụ thuần, không I/O
packages/sources/      Kết nối YouTube, Threads, RSS
packages/ai/           Gọi LLM, load prompt, validate đầu ra
packages/bot/          Định dạng và gửi tin Telegram
packages/db/           Schema, migration (Supabase CLI), truy vấn
packages/config/       Validate biến môi trường và cấu hình ngách (Zod)
packages/tsconfig/     Cấu hình TypeScript dùng chung
packages/eslint-config/ Cấu hình ESLint dùng chung
config/seed/           Cấu hình ngách khởi tạo (niches.yaml)
docs/                  Tài liệu sản phẩm, kiến trúc, ADR, design
specs/                 Spec, plan và tasks theo từng tính năng
```

## Rào chắn tự động

- **Git hooks** (husky): `pre-commit` chạy ESLint và Prettier trên file thay đổi; `commit-msg` kiểm tra Conventional Commits; `pre-push` chạy typecheck và test.
- **CI** ([.github/workflows/ci.yml](.github/workflows/ci.yml)): lint, typecheck, test, build dashboard và quét bí mật bằng gitleaks cho mọi PR và mỗi lần push vào `main`.
- **Job theo lịch** ([.github/workflows/jobs.yml](.github/workflows/jobs.yml)): chạy tay bằng `workflow_dispatch`; lịch tự động đang tắt.

## Tài liệu

- [AGENTS.md](AGENTS.md): quy tắc cho mọi người và AI agent làm việc trong repo. Đọc trước khi bắt đầu.
- [docs/product/](docs/product/): vision, glossary, business rules, PRD.
- [docs/architecture/](docs/architecture/) và [docs/adr/](docs/adr/): kiến trúc và quyết định kỹ thuật.
- [docs/design/](docs/design/): nguyên tắc UX, design token, component, màn hình.
- [specs/](specs/): spec, plan và tasks của từng tính năng.
