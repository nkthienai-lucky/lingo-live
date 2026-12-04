# ADR-005: Đồng bộ Đám mây Tùy chọn bằng Cloudflare Pages Functions + D1

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-005` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [04-architecture-and-audio-engine.md](../04-architecture-and-audio-engine.md) · [05-data-models-and-prompts.md](../05-data-models-and-prompts.md) · [06-tech-stack-and-deployment.md](../06-tech-stack-and-deployment.md) · [interface-and-protocol-spec.md](../specs/interface-and-protocol-spec.md) |

---

## 1. Bối cảnh (Context)
Mặc dù kiến trúc `Local-First` giúp app chạy 0 đồng và không cần tài khoản, người dùng sử dụng **cả PC lẫn Điện thoại** muốn lịch sử học, `Mistake Bank`, `Phrasebook` và kịch bản tự tạo đồng bộ tự động qua Cloud mà **không cần bật máy tính, không thuê VPS, không cài môi trường phức tạp**. Đồng thời, bản Web trên Safari iOS có rủi ro bị Apple xóa `IndexedDB` sau 7 ngày không mở app (`R-06`).

## 2. Các Phương án đã Cân nhắc (Considered Options)
1. **Cloudflare Pages Functions + Cloudflare D1 (SQLite Edge)** *(Đề xuất — Tự chọn)*:
   - Nằm chung 1 repo (`functions/api/sync.ts`, ~100 dòng) và chung tài khoản Cloudflare Pages; Free tier `5GB` lưu trữ, `5 triệu reads/ngày`, `100K writes/ngày`, **không bao giờ tự ngủ/pause**. Bundle Frontend chỉ thêm `< 2KB` (`fetch('/api/sync')`).
2. **Supabase Free Tier (Postgres + Auth)**:
   - Bị **tự động pause database sau 7 ngày không hoạt động**; thêm ~40KB SDK và cần quản lý thêm dự án/OAuth riêng.
3. **GitHub Gist Sync**:
   - Đọc/ghi nguyên cục JSON lớn, dễ đè mất dữ liệu khi mở 2 thiết bị gần nhau.

## 3. Quyết định (Decision Outcome)
Chọn **Phương án 1: Cloudflare Pages Functions + D1 làm lớp Đồng bộ Tùy chọn (Optional Local-First Delta Sync)**:

1. **Nguyên tắc Local-First tuyệt đối**: Nếu người dùng không bật Sync (hoặc đang mất mạng), app vẫn hoạt động 100% cục bộ bằng `IndexedDB` / `SQLite`; lỗi mạng khi sync chỉ tạo cảnh báo nhẹ `LL-SYNC-802` (`DEGRADED`), **không bao giờ chặn buổi luyện nói**.
2. **Audio Bypass Invariant (Không đi vòng qua Cloud)**: Luồng `BidiGenerateContent` WebSocket và `generateContent` Evaluator vẫn kết nối **trực tiếp từ thiết bị → Google Gemini API** (`generativelanguage.googleapis.com`). Cloudflare chỉ nhận metadata text gọn nhẹ (`sessions`, `mistakes`, `phrasebook`, `settings`, `customScenarios`) — **tuyệt đối không upload `audioBlobs` WAV** lên D1.
3. **Chiến lược Merge Delta (`LWW` + Tombstone)**:
   - Mỗi bản ghi đồng bộ có `updatedAt` (epoch ms) và `deletedAt?: number` (soft-delete tombstone). Đồng bộ delta theo `sinceUpdatedAt` và hợp nhất bằng **Last-Write-Wins (LWW)**.
4. **Xác thực & Bảo mật Key Đầu-Cuối (E2EE)**:
   - Endpoint `POST /api/sync` cùng origin (`/api/sync` — khớp sẵn `connect-src 'self'` CSP, không cần nới CSP) xác thực bằng `Authorization: Bearer <SYNC_TOKEN>` đối chiếu với Cloudflare Secret `SYNC_TOKEN` qua phép so sánh hằng thời gian (`crypto.subtle.timingSafeEqual`).
   - Mặc định **không đồng bộ `apiKeys`**. Nếu người dùng bật đồng bộ API key giữa các thiết bị, client **bắt buộc** mã hóa đầu-cuối (`PBKDF2 + AES-GCM`) bằng chính Sync Passphrase trước khi gửi lên D1 (Cloudflare D1 không bao giờ thấy raw API key).

### Hệ quả (Consequences)
- **Tích cực**: Chạy hoàn toàn trên Cloud 24/7 (không cần bật PC, không VPS, \$0), thoát hoàn toàn rủi ro mất dữ liệu iOS Safari 7 ngày (`R-06`), đồng bộ đa thiết bị chỉ trong vài trăm ms.
- **Đánh đổi**: Khi cấu hình lần đầu trên Cloudflare Dashboard, người dùng tạo 1 D1 database và đặt 1 biến secret `SYNC_TOKEN` (có thể tự động hóa migration trong `deploy-web.yml`).
