# Tasks — Spec 002 Nguồn RSS và Google News

- **Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md) (đã duyệt 2026-12-16)
- **Nhánh:** `feat/002-rss-source`
- **Quy ước:** mỗi task làm và kiểm tra trong 15–30 phút, xong thì một commit Conventional Commits. `Rx` trỏ tới yêu cầu trong spec, `Px` trỏ tới quyết định ở plan mục 7, `§x.y` trỏ tới mục của plan.

> **Định nghĩa "Xong"** (AGENTS.md mục 8): mọi task phải pass `pnpm lint && pnpm typecheck && pnpm test` trước khi đánh dấu `[x]`. Test có mã BR trong tên khi task hiện thực BR đó. Không test nào gọi feed, YouTube hay Supabase thật.
>
> **Bí mật (BR-503):** lệnh cần key nạp `.env.local` qua `--env-file-if-exists` hoặc `packages/db/scripts/with-env.mjs`. Agent không mở, in hay log file này. Task có nhãn **[cần key]** chỉ chạy được khi `.env.local` có đủ biến tương ứng.
>
> **Push và PR:** hỏi người dùng trước khi push hoặc mở PR.

---

## Bước 0 — Chuẩn bị

- [x] **T0.1** Nhánh `feat/002-rss-source` tách từ `main` (sau PR #7). Spec đã duyệt, gồm `fast-xml-parser` và các đề xuất ở spec mục 7. Plan đã duyệt, gồm P1–P6.
  - Commit: `docs: draft spec 002 rss source (spec 002)`, `docs: add spec 002 plan and record spec approval (spec 002)`
- [x] **T0.2** Commit tasks và trạng thái duyệt của plan.
  - Commit: `docs: add tasks for spec 002`

## R1, R6 — `packages/core`

- [x] **T1.1** `src/url.ts`: `normalizeUrl(value)`, hằng `TRACKING_PARAMS` và `TRACKING_PARAM_PREFIX` (§3.2). Export từ `@htr/core`.
  - Test (`BR-202`):
    - bỏ `utm_*`, `fbclid`, `gclid`, `zarsrc`;
    - bỏ fragment;
    - giữ thứ tự và giá trị các tham số khác;
    - bỏ `?` khi hết tham số;
    - host viết thường, bỏ cổng mặc định;
    - giữ hoa thường và dấu `/` cuối của đường dẫn;
    - URL không có tham số theo dõi giữ nguyên chuỗi;
    - `ftp:`, `javascript:` và chuỗi không phải URL trả `null`.
  - Ghi chú:
    - Tên tham số theo dõi so khớp không phân biệt hoa thường (`UTM_Term` cũng bị bỏ).
    - Bộ đọc `URL` chuẩn WHATWG luôn thêm `/` cho URL chỉ có tên miền (`https://a.com` → `https://a.com/`). Link bài báo luôn có đường dẫn nên không ảnh hưởng. Đường dẫn khác giữ nguyên dấu `/` cuối như R1.
  - Commit: `feat(core): add url normalization (spec 002, BR-202)`
- [x] **T1.2** `src/freshness.ts`: `isItemFresh(publishedAt, now, maxAgeHours)` (§3.2, P6). Export từ `@htr/core`.
  - Test (`BR-201`):
    - đúng 72 giờ vẫn mới, 72 giờ cộng 1 giây là cũ;
    - tin đăng sau `now` vẫn mới;
    - ngưỡng lấy từ tham số.
  - Commit: `feat(core): add item freshness check (spec 002, BR-201)`

## R5 — `packages/config`

- [x] **T2.1** `src/rss-settings.ts`: `DEFAULT_RSS_SETTINGS` (bảng R5), `rssSettingsSchema`, `RssSettingsError`, `resolveRssSettings(override: unknown)` (§3.3). Export từ `@htr/config`.
  - Test:
    - không ghi đè thì ra mặc định, `googleNewsEnabled = false`;
    - ghi đè một phần;
    - trường lạ, số âm, ngôn ngữ hay vùng sai định dạng thì lỗi;
    - ghi đè `undefined` không xóa mặc định.
  - Ghi chú: `minRequestIntervalMs` nhận cả `0` (không giãn cách), để dashboard hay test tắt được giới hạn tốc độ khi cần. Các số khác phải dương.
  - Commit: `feat(config): add rss settings (spec 002)`

## R2, R3, R4 — `packages/sources/rss`

- [x] **T3.1** `src/rss/text.ts`: `toPlainText(html)` (bỏ thẻ, giải mã entity có tên và dạng số, gộp khoảng trắng, trả `null` khi rỗng).
  - Test:
    - mô tả kiểu VnExpress (`<a><img></a></br>chữ`) ra đúng phần chữ;
    - `&amp;`, `&quot;`, `&#39;`, `&#x1F600;` được giải mã;
    - entity không biết thì giữ nguyên;
    - chuỗi chỉ có thẻ ra `null`.
  - Ghi chú:
    - Giải mã entity một lượt, nên `&amp;lt;` ra `&lt;` chứ không ra `<`.
    - Bỏ cả nội dung `<script>`, `<style>` và comment HTML.
    - Dấu `<` đứng riêng trong chữ thuần (`1 < 2`) được giữ.
    - Entity số ngoài phạm vi Unicode hoặc là surrogate thì giữ nguyên.
    - Chưa export khỏi `@htr/sources` (T3.5 export phần RSS).
  - Commit: `feat(sources): add rss plain text helper (spec 002)`
- [x] **T3.2** Thêm `fast-xml-parser@^5.12.1` vào `@htr/sources`.
  - Ghi fixture thật vào `tests/fixtures/rss/`, cắt còn vài tin, tránh tin nhắm vào cá nhân:
    - `vnexpress-category.xml`;
    - `google-news-search.xml`.
  - Viết tay theo định dạng thật:
    - `malformed.xml`;
    - `not-rss.html`;
    - `atom.xml`.
  - `src/rss/errors.ts`: `RssError`, `RssHttpError`, `RssFormatError` (§3.4).
  - `src/rss/parse.ts`: từ chối DOCTYPE, đọc XML, validate phong bì `rss > channel` bằng Zod, trả danh sách `<item>` thô.
  - Test:
    - hai fixture thật ra đúng số tin;
    - feed một tin vẫn ra mảng;
    - HTML và Atom ném `RssFormatError('not_rss')`;
    - XML hỏng ném `invalid_xml`;
    - tài liệu có `<!DOCTYPE` và entity tự khai báo ném `doctype`, không mở rộng entity.
  - Ghi chú:
    - Fixture thật ghi ngày 2026-12-16, mỗi file giữ 3 tin:
      - `vnexpress-category.xml`: feed `oto-xe-may.rss`;
      - `google-news-search.xml`: tìm `"xe điện"`. Tin thứ ba trùng bài với tin thứ hai của fixture VnExpress, dùng được cho ca "cùng bài, hai URL" (spec 004).
    - Trang HTML (`<!DOCTYPE html`) báo `not_rss` thay vì `doctype`, để log nói đúng chuyện "nhận về trang web chứ không phải feed". DOCTYPE khác vẫn báo `doctype`.
    - `<channel>` rỗng trả 0 tin, không báo lỗi.
    - `tests/rss-fakes.ts` được tạo sớm, chỉ có `rssFixture`. T3.5 thêm `fetch` giả.
    - `fast-xml-parser` 5.12.1 và 7 gói con đã qua kiểm tra supply-chain của pnpm.
  - Commit: `feat(sources): parse rss feeds (spec 002, BR-106)`
- [x] **T3.3** `src/rss/map-item.ts` và `src/rss/google-news.ts`: chuyển `<item>` thô thành `Item` và `raw` theo bảng R2 và §3.4; bỏ hậu tố tên báo; dựng URL tìm kiếm Google News.
  - Test:
    - fixture VnExpress ra đúng từng trường;
    - `BR-206`: `metricsAvailable = false`, metrics toàn `null`;
    - ảnh lấy từ `enclosure`;
    - Google News: tiêu đề bỏ hậu tố, `authorName` và `authorId` lấy từ `<source>`, `description = null`;
    - `BR-106`: tin thiếu `title`, thiếu `link`, thiếu hay sai `pubDate` vào `invalid` với đúng lý do, tin khác vẫn ra;
    - `BR-504` (P5): `pubDate` không có múi giờ là `invalid_pub_date`, `+0700` đổi đúng sang UTC;
    - `BR-202`: `sourceId` đã bỏ `utm_*`;
    - trùng `sourceId` trong một feed giữ tin đầu;
    - `BR-501`, `BR-505`: `raw` không chứa `description` gốc hay `content:encoded`;
    - URL Google News có từ khóa trong ngoặc kép, đã mã hóa, đúng `hl`, `gl`, `ceid`.
  - Ghi chú:
    - `mapRssItems(rawItems, context)` nhận `context` là `{ kind: 'feed', feedUrl, feedName }` hoặc `{ kind: 'google_news', feedUrl }`.
    - Kết quả trả về cùng dạng với YouTube: `{ items, rawBySourceId, invalid }`.
    - Lý do lỗi được xét theo thứ tự: `missing_title`, `missing_link`, `invalid_link`, `missing_pub_date`, `invalid_pub_date`. Phần tử không phải `<item>` hợp lệ báo `not_an_item`.
    - `invalid` có `sourceId` khi link đọc được.
    - Múi giờ hợp lệ của `pubDate` (P5): `GMT`, `UT`, `UTC`, `Z`, các múi giờ Mỹ (`EST`…`PDT`) và độ lệch dạng số.
    - `google-news.ts` không phụ thuộc `@htr/config`, mà nhận `{ language, region }`, để `sources` vẫn chỉ phụ thuộc `core`.
    - Hậu tố tên báo chỉ bị bỏ khi khớp đúng nội dung `<source>`. Bỏ xong mà rỗng thì giữ tiêu đề gốc.
    - `authorId` bỏ tiền tố `www.`.
  - Commit: `feat(sources): map rss items (spec 002, BR-106, BR-206, BR-505)`
- [x] **T3.4** `src/rss/http.ts`: một lời gọi có thử lại, timeout, giới hạn kích thước, kiểm tra UTF-8, giới hạn tốc độ theo host, `User-Agent` (§3.4). `fetch`, `sleep`, `clock` truyền vào.
  - Test:
    - thử lại khi 503 rồi thành công;
    - thử lại khi hết giờ;
    - hết lượt thử thì `RssHttpError` (`status: null` với lỗi mạng);
    - không thử lại khi 404;
    - `Content-Length` quá lớn và thân quá lớn ném `too_large`;
    - byte không phải UTF-8 và `encoding="windows-1252"` ném `not_utf8`;
    - `BR-505`: hai lời gọi liền nhau tới cùng host chờ đủ `minRequestIntervalMs`, khác host thì không chờ;
    - `User-Agent` không chứa `@` hay tên người.
  - Ghi chú:
    - `createRssHttp({ fetch?, sleep?, clock? })` trả về `get(url, limits)`. `limits` gồm `requestTimeoutMs`, `minRequestIntervalMs`, `maxResponseBytes`.
    - Thân phản hồi được đọc theo luồng và dừng ngay khi vượt giới hạn.
    - `charset` trong `Content-Type` khác UTF-8 cũng báo `not_utf8`. BOM UTF-8 được bỏ.
    - Lỗi định dạng (`RssFormatError`) không được thử lại.
    - `RSS_USER_AGENT = 'HotTopicRadar/0.0.0'` là hằng. Có test so với `version` trong `packages/sources/package.json` để hai giá trị luôn khớp, thay vì import JSON lúc chạy.
    - Dùng lại kiểu `Sleep` của `youtube/http.ts`, để tránh trùng tên khi `index.ts` export cả hai.
  - Commit: `feat(sources): add rss http layer (spec 002, BR-505)`
- [x] **T3.5** `src/rss/client.ts`: `createRssClient({ fetch?, sleep?, clock? })` với `fetchFeed({ url, kind, feedName, settings })` trả `{ items, invalid, rawBySourceId }`. Export phần RSS từ `@htr/sources`. Thêm `tests/rss-fakes.ts`.
  - Test:
    - fixture VnExpress qua fetch giả ra `Item[]` với `authorName` là tên feed;
    - `kind = 'google_news'` đi đúng nhánh chuyển đổi;
    - `BR-101`: chỉ gọi đúng URL được truyền vào.
  - Ghi chú:
    - `settings` có kiểu `RssRequestLimits` (một phần của `RssSettings`), nên `sources` không phụ thuộc `config`.
    - Một client giữ giới hạn tốc độ theo host cho mọi feed nó đọc, nên mỗi lượt quét dùng một client.
    - Thêm test: feed hỏng từng tin trả về `invalid` (`BR-106`); feed không đọc được ném `RssError` (`BR-105`).
    - `tests/rss-fakes.ts` có thêm `fakeRssFetch` (trả lời theo URL, ghi lại URL được gọi) và `noSleep`.
  - Commit: `feat(sources): add rss client (spec 002)`

## R5, R6 — `packages/db`

- [x] **T4.1** `ActiveNiche.rssFeeds` (chỉ feed `enabled`): select của Supabase lấy thêm `niche_rss_feeds(name, url, enabled)`, bản giả lọc tương tự (§3.5).
  - Test: bản giả trả feed đang bật, bỏ feed tắt; dòng Supabase chuyển đúng sang `rssFeeds`.
  - Ghi chú:
    - `NicheRow` của store giả đổi thành `Omit<ActiveNiche, 'rssFeeds'> & {…}`, vì store giữ feed kèm cờ `enabled`.
    - `rssFeeds` là trường bắt buộc, nên `activeNichesFromConfig` của dry-run phải có ngay trong task này. Phần đó lấy từ `niche.rss` của YAML: mọi feed trong YAML đều bật. T5.5 không cần làm lại phần này.
  - Commit: `feat(db): load rss feeds of active niches (spec 002)`
- [x] **T4.2** `persistBatch` chỉ ghi `item_metrics` khi `metricsAvailable = true`, ở cả Supabase và bản giả. Sửa comment của `ItemRepository`.
  - Test (`BR-206`): lô gồm một video và một tin RSS chỉ tạo một snapshot, `snapshots = 1`; tin RSS vẫn được upsert và có ứng viên.
  - Ghi chú: bản Supabase không gọi upsert `item_metrics` khi lô không có tin nào có số liệu (lượt chỉ có RSS). Bản này không có test tự động, giống phần còn lại của `persistBatch` Supabase (plan spec 001 §3.7); T7.2 kiểm tra trên database thật.
  - Commit: `feat(db): skip metrics snapshots for items without metrics (spec 002, BR-206)`

## R6, R7, R8, R9 — `apps/worker`

- [x] **T5.1** Collector gộp theo `(sourceType, sourceId)`; đổi `addVideos` thành `addItems` và `videosBySource` thành `itemsBySource`, cả trong `ScanJobResult` và tóm tắt dry-run (`itemsBySource`, `itemsByNiche`) (P3). Sửa test hiện có theo tên mới.
  - Test (`BR-202`): cùng `sourceId` nhưng khác `sourceType` là hai tin; ứng viên của chúng không lẫn nhau.
  - Ghi chú:
    - Khóa gộp tin dùng `itemKey` của `@htr/db`, đúng khóa mà `persistBatch` dùng.
    - `addItems` nhận dạng chung `CollectedItems` (`items`, `rawBySourceId` với `raw` kiểu `Json`), nên nhận được cả `VideosResult` lẫn `MappedRssItems`.
    - Tóm tắt dry-run gộp ngách ứng viên theo cùng khóa.
    - Tạo mới `collector.test.ts` vì trước đây collector chỉ được test qua các job. Tên `topVideos` giữ nguyên, T5.5 giới hạn nó về video YouTube.
  - Commit: `refactor(worker): key collected items by source type (spec 002, BR-202)`
- [x] **T5.2** Chuẩn bị cho RSS:
  - `ScanRun.callRss` (§3.6);
  - `SOURCE_KEYS.rssFeed(url)` và `SOURCE_KEYS.googleNews`;
  - `LOG_STEPS` thêm `fetch_rss`, `fetch_google_news`;
  - `loadScanConfig` trả thêm `rss` (sai thì `ScanConfigError`);
  - `scan-fakes.ts` thêm tin RSS giả và RSS client giả.
  - Test:
    - `callRss` đếm `RssError` vào `failedCalls` và không ghi `quota_usage`;
    - lỗi khác bị ném tiếp;
    - `app_settings.rss` sai làm job lỗi cấu hình.
  - Ghi chú:
    - `callRss` trả `{ ok, value }` hoặc `{ ok: false, error }`, không có `kind` như `call` của YouTube vì RSS không có quota hay category không hỗ trợ.
    - `ScanConfigError` giờ nhận nguyên thông điệp thay vì chỉ phần chi tiết của `excludeKeywords`. `RssSettingsError` được bọc thành `ScanConfigError` với `cause`, thông điệp giữ nguyên `Invalid app_settings.rss: ...`. `YoutubeSettingsError` không đổi vì ngoài phạm vi.
    - `scan-fakes.ts` có `article`, `articles` và `fakeRss` (trả lời theo URL feed). Harness chưa nhận RSS client; T5.3 nối vào khi `ScanDeps` có trường này.
    - Tạo mới `scan-run.test.ts` cho `callRss`.
  - Commit: `feat(worker): add rss call bookkeeping (spec 002, BR-105)`
- [x] **T5.3** `jobs/collect-rss.ts`, phần feed chuyên mục: `rssTargets`, `collectRss` (§3.6). Ghép vào `runScanTrending` sau bước category. `run-scan.ts` tạo RSS client.
  - Test:
    - `BR-105`: một feed lỗi không làm dừng feed khác và phần YouTube, scan `partial`;
    - `BR-105`: YouTube hết quota hoặc key sai thì phần RSS vẫn chạy;
    - `BR-202`: cùng bài có `utm_*` khác nhau ở hai feed chỉ là một tin;
    - feed khai báo ở hai ngách chỉ gọi một lần, gắn `rss_feed` cho cả hai;
    - `BR-203`: từ khóa loại trừ chặn ứng viên `rss_feed`;
    - `BR-201`: tin cũ hơn `maxItemAgeHours` không được lưu, có trong `counts.rssStale`;
    - tin RSS không tạo `item_metrics` hay `quota_usage`;
    - tin RSS được so khớp từ khóa (`reason = keyword`);
    - `BR-105`: feed lỗi 3 lượt liên tiếp thì log `source_failing`.
  - Ghi chú:
    - Request gửi tới URL đã chuẩn hóa, nên một feed khai báo kèm `utm_*` ở ngách khác vẫn chỉ gọi một lần. Tên feed lấy theo ngách khai báo đầu tiên.
    - Hạn tuổi tin (BR-201) tính từ lúc mở lần quét (`run.startedAt`), không tính theo lúc gọi từng feed, để mọi feed trong một lần quét dùng cùng mốc.
    - `counts.rssItems` là số tin còn lại sau khi bỏ tin cũ, cộng dồn qua các feed (một bài có ở hai feed được đếm hai lần, như `items` của từng chart YouTube).
    - Test BR-202 ở worker dùng hai feed trả cùng một `sourceId`. Việc bỏ `utm_*` khỏi link bài nằm ở `mapRssItems` và đã có test ở T3.3.
    - `scanHarness` nhận thêm tham số RSS client (mặc định là client giả, coi mọi request là ngoài dự kiến). `dry-run.test.ts` thêm RSS client giả cho feed của ngách tech, và `itemsBySource` có thêm khóa `rss:<url>`.
    - Test nằm trong file mới `collect-rss.test.ts` vì `scan-trending.test.ts` đã dài 310 dòng.
  - Commit: `feat(worker): collect rss feeds in scan-trending (spec 002, BR-105, BR-202)`
- [x] **T5.4** `jobs/collect-rss.ts`, phần Google News: `googleNewsTargets`, `collectGoogleNews` (R4, §3.6).
  - Test:
    - cờ tắt: không có lời gọi tới `news.google.com`, có dòng log `skipped` lý do `disabled`, `rss:google-news` không đổi;
    - cờ bật: từ khóa trùng giữa hai ngách chỉ gọi một lần, tin gắn `search` kèm `matched_term` cho cả hai ngách;
    - `BR-203`: từ khóa loại trừ chặn ứng viên `search`;
    - một từ khóa lỗi thì `rss:google-news` tính lỗi một lần cho cả lượt.
  - Ghi chú:
    - Từ khóa gộp theo `normalizeText`. Lời gọi dùng cách viết của ngách khai báo đầu tiên, còn `matched_term` của từng ngách giữ đúng cách viết trong cấu hình của ngách đó (R4).
    - Tin Google News cũng bị bỏ khi quá `maxItemAgeHours` và được cộng chung vào `rssItems`, `rssInvalid`, `rssStale` với feed chuyên mục. Vì vậy `collectRss` và `collectGoogleNews` giờ ghi vào cùng một bộ đếm (`emptyRssCounts`).
    - Cờ bật nhưng không ngách nào có từ khóa thì không có lời gọi, không có dòng log và `rss:google-news` không đổi (spec không nói tới trường hợp này).
    - Khóa `rss:google-news` luôn được nạp cùng các khóa khác khi tạo `SourceHealthTracker`, kể cả khi cờ tắt. Việc này chỉ thêm một khóa vào lời đọc, không ghi gì.
    - Test nằm trong file mới `collect-google-news.test.ts`.
  - Commit: `feat(worker): add google news search behind a flag (spec 002)`
- [x] **T5.5** Dry-run (R8, §3.7): ~~`activeNichesFromConfig` thêm `rssFeeds`~~ (đã làm ở T4.1); tóm tắt thêm `rss` (`items`, `invalid`, `stale`) và `latestRssItems` (5 tin mới nhất); `topVideos` chỉ lấy video YouTube.
  - Test: tóm tắt có đủ phần RSS, đúng thứ tự mới nhất, ngách ứng viên đúng; dry-run không có Google News (P4).
  - Ghi chú:
    - `rss` lấy từ `counts` của lượt quét (`rssItems`, `rssInvalid`, `rssStale`), nên gồm cả feed chuyên mục lẫn Google News. Với `scan-niche`, ba số này là 0.
    - Số tin trong `latestRssItems` là hằng `DRY_RUN_LATEST_RSS_ITEMS = 5`, đặt cạnh `DRY_RUN_TOP_VIDEOS`, vì đây là giới hạn hiển thị của bản tóm tắt chứ không phải cấu hình nghiệp vụ.
    - Mỗi mục `latestRssItems` có `title`, `authorName` và `niches` đúng như §3.7, không thêm `publishedAt`.
    - Tách `candidateNiches` khỏi `summarizeDryRun` để hàm không vượt 50 dòng.
  - Commit: `feat(worker): add rss to the dry-run summary (spec 002)`

## R11 — Tài liệu

- [x] **T6.1** Cập nhật tài liệu (§3.8):
  - `data-model.md`: `reason` `search` và `rss_feed`, `source_key` của RSS, `item_metrics` chỉ khi có số liệu;
  - `overview.md`: bước thu thập RSS;
  - README: `app_settings.rss`, cách bật Google News kèm điều khoản (Q-GN), tóm tắt dry-run mới.
  - Kiểm tra: `pnpm lint` (Prettier cho Markdown).
  - Ghi chú:
    - `data-model.md` ghi thêm:
      - cách đặt `source_id` cho RSS (URL đã chuẩn hóa);
      - `metrics_available` của RSS luôn `false`;
      - `scans.stats` có `rssItems`, `rssInvalid`, `rssStale`;
      - không có dòng `quota_usage` cho RSS;
      - đủ các dạng `source_key`.
    - README hướng dẫn bật Google News bằng câu SQL `insert … on conflict` trên `app_settings`, vì dashboard cài đặt thuộc spec 007. `pnpm db:seed` không ghi đè khóa `rss` (seed chỉ quản lý các khóa lấy từ YAML).
    - Glossary không đổi, đúng §3.8.
  - Commit: `docs: document rss source (spec 002)`

## Nghiệm thu với dịch vụ thật (spec mục 6)

- [x] **T7.1** **[cần key]** `pnpm --filter worker job:scan-trending --dry-run`.
  - Kiểm tra:
    - cả 6 feed trong `niches.yaml` trả tin;
    - ngách ứng viên hợp lý;
    - có dòng `fetch_google_news` `skipped` `disabled`.
  - Ghi lại: số tin mỗi feed, số tin quá cũ, số tin không hợp lệ, thời gian phần RSS.
  - Kết quả (2026-12-16, dry-run thật, exit 0, cả lượt 6,6 giây, `status = succeeded`, `failedCalls = 0`):

    | Feed | Ngách | Tin nhận | Giữ lại | Quá cũ (> 72h) | Không hợp lệ | Thời gian |
    |---|---|---|---|---|---|---|
    | `tin-noi-bat.rss` | trending | 26 | 26 | 0 | 0 | 0,49 s |
    | `tin-xem-nhieu.rss` | trending | 60 | **0** | **60** | 0 | 0,83 s |
    | `oto-xe-may.rss` | auto | 60 | 39 | 21 | 0 | 0,96 s |
    | `bat-dong-san.rss` | real-estate | 60 | 26 | 34 | 0 | 1,03 s |
    | `khoa-hoc-cong-nghe.rss` | tech | 60 | 30 | 30 | 0 | 0,99 s |
    | `giai-tri.rss` | entertainment | 60 | 36 | 24 | 0 | 1,05 s |
    | **Tổng** | | 326 | 157 | 169 (52%) | 0 | 5,35 s |

    - Phần RSS mất khoảng 5,35 giây. Cả 6 feed cùng host `vnexpress.net`, nên mỗi lời gọi chờ đủ `minRequestIntervalMs = 1000` (BR-505).
    - Có dòng `fetch_google_news` `skipped` `disabled`.
    - Ngách ứng viên hợp lý. 5 tin mới nhất đều nằm đúng ngách của feed: giải trí, xe điện (auto), bất động sản, khoa học (tech), giải trí. Có 6 ứng viên theo từ khóa và 1 ứng viên bị chặn bởi từ khóa loại trừ.
    - **Chưa đạt "cả 6 feed trả tin":** `tin-xem-nhieu.rss` trả HTTP 200 với 60 tin, nhưng ngày đăng nằm trong khoảng 30/10/2021–03/11/2021 và một tin 26/12/2022. Chỉ `pubDate` của channel là ngày hiện tại. Feed này không còn được VnExpress cập nhật nên không bao giờ cho tin mới. Đây là vấn đề của `niches.yaml`, không phải của code.
    - **Quyết định của người dùng (2026-12-16):** bỏ `tin-xem-nhieu.rss` khỏi ngách `trending`. Từ đây `niches.yaml` có 5 feed. Spec §6 vẫn ghi "cả 6 feed" vì agent không sửa spec đã duyệt; nghiệm thu tính theo 5 feed còn lại.
    - Không tính `tin-xem-nhieu`, tỷ lệ tin quá cũ là 109/266 (41%).
    - YouTube tốn 6 đơn vị (1 chart chung 2 trang, 4 category).
- [x] **T7.2** **[cần key]** Chạy thật `job:scan-trending` hai lần. Kiểm tra bằng `db query --remote --read-only`:
  - `items` có `source_type = rss`, ứng viên `rss_feed`;
  - không có `item_metrics` cho tin RSS;
  - không có `quota_usage` với `source_type = rss`;
  - scan `succeeded`;
  - lần hai không tạo trùng `items` (BR-202);
  - mỗi lượt dưới 2 phút.
  - Kết quả (2026-12-16, sau khi bỏ `tin-xem-nhieu.rss` và chạy `pnpm db:seed`: 1 thay đổi, lần chạy lại 0 thay đổi, DB còn 5 feed):

    | Kiểm tra | Lần 1 | Lần 2 |
    |---|---|---|
    | `scans.status` | `succeeded` | `succeeded` |
    | Thời gian cả lượt | 11,8 s | 11,1 s |
    | Tin RSS giữ lại / quá cũ / không hợp lệ | 156 / 110 / 0 | 156 / 110 / 0 |
    | `newItems` / `newCandidates` | 220 / 227 | **0 / 0** |
    | Snapshot `item_metrics` của lượt | 298 (chỉ video YouTube) | 298 |

    - `items` có 150 tin `source_type = rss`, cả 150 có `first_seen_scan_id` là lần 1, không tin nào của lần 2 (BR-202). 156 cặp tin–feed gộp thành 150 tin vì 6 bài vừa nằm trong `tin-noi-bat` vừa nằm trong feed chuyên mục.
    - Có 155 ứng viên `rss_feed`: 156 cặp tin–feed, trừ 1 cặp bị chặn bởi từ khóa loại trừ.
    - Không có `item_metrics` nào của tin RSS. Tin RSS có `metrics_available = true`: 0. `quota_usage` với `source_type = rss`: 0.
    - `source_health` có 5 dòng `rss:<url>`, cùng `consecutive_failures = 0`.
    - **Cách kiểm tra:** `.env.local` không có ba biến quản trị cho Supabase CLI, nên không chạy được `db query --remote`. Thay vào đó dùng một script tạm trong scratchpad (không commit), gọi REST API của Supabase bằng `SUPABASE_URL` và `SUPABASE_SECRET_KEY` qua `node --env-file`. Script chỉ dùng `GET`/`HEAD` và chỉ in số đếm, không in giá trị bí mật.
- [x] **T7.3** **[cần key]** Thêm tạm một feed trả 404 vào `niche_rss_feeds` bằng `supabase db query --remote`, rồi chạy `job:scan-trending`. Kiểm tra:
  - các feed khác và phần YouTube vẫn chạy;
  - scan `partial`;
  - `source_health` của feed đó có `consecutive_failures = 1`.
  - Sau đó gỡ feed tạm và dòng `source_health` của nó, rồi chạy lại `pnpm db:seed` để xác nhận cấu hình về đúng YAML (0 thay đổi).
  - Kết quả (2026-12-16):
    - **Cách làm (người dùng chọn):** ghi và xóa qua REST API của Supabase bằng `SUPABASE_SECRET_KEY`, vì `.env.local` không có biến quản trị cho Supabase CLI. Script tạm nằm trong scratchpad, không commit, và chỉ in id cùng số đếm.
    - **Feed tạm:** `https://example.com/rss/khong-ton-tai.rss`, thêm vào ngách `trending`. Một URL không tồn tại của VnExpress không dùng được, vì VnExpress chuyển hướng về trang chủ (HTTP 200, HTML) hoặc trả 406, không trả 404. `example.com` là tên miền dành cho thử nghiệm (RFC 2606) và trả 404 thật.
    - **Lượt quét:** `status = partial`, `failedCalls = 1`, `error_summary = "RssHttpError: RSS request failed with HTTP 404 (http_404)"`, cả lượt 8,5 giây.
      - Dòng `fetch_rss` của feed tạm là `failed`, mất 51 ms. Lỗi 404 không được thử lại, đúng R3.
      - 5 feed còn lại và phần YouTube vẫn `succeeded` (156 tin RSS, 298 snapshot YouTube).
    - **`source_health`:** dòng `rss:https://example.com/rss/khong-ton-tai.rss` có `consecutive_failures = 1`, có `last_failure_at` và `last_error`. 5 feed khác vẫn ở `consecutive_failures = 0`.
    - **Dọn dẹp:**
      - Xóa 1 dòng `niche_rss_feeds` và 1 dòng `source_health`. DB còn đúng 5 feed.
      - `pnpm db:seed` báo 0 thay đổi.
      - Dòng `scans` của lượt thử (`partial`) được giữ lại vì là lịch sử thật của lượt quét.
- [x] **T7.4** Bảng nghiệm thu theo spec mục 6 và ghi chú bàn giao: số tin mỗi feed mỗi lượt, tỷ lệ tin quá cũ, thời gian phần RSS. Chạy lại `pnpm lint`, `pnpm typecheck`, `pnpm test`.
  - Commit: `docs: record spec 002 acceptance (spec 002)`
  - Xem mục **Nghiệm thu spec 002** ngay dưới đây và ghi chú bàn giao 2026-12-16.

## Nghiệm thu spec 002 (spec mục 6) — 2026-12-16

Project Supabase `Hot-topic` (production), feed VnExpress thật, YouTube Data API key thật, `config/seed/niches.yaml` sau khi bỏ `tin-xem-nhieu.rss` (5 feed). Agent không tự sửa spec đã duyệt nên các ô ở spec mục 6 để người dùng đánh dấu.

| Tiêu chí (spec mục 6) | Kết quả | Bằng chứng |
| --- | --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm test` pass; mọi test ở mục 4 tồn tại và pass | Đạt | 47 file, 364 test (2026-12-16). Đủ 19 dòng của bảng mục 4: `core` (`url`, `freshness`), `config` (`rss-settings`), `sources` (`map-item`, `text`, `parse`, `http`, `client`, `google-news`), `worker` (`collect-rss`, `collect-google-news`, `scan-run`, `dry-run`) |
| `--dry-run` với feed thật in tin RSS của cả 6 feed, ngách ứng viên hợp lý | Đạt với 5 feed | T7.1: 5 feed có tin, ngách hợp lý. Feed thứ 6 `tin-xem-nhieu.rss` chỉ còn tin 2021–2022 nên người dùng quyết định bỏ khỏi `niches.yaml` |
| `scan-trending` thật: `items` RSS, ứng viên `rss_feed`, không có `item_metrics` hay `quota_usage` RSS, scan `succeeded` | Đạt | T7.2: 150 tin, 155 ứng viên `rss_feed`, 0 snapshot, 0 dòng quota |
| Chạy lần hai không tạo trùng `items` (BR-202) | Đạt | T7.2: lần 2 `newItems = 0`, `newCandidates = 0` |
| Feed 404 tạm: các nguồn khác vẫn chạy, scan `partial`, `consecutive_failures` tăng, gỡ feed sau đó | Đạt | T7.3, feed `example.com` trả 404. Đã gỡ, `db:seed` 0 thay đổi |
| Cờ Google News tắt: dòng `skipped` `disabled`, không gọi `news.google.com` | Đạt | T7.1, T7.2, T7.3 đều có dòng này. Không có lời gọi Google News nào trong log. Test `collect-google-news.test.ts` kiểm tra không có request |
| Một lượt `scan-trending` dưới 2 phút | Đạt | 11,1–11,8 giây (13–14 giây tính cả khởi động `tsx`) |
| Ghi chú bàn giao có số tin mỗi feed, tỷ lệ tin quá cũ, thời gian phần RSS | Đạt | Bảng dưới đây |

**Số liệu thực tế** (T7.2, hai lượt cách nhau khoảng 1 phút cho số giống nhau; thời gian là của lượt 1):

| Feed | Ngách | Tin nhận | Giữ lại | Quá cũ (> 72h) | Không hợp lệ | Thời gian |
| --- | --- | --- | --- | --- | --- | --- |
| `oto-xe-may.rss` | auto | 60 | 38 | 22 | 0 | 0,55 s |
| `giai-tri.rss` | entertainment | 60 | 36 | 24 | 0 | 0,73 s |
| `bat-dong-san.rss` | real-estate | 60 | 26 | 34 | 0 | 1,01 s |
| `khoa-hoc-cong-nghe.rss` | tech | 60 | 30 | 30 | 0 | 0,95 s |
| `tin-noi-bat.rss` | trending | 26 | 26 | 0 | 0 | 0,91 s |
| **Tổng** | | 266 | 156 | **110 (41%)** | 0 | **4,2 s** |

- **Tin trùng giữa các feed:** 156 tin giữ lại gộp thành 150 `items`, vì 6 bài vừa nằm trong `tin-noi-bat` vừa nằm trong một feed chuyên mục.
- **Thời gian phần RSS:** khoảng 4,2 giây. Cả 5 feed cùng host `vnexpress.net`, nên gần như toàn bộ thời gian là khoảng chờ 1 giây giữa hai lời gọi (BR-505).
- **YouTube** trong cùng lượt: 6 đơn vị quota, 298 video, như spec 001.
- **Feed bị bỏ (T7.1):** `tin-xem-nhieu.rss` trả 60 tin, cả 60 đều quá 72 giờ. Tính cả feed này thì tỷ lệ tin quá cũ là 52%.

## Ghi chú bàn giao — 2026-12-16 — Claude Code

- **Đã xong:** toàn bộ task của spec 002 (T0.1–T7.4). Bảng nghiệm thu ở mục "Nghiệm thu spec 002".
- **Đang dở:** không có.
- **Trạng thái dữ liệu thật sau nghiệm thu:**
  - `niche_rss_feeds` có 5 feed, khớp `niches.yaml` (`db:seed` 0 thay đổi).
  - `items` có 150 tin `source_type = rss`.
  - 3 `scans` của spec 002: 2 `succeeded` (T7.2), 1 `partial` (T7.3, feed 404 tạm).
  - `source_health` có 5 dòng `rss:<url>`, đều `consecutive_failures = 0`. Dòng của feed tạm đã xóa.
  - `app_settings` không có khóa `rss`, nên Google News đang tắt.
- **Vấn đề phát hiện ngoài phạm vi:**
  - `.env.local` hiện không có ba biến quản trị cho Supabase CLI (`SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`). `pnpm db:migrate` và `pnpm db:types` sẽ dừng ở bước báo thiếu biến. T7.2 và T7.3 dùng REST API bằng secret key của app thay cho `db query --remote`, theo lựa chọn của người dùng.
  - Vòng thử lại của `packages/sources/src/rss/http.ts` gần giống `youtube/http.ts` (P2). Có thể gom lại khi có nguồn thứ ba.
  - Link Google News là `news.google.com/rss/articles/...`, không giải mã được nếu không cào (BR-101). Cùng một bài từ Google News và từ feed báo vì vậy là hai `items` khác nhau. Việc gộp theo nội dung để cho spec 004.
  - Feed `khoa-hoc-cong-nghe` của ngách `tech` có cả tin khoa học thuần (ví dụ tin về rùa quý hiếm ở T7.1). Phần lọc này để cho AI (spec 004, 005).
  - `YoutubeSettingsError` vẫn báo lỗi riêng. Chỉ `RssSettingsError` được bọc thành `ScanConfigError` (T5.2).
  - `apps/worker/src/jobs/scan-trending.test.ts` đã dài 310 dòng từ trước spec 002.
  - Việc còn lại từ spec 001: độ hợp của ngách `beauty`; lệch lịch BR-104/BR-103; `SEARCH_LIST_COST_UNITS` trùng hằng trong `core`; `.gitleaksignore` chưa vào `main`; thu hồi bot token Telegram.
- **Câu hỏi và việc cho người dùng:**
  - Đánh dấu các ô ở spec 002 mục 6 nếu đồng ý với bảng nghiệm thu. Lưu ý dòng "cả 6 feed" giờ là 5 feed theo quyết định bỏ `tin-xem-nhieu.rss`. Nếu muốn spec ghi đúng con số, người dùng sửa spec.
  - Mở PR `feat/002-rss-source` → `main` (máy chưa có `gh`).
  - Nếu muốn bật Google News: đọc điều khoản trong README, rồi ghi `app_settings.rss` theo hướng dẫn ở đó.
  - Thêm lại ba biến quản trị vào `.env.local` khi cần chạy migration hoặc sinh lại kiểu từ máy local.

## Ghi chú bàn giao — 2026-12-16 (phiên xử lý tồn đọng) — Claude Code

Làm trên nhánh `chore/backlog`, tạo từ `feat/002-rss-source`. Mỗi việc một commit, theo lựa chọn của người dùng.

- **Đã xong:**
  - `.gitleaksignore` (cherry-pick `abec1d4` từ `feat/000-scaffold`): lần đầu file này đi vào nhánh sẽ merge về `main`.
  - `SEARCH_LIST_COST_UNITS` của `packages/config` lấy từ `YOUTUBE_OPERATION_COSTS['search.list']` của `core`. `config` thêm `@htr/core` (workspace).
  - `app_settings.youtube` sai giờ cũng thành `ScanConfigError`, như `rss` và `excludeKeywords`. Có test trong `scan-niche.test.ts`.
  - BR-104: `scan-niche` đổi từ mỗi 4 giờ sang mỗi 12 giờ (quyết định của người dùng).
    - Đã sửa `business-rules.md` (kèm dòng trong "Lịch sử thay đổi"), một ghi chú trong ADR-002, sơ đồ trong `overview.md` và cron đang tắt trong `jobs.yml`: `37 */12 * * *`, tức 07:37 và 19:37 giờ Việt Nam.
    - Mỗi ngày quota (theo giờ Los Angeles) có đúng 2 lượt.
- **Quyết định không đổi gì:** ngách `beauty` giữ category 26. Việc loại video lệch ngách để cho AI chấm độ liên quan (spec 005).
- **Đang dở:** không có.
- **Vấn đề phát hiện ngoài phạm vi:**
  - `docs/product/vision.md` ghi mục tiêu "Độ trễ phát hiện ≤ 1 chu kỳ quét (2–4 giờ)". Với BR-104 mới, tin chỉ tìm được qua `scan-niche` có thể trễ tới 12 giờ; tin thịnh hành và RSS vẫn 2 giờ. Agent không tự sửa `vision.md`.
  - Cảnh báo peer dependency có sẵn: `eslint` 10 nằm ngoài khoảng peer của `eslint-plugin-import`, `eslint-plugin-jsx-a11y` và `eslint-plugin-react`. Lint vẫn chạy đúng.
- **Câu hỏi và việc cho người dùng:**
  - Code của spec 002 chưa vào `main`: PR #8 chỉ merge spec, plan và tasks. Mở PR `feat/002-rss-source` → `main`, rồi PR `chore/backlog` → `main`.
  - Nhánh `origin/copilot/fix-push-migrations-job` chỉ có một commit rỗng "Initial plan". Agent không đụng vào; người dùng xóa nếu không dùng.
  - Vẫn còn: thu hồi bot token Telegram; thêm lại ba biến quản trị Supabase CLI vào `.env.local`.

