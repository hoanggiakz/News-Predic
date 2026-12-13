# Nguyên tắc UX

> Áp dụng cho **dashboard quản trị** và **tin nhắn Telegram**. Khi phân vân giữa hai cách thiết kế, chọn cách thỏa nhiều nguyên tắc hơn, theo thứ tự ưu tiên dưới đây.

## 1. Trả lời câu hỏi trong 5 giây

Mỗi màn hình và mỗi tin nhắn phục vụ **một câu hỏi chính**, đặt câu trả lời ở vị trí đầu tiên mắt nhìn tới.

| Nơi | Câu hỏi chính |
|---|---|
| Tin nhắn Telegram | "Chủ đề này là gì, hot cỡ nào, mình làm nội dung theo góc nào?" |
| Tổng quan | "Hệ thống có đang chạy bình thường không?" |
| Danh sách chủ đề | "Hôm nay đang hot những gì?" |
| Chi tiết chủ đề | "Vì sao chủ đề này được chấm điểm như vậy?" |
| Cấu hình ngách | "Ngách này đang quét những gì?" |

## 2. Giải thích được mọi con số

Điểm hot luôn đi kèm cách tính (tốc độ, độ phủ nguồn, độ mới). Mọi con số có link về nguồn gốc. Người dùng không bao giờ phải hỏi "số này ở đâu ra?" (liên quan BR-302).

## 3. Ít mà chất

- Mặc định chỉ hiện những gì cần để ra quyết định. Chi tiết để trong phần mở rộng hoặc trang chi tiết.
- Tin nhắn Telegram ngắn, đọc trên điện thoại không phải cuộn quá một màn hình cho mỗi chủ đề.
- Không dùng biểu đồ khi một con số là đủ.

## 4. Mobile trước

Quản trị viên thường kiểm tra trên điện thoại. Mọi màn hình dùng tốt ở độ rộng 375px. Bảng dữ liệu trên mobile chuyển thành danh sách thẻ.

## 5. Trạng thái luôn rõ ràng

Mọi vùng dữ liệu có đủ 4 trạng thái: **đang tải**, **rỗng**, **lỗi**, **có dữ liệu**.
- Trạng thái rỗng nói rõ vì sao rỗng và việc tiếp theo nên làm.
- Trạng thái lỗi nói lỗi gì bằng ngôn ngữ thường, có nút thử lại. Không hiện stack trace.
- Thao tác thay đổi dữ liệu (lưu cấu hình, tắt ngách) có phản hồi ngay (toast) và hỏi xác nhận nếu ảnh hưởng lớn.

## 6. Nhất quán hơn sáng tạo

- Chỉ dùng component trong [components.md](./components.md) và token trong [tokens.md](./tokens.md).
- Cùng một khái niệm luôn cùng một tên (theo glossary), cùng một màu, cùng một biểu tượng ở mọi nơi.

## 7. Truy cập được

- Độ tương phản chữ tối thiểu 4.5:1 (chữ thường) và 3:1 (chữ lớn, biểu tượng).
- **Không truyền thông tin chỉ bằng màu.** Mức hot luôn có cả chữ và biểu tượng, không chỉ màu đỏ hay vàng.
- Mọi điều khiển dùng được bằng bàn phím, có focus ring rõ ràng.
- Input luôn có label, ảnh có `alt`.

## 8. Giọng văn

- Tiếng Việt, ngắn gọn, thân thiện nhưng chuyên nghiệp. Xưng hô trung tính, tránh "bạn ơi", tránh từ lóng.
- Dùng động từ cho nút bấm: "Lưu thay đổi", "Tắt ngách", không dùng "OK", "Submit".
- Thuật ngữ kỹ thuật chỉ xuất hiện trên dashboard quản trị khi cần. Tin nhắn cho creator tránh thuật ngữ như "velocity", "relevance".
- Không phóng đại: không dùng "siêu hot", "bùng nổ", "cực sốc". Để con số tự nói.
