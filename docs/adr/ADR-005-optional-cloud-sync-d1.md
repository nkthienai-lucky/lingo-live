# ADR-005: Đồng bộ Đám mây Tùy chọn bằng Cloudflare Pages Functions + D1

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-005` |
| **Phiên bản** | `v1.5` *(2026-12-10: §4.2 triển khai `D-1`=P2 — đồng bộ API key E2EE bằng Sync Passphrase của người dùng, opt-in mặc định tắt, có đường nâng cấp gói cũ; `OD-07` RESOLVED; trước đó `v1.4`: UX-3: §4.1 ghi **hiện trạng `OD-07` (2026-12)** — `OD-07` là *RESOLVED một phần* (copy trung thực đã triển khai, mật mã chờ `D-1`); **không đổi quyết định và không đổi mật mã**; trước đó `v1.3` — UX-2 lượt A: §4 mục 4 ghi nhận copy giao diện đã được sửa cho đúng cơ chế; **không đổi quyết định và không đổi mật mã**; trước đó `v1.2`: thêm "Ghi chú đính chính (2026-12-09)" về nguồn khóa mã hóa `encryptedKeyVault`; trước đó `v1.1`: chống clock-skew `server_updated_at`, Single-Tenant fail-closed `503` & PBKDF2 `600_000`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-10` |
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

---

## 4. Ghi chú đính chính (2026-12-09)

Mục 4 của §3 phía trên (đồng bộ `apiKeys`/`encryptedKeyVault` bằng Sync Passphrase "chỉ giữ trên RAM") **không khớp hoàn toàn với code hiện hành**. Thực tế theo code (đã đọc `functions/api/auth/vault-key.ts`, `functions/_lib/googleAuth.ts`, `src/state/appStore.ts`, `src/adapters/web/CloudSyncAdapter.ts`):

1. **Khóa được dẫn xuất ở server.** `GET /api/auth/vault-key` (cần phiên Google hợp lệ) trả `vaultKey = deriveUserVaultSecret(session.sub, env)`. Hàm này tính HMAC-SHA-256 trên chuỗi `lingo-live-vault-v1:google:<sub>` bằng khóa là SHA-256 của secret chủ (`env.KEY_VAULT_SECRET`, nếu thiếu thì `env.SESSION_SECRET`, nếu thiếu thì `env.GOOGLE_CLIENT_SECRET` kèm hậu tố cố định `:lingo-live-account-vault-v1`), mã hóa base64url. Kết quả **tất định theo user** và không phụ thuộc điều người dùng nhập.
2. **Client dùng chính chuỗi đó làm "passphrase".** `runCloudSync` lấy `vaultKey` khi đã đăng nhập Google và không có passphrase truyền vào, bật `includeApiKeys`, rồi `CloudSyncAdapter` mã hóa danh sách key bằng `PBKDF2-HMAC-SHA-256` (`600.000` vòng) + `AES-256-GCM` thành `encryptedKeyVault` đẩy lên D1. Primitive mã hóa đúng như §3 mục 4, nhưng **bí mật đầu vào không do người dùng nắm giữ**. Trong các lời gọi UI đã đọc, `runCloudSync()` không được gọi kèm passphrase người dùng nhập (`CloudSyncSettingsPanel.tsx:70`); đường truyền passphrase vẫn tồn tại ở mức API (`runCloudSync(passphrase?)`, `syncDelta({ passphrase })`).
3. **Hệ quả.** Bên vận hành Pages (giữ secret ở mục 1) cùng khả năng đọc bản ghi D1 **về nguyên tắc có thể suy ra khóa giải mã** `encryptedKeyVault`. Cơ chế hiện tại **không** phải E2EE bằng passphrase của người dùng và không nên được mô tả như vậy trong UI hay tài liệu. Ghi chú này không khẳng định máy chủ đã từng truy cập hay sẽ truy cập nội dung đó.
4. **Không thay đổi mật mã trong đợt UI/UX v2 (`UX-1`, `UX-2` lượt A).** Không thiết kế lại mật mã; tài liệu `BR-35` (`SPEC-FUNC-01`) có ghi chú tương ứng. **Copy giao diện đã được sửa ở `UX-2` lượt A (`WP-2.4`):** `KeySyncNotice` có 4 trạng thái theo cờ `appStore.googleKeySyncActive` — `native` (app di động chưa có đồng bộ), `local` (*"Đang lưu: chỉ trên máy này"*), `synced` (đã đăng nhập **và** `fetchGoogleAccountVaultSecret()` trả khóa; copy nói khóa mã hóa do máy chủ cấp theo tài khoản Google và vận hành viên máy chủ về nguyên tắc giải mã được; **không** dùng "chỉ lưu cục bộ"/"đầu-cuối"), `pending` (đã đăng nhập, chưa lấy được khóa). Đăng xuất Google cần xác nhận và giữ key cục bộ. Cài đặt có khối *Dữ liệu của bạn đi đâu?* (audio/văn bản đi thẳng máy bạn → Google bằng key của bạn, không qua máy chủ LingoLive). Trạng thái "lệch tài liệu" của §3 mục 4 vẫn **còn** cho tới khi có quyết định `D-1`.
5. **Cần quyết định riêng (`OD-07`, `PLAN-UX-V2` §7 `D-1`).** Đề xuất phương án **passphrase E2EE** (người dùng đặt Sync Passphrase, chỉ giữ trên RAM; PBKDF2 `600.000` + AES-256-GCM như §3 mục 4; máy mới phải nhập passphrase; cần migration giải mã gói cũ bằng `vaultKey` rồi mã hóa lại, và rà soát bảo mật) so với các phương án giữ nguyên-nhưng-nói-thật, bọc khóa lai, hoặc ngừng đồng bộ key. Chưa chọn phương án nào; trạng thái "lệch tài liệu" của mục §3 mục 4 kéo dài cho tới khi có quyết định.

### 4.1. Hiện trạng `OD-07` (2026-12)

- **Trạng thái quyết định:** `OD-07` = *RESOLVED một phần* (`STATE-01` §5): phần **copy trung thực** đã xong và nằm trong sản phẩm; phần **mật mã** (passphrase E2EE hay không) **chưa được quyết định** và chờ chủ sản phẩm (`PLAN-UX-V2` §7 `D-1`, có thể kèm `D-2`). Mục §3 mục 4 của ADR này (Sync Passphrase "chỉ giữ trên RAM") vẫn **lệch** với code cho tới khi có quyết định.
- **Cơ chế thực tế (không đổi):** `vaultKey = deriveUserVaultSecret(session.sub, env)` do server cấp → làm "passphrase" PBKDF2-HMAC-SHA-256 `600.000` vòng + AES-256-GCM → `encryptedKeyVault` trong D1 (§4 mục 1–3). Vận hành viên máy chủ về nguyên tắc giải mã được. **Không phải E2EE.**
- **Giao diện (`UX-2` lượt A, `WP-2.4`; `UX-3`, `WP-3.1`):** `KeySyncNotice` 4 trạng thái (`native`/`local`/`synced`/`pending`) theo `appStore.googleKeySyncActive`; ở `synced` copy nói khóa do máy chủ cấp theo tài khoản; khối *Dữ liệu của bạn đi đâu?* 3 dòng (audio/văn bản đi thẳng tới Google bằng key của người dùng, không qua máy chủ LingoLive; câu chữ free tier chờ duyệt `D-4`). Đăng xuất Google có xác nhận và **giữ** key cục bộ; *Xóa toàn bộ dữ liệu trên máy này* đăng xuất Google trước và **không** xóa bản trên máy chủ.
- **Chưa làm:** công tắc opt-in *"Đồng bộ API key qua tài khoản Google"* mặc định tắt (`UX-NAV-11`, chờ `D-2`; hiện đăng nhập Google là tự đồng bộ key, không có đồng ý riêng); migration sang passphrase; review bảo mật.
- **Phương án chờ chọn (`D-1`):** `P1` giữ nguyên + nói thật (đang áp dụng ngắn hạn), `P2` passphrase E2EE đúng ADR (đề xuất trung hạn), `P3` bọc khóa lai, `P4` ngừng đồng bộ key. Đề xuất của kế hoạch: `P2`, hoặc `P4` nếu không có nguồn lực review bảo mật trong quý — **đây chỉ là đề xuất, chưa phải quyết định.**

### 4.2. Quyết định `D-1` = `P2` (2026-12-10) — đã triển khai

**Quyết định:** đồng bộ API key là **opt-in (mặc định tắt)** và được mã hóa đầu-cuối bằng **Sync Passphrase do người dùng đặt**, đúng §3 mục 4. Giữ tính năng đồng bộ key (chủ sản phẩm không chọn `P4`); không dùng `P3`.

| Thành phần | Hành vi |
| :--- | :--- |
| Khóa | `PBKDF2-HMAC-SHA-256` `600.000` vòng, `salt` 16 B, `iv` 12 B, `AES-256-GCM` từ Sync Passphrase (≥ `12` ký tự). **Passphrase chỉ ở RAM** (`appStore` biến module, `keySyncUnlocked`), mất khi tải lại/đăng xuất/xóa dữ liệu; không vào `AppSettings`, backup, diagnostics, log. |
| Định dạng gói | **Không đổi** (`EncryptedVaultEnvelope` v1, server không đổi). Gói cũ và gói mới giống hệt về cấu trúc; khác nhau ở bí mật đầu vào. |
| Bật (`startKeySync` → `enableKeySync`) | Kéo một lần không passphrase: không có gói trên máy chủ → `create` (đặt passphrase mới, mã hóa lại mọi key và `forceVaultPush`, `updatedAt = max(revision, now)` để thắng LWW); có gói → thử mở bằng `vaultKey` cũ: mở được → `migrate` (đã nhập key cục bộ, đặt passphrase mới rồi ghi đè gói), không mở được → `enter` (nhập passphrase đã đặt ở máy khác; sai → `LL-SYNC-804`, không ghi gì, không đổi cursor). |
| `vaultKey` do server cấp | `GET /api/auth/vault-key` **chỉ còn dùng một lần để đọc gói cũ khi nâng cấp**; không còn dùng để mã hóa. Có thể gỡ endpoint sau khi mọi người dùng đã nâng cấp. |
| Tắt (`disableKeySync`) | Xóa passphrase khỏi RAM, `syncIncludeApiKeys=false`, **giữ** key trên máy. Tùy chọn (mặc định bật) ghi đè bản trên máy chủ bằng **tombstone** (`deletedAt`, payload là phong bì hợp lệ nhưng ngẫu nhiên → ciphertext thật bị thay); các máy khác bỏ phong bì đang chờ passphrase. Nếu ghi đè thất bại thì **không** tắt (tránh trạng thái nửa vời). |
| Khóa lại | Đăng xuất Google / tải lại: `locked` — dữ liệu vẫn đồng bộ, phần key chờ passphrase; mọi key vẫn dùng bình thường trên máy. |
| Rủi ro còn lại | Quên passphrase = không khôi phục được bản đồng bộ (nhập lại key từ Google AI Studio). Client cũ chưa cập nhật không đọc được gói mới (báo `LL-SYNC-804`). Cần review bảo mật độc lập cho `BackupCrypto`/luồng này trước khi gọi là "đã kiểm toán". |

Kiểm thử: `tests/state/ux-v2-key-sync.test.ts`, `tests/ui/ux-v2-key-sync-ui.test.tsx`, `tests/adapters/web/CloudSyncAdapter.test.ts` (hai thiết bị, nâng cấp gói cũ, opt-out qua D1 giả lập chạy `handleSyncRequest` thật).

#### 4.2.1. Hậu kiểm bảo mật (2026-12-10) và các sửa đổi

Một lượt rà soát tự động độc lập (agent đọc code, **không** thay thế kiểm toán của người) đã tìm ra các điểm sau; mỗi điểm được sửa và có test chạy adapter thật + `handleSyncRequest` thật (`tests/state/ux-v2-key-sync-integration.test.ts`):

| # | Mức | Vấn đề | Sửa |
| :-- | :-- | :-- | :-- |
| 1 | Cao | Chế độ `enter` đẩy gói key của máy này lên **trước** khi chứng minh passphrase đúng; passphrase sai/đúng đều có thể ghi đè gói trên máy chủ và `enter` "thành công" với mọi passphrase | `enter` chạy `pushApiKeys:false` trước (sai → `LL-SYNC-804`, không ghi gì); chỉ sau khi xác minh mới hợp nhất key chỉ có ở máy này rồi đẩy một lần |
| 2 | Cao/TB | Đường nâng cấp gói cũ dùng `vaultKey` do máy chủ cấp để **nhập ngầm và thay thế** toàn bộ key cục bộ; máy chủ độc hại có thể cấy key của nó | Xem trước (`vaultDryRun`: chỉ id + nhãn), người dùng xác nhận trong hộp thoại mới nhập; hợp nhất thay vì thay thế. Việc gỡ endpoint legacy vẫn là mục cần làm sau khi mọi người dùng đã nâng cấp |
| 3 | TB | Gói không mở được bằng passphrase trong RAM chặn **toàn bộ** đồng bộ dữ liệu | Đồng bộ nền dùng `lenientVault`: áp dữ liệu + cursor, báo `vaultDecryptFailed`, khóa lại và xin passphrase |
| 4 | TB | Tombstone có thể thua LWW mà máy chủ vẫn trả 200; máy khác đang mở khóa đẩy lại gói vừa xóa | `removeRemoteVault` kiểm `appliedCount`/`conflicts`, thử lại một lần sau mốc của máy chủ, báo lỗi nếu vẫn thua; máy khác nhận `vaultRemoved` thì khóa lại và tắt `syncIncludeApiKeys` |
| 5 | TB/Thấp | Gói là LWW nguyên khối + nhập kiểu thay thế: key chỉ có ở một máy có thể mất; chưa chống phát lại gói cũ | Giảm nhẹ: hợp nhất key cục bộ khi tham gia gói. **Còn mở:** hợp nhất theo `id` mỗi lần đồng bộ và bộ đếm đơn điệu trong plaintext (cần đổi định dạng gói) |
| 6 | Thấp/TB | `create` vs `enter` suy ra từ trạng thái cục bộ | `startKeySync` kéo lại từ đầu (`fullPull`) để quyết định theo máy chủ |
| 7 | Thấp | Sàn passphrase `10` ký tự yếu trước brute-force offline | Nâng lên `12`. **Còn mở:** thước đo độ mạnh, Argon2id/scrypt ở phiên bản gói sau |

Hạn chế đã biết còn lại: hợp nhất theo `id` + chống phát lại (5), xóa passphrase theo thời gian nhàn rỗi, và hash KDF chỉ PBKDF2-SHA-256.

