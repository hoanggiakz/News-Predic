# Mô hình dữ liệu

> Toàn bộ bảng dự kiến cho MVP. **Mỗi spec chỉ tạo migration cho những bảng nó cần**, ghi ở cột "Spec".
> Quy ước: tên bảng `snake_case` số nhiều; khóa chính `id uuid default gen_random_uuid()`; mọi bảng có `created_at timestamptz default now()`; bảng sửa được có thêm `updated_at`.
> Đổi cấu trúc bảng đã tồn tại: tạo migration mới, không sửa migration cũ.

## Sơ đồ quan hệ

```
niches 1─< niche_keywords
niches 1─< niche_rss_feeds
niches 1─< subscriptions >─1 creators
scans  1─< item_metrics >─1 items
items  1─< item_niche_candidates >─1 niches
items  1─< item_scores >─1 niches
topics 1─< topic_items >─1 items
topics 1─< topic_niches >─1 niches
topics 1─1 enrichments
topics 1─< deliveries >─1 creators
deliveries 1─0..1 feedback
quota_usage, source_health (độc lập)
```

## Cấu hình — spec 001

### `niches`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| slug | text unique not null | kebab-case, bất biến (BR-603) |
| name | text not null | Tên hiển thị |
| enabled | boolean not null default true | |
| youtube_category_ids | text[] not null default '{}' | |
| threshold_instant | smallint null | null = dùng mặc định |
| threshold_digest | smallint null | |
| relevance_min | numeric(3,2) null | |

### `niche_keywords`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| niche_id | uuid FK → niches | on delete cascade |
| term | text not null | |
| kind | text not null | `include` \| `exclude` |
| priority | text not null default 'normal' | `high` \| `normal` (chỉ cho include) |
| | | unique (niche_id, term, kind) |

Từ khóa loại trừ chung (`defaults.excludeKeywords` trong YAML) không lưu ở bảng này mà ở `app_settings` (bên dưới).

### `niche_rss_feeds`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| niche_id | uuid FK → niches | |
| name | text not null | |
| url | text not null | unique (niche_id, url) |
| enabled | boolean default true | |

### `app_settings`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| key | text PK | ví dụ `thresholds.instant`, `excludeKeywords` |
| value | jsonb not null | |
| updated_at | timestamptz | |

## Thu thập — spec 001

### `scans`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| job | text not null | `scan-trending` \| `scan-niche` |
| status | text not null | `running` \| `succeeded` \| `partial` \| `failed` |
| started_at | timestamptz not null | |
| finished_at | timestamptz null | |
| stats | jsonb not null default '{}' | số tin lấy được, mới, lỗi… theo nguồn. Spec 002 thêm `rssItems`, `rssInvalid`, `rssStale` (tin RSS giữ lại, không hợp lệ, quá cũ) |
| error_summary | text null | không chứa bí mật |

### `items`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| source_type | text not null | `youtube` \| `threads` \| `rss` |
| source_id | text not null | unique (source_type, source_id) — BR-202. Với RSS là URL bài đã chuẩn hóa: bỏ `#…`, `utm_*`, `fbclid`, `gclid`, `zarsrc` (spec 002 R1) |
| url | text not null | |
| title | text not null | |
| description | text null | cắt tối đa 500 ký tự |
| author_name | text null | công khai (BR-501) |
| author_id | text null | id kênh/tài khoản công khai |
| published_at | timestamptz not null | |
| youtube_category_id | text null | |
| duration_seconds | integer null | |
| thumbnail_url | text null | |
| metrics_available | boolean not null | BR-206. Tin RSS luôn `false` |
| first_seen_scan_id | uuid FK → scans | |
| last_seen_at | timestamptz not null | |
| raw | jsonb null | dữ liệu gốc, xóa sau 30 ngày (BR-502) |

### `item_metrics`
Snapshot số liệu mỗi lần quét, để tính tốc độ theo thời gian thực sự (không chỉ chia trung bình).
Chỉ ghi cho tin có `metrics_available = true`, nên tin RSS không có snapshot (spec 002 R6).
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| item_id | uuid FK → items | |
| scan_id | uuid FK → scans | unique (item_id, scan_id) |
| captured_at | timestamptz not null | |
| views | bigint null | |
| likes | bigint null | null khi bị ẩn hoặc không có |
| comments | bigint null | |

### `item_niche_candidates`
Ngách ứng viên trước khi AI xác nhận.
| Cột | Kiểu | Ghi chú |
|---|---|---|
| item_id | uuid FK → items | PK (item_id, niche_id) |
| niche_id | uuid FK → niches | |
| reason | text not null | `trending_chart` \| `category` \| `keyword` \| `search` \| `rss_feed`. `trending_chart`: video trong danh sách thịnh hành chung (không lọc category), gắn vào ngách `trending`, `matched_term = null` (spec 001, Q3). `search`: tin tìm theo từ khóa, dùng cho cả YouTube search (spec 001) và Google News (spec 002), `matched_term` là từ khóa đúng như cấu hình của ngách. `rss_feed`: tin từ feed chuyên mục mà ngách khai báo, `matched_term = null` (spec 002) |
| matched_term | text null | |

### `quota_usage`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| source_type | text not null | RSS không có quota nên không có dòng nào (spec 002) |
| quota_date | date not null | ngày theo `America/Los_Angeles` với YouTube (BR-102) |
| operation | text not null | `videos.list`, `search.list`… |
| units | integer not null | |
| keyword | text null | để đếm số lần tìm mỗi từ khóa (BR-103) |
| scan_id | uuid FK → scans null | |

### `source_health`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| source_key | text PK | `youtube:mostPopular`, `youtube:mostPopular:<categoryId>`, `youtube:search`, `rss:<url feed đã chuẩn hóa>` (mỗi feed chuyên mục một dòng), `rss:google-news` (cả Google News là một nguồn) |
| consecutive_failures | integer not null default 0 | BR-105 |
| last_success_at | timestamptz null | |
| last_failure_at | timestamptz null | |
| last_error | text null | |
| alerted_at | timestamptz null | lần cảnh báo gần nhất (spec 006) |

## Chấm điểm và chủ đề — spec 003, 004

### `item_scores`
Điểm hot của tin (spec 003): điểm của một tin cho một ngách ứng viên, tính ở bước `score` cuối mỗi lượt quét, trước khi gom chủ đề.
- Mỗi cặp (tin, ngách) chỉ giữ **điểm mới nhất**: mỗi lần tính là upsert theo khóa chính.
- Chỉ chấm tin có số liệu (`metrics_available = true`, BR-206) đăng trong `app_settings.scoring.maxItemAgeHours` giờ (mặc định 72, BR-201). Tin RSS chưa có điểm (spec 004).
- `computed_at` là thời điểm bắt đầu lượt quét đã tính ra điểm mới nhất, cũng là mốc của điểm thời gian. `created_at` là lúc cặp được chấm lần đầu: upsert không gửi cột này nên giữ nguyên qua các lần chấm sau. Không có `updated_at` (`computed_at` đã cho biết lần tính cuối).

| Cột | Kiểu | Ghi chú |
|---|---|---|
| item_id | uuid FK → items | PK (item_id, niche_id), `on delete cascade`: tin bị xóa (BR-502) thì điểm bị xóa theo |
| niche_id | uuid FK → niches | `on delete cascade` |
| scan_id | uuid FK → scans | lượt quét tính ra điểm này |
| computed_at | timestamptz not null | |
| hot_score | smallint not null | 0–100 (BR-204) |
| hot_level | text not null | `instant` \| `digest` \| `ignore`, theo ngưỡng của ngách lúc tính (BR-205) |
| score_breakdown | jsonb not null | `velocity`, `velocityScore`, `velocityMethod` (`percentile` \| `absolute`), `sampleSize`, `coverageScore`, `sourceCoverage`, `recencyScore`, `weights`, `thresholds`, `formulaVersion` |
| created_at | timestamptz not null default now() | lần chấm đầu tiên của cặp |

### `topics`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| title | text not null | |
| hot_score | smallint not null | 0–100. Điểm hot của **chủ đề** (spec 004), khác điểm của từng tin trong `item_scores` |
| hot_level | text not null | `instant` \| `digest` \| `ignore` |
| score_breakdown | jsonb not null | velocityScore, coverageScore, recencyScore, formulaVersion |
| source_coverage | smallint not null | |
| first_seen_at | timestamptz not null | |
| last_updated_at | timestamptz not null | |

### `topic_items`
PK (topic_id, item_id).

### `topic_niches`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| topic_id, niche_id | PK | |
| relevance_score | numeric(3,2) not null | BR-303 |

## AI — spec 005

### `enrichments`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| topic_id | uuid PK FK → topics | |
| summary | text not null | |
| content_angles | text[] not null | đúng 3 phần tử (BR-304) |
| unverified_claims | boolean not null | |
| prompt_version | text not null | BR-306 |
| model | text not null | |
| created_at | timestamptz | |

## Gửi tin — spec 006

### `creators`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| name | text not null | |
| telegram_chat_id | text unique not null | |
| active | boolean default true | |
| paused_reason | text null | ví dụ `bot_blocked` (BR-406) |

### `subscriptions`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| creator_id, niche_id | PK | |
| instant_enabled | boolean default true | |
| threshold_instant | smallint null | ghi đè riêng cho creator |

### `deliveries`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| creator_id | uuid FK | unique (creator_id, topic_id) — BR-401 |
| topic_id | uuid FK | |
| type | text not null | `instant` \| `digest` |
| status | text not null | `pending` \| `sent` \| `failed` \| `skipped` |
| attempts | smallint default 0 | |
| telegram_message_id | text null | |
| sent_at | timestamptz null | |
| error | text null | |

### `feedback`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| delivery_id | uuid PK FK → deliveries | |
| value | text not null | `up` \| `down` |
| created_at | timestamptz | |

## Chỉ mục quan trọng

- `items (published_at desc)`, `items (last_seen_at)`
- `item_metrics (item_id, captured_at desc)`
- `quota_usage (source_type, quota_date)`, `quota_usage (quota_date, keyword)`
- `item_scores (niche_id, hot_score desc)`, `item_scores (scan_id)`
- `topics (hot_level, last_updated_at desc)`
- `deliveries (creator_id, sent_at desc)`

## RLS

Bật RLS cho tất cả bảng. Policy: chỉ người dùng đã đăng nhập và có trong danh sách quản trị (`app_settings.admins` hoặc bảng riêng ở spec 007) được đọc và ghi. Worker dùng secret key (role `service_role`), bỏ qua RLS.
