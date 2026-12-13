# Tasks — Spec 000 Scaffold

- **Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) (đã duyệt 2026-12-13)
- **Nhánh:** `feat/000-scaffold`
- **Quy ước:** mỗi task làm và kiểm tra trong 15–30 phút, xong thì một commit Conventional Commits. Mã `Rx` trỏ tới yêu cầu trong spec, `Qx` trỏ tới quyết định ở plan mục 7.

> **Định nghĩa "Xong"** (AGENTS.md mục 8) áp dụng dần theo mức rào chắn đã có. Trước T2.2 chưa có `pnpm lint`; trước T3.1 chưa có `pnpm test`. Từ T3.1 trở đi, mọi task phải pass đủ `pnpm lint && pnpm typecheck && pnpm test` trước khi đánh dấu `[x]`.
>
> **Push và mở PR** (T9.3, T10.2) luôn hỏi người dùng trước (Q6).

---

## Bước 0 — Tiền đề

- [x] **T0.1** `git init` với nhánh mặc định `main`, thêm remote `origin` (Q6). Tạo commit khởi đầu chỉ chứa tài liệu hiện có (`AGENTS.md`, `CLAUDE.md`, `docs/`, `specs/`, `config/seed/`) (Q2). Đã đưa luôn `.gitattributes` (Q8) vào commit này vì git hệ thống đặt `core.autocrlf=true`.
  - Kiểm tra: `git log` có đúng 1 commit; `git remote -v` đúng URL.
  - Commit: `docs: import initial project docs`
- [x] **T0.2** Tạo nhánh `feat/000-scaffold` từ `main`. Từ đây mọi commit nằm trên nhánh này.

## R1 + R2 — Monorepo và TypeScript

- [x] **T1.1** File gốc của workspace:
  - `package.json`: `private`, `engines.node: ">=26"`, `packageManager: "pnpm@12.29.0"`
  - `pnpm-workspace.yaml`: `apps/*`, `packages/*`, danh sách gói được phép chạy build script (kiểm tra tên khóa theo tài liệu pnpm 12)
  - `.nvmrc` (`26`), `.editorconfig` (UTF-8, LF, 2 dấu cách), `.gitignore` (theo R12), `.gitattributes` (`* text=auto eol=lf`, Q8)
  - Kiểm tra: `pnpm install` không lỗi.
  - Commit: `chore: init pnpm workspace (spec 000)`
- [x] **T1.2** `packages/tsconfig` gồm `base.json` (strict, `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`, `skipLibCheck`, `isolatedModules`, `verbatimModuleSyntax`). Cài `typescript@6.0.3` (không dùng 7.x vì `typescript-eslint` và `eslint-config-next` yêu cầu `<6.1.0`), `@types/node@^26`. `nextjs.json` chuyển sang T7.1 để dựa trên cấu hình do `create-next-app` sinh ra.
  - Kiểm tra: chuyển sang T1.3 (`base.json` chưa có file nguồn nên `--showConfig` báo TS18003).
  - Commit: `chore(config): add shared tsconfig (spec 000)`
- [x] **T1.3** Khung 6 package `core`, `sources`, `ai`, `bot`, `db`, `config`: mỗi package có `package.json` (`@htr/<tên>`, `exports` trỏ vào `src/index.ts`, script `typecheck`), `tsconfig.json`, `src/index.ts` chỉ export hằng tên package. Script gốc `typecheck` = `pnpm -r --parallel typecheck`.
  - Kiểm tra: `pnpm typecheck` pass. Thêm tạm một lỗi kiểu vào một package thì fail, rồi bỏ đi.
  - Commit: `chore: scaffold workspace packages (spec 000)`
- [x] **T1.4** *(bổ sung muộn: R1 mục 11 và plan 3.9 có yêu cầu nhưng lúc lập danh sách bị sót)* `packages/db`: cài Supabase CLI (`supabase@^3`, devDependency của `@htr/db`), chạy `supabase init`, thêm `supabase/migrations/.gitkeep`. Chưa tạo bảng. Thư mục `packages/db/supabase/` do CLI sinh và quản lý nên được thêm vào `.prettierignore`. Không bật local stack thử nghiệm mà CLI gợi ý.
  - Kiểm tra: `pnpm exec supabase --version` in 3.6.0. lint, typecheck, test pass.
  - Commit: `chore(db): init supabase cli (spec 000)`

## R3 — Lint và format

- [x] **T2.1** `packages/eslint-config`: flat config, `typescript-eslint` type-aware (`projectService`), `@eslint/js` (Q5), `eslint-config-prettier`. Rule: `no-explicit-any`, `ban-ts-comment` (cho phép `ts-expect-error` kèm mô tả), `no-floating-promises`, `no-console` (tắt riêng cho `apps/worker`). Tạo `eslint.config.js` ở gốc.
  - Kiểm tra: `pnpm exec eslint .` pass trên code hiện có.
  - Commit: `chore(config): add shared eslint config (spec 000)`
- [x] **T2.2** Prettier: `.prettierrc.json`, `.prettierignore` (bỏ qua lockfile, thư mục build, coverage, báo cáo Playwright). Script gốc `lint` = ESLint + `prettier --check`. Tài liệu Markdown do người viết (`docs/`, `specs/`, `AGENTS.md`, `CLAUDE.md`) nằm ngoài Prettier để không định dạng lại `docs/product/`. YAML giữ nháy kép để `niches.yaml` không đổi.
  - Kiểm tra: `pnpm lint` pass. Thêm tạm `const x: any = 1` thì fail, rồi bỏ đi.
  - Commit: `chore: add prettier and lint script (spec 000)`

## R5 — Test

- [x] **T3.1** `vitest.config.ts` ở gốc dùng `test.projects`, coverage `v8` chưa đặt ngưỡng. Mỗi package có `src/index.test.ts` mẫu. Script gốc `test`. Cài `vitest`, `@vitest/coverage-v8`. Xem tài liệu Vitest hiện hành trước khi viết cấu hình.
  - Kiểm tra: `pnpm test` pass và in báo cáo coverage.
  - Commit: `test: set up vitest workspace (spec 000)`

## R4 — Ranh giới phụ thuộc

- [x] **T4.1** ESLint riêng cho `packages/core/**`: `no-restricted-imports` (`@htr/*`, `@supabase/*`, `grammy`, `node:http`, `node:https`, `node:net`, `undici`, `axios`, `pg`, các SDK LLM) và `no-restricted-globals` (`fetch`, `XMLHttpRequest`, `WebSocket`).
  - Kiểm tra: `pnpm lint` pass.
  - Commit: `chore(core): restrict network and db imports in core (spec 000)`
- [x] **T4.2** `.dependency-cruiser.cjs`: `no-circular`, `packages/**` không import `apps/**`, `packages/core/**` không import package workspace khác và các module mạng/DB. Thêm vào script `lint`. Cài `dependency-cruiser`.
  - Kiểm tra: `pnpm lint` pass.
  - Commit: `chore: add dependency-cruiser boundary rules (spec 000)`
- [x] **T4.3** Thử vi phạm trên nhánh tạm `tmp/guardrail-check` (không merge): import `@supabase/supabase-js` vào core; gọi `fetch` trong core; một package import từ `apps/`; tạo phụ thuộc vòng giữa hai package. Mỗi trường hợp `pnpm lint` phải fail. Ghi kết quả vào ghi chú bàn giao, xóa nhánh tạm.
  - Không có commit trên nhánh chính.
  - Kết quả (2026-12-13), mọi trường hợp `pnpm lint` đều thoát mã 1:

    | Vi phạm | Tầng chặn |
    |---|---|
    | `const x: any = 1` | ESLint `no-explicit-any` |
    | import `@supabase/supabase-js` vào core | ESLint `no-restricted-imports` (dependency-cruiser `core-not-to-network-or-db` cũng chặn, đã thử ở T4.2) |
    | gọi `fetch` trong core | ESLint `no-restricted-globals` |
    | `packages/sources` import từ `apps/` | dependency-cruiser `packages-not-to-apps` |
    | vòng `packages/config` ↔ `packages/db` | dependency-cruiser `no-circular` |

## R9 — `packages/config`

- [x] **T5.1** `src/env.ts`: registry 11 biến của R9 (schema, app dùng, `required` đều là `false`), `loadEnv(app, source, options?)`, thông báo lỗi dựng từ `issue.path` và không bao giờ chứa giá trị (BR-503). `APP_TIMEZONE` mặc định `Asia/Ho_Chi_Minh`, kiểm tra bằng `Intl`. Cài `zod`.
  - Test: mỗi app chỉ nhận biến của mình; mặc định timezone; timezone sai → lỗi; `BR-503: thông báo thiếu biến bắt buộc chứa tên biến và không chứa giá trị của biến nào`.
  - Commit: `feat(config): add env schema (spec 000, BR-503)`
- [x] **T5.2** `src/niche-config.ts`: `nicheSchema`, `nicheConfigSchema` (không import `node:fs`), các hằng có tên (Q3), các kiểm tra `superRefine` có comment mã BR.
  - Test (dữ liệu dạng object): `BR-603` slug trùng; `BR-603` slug không phải kebab-case; thiếu ngách `trending`; có hai ngách `trending`; `BR-103` 4 từ khóa `high`; `BR-103` vượt ngân sách quota; ngách `enabled: false` không tính vào ngân sách (Q4); URL RSS không phải `https`; `instant ≤ digest` ở `defaults` và ở ngưỡng hiệu lực của một ngách.
  - Commit: `feat(config): add niche config schema (spec 000, BR-103, BR-603)`
- [x] **T5.3** `loadNicheConfig(path)`: đọc bằng `yaml.parseDocument` + `LineCounter`, lỗi ghi rõ đường dẫn trường và số dòng. Fixture YAML hỏng trong `packages/config/tests/fixtures/` (nằm ngoài Prettier để giữ nguyên file hỏng). Cài `yaml`. Hàm đọc file export qua `@htr/config/node` để entry chính không kéo `node:fs` vào trình duyệt.
  - Test: `config/seed/niches.yaml` hiện tại hợp lệ; YAML sai cú pháp → lỗi; lỗi schema → thông báo có tên trường và số dòng đúng.
  - Commit: `feat(config): add niche config loader (spec 000, BR-601)`

## R11 — `apps/worker`

- [x] **T6.1** Khung `apps/worker` (`@htr/worker`). Hàm thuần: `parseCliArgs(argv)` dùng `node:util` `parseArgs`, trả `{ job, flags }`; mảng hằng `JOB_NAMES`; `buildJobLog(...)` tạo object log `{ job, status, startedAt, durationMs }`.
  - Test: 4 job hợp lệ; tên sai → lỗi kèm danh sách job hợp lệ; cờ lạ → lỗi; log đủ 4 trường, `startedAt` dạng ISO 8601 UTC (BR-504).
  - Commit: `feat(worker): add job arg parsing and log shape (spec 000)`
- [x] **T6.2** `src/cli.ts`: nạp `loadNicheConfig` khi khởi động (cấu hình sai thì ghi JSON lỗi ra stderr, thoát mã 1), job hợp lệ ghi đúng một dòng JSON ra stdout và thoát 0, tên sai thoát khác 0. Script `job:scan-trending`, `job:scan-niche`, `job:send-digest`, `job:cleanup` dùng `tsx`. Cài `tsx`. Thêm dòng `job` vào `docs/product/glossary.md` (Q10).
  - Kiểm tra: `pnpm --filter worker job:scan-trending` in một dòng JSON và thoát 0; `pnpm --filter worker exec tsx src/cli.ts foo` thoát khác 0.
  - Commit: `feat(worker): add job cli entrypoint (spec 000)`

## R10 — `apps/web`

- [x] **T7.1** Đọc hướng dẫn hiện hành của Next.js, rồi khởi tạo `apps/web` bằng `create-next-app@16.5.1` (App Router, TS, Tailwind, ESLint, không `src/`, tắt `--agents-md` để không có AGENTS.md thứ hai). Đổi tên thành `@htr/web`, kế thừa `packages/tsconfig/nextjs.json` (tạo ở task này) và eslint-config dùng chung. `eslint-config-next/core-web-vitals` nằm trong `@htr/eslint-config` và chỉ áp cho `apps/web` (Q5). Bỏ `README.md`, `.gitignore`, `pnpm-workspace.yaml`, `eslint.config.mjs` mẫu của web; `allowBuilds` gộp lên `pnpm-workspace.yaml` gốc (thêm `esbuild: true` cho `tsx`).
  - Kiểm tra: `pnpm --filter web build`, `pnpm lint`, `pnpm typecheck` pass.
  - Commit: `feat(web): init next.js app (spec 000)`
- [x] **T7.2** Đọc hướng dẫn hiện hành của shadcn/ui, rồi chạy `shadcn@4.24.1 init --defaults` (preset `base-nova`, dùng Base UI); bản này tự tạo `button` nên không cần `shadcn add button`. Giữ token mặc định; thêm comment ở khối `@theme` trỏ tới `docs/design/tokens.md`. Bước "Updating fonts" của shadcn không sửa được `layout.tsx`, nên đổi tay biến font Geist thành `--font-sans`.
  - Kiểm tra: build, lint, typecheck pass, kể cả với `exactOptionalPropertyTypes`.
  - Commit: `feat(web): init shadcn/ui with button (spec 000)`
- [x] **T7.3** `lib/messages/vi.ts` chứa tên dự án và "Đang xây dựng". `app/page.tsx` và metadata của `layout.tsx` chỉ đọc chuỗi từ file này; `<html lang="vi">`. Bỏ các SVG mẫu không còn dùng. Script gốc `dev`.
  - Kiểm tra: HTML prerender của `/` có `lang="vi"`, tiêu đề và "Đang xây dựng". Kiểm tra trên trình duyệt ở 375px làm bằng Playwright ở T7.4.
  - Commit: `feat(web): add placeholder home page (spec 000)`
- [x] **T7.4** Playwright: `playwright.config.ts` (Chromium, 2 project `desktop` và `mobile-375`, `webServer` chạy `next dev`), `e2e/home.spec.ts` kiểm tra trang chủ hiện tên dự án và không cuộn ngang ở 375px; thư mục `e2e` loại khỏi Vitest qua `apps/web/vitest.config.ts`. Script `test:e2e` ở `apps/web` và ở gốc. Cài `@playwright/test` và trình duyệt Chromium. `next dev` tự ghi `apps/web/AGENTS.md`, nên đặt `agentRules: false` và `experimental.agentUpgrade: false` trong `next.config.ts` để giữ AGENTS.md gốc là nguồn duy nhất.
  - Kiểm tra: `pnpm test:e2e` pass trên máy; `pnpm test` không chạy file e2e.
  - Commit: `test(web): add playwright smoke test (spec 000)`

## R6 — Git hooks

- [x] **T8.1** Husky v9: `pre-commit` → `lint-staged` (ESLint `--fix` + Prettier); `commit-msg` → commitlint; `pre-push` → `pnpm typecheck && pnpm test`. Tạo `commitlint.config.js` (`config-conventional`, `scope-enum` mức cảnh báo; dùng `.js` để không cần thêm `@commitlint/types`) và `.lintstagedrc.json`. Cài `husky`, `lint-staged`, `@commitlint/cli`, `@commitlint/config-conventional`.
  - Kiểm tra: commit message `update stuff` bị chặn; commit hợp lệ qua được; file sai format được sửa khi commit. Ghi kết quả vào ghi chú bàn giao.
  - Kết quả (2026-12-13, nhánh tạm `tmp/hook-check`, đã xóa): `update stuff` bị chặn (`subject-empty`, `type-empty`); file `export const   y = "a"` được commit thành `export const y = 'a';`; file có `any` làm commit bị hủy và khôi phục trạng thái; scope lạ `chore(foo)` chỉ cảnh báo; `pre-push` chạy typecheck và 49 test, thoát 0.
  - Commit: `chore: add git hooks and commitlint (spec 000)` (commit này đi qua hook thật)

## R7 — CI

- [x] **T9.1** `.github/workflows/ci.yml`: chạy khi có `pull_request` và khi `push` vào `main`; `concurrency` hủy lần chạy cũ; job `checks`: `pnpm/action-setup` → `setup-node` (`.nvmrc`, cache pnpm) → `pnpm install --frozen-lockfile` → lint → typecheck → test → `pnpm --filter web build`.
  - Commit: `ci: add ci workflow (spec 000)`
- [x] **T9.2** Job `secrets` dùng `gitleaks/gitleaks-action` với `fetch-depth: 0` (Q7).
  - Commit: `ci: add gitleaks secret scan (spec 000)`
- [x] **T9.3** **Hỏi người dùng trước**, rồi push `main` và `feat/000-scaffold`, mở PR thử. CI phải xanh. Trên nhánh tạm, thêm một chuỗi giả dạng API key, mở PR: gitleaks phải fail. Đóng PR đó và xóa nhánh tạm.
  - Không có commit trên nhánh chính.
  - Kết quả (2026-12-13): người dùng cho phép push và tự mở PR (máy chưa có GitHub CLI).
    - PR #1 và #3 (`feat/000-scaffold` → `main`): CI xanh, đã merge; CI trên `main` sau merge cũng xanh.
    - PR #2 (`test/gitleaks-probe` → `main`): ở commit `4a366d5` (thêm `gitleaks-probe.txt` có khóa giả dạng `API_KEY="..."`), job **Secret scan** fail ở bước gitleaks, job lint/typecheck/test/build vẫn xanh.
    - Khác kế hoạch: người dùng thêm commit `f82d88c` xóa file khóa giả rồi merge PR #2 vào `main` thay vì đóng. Cây thư mục của `main` không đổi so với `005420a`, nhưng khóa giả còn trong lịch sử `main`. Không sửa lịch sử (AGENTS.md mục 7). Đã xóa nhánh `test/gitleaks-probe` ở remote và ở máy.

## R8 — Workflow job theo lịch

- [x] **T10.1** `.github/workflows/jobs.yml`: `workflow_dispatch` với input `job` dạng `choice` (4 job); khối `schedule` để trong comment theo bảng cron ở plan 3.11; job `resolve` đổi chuỗi cron (khi lịch được bật) hoặc input thành tên job; job `run` có `concurrency: job-<tên job>` với `cancel-in-progress: false` và gọi `pnpm --silent --filter worker job:<tên>`. Đã chạy thử script `resolve` với cả 7 trường hợp trên máy.
  - Commit: `ci: add scheduled jobs workflow skeleton (spec 000)`
- [x] **T10.2** Kiểm tra `workflow_dispatch` chạy được. GitHub chỉ hiện workflow này sau khi file đã có trên nhánh mặc định, nên bước này làm sau khi PR được merge. Hỏi người dùng trước khi chạy.
  - Kết quả (2026-12-13): người dùng bấm *Run workflow* với job `scan-trending` trên `main` (`99f545e`). Run `49112921294` thành công: job `Resolve job` và `Run scan-trending` (gồm `pnpm install --frozen-lockfile` và `Run worker job`) đều xanh. Log CI cần đăng nhập mới tải được nên chưa đọc dòng JSON trên CI; job thoát 0, dòng JSON đã kiểm tra ở máy (T6.2, T11.1).

## R12 — Tài liệu và file gốc

- [x] **T11.1** `.env.example`: đủ 11 biến của R9, để trống, có comment. `README.md`: giới thiệu, yêu cầu môi trường (Node 26, pnpm 12), các bước chạy local, danh sách lệnh, link tới `docs/` và `AGENTS.md`.
  - Kiểm tra: làm theo README từ một bản clone sạch trong thư mục tạm, chạy được trong 10 phút.
  - Kết quả (2026-12-13): clone sạch → `pnpm install` → lint → typecheck → test → build web → `job:scan-trending` đều pass trong 107 giây (cài gói mất 75 giây).
  - Commit: `docs: add readme and env example (spec 000)`
- [x] **T11.2** `AGENTS.md` mục 4: đổi dòng "Pipeline thu thập" theo ADR-002 (đã chấp nhận); thêm `packages/tsconfig`, `packages/eslint-config` vào sơ đồ thư mục.
  - Commit: `docs: update agents stack for adr-002 (spec 000)`
- [x] **T11.3** Rà lại toàn bộ tiêu chí nghiệm thu ở spec mục 5, đánh dấu từng mục. Viết ghi chú bàn giao cuối phiên.
  - Spec đã duyệt nên không đánh dấu trực tiếp trong `spec.md`. Kết quả rà soát ghi ở bảng *Nghiệm thu Spec 000* dưới đây.

## Bổ sung `packages/format` (người dùng sửa spec R1, R4 ngày 2026-12-13)

Người dùng chốt vấn đề ngoài phạm vi về vị trí `format.ts`: module định dạng dùng chung là package `@htr/format`. Người dùng đã sửa AGENTS.md, Spec 000 (R1, R4), `docs/architecture/overview.md`, `docs/design/tokens.md` và xác nhận Spec 000 vẫn ở trạng thái đã duyệt.

- [x] **T12.1** Đưa bản sửa của người dùng vào repo: chép `overview.md`, `spec.md`, `tokens.md` từ thư mục gốc vào đúng vị trí rồi xóa bản ở gốc; giữ dòng trạng thái spec là "Đã duyệt (2026-12-13)". AGENTS.md giữ phần `packages/format` mới và khôi phục 3 dòng của T11.2 (dòng pipeline theo ADR-002, `packages/tsconfig`, `packages/eslint-config`) do bản sửa dựa trên AGENTS.md cũ.
  - Commit: `docs: add packages/format to architecture docs (spec 000)`
- [x] **T12.2** Khung `packages/format` (`@htr/format`) giống các package ở T1.3: `package.json` không có `dependencies`, `tsconfig.json`, `src/index.ts` chỉ export hằng tên package, `src/index.test.ts`. Thêm scope `format` vào `commitlint.config.js`. Rule dependency-cruiser `format-no-dependencies`: mã nguồn của `packages/format` (trừ file test) chỉ được import file trong chính nó, nên mọi package nội bộ, gói npm hay module Node đều bị chặn (R4).
  - Kiểm tra: lint, typecheck, test pass. Thêm tạm import `@htr/core` và import `zod` vào `packages/format/src/index.ts` thì `pnpm lint` fail, rồi bỏ đi.
  - Kết quả (2026-12-13): lint (51 module), typecheck, test (10 file, 50 test) pass. Thêm tạm `@htr/core`, `zod`, `node:fs` thì dependency-cruiser báo 3 lỗi `format-no-dependencies` và `pnpm lint` thoát mã 3; đã trả file về như cũ.
  - Commit: `chore(format): scaffold format package (spec 000)`

## Chốt các vấn đề ngoài phạm vi còn lại (2026-12-13)

Người dùng giao agent tự chọn tên bảng RSS và nơi kiểm tra quota, và yêu cầu thêm rule lint cấm lấy giờ hiện tại trong core.

- [x] **T12.3** Thống nhất tài liệu:
  - Tên bảng RSS là `niche_rss_feeds`, vì `docs/architecture/data-model.md` và Spec 001 (đã duyệt) đều dùng tên này. Sửa sơ đồ ở PRD mục 7 (`docs/product/prd-mvp.md`, người dùng cho phép).
  - Kiểm tra quota chia hai lớp, ghi vào bảng package ở `docs/architecture/overview.md`: `packages/core` kiểm tra lúc chạy (`getQuotaDate`, `canSpend`, `canSearchKeyword`, đúng Spec 001); `packages/config` chỉ ước tính ngân sách quota của từ khóa `high` khi nạp cấu hình ngách (BR-103, Spec 000 R9).
  - Commit: `docs: settle rss table name and quota check placement (spec 000)`
- [x] **T12.4** ESLint cho `packages/core/**`: `no-restricted-syntax` cấm `new Date()` không tham số, `Date()` và `Date.now()` (AGENTS.md mục 5). Vẫn cho phép `new Date(value)` để dựng ngày từ dữ liệu.
  - Kiểm tra: lint, typecheck, test pass. Thêm tạm `new Date()` và `Date.now()` vào `packages/core/src/index.ts` thì `pnpm lint` fail; `new Date('2026-01-01T00:00:00Z')` vẫn qua.
  - Kết quả (2026-12-13): thêm tạm `new Date()`, `Date.now()`, `Date()` thì ESLint báo 3 lỗi `no-restricted-syntax` và thoát mã 1; `new Date('2026-01-01T00:00:00Z')` không bị báo. Đã trả file về như cũ.
  - Commit: `chore(core): forbid reading the clock in core (spec 000)`
- [x] **T12.5** `.gitleaksignore` ở gốc, ghi fingerprint `4a366d5547606a2fccf4a4c0430c790182cdabdf:gitleaks-probe.txt:generic-api-key:2` của khóa giả mà PR #2 đưa vào lịch sử `main` (người dùng yêu cầu). gitleaks-action tự đọc file này ở gốc repo.
  - Kiểm tra: chưa kiểm tra được bằng chạy thật. CI trên PR và push chỉ quét commit mới nên không chạm tới `4a366d5`. Muốn kiểm tra thì chạy `gitleaks git` quét toàn bộ lịch sử: có file này thì không báo lỗi, bỏ file thì báo đúng 1 lỗi `generic-api-key`. Fingerprint dựng theo định dạng `<commit>:<file>:<rule-id>:<dòng>` của gitleaks.
  - Commit: `ci: ignore fake gitleaks probe key in history (spec 000)`

## Nghiệm thu Spec 000 (rà ngày 2026-12-13)

| Tiêu chí (spec mục 5) | Trạng thái | Bằng chứng |
|---|---|---|
| Clone sạch, `pnpm install` không lỗi | Đạt | T11.1 |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` pass | Đạt | Chạy lại sau T11.2: lint (49 module), typecheck, 49 test |
| `pnpm test:e2e` pass ở máy local | Đạt | T7.4: 4 test (desktop, mobile-375) |
| `pnpm --filter web build` thành công | Đạt | T7.3, T11.1 |
| `job:scan-trending` in đúng một dòng JSON, thoát 0 | Đạt | T6.x, T11.1 |
| Tên job sai thì thoát mã khác 0 | Đạt | Thoát 2, kèm danh sách job hợp lệ |
| Thử vi phạm: `any` → lint fail | Đạt | T4.3 (nhánh tạm `tmp/guardrail-check`, đã xóa) |
| Thử vi phạm: import `@supabase/supabase-js` vào core → lint fail | Đạt | T4.3 |
| Thử vi phạm: commit `update stuff` bị chặn | Đạt | T8.1 |
| Thử vi phạm: chuỗi giống API key → gitleaks trên CI fail | Đạt | T9.3: PR #2, job Secret scan fail ở commit `4a366d5` |
| Test `packages/config`: seed hợp lệ | Đạt | `niche-config-loader.test.ts` (BR-601) |
| Slug trùng → lỗi | Đạt | `niche-config.test.ts` (BR-603) |
| Slug không phải kebab-case → lỗi | Đạt | `niche-config.test.ts`, 6 trường hợp (BR-603) |
| Thiếu ngách `trending` → lỗi | Đạt | `niche-config.test.ts` |
| 4 từ khóa `high` → lỗi (BR-103) | Đạt | `niche-config.test.ts` |
| Vượt ngân sách quota → lỗi | Đạt | `niche-config.test.ts` (BR-103) |
| `instant ≤ digest` → lỗi | Đạt | `niche-config.test.ts` (BR-205) |
| Thiếu biến bắt buộc → lỗi có tên, không có giá trị (BR-503) | Đạt | `env.test.ts` |
| CI chạy xanh trên PR thử | Đạt | T9.3: PR #1, #3 và `main` sau merge |
| `jobs.yml` chạy bằng `workflow_dispatch`, `schedule` tắt | Đạt | T10.1 (lịch tắt), T10.2 (run `49112921294` xanh) |
| README đủ để chạy trong 10 phút | Đạt | T11.1: 107 giây |
| AGENTS.md mục 4 đã cập nhật | Đạt | T11.2 |

---

## Ghi chú bàn giao — 2026-12-13 — Claude Code

- **Đã xong:**
  - Sắp xếp tài liệu vào `docs/`, `specs/`, `config/seed/` từ `hot-topic-radar-docs_1.zip`; xóa bản sao phẳng ở gốc và hai file zip (người dùng xác nhận).
  - Ghi trạng thái: ADR-002 đã chấp nhận, Spec 000 và Spec 001 đã duyệt, plan đã duyệt.
  - Cài Node 26.15.0 LTS (winget, thay Node 24.13) và pnpm 12.29.0 (npm global) theo yêu cầu người dùng. npm cảnh báo bỏ qua install script của gói `pnpm` (`allowScripts`), nhưng `pnpm --version` vẫn chạy bình thường.
  - `git init`, một commit đầu trên `main` (Q2), thêm remote `origin` và push khi người dùng cho phép (Q6). Mọi task còn lại commit trên nhánh `feat/000-scaffold`.
  - Toàn bộ task của Spec 000, kể cả T9.3 và T10.2. Mọi tiêu chí trong bảng *Nghiệm thu Spec 000* đều đạt.
  - T12.1, T12.2: thêm `packages/format` theo bản sửa spec R1, R4 của người dùng.
  - T12.3, T12.4: chốt tên bảng `niche_rss_feeds`, nơi kiểm tra quota, rule cấm đọc đồng hồ trong core.
- **Đang dở:** không có. Commit T12.5 nằm trên `feat/000-scaffold` (đã fast-forward theo `main` sau PR #4), cần một PR nữa để vào `main`.
- **Lưu ý kỹ thuật cho agent sau:**
  - Máy chưa có GitHub CLI. Repo public nên đọc được trạng thái PR và run qua `https://api.github.com/repos/hoanggiakz/News-Predic/...` không cần đăng nhập, nhưng tải log run, mở PR hay chạy `workflow_dispatch` thì cần người dùng làm.
  - Lịch sử `main` có commit `4a366d5` chứa khóa giả `gitleaks-probe.txt` (PR #2 được merge). gitleaks trên PR và push chỉ quét các commit mới nên CI không bị ảnh hưởng. `.gitleaksignore` (T12.5) bỏ qua khóa này khi quét toàn bộ lịch sử, nhưng fingerprint chưa được kiểm tra bằng chạy thật.
  - TypeScript ghim `~6.0.3`. Bản 7.x chưa dùng được vì `typescript-eslint` 8.75 và `eslint-config-next` 16.5.1 yêu cầu `<6.1.0`.
  - pnpm 12 dùng khóa `allowBuilds` trong `pnpm-workspace.yaml`. Gói có build script mà chưa khai báo thì `pnpm install` báo `ERR_PNPM_IGNORED_BUILDS`. Hiện chỉ cho phép `esbuild`; `sharp` và `unrs-resolver` để `false`.
  - `next dev` tự sinh `apps/web/AGENTS.md`. Đã tắt bằng `agentRules: false` và `experimental.agentUpgrade: false` trong `next.config.ts`. Đừng bật lại, AGENTS.md gốc là nguồn duy nhất.
  - shadcn khởi tạo với preset `base-nova` (dùng Base UI, không dùng Radix). Component mới thêm bằng `pnpm dlx shadcn add` trong `apps/web`.
  - `.github/modernize/` do một extension VS Code tạo ra, không thuộc dự án. Chỉ được bỏ qua trong ESLint và Prettier, không sửa nội dung.
  - `packages/db/supabase/` do Supabase CLI sinh (CLI tạo `config.jsonc`, không phải `config.toml`), đã bỏ qua trong Prettier. Khi `supabase init` chạy, CLI có gợi ý bật local stack thử nghiệm. Tôi không bật; nếu cần thì hỏi người dùng ở Spec 001.
  - `apps/web` chưa có unit test Vitest vì chưa có logic; Playwright đã bao phủ trang chủ. Project `apps/web` trong Vitest hiện không có file test nào và `pnpm test` vẫn pass (10 file test, tất cả ở `packages/` và `apps/worker`).
  - Chưa thêm `transpilePackages` vào `next.config.ts` vì web chưa import gói `@htr/*` nào. Khi web bắt đầu dùng `@htr/config` thì cần thêm.
  - Hook `pre-push` chạy `pnpm typecheck && pnpm test`, mất khoảng 30 giây.
  - `pnpm install` báo "unmet peer eslint" vì `eslint-plugin-import`, `eslint-plugin-jsx-a11y`, `eslint-plugin-react` (kéo theo bởi `eslint-config-next` 16.5.1) chưa khai báo hỗ trợ ESLint 10. Cảnh báo có từ T7.1, lint vẫn chạy đúng. Không tự hạ ESLint.
  - `packages/format` chỉ có rule dependency-cruiser, chưa có rule ESLint riêng như `packages/core`.
- **Vấn đề phát hiện ngoài phạm vi:**
  - ~~Vị trí module định dạng dùng chung (`apps/web/lib/format.ts`)~~: người dùng đã chốt là `packages/format` (T12.1, T12.2).
  - ~~Tên bảng nguồn RSS không thống nhất~~: chốt `niche_rss_feeds` (T12.3).
  - ~~Nơi kiểm tra quota~~: core kiểm tra lúc chạy, config ước tính ngân sách khi nạp cấu hình (T12.3).
  - ~~Rule lint cấm lấy giờ hiện tại trong core~~: đã thêm (T12.4).
- **Câu hỏi cho người dùng:**
  - Mở PR `feat/000-scaffold` → `main` cho commit T12.5.
  - Có cho phép chạy gitleaks trên máy (bản binary chính thức hoặc image Docker) để kiểm tra fingerprint trong `.gitleaksignore` không?
