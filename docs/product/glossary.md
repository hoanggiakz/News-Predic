# Glossary — Từ điển thuật ngữ

> **Nguồn chuẩn duy nhất** cho tên gọi trong dự án. Code, database, tài liệu, giao diện và prompt AI đều dùng đúng các tên dưới đây.
> AI Agent **không được tự đặt tên mới** cho khái niệm đã có. Cần khái niệm mới thì bổ sung vào file này trước, trong cùng commit.

## 1. Khái niệm nghiệp vụ

| Thuật ngữ (VI) | Tên trong code | Định nghĩa |
|---|---|---|
| Ngách | `niche` | Một lĩnh vực nội dung (xe, làm đẹp, bất động sản…). Được định nghĩa bằng cấu hình: từ khóa, từ khóa loại trừ, category YouTube, nguồn RSS. |
| Hot tổng hợp | `trending` | "Ngách" đặc biệt chứa các chủ đề hot nói chung, không phân biệt lĩnh vực. Mã ngách cố định: `trending`. |
| Creator | `creator` | Người nhận thông báo. Có một hoặc nhiều đăng ký ngách. |
| Đăng ký | `subscription` | Liên kết giữa một creator và một ngách, kèm cài đặt riêng (ngưỡng, kiểu nhận tin). |
| Nguồn | `source` | Một kênh dữ liệu cụ thể: YouTube, Threads, một RSS feed. |
| Loại nguồn | `sourceType` | Một trong: `youtube`, `threads`, `rss`. |
| Tin | `item` | Một bài, video hoặc bài báo lấy về từ một nguồn, đã chuẩn hóa. |
| Tin thô | `rawItem` | Dữ liệu gốc trả về từ nguồn, trước khi chuẩn hóa. |
| Chủ đề | `topic` | Nhóm các tin cùng nói về một sự kiện, có thể đến từ nhiều nguồn. **Đơn vị được gửi cho creator là chủ đề, không phải tin.** |
| Điểm hot | `hotScore` | Số nguyên 0–100 đo mức độ chiếm sóng. Công thức ở BR-204. |
| Điểm hot của tin | `itemScore` (bảng `item_scores`) | Điểm hot của một tin cho một ngách ứng viên, tính sau mỗi lượt quét, trước khi gom chủ đề (spec 003). Tốc độ lan truyền của tin được so với các tin cùng ngách và cùng loại nguồn trong `percentileWindowDays` ngày. Mỗi cặp (tin, ngách) chỉ giữ điểm mới nhất. Khác điểm hot của chủ đề (spec 004). |
| Mức hot | `hotLevel` | Phân loại từ điểm hot: `instant`, `digest`, `ignore` (BR-205). |
| Tốc độ lan truyền | `velocity` | Lượt xem (hoặc tương tác) trên mỗi giờ kể từ lúc đăng. |
| Độ phủ nguồn | `sourceCoverage` | Số loại nguồn khác nhau cùng nhắc tới một chủ đề. |
| Độ liên quan | `relevanceScore` | Số thực 0–1 do AI chấm: tin thuộc một ngách đến mức nào. |
| Góc nội dung | `contentAngle` | Một gợi ý cách khai thác chủ đề cho creator (BR-304). |
| Làm giàu bằng AI | `enrichment` | Kết quả AI cho một chủ đề: ngách, tóm tắt, góc nội dung. |
| Lượt quét | `scan` | Một lần chạy thu thập dữ liệu. |
| Chế độ quét | `scanMode` | `trending` (quét xu hướng chung) hoặc `niche` (quét theo từ khóa ngách). |
| Ngách ứng viên | `nicheCandidate` | Ngách được gắn tạm cho một tin trước khi AI xác nhận, kèm lý do: `trending_chart`, `category`, `keyword`, `search`, `rss_feed`. |
| Sức khỏe nguồn | `sourceHealth` | Trạng thái gọi gần đây của một nguồn: số lần lỗi liên tiếp, lần thành công cuối (BR-105). |
| Job | `job` | Một lệnh CLI của `apps/worker`, chạy theo lịch hoặc chạy tay rồi thoát: `scan-trending`, `scan-niche`, `send-digest`, `cleanup` (ADR-002). |
| Báo ngay | `instant` | Kiểu gửi ngay lập tức cho chủ đề cực hot. |
| Bản tổng hợp | `digest` | Tin nhắn gom nhiều chủ đề, gửi theo giờ cố định. |
| Lượt gửi | `delivery` | Bản ghi một chủ đề đã gửi (hoặc gửi lỗi) tới một creator. |
| Phản hồi | `feedback` | Đánh giá 👍/👎 của creator cho một chủ đề. |
| Quota | `quota` | Hạn mức gọi API của một nguồn trong một khoảng thời gian. |
| Phiên bản prompt | `promptVersion` | Mã phiên bản của prompt AI đã tạo ra một kết quả, ví dụ `enrich-v1.2`. |

## 2. Giá trị liệt kê (enum)

```ts
type SourceType   = 'youtube' | 'threads' | 'rss';
type ScanMode     = 'trending' | 'niche';
type HotLevel     = 'instant' | 'digest' | 'ignore';
type DeliveryType = 'instant' | 'digest';
type DeliveryStatus = 'pending' | 'sent' | 'failed' | 'skipped';
type FeedbackValue  = 'up' | 'down';
```

## 3. Mã ngách cho MVP

| Mã (`niche.slug`) | Tên hiển thị |
|---|---|
| `trending` | 🔥 Hot tổng hợp |
| `auto` | Xe |
| `beauty` | Làm đẹp |
| `real-estate` | Bất động sản |
| `tech` | Công nghệ |
| `entertainment` | Giải trí |

Mã ngách viết thường, tiếng Anh, nối bằng dấu gạch ngang và **không bao giờ đổi** sau khi tạo. Tên hiển thị thì đổi được.

## 4. Quy ước đặt tên

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| Biến, hàm (TS) | `camelCase` | `hotScore`, `calculateVelocity()` |
| Type, interface, component | `PascalCase` | `Topic`, `TopicCard` |
| Hằng số | `UPPER_SNAKE_CASE` | `MAX_ITEM_AGE_HOURS` |
| Bảng, cột database | `snake_case`, tên bảng số nhiều | `topics`, `hot_score` |
| File code | `kebab-case` | `hot-score.ts` |
| Biến môi trường | `UPPER_SNAKE_CASE` | `YOUTUBE_API_KEY` |
| Mã quy tắc nghiệp vụ | `BR-xxx` | `BR-204` |
| Mã spec | `NNN-ten-ngan` | `003-hot-score` |

## 5. Từ cần tránh

| Không dùng | Dùng thay |
|---|---|
| category, topic (theo nghĩa lĩnh vực) | `niche` |
| post, article, video (khi nói chung) | `item` |
| story, event, cluster | `topic` |
| trend score, viral score | `hotScore` |
| user (khi chỉ người nhận tin) | `creator` |
| notification, alert (khi chỉ việc gửi tin) | `delivery` |
