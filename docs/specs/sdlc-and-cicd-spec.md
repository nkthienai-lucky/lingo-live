# Đặc tả Quản lý Vòng đời Sản phẩm (PLM/SDLC), CI/CD, Phát hành & Vận hành

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-OPS-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](../00-glossary-and-conventions.md) · [06-tech-stack-and-deployment.md](../06-tech-stack-and-deployment.md) · [07-roadmap-and-risk-register.md](../07-roadmap-and-risk-register.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

---

## 1. Quản lý Vòng đời Sản phẩm (PLM — 7 Giai đoạn)

Vòng đời của **LingoLive** được quản trị xuyên suốt từ lúc chốt đặc tả cho đến khi nâng cấp model AI hoặc ngừng vận hành:

| Giai đoạn | Cột mốc | Hoạt động chính | Tiêu chí chuyển pha (Exit Gate) |
| :--- | :--- | :--- | :--- |
| **1. Discovery & Spec Freeze** | `Pre-M0` | Chuẩn hóa `DOC-00..07`, `SPEC-*`, `ADR-001..004`, rà soát truy vết & phản biện độc lập. | `AUDIT-01` hoàn tất; user duyệt bộ Specs. |
| **2. Technical Spike** | `M0` | Xác minh `GET /v1beta/models`, WebSocket `BidiGenerateContent`, `AudioWorklet` + Turn WAV trên PC & iOS Safari, đo latency REST Evaluator. | Pass Gate `M0` (`SPEC-QA-01`). |
| **3. Core Build** | `M1` → `M2` | Xây dựng Shared Core + Web/PWA (M1: 2 ngôn ngữ lõi + Roleplay/Coach/1 Exam; M2: 4 ngôn ngữ + A0 + Full Exams + BYO + Shadowing). | Pass 100% `TC-01..TC-35`, Bundle `< 180KB` gzipped, Cloudflare Pages Prod xanh. |
| **4. Native Beta** | `M3` | Tích hợp Capacitor Android/iOS (`LingoAudioPlugin` hardware AEC + Keychain/Keystore), Tauri v2 Desktop (tùy chọn), tính năng nâng cao (Diary/4-3-2/Debate/Translate). | Pass Real-Device Bluetooth/Call Interruption Matrix; APK `< 12MB`. |
| **5. General Availability (GA)** | `v1.0.0+` | Phát hành ổn định đa kênh (Web/PWA + Signed APK/AAB + TestFlight/IPA), chạy CI/CD tự động theo tag. | Zero `P0/P1` bugs; CHANGELOG & Release Notes đầy đủ. |
| **6. Continuous Ops & Model Migration** | Hằng tuần | Giám sát cảnh báo model Google Gemini Live mới/deprecated (`maintenance.yml`), cập nhật preset model ID & JSON Scenario Packs. | Tương thích không gián đoạn khi Google đổi tên hoặc đóng model cũ. |
| **7. Sunset / Data Portability** | Khi ngừng/chuyển | Đảm bảo 100% dữ liệu học tập người dùng xuất được sang `JSON` (`BackupExportPayload`) hoặc `Anki CSV` không khóa cứng nền tảng. | Export/Import kiểm chứng toàn vẹn 100%. |

---

## 2. Quản trị Mã nguồn, Phiên bản (SemVer) & Di trú Dữ liệu

### 2.1. Chiến lược Git & Nhánh (Trunk-Based Development)
- Nhánh `main` **luôn luôn ở trạng thái build được & xanh toàn bộ CI gates**. Cấm push trực tiếp các thay đổi code lớn lên `main`; mọi thay đổi đi qua Pull Request (PR).
- Quy ước đặt tên nhánh ngắn hạn: `feat/<scope>`, `fix/<scope>`, `docs/<scope>`, `perf/<scope>`, `refactor/<scope>`, `spike/<scope>`.
- Quy ước Commit (**Conventional Commits**): `feat:`, `fix:`, `docs:`, `perf:`, `refactor:`, `test:`, `ci:`, `chore:`.
- **Quy tắc Đồng bộ Tài liệu (Docs-Sync Rule)**: Mọi PR làm thay đổi `FR`, `UC`, `BR`, `AudioEngineAdapter` hoặc `WebSocket/REST Contract` **bắt buộc** cập nhật đồng thời `docs/specs/*` và `CHANGELOG.md` trong cùng PR.

### 2.2. Đồng bộ Semantic Versioning (SemVer `MAJOR.MINOR.PATCH`)
Một bản phát hành tag `vX.Y.Z` đồng bộ phiên bản trên mọi nền tảng:
- **Web/PWA (`package.json`)**: `X.Y.Z` (kèm commit SHA ngắn hiển thị ở footer Settings để dễ báo lỗi).
- **Android (`android/app/build.gradle`)**: `versionName = "X.Y.Z"`, `versionCode` tăng đơn điệu (vd: `X * 10000 + Y * 100 + Z` hoặc số build CI).
- **iOS (`Info.plist`)**: `CFBundleShortVersionString = "X.Y.Z"`, `CFBundleVersion` tăng đơn điệu theo build CI.
- **IndexedDB & Backup Schema (`schemaVersion`)**:
  - Chỉ tăng `schemaVersion` khi cấu trúc `IndexedDB` thay đổi.
  - Ưu tiên tuyệt đối **additive-only migrations** (chỉ thêm trường optional hoặc store mới, không xóa/đổi tên cột đang dùng để không mất lịch sử người học).
  - Nếu buộc phải chạy migration có rủi ro: trước khi nâng cấp `IndexedDB.onupgradeneeded`, app tự động tạo bản chụp `BackupExportPayload` tạm và nhắc người dùng tải file JSON dự phòng.

---

## 3. Kiến trúc CI/CD Đa Nền tảng (5 GitHub Actions Workflows Blueprint)

> Ghi chú triển khai: Các file YAML thực tế trong `.github/workflows/` sẽ được kích hoạt ngay ở đầu `M1` (khi khởi tạo `package.json`), tuân thủ chính xác 5 blueprint dưới đây.

### Workflow 1: `ci.yml` — Kiểm định PR & Nhánh `main`
- **Trigger**: `pull_request` vào `main`, `push` lên `main`.
- **Pipeline tuần tự & song song**:
  1. **Docs & Schema Gate**: Chạy script kiểm tra toàn bộ markdown links (`Broken links: []`), `Doc ID` headers, và validate JSON của `ScenarioPack`/`ExamPack` bằng `Zod`.
  2. **Static Analysis**: `npm ci`, `eslint`, `prettier --check`, `tsc --noEmit`.
  3. **Unit & Contract Tests (`Vitest`)**: Yêu cầu coverage **>= 80%** cho các module lõi `src/audio/`, `src/gemini/`, `src/scoring/`, `src/storage/`.
  4. **Build & Bundle Size Gate**: Chạy `vite build`, kiểm tra kích thước initial JS chunk **< 180KB gzipped** và thư mục ảnh starter **< 300KB**; fail build nếu vượt trần.
  5. **E2E Mock-WS (`Playwright`)**: Chạy trên Chromium & WebKit với WebSocket/REST giả lập cho các ca `TC-01..TC-35` (Push-to-Talk, Barge-in, Exam Prep/Speak timer, `429` fallback, Export an toàn key).
  6. **Security & Secret Scan**: `npm audit --audit-level=high` và `gitleaks` (chặn tuyệt đối nếu vô tình commit Gemini API key `AIza...` vào repo).

### Workflow 2: `deploy-web.yml` — Triển khai Web / PWA lên Cloudflare Pages
- **Trigger**: Thành công của `ci.yml` trên PR (deploy **Preview URL** HTTPS riêng để mở test micro ngay trên iPhone/Android thật) và trên `main` (deploy **Production**).
- **Cấu hình Security Headers (`public/_headers`) bắt buộc**:
  - `Content-Security-Policy`: Giới hạn `connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com` (chống script lạ tuồn API key ra ngoài).
  - `Permissions-Policy`: `microphone=(self)` (chỉ cho chính origin sử dụng mic).
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
  - *(Lưu ý kỹ thuật khi cấu hình CSP cho `AudioWorklet` & PWA)*: `script-src 'self'` và `worker-src 'self' blob:` để `AudioWorklet.addModule()` (khi Vite inline hoặc tách file) và Service Worker Workbox chạy không bị trình duyệt chặn.
- **Post-Deploy Gate**: Chạy Lighthouse CI kiểm tra điểm PWA & Performance (`>= 90`).

### Workflow 3: `release-mobile.yml` — Đóng gói Capacitor Android & iOS
- **Trigger**: Push Git tag `v*.*.*` hoặc `workflow_dispatch`.
- **Android Job (`ubuntu-latest`)**:
  - `vite build` → `npx cap sync android` → `./gradlew assembleRelease` (tạo `.apk` sideload có ký số từ GitHub Secrets `ANDROID_KEYSTORE_BASE64`) và `./gradlew bundleRelease` (tạo `.aab` cho Google Play).
  - Tạo checksum `SHA256SUMS.txt` và đính kèm lên GitHub Release.
- **iOS Job (`macos-latest`)**:
  - `vite build` → `npx cap sync ios` → `xcodebuild archive` / `Fastlane`.
  - Nếu có Apple Developer Secrets (`APPSTORE_CONNECT_API_KEY`, certificate) → đẩy thẳng **TestFlight**; nếu chưa có tài khoản trả phí → xuất unsigned/dev `.ipa` artifact để cài thử cục bộ.

### Workflow 4: `release-desktop.yml` — Đóng gói Tauri v2 Desktop (M3, tùy chọn)
- **Trigger**: Tag `v*.*.*` khi bật cờ desktop.
- **Matrix**: `ubuntu-latest` (`.AppImage`/`.deb`), `macos-latest` (`.dmg`), `windows-latest` (`.msi`/`.exe`), đính kèm GitHub Release.

### Workflow 5: `maintenance.yml` — Bảo trì & Canary Model Hàng tuần
- **Trigger**: `schedule: cron '0 3 * * 1'` (03:00 UTC mỗi thứ Hai) + `workflow_dispatch`.
- **Nhiệm vụ**:
  1. Kiểm tra lỗ hổng npm dependencies (`npm audit`).
  2. *(Tùy chọn nếu cấu hình `CANARY_GEMINI_KEY` ở GitHub Secrets)*: Gọi `GET /v1beta/models` đối chiếu danh sách `bidiGenerateContent` hiện hành so với preset trong app; tự động mở GitHub Issue cảnh báo nếu Google thông báo sắp đóng hoặc đổi tên một model Live đang dùng (xử lý sớm rủi ro `R-01`).

---

## 4. Kênh Phát hành, Cập nhật PWA An toàn & Rollback

### 4.1. Các Kênh Phát hành (Release Channels)
1. **PR Preview (`*.lingo-live.pages.dev`)**: Tự động sinh cho mỗi PR, chạy HTTPS thật để test audio trên iPhone/Android trước khi gộp.
2. **Web Production**: Deploy từ `main` sau khi pass toàn bộ CI + Preview test.
3. **Mobile Beta / Sideload**: Từ tag `vX.Y.Z-rc.N` hoặc `vX.Y.Z` trên GitHub Releases / TestFlight / Play Internal Testing.

### 4.2. Quy tắc Cập nhật PWA An toàn (`BR-31`)
> **`BR-31` (Safe PWA Update)**: Service Worker **tuyệt đối không** được tự động `skipWaiting()` + `window.location.reload()` khi `SessionState !== 'Idle'`. Nếu có phiên bản Web mới trong lúc người dùng đang nói (`Ready`) hoặc đang chấm điểm (`Evaluating`), UI chỉ hiển thị thanh thông báo nhỏ *"Đã có bản cập nhật mới — Bấm để tải lại sau khi kết thúc buổi học"* ở màn hình `Debrief` hoặc `Idle`.

### 4.3. Quy trình Rollback Khẩn cấp
- **Web/PWA**: Thực hiện **1-click Instant Rollback** trên Cloudflare Pages về deployment liền trước trong `< 30 giây` (không cần rebuild).
- **Mobile App**: Giữ nguyên các bản `.apk` gắn tag cũ trên GitHub Releases để cài lùi ngay nếu bản mới lỗi plugin native; trên Play Store sử dụng Staged Rollout (`20% → 50% → 100%`) để dừng phát hành tức thì nếu crash rate tăng.
- **Dữ liệu Local (`IndexedDB`)**: Vì tuân thủ quy tắc *additive-only migrations*, bản code cũ sau khi rollback vẫn đọc được dữ liệu bình thường mà không crash.

---

## 5. Quan sát Lỗi Không Theo dõi (Zero-Telemetry Local Diagnostics)

Vì LingoLive là ứng dụng riêng tư 100% Local-First (không gửi telemetry về server), khi người dùng gặp lỗi khó tái hiện trên iPhone/Android (vd rè Bluetooth, lỗi WS `1006`, `429`), mục `Settings → Diagnostics` cung cấp nút **Xuất Gói Chẩn đoán (`lingo-live-diag-YYYY-MM-DD.json`)**:
- **Những gì ĐƯỢC ghi vào file chẩn đoán**: Phiên bản app (`X.Y.Z`), nền tảng (`Web`/`Capacitor Android`/`Capacitor iOS`), User-Agent, `AudioContext.sampleRate`, trạng thái `isSecureContext`, 50 sự kiện state machine gần nhất (timestamp + WS close code + HTTP status + ước lượng TPM).
- **Những gì BỊ CẮT BỎ TUYỆT ĐỐI (Privacy Redaction)**: `apiKey`, toàn bộ nội dung `transcript`, `mistakes`, `phrasebook`, và dữ liệu `audioBlobs`.
