# Spec 001 — Nguồn YouTube

- **Trạng thái:** Đã duyệt (2026-12-13)
- **Ngày:** 2026-12-13
- **Phụ thuộc:** Spec 000 hoàn tất. ADR-001, ADR-002 đã chấp nhận.
- **BR liên quan:** BR-101, BR-102, BR-103, BR-104, BR-105, BR-106, BR-202, BR-203, BR-501, BR-503, BR-504, BR-601, BR-603
- **Tài liệu liên quan:** `docs/architecture/overview.md`, `docs/architecture/data-model.md`

## 1. Mục tiêu

Hai job `scan-trending` và `scan-niche` lấy được video từ YouTube Data API, chuẩn hóa thành `Item`, gắn ngách ứng viên, và lưu vào database cùng snapshot số liệu. Quota được theo dõi và bảo vệ chặt chẽ.

Kết thúc spec này, database có dữ liệu thật về video thịnh hành và video theo từ khóa ngách, sẵn sàng cho spec 003 (chấm điểm).

## 2. Phạm vi

### Trong phạm vi
1. Migration cho các bảng: `niches`, `niche_keywords`, `niche_rss_feeds`, `app_settings`, `scans`, `items`, `item_metrics`, `item_niche_candidates`, `quota_usage`, `source_health`. Bật RLS.
2. Lệnh `pnpm db:seed` nạp `config/seed/niches.yaml` vào database.
3. YouTube client trong `packages/sources`.
4. Kiểu và schema `Item`, hàm so khớp từ khóa, hàm kiểm tra quota trong `packages/core`.
5. Hiện thực thật cho job `scan-trending` và `scan-niche` trong `apps/worker`.
6. Theo dõi sức khỏe nguồn (`source_health`).
7. Chế độ `--dry-run` để thử với API thật mà không ghi database.

### Ngoài phạm vi
- RSS, Threads (spec 002, 008).
- Lọc tin cũ, điểm hot, gom chủ đề (spec 003, 004).
- AI, Telegram, gửi cảnh báo (spec 005, 006). Spec này **chỉ ghi nhận** trạng thái cần cảnh báo.
- Bật lịch chạy tự động trong `jobs.yml` (bật sau spec 003).
- Dashboard.

## 3. Yêu cầu chi tiết

### R1 — Migration và RLS
- Tạo đúng các bảng ở mục 2.1 theo `data-model.md`, gồm cả ràng buộc unique và chỉ mục liên quan.
- Bật RLS cho mọi bảng. Spec này chưa tạo policy cho người dùng (dashboard ở spec 007). Worker dùng secret key (`sb_secret_…`, chạy với role `service_role` của Postgres).
- Sinh kiểu TypeScript cho database bằng Supabase CLI, lưu trong `packages/db`. Có lệnh `pnpm db:types`.

### R2 — Seed cấu hình (BR-601, BR-603)
- `pnpm db:seed` đọc YAML qua `loadNicheConfig` (spec 000) rồi upsert theo `slug`:
  - Ngách mới → tạo. Ngách có sẵn → cập nhật tên, category, ngưỡng, từ khóa, RSS.
  - Ngách có trong DB nhưng không còn trong YAML → đặt `enabled = false`, **không xóa**.
  - Từ khóa và RSS của một ngách được đồng bộ đúng như YAML (thêm, xóa).
  - `defaults` ghi vào `app_settings`.
- Chạy nhiều lần cho cùng kết quả (idempotent). Chạy trong một transaction.
- In tóm tắt: số ngách tạo, cập nhật, tắt.

### R3 — `packages/core`: Item và tiện ích

**Kiểu `Item`** (schema Zod và type suy ra từ schema):
```ts
{
  sourceType: SourceType;          // glossary
  sourceId: string;                // YouTube: videoId
  url: string;                     // https://www.youtube.com/watch?v={id}
  title: string;
  description: string | null;      // cắt tối đa 500 ký tự
  authorName: string | null;
  authorId: string | null;         // channelId
  publishedAt: Date;
  youtubeCategoryId: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  metrics: { views: number | null; likes: number | null; comments: number | null };
  metricsAvailable: boolean;       // true khi có ít nhất views
}
```

**`matchKeywords(text, include, exclude)`** (BR-203):
- Chuẩn hóa: Unicode NFC, chữ thường, gộp khoảng trắng.
- So khớp **nguyên cụm từ** theo ranh giới từ ("xe" không khớp trong "xem"). **Phân biệt dấu** ("xe" khác "xé").
- Trả về danh sách từ khóa include khớp. Có bất kỳ exclude nào khớp thì trả về rỗng.
- Từ khóa loại trừ chung (`app_settings.excludeKeywords`) được ghép thêm bởi bên gọi.

**`parseIsoDuration(value)`:** chuyển `PT1H2M3S` thành giây. Giá trị không hợp lệ trả `null`.

**Quota (BR-102, BR-103):**
- `getQuotaDate(now)`: trả về ngày (`YYYY-MM-DD`) theo `America/Los_Angeles`.
- `canSpend({ usedToday, cost, dailyLimit, operation, stopThreshold })`: `search.list` bị chặn khi `usedToday + cost > dailyLimit × stopThreshold`. `videos.list` chỉ bị chặn khi vượt `dailyLimit`.
- `canSearchKeyword({ searchesToday, maxPerDay })`.
- Hằng số chi phí: `videos.list = 1`, `search.list = 100`. `dailyLimit` (10.000), `stopThreshold` (0,9), `maxSearchesPerKeywordPerDay` (2) lấy từ config, mặc định theo BR.

Tất cả là hàm thuần, nhận `now` qua tham số.

### R4 — `packages/sources/youtube`

Gọi REST API bằng `fetch`, **không dùng SDK googleapis**. Mọi phản hồi validate bằng Zod (BR-106).

| Hàm | API | Ghi chú |
|---|---|---|
| `fetchMostPopular({ regionCode, categoryId?, maxResults })` | `videos.list`, `chart=mostPopular`, `part=snippet,statistics,contentDetails` | `maxResults` tối đa 50. Trending chung lấy 2 trang (100 video), theo category lấy 1 trang (cấu hình). |
| `searchVideos({ q, publishedAfter, regionCode, relevanceLanguage, maxResults })` | `search.list`, `type=video`, `order=viewCount` | Trả về danh sách videoId. `publishedAfter = now − 72h`, `regionCode=VN`, `relevanceLanguage=vi`, `maxResults=25`. |
| `fetchVideosByIds(ids)` | `videos.list` theo `id` | Lấy số liệu cho kết quả tìm kiếm, tối đa 50 id mỗi lần. |

- Mỗi hàm trả về `{ items: Item[], unitsUsed: number, invalid: Array<{ sourceId?: string, reason: string }> }`.
- `statistics.likeCount` có thể không có (bị ẩn) → `likes = null`. Không thay bằng 0.
- Lỗi:
  - HTTP 429 hoặc 5xx: thử lại tối đa 2 lần, chờ 1s rồi 4s.
  - HTTP 403 với reason `quotaExceeded`: không thử lại, ném lỗi kiểu `QuotaExceededError`.
  - Category không hỗ trợ danh sách thịnh hành (API trả lỗi 4xx cho category đó): ném lỗi kiểu `UnsupportedCategoryError` để bên gọi log và bỏ qua.
- API key truyền vào qua tham số, client không tự đọc biến môi trường. Không log URL đầy đủ có chứa key (BR-503).

### R5 — Job `scan-trending` (BR-104)
1. Tạo `scans` (`job = scan-trending`, `status = running`).
2. Lấy trending VN chung (không category).
3. Với mỗi ngách đang bật có `youtube_category_ids`: lấy trending theo từng category. Video lấy theo category của ngách nào thì gắn ứng viên ngách đó (`reason = category`).
4. Với mọi video: chạy `matchKeywords` cho từng ngách đang bật. Khớp thì gắn ứng viên (`reason = keyword`, `matched_term`).
5. Ghi database (R7).
6. Kết thúc scan: `succeeded` nếu mọi lời gọi thành công, `partial` nếu có lời gọi lỗi nhưng vẫn có dữ liệu, `failed` nếu không lấy được gì.

### R6 — Job `scan-niche` (BR-103)
1. Tạo `scans` (`job = scan-niche`).
2. Với mỗi ngách đang bật, với mỗi từ khóa `priority = high`:
   - Đọc số đơn vị đã dùng hôm nay và số lần đã tìm từ khóa này hôm nay từ `quota_usage`.
   - `canSpend` và `canSearchKeyword` đều cho phép thì gọi `searchVideos`, rồi `fetchVideosByIds`.
   - Không được phép thì ghi log `{"step":"search","status":"skipped","reason":"quota" | "keyword_limit"}` và bỏ qua.
   - Video tìm được gắn ứng viên ngách đó (`reason = search`, `matched_term` = từ khóa).
3. Chạy `matchKeywords` như R5 bước 4.
4. Ghi database (R7), kết thúc scan như R5 bước 6.

Gặp `QuotaExceededError` ở bất kỳ đâu: dừng mọi lời gọi YouTube còn lại trong job, ghi những gì đã có, scan kết thúc `partial`.

### R7 — Ghi database
- **Ghi quota trước khi xử lý kết quả**: mỗi lời gọi API thành công hoặc bị tính quota thì ghi một dòng `quota_usage` (operation, units, keyword nếu có, scan_id).
- **Upsert `items`** theo `(source_type, source_id)` (BR-202): video đã có thì cập nhật tiêu đề, mô tả, thumbnail, `last_seen_at`. Giữ nguyên `first_seen_scan_id`.
- **Ghi `item_metrics`**: một snapshot cho mỗi video trong scan, unique `(item_id, scan_id)`.
- **Upsert `item_niche_candidates`**: giữ lại các ứng viên cũ, thêm ứng viên mới.
- `raw` lưu phản hồi gốc của video đó, **đã bỏ** mọi trường không cần (BR-501).
- Ghi theo lô (batch), không ghi từng dòng một.

### R8 — Sức khỏe nguồn (BR-105)
- `source_key`: `youtube:mostPopular`, `youtube:mostPopular:<categoryId>`, `youtube:search`.
- Lời gọi thành công → `consecutive_failures = 0`, cập nhật `last_success_at`.
- Lời gọi lỗi (sau khi đã thử lại) → tăng `consecutive_failures`, ghi `last_error` (không chứa bí mật).
- `UnsupportedCategoryError` **không** tính là lỗi nguồn. Chỉ log cảnh báo một lần mỗi ngày.
- `consecutive_failures >= 3` → log `{"alert":"source_failing","sourceKey":…}`. Việc gửi Telegram làm ở spec 006.

### R9 — Chế độ `--dry-run`
`pnpm --filter worker job:scan-trending --dry-run` (tương tự với `scan-niche`):
- Gọi API thật, chạy toàn bộ logic, **không ghi gì vào database** (kể cả quota). Đọc cấu hình ngách từ YAML thay vì DB.
- In tóm tắt: số video theo nguồn, số video theo ngách ứng viên, quota ước tính đã dùng, 5 video đầu tiên (tiêu đề, view, ngách ứng viên).
- In cảnh báo rõ ràng rằng dry-run vẫn tiêu quota YouTube thật.

### R10 — Biến môi trường
Chuyển sang bắt buộc với worker: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `YOUTUBE_API_KEY`. Riêng `--dry-run` chỉ cần `YOUTUBE_API_KEY`.

### R11 — Log
Mỗi bước ghi log JSON một dòng: `job`, `scanId`, `step` (`fetch_trending`, `fetch_category`, `search`, `match`, `persist`), `status`, `durationMs`, `counts`, `unitsUsed`. Kết thúc job có một dòng tổng kết.

## 4. Test

Không test nào gọi YouTube API thật hay database cloud thật.

**Fixture** (`packages/sources/tests/fixtures/youtube/`): phản hồi JSON ghi sẵn, đã bỏ dữ liệu không cần:
- `most-popular.json`: trang đầy đủ, có video bị ẩn likeCount.
- `most-popular-page2.json`.
- `search.json`, `videos-by-ids.json`.
- `error-quota-exceeded.json`, `error-unsupported-category.json`.
- `malformed.json`: một video thiếu `snippet.publishedAt`.

**Test bắt buộc** (tên test chứa mã BR):

| Package | Test |
|---|---|
| core | `matchKeywords`: khớp cụm từ; không khớp một phần từ ("xe" / "xem"); phân biệt dấu; không phân biệt hoa thường; exclude chặn kết quả (BR-203); chuỗi có Unicode dạng NFD vẫn khớp |
| core | `parseIsoDuration`: các dạng PT#H#M#S, chỉ giây, không hợp lệ |
| core | `getQuotaDate`: thời điểm 07:59 UTC và 08:00 UTC quanh nửa đêm Los Angeles, cả giờ mùa hè và mùa đông (BR-102) |
| core | `canSpend`: `search.list` bị chặn ở 90%, `videos.list` vẫn chạy tới 100% (BR-102) |
| core | `canSearchKeyword`: lần thứ 3 trong ngày bị chặn (BR-103) |
| sources | Chuyển fixture thành `Item[]` đúng; `likes = null` khi bị ẩn; mô tả cắt 500 ký tự |
| sources | Video thiếu trường bắt buộc nằm trong `invalid`, không làm hỏng cả lô (BR-106) |
| sources | Thử lại khi 5xx; không thử lại khi `quotaExceeded`; `unitsUsed` đúng |
| sources | Log và thông báo lỗi không chứa API key (BR-503) |
| worker | `scan-niche` bỏ qua từ khóa khi quota hoặc giới hạn từ khóa không cho phép (dùng repository giả) |
| worker | `QuotaExceededError` dừng các lời gọi còn lại, scan kết thúc `partial` |
| worker | Chạy cùng một scan hai lần không tạo trùng `items` (BR-202) |
| worker | Trạng thái `succeeded` / `partial` / `failed` đúng theo kết quả |
| db | Seed: idempotent; ngách bị xóa khỏi YAML thì `enabled = false`; đồng bộ từ khóa (BR-601, BR-603) |

Test ở tầng `db` và `worker` dùng repository interface với bản giả trong bộ nhớ. Test tích hợp với Postgres thật (Supabase local) là tùy chọn, không chạy trong CI ở spec này.

## 5. Dependency được duyệt trước

`@supabase/supabase-js`. Ngoài ra dùng những gì đã có từ spec 000. **Không** thêm SDK googleapis, thư viện retry, thư viện ngày giờ (dùng `Intl` cho múi giờ). Cần thêm thì hỏi.

## 6. Tiêu chí nghiệm thu

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Mọi test ở mục 4 tồn tại và pass.
- [ ] Migration chạy được trên project Supabase trống, RLS bật cho mọi bảng.
- [ ] `pnpm db:seed` chạy hai lần liên tiếp, lần hai báo 0 thay đổi.
- [ ] `job:scan-trending --dry-run` với API key thật in ra danh sách video thịnh hành VN có ngách ứng viên hợp lý.
- [ ] `job:scan-trending` thật: database có `items`, `item_metrics`, `item_niche_candidates`, `quota_usage`, một dòng `scans` trạng thái `succeeded`.
- [ ] `job:scan-niche` thật: số đơn vị quota ghi trong `quota_usage` khớp với số lời gọi; chạy lần thứ 3 trong ngày thì mọi từ khóa bị bỏ qua với lý do `keyword_limit`.
- [ ] Đổi `YOUTUBE_API_KEY` thành giá trị sai: job không crash, scan `failed`, `source_health` tăng `consecutive_failures`, log không chứa key.
- [ ] Một lượt `scan-trending` hoàn tất dưới 2 phút.
- [ ] Ghi chú bàn giao trong `tasks.md` có: quota thực tế mỗi job dùng, số video trung bình mỗi lượt, các category không hỗ trợ trending tại VN.

## 7. Câu hỏi mở

1. **YouTube Shorts:** Danh sách thịnh hành có thể chứa Shorts. Có cần tách riêng không? API không có trường đánh dấu Shorts rõ ràng. *Đề xuất: lưu `durationSeconds`, quyết định ở spec 003 khi có dữ liệu thật.*
2. **Số trang trending chung:** 2 trang (100 video) có đủ không? *Đề xuất: bắt đầu với 2, xem dữ liệu thật rồi chỉnh.*
3. **Lưu `raw` có cần không?** Giúp gỡ lỗi nhưng tốn dung lượng. *Đề xuất: lưu, xóa sau 30 ngày (BR-502). Spec cleanup làm sau.*
