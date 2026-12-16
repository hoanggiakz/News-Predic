# ADR-002: Chạy pipeline bằng worker TypeScript, lập lịch bằng GitHub Actions

- **Trạng thái:** Đã chấp nhận (2026-12-13)
- **Ngày:** 2026-12-13
- **Liên quan:** BR-104, BR-105, BR-403, PRD mục 9 câu hỏi 3, spec 000

## Bối cảnh

Hệ thống có ba loại công việc:

1. **Job theo lịch:** quét `trending` mỗi 2 giờ, quét `niche` mỗi 4 giờ (từ 2026-12-16 là 12 giờ, xem BR-104), gửi bản tổng hợp lúc 8h và 20h, dọn dữ liệu hằng ngày.
2. **Xử lý theo sự kiện:** nhận phản hồi 👍/👎 từ Telegram (webhook).
3. **Giao diện:** dashboard quản trị.

Có hai cách chính để chạy job theo lịch: **n8n** (kéo thả) hoặc **worker viết bằng TypeScript** dùng chung `packages/*`.

Ràng buộc:
- Mọi business rule phải có test tự động (AGENTS.md mục 8).
- Nhiều AI Agent cùng làm trên repo: logic phải nằm trong code có version, review được qua diff.
- Chi phí hạ tầng ≈ 0.
- Chủ dự án muốn thể hiện kỹ năng n8n trên CV.

## Quyết định

1. **Pipeline chính là worker TypeScript** (`apps/worker`), dùng lại `packages/core`, `packages/sources`, `packages/ai`, `packages/bot`, `packages/db`. Mỗi job là một lệnh CLI chạy xong thì thoát:
   ```
   pnpm --filter worker job:scan-trending
   pnpm --filter worker job:scan-niche
   pnpm --filter worker job:send-digest
   pnpm --filter worker job:cleanup
   ```
2. **Lập lịch bằng GitHub Actions** (scheduled workflow, cron theo UTC) gọi các lệnh trên.
3. **Dashboard và webhook Telegram** chạy trên Next.js (`apps/web`), host trên Vercel. Webhook là một route handler: `POST /api/telegram/webhook`.
4. **n8n dùng cho tự động hóa vận hành ngoài lõi** (không bắt buộc cho MVP). Ví dụ: báo cáo tuần về số chủ đề và tỷ lệ 👍/👎 gửi cho quản trị viên, đọc từ Supabase. n8n **không chứa business rule**.

## Lý do

- **Test được:** Logic trong TypeScript test được bằng Vitest với fixture. Logic trong node n8n khó viết unit test cho từng BR.
- **Một nguồn sự thật:** Pipeline và dashboard dùng chung code, không có hai bản hiện thực của cùng một quy tắc.
- **Hợp với AI Agent:** Agent đọc, sửa và review code trong repo tốt hơn nhiều so với file JSON workflow của n8n.
- **Idempotent và chạy lại được:** Mỗi job là lệnh độc lập, chạy tay được khi cần (`workflow_dispatch`).
- **Chi phí:** GitHub Actions và Vercel đều có gói miễn phí phù hợp quy mô MVP.
- **Vẫn có n8n trên CV**, ở đúng vai trò mà doanh nghiệp hay dùng: tự động hóa vận hành và báo cáo.

## Phương án đã cân nhắc

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| **Worker TS + GitHub Actions** | Test được, dùng chung code, miễn phí, agent làm tốt | Cron có thể trễ vài phút, giới hạn phút miễn phí với repo private | **Đề xuất** |
| n8n làm toàn bộ pipeline | Trực quan, thể hiện n8n mạnh | Khó test BR, logic nằm ngoài repo, trùng lặp với dashboard, cần host n8n 24/7 | Loại cho lõi |
| n8n lập lịch, gọi API của worker | Kết hợp được | Thêm một thành phần phải host, thêm điểm lỗi | Loại cho MVP |
| Supabase Edge Functions + pg_cron | Gần database | Runtime Deno, khác Node; dùng chung package phức tạp hơn | Xem lại sau MVP |
| VPS chạy cron | Kiểm soát hoàn toàn | Tốn phí, phải tự vận hành | Loại cho MVP |

## Hệ quả

**Tích cực**
- Mọi BR có test, CI chặn được lỗi trước khi lên production.
- Thêm job mới chỉ cần thêm một lệnh CLI và một dòng cron.

**Tiêu cực và cách xử lý**
- **Scheduled workflow của GitHub có thể chạy trễ** so với giờ đặt, nhất là lúc tải cao. Bản tổng hợp 8h có thể đến muộn vài phút. Chấp nhận cho MVP. Đặt cron lệch khỏi phút 0 (ví dụ `7 1 * * *`, tức 08:07 giờ Việt Nam) để giảm trễ.
- **Phút miễn phí:** Repo private có hạn mức phút mỗi tháng. Mục tiêu là mỗi job chạy dưới 3 phút. Theo dõi số phút đã dùng. Nếu thiếu thì chuyển repo sang public (không chứa bí mật nhờ BR-503) hoặc giảm tần suất.
- **Bí mật** lưu trong GitHub Actions Secrets và Vercel Environment Variables, không bao giờ trong repo.
- **Chống chạy chồng:** Dùng `concurrency` của GitHub Actions để một job không chạy hai bản cùng lúc.

**Việc phải làm thêm**
- Spec 000: tạo khung `apps/worker` và workflow `.github/workflows/jobs.yml` (job giả chỉ ghi log).
- Cập nhật AGENTS.md mục 4 khi ADR được chấp nhận.

## Khi nào xem lại

- Độ trễ của cron ảnh hưởng rõ đến trải nghiệm (creator phàn nàn tin đến muộn).
- Hết phút miễn phí của GitHub Actions.
- Cần xử lý gần thời gian thực (chu kỳ dưới 15 phút).
- Số creator đủ lớn khiến một lượt quét vượt 10 phút.
