# Tasks — Spec 001 Nguồn YouTube

- **Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) (đã duyệt 2026-12-14)
- **Nhánh:** `feat/001-youtube-source`
- **Quy ước:** mỗi task làm và kiểm tra trong 15–30 phút, xong thì một commit Conventional Commits. `Rx` trỏ tới yêu cầu trong spec, `Qx` trỏ tới quyết định ở plan mục 7, `§x.y` trỏ tới mục của plan.

> **Định nghĩa "Xong"** (AGENTS.md mục 8): mọi task phải pass `pnpm lint && pnpm typecheck && pnpm test` trước khi đánh dấu `[x]`. Test có mã BR trong tên khi task hiện thực BR đó. Không test nào gọi YouTube hay Supabase thật.
>
> **Bí mật (BR-503, Q2):** lệnh cần key nạp `.env.local` qua `--env-file-if-exists` hoặc `packages/db/scripts/with-env.mjs`. Agent không mở, in hay log file này. Task có nhãn **[cần key]** chỉ chạy được khi `.env.local` có đủ biến tương ứng.
>
> **Push và PR:** hỏi người dùng trước khi push hoặc mở PR.

---

## Bước 0 — Chuẩn bị

- [x] **T0.1** Nhánh `feat/001-youtube-source` tách từ `main` (sau PR #4). Plan đã duyệt. Chuyển 2 giá trị người dùng điền nhầm vào `.env.example` sang `.env.local` (không mở file, `.env.example` trả về bản đã commit).
- [x] **T0.2** Commit plan và tasks.
  - Commit: `docs: add plan and tasks for spec 001`
- [x] **T0.3** *(người dùng yêu cầu 2026-12-14)* Đổi tên biến khóa Supabase theo hệ khóa API mới của Supabase: `SUPABASE_ANON_KEY` → `SUPABASE_PUBLISHABLE_KEY` (web), `SUPABASE_SERVICE_ROLE_KEY` → `SUPABASE_SECRET_KEY` (worker, web phía server). Sửa `.env.example`, schema env trong `packages/config`, test, plan và tasks này. Người dùng cho phép sửa tên biến trong Spec 000 R9 và Spec 001 R10 (commit riêng).
  - Test: web nhận cả hai khóa, worker chỉ nhận khóa secret, tên cũ bị bỏ qua; test `BR-503` dùng tên mới.
  - Commit: `feat(config): rename supabase key env vars (spec 000 R9, spec 001 R10)`

## R3 — `packages/core`

- [x] **T1.1** Thêm `zod` vào dependency của `@htr/core`. `src/item.ts`: `SOURCE_TYPES`, `itemSchema`, `type Item`; `description` cắt 500 ký tự trong schema; `metricsAvailable` phải bằng `views !== null` (§3.5).
  - Test: Item hợp lệ; thiếu trường bắt buộc thì lỗi (`BR-106`); mô tả dài bị cắt 500 ký tự; `metricsAvailable` sai thì lỗi (`BR-206`).
  - Commit: `feat(core): add item schema (spec 001, BR-106)`
- [x] **T1.2** `src/keyword-match.ts`: `normalizeText` (NFC, chữ thường, gộp khoảng trắng), `matchKeywords(text, include, exclude)` dùng ranh giới từ Unicode, escape ký tự regex (§3.5).
  - Test (`BR-203`): khớp cụm từ; "xe" không khớp "xem"; phân biệt dấu ("xe" / "xé"); không phân biệt hoa thường; exclude chặn kết quả; văn bản NFD vẫn khớp; từ khóa có ký tự regex đặc biệt.
  - Commit: `feat(core): add keyword matching (spec 001, BR-203)`
- [x] **T1.3** `src/iso-duration.ts`: `parseIsoDuration`.
  - Test: `PT1H2M3S`, chỉ phút, chỉ giây, `P1DT1H`, `PT0S`, chuỗi không hợp lệ trả `null`.
  - Commit: `feat(core): add iso duration parser (spec 001)`
- [x] **T1.4** `src/quota.ts`: hằng chi phí `videos.list = 1`, `search.list = 100`; `getQuotaDate(now)`; `canSpend(...)`; `canSearchKeyword(...)` (§3.5).
  - Test: `BR-102` `getQuotaDate` mùa đông 07:59 và 08:00 UTC ra hai ngày khác nhau; mùa hè 06:59 và 07:00 UTC ra hai ngày khác nhau, 07:59 và 08:00 UTC cùng ngày; `BR-102` `search.list` bị chặn ở 90%, `videos.list` chạy tới 100%; `BR-103` lần tìm thứ 3 trong ngày bị chặn.
  - Commit: `feat(core): add youtube quota checks (spec 001, BR-102, BR-103)`
- [x] **T1.5** `src/scan-status.ts`: `resolveScanStatus`. `src/source-health.ts`: `nextSourceHealth(previous, outcome, now)`, `shouldAlertSourceFailing(health, threshold)`, `shouldWarnUnsupportedCategory(previous, now)` (Q5).
  - Test: `succeeded` / `partial` / `failed` theo R5 bước 6; `BR-105` thành công đặt lại về 0; lỗi tăng `consecutiveFailures`; 3 lần liên tiếp thì cảnh báo; category không hỗ trợ không tăng bộ đếm và chỉ cảnh báo một lần mỗi ngày quota.
  - Commit: `feat(core): add scan status and source health rules (spec 001, BR-105)`

## Cấu hình — `packages/config`

- [x] **T2.1** `src/youtube-settings.ts`: `youtubeSettingsSchema`, `DEFAULT_YOUTUBE_SETTINGS` (bảng §3.4), `resolveYoutubeSettings(override: unknown)` trả mặc định khi không có ghi đè, ghép từng trường khi có. Hằng quota trong `niche-config.ts` lấy giá trị từ cùng mặc định.
  - Test: không ghi đè thì ra mặc định theo BR; ghi đè một phần; giá trị sai (ngưỡng > 1, số trang âm) thì lỗi; test ngân sách quota của Spec 000 vẫn pass.
  - Ghi chú: `SEARCH_LIST_COST_UNITS = 100` trong `niche-config.ts` trùng với `YOUTUBE_OPERATION_COSTS` của core. Dùng chung thì `config` phải phụ thuộc `core`, plan chưa có chiều này nên giữ nguyên.
  - Commit: `feat(config): add youtube settings (spec 001, BR-102, BR-103)`

## R4 — `packages/sources/youtube`

- [x] **T3.1** Fixture viết tay theo tài liệu chính thức (Q9) trong `tests/fixtures/youtube/`: `most-popular.json` (có video ẩn `likeCount`), `most-popular-page2.json`, `search.json`, `videos-by-ids.json`, `error-quota-exceeded.json`, `error-unsupported-category.json`, `malformed.json`. `src/youtube/schemas.ts` (phong bì và từng video), `src/youtube/map-item.ts` (video → `Item`, `raw` đã cắt theo §3.6). Thêm `zod`, `@htr/core` vào dependency.
  - Test: fixture ra `Item[]` đúng; `likes = null` khi bị ẩn; mô tả cắt 500 ký tự; `BR-106` video thiếu `snippet.publishedAt` vào `invalid` và không làm hỏng cả lô; `BR-501` `raw` không còn `localized`, `tags`.
  - Ghi chú: ngoài `items` và `invalid`, `mapVideos` trả thêm `rawBySourceId` (raw đã cắt theo BR-501) vì `Item` không có trường `raw` mà R7 cần lưu nó; T3.3 giữ trường này trong kết quả của client. Mô tả rỗng (`""`) được lưu là `null`.
  - Commit: `feat(sources): map youtube videos to items (spec 001, BR-106, BR-501)`
- [x] **T3.2** `src/youtube/errors.ts` (`QuotaExceededError`, `UnsupportedCategoryError`, `YoutubeApiError`) và `src/youtube/http.ts`: gọi `fetch` truyền vào, thử lại khi 429, 5xx hoặc lỗi mạng (2 lần, chờ 1s rồi 4s, `sleep` truyền vào), phân loại lỗi theo `reason`, đếm `unitsUsed` theo Q8, không để key lọt vào lỗi (§3.6).
  - Test: thử lại khi 5xx rồi thành công; hết lượt thử thì lỗi; không thử lại khi `quotaExceeded`; `videoChartNotFound` thành `UnsupportedCategoryError`; `keyInvalid` thành `YoutubeApiError`; `unitsUsed` đúng; `BR-503` key giả không xuất hiện trong `message`, `stack` hay object lỗi.
  - Ghi chú: thêm thời gian chờ mỗi lời gọi `DEFAULT_REQUEST_TIMEOUT_MS = 30s` (tham số được), hết giờ tính như lỗi mạng và được thử lại. Lỗi mạng gốc bị bỏ hẳn vì thông báo của nó có thể chứa URL kèm key. Thông báo lỗi của Google được thay key bằng `[redacted]` trước khi dùng.
  - Commit: `feat(sources): add youtube http layer with retries (spec 001, BR-503)`
- [x] **T3.3** `src/youtube/client.ts`: `createYoutubeClient({ apiKey, fetch?, sleep? })` với `fetchMostPopular` (theo `nextPageToken`, số trang là tham số), `searchVideos` (trả videoId), `fetchVideosByIds` (chia lô 50 id). Export từ `@htr/sources`.
  - Test: 2 trang trending ra đủ video và `unitsUsed = 2`; `UnsupportedCategoryError` khi theo category; `searchVideos` gửi đúng `type`, `order`, `publishedAfter`, `regionCode`, `relevanceLanguage` (`BR-101` chỉ gọi endpoint chính thức); `fetchVideosByIds` với 60 id gọi 2 lần.
  - Ghi chú: nếu một trang hoặc một lô sau bị lỗi, client ném lỗi đó và cộng thêm units các lời gọi trước đã tốn vào `unitsUsed` của lỗi (nên `YoutubeError.unitsUsed` không còn `readonly`), để job vẫn ghi đủ quota. Kết quả của các trang trước bị bỏ, không trả kết quả dở. Body 2xx không đúng dạng danh sách thành `YoutubeApiError` với `reason = invalid_response`, vẫn tính units. `fetchVideosByIds` và `searchVideos` bỏ id trùng. Helper giả lập fetch chuyển sang `tests/youtube-fakes.ts` để `http.test.ts` và `client.test.ts` dùng chung.
  - Commit: `feat(sources): add youtube list and search calls (spec 001, BR-101)`

## R1, R2 — `packages/db`

- [x] **T4.1** `scripts/with-env.mjs`: nạp `.env.local` ở gốc repo bằng `process.loadEnvFile`, tự `supabase link --project-ref` khi chưa link, rồi chạy lệnh `supabase` được truyền vào (§3.2). Script gốc `db:migrate` (`supabase db push`) và `db:types`. Thêm `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` (chỉ tên, ghi chú "chỉ dùng cho Supabase CLI") vào `.env.example`. Thêm `packages/db/supabase/.temp/` vào `.gitignore` nếu CLI chưa tự bỏ qua.
  - Kiểm tra **[cần key]**: `pnpm db:migrate` báo không có migration nào để đẩy, không in giá trị bí mật.
  - Ghi chú: script nằm ở `packages/db/scripts/with-env.mjs` (theo §3.2). Dùng `util.parseEnv` thay cho `process.loadEnvFile` để không nạp bí mật của app vào `process.env`: CLI chỉ nhận ba biến của nó, biến đã có sẵn trong môi trường (CI) được ưu tiên hơn file. Thiếu biến thì chỉ in tên biến. `--out=<file>` ghi stdout của CLI ra file, chỉ khi lệnh thành công (dùng cho `db:types`). `.temp/` đã được `packages/db/supabase/.gitignore` bỏ qua nên không sửa `.gitignore` gốc. Ngày 2026-12-14 `pnpm db:migrate` dừng ở bước báo thiếu `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` trong `.env.local`; phần kiểm tra cần key chạy lại khi người dùng điền ba biến này. **2026-12-15:** đã chạy. Supabase CLI 3.x mặc định nhắm database local nên thêm `--remote` vào `db:migrate`, `db:types` và `migrate.yml` (`--linked` không còn); workflow đặt `SUPABASE_YES=1` cho bước push. Dry-run rồi `pnpm db:migrate` đẩy đúng 1 migration lên project, không in giá trị bí mật.
  - Commit: `chore(db): add supabase cli scripts with local env (spec 001, BR-503)`
- [x] **T4.2** Migration `..._spec001_collection_tables.sql`: 10 bảng theo `data-model.md` (unique, chỉ mục, `check` cho các cột liệt kê, `created_at`/`updated_at`), `enable row level security` cho từng bảng. Thêm `trending_chart` vào danh sách `reason` trong `docs/architecture/data-model.md` (Q3, §3.10) và hai thuật ngữ `nicheCandidate`, `sourceHealth` vào glossary (§3.11).
  - Kiểm tra **[cần key]**: `pnpm db:migrate` thành công; truy vấn `pg_tables.rowsecurity` cho thấy RLS bật ở cả 10 bảng.
  - Ghi chú: file `20261214115628_spec001_collection_tables.sql`. Những điểm `data-model.md` chưa ghi, tự chọn: trigger `set_updated_at` cho 7 bảng sửa được (`item_metrics`, `item_niche_candidates`, `quota_usage` chỉ chèn nên không có `updated_at`); `check` cho `slug` (kebab-case như `niche-config.ts`), ngưỡng 0–100, `relevance_min` 0–1, mô tả ≤ 500 ký tự, số liệu và units không âm, `priority = 'high'` chỉ cho từ khóa `include`; xóa ngách hoặc tin thì xóa theo (`cascade`) từ khóa, RSS, snapshot, ứng viên; xóa scan thì `quota_usage.scan_id` và `items.first_seen_scan_id` thành `null` để quota không mất; thêm chỉ mục cho các khóa ngoại chưa có chỉ mục; `grant` rõ cho `service_role` để không phụ thuộc cài đặt tự mở bảng mới của project. `src/migrations.test.ts` kiểm tra tĩnh: đủ 10 bảng, bảng nào cũng bật RLS, unique BR-202, đủ 5 `reason`. Ngày 2026-12-14 chưa chạy được kiểm tra cần key vì `.env.local` chưa có ba biến của Supabase CLI (xem T4.1). **2026-12-15:** đã chạy. Truy vấn chỉ đọc `pg_tables`: RLS bật ở 10/10 bảng của schema `public`. `supabase db advisors --remote`: không có cảnh báo.
  - Commit: `feat(db): add collection tables migration (spec 001)`
- [x] **T4.3** Cài `@supabase/supabase-js` (đã duyệt ở spec mục 5) cho `@htr/db`. `pnpm db:types` sinh `src/database.types.ts` (bỏ qua trong Prettier và ESLint). `src/client.ts`: `createDbClient({ url, secretKey })`, không đọc env.
  - Kiểm tra **[cần key]** cho bước sinh kiểu; lint, typecheck pass.
  - Ghi chú: `@supabase/supabase-js` 2.120.0. Kiểu sinh từ project thật ngày 2026-12-15 (10 bảng, schema `public`). CLI in ra code chưa định dạng; file này nằm trong `.prettierignore` và ignore của ESLint nên giữ nguyên. Client tắt lưu và làm mới phiên vì job là CLI chạy ngắn, không có người đăng nhập. Test giả lập `fetch` để kiểm tra URL và `apikey`, không gọi mạng.
  - Commit: `feat(db): add supabase client and generated types (spec 001)`
- [x] **T4.4** `src/repositories.ts`: các interface ở §3.7. `src/testing/`: repository giả trong bộ nhớ, giữ đúng ràng buộc unique của DB; export qua `@htr/db/testing`.
  - Test: `BR-202` upsert cùng `(sourceType, sourceId)` hai lần chỉ ra một item, giữ `firstSeenScanId`; snapshot unique theo `(itemId, scanId)`; ứng viên cũ được giữ.
  - Ghi chú: những điểm tự chọn so với §3.7:
    - `getUsageToday(sourceType, quotaDate)` nhận thêm `sourceType`, vì `quota_usage` chứa nhiều nguồn và chỉ mục là `(source_type, quota_date)`. `getKeywordSearchCountToday` chỉ đếm dòng `youtube` có `operation = 'search.list'`.
    - `NicheConfigRepository` lúc này chỉ có `loadActiveNiches` và `loadAppSettings`. `loadSeedState` và `applySeed(plan)` thêm ở T4.6, cùng lúc với kiểu của kế hoạch seed, để không đoán trước thiết kế của `planNicheSeed`.
    - `NICHE_CANDIDATE_REASONS` và `SCAN_JOBS` đặt trong `@htr/db` (khớp `check` của migration). `@htr/db` phụ thuộc `@htr/core` và `@htr/config` đúng hướng ở plan.
    - `persistBatch` trả số đếm (`items`, `newItems`, `snapshots`, `newCandidates`) cho `scans.stats`. Ứng viên tham chiếu tin bằng `(sourceType, sourceId)` vì id của tin chỉ có sau upsert.
    - Bản giả giữ unique của `items`, `item_metrics`, `item_niche_candidates`, slug của `niches`, khóa ngoại tới `scans` và `niches`, `check (units >= 0)`; lỗi trả về promise bị reject như DB. Một lô lặp lại cùng một tin bị từ chối, như lệnh upsert Postgres ("cannot affect row a second time"), nên worker phải gộp theo `sourceId` trước khi ghi (§3.8).
  - Commit: `feat(db): add repository interfaces and in-memory fakes (spec 001, BR-202)`
- [x] **T4.5** `src/supabase/*.ts`: hiện thực Supabase cho scan, quota, item (`persistBatch` 4 bước ở §3.7), source health, đọc cấu hình ngách và `app_settings`.
  - Test: chuyển dòng DB ↔ kiểu ứng dụng (hàm thuần); lint, typecheck pass. Phần gọi Supabase thật kiểm tra ở T7.x.
  - Ghi chú:
    - `findBatchProblem` (`src/batch.ts`) dùng chung cho bản Supabase và bản giả: lô lặp lại một tin hoặc có ứng viên trỏ tới tin ngoài lô bị từ chối trước khi ghi gì.
    - `persistBatch` theo đúng 4 bước §3.7; bước 2 chỉ cập nhật những dòng vừa upsert còn `first_seen_scan_id` null, chia lô 100 id cho bộ lọc `in`. Bước 3 và 4 dùng `ignoreDuplicates`.
    - `getUsageToday` cộng `units` phía client, đọc theo trang 1000 dòng (giới hạn `max_rows` của PostgREST), vì Supabase mặc định tắt hàm tổng hợp của PostgREST. `getKeywordSearchCountToday` dùng `count: 'exact', head: true`.
    - Lưu sức khỏe nguồn không gửi `alerted_at`, để không xóa mốc cảnh báo của spec 006. `finishScan` cho scan không tồn tại thì báo lỗi, giống bản giả.
    - Dòng ngách đọc kèm từ khóa (`niche_keywords(...)`) được kiểm bằng Zod vì `kind`, `priority` trả về dạng text; thêm `zod` (đã có trong repo) vào `@htr/db`.
    - Lỗi Supabase thành `DbError` (tên thao tác, thông báo và mã của PostgREST), không chứa URL hay key (BR-503).
    - Chưa gọi Supabase thật ở task này (theo kế hoạch, kiểm tra ở T7.x).
  - Commit: `feat(db): add supabase repositories (spec 001, BR-202)`
- [x] **T4.6** `src/seed/plan-niche-seed.ts`: `planNicheSeed(current, desired)` (§3.3).
  - Test: `BR-601` DB trống thì tạo đủ ngách, từ khóa, RSS, `app_settings`; `BR-601` áp dụng rồi lập lại kế hoạch thì 0 thay đổi (idempotent); `BR-603` ngách bị xóa khỏi YAML thì `enabled = false`, không xóa; đồng bộ từ khóa và RSS (thêm, xóa, đổi `priority`).
  - Ghi chú:
    - Kế hoạch (`NicheSeedPlan`, `src/seed/types.ts`) trỏ tới ngách bằng `slug` để gửi nguyên JSON cho `apply_niche_seed` ở T4.7: tạo, cập nhật, tắt ngách; thêm, đổi `priority`, xóa từ khóa; thêm, đổi tên, xóa RSS; ghi khóa `app_settings`. Thao tác sắp theo slug và khóa nên kế hoạch luôn giống nhau.
    - Ngách bị tắt vì không còn trong YAML giữ nguyên từ khóa và RSS (BR-603); có lại trong YAML thì được bật lại bằng thao tác cập nhật.
    - Seed chỉ quản lý các cột có trong YAML. `relevance_min` của từng ngách không có trong YAML nên không bị đụng tới. `app_settings` chỉ ghi `thresholds`, `relevanceMin`, `excludeKeywords`, so sánh theo nội dung (không phụ thuộc thứ tự khóa), không xóa khóa khác (ví dụ `youtube`).
    - `seedStateFromConfig` báo lỗi khi một ngách lặp lại từ khóa hoặc URL RSS, vì unique của DB sẽ từ chối; schema YAML hiện chưa chặn việc này.
    - Theo ghi chú T4.4: thêm interface `NicheSeedRepository` (`loadSeedState`, `applySeed`), tách khỏi `NicheConfigRepository` vì chỉ lệnh seed dùng. Bản giả có trong `@htr/db/testing` (áp dụng tất cả hoặc không gì, như một transaction); bản Supabase làm ở T4.7 cùng hàm SQL. Dòng ngách trong kho giả có thêm tên, ngưỡng và RSS.
    - Test idempotent và "DB trống" dùng chính `config/seed/niches.yaml`.
  - Commit: `feat(db): add niche seed planner (spec 001, BR-601, BR-603)`
- [x] **T4.7** Migration `..._spec001_apply_niche_seed.sql` (hàm plpgsql, một transaction). Script `scripts/seed.ts` và lệnh gốc `db:seed`: nạp YAML qua `loadNicheConfig`, đọc trạng thái, lập kế hoạch, gọi RPC, in tóm tắt tạo / cập nhật / tắt.
  - Kiểm tra **[cần key]**: `pnpm db:migrate` rồi `pnpm db:seed` hai lần, lần hai báo 0 thay đổi.
  - Ghi chú:
    - `apply_niche_seed(plan jsonb)` (`20261215121627_spec001_apply_niche_seed.sql`): một lời gọi RPC là một transaction. Mỗi thao tác cập nhật, tắt, thêm phải chạm đúng số dòng kế hoạch ghi, không thì báo lỗi và rollback toàn bộ (giống bản giả). `security invoker`, `search_path = ''`; thu hồi quyền `execute` khỏi `public`, `anon`, `authenticated`, chỉ `service_role` gọi được.
    - `SupabaseNicheSeedRepository` đọc mọi ngách (cả ngách đã tắt) kèm từ khóa và RSS, kiểm bằng Zod. `runNicheSeed` (`src/seed/run-seed.ts`) giữ phần logic để test bằng bản giả; kế hoạch rỗng thì không gọi DB. `scripts/seed.ts` chỉ nối dây, in một dòng JSON.
    - `db:seed` chạy bằng `tsx --env-file-if-exists=../../.env.local`, đọc `SUPABASE_URL` và `SUPABASE_SECRET_KEY` qua `loadEnv('worker', …, { require })`. Thêm `tsx` (đã duyệt ở spec 000) vào devDependencies của `@htr/db`, thêm `scripts` vào `tsconfig` của `@htr/db`.
    - **Kiểm tra 2026-12-15 trên project thật:** dry-run rồi `pnpm db:migrate` đẩy đúng 1 migration; `pnpm db:types` sinh kiểu cho RPC. Quyền `execute`: `anon` false, `authenticated` false, `service_role` true; `db advisors` không cảnh báo. `pnpm db:seed` lần 1: `{"created":6,"updated":0,"disabled":0,"appSettings":3,"applied":true}`; lần 2: `{"created":0,"updated":0,"disabled":0,"appSettings":0,"applied":false}`. Số dòng trong DB khớp YAML: 6 ngách bật, 31 từ khóa include (10 `high`), 3 exclude, 6 RSS, 3 khóa `app_settings`.
  - Commit: `feat(db): add db:seed command (spec 001, BR-601)`

## R5, R6, R9, R10, R11 — `apps/worker`

- [x] **T5.1** `parseCliArgs` thêm `--dry-run` (chỉ cho hai job quét). `src/env.ts`: biến bắt buộc theo job qua `loadEnv(..., { require })` (Q7). `src/logger.ts`: log JSON một dòng theo R11, có `scanId`, `step`, `counts`, `unitsUsed`. Script `job:*` chạy với `--env-file-if-exists=../../.env.local`.
  - Test: `--dry-run` hợp lệ với `scan-trending`, lỗi với `cleanup`; `BR-503` thiếu `YOUTUBE_API_KEY` thì lỗi có tên biến, không có giá trị; dry-run không đòi biến Supabase; dòng log đúng các trường của R11.
  - Ghi chú:
    - `parseCliArgs` trả `{ job, dryRun }` thay cho `{ job, flags }` của spec 000. `--dry-run` với `send-digest` hay `cleanup` là lỗi cách dùng (mã thoát 2).
    - `loadJobEnv` (`src/env.ts`) trả thêm `scan: { youtubeApiKey, supabase }` đã thu hẹp kiểu cho T5.4; `supabase` là `null` khi dry-run. `cli.ts` gọi nó ngay sau khi đọc tham số, nên job quét thiếu biến dừng với `config_error` trước khi làm gì; hai job quét vẫn in `noop` tới T5.4.
    - `src/logger.ts`: `createJobLogger` ghi dòng bước (R11: `job`, `scanId`, `step`, `status`, `durationMs`, `counts`, `unitsUsed`, thêm `reason`, `detail`, `error` khi có), dòng tổng kết `step: "summary"` có `dryRun`, dòng `alert: "source_failing"` (R8) và dòng cảnh báo. Lỗi chỉ ghi `name`, `reason` (nếu là chuỗi) và `message`.
    - Thử CLI thật 2026-12-15: dry-run đọc được key từ `.env.local`; để trống `YOUTUBE_API_KEY` trong shell thì báo `YOUTUBE_API_KEY (missing)`, không in giá trị nào. Chú thích biến bắt buộc trong `.env.example` để T6.1.
  - Commit: `feat(worker): add dry-run flag, per-job env and step logs (spec 001, BR-503)`
- [x] **T5.2** `src/jobs/scan-trending.ts`: điều phối theo R5 và §3.8, nhận phụ thuộc qua tham số; gắn `trending_chart` cho ngách `trending` (Q3); gộp video trùng trong một scan; cập nhật sức khỏe nguồn.
  - Test (client giả, repository giả): trạng thái `succeeded` / `partial` / `failed`; `BR-202` chạy cùng scan hai lần không trùng `items`; video thịnh hành chung gắn `trending`; `BR-203` exclude chung và exclude của ngách chặn ứng viên `keyword`; `BR-105` category lỗi không dừng các category khác; category không hỗ trợ không tăng `consecutiveFailures`.
  - Ghi chú:
    - **BR-203 cho mọi lý do** (người dùng chốt 2026-12-15, đã ghi vào plan §3.8 và §3.10): từ khóa loại trừ của ngách và loại trừ chung chặn cả ứng viên `trending_chart` và `category`, không chỉ `keyword`. Thêm `hasExcludedKeyword` vào `packages/core/src/keyword-match.ts`; `matchKeywords` dùng lại hàm này.
    - Phần dùng chung cho T5.3 nằm trong `src/jobs/`: `scan-config.ts` (ngách đang bật, `app_settings.youtube` qua `resolveYoutubeSettings`, `excludeKeywords` kiểm bằng Zod), `collector.ts` (gộp video theo `sourceId`, mỗi cặp video và ngách một ứng viên, lý do tìm thấy trước được giữ), `source-health-tracker.ts` (khóa R8, cảnh báo category không hỗ trợ một lần mỗi ngày quota, `source_failing` khi lỗi lần thứ 3), `scan-run.ts` (`withScan` mở và đóng `scans`, `call` ghi quota cả khi lời gọi lỗi rồi phân loại lỗi, `persist`, `finish`). Bản giả cho test ở `apps/worker/tests/scan-fakes.ts`.
    - Mỗi lời gọi hàm client là một dòng `quota_usage` với tổng đơn vị của nó. `fetchMostPopular` hai trang ghi một dòng 2 đơn vị, vì client chỉ trả tổng; lời gọi không tốn đơn vị (5xx, lỗi mạng) không ghi dòng nào.
    - `QuotaExceededError` không tính là lỗi nguồn: không đổi `source_health`, không tăng `failedCalls`; các category còn lại ghi log `skipped` với `reason: quota`, scan `partial`.
    - Cấu hình được đọc trước khi mở `scans`, nên `app_settings` sai không để lại scan `running`. Lỗi ngoài YouTube sau khi mở scan (ví dụ ghi DB lỗi) đóng scan `failed` kèm `error_summary` rồi ném lại cho CLI. `source_health` được lưu ngay sau các lời gọi, trước bước ghi `items`.
    - Danh sách rỗng thì bỏ qua bước ghi (`persist` `skipped`, `reason: no_items`). Video không hợp lệ (BR-106) ghi một dòng `warning: invalid_item` kèm lý do.
    - Worker thêm dependency `@htr/core`, `@htr/db`, `@htr/sources` (workspace) và `zod` (đã có trong stack); `tsconfig` của worker thêm thư mục `tests`.
  - Commit: `feat(worker): implement scan-trending job (spec 001, BR-104, BR-105)`
- [x] **T5.3** `src/jobs/scan-niche.ts`: điều phối theo R6; ghi quota ngay sau từng lời gọi (§3.7).
  - Test: `BR-102` bỏ qua với `reason: quota` khi gần 90%; `BR-103` bỏ qua với `reason: keyword_limit` ở lần thứ 3; chỉ từ khóa `high` được tìm; `QuotaExceededError` dừng các lời gọi còn lại, scan `partial`; số dòng quota khớp số lời gọi.
  - Ghi chú:
    - Một từ khóa `high` có trong nhiều ngách (so theo `normalizeText`) chỉ được tìm **một lần** mỗi scan, kết quả gắn ứng viên `search` cho mọi ngách đó. Như vậy không tốn quota hai lần và không tính hai lần vào giới hạn BR-103.
    - Trước mỗi từ khóa đọc lại `quota_usage`: kiểm `canSearchKeyword` trước (bỏ qua với `keyword_limit`), rồi `canSpend` với chi phí của `search.list` cộng các lời gọi `videos.list` sau đó (101 đơn vị với mặc định, plan §3.8; bỏ qua với `quota`). Đã gặp `QuotaExceededError` thì mọi từ khóa còn lại bỏ qua với `quota`.
    - Dòng `quota_usage` của `search.list` ghi `keyword`; dòng `videos.list` đi sau ghi `keyword = null`. Tìm không ra video thì không gọi `videos.list`.
    - **Sức khỏe `youtube:search` tính một lần mỗi scan** (BR-105 đếm theo lượt quét): có lời gọi lỗi (sau khi thử lại) thì tính một lần lỗi, nếu không và có ít nhất một lần tìm thành công thì tính thành công, mọi từ khóa bị bỏ qua thì giữ nguyên. Nếu tính theo từng lời gọi, ba từ khóa lỗi trong cùng một scan đã đủ để cảnh báo `source_failing`. `QuotaExceededError` không tính là lỗi nguồn (như T5.2).
    - Bước so từ khóa và log video không hợp lệ chuyển vào `ScanRun` (`matchKeywords`, `logInvalid`) để hai job dùng chung. Client giả cho tìm kiếm ở `tests/scan-fakes.ts` (`fakeNicheYoutube`).
  - Commit: `feat(worker): implement scan-niche job (spec 001, BR-102, BR-103)`
- [x] **T5.4** `cli.ts`: nối job với YouTube client và repository Supabase thật; chế độ dry-run dùng repository chỉ đọc YAML và in tóm tắt R9 cùng cảnh báo tiêu quota thật. `send-digest`, `cleanup` vẫn `noop`.
  - Test: tóm tắt dry-run (hàm thuần) đúng số video theo nguồn, theo ngách, 5 video đầu; lint, typecheck pass.
  - Ghi chú:
    - `src/run-scan.ts` nối dây: client YouTube nhận key qua tham số; ngoài dry-run dùng `createSupabaseRepositories(createDbClient(...))`, dry-run dùng `createDryRunRepositories` (`src/jobs/dry-run.ts`): đọc ngách đang bật từ YAML (slug thay cho id), `app_settings` chỉ có `excludeKeywords` của YAML (nên cấu hình YouTube là mặc định), quota luôn bắt đầu từ 0, mọi lệnh ghi bị bỏ qua.
    - Dry-run in dòng `warning: dry_run_spends_real_quota` trước mọi lời gọi, và cuối cùng một dòng `step: dry_run_summary`: `status`, `unitsUsed` (ước tính phía client), `videosBySource` (số video khác nhau mỗi khóa nguồn; một video có ở hai nguồn được đếm ở cả hai), `videosByNiche` (số video có ứng viên của từng ngách, theo slug), `topVideos` (5 video đầu theo thứ tự thu thập: tiêu đề, view, các ngách ứng viên).
    - `ScanCollector.addVideos` nhận thêm khóa nguồn để đếm `videosBySource`; `ScanJobResult` có thêm trường này.
    - Mã thoát: scan `failed` thì 1 để lịch chạy hiện lỗi; `succeeded` và `partial` thì 0. Lỗi ngoài dự kiến (ví dụ DB không kết nối được) vẫn đi qua nhánh `failed` của CLI, mã 1.
    - **Thử CLI thật 2026-12-15** (không tốn quota của project): `YOUTUBE_API_KEY=<giá trị giả> pnpm job:scan-trending --dry-run` không crash, mọi lời gọi `failed`, scan `failed`, mã thoát 1, đầu ra không chứa key. Google trả lỗi key sai là HTTP 400 `reason: badRequest` (không phải `keyInvalid` như plan §3.6 dự đoán); client vẫn coi là `YoutubeApiError` nên không bị nhầm thành category không hỗ trợ. YAML hiện có category `2`, `26`, `28`, `24`.
  - Commit: `feat(worker): wire scan jobs to youtube and supabase (spec 001)`

## CI và tài liệu

- [x] **T6.1** `jobs.yml`: bước `Run worker job` nhận `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` từ `secrets`; lịch vẫn tắt. `.env.example`: đánh dấu 3 biến bắt buộc với worker. README: lệnh `db:migrate`, `db:types`, `db:seed`, `--dry-run`, cách tạo `.env.local`.
  - Ghi chú:
    - `jobs.yml` truyền ba biến cho mọi job (`send-digest`, `cleanup` không đọc). Đây là **repository secret**, người dùng tự thêm ở Settings > Secrets and variables > Actions. Ba biến quản trị của Supabase CLI không được truyền vào đây (spec 000 R9b).
    - `.env.example`: đầu file ghi rõ chỉ chứa tên biến, giá trị thật đặt ở `.env.local`; ba biến ghi rõ bắt buộc với `scan-trending`, `scan-niche` (riêng `YOUTUBE_API_KEY` cần cả khi `--dry-run`). Sửa luôn chú thích `gen types --linked` thành `--remote` theo Supabase CLI 3.x.
    - README: trạng thái spec 001, mục `.env.local` (bảng biến theo lệnh), mục database (`db:migrate`, `db:types`, `db:seed`, `migrate.yml`), mục chạy job và `--dry-run`, bảng lệnh và mục rào chắn tự động. Đã thử `pnpm --filter worker job:cleanup --dry-run`: cờ được chuyển tới CLI (báo lỗi cách dùng, mã 2).
  - Commit: `ci: pass worker secrets to scheduled jobs (spec 001)`
- [x] **T6.2** `.github/workflows/migrate.yml`: chạy `pnpm db:migrate` với `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` từ `secrets`. Chỉ chạy qua `workflow_dispatch` (người dùng yêu cầu 2026-12-14). Comment của ba biến trong `.env.example` ghi rõ file nào dùng.
  - Kiểm tra **[cần key]**: thêm ba secret trên GitHub, chạy tay workflow, báo không có migration mới hoặc đẩy đúng migration chưa có.
  - Commit: `ci: add manual database migration workflow (spec 001, BR-503)`
- [x] **T6.3** `migrate.yml`: chỉ chạy từ `main` (điều kiện ở job), `environment: production`, bước `supabase db push --dry-run` chạy trước `supabase db push` (người dùng yêu cầu 2026-12-14, plan §3.2).
  - Kiểm tra: `pnpm lint` (Prettier cho YAML); đọc lại workflow không có trigger nào ngoài `workflow_dispatch`. **[cần key]** chạy tay trên `main`: log có danh sách migration của bước dry-run rồi mới đến bước push; chạy từ nhánh khác thì job bị bỏ qua.
  - Commit: `ci: restrict database migration to main with a dry run (spec 001, BR-503)`

## Nghiệm thu (spec mục 6) — đều **[cần key]**

- [x] **T7.1** Migration trên project thật, kiểm tra RLS 10 bảng. `pnpm db:seed` hai lần, lần hai báo 0 thay đổi.
  - Kết quả 2026-12-15 trên project `Hot-topic` (production):
    - `db push --dry-run`: `Remote database is up to date`, không còn migration nào chưa đẩy (hai migration của spec 001 đã lên từ T4.1 và T4.7).
    - RLS bật ở 10/10 bảng `public` (`app_settings`, `item_metrics`, `item_niche_candidates`, `items`, `niche_keywords`, `niche_rss_feeds`, `niches`, `quota_usage`, `scans`, `source_health`), 0 policy, nên `anon` và `authenticated` không đọc ghi được; chỉ secret key (`service_role`) dùng được. Quyền `execute` của `apply_niche_seed`: `anon` false, `authenticated` false, `service_role` true. `db advisors`: không có cảnh báo.
    - `pnpm db:seed` hai lần: cả hai đều `{"created":0,"updated":0,"disabled":0,"appSettings":0,"applied":false}`, vì lần seed đầu (tạo 6 ngách, 3 khóa `app_settings`) đã chạy ở T4.7 cùng ngày.
    - Số dòng trong DB khớp `config/seed/niches.yaml`: 6 ngách (6 bật), 31 từ khóa include (10 `high`), 3 exclude, 6 RSS; `app_settings` có `excludeKeywords`, `relevanceMin`, `thresholds`.
- [x] **T7.2** `job:scan-trending --dry-run`: danh sách video thịnh hành VN có ngách ứng viên hợp lý. Ghi lại phản hồi thật, cắt bớt, thay fixture viết tay (Q9), test vẫn pass. Ghi các category không hỗ trợ trending tại VN.
  - Kết quả 2026-12-15:
    - **Dry-run thật:** `succeeded`, 6 đơn vị, khoảng 1,1 giây. Thịnh hành chung 100 video (2 trang), mỗi category 50 video (`2`, `26`, `28`, `24`), 298 video sau khi gộp trùng. Ứng viên: `trending` 100, `entertainment` 53, `auto` 52, `beauty` 50, `tech` 50; chỉ 5 ứng viên `keyword`, 0 bị loại trừ. 5 video đầu là MV, trailer phim, giải eSports, bolero, video thiếu nhi, đều chỉ thuộc `trending`.
    - **Ngách theo category:** `auto` (2) và `tech` (28) khớp tốt; `entertainment` (24) chấp nhận được; `beauty` (26, Howto & Style) lệch nhiều (Rubik, squishy, video hài), đúng như YAML đã ghi "rộng, AI sẽ lọc lại". Từ khóa khớp rất ít (5 trên 298 video), nên với trending, ứng viên chủ yếu đến từ category.
    - **Category tại VN** (thử `chart=mostPopular` cho cả 31 category của `videoCategories.list regionCode=VN`): có thịnh hành ở `1, 2, 10, 15, 17, 20, 22, 23, 24, 25, 26, 28`. Không có: `18, 21, 30–44` trả 400 `videoChartNotFound` (đều là category không gán được); **`19` (Travel & Events) và `27` (Education) trả 404 `notFound`** dù gán được. Client hiện chỉ coi `videoChartNotFound` là category không hỗ trợ (plan §3.6), nên nếu cấu hình `19` hoặc `27` thì mỗi lượt quét sẽ tính là lỗi nguồn. Category trong YAML hiện tại đều được hỗ trợ. Xem câu hỏi ở ghi chú bàn giao.
    - **Fixture** (`packages/sources/tests/fixtures/youtube/`) thay bằng phản hồi thật ghi ngày 2026-12-15 (dữ liệu công khai), chỉ cắt bớt: bớt video trong mỗi phản hồi; bỏ `nextPageToken` ở `most-popular-page2.json` để làm trang cuối; `malformed.json` là hai video thật, video đầu bị xóa `snippet.publishedAt`. Không chọn video có email hay số điện thoại trong mô tả. `error-unsupported-category.json` là lỗi thật của category `18`. `error-quota-exceeded.json` vẫn viết tay vì muốn ghi được phải tiêu hết quota ngày.
    - Dữ liệu thật có video ẩn lượt thích và tắt bình luận (`NysD9KO5Bic`, trang 2) và mô tả rỗng (kết quả tìm kiếm), nên các test đó dùng fixture tương ứng. Dữ liệu thật không có thời lượng `P0D` hay video thiếu ảnh cỡ lớn: hai test này sửa một video thật ngay trong test. Thêm test "số bình luận 0 thật giữ là 0".
    - Quota agent dùng ngày quota 2026-12-15 (giờ Los Angeles) ngoài `quota_usage`: dry-run 6, script ghi phản hồi 135 (gồm `search.list` 100 và 31 lời gọi thử category), xem tiêu đề category 4; tổng 145 đơn vị. Script ghi phản hồi chạy một lần ở scratchpad, không commit.
  - Commit (nếu fixture đổi): `test(sources): replace youtube fixtures with recorded responses (spec 001)`
- [x] **T7.2a** *(người dùng yêu cầu 2026-12-15)* Coi 404 `notFound` trong lời gọi thịnh hành theo category là category không hỗ trợ (`UnsupportedCategoryError`), như 400 `videoChartNotFound`. Cập nhật plan §3.6 trước.
  - Test: 404 `notFound` có `videoCategoryId` thành `UnsupportedCategoryError` (tính 1 đơn vị); 404 `notFound` không có category vẫn là `YoutubeApiError`. Fixture `error-category-not-found.json` là phản hồi thật của category `19` tại VN.
  - Commit: `fix(sources): treat 404 notFound on a category chart as unsupported (spec 001)`
- [x] **T7.3** `job:scan-trending` thật: có `items`, `item_metrics`, `item_niche_candidates`, `quota_usage`, một `scans` `succeeded`; đo thời gian (dưới 2 phút). `job:scan-niche` thật ba lần: số đơn vị trong `quota_usage` khớp số lời gọi, lần thứ 3 mọi từ khóa bị bỏ qua với `keyword_limit`.
  - Kết quả 2026-12-15 (ngày quota 2026-12-15 giờ Los Angeles), các bảng quét trống trước khi chạy:
    - **`scan-trending`:** `succeeded`, job 5,7 giây (8,5 giây tính cả khởi động `tsx`), ghi DB 2,2 giây. 298 `items` (đều có `first_seen_scan_id`), 298 `item_metrics`, 305 ứng viên (`trending_chart` 100, `category` 200, `keyword` 5), 5 dòng `quota_usage` (6 đơn vị: 2 trang chung một dòng 2 đơn vị, 4 category mỗi dòng 1), 5 dòng `source_health` với `consecutive_failures = 0`. `raw` không còn `tags`, `localized` (BR-501).
    - **`scan-niche` lần 1:** `succeeded`, 13,7 giây, 10 từ khóa `high` đều tìm được 25 video, 1.010 đơn vị; 247 video sau khi gộp trùng (3 video trùng giữa các từ khóa), 246 ứng viên `search`, 1 bị loại trừ (BR-203), 0 ứng viên `keyword` mới.
    - **Lần 2:** `succeeded`, 12,2 giây, 1.010 đơn vị; 17 video mới, 17 ứng viên mới.
    - **Lần 3:** `succeeded`, 1,8 giây, cả 10 từ khóa `skipped` với `reason: keyword_limit`, không gọi YouTube, bước ghi `skipped` (`no_items`).
    - **Quota khớp số lời gọi:** 45 dòng `quota_usage` cho 45 lời gọi (`scan-trending` 5; `scan-niche` 20 `search.list` × 100 và 20 `videos.list` × 1), tổng 2.026 đơn vị, bằng tổng `unitsUsed` trong `scans.stats`. Mỗi từ khóa đúng 2 dòng `search.list`; dòng `videos.list` không có `keyword`. `youtube:search` `consecutive_failures = 0`.
    - **BR-202 giữa các scan:** 562 `items` = 298 + 247 + 17, không dòng trùng; 792 `item_metrics` = 298 + 247 + 247 (mỗi item một snapshot mỗi scan).
- [x] **T7.4** Chạy `scan-trending` với `YOUTUBE_API_KEY=invalid` đặt ngay trên dòng lệnh (`--env-file-if-exists` không ghi đè biến đã có): job không crash, scan `failed`, `consecutive_failures` tăng, log không chứa key.
  - Kết quả 2026-12-16 (không phải dry-run, có ghi DB), key giả là một chuỗi dễ dò (`invalid-key-t74`):
    - Job chạy hết các bước, không crash; 5 lời gọi đều `failed` với `YoutubeApiError`, HTTP 400 `reason: badRequest` ("API key not valid"); bước ghi `skipped` (`no_items`); dòng tổng kết `failed`; mã thoát 1. Tổng 3 giây.
    - DB: scan `d5e85eb1-…` có `status = failed`, `stats.failedCalls = 5`, `error_summary` là thông báo lỗi của Google. 5 khóa nguồn của `scan-trending` có `consecutive_failures` từ 0 lên 1, `last_error` là thông báo lỗi; `youtube:search` không đổi. Không có `items` mới (vẫn 562).
    - **Không lộ key:** log không chứa chuỗi key giả, không có `AIza` (tiền tố key Google) hay `key=`; `scans.error_summary` và `source_health.last_error` cũng không chứa các chuỗi này (kiểm bằng truy vấn chỉ đọc).
    - Ghi chú: client vẫn ghi 5 dòng `quota_usage` × 1 đơn vị cho các lời gọi 400 (plan Q8: 4xx tính phí), dù Google nhiều khả năng không tính vào project với key không hợp lệ; lệch nhỏ theo hướng an toàn. `consecutive_failures = 1` của 5 khóa trên sẽ về 0 ở lần `scan-trending` thành công tiếp theo.
- [x] **T7.5** Ghi bảng nghiệm thu và ghi chú bàn giao: quota thực tế mỗi job, số video trung bình mỗi lượt, category không hỗ trợ trending, thời gian một lượt.
  - Xem mục **Nghiệm thu spec 001** ngay dưới đây và ghi chú bàn giao 2026-12-16.
  - Commit: `docs: record spec 001 acceptance (spec 001)`

## Nghiệm thu spec 001 (spec mục 6) — 2026-12-16

Project Supabase `Hot-topic` (production), YouTube Data API key thật, `config/seed/niches.yaml` hiện tại (6 ngách, 10 từ khóa `high`). Agent không tự sửa spec đã duyệt nên các ô ở spec mục 6 để người dùng đánh dấu.

| Tiêu chí (spec mục 6) | Kết quả | Bằng chứng |
| --- | --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; mọi test ở mục 4 tồn tại và pass | Đạt | 34 file, 257 test (2026-12-16). Đủ các test của bảng mục 4: `core` (`keyword-match`, `iso-duration`, `quota`), `sources` (`map-item`, `client`, `http`: BR-106, thử lại, `quotaExceeded`, BR-503), `worker` (`scan-niche`, `scan-trending`: quota, `keyword_limit`, `QuotaExceededError`, BR-202, ba trạng thái), `db` (`plan-niche-seed`, `run-seed`: BR-601, BR-603) |
| Migration chạy trên project trống, RLS bật cho mọi bảng | Đạt | T4.1, T7.1: 10/10 bảng bật RLS, 0 policy; `db advisors` không cảnh báo |
| `pnpm db:seed` hai lần, lần hai báo 0 thay đổi | Đạt | T4.7, T7.1 |
| `--dry-run` với key thật in video thịnh hành VN có ngách ứng viên hợp lý | Đạt, có lưu ý | T7.2: `auto`, `tech` khớp tốt; `entertainment` chấp nhận được; `beauty` (category 26) lệch nhiều |
| `scan-trending` thật ghi đủ 5 bảng, một `scans` `succeeded` | Đạt | T7.3 |
| `scan-niche` thật: quota khớp số lời gọi; lần 3 mọi từ khóa `keyword_limit` | Đạt | T7.3: 45 dòng cho 45 lời gọi, 2.026 đơn vị khớp `scans.stats` |
| Key sai: không crash, scan `failed`, `consecutive_failures` tăng, log không chứa key | Đạt | T7.4 |
| Một lượt `scan-trending` dưới 2 phút | Đạt | 5,7 giây (8,5 giây tính cả khởi động `tsx`) |
| Ghi chú bàn giao có quota mỗi job, số video trung bình, category không hỗ trợ | Đạt | Bảng số liệu dưới đây |

**Số liệu thực tế** (một lượt chạy mỗi loại; quota là ước tính phía client, ghi trong `quota_usage`):

| Job | Quota mỗi lượt | Video mỗi lượt | Thời gian một lượt |
| --- | --- | --- | --- |
| `scan-trending` | 6 đơn vị (2 trang chung + 4 category) | 298 video khác nhau (100 chung + 4 × 50 category, trùng 2); 305 ứng viên | 5,7 giây |
| `scan-niche` lần 1, 2 trong ngày | 1.010 đơn vị (10 từ khóa × 101) | 247 video khác nhau (10 × 25, trùng 3); lần 2 có 17 video mới | 12–14 giây |
| `scan-niche` từ lần 3 trong ngày | 0 (mọi từ khóa `keyword_limit`) | 0 | 1,8 giây |

- **Ước tính một ngày theo lịch BR-104** (trending mỗi 2 giờ, niche mỗi 4 giờ): 12 × 6 + 2 × 1.010 = khoảng **2.092 đơn vị/ngày, khoảng 21%** quota 10.000. 4 trong 6 lượt `scan-niche` mỗi ngày sẽ không gọi YouTube vì BR-103 (2 lần/từ khóa/ngày).
- **Category không hỗ trợ thịnh hành tại VN** (thử ngày 2026-12-15): `18, 21, 30–44` (400 `videoChartNotFound`, đều là category không gán được) và `19` Travel & Events, `27` Education (404 `notFound`, từ T7.2a cũng coi là không hỗ trợ). Có thịnh hành: `1, 2, 10, 15, 17, 20, 22, 23, 24, 25, 26, 28`.
- Quota agent dùng ngoài `quota_usage` khi nghiệm thu: khoảng 146 đơn vị (dry-run, ghi fixture, thử category), xem T7.2 và T7.2a.

## Ghi chú bàn giao — 2026-12-14 — Claude Code
- Đã xong: T0.1–T0.3, T1.1–T1.5, T2.1, T3.1–T3.3, T4.1, T4.2, T6.2, T6.3 (xem ghi chú dưới từng task). Gộp R8b, R9b của spec 000 và AGENTS.md mục 2.7 do người dùng gửi. Nhánh đã đẩy lên `origin`.
- Việc tiếp theo: T4.4–T4.7, T5.x, T6.1, T7.x.
- 2026-12-15: chạy xong kiểm tra cần key của T4.1, T4.2 (migration đã lên project thật, RLS 10/10), sửa `--remote` cho Supabase CLI 3.x, làm T4.3.
- 2026-12-15 (tiếp): xong T4.4–T4.7 (seed đã chạy trên project thật), T5.1–T5.4 (đã đẩy lên `origin`), T6.1. T7.1, T7.2 xong. Việc tiếp theo: T7.3–T7.5 (cần key, tiêu quota YouTube thật, ghi DB thật). Người dùng cần thêm ba repository secret `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` trên GitHub trước khi chạy `jobs.yml`.
- Đang dở: không có.
- Vấn đề phát hiện ngoài phạm vi:
  - (Đã xử lý 2026-12-14: người dùng thêm R9b vào spec 000) **Spec 000 cần cập nhật R9:** bảng biến môi trường ở R9 chưa có ba biến chỉ dùng cho Supabase CLI (`SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`), trong khi R12 của spec 000 yêu cầu `.env.example` có "đủ các biến ở R9". Ba biến này không thuộc schema env của app (`packages/config`), dùng ở `packages/db/scripts/with-env.mjs` và `.github/workflows/migrate.yml`. Agent không tự sửa spec đã duyệt; người dùng cập nhật R9 (thêm cột "Dùng ở: Supabase CLI", bắt buộc: không với app).
  - `SEARCH_LIST_COST_UNITS = 100` trong `packages/config/src/niche-config.ts` trùng với `YOUTUBE_OPERATION_COSTS['search.list']` trong `packages/core` (config không được phụ thuộc core).
  - Telegram (`api.telegram.org`) bị chặn từ máy local (ECONNRESET). `TELEGRAM_ADMIN_CHAT_ID` đã có trong `.env.local` (2026-12-15). Bot token đã lộ trong một phiên làm việc (không bị commit) nên cần thu hồi qua BotFather.
  - `.gitleaksignore` (commit `abec1d4`) nằm trên nhánh `feat/000-scaffold`, chưa vào `main`.
- Câu hỏi cho người dùng:
  - (Đã trả lời 2026-12-15: có, làm ở T7.2a) Tại VN, category `19` (Travel & Events) và `27` (Education) trả 404 `notFound` cho `chart=mostPopular`, không phải `videoChartNotFound`. Spec R4 ghi "API trả lỗi 4xx cho category đó" thì là category không hỗ trợ, còn plan §3.6 chỉ nhận `videoChartNotFound` (để key sai không bị nhầm). Có muốn coi thêm 404 `notFound` trong lời gọi theo category là không hỗ trợ không? Cấu hình hiện tại không dùng hai category này nên chưa ảnh hưởng.
  - (Đã trả lời 2026-12-14) Giới hạn `migrate.yml` chỉ chạy từ `main`: đồng ý, làm ở T6.3.
  - (Đã xử lý 2026-12-14) R8b, R9b và AGENTS.md mục 2.7: người dùng gửi bản sửa dựa trên bản cũ (`spec.md`, `AGENTS copy.md`, zip tài liệu ở thư mục gốc). Theo lựa chọn của người dùng, chỉ gộp phần mới (R8b, R9b, ghi chú R9, R12, mục 2.7, cách gọi secret/publishable key ở spec 001 R1, `data-model.md`, `overview.md`), giữ trạng thái duyệt, glossary, `trending_chart` và AGENTS.md mục 4 hiện tại. Đối chiếu xong: chỉ `with-env.mjs` và `migrate.yml` dùng ba biến quản trị; không có biến `NEXT_PUBLIC_` nào.
  - Người dùng cần cài trên GitHub (R8b): environment `production` với Deployment branches = `main`, Required reviewers, và ba biến R9b là environment secrets của `production`.
  - Người dùng đã điền khóa vào `.env.example` lần thứ 4 (2026-12-15: ba biến Supabase CLI và `TELEGRAM_ADMIN_CHAT_ID`). Agent chuyển sang `.env.local` không in giá trị và khôi phục `.env.example`. Khóa chỉ đặt trong `.env.local`.
  - Spec 000 R9b ghi `gen types --linked`; Supabase CLI 3.x dùng `--remote`. Người dùng cân nhắc sửa câu chữ trong spec.

## Ghi chú bàn giao — 2026-12-15 — Claude Code

- Đã xong: T4.3–T4.7, T5.1–T5.4, T6.1, T7.1, T7.2 (chi tiết dưới từng task). Nhánh `feat/001-youtube-source` đã đẩy lên `origin` đến hết T7.2.
- Đang dở: không có. T7.2a và T7.3 xong cùng ngày; T7.4 xong 2026-12-16. Việc tiếp theo là T7.5 (bảng nghiệm thu).
- Quyết định của người dùng trong phiên: BR-203 chặn mọi lý do ứng viên, kể cả `trending_chart` và `category` (plan §3.8, §3.10).
- Vấn đề phát hiện ngoài phạm vi:
  - Ngách `beauty` lấy category `26` (Howto & Style) nhận nhiều video không liên quan (T7.2). Cân nhắc đổi category hoặc dựa vào AI lọc ở spec sau.
  - Từ khóa chỉ khớp 5 trên 298 video thịnh hành (T7.2); danh sách từ khóa trong YAML có thể cần mở rộng.
- Câu hỏi cho người dùng:
  - (Đã trả lời: có, làm ở T7.2a) 404 `notFound` của lời gọi thịnh hành theo category là category không hỗ trợ.
  - Cần thêm ba repository secret `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` trên GitHub trước khi chạy `jobs.yml`, và environment `production` cùng ba secret quản trị cho `migrate.yml`.

## Ghi chú bàn giao — 2026-12-16 — Claude Code

- Đã xong: T7.2a (404 `notFound` của category là không hỗ trợ, theo quyết định của người dùng), T7.3, T7.4, T7.5. **Toàn bộ task của spec 001 đã xong**; bảng nghiệm thu ở mục "Nghiệm thu spec 001".
- Đang dở: không có.
- Trạng thái dữ liệu thật sau nghiệm thu: 5 `scans` (1 trending `succeeded`, 3 niche `succeeded`, 1 trending `failed` do key sai ở T7.4), 562 `items`. 5 khóa nguồn trending đang có `consecutive_failures = 1` từ T7.4, sẽ về 0 ở lượt `scan-trending` thành công kế tiếp.
- Vấn đề phát hiện ngoài phạm vi:
  - Ngách `beauty` lấy category `26` nhận nhiều video không liên quan; từ khóa chỉ khớp 5/298 video thịnh hành (T7.2). Cân nhắc chỉnh `niches.yaml` hoặc dựa vào AI lọc (spec 004).
  - Với lịch BR-104 (niche mỗi 4 giờ) và giới hạn BR-103 (2 lần/từ khóa/ngày), 4/6 lượt `scan-niche` mỗi ngày không làm gì. Khi bật lịch, cân nhắc lịch niche 2 lần/ngày hoặc đổi BR.
  - `SEARCH_LIST_COST_UNITS` trùng hằng trong `core`; `.gitleaksignore` chưa vào `main`; bot token Telegram cần thu hồi (xem ghi chú 2026-12-14).
- Câu hỏi và việc cho người dùng:
  - Đánh dấu các ô ở spec 001 mục 6 nếu đồng ý với bảng nghiệm thu, rồi mở PR `feat/001-youtube-source` → `main` (máy chưa có `gh`).
  - Trên GitHub: ba repository secret cho `jobs.yml`; environment `production` (chỉ `main`, có người duyệt) với ba secret quản trị cho `migrate.yml`.
