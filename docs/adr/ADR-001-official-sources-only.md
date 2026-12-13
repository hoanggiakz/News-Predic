# ADR-001: Chỉ dùng nguồn dữ liệu chính thức

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-12-13
- **Liên quan:** BR-101, BR-107, BR-501, BR-505

## Bối cảnh

Hệ thống cần dữ liệu về nội dung đang lan truyền trên mạng xã hội và báo chí. Khả năng truy cập dữ liệu khác nhau theo nền tảng:

| Nền tảng | Kênh chính thức cho việc tìm nội dung công khai |
|---|---|
| YouTube | Có: YouTube Data API (có quota miễn phí hằng ngày) |
| Threads | Có: Threads API, endpoint keyword search (cần Meta duyệt quyền `threads_keyword_search`) |
| Báo điện tử, Google News | Có: RSS công khai |
| TikTok, Facebook, Instagram | Không có kênh công khai phù hợp cho mục đích này |
| X | Có API nhưng trả phí |

Với các nền tảng không có kênh chính thức, cách duy nhất là cào dữ liệu: tự viết bằng trình duyệt tự động hoặc thuê dịch vụ scraper bên thứ ba.

## Quyết định

Chỉ thu thập dữ liệu qua **API chính thức và RSS công khai**: YouTube Data API, Threads API, RSS.

Không làm:
- Cào HTML hay điều khiển trình duyệt tự động để đọc nội dung.
- Dùng cookie, session ID hay phiên đăng nhập của bất kỳ tài khoản nào.
- Dùng dịch vụ scraper bên thứ ba.
- Vượt CAPTCHA, giả lập người dùng, xoay vòng IP để tránh bị chặn.

## Lý do

1. **Tuân thủ điều khoản sử dụng** của các nền tảng. Cào dữ liệu khi chưa được phép thường vi phạm điều khoản.
2. **Ổn định.** API có hợp đồng dữ liệu rõ ràng. Code cào dữ liệu hỏng mỗi khi giao diện thay đổi và thường xuyên bị chặn.
3. **Chi phí gần bằng 0** nhờ quota miễn phí, phù hợp mục tiêu MVP.
4. **Rủi ro pháp lý và dữ liệu cá nhân thấp hơn.** Ít khả năng thu thập ngoài ý muốn thông tin cá nhân của người dùng mạng xã hội (liên quan Nghị định 13/2023/NĐ-CP).
5. **Đủ giá trị cho MVP.** YouTube (video), Threads (thảo luận) và RSS (báo chí) đã phủ ba kiểu nội dung chính.

## Phương án đã cân nhắc

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| Chỉ nguồn chính thức | Hợp lệ, ổn định, miễn phí | Thiếu TikTok, Facebook | **Chọn** |
| Tự cào TikTok, Facebook | Phủ rộng hơn | Vi phạm điều khoản, bị chặn, tốn công bảo trì, rủi ro khóa tài khoản | Loại |
| Dịch vụ scraper bên thứ ba (Apify…) | Nhanh có dữ liệu | Có phí, vẫn rủi ro điều khoản, phụ thuộc bên ngoài, một số yêu cầu session đăng nhập | Loại cho MVP |

## Hệ quả

- **Tích cực:** Pipeline đơn giản, dễ test, chi phí thấp, dễ giải thích với người dùng và nhà tuyển dụng.
- **Tiêu cực:** Bỏ lỡ xu hướng chỉ diễn ra trên TikTok hoặc Facebook. Creator có thể tự tham khảo TikTok Creative Center (trang công khai của TikTok) song song.
- **Ràng buộc kỹ thuật:**
  - Phải quản lý quota YouTube chặt chẽ (BR-102, BR-103).
  - Nguồn Threads tắt cho đến khi Meta duyệt quyền (BR-107).
  - Nguồn không có số liệu tương tác (RSS) phải chấm điểm theo tốc độ được nhắc tới (BR-206).
- **Với AI Agent:** Mọi đề xuất thêm thư viện cào dữ liệu (Puppeteer, Playwright dùng để đọc trang bên ngoài, Cheerio để parse HTML trang mạng xã hội, wrapper API không chính thức…) phải bị từ chối, trừ khi có ADR mới thay thế ADR này. Playwright **chỉ dùng cho test E2E** dashboard của chính dự án.

## Khi nào xem lại

- Một nền tảng ra mắt API chính thức cho tìm kiếm nội dung công khai (ví dụ TikTok mở API cho mục đích thương mại).
- Sản phẩm có người dùng trả phí và ngân sách cho nguồn dữ liệu được cấp phép.
- Meta từ chối quyền Threads keyword search, cần tìm nguồn thảo luận thay thế.
