# 06 — ADR Công nghệ Triển khai & Kiến trúc Deploy (Web + Mobile + Desktop)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-06` |
| **Phiên bản** | `v1.3` *(UX v2: plugin Capacitor mới `@capacitor/app`, `@capacitor/haptics`, `@capacitor-community/keep-awake`; `theme-boot.js`; ngân sách chunk; trước đó `v1.2`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [ADR-001](adr/ADR-001-cross-platform-stack.md) · [ADR-005](adr/ADR-005-optional-cloud-sync-d1.md) · [qa-and-test-spec.md](specs/qa-and-test-spec.md) · [sdlc-and-cicd-spec.md](specs/sdlc-and-cicd-spec.md) · [07-roadmap-and-risk-register.md](07-roadmap-and-risk-register.md) |

Tài liệu này chốt **lựa chọn công nghệ (ADR-001)** tối ưu nhất cho tiêu chí **"deploy cả App & Web nhẹ, nhanh, chính xác"**, kèm ngân sách dung lượng (Bundle Budget), quy trình deploy trên từng nền tảng và cổng CI/CD.

---

## 1. ADR-001: Lựa chọn Stack Đa nền tảng (Cross-Platform Stack Selection)

### Bảng so sánh các phương án thực tế

| Tiêu chí đánh giá | **Phương án 1 (ĐỀ XUẤT): Vite 6 + React 19 + TS + Tailwind v4 + Capacitor + Tauri v2** | Phương án 2: Flutter (Web WASM + Mobile) | Phương án 3: Expo / React Native + RN Web | Phương án 4: Svelte 5 + Capacitor |
| :--- | :--- | :--- | :--- | :--- |
| **Độ nhẹ Web (First Load)** | **Xuất sắc (< 180KB gzipped)**, mở tức thì trên 4G. | Nặng (**2–4MB** WASM / CanvasKit engine). | Trung bình-nặng (~350–600KB+ gzipped). | Tuyệt vời (~140KB gzipped). |
| **Độ nhẹ App Mobile (APK)** | **~6–12MB** (Capacitor dùng WebView hệ thống). | ~18–25MB (nhúng Skia/Impeller). | ~30–50MB (nhúng Hermes + RN runtime). | ~6–12MB. |
| **Xử lý Web Audio 16k/24k & CJK** | **Chuẩn gốc trình duyệt** (`AudioWorklet` + `pinyin-pro` 30KB + `<ruby>` Furigana HTML + chọn/bấm từ mượt). | Phải tự viết bridge Canvas/JS cho Web Audio, chọn chữ / Furigana trên Canvas Web kém tự nhiên. | Web Audio khác hoàn toàn Mobile; vẫn phải viết native audio module + JSI. | Chuẩn gốc trình duyệt, nhưng hệ sinh thái testing/Capacitor nhỏ hơn React. |
| **Deploy cả Web, Mobile, Desktop** | **1 codebase duy nhất**: Cloudflare Pages (Web/PWA) + Capacitor (Android/iOS) + Tauri v2 (Desktop ~6–10MB). | Tốt cho Mobile/Desktop, **yếu cho Web nhẹ**. | Tốt cho Mobile, **yếu cho Web nhẹ & Desktop**. | Tốt, nhưng ít mẫu kiểm thử Playwright/Vitest và thư viện hơn React. |
| **Độ chính xác âm thanh Mobile** | Có `AudioEngineAdapter` viết plugin mỏng Swift/Kotlin cho **hardware AEC + Bluetooth HFP**. | Phải tự viết MethodChannel Swift/Kotlin tương tự. | Phải tự viết Native Module Swift/Kotlin tương tự. | Tương tự Capacitor. |

### Quyết định chính thức (ADR-001)
Chọn **Phương án 1**:
- **Frontend & Shared Core**: `Vite 6` + `React 19` + `TypeScript` + `Tailwind CSS v4` + `Zustand` (quản lý state nhẹ ~3KB).
- **Web / PWA**: Deploy tĩnh trên **Cloudflare Pages** (kèm `vite-plugin-pwa` để cài lên màn hình chính).
- **Mobile App (Android & iOS)**: Bọc chính bản build `dist/` qua **Capacitor 6/7**, bổ sung plugin native nhỏ cho Audio (`AVAudioSession` / `AudioRecord` hardware AEC + Bluetooth) và Secure Storage (`Keychain` / `Keystore`).
- **Desktop App (Tùy chọn ở M3)**: Bọc qua **Tauri v2** (~6–10MB, hỗ trợ Global Hotkey Push-to-Talk).

---

## 2. Bộ Thư viện Cốt lõi & Ngân sách Dung lượng (Bundle Budget)

| Thành phần | Lựa chọn | Kích thước (Gzipped) | Ghi chú tối ưu |
| :--- | :--- | :--- | :--- |
| UI Framework | `react` + `react-dom` (19) | ~45 KB | Code-split theo route/tab Library |
| State & Validation | `zustand` + `zod` (hoặc validator nhẹ) | ~12 KB | State Machine tách biệt khỏi UI |
| Styling | `tailwindcss` v4 | ~8–12 KB | CSS purge tự động, zero runtime |
| Icons | `lucide-react` (tree-shaken) | ~5 KB | Chỉ import icon thực dùng |
| IndexedDB | `idb` | ~1.2 KB | Nhẹ gấp 15x so với thư viện ORM nặng |
| **Gemini Client** | **Thin Raw `WebSocket` + `fetch` Client** | **~4 KB** | **Khuyến nghị thay cho `@google/genai` trên frontend** để cắt ~60–100KB bundle và kiểm soát trực tiếp `BidiGenerateContent`, `sessionResumption`, `goAway` theo đúng chuẩn API v1beta. |
| Tiếng Trung Pinyin | `pinyin-pro` | ~30 KB | **Dynamic `import()`** — chỉ tải khi user chọn Tiếng Trung |
| Tiếng Hàn Romanization | Tự viết bằng TypeScript thuần | ~2 KB | Zero dependency |
| Tiếng Nhật Furigana | Render `{kanji|kana}` sang `<ruby>` | ~0.5 KB | Không nhúng từ điển 17MB |
| Plugin native (Capacitor) | `@capacitor/app`, `@capacitor/haptics`, `@capacitor-community/keep-awake` | 0 (chỉ build `capacitor`) | `import()` động; entry web không chứa `@capacitor` (`UX-XC-40/41/44`) |
| **Tổng Initial Web JS** | **Mục tiêu cứng: `< 180 KB gzipped`** | **~85–110 KB** | Nhẹ hơn mục tiêu tối đa gần 2x |

---

## 3. Chiến lược Triển khai Đa Nền tảng (Deployment Playbook)

### 3.1. Web & PWA + Optional Cloud Sync (100% Cloud, không cần bật PC)
- **Nền tảng**: **Cloudflare Pages** (Free tier: băng thông không giới hạn, HTTPS tự động bắt buộc cho `getUserMedia` / `AudioWorklet`, CDN toàn cầu cực nhanh tại Việt Nam). Nối trực tiếp repo GitHub → tự động build & deploy mỗi khi push, chạy 24/7 không cần bật máy tính.
- **PWA Offline Shell**: `vite-plugin-pwa` (Workbox) cache toàn bộ JS/CSS, bộ ảnh WebP đề thi (< 300KB) và Static JSON Banks (`ScenarioPack`, `ExamPack`) để mở app ngay cả khi mạng yếu.
- **Optional Cloud Sync (`Cloudflare Pages Functions + D1`, [ADR-005](adr/ADR-005-optional-cloud-sync-d1.md))**:
  - Thêm `functions/api/sync.ts` (~100–150 dòng) + `wrangler.toml` + `migrations/0001_create_sync_items.sql` + binding `DB` tới **Cloudflare D1** (`5GB`, `5M reads/ngày` miễn phí, không bao giờ tự pause) và secret `SYNC_TOKEN`.
  - Đồng bộ ngầm metadata text (`sessions`, `mistakes`, `phrasebook`, `settings`, `customScenarios`) giữa PC và điện thoại; không route Live Audio qua Cloudflare và không đẩy WAV lên D1.
- **Cảnh báo ITP của iOS Safari**: Trên trình duyệt Safari iOS thuần, Apple có thể dọn `IndexedDB` nếu không mở trang web trong 7 ngày. Khắc phục bằng 4 lớp: (1) bật **Cloud Sync (D1)** để không bao giờ mất lịch sử, (2) gọi `navigator.storage.persist()` & nhắc **Add to Home Screen (PWA)**, (3) nút **Export JSON** 1 chạm, và (4) ở bản **Capacitor Native (M3)** sử dụng `@capacitor-community/sqlite`.

### 3.2. Android App (Capacitor — Build với `VITE_TARGET=capacitor`, tắt PWA Service Worker)
- Khởi tạo `npx cap add android` từ chính `dist/` đã build.
- **Plugin Capacitor 7 thêm ở UX v2** (chỉ `import()` động trong build `capacitor`, **0 byte** trong entry web — `check:bundle` kiểm): `@capacitor/app@^7.1.2` (nút Back phần cứng: đóng dialog → hỏi xác nhận khi phiên chạy → thoát app, `UX-XC-40`), `@capacitor/haptics@^7.0.5` (rung nhẹ PTT), `@capacitor-community/keep-awake@^7.1.0` (giữ màn hình sáng trong phiên; bản `8` yêu cầu Capacitor `>= 8` nên dùng `7`). Sau khi thêm/đổi phải chạy `npx cap sync android` (và `ios`). `LingoAudioPlugin.openAppSettings()` (Kotlin/Swift) mở trang cài đặt ứng dụng khi quyền micro bị từ chối; `android.adjustMarginsForEdgeToEdge: 'auto'` cho Android 15. *(Chưa build Gradle/Xcode cho các thay đổi native này.)*
- Permissions khai báo trong `AndroidManifest.xml`: `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH_CONNECT`, `INTERNET`.
- **Phát hành**: Build file `.apk` ký bằng keystore cá nhân để cài trực tiếp lên điện thoại (sideload trong 10 giây) hoặc `.aab` nếu đưa lên Google Play. Dung lượng mục tiêu **6–12 MB**.

### 3.3. iOS App (Capacitor)
- Khởi tạo `npx cap add ios`.
- Khai báo `NSMicrophoneUsageDescription` trong `Info.plist` và bản tiếng Việt `ios/App/App/vi.lproj/InfoPlist.strings` (+ `CFBundleLocalizations = [en, vi]`; cần thêm tệp vào target Xcode và `knownRegions` có `vi` — chưa xác minh trên máy).
- Triển khai `LingoAudioPlugin` cấu hình `AVAudioSession.voiceChat` (bắt buộc để dùng hardware AEC và tai nghe AirPods/Bluetooth mượt mà) + lưu API key vào **iOS Keychain**.
- **Phát hành**: Build qua Xcode chạy trực tiếp trên iPhone cá nhân hoặc phát hành qua **TestFlight / App Store**.

### 3.4. Desktop App (Tauri v2 — Tùy chọn Giai đoạn M3)
- Bọc `dist/` bằng Tauri v2 (Linux `.AppImage`/`.deb`, macOS `.dmg`, Windows `.exe`), dung lượng **~6–10 MB**.
- Bổ sung global shortcut (giữ phím tắt Push-to-Talk ngay cả khi đang mở cửa sổ ghi chú khác). Từ UX v2, nếu OS từ chối đăng ký phím, `TauriHotkeyAdapter` báo `onUnavailable` → toast; menu Edit/Quit/About (Rust, cần cho Cmd+C/V trong ô key trên macOS) **hoãn** sau `Gate M3-Device`.

### 3.5. Cổng mở rộng SaaS trong tương lai (Zero Frontend Rewrite)
Hiện tại là app cá nhân BYOK (key nằm trên máy người dùng). Nếu sau này bạn muốn mở rộng thành dịch vụ công cộng cho nhiều người dùng mà **không lộ API key**:
- Chỉ cần deploy thêm **1 Cloudflare Worker duy nhất (~50 dòng code)** làm endpoint `/api/ephemeral-token` để cấp **Ephemeral Token** ngắn hạn của Gemini Live API.
- WebSocket client trên frontend chỉ chuyển URL đích sang `BidiGenerateContentConstrained?access_token=...` (theo [SPEC-API-01](specs/interface-and-protocol-spec.md)); toàn bộ AudioWorklet, UI và logic giữ nguyên 100%.

---

## 4. Quy trình Kiểm thử & CI/CD (Quality Gates)

*(Chi tiết pipeline đầy đủ xem tại [SPEC-OPS-01](specs/sdlc-and-cicd-spec.md).)*

1. **Unit Tests (`Vitest`)**:
   - Kiểm tra thuật toán resample PCM (low-pass + `fractionalPhase`) → 16kHz Int16 + tạo header WAV 44-byte.
   - Kiểm tra thuật toán Hangul Romanization, parser `{kanji|kana}` (React `<ruby>`, zero HTML injection), bộ đếm `TPM Guard`, logic dọn `IndexedDB` FIFO 50MB/15 phiên, `VersionError` fallback, và cơ chế strip `apiKey` khi Export JSON.
2. **E2E & Protocol Tests (`Playwright`)**:
   - Mock `WebSocket` `BidiGenerateContent` và `fetch` REST (Chromium dùng fake media device; WebKit dùng mock `AudioEngineAdapter`) để kiểm tra state machine: `Push-to-Talk`, `barge-in`, `goAway` reconnect, `Exam Sim` timer + Scratchpad, và `429` fallback debrief.
3. **Bundle Size Gate**:
   - Đo tổng `gzip -9` của mọi `<script src>` + `<link rel="modulepreload">` trong `dist/index.html` **không vượt quá 180KB** (gói kịch bản JSON & ảnh `.webp` đặt trong `public/packs/`, fetch theo nhu cầu).
4. **Auto Deploy**:
   - Push lên nhánh `main` → GitHub Actions chạy `typecheck + test + bundle-check` → chạy tùy chọn `npx wrangler d1 migrations apply <D1_DATABASE_NAME> --remote` nếu có `D1_DATABASE_ID` → deploy bản Web/PWA mới lên Cloudflare Pages kèm `_headers` CSP/Cache.

## 5. Ghi chú UX v2 về ngân sách & triển khai (2026-12-09)

- **Ngân sách chunk** (`scripts/check-bundle.mjs`, gzip-9): `StageScreen <= 30 KiB` (`30.720 B`), CSS `<= 20 KiB`, `*Modal-*` `<= 10 KiB`; tổng entry web `< 180 KiB` (mục tiêu UX v2 `159.970 B`). Số đo web khi đóng UX-3: entry `143.826 B`, tổng (kèm `theme-boot.js`) `144.309 B`. Các màn `lazy()` (`ExploreScreen`, `ReviewScreen`, `SetupSheet`, `HomeSpeakingHub`, `ExamStagePanel`, `NavLayer`, `InstallPrompt`, wizard onboarding) và nhiều fragment locale (`src/locales/lazy/*`) nằm ngoài entry.
- **Tài sản tĩnh `'self'`**: `public/theme-boot.js` (CSP `script-src 'self'`, không script inline), `public/audio/exam-beep.wav` (chưa trong `workbox.globPatterns`).
- **PWA**: manifest tách icon `any`/`maskable`, `shortcuts` *Nói ngay*/*Ôn lỗi*; thẻ cài PWA chỉ ở `Idle` (`BR-31`).
