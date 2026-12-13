# Thư viện component

> Agent chỉ được ghép giao diện từ component dưới đây và component nền của shadcn/ui. Cần component mới thì **bổ sung vào file này trước** (tên, mục đích, props, trạng thái), được duyệt rồi mới code.
> Vị trí: component nền trong `apps/web/components/ui/`, component dự án trong `apps/web/components/app/`.

## 1. Component nền (shadcn/ui)

Được phép dùng: `Button`, `Input`, `Textarea`, `Label`, `Select`, `Switch`, `Checkbox`, `Badge`, `Card`, `Table`, `Tabs`, `Dialog`, `AlertDialog`, `DropdownMenu`, `Sheet`, `Tooltip`, `Skeleton`, `Sonner` (toast), `Form`.

Thêm component shadcn khác thì hỏi trước.

Quy ước nút:
| Biến thể | Dùng cho |
|---|---|
| `default` (primary) | Hành động chính, tối đa 1 nút mỗi vùng |
| `outline` | Hành động phụ |
| `ghost` | Hành động trong bảng, thanh công cụ |
| `destructive` | Xóa, tắt, luôn đi kèm `AlertDialog` xác nhận |

## 2. Component dự án

### `HotBadge`
Hiển thị mức hot và điểm.
- **Props:** `level: HotLevel`, `score: number`
- **Hiển thị:** biểu tượng + chữ + điểm, ví dụ `🔥 Báo ngay · 86`. Màu theo token `hot-*`.
- **Quy tắc:** không bao giờ chỉ hiện màu (principles §7).

### `NicheBadge`
- **Props:** `slug: string`, `name: string`, `relevance?: number`
- **Hiển thị:** biểu tượng `Tag` + tên. Có `relevance` thì hiện tooltip "Độ liên quan 0,92".

### `SourceIcon`
- **Props:** `sourceType: SourceType`
- **Hiển thị:** biểu tượng nguồn với màu `source-*` và `aria-label` ("YouTube", "Threads", "RSS").

### `SourceList`
Danh sách các tin nguồn trong một chủ đề.
- **Props:** `items: Array<{ sourceType, title, url, authorName, publishedAt, views?, velocity? }>`
- **Hiển thị:** mỗi dòng gồm `SourceIcon`, tiêu đề (link mở tab mới), tác giả, thời gian tương đối, số liệu nếu có.
- **Trạng thái:** số liệu không có thì ghi "Không có số liệu tương tác", không hiện `0`.

### `ScoreBreakdown`
Giải thích điểm hot (principles §2).
- **Props:** `breakdown: { velocityScore, coverageScore, recencyScore, formulaVersion }`, `hotScore`
- **Hiển thị:** 3 thanh ngang (Tốc độ lan truyền, Độ phủ nguồn, Độ mới) với giá trị 0–100 và trọng số, kèm dòng nhỏ "Công thức v1".

### `TopicCard`
Thẻ chủ đề trong danh sách.
- **Props:** `topic` (title, hotScore, hotLevel, niches, sourceCoverage, firstSeenAt, summary?)
- **Bố cục:**
  ```
  [HotBadge]                          3 giờ trước
  Tiêu đề chủ đề (tối đa 2 dòng)
  Tóm tắt (tối đa 2 dòng, muted)
  [NicheBadge] [NicheBadge]   📡 3 nguồn
  ```
- **Tương tác:** cả thẻ là link sang trang chi tiết. Focus ring bao cả thẻ.

### `StatCard`
- **Props:** `label`, `value`, `status?: 'success' | 'warning' | 'error' | 'info'`, `hint?`
- **Hiển thị:** nhãn nhỏ, số lớn (`text-3xl`), dòng gợi ý. Có `status` thì thêm chấm màu và chữ trạng thái.

### `QuotaMeter`
- **Props:** `used: number`, `limit: number`
- **Hiển thị:** thanh tiến độ + "2.150 / 10.000 đơn vị (21,5%)". Màu: < 70% `status-success`, 70–89% `status-warning`, ≥ 90% `status-error`. Có chữ trạng thái, không chỉ màu.

### `ScanStatusBadge`
- **Props:** `status: 'running' | 'succeeded' | 'partial' | 'failed'`
- **Nhãn:** Đang chạy / Thành công / Một phần / Lỗi, màu theo `status-*`.

### `KeywordEditor`
Sửa danh sách từ khóa của ngách.
- **Props:** `keywords: Array<{ term, kind, priority }>`, `onChange`, `maxHighPriority` (mặc định 3, BR-103)
- **Hành vi:** thêm bằng Enter, xóa bằng nút ×, đổi priority bằng toggle. Vượt `maxHighPriority` thì chặn và báo lỗi ngay tại chỗ.

### `EmptyState`
- **Props:** `icon`, `title`, `description`, `action?`
- Dùng cho mọi danh sách rỗng. Ví dụ: "Chưa có chủ đề nào · Hệ thống sẽ hiện chủ đề sau lượt quét đầu tiên."

### `ErrorState`
- **Props:** `title?`, `message`, `onRetry?`
- Mặc định title "Không tải được dữ liệu". Không hiện chi tiết kỹ thuật.

### `PageHeader`
- **Props:** `title`, `description?`, `actions?`
- Đặt ở đầu mọi trang. Tối đa 1 nút primary trong `actions`.

### `ResponsiveTable`
- **Props:** cột và dữ liệu như `Table`, thêm `renderMobileCard(row)`
- Desktop hiện bảng, dưới `md` hiện danh sách thẻ do `renderMobileCard` tạo.
