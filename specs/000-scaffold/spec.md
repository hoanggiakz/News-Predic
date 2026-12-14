# Spec 000 — Khởi tạo repo và rào chắn (Scaffold)

- **Trạng thái:** Đã duyệt (2026-12-13)
- **Ngày:** 2026-12-13
- **Phụ thuộc:** ADR-001 (đã chấp nhận), **ADR-002 (phải được chấp nhận trước khi bắt đầu)**
- **BR liên quan:** BR-503, BR-601, BR-603, BR-103 (kiểm tra ngân sách quota trong seed)

## 1. Mục tiêu

Tạo bộ khung repo **chưa có tính năng nghiệp vụ** nhưng đã có đủ rào chắn tự động. Từ spec 001 trở đi, mọi đoạn code do người hay AI Agent viết đều bị kiểm tra ngay về kiểu dữ liệu, lint, test, ranh giới package và bí mật.

Spec này thành công khi một agent mới mở repo, chạy `pnpm install && pnpm lint && pnpm typecheck && pnpm test` và mọi thứ đều pass. Commit vi phạm quy tắc thì bị chặn ở máy local và ở CI.

## 2. Phạm vi

### Trong phạm vi
1. Monorepo pnpm với cấu trúc thư mục theo AGENTS.md mục 4.
2. TypeScript strict dùng chung cho toàn repo.
3. ESLint + Prettier, kèm kiểm tra ranh giới phụ thuộc giữa các package.
4. Vitest cho toàn repo. Playwright cài sẵn cho `apps/web` với một test mẫu.
5. Husky + lint-staged + commitlint (Conventional Commits).
6. GitHub Actions: CI cho PR và nhánh `main`, quét bí mật, workflow job theo lịch dạng khung.
7. `packages/config`: schema Zod cho biến môi trường và cho file cấu hình ngách.
8. `config/seed/niches.yaml` (đã có sẵn) được validate bằng test.
9. `apps/web`: Next.js + Tailwind + shadcn/ui khởi tạo, một trang chủ tạm.
10. `apps/worker`: khung CLI với các lệnh job giả (chỉ ghi log).
11. `packages/db`: khởi tạo Supabase CLI và thư mục migration, **chưa tạo bảng**.
12. `.env.example`, `README.md`, `.nvmrc`, `.editorconfig`.

### Ngoài phạm vi
- Mọi logic nghiệp vụ: gọi API nguồn, điểm hot, AI, Telegram.
- Tạo bảng database (làm từ spec 001).
- Giao diện dashboard thật, design token chi tiết (có tài liệu design riêng).
- Deploy lên Vercel hay chạy job thật trên GitHub Actions.

## 3. Yêu cầu chi tiết

### R1 — Monorepo
```
apps/web, apps/worker
packages/core, packages/sources, packages/ai, packages/bot, packages/db, packages/config, packages/format
packages/tsconfig      (cấu hình TS dùng chung)
packages/eslint-config (cấu hình ESLint dùng chung)
prompts/, config/seed/, docs/, specs/
```
- Mỗi package có `package.json` (tên dạng `@htr/<tên>`), `src/index.ts` và ít nhất một test mẫu pass.
- Phiên bản Node: bản LTS đang active tại thời điểm khởi tạo, ghi trong `.nvmrc` và `engines` của `package.json` gốc.
- Khai báo `packageManager` trong `package.json` gốc.

### R2 — TypeScript
- `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `exactOptionalPropertyTypes: true`.
- `pnpm typecheck` chạy `tsc --noEmit` cho toàn bộ workspace.

### R3 — Lint và format
- ESLint flat config dùng chung, áp dụng typescript-eslint ở mức type-aware.
- Rule bắt buộc: cấm `any` tường minh, cấm `@ts-ignore` (cho phép `@ts-expect-error` kèm mô tả), cấm `console.log` ngoài `apps/worker`, cấm floating promise.
- Prettier cho toàn repo. `pnpm lint` kiểm tra cả ESLint lẫn Prettier (chế độ check).

### R4 — Ranh giới phụ thuộc
Kiểm tra tự động (chạy trong `pnpm lint`):
- `packages/core` không import bất kỳ package nào khác trong repo, và không import module mạng hay DB (`fetch` wrapper, `@supabase/*`, `grammy`, SDK LLM).
- `packages/format` không import package nội bộ nào và không có dependency runtime.
- `packages/*` không import từ `apps/*`.
- Không có phụ thuộc vòng.

### R5 — Test
- Vitest chạy toàn repo bằng `pnpm test`, có báo cáo coverage (chưa đặt ngưỡng).
- Playwright cấu hình trong `apps/web`, một test kiểm tra trang chủ hiển thị. Chạy bằng `pnpm test:e2e`, **không** chạy trong pre-commit.
- Quy ước tên file test: `*.test.ts` đặt cạnh file nguồn. Fixture đặt trong `tests/fixtures/` của từng package.

### R6 — Git hooks
- `pre-commit`: lint-staged chạy ESLint và Prettier trên file thay đổi.
- `commit-msg`: commitlint theo Conventional Commits. Scope gợi ý: `web`, `worker`, `core`, `sources`, `ai`, `bot`, `db`, `config`, `docs`, `ci`.
- `pre-push`: `pnpm typecheck && pnpm test`.

### R7 — CI (`.github/workflows/ci.yml`)
- Chạy khi có PR và khi push vào `main`.
- Các bước: cài đặt (có cache pnpm) → lint → typecheck → test → build `apps/web`.
- Quét bí mật bằng gitleaks. Phát hiện bí mật thì fail.
- Dùng `concurrency` để hủy lần chạy cũ của cùng một nhánh.

### R8 — Workflow job theo lịch (`.github/workflows/jobs.yml`), chỉ là khung
- Lịch theo ADR-002: `scan-trending` mỗi 2 giờ, `scan-niche` mỗi 4 giờ, `send-digest` lúc 08:07 và 20:07 giờ Việt Nam (lệch khỏi phút 0 để tránh giờ cao điểm của GitHub), `cleanup` mỗi ngày một lần.
- Có `workflow_dispatch` để chạy tay từng job.
- Mỗi job gọi lệnh tương ứng của `apps/worker`. Trong spec này lệnh chỉ in log `{"job":"scan-trending","status":"noop"}`.
- **Toàn bộ lịch ở trạng thái tắt** (comment khối `schedule`), chỉ chạy được bằng `workflow_dispatch`. Bật lịch thuộc spec sau.
- Có `concurrency` theo tên job, không chạy chồng.

### R8b — Workflow migration (`.github/workflows/migrate.yml`)
- **Chỉ** có trigger `workflow_dispatch`. Không có `push`, `pull_request` hay `schedule`. `ci.yml` không được kết nối database.
- **Chỉ chạy từ nhánh `main`**, chặn bằng hai lớp:
  1. Điều kiện ở job: `if: github.ref == 'refs/heads/main'`.
  2. Job dùng GitHub Environment tên `production`. Environment này chỉ cho phép nhánh `main` (Deployment branches) và **bắt buộc người duyệt** (Required reviewers) trước khi chạy.
- Ba biến quản trị (R9b) lưu dưới dạng **environment secrets** của `production`, không phải repository secrets. Workflow khác và PR không đọc được.
- Các bước: link project → `supabase db push --dry-run` (in danh sách migration sẽ chạy) → `supabase db push`.
- `concurrency` cố định một nhóm, lần chạy sau chờ lần trước xong, không hủy lần đang chạy.
- Không bật chế độ debug của CLI, không in giá trị biến ra log.

### R9 — `packages/config`
- **Schema biến môi trường** (Zod), mỗi app chỉ validate các biến nó cần:

  | Biến | Dùng ở | Bắt buộc |
  |---|---|---|
  | `SUPABASE_URL` | web, worker | Có (từ spec 001) |
  | `SUPABASE_PUBLISHABLE_KEY` | web | Có (khóa dạng `sb_publishable_…`) |
  | `SUPABASE_SECRET_KEY` | worker, web (chỉ phía server) | Có (khóa dạng `sb_secret_…`) |
  | `YOUTUBE_API_KEY` | worker | Có (từ spec 001) |
  | `THREADS_ACCESS_TOKEN` | worker | Không (BR-107) |
  | `TELEGRAM_BOT_TOKEN` | worker, web | Có (từ spec 006) |
  | `TELEGRAM_WEBHOOK_SECRET` | web | Có (từ spec 006) |
  | `TELEGRAM_ADMIN_CHAT_ID` | worker | Có (từ spec 006) |
  | `LLM_API_KEY` | worker | Có (từ spec 005) |
  | `LLM_MODEL` | worker | Có (từ spec 005) |
  | `APP_TIMEZONE` | tất cả | Không, mặc định `Asia/Ho_Chi_Minh` |

  Không dùng khóa kiểu cũ `anon` / `service_role` (Supabase đang ngừng hỗ trợ). Không bao giờ đặt tiền tố `NEXT_PUBLIC_` cho `SUPABASE_SECRET_KEY`.
  Trong spec này mọi biến đều để optional. Mỗi spec sau chuyển biến của mình sang bắt buộc.
  Thông báo lỗi validate chỉ ghi **tên** biến bị thiếu hoặc sai, không bao giờ in giá trị (BR-503).

### R9b — Biến quản trị cho Supabase CLI (không thuộc `packages/config`)

  | Biến | Dùng ở | Mục đích |
  |---|---|---|
  | `SUPABASE_PROJECT_REF` | `with-env.mjs`, `migrate.yml` | Xác định project để `supabase link` |
  | `SUPABASE_ACCESS_TOKEN` | Supabase CLI (qua `with-env.mjs`, `migrate.yml`) | Đăng nhập Management API cho `link`, `gen types --linked` |
  | `SUPABASE_DB_PASSWORD` | Supabase CLI (qua `with-env.mjs`, `migrate.yml`) | Kết nối Postgres cho `link`, `db push` |

  - Đây là **quyền quản trị**, mạnh hơn `SUPABASE_SECRET_KEY`: access token quản lý được mọi project trong tài khoản, mật khẩu DB sửa được cấu trúc database.
  - **Không đưa vào schema env của `packages/config`.** Code của `apps/web`, `apps/worker` và mọi package không được đọc ba biến này.
  - Chỉ `with-env.mjs` (cho `pnpm db:migrate`, `pnpm db:types` ở local) đọc chúng, và chỉ chuyển đúng ba biến này cho CLI.
  - Trên GitHub: chỉ là environment secrets của `production` (R8b). Không đặt trên Vercel.

- **Schema cấu hình ngách** cho `config/seed/niches.yaml`, đúng cấu trúc hiện có của file, kèm các kiểm tra:
  - `slug` dạng kebab-case, không trùng (BR-603).
  - Có đúng một ngách `slug: trending`.
  - Mỗi ngách có tối đa 3 từ khóa `priority: high` (BR-103).
  - Tổng ngân sách quota ước tính (`số từ khóa high × 2 lần/ngày × 100`) không vượt 50% quota ngày (10.000 đơn vị). Con số 50% đặt thành hằng số có tên.
  - `rss[].url` là URL `https` hợp lệ.
  - `thresholds.instant > thresholds.digest`.
- Hàm `loadNicheConfig(path)` đọc YAML và trả về dữ liệu đã validate, hoặc ném lỗi mô tả rõ dòng hay trường sai.

### R10 — `apps/web`
- Next.js App Router, TypeScript, Tailwind, shadcn/ui khởi tạo (chưa thêm component ngoài `button`).
- Trang `/` hiển thị tên dự án và dòng chữ "Đang xây dựng". Chuỗi hiển thị đặt trong file messages tiếng Việt (AGENTS.md mục 3), không viết thẳng trong component.
- Cấu hình Tailwind có chỗ dành cho design token (tạm dùng mặc định), kèm comment trỏ tới `docs/design/tokens.md`.

### R11 — `apps/worker`
- CLI nhận tên job: `scan-trending`, `scan-niche`, `send-digest`, `cleanup`. Tên không hợp lệ thì thoát với mã lỗi khác 0 và in danh sách job hợp lệ.
- Log dạng JSON một dòng, có `job`, `status`, `startedAt`, `durationMs`.
- Nạp và validate cấu hình ngách khi khởi động. Cấu hình sai thì thoát với mã lỗi.

### R12 — Tài liệu và file gốc
- `README.md`: giới thiệu, yêu cầu môi trường, các bước chạy local, danh sách lệnh, link tới `docs/` và `AGENTS.md`.
- `.env.example`: đủ các biến ở R9 và R9b, giá trị để trống, có comment mô tả. Biến R9b ghi rõ là biến quản trị, app không đọc.
- `.gitignore` chặn `.env*` (trừ `.env.example`), `node_modules`, thư mục build, báo cáo coverage và Playwright.
- `.editorconfig`: UTF-8, LF, 2 dấu cách.
- Cập nhật AGENTS.md mục 4: thêm `apps/worker` và trạng thái ADR-002.

## 4. Dependency được duyệt trước cho spec này

Agent được phép cài các gói sau (bản ổn định mới nhất). **Ngoài danh sách thì phải hỏi.**

`typescript`, `@types/node`, `eslint`, `typescript-eslint`, `eslint-config-prettier`, `prettier`, `dependency-cruiser`, `vitest`, `@vitest/coverage-v8`, `@playwright/test`, `husky`, `lint-staged`, `@commitlint/cli`, `@commitlint/config-conventional`, `zod`, `yaml`, `next`, `react`, `react-dom`, `tailwindcss` cùng các gói đi kèm mà hướng dẫn chính thức của Next.js, Tailwind và shadcn/ui yêu cầu, `supabase` (CLI, devDependency), `tsx` (chạy worker).

## 5. Tiêu chí nghiệm thu

- [ ] Clone sạch, chạy `pnpm install` không lỗi.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` đều pass.
- [ ] `pnpm test:e2e` pass ở máy local.
- [ ] `pnpm --filter web build` thành công.
- [ ] `pnpm --filter worker job:scan-trending` in đúng một dòng log JSON và thoát mã 0.
- [ ] Tên job sai thì thoát mã khác 0.
- [ ] **Kiểm tra rào chắn bằng thử vi phạm** (làm trên nhánh tạm, không merge):
  - [ ] Thêm `const x: any = 1` thì `pnpm lint` fail.
  - [ ] Import `@supabase/supabase-js` vào `packages/core` thì `pnpm lint` fail.
  - [ ] Commit với message `update stuff` thì bị commitlint chặn.
  - [ ] Thêm chuỗi trông giống API key vào một file thì gitleaks trên CI fail.
- [ ] Test của `packages/config` bao phủ:
  - [ ] `niches.yaml` hiện tại hợp lệ.
  - [ ] Slug trùng → lỗi.
  - [ ] Slug không phải kebab-case → lỗi.
  - [ ] Thiếu ngách `trending` → lỗi.
  - [ ] 4 từ khóa `high` trong một ngách → lỗi (BR-103).
  - [ ] Vượt ngân sách quota → lỗi.
  - [ ] `instant ≤ digest` → lỗi.
  - [ ] Thiếu biến môi trường bắt buộc → thông báo lỗi chứa tên biến và **không** chứa giá trị của bất kỳ biến nào (BR-503).
- [ ] CI chạy xanh trên một PR thử.
- [ ] `jobs.yml` chạy được bằng `workflow_dispatch`, khối `schedule` đang tắt.
- [ ] README đủ để người mới chạy được dự án trong 10 phút.
- [ ] AGENTS.md mục 4 đã cập nhật.

## 6. Ghi chú cho agent

- Làm theo thứ tự: R1 → R2 → R3 → R5 → R4 → R9 → R11 → R10 → R6 → R7 → R8 → R12. Rào chắn có trước thì code viết sau đã được kiểm tra ngay.
- Khởi tạo Next.js, Tailwind, shadcn/ui bằng lệnh và hướng dẫn chính thức ở phiên bản hiện hành. Không dựa vào cú pháp cấu hình cũ mà bạn nhớ.
- Không tạo bảng database, không viết logic nghiệp vụ, kể cả hàm "tiện ích tạm".
- Gặp xung đột giữa spec này và AGENTS.md hay business-rules thì dừng và hỏi.
- Sau khi người dùng duyệt spec: viết `plan.md`, chờ duyệt, rồi viết `tasks.md`.

## 7. Câu hỏi mở

1. Repo để public hay private? Ảnh hưởng đến hạn mức phút GitHub Actions (ADR-002). *Mặc định: private, xem lại khi bật job theo lịch.*
2. Dùng Supabase local (Docker) khi phát triển hay chỉ dùng project trên cloud? *Mặc định: cloud cho MVP, khởi tạo CLI để có migration.*
