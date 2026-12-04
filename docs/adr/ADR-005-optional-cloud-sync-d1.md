# ADR-005: Đồng bộ Đám mây Tùy chọn bằng Cloudflare Pages Functions + D1

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-005` |
| **Phiên bản** | `v1.1` *(Bổ sung chống clock-skew `server_updated_at`, Single-Tenant fail-closed `503` & PBKDF2 `600_000` E2EE)* |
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
3. **Chiến lược Merge Delta (`LWW` + Tombstone + Chống Clock-Skew)**:
   - Mỗi bản ghi đồng bộ giữ `client_updated_at` (epoch ms dùng cho giải quyết xung đột `LWW` bằng câu lệnh `ON CONFLICT DO UPDATE ... WHERE` nguyên tử trên D1, clamp lệch tương lai tối đa `+5 phút`) tách biệt với `server_updated_at` (mốc cursor tăng đơn điệu phía server để phân trang tối đa 200 bản ghi/lần pull, loại bỏ triệt để rủi ro mất dữ liệu do đồng hồ hai máy lệch nhau) và `deletedAt?: number | null` (soft-delete tombstone).
4. **Xác thực, Single-Tenant & Bảo mật Key Đầu-Cuối (E2EE)**:
   - Mô hình triển khai cá nhân **Single-Tenant** (`1 Cloudflare Pages + D1 = 1 người dùng` bảo vệ bởi `SYNC_TOKEN`), kết nối cùng origin `/api/sync` trên Web (và `CORS` allowlist cho `capacitor://localhost`, `https://localhost`, `tauri://localhost` khi dùng Mobile/Desktop ở `M3`).
   - Server xác thực fail-closed: nếu chưa cấu hình `SYNC_TOKEN` trả `503 SYNC_NOT_CONFIGURED`; khi đối chiếu token bắt buộc băm `SHA-256` hai chuỗi thành 32 bytes trước khi gọi `crypto.subtle.timingSafeEqual` (tránh crash sai độ dài) và chặn mọi payload audio nhị phân hoặc chuỗi raw `AIza...`.
   - `SYNC_TOKEN` chỉ lưu cục bộ trong Store #8 `vaultMeta` (Web) hoặc Keychain/Keystore (Mobile) — không nằm trong `AppSettings`, Backup JSON hay Diagnostic JSON.
   - Mặc định **không đồng bộ `apiKeys`**. Nếu người dùng bật đồng bộ API key giữa các thiết bị, client giải mã local key và mã hóa lại thành gói `encryptedKeyVault` bằng `PBKDF2-HMAC-SHA-256` (`600,000` vòng, `salt` 16B, `iv` 12B, `AES-256-GCM`) từ Sync Passphrase (chỉ giữ trên RAM) trước khi đẩy lên D1.

### Hệ quả (Consequences)
- **Tích cực**: Chạy hoàn toàn trên Cloud 24/7 (không cần bật PC, không VPS, \$0), thoát hoàn toàn rủi ro mất dữ liệu iOS Safari 7 ngày (`R-06`), đồng bộ đa thiết bị chỉ trong vài trăm ms.
- **Đánh đổi**: Khi cấu hình lần đầu trên Cloudflare Dashboard, người dùng tạo 1 D1 database và đặt 1 biến secret `SYNC_TOKEN` (có thể tự động hóa migration trong `deploy-web.yml`).
