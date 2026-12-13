# Màn hình và tin nhắn

> Danh sách màn hình dashboard MVP (spec 007) và mẫu tin nhắn Telegram (spec 006).
> Mỗi màn hình phải hiện thực **đủ 4 trạng thái**: đang tải (Skeleton), rỗng (EmptyState), lỗi (ErrorState), có dữ liệu.
> Chuỗi hiển thị đặt trong file messages tiếng Việt, không viết trong component.

## Điều hướng

Sidebar (desktop) hoặc drawer (mobile), theo thứ tự:
1. Tổng quan `/`
2. Chủ đề `/topics`
3. Ngách `/niches`
4. Creator `/creators`
5. Lịch sử quét `/scans`

Góc trên phải: tên tài khoản, nút Đăng xuất.

---

## S0 — Đăng nhập `/login`
- **Mục đích:** chỉ quản trị viên vào được dashboard.
- **Nội dung:** tên sản phẩm, form email (Supabase magic link).
- **Lỗi:** email không thuộc danh sách quản trị → "Tài khoản không có quyền truy cập."

## S1 — Tổng quan `/`
- **Câu hỏi:** "Hệ thống có chạy bình thường không?"
- **Nội dung:**
  - Hàng `StatCard`: Lượt quét gần nhất (thời gian + `ScanStatusBadge`), Chủ đề mới 24h, Tin đã gửi hôm nay, Tỷ lệ 👍 7 ngày.
  - `QuotaMeter` YouTube hôm nay.
  - Danh sách **nguồn có vấn đề** (`source_health.consecutive_failures > 0`): tên nguồn, số lần lỗi, lỗi gần nhất. Không có thì hiện "Tất cả nguồn hoạt động bình thường".
  - 5 chủ đề điểm cao nhất 24h (`TopicCard` rút gọn), link "Xem tất cả".
- **Rỗng:** chưa có lượt quét nào → hướng dẫn chạy job `scan-trending` thủ công.

## S2 — Danh sách chủ đề `/topics`
- **Câu hỏi:** "Hôm nay đang hot những gì?"
- **Bộ lọc:** ngách (nhiều lựa chọn), mức hot, khoảng thời gian (24h / 3 ngày / 7 ngày), nguồn. Lưu bộ lọc trên URL (query string).
- **Danh sách:** `TopicCard`, sắp xếp theo điểm hot giảm dần (mặc định) hoặc mới nhất. Phân trang 20 mục.
- **Rỗng theo bộ lọc:** "Không có chủ đề phù hợp bộ lọc", nút "Xóa bộ lọc".

## S3 — Chi tiết chủ đề `/topics/[id]`
- **Câu hỏi:** "Vì sao chủ đề này được chấm điểm như vậy?"
- **Nội dung:**
  - `PageHeader`: tiêu đề, `HotBadge`, các `NicheBadge` kèm độ liên quan.
  - Tóm tắt AI và 3 góc nội dung. Nếu `unverifiedClaims` thì hiện cảnh báo "Thông tin chưa được xác minh".
  - `ScoreBreakdown`.
  - `SourceList`.
  - Bảng lượt gửi: creator, kiểu gửi, trạng thái, thời gian, phản hồi.
  - Dòng nhỏ cuối trang: phiên bản prompt, model, thời điểm tạo (BR-306).
- **Chưa làm giàu AI:** hiện "Chủ đề chưa được AI phân tích" thay cho tóm tắt.

## S4 — Danh sách ngách `/niches`
- **Nội dung:** `ResponsiveTable`: tên, slug, trạng thái (Switch bật/tắt), số từ khóa (high/tổng), số RSS, ngưỡng, số creator đăng ký.
- **Hành động:** "Thêm ngách" (primary). Tắt ngách → `AlertDialog`: "Tắt ngách sẽ dừng quét và gửi tin cho N creator đang đăng ký."

## S5 — Sửa ngách `/niches/[slug]` và tạo mới `/niches/new`
- **Form:**
  - Tên hiển thị. Slug: nhập khi tạo, **chỉ đọc khi sửa** (BR-603), kèm giải thích ngắn.
  - YouTube category IDs.
  - `KeywordEditor` cho từ khóa include (với priority) và exclude.
  - Danh sách RSS: tên + URL, thêm/xóa.
  - Ngưỡng instant / digest, độ liên quan tối thiểu (để trống = mặc định, hiện giá trị mặc định làm placeholder).
- **Validate:** dùng chung schema Zod với `packages/config`. Lỗi hiện ngay dưới trường.
- **Hiển thị thêm:** ước tính quota YouTube ngách này dùng mỗi ngày.

## S6 — Creator `/creators` và `/creators/[id]`
- **Danh sách:** tên, Telegram chat ID (ẩn một phần), các ngách đăng ký, trạng thái, tỷ lệ 👍.
- **Form:** tên, chat ID, chọn ngách (nhiều lựa chọn, có `trending`), bật/tắt báo ngay, ngưỡng riêng.
- **Hành động phụ:** "Gửi tin thử" để kiểm tra chat ID.
- **Bị tạm dừng** (`paused_reason = bot_blocked`): badge cảnh báo "Creator đã chặn bot".

## S7 — Lịch sử quét `/scans`
- **Nội dung:** bảng các lượt quét: job, thời gian bắt đầu, thời lượng, `ScanStatusBadge`, số tin lấy được và tin mới theo nguồn, lỗi tóm tắt.
- **Mở rộng một dòng:** chi tiết `stats` theo nguồn.

---

## Tin nhắn Telegram (spec 006)

Định dạng HTML của Telegram (`parse_mode=HTML`). Chuỗi đặt trong file messages của `packages/bot`. Số liệu do code điền (BR-302), định dạng theo tokens.md §7.

### Báo ngay (một chủ đề)
```
🔥 <b>BÁO NGAY</b> · 🏷️ Bất động sản · Điểm 86

<b>Giá chung cư Hà Nội lập đỉnh mới trong quý IV</b>

📈 <i>Vì sao hot:</i> {summary}

📡 <i>Nguồn ({sourceCoverage}):</i>
• <a href="…">YouTube · Tên kênh</a> · 40 N lượt xem/giờ
• <a href="…">VnExpress</a>
• <a href="…">Threads · @username</a>

💡 <i>Góc nội dung:</i>
1. {angle1}
2. {angle2}
3. {angle3}
```
Nút inline: `👍 Hữu ích` · `👎 Không liên quan`.
Nếu `unverifiedClaims`: thêm dòng `⚠️ Một số thông tin chưa được xác minh.` ngay dưới tóm tắt.

### Bản tổng hợp
```
📋 <b>TỔNG HỢP SÁNG 13/12</b> · {n} chủ đề

<b>1. {title}</b>
📈 Điểm {score} · 🏷️ {niches} · 📡 {sourceCoverage} nguồn
{summary}
💡 {angle1}
<a href="…">Xem nguồn</a>

<b>2. …</b>
```
Mỗi chủ đề trong bản tổng hợp chỉ hiện góc nội dung đầu tiên. Nút inline cho từng chủ đề theo số thứ tự (`👍1 👎1`…) hoặc gửi mỗi chủ đề một tin nếu vượt giới hạn độ dài tin nhắn của Telegram.

### Cảnh báo quản trị viên
```
⚠️ <b>CẢNH BÁO HỆ THỐNG</b>
Nguồn: {sourceKey}
Lỗi {n} lần liên tiếp · Gần nhất: {time}
{errorSummary}
```
Không bao giờ chứa bí mật hay dữ liệu cá nhân.
