# Design Tokens

> **Nguồn chuẩn duy nhất** cho màu, chữ, khoảng cách, bo góc. Token được khai báo thành CSS variables và cấu hình Tailwind (theo cơ chế theme của shadcn/ui). Component chỉ dùng tên token, **không dùng giá trị trực tiếp**.
> MVP chỉ có giao diện sáng. Tên token giữ dạng ngữ nghĩa để thêm giao diện tối sau này không phải sửa component.

## 1. Màu

### Màu nền tảng (ánh xạ vào biến theme của shadcn/ui)

| Token | Giá trị | Dùng cho |
|---|---|---|
| `background` | `#FFFFFF` | Nền trang |
| `foreground` | `#0F172A` | Chữ chính |
| `muted` | `#F1F5F9` | Nền vùng phụ, hàng bảng xen kẽ |
| `muted-foreground` | `#475569` | Chữ phụ, mô tả |
| `border` | `#E2E8F0` | Viền, đường phân cách |
| `primary` | `#4338CA` | Nút chính, link, mục đang chọn |
| `primary-foreground` | `#FFFFFF` | Chữ trên nền primary |
| `destructive` | `#B91C1C` | Hành động xóa, tắt |
| `destructive-foreground` | `#FFFFFF` | |
| `ring` | `#4338CA` | Focus ring |

### Màu ngữ nghĩa của dự án

| Token | Chữ / biểu tượng | Nền | Dùng cho |
|---|---|---|---|
| `hot-instant` | `#B91C1C` | `#FEF2F2` | Mức hot `instant` |
| `hot-digest` | `#B45309` | `#FFFBEB` | Mức hot `digest` |
| `hot-ignore` | `#475569` | `#F1F5F9` | Mức hot `ignore` |
| `status-success` | `#15803D` | `#F0FDF4` | Scan thành công, nguồn khỏe |
| `status-warning` | `#B45309` | `#FFFBEB` | Scan `partial`, quota ≥ 70% |
| `status-error` | `#B91C1C` | `#FEF2F2` | Scan lỗi, nguồn lỗi, quota ≥ 90% |
| `status-info` | `#1D4ED8` | `#EFF6FF` | Đang chạy, thông tin |

Các cặp chữ/nền ở trên đều đạt độ tương phản tối thiểu 4.5:1. Đổi màu phải kiểm tra lại độ tương phản.

### Màu theo nguồn (biểu tượng nguồn)

| Token | Giá trị |
|---|---|
| `source-youtube` | `#B91C1C` |
| `source-threads` | `#0F172A` |
| `source-rss` | `#C2410C` |

Chỉ dùng cho biểu tượng nhỏ đi kèm chữ, không dùng làm màu nền lớn.

## 2. Chữ

- **Font:** `Be Vietnam Pro` (thiết kế cho tiếng Việt, hiển thị dấu tốt), nạp qua `next/font/google`. Dự phòng: `system-ui, sans-serif`.
- **Font số liệu:** dùng `font-variant-numeric: tabular-nums` cho cột số trong bảng.

| Token | Cỡ / line-height | Độ đậm | Dùng cho |
|---|---|---|---|
| `text-xs` | 12 / 16 | 400 | Nhãn phụ, thời gian |
| `text-sm` | 14 / 20 | 400 | Chữ trong bảng, mô tả |
| `text-base` | 16 / 24 | 400 | Chữ thường |
| `text-lg` | 18 / 28 | 600 | Tiêu đề thẻ |
| `text-xl` | 20 / 28 | 600 | Tiêu đề phần |
| `text-2xl` | 24 / 32 | 700 | Tiêu đề trang |
| `text-3xl` | 30 / 36 | 700 | Số liệu lớn (StatCard) |

Không dùng cỡ chữ ngoài bảng này.

## 3. Khoảng cách

Thang 4px, dùng thang mặc định của Tailwind nhưng **chỉ các bước sau**: `1` (4px), `2` (8px), `3` (12px), `4` (16px), `6` (24px), `8` (32px), `12` (48px).

| Ngữ cảnh | Giá trị |
|---|---|
| Khoảng cách trong component nhỏ (badge) | `1`–`2` |
| Padding thẻ | `4` (mobile), `6` (desktop) |
| Khoảng cách giữa các thẻ | `4` |
| Khoảng cách giữa các phần của trang | `8` |
| Lề trang | `4` (mobile), `8` (desktop) |

## 4. Bo góc, viền, bóng

| Token | Giá trị | Dùng cho |
|---|---|---|
| `radius-sm` | 6px | Badge, input nhỏ |
| `radius-md` | 8px | Nút, input |
| `radius-lg` | 12px | Thẻ, dialog |
| `radius-full` | 9999px | Avatar, chấm trạng thái |
| `shadow-sm` | Mặc định Tailwind | Thẻ |
| `shadow-md` | Mặc định Tailwind | Dropdown, dialog |

Viền mặc định 1px màu `border`.

## 5. Bố cục

| Breakpoint | Độ rộng | Bố cục |
|---|---|---|
| mặc định | < 768px | Một cột, menu dạng drawer, bảng thành danh sách thẻ |
| `md` | ≥ 768px | Sidebar thu gọn |
| `lg` | ≥ 1024px | Sidebar đầy đủ (240px) + nội dung |

Nội dung tối đa 1280px, căn giữa.

## 6. Biểu tượng

- Thư viện: `lucide-react` (đi kèm shadcn/ui).
- Cỡ: 16px trong chữ, 20px trong nút, 24px cho biểu tượng đứng riêng.
- Biểu tượng đứng riêng (không có chữ) phải có `aria-label`.

| Khái niệm | Biểu tượng | Emoji trong Telegram |
|---|---|---|
| Mức `instant` | `Flame` | 🔥 |
| Mức `digest` | `TrendingUp` | 📈 |
| Nguồn | `Radio` | 📡 |
| Góc nội dung | `Lightbulb` | 💡 |
| Ngách | `Tag` | 🏷️ |

## 7. Định dạng dữ liệu

| Loại | Quy tắc | Ví dụ |
|---|---|---|
| Số lớn | `Intl.NumberFormat('vi-VN', { notation: 'compact' })` | `120 N`, `1,2 Tr` |
| Số trong bảng chi tiết | Đầy đủ, phân cách hàng nghìn kiểu Việt Nam | `1.234.567` |
| Điểm hot | Số nguyên, không có đơn vị | `86` |
| Phần trăm | Tối đa 1 chữ số thập phân | `15,3%` |
| Thời gian gần | Tương đối | `3 giờ trước` |
| Thời gian đầy đủ | `dd/MM/yyyy HH:mm`, giờ Việt Nam | `13/12/2026 08:07` |
| Tốc độ | Số compact + `/giờ` | `40 N lượt xem/giờ` |

Tất cả hàm định dạng nằm trong package **`@htr/format`** (`packages/format`), dùng chung cho `apps/web` và `packages/bot`. Không tự định dạng trong component hay trong code gửi tin.

Quy tắc của `packages/format`:
- Hàm thuần, **không import package nội bộ nào** và không có dependency ngoài (chỉ dùng `Intl` có sẵn).
- Hàm phụ thuộc thời gian nhận `now: Date` làm tham số (ví dụ `formatRelativeTime(date, now)`).
- Múi giờ hiển thị truyền vào hoặc mặc định `Asia/Ho_Chi_Minh` (BR-504).
- **Định dạng số rút gọn tự viết** (`120 N`, `1,2 Tr`) thay vì dựa vào `notation: 'compact'` của `Intl`, vì kết quả của `Intl` có thể khác nhau giữa Node và trình duyệt, gây lệch nội dung giữa server và client (hydration mismatch) và làm test không ổn định.
- Trong `apps/web`, ưu tiên định dạng ở Server Component. Thời gian tương đối hiển thị ở client thì truyền `now` từ server xuống.
