# Delta WP-3.4 — Nền tảng native, PWA & desktop (UX v2)

Nhánh worktree `claude/agent-a36a02d987410c989` (đã gộp `claude/fervent-cray-9a3hkw` = lane 2.B). Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 3.
ID phủ: UX-DS-17/30 (xác minh), UX-STG-26, UX-STG-11 (phần web/native còn lại), UX-XC-25/28/41/42/44/45/46 (phần web + cấu hình), UX-BM-10/11. §0.5 #1, #2, #14.

## 1. Hành vi đổi

- **Wake lock (`UX-XC-41`)**: `useWakeLock(sessionState)` (gắn trong `StageScreen`) xin màn hình sáng khi `SessionState ∈ {Connecting, SetupPending, Ready, Reconnecting}`, nhả khi sang `Idle/Debrief/Evaluating` hoặc tab ẩn, xin lại khi tab hiện. Bị từ chối (tiết kiệm pin/policy) → một toast `info` nhẹ mỗi phiên, không lỗi; nền tảng không hỗ trợ → im lặng. Web/Tauri dùng `navigator.wakeLock`; Capacitor dùng `@capacitor-community/keep-awake` (`import()` động, chỉ build `capacitor`). Code: `src/adapters/shared/keepAwake.ts`, `src/ui/hooks/useWakeLock.ts`.
- **Haptics (`UX-XC-44`, `UX-BM-10`)**: `lightImpact(enabled, target)` (`src/adapters/shared/haptics.ts`): `hapticsEnabled=false` → không làm gì; Capacitor → `@capacitor/haptics` impact Light (`import()` động); web có `navigator.vibrate` → `vibrate(15)`; không có (iOS web) → nhịp "ấn xuống" thị giác bằng Web Animations API trên nút (bỏ qua khi giảm chuyển động); Tauri không có vibrate → thị giác. `useHoldPttPointer` đọc `hapticsEnabled` (đóng §0.5 #14 phần rung). **Không earcon**: không có cài đặt bật/tắt earcon và không muốn thêm AudioContext dùng chung; nên không phát âm nào (không thể lẫn vào Turn WAV). Earcon tùy chọn (UX-BM-10 vế "earcon") hoãn: cần khóa `uxSettings` mới (thuộc schema `WP-1.0/2.4`) và phải chặn khi `isMicGateOpen()`.
- **`motionPreference` (§0.5 #14)**: đã được nối ở UX-2 (`App.tsx` đặt `data-motion="reduce"`, `tokens.css` phản chiếu `prefers-reduced-motion`); WP-3.4 chỉ đọc lại giá trị đó để tắt nhịp thị giác của haptics và sóng AI theo âm lượng. Không sửa CSS.
- **Sóng AI theo âm lượng thật (`UX-STG-26`, §0.5 #1)**: `AudioEngineAdapter.getOutputLevel?(): number | null` (tùy chọn). `WebAudioEngine` đưa playback qua một `AnalyserNode` (tạo lười, fallback `ctx.destination` nếu context không có `createAnalyser`) và trả RMS 0..1; trả `null` khi không có nguồn Web Audio đang phát hoặc đang dùng đường HTML-audio (Slow Mode 0.85x, giữ cao độ). `WaveformStage` đọc qua `requestAnimationFrame` (không React state theo khung), đẩy `scaleY` vào 7 thanh AI; khi `null`, engine native, hoặc giảm chuyển động → giữ animation CSS cố định như cũ. Trạng thái "AI đang hoàn tất" (`aiFinishing`) vẫn do `selectMicUiState` (UX-2). Không đổi state machine `AiSpeaking → Listening` (`serverTurnComplete && !isPlaying()` +150 ms).
- **Toast đổi thiết bị âm thanh web (§0.5 #2)**: đã được nối ở UX-2 (`WebAudioEngine.onRouteChange` từ `devicechange`, `sessionStore` đẩy toast `uxMic.deviceChanged`; test `tests/adapters/ux-v2-devicechange.test.ts`). WP-3.4 không thêm gì; bản native `NativeCapacitorAudioEngine.onRouteChange` đã có sẵn.
- **Hotkey Tauri (`UX-XC-46`)**: `TauriHotkeyAdapter` gọi `onUnavailable(shortcut)` khi OS từ chối (mặc định `notifyHotkeyUnavailable` → toast `warning` nêu phím, nói rõ Space trong app vẫn dùng được); `useStageShortcuts` cũng báo thay vì `.catch(() => undefined)`. Footer Stage hiện `Ctrl/Cmd+Shift+Space` khi `VITE_TARGET=tauri` (`data-testid="stage-global-hotkey-hint"`).
- **Cảnh báo Bluetooth (`UX-BM-11`)**: `useBluetoothInputWarning(enabled)` đọc nhãn `audioinput` (ưu tiên `deviceId==='default'`) khớp `bluetooth|airpods|hfp|hands-free|beats|buds|wh-1000|wf-1000`, nghe lại `devicechange`. Banner `InlineAlert` trong dock Stage (`bluetooth-input-warning`, bỏ qua được, không hiện ở Exam nghiêm) ghi rõ "chỉ là suy đoán theo tên thiết bị, độ tin cậy trung bình". Nhãn chỉ đọc trong bộ nhớ, không log/lưu. Bản native qua `LingoAudioPlugin` (`FR-18`) chưa làm.
- **Quyền micro (`UX-XC-28`)**: trên build `capacitor`, `LL-AUD-302` luôn coi là "bị từ chối" (Permissions API của WebView không đáng tin) và `MicPttControl` thêm nút "Mở cài đặt ứng dụng" (`mic-open-app-settings-btn`) gọi `LingoAudioPlugin.openAppSettings()` mới: Android `ACTION_APPLICATION_DETAILS_SETTINGS`, iOS `UIApplication.openSettingsURLString`. Chưa biên dịch/kiểm thử native (xem §6).
- **Hộp thoại quyền tiếng Việt (`UX-XC-25`)**: `ios/App/App/vi.lproj/InfoPlist.strings` (`NSMicrophoneUsageDescription` tiếng Việt), `Info.plist` thêm `CFBundleLocalizations = [en, vi]`; `android/app/src/main/res/values-vi/strings.xml` (tên app). Quyền micro Android do hệ điều hành vẽ theo ngôn ngữ máy, không cần chuỗi riêng.
- **Edge-to-edge Android 15 (`UX-XC-42`)**: `capacitor.config.ts` `android.adjustMarginsForEdgeToEdge: 'auto'`. Header/safe-area đã xử lý bằng `--safe-*`/`env()` ở UX-1 (`UX-DS-17`), meta `apple-mobile-web-app-status-bar-style` đã có trong `index.html` (`UX-DS-30`): không sửa thêm, chỉ xác minh trên máy (§6).
- **Gợi ý cài PWA (`UX-XC-45`)**: `captureInstallEvent()` (gọi ở `main.tsx`, web) giữ `beforeinstallprompt`; thẻ `InstallPrompt` (lazy, gắn ở `App`, không gắn ở build native) đếm phiên hoàn tất (vào `Debrief`, `localStorage['lingo.completedSessions.v1']`), chỉ hiện khi `SessionState === 'Idle'`, đã ≥ 2 phiên, chưa cài (`display-mode: standalone`/`navigator.standalone`), và không đang "Để sau" (nhớ 14 ngày, `lingo.installPrompt.snoozedAt.v1`). iOS Safari không có sự kiện: hiện hướng dẫn "Chia sẻ › Thêm vào MH chính". `PwaUpdateBanner` đã có "Để sau" (UX-1) và toast offline-ready đã có ở `main.tsx`; không đổi.
- **Menu Tauri (`UX-XC-46` phần Rust)**: HOÃN sang sau `Gate M3-Device` (đúng "điểm tách"). Chưa sửa `src-tauri/src/**`; macOS cần menu Edit để Cmd+C/V hoạt động trong ô key. Cài đặt đổi phím hotkey cũng chưa làm (cần khóa `uxSettings`).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01`: mục haptics (web vibrate / iOS tín hiệu thị giác / native plugin, tắt trong Cài đặt), wake lock, sóng AI theo âm lượng + trường hợp rơi về animation cố định, banner Bluetooth (heuristic), thẻ cài PWA (điều kiện), footer hotkey Tauri, nút "Mở cài đặt ứng dụng".
- `SPEC-API-01` / cổng âm thanh: `AudioEngineAdapter.getOutputLevel?()`; `LingoAudioPlugin.openAppSettings()` (Kotlin + Swift); `GlobalHotkeyAdapter` báo lỗi đăng ký qua `onUnavailable`.
- `SPEC-FUNC-01` / `BR-31`: thẻ cài PWA chỉ ở `Idle`; không reload.
- `DOC-05` / `docs/adr/ADR-001`: dependency native mới `@capacitor/haptics@^7`, `@capacitor-community/keep-awake@^7` (cả hai chỉ `import()` động trong build `capacitor`; `@capacitor-community/keep-awake@8` yêu cầu Capacitor ≥ 8 nên dùng bản 7).
- `SPEC-ERR-01`: toast `uxPlatform.hotkey.failed` / `uxPlatform.wakeLock.denied` là thông báo, không có mã `LL-*`.
- `CHANGELOG.md`: `feat(platform): giữ màn hình sáng trong phiên, haptics theo nền tảng, sóng AI theo âm lượng thật, cảnh báo mic Bluetooth, gợi ý cài PWA, báo lỗi hotkey Tauri, nút mở cài đặt quyền micro, hộp thoại quyền tiếng Việt`.
- `docs/PROJECT_STATE.md`: ghi menu Tauri và earcon tùy chọn là việc mở; đóng §0.5 #1, #2, #14 (rung).

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất) | Nội dung                                                                                                                           | File                                        |
| :----------- | :--------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------ |
| TC-UX-PLT-01 | `useWakeLock`: đúng 4 trạng thái, nhả ở Debrief/ẩn, xin lại khi hiện, từ chối → 1 toast, không hỗ trợ → im lặng; native keep-awake | `tests/ui/ux-v2-wake-lock.test.ts`          |
| TC-UX-PLT-02 | `lightImpact`: tắt → không gì; vibrate; iOS thị giác; giảm chuyển động; native plugin; không AudioContext                          | `tests/adapters/ux-v2-haptics.test.ts`      |
| TC-UX-PLT-03 | Hotkey Tauri lỗi → toast nêu phím / gọi `onUnavailable`                                                                            | `tests/adapters/ux-v2-tauri-hotkey.test.ts` |
| TC-UX-PLT-04 | Heuristic Bluetooth + `devicechange`                                                                                               | `tests/ui/ux-v2-bluetooth-warning.test.ts`  |
| TC-UX-PLT-05 | Thẻ cài PWA: ≥ 2 phiên, chỉ `Idle`, nhớ "Để sau", gọi `prompt()`                                                                   | `tests/ui/ux-v2-install-prompt.test.tsx`    |
| TC-UX-PLT-06 | Stage: footer hotkey chỉ ở Tauri, banner Bluetooth, wake lock khi `Ready`, nút mở cài đặt chỉ ở Capacitor                          | `tests/ui/ux-v2-stage-platform.test.tsx`    |
| TC-UX-PLT-07 | Sóng AI theo `getOutputLevel` / rơi về animation; `WebAudioEngine.getOutputLevel`                                                  | `tests/ui/ux-v2-ai-output-level.test.tsx`   |

E2E Playwright: chưa viết/chạy (theo chỉ dẫn không chạy Playwright).

## 4. Đo bundle (gzip-9, `check:bundle`)

|                          | Trước (HEAD đã gộp lane B) |                                            Sau |
| :----------------------- | -------------------------: | ---------------------------------------------: |
| Entry web (`index-*.js`) |                  143.168 B | 143.376 B (+208 B; hạn +512 B, trần 159.970 B) |
| `StageScreen` chunk      |                   27.007 B |                          28.408 B (≤ 30.720 B) |
| CSS                      |                   18.059 B |                                       18.079 B |
| Entry capacitor / tauri  |                          — |                          143.265 B / 143.197 B |

`npm run build && npm run check:bundle` xanh cho `web`, `capacitor`, `tauri`. Plugin native không vào entry web. `uxPlatform` chuyển từ fragment eager rỗng sang lazy (`src/locales/lazy/platform.ts`, đổi vài dòng `src/locales/index.ts`).

## 5. File ngoài danh sách sở hữu mà gói buộc phải đụng (người tích hợp rà)

- `src/ui/components/WaveformStage.tsx` (WP-2.1), `src/adapters/web/WebAudioEngine.ts`, `src/core/audio/AudioEngineAdapter.ts`: §0.5 #1 giao phần này cho WP-3.4; sửa nhỏ, tùy chọn, tương thích ngược (mock cũ không có `getOutputLevel`).
- `src/adapters/capacitor/LingoAudioPlugin.ts`, `android/.../LingoAudioPlugin.kt`, `ios/App/App/LingoAudioPlugin.swift`, `ios/App/App/Info.plist`: thêm `openAppSettings` và `CFBundleLocalizations`.
- `src/adapters/tauri/TauriHotkeyAdapter.ts` kéo thêm `toastStore` + locale (nằm trong chunk Stage, không vào entry).
- `package.json`/`package-lock.json`: `@capacitor/haptics@^7.0.5`, `@capacitor-community/keep-awake@^7` (cài được bằng `npm install`).
- Giữ nguyên có chủ ý: `src/state/haptics.ts` (`vibrateShort` của WP-2.1, rung 10 ms cho mở/đóng mic) vẫn chỉ dùng `navigator.vibrate`; nên chuyển qua `lightImpact` ở lượt rà cuối (WP-3.5) để iOS/native cũng được cue.

## 6. Cần thiết bị thật (bổ sung §6 kế hoạch)

- iOS: `vi.lproj/InfoPlist.strings` phải được thêm vào target Xcode (File Inspector › Localization: Vietnamese; `knownRegions` trong `project.pbxproj` chưa có `vi`) rồi kiểm hộp thoại quyền micro tiếng Việt; `openAppSettings` mở đúng "Cài đặt › LingoLive"; wake lock khi Auto-Lock 30 s trong Prep 60 s/4-3-2 180 s và chế độ Tiết kiệm pin (wake lock bị từ chối → thấy toast); WKWebView có `navigator.wakeLock` không; haptics Light qua `@capacitor/haptics`, nhịp thị giác ở iOS Safari/PWA; sóng AI theo âm lượng trên Safari (AnalyserNode sau `AudioContext` tạo trong click).
- Android (12–15, targetSdk 35): `adjustMarginsForEdgeToEdge: 'auto'` — header/bottom bar không chui dưới status/navigation bar và không bị đẩy đôi (kết hợp `env(safe-area-inset-*)`); `openAppSettings` mở trang "Thông tin ứng dụng"; keep-awake native; rung `@capacitor/haptics` so với web `vibrate`; biên dịch Kotlin (`Intent`, `Uri`, `Settings` import mới) — chưa build Gradle trong phiên này.
- Tauri (Windows/macOS/Linux): hotkey bị app khác chiếm → toast; footer hiện đúng; WebKitGTK có `navigator.wakeLock` không; menu Edit/Quit/About (hoãn, sau `Gate M3-Device`).
- Bluetooth (Gate M3-Device): nhãn `enumerateDevices` thật của AirPods/tai nghe HFP trên Chrome Android, Safari iOS, Chrome desktop (có xuất hiện chữ khớp không; `default` có phản ánh thiết bị đang dùng không); độ tin cậy heuristic chưa xác minh.
- PWA: `beforeinstallprompt` trên Chrome Android/desktop, hướng dẫn iOS, thẻ không hiện khi đã cài/đang trong phiên.
- Sóng AI: hình dạng thanh theo giọng thật; đường Slow Mode 0.85x (HTML-audio) rơi về animation cố định; `NativeCapacitorAudioEngine` chưa có `getOutputLevel` (rơi về animation cố định).

## 7. Ghi chú kiểm thử

- `tsc`, `eslint` (0 lỗi; warning tiếng Việt cũ ở file gói khác), `prettier`, `check-locales` (0 thiếu), build + `check:bundle` cho `web/capacitor/tauri` xanh.
- `vitest run --maxWorkers=4`: 1412/1416 xanh; 4 bài UI/âm thanh nặng (`M4CatalogHome`, `ux-v2-app-nav`, `ux-v2-my-content`, `wavEncoder`, tập thay đổi giữa các lần chạy) hết thời gian khi chạy song song; chạy riêng `--maxWorkers=1` thì cả 4 file xanh (36/36). `M4CatalogHome`, `HomeAndVault`, `wavEncoder` cũng đỏ chập chờn trên HEAD đã gộp trước khi có gói này.
