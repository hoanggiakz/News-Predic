# Spec 004 — Gom chủ đề

- **Trạng thái:** Đã duyệt (2026-12-25), gồm các đề xuất ở mục 7
- **Ngày:** 2026-12-25
- **Phụ thuộc:** Spec 003 hoàn tất (đã merge vào `main`, PR #12, #13, #14; nghiệm thu 2026-12-25).
- **BR liên quan:** BR-201, BR-204, BR-205, BR-206, BR-207, BR-502 (xóa theo tin), BR-504, BR-603
- **Tài liệu liên quan:** `docs/product/glossary.md` (`topic`, `sourceCoverage`, `itemScore`), `docs/architecture/data-model.md` (`topics`, `topic_items`, `topic_niches`), `docs/architecture/overview.md` (bước 6 của luồng quét), PRD US-2.4, PRD câu hỏi mở 2, rủi ro "Gom chủ đề sai"

## 1. Mục tiêu

Gom các tin nói về cùng một sự kiện trong vòng 48 giờ thành **chủ đề** (BR-207), rồi tính **điểm hot của chủ đề** cho từng ngách. Chủ đề là đơn vị mà spec 005 làm giàu bằng AI và spec 006 gửi cho creator.

Kết thúc spec này:
- Có ADR-003 đã được duyệt cho cách gom chủ đề (PRD câu hỏi mở 2).
- Mọi tin còn trong cửa sổ 72 giờ thuộc đúng một chủ đề. Tin không giống tin nào thì là chủ đề một tin.
- Tin không có số liệu (RSS) có điểm hot, tính bằng tốc độ được nhắc tới (BR-206).
- Mỗi chủ đề còn chấm được có điểm hot cho từng ngách của nó, tính với độ phủ nguồn của cả chủ đề (BR-207).
- Có bộ cặp tin gán nhãn tay. Cách gom đạt độ chính xác ≥ 85% trên bộ này (US-2.4).

## 2. Phạm vi

### Trong phạm vi
1. ADR-003: cách đo độ giống nhau giữa hai tin và ngưỡng gom (câu hỏi 1).
2. Hàm thuần trong `packages/core`: độ giống nhau giữa tiêu đề, gán tin vào chủ đề, tốc độ được nhắc tới, điểm chủ đề.
3. Cài đặt gom chủ đề (`app_settings.clustering`), đọc và validate trong `packages/config`.
4. Bảng mới `topics`, `topic_items`, `topic_scores` (migration, RLS, kiểu) và truy vấn trong `packages/db`.
5. Bước `cluster` ở cuối cả hai job quét, sau bước `score`.
6. Ghi `item_scores` cho tin RSS (cách tính `mentions`).
7. Bộ cặp tin gán nhãn và test đo độ chính xác.
8. `--dry-run` có thêm phần chủ đề.
9. Cập nhật `data-model.md`, `overview.md`, README, glossary.

### Ngoài phạm vi
- **Gán chủ đề vào ngách bằng AI** (`topic_niches.relevance_score`, BR-303) và tiêu đề do AI viết: spec 005. Spec này dùng **ngách ứng viên** của các tin trong chủ đề, như spec 003.
- **Gộp hai chủ đề đã có, tách một chủ đề, chuyển tin sang chủ đề khác.** Mỗi tin được gán một lần (câu hỏi 5).
- Gom bằng embedding hoặc LLM (câu hỏi 1). Có thể làm sau, khi spec 005 đã chọn nhà cung cấp, bằng một ADR mới.
- Gửi Telegram: spec 006. Giao diện xem chủ đề: spec 007. Nguồn Threads: spec 008.
- Dọn điểm cũ trong `item_scores` (ghi chú bàn giao spec 003): việc của job `cleanup` (BR-502).
- Đổi dạng công thức điểm hot (v2).

## 3. Yêu cầu chi tiết

### R1 — ADR-003: cách gom chủ đề

Viết `docs/adr/ADR-003-topic-clustering.md`, trạng thái `Đề xuất`, theo mẫu trong `docs/adr/README.md`. Người dùng duyệt ADR trước khi code phần gom (AGENTS.md mục 2.9).

Nội dung theo đề xuất ở câu hỏi 1:
- Độ giống nhau giữa hai tin là cosine TF-IDF trên token của **tiêu đề** đã chuẩn hóa (`normalizeText` có sẵn trong core). IDF tính trên tiêu đề của mọi tin đăng trong `idfWindowDays` ngày.
- Hai tin cùng tác giả (`authorId` giống nhau, khác `null`) không bao giờ được coi là cùng sự kiện. Lý do: tin cùng kênh hay cùng trang báo hay dùng chung mẫu tiêu đề, và gộp chúng không làm tăng độ phủ nguồn.
- Ngưỡng `similarityThreshold` là cấu hình. Giá trị mặc định chọn trên bộ cặp gán nhãn (R7), ưu tiên ngưỡng chặt như PRD đề ra.
- Cách tách token (từng âm tiết, ghép hai âm tiết, bỏ token ngắn hay token là số) chọn ở bước plan, cũng dựa trên bộ gán nhãn, rồi ghi vào ADR.

### R2 — `packages/core`: các hàm gom và chấm chủ đề

Mọi hàm là hàm thuần, nhận thời gian qua tham số.

| Hàm | Định nghĩa |
|---|---|
| `titleTokens(title)` | Token của tiêu đề theo ADR-003. |
| `idfTable(titles)` | Trọng số IDF của từng token trên tập tiêu đề. |
| `titleSimilarity(a, b, idf)` | Cosine TF-IDF, từ 0 tới 1. |
| `sameEvent(a, b, idf, settings)` | `true` khi khác tác giả (R1), hai tin đăng cách nhau không quá `windowHours` và `titleSimilarity ≥ similarityThreshold`. |
| `assignTopics({ openTopics, newItems, idf, settings })` | Gán tin mới vào chủ đề theo R5. Trả về tin nào vào chủ đề có sẵn nào (kèm tin giống nhất và độ giống), tin nào mở chủ đề mới. |
| `mentionCount(topicItems, now, { mentionWindowHours })` | Số tin của chủ đề đăng trong `mentionWindowHours` giờ trước `now`, mọi loại nguồn (BR-206, câu hỏi 4). |
| `mentionVelocityScore(count, { mentionFullScore })` | `min(count / mentionFullScore, 1)`. |
| `scoreTopic(topic, niche, itemScores, settings)` | Điểm của chủ đề cho một ngách theo R6. |

- Cách tính `velocityMethod` có thêm giá trị `mentions`. Phiên bản công thức giữ `v1` (câu hỏi 9).
- Thứ tự xử lý tin cố định (theo `publishedAt` rồi theo `id`), để cùng một đầu vào luôn ra cùng một kết quả.

### R3 — `packages/config`: cài đặt gom chủ đề

`resolveClusteringSettings(override)` theo cùng cách với `resolveScoringSettings`: ghép `app_settings.clustering` lên giá trị mặc định, validate bằng Zod, sai thì ném lỗi. Job quét đổi lỗi này thành `ScanConfigError`.

| Khóa | Mặc định | Ghi chú |
|---|---|---|
| `windowHours` | `48` | BR-207 |
| `similarityThreshold` | chọn ở R7 | Ngưỡng của `titleSimilarity`, từ 0 tới 1 |
| `idfWindowDays` | `7` | Tập tiêu đề để tính IDF |
| `mentionWindowHours` | `2` | BR-206 |
| `mentionFullScore` | `3` | Số tin được nhắc tới trong 2 giờ ứng với `velocityScore = 1` (câu hỏi 4) |

Trọng số, `maxItemAgeHours`, `coverageCap` và ngưỡng mức hot dùng lại của spec 003 (`app_settings.scoring`, `app_settings.thresholds`, `niches.threshold_*`).

### R4 — `packages/db`: bảng chủ đề

`topics`:

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| title | text not null | Theo câu hỏi 6 |
| source_coverage | smallint not null | Số loại nguồn khác nhau trong chủ đề |
| item_count | integer not null | |
| first_seen_at | timestamptz not null | `publishedAt` sớm nhất trong các tin |
| last_updated_at | timestamptz not null | `publishedAt` muộn nhất trong các tin. Dùng để biết chủ đề còn mở không (R5) |
| created_at | timestamptz not null default now() | |

`topic_items`:

| Cột | Kiểu | Ghi chú |
|---|---|---|
| topic_id | uuid FK → topics, on delete cascade | PK (topic_id, item_id) |
| item_id | uuid FK → items, on delete cascade | **unique**: một tin thuộc đúng một chủ đề |
| matched_item_id | uuid FK → items, on delete set null, null được | Tin giống nhất lúc gán. `null` với tin mở chủ đề |
| similarity | real, null được | Độ giống với `matched_item_id` |
| created_at | timestamptz not null default now() | |

`topic_scores` (câu hỏi 2), cùng dạng `item_scores`:

| Cột | Kiểu | Ghi chú |
|---|---|---|
| topic_id | uuid FK → topics, on delete cascade | PK (topic_id, niche_id) |
| niche_id | uuid FK → niches, on delete cascade | |
| scan_id | uuid FK → scans | |
| computed_at | timestamptz not null | |
| hot_score | smallint not null | 0–100 |
| hot_level | text not null | `instant` \| `digest` \| `ignore` |
| score_breakdown | jsonb not null | `bestItemId`, `velocityScore`, `velocityMethod`, `recencyScore`, `coverageScore`, `sourceCoverage`, `sourceTypes`, `itemCount`, `weights`, `thresholds`, `formulaVersion` |
| created_at | timestamptz not null default now() | |

- `topics` **không có** cột `hot_score`, `hot_level`, `score_breakdown` như `data-model.md` đang ghi, vì ngưỡng mức hot là của từng ngách. Điểm nằm trong `topic_scores`. Cập nhật `data-model.md` cho khớp.
- `topic_niches` không tạo trong spec này. Bảng có cột `relevance_score` do AI chấm, nên để spec 005 tạo.
- RLS bật như mọi bảng, không có policy (chỉ worker ghi bằng secret key).
- Tin bị xóa (BR-502) thì dòng `topic_items` bị xóa theo. Chủ đề không còn tin nào do job `cleanup` xóa (spec của `cleanup`).
- Truy vấn mới (tên chốt ở plan):
  - đọc tiêu đề và `authorId` của mọi tin đăng trong `idfWindowDays` ngày, kèm chủ đề của tin (nếu đã gán);
  - đọc các chủ đề còn mở cùng tin của chúng;
  - ghi chủ đề mới, `topic_items`, cập nhật `topics`;
  - upsert `topic_scores`, xóa `topic_scores` của chủ đề không còn chấm được (câu hỏi 8).

### R5 — Gán tin vào chủ đề

- **Tin cần gán:** tin đăng trong `maxItemAgeHours` giờ (BR-201) mà chưa thuộc chủ đề nào. Gồm cả tin của các lượt quét trước.
- **Chủ đề còn mở:** chủ đề có `last_updated_at` trong `windowHours` giờ trước `publishedAt` của tin đang xét (BR-207).
- Với mỗi tin cần gán, theo thứ tự `publishedAt`:
  1. So với từng tin của mọi chủ đề còn mở, kể cả chủ đề vừa mở trong lượt này.
  2. Lấy tin giống nhất thỏa `sameEvent`. Có thì tin vào chủ đề của tin đó. Không có thì tin mở chủ đề mới.
  3. Cập nhật `source_coverage`, `item_count`, `first_seen_at`, `last_updated_at`, `title` của chủ đề.
- Tin đã gán không đổi chủ đề ở lượt sau. Không gộp hai chủ đề (câu hỏi 5).

### R6 — Điểm của tin RSS và điểm chủ đề

**Tin không có số liệu** (`metricsAvailable = false`):
- `velocityScore = mentionVelocityScore(mentionCount(...))`, tính theo chủ đề của tin, mốc là lúc bắt đầu lượt quét (BR-206).
- `coverageScore` với `sourceCoverage = 1` và `recencyScore` như spec 003. Ghi vào `item_scores` cho từng ngách ứng viên, `velocityMethod = 'mentions'`, `sampleSize` là số tin được nhắc tới.
- Không ước đoán lượt xem hay lượt thích (BR-206).

**Điểm chủ đề cho ngách N** (câu hỏi 3):
- Ngách của chủ đề là hợp các ngách ứng viên của các tin trong chủ đề.
- Với N, xét các tin của chủ đề có N là ngách ứng viên, đăng trong `maxItemAgeHours` giờ (BR-201), đã có `item_scores` cho N ở lượt này.
- Mỗi tin được tính lại: `hotScore` với `velocityScore` và `recencyScore` của chính tin đó, `coverageScore` từ `sourceCoverage` của **cả chủ đề** (BR-207).
- Điểm chủ đề là điểm cao nhất trong các tin đó. `hotLevel` theo ngưỡng của N (BR-205). `bestItemId` là tin cho điểm cao nhất; bằng điểm thì lấy tin đăng sớm hơn.
- Chủ đề không còn tin nào chấm được cho N thì không có điểm cho N.

Hệ quả: chủ đề chỉ có một loại nguồn có điểm bằng điểm tin cao nhất. Hiện có hai loại nguồn (`youtube`, `rss`), nên điểm chủ đề cao nhất là 90 (50 + 20 + 20). Mức `instant` chỉ xảy ra khi chủ đề có cả video YouTube và bài báo.

### R7 — Bộ cặp tin gán nhãn

- Agent chọn từ dữ liệu thật ít nhất 60 cặp tin (câu hỏi 7): mọi cặp có `titleSimilarity` từ 0,25 trở lên trong 48 giờ, thêm các cặp chung mẫu tiêu đề và các cặp chọn ngẫu nhiên. Người dùng gán nhãn `same` hoặc `different`.
- Lưu thành fixture JSON trong `packages/core` (vị trí chốt ở plan): tiêu đề, `authorId`, `sourceType`, `publishedAt`, nhãn. Chỉ gồm dữ liệu công khai từ nguồn, không có id nội bộ.
- Một tập tiêu đề kèm theo để tính IDF, chụp cùng lúc với bộ cặp, để test không phụ thuộc DB.
- Test trong core đo độ chính xác của `sameEvent` ở ngưỡng mặc định, phải ≥ 85% (US-2.4). Test cũng in ra precision và recall để ghi vào ADR-003.

### R8 — Bước `cluster` trong job quét

Thêm vào cả `scan-trending` và `scan-niche`, sau bước `score`, trước khi đóng scan:
1. Đọc dữ liệu theo R4.
2. Gán tin vào chủ đề (R5), ghi chủ đề và `topic_items`.
3. Chấm tin không có số liệu (R6), ghi `item_scores`.
4. Chấm mọi chủ đề có ít nhất một tin trong `maxItemAgeHours` giờ, cho từng ngách (R6). Ghi `topic_scores` một lần cho cả lượt, xóa điểm của chủ đề không còn chấm được.
5. Log một dòng `step: "cluster"`, `counts`: `assigned` (tin được gán ở lượt này), `newTopics`, `joined` (tin vào chủ đề có sẵn), `mentionScores` (cặp tin RSS–ngách được chấm), `topics` (chủ đề được chấm), `topicScores`, `instant`, `digest`, `ignore`.
- Lỗi ở bước `cluster` làm lượt quét `failed`, như bước `score`. Tin và `item_scores` đã ghi ở các bước trước vẫn giữ.
- Ngách đã tắt không có điểm chủ đề (BR-603), vì chỉ ngách đang bật có trong cấu hình đầu lượt.
- `scans.stats` có thêm `topics`, `topicScores`.
- Hai job quét không được chạy cùng lúc (câu hỏi 10).

### R9 — `--dry-run`

- Dry-run không đọc DB. Chủ đề chỉ gom từ tin của chính lượt quét, IDF tính trên tiêu đề của lượt đó. Tóm tắt ghi rõ điều này.
- Tóm tắt có thêm `topTopics`: 10 cặp (chủ đề, ngách) điểm cao nhất, gồm tiêu đề, ngách, `hotScore`, `hotLevel`, `sourceTypes`, số tin và tiêu đề các tin.

### R10 — Log, biến môi trường

- Log như spec 001 R11, thêm `step: "cluster"` (R8 bước 5). Không log toàn bộ danh sách tiêu đề ở môi trường production.
- Không thêm biến môi trường.

### R11 — Tài liệu

- `docs/adr/README.md`: thêm ADR-003 vào danh sách.
- `data-model.md`: `topics`, `topic_items`, `topic_scores` theo R4; ghi `topic_niches` thuộc spec 005.
- `overview.md`: bước 6 của luồng quét.
- README: `app_settings.clustering`, cách đọc `topic_scores.score_breakdown`, `velocityMethod = 'mentions'`, tóm tắt dry-run mới.
- Glossary: thêm "Tốc độ được nhắc tới" (`mentionVelocity`), "Điểm hot của chủ đề" (`topicScore`), "Chủ đề còn mở" (`openTopic`).

## 4. Test

Không test nào gọi DB thật, mạng hay LLM.

| Package | Test (tên chứa mã BR) |
|---|---|
| core | `titleSimilarity`: hai tiêu đề giống hệt là 1, không chung token là 0, đối xứng |
| core | `sameEvent`: cùng `authorId` thì `false` dù tiêu đề giống hệt; `authorId = null` không bị coi là cùng tác giả |
| core | `sameEvent`: hai tin cách nhau hơn 48 giờ thì `false` (BR-207) |
| core | `assignTopics`: tin vào chủ đề của tin giống nhất; không tin nào đạt ngưỡng thì mở chủ đề mới; chủ đề có `last_updated_at` quá 48 giờ không nhận tin mới (BR-207) |
| core | `assignTopics`: cùng đầu vào, khác thứ tự mảng, ra cùng kết quả |
| core | `mentionCount`: chỉ đếm tin trong 2 giờ trước `now`, đếm cả tin YouTube (BR-206) |
| core | `mentionVelocityScore`: 1, 3 và trên 3 tin (BR-206) |
| core | `scoreTopic`: lấy điểm cao nhất, tính lại với `sourceCoverage` của cả chủ đề; ví dụ tính tay khớp (BR-207, BR-204) |
| core | `scoreTopic`: tin cũ hơn 72 giờ không tính vào điểm chủ đề (BR-201) |
| core | `scoreTopic`: chỉ xét tin có ngách đang chấm là ngách ứng viên; ngưỡng riêng của ngách (BR-205) |
| core | Bộ cặp gán nhãn: độ chính xác ≥ 85% ở ngưỡng mặc định (US-2.4) |
| config | `resolveClusteringSettings`: mặc định đúng; ghi đè một phần; ngưỡng ngoài 0–1 bị từ chối |
| db | Migration: ba bảng có RLS, PK, FK cascade, `topic_items.item_id` unique |
| db | Repository trong bộ nhớ: một tin không vào hai chủ đề; upsert `topic_scores` giữ điểm mới nhất; xóa điểm chủ đề hết hạn |
| worker | Bước `cluster` gán mọi tin ≤ 72 giờ chưa có chủ đề; tin đã gán không đổi chủ đề ở lượt sau (BR-207) |
| worker | Tin RSS có `item_scores` với `velocityMethod = 'mentions'`, không có lượt xem (BR-206) |
| worker | Chủ đề có cả YouTube và RSS được chấm với `sourceCoverage = 2` (BR-207) |
| worker | `app_settings.clustering` sai làm job dừng với `ScanConfigError` trước khi mở scan |
| worker | Lỗi ghi chủ đề làm scan `failed`, tin và `item_scores` đã ghi vẫn còn |
| worker | Dry-run có `topTopics` |

## 5. Dependency cần duyệt

Không thêm dependency. TF-IDF và cosine viết trong core.

## 6. Tiêu chí nghiệm thu

- [ ] ADR-003 được người dùng duyệt (`Đã chấp nhận`).
- [ ] Bộ cặp gán nhãn có ít nhất 20 cặp (đề xuất 60), độ chính xác ≥ 85% ở ngưỡng mặc định. Precision và recall ghi trong ADR-003.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Mọi test ở mục 4 tồn tại và pass.
- [ ] Migration chạy trên project thật; ba bảng mới bật RLS.
- [ ] `scan-trending` và `scan-niche` thật: mọi tin ≤ 72 giờ thuộc đúng một chủ đề; tin RSS ≤ 72 giờ có `item_scores` cách `mentions`; mỗi chủ đề còn chấm được có điểm cho từng ngách của nó.
- [ ] Kiểm tra tay 5 chủ đề, trong đó có chủ đề nhiều nguồn nếu dữ liệu có: tính lại từ `score_breakdown` và `item_scores` ra đúng `hot_score`.
- [ ] Người dùng xem các chủ đề nhiều tin của một lượt quét thật và không thấy cặp gộp nhầm rõ ràng.
- [ ] Phân bố thật ghi vào ghi chú bàn giao: số chủ đề, số tin mỗi chủ đề, số chủ đề nhiều nguồn, số cặp (chủ đề, ngách) theo mức hot mỗi ngách.
- [ ] Một lượt `scan-trending` (thu thập, chấm điểm, gom chủ đề) dưới 2 phút.

## 7. Câu hỏi mở

> **Đã trả lời (người dùng, 2026-12-25):** làm theo mọi đề xuất dưới đây. Gom bằng TF-IDF trên tiêu đề, không gom tin cùng tác giả, ghi vào ADR-003. Điểm chủ đề trong bảng `topic_scores` theo từng ngách. Thang tốc độ được nhắc tới `min(số tin / 3, 1)`. Gán dần, không gộp chủ đề. Bộ 60 cặp gán nhãn. Hai job quét dùng chung nhóm `concurrency`.

Số liệu đo trên database thật ngày 2026-12-25: 285 tin đăng trong 48 giờ (118 RSS, 167 YouTube), IDF tính trên 643 tiêu đề của 7 ngày, tiêu đề tách theo âm tiết.

1. **Gom bằng cách nào?** (PRD câu hỏi mở 2.) *Đề xuất: TF-IDF cosine trên tiêu đề, viết trong core, không gom hai tin cùng tác giả, ngưỡng chặt chọn trên bộ gán nhãn. Ghi vào ADR-003.*
   - Lý do: không cần dependency, không gọi mạng, chạy được ngay trong bước quét, cùng đầu vào thì cùng kết quả, test được bằng fixture. Spec 005 chưa có nhà cung cấp LLM; `LLM_API_KEY` và `LLM_MODEL` đang trống.
   - Số liệu, các cặp điểm cao nhất (y = YouTube, r = RSS; cột cuối là nhận định của agent, sẽ được người dùng gán nhãn lại ở R7):

     | Điểm | Cặp | Cùng tác giả | Cùng sự kiện? |
     |---|---|---|---|
     | 0,60 | y–y: hai video review phim *King* | không | có |
     | 0,53 | r–r: FLC bán nhà xã hội / Hà Nội mở bán 2.600 căn nhà xã hội | có | không |
     | 0,53 | y–y: hai video sửa điện thoại của cùng một cửa hàng | có | không |
     | 0,50 | y–y: review phim *King* (cặp thứ hai) | không | có |
     | 0,47 | y–y: hai video "… \| Oppa Huy" | không | không |
     | 0,46 | y–y: "24 tháng 12, 2026" / "Thanh lý điện thoại cũ … 24/12/2026" | không | không |
     | 0,46 | r–y: "Vụ AI tổ chức đám cưới …" / "AI 'sinh con', tổ chức đám cưới …" | không | có |
     | 0,42 | r–y: Volkswagen ID. ERA 9X ra mắt (báo và video) | không | có |
     | 0,31 | r–r: "… – ai sai?" (hai vụ tai nạn khác nhau) | có | không |
     | 0,31 | r–r: Honda SH 350i / Honda X-ADV "giá từ … triệu đồng" | có | không |

   - Từ 0,40 trở lên có 8 cặp; bỏ cặp cùng tác giả còn 6, trong đó 4 cặp đúng. Chỉ 2 cặp khác loại nguồn (đám cưới AI, Volkswagen). Hai cặp sai còn lại do tiêu đề chứa tên kênh hoặc ngày tháng; cách tách token ở R1 nhắm vào đúng hai lỗi này.
   - Đo bằng hệ số Jaccard trên cặp âm tiết thì cặp Volkswagen chỉ được 0,12, thấp hơn các cặp sai chung mẫu tiêu đề (0,20). Vì vậy không chọn cách so trùng từ đơn giản.
   - Phương án khác:
     - Embedding qua nhà cung cấp của spec 005: bắt được hai tiêu đề khác chữ cùng nghĩa, nhưng cần chọn nhà cung cấp trước, thêm lời gọi mạng và chi phí cho mọi tin, và kết quả phụ thuộc model.
     - LLM so từng cặp: chính xác nhất với tiếng Việt, nhưng tốn chi phí nhất, khó tái lập và khó test. PRD đã giới hạn chỉ gọi AI cho chủ đề có điểm sơ bộ ≥ 50, mà điểm sơ bộ lại cần chủ đề.
   - Hệ quả cần chấp nhận: TF-IDF sẽ bỏ sót cặp cùng sự kiện viết bằng chữ khác nhau. Phần lớn chủ đề sẽ là chủ đề một tin.

2. **Lưu điểm chủ đề ở đâu?** `data-model.md` đặt `hot_score` và `hot_level` ngay trong `topics`, nhưng ngưỡng mức hot là của từng ngách (BR-205) và điểm tin đã tính theo từng ngách (spec 003). *Đề xuất: bảng `topic_scores (topic_id, niche_id)` cùng dạng `item_scores`, bỏ ba cột điểm khỏi `topics`.*
   - Phương án khác: một điểm duy nhất trong `topics`, lấy theo ngách cho điểm cao nhất. Cách này mất mức hot theo ngưỡng riêng của từng ngách.

3. **Tính điểm chủ đề cho một ngách từ những tin nào?** *Đề xuất: chỉ các tin có ngách đó là ngách ứng viên, còn `coverageScore` lấy theo mọi tin của chủ đề.* Ví dụ: chủ đề Volkswagen gồm một bài báo của ngách `auto` và một video chỉ thuộc `trending`. Điểm cho `auto` lấy từ bài báo, điểm cho `trending` lấy từ video, cả hai có `sourceCoverage = 2`.
   - Phương án khác: mọi tin của chủ đề cho mọi ngách của chủ đề. Cách này phải tính `velocityScore` của video so với nhóm của một ngách mà video không thuộc về.

4. **Thang của tốc độ được nhắc tới.** BR-206 chỉ nói "số tin mới về cùng chủ đề trong 2 giờ gần nhất". *Đề xuất: đếm cả chính tin đó và tin mọi loại nguồn; thang tuyệt đối `min(số tin / 3, 1)`.*
   - Ví dụ tính tay với trọng số mặc định: bài báo vừa đăng, một mình một chủ đề: `0,5 × 1/3 + 0,3 × 1/3 + 0,2 × 1 ≈ 47` (`ignore`). Bài báo kèm một video cùng sự kiện trong 2 giờ: tin RSS được `0,5 × 2/3 + 0,1 + 0,2 ≈ 63` (`digest`); điểm chủ đề tính với `sourceCoverage = 2` thêm 10 điểm.
   - Bài báo đăng quá 2 giờ mà không có tin mới cùng chủ đề thì `velocityScore = 0`, đúng với "2 giờ gần nhất".
   - Phương án khác: phân vị trong nhóm (ngách, `rss`) như BR-204. Hiện gần như mọi tin RSS có số đếm là 1, nên phân vị không phân biệt được tin nào.

5. **Gán dần hay gom lại từ đầu mỗi lượt?** *Đề xuất: gán dần. Mỗi tin được gán một lần vào chủ đề của tin giống nhất trong các chủ đề còn mở, không gộp hay tách chủ đề về sau.* Như vậy `topicId` ổn định, nên spec 006 kiểm được "mỗi chủ đề gửi tối đa một lần" (BR-401).
   - Nhược điểm: hai chủ đề mở riêng ở hai lượt trước sẽ không được nối lại khi có tin thứ ba giống cả hai.
   - Phương án khác: gom lại toàn bộ tin 48 giờ mỗi lượt. Kết quả tốt hơn về lý thuyết, nhưng `topicId` thay đổi giữa các lượt, làm hỏng việc chống gửi trùng.

6. **Tiêu đề chủ đề lấy từ đâu?** *Đề xuất: tiêu đề bài báo RSS đăng sớm nhất nếu chủ đề có bài báo, không thì tiêu đề tin đăng sớm nhất.* Tiêu đề báo thường mô tả sự kiện rõ hơn tiêu đề video. Spec 005 có thể cho AI viết lại.

7. **Bộ cặp gán nhãn bao nhiêu cặp?** US-2.4 yêu cầu ít nhất 20. *Đề xuất: 60 cặp, gồm khoảng 20 cặp cùng sự kiện và 40 cặp khác sự kiện, trong đó có các cặp khó như bảng ở câu hỏi 1.* Với 20 cặp, mỗi cặp sai làm độ chính xác giảm 5 điểm phần trăm, quá ít để chọn ngưỡng. Agent gửi danh sách cặp, người dùng gán nhãn.

8. **Điểm chủ đề hết hạn.** *Đề xuất: bước `cluster` xóa `topic_scores` của chủ đề không còn tin nào trong 72 giờ, để `topic_scores` luôn chỉ chứa chủ đề còn chấm được.* Spec 006 đọc thẳng bảng này mà không phải lọc lại. `item_scores` cũ vẫn để job `cleanup` xử lý, như ghi chú bàn giao spec 003.

9. **Cách tính `mentions` có phải công thức mới không?** *Đề xuất: giữ `v1`.* BR-206 đã là một phần của quy tắc v1; spec này chỉ cài đặt nó. `velocityMethod` và `sampleSize` trong `score_breakdown` cho biết điểm được tính bằng cách nào.

10. **Hai job quét chạy cùng lúc.** `jobs.yml` hiện chỉ chặn hai lượt của **cùng một** job. Nếu `scan-trending` và `scan-niche` chạy chồng nhau, cùng một tin có thể bị hai lượt gán vào hai chủ đề. Ràng buộc unique trên `topic_items.item_id` sẽ chặn dòng thứ hai và làm một lượt `failed`. *Đề xuất: đổi nhóm `concurrency` của hai job quét thành một nhóm chung `scan` trong `jobs.yml`.* Lịch hiện tại (phút 17 và phút 37) gần như không chồng nhau, nhưng chạy tay thì có thể.

## 8. Quyết định đã có

- Gom trong vòng 48 giờ, điểm chủ đề là điểm tin cao nhất tính lại với độ phủ nguồn của cả chủ đề (BR-207).
- Điểm tin theo từng ngách ứng viên, công thức v1, ngưỡng của ngách (spec 003).
- Tin RSS được gắn ngách theo feed chuyên mục; Google News tắt mặc định (spec 002). Vì vậy hai loại nguồn hiện có là `youtube` và `rss`.
- Chủ đề là đơn vị được gửi, mỗi chủ đề gửi tối đa một lần cho một creator (glossary, BR-401).
