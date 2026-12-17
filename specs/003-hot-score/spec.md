# Spec 003 — Điểm hot của tin

- **Trạng thái:** Đã duyệt (2026-12-17), gồm các đề xuất ở mục 7
- **Ngày:** 2026-12-17
- **Phụ thuộc:** Spec 001 và 002 hoàn tất (đã merge vào `main`, PR #7, #10). Ghi chú tồn đọng đã xử lý (PR #11).
- **BR liên quan:** BR-201, BR-204, BR-205, BR-206 (chỉ phần "không suy diễn"), BR-207 (chỉ để chừa chỗ cho spec 004), BR-504, BR-601
- **Tài liệu liên quan:** `docs/product/glossary.md` (`hotScore`, `hotLevel`, `velocity`, `sourceCoverage`), `docs/architecture/data-model.md`, `docs/architecture/overview.md` (bước 5 của luồng quét), PRD US-2.2, US-2.3

## 1. Mục tiêu

Tính **điểm hot của từng tin** theo công thức BR-204 v1, cho từng ngách ứng viên của tin, kèm các điểm thành phần và phiên bản công thức để giải thích được (PRD US-2.3). Điểm được tính lại sau mỗi lượt quét và lưu vào database.

Kết thúc spec này:
- `packages/core` có đủ hàm thuần cho BR-204 và BR-205: tốc độ, phân vị, ba điểm thành phần, điểm hot, mức hot.
- Mỗi video YouTube còn trong cửa sổ 72 giờ có điểm hot cho từng ngách ứng viên.
- Spec 004 dùng lại các hàm này để tính điểm **chủ đề** (BR-207): độ phủ nguồn của cả chủ đề, và tốc độ được nhắc tới cho tin không có số liệu (BR-206).

## 2. Phạm vi

### Trong phạm vi
1. Hàm thuần trong `packages/core` cho BR-204 (v1) và BR-205.
2. Cài đặt chấm điểm (`app_settings.scoring`) đọc và validate trong `packages/config`.
3. Bảng mới `item_scores` (migration, RLS, kiểu) và truy vấn trong `packages/db`.
4. Bước `score` ở cuối cả hai job quét: tính lại điểm cho mọi tin còn trong cửa sổ 72 giờ có số liệu.
5. `--dry-run` có thêm phần điểm hot.
6. Cập nhật `data-model.md`, `overview.md`, README.

### Ngoài phạm vi
- **Gom chủ đề** và điểm chủ đề (BR-207): spec 004. Ở mức tin, `sourceCoverage` luôn là 1 (một tin đến từ đúng một loại nguồn).
- **Điểm cho tin không có số liệu** (RSS, `metricsAvailable = false`): BR-206 tính tốc độ của chúng bằng "số tin mới **về cùng chủ đề** trong 2 giờ", nên cần chủ đề. Spec này không chấm các tin đó (câu hỏi 2).
- Gửi Telegram theo mức hot: spec 006.
- AI xác nhận ngách (`relevanceScore`): spec 005. Ngách dùng để chấm là **ngách ứng viên**.
- Giao diện xem điểm: spec 007.
- Đổi công thức (v2) hay tinh chỉnh trọng số theo phản hồi.

## 3. Yêu cầu chi tiết

### R1 — `packages/core`: các hàm của BR-204 v1

Mọi hàm là hàm thuần, nhận thời gian qua tham số, không gọi `new Date()`.

| Hàm | Định nghĩa |
|---|---|
| `itemVelocity({ views, publishedAt, capturedAt }, { minAgeHours })` | `views / max(giờ từ publishedAt tới capturedAt, minAgeHours)`, theo glossary: lượt xem trên mỗi giờ kể từ lúc đăng (câu hỏi 3). `views = null` thì trả `null`. |
| `percentileRank(value, sample)` | Phân vị giữa `sample` (đã gồm chính tin đó), theo hạng giữa: `(số giá trị nhỏ hơn + 0,5 × số giá trị bằng) / n`. Kết quả từ 0 tới 1. |
| `velocityScore(velocity, sample, settings)` | `sample` có ít nhất `minPercentileSample` (30) giá trị thì dùng `percentileRank`. Ít hơn thì dùng ngưỡng tuyệt đối: `min(velocity / velocityFullScore, 1)` (câu hỏi 4). Trả kèm cách tính (`percentile` hoặc `absolute`) để ghi vào phần giải thích. |
| `coverageScore(sourceCoverage, { coverageCap })` | `min(sourceCoverage, coverageCap) / coverageCap`, `coverageCap = 3`. |
| `recencyScore(publishedAt, now, { maxItemAgeHours })` | `max(0, 1 − giờ từ khi đăng / maxItemAgeHours)`. Tin đăng sau `now` có điểm 1. |
| `hotScore(parts, weights)` | `round(100 × (wV × velocityScore + wC × coverageScore + wR × recencyScore))`, mặc định `0,5 / 0,3 / 0,2`. |
| `hotLevel(score, { instant, digest })` | `≥ instant` → `instant`; `≥ digest` → `digest`; còn lại `ignore` (BR-205). |

- `HOT_SCORE_FORMULA_VERSION = 'v1'` là hằng trong code. Đổi **dạng** công thức thì tăng phiên bản. Trọng số và ngưỡng là cấu hình, được lưu cùng điểm (câu hỏi 7).
- Tin cũ hơn `maxItemAgeHours` không được chấm (BR-201): hàm `scoreItem` trả `null` cho tin đó.
- Tổng các trọng số phải bằng 1. Validate ở R2, không kiểm lại trong core.

### R2 — `packages/config`: cài đặt chấm điểm

`resolveScoringSettings(override)` theo cùng cách với `resolveYoutubeSettings` và `resolveRssSettings`: ghép `app_settings.scoring` (nếu có) lên giá trị mặc định, validate bằng Zod, sai thì ném lỗi. Job quét đổi lỗi này thành `ScanConfigError`.

| Khóa | Mặc định | Ghi chú |
|---|---|---|
| `weights.velocity` | `0.5` | BR-204 |
| `weights.coverage` | `0.3` | BR-204 |
| `weights.recency` | `0.2` | BR-204. Tổng ba trọng số phải bằng 1 (sai số 0,001). |
| `maxItemAgeHours` | `72` | BR-201 và mẫu số của `recencyScore` |
| `percentileWindowDays` | `7` | BR-204 |
| `minPercentileSample` | `30` | BR-204 |
| `coverageCap` | `3` | BR-204 |
| `minAgeHours` | `1` | Mẫu số tối thiểu của `velocity`, để video vừa đăng vài phút không có tốc độ ảo |
| `velocityFullScore.youtube` | `50000` | Lượt xem/giờ ứng với `velocityScore = 1` khi chưa đủ mẫu (câu hỏi 4) |

Ngưỡng mức hot lấy từ `niches.threshold_instant` và `niches.threshold_digest` của từng ngách. Ngách để `null` thì dùng `app_settings.thresholds` (seed ghi từ `defaults.thresholds` trong YAML: 80 và 50).

### R3 — `packages/db`: bảng `item_scores`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| item_id | uuid FK → items | PK (item_id, niche_id) |
| niche_id | uuid FK → niches | |
| scan_id | uuid FK → scans | lượt quét tính ra điểm này |
| computed_at | timestamptz not null | |
| hot_score | smallint not null | 0–100 |
| hot_level | text not null | `instant` \| `digest` \| `ignore` |
| score_breakdown | jsonb not null | `velocity`, `velocityScore`, `velocityMethod` (`percentile` \| `absolute`), `sampleSize`, `coverageScore`, `sourceCoverage`, `recencyScore`, `weights`, `thresholds`, `formulaVersion` |

- Chỉ giữ **điểm mới nhất** cho mỗi cặp (tin, ngách): mỗi lần tính là upsert (câu hỏi 5).
- RLS bật như mọi bảng. Không có policy (chỉ worker ghi bằng secret key).
- Truy vấn mới:
  - `loadScoringInputs(now, windowDays)`: các tin `metrics_available = true` đăng trong `percentileWindowDays` ngày, kèm snapshot mới nhất, `source_type` và các ngách ứng viên. Đây vừa là tập so sánh, vừa là nguồn của tin cần chấm.
  - `saveItemScores(scores)`: upsert theo lô.
- Tin bị xóa (BR-502) thì điểm bị xóa theo (`on delete cascade`).

### R4 — Bước `score` trong job quét

Thêm vào cuối `scan-trending` và `scan-niche`, sau bước `persist`, trước khi đóng scan:
1. Đọc `loadScoringInputs` (gồm cả tin vừa ghi ở lượt này).
2. Nhóm tập so sánh theo `(ngách, sourceType)`. Mỗi tin có `velocity` theo R1.
3. Với mỗi tin đăng trong `maxItemAgeHours` và mỗi ngách ứng viên của nó: tính `velocityScore` so với nhóm `(ngách đó, sourceType của tin)`, `coverageScore` với `sourceCoverage = 1`, `recencyScore` theo thời điểm bắt đầu lượt quét, rồi `hotScore` và `hotLevel` theo ngưỡng của ngách.
4. Ghi `item_scores` một lần cho cả lượt.
5. Log một dòng `step: "score"`, `counts`: `items` (tin được chấm), `scores` (cặp tin–ngách), `absolute` (số cặp dùng ngưỡng tuyệt đối), `instant`, `digest`, `ignore`.
- Lỗi ở bước `score` (đọc hay ghi DB) làm lượt quét `failed`, như lỗi ở bước `persist`. Tin đã ghi ở `persist` vẫn giữ.
- Tin của ngách đã tắt không được chấm (BR-603), vì chỉ ngách đang bật mới có trong cấu hình đọc lúc đầu lượt.
- `scans.stats` có thêm `scores`, `instant`, `digest`.

### R5 — `--dry-run`

- Dry-run không đọc DB, nên tập so sánh chỉ gồm tin của chính lượt quét. Phần lớn ngách sẽ dưới 30 tin nên dùng ngưỡng tuyệt đối. Tóm tắt ghi rõ điều này.
- Tóm tắt có thêm `topScores`: 10 cặp (tin, ngách) điểm cao nhất, gồm tiêu đề, ngách, `hotScore`, `hotLevel`, ba điểm thành phần và `velocityMethod`.

### R6 — Log

Như spec 001 R11, thêm `step: "score"` (R4 bước 5).

### R7 — Biến môi trường

Không thêm biến.

### R8 — Tài liệu

- `data-model.md`: bảng `item_scores`; ghi rõ điểm trong `topics` (spec 004) là điểm của chủ đề, còn `item_scores` là điểm của tin.
- `overview.md`: bước 5 của luồng quét.
- README: `app_settings.scoring`, cách đọc `score_breakdown`, tóm tắt dry-run mới.
- Glossary: thêm "Điểm hot của tin" nếu người dùng đồng ý tách khỏi điểm hot của chủ đề (câu hỏi 1).

## 4. Test

Không test nào gọi DB thật hay mạng.

| Package | Test (tên chứa mã BR) |
|---|---|
| core | `itemVelocity`: chia theo giờ từ lúc đăng tới lúc chụp số liệu; dưới `minAgeHours` thì dùng `minAgeHours`; `views = null` trả `null` |
| core | `percentileRank`: giá trị nhỏ nhất, lớn nhất, bằng nhau (hạng giữa), mẫu một phần tử (BR-204) |
| core | `velocityScore`: đủ 30 mẫu dùng phân vị; 29 mẫu dùng ngưỡng tuyệt đối; vượt ngưỡng tuyệt đối thì bằng 1 (BR-204) |
| core | `coverageScore`: 1, 3 và trên 3 nguồn (BR-204) |
| core | `recencyScore`: vừa đăng là 1, 36 giờ là 0,5, 72 giờ là 0, tin đăng sau `now` là 1 (BR-204, BR-504) |
| core | `hotScore`: ví dụ tính tay khớp, có làm tròn; dùng trọng số truyền vào (BR-204) |
| core | `hotLevel`: đúng 80, đúng 50, 79, 49; ngưỡng riêng của ngách (BR-205) |
| core | Tin cũ hơn `maxItemAgeHours` không được chấm (BR-201) |
| config | `resolveScoringSettings`: mặc định đúng; ghi đè một phần; tổng trọng số khác 1 bị từ chối |
| db | Migration: bảng `item_scores` có RLS, PK, FK cascade |
| db | Repository trong bộ nhớ: upsert giữ điểm mới nhất; `loadScoringInputs` chỉ lấy tin có số liệu trong cửa sổ |
| worker | Bước `score` chấm mỗi cặp (tin, ngách ứng viên), so với đúng nhóm (ngách, `sourceType`) (BR-204) |
| worker | Tin RSS và tin `metricsAvailable = false` không được chấm (BR-206) |
| worker | Ngưỡng riêng của ngách được dùng thay mặc định (BR-205) |
| worker | `app_settings.scoring` sai làm job dừng với `ScanConfigError` trước khi mở scan |
| worker | Lỗi ghi `item_scores` làm scan `failed`, tin đã `persist` vẫn còn |
| worker | Dry-run có `topScores` |

## 5. Dependency cần duyệt

Không thêm dependency.

## 6. Tiêu chí nghiệm thu

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Mọi test ở mục 4 tồn tại và pass.
- [ ] Migration chạy trên project thật; `item_scores` bật RLS.
- [ ] `scan-trending` và `scan-niche` thật: mỗi video ≤ 72 giờ có điểm cho từng ngách ứng viên; `score_breakdown` đủ trường; không có điểm cho tin RSS.
- [ ] Kiểm tra tay 5 tin: tính lại từ `score_breakdown` ra đúng `hot_score`.
- [ ] Phân bố điểm thật được ghi vào ghi chú bàn giao: số cặp theo mức hot mỗi ngách, tỷ lệ dùng ngưỡng tuyệt đối.
- [ ] Một lượt `scan-trending` (YouTube, RSS và chấm điểm) dưới 2 phút.

## 7. Câu hỏi mở

> **Đã trả lời (người dùng, 2026-12-17):** làm theo mọi đề xuất dưới đây. Chấm điểm ở mức tin cho từng ngách ứng viên; tin không có số liệu để spec 004. `velocity` theo glossary (trung bình từ lúc đăng). Ngưỡng tuyệt đối 50.000 lượt xem/giờ. Chỉ giữ điểm mới nhất. Bước `score` ở cuối hai job quét. Phiên bản công thức là hằng trong code. Hai khóa 72 giờ riêng.

1. **Chấm điểm ở mức tin trước khi có chủ đề?** Glossary định nghĩa `hotScore` như điểm của chủ đề, và chủ đề mới là thứ được gửi. BR-207 lại nói điểm chủ đề là "điểm cao nhất trong các tin của nó", tức là tin cũng có điểm. *Đề xuất: spec 003 chấm từng tin cho từng ngách ứng viên (bảng `item_scores`). Spec 004 dùng lại các hàm để chấm chủ đề với độ phủ nguồn của cả chủ đề.*
   - Hệ quả: ở mức tin, `coverageScore` luôn là 1/3, nên điểm tin cao nhất là 80 (50 + 10 + 20). Mức `instant` của tin gần như không xảy ra; mức hot thật để gửi là của chủ đề.
   - Phương án khác: gộp spec 003 vào spec 004 và chỉ chấm chủ đề.
2. **Tin không có số liệu (RSS) chấm thế nào trong spec này?** BR-206 tính tốc độ của chúng bằng số tin mới **về cùng chủ đề** trong 2 giờ, mà chủ đề thuộc spec 004. *Đề xuất: spec 003 không chấm các tin này; spec 004 chấm chúng khi đã có chủ đề.*
   - Phương án khác: chấm tạm với `velocityScore = 0`. Cách này cho tin RSS tối đa 30 điểm (luôn `ignore`), nhìn như "không hot" trong khi thực ra là "chưa đo được".
3. **`velocity` tính theo trung bình từ lúc đăng hay theo tốc độ gần đây?** Glossary ghi "lượt xem trên mỗi giờ kể từ lúc đăng". `data-model.md` lại ghi bảng `item_metrics` có để "tính tốc độ theo thời gian thực sự (không chỉ chia trung bình)". *Đề xuất: v1 dùng định nghĩa của glossary, vì video nào cũng tính được ngay từ snapshot đầu. Tốc độ theo chênh lệch giữa hai snapshot để dành cho v2, khi đã có đủ dữ liệu so sánh.*
   - Phương án khác: dùng chênh lệch giữa hai snapshot gần nhất, và rơi về trung bình khi chỉ có một snapshot. Cách này bắt được video đang tăng tốc tốt hơn, nhưng video từ `scan-niche` chỉ có 2 snapshot mỗi ngày.
4. **Ngưỡng tuyệt đối khi chưa đủ 30 tin để so sánh:** BR-204 cần ngưỡng này nhưng chưa có giá trị. *Đề xuất: tuyến tính, `velocityScore = min(velocity / 50.000, 1)`. 50.000 lượt xem/giờ gần bằng phân vị 90 của 632 video thật trong database (đo ngày 2026-12-17).*
   - Số liệu: trung vị theo ngách chênh rất lớn, khoảng 65/giờ ở `real-estate` và khoảng 24.000/giờ ở `entertainment`. Ngoài `real-estate` (48 video), mọi ngách đã có trên 100 video trong 7 ngày, nên ngưỡng tuyệt đối chủ yếu dùng ở dry-run và khi có ngách mới.
5. **Lưu điểm mới nhất hay giữ lịch sử?** *Đề xuất: chỉ giữ điểm mới nhất của mỗi cặp (tin, ngách). Giữ lịch sử sẽ thêm khoảng 7.000 dòng mỗi ngày mà chưa có màn hình nào dùng.*
6. **Tính khi nào?** *Đề xuất: bước `score` ở cuối cả hai job quét, tính lại mọi tin trong 72 giờ (khoảng 400 video hiện nay). Điểm thay đổi theo thời gian (`recencyScore` giảm dần) nên phải tính lại cả tin không xuất hiện ở lượt này.*
   - Phương án khác: job riêng `score`. Cách này phải sửa glossary, ADR-002, ràng buộc `scans.job` và `jobs.yml`.
7. **Đổi trọng số trong cấu hình có phải tăng phiên bản công thức?** BR-204 ghi "Trọng số là cấu hình. Đổi công thức phải tăng phiên bản". *Đề xuất: phiên bản (`v1`) là hằng trong code, chỉ tăng khi đổi dạng công thức. Trọng số và ngưỡng đang dùng được lưu trong `score_breakdown`, nên điểm cũ vẫn giải thích được sau khi đổi cấu hình.*
8. **Hai giá trị 72 giờ:** spec 002 đã có `app_settings.rss.maxItemAgeHours` (bỏ tin RSS cũ lúc thu thập). Spec này thêm `app_settings.scoring.maxItemAgeHours`. *Đề xuất: giữ hai khóa riêng vì hai việc khác nhau (lưu tin hay chấm tin), cùng mặc định 72 theo BR-201. README ghi rõ.*

## 8. Quyết định đã có

- Ngưỡng mức hot mặc định 80 và 50 (BR-205) đã nằm trong `app_settings.thresholds` (seed) và `niches.threshold_*` (spec 001).
- Tin cũ hơn 72 giờ đã bị bỏ lúc thu thập với RSS (spec 002). YouTube vẫn lưu video cũ (trending chart có video vài ngày tuổi), nên bước `score` phải tự lọc theo BR-201.
