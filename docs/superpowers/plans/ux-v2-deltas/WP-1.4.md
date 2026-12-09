# Delta WP-1.4 — Khung App & ErrorSurface (UX v2)

Nhánh `feat/ux-1-foundations`. Chưa commit. Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 1.

## 1. Hành vi đổi

- **`ErrorSurface`** (`src/ui/components/ui/ErrorSurface.tsx`) là bề mặt lỗi duy nhất theo severity: `FATAL` có đường khôi phục → khối chặn (`role="alert"`, không nút đóng); `RECOVERABLE`/`DEGRADED` → banner (đỏ/vàng) đóng được; `INFO` và `LL-DB-601` → pill tự ẩn sau 5 giây. CTA ánh xạ 1-1 với `recoveryAction` qua `onAction(action)`. Mã `LL-*` hiện nhỏ, có nút "Sao chép". `FATAL` + `recoveryAction: 'NONE'` (vd `LL-CNT-702`) vẫn đóng được để UI không bao giờ kẹt. Phát thanh: `assertive` (`role="alert"`) cho `FATAL` và `RECOVERABLE` ngoài phiên; trong phiên (`Connecting/SetupPending/Ready/Reconnecting`) mọi mức trừ `FATAL` là `polite` (`role="status"`). `RELOAD_PWA` ẩn khi phiên đang chạy (`BR-31`).
- **`InlineAlert`** (tone `info|success|warning|danger`, `role` mặc định `alert` chỉ cho `danger`), **`ToastRegion`** (một vùng `aria-live="polite"` luôn gắn ở `App`, tối đa 3 toast, tự ẩn 5s) và **`toastStore`** (`useToastStore.push({tone,message,ttlMs?})`).
- **`formatUiError`**: thông điệp trước, mã sau (`"<thông điệp> (Mã: LL-…)"`); thêm `formatUiErrorParts()` và `resolveErrorMessage()`. Lỗi không phải `AppError` → `errors.generic` (không còn lộ `err.message` thô như "Failed to fetch"). `AppError` có `userMessageVi` ghi đè (khác catalog) giữ nguyên thông điệp ghi đè (đã `scrubSecrets`).
- **Copy lỗi**: `src/locales/vi/err.json` có đủ 51 mã (`err.<domain>.<name>` theo `messageKey` sẵn có), viết lại theo audit 06 §4 (bỏ `SYNC_TOKEN`, `LWW`, `D1`, `WebSocket`, `TPM`, `SQLite`, `IndexedDB`, `WAV`). `ERROR_CATALOG[code].userMessageVi` giờ **đọc từ `err.json`** (một nguồn, không nhân đôi trong bundle); mã, severity, `retryable`, `recoveryAction`, `messageKey` **không đổi**. `LL-DB-606` đổi sang câu trung tính "Không mở được dữ liệu trên máy. Hãy thử lại." nên web không còn thấy "SQLite di động"; fallback khởi tạo adapter vẫn dùng `LL-DB-606` (không thêm mã mới).
- **`App`**: skip link "Bỏ qua tới nội dung chính" (focus `main` của màn); `<nav aria-label="Điều hướng chính">`; `document.title` = `<màn> · LingoLive` (`useDocumentTitle`); header có `padding-top: var(--safe-top, env(safe-area-inset-top))` và đệm trái/phải theo safe-area; pill "Ngoại tuyến" ở header + banner thông tin (`useOnlineStatus`), không chặn điều hướng; `!bootstrapped` → skeleton theo màn (`data-testid="app-boot-skeleton"`), không còn render Home/banner "chưa có key" trước khi dữ liệu nạp; `Suspense` fallback là skeleton theo màn (Library: thanh tab + 3 thẻ, Settings: 3 nhóm, còn lại: hero + 2 thẻ); `lastAppError` hiện qua `ErrorSurface` với CTA (`SWITCH_KEY`/`SELECT_MODEL` mở KeyVault, `EXPORT_BACKUP`/`CONFIGURE_SYNC` sang Settings khi không trong phiên, `OPEN_HTTPS` chuyển sang `https:` khi Idle/Debrief, `RELOAD_PWA` qua `reloadApp()`, còn lại xóa lỗi); khởi tạo thất bại (`!bootstrapped && lastAppError`) hiện khối chặn chỉ có "Thử lại" (nạp lại adapter) thay vì skeleton; `vite:preloadError` → `preventDefault()`, hiện cảnh báo vàng: `Idle/Debrief` đề nghị "Tải lại" (người dùng bấm mới reload), trong phiên chỉ báo phần này tạm chưa tải được và **không** reload (`BR-31`); theme: lắng nghe `matchMedia('(prefers-color-scheme: light)')` khi `theme='system'`, `meta[name=theme-color]` lấy từ `--bg-canvas` đã tính (fallback `#090b10`/`#f6f7fa`), mirror `localStorage['lingo.theme.v1']` (khớp `public/theme-boot.js` của `WP-1.1`); store mặc định `system` trước khi bootstrap **không** ghi đè theme do script pre-paint đặt; prefetch `KeyVaultModal`/`WarmupScreen`/`StageScreen` lúc idle sau bootstrap (bỏ qua khi `saveData`), prefetch `Library`/`Settings` khi hover/focus nút nav.
- **`AppErrorBoundary`**: nút primary (không còn đỏ) "Tải lại ứng dụng" + nút phụ "Về trang chủ"; không còn `<main>` lồng; trong phiên sống chỉ có "Thử lại" (render lại) và câu giải thích, **không** reload (`BR-31`).
- **`PwaUpdateBanner`**: `role="status"` chỉ bọc dòng chữ (không bọc nút), bỏ `truncate`, lỗi `text-xs`, nút cao ≥ 44px, thêm "Để sau" (nhớ trong `sessionStorage['lingo.pwaUpdatePostponed.v1']`). Guard `Idle/Debrief` giữ nguyên.
- **`main.tsx`**: `registerSW({ onOfflineReady })` đẩy toast "Ứng dụng đã sẵn sàng dùng ngoại tuyến." (`UX-XC-45`).
- **File mới ngoài danh sách sở hữu của kế hoạch:** `src/ui/utils/reloadApp.ts` (`canReloadNow()` = `Idle|Debrief`, `reloadApp()`), tách ra để `BR-31` có một chỗ duy nhất và test mock được `location.reload`.

## 2. Mục cần sửa trong tài liệu

- `SPEC-ERR-01`: (a) §2 mô tả `ErrorSurface` (bảng severity → bề mặt, quy tắc `assertive/polite`, mã `LL-*` nhỏ + sao chép); (b) bảng §3 thay cột thông điệp bằng copy mới trong `src/locales/vi/err.json` (nguồn duy nhất; `userMessageVi` đọc từ đó); (c) ghi `LL-DB-606` dùng câu trung tính và là mã fallback khi adapter khởi tạo lỗi trên mọi target; (d) bảng ánh xạ dưới đây.
- `SPEC-UX-01`: mục Thông báo/Lỗi (ErrorSurface, InlineAlert, ToastRegion), mục Điều hướng/Landmark (skip link, `aria-label` nav, tiêu đề trang), mục Offline/PWA ("Để sau", toast offline-ready, `vite:preloadError`), mục Tải (skeleton theo màn), mục Theme (listener OS, mirror `lingo.theme.v1`).
- `DOC-00` (UI Glossary, `UX-XC-21`): thông điệp lỗi dùng "Sao lưu", "Sổ lỗi", "Tải lại", không dùng TPM/WAV/WebSocket/SQLite/D1/LWW/`SYNC_TOKEN` ở copy chính.
- `SPEC-FUNC-01`/`BR-31`: bổ sung `vite:preloadError` và `AppErrorBoundary` cũng tuân thủ (reload chỉ khi `Idle/Debrief`).
- `SPEC-QA-01`: xem §4.

### Bảng ánh xạ lỗi (cho `SPEC-ERR-01`)

Bề mặt thực hiện: **Chặn** = `ErrorSurface` khối `FATAL` · **Banner** = banner đỏ/vàng có CTA · **Pill** = tự ẩn 5s. Bề mặt **Inline** (gắn field/panel) do `WP` sở hữu màn tương ứng dùng `InlineAlert`/`ErrorSurface`; ở đây `ErrorSurface` cho banner toàn cục. CTA của banner toàn cục do `App.handleErrorAction`.

| Mã                |      Sev       | Bề mặt (banner toàn cục)                 | CTA toàn cục              | Ghi chú                                                                                     |
| :---------------- | :------------: | :--------------------------------------- | :------------------------ | :------------------------------------------------------------------------------------------ |
| LL-AUTH-101 / 102 |      REC       | Banner                                   | Đổi API key               | mở KeyVault                                                                                 |
| LL-AUTH-103       |     FATAL      | Chặn                                     | Sao lưu ngay              | sang Settings (cần UI khôi phục, `UX-XC-26`, gói khác)                                      |
| LL-AUTH-104       |      REC       | Banner                                   | Thử lại                   |                                                                                             |
| LL-AUTH-105       |      REC       | Banner (Inline do màn nhập mật khẩu)     | Thử lại                   |                                                                                             |
| LL-NET-201        |      REC       | Banner + pill "Ngoại tuyến"              | Thử lại                   |                                                                                             |
| LL-NET-202 / 203  |      REC       | Banner (Stage: gói `WP-2.1`)             | Thử lại                   |                                                                                             |
| LL-NET-204 / 206  |      REC       | Banner / Inline                          | Thử lại                   |                                                                                             |
| LL-NET-205        |      DEG       | Banner vàng                              | Đổi API key               | `polite`                                                                                    |
| LL-NET-207        |      REC       | Banner                                   | Chọn model khác           | mở KeyVault                                                                                 |
| LL-AUD-301        |     FATAL      | Chặn                                     | Mở bản HTTPS              | chỉ khi `Idle/Debrief`                                                                      |
| LL-AUD-302 / 303  |      REC       | Banner                                   | Tôi đã cấp quyền, thử lại | hướng dẫn theo nền tảng thuộc `WP-2.1`                                                      |
| LL-AUD-304 / 306  |      REC       | Banner                                   | Thử lại                   | gọi lại capture đồng bộ trong click thuộc `WP-2.1`                                          |
| LL-AUD-305        |     FATAL      | Chặn                                     | Tải lại ứng dụng          | CTA ẩn khi phiên chạy (`BR-31`)                                                             |
| LL-AUD-307 / 308  |      INFO      | Pill                                     | —                         |                                                                                             |
| LL-LIVE-401       |      REC       | Banner                                   | Thử lại                   |                                                                                             |
| LL-LIVE-402 / 403 |      INFO      | Pill                                     | —                         | `WP-2.1` có bề mặt riêng trong Stage                                                        |
| LL-LIVE-404       |      REC       | Banner                                   | Đổi API key               |                                                                                             |
| LL-LIVE-405 / 406 |      DEG       | **không hiện** (chỉ ring log)            | —                         | `ErrorSurface` vẫn render nếu bị đẩy vào `lastAppError`; không có đường nào làm vậy hôm nay |
| LL-EVAL-501 / 505 |      INFO      | Pill / trạng thái rỗng Debrief           | —                         |                                                                                             |
| LL-EVAL-502 / 506 |      DEG       | Banner vàng (Debrief: `WP-2.3`)          | Thử lại                   |                                                                                             |
| LL-EVAL-503       |      DEG       | Banner vàng                              | Đổi API key               | "Chấm lại sau {{s}}s" thuộc `WP-2.3`                                                        |
| LL-EVAL-504       |      REC       | Banner                                   | Chọn model khác           |                                                                                             |
| LL-DB-601         |      DEG       | **Pill** (không banner đỏ)               | —                         | tự ẩn 5s, xóa `lastAppError`                                                                |
| LL-DB-602         |      REC       | Banner                                   | Thử lại                   |                                                                                             |
| LL-DB-603         |      REC       | Banner                                   | Sao lưu ngay              |                                                                                             |
| LL-DB-604         |      INFO      | Pill                                     | —                         |                                                                                             |
| LL-DB-605         |      REC       | Banner (Inline ở Import)                 | Sao lưu ngay              |                                                                                             |
| LL-DB-606         |     FATAL      | Chặn khi `!bootstrapped` (chỉ "Thử lại") | Thử lại                   |                                                                                             |
| LL-DB-607         |     FATAL      | Chặn                                     | Sao lưu ngay              |                                                                                             |
| LL-CNT-701        |      REC       | Banner                                   | Thử lại                   |                                                                                             |
| LL-CNT-702        | FATAL (`NONE`) | Banner đóng được (Inline tại thẻ bài)    | —                         | `FATAL`+`NONE` không chặn                                                                   |
| LL-CNT-703        |      DEG       | Inline vàng                              | Thử lại                   |                                                                                             |
| LL-CNT-704        |      REC       | Inline gắn field                         | —                         |                                                                                             |
| LL-CNT-705        |      DEG       | **không hiện**                           | —                         |                                                                                             |
| LL-CNT-706        |      DEG       | Banner vàng (chỉ Idle/Debrief)           | Tải lại ứng dụng          | `BR-31`                                                                                     |
| LL-CNT-707        |      REC       | Inline                                   | —                         |                                                                                             |
| LL-SYNC-801 / 804 |      REC       | Banner (Settings)                        | Mở cài đặt đồng bộ        |                                                                                             |
| LL-SYNC-802       |      DEG       | Banner vàng                              | Thử lại                   |                                                                                             |
| LL-SYNC-803       |      INFO      | Pill                                     | —                         |                                                                                             |
| LL-SYNC-805       |      REC       | Banner                                   | —                         |                                                                                             |

Chưa làm trong gói này (thuộc gói sở hữu màn): đếm lùi "{{s}}s" của 429, "Gửi chẩn đoán", hướng dẫn micro theo nền tảng, khôi phục/backup UI (`UX-XC-26`), điều hướng `#backup`/`#sync` (app chưa có router theo hash/URL; CTA chỉ mở màn Settings).

## 3. Dòng CHANGELOG đề xuất

- `feat: ErrorSurface/InlineAlert/ToastRegion — một bề mặt lỗi theo severity, CTA theo recoveryAction, một vùng aria-live toàn cục (UX-XC-27, UX-XC-29, UX-DS-22)`
- `feat: 51 thông điệp lỗi qua err.* (UI Glossary, bỏ jargon), formatUiError đặt thông điệp trước mã và không lộ message thô (UX-XC-19, UX-XC-30, UX-NAV-48)`
- `feat: skeleton khi khởi động và theo màn, tiêu đề trang, skip link, nav "Điều hướng chính", chỉ báo ngoại tuyến toàn cục, xử lý vite:preloadError an toàn BR-31 (UX-NAV-16, UX-NAV-52, UX-XC-13, UX-XC-33, UX-XC-34)`
- `fix: LL-DB-601 là pill thay vì banner đỏ; LL-DB-606 không còn nói "SQLite di động" trên web (UX-XC-27)`
- `fix: theme theo OS khi chọn Hệ thống, theme-color lấy từ --bg-canvas, header tôn trọng safe-area (UX-DS-10, UX-DS-17)`
- `fix: PwaUpdateBanner không cắt chữ, có "Để sau", toast "Sẵn sàng offline"; AppErrorBoundary dùng nút primary + "Về trang chủ" (UX-DS-26, UX-DS-27, UX-XC-45)`
- `perf: prefetch chunk KeyVault/Warmup/Stage lúc idle và Library/Settings khi hover (UX-XC-37)`

## 4. TC mới (đề xuất ID, đánh số tiếp sau delta `WP-1.0`)

| Đề xuất | Test                                      | Nội dung                                                                                                                                                                                                                                                             |
| :------ | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-58` | `tests/core/ux-v2-error-messages.test.ts` | Mọi `LingoErrorCode` có `err.*`; không jargon; thông điệp trước mã; không lộ `err.message` thô; scrub secrets                                                                                                                                                        |
| `TC-59` | `tests/ui/ux-v2-error-surface.test.tsx`   | FATAL không đóng + CTA; REC banner; DEG vàng `polite`; INFO tự ẩn 5s; `LL-DB-601` pill; `polite` trong phiên; copy mã; `RELOAD_PWA` ẩn khi phiên chạy; InlineAlert; ToastRegion                                                                                      |
| `TC-60` | `tests/ui/ux-v2-app-shell.test.tsx`       | Skeleton khi `!bootstrapped`; `document.title`; skip link; nav label; offline pill/banner; `vite:preloadError` (`BR-31`); theme OS + mirror; lỗi toàn cục qua ErrorSurface; khởi tạo lỗi; `useOnlineStatus`; `AppErrorBoundary`; `PwaUpdateBanner`; `prefetchOnIdle` |

## 5. Số đo

**Bundle (entry JS web, gzip-9, `npm run build && npm run check:bundle`):** đo trên cùng working tree (đã gồm công việc dở của `WP-1.1..1.3`): không có phần của `WP-1.4` `149.437 B` → có `153.874 B` (**+4.437 B ≈ +4,3 KiB**, vượt hạn mức +2,5 KiB ≈ 1,8 KiB; tổng entry web `154.306 B` < trần UX v2 `159.970 B`). Đã cắt từ +6,1 KiB bằng cách: `ERROR_CATALOG.userMessageVi` đọc từ `err.json` (bỏ bản nhân đôi 51 câu, ≈ −1,4 KiB) và bỏ 4 icon lucide mới (nút "Sao chép" dạng chữ, icon `Check` dùng chung). Phân rã còn lại (gzip rời, ước lượng): `ErrorSurface` 1,4 KB, `InlineAlert` 0,7 KB, `ToastRegion` + store 0,8 KB, `uxShell.json` 1,1 KB, phần tăng của `App.tsx` ≈ 1,2 KB (skeleton 3 biến thể, theme listener, preloadError, offline), `AppErrorBoundary`/`PwaUpdateBanner`/`formatUiError` ≈ 0,5 KB, hooks + `prefetch` + `reloadApp` ≈ 0,8 KB (trước dedupe giữa các module). Cần người tích hợp duyệt khoản vượt này: cộng với `WP-1.0` (+0,9 KiB) vẫn còn ≈ 5 KiB dư của §1.6 và `WP-2.8` (−2 KiB) bù. Nếu cần thu thêm: `lazy()` cho `ToastRegion` và biến thể skeleton Library/Settings (≈ −0,6 KiB). Chunk lớn nhất không đổi (Stage ≈ 25 KB, CSS ≈ 17,7 KB).

**`check:locales`:** `671 keys, 0 missing, 0 placeholder mismatches`.

## 6. Test cũ cần cập nhật ở cổng tích hợp (không sửa trong gói này vì ngoài danh sách sở hữu)

1. `tests/locales/ux-v2-fragments.test.ts` (`WP-1.0`): hai ca ("giữ fragment dự trữ rỗng", "573 cặp key→value") sẽ đỏ vì mọi gói thêm khóa vào fragment của mình; `WP-1.4` thêm `uxShell.*`, `err.*` (51 khóa, đổi giá trị `err.cnt.ai_generation_schema_mismatch`). Đề xuất: chuyển ca thứ hai thành "mọi khóa trong snapshot còn tồn tại trừ danh sách khóa đã chủ ý đổi" và bỏ điều kiện rỗng cho fragment đã có chủ.
2. `tests/ui/DebriefAndLibrary.test.tsx`, ca `App.tsx Root Shell › bootstraps from __LINGO_TEST_ADAPTERS__…` (`WP-2.3` sở hữu): sau `localDb.open` được gọi, test bấm `screen.getByTestId('empty-key-vault-cta')` đồng bộ khi `bootstrapped` còn `false`; giờ App hiện skeleton (`UX-NAV-16`) nên cần `await screen.findByTestId('empty-key-vault-cta')`. Không đổi mức khẳng định.
3. `tests/ui/HomeAndVault.test.tsx`, ca `scrubs raw secrets from unexpected sync UI errors…` (`WP-2.8` sở hữu): lỗi `Error('… ?key=AIza…')` giờ hiện `errors.generic` (không lộ message thô, theo `UX-XC-29`); thay `expect(alert.textContent).toContain('[REDACTED]')` bằng `toContain(t('errors.generic'))`, giữ `not.toContain('AIzaSyTEST_MOCK_KEY')`. `CloudSyncSettingsPanel` nên dùng `resolveErrorMessage()` thay `syncError.userMessageVi` (hiện cùng giá trị khi không ghi đè).
4. `tests/ui/M2Features.test.tsx` (`RubyText`): đỏ do `WP-1.1` (`<rp>`), không liên quan gói này.

## 7. Điểm lệch kế hoạch / lưu ý cho gói sau

- **`FATAL` chỉ thay cả màn khi chưa bootstrap.** Sau bootstrap, khối `FATAL` là thẻ nổi bật phía trên màn (không đóng được) để CTA `Sao lưu ngay` còn tới được Settings; tự biến mất khi `lastAppError` bị xóa bởi thao tác thành công.
- **Hash `#backup`/`#sync` chưa có** (chưa có điều hướng theo URL, `WP-2.7`); CTA chỉ mở màn Settings.
- **`AppErrorBoundary` + chunk lỗi:** `React.lazy` nhớ lần tải lỗi, nên "Thử lại" trong phiên chỉ giúp với lỗi render, không với chunk thất bại; người học vẫn giữ phiên, cần `WP-2.7`/gói sau nếu muốn tải lại từng panel.
- `useOnlineStatus` đã sẵn cho `QuickSetupBar` (`WP-2.8`) vô hiệu nút "Bắt đầu" với lý do `LL-NET-201`; `WP-1.4` không sửa Home.
- `err.cnt.ai_generation_schema_mismatch` đổi câu (khác snapshot `WP-1.0`).
- Cần kiểm trên thiết bị: header dưới tai thỏ/status bar (iOS PWA, Capacitor, Android 15), `theme-color` khi đổi OS theme lúc đang mở app, đọc của VoiceOver/TalkBack cho vùng `polite` trong phiên, toast "offline-ready" trên lần cài đầu.
- Chưa làm: gợi ý cài PWA sau 2 phiên (`beforeinstallprompt`, `UX-XC-45` phần còn lại); skeleton có kích thước khớp từng màn thật (hiện là khối ước lượng, đo CLS bằng Lighthouse ở `WP-1.0`).

## 8. Sửa sau review

- **`vite:preloadError` (P1-1):** bỏ `preventDefault()` (Vite nuốt lỗi và `import()` trả `undefined`, làm `lazy()` ném TypeError). Lỗi preload do prefetch nền (`prefetchOnIdle`/`prefetchNow`, đếm bằng `isPrefetchInFlight()` vì sự kiện bắn trước khi promise reject) không bật banner. Lỗi thật từ điều hướng vẫn bật banner `chunk-error` (không reload ngoài `Idle`/`Debrief`, `BR-31`) và lan tới `AppErrorBoundary`. `KeyVaultModal` nay nằm trong `LazyPanelBoundary` (retry tạo lại `lazy()` vì lazy lỗi bị nhớ, và nút Đóng); chunk lỗi chỉ hiện hộp thông báo, không gỡ cả cây. Test cũ khẳng định `defaultPrevented === true` bị đảo thành `false` (đó chính là lỗi).
- **`AppErrorBoundary` trong phiên (P1-2):** thêm nút "Kết thúc phiên" (`uxShell.boundary.endSession`) cạnh "Thử lại" khi không được reload; dùng chung `handleHome`: `resetToIdle()` (đường teardown có sẵn: đóng WS, tắt cổng mic, dừng capture) rồi về Home. Không dùng `endSession()` vì nó chấm điểm và là no-op ở vài trạng thái.
- **CTA lỗi vô tác dụng (P2-3):** `isRecoveryActionAvailable()` (trong `ErrorSurface.tsx`) là nguồn duy nhất cho việc hiện CTA và cho `handleErrorAction`: `RELOAD_PWA`, `OPEN_HTTPS` (cần `http:` và reload được), `EXPORT_BACKUP`/`CONFIGURE_SYNC` (không trong phiên) bị ẩn khi không chạy được; khối FATAL không còn CTA thì hiện nút đóng. `REQUEST_MIC` gọi `adapters.audio.requestPermission()` đồng bộ trong click (user gesture) và chỉ xóa lỗi khi được cấp; thiếu adapter thì chỉ xóa lỗi như cũ.
