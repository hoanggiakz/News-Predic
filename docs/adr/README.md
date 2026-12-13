# Architecture Decision Records (ADR)

Mỗi quyết định kỹ thuật quan trọng được ghi thành một file ngắn để người và AI Agent biết **đã chọn gì, vì sao, và đã loại phương án nào**.

## Quy tắc

- Tên file: `ADR-NNN-ten-ngan.md`. Số tăng dần, không dùng lại.
- Trạng thái: `Đề xuất` → `Đã chấp nhận` / `Bị từ chối`. Sau này có thể `Bị thay thế bởi ADR-xxx`.
- **Không sửa nội dung ADR đã chấp nhận.** Muốn đổi quyết định thì viết ADR mới và đánh dấu ADR cũ là bị thay thế.
- AI Agent chỉ được làm theo ADR `Đã chấp nhận`. ADR `Đề xuất` cần người dùng duyệt.
- Agent định làm điều trái với một ADR thì phải dừng và hỏi.

## Danh sách

| Mã | Tiêu đề | Trạng thái |
|---|---|---|
| [ADR-001](./ADR-001-official-sources-only.md) | Chỉ dùng nguồn dữ liệu chính thức | Đã chấp nhận |
| [ADR-002](./ADR-002-pipeline-runtime.md) | Chạy pipeline bằng worker TypeScript, lập lịch bằng GitHub Actions | Đã chấp nhận |

## Mẫu

```markdown
# ADR-NNN: <Tiêu đề>

- **Trạng thái:** Đề xuất
- **Ngày:** YYYY-MM-DD
- **Liên quan:** BR-xxx, spec NNN

## Bối cảnh
Vấn đề cần quyết định, các ràng buộc.

## Quyết định
Chọn gì, nói ngắn gọn.

## Lý do

## Phương án đã cân nhắc
| Phương án | Ưu | Nhược | Kết luận |

## Hệ quả
Tích cực, tiêu cực, việc phải làm thêm.

## Khi nào xem lại
Điều kiện khiến quyết định này cần được đánh giá lại.
```
