# Plan — Spec 003 Điểm hot của tin

- **Spec:** [spec.md](./spec.md) (đã duyệt 2026-12-17)
- **Trạng thái plan:** Đã duyệt (2026-12-17)
- **Nhánh:** `feat/003-hot-score` (tách từ `main` sau PR #11)
- **Người viết:** Claude Code, 2026-12-17

Người dùng đã duyệt plan, gồm các đề xuất P1–P5, ngày 2026-12-17. Danh sách task ở [tasks.md](./tasks.md).

## 1. Điều kiện trước khi bắt đầu

| Điều kiện | Trạng thái |
|---|---|
| Spec 001, 002 và phần tồn đọng đã vào `main` | Có (PR #7, #10, #11) |
| Spec 003 đã duyệt | Có (2026-12-17) |
| Không thêm dependency | Đúng (spec mục 5) |
| `.env.local` có `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` cho nghiệm thu | Có (đã dùng ở spec 002) |
| `.env.local` có `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` để chạy `pnpm db:migrate` và `pnpm db:types` | **Chưa có**. Cần trước task migration lên project thật (T7.x). Các task code không cần. |

## 2. Hiện trạng liên quan

- `items` và `item_metrics` có video YouTube với snapshot lượt xem mỗi lượt quét. Tin RSS không có snapshot (spec 002).
- `item_niche_candidates` có ngách ứng viên của từng tin.
- `niches.threshold_instant` và `niches.threshold_digest` có sẵn (spec 001), nhưng `ActiveNiche` của worker chưa đọc hai cột này.
- `app_settings.thresholds = { instant: 80, digest: 50 }` do seed ghi từ YAML. `niche-config.ts` đã có `thresholdsSchema` và hàm `checkThresholdOrder` (BR-205: `instant > digest`), cả hai chưa export.
- `packages/config` đã phụ thuộc `@htr/core` (PR #11), nên config có thể dùng kiểu của core.
- Supabase trả tối đa 1.000 dòng mỗi lần; repository đã có cách đọc theo trang (`PAGE_SIZE`).
- Job quét kết thúc bằng `persist` rồi `finish`. `ScanCollector` không biết `items.id` (uuid) vì id do DB tạo lúc upsert.

## 3. Quyết định kỹ thuật đề xuất

### 3.1 `packages/core` (R1)

Hai file mới:

**`hot-score.ts`**: các hàm của bảng R1, đúng định nghĩa trong spec.
- `HOT_SCORE_FORMULA_VERSION = 'v1'`.
- Kiểu `HotScoreSettings`: `weights`, `maxItemAgeHours`, `minPercentileSample`, `coverageCap`, `minAgeHours`, `velocityFullScore: Record<SourceType, number | undefined>`. `packages/config` dùng kiểu này cho schema (`satisfies`), nên hai bên không lệch nhau.
- Kiểu `HotThresholds = { instant: number; digest: number }`.
- `velocityScore` trả `{ score, method: 'percentile' | 'absolute', sampleSize }`. Loại nguồn không có `velocityFullScore` mà mẫu chưa đủ thì không chấm được; hiện chỉ YouTube có số liệu nên chưa xảy ra.

**`score-items.ts`**: `scoreItems(input)`, hàm thuần gộp cả R4 bước 2–3, để logic nghiệp vụ nằm trong core chứ không ở worker (AGENTS.md mục 4).
- Vào: `items: ScoringInput[]` (`itemId`, `sourceType`, `publishedAt`, `views`, `capturedAt`, `nicheIds`), `niches: { id; thresholds: HotThresholds }[]`, `settings`, `now`.
- Ra: `ItemScore[]` (`itemId`, `nicheId`, `hotScore`, `hotLevel`, `breakdown`) và `counts` (`items`, `scores`, `absolute`, `instant`, `digest`, `ignore`).
- Nhóm so sánh: `(nicheId, sourceType)`, gồm mọi tin trong cửa sổ đã nạp (kể cả tin quá 72 giờ, vì BR-204 so trong 7 ngày). Chỉ tin trong `maxItemAgeHours` mới được chấm (BR-201).
- Ngách không có trong `niches` (đã tắt) bị bỏ qua.
- `sourceCoverage = 1` cho mọi tin (spec mục 2).

### 3.2 `packages/config` (R2)

- **`scoring-settings.ts`:** `DEFAULT_SCORING_SETTINGS`, `scoringSettingsSchema` (strictObject, trọng số trong [0, 1] và tổng bằng 1 ± 0,001), `ScoringSettingsError`, `resolveScoringSettings(override)`. Cùng cách với `resolveRssSettings`.
  - Ghi đè một phần được cả trong khối lồng nhau: `{ weights: { velocity: 0.6, coverage: 0.2 } }` giữ `recency` mặc định, rồi mới kiểm tổng.
- **`hot-thresholds.ts`:** `DEFAULT_HOT_THRESHOLDS = { instant: 80, digest: 50 }` (BR-205), `resolveHotThresholds(value)` cho `app_settings.thresholds`, dùng lại `thresholdsSchema` và `checkThresholdOrder` (đem từ `niche-config.ts` sang file này, `niche-config.ts` import lại), `HotThresholdsError`. Thiếu khóa thì dùng mặc định (P1).

### 3.3 `packages/db` (R3)

- **Migration** `YYYYMMDDHHMMSS_spec003_item_scores.sql` tạo `item_scores` đúng bảng R3:
  - `item_id` → `items(id) on delete cascade`;
  - `niche_id` → `niches(id) on delete cascade`;
  - `scan_id` → `scans(id)`;
  - `check (hot_score between 0 and 100)`, `check (hot_level in ('instant','digest','ignore'))`;
  - bật RLS, không policy;
  - index `(niche_id, hot_score desc)` cho màn hình sau này.
- **`database.types.ts`:** sinh lại bằng `pnpm db:types` sau khi migration lên project. Trước đó, tay thêm phần `item_scores` đúng định dạng CLI sinh ra, để code và test chạy được (P5).
- **`ActiveNiche`** thêm `thresholds: { instant: number | null; digest: number | null }` (P1). `ACTIVE_NICHE_SELECT` thêm `threshold_instant, threshold_digest`. Bộ nhớ trong và dry-run cũng điền trường này.
- **`ScoringRepository`** mới trong `Repositories` (`scoring`):
  - `loadScoringInputs(since: Date): Promise<ScoringInput[]>`: tin `metrics_available = true` có `published_at >= since`, kèm snapshot mới nhất và các `niche_id` ứng viên.
    - Supabase: một truy vấn `items` có nhúng `item_metrics(views, captured_at)` sắp giảm theo `captured_at` và `limit 1` trên bảng nhúng, cùng `item_niche_candidates(niche_id)`. Đọc theo trang 1.000 dòng (P3).
    - Tin không có snapshot nào bị bỏ (không có gì để so).
  - `saveItemScores(scanId, scores, computedAt)`: upsert theo lô vào `item_scores` theo `(item_id, niche_id)`, chia lô như `persistBatch`.
- **Bộ nhớ trong** (`testing`): `store.itemScores` theo khóa `${itemId}:${nicheId}`; `loadScoringInputs` dựng từ `items`, `itemMetrics`, `candidates` sẵn có.

### 3.4 Worker (R4, R6)

- **`scan-config.ts`:** `ScanConfig` thêm `scoring: ScoringSettings` và `thresholds: HotThresholds` (đọc `app_settings.scoring`, `app_settings.thresholds`). Lỗi của hai resolver mới cũng thành `ScanConfigError` qua `readSettings` hiện có.
- **Module mới `jobs/score-step.ts`:** `scoreScan(ctx)`:
  1. `since = run.startedAt − percentileWindowDays`;
  2. `loadScoringInputs(since)`;
  3. `scoreItems({ …, now: run.startedAt })`, với ngưỡng của mỗi ngách = `niche.thresholds` từng phía, thiếu thì lấy `config.thresholds`;
  4. `saveItemScores`;
  5. log `step: 'score'` kèm `counts`.
  - Không có cặp nào để chấm thì log `skipped`, lý do `no_items`, và không ghi gì.
- **`scan-trending.ts`, `scan-niche.ts`:** gọi `scoreScan` sau `run.persist(...)`, trước `run.finish(...)`. `finish` nhận thêm `scores`, `instant`, `digest` vào `counts`, nên `scans.stats` có chúng.
- **`ScanJobResult`** thêm `scores: ItemScore[]` cho tóm tắt dry-run.
- **`LOG_STEPS`** thêm `score`.
- Lỗi ở bước này đi theo `withScan`: scan `failed`, lỗi được ném tiếp.
- `now` của recency là `run.startedAt`, giống mốc 72 giờ của RSS ở spec 002, để mọi tin trong một lượt dùng cùng mốc.

### 3.5 `--dry-run` (R5)

- **`createDryRunRepositories`** giữ lô của `persistBatch` trong bộ nhớ (P4):
  - `loadScoringInputs` trả các tin có số liệu của chính lượt đó, với `itemId = itemKey(sourceType, sourceId)`, `capturedAt` = thời điểm của lô, và ngách ứng viên lấy từ lô;
  - `saveItemScores` không ghi gì.
- **Ngưỡng:** `activeNichesFromConfig` điền `thresholds` từ YAML. `appSettings` của dry-run có thêm `thresholds` từ `defaults.thresholds`, không có `scoring` nên dùng mặc định.
- **`DryRunSummary`** thêm `topScores` (10 cặp điểm cao nhất): `title`, `niche`, `hotScore`, `hotLevel`, `velocityScore`, `coverageScore`, `recencyScore`, `velocityMethod`. Tiêu đề tìm qua `itemKey`. Thêm `scoreNote` nói rõ tập so sánh chỉ gồm tin của lượt dry-run.

### 3.6 Tài liệu (R8)

- **`data-model.md`:** bảng `item_scores`; ghi chú `topics.hot_score` là điểm chủ đề (spec 004).
- **`overview.md`:** bước 5 của luồng quét, chỉ phần tin.
- **README:** `app_settings.scoring` (bảng khóa), cách đọc `score_breakdown`, `topScores` trong dry-run, hai khóa 72 giờ (spec câu hỏi 8).
- **Glossary:** thêm dòng "Điểm hot của tin" (`item_scores`, điểm của một tin cho một ngách ứng viên, trước khi gom chủ đề), theo spec câu hỏi 1.

## 4. Danh sách file sẽ tạo hoặc đổi

| File | Việc |
|---|---|
| `packages/core/src/hot-score.ts` (+ test) | mới |
| `packages/core/src/score-items.ts` (+ test) | mới |
| `packages/core/src/index.ts` | export |
| `packages/config/src/scoring-settings.ts` (+ test) | mới |
| `packages/config/src/hot-thresholds.ts` (+ test) | mới, nhận `thresholdsSchema` từ `niche-config.ts` |
| `packages/config/src/niche-config.ts`, `index.ts` | import schema dùng chung, export |
| `packages/db/supabase/migrations/…_spec003_item_scores.sql` | mới |
| `packages/db/src/database.types.ts` | thêm `item_scores` |
| `packages/db/src/repositories.ts` | `ActiveNiche.thresholds`, `ScoringRepository`, `ScoringInput` |
| `packages/db/src/supabase/rows.ts`, `repositories.ts`, `scoring-repository.ts` (mới) | đọc ngưỡng, nạp đầu vào, upsert điểm |
| `packages/db/src/testing/*` | `itemScores`, `loadScoringInputs`, `saveItemScores` |
| `packages/db/src/migrations.test.ts` | bảng mới, RLS |
| `apps/worker/src/jobs/scan-config.ts` | `scoring`, `thresholds` |
| `apps/worker/src/jobs/score-step.ts` (+ test) | mới |
| `apps/worker/src/jobs/scan-trending.ts`, `scan-niche.ts`, `scan-run.ts` | gọi bước `score`, `scores` trong kết quả |
| `apps/worker/src/logger.ts` | `score` |
| `apps/worker/src/jobs/dry-run.ts` (+ test) | lô trong bộ nhớ, `topScores` |
| `apps/worker/tests/scan-fakes.ts` | ngưỡng trong `niche()`, snapshot giả |
| `docs/architecture/data-model.md`, `overview.md`, `README.md`, `docs/product/glossary.md` | tài liệu |

## 5. Thứ tự làm

1. **Core:** `hot-score.ts`, rồi `score-items.ts`.
2. **Config:** `scoring-settings.ts`, `hot-thresholds.ts`.
3. **DB:**
   - migration và kiểu;
   - `ActiveNiche.thresholds`;
   - `ScoringRepository` trong bộ nhớ, rồi Supabase.
4. **Worker:**
   - `scan-config`;
   - `score-step` và ghép vào hai job;
   - dry-run.
5. **Tài liệu.**
6. **Nghiệm thu với dịch vụ thật** (cần biến quản trị cho migration):
   - `pnpm db:migrate`, `pnpm db:types`;
   - dry-run, rồi chạy thật hai job;
   - kiểm tay 5 điểm;
   - ghi phân bố điểm.

## 6. Cách kiểm tra

- Mỗi task: `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Test ở mục 4 của spec, chia theo package như trên.
- Nghiệm thu thật: đọc DB bằng REST (chỉ đọc, chỉ in số) như spec 002. Kiểm tay 5 điểm bằng cách tính lại từ `score_breakdown`.

## 7. Câu hỏi và quyết định

- **P1. Ngưỡng mức hot đi vào worker thế nào?**
  - `ActiveNiche` thêm `thresholds` của riêng ngách (`null` khi không đặt).
  - `app_settings.thresholds` được validate bằng `resolveHotThresholds`; sai thì `ScanConfigError`, thiếu thì dùng 80/50 của BR-205.
  - Mỗi phía (`instant`, `digest`) rơi về mặc định riêng, như YAML cho phép ghi đè một phía.
  - Ngưỡng ghép xong phải giữ `instant > digest`; ngách vi phạm thì scan dừng với `ScanConfigError`. Seed đã kiểm điều này cho YAML, nên chỉ xảy ra khi ai đó sửa DB tay.
- **P2. Logic gom nhóm và chấm nằm trong core** (`scoreItems`). Worker chỉ đọc, gọi và ghi.
- **P3. Lấy snapshot mới nhất bằng bảng nhúng có `order` + `limit 1`** của PostgREST, không thêm view hay hàm SQL.
  - Rủi ro: cú pháp nhúng có giới hạn của `supabase-js` khó test trong bộ nhớ, nên kiểm bằng nghiệm thu thật.
  - Phương án dự phòng: một view `item_latest_metrics` (`distinct on`) trong cùng migration.
- **P4. Dry-run dùng lô vừa thu được làm tập so sánh**, id là `itemKey`. Không dùng repository trong bộ nhớ của test cho đường chạy thật.
- **P5. `database.types.ts` sửa tay trước, sinh lại sau.** Biến quản trị cho `pnpm db:types` chưa có (mục 1). Phần sửa tay phải khớp đúng định dạng CLI. Khi chạy `pnpm db:types` ở nghiệm thu, diff phải rỗng, hoặc chỉ khác thứ tự.

## 8. Rủi ro

- **Truy vấn nạp đầu vào lớn dần:** 7 ngày video YouTube khoảng 2.000–4.000 tin, tức 2–4 trang. Thời gian đọc ước tính dưới vài giây; ghi vào nghiệm thu.
- **Phân vị trong nhóm nhỏ:** khi ngách có từ 30 tới khoảng 50 tin, phân vị nhảy theo từng tin. Đây là hành vi đúng của BR-204, chỉ ghi nhận.
- **Video cũ trên trending chart:** video đăng quá 7 ngày không vào tập so sánh, và quá 72 giờ thì không được chấm. Đúng BR, nhưng ngách `trending` sẽ có ít điểm hơn số video quét được.
- **Thiếu biến quản trị:** nếu đến lúc nghiệm thu vẫn chưa có, migration chỉ chạy được qua workflow `migrate.yml` từ `main`. Khi đó phải merge trước khi nghiệm thu thật.

## 9. Ngoài phạm vi (ghi lại, không làm)

- Điểm chủ đề và điểm của tin RSS: spec 004.
- `velocity` theo chênh lệch snapshot: v2, khi có quyết định mới.
- Lịch sử điểm: chỉ giữ điểm mới nhất (spec câu hỏi 5).
