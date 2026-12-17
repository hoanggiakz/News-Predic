# Kiến trúc tổng quan

> Tài liệu mô tả **các thành phần, luồng dữ liệu và nơi chạy**. Quyết định nền tảng: ADR-001 (nguồn chính thức), ADR-002 (worker TypeScript + GitHub Actions).
> Chi tiết bảng dữ liệu: [data-model.md](./data-model.md).

## 1. Sơ đồ thành phần

```
                    ┌──────────────────────── GitHub Actions (cron) ───────────────────────┐
                    │ scan-trending (2h) · scan-niche (12h) · send-digest (8h/20h) · cleanup │
                    └───────────────────────────────┬──────────────────────────────────────┘
                                                    │ chạy lệnh CLI
                                                    ▼
┌───────────────┐   API/RSS    ┌──────────────────────────────────────────────┐
│ YouTube API   │◄────────────►│ apps/worker                                   │
│ Threads API   │              │  ├─ packages/sources  (lấy dữ liệu → Item[])  │
│ RSS feeds     │              │  ├─ packages/core     (lọc, điểm, gom chủ đề) │
└───────────────┘              │  ├─ packages/ai       (phân loại, tóm tắt)     │──► LLM API
                               │  ├─ packages/bot      (định dạng, gửi tin)     │──► Telegram
                               │  └─ packages/db       (đọc/ghi)                │
                               └───────────────────────┬──────────────────────┘
                                                       │
                                                       ▼
                                          ┌─────────────────────────┐
                                          │ Supabase (Postgres)      │
                                          └────────────▲────────────┘
                                                       │
┌──────────────┐   phản hồi 👍/👎   ┌──────────────────┴───────────────────┐
│ Telegram     │──── webhook ──────►│ apps/web (Next.js trên Vercel)        │◄── Quản trị viên
└──────────────┘                    │  ├─ Dashboard (cấu hình, lịch sử)     │    (trình duyệt)
                                    │  └─ POST /api/telegram/webhook        │
                                    └───────────────────────────────────────┘
```

## 2. Trách nhiệm từng package

| Package | Làm gì | Không được làm |
|---|---|---|
| `core` | Logic nghiệp vụ thuần: chuẩn hóa, so khớp từ khóa, điểm hot, gom chủ đề, khung giờ, kiểm tra quota lúc chạy (`getQuotaDate`, `canSpend`, `canSearchKeyword`; BR-102, BR-103) | Gọi mạng, truy cập DB, đọc biến môi trường, gọi `new Date()` bên trong |
| `sources` | Gọi YouTube, Threads, RSS; validate phản hồi; trả về `Item[]` | Chấm điểm, ghi DB |
| `ai` | Load prompt, gọi LLM, validate đầu ra (BR-301, BR-302) | Quyết định gửi hay không |
| `bot` | Định dạng tin nhắn, gửi Telegram, xử lý callback | Tính điểm, truy vấn nguồn |
| `db` | Schema, migration, hàm truy vấn có kiểu | Chứa business rule |
| `config` | Validate env và cấu hình ngách, gồm ước tính ngân sách quota của từ khóa `high` khi nạp cấu hình (BR-103) | Logic nghiệp vụ |
| `format` | Định dạng số, ngày giờ để hiển thị (web, bot) | Import package nội bộ, quyết định nghiệp vụ (ví dụ có gửi tin hay không) |
| `apps/worker` | Điều phối job: gọi các package theo thứ tự, ghi log | Chứa business rule (phải nằm trong `core`) |
| `apps/web` | Giao diện, route handler | Chứa business rule |

**Nguyên tắc:** Business rule chỉ nằm trong `packages/core`. Các phần khác chỉ là "ống dẫn" dữ liệu vào và ra khỏi core.

## 3. Luồng dữ liệu theo job

### scan-trending / scan-niche
```
1. Tạo bản ghi scan (status = running)
2. sources: lấy dữ liệu → validate → Item[]            (BR-101, BR-106)
   scan-trending: YouTube, rồi feed RSS, rồi Google News (spec 002)
3. core: so khớp từ khóa, gắn ngách ứng viên            (BR-203)
4. db: upsert items, ghi snapshot số liệu, ghi quota    (BR-102, BR-202)
5. core: lọc tin cũ, tính điểm hot của tin, db: ghi item_scores (BR-201, BR-204, BR-205) ← spec 003
6. core: gom chủ đề                                      (BR-207)           ← spec 004
7. ai: làm giàu chủ đề có điểm sơ bộ ≥ ngưỡng digest     (BR-301..306)      ← spec 005
8. bot: gửi instant theo khung giờ và giới hạn           (BR-401..406)      ← spec 006
9. Cập nhật scan (status = succeeded / partial / failed)
```
Lỗi ở một nguồn không dừng các bước còn lại (BR-105). Scan có nguồn lỗi kết thúc với `status = partial`.

Phần RSS của `scan-trending` (spec 002):
- Mỗi feed chuyên mục của các ngách đang bật được gọi một lần (gộp theo URL đã chuẩn hóa). Tin gắn `rss_feed` cho mọi ngách khai báo feed đó.
- Google News chỉ chạy khi bật cờ `app_settings.rss.googleNewsEnabled` (mặc định tắt). Khi bật, mỗi từ khóa `include` được tìm một lần, tin gắn `search`.
- Tin cũ hơn `maxItemAgeHours` bị bỏ ngay khi thu thập.
- Tin RSS không có snapshot số liệu và không ghi quota.
- YouTube hết quota hay lỗi key không chặn phần RSS, và ngược lại.

Bước 5, phần tin (spec 003):
- Chạy ở cuối cả hai job, sau khi ghi tin. Đọc mọi tin có số liệu đăng trong `percentileWindowDays` ngày (mặc định 7) làm tập so sánh, gồm cả tin của các lượt trước.
- Chấm mỗi tin đăng trong `maxItemAgeHours` giờ (mặc định 72) cho từng ngách ứng viên của nó. Tốc độ lan truyền so với nhóm (ngách, loại nguồn); nhóm dưới `minPercentileSample` tin (mặc định 30) thì dùng thang tuyệt đối.
- Mốc thời gian là lúc bắt đầu lượt quét. Ngưỡng là của ngách, phía nào ngách không đặt thì lấy `app_settings.thresholds`.
- Tin RSS và tin không có số liệu chưa được chấm (BR-206); điểm chủ đề nhiều nguồn là việc của spec 004.
- Ghi lỗi thì scan `failed`, tin đã ghi ở bước 4 vẫn còn. `scans.stats` có thêm `scores`, `instant`, `digest`.

### send-digest
Lấy các chủ đề mức `digest` (và `instant` bị dồn lại) chưa gửi cho từng creator → sắp xếp → gửi tối đa 10 chủ đề (BR-403).

### cleanup
Xóa dữ liệu hết hạn (BR-502).

### Webhook Telegram
Xác thực header secret → validate payload → ghi `feedback` → trả lời callback. Không xử lý nặng trong webhook.

## 4. Nơi chạy và bí mật

| Thành phần | Nơi chạy | Bí mật lưu ở |
|---|---|---|
| Job theo lịch | GitHub Actions | GitHub Actions Secrets |
| Dashboard + webhook | Vercel | Vercel Environment Variables |
| Database | Supabase cloud | — |
| Phát triển local | Máy dev | `.env.local` (không commit) |

## 5. Bảo mật dữ liệu

- Bật Row Level Security (RLS) cho **mọi bảng**.
- Worker dùng **secret key** (`sb_secret_…`, biến `SUPABASE_SECRET_KEY`). Khóa này chạy với role `service_role`, bỏ qua RLS, nên chỉ dùng phía server, không bao giờ ra trình duyệt.
- Dashboard phía trình duyệt dùng **publishable key** (`sb_publishable_…`), quyền bị giới hạn bởi RLS.
- Không dùng khóa kiểu cũ `anon` / `service_role` (JWT) mà Supabase đang ngừng hỗ trợ.
- Dashboard: chỉ tài khoản quản trị đã đăng nhập (Supabase Auth) mới đọc/ghi được, qua policy RLS.
- Webhook Telegram kiểm tra `X-Telegram-Bot-Api-Secret-Token` khớp `TELEGRAM_WEBHOOK_SECRET`.

## 6. Khả năng quan sát

- Mọi job ghi log JSON một dòng: `job`, `scanId`, `step`, `status`, `durationMs`, `counts`, `error`.
- Bảng `scans`, `quota_usage`, `source_health` là nguồn dữ liệu cho màn hình "Tình trạng hệ thống".
- Cảnh báo quản trị viên qua Telegram (spec 006): nguồn lỗi 3 lần liên tiếp, quota ≥ 90%, tỷ lệ lỗi AI > 20%.

## 7. Thời gian

- DB lưu `timestamptz`, ứng dụng dùng UTC (BR-504).
- Hai múi giờ nghiệp vụ:
  - `Asia/Ho_Chi_Minh`: khung giờ gửi, hiển thị.
  - `America/Los_Angeles`: ngày tính quota YouTube (BR-102).
- Mọi hàm phụ thuộc thời gian trong `core` nhận `now` làm tham số.
