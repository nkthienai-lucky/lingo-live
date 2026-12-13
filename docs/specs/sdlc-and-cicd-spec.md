# Đặc tả Quản lý Vòng đời Sản phẩm (PLM/SDLC), CI/CD, Phát hành & Vận hành

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-OPS-01` |
| **Phiên bản** | `v1.5` *(UX-1.5: ngân sách font `woff2 <= 45 KiB` trong `check-bundle`, chunk `StageScreen` `30 → 31 KiB`, mục tiêu entry đợt `<= 156.000 B`, Lighthouse trên preview trước merge (CLS/LCP so baseline), project mobile chạy thêm `ux-v15-*`, manifest kem, Lighthouse median 5; trước đó `v1.4` UX-1: cổng `check:locales`, ngân sách chunk `check-bundle`, project Playwright mobile, Lighthouse 3 route, `theme-boot.js` tĩnh, manifest tách icon; `v1.3`: `ADR-005`, `Gate M1/M2/M3`, `wrangler.toml`/`migrations/`, `.m4a`, `injectRegister: false` & Workbox `runtimeCaching`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](../00-glossary-and-conventions.md) · [06-tech-stack-and-deployment.md](../06-tech-stack-and-deployment.md) · [07-roadmap-and-risk-register.md](../07-roadmap-and-risk-register.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

---

## 1. Quản lý Vòng đời Sản phẩm (PLM — 7 Giai đoạn)

Vòng đời của **LingoLive** được quản trị xuyên suốt từ lúc chốt đặc tả cho đến khi nâng cấp model AI hoặc ngừng vận hành:

| Giai đoạn | Cột mốc | Hoạt động chính | Tiêu chí chuyển pha (Exit Gate) |
| :--- | :--- | :--- | :--- |
| **1. Discovery & Spec Freeze** | `Pre-M0` | Chuẩn hóa `DOC-00..07`, `SPEC-*`, `ADR-001..005`, rà soát truy vết & phản biện 3 góc độ. | `AUDIT-01` hoàn tất; user duyệt bộ Specs. |
| **2. Technical Spike** | `M0` | Dựng bộ khung Vite/TS/Vitest + Core Audio/WS/REST + `SpikeApp`, xác minh `GET /v1beta/models`, `BidiGenerateContent`, `AudioWorklet` + Turn WAV trên PC & iOS Safari, đo latency Evaluator. | Pass `Gate M0-Auto` & `Gate M0-Live` (`SPEC-QA-01`). |
| **3. Core Build** | `M1` → `M2` | Xây dựng Shared Core + Web/PWA + Optional D1 Sync (`M1`: `EN+ZH`, Roleplay/Coach, TOEIC, D1 Sync `FR-19`; `M2`: 4 ngôn ngữ, A0, Full Exams, BYO, Shadowing). | `M1`: Pass `Gate M1` (`TC-01..23, 26..28, 31, 33, 34, 36, 38, 40..42`); `M2`: Pass `TC-01..42`, Bundle `< 180KB` gzipped. |
| **4. Native Beta** | `M3` | Tích hợp Capacitor Android/iOS (`LingoAudioPlugin`, Keychain/Keystore, SQLite + Filesystem + Mobile D1 Sync), Tauri v2 Desktop (tùy chọn), tính năng nâng cao. | Pass `TC-43..50`, Real-Device BT/Interruption Matrix, Store Compliance (`PrivacyInfo.xcprivacy`, Data Safety, ProGuard rules), APK `< 12MB`. |
| **5. General Availability (GA)** | `v1.0.0+` | Phát hành ổn định đa kênh (Web/PWA + Signed APK/AAB + TestFlight/IPA), chạy CI/CD tự động theo tag. | Zero `P0/P1` bugs; CHANGELOG & Release Notes đầy đủ. |
| **6. Continuous Ops & Model Migration** | Hằng tuần | Giám sát cảnh báo model Google Gemini Live mới/deprecated (`maintenance.yml`), cập nhật preset model ID & JSON Scenario Packs. | Tương thích không gián đoạn khi Google đổi tên hoặc đóng model cũ. |
| **7. Sunset / Data Portability** | Khi ngừng/chuyển | Đảm bảo 100% dữ liệu học tập người dùng xuất được sang `JSON` (`BackupExportPayload`) hoặc `Anki CSV` không khóa cứng nền tảng. | Export/Import kiểm chứng toàn vẹn 100%. |

---

## 2. Quản trị Mã nguồn, Phiên bản (SemVer) & Di trú Dữ liệu

### 2.1. Chiến lược Git & Nhánh (Trunk-Based Development)
- Nhánh `main` **luôn luôn ở trạng thái build được & xanh toàn bộ CI gates**. Cấm push trực tiếp các thay đổi code lớn lên `main`; mọi thay đổi đi qua Pull Request (PR).
- Quy ước đặt tên nhánh ngắn hạn: `feat/<scope>`, `fix/<scope>`, `docs/<scope>`, `perf/<scope>`, `refactor/<scope>`, `spike/<scope>`.
- Quy ước Commit (**Conventional Commits**): `feat:`, `fix:`, `docs:`, `perf:`, `refactor:`, `test:`, `ci:`, `chore:`.
- **Quy tắc Đồng bộ Tài liệu (Docs-Sync Rule)**: Mọi PR làm thay đổi `FR`, `UC`, `BR`, `AppError` (`LL-*`), `AudioEngineAdapter` hoặc `WebSocket/REST Contract` **bắt buộc** cập nhật đồng thời `docs/specs/*` và `docs/PROJECT_STATE.md` trong cùng PR; đồng thời cập nhật `CHANGELOG.md` (mục `[Unreleased]`) cho các PR `feat:` / `fix:` / `perf:`.

### 2.2. Đồng bộ Semantic Versioning (SemVer `MAJOR.MINOR.PATCH`) & Migration `IndexedDB`
- **Web/PWA (`package.json`)**: `X.Y.Z` (kèm commit SHA ngắn `X.Y.Z (<sha>)` hiển thị ở Settings).
- **Android (`android/app/build.gradle`)**: `versionName = "X.Y.Z"`, `versionCode` dùng công thức đơn điệu hỗ trợ RC (với `Y, Z, RC < 100`):
  $$\text{versionCode} = X \times 1{,}000{,}000 + Y \times 10{,}000 + Z \times 100 + \text{RC}$$
  *(Trong đó bản phát hành chính thức GA dùng `RC = 99`, `rc.1` dùng `1`, đảm bảo `v1.0.0-rc.1` < `v1.0.0-rc.2` < `v1.0.0`.)*
- **iOS (`Info.plist` & `project.pbxproj`) & Tauri (`src-tauri/tauri.conf.json` & `Cargo.toml`)**: Đồng bộ đồng thời qua `scripts/sync-version.mjs` trong CI trước `npx cap sync` và `tauri-action`.
- **Chính sách Di trú `IndexedDB` & Chống lỗi `VersionError` khi Rollback**:
  1. Tách riêng `DB_VERSION` (số nguyên của `IndexedDB`) khỏi `BackupExportPayload.schemaVersion`. Thêm trường optional vào object trong store hiện có **không** tăng `DB_VERSION` (`IndexedDB` không ràng buộc schema cho non-indexed fields).
  2. **Pre-Upgrade Backup**: Trước khi gọi `openDB(DB_NAME, TARGET_DB_VERSION)`, kiểm tra version hiện có bằng `indexedDB.open(DB_NAME)` (version-less). Nếu `existingVersion < TARGET_DB_VERSION`, đọc xuất snapshot JSON tạm trên bộ nhớ để user tải dự phòng, gọi `db.close()`, rồi mới mở `TARGET_DB_VERSION`.
  3. **Xử lý `onversionchange` & `onblocked`**: Mọi kết nối DB phải gắn `db.onversionchange = () => db.close()` và báo UI nhắc đóng tab khác nếu gặp `onblocked`.
  4. **Chống `VersionError` khi Rollback Web**: Nếu Cloudflare Pages rollback về bản cũ (`TARGET_DB_VERSION < existingVersion` trên máy user đã chạy bản mới), `openDB()` bắt `DOMException: VersionError`, tự động fallback gọi `indexedDB.open(DB_NAME)` **không truyền version**, kiểm tra đủ các `objectStoreNames` lõi thì chạy bình thường (additive-only); chỉ chặn và hiện nút Export JSON nếu thiếu store bắt buộc.

---

## 3. Kiến trúc CI/CD Đa Nền tảng (5 GitHub Actions Workflows Blueprint)

> Ghi chú triển khai: Các file YAML thực tế trong `.github/workflows/` sẽ được kích hoạt ngay ở đầu `M1` (khi khởi tạo `package.json`), tuân thủ chính xác 5 blueprint dưới đây.

### Workflow 1: `ci.yml` — Kiểm định PR & Nhánh `main`
- **Trigger**: `pull_request` vào `main`, `push` lên `main`.
- **Cấu trúc job (chạy song song)**: `quality` (bước 1–2: docs, packs, locales, lint, format, typecheck), `unit` (bước 3), `bundle` (bước 4), `e2e` (bước 5: ma trận **6 job** — `chromium`, `mobile-chromium`, `webkit` (4 nhóm) và `mobile-webkit` (4 nhóm) chia theo **danh sách file cân bằng thời gian đo được** (nhóm `axe` + các nhóm theo file); bước `node scripts/check-ci-e2e-groups.mjs` trong job `quality` **fail** nếu có spec không thuộc nhóm nào hoặc thuộc nhiều nhóm (với `mobile-webkit` xét các spec khớp `testMatch` `ux-v(2|15)-*`, gồm `ux-v15-visual-snapshots.spec.ts` opt-in); mỗi job tự build và cache trình duyệt Playwright theo `package-lock.json`), `security` (bước 6). Job tổng hợp `ci` ("Validate, Test, Bundle & E2E", `if: always()`) giữ nguyên tên check để branch protection không đổi và **fail** nếu bất kỳ job nào fail/bị huỷ. `concurrency` huỷ run cũ của cùng PR khi có push mới (không huỷ run trên `main`). Thời gian chờ ≈ job chậm nhất (WebKit ~5 phút), thay vì ~25 phút khi E2E chạy nối tiếp trong một job.
- **Deploy**: `deploy-preview` (PR cùng repo) chỉ cần `quality` và chạy song song với E2E; `deploy-web` (production, `main`) cần job tổng hợp `ci` đã xanh.
- **Pipeline**:
  1. **Docs & Schema Gate**: Kiểm tra markdown links (`Broken links: []`), `Doc ID` headers **chỉ áp dụng trên** `docs/[0-9]*.md`, `docs/specs/*.md`, `docs/adr/*.md`, và validate JSON `ScenarioPack`/`ExamPack` bằng `Zod`.
  1b. **Locale Gate (UX-1)**: `npm run check:locales` (`scripts/check-locales.mjs`; cũng chạy trong `deploy-web.yml`): **fail** khi thiếu khóa tĩnh trong `t('…')`, lệch `{{var}}` giữa các locale hoặc lệch khóa với locale khác `vi` (`en` thiếu khóa, dư khóa không phải dạng số nhiều `<key>_one`, hoặc lệch `{{var}}`; `WP-3.9`) — `scripts/check-bundle.mjs` còn kiểm không chuỗi `en` nào nằm trong chunk entry; khóa không dùng chỉ là cảnh báo (baseline `60/573` khi đo ở `WP-1.0`, đa số thuộc khối đóng băng, xóa ở `WP-3.5`). Khóa dựng động bằng template literal trong `t(…)` coi cả tiền tố là "đang dùng"; khóa truyền qua biến do TypeScript (`LocaleKey`) kiểm.
  2. **Static Analysis**: `npm ci`, `eslint`, `prettier --check`, `tsc --noEmit`. ESLint có `no-restricted-syntax` (mức `warn` ở UX-1, nâng `error` ở `WP-3.5`) chặn `JSXText` chứa chữ tiếng Việt trong `src/**/*.tsx` (baseline `246` cảnh báo / `42` file).
  3. **Unit & Contract Tests (`Vitest`)**: Coverage **>= 80%** cho các module lõi trong `src/core/{audio,gemini,scoring,storage}` và `src/adapters/`.
  4. **Build & Bundle Size Gate**:
     - `vite build` (kịch bản & đề thi đặt trong `public/packs/*.json` để `fetch()` theo nhu cầu, không import tĩnh vào bundle).
     - Đo tổng `gzip -9` của mọi `<script src>` + `<link rel="modulepreload">` trong `dist/index.html` **phải `< 180KB`**; kiểm tra từng ảnh trong `public/packs/images/*.webp` **`<= 50KB/file`** (bộ ảnh starter `<= 300KB`) và từng clip HSKK `public/packs/audio/*.m4a` **`<= 40KB/file`**.
     - **Ngân sách theo chunk (UX-1, `scripts/check-bundle.mjs` → `CHUNK_BUDGET_BYTES`)**: in kích thước từng chunk (gzip-9) và **fail** khi chunk `StageScreen` `> 31 KiB` (`31.744 B`; `30 KiB` tới `UX-1.5` — nâng vì chunk dao động `±13 B` chỉ do chuỗi hash), CSS `> 20 KiB`, mỗi chunk `*Modal-*` `> 10 KiB`.
     - **Ngân sách font (UX-1.5, `ADR-006`)**: `check-bundle` cộng mọi `dist/assets/*.woff2` (`findFontBudgetProblems()`/`assertFontBudget()`) và **fail** khi tổng `> 45 KiB` (`FONT_BUDGET_BYTES = 46.080 B`); đo `2026-12-11`: 2 file, `22.744 B`. Font không tính vào entry JS. Mục tiêu entry của đợt `UX-1.5` (kế hoạch, không do script thực thi): `<= 156.000 B` (phán quyết nâng từ `155.000 B` vì baseline thật trước đợt là `154.818 B`); đo cuối đợt `155.376 B`.
     - `public/theme-boot.js` (script pre-paint tĩnh ~`527 B` gzip) được tính là một "entry JS" (CSP `script-src 'self'` cấm script inline nên không dùng `<script>` nội tuyến) — số entry web hiện là `2`. Mục tiêu UX v2 (kế hoạch, **không** do script thực thi): tổng entry web `<= 159.970 B` (`147.682 B` gốc + 12 KiB); ngưỡng cứng của script vẫn `184.320 B`.
  5. **E2E Mock-WS (`Playwright`)**:
     - Chromium dùng `--use-fake-ui-for-media-stream` & `--use-fake-device-for-media-stream`.
     - **Project mobile (UX-1, UX-1.5)**: `mobile-chromium` (Pixel 7, `hasTouch`) và `mobile-webkit` (iPhone 14), chỉ chạy spec khớp `/ux-v(2|15)-.*\.spec\.ts/` (gồm smoke axe `ux-v2-a11y-smoke.spec.ts`, ratchet `serious+critical`, skipped ở `chromium`/`webkit` desktop; và spec chụp ảnh opt-in `ux-v15-visual-snapshots.spec.ts`, luôn skipped khi thiếu `UX_SNAPSHOT=1`). `mobile-webkit` xanh trên CI; cục bộ trên WSL chạy trong Docker `mcr.microsoft.com/playwright:v<phiên bản>-noble` vì thiếu thư viện hệ thống. Baseline axe WebKit trùng Chromium (Home `1`, Library `0`, Settings `0`).
     - WebKit Linux dùng `page.addInitScript()` tiêm mock `AudioEngineAdapter` (vì WebKit headless thiếu fake audio flags); `TC-12` mock `window.isSecureContext = false`.
  6. **Security & Secret Scan**: `npm audit --omit=dev --audit-level=high` (runtime deps) và `gitleaks` (`fetch-depth: 0`, kèm `.gitleaks.toml` chỉ allowlist mock key `AIzaSyTEST_MOCK_KEY_*`).

### Workflow 2: `deploy-web.yml` — Triển khai Web / PWA lên Cloudflare Pages
- **Trigger**: Gọi dạng reusable `workflow_call` (production: `needs: [ci]`; preview: `needs: [quality]`) trong cùng workflow để tránh lỗi `workflow_run` checkout nhầm nhánh; **chặn chạy với PR từ fork** (`github.event.pull_request.head.repo.full_name == github.repository`). Nếu cấu hình `D1_DATABASE_ID` ở Secrets/Vars (tùy chọn Cloud Sync `ADR-005`), khai báo binding tại `wrangler.toml` và SQL trong `migrations/`, chạy thêm `npx wrangler d1 migrations apply <D1_DATABASE_NAME> --remote` trước bước deploy Production.
- **Cấu hình Security & Cache Headers (`public/_headers`) bắt buộc**:
  - Xuất `AudioWorklet` thành file tĩnh trên origin (vd `public/worklets/pcm-processor.js`, không inline `data:`/`blob:`) và dùng `injectRegister: false` cho `vite-plugin-pwa` (đăng ký async sau mount qua `virtual:pwa-register` trong `src/main.tsx` để không sinh `/registerSW.js` chặn LCP); cấu hình Workbox `runtimeCaching` (`StaleWhileRevalidate`) cho `/packs/*` và `/worklets/pcm-processor.js`; không dùng `SharedArrayBuffer` (nên không bật `COEP: require-corp`).
  - **CSP Header**: `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
  - **Permissions & Security**: `Permissions-Policy: microphone=(self)`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (Preview thêm `X-Robots-Tag: noindex`).
  - **Cache Control (Bắt buộc cho Rollback & `BR-31`)**: `/`, `/sw.js`, `/index.html`, `/manifest.webmanifest` → `Cache-Control: no-cache, no-store, must-revalidate`; `/worklets/pcm-processor.js`, `/packs/*` → `Cache-Control: no-cache, must-revalidate`; `/assets/*` → `Cache-Control: public, max-age=31536000, immutable`.
- **Tài sản tĩnh phục vụ `'self'` (UX-1)**: `public/theme-boot.js` (`<script src="/theme-boot.js" defer>`, đặt `data-theme` + `theme-color` trước paint từ `localStorage['lingo.theme.v1']`); manifest `vite.config.ts` có `theme_color`/`background_color` = `#f6f0e4` (= `--bg-canvas` sáng, từ `UX-1.5`; trước là `#090b10` tối) và icon `any` + `maskable` **tách riêng** (`192`/`512`), kèm `public/icons/apple-touch-icon-180.png`. Các PNG này do script dev một lần `scripts/dev/make-apple-icon.mjs` (Playwright Chromium vẽ canvas lên nền lấy từ `icon-512.png`) tạo ra — **không** chạy trong CI.
- **Post-Deploy Gate**: Chạy Lighthouse (`lighthouse@12.8.2`, **median 5 lần/route**, trước là 3 — một lần đo `/` trên runner dùng chung dao động `0,80–1,00`) cho **3 route** `/`, `/?screen=library`, `/?screen=settings`: `categories.accessibility >= 90` ở cả 3 route; `categories.performance >= 90` ở `/` (cổng gốc) và `>= 80` ở hai route tải lười (`library`, `settings`) làm lưới chống hồi quy, vì đo lần đầu ở UX-1 chỉ đạt `0,84–0,88` (chuỗi tải entry → bootstrap → pack → chunk màn hình; kế hoạch `WP-2.8` xử lý tiếp) *(lưu ý Lighthouse 12+ đã bỏ category `pwa`)*, kết hợp Playwright assert `manifest.webmanifest`, icons (`192`, `512`) và `serviceWorker.controller` active. App đọc `?screen=settings` và `?screen=library` (UX-1), nên ba route đo ba màn khác nhau.
- **Lighthouse trên preview trước merge (UX-1.5, `Gate UX-1.5`)**: đợt đổi thị giác/font đo **trước khi merge** trên deploy preview hoặc `npm run preview` + `npx lighthouse@12.8.2` (median 5 lần/route, cùng máy với baseline): `performance >= 0,90` ở `/`, `>= 0,80` ở route lười, `accessibility >= 0,90`; so với baseline trước đợt (commit `b9246d1`) **CLS tăng `<= 0,02`** và **LCP tăng `<= 100 ms`**. Vượt LCP → chuyển `fonts.css` sang `font-display: optional` (sửa test hợp đồng) rồi đo lại (`ADR-006` §3 mục 8). *Lưu ý (đo 2026-12-11)*: throttling mô phỏng (Lantern) tính mọi font ưu tiên `VeryHigh` là chặn render bất kể `font-display`, nên `optional` không giảm LCP mô phỏng. Ghi tải máy (`uptime`) lúc đo; chỉ đo khi load `< 4`. Hai sửa hiệu năng đã áp dụng: `theme-boot.js` nạp bằng `defer` (LCP `3,2 s → 1,95 s` ở `/`) và prefetch chunk nền chỉ chạy sau `load` + 3 s, bỏ qua khi tiết kiệm dữ liệu/2G.

### Workflow 3: `release-mobile.yml` — Đóng gói Capacitor Android & iOS (M3)
- **Trigger**: Push tag `v*-mobile.*` hoặc `v[0-9]*.[0-9]*.[0-9]*` (chỉ chạy job nếu thư mục `android/` hoặc `ios/` đã tồn tại) hoặc `workflow_dispatch`.
- **Chuẩn bị**: Build bằng `VITE_TARGET=capacitor vite build` (tắt đăng ký Service Worker PWA, loại bỏ `sw.js` & `_headers` khỏi `cap sync`) và chạy `scripts/sync-version.mjs`.
- **Android Job (`ubuntu-latest`, JDK 17/21)**: `npx cap sync android` → `./gradlew assembleRelease` (`.apk` sideload) + `./gradlew bundleRelease` (`.aab` Play Store) ký bằng 4 secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) + `SHA256SUMS.txt`.
- **iOS Job (`macos-latest`, CocoaPods/SPM)**: `npx cap sync ios` → nếu có secrets Apple Developer thì archive + upload TestFlight; nếu chưa có signing secrets thì build artifact `.app` cho iOS Simulator (hoặc dự án ký cục bộ qua Xcode), không phát hành `.ipa` unsigned gây hiểu nhầm chạy trực tiếp trên iPhone.

### Workflow 4: `release-desktop.yml` — Đóng gói Tauri v2 Desktop (M3, tùy chọn)
- **Trigger**: Push tag release & kiểm tra trong job `if: vars.ENABLE_DESKTOP_RELEASE == 'true' && hashFiles('src-tauri/tauri.conf.json') != ''`.
- **Matrix**: `ubuntu-latest` (`.AppImage`/`.deb`), `macos-latest` (`.dmg`), `windows-latest` (`.msi`/`.exe`).

### Workflow 5: `maintenance.yml` — Bảo trì & Canary Model Hàng tuần
- **Trigger**: `schedule: cron '0 3 * * 1'` + `workflow_dispatch`.
- **Permissions**: `permissions: { contents: read, issues: write }`.
- **Nhiệm vụ**: Chạy full `npm audit` (gồm devDependencies); nếu cấu hình `GEMINI_CANARY_API_KEY`, kiểm tra `GET /v1beta/models` (qua header `x-goog-api-key`) đối chiếu với preset đang dùng và chỉ mở 1 GitHub Issue cảnh báo nếu **chưa có Issue trùng đang mở** (`R-01`).

---

## 4. Kênh Phát hành, Cập nhật PWA An toàn & Rollback

### 4.1. Các Kênh Phát hành
1. **PR Preview (`*.lingo-live.pages.dev`)**: Tự động sinh cho mỗi PR nội bộ (HTTPS thật để test micro trên iPhone/Android).
2. **Web Production**: Deploy từ `main` sau khi pass toàn bộ CI + Preview test.
3. **Mobile Beta / Sideload**: Từ tag release trên GitHub Releases / TestFlight / Play Internal Testing.

### 4.2. Quy tắc Cập nhật PWA An toàn (`BR-31`)
> **`BR-31` (Safe PWA Update)**: Service Worker **tuyệt đối không** được tự động `skipWaiting()` + `window.location.reload()` khi `SessionState !== 'Idle'`. Nếu có bản Web mới trong lúc người dùng đang nói hoặc đang chấm điểm, UI chỉ hiện thanh thông báo nhỏ *"Đã có bản cập nhật mới — Bấm để tải lại"* khi về `Debrief` hoặc `Idle`. *(Chỉ áp dụng trên Web/PWA; Capacitor Native tắt hoàn toàn Service Worker.)*

### 4.3. Quy trình Rollback Khẩn cấp
- **Web/PWA**: **1-click Instant Rollback** trên Cloudflare Pages trong `< 30 giây` (nhờ `no-cache` trên `index.html` & `sw.js`, kết hợp cơ chế fallback `VersionError` của `IndexedDB` ở §2.2).
- **Mobile App**: Giữ bản `.apk` gắn tag cũ trên GitHub Releases; Play Store dùng Staged Rollout (`20% → 50% → 100%`).

---

## 5. Quan sát Lỗi Không Theo dõi (Zero-Telemetry Local Diagnostics)

Mục `Settings → Diagnostics` cung cấp nút **Xuất Gói Chẩn đoán (`lingo-live-diag-YYYY-MM-DD.json`)**:
- **Những gì ĐƯỢC ghi**: `appVersion` (`X.Y.Z (<sha>)`), nền tảng (`Web`/`Capacitor Android`/`Capacitor iOS`), User-Agent, `AudioContext.sampleRate`, `isSecureContext`, 50 sự kiện state machine gần nhất chỉ gồm `{ timestamp, fromState, toState, httpStatus, wsCloseCode, errorCode, estimatedTpm }` (với `errorCode` là mã `AppError.code` dạng `LL-*`).
- **Chính sách Cắt lọc Bảo mật (Strict Redaction & Self-Check)**:
  - **Cấm tuyệt đối** ghi raw URL (có thể chứa `?key=` từ WebSocket), stack trace chưa scrub, response body của API (có thể echo `systemInstruction` chứa BYO/Mistake Bank), `apiKey`, `SYNC_TOKEN`, `Sync Passphrase`, `transcript`, và `audioBlobs`.
  - Trước khi tạo Blob tải xuống, chạy hàm `scrubSecrets()` thay thế mọi chuỗi khớp `([?&](?:key|access_token)=)[^&\s"']+`, `(Bearer\s+)[A-Za-z0-9\-._~+/]+=*` và `AIza[0-9A-Za-z\-_]{20,}` bằng `[REDACTED]` kèm assertion xác nhận kết quả sạch 100%.
