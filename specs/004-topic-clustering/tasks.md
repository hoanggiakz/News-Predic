# Tasks — Spec 004 Gom chủ đề

- **Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) (đã duyệt 2026-12-25)
- **Nhánh:** `feat/004-topic-clustering`
- **Quy ước:** mỗi task làm và kiểm tra trong 15–30 phút, xong thì một commit Conventional Commits. `Rx` trỏ tới yêu cầu trong spec, `Px` trỏ tới quyết định ở plan mục 7, `§x.y` trỏ tới mục của plan.

> **Định nghĩa "Xong"** (AGENTS.md mục 8): mọi task phải pass `pnpm lint && pnpm typecheck && pnpm test` trước khi đánh dấu `[x]`. Test có mã BR trong tên khi task hiện thực BR đó. Không test nào gọi YouTube, feed, Supabase hay LLM thật.
>
> **Bí mật (BR-503):** lệnh cần key nạp `.env.local` qua `--env-file-if-exists` hoặc `packages/db/scripts/with-env.mjs`. Agent không mở, in hay log file này. Task có nhãn **[cần key]** chỉ chạy được khi `.env.local` có đủ biến tương ứng. Task có nhãn **[chờ người dùng]** dừng lại cho tới khi người dùng làm xong phần của họ.
>
> **Glossary:** thuật ngữ mới vào glossary trong cùng commit với code đưa ra nó (AGENTS.md mục 2.3).
>
> **Push và PR:** hỏi người dùng trước khi push hoặc mở PR.

---

## Bước 0 — Chuẩn bị

- [x] **T0.1** Nhánh `feat/004-topic-clustering` tách từ `main` (sau PR #14). Spec đã duyệt, gồm các đề xuất ở spec mục 7. Plan đã duyệt, gồm P1–P10.
  - Commit: `docs: add spec 004 topic clustering draft (spec 004, BR-206, BR-207)`, `docs: mark spec 004 approved (spec 004)`, `docs: add spec 004 plan (spec 004, BR-206, BR-207)`
- [x] **T0.2** Commit tasks và trạng thái duyệt của plan.
  - Commit: `docs: add tasks for spec 004`

## Bước 1 — Bộ cặp gán nhãn (R7, §3.6)

- [x] **T1.1** **[cần key]** Script tạm trong scratchpad, chỉ đọc DB qua REST, chọn 60 cặp tin đăng trong 48 giờ gần nhất (§3.6 bước 1):
  - mọi cặp có độ giống ≥ 0,25;
  - các cặp chung mẫu tiêu đề;
  - các cặp chọn ngẫu nhiên.
  - Ghi ra:
    - `specs/004-topic-clustering/labels.md`: bảng 60 cặp, cột **Nhãn** để trống;
    - `packages/config/tests/fixtures/topic-pairs/pairs.json`: các cặp, chưa có nhãn;
    - `packages/config/tests/fixtures/topic-pairs/idf-titles.json`: tiêu đề 7 ngày, chụp cùng lúc.
  - Fixture chỉ có tiêu đề, loại nguồn, mã băm SHA-256 của `authorId` (P7), `publishedAt`. Không có id nội bộ.
  - Ghi IDF vào repo ngay ở task này, vì scratchpad có thể bị xóa trước khi người dùng gán nhãn xong.
  - Fixture đặt trong `packages/config` chứ không trong `packages/core` như plan §3.6: test độ chính xác phải dùng ngưỡng mặc định, mà ngưỡng mặc định nằm trong config, và core không được import config (xem T4.2).
  - Kiểm tra: số cặp đúng 60; không có cặp trùng; mọi tin trong cặp đều có trong `idf-titles.json`.
  - Commit: `test(config): add topic pairs to label (spec 004, BR-207)`
  - Ghi chú khi làm (2026-12-25):
    - Chụp lúc 12:22 UTC: 643 tin trong 7 ngày (tập IDF), 284 tin trong 48 giờ, 40.186 cặp. 33 cặp có độ giống ≥ 0,25, 8 cặp ≥ 0,40. Chưa có lượt quét mới từ lúc đo cho spec, nên số liệu gần như trùng spec mục 7.
    - 60 cặp gồm bốn nhóm (trường `group` trong `pairs.json`, không hiện trong `labels.md`):
      - `high`: 33 cặp, mọi cặp ≥ 0,25;
      - `cross-source`: 8 cặp YouTube–RSS có độ giống từ 0,10 tới dưới 0,25, để tìm cặp đúng mà cách đo hiện tại bỏ sót;
      - `same-author`: 8 cặp cùng tác giả từ 0,12 tới dưới 0,25, để kiểm luật cùng tác giả;
      - `random`: 11 cặp ngẫu nhiên dưới 0,25 (nhiều hơn 8 dự kiến vì nhóm `high` chỉ có 33 thay vì 36).
    - Tổng cộng 20 cặp cùng tác giả và 24 cặp khác loại nguồn.
    - Thứ tự xáo trộn bằng bộ sinh số giả ngẫu nhiên có hạt giống cố định. `labels.md` không có điểm độ giống. `labels.md` có link và tên tác giả để người dùng xem; `pairs.json` chỉ có mã băm SHA-256 của `authorId`.
    - Kiểm tra: 60 cặp, không trùng, mọi tiêu đề trong cặp có trong `idf-titles.json`.
    - `labels.md` cho phép nhãn `unsure`; cặp `unsure` bị bỏ khỏi bộ đo ở T1.3 và được ghi lại.
- [ ] **T1.2** **[chờ người dùng]** Người dùng điền `same` hoặc `different` cho từng cặp trong `labels.md`.
- [ ] **T1.3** Chép nhãn từ `labels.md` vào `pairs.json`. Ghi số cặp `same` và `different` vào ghi chú của task.
  - Kiểm tra: mọi cặp có nhãn hợp lệ; nhãn trong hai file khớp nhau.
  - Commit: `test(config): record topic pair labels (spec 004, BR-207)`

## Bước 2 — Độ giống tiêu đề và ADR-003 (R1, R2)

- [ ] **T2.1** `packages/core/src/title-similarity.ts`: `titleTokens` (cách tách cơ bản của §3.1), `idfTable`, `titleVector`, `titleSimilarity`. Export từ `@htr/core`.
  - Test:
    - hai tiêu đề giống hệt cho 1;
    - không chung token nào cho 0;
    - đối xứng;
    - chữ dựng sẵn và chữ tổ hợp (NFC) cho cùng token;
    - hashtag bị bỏ;
    - token không có trong bảng IDF dùng `df = 1`.
  - Commit: `feat(core): add title similarity (spec 004, BR-207)`
- [ ] **T2.2** Thử cách tách token và ngưỡng trên bộ gán nhãn (P6), bằng script tạm dùng chính `titleSimilarity` của T2.1:
  - 4–6 cách tách token;
  - ngưỡng từ 0,30 tới 0,70, bước 0,05;
  - luật cùng tác giả không bao giờ là cùng sự kiện;
  - mỗi tổ hợp ghi độ chính xác, precision, recall.
  - Chọn cách tốt nhất theo P6 rồi sửa `titleTokens` theo cách đó. Test của T2.1 vẫn phải pass; thêm test cho từng bước lọc mới.
  - Bảng kết quả lưu vào ghi chú của task, để T2.3 dùng.
  - Commit: `feat(core): tune title tokens on labelled pairs (spec 004, BR-207)`
- [ ] **T2.3** `docs/adr/ADR-003-topic-clustering.md`, trạng thái `Đề xuất`. Theo mẫu trong `docs/adr/README.md`. Thêm vào danh sách ADR.
  - Nội dung:
    - phương pháp, cách tách token và ngưỡng đã chọn;
    - bảng kết quả T2.2, gồm precision và recall;
    - các phương án đã loại (Jaccard, embedding, LLM so cặp), kèm số liệu của spec mục 7;
    - hệ quả: bỏ sót cặp khác chữ cùng nghĩa, phần lớn chủ đề chỉ có một tin, kết quả có thể quá khớp với bộ 60 cặp.
  - Commit: `docs: propose ADR-003 topic clustering (spec 004, BR-207)`
- [ ] **T2.4** **[chờ người dùng]** Người dùng duyệt ADR-003. Duyệt xong thì đổi trạng thái thành `Đã chấp nhận`, ở cả ADR lẫn danh sách.
  - Commit: `docs: accept ADR-003 (spec 004)`
  - Trong lúc chờ có thể làm trước T4.1 và T5.1 (plan mục 8). Không làm T3.x trước khi ADR được chấp nhận.

## Bước 3 — `packages/core`: gom và chấm (R2, R5, R6)

- [ ] **T3.1** `src/topic-clustering.ts`: kiểu `ClusteringSettings`, `sameEvent`, `assignTopics` (§3.1, P1, P3). Export từ `@htr/core`.
  - Test:
    - `sameEvent`: cùng `authorId` cho `false` dù tiêu đề giống hệt; `authorId = null` ở một hoặc cả hai tin không bị coi là cùng tác giả;
    - `BR-207` `sameEvent`: hai tin cách nhau hơn 48 giờ cho `false`, đúng 48 giờ cho `true`;
    - `BR-207` `assignTopics`: tin vào chủ đề của tin giống nhất; không tin nào đạt ngưỡng thì mở chủ đề mới (`opened: seedItemId`); chủ đề có tin cuối quá 48 giờ không nhận tin;
    - tin thứ hai trong cùng lượt có thể vào chủ đề mà tin thứ nhất vừa mở;
    - cùng đầu vào, khác thứ tự mảng, ra cùng kết quả;
    - `assignment` có `matchedItemId` và `similarity`, chủ đề mới có `null`.
  - Glossary: "Chủ đề còn mở" (`openTopic`).
  - Commit: `feat(core): assign items to topics (spec 004, BR-207)`
- [ ] **T3.2** `topicTitle` và `summarizeTopic` trong `src/topic-clustering.ts` (spec câu hỏi 6, §3.1).
  - Test:
    - có bài RSS thì lấy bài RSS đăng sớm nhất; không có thì tin đăng sớm nhất; cùng thời điểm thì theo `id`;
    - `sourceTypes`, `sourceCoverage`, `itemCount`, `firstSeenAt`, `lastUpdatedAt` đúng với chủ đề nhiều loại nguồn.
  - Commit: `feat(core): summarize topics (spec 004, BR-207)`
- [ ] **T3.3** `src/topic-scores.ts` phần một: `mentionCount`, `mentionVelocityScore`, `scoreMentionItems`. Thêm `'mentions'` vào `VelocityMethod` (P5). Export từ `@htr/core`.
  - Test:
    - `BR-206` `mentionCount`: chỉ đếm tin của chủ đề đăng trong 2 giờ trước `now`; đếm cả tin YouTube; tin đăng sau `now` vẫn được đếm;
    - `BR-206` `mentionVelocityScore`: 1, 3 và trên 3 tin;
    - `BR-206` `scoreMentionItems`: tin `metricsAvailable = false` được chấm cho từng ngách ứng viên đang bật; `velocityMethod = 'mentions'`, `velocity` = `sampleSize` = số tin được nhắc tới; ví dụ tính tay 47 và 63 của spec câu hỏi 4 khớp;
    - `BR-201`: tin RSS quá 72 giờ không được chấm;
    - `scoreItems` của spec 003 vẫn bỏ qua tin không có số liệu (test cũ giữ nguyên).
  - Glossary: "Tốc độ được nhắc tới" (`mentionVelocity`).
  - Commit: `feat(core): score items without metrics by mentions (spec 004, BR-206)`
- [ ] **T3.4** `src/topic-scores.ts` phần hai: kiểu `TopicScore`, `TopicScoreBreakdown`, hàm `scoreTopics` (spec R6, §3.1).
  - Test:
    - `BR-207`: điểm chủ đề là điểm tin cao nhất, tính lại với `sourceCoverage` của cả chủ đề; ví dụ tính tay khớp (`BR-204`);
    - `BR-207`: chủ đề YouTube và RSS cho `sourceCoverage = 2`; ví dụ Volkswagen của spec câu hỏi 3 (ngách `auto` lấy từ bài báo, `trending` lấy từ video);
    - `BR-201`: tin quá 72 giờ chỉ góp vào độ phủ nguồn, không góp điểm; chủ đề không còn tin nào trong 72 giờ thì không có điểm;
    - `BR-205`: mỗi ngách dùng ngưỡng của mình;
    - ngách không có trong danh sách (đã tắt) bị bỏ qua (`BR-603`);
    - bằng điểm thì `bestItemId` là tin đăng sớm hơn;
    - `breakdown` đủ trường của spec R4; `counts` khớp.
  - Glossary: "Điểm hot của chủ đề" (`topicScore`).
  - Commit: `feat(core): score topics per niche (spec 004, BR-207)`

## Bước 4 — `packages/config` (R3, R7)

- [x] **T4.1** `src/clustering-settings.ts`: `DEFAULT_CLUSTERING_SETTINGS`, `clusteringSettingsSchema` (`satisfies ClusteringSettings`), `ClusteringSettingsError`, `resolveClusteringSettings(override)` (§3.2). Export từ `@htr/config`.
  - Nếu làm trước T2.2: tạm đặt `similarityThreshold` mặc định là 0,4 (giá trị trong spec mục 7), ghi rõ trong ghi chú task. T2.2 sửa lại giá trị này (P10).
  - Test:
    - mặc định đúng bảng R3;
    - ghi đè một phần;
    - ngưỡng ngoài 0–1 bị từ chối;
    - số âm hay bằng 0 bị từ chối;
    - khóa lạ bị từ chối.
  - Commit: `feat(config): add clustering settings (spec 004, BR-206, BR-207)`
  - Ghi chú khi làm (2026-12-25):
    - Làm trước T2.2 theo plan mục 8, nên `similarityThreshold` mặc định tạm là 0,4. **T2.2 phải sửa giá trị này** và test mặc định đi kèm (P10).
    - Kiểu `ClusteringSettings` đặt sớm trong `packages/core/src/topic-clustering.ts` để config `satisfies` được kiểu của core như plan §3.2. File mới chỉ có kiểu, chưa có logic gom; T3.1 thêm các hàm vào đây sau khi ADR-003 được chấp nhận.
    - Ngưỡng nhận cả 0 và 1 (spec R3 ghi "từ 0 tới 1"). `windowHours` và `idfWindowDays` phải là số nguyên dương; `mentionWindowHours` và `mentionFullScore` là số dương bất kỳ.
- [ ] **T4.2** `src/topic-pairs.test.ts`: đọc `pairs.json` và `idf-titles.json`, validate bằng Zod, đo `sameEvent` ở `DEFAULT_CLUSTERING_SETTINGS.similarityThreshold` (§3.6 bước 5).
  - Test:
    - `BR-207`: độ chính xác ≥ 85% trên bộ gán nhãn (US-2.4);
    - in ra precision và recall, khớp số trong ADR-003.
  - Cần T1.3, T2.2, T3.1.
  - Commit: `test(config): measure topic clustering accuracy (spec 004, BR-207)`

## Bước 5 — `packages/db` (R4)

- [x] **T5.1** Migration `…_spec004_topics.sql`: `topics`, `topic_items`, `topic_scores` cùng ràng buộc, index, RLS và grant của §3.3. Sửa tay `database.types.ts` cho ba bảng. `migrations.test.ts` kiểm ba bảng mới.
  - Test: ba bảng có RLS; có PK, FK cascade, `topic_items.item_id` unique, `matched_item_id on delete set null`; check của `hot_score`, `hot_level`, `similarity`.
  - Commit: `feat(db): add topics tables (spec 004, BR-207)`
  - Ghi chú khi làm (2026-12-25):
    - Migration `20261225130000_spec004_topics.sql`. Chưa chạy lên project (T8.1).
    - **Thêm ngoài bảng R4 của spec:**
      - `topics.updated_at` kèm trigger `set_updated_at`. Theo quy ước của `data-model.md`, "bảng sửa được có thêm `updated_at`", mà `topics` được ghi lại ở mỗi lượt quét. `topic_scores` giữ đúng dạng `item_scores` (dùng `computed_at`); `topic_items` không bị sửa nên không cần cột này.
      - Check `first_seen_at <= last_updated_at` trên `topics`.
      - Index `topic_items (matched_item_id)`, để xóa một tin không phải quét cả bảng khi đặt `matched_item_id` về `null`.
    - `database.types.ts` sửa tay theo định dạng CLI. `topic_items_item_id_fkey` có `isOneToOne: true` vì `item_id` unique, giống cách CLI sinh. So lại khi chạy được `pnpm db:types`.
- [ ] **T5.2** `repositories.ts`: kiểu `ClusteringInputs`, `TopicRecord`, `TopicAssignment`, interface `ClusteringRepository`, `Repositories.clustering` (§3.3). Bản trong bộ nhớ `testing/in-memory-clustering.ts`, thêm `store.topics`, `store.topicItems`, `store.topicScores`.
  - Test:
    - `loadClusteringInputs` chỉ lấy tin từ `corpusSince`, kèm `topicId` và ngách ứng viên; chủ đề từ `topicsSince`, kèm mọi thành viên, kể cả thành viên cũ hơn `corpusSince`;
    - `saveTopics` upsert chủ đề; insert `topic_items` trùng `item_id` thì ném lỗi;
    - `saveTopicScores` giữ điểm mới nhất và xóa các dòng `computed_at` cũ hơn (P4);
    - xóa tin thì `topic_items` của tin đó mất theo (`BR-502`).
  - Commit: `feat(db): add in-memory clustering repository (spec 004, BR-207)`
- [ ] **T5.3** `supabase/clustering-repository.ts`, ghép vào `supabase/repositories.ts`. Đọc theo trang 1.000 dòng; nhúng ghi rõ tên khóa ngoại `topic_items_item_id_fkey`; ghi theo lô 500 dòng theo thứ tự của P2.
  - Test (client giả như `scoring-repository.test.ts`):
    - chuyển dòng sang kiểu và ngược lại;
    - dòng sai dạng thì ném lỗi có tên truy vấn;
    - chia lô đúng;
    - câu select có tên khóa ngoại;
    - xóa điểm cũ dùng `computed_at < computedAt`.
  - Commit: `feat(db): add Supabase clustering repository (spec 004, BR-207)`

## Bước 6 — `apps/worker` (R8, R9, R10)

- [ ] **T6.1** `scan-config.ts`: `ScanConfig.clustering` từ `app_settings.clustering`. `scan-fakes.ts`: tin RSS có `authorId`, có cài đặt gom.
  - Test: `app_settings.clustering` sai làm job dừng với `ScanConfigError` trước khi mở scan.
  - Commit: `feat(worker): read clustering settings (spec 004)`
- [ ] **T6.2** `jobs/cluster-step.ts`: `clusterScan(ctx, itemScores)` theo 8 bước của §3.4, cấp UUID cho chủ đề mới (P1). Thêm `cluster` vào `LOG_STEPS`.
  - Test (repository trong bộ nhớ):
    - `BR-207`: mọi tin ≤ 72 giờ chưa có chủ đề được gán; tin đã gán không đổi chủ đề ở lượt sau;
    - `BR-206`: tin RSS có `item_scores` với `velocityMethod = 'mentions'`, không có lượt xem;
    - `BR-207`: chủ đề có cả YouTube và RSS được chấm với `sourceCoverage = 2`;
    - `BR-201`: tin quá 72 giờ không được gán;
    - điểm chủ đề không còn chấm được bị xóa (P4);
    - không có tin nào thì log `skipped`, lý do `no_items`, không ghi gì;
    - log `step: 'cluster'` có đủ `counts` của spec R8.
  - Commit: `feat(worker): add cluster step (spec 004, BR-206, BR-207)`
- [ ] **T6.3** Ghép `clusterScan` vào `scan-trending.ts` và `scan-niche.ts` sau `scoreScan`. `finish` thêm `topics`, `topicScores` vào `counts`; `ScanJobResult` thêm `topics`.
  - Test:
    - hai job chạy bước `cluster` sau `score`, `scans.stats` có `topics`, `topicScores`;
    - lỗi ghi chủ đề làm scan `failed`, tin và `item_scores` đã ghi vẫn còn.
  - Commit: `feat(worker): cluster topics in both scan jobs (spec 004, BR-207)`
- [ ] **T6.4** Dry-run: `DryRunBatch` có `ClusteringRepository` (§3.5). File mới `jobs/dry-run-topics.ts` cho `topTopics`, rồi thêm `topTopics` và `topicNote` vào `DryRunSummary`.
  - Test: dry-run có `topTopics` đúng thứ tự điểm và đủ trường của spec R9; không ghi DB; tóm tắt không có id chủ đề.
  - Commit: `feat(worker): show top topics in dry runs (spec 004)`
- [x] **T6.5** `.github/workflows/jobs.yml`: nhóm `concurrency` chung `scan` cho `scan-trending` và `scan-niche`, các job khác giữ `job-<tên>` (P9).
  - Kiểm tra: đọc lại biểu thức, chạy `pnpm lint` (Prettier kiểm YAML).
  - Commit: `ci: serialize the two scan jobs (spec 004)`
  - Ghi chú khi làm (2026-12-25):
    - Nhóm là `scan` cho `scan-trending` và `scan-niche`, `job-send-digest` và `job-cleanup` cho hai job còn lại (như cũ). Thử biểu thức bằng một đoạn JavaScript tương đương cho cả bốn tên job.
    - Không trái ADR-002 ("một job không chạy hai bản cùng lúc"): điều đó vẫn đúng, chỉ thêm việc hai job quét không chạy chồng nhau.
    - Giới hạn của GitHub: mỗi nhóm chỉ giữ một lượt đang chờ. Lượt thứ ba xếp hàng sẽ thay lượt đang chờ (lượt đang chờ bị hủy). Với lịch hiện tại (phút 17 mỗi 2 giờ và phút 37 mỗi 12 giờ, mỗi lượt khoảng 15 giây) điều này gần như không xảy ra. Đã ghi trong comment của `jobs.yml`.
    - Chưa kiểm được trên GitHub: lịch đang tắt, và workflow chỉ chạy biểu thức này khi có lượt chạy tay. T8.3 chạy job trên máy nên không thử được biểu thức này. Kiểm khi người dùng chạy tay workflow `Scheduled jobs` lần đầu sau khi merge: tên nhóm hiện trong trang của lượt chạy.

## Bước 7 — Tài liệu (R11)

- [ ] **T7.1** Cập nhật tài liệu (§3.7):
  - `data-model.md`: ba bảng mới; bỏ ba cột điểm khỏi `topics`; `topic_niches` thuộc spec 005;
  - `overview.md`: bước 6 của luồng quét;
  - README: `app_settings.clustering`, cách đọc `topic_scores.score_breakdown`, `velocityMethod = 'mentions'`, `topTopics`.
  - Kiểm tra: `pnpm lint`.
  - Commit: `docs: document topic clustering (spec 004)`

## Bước 8 — Nghiệm thu với dịch vụ thật (spec mục 6)

- [ ] **T8.1** **[chờ người dùng]** Người dùng merge PR rồi chạy `migrate.yml` từ `main` (plan mục 8). Agent kiểm bằng REST: ba bảng có; secret key đọc được, publishable key không thấy dòng nào (RLS).
- [ ] **T8.2** **[cần key]** Chạy `job:scan-trending --dry-run`, ghi `topTopics` và số chủ đề nhiều tin.
- [ ] **T8.3** **[cần key]** Chạy thật `job:scan-trending` rồi `job:scan-niche`. Kiểm bằng REST, chỉ đọc:
  - mọi tin ≤ 72 giờ thuộc đúng một chủ đề;
  - tin RSS ≤ 72 giờ có `item_scores` cách `mentions`;
  - mỗi chủ đề còn chấm được có điểm cho từng ngách của nó;
  - mỗi lượt dưới 2 phút; ghi thời gian của bước `cluster`.
- [ ] **T8.4** Kiểm tay 5 chủ đề, có chủ đề nhiều nguồn nếu dữ liệu có: tính lại `hot_score` từ `score_breakdown` và `item_scores`. Ghi phân bố:
  - số chủ đề, số tin mỗi chủ đề, số chủ đề nhiều nguồn;
  - số cặp (chủ đề, ngách) theo mức hot ở mỗi ngách.
- [ ] **T8.5** **[chờ người dùng]** Agent liệt kê các chủ đề nhiều tin của lượt T8.3. Người dùng xem và xác nhận không có cặp gộp nhầm rõ ràng.
- [ ] **T8.6** Ghi chú bàn giao cuối file này. Người dùng đồng ý nghiệm thu thì đánh dấu các mục ở spec mục 6.
