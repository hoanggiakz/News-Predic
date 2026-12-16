# Business Rules — Quy tắc nghiệp vụ

> Mỗi quy tắc có mã `BR-xxx`, **không đổi mã và không dùng lại mã đã xóa**.
> Code hiện thực một quy tắc phải ghi mã trong comment. Mỗi quy tắc phải có ít nhất một test, tên test chứa mã, ví dụ `it('BR-201: loại tin cũ hơn 72 giờ')`.
> Các con số ghi **(cấu hình)** là giá trị mặc định, phải đọc từ config, không hard-code.
> Muốn đổi quy tắc: sửa file này trước, ghi lý do trong phần Lịch sử thay đổi, rồi mới sửa code.

Nhóm mã:
- `1xx` Thu thập dữ liệu
- `2xx` Lọc, chấm điểm, gom chủ đề
- `3xx` AI
- `4xx` Gửi thông báo
- `5xx` Dữ liệu, bảo mật, tuân thủ
- `6xx` Cấu hình

---

## 1xx — Thu thập dữ liệu

**BR-101: Chỉ dùng nguồn chính thức.**
Chỉ lấy dữ liệu qua YouTube Data API, Threads API và RSS công khai. Không cào HTML, không dùng phiên đăng nhập hay cookie, không dùng dịch vụ scraper bên thứ ba. *(ADR-001)*

**BR-102: Bảo vệ quota YouTube.**
Hệ thống ghi lại số đơn vị quota đã dùng trong ngày (theo giờ Thái Bình Dương, múi giờ YouTube dùng để reset quota). Khi đạt **90%** quota ngày (cấu hình), dừng mọi lời gọi `search.list`, chỉ giữ các lời gọi rẻ như `videos.list`.

**BR-103: Hạn chế tìm kiếm tốn quota.**
`search.list` (100 đơn vị/lần) chỉ dùng cho từ khóa có `priority = high`, tối đa **2 lần/ngày** cho mỗi từ khóa (cấu hình). Ưu tiên lấy dữ liệu từ danh sách thịnh hành (`chart=mostPopular`), rồi để AI phân loại ngách.

**BR-104: Chu kỳ quét.**
Chế độ `trending`: mỗi **2 giờ**. Chế độ `niche`: mỗi **12 giờ** (cấu hình), tức 2 lượt mỗi ngày quota, khớp giới hạn 2 lần/ngày/từ khóa của BR-103.

**BR-105: Lỗi một nguồn không làm dừng cả hệ thống.**
Nguồn lỗi thì ghi log và bỏ qua, các nguồn khác vẫn chạy. Một nguồn lỗi **3 lượt quét liên tiếp** thì gửi cảnh báo Telegram cho quản trị viên.

**BR-106: Mọi tin phải qua chuẩn hóa và validate.**
Tin thô được chuyển về schema `Item` và validate bằng Zod. Tin không hợp lệ bị loại và ghi log kèm lý do, không được đi tiếp.

**BR-107: Threads phụ thuộc App Review.**
Khi app chưa được duyệt quyền `threads_keyword_search`, nguồn Threads phải ở trạng thái tắt (`enabled = false`). Không được dùng kết quả tìm kiếm chỉ chứa bài của chính tài khoản để chấm điểm.

---

## 2xx — Lọc, chấm điểm, gom chủ đề

**BR-201: Giới hạn độ mới.**
Tin có `publishedAt` cũ hơn **72 giờ** (cấu hình) không được tính điểm hot.

**BR-202: Chống trùng tin.**
Một tin là duy nhất theo cặp `(sourceType, sourceId)`. Với RSS, `sourceId` là URL đã chuẩn hóa (bỏ tham số tracking như `utm_*`, bỏ `#fragment`).

**BR-203: Từ khóa loại trừ.**
Tin chứa bất kỳ từ khóa loại trừ nào của một ngách thì không được gán vào ngách đó, kể cả khi AI chấm độ liên quan cao.

**BR-204: Công thức điểm hot (phiên bản khởi điểm v1).**
```
hotScore = round(100 × (0.5 × velocityScore + 0.3 × coverageScore + 0.2 × recencyScore))
```
- `velocityScore` (0–1): phân vị (percentile) của `velocity` so với các tin cùng ngách và cùng loại nguồn trong 7 ngày gần nhất. Khi chưa đủ 30 tin để so sánh thì dùng ngưỡng tuyệt đối trong cấu hình.
- `coverageScore` (0–1): `min(sourceCoverage, 3) / 3`.
- `recencyScore` (0–1): `1 − (số giờ kể từ khi đăng / 72)`, không nhỏ hơn 0.
- Trọng số là cấu hình. Đổi công thức phải tăng phiên bản (v1 → v2) và lưu phiên bản cùng điểm.

**BR-205: Phân mức hot.**
`hotScore ≥ 80` → `instant`; `50–79` → `digest`; `< 50` → `ignore` (cấu hình, mỗi ngách có thể đặt riêng).

**BR-206: Không suy diễn số liệu bị thiếu.**
Nguồn không cung cấp số liệu tương tác (RSS, có thể cả Threads) thì `velocityScore` lấy từ **tốc độ được nhắc tới**: số tin mới về cùng chủ đề trong 2 giờ gần nhất. Không ước đoán view hay like. Đánh dấu `metricsAvailable = false`.

**BR-207: Gom chủ đề.**
Các tin nói về cùng một sự kiện trong vòng 48 giờ được gom vào một `topic`. Điểm hot của chủ đề = điểm cao nhất trong các tin của nó, tính lại với `sourceCoverage` của cả chủ đề.

---

## 3xx — AI

**BR-301: Đầu ra AI phải đúng schema.**
AI trả về JSON và được validate bằng Zod. Sai schema thì **thử lại 1 lần**. Vẫn sai thì bỏ qua chủ đề trong lượt này và ghi log. Không gửi chủ đề chưa được làm giàu thành công.

**BR-302: AI không được tạo số liệu.**
Mọi con số hiển thị (view, like, %, điểm hot) được **code** điền vào template từ dữ liệu nguồn. Phần chữ do AI viết không được chứa con số không có trong dữ liệu đầu vào. Có kiểm tra tự động: con số nào trong văn bản AI không xuất hiện trong input thì kết quả bị coi là không hợp lệ (áp dụng BR-301).

**BR-303: Ngưỡng độ liên quan.**
Một chủ đề chỉ được gán vào một ngách khi `relevanceScore ≥ 0.7` (cấu hình). Một chủ đề có thể thuộc nhiều ngách.

**BR-304: Gợi ý góc nội dung.**
- Đúng **3** góc, mỗi góc ≤ 120 ký tự.
- Không hứa hẹn hay khẳng định về sức khỏe, tài chính, đầu tư (ví dụ: "chắc chắn tăng giá", "chữa khỏi").
- Chủ đề có cáo buộc nhắm vào cá nhân hay tổ chức thì góc nội dung phải trung lập và ghi "thông tin chưa được xác minh".

**BR-305: Ngôn ngữ.**
Toàn bộ văn bản AI tạo cho creator bằng tiếng Việt.

**BR-306: Truy vết.**
Mỗi kết quả AI lưu kèm `promptVersion`, tên model và thời điểm tạo.

---

## 4xx — Gửi thông báo

**BR-401: Mỗi chủ đề gửi tối đa 1 lần cho một creator.**
Kiểm tra theo cặp `(creatorId, topicId)` trước khi gửi, ở mọi kiểu gửi.

**BR-402: Khung giờ báo ngay.**
Tin `instant` chỉ gửi trong **07:00–22:00 giờ Việt Nam** (`Asia/Ho_Chi_Minh`, cấu hình). Ngoài khung giờ thì dồn vào bản tổng hợp kế tiếp.

**BR-403: Bản tổng hợp.**
Gửi lúc **08:00** và **20:00** giờ Việt Nam (cấu hình). Tối đa **10** chủ đề, sắp xếp theo điểm hot giảm dần. Không có chủ đề nào thì không gửi.

**BR-404: Giới hạn báo ngay.**
Mỗi creator nhận tối đa **5** tin `instant` mỗi ngày (cấu hình). Phần vượt chuyển vào bản tổng hợp.

**BR-405: Nội dung bắt buộc của tin nhắn.**
Mỗi chủ đề trong tin nhắn phải có: tiêu đề, mức hot, lý do hot (tóm tắt AI), danh sách nguồn kèm link, 3 góc nội dung, nút 👍/👎.

**BR-406: Gửi lỗi.**
Telegram trả lỗi thì thử lại **3 lần** với khoảng chờ tăng dần (1s, 4s, 16s). Vẫn lỗi thì đánh dấu `failed` và ghi log. Creator đã chặn bot thì tạm dừng mọi đăng ký của họ.

---

## 5xx — Dữ liệu, bảo mật, tuân thủ

**BR-501: Tối thiểu hóa dữ liệu cá nhân.**
Chỉ lưu thông tin công khai cần để hiển thị nguồn (tên kênh, username tác giả, link). Không thu thập bình luận hay thông tin cá nhân của người dùng mạng xã hội.

**BR-502: Thời hạn lưu trữ.**
Tin thô xóa sau **30 ngày**. Chủ đề, lượt gửi và phản hồi giữ **180 ngày** (cấu hình).

**BR-503: Bí mật.**
API key, token và chuỗi kết nối chỉ nằm trong biến môi trường. Không commit, không ghi log, không gửi cho AI. Repo có `.env.example` liệt kê tên biến, không chứa giá trị thật.

**BR-504: Thời gian.**
Lưu mọi thời điểm theo UTC (ISO 8601). Chỉ chuyển sang `Asia/Ho_Chi_Minh` khi hiển thị hoặc khi so khung giờ.

**BR-505: Tôn trọng điều khoản nguồn.**
Tuân thủ giới hạn tốc độ gọi và điều khoản của từng API. Luôn hiển thị link về nội dung gốc, không đăng lại toàn văn bài báo hay video.

---

## 6xx — Cấu hình

**BR-601: Ngách được định nghĩa bằng cấu hình.**
Thêm, sửa hay tắt một ngách chỉ cần đổi dữ liệu cấu hình, không cần sửa code hay workflow.

**BR-602: Đăng ký hợp lệ.**
Mỗi creator đang hoạt động có ít nhất 1 đăng ký (một ngách hoặc `trending`).

**BR-603: Mã ngách bất biến.**
`niche.slug` không được đổi sau khi tạo. Muốn ngừng dùng thì đặt `enabled = false`.

---

## Lịch sử thay đổi

| Ngày | Mã | Thay đổi | Lý do |
|---|---|---|---|
| 2026-12-13 | Tất cả | Phiên bản đầu tiên | Khởi tạo dự án |
| 2026-12-16 | BR-104 | Chế độ `niche` đổi từ mỗi 4 giờ sang mỗi 12 giờ | Với BR-103 (2 lần/ngày/từ khóa), 4 trong 6 lượt `scan-niche` mỗi ngày không gọi YouTube được (nghiệm thu spec 001) |
