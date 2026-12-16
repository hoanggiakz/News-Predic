# Hot Topic Radar

Phát hiện chủ đề đang hot theo ngách từ YouTube, Threads và RSS, dùng AI tóm tắt và gợi ý góc nội dung, rồi gửi về Telegram cho content creator.

> Trạng thái: **spec 001 (nguồn YouTube)** đang làm. Worker đã quét được danh sách thịnh hành và tìm kiếm theo từ khóa của YouTube, ghi vào Supabase. Phạm vi MVP xem ở [docs/product/prd-mvp.md](docs/product/prd-mvp.md).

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
```

### Biến môi trường và `.env.local`

Khóa thật chỉ đặt trong `.env.local` ở thư mục gốc repo. File này bị `.gitignore` chặn nên không bao giờ được commit. [.env.example](.env.example) chỉ chứa **tên** biến và được commit, nên **không bao giờ điền giá trị vào đó** (BR-503).

```bash
cp .env.example .env.local   # rồi điền giá trị vào .env.local
```

Lệnh `job:*` của worker và `db:*` tự nạp `.env.local` nếu file tồn tại. Biến đã đặt sẵn trong shell được ưu tiên hơn giá trị trong file.

| Việc                                                      | Biến cần                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `job:scan-trending`, `job:scan-niche`                     | `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY`                                                      |
| `job:scan-trending --dry-run`, `job:scan-niche --dry-run` | `YOUTUBE_API_KEY`                                                                                             |
| `db:seed`                                                 | `SUPABASE_URL`, `SUPABASE_SECRET_KEY`                                                                         |
| `db:migrate`, `db:types`                                  | `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` (biến quản trị, chỉ Supabase CLI đọc) |

Thiếu biến thì job dừng ngay và báo tên biến thiếu, không in giá trị.

### Database (Supabase)

```bash
pnpm db:migrate   # đẩy migration trong packages/db/supabase/migrations lên project
pnpm db:types     # sinh lại packages/db/src/database.types.ts từ schema của project
pnpm db:seed      # đồng bộ config/seed/niches.yaml vào DB; chạy lại không đổi gì (BR-601)
```

Trên GitHub, migration chỉ chạy tay qua workflow [migrate.yml](.github/workflows/migrate.yml), từ nhánh `main`, trong environment `production`.

### Chạy job của worker

```bash
pnpm --filter worker job:scan-trending            # quét thịnh hành, ghi vào DB
pnpm --filter worker job:scan-niche               # tìm theo từ khóa high của từng ngách, ghi vào DB
pnpm --filter worker job:scan-trending --dry-run  # gọi YouTube thật, không ghi DB, in tóm tắt
```

`--dry-run` chỉ dùng được với hai job quét. Chế độ này đọc ngách từ `config/seed/niches.yaml`, không ghi gì vào database (kể cả quota), nhưng **vẫn tiêu quota YouTube thật** và gọi feed RSS thật. Mỗi bước in một dòng log JSON. Cuối dry-run có dòng `dry_run_summary` gồm:

- `itemsBySource`, `itemsByNiche`: số tin theo nguồn và theo ngách ứng viên;
- `topVideos`: 5 video YouTube đầu;
- `rss`: số tin RSS giữ lại, không hợp lệ và quá cũ;
- `latestRssItems`: 5 tin RSS mới nhất, kèm tên báo và ngách ứng viên.

### Cài đặt RSS và Google News

`scan-trending` đọc các feed RSS khai báo trong `niches.yaml` (bảng `niche_rss_feeds`). Không cần khóa hay biến môi trường. Có thể ghi đè giá trị mặc định bằng khóa `rss` trong bảng `app_settings`. Chỉ cần ghi các trường muốn đổi, giá trị sai làm job dừng với lỗi cấu hình. `pnpm db:seed` không đụng tới khóa này.

| Trường                 | Mặc định  | Ý nghĩa                                                       |
| ---------------------- | --------- | ------------------------------------------------------------- |
| `googleNewsEnabled`    | `false`   | Bật tìm Google News theo từ khóa (xem bên dưới)               |
| `googleNewsLanguage`   | `vi`      | Tham số `hl` của Google News                                  |
| `googleNewsRegion`     | `VN`      | Tham số `gl` của Google News                                  |
| `requestTimeoutMs`     | `10000`   | Thời gian chờ mỗi lời gọi                                     |
| `minRequestIntervalMs` | `1000`    | Khoảng cách tối thiểu giữa hai lời gọi tới cùng host (BR-505) |
| `maxResponseBytes`     | `5000000` | Phản hồi lớn hơn thì bỏ feed đó                               |
| `maxItemAgeHours`      | `72`      | Tin cũ hơn thì không lưu (BR-201)                             |

**Google News tắt mặc định** (quyết định Q-GN, [spec 002](specs/002-rss-source/spec.md) mục 8). Điều khoản của feed Google News ghi:

> This XML feed is made available solely for the purpose of rendering Google News results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly prohibited.

Chỉ bật khi đã chấp nhận điều khoản này cho cách dùng của mình. Để bật, chạy câu SQL sau trên database (ví dụ trong SQL Editor của Supabase):

```sql
insert into app_settings (key, value)
values ('rss', '{"googleNewsEnabled": true}')
on conflict (key) do update set value = excluded.value, updated_at = now();
```

Câu lệnh trên thay toàn bộ giá trị của khóa `rss`. Nếu khóa đã có trường khác thì ghi đủ các trường cần giữ. Khi tắt, mỗi lượt quét có một dòng log `fetch_google_news` `skipped` `disabled`. `--dry-run` không đọc `app_settings` nên Google News luôn tắt ở chế độ này.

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
| `pnpm db:migrate`                    | Đẩy migration lên Supabase                                            |
| `pnpm db:types`                      | Sinh lại kiểu TypeScript từ schema Supabase                           |
| `pnpm db:seed`                       | Đồng bộ cấu hình ngách từ YAML vào DB                                 |

`pnpm eval` sẽ có từ spec 005.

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
- **Job theo lịch** ([.github/workflows/jobs.yml](.github/workflows/jobs.yml)): chạy tay bằng `workflow_dispatch`; lịch tự động đang tắt. Job quét đọc `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` từ repository secrets (Settings > Secrets and variables > Actions), người dùng tự thêm.
- **Migration** ([.github/workflows/migrate.yml](.github/workflows/migrate.yml)): chỉ chạy tay từ `main`, chạy `db push --dry-run` trước rồi mới `db push`. Ba biến quản trị là secret của environment `production`, không phải repository secret.

## Tài liệu

- [AGENTS.md](AGENTS.md): quy tắc cho mọi người và AI agent làm việc trong repo. Đọc trước khi bắt đầu.
- [docs/product/](docs/product/): vision, glossary, business rules, PRD.
- [docs/architecture/](docs/architecture/) và [docs/adr/](docs/adr/): kiến trúc và quyết định kỹ thuật.
- [docs/design/](docs/design/): nguyên tắc UX, design token, component, màn hình.
- [specs/](specs/): spec, plan và tasks của từng tính năng.
