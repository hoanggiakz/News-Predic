# Plan — Spec 002 Nguồn RSS và Google News

- **Spec:** [spec.md](./spec.md) (đã duyệt 2026-12-16)
- **Trạng thái plan:** Đã duyệt (2026-12-16)
- **Nhánh:** `feat/002-rss-source` (tách từ `main` sau PR #7)
- **Người viết:** Claude Code, 2026-12-16

Người dùng đã duyệt plan, gồm các đề xuất P2–P6, và xác nhận lại `fast-xml-parser` (P1) ngày 2026-12-16. Danh sách task ở [tasks.md](./tasks.md).

## 1. Điều kiện trước khi bắt đầu

| Điều kiện | Trạng thái |
|---|---|
| Spec 001 hoàn tất, đã merge vào `main` | Đạt (PR #7). Các ô ở spec 001 mục 6 chưa được đánh dấu |
| Spec 002 đã duyệt, gồm `fast-xml-parser` và các đề xuất ở spec mục 7 | Đạt (2026-12-16). `fast-xml-parser` được xác nhận lại sau khi biết có 7 gói con (P1) |
| Bảng `niche_rss_feeds`, `items`, `item_niche_candidates`, `source_health` đã có trên project thật | Đạt (spec 001 T7.1). Ràng buộc `check` đã có `rss` và `rss_feed`, nên **không cần migration** |
| Feed thật đọc được từ máy local | Đạt: đã đọc thử `oto-xe-may.rss` (60 tin, UTF-8, có `enclosure`) và Google News `"xe điện"` (102 tin, có `<source>`) ngày 2026-12-16 |

## 2. Hiện trạng liên quan

- `scan-trending.ts` (147 dòng) chạy trending chung, rồi từng category, rồi lưu `source_health`, so khớp từ khóa, ghi DB và đóng scan.
- `ScanRun.call` chỉ hiểu `YoutubeError`; lỗi khác bị ném tiếp như bug. `resolveScanStatus` trong core đã đủ dùng cho RSS (`failedCalls`, `itemCount`).
- `ScanCollector` gộp tin theo `sourceId` (chưa kèm `sourceType`). Hàm `addVideos` nhận `MappedVideos` (`items`, `rawBySourceId`). Hàm `videosBySource` phục vụ tóm tắt dry-run.
- `ActiveNiche` chưa có danh sách feed. Store trong bộ nhớ và bảng `niche_rss_feeds` đã có feed, nhưng `loadActiveNiches` chưa đọc.
- `persistBatch` (Supabase và bản giả) ghi `item_metrics` cho mọi tin.
- `packages/sources` chỉ có `youtube/`. HTTP client của YouTube (`youtube/http.ts`) gắn chặt với quota và API key.
- `packages/config` có `resolveYoutubeSettings`. Chưa có cài đặt RSS.

## 3. Quyết định kỹ thuật đề xuất

### 3.1 Dependency

- Thêm `fast-xml-parser@^5.12.1` vào `packages/sources` (spec mục 5 đã duyệt). Không thêm gì khác.
- Hướng phụ thuộc không đổi: `sources → core`, `worker → core, sources, db, config`. `core` vẫn không import package nội bộ nào.

### 3.2 `packages/core` (R1, R6 bước 3)

| File | Nội dung |
|---|---|
| `src/url.ts` | `normalizeUrl(value)` và hằng `TRACKING_PARAMS` (`fbclid`, `gclid`, `zarsrc`) cùng `TRACKING_PARAM_PREFIX = 'utm_'`, ghi BR-202 |
| `src/freshness.ts` | `isItemFresh(publishedAt, now, maxAgeHours)`, ghi BR-201. Spec 003 dùng lại khi tính điểm |

- `normalizeUrl` dùng lớp `URL` có sẵn (không gọi mạng nên hợp với rule của core).
- Chỉ sửa `search` qua `URLSearchParams` khi có tham số cần bỏ. Như vậy URL không có tham số theo dõi giữ nguyên cách mã hóa gốc (một feed và một lần quét sau ra cùng `sourceId`).
- `URL` đã tự viết thường host và bỏ cổng mặc định. Hàm chỉ thêm việc bỏ fragment và tham số theo dõi.
- `isItemFresh` là hàm thuần, nhận `now`. Tin đăng "trong tương lai" (lệch đồng hồ của báo) vẫn là tin mới.

### 3.3 `packages/config` (R5)

`src/rss-settings.ts`, cùng mẫu với `youtube-settings.ts`:
- `DEFAULT_RSS_SETTINGS` theo bảng R5 (Google News tắt).
- `rssSettingsSchema` dạng `strictObject`. `googleNewsLanguage` theo mẫu ISO 639-1, `googleNewsRegion` hai chữ hoa, các số là số nguyên dương.
- `resolveRssSettings(override)` ghép `app_settings.rss` lên mặc định. Sai thì ném `RssSettingsError`.
- Seed **không** ghi khóa `rss`. Bật Google News = thêm dòng `app_settings` với `key = 'rss'`, `value = {"googleNewsEnabled": true}`. Cách làm ghi trong README, dashboard làm ở spec 007.

### 3.4 `packages/sources/rss` (R2, R3, R4)

| File | Nội dung |
|---|---|
| `rss/errors.ts` | `RssError` (lớp gốc), `RssHttpError` (`status: number \| null`, `reason`: `http_<mã>` \| `timeout` \| `network_error`), `RssFormatError` (`reason`: `too_large`, `not_utf8`, `doctype`, `not_rss`, `invalid_xml`) |
| `rss/http.ts` | Gọi một URL có thử lại, timeout, giới hạn tốc độ theo host, giới hạn kích thước |
| `rss/parse.ts` | Đọc XML bằng `fast-xml-parser`, validate phong bì `rss > channel` bằng Zod, trả về danh sách `<item>` thô |
| `rss/text.ts` | `toPlainText(html)`: bỏ thẻ, giải mã entity, gộp khoảng trắng |
| `rss/map-item.ts` | Chuyển một `<item>` thô thành `Item` theo bảng R2, validate lại bằng `itemSchema` của core. Trả về `raw` đã cắt |
| `rss/google-news.ts` | `googleNewsSearchUrl(term, settings)` và việc bỏ hậu tố tên báo khỏi tiêu đề |
| `rss/client.ts` | `createRssClient({ fetch?, sleep?, clock? })` trả về `{ fetchFeed({ url, kind, feedName, settings }) }` |

**HTTP (R3):**
- Thử lại 429, 5xx, lỗi mạng và hết giờ: tối đa 2 lần, chờ 1s rồi 4s, như YouTube. Đây là hằng của spec, đặt trong `rss/http.ts`.
- Ghi chú: `youtube/http.ts` đã có vòng thử lại tương tự. Plan **không** tách hàm dùng chung vì việc đó sẽ sửa code YouTube ngoài phạm vi (P2).
- `User-Agent: HotTopicRadar/<version của @htr/sources>`, cùng `Accept: application/rss+xml, application/xml;q=0.9, */*;q=0.1`.
- **Giới hạn tốc độ:** client giữ thời điểm gọi cuối theo host. Trước mỗi lần gọi (kể cả lần thử lại), nếu chưa đủ `minRequestIntervalMs` thì `sleep` phần còn thiếu. `clock` và `sleep` được truyền vào nên test được mà không phải chờ thật.
- **Kích thước và encoding:** bỏ qua sớm nếu `Content-Length` lớn hơn `maxResponseBytes`. Đọc `arrayBuffer`, kiểm tra lại kích thước, rồi giải mã bằng `TextDecoder('utf-8', { fatal: true })`. Byte không hợp lệ thì báo `not_utf8`. Khai báo `encoding="…"` khác UTF-8 trong dòng `<?xml` cũng báo `not_utf8`.

**Đọc XML (R3, chặn tấn công entity):**
- Thấy `<!DOCTYPE` thì ném `RssFormatError('doctype')` **trước khi** đưa vào parser. Như vậy không có entity tự khai báo nào được mở rộng. Feed thật (VnExpress, Google News) không có DOCTYPE.
- Tùy chọn parser: `ignoreAttributes: false` (để đọc `url`, `type` của `enclosure`, `source`, `media:*`), `parseTagValue: false` (giữ mọi giá trị là chuỗi), `isArray` cho `item` (feed một tin vẫn ra mảng). CDATA gộp vào giá trị chữ.
- Validate hai lớp (BR-106), như spec 001 plan §3.6:
  - Phong bì: thiếu `rss.channel` thì báo `RssFormatError('not_rss')`. Trang HTML và feed Atom rơi vào lỗi này.
  - Mỗi `<item>` validate riêng: tin hỏng vào `invalid` kèm lý do (`missing_title`, `missing_link`, `invalid_link`, `missing_pub_date`, `invalid_pub_date`).

**Chuyển thành `Item` (R2):**
- **`pubDate`:** đọc bằng `Date.parse`, nhưng chuỗi phải có múi giờ rõ ràng (`GMT`, `UT`, `Z`, `+hhmm` hoặc `±hh:mm`). Chuỗi không có múi giờ sẽ bị `Date.parse` hiểu theo giờ máy, sai BR-504, nên bị coi là `invalid_pub_date` (P5).
- **Ảnh:** lấy `enclosure` có `type` dạng `image/*`, nếu không có thì `media:content` có `medium="image"` hoặc `type` dạng `image/*`, nếu không có thì `media:thumbnail`. URL không phải http(s) thì để `null`.
- **`authorId`:** hostname (viết thường, bỏ `www.`) của link bài. Với Google News là hostname của `<source url>`.
- **Google News:**
  - Tiêu đề kết thúc bằng ` - <nội dung source>` thì bỏ đúng hậu tố đó. Không khớp thì giữ nguyên tiêu đề.
  - `description = null`.
  - `raw.source = { name, url }`.
- **`raw`:** `{ feedUrl, title, link, guid, pubDate, source? }`. Không có `description` gốc hay `content:encoded`.
- **Trùng trong một feed:** giữ tin đầu theo `sourceId`.
- Kết quả trả về theo cùng dạng với YouTube: `{ items, invalid, rawBySourceId }`. Không có `unitsUsed`.

**Google News (R4):** URL dựng bằng `URLSearchParams`:
```
q="<term>", hl=<language>, gl=<region>, ceid=<region>:<language>
```
`kind = 'google_news'` chỉ khác ở bước chuyển `Item`.

### 3.5 `packages/db` (R5, R6 bước 6)

- `ActiveNiche` thêm `rssFeeds: { name: string; url: string }[]`, chỉ gồm feed `enabled = true`.
  - Bản Supabase: `ACTIVE_NICHE_SELECT` lấy thêm `niche_rss_feeds(name, url, enabled)`, lọc `enabled` khi chuyển dòng.
  - Bản giả trong bộ nhớ: lọc tương tự.
- `persistBatch` chỉ ghi `item_metrics` cho tin có `metricsAvailable = true` (BR-206), ở cả bản Supabase và bản giả. Cập nhật comment của interface `ItemRepository`. `snapshots` trong kết quả đếm đúng số dòng đã ghi.
- Không có migration mới, không sinh lại `database.types.ts`.

### 3.6 Worker (R6, R7, R9)

**Gộp tin theo `(sourceType, sourceId)` (P3).**
- `ScanCollector` đổi khóa nội bộ thành `` `${sourceType}:${sourceId}` ``, đúng BR-202.
- Đổi tên `addVideos` thành `addItems` và `videosBySource` thành `itemsBySource`, vì giờ collector chứa cả bài báo.
- Kiểu tham số của `addItems` là dạng chung `{ items, rawBySourceId }`, nên nhận cả kết quả YouTube lẫn RSS.
- Đây là thay đổi nhỏ trong code của spec 001 mà RSS bắt buộc cần. Test hiện có được sửa theo tên mới.

**Gọi RSS trong `ScanRun`.** Thêm `ScanRun.callRss(run)`:
- Bắt `RssError`, tăng `failedCalls`, ghi lỗi vào `errors` và trả `{ ok: false, error }`.
- Lỗi không phải `RssError` vẫn ném tiếp như bug.
- Không ghi `quota_usage`.

**Module mới `jobs/collect-rss.ts`** (giữ `scan-trending.ts` dưới 300 dòng):
- `rssTargets(niches)`: mỗi URL feed (gộp theo `normalizeUrl`) một lần, kèm các ngách khai báo nó. Feed có URL không chuẩn hóa được thì log `invalid_feed_url` và bỏ qua.
- `googleNewsTargets(niches)`: mọi từ khóa `include`, gộp theo `normalizeText` của core, kèm các ngách có từ khóa đó và từ khóa gốc của từng ngách (dùng làm `matched_term`).
- `collectRss(ctx)`: 
  - Với từng feed: gọi `callRss` rồi ghi `source_health` theo `rss:<url>`.
  - Tin quá cũ (`isItemFresh` là `false`) bị bỏ và cộng vào `stale`.
  - Tin còn lại đi vào `collector.addItems` rồi `attach(item, niche, 'rss_feed')`.
  - Mỗi feed ghi một dòng log `fetch_rss`.
- `collectGoogleNews(ctx)`:
  - Cờ tắt: một dòng log `skipped` với lý do `disabled`, không gọi mạng, không đổi `rss:google-news`.
  - Cờ bật: mỗi từ khóa một lời gọi, mỗi lời gọi một dòng log `fetch_google_news`. Tin gắn `search` kèm `matched_term`.
  - Cuối bước ghi `rss:google-news` một lần, theo đúng cách tính của `youtube:search`.

**`scan-trending`:**
- `ScanTrendingDeps` thêm `rss: RssFetcher`, là `Pick` của client.
- `loadScanConfig` trả thêm `rss: resolveRssSettings(appSettings.rss)`.
- Thứ tự: trending chung, category, `collectRss`, `collectGoogleNews`, lưu `source_health`, so khớp từ khóa (tin RSS được so khớp cùng video), ghi DB, đóng scan.
- Lỗi YouTube (kể cả `quotaExhausted`) không chặn phần RSS, vì `collectRss` không xét cờ quota.
- **`SOURCE_KEYS`** thêm `rssFeed(url) → rss:<url>` và `googleNews: 'rss:google-news'`. Mọi khóa RSS được nạp cùng khóa YouTube khi tạo `SourceHealthTracker`.
- **`counts`** của lượt quét thêm `rssItems`, `rssInvalid`, `rssStale`. `scans.stats` nhận chúng qua `finish` như hiện tại.
- **Log:** `LOG_STEPS` thêm `fetch_rss` và `fetch_google_news`. `detail` có `sourceKey` (feed) hoặc `term` (Google News). Tin không hợp lệ dùng `logInvalid` sẵn có.
- **`run-scan.ts`:** tạo `createRssClient()` và truyền cho `scan-trending`. `scan-niche` không đổi.

### 3.7 `--dry-run` (R8)

- `activeNichesFromConfig` thêm `rssFeeds` từ YAML.
- Repository của dry-run không có khóa `rss`, nên Google News luôn tắt khi dry-run (P4).
- `DryRunSummary`:
  - `videosBySource` đổi thành `itemsBySource`, `videosByNiche` đổi thành `itemsByNiche`.
  - `topVideos` giữ nguyên nhưng chỉ lấy video YouTube.
  - Thêm `latestRssItems`: 5 tin RSS có `publishedAt` mới nhất (tiêu đề, `authorName`, ngách ứng viên).
  - Thêm `rss: { items, invalid, stale }`.

### 3.8 Tài liệu (R11)

- `data-model.md`:
  - `reason = search` dùng cho cả YouTube search và Google News.
  - `rss_feed` là tin từ feed chuyên mục của ngách.
  - `source_key` có dạng `rss:<url>` và `rss:google-news`.
  - `item_metrics` chỉ ghi khi `metrics_available = true`.
- `overview.md`: bước 2 của luồng quét ghi RSS (`scan-trending`).
- README:
  - Phần cài đặt `app_settings.rss`.
  - Cách bật Google News, kèm trích điều khoản và quyết định Q-GN.
  - Tóm tắt dry-run có phần RSS.
- Glossary: không thêm thuật ngữ. Feed RSS đã thuộc khái niệm "Nguồn".

## 4. Danh sách file sẽ tạo hoặc đổi

```
packages/core/src/{url,freshness}.ts + test                          mới
packages/core/src/index.ts                                           đổi: export
packages/config/src/rss-settings.ts + test                           mới
packages/config/src/index.ts                                         đổi: export
packages/sources/package.json, pnpm-lock.yaml                        đổi: fast-xml-parser
packages/sources/src/rss/{errors,http,parse,text,map-item,google-news,client}.ts + test   mới
packages/sources/src/index.ts                                        đổi: export rss
packages/sources/tests/fixtures/rss/*                                5 file theo spec mục 4
packages/sources/tests/rss-fakes.ts                                  mới: fetch giả, đồng hồ giả
packages/db/src/repositories.ts                                      đổi: ActiveNiche.rssFeeds, comment persistBatch
packages/db/src/supabase/{rows,item-repository}.ts                   đổi: select feed, bỏ snapshot khi không có số liệu
packages/db/src/testing/{in-memory-repositories,in-memory-items}.ts + test   đổi: như trên
apps/worker/src/jobs/collector.ts                                    đổi: khóa theo sourceType, addItems, itemsBySource
apps/worker/src/jobs/scan-run.ts                                     đổi: callRss
apps/worker/src/jobs/collect-rss.ts + test                           mới
apps/worker/src/jobs/{scan-trending,scan-config,source-health-tracker,dry-run}.ts   đổi
apps/worker/src/{logger,run-scan}.ts                                 đổi: step mới, client RSS
apps/worker/tests/scan-fakes.ts                                      đổi: tin RSS giả, RSS client giả
apps/worker/src/jobs/{scan-trending,scan-niche,dry-run}.test.ts      đổi: theo tên mới, thêm ca RSS
docs/architecture/{data-model,overview}.md, README.md                đổi
specs/002-rss-source/tasks.md                                        mới, sau khi plan được duyệt
```

## 5. Thứ tự làm

1. **Core:** `normalizeUrl`, `isItemFresh`, kèm test BR-202, BR-201.
2. **Config:** `rss-settings`.
3. **Sources:**
   - Ghi fixture thật đã cắt.
   - Cài `fast-xml-parser`.
   - Viết `text`, `parse`, `map-item`, `google-news`, `http`, `client` cùng test.
4. **DB:** `ActiveNiche.rssFeeds`, bỏ snapshot khi `metricsAvailable = false`.
5. **Worker:**
   - Đổi collector.
   - Thêm `callRss` và `collect-rss`.
   - Ghép vào `scan-trending`, sửa dry-run, log, `run-scan`.
   - Viết test theo spec mục 4.
6. **Tài liệu:** `data-model.md`, `overview.md`, README.
7. **Nghiệm thu với dịch vụ thật** (spec mục 6):
   - Dry-run.
   - Chạy thật hai lần.
   - Feed 404 tạm, gỡ sau khi kiểm tra.
   - Kiểm tra log Google News `disabled`.
   - Đo thời gian, ghi số liệu vào ghi chú bàn giao.

Bước 1–6 không cần key hay mạng. Bước 7 cần `.env.local` như spec 001, và mỗi lượt vẫn tốn khoảng 6 đơn vị quota YouTube.

## 6. Cách kiểm tra

- Mọi task: `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Test theo bảng ở spec mục 4, tên test chứa mã BR. Không test nào gọi feed, YouTube hay Supabase thật.
- Bước `depcruise` trong `pnpm lint` xác nhận `core` không import gì mới.
- Bước 7 theo đúng danh sách ở spec mục 6. Feed 404 tạm được thêm và gỡ bằng `supabase db query --remote` qua `with-env.mjs`, không sửa `niches.yaml`.

## 7. Câu hỏi và quyết định

**Đã có:** spec mục 7 (người dùng, 2026-12-16) và Q-GN ở spec mục 8.

**Đề xuất, duyệt cùng plan:**

| # | Nội dung | Đề xuất |
|---|---|---|
| P1 | Spec mục 5 lúc duyệt ghi `fast-xml-parser` "không có dependency con", nhưng bản 5.12.1 kéo theo 7 gói con, cùng tác giả, MIT (đã sửa trong spec) | Giữ `fast-xml-parser`. Các phương án khác vẫn kém hơn như spec mục 5 đã nêu. **Người dùng đã xác nhận 2026-12-16.** |
| P2 | Vòng thử lại của RSS giống của YouTube | Viết riêng trong `rss/http.ts`, không tách hàm dùng chung (tránh sửa code YouTube ngoài phạm vi). Ghi vào ghi chú bàn giao để cân nhắc sau |
| P3 | Collector gộp tin chỉ theo `sourceId` | Đổi sang `(sourceType, sourceId)` và đổi tên `addVideos`/`videosBySource` thành `addItems`/`itemsBySource`, cả trong tóm tắt dry-run (mục 3.6, 3.7) |
| P4 | Dry-run bật được Google News không | Không. Dry-run dùng mặc định (tắt), Google News chỉ kiểm tra bằng test. Muốn thử thật thì bật qua `app_settings` và chạy job thật, sau khi bạn quyết định bật cờ |
| P5 | `pubDate` không có múi giờ | Coi là không hợp lệ (`invalid_pub_date`), vì không xác định được thời điểm UTC (BR-504) |
| P6 | Nơi đặt hàm lọc tin quá cũ | `isItemFresh` trong `core` (BR-201), để spec 003 dùng lại. Ngưỡng lấy từ `rss.maxItemAgeHours`. Spec 003 có thể chuyển sang một cài đặt chung |

## 8. Rủi ro

| Rủi ro | Ảnh hưởng | Cách xử lý |
|---|---|---|
| Báo đổi định dạng hoặc chặn `User-Agent` lạ | Feed lỗi, mất tin của ngách | `source_health` theo từng feed, cảnh báo sau 3 lượt lỗi (BR-105); dry-run ở bước 7 kiểm tra sớm |
| `fast-xml-parser` hiểu CDATA, entity hay namespace khác dự kiến | Tiêu đề hoặc mô tả sai | Test trên fixture thật của cả hai loại feed |
| Link VnExpress có thêm tham số theo dõi lạ | Một bài thành hai tin | Danh sách tham số theo dõi là hằng trong core, dễ bổ sung; theo dõi số tin trùng tiêu đề ở bước 7 |
| Cùng một bài từ feed chuyên mục và Google News có URL khác nhau | Hai tin cho một bài | Chấp nhận ở spec này (spec mục 2); gom ở spec 004 |
| Thời gian `scan-trending` tăng khi bật Google News (31 từ khóa, cách nhau 1 giây) | Có thể gần 1 phút | Vẫn dưới mốc 2 phút; đo khi bật cờ |
| Tin RSS không có `item_metrics` | Spec 003 không lấy được số liệu theo lượt quét cho RSS | Đúng BR-206: RSS tính theo tốc độ được nhắc tới từ `published_at` |

## 9. Ngoài phạm vi (ghi lại, không làm)

- Tách vòng thử lại HTTP dùng chung cho YouTube và RSS (P2).
- Bật lịch trong `jobs.yml` (sau spec 003).
- Gửi Telegram khi feed lỗi (spec 006).
- Sửa feed và bật Google News qua dashboard (spec 007).
- Feed Atom, encoding khác UTF-8, conditional GET (spec mục 2).
