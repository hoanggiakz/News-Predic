# Plan — Spec 001 Nguồn YouTube

- **Spec:** [spec.md](./spec.md) (đã duyệt 2026-12-13)
- **Trạng thái plan:** Đã duyệt (2026-12-14)
- **Nhánh:** `feat/001-youtube-source` (tách từ `main` sau PR #4)
- **Người viết:** Claude Code, 2026-12-13

Người dùng đã duyệt plan, gồm các đề xuất Q4–Q10, ngày 2026-12-14. Danh sách task ở [tasks.md](./tasks.md).

## 1. Điều kiện trước khi bắt đầu

| Điều kiện | Trạng thái |
|---|---|
| Spec 000 hoàn tất, đã merge vào `main` | Đạt (PR #1–#4). Riêng commit `abec1d4` (`.gitleaksignore`, T12.5) vẫn nằm trên `feat/000-scaffold`, chưa có PR |
| ADR-001, ADR-002 đã chấp nhận | Đạt |
| Spec 001 đã duyệt | Đạt |
| Tên bảng RSS thống nhất (`niche_rss_feeds`) | Đạt (Spec 000 T12.3) |
| Nơi kiểm tra quota lúc chạy là `packages/core` | Đạt (Spec 000 T12.3) |
| Project Supabase cloud, API key YouTube | Người dùng đã có (2026-12-14). Key cần nằm trong `.env.local`, xem Q1, Q2 |

## 2. Hiện trạng liên quan

- `packages/core`, `sources`, `db` mới chỉ có hằng `PACKAGE_NAME`. `packages/db` đã có Supabase CLI 3.6.0 và thư mục `supabase/migrations/` trống.
- `packages/config` đã có `loadNicheConfig`, `nicheConfigSchema`, `loadEnv(app, source, { require })` và các hằng quota (`YOUTUBE_DAILY_QUOTA_UNITS`, `MAX_SEARCHES_PER_KEYWORD_PER_DAY`, `SEARCH_LIST_COST_UNITS`). Comment trong code ghi "later specs move them into runtime config".
- `apps/worker`: `parseCliArgs` chưa có cờ nào, `cli.ts` nạp YAML rồi in một dòng log `noop`.
- `jobs.yml` chưa truyền biến môi trường nào cho bước chạy job. Lịch chạy đang tắt và giữ nguyên tắt (spec mục 2, ngoài phạm vi).
- `pnpm db:migrate` chưa có (Spec 000 Q9 hoãn sang spec này).

## 3. Quyết định kỹ thuật đề xuất

### 3.1 Dependency

Chỉ thêm `@supabase/supabase-js` (spec mục 5 đã duyệt) vào `packages/db`. `zod` đã có trong repo từ Spec 000, giờ khai báo thêm trong `core` và `sources`. Không thêm thư viện retry, ngày giờ hay googleapis.

Hướng phụ thuộc mới, đều theo chiều `apps → packages` và không vào `core`:

```
apps/worker → core, sources, db, config
sources     → core            (kiểu Item)
db          → core, config    (kiểu Item, NicheConfig cho seed)
```

`core` vẫn không import package nội bộ nào. `zod` không phải module mạng hay DB nên rule ở T4.1/T4.2 không chặn.

### 3.2 Migration và kiểu DB (R1)

- Hai file migration tạo bằng `supabase migration new` (tên có timestamp):
  1. `..._spec001_collection_tables.sql`: 10 bảng của spec mục 2.1, đúng cột, unique và chỉ mục theo `data-model.md`, có `created_at` (và `updated_at` cho bảng sửa được); `enable row level security` cho từng bảng, chưa tạo policy.
  2. `..._spec001_apply_niche_seed.sql`: hàm Postgres `apply_niche_seed(plan jsonb)` cho seed (mục 3.3).
- Lệnh gốc (đúng tên trong AGENTS.md mục 9):
  - `pnpm db:migrate` → `supabase db push --remote` (đẩy migration lên project đã `link`).
  - `pnpm db:types` → `supabase gen types --lang=typescript --remote --schema public` ghi vào `packages/db/src/database.types.ts`.
  - *Sửa 2026-12-15:* Supabase CLI 3.x mặc định nhắm database local (`127.0.0.1:54322`), phải có `--remote` mới nhắm project đã link; cờ `--linked` cũ không còn. Thay đổi trên project thật cần `--yes` hoặc biến `SUPABASE_YES` export trong shell. `db:migrate` không tự thêm `--yes`: chạy tay ở local thì CLI hỏi xác nhận.
  - `pnpm db:seed` → script `tsx` trong `packages/db`.
- `database.types.ts` là file sinh tự động: thêm vào `.prettierignore` và phần ignore của ESLint, giống `packages/db/supabase/`.
- **Supabase CLI chạy không cần hỏi đáp (Q1):** CLI tự đọc `SUPABASE_ACCESS_TOKEN` và `SUPABASE_DB_PASSWORD` từ biến môi trường. Thêm ba biến chỉ dùng cho CLI (app không đọc) vào `.env.example`: `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`. Script `packages/db/scripts/with-env.mjs` nạp `.env.local` bằng `process.loadEnvFile` (có sẵn trong Node, không thêm dependency) rồi chạy lệnh `supabase` với các biến đó. Các script `db:*` dùng wrapper này, nên `link`, `db push`, `gen types` chạy được mà agent không phải mở file.
- **Workflow migration (người dùng chốt 2026-12-14):** `.github/workflows/migrate.yml` chạy `pnpm db:migrate` với ba biến lấy từ GitHub secrets. **Chỉ chạy qua `workflow_dispatch`**, không có trigger `push`, `pull_request` hay `schedule`. `ci.yml` không đụng tới database.
  - **Bổ sung (người dùng chốt 2026-12-14):**
    - Chỉ chạy từ `main`: job có điều kiện `github.ref == 'refs/heads/main'`. Chạy từ nhánh khác thì job bị bỏ qua, không chạm database.
    - Job dùng `environment: production`. Ba secret nên đặt ở environment này. Nên bật thêm "Deployment branches: main" trong cài đặt environment trên GitHub để chặn thêm một lớp ngoài YAML.
    - Chạy `supabase db push --dry-run` trước `supabase db push`: liệt kê migration sẽ áp dụng vào log và dừng sớm nếu không kết nối được hoặc lịch sử migration lệch. Cả hai bước nằm trong một job, nên duyệt environment (nếu bật) diễn ra trước khi chạy dry-run. Bước push đặt `SUPABASE_YES=1` vì CI không có ai trả lời câu hỏi xác nhận của CLI; xác nhận của con người là bước duyệt environment `production`.

### 3.3 Seed cấu hình (R2, BR-601, BR-603)

supabase-js gọi qua PostgREST nên không mở được transaction nhiều câu lệnh. Đề xuất chia hai phần:

1. **Lập kế hoạch (TypeScript, test được):** `planNicheSeed(current, desired)` là hàm thuần trong `packages/db`. Nó so cấu hình hiện có trong DB với YAML và trả về danh sách thao tác: ngách tạo mới, ngách cập nhật, ngách bị tắt (có trong DB nhưng không có trong YAML; **không xóa**, BR-603), từ khóa và RSS thêm hoặc xóa, các khóa `app_settings` từ `defaults`. Bản tóm tắt "tạo / cập nhật / tắt" lấy từ kế hoạch này, nên lần chạy thứ hai báo 0 thay đổi.
2. **Áp dụng (một transaction):** gọi RPC `apply_niche_seed(plan)`. Hàm plpgsql chạy toàn bộ thao tác trong một transaction; lỗi ở bất kỳ đâu thì không ghi gì.

Test (spec mục 4, tầng `db`) dùng repository giả trong bộ nhớ: kiểm tra idempotent, tắt ngách bị xóa khỏi YAML, đồng bộ từ khóa và RSS. Phần SQL của `apply_niche_seed` không có test tự động trong CI, mà được kiểm tra bằng lần chạy thật ở bước nghiệm thu (spec mục 4 cho phép bỏ test tích hợp Postgres).

Vị trí: spec mục 4 đặt test seed ở `db`, nên `planNicheSeed` nằm trong `packages/db`. Tôi coi đây là logic đồng bộ dữ liệu cấu hình, không phải business rule của pipeline.

`app_settings` nhận các khóa: `thresholds` (instant, digest), `relevanceMin`, `excludeKeywords`.

### 3.4 Cấu hình chạy cho YouTube (BR-102, BR-103, BR-104)

Spec R3 và R4 yêu cầu nhiều giá trị "lấy từ config". Đề xuất gom vào một schema Zod trong `packages/config`:

| Khóa | Mặc định | Nguồn mặc định |
|---|---|---|
| `dailyQuotaUnits` | 10000 | BR-102, spec R3 |
| `searchStopThreshold` | 0.9 | BR-102 |
| `maxSearchesPerKeywordPerDay` | 2 | BR-103 |
| `trendingPages` | 2 | spec R4 |
| `categoryPages` | 1 | spec R4 |
| `pageSize` | 50 | spec R4 (tối đa của API) |
| `searchMaxResults` | 25 | spec R4 |
| `searchLookbackHours` | 72 | spec R4 (khớp BR-201) |
| `regionCode` | `VN` | spec R4 |
| `relevanceLanguage` | `vi` | spec R4 |

- Hằng số chi phí `videos.list = 1`, `search.list = 100` là thuộc tính của API, không phải cấu hình: đặt thành hằng có tên trong `core`.
- Lúc chạy thật: đọc khóa `youtube` trong `app_settings` nếu có (validate bằng schema, thiếu trường nào thì lấy mặc định), không có thì dùng mặc định. Seed **không** ghi khóa này. Dashboard sửa được ở spec 007.
- `--dry-run` dùng mặc định.
- Các hằng quota cũ trong `niche-config.ts` vẫn giữ nguyên cho phần kiểm tra ngân sách khi nạp YAML (Spec 000), và lấy giá trị từ cùng các mặc định này để không có hai nguồn số liệu.

### 3.5 `packages/core` (R3)

| File | Nội dung |
|---|---|
| `src/item.ts` | `SOURCE_TYPES`, `itemSchema` (Zod), `type Item = z.output<...>`. `description` cắt 500 ký tự ở schema (`.transform`) để mọi nguồn dùng chung một luật. Kiểm tra `metricsAvailable === (views !== null)` bằng `refine` |
| `src/keyword-match.ts` | `normalizeText` (NFC, chữ thường, gộp khoảng trắng) và `matchKeywords(text, include, exclude)` (BR-203) |
| `src/iso-duration.ts` | `parseIsoDuration` |
| `src/quota.ts` | `getQuotaDate(now)`, `canSpend(...)`, `canSearchKeyword(...)`, hằng chi phí (BR-102, BR-103) |
| `src/scan-status.ts` | `resolveScanStatus({ calls, failedCalls, itemCount })` cho R5 bước 6 |
| `src/source-health.ts` | `nextSourceHealth(previous, outcome, now)` và `shouldAlert` (BR-105, ngưỡng 3 lấy từ tham số) |

Chi tiết:

- **Ranh giới từ:** dùng regex Unicode `(?<![\p{L}\p{M}\p{N}])term(?![\p{L}\p{M}\p{N}])` với cờ `u`, sau khi chuẩn hóa NFC cả văn bản lẫn từ khóa. Như vậy "xe" không khớp trong "xem" và "xé", còn "xe" trong "xe điện" thì khớp. Từ khóa được escape ký tự đặc biệt của regex.
- **Văn bản đem so khớp:** `title + "\n" + description`. Không dùng tag vì `raw` không giữ (mục 3.8).
- **`getQuotaDate`:** dùng `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })`, không cần thư viện. Nửa đêm Los Angeles là 08:00 UTC vào mùa đông (PST) và 07:00 UTC vào mùa hè (PDT). Test theo spec mục 4: mùa đông, 07:59 UTC và 08:00 UTC ra hai ngày khác nhau; mùa hè, 07:59 UTC và 08:00 UTC cùng một ngày, thêm 06:59 và 07:00 UTC để bắt đúng mốc mùa hè.
- **`canSpend`:** `search.list` bị chặn khi `usedToday + cost > dailyLimit × stopThreshold`; `videos.list` bị chặn khi `usedToday + cost > dailyLimit`.
- Mọi hàm nhận `now` qua tham số. Rule lint của Spec 000 T12.4 đã chặn việc đọc đồng hồ trong core.

### 3.6 `packages/sources/youtube` (R4, BR-101, BR-106, BR-503)

- `createYoutubeClient({ apiKey, fetch, sleep })`: `fetch` và `sleep` truyền vào để test thay được, mặc định lấy `globalThis.fetch` và `setTimeout`. Client không đọc biến môi trường.
- Ba hàm theo spec: `fetchMostPopular`, `searchVideos`, `fetchVideosByIds`. Hàm lấy nhiều trang đi theo `nextPageToken`.
- **Validate hai lớp (BR-106):**
  - Phong bì phản hồi (`items`, `nextPageToken`) sai schema thì ném lỗi.
  - Từng video được validate riêng: video lỗi vào `invalid` kèm lý do, không làm hỏng cả lô. Video hợp lệ chuyển thành `Item` rồi validate lại bằng `itemSchema` của core.
- **Lỗi và thử lại:**
  - 429 và 5xx (và lỗi mạng): thử lại tối đa 2 lần, chờ 1 giây rồi 4 giây (số lần và khoảng chờ là tham số, mặc định theo spec).
  - 403 có `reason = quotaExceeded` (hoặc `dailyLimitExceeded`): ném `QuotaExceededError`, không thử lại.
  - Trong lời gọi theo category, 400 có `reason = videoChartNotFound` **hoặc 404 có `reason = notFound`**: ném `UnsupportedCategoryError`. 404 `notFound` được thêm theo quyết định của người dùng ngày 2026-12-15, sau khi T7.2 thấy category `19` (Travel & Events) và `27` (Education) tại VN trả 404 thay vì `videoChartNotFound` (đúng spec R4: lỗi 4xx cho category đó). Mã lỗi này lấy theo [danh sách lỗi chính thức của YouTube Data API](https://developers.google.com/youtube/v3/docs/errors); `videoCategoryId` chỉ dùng được với `chart=mostPopular` ([videos.list](https://developers.google.com/youtube/data/reference/rest/v3/videos/list)).
  - Các lỗi khác, kể cả `keyInvalid`, ném `YoutubeApiError` mang mã HTTP và `reason`. Như vậy key sai không bị nhầm thành "category không hỗ trợ" (tiêu chí nghiệm thu về key sai).
- **Đếm `unitsUsed`:** mỗi yêu cầu nhận được phản hồi 2xx hoặc 4xx thì tính đúng chi phí của thao tác (Google tính quota cả với yêu cầu không hợp lệ), trừ 403 `quotaExceeded`. Yêu cầu 5xx, 429 hoặc lỗi mạng tính 0. Đây là ước tính phía client; số liệu thật xem trong Google Cloud Console.
- **Không lộ key (BR-503):** key chỉ gắn vào URL ngay lúc gọi `fetch`. Thông báo lỗi và log chỉ dùng tên thao tác và tham số đã bỏ `key`; nội dung lỗi lấy từ `error.errors[].reason` và `message` của Google, không chép URL. Có test truyền một key giả rồi kiểm tra chuỗi đó không xuất hiện trong lỗi.
- **`raw` (BR-501):** chỉ giữ `id`, `snippet` (`publishedAt`, `channelId`, `channelTitle`, `title`, `description` đã cắt, `categoryId`, `defaultAudioLanguage`, `liveBroadcastContent`), `statistics`, `contentDetails.duration`, một ảnh thumbnail. Bỏ `localized`, `tags` và các kích cỡ ảnh khác.

### 3.7 Repository và Supabase (R7, R8)

- `packages/db` định nghĩa interface theo việc cần làm, không theo bảng:
  - `ScanRepository`: `createScan`, `finishScan`.
  - `QuotaRepository`: `recordUsage`, `getUsageToday(quotaDate)`, `getKeywordSearchCountToday(quotaDate, keyword)`.
  - `ItemRepository`: `persistBatch(scanId, items, candidates, capturedAt)`.
  - `SourceHealthRepository`: `get(keys)`, `save(rows)`.
  - `NicheConfigRepository`: `loadActiveNiches()`, `loadAppSettings()`, `loadSeedState()`, `applySeed(plan)`.
- Bản Supabase dùng secret key (role `service_role`, bỏ qua RLS) và kiểu sinh ra từ `database.types.ts`. Worker tạo client từ `SUPABASE_URL` và `SUPABASE_SECRET_KEY`, client không tự đọc env.
- **`persistBatch` (R7, ghi theo lô):**
  1. Upsert `items` theo `(source_type, source_id)` và **không** gửi cột `first_seen_scan_id`. PostgREST chỉ cập nhật các cột được gửi nên giữ được tiêu đề cũ đúng R7.
  2. Đặt `first_seen_scan_id = scanId` cho những dòng vừa tạo (`where first_seen_scan_id is null`).
  3. Chèn lô `item_metrics`, unique `(item_id, scan_id)`, nên chạy lại cùng scan không nhân đôi.
  4. Upsert `item_niche_candidates` với `ignoreDuplicates`, nên ứng viên cũ được giữ nguyên.
- **Quota ghi ngay sau từng lời gọi** (R7 "ghi quota trước khi xử lý kết quả"): mỗi lời gọi một dòng `quota_usage`. Đây là ngoại lệ có chủ ý của "ghi theo lô", để job có chết giữa chừng thì quota vẫn đúng.
- **Repository giả** trong bộ nhớ đặt ở `packages/db/src/testing/` (export qua `@htr/db/testing`), để test của `db` và `worker` dùng chung, có ràng buộc unique như DB thật.

### 3.8 Job `scan-trending` và `scan-niche` (R5, R6, R8, R11)

- Mỗi job là một hàm điều phối trong `apps/worker/src/jobs/` nhận các phụ thuộc (YouTube client, repository, logger, `now()`), nên test được bằng bản giả. Quyết định nghiệp vụ gọi qua `core`: so khớp, quota, trạng thái scan, sức khỏe nguồn.
- `scan-trending`: trending chung (`trendingPages` trang), gắn mọi video trong đó vào ngách `trending` với `reason = trending_chart` (Q3); rồi từng category của các ngách đang bật (`categoryPages` trang), gắn ứng viên `category`; rồi `matchKeywords` cho mọi video, mọi ngách đang bật. Từ khóa loại trừ của ngách được ghép thêm `app_settings.excludeKeywords` (spec R3).
  - **BR-203 cho mọi lý do** (người dùng chốt 2026-12-15): video chứa từ khóa loại trừ của một ngách (của ngách đó hoặc loại trừ chung) không được gắn vào ngách đó với bất kỳ `reason` nào, kể cả `trending_chart` và `category`. Vì vậy ngách `trending` nhận mọi video thịnh hành chung **trừ** video chứa từ khóa loại trừ.
- `scan-niche`: duyệt các từ khóa `high` của ngách đang bật, kiểm tra `canSpend` (tính cả chi phí của `fetchVideosByIds` sau đó) và `canSearchKeyword`, không được phép thì log `skipped` với `reason` `quota` hoặc `keyword_limit`.
- Gặp `QuotaExceededError` thì dừng mọi lời gọi YouTube còn lại, vẫn ghi những gì đã có, scan kết thúc `partial`.
- Một video xuất hiện nhiều lần trong một scan (ở trending chung và ở category) thì gộp theo `sourceId` trước khi ghi, giữ đủ các ứng viên.
- **Sức khỏe nguồn:** khóa `youtube:mostPopular`, `youtube:mostPopular:<categoryId>`, `youtube:search`. Gặp `UnsupportedCategoryError` thì không tăng `consecutive_failures`, và chỉ log cảnh báo nếu hôm nay (theo `getQuotaDate`) chưa cảnh báo; mốc cảnh báo lưu ở `source_health.last_error = 'unsupported_category'` cùng `last_failure_at` của khóa category đó (Q5). `consecutive_failures >= 3` thì log `{"alert":"source_failing","sourceKey":…}`.
- **Log (R11):** mỗi bước một dòng JSON gồm `job`, `scanId`, `step`, `status`, `durationMs`, `counts`, `unitsUsed`; cuối job có một dòng tổng kết. Lỗi chỉ ghi `name`, `reason` và `message` đã lọc.

### 3.9 `--dry-run` và biến môi trường (R9, R10)

- Thêm cờ `--dry-run` (boolean) vào `parseCliArgs`. Cờ này chỉ hợp lệ với `scan-trending` và `scan-niche`; dùng với job khác thì báo lỗi cách dùng.
- Dry-run dùng repository "chỉ đọc YAML": đọc ngách từ `config/seed/niches.yaml`, quota bắt đầu từ 0, mọi lệnh ghi bị bỏ qua. In tóm tắt theo R9 và một dòng cảnh báo rằng dry-run vẫn tiêu quota YouTube thật.
- Biến bắt buộc theo từng job qua tùy chọn `require` của `loadEnv` (có sẵn từ Spec 000), không đổi schema thành bắt buộc cho mọi job:
  - Hai job quét: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY`; khi `--dry-run` thì chỉ `YOUTUBE_API_KEY`.
  - `send-digest` và `cleanup` chưa cần gì. Cập nhật chú thích trong `.env.example`.
- **Nạp env trên máy:** script `job:*` và `db:*` chạy với `--env-file-if-exists` trỏ tới `.env.local` ở gốc repo (Node 26 hỗ trợ sẵn). Agent không mở file này (Q2).
- **Trên GitHub Actions:** bước `Run worker job` trong `jobs.yml` nhận `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` từ `secrets`. Người dùng tự thêm secret trên GitHub. Lịch chạy vẫn tắt.

### 3.10 Ứng viên của ngách `trending` (Q3)

Người dùng chốt: video trong danh sách thịnh hành chung được gắn vào ngách `trending` ngay ở spec này; spec 003/004 quyết định dùng thế nào.

- `reason` hiện chỉ có `category`, `keyword`, `search`, `rss_feed`. Thêm giá trị `trending_chart` (video lấy từ danh sách thịnh hành chung, không lọc category), `matched_term = null`. Tách riêng khỏi `category` để spec 003/004 lọc được nhóm này.
- Theo AGENTS.md mục 2.9, sửa `docs/architecture/data-model.md` (danh sách `reason` của `item_niche_candidates`) **trước**, cùng commit với migration. Cột `reason` có `check` liệt kê đủ 5 giá trị.
- Chỉ gắn khi ngách `trending` đang bật. Dry-run cũng gắn để tóm tắt hiển thị đúng.
- Video chứa từ khóa loại trừ (của ngách `trending` hoặc loại trừ chung) không được gắn (BR-203, mục 3.8).

### 3.11 Thuật ngữ

Spec dùng hai khái niệm chưa có trong glossary. Thêm vào `docs/product/glossary.md` trong cùng commit với code dùng chúng (AGENTS.md mục 2.3):

| Thuật ngữ | Tên trong code | Định nghĩa |
|---|---|---|
| Ngách ứng viên | `nicheCandidate` | Ngách được gắn tạm cho một tin trước khi AI xác nhận, kèm lý do (`trending_chart`, `category`, `keyword`, `search`, `rss_feed`) |
| Sức khỏe nguồn | `sourceHealth` | Trạng thái gọi gần đây của một nguồn: số lần lỗi liên tiếp, lần thành công cuối (BR-105) |

## 4. Danh sách file sẽ tạo hoặc đổi

```
packages/db/supabase/migrations/<ts>_spec001_collection_tables.sql     mới
packages/db/supabase/migrations/<ts>_spec001_apply_niche_seed.sql      mới
packages/db/src/database.types.ts                                       mới, sinh tự động
packages/db/src/{client,repositories,seed,supabase-*}.ts               mới
packages/db/src/testing/*.ts                                            mới, repository giả
packages/db/scripts/seed.ts                                             mới
packages/db/scripts/with-env.mjs                                        mới, nạp .env.local cho Supabase CLI
.github/workflows/migrate.yml                                           mới, chỉ chạy tay (workflow_dispatch)
docs/architecture/data-model.md                                         đổi: thêm reason trending_chart
packages/core/src/{item,keyword-match,iso-duration,quota,scan-status,source-health}.ts + test
packages/sources/src/youtube/{client,schemas,map-item,errors}.ts + test
packages/sources/tests/fixtures/youtube/*.json                          7 file theo spec mục 4
packages/config/src/youtube-settings.ts + test                          mới
packages/config/src/niche-config.ts                                     đổi: hằng quota lấy từ mặc định chung
apps/worker/src/jobs.ts, cli.ts                                         đổi: --dry-run, chạy job thật
apps/worker/src/jobs/{scan-trending,scan-niche,dry-run,logger}.ts + test   mới
package.json (gốc), packages/*/package.json                             script db:*, dependency
.github/workflows/jobs.yml                                              đổi: env từ secrets
.env.example, README.md                                                 đổi: biến bắt buộc, lệnh db:*
.prettierignore, eslint.config.js                                       đổi: bỏ qua database.types.ts
docs/product/glossary.md                                                thêm 2 thuật ngữ
specs/001-youtube-source/tasks.md                                       mới, sau khi plan được duyệt
```

## 5. Thứ tự làm

1. **Core** (không cần mạng hay DB): `item`, `keyword-match`, `iso-duration`, `quota`, `scan-status`, `source-health`, kèm test BR.
2. **Config:** `youtube-settings`.
3. **Sources:** fixture, schema, client, test.
4. **DB:** migration, `db:migrate`, `db:types` (cần Q1), repository Supabase, repository giả, `planNicheSeed`, `db:seed`.
5. **Worker:** `--dry-run`, env theo job, `scan-trending`, `scan-niche`, log, test với repository giả.
6. **CI và tài liệu:** `jobs.yml`, `.env.example`, README, glossary.
7. **Nghiệm thu với dịch vụ thật** (cần Q1, Q2): migrate, seed hai lần, dry-run, chạy thật hai job, thử key sai, đo thời gian, ghi số liệu vào ghi chú bàn giao.

Bước 1–3 và phần không cần kết nối ở bước 4–6 làm được ngay khi plan được duyệt, kể cả khi Q1, Q2 chưa xong.

## 6. Cách kiểm tra

- Mọi task: `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Test theo bảng ở spec mục 4, tên test chứa mã BR. Không test nào gọi YouTube hay Supabase thật.
- Bước 7 đi theo đúng danh sách ở spec mục 6. Kết quả ghi vào `tasks.md`: quota mỗi job, số video trung bình, category không hỗ trợ trending tại VN, thời gian một lượt `scan-trending`.

## 7. Câu hỏi và quyết định

**Người dùng đã trả lời (2026-12-14):**

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Project Supabase cloud | Đã có. Supabase CLI chạy qua wrapper nạp `.env.local` (mục 3.2); cần thêm `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` vào `.env.local`. |
| Q2 | Ai chạy lệnh dùng key thật | Agent chạy, nạp key từ `.env.local` mà **không** mở, in hay log file đó. Key không được nằm trong `.env.example` (file này được commit). |
| Q3 | Gắn video thịnh hành chung vào ngách `trending` | Gắn ngay ở spec này với `reason = trending_chart`; spec 003/004 quyết định cách dùng (mục 3.10). |

**Đề xuất, duyệt cùng plan:**

| # | Nội dung | Đề xuất |
|---|---|---|
| Q4 | Seed trong một transaction khi supabase-js không hỗ trợ transaction | Kế hoạch tính bằng TypeScript, áp dụng bằng hàm Postgres `apply_niche_seed` (mục 3.3). Không thêm driver `pg`. |
| Q5 | "Category không hỗ trợ chỉ cảnh báo một lần mỗi ngày" cần lưu trạng thái giữa các lượt | Lưu ở dòng `source_health` của category đó (`last_error = 'unsupported_category'`, `last_failure_at`), không tăng `consecutive_failures` (mục 3.8). |
| Q6 | Nơi đặt cấu hình chạy của YouTube | Schema và mặc định trong `packages/config`, ghi đè được qua `app_settings.youtube` (mục 3.4). |
| Q7 | Biến môi trường bắt buộc | Bắt buộc theo từng job qua `require`, không đổi cả schema (mục 3.9). |
| Q8 | Cách đếm `unitsUsed` | Tính chi phí cho phản hồi 2xx và 4xx (trừ `quotaExceeded`), 5xx và lỗi mạng tính 0 (mục 3.6). |
| Q9 | Fixture "ghi sẵn" khi chưa có API key | Lúc đầu viết tay theo tài liệu chính thức. Khi có key ở bước 7, ghi lại phản hồi thật, cắt bớt rồi thay vào (vẫn chỉ là dữ liệu công khai). |
| Q10 | Ba câu hỏi mở ở spec mục 7 (Shorts, số trang, `raw`) | Theo đề xuất của spec: lưu `durationSeconds`, 2 trang, lưu `raw` đã cắt (xóa sau 30 ngày ở spec cleanup). |

## 8. Rủi ro

| Rủi ro | Ảnh hưởng | Cách xử lý |
|---|---|---|
| YouTube đã bỏ trang Trending trên giao diện; `chart=mostPopular` của API có thể trả kết quả khác kỳ vọng hoặc ít video cho một số category tại VN | Ít dữ liệu, nhiều category lỗi `videoChartNotFound` | Dry-run ở bước 7 kiểm tra sớm, ghi danh sách category không hỗ trợ vào ghi chú bàn giao (spec mục 6 yêu cầu) |
| SQL của `apply_niche_seed` và các lệnh ghi Supabase không có test tự động | Lỗi chỉ lộ khi chạy thật | Kiểm tra kỹ ở bước 7 (seed hai lần, scan chạy hai lần); test tích hợp với Supabase local để sau |
| `persistBatch` gồm nhiều lời gọi, không nằm trong một transaction | Job chết giữa chừng để lại `items` chưa có `first_seen_scan_id` hoặc thiếu snapshot | Bước 2 của `persistBatch` tự sửa ở lần chạy sau; `item_metrics` unique theo scan nên chạy lại an toàn |
| Đếm `unitsUsed` phía client lệch với cách Google tính | `canSpend` dừng sớm hoặc muộn | Ngưỡng dừng 90% (BR-102) còn chừa 10%; so với Cloud Console ở bước 7 |
| Một job vượt 2 phút do thử lại (1s + 4s mỗi lời gọi) | Chậm hơn tiêu chí nghiệm thu | Số lời gọi của `scan-trending` nhỏ (khoảng 6); đo ở bước 7 |
| Regex có lookbehind Unicode | Chậm nếu văn bản dài | Mô tả đã cắt 500 ký tự; từ khóa ít |

## 9. Ngoài phạm vi (ghi lại, không làm)

- Bật lịch trong `jobs.yml` (sau spec 003).
- Gửi Telegram khi nguồn lỗi hoặc quota cao (spec 006); spec này chỉ log.
- Policy RLS cho dashboard (spec 007).
- Test tích hợp với Supabase local (cần Docker).
- Rule ESLint riêng cho `packages/format` (ghi chú bàn giao Spec 000).
