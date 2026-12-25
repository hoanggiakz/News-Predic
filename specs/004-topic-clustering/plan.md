# Plan — Spec 004 Gom chủ đề

- **Spec:** [spec.md](./spec.md) (đã duyệt 2026-12-25)
- **Trạng thái plan:** Đã duyệt (2026-12-25)
- **Nhánh:** `feat/004-topic-clustering` (tách từ `main` sau PR #14)
- **Người viết:** Claude Code, 2026-12-25

Người dùng đã duyệt plan, gồm các đề xuất P1–P10, ngày 2026-12-25. Danh sách task ở [tasks.md](./tasks.md).

## 1. Điều kiện trước khi bắt đầu

| Điều kiện | Trạng thái |
|---|---|
| Spec 003 đã vào `main` và được nghiệm thu | Có (PR #12, #13, #14; nghiệm thu 2026-12-25) |
| Spec 004 đã duyệt | Có (2026-12-25) |
| Không thêm dependency | Đúng (spec mục 5). UUID của chủ đề mới dùng `crypto.randomUUID()` có sẵn trong Node (P1). |
| `.env.local` có `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY` | Có (đã dùng ở nghiệm thu spec 003) |
| Người dùng gán nhãn bộ cặp tin (R7) | **Chưa**. Cần trước khi chốt cách tách token, ngưỡng và ADR-003 (mục 5, bước 1). |
| Biến quản trị cho `pnpm db:migrate`, `pnpm db:types` | **Chưa có** trong `.env.local`. Migration lên project thật đi qua `migrate.yml` từ `main`, như spec 003 (rủi ro ở mục 8). |

## 2. Hiện trạng liên quan

- `items` có `title`, `author_id` (có thể `null`), `source_type`, `published_at`, `metrics_available`. Tin RSS có `author_id` là tên miền (`vnexpress.net`), video YouTube có `author_id` là id kênh.
- `item_niche_candidates` có ngách ứng viên của từng tin, cả tin RSS (`rss_feed`).
- `scoreScan` (spec 003) trả về `ItemScore[]` của mọi video còn trong 72 giờ ở lượt đó. Bước `cluster` dùng thẳng kết quả này, không đọc lại `item_scores`.
- `ScoreBreakdown.velocityMethod` hiện là `'percentile' | 'absolute'`.
- `normalizeText` trong core: NFC, chữ thường, gộp khoảng trắng, giữ dấu tiếng Việt.
- Chưa có bảng `topics`, `topic_items`, `topic_niches` nào trong migration.
- `jobs.yml`: nhóm `concurrency` là `job-<tên job>`, nên `scan-trending` và `scan-niche` có thể chạy chồng nhau.
- Test dùng fixture đọc bằng `new URL('../../tests/fixtures/…', import.meta.url)` (như `packages/sources`). `packages/core/tsconfig.json` đã include `tests`.

## 3. Quyết định kỹ thuật đề xuất

### 3.1 `packages/core` (R2)

Ba file mới, mỗi file dưới 300 dòng:

**`title-similarity.ts`**: `titleTokens`, `idfTable`, `titleVector`, `titleSimilarity`.
- `titleTokens`: `normalizeText`, bỏ hashtag, thay ký tự không phải chữ hay số bằng khoảng trắng, tách theo khoảng trắng. Các bước lọc thêm (bỏ token một ký tự, bỏ số và ngày tháng, ghép hai âm tiết, bỏ phần sau dấu `|`) chọn theo P6 rồi ghi vào ADR-003.
- IDF: `ln(N / df)`, giống bản đo trong spec mục 7. Token không có trong bảng IDF thì `df = 1`.
- Vector chuẩn hóa độ dài 1 và tính một lần cho mỗi tin, để cosine chỉ là tích vô hướng.

**`topic-clustering.ts`**: `ClusteringSettings`, `sameEvent`, `assignTopics`, `topicTitle`, `summarizeTopic`.
- Vào `assignTopics`: `members` (tin đã thuộc chủ đề, kèm `topicId`), `pending` (tin cần gán), `idf`, `settings`.
- Ra: mỗi tin cần gán có một `assignment`: `{ itemId, topic: { existing: topicId } | { opened: seedItemId }, matchedItemId, similarity }`. Chủ đề mới được gọi theo tin mở ra nó (P1).
- Không cần bước lọc "chủ đề còn mở" riêng: `sameEvent` đòi hai tin cách nhau tối đa `windowHours`, nên chủ đề của tin khớp luôn có `last_updated_at` trong cửa sổ (P3).
- `topicTitle(members)`: bài RSS đăng sớm nhất, không có thì tin đăng sớm nhất; cùng thời điểm thì theo `id` (spec câu hỏi 6).
- `summarizeTopic(members)`: `title`, `sourceTypes`, `sourceCoverage`, `itemCount`, `firstSeenAt`, `lastUpdatedAt`.
- Thứ tự cố định theo `publishedAt` rồi `id`.

**`topic-scores.ts`**: `mentionCount`, `mentionVelocityScore`, `scoreMentionItems`, `scoreTopics`.
- `scoreMentionItems`: chấm tin `metricsAvailable = false` cho từng ngách ứng viên đang bật, trả `ItemScore[]` cùng dạng spec 003 (P5).
- `scoreTopics`: vào các chủ đề (thành viên kèm ngách ứng viên), điểm tin của lượt này (YouTube từ `scoreScan` và RSS từ `scoreMentionItems`), ngách và ngưỡng, `settings`, `now`. Ra `TopicScore[]` và `counts` (`topics`, `topicScores`, `instant`, `digest`, `ignore`).
- `hotScore` của từng tin được tính lại bằng `hotScore()` có sẵn, chỉ thay `coverageScore`.
- `VelocityMethod` thêm `'mentions'`. `HOT_SCORE_FORMULA_VERSION` giữ `'v1'`.
- Kiểu `TopicScoreBreakdown` đúng các trường của `topic_scores.score_breakdown` trong spec R4.

### 3.2 `packages/config` (R3)

`clustering-settings.ts`: `DEFAULT_CLUSTERING_SETTINGS`, `clusteringSettingsSchema` (strictObject, `satisfies` kiểu `ClusteringSettings` của core), `ClusteringSettingsError`, `resolveClusteringSettings(override)`. Cùng cách với `resolveScoringSettings`.
- `similarityThreshold` trong `[0, 1]`, mặc định lấy từ kết quả P6.
- `windowHours`, `idfWindowDays`, `mentionWindowHours`, `mentionFullScore` là số dương.

### 3.3 `packages/db` (R4)

**Migration** `YYYYMMDDHHMMSS_spec004_topics.sql`, cùng kiểu với migration của spec 003:
- `topics`:
  - check `source_coverage >= 1`, `item_count >= 1`;
  - index `(last_updated_at desc)` để đọc các chủ đề gần đây.
- `topic_items`:
  - PK `(topic_id, item_id)`, unique `(item_id)`;
  - `matched_item_id` → `items(id) on delete set null`;
  - check `similarity between 0 and 1`.
- `topic_scores`:
  - cùng ràng buộc như `item_scores`;
  - index `(niche_id, hot_score desc)` và `(scan_id)`.
- RLS bật, không policy, `grant … to service_role`.

**Kiểu:** sửa tay `database.types.ts` cho ba bảng, như P5 của spec 003. Sinh lại khi có biến quản trị.

**`ClusteringRepository`** mới trong `Repositories` (`clustering`):
- `loadClusteringInputs({ corpusSince, topicsSince })` trả về:
  - `items`: tin đăng từ `corpusSince` (7 ngày), gồm `id`, `sourceType`, `title`, `authorId`, `publishedAt`, `metricsAvailable`, `nicheIds`, `topicId | null`. Đây vừa là tập tính IDF, vừa là nguồn của tin cần gán.
  - `topics`: chủ đề có `last_updated_at` từ `topicsSince`, kèm mọi thành viên (cùng các trường trên). Thành viên có thể cũ hơn 7 ngày, nên phải nhúng từ phía chủ đề chứ không lấy từ `items`.
- `saveTopics(topics, assignments)`: upsert `topics` theo `id` (cả chủ đề mới và chủ đề có số liệu đổi), rồi insert `topic_items`. Chia lô 500 dòng (P2).
- `saveTopicScores(scanId, scores, computedAt)`: upsert theo `(topic_id, niche_id)`, rồi xóa các dòng `computed_at < computedAt` (P4).
- Supabase: `supabase/clustering-repository.ts`. `topic_items` có hai khóa ngoại tới `items` (`item_id`, `matched_item_id`), nên mọi chỗ nhúng phải ghi rõ tên khóa ngoại (`items!topic_items_item_id_fkey`). Đọc theo trang 1.000 dòng.
- Bộ nhớ trong: `store.topics`, `store.topicItems`, `store.topicScores`. Insert `topic_items` trùng `item_id` thì ném lỗi, như ràng buộc unique thật.

### 3.4 Worker (R8)

- **`scan-config.ts`:** `ScanConfig` thêm `clustering` (đọc `app_settings.clustering`). Lỗi thành `ScanConfigError` qua `readSettings`.
- **Module mới `jobs/cluster-step.ts`:** `clusterScan(ctx, itemScores)`:
  1. `now = run.startedAt`. `corpusSince = now − idfWindowDays`; `topicsSince = now − (maxItemAgeHours + windowHours)` (P3).
  2. `loadClusteringInputs`.
  3. IDF trên tiêu đề của `items`. Tin cần gán: `topicId = null` và `isItemFresh` (BR-201).
  4. `assignTopics`, rồi cấp UUID cho chủ đề mới (P1).
  5. Dựng lại thành viên của mọi chủ đề bị đụng tới, `summarizeTopic`, `saveTopics`.
  6. `scoreMentionItems`, `saveItemScores` (dùng lại hàm của spec 003).
  7. `scoreTopics` cho mọi chủ đề có thành viên trong 72 giờ, `saveTopicScores`.
  8. Log `step: 'cluster'` kèm `counts` của spec R8. Không có tin nào trong cửa sổ thì log `skipped`, lý do `no_items`.
  - Logic nằm trong core; worker chỉ đọc, gọi và ghi.
- **`scan-trending.ts`, `scan-niche.ts`:** gọi `clusterScan` sau `scoreScan`, truyền `scored.scores`. `finish` nhận thêm `topics`, `topicScores` vào `counts`. `ScanJobResult` thêm `topics` cho tóm tắt dry-run.
- **`LOG_STEPS`** thêm `cluster`.
- **`jobs.yml`:** nhóm `concurrency` của `scan-trending` và `scan-niche` thành `scan`; các job khác giữ `job-<tên>` (P9).

### 3.5 `--dry-run` (R9)

- `DryRunBatch` thêm `ClusteringRepository`:
  - `loadClusteringInputs` trả các tin của lô (id là `itemKey`), không có chủ đề nào;
  - `saveTopics` và `saveTopicScores` giữ lại trong bộ nhớ để tóm tắt, không ghi gì.
- UUID của chủ đề trong dry-run cũng dùng `crypto.randomUUID()`. Tóm tắt không in id.
- `DryRunSummary` thêm `topTopics` (10 cặp chủ đề–ngách điểm cao nhất, các trường của spec R9) và `topicNote` (chủ đề chỉ gom từ tin của lượt dry-run).
- `dry-run.ts` đã 201 dòng, nên phần `topTopics` để trong file riêng `jobs/dry-run-topics.ts`.

### 3.6 Bộ cặp gán nhãn (R7)

1. Script tạm trong scratchpad (không commit) đọc DB qua REST, chỉ đọc, rồi chọn 60 cặp trong 48 giờ gần nhất:
   - mọi cặp có độ giống ≥ 0,25 theo cách đo trong spec mục 7;
   - các cặp chung mẫu tiêu đề;
   - các cặp chọn ngẫu nhiên.
2. Agent ghi `specs/004-topic-clustering/labels.md`: bảng 60 cặp, mỗi dòng có hai tiêu đề, loại nguồn, tác giả có trùng không, và cột **Nhãn** để trống. Agent không điền gợi ý, để nhãn không bị ảnh hưởng.
3. Người dùng điền `same` hoặc `different` vào cột Nhãn.
4. Agent chuyển bảng thành `packages/core/tests/fixtures/topic-pairs/pairs.json`, kèm `idf-titles.json` (tiêu đề 7 ngày chụp cùng lúc). Khi đọc, cả hai file được validate bằng Zod.
   - Fixture chỉ chứa tiêu đề, loại nguồn, mã băm của `authorId`, `publishedAt` và nhãn. Không có id nội bộ.
   - `authorId` chỉ dùng để so trùng, nên lưu mã băm là đủ.
5. Test `topic-pairs.test.ts` đo độ chính xác ở ngưỡng mặc định, đòi ≥ 85% (US-2.4), và in ra precision và recall.

### 3.7 Tài liệu (R11)

- **ADR-003** (`docs/adr/ADR-003-topic-clustering.md`):
  - viết sau khi có kết quả P6: phương pháp, cách tách token, ngưỡng, precision và recall, các phương án đã loại;
  - trạng thái `Đề xuất`, người dùng duyệt thì đổi thành `Đã chấp nhận`;
  - thêm vào `docs/adr/README.md`.
- **`data-model.md`:** ba bảng mới; bỏ ba cột điểm khỏi `topics`; ghi `topic_niches` thuộc spec 005.
- **`overview.md`:** bước 6 của luồng quét.
- **README:** `app_settings.clustering`, cách đọc `topic_scores.score_breakdown`, `velocityMethod = 'mentions'`, `topTopics`.
- **Glossary:** "Tốc độ được nhắc tới", "Điểm hot của chủ đề", "Chủ đề còn mở". Ghi trong cùng commit với code đưa ra khái niệm đó (AGENTS.md mục 2.3).

## 4. Danh sách file sẽ tạo hoặc đổi

| File | Việc |
|---|---|
| `specs/004-topic-clustering/labels.md` | mới, người dùng gán nhãn |
| `packages/core/tests/fixtures/topic-pairs/pairs.json`, `idf-titles.json` | mới |
| `packages/core/src/title-similarity.ts` (+ test) | mới |
| `packages/core/src/topic-clustering.ts` (+ test) | mới |
| `packages/core/src/topic-scores.ts` (+ test) | mới |
| `packages/core/src/topic-pairs.test.ts` | mới, đo độ chính xác |
| `packages/core/src/hot-score.ts`, `score-items.ts`, `index.ts` | `'mentions'`, export |
| `packages/config/src/clustering-settings.ts` (+ test), `index.ts` | mới, export |
| `packages/db/supabase/migrations/…_spec004_topics.sql` | mới |
| `packages/db/src/database.types.ts` | ba bảng mới |
| `packages/db/src/repositories.ts` | `ClusteringRepository` và kiểu |
| `packages/db/src/supabase/clustering-repository.ts` (+ test), `repositories.ts` | mới, ghép vào |
| `packages/db/src/testing/in-memory-clustering.ts` (+ test), `in-memory-store.ts`, `in-memory-repositories.ts` | mới, ghép vào |
| `packages/db/src/migrations.test.ts` | ba bảng mới |
| `apps/worker/src/jobs/scan-config.ts` | `clustering` |
| `apps/worker/src/jobs/cluster-step.ts` (+ test) | mới |
| `apps/worker/src/jobs/scan-trending.ts`, `scan-niche.ts`, `scan-run.ts` | gọi bước `cluster`, đếm thêm |
| `apps/worker/src/logger.ts` | `cluster` |
| `apps/worker/src/jobs/dry-run-scoring.ts`, `dry-run.ts`, `dry-run-topics.ts` (mới) (+ test) | `ClusteringRepository` của dry-run, `topTopics` |
| `apps/worker/tests/scan-fakes.ts` | tin RSS có tác giả, cài đặt gom |
| `.github/workflows/jobs.yml` | nhóm `concurrency` chung `scan` |
| `docs/adr/ADR-003-topic-clustering.md`, `docs/adr/README.md` | mới, danh sách |
| `docs/architecture/data-model.md`, `overview.md`, `README.md`, `docs/product/glossary.md` | tài liệu |

## 5. Thứ tự làm

1. **Bộ cặp gán nhãn:** chọn cặp, ghi `labels.md`. **Dừng chờ người dùng gán nhãn.**
2. **Core, phần độ giống:**
   - viết `title-similarity.ts`;
   - chuyển nhãn thành fixture;
   - thử các cách tách token và ngưỡng (P6).
3. **ADR-003.** **Dừng chờ người dùng duyệt** trước khi làm bước 4.
4. **Core, phần gom và chấm:** `topic-clustering.ts`, `topic-scores.ts`, `'mentions'`, test độ chính xác.
5. **Config:** `clustering-settings.ts`.
6. **DB:**
   - migration và kiểu;
   - repository trong bộ nhớ;
   - repository Supabase.
7. **Worker:**
   - `scan-config`;
   - `cluster-step` và ghép vào hai job;
   - dry-run;
   - `jobs.yml`.
8. **Tài liệu.**
9. **Nghiệm thu với dịch vụ thật:**
   - merge, chạy `migrate.yml`;
   - dry-run, rồi chạy thật hai job;
   - kiểm tay 5 chủ đề;
   - người dùng xem các chủ đề nhiều tin;
   - ghi phân bố.

## 6. Cách kiểm tra

- Mỗi task: `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Các test ở mục 4 của spec, chia theo package như trên.
- Nghiệm thu thật: đọc DB qua REST bằng script tạm, chỉ đọc và chỉ in số liệu, như spec 003. Kiểm tay bằng cách tính lại điểm chủ đề từ `score_breakdown` và `item_scores`. Kiểm "mỗi tin ≤ 72 giờ thuộc đúng một chủ đề" bằng cách đếm tin không có `topic_items`.

## 7. Câu hỏi và quyết định

- **P1. Id của chủ đề mới.** Core gọi chủ đề mới theo tin mở ra nó (`seedItemId`), nên vẫn là hàm thuần. Worker cấp UUID bằng `crypto.randomUUID()` rồi mới ghi.
  - Phương án khác: để DB tạo id rồi đọc lại. Cách này phải ghép dòng trả về với chủ đề, mà PostgREST không hứa giữ thứ tự.
- **P2. Ghi nhiều bảng không cần transaction.** Thứ tự ghi: `topics` (upsert), `topic_items`, `item_scores` của tin RSS, `topic_scores`.
  - Lỗi giữa chừng thì scan `failed`. Lượt sau tự sửa:
    - tin chưa có `topic_items` được gán lại;
    - số liệu của chủ đề luôn được tính lại từ thành viên;
    - điểm được chấm lại.
  - Chủ đề đã ghi mà chưa có tin nào thì không bao giờ được chấm. Job `cleanup` xóa nó sau.
  - Phương án khác: hàm SQL (`rpc`) ghi tất cả trong một transaction. Chặt hơn, nhưng thêm logic vào SQL và khó test bằng bộ nhớ trong.
- **P3. Phạm vi đọc.** Tập IDF và tin cần gán lấy từ `items` trong 7 ngày. Chủ đề có thể nhận tin hoặc cần chấm có `last_updated_at` trong `maxItemAgeHours + windowHours` (120 giờ). Tin cần gán đăng trong 72 giờ, và tin khớp với nó đăng cách nó tối đa 48 giờ, nên không bỏ sót chủ đề nào.
- **P4. Xóa điểm chủ đề hết hạn** (spec câu hỏi 8) bằng `delete … where computed_at < computedAt` ngay sau upsert. Mọi cặp không được chấm lại ở lượt này đều bị xóa, kể cả cặp của ngách vừa tắt. Đúng vì hai job không chạy chồng nhau nữa (P9).
- **P5. Điểm của tin RSS:**
  - dùng chung bảng `item_scores` và kiểu `ItemScore`;
  - trong `score_breakdown`: `velocity` = `sampleSize` = số tin được nhắc tới, `velocityMethod = 'mentions'`;
  - `scoreItems` của spec 003 vẫn bỏ qua tin không có số liệu, phần đó không đổi.
- **P6. Chọn cách tách token và ngưỡng** trên bộ gán nhãn:
  - thử 4–6 cách tách token (mục 3.1) với các ngưỡng từ 0,30 tới 0,70, bước 0,05;
  - chọn cách có độ chính xác cao nhất; ngang nhau thì lấy cách có precision cao hơn, vì PRD chọn ngưỡng chặt;
  - bảng kết quả đầy đủ ghi vào ADR-003;
  - với 60 cặp, kết quả có thể quá khớp với bộ này. Ghi rõ trong ADR, và xem lại khi có thêm dữ liệu.
- **P7. `authorId` trong fixture lưu mã băm SHA-256** (`node:crypto`), không lưu giá trị thật. Chỉ cần biết hai tin có cùng tác giả hay không.
- **P8. Bước `cluster` nhận điểm tin YouTube từ `scoreScan`**, không đọc lại `item_scores`. Bước `score` đã chấm lại mọi video còn trong 72 giờ ở chính lượt này, nên dữ liệu trong bộ nhớ là mới nhất.
- **P9. `jobs.yml`:** dùng biểu thức `startsWith(needs.resolve.outputs.job, 'scan-')` để chọn nhóm `scan` cho hai job quét. Lượt sau chờ lượt trước, không hủy.
- **P10. Ngưỡng tạm trước khi có kết quả P6:** code và test dùng `similarityThreshold` truyền vào. Chỉ giá trị mặc định trong config chờ P6.

## 8. Rủi ro

- **Chờ người dùng ở hai chỗ:** gán nhãn (bước 1) và duyệt ADR-003 (bước 3). Hai việc này chặn phần gom, không chặn phần config, DB và kiểu. Nếu phải chờ lâu, agent có thể làm trước bước 5 và phần migration của bước 6.
- **Bộ gán nhãn ít cặp cùng sự kiện khác nguồn:** đo ngày 2026-12-25 chỉ có 2 cặp YouTube–RSS ở độ giống ≥ 0,40. Recall trên loại cặp này sẽ có sai số lớn.
- **Lần chạy đầu sau khi triển khai** phải gán khoảng 300–500 tin còn trong 72 giờ. Số phép so sánh vẫn nhỏ (dưới 1 triệu tích vô hướng), ước tính dưới 1 giây. Thời gian thật ghi vào nghiệm thu.
- **IDF thay đổi theo ngày:** cùng một cặp tin có thể có độ giống khác nhau ở hai lượt quét. Không ảnh hưởng vì tin chỉ được gán một lần; `topic_items.similarity` giữ giá trị lúc gán.
- **Nhúng nhiều khóa ngoại trong PostgREST:** quên ghi tên khóa ngoại thì lỗi "more than one relationship". Kiểm bằng nghiệm thu thật, như P3 của spec 003.
- **Migration chỉ chạy được qua `migrate.yml` từ `main`**, vì chưa có biến quản trị. Phải merge code trước khi nghiệm thu thật. Bước `cluster` lỗi nếu bảng chưa có, nên cần chạy migration ngay sau merge và trước lượt quét tiếp theo. `jobs.yml` hiện đang tắt lịch nên chưa có lượt tự chạy.

## 9. Ngoài phạm vi (ghi lại, không làm)

- `topic_niches` và tiêu đề do AI viết: spec 005.
- Gộp chủ đề, gom lại từ đầu, embedding: cần ADR mới.
- Dọn chủ đề rỗng, `item_scores` và `topic_scores` cũ trong job `cleanup` (BR-502).
- PRD dòng 117 ghi dashboard là spec 006, bảng kế hoạch ghi 007: chưa sửa (`docs/product/` chỉ sửa khi task yêu cầu).
