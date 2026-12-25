# Tasks — Spec 003 Điểm hot của tin

- **Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) (đã duyệt 2026-12-17)
- **Nhánh:** `feat/003-hot-score`
- **Quy ước:** mỗi task làm và kiểm tra trong 15–30 phút, xong thì một commit Conventional Commits. `Rx` trỏ tới yêu cầu trong spec, `Px` trỏ tới quyết định ở plan mục 7, `§x.y` trỏ tới mục của plan.

> **Định nghĩa "Xong"** (AGENTS.md mục 8): mọi task phải pass `pnpm lint && pnpm typecheck && pnpm test` trước khi đánh dấu `[x]`. Test có mã BR trong tên khi task hiện thực BR đó. Không test nào gọi YouTube, feed hay Supabase thật.
>
> **Bí mật (BR-503):** lệnh cần key nạp `.env.local` qua `--env-file-if-exists` hoặc `packages/db/scripts/with-env.mjs`. Agent không mở, in hay log file này. Task có nhãn **[cần key]** chỉ chạy được khi `.env.local` có đủ biến tương ứng; **[cần key quản trị]** cần thêm `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.
>
> **Push và PR:** hỏi người dùng trước khi push hoặc mở PR.

---

## Bước 0 — Chuẩn bị

- [x] **T0.1** Nhánh `feat/003-hot-score` tách từ `main` (sau PR #11). Spec đã duyệt, gồm các đề xuất ở spec mục 7. Plan đã duyệt, gồm P1–P5.
  - Commit: `docs: draft spec 003 hot score (spec 003)`, `docs: add spec 003 plan and record spec approval (spec 003)`
- [x] **T0.2** Commit tasks và trạng thái duyệt của plan.
  - Commit: `docs: add tasks for spec 003`

## R1 — `packages/core`

- [x] **T1.1** `src/hot-score.ts`: `HOT_SCORE_FORMULA_VERSION`, kiểu `HotScoreSettings`, `HotThresholds`, các hàm `itemVelocity`, `percentileRank`, `velocityScore`, `coverageScore`, `recencyScore`, `hotScore`, `hotLevel` (§3.1). Export từ `@htr/core`.
  - Test:
    - `itemVelocity`: chia theo giờ từ lúc đăng tới lúc chụp số liệu; dưới `minAgeHours` thì dùng `minAgeHours`; `views = null` trả `null`;
    - `BR-204` `percentileRank`: nhỏ nhất, lớn nhất, bằng nhau (hạng giữa), mẫu một phần tử;
    - `BR-204` `velocityScore`: 30 mẫu dùng phân vị; 29 mẫu dùng ngưỡng tuyệt đối; vượt ngưỡng tuyệt đối bằng 1; trả `method` và `sampleSize`;
    - `BR-204` `coverageScore`: 1, 3 và trên 3 nguồn;
    - `BR-204`, `BR-504` `recencyScore`: vừa đăng là 1, 36 giờ là 0,5, 72 giờ là 0, sau `now` là 1;
    - `BR-204` `hotScore`: ví dụ tính tay khớp, có làm tròn, dùng trọng số truyền vào;
    - `BR-205` `hotLevel`: đúng 80, đúng 50, 79, 49, ngưỡng khác mặc định.
  - Ghi chú:
    - Thêm `HOT_LEVELS` và kiểu `HotLevel` theo enum trong glossary.
    - `HotScoreSettings` có cả `percentileWindowDays`, để config và worker dùng chung một kiểu, dù các hàm ở đây không đọc khóa này.
    - `velocityScore` trả `null` khi mẫu chưa đủ mà loại nguồn không có `velocityFullScore` (chỉ YouTube có số liệu nên chưa xảy ra).
    - `percentileRank` ném `RangeError` với mẫu rỗng, vì mẫu luôn có chính tin đó; mẫu rỗng là lỗi của nơi gọi.
    - `hotScore` làm tròn sau khi bỏ nhiễu số thực (`toFixed(9)`). Test có ví dụ 16,5 mà số thực tính ra 16,499999999999996; `Math.round` thường sẽ cho 16.
  - Commit: `feat(core): add hot score formula v1 (spec 003, BR-204, BR-205)`
- [x] **T1.2** `src/score-items.ts`: kiểu `ScoringInput`, `ItemScore`, `ScoreBreakdown`, hàm `scoreItems(input)` (§3.1, P2). Dùng `isItemFresh` có sẵn cho BR-201. Export từ `@htr/core`.
  - Test:
    - `BR-204`: mỗi tin được chấm cho từng ngách ứng viên, so với đúng nhóm `(ngách, sourceType)`; tin khác ngách hay khác loại nguồn không vào mẫu;
    - `BR-204`: tin quá 72 giờ vẫn vào mẫu so sánh nhưng không được chấm (`BR-201`);
    - ngách không có trong danh sách (đã tắt) bị bỏ qua;
    - `BR-205`: mỗi ngách dùng ngưỡng của mình;
    - `breakdown` đủ trường của spec R3, `sourceCoverage = 1`, `formulaVersion = 'v1'`;
    - `counts` khớp số cặp theo mức hot và số cặp dùng ngưỡng tuyệt đối.
  - Ghi chú:
    - `scoreItems` trả `{ scores, counts }`. `ScoringNiche = { id, thresholds }` mang ngưỡng đã ghép xong (của ngách, hoặc mặc định), nên core không cần biết `app_settings`.
    - Tập so sánh được lọc lại theo `percentileWindowDays` ngay trong core, để hàm đúng BR-204 dù nơi gọi nạp dư.
    - Tin không có lượt xem (`views = null`) vừa không được chấm vừa không vào mẫu (BR-206).
    - Loại nguồn chưa có `velocityFullScore` mà mẫu chưa đủ thì cặp đó không được chấm. Test dùng `threads` cho trường hợp này.
  - Commit: `feat(core): score items per candidate niche (spec 003, BR-201, BR-204)`

## R2 — `packages/config`

- [x] **T2.1** `src/scoring-settings.ts`: `DEFAULT_SCORING_SETTINGS` (bảng R2), `scoringSettingsSchema`, `ScoringSettingsError`, `resolveScoringSettings(override)` (§3.2). Kiểu ra khớp `HotScoreSettings` của core. Export từ `@htr/config`.
  - Test:
    - mặc định đúng bảng R2;
    - ghi đè một phần, cả trong `weights` và `velocityFullScore`;
    - tổng trọng số khác 1 bị từ chối;
    - khóa lạ và giá trị âm bị từ chối.
  - Ghi chú:
    - `ScoringSettings` là chính kiểu `HotScoreSettings` của core. `resolveScoringSettings` trả về kiểu đó, nên schema lệch với core thì typecheck báo ngay.
    - `velocityFullScore` trong core đổi thành `Partial<Record<SourceType, number | undefined>>`, vì với `exactOptionalPropertyTypes` thì khóa tùy chọn của Zod có kiểu `number | undefined`. `scoreItems` vốn đã xử lý `undefined`.
    - Tổng trọng số được phép lệch 0,001, kiểm sau khi ghép override với mặc định.
    - `minAgeHours` nhận số thực dương (ví dụ 0,5 giờ); các khóa đếm (`maxItemAgeHours`, `percentileWindowDays`, `minPercentileSample`, `coverageCap`) phải là số nguyên dương.
  - Commit: `feat(config): add scoring settings (spec 003, BR-204)`
- [x] **T2.2** `src/hot-thresholds.ts`: `DEFAULT_HOT_THRESHOLDS`, `thresholdsSchema` và `checkThresholdOrder` chuyển từ `niche-config.ts` sang, `HotThresholdsError`, `resolveHotThresholds(value)` (§3.2, P1). `niche-config.ts` import lại. Export từ `@htr/config`.
  - Test (`BR-205`):
    - thiếu giá trị thì 80/50;
    - giá trị hợp lệ được dùng;
    - `instant <= digest` hay ngoài 0–100 bị từ chối;
    - test hiện có của `niche-config` vẫn pass.
  - Commit: `feat(config): resolve hot thresholds from app settings (spec 003, BR-205)`
  - Ghi chú khi làm:
    - `effectiveThresholds` cũng chuyển sang `hot-thresholds.ts` và được export. Hàm nhận cả `null` (một phía không đặt), để T4.2 dùng lại khi ghép ngưỡng của ngách (`ActiveNiche.thresholds`) với ngưỡng chung.
    - `app_settings.thresholds` thiếu một phía thì phía đó lấy mặc định, rồi mới kiểm `instant > digest`.

## R3 — `packages/db`

- [x] **T3.1** Migration `…_spec003_item_scores.sql` (§3.3): bảng, FK cascade, check, index, RLS. `database.types.ts` sửa tay phần `item_scores` (P5). `migrations.test.ts` thêm bảng mới.
  - Test: bảng `item_scores` được tạo, bật RLS, có PK `(item_id, niche_id)` và FK `on delete cascade` tới `items` và `niches`.
  - Commit: `feat(db): add item_scores table (spec 003)`
  - Ghi chú khi làm:
    - Migration `20261217140000_spec003_item_scores.sql`. Chưa chạy trên project thật (T6.1).
    - `scan_id` tham chiếu `scans(id)` không kèm hành động khi xóa, đúng như plan §3.3. Hệ quả: một scan còn được `item_scores` tham chiếu thì không xóa được. Hiện chưa job nào xóa scan; khi làm job dọn dữ liệu (BR-502) cần chọn `on delete cascade` hay `set null` (cột đang `not null`).
    - Thêm index `item_scores_scan_id_idx` cho khóa ngoại `scan_id`, giống cách spec 001 đánh index các khóa ngoại tới `scans`.
    - `database.types.ts` sửa tay theo đúng định dạng CLI (khóa sắp theo thứ tự chữ cái, `item_scores` nằm giữa `item_niche_candidates` và `items`).
- [x] **T3.2** `ActiveNiche.thresholds` (P1): `ACTIVE_NICHE_SELECT` và `rowToActiveNiche` đọc `threshold_instant`, `threshold_digest`; bộ nhớ trong và `activeNichesFromConfig` của dry-run điền trường này.
  - Test: ngưỡng riêng và `null` đi đúng vào `ActiveNiche`, ở cả Supabase (đọc dòng) và bộ nhớ trong.
  - Commit: `feat(db): load niche hot thresholds (spec 003, BR-205)`
  - Ghi chú khi làm:
    - Phần `scan-fakes.ts` của T4.1 (`niche()` có `thresholds`) làm luôn ở đây, vì `thresholds` là trường bắt buộc của `ActiveNiche` và vài test worker truyền `niche()` vào chỗ cần `ActiveNiche`, nên typecheck đòi ngay. `niche()` dựng `thresholds` từ `thresholdInstant`, `thresholdDigest`, nên hai cách đặt ngưỡng trong test luôn khớp nhau.
    - `NicheRow` của bộ nhớ trong bỏ `thresholds` khỏi phần lấy từ `ActiveNiche` và giữ hai cột như bảng `niches`.
    - Dry-run chưa đưa `defaults.thresholds` của YAML vào `appSettings`, nên ngưỡng chung khi dry-run vẫn là mặc định 80/50. Seed hiện ghi đúng 80/50 nên kết quả như nhau; nếu YAML đổi ngưỡng chung thì T4.1 hoặc T4.3 nên thêm khóa `thresholds` vào `appSettings` của dry-run.
- [x] **T3.3** `ScoringRepository` trong `Repositories` (`scoring`), bản bộ nhớ trong: `store.itemScores`, `loadScoringInputs(since)`, `saveItemScores(scanId, scores, computedAt)` (§3.3).
  - Test:
    - chỉ tin `metricsAvailable = true` đăng từ `since`, có snapshot;
    - lấy snapshot mới nhất;
    - kèm mọi ngách ứng viên;
    - upsert giữ điểm mới nhất của mỗi cặp.
  - Commit: `feat(db): add in-memory scoring repository (spec 003)`
  - Ghi chú khi làm:
    - **Chưa thêm `scoring` vào kiểu `Repositories`.** Thêm vào đó thì mọi nơi dựng `Repositories` phải có ngay bản thật: Supabase (T3.4) và dry-run (T4.3). Vì vậy T3.3 chỉ thêm interface `ScoringRepository` và gắn bản bộ nhớ trong vào `InMemoryRepositories.scoring`. `Repositories.scoring` sẽ được thêm ở T4.2, lúc bước `score` bắt đầu dùng nó. Khi đó dry-run cũng phải có `scoring`, nên phần repository dry-run giữ lô trong bộ nhớ (P4) của T4.3 sẽ chuyển lên làm cùng T4.2. Phần `topScores` vẫn ở T4.3.
    - Bản bộ nhớ trong kiểm như DB sẽ kiểm: khóa ngoại tới scan, tin và ngách; `hot_score` là số nguyên 0–100; một cặp (tin, ngách) không lặp trong cùng một lần ghi, vì Postgres từ chối upsert chạm một dòng hai lần trong một câu lệnh. Vi phạm thì không ghi gì.
- [x] **T3.4** Bản Supabase `src/supabase/scoring-repository.ts` (P3): truy vấn nhúng `item_metrics` (`order` + `limit 1`) và `item_niche_candidates`, đọc theo trang 1.000 dòng; `saveItemScores` upsert theo lô. Dòng trả về validate bằng Zod.
  - Test:
    - chuyển dòng Supabase thành `ScoringInput`;
    - dòng không có snapshot bị bỏ;
    - dòng sai kiểu báo lỗi rõ ràng;
    - điểm chuyển thành dòng `item_scores` đúng tên cột.
  - Commit: `feat(db): add supabase scoring repository (spec 003)`
  - Ghi chú khi làm:
    - Truy vấn nhúng (`order` + `limit 1` trên `item_metrics`, `referencedTable`) chỉ typecheck được, chưa chạy với project thật. Bảng chưa có trên project (T6.1); kiểm ở T6.2. Nếu PostgREST không cắt bảng nhúng như mong đợi thì dùng phương án dự phòng P3 (view `item_latest_metrics`).
    - `saveItemScores` upsert 500 dòng mỗi request (`SCORES_PER_UPSERT`), để thân request không quá lớn khi một lượt có nhiều cặp điểm.
    - Dòng sai kiểu báo lỗi `items scoring select returned an invalid row: …`, kèm lỗi Zod đã định dạng.
    - `createSupabaseRepositories` chưa có `scoring`, chờ T4.2 thêm `Repositories.scoring` (xem ghi chú T3.3).

## R4, R5, R6 — `apps/worker`

- [x] **T4.1** `scan-config.ts`: `ScanConfig` thêm `scoring` và `thresholds`, lỗi thành `ScanConfigError` qua `readSettings` (§3.4). `scan-fakes.ts`: `niche()` có `thresholds`.
  - Test: `app_settings.scoring` sai và `app_settings.thresholds` sai làm job dừng với `ScanConfigError` trước khi mở scan.
  - Commit: `feat(worker): load scoring settings (spec 003)`
  - Ghi chú khi làm:
    - Phần `scan-fakes.ts` đã làm ở T3.2.
    - Kiểm thứ tự ngưỡng của từng ngách sau khi ghép (P1) đặt luôn trong `loadScanConfig`, để ngách vi phạm cũng dừng job với `ScanConfigError` trước khi mở scan, như các lỗi cấu hình khác. Lỗi ghi rõ slug: `Invalid thresholds of niche <slug>: …`.
    - `nicheHotThresholds(niche, defaults)` được export để T4.2 dùng khi dựng `ScoringNiche`.
    - Test mới ở `scan-config.test.ts` (mặc định, đọc giá trị, hai khóa sai, ngưỡng ngách sai) và một test mức job ở `scan-niche.test.ts`. Không thêm vào `scan-trending.test.ts` vì file đã 310 dòng.
- [x] **T4.2** `jobs/score-step.ts`: `scoreScan(ctx)` (§3.4). `LOG_STEPS` thêm `score`. Ghép vào `scan-trending` và `scan-niche` sau `persist`. `ScanJobResult.scores`, `counts` thêm `scores`, `instant`, `digest`.
  - Test:
    - `BR-204`: hai job ghi `item_scores` cho mọi cặp (video ≤ 72 giờ, ngách ứng viên), có dòng log `score`;
    - `BR-206`: tin RSS và tin không có số liệu không được chấm;
    - `BR-205`: ngưỡng riêng của ngách được dùng, phía thiếu lấy `app_settings.thresholds`;
    - không có gì để chấm thì log `skipped` lý do `no_items`;
    - lỗi ghi `item_scores` làm scan `failed`, tin đã `persist` vẫn còn;
    - `scans.stats` có `scores`, `instant`, `digest`.
  - Commit: `feat(worker): score items after each scan (spec 003, BR-204)`
  - Ghi chú khi làm:
    - `Repositories` có thêm `scoring`; Supabase, bộ nhớ trong và dry-run đều điền (xem ghi chú T3.3).
    - Phần repository dry-run của T4.3 (P4) làm luôn ở đây vì dry-run phải có `scoring`: `jobs/dry-run-scoring.ts`, lớp `DryRunBatch` vừa là `items` vừa là `scoring` của dry-run. Nó giữ lô `persistBatch` nhận được và trả lại làm tập so sánh; `itemId` là `itemKey`, không ghi gì. Test ở `dry-run-scoring.test.ts`. T4.3 còn `topScores`, `scoreNote` và khóa `thresholds` trong `appSettings` dry-run.
    - `computed_at` là `run.startedAt`, cùng mốc với recency.
    - `ScanRun.finish` nhận thêm `scores` (tham số bắt buộc, để không job nào quên truyền).
    - Test ở `score-step.test.ts`, có thêm trường hợp so với tin đã lưu từ lượt trước (đủ 30 tin thì chuyển sang bách phân vị). Điểm kỳ vọng (26, 76) tính tay, ghi trong comment đầu file.
- [x] **T4.3** Dry-run (§3.5, P4): repository dry-run giữ lô trong bộ nhớ cho `loadScoringInputs`; `DryRunSummary` thêm `topScores` và `scoreNote`; `appSettings` dry-run có `thresholds`.
  - Test:
    - `topScores` gồm 10 cặp điểm cao nhất, có tiêu đề và ngách đúng;
    - tập so sánh chỉ gồm tin của lượt dry-run;
    - dry-run không ghi gì.
  - Commit: `feat(worker): add hot scores to the dry-run summary (spec 003)`
  - Ghi chú khi làm:
    - Repository dry-run giữ lô đã làm ở T4.2 (`DryRunBatch`). Task này thêm `topScores` (`DRY_RUN_TOP_SCORES = 10`), `scoreNote` và khóa `thresholds` lấy từ `defaults.thresholds` của YAML trong `appSettings` dry-run.
    - `scoreNote` viết tiếng Anh như phần còn lại của đầu ra CLI và log (dành cho người vận hành, không phải creator).
    - `topScores` sắp theo `hotScore` giảm dần; điểm bằng nhau giữ thứ tự của `scoreItems`.
    - Chưa chạy dry-run thật với YouTube; để T6.2.

## R8 — Tài liệu

- [x] **T5.1** Cập nhật tài liệu (§3.6):
  - `data-model.md`: bảng `item_scores`; `topics.hot_score` là điểm chủ đề;
  - `overview.md`: bước 5, phần tin;
  - README: `app_settings.scoring`, cách đọc `score_breakdown`, `topScores`, hai khóa 72 giờ;
  - glossary: "Điểm hot của tin".
  - Kiểm tra: `pnpm lint`.
  - Commit: `docs: document item hot scores (spec 003)`
  - Ghi chú khi làm:
    - README có thêm mục "Điểm hot của tin": bảng khóa `app_settings.scoring`, ngưỡng, hai khóa 72 giờ, cách đọc `score_breakdown` và một câu SQL xem điểm cao nhất của một ngách. Mục dry-run có thêm `topScores`, `scoreNote`.
    - Glossary: tên trong code là `itemScore` (kiểu `ItemScore`, bảng `item_scores`).
    - Bảng R3 của spec không có `created_at`, khác quy ước "mọi bảng có `created_at`" của `data-model.md`. Người dùng quyết định thêm (2026-12-17): `created_at timestamptz not null default now()`, sửa thẳng migration `20261217140000` vì migration chưa chạy lên project. Upsert không gửi cột này nên nó giữ lần chấm đầu tiên. `database.types.ts` sửa tay theo.

## Nghiệm thu với dịch vụ thật (spec mục 6)

- [ ] **T6.1** **[cần key quản trị]** `pnpm db:migrate`, rồi `pnpm db:types`. Diff của `database.types.ts` phải rỗng, hoặc chỉ khác thứ tự so với bản sửa tay (P5). Kiểm tra `item_scores` bật RLS.
  - Không có biến quản trị thì dừng và hỏi người dùng (plan mục 8: merge rồi chạy `migrate.yml`).
  - Tiến độ (2026-12-25): người dùng merge PR #13 rồi chạy `migrate.yml` từ `main`, lượt chạy thành công lúc 11:41 UTC. Trước đó project bị Supabase tạm dừng vì không hoạt động và phải restore; secret `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN` của environment `production` được đặt lại. Kiểm bằng REST: `item_scores` có, kèm `created_at`; secret key thấy 358 dòng, publishable key thấy 0 dòng (RLS bật, không policy). **Chưa chạy `pnpm db:types`** vì `.env.local` không có ba biến quản trị, nên chưa so được bản sửa tay của `database.types.ts` (P5).
- [x] **T6.2** **[cần key]** `job:scan-trending --dry-run`. Ghi lại `topScores` và số cặp dùng ngưỡng tuyệt đối.
  - Kết quả (2026-12-17):
    - `succeeded`, 6 units YouTube, 5,3 giây cả lượt. 454 tin (294 video, 160 RSS, 106 RSS quá cũ bị bỏ).
    - Bước `score`: 111 video được chấm, 112 cặp (tin, ngách), 1 ms. 60 `digest`, 52 `ignore`, 0 `instant`.
    - **0 cặp dùng thang tuyệt đối.** Mỗi chart category trả 50 video, chart chung 100, nên mọi nhóm (ngách, `youtube`) đều đủ 30 tin cho bách phân vị. Spec R5 dự đoán ngược lại; câu `scoreNote` đã sửa cho đúng (commit `fix(worker): reword the dry-run score note`).
    - `topScores` cao nhất 78 (trending, "All-star 2026…"), rồi 75, 74 (auto), 73 (entertainment), 72, 72 (tech), 71, 69 (beauty), 69, 68. Không tin nào chạm 80: với một nguồn, `coverageScore` chỉ là 1/3 nên điểm tối đa là 50 + 10 + 20 = 80, chỉ đạt khi tốc độ đứng đầu nhóm và tin vừa đăng. Đây đúng là ý của công thức (instant cần nhiều nguồn, spec 004), nhưng nên ghi nhận khi chỉnh ngưỡng.
- **Kiểm P3 trước T6.3** (2026-12-17, chỉ đọc): chạy chính `SupabaseScoringRepository.loadScoringInputs` với project thật, `since` = 7 ngày trước. 531 tin, 706 ms, toàn YouTube. 334 tin có nhiều snapshot; snapshot đọc qua bảng nhúng trùng snapshot mới nhất đọc riêng ở cả 531 tin. Truy vấn nhúng `order` + `limit 1` chạy đúng, không cần view dự phòng.
- [x] **T6.3** **[cần key]** Chạy thật `job:scan-trending` và `job:scan-niche`. Kiểm tra bằng REST chỉ đọc:
  - mỗi video ≤ 72 giờ có điểm cho từng ngách ứng viên;
  - không có điểm cho tin RSS;
  - `score_breakdown` đủ trường;
  - mỗi lượt dưới 2 phút, ghi thời gian của bước `score`.
  - Kết quả (2026-12-25):
    - `scan-trending` `succeeded`, 11,2 giây. 471 tin (179 RSS), 450 tin mới. Bước `score` 430 ms: 111 video, 113 cặp, 59 `digest`, 54 `ignore`.
    - `scan-niche` `succeeded`, 13,4 giây, 10 từ khóa. 246 tin, 244 tin mới. Bước `score` 747 ms: 354 video, 357 cặp, 109 `digest`, 248 `ignore`. Lượt này chấm lại mọi video ≤ 72 giờ trong DB, gồm cả video của `scan-trending`.
    - Kiểm bằng REST sau `scan-niche`: 354 video ≤ 72 giờ (tính từ lúc `scan-niche` bắt đầu), đều có snapshot; 357 cặp (video, ngách ứng viên đang bật) cần có điểm, **thiếu 0**. Không có điểm nào cho tin RSS. Cả 358 dòng có `score_breakdown` đủ 10 trường, `formulaVersion` `v1`.
    - 358 cặp đều dùng bách phân vị, 0 cặp dùng thang tuyệt đối. 0 `instant` (xem ghi chú T6.2: một nguồn thì tối đa 80).
    - Dòng thứ 358 là của `scan-trending`: video 71,995 giờ tuổi lúc `scan-trending` bắt đầu, 72,002 giờ lúc `scan-niche` bắt đầu, nên lượt sau không chấm lại. Đúng thiết kế (chỉ giữ điểm mới nhất, tin quá 72 giờ không chấm), nhưng nghĩa là **điểm của tin đã quá 72 giờ vẫn nằm trong bảng với giá trị cuối cùng**. Spec 004 và bản tổng hợp đọc `item_scores` cần lọc theo tuổi tin hoặc `computed_at`; job dọn dữ liệu (BR-502) có thể xóa chúng.
- [x] **T6.4** Kiểm tay 5 điểm: tính lại `hot_score` từ `score_breakdown` (và `velocity` từ snapshot). Ghi phân bố: số cặp theo mức hot mỗi ngách, tỷ lệ dùng ngưỡng tuyệt đối.
  - Kết quả (2026-12-25), trên 357 cặp lượt `scan-niche` ghi. Script tính lại độc lập, không dùng code của repo: đọc `items`, mọi `item_metrics` và `item_niche_candidates` qua REST, tự lấy snapshot mới nhất, tính `velocity`, bách phân vị trong nhóm (ngách, loại nguồn) 7 ngày, `recencyScore` theo lúc lượt quét bắt đầu, rồi điểm và mức. Đồng thời tính lại `hot_score` chỉ từ `score_breakdown` đã lưu (cách README hướng dẫn).
    - **357/357 cặp khớp** cả hai cách: `hot_score`, `hot_level`, `velocity`, `velocityScore`, `recencyScore`, `sampleSize`.
    - Năm ví dụ:

      | Ngách | Tin | Lượt xem | Tuổi (giờ) | velocity (/giờ) | Mẫu | velocityScore | recencyScore | Điểm | Mức |
      |---|---|---|---|---|---|---|---|---|---|
      | real-estate | "TS Bùi Ngọc Sơn: lãi suất cao…" | 20.950 | 6,2 | 3.365,6 | 47 | 0,9894 | 0,9136 | 78 | digest |
      | trending | "LK Bolero không quảng cáo…" | 177.007 | 2,6 | 67.266,6 | 65 | 0,9462 | 0,9634 | 77 | digest |
      | tech | "tinh tế quá #muaiphone…" | 26.189 | 3,2 | 8.213,2 | 83 | 0,8494 | 0,9557 | 72 | digest |
      | beauty (trung vị) | "POV: How #millennials…" | 644.081 | 42,3 | 15.227,9 | 96 | 0,4115 | 0,4126 | 39 | ignore |
      | real-estate (thấp nhất) | "Giá chung cư Vinhomes Ocean Park…" | 107 | 71,8 | 1,5 | 47 | 0,0106 | 0,0031 | 11 | ignore |

      Kiểm tay dòng tech: 100 × (0,5 × 0,8494 + 0,3 × 1/3 + 0,2 × 0,9557) = 71,58 → 72.
    - Phân bố theo ngách (instant / digest / ignore): real-estate 0 / 14 / 33; trending 0 / 15 / 11; beauty 0 / 28 / 54; auto 0 / 16 / 50; entertainment 0 / 23 / 52; tech 0 / 13 / 48. Tổng 0 / 109 / 248.
    - Cỡ nhóm so sánh (ngách, `youtube`) trong 7 ngày: entertainment 101, beauty 96, auto 85, tech 83, trending 65, real-estate 47. Tất cả ≥ 30, nên **tỷ lệ dùng thang tuyệt đối là 0/357**.
    - Điểm cao nhất trong bảng là 78. Không có `instant`, đúng như ghi chú T6.2.
    - Tin còn trong khung 72 giờ đều mới có một snapshot. Phần tin có nhiều snapshot (từ 17/12) chỉ nằm trong tập so sánh; cỡ mẫu và bách phân vị khớp nên cách lấy snapshot mới nhất của chúng cũng đúng.
- [x] **T6.5** Bảng nghiệm thu theo spec mục 6 và ghi chú bàn giao. Chạy lại `pnpm lint`, `pnpm typecheck`, `pnpm test`.
  - Commit: `docs: record spec 003 acceptance (spec 003)`

## Bảng nghiệm thu (spec mục 6) — 2026-12-25

Ô đánh dấu trong mục 6 của `spec.md` để người dùng tick; bảng này ghi bằng chứng.

| Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; mọi test ở mục 4 tồn tại và pass | Đạt | Chạy lại 2026-12-25: lint, typecheck sạch; 56 file, 451 test pass. Mỗi dòng của mục 4 có test: `hot-score.test.ts`, `score-items.test.ts` (core), `scoring-settings.test.ts`, `hot-thresholds.test.ts` (config), `migrations.test.ts`, `in-memory-scoring.test.ts` (db), `score-step.test.ts`, `scan-config.test.ts`, `dry-run.test.ts` (worker) |
| Migration chạy trên project thật; `item_scores` bật RLS | Đạt | `migrate.yml` thành công 2026-12-25 11:41 UTC. Secret key thấy 358 dòng, publishable key thấy 0 (T6.1). `pnpm db:types` chưa chạy, xem ghi chú bàn giao |
| `scan-trending`, `scan-niche` thật: mỗi video ≤ 72 giờ có điểm cho từng ngách ứng viên; `score_breakdown` đủ trường; không có điểm cho tin RSS | Đạt | Thiếu 0/357 cặp; 358/358 dòng đủ 10 trường; 0 điểm cho tin RSS (T6.3) |
| Kiểm tay 5 tin: tính lại từ `score_breakdown` ra đúng `hot_score` | Đạt | 5 ví dụ ở T6.4, và script tính lại độc lập cả 357 cặp: khớp 357/357 |
| Phân bố điểm thật ghi vào ghi chú bàn giao | Đạt | Ghi chú bàn giao dưới đây và T6.4 |
| Một lượt `scan-trending` (YouTube, RSS, chấm điểm) dưới 2 phút | Đạt | 11,2 giây, bước `score` 430 ms (T6.3) |

## Ghi chú bàn giao — 2026-12-25 — Claude Code

- **Đã xong:**
  - Spec 003 T0.1–T6.5. Code đã merge vào `main` qua PR #13 (tới `564111f`). Các commit sau đó trên `feat/003-hot-score` chỉ là ghi nghiệm thu (`ec8c98a`, `0ca19d3` và commit này), cần một PR nữa để vào `main`.
  - Bước `score` chạy ở cuối `scan-trending` và `scan-niche`, ghi `item_scores` (giữ điểm mới nhất mỗi cặp tin–ngách); dry-run có `topScores`.
  - Phân bố điểm thật (lượt `scan-niche` 2026-12-25, 357 cặp, instant / digest / ignore): real-estate 0 / 14 / 33; trending 0 / 15 / 11; beauty 0 / 28 / 54; auto 0 / 16 / 50; entertainment 0 / 23 / 52; tech 0 / 13 / 48. Tỷ lệ dùng thang tuyệt đối 0/357 (nhóm nhỏ nhất 47 tin). Điểm cao nhất 78.
- **Đang dở:**
  - `pnpm db:types` chưa chạy vì `.env.local` không có `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`. Phần `item_scores` trong `database.types.ts` vẫn là bản sửa tay (P5). Khi có ba biến này, chạy `pnpm db:types`: diff phải rỗng hoặc chỉ khác thứ tự.
- **Vấn đề phát hiện ngoài phạm vi:**
  - **Điểm của tin quá 72 giờ không bị xóa.** Bước `score` không chấm lại chúng, nên dòng `item_scores` giữ giá trị cuối cùng mãi (ví dụ thật ở T6.3). Spec 004 và bản tổng hợp phải lọc theo tuổi tin hoặc `computed_at`; job `cleanup` (BR-502) có thể xóa chúng.
  - **`item_scores.scan_id` không có hành động khi xóa** (đúng plan §3.3): một scan còn điểm trỏ tới thì không xóa được. Job `cleanup` cần chọn `on delete cascade` hoặc bỏ `not null` rồi `set null`.
  - **Mức `instant` không xảy ra ở mức tin** với trọng số mặc định: một nguồn thì `coverageScore` = 1/3, điểm tối đa 80 chỉ đạt khi bách phân vị bằng 1 (không bao giờ). Đúng như spec câu hỏi 1 dự đoán; mức hot để gửi là của chủ đề (spec 004).
  - **Spec R5 dự đoán sai về dry-run:** dry-run không dùng thang tuyệt đối vì mỗi chart category trả 50 video. Câu `scoreNote` và README đã sửa (`52b8adf`); spec đã duyệt không sửa.
  - **Thông báo của `packages/db/scripts/with-env.mjs` dễ gây nhầm trong CI:** khi thiếu biến, nó bảo đặt vào `.env.local`, trong khi trên GitHub phải đặt secret của environment `production`. Nên đổi câu chữ (spec 000).
  - **Project Supabase gói Free bị tạm dừng sau khoảng 7 ngày không hoạt động** (đã xảy ra 17–25/12, phải restore). Khi `jobs.yml` được bật lại (ADR-002), các lượt quét theo lịch sẽ giữ project hoạt động; trước đó, nghỉ lâu thì phải restore tay.
- **Câu hỏi cho người dùng:**
  - Tick các ô ở mục 6 của `specs/003-hot-score/spec.md` nếu đồng ý với bảng nghiệm thu.
  - Mở PR đưa ba commit ghi nghiệm thu vào `main`.
  - Thêm ba biến quản trị vào `.env.local` khi tiện, để chạy `pnpm db:types`.
