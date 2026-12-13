# PRD — MVP

> Phạm vi tính năng của bản MVP. Mỗi epic sẽ được tách thành spec riêng trong `specs/`.
> Mọi thứ **không có** trong tài liệu này đều nằm ngoài phạm vi, kể cả khi trông có vẻ "tiện làm luôn".

- **Trạng thái:** Bản nháp v1
- **Cập nhật:** 2026-12-13
- **Tài liệu liên quan:** [vision](./vision.md) · [glossary](./glossary.md) · [business-rules](./business-rules.md)

## 1. Mục tiêu MVP

Chứng minh hệ thống có thể **tự phát hiện chủ đề hot theo ngách từ các nguồn chính thức và gửi về Telegram những gợi ý đủ chất lượng để creator dùng được**, với chi phí hạ tầng gần bằng 0.

## 2. Phạm vi

### Nguồn dữ liệu
| Nguồn | Cách dùng | Ghi chú |
|---|---|---|
| YouTube Data API | Danh sách thịnh hành VN (`chart=mostPopular`) và tìm theo từ khóa ưu tiên | Theo BR-102, BR-103 |
| RSS | Google News theo từ khóa, RSS chuyên mục của báo điện tử | Không có số liệu tương tác (BR-206) |
| Threads API | Tìm theo từ khóa, chế độ TOP | **Chỉ bật sau khi Meta duyệt** (BR-107) |

### Ngách
`trending`, `auto`, `beauty`, `real-estate`, `tech`, `entertainment`. Kiến trúc phải cho thêm ngách mà không sửa code (BR-601).

### Kênh gửi
Telegram, qua chat riêng hoặc nhóm.

## 3. Người dùng

| Vai trò | Trong MVP |
|---|---|
| Creator | Nhận tin qua Telegram, gửi phản hồi 👍/👎. Chưa tự cấu hình. |
| Quản trị viên | Cấu hình ngách và creator qua dashboard, xem lịch sử và tình trạng hệ thống. |

---

## 4. Epic và User Story

### E1 — Thu thập dữ liệu

**US-1.1** Là quản trị viên, tôi muốn hệ thống tự lấy video thịnh hành tại Việt Nam mỗi 2 giờ để không bỏ lỡ xu hướng chung.
- [ ] Lấy được danh sách thịnh hành VN, kể cả theo category khi ngách có khai báo category.
- [ ] Category nào không hỗ trợ thì ghi log và bỏ qua, không làm lỗi cả lượt quét.
- [ ] Mỗi tin có: id, tiêu đề, kênh, thời điểm đăng, view, like, link.

**US-1.2** Là quản trị viên, tôi muốn tìm video theo từ khóa ưu tiên của từng ngách mà không vượt quota.
- [ ] Chỉ tìm với từ khóa `priority = high` (BR-103).
- [ ] Ghi lại quota đã dùng, tự dừng tìm khi đạt 90% (BR-102).

**US-1.3** Là quản trị viên, tôi muốn lấy tin từ Google News và RSS báo theo ngách.
- [ ] Hỗ trợ RSS Google News theo từ khóa và danh sách RSS chuyên mục trong cấu hình ngách.
- [ ] URL được chuẩn hóa để chống trùng (BR-202).

**US-1.4** Là quản trị viên, tôi muốn lấy bài Threads theo từ khóa khi app đã được duyệt.
- [ ] Nguồn có cờ bật/tắt, mặc định tắt (BR-107).
- [ ] Lưu được số liệu tương tác nếu API trả về. Không có thì đánh dấu `metricsAvailable = false`.

**US-1.5** Là quản trị viên, tôi muốn một nguồn lỗi không ảnh hưởng nguồn khác và được cảnh báo khi lỗi kéo dài (BR-105).

### E2 — Xử lý: chuẩn hóa, lọc, chấm điểm, gom chủ đề

**US-2.1** Chuẩn hóa mọi tin về schema `Item`, loại tin không hợp lệ (BR-106).
**US-2.2** Loại tin cũ hơn 72 giờ (BR-201) và tin trùng (BR-202).
**US-2.3** Tính `hotScore` theo BR-204, lưu cả các điểm thành phần và phiên bản công thức để giải thích được.
**US-2.4** Gom các tin cùng sự kiện thành `topic` (BR-207).
- [ ] Bộ test gồm ít nhất 20 cặp tin "cùng sự kiện / khác sự kiện" được gán nhãn thủ công, độ chính xác ≥ 85%.

### E3 — Làm giàu bằng AI

**US-3.1** Là creator, tôi muốn biết vì sao chủ đề đang hot trong 1–2 câu.
**US-3.2** Là creator, tôi muốn có 3 góc làm nội dung phù hợp với ngách của tôi (BR-304).
**US-3.3** Là quản trị viên, tôi muốn AI phân loại chủ đề vào đúng ngách (BR-303) và không bao giờ bịa số liệu (BR-302).
- [ ] Đầu ra là JSON đúng schema (BR-301).
- [ ] Đạt ≥ 85% độ chính xác trên bộ 100 tin gán nhãn (`tests/fixtures/eval/`).
- [ ] Prompt lưu trong `prompts/` có đánh phiên bản. Kết quả lưu kèm `promptVersion` (BR-306).

Schema đầu ra dự kiến:
```json
{
  "niches": [{ "slug": "real-estate", "relevanceScore": 0.92 }],
  "summary": "string, ≤ 200 ký tự",
  "contentAngles": ["string", "string", "string"],
  "unverifiedClaims": false
}
```

### E4 — Gửi Telegram

**US-4.1** Là creator, tôi muốn nhận ngay chủ đề cực hot thuộc ngách của tôi trong giờ hợp lý (BR-402, BR-404).
**US-4.2** Là creator, tôi muốn nhận bản tổng hợp lúc 8h và 20h (BR-403).
**US-4.3** Là creator, tôi không muốn nhận lại chủ đề đã nhận (BR-401).
**US-4.4** Là creator, tôi muốn bấm 👍/👎 để phản hồi chất lượng.
- [ ] Tin nhắn đủ các thành phần ở BR-405.
- [ ] Phản hồi lưu vào `feedback`.

Mẫu tin nhắn báo ngay:
```
🔥 HOT · Bất động sản · Điểm 86
Giá chung cư Hà Nội lập đỉnh mới trong quý IV
📈 Vì sao hot: …(tóm tắt AI)…
📡 Nguồn: YouTube (120K view/3 giờ) · VnExpress · Threads
💡 Góc nội dung:
1. …
2. …
3. …
[👍] [👎]
```

### E5 — Cấu hình và dashboard

**US-5.1** Là quản trị viên, tôi muốn thêm, sửa, tắt ngách (từ khóa, từ khóa loại trừ, category, RSS, ngưỡng) mà không sửa code (BR-601).
**US-5.2** Là quản trị viên, tôi muốn thêm creator, gán Telegram chat ID và đăng ký ngách.
**US-5.3** Là quản trị viên, tôi muốn xem danh sách chủ đề đã phát hiện: điểm hot, các thành phần điểm, nguồn, đã gửi cho ai.
**US-5.4** Là quản trị viên, tôi muốn xem tình trạng hệ thống: lượt quét gần nhất, lỗi theo nguồn, quota YouTube đã dùng, tỷ lệ 👍/👎.

Ghi chú: trước khi có dashboard (spec 006), cấu hình được nạp từ file seed `config/seed/niches.yaml`.

### E6 — Vận hành

**US-6.1** Ghi log có cấu trúc (JSON) cho mỗi lượt quét, lượt gọi AI, lượt gửi.
**US-6.2** Cảnh báo quản trị viên qua Telegram khi nguồn lỗi kéo dài, quota sắp hết, hoặc tỷ lệ lỗi AI > 20% trong một lượt.
**US-6.3** Tự xóa dữ liệu hết hạn theo BR-502.

---

## 5. Ngoài phạm vi MVP

- TikTok, Facebook, Instagram, X và mọi hình thức cào dữ liệu hay dịch vụ scraper bên thứ ba.
- Creator tự đăng ký hoặc cấu hình qua bot hay web.
- Thanh toán, gói dịch vụ, nhiều tổ chức (multi-tenant).
- Cá nhân hóa điểm hot theo phản hồi (chỉ thu thập phản hồi).
- Ứng dụng di động, kênh gửi khác ngoài Telegram.
- Đa ngôn ngữ giao diện (MVP chỉ tiếng Việt).
- Phân tích hình ảnh hay nội dung video.

## 6. Yêu cầu phi chức năng

| Hạng mục | Yêu cầu |
|---|---|
| Chi phí | Chạy trong free tier của Supabase, YouTube API và nền tảng hosting. Chi phí LLM ước tính và theo dõi được. |
| Hiệu năng | Một lượt quét toàn bộ (MVP) hoàn tất < 10 phút. Dashboard tải trang < 2 giây. |
| Độ tin cậy | Lỗi một thành phần không làm mất dữ liệu đã thu thập. Có thể chạy lại một lượt quét an toàn (idempotent). |
| Bảo mật | Dashboard bắt buộc đăng nhập. Bí mật theo BR-503. |
| Khả năng kiểm thử | Mọi BR có test. Logic nghiệp vụ test được mà không gọi API thật (dùng fixture). |
| Khả năng quan sát | Mọi lượt quét, gọi AI, gửi tin đều truy vết được qua log. |

## 7. Mô hình dữ liệu khái quát

```
niches ─< niche_keywords
niches ─< niche_rss_feeds
creators ─< subscriptions >─ niches
scans ─< items >─ topics
topics ─< topic_niches >─ niches
topics ─1 enrichments
topics ─< deliveries >─ creators
deliveries ─1 feedback
quota_usage
```
Chi tiết cột ở `docs/architecture/data-model.md`, được viết trong giai đoạn kiến trúc.

## 8. Phụ thuộc và rủi ro

| Rủi ro | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Meta chậm hoặc từ chối duyệt Threads | Thiếu nguồn thảo luận | Nộp duyệt từ tuần 1. MVP vẫn chạy được với YouTube và RSS. |
| Threads không trả số liệu tương tác | Không tính được velocity | Dùng tốc độ được nhắc tới (BR-206) |
| Vượt quota YouTube | Mất dữ liệu tìm kiếm | BR-102, BR-103, ưu tiên danh sách thịnh hành |
| AI phân loại sai hoặc bịa nội dung | Mất niềm tin của creator | Validate schema, kiểm tra số liệu (BR-302), bộ eval |
| Gom chủ đề sai | Gửi trùng hoặc gộp nhầm | Bộ test gán nhãn, bắt đầu với ngưỡng chặt |
| Chi phí LLM tăng | Vượt ngân sách | Chỉ gọi AI cho chủ đề có điểm sơ bộ ≥ 50, gom nhiều chủ đề vào một lời gọi |

## 9. Câu hỏi còn mở

1. Threads keyword search trả về những trường số liệu nào cho bài của người khác? → Kiểm tra khi có quyền.
2. Gom chủ đề bằng embedding hay để LLM so sánh? → Quyết định trong ADR ở spec 004.
3. Chạy pipeline bằng n8n hay worker Node? → ADR-002 đề xuất worker TypeScript + GitHub Actions, n8n cho tự động hóa vận hành (chờ duyệt).
4. Model LLM nào cân bằng chất lượng tiếng Việt và chi phí? → So sánh trên bộ eval ở spec 005.

## 10. Kế hoạch spec

| Spec | Nội dung | Epic |
|---|---|---|
| 000-scaffold | Khởi tạo repo, rào chắn (lint, typecheck, test, CI), seed cấu hình | — |
| 001-youtube-source | Nguồn YouTube: thịnh hành và tìm kiếm, theo dõi quota | E1 |
| 002-rss-source | Nguồn RSS và Google News | E1 |
| 003-hot-score | Chuẩn hóa, lọc, chống trùng, điểm hot | E2 |
| 004-topic-clustering | Gom chủ đề | E2 |
| 005-ai-enrichment | Phân loại, tóm tắt, góc nội dung, bộ eval | E3 |
| 006-telegram-delivery | Báo ngay, tổng hợp, phản hồi | E4 |
| 007-admin-dashboard | Cấu hình ngách và creator, lịch sử, tình trạng | E5, E6 |
| 008-threads-source | Nguồn Threads (sau khi được duyệt) | E1 |
