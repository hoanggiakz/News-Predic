# Plan — Spec 000 Scaffold

- **Trạng thái:** Đã duyệt (2026-12-13)
- **Ngày:** 2026-12-13
- **Người viết:** Claude Code
- **Spec:** [spec.md](./spec.md) · **Tasks:** [tasks.md](./tasks.md)

> Plan và toàn bộ quyết định ở mục 7 đã được duyệt ngày 2026-12-13.

## 1. Điều kiện trước khi bắt đầu

| # | Điều kiện | Hiện trạng |
|---|---|---|
| P1 | Spec 000 được duyệt | ✅ Đã duyệt 2026-12-13 |
| P2 | ADR-002 được chấp nhận (spec ghi rõ đây là điều kiện bắt buộc) | ✅ Đã chấp nhận 2026-12-13 |
| P3 | Repo có cấu trúc thư mục đúng | ✅ Đã giải nén zip vào `docs/{product,adr,architecture,design}/`, `specs/000-scaffold/`, `specs/001-youtube-source/`, `config/seed/`. Các bản sao phẳng ở gốc và hai file zip đã được xóa (người dùng xác nhận 2026-12-13) |
| P4 | Thư mục là git repo, có nhánh `main` làm gốc | Chưa `git init`. Husky (R6) và CI (R7) đều cần git |

## 2. Hiện trạng môi trường

- Đã kiểm tra trên nodejs.org (2026-12-13): Node 26 "Lithium" là LTS *active* từ 2026-10-28, bản mới nhất `v26.15.0`. Node 24 đã sang *maintenance* từ 2026-10-20.
- Đã cài (2026-12-13): Node `v26.15.0` qua winget (`OpenJS.NodeJS.LTS`, thay cho Node 24.13), npm `11.21.3`, pnpm `12.29.0` cài bằng `npm i -g pnpm`, git `2.52`. Node 26 không còn đi kèm corepack.
- `.nvmrc` ghi `26`. `engines.node` ghi `>=26`. `packageManager` ghi `pnpm@12.29.0`.

## 3. Quyết định kỹ thuật đề xuất

### 3.1 Bố cục monorepo (R1)
- `pnpm-workspace.yaml` gồm `apps/*` và `packages/*`.
- Tên package: `@htr/web`, `@htr/worker`, `@htr/core`, `@htr/sources`, `@htr/ai`, `@htr/bot`, `@htr/db`, `@htr/config`, `@htr/tsconfig`, `@htr/eslint-config`. Lệnh `pnpm --filter worker …` và `pnpm --filter web …` trong spec vẫn chạy được vì pnpm cho phép bỏ phần scope khi lọc.
- **Package nội bộ không có bước build**: `exports` trỏ thẳng vào `src/index.ts`. Next.js dùng `transpilePackages`, worker chạy bằng `tsx`. Cách này bớt được một lớp build và watch cho MVP.
- Các package nghiệp vụ (`core`, `sources`, `ai`, `bot`, `db`) chỉ có `src/index.ts` export một hằng tên package và một test mẫu, không có logic.
- `pnpm-workspace.yaml` khai báo danh sách gói được phép chạy build script, vì từ pnpm 10 postinstall bị chặn mặc định. Danh sách gồm các gói cần tải binary: `supabase`, `esbuild`, có thể thêm `sharp` nếu Next cần. Tên khóa cấu hình đã đổi qua các bản pnpm, nên sẽ kiểm tra theo tài liệu pnpm 12 trước khi ghi.

### 3.2 TypeScript (R2)
- `packages/tsconfig/base.json`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`, `module/moduleResolution: "Bundler"` (hoặc `NodeNext` cho worker nếu tsx yêu cầu), `skipLibCheck: true`, `isolatedModules`, `verbatimModuleSyntax`.
- Thêm `nextjs.json` cho `apps/web` (kế thừa base, cộng plugin `next`).
- `pnpm typecheck` = `pnpm -r --parallel typecheck`, mỗi package chạy `tsc --noEmit`.

### 3.3 Lint và format (R3)
- `packages/eslint-config`: flat config, dùng `typescript-eslint` ở chế độ `recommendedTypeChecked` với `parserOptions.projectService: true`, cộng `eslint-config-prettier`.
- Rule:
  - `@typescript-eslint/no-explicit-any: error`
  - `@typescript-eslint/ban-ts-comment`: cấm `ts-ignore`; cho phép `ts-expect-error` với điều kiện có mô tả (`allow-with-description`)
  - `@typescript-eslint/no-floating-promises: error`
  - `no-console: error` cho toàn repo; ghi đè thành `off` riêng trong `apps/worker`
- `apps/web` dùng thêm cấu hình ESLint của Next (`eslint-config-next`) theo hướng dẫn chính thức. Xem Q5.
- Script gốc: `lint` = `eslint . && prettier --check . && depcruise …` (xem 3.4).

### 3.4 Ranh giới phụ thuộc (R4): dùng hai lớp chặn
1. **ESLint**, áp riêng cho `packages/core/**`:
   - `no-restricted-imports`: cấm `@htr/*`, `@supabase/*`, `grammy`, `node:http`, `node:https`, `node:net`, `undici`, `axios`, `pg`, các SDK LLM (`openai`, `@anthropic-ai/*`, `@google/genai`…).
   - `no-restricted-globals`: cấm `fetch`, `XMLHttpRequest`, `WebSocket`. **dependency-cruiser không bắt được `fetch` vì `fetch` là biến toàn cục, không phải import**, nên phải chặn bằng ESLint.
2. **dependency-cruiser** (`.dependency-cruiser.cjs` ở gốc), chạy trong `pnpm lint`:
   - `no-circular`
   - `packages/**` không được import `apps/**`
   - `packages/core/**` không được import package workspace nào khác, cũng không import các module mạng hay DB ở trên (trùng với lớp ESLint để chặn chắc hơn, kể cả khi gói chưa được cài).

### 3.5 Test (R5)
- `vitest.config.ts` ở gốc dùng `test.projects` trỏ tới từng package (cơ chế `workspace` cũ đã bị deprecate). Bật coverage `v8`, chưa đặt ngưỡng.
- Test đặt cạnh file nguồn: `*.test.ts`. Fixture nằm trong `<package>/tests/fixtures/`.
- Playwright đặt trong `apps/web/e2e/*.spec.ts`, loại khỏi Vitest. `webServer` chạy `next dev`, chỉ dùng Chromium. Script gốc `test:e2e` = `pnpm --filter web test:e2e`.

### 3.6 `packages/config` (R9)
**Biến môi trường** (`src/env.ts`):
- Một bảng khai báo biến (registry): tên, schema Zod, danh sách app dùng (`web` | `web-server` | `worker`), cờ `required` (trong spec này đều là `false`).
- `loadEnv(app, source = process.env, options?)` chỉ lấy các biến thuộc `app`. `options.required` cho phép test ép một biến thành bắt buộc, để kiểm thử tiêu chí "thiếu biến bắt buộc".
- Khi lỗi, **tự dựng thông báo từ `issue.path`** (tên biến và loại lỗi: thiếu, sai định dạng). Không dùng thẳng `issue.message` của Zod và không bao giờ đưa giá trị vào thông báo. Có comment `// BR-503`.
- `APP_TIMEZONE` mặc định là `Asia/Ho_Chi_Minh` và được kiểm tra là múi giờ IANA hợp lệ qua `Intl`.

**Cấu hình ngách** (`src/niche-config.ts`):
- Schema Zod khớp đúng cấu trúc hiện có của `niches.yaml`: `version`, `defaults{thresholds, relevanceMin, excludeKeywords}`, `niches[]{slug, name, enabled, youtube.categoryIds, keywords[]{term, priority}, excludeKeywords, rss[]{name,url}, thresholds?}`.
- **Schema được export riêng, không gắn với việc đọc file.** Màn hình S5 (`docs/design/screens.md`) validate form sửa ngách bằng chính schema này. Vì vậy tách ba lớp: schema cho một ngách (`nicheSchema`), schema cho cả file (`nicheConfigSchema`), và `loadNicheConfig` chỉ lo đọc YAML rồi gọi schema. Mã nguồn schema không import `node:fs`, để dùng được trong trình duyệt.
- Các kiểm tra thêm bằng `superRefine`, mỗi kiểm tra ghi mã BR trong comment:
  - slug là kebab-case và không trùng (BR-603)
  - có đúng một ngách `trending`
  - mỗi ngách có tối đa 3 từ khóa `high` (BR-103)
  - tổng ngân sách quota không vượt ngưỡng (BR-103). Xem Q3 về hằng số và Q4 về cách tính
  - `rss[].url` là URL `https`
  - `instant > digest`, kiểm tra trên cả `defaults` và ngưỡng hiệu lực của từng ngách (ngưỡng riêng gộp với mặc định)
- `loadNicheConfig(path)`: đọc file bằng `yaml.parseDocument` kèm `LineCounter`. Khi Zod báo lỗi, ánh xạ `issue.path` về node YAML để có số dòng. Thông báo dạng `niches[2].slug (dòng 34): …`.
- Test BR-xxx dùng các file YAML hỏng trong `tests/fixtures/`, cộng một test đọc chính file `config/seed/niches.yaml`.

### 3.7 `apps/worker` (R11)
- `src/cli.ts` nhận tên job từ `argv`. Danh sách job hợp lệ là một mảng hằng.
- Phân tích tham số trả về `{ job, flags }` thay vì chỉ tên job, để Spec 001 thêm cờ `--dry-run` mà không phải viết lại CLI. Dùng `node:util` `parseArgs`, không thêm dependency. Spec này chưa khai báo cờ nào; cờ lạ thì báo lỗi và thoát mã khác 0.
- Khi khởi động: gọi `loadNicheConfig` (đường dẫn tính từ vị trí file worker lên gốc repo). Nếu lỗi: ghi một dòng JSON lỗi ra stderr và thoát mã 1.
- Job hợp lệ: ghi **đúng một dòng** JSON ra stdout `{"job","status":"noop","startedAt","durationMs"}` rồi thoát mã 0. Tên job sai: ghi danh sách job hợp lệ ra stderr và thoát mã khác 0.
- Script: `job:scan-trending`, `job:scan-niche`, `job:send-digest`, `job:cleanup`, tất cả gọi `tsx src/cli.ts <job>`.
- Phần phân tích tham số và tạo log tách thành hàm thuần để test bằng Vitest, không cần spawn tiến trình.
- Lưu ý: khi chạy qua pnpm, pnpm tự in một dòng banner `> @htr/worker …`. Tiêu chí "đúng một dòng JSON" được hiểu là output của tiến trình worker. Workflow dùng `pnpm --silent`.

### 3.8 `apps/web` (R10)
- Khởi tạo bằng `create-next-app` (App Router, TS, Tailwind, ESLint, không có `src/`) rồi `shadcn init` và `shadcn add button`, đều ở phiên bản hiện hành. Sau đó chỉnh lại cho khớp tsconfig và eslint-config dùng chung.
- **Tailwind v4 cấu hình bằng CSS** (khối `@theme` trong `app/globals.css`), không còn `tailwind.config.js`. Chỗ dành cho design token chính là khối `@theme` đó, kèm comment trỏ tới `docs/design/tokens.md` (file đã có). Spec này **vẫn giữ token mặc định** của shadcn/Tailwind, chưa áp màu, font Be Vietnam Pro hay thang chữ của dự án, vì spec ghi "design token chi tiết" nằm ngoài phạm vi.
- Chuỗi hiển thị đặt trong `apps/web/lib/messages/vi.ts`. Trang `/` chỉ đọc từ file này.
- `next.config.ts`: `transpilePackages` cho các package `@htr/*` mà web dùng (hiện chưa dùng cái nào).

### 3.9 `packages/db` (R1, mục 11)
- `supabase` CLI là devDependency. Chạy `supabase init` để tạo `supabase/config.toml` và `supabase/migrations/.gitkeep`. Không tạo bảng nào.

### 3.10 Git hooks (R6)
- Husky v9: `pre-commit` → `lint-staged` (ESLint `--fix` và Prettier trên file thay đổi); `commit-msg` → `commitlint`; `pre-push` → `pnpm typecheck && pnpm test`.
- `commitlint.config.ts`: `@commitlint/config-conventional`, `scope-enum` ở mức cảnh báo với các scope gợi ý (`web, worker, core, sources, ai, bot, db, config, docs, ci`). Spec ghi "gợi ý" nên không đặt ở mức chặn.

### 3.11 CI (R7) và job theo lịch (R8)
**`ci.yml`**: chạy khi có `pull_request` và khi `push` vào `main`. Dùng `concurrency: ci-${{ github.ref }}` với `cancel-in-progress`.
- Job `checks`: checkout → `pnpm/action-setup` → `setup-node` (đọc `.nvmrc`, cache pnpm) → `pnpm install --frozen-lockfile` → lint → typecheck → test → `pnpm --filter web build`.
- Job `secrets`: gitleaks quét toàn bộ lịch sử (`fetch-depth: 0`). Xem Q7.

**`jobs.yml`**: có `workflow_dispatch` với input `job` dạng `choice` gồm 4 job. Khối `schedule` để ở trạng thái comment. Cron đề xuất (theo UTC, lệch khỏi phút 0):

| Job | Cron (UTC) | Giờ Việt Nam |
|---|---|---|
| scan-trending | `17 */2 * * *` | mỗi 2 giờ, phút 17 |
| scan-niche | `37 */4 * * *` | mỗi 4 giờ, phút 37 |
| send-digest | `7 1 * * *`, `7 13 * * *` | 08:07, 20:07 |
| cleanup | `47 19 * * *` | 02:47 |

- `concurrency: job-<tên job>`, `cancel-in-progress: false` để không chạy chồng và cũng không hủy lần đang chạy.
- Spec chỉ bắt buộc lệch phút cho `send-digest`. Phút lệch của các job còn lại là đề xuất của tôi.

### 3.12 File gốc và tài liệu (R12)
- `README.md`, `.env.example` (đủ 11 biến ở R9, để trống, có comment), `.gitignore`, `.editorconfig`, `.nvmrc`, `.prettierrc`, `.prettierignore`.
- **Đề xuất thêm `.gitattributes` (`* text=auto eol=lf`)**: trên Windows, git có thể chuyển file sang CRLF khiến `prettier --check` fail. File này không có trong danh sách R12. Xem Q8.
- `AGENTS.md` mục 4: `apps/worker` đã có sẵn. Chỉ cần sửa dòng "Pipeline thu thập" thành "Worker TypeScript + GitHub Actions (ADR-002, đã chấp nhận)" và thêm `packages/tsconfig`, `packages/eslint-config` vào sơ đồ thư mục.

## 4. Danh sách file sẽ tạo hoặc đổi

```
(đã xong)    giải nén zip vào docs/, specs/, config/seed/; cập nhật trạng thái ADR-002,
             docs/adr/README.md, spec 000, spec 001; xóa bản sao phẳng ở gốc và hai file zip
(sửa)        AGENTS.md (mục 4), docs/product/glossary.md (thêm `job`, Q10)
(mới, gốc)   package.json, pnpm-workspace.yaml, pnpm-lock.yaml, tsconfig.json, eslint.config.js,
             .dependency-cruiser.cjs, vitest.config.ts, commitlint.config.ts, .lintstagedrc.json,
             .prettierrc, .prettierignore, .editorconfig, .gitignore, .gitattributes, .nvmrc,
             .env.example, README.md, .husky/{pre-commit,commit-msg,pre-push}
(mới, CI)    .github/workflows/ci.yml, .github/workflows/jobs.yml
(mới)        packages/tsconfig/{package.json, base.json, nextjs.json}
             packages/eslint-config/{package.json, index.js}
             packages/config/{package.json, tsconfig.json, src/index.ts, src/env.ts, src/env.test.ts,
                              src/niche-config.ts, src/niche-config.test.ts, tests/fixtures/*.yaml}
             packages/{core,sources,ai,bot}/{package.json, tsconfig.json, src/index.ts, src/index.test.ts}
             packages/db/{…như trên…, supabase/config.toml, supabase/migrations/.gitkeep}
             apps/worker/{package.json, tsconfig.json, src/cli.ts, src/jobs.ts, src/jobs.test.ts, src/log.ts}
             apps/web/{khung create-next-app + shadcn, lib/messages/vi.ts, app/page.tsx,
                       components/ui/button.tsx, playwright.config.ts, e2e/home.spec.ts}
```

## 5. Thứ tự làm (theo mục 6 của spec)

0. Tiền đề: `git init`, một commit khởi đầu `docs: import initial project docs` trên `main` chứa toàn bộ tài liệu hiện có (Q2), rồi tạo nhánh `feat/000-scaffold`
1. R1 monorepo + R2 TypeScript
2. R3 lint/format
3. R5 test (Vitest + test mẫu từng package)
4. R4 ranh giới (ESLint + dependency-cruiser), kèm thử vi phạm ngay
5. R9 `packages/config` (env, niche schema, loader, test BR)
6. R11 worker
7. R10 web + Playwright
8. R6 git hooks
9. R7 CI
10. R8 jobs.yml
11. R12 README, `.env.example`, cập nhật AGENTS.md

Mỗi bước là một commit Conventional Commits (ví dụ `feat(config): add niche config schema (spec 000, BR-103, BR-603)`). Từ bước 8 trở đi, commit đi qua hook thật.

## 6. Cách kiểm tra

| Tiêu chí | Cách kiểm tra |
|---|---|
| install/lint/typecheck/test/build | Chạy lệnh trên máy, rồi để CI chạy lại |
| Worker một dòng JSON, mã thoát | Unit test cho hàm thuần, cộng chạy tay `pnpm --filter worker job:scan-trending` và một tên job sai |
| Thử vi phạm: `any`, import supabase vào core, commit message sai | Làm trên nhánh tạm `tmp/guardrail-check`, ghi kết quả, xóa nhánh |
| gitleaks | PR thử chứa chuỗi giả dạng API key trên nhánh tạm (cần remote GitHub, xem Q6) |
| Test config | Test 8 trường hợp ở mục 5 của spec, tên test chứa mã BR khi có |
| E2E | `pnpm test:e2e` trên máy (không chạy trong CI hay pre-commit, theo spec) |

## 7. Câu hỏi và quyết định

Người dùng đã duyệt toàn bộ đề xuất dưới đây ngày 2026-12-13. Cột bên phải là quyết định áp dụng.

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Node: dùng LTS đang active (khả năng là **26**, cần cài thêm) hay giữ **24** đang có trên máy? Từ Node 25, corepack không còn đi kèm Node, nên pnpm sẽ cài bằng `npm i -g pnpm` hoặc bản standalone. | Node 26 đúng như spec yêu cầu, cài pnpm bằng npm |
| Q2 | Repo chưa có git. Lần commit đầu cần có `main` làm gốc, nhưng AGENTS.md cấm commit thẳng vào `main`. Ai tạo commit đầu? | Bạn cho phép tôi tạo **một** commit khởi đầu `docs: import initial project docs` trên `main` (chỉ chứa tài liệu sau khi sắp xếp lại), rồi mọi việc khác làm trên `feat/000-scaffold` |
| Q3 | BR-103 ghi "2 lần/ngày" là giá trị cấu hình. Quota ngày 10.000 và tỷ lệ 50% cũng là ngưỡng. Nhưng spec yêu cầu giữ nguyên cấu trúc `niches.yaml`, nên không có chỗ khai báo các giá trị này trong file. | Đặt thành hằng có tên, export từ `packages/config` (`YOUTUBE_DAILY_QUOTA_UNITS`, `SEARCH_LIST_COST_UNITS`, `MAX_SEARCHES_PER_KEYWORD_PER_DAY`, `MAX_SEARCH_QUOTA_SHARE = 0.5`). Hàm kiểm tra nhận các giá trị này qua tham số. Hướng này khớp với Spec 001 R3, nơi `dailyLimit`, `stopThreshold`, `maxSearchesPerKeywordPerDay` được ghi là "lấy từ config, mặc định theo BR". Khi đó Spec 001 chỉ cần chuyển hằng thành giá trị config, không phải đổi chữ ký hàm |
| Q4 | Khi tính tổng ngân sách quota, có tính các ngách `enabled: false` không? | Chỉ tính ngách đang bật. Giới hạn 3 từ khóa `high` thì áp dụng cho mọi ngách |
| Q5 | Danh sách dependency ở mục 4 của spec chưa có `@eslint/js` (bộ rule gợi ý cơ bản trong hướng dẫn của typescript-eslint) và chưa ghi rõ `eslint-config-next`. | Cho phép cả hai. `eslint-config-next` có thể coi là "gói đi kèm Next.js", còn `@eslint/js` thì cần bạn duyệt |
| Q6 | Đã có repo GitHub (remote) chưa? Tiêu chí "CI xanh trên PR thử" và "gitleaks fail" cần có remote. | Remote: `https://github.com/hoanggiakz/News-Predic.git`. Agent thêm remote `origin` ở bước 0 nhưng **không tự push**: mỗi lần push hay mở PR đều hỏi người dùng trước |
| Q7 | `gitleaks/gitleaks-action` cần license nếu repo thuộc một organization, còn tài khoản cá nhân thì miễn phí. | Repo thuộc tài khoản cá nhân, nên dùng `gitleaks/gitleaks-action` |
| Q8 | Có thêm `.gitattributes` (LF) không? File này nằm ngoài danh sách R12 nhưng cần để `prettier --check` không fail trên Windows. | Có |
| Q9 | AGENTS.md mục 9 có `pnpm dev`, `pnpm db:migrate`, `pnpm eval`. Spec 000 không nhắc đến hai lệnh sau. | Spec này tạo `dev`, `lint`, `typecheck`, `test`, `test:e2e`. Để `db:migrate` cho spec 001 (khi đã link Supabase) và `eval` cho spec 005. Spec 001 đã tự thêm `db:seed` và `db:types`, nên gom các lệnh DB vào Spec 001 là hợp lý |
| Q10 | "Job" và tên các job (`scan-trending`…) là khái niệm mới, chưa có trong glossary (AGENTS.md quy tắc 3). Nhưng `docs/product/` chỉ được sửa khi task yêu cầu rõ. | Cho phép thêm một dòng `job` vào glossary trong commit của R11 |
| Q11 | Next.js cần tiền tố `NEXT_PUBLIC_` cho biến dùng ở trình duyệt, trong khi spec đặt tên `SUPABASE_ANON_KEY`. | Spec này giữ đúng tên như R9 vì chưa có code nào ở trình duyệt dùng tới. Đổi tên sẽ quyết ở spec 001 hoặc 007 |

**Việc phát sinh từ các quyết định trên:**

| Việc | Trạng thái |
|---|---|
| Cài Node 26 LTS và pnpm (Q1) | ✅ Agent đã cài theo yêu cầu người dùng, 2026-12-13 |
| Có repo GitHub (Q6) | ✅ Người dùng cung cấp, 2026-12-13 |
| Xác định loại tài khoản sở hữu repo (Q7) | ✅ Tài khoản cá nhân |

## 8. Rủi ro

| Rủi ro | Cách giảm thiểu |
|---|---|
| `exactOptionalPropertyTypes` gây lỗi type trong file do Next hoặc shadcn sinh ra | Bật `skipLibCheck`. Nếu file sinh ra vẫn lỗi thì sửa file đó, không tắt cờ. Không sửa được thì dừng và báo |
| Lint có type (type-aware) chậm khi repo lớn dần | `projectService` + cache ESLint. Chấp nhận được ở quy mô MVP |
| pnpm chặn postinstall nên `supabase` CLI, `esbuild` không tải được binary | Khai báo danh sách gói được phép build trong `pnpm-workspace.yaml`, dùng tên khóa theo tài liệu pnpm 12 |
| Cú pháp cấu hình Next, Tailwind v4, shadcn, Vitest đã đổi so với bản tôi nhớ | Đọc tài liệu chính thức ở phiên bản hiện hành trước khi viết cấu hình (spec mục 6) |
| Husky hook trên Windows | Husky v9 chạy qua Git Bash. Sẽ kiểm tra cả ba hook trên máy này |
| Lockfile tạo trên Windows làm CI Linux lệch | Dùng `--frozen-lockfile` trên CI. Lỗi thì sinh lại lockfile |

## 9. Ngoài phạm vi (ghi lại, không làm)

- Rule lint cấm `new Date()` trong `packages/core` (AGENTS.md mục 5) chưa nằm trong spec. Có thể thêm ở spec 003.
- Chạy gitleaks ở pre-commit trên máy (gitleaks là binary, không phải gói npm).
