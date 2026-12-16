# Spec 002 — Nguồn RSS và Google News

- **Trạng thái:** Đã duyệt (2026-12-16), gồm dependency `fast-xml-parser` và các đề xuất ở mục 7
- **Ngày:** 2026-12-16
- **Phụ thuộc:** Spec 001 hoàn tất (đã merge vào `main`, PR #7). ADR-001, ADR-002 đã chấp nhận.
- **BR liên quan:** BR-101, BR-105, BR-106, BR-201 (chỉ dùng lại giá trị 72 giờ), BR-202, BR-203, BR-206, BR-501, BR-503, BR-504, BR-505, BR-601
- **Tài liệu liên quan:** `docs/architecture/overview.md`, `docs/architecture/data-model.md`, `docs/adr/ADR-001-official-sources-only.md`, PRD US-1.3

## 1. Mục tiêu

Lấy tin từ RSS chuyên mục của báo điện tử đã khai báo trong cấu hình ngách và, khi được bật, từ Google News theo từ khóa. Mọi tin được chuẩn hóa thành `Item` (`sourceType = rss`), chống trùng theo URL đã chuẩn hóa (BR-202), gắn ngách ứng viên và lưu vào database cùng các bảng của spec 001.

Kết thúc spec này, database có tin RSS thật bên cạnh video YouTube, sẵn sàng cho spec 003 (chấm điểm theo tốc độ được nhắc tới, BR-206).

## 2. Phạm vi

### Trong phạm vi
1. Hàm chuẩn hóa URL `normalizeUrl` trong `packages/core` (BR-202).
2. RSS client trong `packages/sources/rss`: đọc feed RSS 2.0, validate, chuyển thành `Item[]`.
3. Google News theo từ khóa, **nằm sau cờ cấu hình, mặc định tắt** (mục 8, quyết định Q-GN).
4. Cài đặt chạy RSS (`app_settings.rss`) đọc và validate trong `packages/config`.
5. Ghép bước thu thập RSS vào job `scan-trending` (câu hỏi mở 1).
6. Sức khỏe nguồn cho từng feed và cho Google News (BR-105).
7. `--dry-run` có thêm phần RSS.
8. Cập nhật `data-model.md`, `overview.md`, README cho phần RSS.

### Ngoài phạm vi
- Feed Atom, feed không dùng UTF-8 (báo lỗi định dạng, không hỗ trợ).
- Giải mã link Google News (`news.google.com/rss/articles/…`) ra URL bài gốc. Việc này cần đọc trang HTML hoặc gọi API nội bộ của Google, trái BR-101.
- Tải toàn văn bài báo, đọc `content:encoded` (BR-505).
- Gộp cùng một bài báo đến từ hai nguồn có URL khác nhau (spec 004, gom chủ đề).
- Lọc tin cũ theo BR-201 để tính điểm, tính `velocity` từ tốc độ được nhắc tới (spec 003).
- Conditional GET (`ETag`, `If-Modified-Since`).
- Threads (spec 008), AI, Telegram, gửi cảnh báo (spec 005, 006). Spec này **chỉ ghi nhận** trạng thái cần cảnh báo, như spec 001.
- Bật lịch chạy tự động trong `jobs.yml` (bật sau spec 003).
- Dashboard sửa feed hay bật cờ Google News (spec 007).

## 3. Yêu cầu chi tiết

### R1 — `packages/core`: chuẩn hóa URL (BR-202)

`normalizeUrl(value: string): string | null`, hàm thuần:
- Chỉ nhận `http` và `https`. Giá trị không phải URL hợp lệ hoặc scheme khác thì trả `null`.
- Scheme và host viết thường. Bỏ cổng mặc định (`:80` với http, `:443` với https).
- Bỏ `#fragment`.
- Bỏ tham số theo dõi: mọi tham số có tiền tố `utm_`, cùng danh sách cố định `fbclid`, `gclid`, `zarsrc` (danh sách đặt thành hằng trong `core`, ghi mã BR-202).
- Các tham số còn lại giữ nguyên giá trị và thứ tự. Hết tham số thì bỏ luôn dấu `?`.
- Không đổi đường dẫn: giữ phân biệt hoa thường, không thêm hay bớt dấu `/` cuối.

### R2 — `packages/sources/rss`: chuyển tin RSS thành `Item` (BR-106, BR-206)

Mỗi `<item>` của feed RSS 2.0 chuyển thành `Item`:

| Trường | Feed chuyên mục | Google News |
|---|---|---|
| `sourceType` | `rss` | `rss` |
| `sourceId`, `url` | `normalizeUrl(<link>)` | `normalizeUrl(<link>)`, giữ link `news.google.com` (mục 2, ngoài phạm vi) |
| `title` | `<title>` dạng chữ thuần | `<title>` dạng chữ thuần, bỏ hậu tố ` - <tên báo>` khi hậu tố trùng nội dung `<source>` |
| `description` | `<description>` dạng chữ thuần, cắt 500 ký tự | `null` (mô tả của Google News chỉ là link lặp lại tiêu đề) |
| `authorName` | `name` của feed trong cấu hình ngách | nội dung thẻ `<source>` |
| `authorId` | hostname của link bài | hostname trong thuộc tính `url` của `<source>` |
| `publishedAt` | `<pubDate>` (RFC 822) đổi sang UTC (BR-504) | như bên trái |
| `thumbnailUrl` | `<enclosure>` có `type` bắt đầu bằng `image/`, nếu không có thì `media:content` / `media:thumbnail` dạng ảnh, nếu không có thì `null` | như bên trái |
| `youtubeCategoryId`, `durationSeconds` | `null` | `null` |
| `metrics` | cả ba `null` | cả ba `null` |
| `metricsAvailable` | `false` (BR-206) | `false` |

- "Chữ thuần": bỏ thẻ HTML, giải mã entity HTML (có tên và dạng số), gộp khoảng trắng, cắt khoảng trắng đầu cuối.
- Thiếu `link`, thiếu `title`, `link` không chuẩn hóa được, hoặc `pubDate` thiếu hay sai định dạng: tin đó vào `invalid` kèm lý do, không làm hỏng cả feed (BR-106).
- Trong cùng một feed, hai tin có cùng `sourceId` thì giữ tin đầu.
- `raw` chỉ giữ: `title`, `link`, `guid`, `pubDate`, `source` (tên, url) và URL feed. **Không** lưu `description` gốc dạng HTML hay `content:encoded` (BR-501, BR-505).

### R3 — `packages/sources/rss`: đọc feed (BR-101, BR-105, BR-505)

`fetchRssFeed({ url, kind, feedName?, settings })` trả về `{ items: Item[], invalid: Array<{ sourceId?: string, reason: string }> }`. `kind` là `feed` (chuyên mục) hoặc `google_news`.

- Gọi bằng `fetch`, `User-Agent` là tên ứng dụng chung (`HotTopicRadar/<phiên bản>`), **không** chứa email, tên người hay thông tin cá nhân.
- Hết `requestTimeoutMs` thì hủy lời gọi.
- HTTP 429, 5xx, lỗi mạng, hết giờ: thử lại tối đa 2 lần, chờ 1s rồi 4s (như spec 001 R4).
- HTTP 4xx khác: không thử lại, ném `RssHttpError` (kèm mã HTTP).
- Phản hồi lớn hơn `maxResponseBytes`, không phải XML, không có `<rss><channel>`, hoặc khai báo encoding khác UTF-8: ném `RssFormatError`.
- Bộ đọc XML không xử lý DOCTYPE hay entity tự khai báo (chặn tấn công XML entity).
- Lời gọi chạy tuần tự. Hai lời gọi liên tiếp tới cùng một host cách nhau ít nhất `minRequestIntervalMs` (BR-505).
- Client không tự đọc biến môi trường hay cấu hình, mọi giá trị truyền qua tham số.

### R4 — Google News theo từ khóa (cờ, mặc định tắt)

- Chỉ chạy khi `app_settings.rss.googleNewsEnabled = true`. Mặc định `false` (quyết định Q-GN, mục 8).
- Cờ tắt: không gửi bất kỳ lời gọi nào tới `news.google.com`, ghi một dòng log `{"step":"fetch_google_news","status":"skipped","reason":"disabled"}` mỗi lượt quét.
- Cờ bật:
  - Danh sách từ khóa: mọi từ khóa `include` (cả `high` và `normal`) của các ngách đang bật, gộp trùng theo cách chuẩn hóa của `matchKeywords` (NFC, chữ thường, gộp khoảng trắng). Đúng như chú thích trong `niches.yaml`.
  - URL: `https://news.google.com/rss/search?q="<từ khóa>"&hl=<googleNewsLanguage>&gl=<googleNewsRegion>&ceid=<googleNewsRegion>:<googleNewsLanguage>`. Từ khóa đặt trong ngoặc kép để tìm đúng cụm từ, được mã hóa URL.
  - Tin tìm được gắn ứng viên cho **mọi** ngách đang bật có từ khóa đó (`reason = search`, `matched_term` = từ khóa gốc trong cấu hình).

### R5 — `packages/config`: cài đặt RSS

`resolveRssSettings(override)` theo cùng cách với `resolveYoutubeSettings` của spec 001: ghép `app_settings.rss` (nếu có) lên giá trị mặc định, validate bằng Zod, sai thì ném lỗi cấu hình.

| Khóa | Mặc định | Ghi chú |
|---|---|---|
| `googleNewsEnabled` | `false` | Q-GN |
| `googleNewsLanguage` | `vi` | tham số `hl` |
| `googleNewsRegion` | `VN` | tham số `gl` |
| `requestTimeoutMs` | `10000` | |
| `minRequestIntervalMs` | `1000` | BR-505 |
| `maxResponseBytes` | `5000000` | |
| `maxItemAgeHours` | `72` | bằng giá trị BR-201, xem R6 và câu hỏi mở 2 |

Danh sách feed lấy từ `niche_rss_feeds` có `enabled = true` thuộc ngách đang bật. Không thêm cột hay bảng mới. Ở `--dry-run`, feed đọc từ YAML như spec 001 R9.

### R6 — Ghép vào job `scan-trending` (câu hỏi mở 1)

Sau các bước YouTube của spec 001:
1. **Feed chuyên mục:** với mỗi URL feed (gộp trùng theo `normalizeUrl`), gọi `fetchRssFeed` một lần. Tin gắn ứng viên cho mọi ngách khai báo feed đó (`reason = rss_feed`, `matched_term = null`).
2. **Google News:** theo R4.
3. **Tin quá cũ:** tin có `publishedAt` cũ hơn `maxItemAgeHours` so với `now` không được lưu, chỉ đếm vào `counts.stale` trong log (câu hỏi mở 2). BR-201 vẫn áp dụng đầy đủ ở spec 003.
4. **So khớp từ khóa:** chạy `matchKeywords` trên tiêu đề và mô tả của tin RSS cho mọi ngách đang bật, như spec 001 R5 bước 4 (`reason = keyword`).
5. **Từ khóa loại trừ:** BR-203 chặn mọi lý do ứng viên, gồm cả `rss_feed` và `search` (quyết định của người dùng ở spec 001).
6. **Ghi database:**
   - Upsert `items` theo `(source_type, source_id)` (BR-202), giống spec 001 R7.
   - **Không** ghi `item_metrics` cho tin có `metricsAvailable = false`. Snapshot toàn `null` không có ích, và BR-206 tính từ thời điểm đăng.
   - **Không** ghi `quota_usage` cho RSS (RSS không có quota).
   - Upsert `item_niche_candidates` như spec 001.
   - `scans.stats` có thêm số tin RSS theo nguồn, số tin không hợp lệ và số tin quá cũ.
7. **Trạng thái scan:** lỗi của một feed được tính là một lời gọi lỗi, như spec 001 R5 bước 6. Lỗi YouTube (kể cả `QuotaExceededError` hay key sai) không làm dừng phần RSS, và ngược lại (BR-105).

### R7 — Sức khỏe nguồn (BR-105)

- `source_key`: `rss:<URL feed đã chuẩn hóa>` cho mỗi feed chuyên mục. `rss:google-news` cho toàn bộ Google News.
- Feed lỗi (`RssHttpError`, `RssFormatError`, hết lần thử lại): tăng `consecutive_failures`, ghi `last_error`. Tin không hợp lệ lẻ tẻ không tính là lỗi nguồn. Feed trả 0 tin vẫn là thành công.
- `rss:google-news` cập nhật một lần mỗi lượt như `youtube:search` ở spec 001: có lời gọi lỗi thì là lỗi, có lời gọi thành công và không lời gọi nào lỗi thì là thành công. Cờ tắt thì không đổi.
- `consecutive_failures >= 3`: log `{"alert":"source_failing","sourceKey":…}` như spec 001 R8.

### R8 — `--dry-run`

Như spec 001 R9, thêm:
- Gọi feed thật, không ghi gì vào database.
- Tóm tắt có thêm: số tin RSS theo nguồn, số tin quá cũ, số tin không hợp lệ, 5 tin RSS mới nhất (tiêu đề, tên báo, ngách ứng viên).

### R9 — Log

Như spec 001 R11, thêm `step`: `fetch_rss` (mỗi feed một dòng, có `sourceKey`) và `fetch_google_news` (mỗi từ khóa một dòng). `counts` có `items`, `invalid`, `stale`.

### R10 — Biến môi trường

Không thêm biến. RSS và Google News không cần khóa.

### R11 — Tài liệu

- `data-model.md`: `reason = search` dùng cho cả YouTube search và Google News; `rss_feed` là tin lấy từ feed chuyên mục của ngách; cách đặt `source_key` cho RSS; tin RSS không có `item_metrics`.
- `overview.md`: bước 2 của luồng quét có RSS.
- README: cài đặt `app_settings.rss`, cách bật cờ Google News và điều khoản đi kèm.

## 4. Test

Không test nào gọi feed thật.

**Fixture** (`packages/sources/tests/fixtures/rss/`): phản hồi thật đã cắt bớt, không chứa thông tin cá nhân:
- `vnexpress-category.xml`: feed chuyên mục, có `enclosure`, mô tả có HTML.
- `google-news-search.xml`: kết quả Google News, có `<source>`, tiêu đề có hậu tố tên báo.
- `malformed.xml`: một tin thiếu `pubDate`, một tin `pubDate` sai, một tin thiếu `link`, một tin hợp lệ.
- `not-rss.html`: trang HTML lỗi.
- `atom.xml`: feed Atom (để kiểm tra lỗi định dạng).

**Test bắt buộc** (tên test chứa mã BR):

| Package | Test |
|---|---|
| core | `normalizeUrl`: bỏ `utm_*`, `fbclid`, `gclid`, `zarsrc`; bỏ fragment; giữ thứ tự tham số khác; bỏ `?` khi hết tham số; host viết thường; giữ hoa thường của đường dẫn; scheme không phải http(s) trả `null` (BR-202) |
| sources | Fixture chuyển thành `Item[]` đúng từng trường ở R2; `metricsAvailable = false`, metrics toàn `null` (BR-206) |
| sources | Mô tả HTML thành chữ thuần, cắt 500 ký tự; entity được giải mã |
| sources | Google News: bỏ hậu tố tên báo, `authorName` lấy từ `<source>`, `description = null` |
| sources | Tin hỏng nằm trong `invalid`, các tin khác vẫn ra (BR-106) |
| sources | Thử lại khi 5xx và khi hết giờ; không thử lại khi 404; HTML, Atom, encoding khác UTF-8 và phản hồi quá lớn ném `RssFormatError` |
| sources | `raw` không chứa `description` gốc hay `content:encoded` (BR-501, BR-505) |
| sources | Hai lời gọi tới cùng host cách nhau ít nhất `minRequestIntervalMs` (BR-505) |
| config | `resolveRssSettings`: mặc định đúng, ghi đè một phần, giá trị sai bị từ chối |
| worker | Một feed lỗi không làm dừng các feed khác và phần YouTube, scan `partial` (BR-105) |
| worker | Lỗi YouTube không làm dừng phần RSS (BR-105) |
| worker | Cờ Google News tắt: không có lời gọi nào tới `news.google.com` |
| worker | Cờ bật: từ khóa trùng giữa hai ngách chỉ gọi một lần, tin gắn ứng viên cho cả hai ngách |
| worker | Cùng một bài có `utm_*` khác nhau ở hai feed chỉ tạo một `items` (BR-202) |
| worker | Từ khóa loại trừ chặn ứng viên `rss_feed` và `search` (BR-203) |
| worker | Tin cũ hơn `maxItemAgeHours` không được lưu, có trong `counts.stale` |
| worker | Tin RSS không tạo `item_metrics` hay `quota_usage` |
| worker | Feed lỗi 3 lượt liên tiếp: log `source_failing` (BR-105) |

Test ở tầng `worker` dùng repository giả trong bộ nhớ và `fetch` giả, như spec 001.

## 5. Dependency cần duyệt

**`fast-xml-parser`** để đọc XML.
- Lý do: feed có CDATA, namespace (`media:`), entity và thuộc tính. Thư viện có kiểu TypeScript, tắt được xử lý entity tự khai báo, giấy phép MIT.
- *Sửa 2026-12-16 (lúc viết plan):* bản nháp ghi "không có dependency con" là sai. Bản 5.12.1 kéo theo 7 gói con (`strnum`, `anynum`, `is-unsafe`, `xml-naming`, `fast-xml-builder`, `@nodable/entities`, `path-expression-matcher`), đều cùng một tác giả với `fast-xml-parser`, giấy phép MIT.
- Phương án thay thế:
  - Tự viết bộ đọc XML bằng regex: dễ sai với CDATA, entity và namespace.
  - `rss-parser`: kéo theo `xml2js` và tự gọi HTTP, nên khó kiểm soát timeout, thử lại và giới hạn tốc độ theo R3.

Ngoài ra không thêm thư viện HTTP, thư viện retry hay thư viện bỏ thẻ HTML. Cần thêm thì hỏi.

## 6. Tiêu chí nghiệm thu

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` pass. Mọi test ở mục 4 tồn tại và pass.
- [ ] `job:scan-trending --dry-run` với feed thật in ra tin RSS của cả 6 feed trong `niches.yaml`, có ngách ứng viên hợp lý.
- [ ] `job:scan-trending` thật: database có `items` với `source_type = rss`, ứng viên `rss_feed`, không có `item_metrics` hay `quota_usage` cho tin RSS, scan `succeeded`.
- [ ] Chạy lại lần hai: không tạo trùng `items` (BR-202).
- [ ] Thêm tạm một feed trả 404 vào database: các feed khác và phần YouTube vẫn chạy, scan `partial`, `source_health` của feed đó tăng `consecutive_failures`. Gỡ feed tạm sau khi kiểm tra.
- [ ] Cờ Google News tắt (mặc định): log có dòng `skipped` lý do `disabled`, không có lời gọi tới `news.google.com`.
- [ ] Một lượt `scan-trending` (YouTube và RSS) hoàn tất dưới 2 phút.
- [ ] Ghi chú bàn giao trong `tasks.md` có: số tin mỗi feed mỗi lượt, tỷ lệ tin quá cũ, thời gian phần RSS.

## 7. Câu hỏi mở

> **Đã trả lời (người dùng, 2026-12-16):** làm theo mọi đề xuất dưới đây. RSS chạy trong `scan-trending`. Tin cũ hơn 72 giờ bị bỏ lúc thu thập. Cách dùng RSS của báo (tiêu đề, mô tả ngắn, link về bài gốc) được chấp nhận. Không lấy ảnh từ mô tả HTML.

1. **RSS chạy trong job nào?** *Đề xuất: `scan-trending` (mỗi 2 giờ). RSS không tốn quota, và tin báo cần phát hiện nhanh. BR-206 cũng tính theo cửa sổ 2 giờ.*
   - Phương án khác: chạy trong `scan-niche` (mỗi 4 giờ). Cách này tận dụng 4/6 lượt `scan-niche` đang không làm gì (ghi chú bàn giao spec 001), nhưng chậm gấp đôi.
   - Phương án khác: tạo job riêng `scan-rss`. Cách này phải sửa glossary, ADR-002, ràng buộc `scans.job` và `jobs.yml`.
2. **Có bỏ tin cũ hơn 72 giờ ngay lúc thu thập không?** *Đề xuất: có (R6 bước 3). Google News trả cả tin từ hơn 10 ngày trước; lưu chúng chỉ tốn dung lượng, vì BR-201 sẽ loại khi tính điểm.*
3. **Điều khoản RSS của báo:** Mình chưa kiểm tra điều khoản RSS riêng của VnExpress. Hệ thống chỉ lưu tiêu đề, mô tả ngắn và link về bài gốc, không lưu toàn văn (BR-505). Bạn xác nhận cách dùng này ổn, hoặc kiểm tra điều khoản trước khi nghiệm thu.
4. **Ảnh minh họa:** feed không có `enclosure` thì có lấy ảnh đầu tiên trong mô tả HTML không? *Đề xuất: không, để `thumbnailUrl = null`. Feed VnExpress đều có `enclosure`.*

## 8. Quyết định đã có

- **Q-GN — Google News nằm sau cờ, mặc định tắt** (người dùng, 2026-12-16).
  - Lý do: chính feed Google News ghi điều khoản *"This XML feed is made available solely for the purpose of rendering Google News results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly prohibited."* BR-505 yêu cầu tuân thủ điều khoản của từng nguồn.
  - Bật cờ là quyết định của chủ dự án, sau khi chắc cách dùng hợp với điều khoản.
  - Khi cờ tắt, ngách `beauty` không có tin RSS nào, vì ngách này chưa khai báo feed.
