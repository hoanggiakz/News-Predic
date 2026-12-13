# Vision — Hot Topic Radar

> Tên dự án là tên tạm. Tài liệu này trả lời: **làm gì, cho ai, vì sao, thành công trông như thế nào.**
> Mọi tính năng mới phải chỉ ra được nó phục vụ mục tiêu nào trong tài liệu này.

## 1. Vấn đề

Content creator cần biết **"hôm nay ngách của mình đang nói về chuyện gì"** để làm nội dung kịp thời. Hiện tại họ:

- Lướt thủ công YouTube, Threads, báo điện tử mỗi ngày, tốn 1–2 giờ.
- Phát hiện xu hướng **muộn**: khi một video đã đạt 1 triệu view thì nhiều kênh khác đã làm xong nội dung.
- Bị nhiễu: phần lớn những gì đang hot không liên quan đến ngách của họ.
- Biết tin hot nhưng chưa biết **khai thác theo góc nào** cho phù hợp với kênh của mình.

## 2. Người dùng mục tiêu

| Persona | Mô tả | Nhu cầu chính |
|---|---|---|
| **Creator theo ngách** | Làm nội dung một lĩnh vực cụ thể: xe, làm đẹp, bất động sản, công nghệ… | Chỉ nhận tin hot thuộc ngách của mình, kèm gợi ý góc làm nội dung |
| **Creator tổng hợp** | Làm nội dung "bắt trend", không cố định lĩnh vực | Biết nhanh chủ đề nào đang chiếm sóng nói chung |
| **Quản trị viên** (chủ dự án) | Vận hành hệ thống | Cấu hình ngách, theo dõi chất lượng, quota và lỗi |

## 3. Giải pháp

Hệ thống tự động:

1. **Quét** các nguồn chính thức (YouTube, Threads, RSS báo chí và Google News) theo chu kỳ.
2. **Chấm điểm hot** dựa trên *tốc độ lan truyền* và *số nguồn cùng nhắc tới*, không chỉ dựa vào ngưỡng tuyệt đối.
3. **Phân loại** tin vào đúng ngách và **gom** các tin cùng một sự kiện thành một chủ đề.
4. Dùng AI **tóm tắt** lý do chủ đề đang hot và **gợi ý 3 góc làm nội dung**.
5. **Gửi** về Telegram của từng creator theo ngách họ đăng ký: báo ngay với tin cực hot, gửi bản tổng hợp với phần còn lại.

## 4. Điểm khác biệt

1. **Phát hiện sớm nhờ đo tốc độ.** Video có 200 nghìn view sau 3 giờ được ưu tiên hơn video 1 triệu view sau 2 tuần.
2. **Đúng ngách.** Lọc hai lớp: từ khóa trước, AI kiểm tra độ liên quan sau.
3. **Gợi ý hành động.** Không chỉ báo tin mà còn gợi ý góc khai thác.
4. **Đa nguồn, một chủ đề.** Cùng một sự kiện trên YouTube, Threads và báo được gộp làm một, ghi rõ "đang hot trên 3 nguồn".
5. **Hợp lệ và bền vững.** Chỉ dùng API và kênh chính thức, không cào dữ liệu (xem ADR-001).

## 5. Chỉ số thành công của MVP

> Các giá trị dưới đây là **mục tiêu khởi điểm**, sẽ điều chỉnh sau khi có dữ liệu thật.

| Chỉ số | Mục tiêu | Cách đo |
|---|---|---|
| Độ chính xác phân loại ngách | ≥ 85% | Bộ 100 tin được gán nhãn thủ công |
| Tỷ lệ tin bị đánh giá "không liên quan" | < 20% | Creator bấm 👎 trên Telegram |
| Độ trễ phát hiện | ≤ 1 chu kỳ quét (2–4 giờ) | So thời điểm đăng với thời điểm gửi |
| Tin trùng gửi cho cùng một creator | 0 | Log gửi tin |
| Chi phí hạ tầng | ≈ 0 (free tier), chỉ tính phí LLM | Hóa đơn hằng tháng |

## 6. Nguyên tắc sản phẩm

1. **Ít mà chất.** Gửi 5 tin đúng tốt hơn 50 tin nhiễu. Thà bỏ sót còn hơn làm phiền.
2. **Mở Telegram là biết hôm nay làm gì.** Mỗi tin nhắn đọc hiểu trong 10 giây.
3. **Không bịa.** Mọi con số và nguồn đều kiểm chứng được qua link gốc.
4. **Mở rộng bằng cấu hình.** Thêm ngách mới không cần sửa code.
5. **Minh bạch.** Luôn ghi nguồn, luôn ghi lý do một tin được coi là hot.

## 7. Không phải là

- Không phải công cụ đăng bài hay lên lịch nội dung.
- Không phải công cụ phân tích kênh của chính creator.
- Không phải công cụ theo dõi hay thu thập thông tin cá nhân của người dùng mạng xã hội.

## 8. Tầm nhìn sau MVP

- Thêm nguồn TikTok, Facebook khi có kênh dữ liệu hợp lệ.
- Creator tự cấu hình qua lệnh bot hoặc dashboard.
- Báo cáo xu hướng tuần theo ngách.
- Học từ phản hồi 👍/👎 để cá nhân hóa điểm hot cho từng creator.
