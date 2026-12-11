# Kế hoạch Triển khai UI/UX v2 — LingoLive (`PLAN-UX-V2`)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `PLAN-UX-V2` |
| **Phiên bản** | `v1.3` *(chèn đợt nền **`UX-1.5`** "Sticker ấm" + engine hành trình (`SPEC-UX-VIS-01`, kế hoạch `PLAN-UX-VIS-01`, `OD-12`) — dự kiến giữa lượt 2.A và 2.B nhưng thực tế gộp **sau** `UX-2` lượt B/`UX-3` (`M5`); thêm `WP-2.9` (card chặng, gói tiếp nối sau đợt này), tách `WP-3.3` → `WP-3.3a/b`, thêm `WP-3.10` (Checkpoint), đổi cỡ `WP-3.5`; cột `UX-1.5` ở §1.3; cờ `JOURNEY_CHECKPOINT_ENABLED`; chunk `StageScreen` `31 KiB`; trước đó `v1.2` — đã gộp delta `WP-1.0..3.4` vào tài liệu chính ở cả 3 cổng; mọi mục còn tồn đọng (§0.5, §6, §7 và phần "Hoãn" của các delta) được phân loại A/B/C trong `ux-v2-deltas/OPEN-ITEMS.md` — đầu vào của `WP-3.5`; trước đó `v1.1`: thêm §0.5 "Tồn đọng chuyển đợt sau" sau `UX-2` lượt A; nội dung gói không đổi)* |
| **Trạng thái** | `DRAFT` — sẵn sàng giao cho agent thực thi theo đợt |
| **Ngày** | `2026-12-09` |
| **Commit gốc** | `293818e` (`main`, đã gồm `UX-0` = `HF-01..08` tại `4381c29`) |
| **Đầu vào** | [SPEC-UX-V2](../specs/2026-12-09-ui-ux-overhaul-design.md) · 7 báo cáo audit: [01](../specs/ui-ux-audit/01-design-system-foundations.md) · [02](../specs/ui-ux-audit/02-navigation-home-library-settings.md) · [03](../specs/ui-ux-audit/03-live-stage-session.md) · [04](../specs/ui-ux-audit/04-exam-and-drill-modes.md) · [05](../specs/ui-ux-audit/05-debrief-progress-retention.md) · [06](../specs/ui-ux-audit/06-cross-cutting-a11y-i18n-platform.md) · [07](../specs/ui-ux-audit/07-benchmark-and-patterns.md) |
| **Bất biến** | [AGENTS.md](../../../AGENTS.md) §2 · [PROJECT_STATE.md](../../PROJECT_STATE.md) |

> **Dành cho agent thực thi:** dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans`, mỗi gói một worktree riêng (`superpowers:using-git-worktrees`), TDD bắt buộc (`superpowers:test-driven-development`), xác minh trước khi báo xong (`superpowers:verification-before-completion`). **Không** dùng Opus để thực thi.

---

## 0. Bối cảnh, quyết định đã chốt và giả định

### 0.1. Quyết định sản phẩm đã chốt (không hỏi lại)

| OD | Quyết định | Hệ quả trong kế hoạch |
| :-- | :--- | :--- |
| `OD-04` | **Có** "nói thử không cần key" (Warm-up + tự thu + nghe lại, chạy local) | `WP-3.1` |
| `OD-05` | **Có** IA 4 tab: Nói · Khám phá · Ôn tập · Cài đặt | `WP-2.7` |
| `OD-06` | Mẹo tiếng Việt của mode Pronunciation với A0 **chỉ hiển thị chữ trên UI**, không vào audio (khớp `BR-08`) | `WP-2.6` |
| `OD-07` | **Không** thiết kế lại mật mã Sync trong đợt này. Chỉ sửa copy UI cho đúng cơ chế thật (server cấp `vaultKey` tất định theo user, `functions/api/auth/vault-key.ts` → `deriveUserVaultSecret(session.sub, env)`) và ghi chú sửa `ADR-005`/`BR-35` cho đúng sự thật. Phương án passphrase E2EE nằm ở §7 | `WP-2.4` + §7 |
| `OD-08` | Đã xong (`UX-0` đã merge) | Chỉ còn tồn đọng (a)–(f) bên dưới |

### 0.2. Đối chiếu `HF-01..08` với audit (bằng chứng: `git show 4381c29`)

| HF | Đã làm (theo diff) | ID xử lý **hoàn toàn** | ID xử lý **một phần** → phần còn lại nằm ở gói |
| :-- | :--- | :--- | :--- |
| `HF-01` | `getEvaluationTrustLevel`/`getTrustedBandDisplay` (`evaluationHelpers.ts`); Hero ẩn band khi `placeholder`/`unscored`, nhãn "Ước lượng"; Coaching báo "chưa có dữ liệu" thay vì "không lỗi"; banner WAV đã dọn; History & bảng chart dùng trust level | `UX-DBF-01`, `UX-DBF-02`, `UX-DBF-03`, `UX-DBF-04`, `UX-NAV-39` | — (vòng điểm ước lượng vẫn dùng `estimateRingProgressPct` → `UX-DBF-06` ở `WP-2.3`) |
| `HF-02` | `SettingsBackupPanel.tsx` (xuất/nhập/chẩn đoán, bỏ key mặc định, có passphrase khi kèm key, xem trước số bản ghi), `settingsFocusSection` | `UX-XC-26` | `UX-NAV-42`: thiếu mốc "Sao lưu lần cuối" → `WP-2.4` |
| `HF-03` | Ô `settings-model-override` (`GeminiApiKeyPanel.tsx:412-426`) | — | `UX-NAV-43`: chưa hiển thị/chọn model Evaluator/Translate đã khám phá → `WP-2.4` |
| `HF-04` | `selectMicUiState.ts` dùng `shouldMicGateBeOpen`; `MicPttControl` + `useStageShortcuts` đọc selector; trạng thái `ai_speaking`, `exam_recording`; Retell QA hands-free; pause Diary/4-3-2 dưới PTT | `UX-STG-03`, `UX-STG-24` | `UX-STG-01` (nút "Ngắt lời" vẫn tách rời, `min-h-10`, chưa là hành động chính của mic) và `UX-STG-02` (`WaveformStage` chưa đọc selector) → `WP-2.1` |
| `HF-05` | Dock mic là hàng cuối không overlay, `100dvh`, nút Chậm/Phụ đề qua `leftSlot/rightSlot`, `--stage-dock-h` | — | `UX-STG-04` (chưa có Turn Pill, waveform vẫn chiếm chỗ) → `WP-2.1`; `UX-STG-05` (chưa có nút Gợi ý + menu `⋯` trong dock) → `WP-2.5`; `UX-STG-06` (sheet vẫn không phải dialog, nút đóng 36px) → `WP-2.2` |
| `HF-06` | Exam: transcript không `order-first`, `max-h-[28vh]` | — | `UX-MODE-01` (chưa PhaseBar sticky, chưa ẩn transcript ở strict) → `WP-2.5`; `UX-STG-28` → `WP-2.5` |
| `HF-07` | Che lượt truyện ở mọi pha Retell qua `storyTurnCount` | — | `UX-MODE-17`: tồn đọng (a) → `WP-2.2` |
| `HF-08` | Token `--state-success-solid`/`--on-success` cho KeyVault | — | `UX-DS-01`: `StudyPathPanel.tsx:412` còn `bg-[var(--state-success)] text-white` (tồn đọng (e)) → `WP-1.1` |

### 0.3. Tồn đọng `UX-0` bắt buộc

| # | Tồn đọng | Bằng chứng | Gói |
| :-- | :--- | :--- | :--- |
| (a) | Retell: `storyTurnCount` chỉ đếm lượt AI **đã commit**; nếu bấm "Bắt đầu kể lại" khi truyện còn phát, `startRetellSpeakingOps` gọi `flushPlayback()` nhưng không commit `aiDraftText` → lượt truyện commit muộn bị coi là lượt Q&A và **lộ chữ** | `retellRunner.ts:361-370` (đếm `prev.turns`), `commitAiDraftTurn` trong `sessionStateOps.ts` (được gọi từ `liveEventHandler.ts:197,353,1042,1113`) | `WP-2.2` |
| (b) | Nhận diện `placeholder` dựa trên so khớp chuỗi `TEXT_FALLBACK_NOTES_VI` → đổi copy là hỏng; cần cờ lưu bền, trường **tùy chọn**, tương thích ngược | `evaluationHelpers.ts` (`getEvaluationTrustLevel`) | `WP-1.0` |
| (c) | Nút Back Android/PWA + lịch sử điều hướng | grep `popstate\|pushState` trong `src/` = 0 | `WP-2.7` |
| (d) | Khôi phục Tap-to-Toggle PTT, ngưỡng VAD, quản lý BYO, `CustomLanguageModal` vào Cài đặt | `CustomLanguageModal` chỉ tự tham chiếu; `a11yTapToTogglePtt`/`vadSilenceMs` có trong `types.ts:125-126` nhưng không có setter UI | `WP-2.4` |
| (e) | `StudyPathPanel.tsx:412` chữ trắng trên `--state-success` (1,92:1 dark) | đọc trực tiếp dòng 412 | `WP-1.1` |
| (f) | Mọi mục còn lại trong audit | §3 Bảng phủ | toàn kế hoạch |

**Trạng thái sau `UX-2` lượt A (2026-12-09):** (a) **sửa một phần** — trường hợp bấm *Bắt đầu kể lại* khi truyện còn stream đã sửa (`TC-70`), chunk đến muộn *sau* `finishRetellSpeakingOps` vẫn thành lượt Q&A (§0.5 #12); (b) **xong ở `UX-1`**; (d) **xong ở `WP-2.4`** (Tap-to-Toggle ở nhóm *Trợ năng*, ngưỡng im lặng ở *Luyện nói*, BYO + `CustomLanguageModal` ở *Nội dung của tôi*); (c), (e), (f) không đổi.

### 0.4. Giả định (ghi rõ, agent kiểm lại ở bước TDD đầu tiên)

1. **Bundle gốc:** entry JS web `147.682 B` gzip-9 (số đo trong commit `4381c29`; ≈144,2 KiB), trần cứng `184.320 B` (`scripts/check-bundle.mjs:15`). Trần UI v2 = gốc + 12 KiB = **`159.970 B`**. `App.tsx` import tĩnh `HomeScreen`, `appStore`, `sessionStore`, `PwaUpdateBanner`, `AppErrorBoundary`, `locales` (`App.tsx:1-28`) → mọi thứ các file này import sẽ vào entry; các màn còn lại đã `lazy()`.
2. **Zod v4** trong `src/core/storage/schemas.ts` không dùng `.strict()`/`.passthrough()` (grep = 0) → mặc định **lược bỏ khóa lạ khi parse**. Hệ quả: trường tùy chọn mới phải được thêm vào schema, nếu không sẽ bị xóa khi Import/Sync; bản app cũ đọc bản ghi mới chỉ bỏ qua trường mới (tương thích ngược). Không cần nâng version IndexedDB.
3. **SRS cho lỗi đã tồn tại** ở tầng core: `MISTAKE_SRS_INTERVAL_DAYS = [1,3,7,21]`, `isMistakeDue`, `MistakeEntry.dueAt` (`MistakeBankManager.ts:14-36`, `types.ts:367`); `PhrasebookEntry.dueAt` cũng có (`types.ts:386`). Phần còn thiếu chủ yếu là UI.
4. Nút đăng nhập Google trên native **đã bị vô hiệu** (`CloudSyncSettingsPanel.tsx:223`, `isNonWebTarget`) → `UX-XC-48` chỉ còn phần copy giải thích.
5. Không có thư viện xử lý ảnh trong `node_modules` (không `sharp`/`jimp`). Icon 180px (`UX-DS-30`) tạo bằng Playwright Chromium (vẽ `icon-512.png` lên canvas rồi chụp) qua script dev một lần; nếu môi trường không chạy được Chromium thì ghi vào delta và để lại cho người.
6. Playwright Chromium chạy được (commit `293818e` báo `20/20` PASS).

### 0.5. Tồn đọng chuyển đợt sau (ghi nhận sau `UX-2` lượt A, từ delta `WP-2.1..2.4` và đọc code)

Mục dưới đây **chưa làm hoặc chỉ làm mức tối thiểu**; không mục nào đổi hành vi bất biến của `AGENTS.md` §2. Nguồn: delta (`ux-v2-deltas/WP-2.x.md`) và kiểm lại bằng code khi nêu "đọc code".

| # | Mục (ID audit) | Hiện trạng | Nhận ở |
| :-: | :--- | :--- | :--- |
| 1 | `UX-STG-26` sóng AI theo âm lượng thật; phần native của `UX-STG-11` (*Mở cài đặt*, `devicechange` native) | Chưa làm; `WebAudioEngine.ts`/`ports.ts` không sửa ở `WP-2.1` | `WP-3.4` |
| 2 | Toast đổi thiết bị âm thanh (`UX-XC-28` phần web) | **Chưa nối dây trên web**: toast chỉ chạy với adapter phát `onRouteChange`; adapter web chưa phát sự kiện này từ `devicechange` | `WP-3.4` |
| 3 | `UX-STG-25` `aria-label` cố định "Micro" | Không làm: `aria-label` vẫn là nhãn trạng thái vì `M4SpeakingModes.test.tsx`, `M2Features` và nhãn E2E dựa vào nó. Đã bỏ `aria-pressed` ở Hands-Free, thêm `aria-describedby` và `Enter` PTT | `WP-2.6` (sửa test) rồi đổi nhãn |
| 4 | `UX-STG-20` pinyin dạng `<ruby>` theo từ; chạm-giữ/double-tap tra từ ở mức 1–2; thu header pane còn 1 dòng `32px`, đưa mức transcript vào menu `⋯` (`UX-STG-21` phần bố cục) | Chưa làm; mức 1–3 vẫn token hóa từng từ; chỉ ẩn mức *Phiên âm* chết ở EN | `WP-3.5` / đợt sau |
| 5 | `UX-BM-12` **mức transcript mặc định theo band** | Chưa làm (nằm ở `sessionStore`/`appStore`, ngoài file sở hữu của `WP-2.2`); mới có bản dịch VI gập theo band | Chưa gán (đề xuất `WP-2.8`) |
| 6 | `UX-XC-01` "chỉ đọc khi AI audio không phát" | Chưa làm: lượt AI chốt tại `turnComplete` (có thể còn phát nốt) nên `role="log"` vẫn `polite`; người dùng SR có `srAnnouncements = off` | `WP-2.1` (thêm cờ nếu cần) |
| 7 | `StageContextRail` (`UX-STG-29`) và dọn `<CoachRecastSpotlight />` render hai lần trong `StageScreen` | Component có, **chưa gắn**; lỗi render đôi có từ trước | `WP-2.5` |
| 8 | `UX-DBF-05`, `UX-DBF-08` (*Cách tính*, gom cảnh báo) | Mức tối thiểu: không biểu đồ so sánh, không bảng điều kiện đầy đủ; chip thứ 2+ hạ vào *Cách tính* | `WP-3.3` |
| 9 | `UX-BM-05` trích dẫn bằng chứng + nút ▶ nghe đúng câu | Chưa làm | Đề xuất `WP-3.3` |
| 10 | `plan_primary` của Next Best Action | Study Path chưa nạp ở Debrief nên luôn `null`; retry drill cố định `mode: 'pronunciation'` | Đề xuất `WP-3.3` |
| 11 | **Race `Evaluating` ↔ phiên mới** | `sessionStore` chưa chặn `startSession`/`viewPastSession`/`resetToIdle` khi `Evaluating`: Home mở được lúc chấm nền, bấm *Bắt đầu* ở Home tăng `activeRuntimeSeq` và vứt kết quả chấm. Mới chặn ở CTA của Debrief (`canStartDebriefSession`). Library/Settings vẫn khóa khi `Evaluating` | `sessionStore` thuộc `WP-2.1`; người tích hợp quyết định nhận ở cổng 2 |
| 12 | Tồn đọng (a) phần còn lại | Chunk transcript đến muộn **sau** `finishRetellSpeakingOps` (pha `qa`) vẫn thành lượt Q&A; cần cờ runtime ở `sessionTypes` (file thuộc `WP-2.1`) | Chưa gán |
| 13 | `UX-NAV-49` bố cục trang con, sidebar nhóm, ô lọc khi `> 25` mục; `UX-NAV-11` công tắc opt-in đồng bộ key | Chưa làm (Cài đặt hiện là 1 trang cuộn có 8 nhóm); `UX-NAV-11` chờ `D-2` (§7) | `WP-3.5` / `D-2` |
| 14 | `hapticsEnabled`, `motionPreference`, `drillTimeExtension` | **Đã đóng (2026-12-11, `WP-1.5-0`)**: sửa trong lượt review 2.A trước khi merge PR `#3` (`WP-2.4` §9 P2-f). Đọc code: `motionPreference` → `data-motion` trên `<html>` (`App.tsx`), `hapticsEnabled` → `src/state/haptics.ts` (`sessionStore`), `drillTimeExtension` → `src/state/drillTime.ts` (Nhật ký, 4-3-2; không áp Exam `BR-05`). Còn lại: Shadowing/Retell/Pronunciation chưa có đồng hồ giãn | `WP-2.6` (phần còn lại) |
| 15 | Test đỏ do hành vi mới, thuộc chủ sở hữu khác | **Đã đóng (2026-12-11, `WP-1.5-0`)**: người tích hợp sửa trước khi merge PR `#3` (`4576066`); CI `#48345769248` xanh; đo lại cục bộ Vitest `119` file / `1.219` test PASS | — |
| 16 | Dọn khóa locale và chuỗi cứng | Khóa cũ không dùng: `stageMic.aiSpeakingMicClosed/aiSpeakingSub`, `shortcuts.escape`, `screens.stage.activeClock`, `components.debriefScoreCard.textFallbackBanner` (xóa ở `WP-3.5`); còn 13 cảnh báo `no-restricted-syntax` ở mã Debrief có từ trước (`DebriefCoachingSection`, `DebriefDiagnosticsGrid`, `DebriefModeSummary`) và 4 chuỗi cứng ở `WordLookupModal` | `WP-3.5` |
| 17 | E2E mobile mới | **Đã đóng (2026-12-11, `WP-1.5-0`)**: CI của PR `#3` (`#48345769248`) chạy `chromium`, `webkit`, `mobile-chromium`, `mobile-webkit` và xanh; cục bộ lúc merge Chromium + `mobile-chromium` `38` passed | — |
| 18a | Thiết bị thật — **audio/mic** (`SPEC-QA-01` §3 mục *UX-2 lượt A*, phần âm thanh) | Chưa làm, **làm ngay** (không phụ thuộc thị giác): *Bật lại micro* sau khi rút tai nghe (resume `AudioContext` trong click), PTT/chen lời giữ `300ms`, Hands-Free không thu lại vùng live, rút/cắm Bluetooth giữa phiên (`LL-AUD-306` → khôi phục), đổi Rảnh tay↔PTT giữa phiên, quyền micro `denied` (Chrome Android), mic im khi gõ ô *Bí từ?* với bàn phím ảo, loa ngoài Hands-Free: *Nghe mẫu* không kích Turn WAV/`UserSpeaking`; VoiceOver/TalkBack đọc `role="log"` chỉ lượt đã chốt | Trước khi đóng `Gate UX-2.A-Device` |
| 18b | Thiết bị thật — **thị giác + safe-area** (`SPEC-QA-01` §3 mục *UX-2 lượt A*, phần bố cục) | Dời **sau `Gate UX-1.5`** vì token/viền sticker đổi hình ảnh: layout `360×640` (Pill + mic trong màn đầu), safe-area notch/thanh home, `:focus-visible` sau chạm, thanh sóng `rAF` và `content-visibility` trên máy yếu (transcript `30+` lượt ZH/JA), Debrief mobile đầu màn, công tắc/radio Cài đặt với VoiceOver/TalkBack. **Thêm từ `Gate UX-1.5`**: iOS PWA standalone với `apple-mobile-web-app-status-bar-style=black` trên nền kem mặc định (cân nhắc `default`), nháy sáng khi boot với người dùng tối, Nunito/`Nunito Fallback` trên iOS/Android (Android không có Arial), viền `--accent-strong` của `SegmentedControl` trên Stage, Bóng ngủ ở màn trống | Sau `Gate UX-1.5` (nay mở) |

---

## 1. Tóm tắt & nguyên tắc chia đợt

### 1.1. Tổng quan

| Đợt | Giai đoạn spec | Lượt | Gói (song song tối đa 4) | Mục tiêu |
| :-- | :--- | :--- | :--- | :--- |
| **1** | `UX-1` Nền tảng | 1.0 (tuần tự) → 1.A | `WP-1.0` → `WP-1.1`, `WP-1.2`, `WP-1.3`, `WP-1.4` | Hạ tầng (i18n fragment, axe, viewport mobile, hợp đồng dữ liệu), token v2, primitive, overlay, ErrorSurface |
| **1.5** | **`UX-1.5`** Nền thị giác & hành trình (`SPEC-UX-VIS-01`, kế hoạch [`PLAN-UX-VIS-01`](2026-12-11-ux-1.5-visual-foundation.md)) — chèn sau 2.A, trước 2.B | `WP-1.5-0` (tài liệu) → `WP-1.5a1` → (`WP-1.5a2` ∥ `WP-1.5a3` ∥ `WP-1.5c`) → `WP-1.5b` → `Gate UX-1.5` | `WP-1.5a1`, `WP-1.5a2`, `WP-1.5a3`, `WP-1.5b`, `WP-1.5c` | Token v3 sáng mặc định + Nunito + hợp đồng class sticker; quét màu cứng; primitive v3 (`Highlight`, `XpBar`, `StageTrack`, prop opt-in); linh vật Bóng; engine XP/chặng + mốc hành trình + `xpAwarded`. **Không đổi bố cục, chưa có UI hành trình** |
| **2** | `UX-2` Trải nghiệm lõi | 2.A → **`UX-1.5`** → 2.B (tuần tự) | 2.A: `WP-2.1`, `WP-2.2`, `WP-2.3`, `WP-2.4` · 2.B: `WP-2.5`, `WP-2.6`, `WP-2.7`, `WP-2.8`, **`WP-2.9`** | Stage v2 + Mic/Turn, Transcript, Debrief v2, Settings v2 · ModeShell/Exam, Drill, IA 4 tab + Back, Home v2 theo phong cách sticker, card chặng |
| **3** | `UX-3` Khác biệt hóa & nền tảng | 3.A → 3.5 (tuần tự) | `WP-3.1`, `WP-3.2`, `WP-3.3a`, `WP-3.3b`, `WP-3.4`, `WP-3.10` → `WP-3.5` | First-run + nói thử không key (+ Bóng đang nghe), vòng ôn lỗi, tiến độ & động lực, XP ở Debrief + bản đồ chặng, Checkpoint, native/PWA; quét cuối (+ sticker các bề mặt còn lại) |

**Tổng: 26 gói** (trước `v1.2`: 18): 18 gói gốc + 5 gói `UX-1.5` (`WP-1.5a1`, `a2`, `a3`, `b`, `c`; `WP-1.5-0` chỉ là điều kiện tiên quyết tài liệu) + `WP-2.9` + `WP-3.3b` (tách từ `WP-3.3`) + `WP-3.10`. Gói tuần tự: `WP-1.0`, `WP-1.5a1`, `WP-3.5`. Đợt 2 chia 2 lượt; lượt 2.B nay có 5 gói nên `WP-2.9` chạy sau `WP-2.8` (cùng sở hữu Home) để không quá 4 gói cùng lúc.

> **Thứ tự thực tế (ghi khi gộp `main`, `v1.3`, 2026-12-11):** `UX-1.5` được lên kế hoạch chèn giữa lượt 2.A và 2.B (`OD-12`), nhưng `UX-2` lượt B (`WP-2.5..2.8`) và `UX-3` (`WP-3.1..3.5`, cùng các gói bổ sung `WP-3.6..3.9` của `main`: mục hoãn của `WP-3.5`, mục `A` của `OPEN-ITEMS`, *Nghe thử* giọng AI, bản dịch tiếng Anh) đã vào `main` **trước**; `UX-1.5` gộp **sau** chúng và quét lớp v3 (chữ `--on-accent` trên nền accent, chỉ báo `--accent-strong`) lên các thành phần mới đó. Gói Checkpoint của `UX-1.5` (soạn là `WP-3.6`) đổi số thành **`WP-3.10`** vì `main` đã dùng `WP-3.6..3.9`. Các gói hành trình còn lại — `WP-2.9` (card chặng), `WP-3.3b` (XP ở Debrief), `WP-3.10` (Checkpoint) và phần sticker cho màn của `WP-3.5` — là **gói tiếp nối sau đợt này**; đồ thị §4.1 giữ nguyên như bản kế hoạch.

### 1.2. Nguyên tắc chia gói

1. **Sở hữu file rời nhau trong cùng lượt.** Mỗi gói liệt kê file/thư mục sở hữu (kể cả test). Gói không được sửa file không thuộc mình; cần thay đổi ở file khác thì ghi vào delta (mục 1.5) để gói sở hữu ở lượt sau làm, hoặc người tích hợp xử lý ở cổng.
2. **Ưu tiên file mới.** Test mới đặt ở file mới (`tests/**/ux-v2-*.test.ts(x)`, `tests/e2e/ux-v2-*.spec.ts`). Chỉ gói sở hữu được sửa file test có sẵn (bảng 1.3).
3. **Không gói nào được làm vỡ `data-testid` hoặc chuỗi hiển thị mà E2E hiện có dựa vào**, trừ khi gói đó sở hữu spec E2E tương ứng trong lượt và sửa trong cùng PR.
4. **TDD:** mỗi gói bắt đầu bằng test tái hiện lỗi/hành vi (đã nêu cụ thể ở §2), thấy đỏ rồi mới sửa.
5. **A11y là tiêu chí nghiệm thu** (WCAG 2.2 AA): mỗi gói UI thêm ít nhất một kiểm tra axe (Vitest `axe-core` hoặc `tests/e2e/helpers/axe.ts`) cho phần mình đổi; không tăng số vi phạm `serious/critical`.
6. **Bất biến `AGENTS.md` §2 không đổi:** không đổi state machine (`WaitingAI`/"AI đang hoàn tất" chỉ là trạng thái **hiển thị**), không `MediaRecorder`, `AudioContext` tạo đồng bộ trong click handler, worklet tĩnh `'self'`, gate `setupComplete`, `AiSpeaking → Listening` chỉ khi `serverTurnComplete && !isPlaying()` (+150ms), không `dangerouslySetInnerHTML`, không webfont CJK, không log `apiKey`/transcript/URL `?key=`, không reload khi `SessionState ∉ {Idle, Debrief}` (`BR-31`).
7. **Mỗi gói ≤ cỡ một agent Sonnet.** Gói ghi "M+ (cận L)" có **điểm tách** định sẵn: nếu agent ước lượng vượt, dừng ở điểm tách, ghi delta, phần còn lại chuyển sang gói được chỉ định.

### 1.3. File chia sẻ và quy tắc sở hữu theo lượt

| File chia sẻ | 1.0 | 1.A | 2.A | UX-1.5 | 2.B | 3.A | 3.5 |
| :--- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `src/locales/vi.json` → tách thành `src/locales/vi/*.json` | `WP-1.0` (tách) | xem 1.4 | xem 1.4 | `WP-1.5a1` (tạo `uxVisual.json`, `uxJourney.json`) | xem 1.4 | xem 1.4 | `WP-3.5` |
| `src/locales/index.ts` | `WP-1.0` | — | — | `WP-1.5a1` | — | — | `WP-3.5` |
| `src/state/appStore.ts` | `WP-1.0` (chỉ default settings) | — (cấm) | `WP-2.4` | `WP-1.5a1` (mặc định `theme` + migrate một lần) → `WP-1.5c` (mặc định + mốc `self`) | `WP-2.7` | — (cấm; dùng store mới) | `WP-3.5` |
| `src/state/sessionStore.ts`, `sessionTypes.ts`, `sessionStateOps.ts`, `liveEventHandler.ts` | `WP-1.0` (hợp đồng) | — (cấm) | `WP-2.1` | `WP-1.5c` (chỉ hook placement; không đụng #11) | `WP-2.6` | — (cấm) | `WP-3.5` |
| `src/core/storage/types.ts`, `schemas.ts`, `settingsSync.ts`, `BackupCrypto.ts` | `WP-1.0` | — | `WP-2.3` | `WP-1.5c` (`settingsSync.ts` cũng `WP-1.5a1`: mặc định `theme`) | `WP-2.5` | `WP-3.2` | `WP-3.5` |
| `src/core/gemini/PromptBuilder.ts` | — | — | — | — | `WP-2.6` | `WP-3.2` (không dùng; để trống) | — |
| `src/App.tsx` | — | `WP-1.4` | `WP-2.3` (chỉ khóa điều hướng khi `Evaluating`) | `WP-1.5a1` (chỉ `CANVAS_FALLBACK` + phản chiếu theme) | `WP-2.7` | `WP-3.4` | `WP-3.5` |
| `src/ui/screens/StageScreen.tsx` | — | — | `WP-2.1` | — (chỉ đổi màu qua token) | `WP-2.5` | `WP-3.4` | `WP-3.5` |
| `src/ui/screens/HomeScreen.tsx` | — | — | — | — | `WP-2.8` | `WP-3.1` | `WP-3.5` |
| `src/ui/styles/tokens.css`, `index.html` | `WP-1.0` (không) | `WP-1.1` | — (cấm; cần CSS mới thì dùng class Tailwind/biến có sẵn) | `WP-1.5a1` (cả `public/theme-boot.js`, CSS font) — sau đợt **khóa lại** cho lượt B (chỉ gắn class đã định nghĩa) | — | — | `WP-3.5` |
| `vite.config.ts` | — | `WP-1.1` (manifest) | — | `WP-1.5a1` (manifest + `globPatterns` `woff2`) | `WP-2.7` (manifest `shortcuts`) | — | — |
| `package.json`, `package-lock.json` | `WP-1.0` | — | — | — (font lấy bằng `npm pack`, không đổi) | `WP-2.7` (`@capacitor/app`) | `WP-3.4` | — |
| `playwright.config.ts`, `eslint.config.js`, `scripts/check-bundle.mjs`, `.github/workflows/*` | `WP-1.0` | — | — | `WP-1.5-0` (`testMatch` mobile `ux-v(2\|15)-`) · `WP-1.5a1` (`check-bundle` font) · `WP-1.5c` (chunk `StageScreen` `31 KiB`) | — | — | `WP-3.5` |
| `src/ui/utils/languageHelpers.ts` | — | — | `WP-2.2` | — | `WP-2.6` | — | — |
| `src/ui/components/GeminiApiKeyPanel.tsx`, `KeyVaultModal.tsx` | — | — | `WP-2.4` | `WP-1.5a2` (chỉ class màu) | — | `WP-3.1` | — |
| `src/ui/components/TranscriptPane.tsx` | — | — | `WP-2.2` | — (dùng `SegmentedControl` accent của `WP-1.5a3`) | — | — | `WP-3.5` |
| `src/ui/components/debrief/*`, `DebriefScoreCard.tsx`, `DebriefScreen.tsx` | — | — | `WP-2.3` | `WP-1.5a2` (chỉ class màu, `DebriefDiagnosticsGrid`) | — | `WP-3.2` (Coaching, Diagnostics) · `WP-3.3` (HeroCard, DebriefScreen) | — |
| `src/ui/components/m4/HomeSpeakingHub.tsx` | — | — | — | `WP-1.5a2` (chỉ class màu) | `WP-2.8` | `WP-3.3` | — |
| `src/ui/components/MicPttControl.tsx`, `src/ui/hooks/useStageShortcuts.ts`, `useHoldPttPointer.ts` | — | — | `WP-2.1` | — | — | `WP-3.4` | — |
| `src/ui/components/TpmGuardMeter.tsx` | — | — | `WP-2.1` | — | — | `WP-3.1` | — |
| E2E có sẵn: `m1-core-flows.spec.ts` | — | — | `WP-2.4` | — | `WP-2.7` | `WP-3.1` | `WP-3.5` |
| E2E có sẵn: `m2-full-flows.spec.ts` | — | — | — | — | `WP-2.5` | — | `WP-3.5` |
| E2E có sẵn: `m3-advanced-modes.spec.ts`, `m4-speaking-modes.spec.ts` | — | — | — | — | `WP-2.6` | — | `WP-3.5` |
| E2E có sẵn: `m4-catalog-speaking.spec.ts` | — | — | — | — | `WP-2.8` | — | `WP-3.5` |
| E2E có sẵn: `m4-decision-engine.spec.ts` | — | — | `WP-2.3` | — | — | — | `WP-3.5` |
| `tests/ui` có sẵn | — | `ContrastTokens` → 1.1 | `StageScreen`, `MicPttControlState`, `StageShortcutsMicUi` → 2.1 · `RetellStoryMask` → 2.2 · `DebriefTrust`, `DebriefAndLibrary` → 2.3 · `SettingsRecovery` → 2.4 | `ContrastTokens`, `ux-v2-tokens-contract`, `ux-v2-app-shell`, `DebriefAndLibrary` → 1.5a1 · `ux-v2-primitives` → 1.5a3 (chỉ thêm) | `M4SpeakingModes`, `M2Features` → 2.6 · `HomeAndVault`, `M4CatalogHome` → 2.8 | — | `WP-3.5` |
| `tests/state` có sẵn | `evaluationTrust`, `selectMicUiState` → 1.0 | — | `sessionStore`, `selectMicUiState` → 2.1 | — | `m4Runners`, `sessionStore` → 2.6 | — | — |
| Tài liệu dùng chung (`docs/specs/*`, `CHANGELOG.md`, `PROJECT_STATE.md`, ADR) | **Không gói nào sửa trực tiếp.** Mỗi gói viết delta (1.5); người tích hợp gộp ở cổng | | | | | Người tích hợp ở `Gate UX-1.5` (Task 12) | `WP-3.5` |

**Sở hữu riêng của `UX-1.5`** (file mới hoặc chỉ đợt này đụng): `src/ui/components/ui/*` (`SegmentedControl`, `ErrorSurface`, `EmptyState` slot, `Highlight`, `XpBar`, `StageTrack` mới) → `WP-1.5a3`; 34 file `.tsx` ngoài `components/ui/` có `text-white`/accent (chỉ class màu) + `tests/ui/ux-v15-color-guard.test.ts` → `WP-1.5a2`; `src/ui/components/mascot/*` (mới) + markup màn trống `MistakeBankPanel`/`PhrasebookPanel` → `WP-1.5b`; `src/core/scoring/xpProgress.ts`, `modeFamily.ts`, `src/core/languages/bandCefrFloor.ts`, `BackupCrypto.ts`, `evaluationRunner.ts` (chỉ ghi `xpAwarded`), `placementRunner.ts` → `WP-1.5c`; `scripts/contrast-pairs.json` → `WP-1.5a1`.

### 1.4. Quy tắc i18n (file chia sẻ `vi.json`)

- `WP-1.0` tách `src/locales/vi.json` thành `src/locales/vi/<namespace>.json` theo khóa cấp 1 hiện có (`settingsRecovery`, `retellMask`, `app`, `nav`, `screens`, `components`, `stageMic`, `shortcuts`, `exam`, `errors`, `debriefTrust`, `err`) và **tạo sẵn** fragment rỗng `{}` cho mọi gói: `uxOverlay` (1.2), `uxPrimitives` (1.3), `uxShell` (1.4), `uxMic` (2.1), `uxStage` (2.2), `uxDebrief` (2.3), `uxSettings` (2.4), `uxMode` (2.5), `uxDrill` (2.6), `uxNav` (2.7), `uxHome` (2.8), `uxOnboarding` (3.1), `uxReview` (3.2), `uxProgress` (3.3), `uxPlatform` (3.4). `src/locales/index.ts` import tĩnh tất cả và gộp thành một object; kiểu `LocaleKey` vẫn sinh tự động; số byte gzip của entry không đổi đáng kể.
- **Mỗi gói chỉ thêm khóa vào fragment của mình.** Fragment cũ (`screens`, `components`, `errors`, `app`…) **đóng băng** trong các đợt: muốn đổi câu chữ thì tạo khóa mới ở namespace gói và chuyển component sang khóa mới; khóa cũ bị `check-locales` báo "không dùng" và được xóa ở `WP-3.5`. Ngoại lệ sở hữu fragment cũ: `err` → `WP-1.4`; `stageMic`, `shortcuts` → `WP-2.1`; `retellMask` → `WP-2.2`; `debriefTrust` → `WP-2.3`; `settingsRecovery` → `WP-2.4`; `exam` → `WP-2.5`; `nav`, `app` → `WP-1.4` (đợt 1) rồi `WP-2.7` (đợt 2).
- **Mọi chuỗi UI mới qua `t()`.** Gói nào sở hữu một file `.tsx` thì chuyển hết chuỗi tiếng Việt hardcode trong file đó sang namespace của gói (DoD của gói). Rule ESLint `no-restricted-syntax` chặn `JSXText` chứa ký tự tiếng Việt có dấu ở mức `warn` từ `WP-1.0`, nâng `error` ở `WP-3.5`.

### 1.5. Delta tài liệu (thay vì sửa trực tiếp file chia sẻ)

Mỗi gói tạo `docs/superpowers/plans/ux-v2-deltas/WP-x.y.md` (không bắt buộc `Doc ID`; không dùng link markdown tới file chưa tồn tại) gồm: hành vi đổi, mục cần sửa trong `SPEC-UX-01`/`DOC-03`/`SPEC-FUNC-01`/`SPEC-SCORE-01`/`SPEC-API-01`/`SPEC-ERR-01`/`SPEC-QA-01`/`DOC-05`/ADR, dòng `CHANGELOG` (`feat:`/`fix:`/`perf:`), TC mới, số đo bundle trước/sau, mục chưa xác minh trên thiết bị. Người tích hợp gộp vào tài liệu thật ở cổng cuối mỗi đợt (§5), trong cùng PR tích hợp của đợt (thỏa DoD `AGENTS.md` §3).

### 1.6. Ngân sách bundle theo gói (entry JS web, gzip-9)

| Gói | Hạn mức tăng entry | Ghi chú |
| :--- | ---: | :--- |
| `WP-1.0` | +0,5 KiB | `t()` hỗ trợ số nhiều, hạ tầng nạp locale động |
| `WP-1.1` | 0 JS (CSS ≤ +1,5 KB gz) | Chỉ CSS/HTML |
| `WP-1.2` | +0,5 KiB | `SelectField` nằm trong entry qua `QuickSetupBar` |
| `WP-1.3` | +1,5 KiB | `Button`/`Field`/`Badge` sẽ được Home dùng |
| `WP-1.4` | +2,5 KiB | `ErrorSurface`, `ToastRegion`, `useOnlineStatus` gắn ở `App` |
| `WP-2.1` | +0,5 KiB | `sessionStore` thuộc entry |
| `WP-2.4` | +0,3 KiB | setter `appStore` |
| `WP-2.6` | +0,5 KiB | runner được `sessionStore` import |
| `WP-2.7` | +1,0 KiB | `NavHistory`; `@capacitor/app` chỉ `import()` động trên native |
| `WP-1.5a1` | 0 JS (CSS ≤ +1,5 KB gz; `woff2` ≤ 45 KiB) | Thực tế entry **+161 B** (migrate theme một lần cần `t`/toast, nhánh `system` của `theme-boot.js`); CSS +933 B; `woff2` `22.744 B` |
| `WP-1.5a2` | 0 | Thực tế +26 B (hash/class) |
| `WP-1.5a3` | ≤ +0,3 KiB | Thực tế +36 B; primitive mới bị tree-shake (chưa màn nào dùng) |
| `WP-1.5b` | 0 | Thực tế −2 B; Bóng trong chunk `LibraryScreen` (+386 B); mỗi tư thế ≤ 3 KB gz |
| `WP-1.5c` | ≤ +0,3 KiB (mỗi task) | Thực tế +341 B (Task 9 +41, Task 11 +300); `xpProgress` là chunk lazy |
| **Cả đợt `UX-1.5`** | Mục tiêu entry **≤ 156.000 B** (phán quyết, thay `155.000 B` của `SPEC-UX-VIS-01`: baseline thật trước đợt `154.818 B`, spec giả định ~154,3k) | Đo `Gate UX-1.5`: **`155.376 B`** (entry `154.849` + `theme-boot.js` `527`); CSS `19.427 B` ≤ `20.480 B` |
| `WP-2.8` | **≤ −2,0 KiB** (bắt buộc giảm) | `QuickSetupBar` ra khỏi entry, `SetupSheet` `lazy()` |
| `WP-2.9` | 0 | Card chặng trong con lazy; engine `xpProgress` nạp bằng `import()` |
| `WP-3.1`, `WP-3.4` | +0,5 KiB mỗi gói | wizard/trial/adapter đều `lazy()`/`import()` |
| Các gói khác | 0 | Chỉ chunk lazy (Stage ≤ 31 KiB — `30 KiB` tới `UX-1.5`, nâng vì hash làm chunk dao động ±13 B; mỗi modal ≤ 10 KB, CSS ≤ 20 KB — ngưỡng chunk do `WP-1.0` đặt; `woff2` ≤ 45 KiB từ `UX-1.5`) |
| **Cộng dồn** | **≈ +6,8 KiB** (dư ≈ 5 KiB so với trần +12 KiB) | Trần tuyệt đối sau đợt 3: `159.970 B` |

Mỗi gói ghi số đo `npm run build && npm run check:bundle` trước/sau vào delta. Vượt hạn mức → bắt buộc lazy-load hoặc giải trình trong delta để người tích hợp duyệt.

---

## 2. Gói công việc

Quy ước mỗi gói: **Mục tiêu · ID · File sở hữu · TDD (test đầu tiên) · Nghiệm thu · Bundle · Rủi ro/bất biến · Phụ thuộc · Cỡ · Model.** Cỡ: S ≤ 0,5 ngày, M 1–3 ngày, M+ là M cận L có điểm tách.

### Đợt 1 — `UX-1` Nền tảng

#### `WP-1.0` — Hạ tầng & hợp đồng dữ liệu *(tuần tự, chạy trước mọi gói)*

- **Mục tiêu:** chuẩn bị để 16 gói sau chạy song song không đụng nhau: tách i18n, công cụ a11y/viewport, ngân sách chunk, hợp đồng `AppSettings`/session mới, API "treo mic" an toàn, cờ `placeholder` lưu bền.
- **ID:** `UX-XC-18` (hạ tầng lint), `UX-XC-20` (hạ tầng nạp locale động; chưa viết `en.json`), `UX-XC-22`, `UX-XC-24`, `UX-XC-38`, `UX-XC-39` (Lighthouse nhiều route trong `deploy-web.yml`), `UX-XC-50` (hạ tầng axe), `UX-XC-51`, `UX-XC-52` (khung snapshot), `UX-STG-08` (API `suspendMicGate`), tồn đọng **(b)**.
- **File sở hữu:** `package.json`, `package-lock.json` (devDeps `axe-core`, `@axe-core/playwright`), `playwright.config.ts` (thêm project `mobile-chromium` = Pixel 7 `hasTouch`, `mobile-webkit` = iPhone 14), `eslint.config.js`, `scripts/check-bundle.mjs`, `scripts/check-locales.mjs` (mới), `.github/workflows/ci.yml`, `.github/workflows/deploy-web.yml`, `src/locales/index.ts`, `src/locales/vi.json` → `src/locales/vi/*.json`, `src/core/storage/types.ts`, `schemas.ts`, `settingsSync.ts`, `BackupCrypto.ts`, `src/state/appStore.ts` (chỉ giá trị mặc định settings), `src/state/sessionTypes.ts`, `sessionStateOps.ts`, `sessionStore.ts` (chỉ API treo mic + `examStrictness` truyền qua), `src/state/evaluationHelpers.ts`; test: `tests/locales/ux-v2-fragments.test.ts`, `tests/scripts/ux-v2-check-locales.test.ts`, `tests/state/ux-v2-mic-suspension.test.ts`, `tests/core/ux-v2-settings-contract.test.ts`, `tests/state/evaluationTrust.test.ts` (mở rộng), `tests/e2e/helpers/axe.ts`, `tests/e2e/ux-v2-a11y-smoke.spec.ts`.
- **Hợp đồng dữ liệu (đều tùy chọn, có mặc định, có trong schema zod, đi qua Backup/Sync):** `AppSettings.singleKeyShortcuts` (mặc định `true`), `transcriptFontScale: 'sm'|'md'|'lg'` (`'md'`), `hapticsEnabled` (`true`), `motionPreference: 'system'|'reduce'` (`'system'`), `drillTimeExtension: 1|1.5|2` (`1`), `srAnnouncements: 'off'|'short'|'full'` (`'short'`), `confirmEndSession` (`true`), `examStrictnessDefault: 'strict'|'practice'` (`'practice'`), `correctionLevel: 'none'|'light'|'thorough'` (`'light'`), `celebrationsEnabled` (`true`), `weeklyGoalMinutes?`, `onboarding?: { completedAt?: number; skippedAt?: number; trialDoneAt?: number }`; `EvaluationResult.isLocalPlaceholder?: true`; `StartSessionParams.examStrictness?` + state `examStrictness` (chưa có hành vi). **API runtime:** `suspendMicGate(reason): () => void` (đếm tham chiếu trên runtime) — `shouldMicGateBeOpen` trả `false` khi đang treo; **chỉ có thể đóng gate, không bao giờ mở**.
- **TDD (viết trước):**
  1. `ux-v2-fragments.test.ts`: chụp toàn bộ cặp `key → value` của `vi.json` gốc làm fixture; sau khi tách, mọi `t(key)` trả đúng giá trị cũ (đỏ trước khi viết loader).
  2. `ux-v2-mic-suspension.test.ts`: (i) `micMode='push_to_talk'`, `isPttPressed=true`, đang treo → gate đóng; (ii) gỡ treo → trở lại đúng giá trị trước; (iii) ma trận `selectMicUiState` hiện có vẫn xanh; (iv) treo không bao giờ làm gate mở khi `aiAudioLock`/`isPlaying()`.
  3. `evaluationTrust.test.ts`: bản mới từ `buildTextFallbackEvaluation` có `isLocalPlaceholder: true` → `placeholder`; bản ghi cũ chỉ có chuỗi ghi chú → vẫn `placeholder`; có cờ nhưng có `decisionCalibration` → `estimated`; schema parse giữ nguyên cờ.
  4. `ux-v2-settings-contract.test.ts`: backup cũ không có trường mới import OK; xuất → nhập giữ nguyên trường mới; `settingsSync` merge giữ trường mới.
- **Nghiệm thu:** `node scripts/check-locales.mjs` báo 0 khóa thiếu, 0 placeholder lệch; khóa không dùng chỉ là cảnh báo (liệt kê baseline). ESLint rule đếm baseline số `JSXText` tiếng Việt (ghi vào delta). `npx playwright test --project=mobile-chromium tests/e2e/ux-v2-a11y-smoke.spec.ts` chạy được trên Home và Settings, ghi baseline vi phạm axe (không bắt buộc 0 ở bước này). `check-bundle` in kích thước từng chunk và fail khi chunk Stage > 30 KB, CSS > 20 KB, modal > 10 KB. `deploy-web.yml` chạy Lighthouse cho `/`, `/?screen=library`, `/?screen=settings`. Mọi test cũ xanh.
- **Bundle:** ≤ +0,5 KiB.
- **Rủi ro/bất biến:** `BR-07` — `suspendMicGate` chỉ thêm điều kiện đóng; không chạm `TurnWavRecorder`. Không đổi version IndexedDB. Không log key khi test backup.
- **Phụ thuộc:** không. **Cỡ:** M. **Model:** sonnet.

#### `WP-1.1` — Design tokens v2 & nền CSS

- **Mục tiêu:** token v2 qua `@theme inline` (Tailwind v4), thang chữ/khoảng/radius/z-index/thời lượng, cặp `--on-*`, viền control ≥ 3:1, focus sống sót ở Forced Colors, safe-area, `dvh`, đồng bộ màu nền/`theme-color`; lớp component CSS làm hợp đồng cho `WP-1.3`.
- **ID:** `UX-DS-01` (phần còn lại: tồn đọng **(e)**), `UX-DS-04` (quy tắc CSS), `UX-DS-05`, `UX-DS-09` (token `--hit-min`, `.lingo-hit`), `UX-DS-10` (`index.html`, manifest, boot skeleton), `UX-DS-11`, `UX-DS-12` (thang), `UX-DS-14` (CSS `:lang()`, font stack, `font-synthesis`), `UX-DS-15`, `UX-DS-16`, `UX-DS-17` (token safe-area), `UX-DS-18` (tiện ích `dvh`), `UX-DS-19` (token `--scrim`), `UX-DS-21`, `UX-DS-23` (script tương phản), `UX-DS-28`, `UX-DS-30`, `UX-DBF-44` (cỡ `rt`), `UX-XC-06`, `UX-XC-14`, `UX-XC-16` (token rem), `UX-XC-42` (phần CSS), `UX-XC-43` (meta `interactive-widget`, `dvh`), `UX-XC-45` (manifest: tách icon `maskable`, thống nhất `theme_color`).
- **File sở hữu:** `src/ui/styles/tokens.css`, `index.html`, `vite.config.ts` (chỉ khối manifest), `public/icons/*` (thêm `apple-touch-icon-180.png`), `scripts/contrast-pairs.json` (mới), `scripts/dev/make-apple-icon.mjs` (mới, dev-only), `src/ui/components/RubyText.tsx`, `src/ui/components/m3/StudyPathPanel.tsx` (chỉ khối icon trạng thái quanh dòng 405-416); test: `tests/ui/ContrastTokens.test.tsx` (mở rộng), `tests/ui/ux-v2-tokens-contract.test.ts`, `tests/ui/ux-v2-ruby.test.tsx`.
- **Hợp đồng lớp cho `WP-1.3`** (định nghĩa trong `@layer components`): `.ll-btn`, `.ll-btn--primary|secondary|ghost|danger|success`, `.ll-btn--sm|md|lg`, `.ll-icon-btn`, `.ll-input`, `.ll-badge`, `.ll-badge--info|success|warning|danger|neutral`, `.ll-card`, `.ll-card--interactive`, `.lingo-hit`; tiện ích `@theme`: `text-2xs`, `bg-canvas|surface|elevated|recessed`, `text-fg|fg-muted|accent`, `border-control-strong`, `bg-success-solid`, `text-on-success`, `z-modal|popover|toast`.
- **TDD:** (1) `ContrastTokens`: đọc `tokens.css` + `contrast-pairs.json`, kiểm mọi cặp ≥ 4,5:1 (chữ) / ≥ 3:1 (viền control, icon) cả dark/light — đỏ với `--border-control` (1,54/1,46) và `--accent-amber` light (3,19); (2) khối token light chỉ xuất hiện **một lần**; (3) `index.html` có 2 `<meta name="theme-color" media=…>` khớp `--bg-canvas` từng theme, script inline đọc theme lưu trong `localStorage` trước paint; (4) `RubyText` render `<rp>(</rp>`/`<rp>)</rp>`, không `dangerouslySetInnerHTML`; (5) `StudyPathPanel` icon xong dùng `--state-success-solid` + `--on-success`.
- **Nghiệm thu:** test tương phản xanh; `html { font-size: 100% }`; `@media (forced-colors: active)` có `outline` cho `.lingo-focusable`/`.lingo-field`; `--dur-*` = `0ms` khi `prefers-reduced-motion`; `scroll-padding-top/bottom` có tính safe-area; `[lang='zh']` → `:lang(zh)`; manifest có icon `any` và `maskable` tách riêng, `theme_color` = `--bg-canvas`; selector chết `ruby_ast` và token `--accent-amber` không dùng bị xóa hoặc sửa ≥ 4,5:1. CSS gzip tăng ≤ 1,5 KB.
- **Bundle:** 0 JS.
- **Rủi ro/bất biến:** thay đổi thẩm mỹ "studio tối" (`R6` audit 06) → chụp before/after đính vào delta; không `@font-face`, chỉ thêm **tên** font hệ thống (`ADR-004`); không dùng `light-dark()` (WebView tối thiểu chưa xác nhận) — gộp bằng `:is()`.
- **Phụ thuộc:** `WP-1.0`. **Cỡ:** M. **Model:** sonnet.

#### `WP-1.2` — Overlay, Select & Segmented

- **Mục tiêu:** `ModalShell` an toàn (portal, khóa cuộn, `dvh`, đóng backdrop đúng, stack Esc, `inert`), `Sheet` đáy, `SelectField` có focus và ARIA đúng, `SegmentedControl` ngữ nghĩa radio.
- **ID:** `UX-DS-02`, `UX-DS-03`, `UX-DS-06`, `UX-DS-07`, `UX-DS-19` (dùng `--scrim`), `UX-DS-20`, `UX-DS-29`, `UX-XC-04`, `UX-XC-12` (modal), `UX-XC-43` (cuộn input vào tầm nhìn trong modal/sheet), `UX-XC-53` (test primitive overlay/select/segmented).
- **File sở hữu:** `src/ui/components/ModalShell.tsx`, `src/ui/hooks/useDialogFocus.ts`, `src/ui/components/ui/Sheet.tsx` (mới), `src/ui/components/ConfirmEndExamModal.tsx`, `src/ui/components/ui/SelectField.tsx`, `src/ui/components/ui/SegmentedControl.tsx`, `src/locales/vi/uxOverlay.json`; test: `tests/ui/ux-v2-modal-shell.test.tsx`, `tests/ui/ux-v2-sheet.test.tsx`, `tests/ui/ux-v2-select-field.test.tsx`, `tests/ui/ux-v2-segmented.test.tsx`.
- **TDD:** (1) mở `ModalShell` → node nằm dưới `document.body` (portal), `documentElement.style.overflow === 'hidden'`, đóng thì khôi phục; (2) `pointerdown` trong panel + `pointerup`/`click` trên backdrop **không** đóng; (3) hai dialog lồng nhau: Esc chỉ đóng dialog trên cùng; (4) `SelectField` đóng, Tab vào → wrapper có chỉ báo focus (class/`data-focus-visible`); khi mở có `aria-expanded`, `aria-controls`, `aria-activedescendant` đổi theo ↑/↓; vẫn giữ `<select>` thật (`R5`); (5) `SegmentedControl semantics="radio"` → `role="radiogroup"`, `role="radio"`, `aria-checked`, ←/→ đổi lựa chọn, roving tabindex; mặc định giữ API cũ; (6) axe (`axe-core` trong jsdom) 0 vi phạm `serious/critical` cho từng primitive.
- **Nghiệm thu:** trên mobile option/nút đóng ≥ 44px; `ConfirmEndExamModal` dùng `ModalShell` với `role="alertdialog"`; nền ngoài portal được đặt `inert` khi có modal (thay vì chỉ `KeyVault` ở `App.tsx:238`) thông qua context trong `ModalShell`, không sửa `App.tsx`; E2E cũ chọn cấu hình bằng `<select>` vẫn xanh.
- **Bundle:** entry ≤ +0,5 KiB.
- **Rủi ro/bất biến:** portal phải nằm ngoài cây `inert`; phím tắt Stage (Space/H/R) không bắt nhầm khi popover mở; không bọc `onClick` bất đồng bộ.
- **Phụ thuộc:** `WP-1.0`. **Cỡ:** M. **Model:** sonnet.

#### `WP-1.3` — Primitive React & bộ khung chế độ

- **Mục tiêu:** primitive nhỏ (≤ 60 dòng mỗi cái) dùng lớp CSS của `WP-1.1`; bộ `PhaseBar`/`PhaseAnnouncer`/`useTimerAnnouncer` dùng chung cho 11 chế độ (được `WP-2.5`, `WP-2.6` dùng); tiện ích `Intl` theo locale; tách `Tabs` khỏi Library.
- **ID:** `UX-DS-08` (primitive `Input`/`Textarea` 16px trên mobile), `UX-DS-09` (primitive), `UX-DS-13`, `UX-DS-24`, `UX-XC-08` (hook mốc giờ), `UX-XC-09`, `UX-XC-17` (primitive), `UX-XC-23` (`format.ts`), `UX-MODE-21` (bộ khung).
- **File sở hữu:** `src/ui/components/ui/Button.tsx`, `IconButton.tsx`, `Field.tsx` (`Input`, `Textarea`, `Field`), `Badge.tsx`, `Card.tsx`, `Tabs.tsx`, `Skeleton.tsx`, `EmptyState.tsx` (mới), `src/ui/components/mode/PhaseBar.tsx`, `PhaseAnnouncer.tsx` (mới), `src/ui/hooks/useTimerAnnouncer.ts` (mới), `src/ui/utils/format.ts` (mới), `src/ui/screens/LibraryScreen.tsx` (chỉ chuyển tablist sang `Tabs`), `src/locales/vi/uxPrimitives.json`; test: `tests/ui/ux-v2-primitives.test.tsx`, `tests/ui/ux-v2-tabs.test.tsx`, `tests/ui/ux-v2-phase-bar.test.tsx`, `tests/ui/ux-v2-format.test.ts`.
- **TDD:** (1) `Button` gọi `onClick` **đồng bộ trong cùng sự kiện** (không `async`/`startTransition`/debounce) — bảo vệ `ADR-002`; `loading` đặt `aria-busy`; (2) `IconButton` thiếu `aria-label` → lỗi kiểu TS + cảnh báo dev; (3) `Field` tự nối `aria-describedby` (hint + error) và `aria-invalid`; (4) `Tabs` roving tabindex, Home/End, badge số lượng có `sr-only`; (5) `PhaseBar` render bước (`todo/active/done/skipped`), timer `down/up/none`, badge "Tạm dừng", **đúng 1** `primaryAction`; (6) `useTimerAnnouncer` chỉ thông báo khi đổi pha và ở 30/10/0 giây, không mỗi giây; (7) `formatNumber(4000)` = `4.000` theo `vi-VN`; band thi giữ dấu chấm.
- **Nghiệm thu:** axe 0 `serious/critical`; `LibraryScreen` giữ nguyên `data-testid` tab; không thêm dependency.
- **Bundle:** entry ≤ +1,5 KiB; `PhaseBar` nằm trong chunk Stage.
- **Rủi ro/bất biến:** `ADR-002` (handler đồng bộ). Lớp `.ll-*` do `WP-1.1` định nghĩa song song — test chỉ kiểm tên lớp, giao diện hoàn chỉnh sau khi gộp cổng 1.
- **Phụ thuộc:** `WP-1.0`; hợp đồng lớp với `WP-1.1`. **Cỡ:** M. **Model:** sonnet.

#### `WP-1.4` — Khung App & `ErrorSurface`

- **Mục tiêu:** một bề mặt lỗi theo severity có CTA theo `recoveryAction`, một vùng thông báo `aria-live` toàn cục, thông điệp lỗi qua `err.*`, offline toàn cục, xử lý `vite:preloadError`, skeleton khi bootstrap, theme theo OS, landmark/tiêu đề trang.
- **ID:** `UX-DS-10` (listener `matchMedia` + bản sao theme vào `localStorage`), `UX-DS-17` (header `--safe-top`), `UX-DS-22`, `UX-DS-25`, `UX-DS-26`, `UX-DS-27`, `UX-NAV-16`, `UX-NAV-48` (định dạng: thông điệp trước, mã nhỏ có thể sao chép), `UX-NAV-50`, `UX-NAV-52`, `UX-XC-13`, `UX-XC-19`, `UX-XC-21` (UI glossary + copy lỗi), `UX-XC-27`, `UX-XC-29` (primitive + banner toàn cục), `UX-XC-30`, `UX-XC-33`, `UX-XC-34`, `UX-XC-37` (tiện ích `prefetchOnIdle`), `UX-XC-39` (skeleton fallback), `UX-XC-42` (header), `UX-XC-45` (toast "Sẵn sàng offline", nút "Để sau").
- **File sở hữu:** `src/App.tsx`, `src/main.tsx`, `src/ui/components/AppErrorBoundary.tsx`, `src/ui/components/PwaUpdateBanner.tsx`, `src/ui/components/ui/ErrorSurface.tsx`, `InlineAlert.tsx`, `ToastRegion.tsx` (mới), `src/state/toastStore.ts` (mới), `src/ui/utils/formatUiError.ts`, `src/core/errors/AppError.ts` (chỉ `messageKey`/copy, **không đổi mã**), `src/ui/hooks/useOnlineStatus.ts`, `useDocumentTitle.ts`, `src/ui/utils/prefetch.ts` (mới), `src/locales/vi/err.json`, `src/locales/vi/uxShell.json`; test: `tests/core/ux-v2-error-messages.test.ts`, `tests/ui/ux-v2-error-surface.test.tsx`, `tests/ui/ux-v2-app-shell.test.tsx`.
- **TDD:** (1) mọi `LingoErrorCode` có khóa `err.*` trong `vi` (đỏ: hiện chỉ có 1 khóa); (2) `formatUiError` trả thông điệp trước, mã sau, lỗi không phải `AppError` → `errors.generic` (không lộ `err.message` thô); (3) `ErrorSurface`: `FATAL` không có nút đóng + CTA theo `recoveryAction`; `DEGRADED` vàng; `INFO` tự ẩn sau 5s (fake timers); `LL-DB-601` → pill, không banner đỏ; (4) `App` khi `!bootstrapped` → skeleton, **không** hiện banner "chưa có key"; (5) `vite:preloadError` khi `SessionState='Ready'` → không reload, báo panel không khả dụng (`BR-31`); (6) `document.title` đổi theo màn; có skip link; `nav` có `aria-label` "Điều hướng chính"; (7) `useOnlineStatus` phản ứng `online/offline`.
- **Nghiệm thu:** bảng ánh xạ §4 audit 06 được hiện thực cho banner toàn cục; trong phiên (`Ready`) vùng live dùng `polite` trừ `FATAL`; `AppErrorBoundary` dùng nút primary + nút "Về trang chủ"; `PwaUpdateBanner` không `truncate`, `role="status"` chỉ bọc chữ; fallback khởi tạo adapter chọn mã theo target (web không còn hiện câu "SQLite di động") — ghi vào delta `SPEC-ERR-01`.
- **Bundle:** entry ≤ +2,5 KiB.
- **Rủi ro/bất biến:** `BR-31` (reload chỉ khi `Idle/Debrief`); không in nội dung nhạy cảm trong chi tiết lỗi (`SPEC-ERR-01`); SR đọc chồng tiếng AI → assertive chỉ cho `FATAL`.
- **Phụ thuộc:** `WP-1.0`. Skeleton dùng `.lingo-shimmer` có sẵn (không chờ `WP-1.3`). **Cỡ:** M+ (cận L). **Điểm tách:** copy 50 mã `err.*` (`UX-XC-19`, `UX-XC-30`) có thể giao một agent haiku chạy sau trong cùng đợt. **Model:** sonnet.

### Đợt 2 — `UX-2` Trải nghiệm lõi · Lượt 2.A

#### `WP-2.1` — Mic, lượt nói & khung Stage

- **Mục tiêu:** một nguồn sự thật cho trạng thái mic/lượt (gồm `WaitingAI` và "AI đang hoàn tất" chỉ để hiển thị), Turn Pill trong dock, phím tắt an toàn, xác nhận kết thúc, khôi phục mic, tách đồng hồ khỏi `StageScreen`.
- **ID:** `UX-STG-01` (phần còn lại), `UX-STG-02` (phần còn lại), `UX-STG-04` (phần còn lại), `UX-STG-09`, `UX-STG-10`, `UX-STG-11`, `UX-STG-12`, `UX-STG-13`, `UX-STG-15` (đồng hồ), `UX-STG-16` (announce waveform), `UX-STG-22`, `UX-STG-23`, `UX-STG-25`, `UX-STG-26`, `UX-STG-27`, `UX-STG-33`, `UX-STG-35`, `UX-XC-03`, `UX-XC-15`, `UX-XC-28` (phần web), `UX-XC-32`, `UX-XC-35` (Stage), `UX-BM-01`, `UX-BM-09`, `UX-AV-04` (ràng buộc).
- **File sở hữu:** `src/state/sessionStore.ts`, `sessionTypes.ts`, `sessionStateOps.ts`, `liveEventHandler.ts`, `selectMicUiState.ts`, `src/adapters/web/WebAudioEngine.ts` (sự kiện `devicechange`, mức RMS đầu ra), `src/core/storage/ports.ts` (chỉ thêm phương thức tùy chọn cho mức đầu ra), `src/ui/components/MicPttControl.tsx`, `WaveformStage.tsx`, `SilenceNudgeBanner.tsx`, `TpmGuardMeter.tsx`, `src/ui/components/stage/TurnPill.tsx`, `ActiveClock.tsx`, `EndSessionConfirm.tsx` (mới), `src/ui/hooks/useStageShortcuts.ts`, `useHoldPttPointer.ts`, `src/ui/screens/StageScreen.tsx`, `src/locales/vi/uxMic.json`, `vi/stageMic.json`, `vi/shortcuts.json`; test: `tests/state/selectMicUiState.test.ts`, `tests/state/sessionStore.test.ts`, `tests/ui/MicPttControlState.test.tsx`, `StageShortcutsMicUi.test.tsx`, `StageScreen.test.tsx`, mới `tests/ui/ux-v2-turn-pill.test.tsx`, `tests/ui/ux-v2-stage-render-count.test.tsx`, `tests/state/ux-v2-mic-recovery.test.ts`.
- **TDD:** (1) mở rộng bảng `selectMicUiState`: `WaitingAI` → `kind: 'waiting_ai'`, phát xong nhưng chưa `turnComplete` → `'ai_finishing'`, mỗi kind có `labelKey` + icon + `turnOwner` (`user|ai|system`); (2) Space giữ khi focus ở nút khác (không `:focus-visible`) → vẫn PTT; (3) Esc không có dialog → mở `EndSessionConfirm`, **không** gọi `endSession`; Enter xác nhận; `confirmEndSession=false` thì kết thúc ngay; (4) đổi chế độ mic giữa phiên → hỏi xác nhận, Waveform hiện lý do `mic_mode_switch`; (5) `LL-AUD-306` (`RETRY`) → nút "Bật lại micro" gọi khởi động lại capture **đồng bộ** trong click; `permissions.query` = `denied` → hướng dẫn theo nền tảng; (6) Profiler: 10 lần cập nhật `activeSpeakingSec` → `StageScreen` commit ≤ 2; (7) Waveform/Pill chỉ announce khi đổi **chủ lượt**, không announce `UserSpeaking`; mức `srAnnouncements='off'` tắt hẳn; (8) `singleKeyShortcuts=false` → H/R/T không hoạt động, `Alt+H/R/T` hoạt động; (9) chạm nút mic khi `ai_speaking` → `bargeInAndSpeak` (mobile yêu cầu giữ ≥ 300ms).
- **Nghiệm thu:** E2E `mobile-chromium` 360×640: Turn Pill + nút mic nằm trong màn hình đầu ở roleplay/coach; header ghi "Thời gian nói", bỏ chấm pulse; TPM thu thành vòng nhỏ ở mobile, ẩn khi chưa `Ready`, cảnh báo ≥ 75% có CTA; `Reconnecting` hiện "x/3" + "Kết thúc & chấm phần đã nói"; `Connecting/SetupPending` hiện 2 bước + đếm 10s; nút "Gửi AI ngay"/chen lời ≥ 44px; `SilenceNudge` chỉ khi gate mở và không tạm dừng, hiện trong Pill; INFO (`LL-AUD-307/308`…) là pill tự ẩn.
- **Bundle:** entry ≤ +0,5 KiB; chunk Stage ≤ 30 KB.
- **Rủi ro/bất biến:** không đổi `shouldMicGateBeOpen` ngoài điều kiện đã có; `AiSpeaking → Listening` giữ nguyên guard 150ms; RMS đầu ra đọc qua ref/rAF, không qua React state; `AudioContext` không tạo lại ngoài click; `BR-33` (PTT luôn `automaticActivityDetection.disabled`).
- **Phụ thuộc:** `WP-1.0..1.4` (Toast cho pill, `ModalShell` cho xác nhận, `IconButton`). **Cỡ:** M+ (cận L). **Điểm tách:** `UX-STG-26` (sóng AI theo âm lượng thật) và phần native của `UX-STG-11` chuyển sang `WP-3.4`. **Model:** sonnet.

#### `WP-2.2` — Transcript v2 & panel phụ thành Sheet

- **Mục tiêu:** transcript truy cập được (log, 1 tab-stop/lượt, cỡ chữ), nhẹ (memo, cache Segmenter), panel phụ thành Sheet có tự treo mic; TTS mẫu không lọt mic; sửa tồn đọng (a).
- **ID:** `UX-STG-06` (phần còn lại), `UX-STG-07`, `UX-STG-08`, `UX-STG-14`, `UX-STG-15` (memo), `UX-STG-16` (log), `UX-STG-17`, `UX-STG-18`, `UX-STG-19`, `UX-STG-20`, `UX-STG-21`, `UX-STG-29` (component), `UX-XC-01`, `UX-XC-02`, `UX-XC-05`, `UX-XC-11`, `UX-XC-12` (Hint sheet), `UX-XC-35` (transcript), `UX-XC-36`, `UX-DS-14` (`lang="zh-Latn-pinyin"`/`"ko-Latn"` cho phiên âm), `UX-BM-12`, `UX-MODE-19` (chặn TTS tập trung), `UX-MODE-17` (tồn đọng **(a)**).
- **File sở hữu:** `src/ui/components/TranscriptPane.tsx`, `src/ui/components/transcript/TurnItem.tsx`, `InterimBubble.tsx` (mới), `WordLookupModal.tsx`, `HintRescueSheet.tsx`, `PhrasebookPanel.tsx`, `Scratchpad.tsx`, `GuidedTemplatesBar.tsx`, `m4/CoachRecastSpotlight.tsx`, `m4/ObjectiveChecklistPanel.tsx`, `src/ui/components/stage/StageContextRail.tsx` (mới; **`WP-2.5` gắn vào Stage**), `src/ui/hooks/useAutoPauseMicWhile.ts` (mới, dùng `suspendMicGate` của `WP-1.0`), `src/ui/utils/languageHelpers.ts`, `src/state/runners/retellRunner.ts`, `src/locales/vi/uxStage.json`, `vi/retellMask.json`; test: `tests/ui/RetellStoryMask.test.tsx`, mới `tests/state/ux-v2-retell-story-turn.test.ts`, `tests/ui/ux-v2-transcript-a11y.test.tsx`, `tests/ui/ux-v2-transcript-perf.test.tsx`, `tests/ui/ux-v2-tts-mic-guard.test.ts`, `tests/ui/ux-v2-hint-sheet.test.tsx`.
- **TDD:** (1) **(a)**: ở `listen_story`, `aiDraftText='Once upon…'` chưa commit, gọi `startRetellSpeakingOps` → lượt truyện được commit (qua `commitAiDraftTurn` đã export) và nằm trong `storyTurnCount`; transcript đến muộn của truyện trước `turnComplete` vẫn bị che; lượt Q&A sau `finishRetellSpeakingOps` hiện bình thường; (2) `speakSampleWithBrowserTts` trong `Ready` → gate đóng từ `onstart` tới `onend/onerror` và mở lại đúng trạng thái trước; ngoài phiên không đổi gì; (3) transcript có `role="log"`, `aria-live` chỉ cho lượt đã chốt (không interim), mỗi lượt 1 tab-stop, ←/→ chọn từ, Enter tra; nút từ `tabIndex=-1`; (4) EN (`phoneticsMode='none'`) không có mức "Phiên âm"; (5) `Intl.Segmenter` khởi tạo 1 lần/ngôn ngữ (spy); interim cập nhật không re-render lượt cũ; (6) lượt cũ không dùng `opacity` lồng lên chữ (tương phản ≥ 4,5:1); (7) "Dịch VI" lỗi → hiện lỗi inline có "Thử lại"; (8) Hint sheet: `role="dialog"`, Esc/Back đóng, trả focus, nút đóng ≥ 44px, focus ô dịch → mic tạm dừng + chip "Mic tạm dừng khi gõ".
- **Nghiệm thu:** cỡ chữ transcript theo `transcriptFontScale`; nút hành động lượt AI gộp vào `⋯`, lượt mới nhất có "▶ Nghe lại"; nhãn có số lượt ("Phát lại lượt AI 3") và tên hiển thị nằm trong `aria-label` (2.5.3); mặc định mức transcript theo band (A0–A2 hiện phiên âm/dịch, B1+ ẩn VI, chạm để hiện — `BM-12`), AI audio vẫn thuần ngôn ngữ đích.
- **Bundle:** chunk Stage; entry 0.
- **Rủi ro/bất biến:** `BR-07` (TTS mẫu không được ghi vào WAV), `<ruby>` qua React, `pinyin-pro` chỉ lazy cho `zh`; không chỉnh `sessionStore.ts` (thuộc `WP-2.1`) — chỉ gọi API công khai.
- **Phụ thuộc:** `WP-1.0` (`suspendMicGate`, `transcriptFontScale`), `WP-1.2` (`Sheet`), `WP-1.3`. **Cỡ:** M+ (cận L). **Điểm tách:** `UX-STG-20` (pinyin dạng ruby theo từ) chuyển `WP-3.5`/đợt sau. **Model:** sonnet.

#### `WP-2.3` — Debrief v2 (thứ bậc, trung thực, Next Best Action, chờ chấm)

- **Mục tiêu:** trả lời 3 câu hỏi trong 10 giây (điểm kèm độ tin cậy → lỗi chính → việc tiếp theo), một CTA chính, tiến trình chờ evaluator thật có hủy/chấm nhanh, CTA đúng cho 429/503.
- **ID:** `UX-DBF-05`, `UX-DBF-06`, `UX-DBF-07`, `UX-DBF-08`, `UX-DBF-09`, `UX-DBF-10`, `UX-DBF-11`, `UX-DBF-12`, `UX-DBF-13`, `UX-DBF-14`, `UX-DBF-15`, `UX-DBF-16`, `UX-DBF-17`, `UX-DBF-18`, `UX-DBF-23`, `UX-DBF-30`, `UX-DBF-43`, `UX-DBF-45` (file debrief), `UX-DBF-46` (view-model + hook dùng chung), `UX-DBF-47`, `UX-XC-31`, `UX-BM-05` (giải thích tiêu chí), `UX-AV-05`.
- **File sở hữu:** `src/ui/screens/DebriefScreen.tsx`, `src/ui/components/DebriefScoreCard.tsx`, `src/ui/components/debrief/*` (gồm mới `NextBestAction.tsx`, `EvaluatingProgress.tsx`, `ScoreExplanation.tsx`, `TopMistakes.tsx`, `useDebriefViewModel.ts`), `src/core/scoring/NextBestActionPlanner.ts` (mới, thuần), `src/state/evaluationRunner.ts`, `src/state/evaluationProgressStore.ts` (mới), `src/state/debriefActions.ts` (mới: replay/retry drill dùng action công khai của session store), `src/core/gemini/RestClient.ts` (chỉ `AbortSignal` cho evaluate), `src/core/storage/types.ts` (lượt 2.A, chỉ nếu cần trường tùy chọn), `src/App.tsx` (chỉ bỏ khóa điều hướng khi `Evaluating` chạy nền), `src/locales/vi/uxDebrief.json`, `vi/debriefTrust.json`; test: `tests/ui/DebriefTrust.test.tsx`, `DebriefAndLibrary.test.tsx`, mới `tests/core/ux-v2-next-best-action.test.ts`, `tests/ui/ux-v2-debrief-hierarchy.test.tsx`, `tests/state/ux-v2-evaluation-progress.test.ts`, `tests/e2e/m4-decision-engine.spec.ts`, mới `tests/e2e/ux-v2-debrief.spec.ts`.
- **TDD:** (1) `NextBestActionPlanner` table-driven theo cây §4.3 audit 05: fallback + còn WAV → "Chấm lại bằng audio"; phiên rỗng → "Kiểm tra micro & thử lại"; có lỗi audio → Retry Drill 3–5 câu (truyền `track`/`targetBand`/`targetMistakeIds`); lỗi SRS đến hạn → "Ôn N lỗi"; chưa đạt mục tiêu phút → nói lại có biến cố; radar → kỹ năng yếu nhất; còn lại → `plan.primary` hoặc "Hôm nay đủ rồi"; (2) `useDebriefViewModel`: `topMistakes` ≤ 2 theo `occurrences`; ring chỉ hiện khi `audio`, không có giá trị mặc định 70/72%; (3) tiến trình chờ: bước phát theo sự kiện thật (chuẩn bị N clip → gửi → nhận → lưu), bỏ bước "phân tích audio" khi 0 clip; sau 20s có "Xem bản nhanh từ chữ" → hủy bằng `AbortSignal`, tạo fallback, **giữ WAV** (`BR-17`); (4) 429 (`LL-EVAL-503`) → CTA chính "Đổi API key" + "Thử lại sau {{s}}s"; 503/timeout (`LL-EVAL-506`) → "Chấm lại"; (5) mobile chỉ 1 nút primary trên màn.
- **Nghiệm thu:** E2E `mobile-chromium` 360×640: điểm (hoặc trạng thái chưa chấm) + 1 lỗi chính + CTA NBA trong màn hình đầu; header chỉ còn nút về trang chủ (secondary); "Cách tính" mở được; chi tiết Decision vào `<details>`; badge hero tối đa 1 chip cảnh báo; phiên rỗng có copy thân thiện + CTA, mã lỗi trong chi tiết; khi chấm lại hero/coaching có trạng thái "đang cập nhật" và toast "Đã chấm lại bằng audio"; "Luyện lại tất cả" giới hạn 3–5 câu có key-guard; Upgrade Ladder mobile dạng diff; chip "Đã xử lý N lỗi" đổi thành "tiến 1 bước (x/3)".
- **Bundle:** chunk Debrief; entry ≈ 0.
- **Rủi ro/bất biến:** guard `isStale()`/`seqAtStart` khi chấm nền (`evaluationRunner.ts:74`); không cho bắt đầu phiên mới khi còn chấm nền; mọi CTA khởi động phiên gọi `initOnUserGesture()` đồng bộ đầu handler; không log transcript/response body.
- **Phụ thuộc:** `WP-1.0..1.4`. **Cỡ:** M+ (cận L). **Điểm tách:** `UX-DBF-05` (Cách tính) và `UX-DBF-08` (gom badge) chuyển `WP-3.3`. **Model:** sonnet.

#### `WP-2.4` — Cài đặt v2, Trợ năng & copy Sync trung thực

- **Mục tiêu:** Settings chia nhóm theo tầm quan trọng, khôi phục mọi tùy chọn bị gỡ (tồn đọng **(d)**), nhóm Trợ năng, vùng nguy hiểm, copy key/Sync đúng sự thật (`OD-07`).
- **ID:** `UX-NAV-10` (banner bảo mật trong Settings), `UX-NAV-11` (copy động trung thực; công tắc opt-in → §7), `UX-NAV-13`, `UX-NAV-21` (mục tiêu phút trong Settings), `UX-NAV-42` (mốc "Sao lưu lần cuối"), `UX-NAV-43` (model Evaluator/Translate đã khám phá), `UX-NAV-44`, `UX-NAV-45`, `UX-NAV-46`, `UX-NAV-47`, `UX-NAV-49`, `UX-XC-03` (UI cài đặt), `UX-XC-08` (gia hạn thời gian), `UX-XC-10`, `UX-XC-15` (mức thông báo SR), `UX-XC-47`, `UX-XC-48`, `UX-STG-21` (cỡ chữ lời thoại), `UX-BM-08` (mục "Dữ liệu của bạn đi đâu").
- **File sở hữu:** `src/ui/screens/SettingsScreen.tsx`, `src/ui/components/library/LibrarySettingsPanel.tsx`, `SettingsBackupPanel.tsx`, `src/ui/components/settings/*` (mới: `ConnectAiSection`, `SpeakingSection`, `AccessibilitySection`, `AppearanceSection`, `DataSyncSection`, `MyContentSection`, `AdvancedSection`, `DangerZoneSection`, `PrivacyExplainer`), `CloudSyncSettingsPanel.tsx`, `GeminiApiKeyPanel.tsx` (phần model/key trong Settings), `CustomLanguageModal.tsx`, `ByoContentModal.tsx`, `src/state/appStore.ts` (lượt 2.A), `src/locales/vi/uxSettings.json`, `vi/settingsRecovery.json`; test: `tests/ui/SettingsRecovery.test.tsx`, mới `tests/ui/ux-v2-settings.test.tsx`, `tests/ui/ux-v2-danger-zone.test.tsx`, `tests/ui/ux-v2-my-content.test.tsx`, `tests/e2e/m1-core-flows.spec.ts`, mới `tests/e2e/ux-v2-settings.spec.ts`; delta gồm ghi chú `ADR-005`/`BR-35`.
- **TDD:** (1) Settings render nhóm theo thứ tự: Kết nối AI → Luyện nói → Trợ năng → Giao diện → Dữ liệu & Đồng bộ → Nội dung của tôi → Nâng cao → Vùng nguy hiểm; (2) switch Tap-to-Toggle ghi `a11yTapToTogglePtt`; radio ngưỡng im lặng ghi `vadSilenceMs` (1200/2500); (3) BYO: danh sách, xóa có xác nhận, luyện; mở được `CustomLanguageModal`; (4) Vùng nguy hiểm: "Xóa toàn bộ dữ liệu cục bộ" yêu cầu xác nhận, mô tả hệ quả, gợi ý xuất sao lưu, bị chặn khi `SessionState ∉ {Idle, Debrief}`; Đăng xuất Google có xác nhận nói rõ key trên máy giữ hay xóa (khẳng định bằng test trên `signOutGoogle`, `appStore.ts:2520`); (5) copy key/sync: khi chưa đăng nhập → "Đang lưu: chỉ trên máy này"; khi đăng nhập và key được đồng bộ (`appStore.ts:273-283` gọi `/api/auth/vault-key`) → mô tả đúng "mã hóa bằng khóa do máy chủ LingoLive cấp cho tài khoản Google của bạn; máy chủ có khả năng giải mã" — **cấm** chữ "chỉ lưu cục bộ"/"đầu-cuối" trong trạng thái này; (6) lỗi key do form xử lý không đẩy `lastAppError` toàn cục; (7) bộ đếm BYO chỉ thông báo ở 90%/100%, định dạng `4.000`, lỗi gắn field.
- **Nghiệm thu:** nhóm Trợ năng có: Tap-to-Toggle, Phím tắt một phím, Giảm chuyển động, Cỡ chữ lời thoại, Rung, Thông báo trạng thái lượt, Gia hạn thời gian luyện (không áp Exam), Xác nhận khi kết thúc phiên; native (Capacitor/Tauri) hiện giải thích "Đồng bộ chỉ khả dụng trên bản Web"; mobile dạng danh sách nhóm mở trang con, desktop sidebar nhóm; có ô lọc khi > 25 mục; `settingsFocusSection` từ CTA lỗi vẫn focus đúng nút.
- **Bundle:** chunk Settings lazy; entry ≤ +0,3 KiB.
- **Rủi ro/bất biến:** `BR-22` (xuất mặc định bỏ key), `BR-03` (không log key), `BR-35` (Sync tùy chọn, local-first), `BR-31` (xóa dữ liệu không chạy trong phiên); **không** đổi luồng mật mã (`OD-07`).
- **Phụ thuộc:** `WP-1.0..1.4`. **Cỡ:** M+. **Điểm tách:** `UX-NAV-49` (bố cục trang con) chuyển `WP-3.5`. **Model:** sonnet.

### Đợt 2 — Lượt 2.B

#### `WP-2.5` — `ModeShell` & Exam Focus Layout

- **Mục tiêu:** "thi thật" khác "luyện": cờ `strict|practice`, PhaseBar sticky, tiếng bíp không lọt WAV, đồng hồ dừng khi nối lại, đề/cue card dễ đọc; gắn Context Rail và dock đầy đủ.
- **ID:** `UX-MODE-01` (phần còn lại), `UX-MODE-02`, `UX-MODE-03`, `UX-MODE-04`, `UX-MODE-05`, `UX-MODE-06`, `UX-MODE-07`, `UX-MODE-08`, `UX-MODE-09`, `UX-MODE-10`, `UX-MODE-11`, `UX-MODE-12`, `UX-MODE-13`, `UX-MODE-14`, `UX-MODE-15`, `UX-MODE-16`, `UX-STG-05` (nút Gợi ý + menu `⋯` trong dock), `UX-STG-12` (đưa chọn chế độ mic vào `⋯`), `UX-STG-28` (phần còn lại), `UX-STG-29` (gắn rail), `UX-AV-03` (Exam không sửa lỗi trong phiên — ràng buộc).
- **File sở hữu:** `src/ui/screens/StageScreen.tsx` (lượt 2.B), `src/ui/components/mode/ModeShell.tsx` (mới), `ExamControlHeader.tsx`, `ExamVisualStimulus.tsx`, `ConfirmEndExamModal.tsx` (nội dung), `Scratchpad.tsx` (lượt 2.B), `src/state/examRunner.ts`, `examHelpers.ts`, `public/audio/exam-beep.wav` (≤ 8 KB, phục vụ `'self'`), `src/core/storage/types.ts`, `schemas.ts` (lượt 2.B: `reconnectPausedSec?`, `ExamImage.altVi?`), `public/packs/**` (chỉ thêm `altVi`), `scripts/validate-packs.mjs` (chấp nhận trường tùy chọn), `src/locales/vi/uxMode.json`, `vi/exam.json`; test: `tests/e2e/m2-full-flows.spec.ts`, mới `tests/state/ux-v2-exam-strict.test.ts`, `tests/state/ux-v2-exam-reconnect.test.ts`, `tests/state/ux-v2-exam-beep.test.ts`, `tests/ui/ux-v2-exam-focus.test.tsx`, `tests/e2e/ux-v2-exam-mobile.spec.ts`.
- **TDD:** (1) fake timers: `sessionState='Reconnecting'` → `remainingSec` không giảm, không chuyển câu; về `Ready` → báo "Tiếp tục câu 4 · còn 0:23"; (2) thứ tự gọi khi vào `speak`: phát bíp (gate đóng) → chờ `onPlaybackDrained` → `setMicGate(true)` → `sendActivityStart`; `TurnWavRecorder` không ghi trong lúc bíp; (3) `strict`: Hint/phím H tắt, transcript ẩn, đồng hồ Active và TPM (< 75%) ẩn, ẩn "Hiện chữ"/"Bỏ qua chuẩn bị", fallback storyboard bị ẩn; (4) announcer đọc "Câu 3/11 · Chuẩn bị 45 giây"/"Bắt đầu nói — 30 giây" khi đổi pha; (5) pha `reading` hiện "Đang đọc đề…" + thanh indeterminate, không `00:00`; (6) stepper sinh từ cấu hình câu (`info?` → `reading` → `prep?` → `speak`), TOEIC Q8 không lùi bước, mobile hiện "Bước 2/3"; (7) `practice`: mở modal Nộp sớm → dừng timer + đóng gate; `strict`: modal ghi "Đồng hồ vẫn chạy" + thời gian còn lại.
- **Nghiệm thu:** E2E `mobile-chromium` 360×740: đồng hồ + đề trong màn hình đầu ở mọi pha; đồng hồ ≥ 28px (≥ 40px khi `speak`), Cue Card/đề ≥ 16px; ảnh đề chạm để phóng to; biểu đồ TOPIK chuyển sang thanh HTML chữ ≥ 14px, bảng trong `<details>`; chỉ còn 1 nút "Nộp bài" ghost; IELTS P1/P3 chỉ 1 điều khiển nói (mic chính); copy không còn "VAD/PTT/.m4a"; interstitial 1,5–2s giữa Part (không đếm giờ); `reconnectPausedSec` lưu vào phiên; mặc định `practice` cho track `beginner`.
- **Bundle:** chunk Stage (+ file bíp tĩnh, không phải JS).
- **Rủi ro/bất biến:** `BR-05` (chờ `ReadingPrompt` trước Prep/Speak, giữ `automaticActivityDetection.disabled`), `BR-07` (bíp không vào WAV), `BR-13`; dừng đồng hồ chỉ khi mất kết nối thật (không có nút pause thủ công ở `strict`); giữ `data-testid` exam.
- **Phụ thuộc:** đợt 1; `WP-2.1` (dock, Pill), `WP-2.2` (`StageContextRail`). **Cỡ:** M+ (cận L). **Điểm tách:** `UX-MODE-11`/`UX-MODE-12` (lightbox, biểu đồ HTML) chuyển `WP-3.5`. **Model:** sonnet.

#### `WP-2.6` — Các chế độ Drill trên `PhaseBar`, `OD-06`, mức sửa lỗi

- **Mục tiêu:** mọi drill dùng `PhaseBar` thống nhất (pha `ready`, mốc giờ có announcer, badge tạm dừng, đúng 1 CTA kế tiếp), Pronunciation A0 không có tiếng Việt trong audio, núm "mức sửa lỗi" theo mode, Placement/StudyPath rõ ràng.
- **ID:** `UX-MODE-18`, `UX-MODE-19` (Debate chỉ hiển thị chữ/nghĩa), `UX-MODE-20`, `UX-MODE-21` (áp dụng), `UX-MODE-22`, `UX-MODE-23`, `UX-MODE-24`, `UX-MODE-25`, `UX-MODE-26`, `UX-MODE-27`, `UX-MODE-28`, `UX-MODE-29`, `UX-MODE-30`, `UX-MODE-31`, `UX-MODE-32`, `UX-MODE-33`, `UX-MODE-34`, `UX-NAV-14`, `UX-NAV-15`, `UX-XC-08` (áp dụng mốc giờ + gia hạn), `UX-BM-03`.
- **File sở hữu:** `src/ui/components/m3/DiaryTimerBar.tsx`, `m3/Drill432Panel.tsx`, `m3/DebateSetupBar.tsx`, `m3/InterpretControls.tsx`, `m3/StudyPathPanel.tsx` (lượt 2.B), `m4/ReflexStageBar.tsx`, `m4/RetellPhaseBar.tsx`, `m4/PronunciationDrillPanel.tsx`, `m4/DebateStagePanel.tsx`, `ShadowingStage.tsx`, `QuickPlacementModal.tsx`, `src/state/runners/*.ts`, `shadowingRunner.ts`, `placementRunner.ts`, `src/state/sessionStore.ts`, `sessionTypes.ts`, `liveEventHandler.ts` (lượt 2.B), `src/core/gemini/PromptBuilder.ts`, `src/ui/utils/languageHelpers.ts` (lượt 2.B: `isAdvancedBand`), `src/locales/vi/uxDrill.json`; test: `tests/state/m4Runners.test.ts`, `sessionStore.test.ts`, `tests/ui/M4SpeakingModes.test.tsx`, `M2Features.test.tsx`, `tests/e2e/m3-advanced-modes.spec.ts`, `m4-speaking-modes.spec.ts`, mới `tests/core/ux-v2-prompt-pronunciation-a0.test.ts`, `tests/core/ux-v2-prompt-correction-level.test.ts`, `tests/state/ux-v2-drill-ready.test.ts`, `tests/ui/ux-v2-drill-phase-bars.test.tsx`, `tests/ui/ux-v2-placement.test.tsx`.
- **TDD:** (1) hợp đồng prompt: `pronunciation` + A0/`beginner` → `systemInstruction` **không** yêu cầu chêm mẹo tiếng Việt vào câu nói; `feedbackVi` vẫn hiển thị trên panel; `pronunciation` + B1 không đổi; (2) `correctionLevel`: Roleplay → recast ngầm + dồn Debrief; Coach → yêu cầu nói lại 1 lần; Exam → không sửa (bất kể setting); (3) Diary/4-3-2 sau `setupComplete` vào pha `ready`: timer không chạy, gate đóng tới khi bấm "Bắt đầu nói" (mở gate đồng bộ trong click); vẫn chặn `realtimeInput` tới `setupComplete`; (4) Pronunciation `done` và Retell sau ≥ 2 lượt QA có CTA primary "Kết thúc & xem Debrief"; (5) elapsed Retell nằm trong store, vàng ở 60s, đỏ ở 90s, không reset khi remount; (6) Reflex không đổi giới hạn khi đồng hồ chạy, hiện "—" khi chưa có latency, trạng thái `waiting_question`; (7) Placement: đóng khi đã có ≥ 1 nấc → hỏi xác nhận; "Hoàn tất" chỉ bật khi có ≥ 1 clip; màn kết quả có CTA chính "Nói bài đầu tiên ở {level}" (gọi `initOnUserGesture` trước tiên).
- **Nghiệm thu:** 8 thanh pha cũ dùng `PhaseBar` (hoặc bọc nó); mốc 30/10/0s có announcer cho Diary/4-3-2/Reflex/Retell; badge "Tạm dừng" + "Tiếp tục"; Shadowing bỏ PTT riêng, có "Câu x/y" + ✓; Pronunciation: nhãn theo Tap-to-Toggle, "Chấm phát âm: Đạt 3/4", màu feedback theo kết quả, nút gộp; Debate có chuyển pha thủ công + "Lượt 3/6"; Interpret có quy tắc `VI ➜ EN`, ẩn "Rollover"; tiêu đề Việt hóa; StudyPath có badge loại bài + thời lượng, "Đánh dấu xong" thành nút phụ; mọi chuỗi m4 qua `t()`.
- **Bundle:** entry ≤ +0,5 KiB (runner thuộc đường import của `sessionStore`); panel lazy.
- **Rủi ro/bất biến:** `BR-08` (A0 audio thuần ngôn ngữ đích), `ADR-002` (nút "Bắt đầu nói" là gesture), gate `setupComplete`, `BR-07`.
- **Phụ thuộc:** đợt 1 (`PhaseBar`), `WP-2.1`, `WP-2.2`. **Cỡ:** M+ (cận L). **Điểm tách:** `UX-MODE-28`, `UX-MODE-29`, `UX-MODE-30`, `UX-MODE-32`, `UX-MODE-34` (P2–P3, trình bày) chuyển `WP-3.5`. **Model:** sonnet.

#### `WP-2.7` — IA 4 tab, lịch sử điều hướng & Back, tab Khám phá

- **Mục tiêu:** IA Nói · Khám phá · Ôn tập · Cài đặt; `pushState/popstate` + Back Android (tồn đọng **(c)**); deep link; Kho tình huống đúng cấp, tìm toàn kho, trạng thái lỗi/rỗng/tải đúng.
- **ID:** `UX-NAV-01`, `UX-NAV-02`, `UX-NAV-03`, `UX-NAV-04`, `UX-NAV-05`, `UX-NAV-06`, `UX-NAV-07`, `UX-NAV-23`, `UX-NAV-26`, `UX-NAV-27`, `UX-NAV-28`, `UX-NAV-29` (Kho), `UX-NAV-30`, `UX-NAV-31`, `UX-NAV-32`, `UX-NAV-33`, `UX-NAV-34`, `UX-NAV-35`, `UX-NAV-40`, `UX-NAV-41`, `UX-XC-40`.
- **File sở hữu:** `src/App.tsx` (lượt 2.B), `src/ui/nav/NavHistory.ts`, `useBackButton.ts`, `deepLinks.ts` (mới), `src/ui/screens/ExploreScreen.tsx`, `ReviewScreen.tsx` (mới), `LibraryScreen.tsx` (lượt 2.B), `src/ui/components/m4/CatalogBrowser.tsx`, `m4/catalogDisplay.ts`, `src/state/appStore.ts` (lượt 2.B), `src/state/uiEphemeralStore.ts` (mới), `vite.config.ts` (manifest `shortcuts`), `package.json`/`package-lock.json` (`@capacitor/app`), `src/locales/vi/uxNav.json`, `vi/nav.json`, `vi/app.json`; test: `tests/e2e/m1-core-flows.spec.ts` (lượt 2.B), mới `tests/ui/ux-v2-nav-history.test.ts`, `tests/ui/ux-v2-app-nav.test.tsx`, `tests/ui/ux-v2-catalog.test.tsx`, `tests/e2e/ux-v2-nav.spec.ts`, `tests/e2e/ux-v2-catalog.spec.ts`.
- **TDD:** (1) `NavHistory`: đổi tab → `pushState({screen})`; `popstate` → khôi phục màn; Back ở tab ≠ Nói → về Nói; Back khi có modal → đóng modal (dùng stack dialog của `WP-1.2`); Back khi `SessionState ∉ {Idle, Debrief}` → mở xác nhận kết thúc, **không** gọi `endSession`, không reload (`BR-31`); (2) listener `backButton` của `@capacitor/app` chỉ đăng ký khi native (mock `import()`), không có chuỗi `@capacitor` trong entry web (check-bundle đã chặn); (3) `?screen=settings`, `?screen=library` (→ `review`) vẫn chạy; `?tab=explore&level=B1&q=…`, `?situation=<id>` chỉ chọn sẵn, **không tự bắt đầu phiên**; (4) Kho: cấp mặc định = `mapBandToCatalogLevel(preferredBand)` ngay lần mount đầu (đỏ: hiện là A1 tại `CatalogBrowser.tsx:66-69`); gõ từ khóa → tìm mọi cấp, có chip "Chỉ cấp B1 ✕", không phân biệt dấu (`normalize('NFD')`); rỗng → "Xóa bộ lọc"/"Tìm ở mọi cấp"/"Tạo 10 tình huống AI về '{query}'"; lỗi tải → "Thử lại", copy offline riêng; xóa tình huống AI → snackbar "Hoàn tác" 5s; (5) thẻ Kho dùng `recommendedModes[0]`, có chip chế độ trên nút.
- **Nghiệm thu:** bottom bar 4 tab (nhãn ≥ 12px) trên mobile, sidebar trên desktop; header chỉ logo + trạng thái; nút đăng nhập ẩn ở header tới khi có ≥ 1 phiên; nút theme bỏ khỏi header mobile; Khám phá gồm Kho + Lộ trình + Đề thi; Ôn tập gồm Sổ lỗi · Cụm câu · Lịch sử · Tiến độ (tab cuộn ngang 1 hàng); bộ lọc/trang/scroll Kho giữ khi quay lại (store tạm, không ghi IndexedDB); catalog chỉ tải khi mở Khám phá hoặc idle; skeleton 4–6 thẻ; đổi trang cuộn về đầu lưới; số tình huống tính từ dữ liệu; manifest có `shortcuts` "Nói ngay", "Ôn lỗi".
- **Bundle:** entry ≤ +1,0 KiB; `ExploreScreen`/`ReviewScreen` lazy.
- **Rủi ro/bất biến:** `BR-31`; `ADR-002` (deep link không tự start); E2E điều hướng cũ phải sửa cùng PR; thêm map tương thích `library → review`.
- **Phụ thuộc:** đợt 1, lượt 2.A. **Cỡ:** M+ (cận L). **Điểm tách:** `UX-NAV-31` (tải trễ + index nhẹ) và `UX-NAV-34` (sheet tạo AI) chuyển `WP-3.3`. **Model:** sonnet.

#### `WP-2.8` — Home v2 & Sheet cấu hình

- **Mục tiêu:** Home "mở lên là nói": Hero một CTA "Nói ngay" hiển thị đúng bài sẽ nói; cấu hình 4 trục vào bottom-sheet; gỡ `QuickSetupBar` khỏi entry.
- **ID:** `UX-NAV-17`, `UX-NAV-18`, `UX-NAV-19`, `UX-NAV-20`, `UX-NAV-21` (Home), `UX-NAV-22`, `UX-NAV-24`, `UX-NAV-25`, `UX-NAV-29` (Hub nuốt lỗi), `UX-NAV-36`, `UX-NAV-50` (CTA khi offline), `UX-NAV-51`, `UX-STG-32` (tách `QuickSetupBar`), `UX-STG-34`, `UX-MODE-06` (chọn `strict/practice` trong sheet), `UX-XC-33` (CTA Home), `UX-XC-37` (prefetch modal Home).
- **File sở hữu:** `src/ui/screens/HomeScreen.tsx` (lượt 2.B), `src/ui/components/m4/HomeSpeakingHub.tsx`, `src/ui/components/QuickSetupBar.tsx`, `src/ui/components/setup/*` (mới: `SetupSheet.tsx`, `useSetupAxes.ts`, `LanguageTrackBandPicker.tsx`, `ExamPartPicker.tsx`, `PartnerSummary.tsx`), `src/ui/components/home/*` (mới: `HomeHero.tsx`, `QuickReviewCard.tsx`, `MoreSuggestions.tsx`, `FirstSessionCard.tsx`), `m4/AiExamGeneratorModal.tsx`, `m4/SpeakingPartnerBar.tsx`, `src/locales/vi/uxHome.json`; test: `tests/ui/HomeAndVault.test.tsx`, `M4CatalogHome.test.tsx`, `tests/e2e/m4-catalog-speaking.spec.ts`, mới `tests/ui/ux-v2-home.test.tsx`, `tests/ui/ux-v2-setup-sheet.test.tsx`, `tests/e2e/ux-v2-home-mobile.spec.ts`.
- **TDD:** (1) Hero hiển thị chính xác bài mà CTA sẽ khởi động (tên + cấp + chế độ + phút) lấy từ planner; bấm CTA gọi `startSession` với đúng tham số đó và `initOnUserGesture` đầu handler; (2) CTA **không bị disable**: thiếu key → mở KeyVault; HTTP → sheet hướng dẫn HTTPS (`LL-AUD-301`); offline → giải thích "cần mạng để nói với AI"; tổ hợp sai → nêu lý do + nút sửa; (3) 0 phiên → thẻ "Buổi nói đầu tiên (60 giây)", ẩn streak; (4) `SetupSheet` đổi trục rồi đóng, không đổi gì khi hủy; (5) AI Exam Generator không gọi `selectSetupAxis` cho tới khi bấm "Thi ngay"/"Chọn đề", khác ngôn ngữ thì xác nhận; (6) Hub lỗi StudyPath → hiện lỗi có "Thử lại".
- **Nghiệm thu:** E2E `mobile-chromium` 360×640: "Nói ngay" trong màn hình đầu; đúng 1 nút primary trên Home; "lỗi đang mở" chỉ còn 1 thẻ "Ôn nhanh"; chọn mục tiêu phút chuyển vào popover vòng tiến độ; ô chọn tình huống ~100 mục bị bỏ, thay bằng "Đổi bài" (mở Khám phá); vùng chạm ≥ 44px, chữ phụ ≥ 12px; nút "Nghe thử" giọng AI chỉ hiện khi có clip tĩnh (xem §7 D-3); giữ `data-testid` `start-session-btn`, `home-stat-*` hoặc cập nhật E2E + `SPEC-P4-M4` trong delta; **entry giảm ≥ 2 KiB**.
- **Bundle:** ≤ −2,0 KiB (bắt buộc).
- **Rủi ro/bất biến:** `ADR-002`; E2E `M1–M4` dựa vào `h1`/`home-stat-*` (`SPEC-P4-M4`); không thêm thư viện.
- **Phụ thuộc:** đợt 1, lượt 2.A; song song `WP-2.7` (Home không sửa `App.tsx`; "Đổi bài" gọi `setActiveScreen('explore')` — hợp đồng tên màn do `WP-2.7` định nghĩa, ghi trong kế hoạch này). **Cỡ:** M+ (cận L). **Điểm tách:** `UX-NAV-25` + `UX-STG-34` (sheet đối tác AI) chuyển `WP-3.5`. **Model:** sonnet.

#### `WP-2.9` — Card chặng (`UX-1.5` → lượt 2.B, `SPEC-UX-VIS-01` §5.7–§5.8) *(mới ở `v1.2`)*

- **Mục tiêu:** card chặng là xương sống dài hạn của Home: `StageTrack` + `XpBar` + chip "Bước n/N", ghi rõ "XP = công sức · Chặng = trình độ đã xác minh", cờ "chưa xác minh" với mốc `self`, mời "Kiểm tra trình độ 3 phút" **một lần** (đóng được). Trạng thái "mở Checkpoint" **ẩn sau hằng số build `JOURNEY_CHECKPOINT_ENABLED = false`** cho tới khi `WP-3.10` merge (không tạo ngõ cụt "thanh đầy mà không có gì mở").
- **File sở hữu:** `src/ui/components/home/JourneyCard.tsx` (mới), `src/locales/vi/uxJourney.json`, test mới `tests/ui/ux-v2-journey-card.test.tsx`; đọc engine qua `import()` (không import tĩnh `xpProgress` từ đồ thị entry — kiểm `grep -l XP_RULES_VERSION dist/assets/index-*.js` rỗng).
- **TDD/nghiệm thu:** trạng thái chưa có key / 0 phiên / mốc `self` / C2 "Về đích" / đổi ngôn ngữ / backup cũ không có mốc / người dùng cũ tràn thanh ngày đầu ("Đầy · +N XP dư", không vẽ quá 100%); bước đang đi = `min(stepIndex + 1, stepsTotal)`, C2 không vẽ "n/0"; `XpBar` thêm `ariaLabel` nếu cần tên khác nhãn; `StageTrack` `srLabel` không nhắc lại "đang ở đây"; nơi gọi `BongCelebrate` đầu tiên gắn `animate` theo `celebrationsEnabled !== false` và có test.
- **Tồn đọng từ `WP-1.5c` (phải quyết trước khi hiện UI chặng):** mốc `self` lật band qua lại (B1 → B2 → B1) đặt lại `anchoredAt` mỗi lần đổi mức, nên XP trong chặng về 0 dù người dùng quay lại mức cũ. `WP-2.9` phải quyết có nhớ thời điểm bắt đầu theo từng mức hay không (xem delta `WP-1.5c` §2).
- **Bundle:** entry 0 (con lazy). **Phụ thuộc:** `UX-1.5`, chạy sau `WP-2.8` (cùng Home). **Cỡ:** M. **Model:** sonnet.

### Đợt 3 — `UX-3` Khác biệt hóa & nền tảng · Lượt 3.A

#### `WP-3.1` — Onboarding: first-run wizard, nói thử không key, BYOK minh bạch

- **Mục tiêu:** từ lúc mở app tới câu nói đầu tiên ≤ 5 chạm (không tính thao tác ở AI Studio); nói thử 100% local không cần key (`OD-04`); giải thích key, chi phí theo **phút nói**, dữ liệu đi đâu.
- **ID:** `UX-NAV-08`, `UX-NAV-09`, `UX-NAV-10` (khối "Vì sao cần key?"), `UX-NAV-12`, `UX-NAV-37`, `UX-STG-30`, `UX-STG-31`, `UX-STG-32` (tách `WarmupCard` phần cần cho trial), `UX-BM-02`, `UX-BM-07`, `UX-BM-08` (onboarding), `UX-AV-07`, `UX-AV-08`.
- **File sở hữu:** `src/ui/components/onboarding/*` (mới: `FirstRunWizard.tsx` lazy, `TryWithoutKey.tsx` lazy, `OnboardingChecklist.tsx`), `src/state/trialRecorder.ts` (mới), `src/state/onboardingStore.ts` (mới: `pendingIntent`), `src/ui/components/KeyVaultModal.tsx`, `GeminiApiKeyPanel.tsx` (phần onboarding), `WarmupCard.tsx` + `src/ui/components/warmup/*` (mới: `useMicCheck.ts`, `WarmupCtaBar.tsx`, `WarmupMissionBrief.tsx`), `src/ui/screens/WarmupScreen.tsx`, `src/ui/screens/HomeScreen.tsx` (đợt 3), `TpmGuardMeter.tsx` (đợt 3), `src/core/config/speakingCost.ts` (mới: hằng số token/giây có nguồn + ngày), `src/locales/vi/uxOnboarding.json`; test: `tests/e2e/m1-core-flows.spec.ts` (đợt 3), mới `tests/state/ux-v2-trial-recorder.test.ts`, `tests/ui/ux-v2-first-run.test.tsx`, `tests/ui/ux-v2-keyvault-intent.test.tsx`, `tests/ui/ux-v2-warmup.test.tsx`, `tests/e2e/ux-v2-first-run.spec.ts`.
- **TDD:** (1) trial: bấm "Nói thử" tạo/resume `AudioContext` **đồng bộ** trong click (spy thứ tự); ghi chỉ khi gate mở và `!isPlaying()`; **0 request mạng** (spy `fetch`/WS); không có `MediaRecorder` (grep test); phát lại được bản ghi của chính mình; (2) wizard E2E (mock Gemini): ngôn ngữ → dán key (kiểm định dạng `AIza…` ngay khi gõ, nút "Dán từ clipboard") → trình độ (tự chọn hoặc placement) → "Nói ngay" ≤ 5 chạm tới `Connecting`; mọi bước có "Bỏ qua"; (3) `pendingIntent`: chạm "Nói" khi chưa có key → KeyVault mở với focus ở ô key; lưu xong nút thành "Tiếp tục: Nói {bài}" và một chạm mới mới khởi động phiên (`ADR-002`); (4) "Vào nói" ở Warm-up hủy `speechSynthesis` và dừng mic-check đồng bộ trước `startSession`; chỉ còn 1 CTA chính + link "Về trang chủ"; (5) TPM hiển thị kèm "≈ X phút nói" từ `speakingCost.ts`.
- **Nghiệm thu:** checklist 3 bước có trạng thái ✓/●/○, mỗi bước bấm được, ẩn khi có phiên đầu ≥ 60s nói; Warm-up luôn dùng được khi chưa có key; copy "100% riêng tư" không còn, thay bằng 3 dòng "dữ liệu đi đâu" kèm điều khoản free tier Gemini (chủ sản phẩm duyệt câu chữ — §7 D-4); không ép đăng nhập Google.
- **Bundle:** entry ≤ +0,5 KiB (wizard/trial lazy).
- **Rủi ro/bất biến:** `ADR-002`, `BR-07`, `BR-03` (không log key dán từ clipboard), `BR-09` (Warm-up 0 REST), không thêm thư viện.
- **Phụ thuộc:** đợt 2. **Cỡ:** M+ (cận L). **Điểm tách:** wizard (`UX-NAV-08/09/12`) và trial (`UX-BM-02`) độc lập — nếu vượt, wizard làm trước, trial chuyển `WP-3.5`. **Model:** sonnet.

#### `WP-3.2` — Ôn tập: Sổ lỗi theo lịch, cụm câu, nghe lại & A/B

- **Mục tiêu:** khép vòng "Nói → nghe lại clip của mình gắn với lỗi → ôn đúng hạn → resolved sau 3 lần nói đúng".
- **ID:** `UX-DBF-19`, `UX-DBF-20`, `UX-DBF-21`, `UX-DBF-22`, `UX-DBF-24`, `UX-DBF-25` (Sổ lỗi), `UX-DBF-26`, `UX-DBF-27`, `UX-DBF-28`, `UX-DBF-29`, `UX-DBF-42`, `UX-DBF-44` (truyền `lang` cho `RubyText`), `UX-DBF-45` (Coaching/Sổ lỗi), `UX-DBF-46` (tách Diagnostics/Coaching ≤ 300 dòng, `WavWaveform`, `TurnPlayer`, `AbCompareButton`, `useKeyGuard`, `usePinPhrase`), `UX-BM-05` (clip theo tiêu chí), `UX-BM-06`, `UX-BM-13`, `UX-AV-06`.
- **File sở hữu:** `src/ui/components/MistakeBankPanel.tsx`, `PhrasebookPanel.tsx` (đợt 3), `src/ui/components/debrief/DebriefCoachingSection.tsx`, `DebriefDiagnosticsGrid.tsx`, `DebriefModeSummary.tsx` (đợt 3, chỉ Pin dùng chung), `src/ui/components/debrief/playback/*` (mới), `src/ui/hooks/useKeyGuard.ts`, `usePinPhrase.ts` (mới), `src/state/retryDrill.ts` (mới: `launchRetryDrill`), `src/core/scoring/MistakeBankManager.ts`, `src/core/storage/types.ts`, `schemas.ts` (đợt 3: `MistakeEntry.dismissedAt?`, `PhrasebookEntry.mastery?: 'new'|'practicing'|'usable'`, `ExtractedMistake.turnIndex?`, `UpgradeLadderItem.turnIndex?`), schema phản hồi evaluator trong `src/core/gemini/` (thêm `turnIndex` **tùy chọn**), `src/locales/vi/uxReview.json`; test: mới `tests/ui/ux-v2-mistake-bank.test.tsx`, `tests/ui/ux-v2-ab-compare.test.tsx`, `tests/core/ux-v2-evaluator-turn-index.contract.test.ts`, `tests/core/ux-v2-mistake-due-sort.test.ts`.
- **TDD:** (1) A/B: lỗi có `turnIndex` → phát đúng clip lượt đó, hiện "A: Lượt #3 của bạn → B: Mẫu"; thiếu `turnIndex` và so khớp mờ dưới ngưỡng → **ẩn** nút A/B (không đoán lượt cuối); (2) một player phát thì player khác dừng; slider có `aria-valuetext` "0:03 / 0:12", kéo bằng pointer; (3) thiếu giọng hệ thống `ja/ko/zh` → báo "Thiết bị chưa có giọng …"; nút A, B tách riêng + "Phát A→B"; (4) Sổ lỗi sắp xếp: đến hạn → open theo `occurrences` → resolved; thanh "N lỗi đến hạn hôm nay — Ôn ngay (~X phút)" dùng `plan-drill-mistakes` của planner; (5) Retry Drill từ Sổ lỗi truyền `track`/`targetBand` (đỏ: hiện không truyền, `MistakeBankPanel.tsx:426-431`); (6) "Không phải lỗi (báo sai)" → `dismissedAt`, loại khỏi injection `BR-18`, có Hoàn tác 5s; (7) cụm câu có trạng thái mới/đang luyện/dùng được; **không** tự đánh dấu khi chỉ lướt qua.
- **Nghiệm thu:** self-playback hiện cặp "AI hỏi → Bạn trả lời", chip lỗi trên lượt tương ứng, lọc "Chỉ lượt có góp ý", thu gọn mặc định; chip nhóm lỗi có icon + nhãn; legend "Sửa đúng 3 buổi khác nhau · lịch 1→3→7→21 ngày"; empty state tone trung tính; lỗi hành động hiện gần item (`actionError` tách khỏi `deleteError`); copy "gài lại" → "nhắc lại một cách tự nhiên"; mỗi file debrief ≤ 300 dòng; schema/contract cập nhật trong delta `SPEC-API-01`/`DOC-05`.
- **Bundle:** chunk Debrief/Review; entry 0.
- **Rủi ro/bất biến:** đổi `responseSchema` evaluator → giữ tương thích bản ghi cũ (A/B ẩn khi thiếu `turnIndex`); `ADR-003` (≤ 5 clip, `MAX_AUDIO_BASE64_BYTES`), `BR-19` (resolved chỉ sau 3 lần đúng), `ADR-002` cho CTA khởi động drill.
- **Phụ thuộc:** đợt 2. **Cỡ:** M+ (cận L). **Điểm tách:** `UX-BM-13` (trạng thái cụm câu) chuyển `WP-3.5`. **Model:** sonnet.

#### `WP-3.3` (`WP-3.3a` từ `v1.2`) — Tiến độ, lịch sử & động lực lành mạnh

- **Mục tiêu:** biểu đồ truy cập được, xu hướng **điểm thật** (chỉ phiên chấm audio), lịch sử có nhóm/lọc/Δ, mục tiêu tuần khoan dung, ghi nhận tiến bộ thật, chia sẻ tóm tắt client-side.
- **ID:** `UX-DBF-25` (Radar), `UX-DBF-31`, `UX-DBF-32`, `UX-DBF-33`, `UX-DBF-34`, `UX-DBF-35`, `UX-DBF-36`, `UX-DBF-37`, `UX-DBF-38`, `UX-DBF-39`, `UX-DBF-40`, `UX-DBF-41`, `UX-DBF-45` (biểu đồ), `UX-NAV-38`, `UX-XC-07`, `UX-BM-14`, `UX-AV-01`, `UX-AV-02`.
- **File sở hữu:** `src/ui/components/m4/SpeakingProgressChart.tsx`, `m3/WeaknessRadarSvg.tsx`, `library/LibraryHistoryPanel.tsx`, `src/ui/screens/ReviewScreen.tsx` (đợt 3), `src/ui/components/debrief/DebriefHeroCard.tsx` (đợt 3), `src/ui/screens/DebriefScreen.tsx` (đợt 3, menu chia sẻ), `src/ui/components/debrief/ShareSummary.tsx` (mới), `m4/HomeSpeakingHub.tsx` (đợt 3), `src/core/scoring/SpeakingStreakCalculator.ts`, `src/core/scoring/progressSeries.ts` (mới), `src/locales/vi/uxProgress.json`; test: mới `tests/ui/ux-v2-progress-chart.test.tsx`, `tests/core/ux-v2-progress-series.test.ts`, `tests/ui/ux-v2-history.test.tsx`, `tests/ui/ux-v2-share-summary.test.tsx`.
- **TDD:** (1) `progressSeries` chỉ lấy phiên `getEvaluationTrustLevel === 'audio'` cho đường band; fallback là điểm rỗng (○) có chú giải; từ đệm phiên fallback = "—" và loại khỏi trung bình Δ; (2) biểu đồ cột: `role="group"`, bảng `sr-only`/"Xem dạng bảng", cột focus được, tooltip mở bằng chạm/focus, đóng bằng Esc, cột đạt mục tiêu có dấu ✓ (không chỉ màu); (3) bộ lọc ngôn ngữ ở cấp tab dùng chung chart + radar; (4) Radar retry truyền `track`/`targetBand`; nút ghi "Luyện Từ vựng · Nghe & Kể lại (~5 phút)"; (5) chip streak theo ngữ cảnh ("Hôm nay đã tính ✓" / "Nói thêm 25 giây để giữ streak"), ẩn khi chưa từng có; celebration chỉ khi có kỷ lục/lỗi resolved 3/3/đạt mục tiêu, tắt được (`celebrationsEnabled`), tôn trọng reduced-motion; (6) chia sẻ: mặc định **không** kèm transcript, `navigator.share` hoặc tải file, 0 request tới server.
- **Nghiệm thu:** lịch sử nhóm theo ngày/tuần, "Tải thêm 20", lọc theo mode, chip Δ band (chỉ phiên audio), nút "Nói lại"; biểu đồ tốc độ có dải tối ưu CEFR, nhãn đơn vị, hit-area ≥ 24px; KPI có Δ so với 14 ngày trước; mục tiêu "phút nói/tuần" khoan dung; **không** league, không trả tiền/đổi để sửa streak, không thông báo đánh vào nỗi sợ mất.
- **Bundle:** chunk Review/Debrief lazy; entry 0.
- **Rủi ro/bất biến:** không log transcript (`SPEC-ERR-01`), `BR-35` (chia sẻ không qua `/api/sync`), SVG thuần.
- **Phụ thuộc:** đợt 2. **Cỡ:** M+. **Điểm tách:** `UX-DBF-41` (chia sẻ) chuyển `WP-3.5`. **Model:** sonnet.

#### `WP-3.3b` — XP ở Debrief, ăn mừng, bản đồ chặng *(tách từ `WP-3.3` ở `v1.2`, `SPEC-UX-VIS-01` §5.8)*

- **Mục tiêu:** XP ở Debrief theo từng dòng (`lastSessionBreakdown`: nói / xong buổi / sửa lỗi), ăn mừng khi lên chặng hoặc sửa lỗi **3/3** (Bóng ăn mừng, tắt được bằng `celebrationsEnabled`, tôn trọng giảm chuyển động), bản đồ 7 chặng và XP trọn đời ở Ôn tập, sticker cho Debrief/Ôn tập. `WP-3.3` cũ đổi tên thành **`WP-3.3a`** (phạm vi cũ: tiến độ & lịch sử).
- **Ràng buộc:** +25 của engine là "lần xác nhận thứ 3" (khác huy hiệu 3/3 của Sổ lỗi, `SPEC-SCORE-01` §2.9) — không suy từ trạng thái Sổ lỗi; UI xác nhận xóa phiên phải nói XP của phiên mất theo; không Bóng trên kết quả họ `exam`.
- **Bundle:** chunk lazy; entry 0. **Phụ thuộc:** `WP-2.9`, `WP-3.3a`. **Cỡ:** M. **Model:** sonnet.

#### `WP-3.10` — Checkpoint *(mới ở `v1.2`, `SPEC-UX-VIS-01` §5.6, `BR-37`)*

- **Mục tiêu:** mở khi thanh đầy hoặc đường tắt (≥ 2 phiên chấm audio đạt band chặng kế tiếp trong 14 ngày); bộ đề theo cấp đích (không dùng 4 nấc placement), dừng sớm khi đã rõ đạt; chỉ xác minh khi gửi clip và được chấm (`clips.length > 0`, không `fallbackUsed`) — chấm bằng chữ là **không kết luận**; đậu → mốc `checkpoint` + màn "Lên chặng!" (đề nghị nhảy cóc có xác nhận); chưa đậu → Bóng động viên, nhận xét "gần đạt", nhiệm vụ tập trung 3 buổi trong ≥ 2 ngày rồi mới thi lại; lưu lịch sử lần thi (`DOC-05`). **Bật `JOURNEY_CHECKPOINT_ENABLED`.** Cần cơ chế ghi đè tường minh cho hạ cấp do người dùng xác nhận (phép gộp đồng bộ không bao giờ hạ mức xác minh).
- **Phụ thuộc:** `WP-2.9`, `WP-3.3b`. **Cỡ:** M+. **Model:** sonnet.

#### `WP-3.4` — Nền tảng native, PWA & desktop

- **Mục tiêu:** khóa màn hình không cắt phiên, rung đúng nền tảng, safe-area native, hướng dẫn quyền mic có "Mở cài đặt", hotkey Tauri hiển thị/báo lỗi/menu, cảnh báo Bluetooth, hộp thoại quyền tiếng Việt, gợi ý cài PWA.
- **ID:** `UX-DS-17` (native), `UX-DS-30` (xác minh), `UX-STG-11` (native), `UX-XC-25`, `UX-XC-28` (native), `UX-XC-41`, `UX-XC-42` (cấu hình Capacitor edge-to-edge), `UX-XC-44`, `UX-XC-45` (gợi ý cài đặt PWA), `UX-XC-46`, `UX-BM-10`, `UX-BM-11`.
- **File sở hữu:** `src/App.tsx` (đợt 3), `src/main.tsx` (đợt 3), `package.json`/`package-lock.json` (đợt 3: `@capacitor/haptics`, plugin keep-awake — chỉ `import()` động trên native), `capacitor.config.ts`, `android/app/src/main/res/values-vi/strings.xml` (mới), `ios/App/App/vi.lproj/InfoPlist.strings` (mới), `src-tauri/src/**` (menu Edit/Quit/About), `src/adapters/*/haptics*`, `keepAwake*`, `appSettings*` (mới), `src/adapters/tauri/TauriHotkeyAdapter.ts`, `src/ui/hooks/useWakeLock.ts`, `useBluetoothInputWarning.ts` (mới), `src/ui/hooks/useHoldPttPointer.ts`, `useStageShortcuts.ts` (đợt 3: báo lỗi đăng ký hotkey), `src/ui/components/MicPttControl.tsx` (đợt 3: nút "Mở cài đặt" native), `src/ui/screens/StageScreen.tsx` (đợt 3: footer hotkey Tauri, banner Bluetooth), `src/ui/components/PwaUpdateBanner.tsx` (đợt 3), `src/ui/components/pwa/InstallPrompt.tsx` (mới), `src/locales/vi/uxPlatform.json`; test: mới `tests/adapters/ux-v2-haptics.test.ts`, `tests/ui/ux-v2-wake-lock.test.ts`, `tests/ui/ux-v2-install-prompt.test.tsx`, `tests/adapters/ux-v2-tauri-hotkey.test.ts`, `tests/ui/ux-v2-bluetooth-warning.test.ts`.
- **TDD:** (1) `useWakeLock`: xin `navigator.wakeLock.request('screen')` khi `SessionState ∈ {Connecting, SetupPending, Ready, Reconnecting}`, nhả khi `Idle/Debrief/hidden`, bị từ chối → báo nhẹ, không lỗi; (2) haptics: web có `vibrate` → gọi; iOS web (không có) → tín hiệu thị giác; native → plugin; `hapticsEnabled=false` → không gì; không phát earcon trong lúc ghi WAV; (3) hotkey Tauri đăng ký lỗi → toast, footer hiện `Ctrl/Cmd+Shift+Space` khi `VITE_TARGET=tauri`; (4) nhãn thiết bị input chứa "Bluetooth"/"AirPods"/"HFP" → banner gợi ý dùng mic điện thoại (heuristic, ghi rõ độ tin cậy); (5) gợi ý cài PWA chỉ sau 2 phiên hoàn tất, không bao giờ trong phiên, nhớ "Để sau".
- **Nghiệm thu:** check-bundle web không có `@capacitor`/`@tauri-apps` trong entry; `VITE_TARGET=capacitor` và `tauri` build + check-bundle xanh; `Info.plist`/`strings.xml` có bản tiếng Việt cho quyền micro; delta liệt kê mục cần thiết bị thật (§6).
- **Bundle:** entry ≤ +0,5 KiB; plugin native không vào bundle web.
- **Rủi ro/bất biến:** `BR-31` (không reload), wake lock tốn pin (`R8` audit 06), Android targetSdk 35 edge-to-edge, `ADR-001` (APK nhẹ).
- **Phụ thuộc:** đợt 2. **Cỡ:** M+. **Điểm tách:** menu Tauri (`UX-XC-46` phần Rust) chuyển sau `Gate M3-Device`. **Model:** sonnet.

#### `WP-3.5` — Quét cuối, khóa lint & tài liệu *(tuần tự, cuối cùng)*

- **Mục tiêu:** dọn phần còn lại theo quy tắc DS v2 trên toàn repo, nâng lint i18n lên `error`, xóa khóa chết, axe 0 vi phạm trên mọi màn, chụp baseline visual, hoàn tất tài liệu.
- **ID:** `UX-DS-04` (thay `focus-visible:ring-*` bằng `.lingo-focusable`), `UX-DS-08` (call site còn lại), `UX-DS-09` (`max-sm:min-h-11` còn lại), `UX-DS-12` (`text-[11px]`/`[10px]` → `text-2xs`), `UX-DS-14` (phần còn lại), `UX-DS-18` (`vh` → `dvh`), `UX-DBF-45` (phần còn lại), `UX-XC-16`, `UX-XC-17`, `UX-XC-18` (hoàn tất + `error`), `UX-XC-21` (áp glossary vào chuỗi còn lại), `UX-XC-22` (xóa khóa chết), `UX-XC-23` (chuyển `'vi-VN'`/`'en-US'` hardcode sang `format.ts`), `UX-XC-29` (`role="alert"` còn lại → `InlineAlert`), `UX-XC-50` (cổng axe 0), `UX-XC-52` (baseline), `UX-XC-53` (test component còn thiếu), `UX-XC-54` (spec), cùng mọi mục được chuyển tới đây qua "điểm tách".
- **File sở hữu:** toàn repo (chạy một mình); `src/locales/vi/*.json`, `eslint.config.js`, `tests/e2e/ux-v2-visual.spec.ts` (mới, `toHaveScreenshot` ≈ 25 trạng thái × 2 theme × 2 viewport, mask waveform/đồng hồ), `tests/e2e/ux-v2-a11y.spec.ts` (mở rộng toàn màn + 7 modal).
- **TDD:** (1) test grep: không còn `text-[10px]`, `text-[11px]`, `focus-visible:ring-` (ngoài allowlist), `max-h-[..vh]` trong `src/ui`; (2) `check-locales` 0 thiếu, 0 thừa; (3) ESLint rule tiếng Việt ở mức `error` xanh; (4) axe E2E 0 `serious/critical` cho Home, Warmup, Stage (8 mode qua mock), Debrief (`text_fallback`), Ôn tập, Khám phá, Cài đặt, 7 modal, cả dark/light.
- **Nghiệm thu:** toàn bộ cổng §4 xanh; entry ≤ `159.970 B`.
- **Bundle:** dự kiến giảm (chuỗi class ngắn hơn).
- **Rủi ro/bất biến:** codemod làm vỡ `getByText`/`getByRole(name)` (`R2` audit 06) → chạy theo lô từng thư mục, test sau mỗi lô.
- **Phụ thuộc:** `WP-3.1..3.4` (bản `v1.2` trên nhánh `UX-1.5` thêm `WP-3.10` Checkpoint). **Cỡ:** ~~M~~ → **Sonnet M+ có điểm tách** (`v1.2`, `SPEC-UX-VIS-01` §5.8): thêm sticker cho Cài đặt, Thư viện, modal và các bề mặt còn lại; **điểm tách:** sticker cho modal chuyển gói sau nếu vượt cỡ. **Model:** sonnet (haiku cho phần codemod/chuỗi cơ học).
- **Ghi chú gộp `main` (`v1.3`, 2026-12-11):** `WP-3.5` (cùng `WP-3.6..3.9`) đã xong trên `main` **trước** khi `UX-1.5` vào, nên phần sticker cho Cài đặt/Thư viện/modal **không** nằm trong `WP-3.5` đã đóng — nó thành việc tiếp nối sau đợt `UX-1.5`, cùng `WP-2.9`, `WP-3.3b` và `WP-3.10`.

---

## 3. Bảng phủ (coverage) — 275 ID trong 7 báo cáo

Ký hiệu trạng thái: **WP** = có gói xử lý · **HF (xong)** = đã xử lý hoàn toàn bởi `HF-01..08`, không lập lại · **HF+WP** = HF xử lý một phần, phần còn lại ở gói · **Loại (A/B/C)** = loại khỏi đợt này theo §0 yêu cầu. Cột "Thiết bị" đánh dấu mục còn cần xác minh trên máy thật dù code đã nằm trong gói (xem §6).

### 3.1. `AUDIT-UX-01` — Design system (30)

| ID | Trạng thái | Gói | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-DS-01` | HF+WP | `HF-08` (KeyVault); `WP-1.1` (StudyPath:412, quy tắc `--on-*`) | |
| `UX-DS-02` | WP | `WP-1.2` | |
| `UX-DS-03` | WP | `WP-1.2` | ✓ |
| `UX-DS-04` | WP | `WP-1.1`, `WP-3.5` | ✓ |
| `UX-DS-05` | WP | `WP-1.1` | |
| `UX-DS-06` | WP | `WP-1.2` | ✓ |
| `UX-DS-07` | WP | `WP-1.2` | |
| `UX-DS-08` | WP | `WP-1.3`, `WP-3.5` | ✓ |
| `UX-DS-09` | WP | `WP-1.1`, `WP-1.3`, `WP-3.5` | |
| `UX-DS-10` | WP | `WP-1.1`, `WP-1.4` | ✓ |
| `UX-DS-11` | WP | `WP-1.1` | |
| `UX-DS-12` | WP | `WP-1.1`, `WP-3.5` | |
| `UX-DS-13` | WP | `WP-1.3` (+ lớp CSS `WP-1.1`) | |
| `UX-DS-14` | WP | `WP-1.1`, `WP-2.2`, `WP-3.5` | ✓ |
| `UX-DS-15` | WP | `WP-1.1` | ✓ |
| `UX-DS-16` | WP | `WP-1.1` | ✓ |
| `UX-DS-17` | WP | `WP-1.1`, `WP-1.4`, `WP-3.4` | ✓ |
| `UX-DS-18` | WP | `WP-1.1`, `WP-3.5` | ✓ |
| `UX-DS-19` | WP | `WP-1.1`, `WP-1.2` | |
| `UX-DS-20` | WP | `WP-1.2` | ✓ |
| `UX-DS-21` | WP | `WP-1.1` | |
| `UX-DS-22` | WP | `WP-1.4` | |
| `UX-DS-23` | WP | `WP-1.1` (+ cổng 1: `SPEC-UX-01`) | |
| `UX-DS-24` | WP | `WP-1.3` | |
| `UX-DS-25` | WP | `WP-1.4` | |
| `UX-DS-26` | WP | `WP-1.4` | |
| `UX-DS-27` | WP | `WP-1.4` | |
| `UX-DS-28` | WP | `WP-1.1` | |
| `UX-DS-29` | WP | `WP-1.2` | |
| `UX-DS-30` | WP | `WP-1.1`, `WP-3.4` | ✓ |

### 3.2. `AUDIT-UX-02` — Điều hướng, Home, Library, Settings (52)

| ID | Trạng thái | Gói | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-NAV-01` | WP | `WP-2.7` (tồn đọng (c)) | ✓ |
| `UX-NAV-02` | WP | `WP-2.7` | |
| `UX-NAV-03` | WP | `WP-2.7` | |
| `UX-NAV-04` | WP | `WP-2.7` | ✓ |
| `UX-NAV-05` | WP | `WP-2.7` | |
| `UX-NAV-06` | WP | `WP-2.7` | |
| `UX-NAV-07` | WP | `WP-2.7` | |
| `UX-NAV-08` | WP | `WP-3.1` | |
| `UX-NAV-09` | WP | `WP-3.1` | |
| `UX-NAV-10` | WP | `WP-3.1`, `WP-2.4` | |
| `UX-NAV-11` | WP + Loại (B) một phần | `WP-2.4` (copy động trung thực); công tắc opt-in/mặc định tắt và mô hình khóa → §7 D-1, D-2 | ✓ |
| `UX-NAV-12` | WP | `WP-3.1` | ✓ |
| `UX-NAV-13` | WP | `WP-2.4` | |
| `UX-NAV-14` | WP | `WP-2.6` | |
| `UX-NAV-15` | WP | `WP-2.6` | |
| `UX-NAV-16` | WP | `WP-1.4` | ✓ |
| `UX-NAV-17` | WP | `WP-2.8` | ✓ |
| `UX-NAV-18` | WP | `WP-2.8` | |
| `UX-NAV-19` | WP | `WP-2.8` | |
| `UX-NAV-20` | WP | `WP-2.8` | |
| `UX-NAV-21` | WP | `WP-2.8`, `WP-2.4` | |
| `UX-NAV-22` | WP | `WP-2.8` | |
| `UX-NAV-23` | WP | `WP-2.7` | |
| `UX-NAV-24` | WP | `WP-2.8` | |
| `UX-NAV-25` | WP | `WP-2.8` | |
| `UX-NAV-26` | WP | `WP-2.7` | |
| `UX-NAV-27` | WP | `WP-2.7` | |
| `UX-NAV-28` | WP | `WP-2.7` | |
| `UX-NAV-29` | WP | `WP-2.7` (Kho), `WP-2.8` (Hub) | |
| `UX-NAV-30` | WP | `WP-2.7` | |
| `UX-NAV-31` | WP | `WP-2.7` | ✓ |
| `UX-NAV-32` | WP | `WP-2.7` | |
| `UX-NAV-33` | WP | `WP-2.7` | |
| `UX-NAV-34` | WP | `WP-2.7` | |
| `UX-NAV-35` | WP | `WP-2.7` (đếm từ dữ liệu) + cổng 2 (sửa số 2.400 trong `PROJECT_STATE`/`SPEC-P4-M4`; `validate:packs` xác nhận 2.900 theo §8 B-2 spec) | |
| `UX-NAV-36` | WP | `WP-2.8` | ✓ |
| `UX-NAV-37` | WP | `WP-3.1` | |
| `UX-NAV-38` | WP | `WP-3.3` | |
| `UX-NAV-39` | HF (xong) | `HF-01` (`LibraryHistoryPanel` dùng trust level) | |
| `UX-NAV-40` | WP | `WP-2.7` | |
| `UX-NAV-41` | WP | `WP-2.7` | |
| `UX-NAV-42` | HF+WP | `HF-02`; `WP-2.4` (mốc "Sao lưu lần cuối") | |
| `UX-NAV-43` | HF+WP | `HF-03`; `WP-2.4` (model Evaluator/Translate đã khám phá) | |
| `UX-NAV-44` | WP | `WP-2.4` (tồn đọng (d)) | |
| `UX-NAV-45` | WP | `WP-2.4` (tồn đọng (d)) | |
| `UX-NAV-46` | WP | `WP-2.4` | |
| `UX-NAV-47` | WP | `WP-2.4` | |
| `UX-NAV-48` | WP | `WP-1.4` | |
| `UX-NAV-49` | WP | `WP-2.4` | |
| `UX-NAV-50` | WP | `WP-1.4`, `WP-2.8` | |
| `UX-NAV-51` | WP | `WP-2.8` | |
| `UX-NAV-52` | WP | `WP-1.4` | |

### 3.3. `AUDIT-UX-03` — Stage (35)

| ID | Trạng thái | Gói | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-STG-01` | HF+WP | `HF-04`; `WP-2.1` (chạm mic = chen lời) | |
| `UX-STG-02` | HF+WP | `HF-04`; `WP-2.1` (Waveform/Pill đọc selector) | ✓ |
| `UX-STG-03` | HF (xong) | `HF-04` (`exam_recording`) | |
| `UX-STG-04` | HF+WP | `HF-05`; `WP-2.1` (Turn Pill) | ✓ |
| `UX-STG-05` | HF+WP | `HF-05`; `WP-2.5` (Gợi ý + `⋯`) | |
| `UX-STG-06` | HF+WP | `HF-05`; `WP-2.2` (Sheet thật) | ✓ |
| `UX-STG-07` | WP | `WP-2.2` | ✓ |
| `UX-STG-08` | WP | `WP-1.0` (API), `WP-2.2` | ✓ |
| `UX-STG-09` | WP | `WP-2.1` | ✓ |
| `UX-STG-10` | WP | `WP-2.1` | |
| `UX-STG-11` | WP | `WP-2.1`, `WP-3.4` | ✓ |
| `UX-STG-12` | WP | `WP-2.1`, `WP-2.5` | ✓ |
| `UX-STG-13` | WP | `WP-2.1` | |
| `UX-STG-14` | WP | `WP-2.2` | |
| `UX-STG-15` | WP | `WP-2.1`, `WP-2.2` | ✓ |
| `UX-STG-16` | WP | `WP-2.2`, `WP-2.1` | ✓ |
| `UX-STG-17` | WP | `WP-2.2` | |
| `UX-STG-18` | WP | `WP-2.2` | |
| `UX-STG-19` | WP | `WP-2.2` | |
| `UX-STG-20` | WP | `WP-2.2` | |
| `UX-STG-21` | WP | `WP-2.2`, `WP-2.4` | |
| `UX-STG-22` | WP | `WP-2.1` | |
| `UX-STG-23` | WP | `WP-2.1` | |
| `UX-STG-24` | HF (xong) | `HF-04` (nhãn theo `selectMicUiState` cho `inactive`/`connecting`/`error`) | |
| `UX-STG-25` | WP | `WP-2.1` | |
| `UX-STG-26` | WP | `WP-2.1` | |
| `UX-STG-27` | WP | `WP-2.1` | |
| `UX-STG-28` | HF+WP | `HF-06`; `WP-2.5` | ✓ |
| `UX-STG-29` | WP | `WP-2.2`, `WP-2.5` | |
| `UX-STG-30` | WP | `WP-3.1` | |
| `UX-STG-31` | WP | `WP-3.1` | |
| `UX-STG-32` | WP | `WP-2.8` (`QuickSetupBar`), `WP-3.1` (`WarmupCard`) | |
| `UX-STG-33` | WP | `WP-2.1` | |
| `UX-STG-34` | WP + Loại (B) một phần | `WP-2.8` (nút, ẩn khi thiếu clip); tạo clip giọng mẫu → §7 D-3 | |
| `UX-STG-35` | WP | `WP-2.1` | |

### 3.4. `AUDIT-UX-04` — Exam & Drill (34)

| ID | Trạng thái | Gói | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-MODE-01` | HF+WP | `HF-06`; `WP-2.5` | ✓ |
| `UX-MODE-02` | WP | `WP-2.5` | ✓ |
| `UX-MODE-03` | WP | `WP-2.5` | ✓ |
| `UX-MODE-04` | WP | `WP-2.5` | |
| `UX-MODE-05` | WP | `WP-2.5` | |
| `UX-MODE-06` | WP | `WP-2.5`, `WP-2.8` | |
| `UX-MODE-07` | WP | `WP-2.5` | ✓ |
| `UX-MODE-08` | WP | `WP-2.5` | |
| `UX-MODE-09` | WP | `WP-2.5` | |
| `UX-MODE-10` | WP | `WP-2.5` | |
| `UX-MODE-11` | WP | `WP-2.5` | ✓ |
| `UX-MODE-12` | WP | `WP-2.5` | ✓ |
| `UX-MODE-13` | WP | `WP-2.5` | |
| `UX-MODE-14` | WP | `WP-2.5` | |
| `UX-MODE-15` | WP | `WP-2.5` | |
| `UX-MODE-16` | WP | `WP-2.5` | |
| `UX-MODE-17` | HF+WP | `HF-07`; `WP-2.2` (tồn đọng (a)) | ✓ |
| `UX-MODE-18` | WP | `WP-2.6` (`OD-06`) | ✓ |
| `UX-MODE-19` | WP | `WP-2.2` (chặn TTS tập trung), `WP-2.6` (Debate chỉ chữ) | ✓ |
| `UX-MODE-20` | WP | `WP-2.6` | ✓ |
| `UX-MODE-21` | WP | `WP-1.3`, `WP-2.6` | |
| `UX-MODE-22` | WP | `WP-2.6` | |
| `UX-MODE-23` | WP | `WP-2.6` | |
| `UX-MODE-24` | WP | `WP-2.6` | |
| `UX-MODE-25` | WP | `WP-2.6` | |
| `UX-MODE-26` | WP | `WP-2.6` | |
| `UX-MODE-27` | WP | `WP-2.6` | |
| `UX-MODE-28` | WP | `WP-2.6` | |
| `UX-MODE-29` | WP | `WP-2.6` | |
| `UX-MODE-30` | WP | `WP-2.6` | |
| `UX-MODE-31` | WP | `WP-2.6` | |
| `UX-MODE-32` | WP | `WP-2.6` | |
| `UX-MODE-33` | WP | `WP-2.6` | |
| `UX-MODE-34` | WP | `WP-2.6` | |

### 3.5. `AUDIT-UX-05` — Debrief, tiến độ, ghi nhớ (47)

| ID | Trạng thái | Gói | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-DBF-01` | HF (xong) | `HF-01` (ẩn band khi `placeholder`, nhãn "Ước lượng", màu trung tính, ẩn tiêu chí giả); phần vòng điểm theo dõi ở `UX-DBF-06` | |
| `UX-DBF-02` | HF (xong) | `HF-01` (`debrief-mistakes-no-data`, `noUpgradeData`) | |
| `UX-DBF-03` | HF (xong) | `HF-01` (`debrief-no-wav-notice`, `audioPurged`) | ✓ |
| `UX-DBF-04` | HF (xong) | `HF-01` (History + bảng xu hướng dùng trust level); đường xu hướng điểm mới ở `UX-DBF-32` | |
| `UX-DBF-05` | WP | `WP-2.3` | |
| `UX-DBF-06` | WP | `WP-2.3` | |
| `UX-DBF-07` | WP | `WP-2.3` | |
| `UX-DBF-08` | WP | `WP-2.3` | |
| `UX-DBF-09` | WP | `WP-2.3` | |
| `UX-DBF-10` | WP | `WP-2.3` | ✓ |
| `UX-DBF-11` | WP | `WP-2.3` | |
| `UX-DBF-12` | WP | `WP-2.3` | |
| `UX-DBF-13` | WP | `WP-2.3` | |
| `UX-DBF-14` | WP | `WP-2.3` | |
| `UX-DBF-15` | WP | `WP-2.3` | |
| `UX-DBF-16` | WP | `WP-2.3` | ✓ |
| `UX-DBF-17` | WP | `WP-2.3` | |
| `UX-DBF-18` | WP | `WP-2.3` | |
| `UX-DBF-19` | WP | `WP-3.2` | |
| `UX-DBF-20` | WP | `WP-3.2` | ✓ |
| `UX-DBF-21` | WP | `WP-3.2` | |
| `UX-DBF-22` | WP | `WP-3.2` | ✓ |
| `UX-DBF-23` | WP | `WP-2.3` | |
| `UX-DBF-24` | WP | `WP-3.2` | |
| `UX-DBF-25` | WP | `WP-3.2` (Sổ lỗi), `WP-3.3` (Radar) | |
| `UX-DBF-26` | WP | `WP-3.2` | |
| `UX-DBF-27` | WP | `WP-3.2` | |
| `UX-DBF-28` | WP | `WP-3.2` | |
| `UX-DBF-29` | WP | `WP-3.2` | |
| `UX-DBF-30` | WP | `WP-2.3` | |
| `UX-DBF-31` | WP | `WP-3.3` | ✓ |
| `UX-DBF-32` | WP | `WP-3.3` | |
| `UX-DBF-33` | WP | `WP-3.3` | |
| `UX-DBF-34` | WP | `WP-3.3` | |
| `UX-DBF-35` | WP | `WP-3.3` | |
| `UX-DBF-36` | WP | `WP-3.3` | |
| `UX-DBF-37` | WP | `WP-3.3` | |
| `UX-DBF-38` | WP | `WP-3.3` | ✓ |
| `UX-DBF-39` | WP | `WP-3.3` | |
| `UX-DBF-40` | WP | `WP-3.3` | |
| `UX-DBF-41` | WP | `WP-3.3` | |
| `UX-DBF-42` | WP | `WP-3.2` | |
| `UX-DBF-43` | WP | `WP-2.3` | ✓ |
| `UX-DBF-44` | WP | `WP-1.1`, `WP-3.2` | ✓ |
| `UX-DBF-45` | WP | `WP-2.3`, `WP-3.2`, `WP-3.3`, `WP-3.5` | |
| `UX-DBF-46` | WP | `WP-2.3`, `WP-3.2` | |
| `UX-DBF-47` | WP | `WP-2.3` | |

### 3.6. `AUDIT-UX-06` — Xuyên suốt (54)

| ID | Trạng thái | Gói | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-XC-01` | WP | `WP-2.2` | ✓ |
| `UX-XC-02` | WP | `WP-2.2` | |
| `UX-XC-03` | WP | `WP-2.1`, `WP-2.4` | |
| `UX-XC-04` | WP | `WP-1.2` | ✓ |
| `UX-XC-05` | WP | `WP-2.2` | |
| `UX-XC-06` | WP | `WP-1.1` | |
| `UX-XC-07` | WP | `WP-3.3` | |
| `UX-XC-08` | WP | `WP-1.3`, `WP-2.6`, `WP-2.4` | |
| `UX-XC-09` | WP | `WP-1.3` | |
| `UX-XC-10` | WP | `WP-2.4` | |
| `UX-XC-11` | WP | `WP-2.2` | |
| `UX-XC-12` | WP | `WP-1.2`, `WP-2.2` | ✓ |
| `UX-XC-13` | WP | `WP-1.4` | |
| `UX-XC-14` | WP | `WP-1.1` | |
| `UX-XC-15` | WP | `WP-2.1`, `WP-2.4` | ✓ |
| `UX-XC-16` | WP | `WP-1.1`, `WP-3.5` | |
| `UX-XC-17` | WP | `WP-1.3`, `WP-3.5` | |
| `UX-XC-18` | WP | `WP-1.0`, mọi gói sở hữu file, `WP-3.5` | |
| `UX-XC-19` | WP | `WP-1.4` | |
| `UX-XC-20` | WP | `WP-1.0` (hạ tầng nạp động; bản dịch EN → §7 D-5) | |
| `UX-XC-21` | WP | `WP-1.4`, `WP-3.5` | |
| `UX-XC-22` | WP | `WP-1.0`, `WP-3.5` | |
| `UX-XC-23` | WP | `WP-1.3`, `WP-3.5` | |
| `UX-XC-24` | WP | `WP-1.0` | |
| `UX-XC-25` | WP | `WP-3.4` | ✓ |
| `UX-XC-26` | HF (xong) | `HF-02` (UI Sao lưu/Khôi phục/Chẩn đoán + `settingsFocusSection`; E2E TC-34/40 ở `293818e`) | |
| `UX-XC-27` | WP | `WP-1.4` | |
| `UX-XC-28` | WP | `WP-2.1`, `WP-3.4` | ✓ |
| `UX-XC-29` | WP | `WP-1.4`, `WP-3.5` | |
| `UX-XC-30` | WP | `WP-1.4` | |
| `UX-XC-31` | WP | `WP-2.3` | |
| `UX-XC-32` | WP | `WP-2.1` | |
| `UX-XC-33` | WP | `WP-1.4`, `WP-2.8` | |
| `UX-XC-34` | WP | `WP-1.4` | |
| `UX-XC-35` | WP | `WP-2.1`, `WP-2.2` | ✓ |
| `UX-XC-36` | WP | `WP-2.2` | ✓ |
| `UX-XC-37` | WP | `WP-1.4`, `WP-2.8` | |
| `UX-XC-38` | WP | `WP-1.0` | |
| `UX-XC-39` | WP | `WP-1.0` (Lighthouse đa route), `WP-1.4` (skeleton) | |
| `UX-XC-40` | WP | `WP-2.7` | ✓ |
| `UX-XC-41` | WP | `WP-3.4` | ✓ |
| `UX-XC-42` | WP | `WP-1.1`, `WP-1.4`, `WP-3.4` | ✓ |
| `UX-XC-43` | WP | `WP-1.1`, `WP-1.2` | ✓ |
| `UX-XC-44` | WP | `WP-3.4` | ✓ |
| `UX-XC-45` | WP | `WP-1.1`, `WP-1.4`, `WP-3.4` | ✓ |
| `UX-XC-46` | WP | `WP-3.4` | ✓ |
| `UX-XC-47` | WP | `WP-2.4` | |
| `UX-XC-48` | WP | `WP-2.4` (nút native đã bị vô hiệu tại `CloudSyncSettingsPanel.tsx:223`; chỉ còn copy) | ✓ |
| `UX-XC-49` | **Loại (A)** | Đề xuất của audit là "khảo sát trên thiết bị, nếu cần dùng `font: -apple-system-body`". Phần code (`rem`, `html{font-size:100%}`) đã nằm ở `UX-DS-16`/`UX-XC-16` (`WP-1.1`). Cần đo Dynamic Type XXL (iOS) và Font size 1,3–2,0 (Android) trên máy thật rồi mới quyết định | ✓ |
| `UX-XC-50` | WP | `WP-1.0`, mọi gói UI, `WP-3.5` | |
| `UX-XC-51` | WP | `WP-1.0` | |
| `UX-XC-52` | WP | `WP-1.0`, `WP-3.5` | |
| `UX-XC-53` | WP | `WP-1.2`, mọi gói, `WP-3.5` | |
| `UX-XC-54` | WP | cổng mỗi đợt (§5), `WP-3.5` | |

### 3.7. `AUDIT-UX-07` — Benchmark: pattern nên áp dụng (15) và nên tránh (8)

| ID | Trạng thái | Gói / lý do | Thiết bị |
| :--- | :--- | :--- | :-: |
| `UX-BM-01` | WP | `WP-2.1` | |
| `UX-BM-02` | WP | `WP-3.1` (`OD-04`) | ✓ |
| `UX-BM-03` | WP | `WP-2.6` | |
| `UX-BM-04` | **Loại (C)** | Chip lỗi trong phiên cần nguồn dữ liệu lỗi **trong lúc nói**. Ở Coach, dữ liệu này chính là recast đã hiển thị bởi `CoachRecastSpotlight` (trùng). Ở Roleplay, chính `UX-BM-03` quy định "recast ngầm + dồn về Debrief". Các mode khác không có nguồn lỗi nếu không gọi thêm REST trong phiên, trái điều kiện "không gọi REST thêm trong phiên (giữ TPM)" mà chính đề xuất nêu. Phần giá trị còn lại (gắn lỗi vào đúng lượt) được làm ở Debrief qua `UX-DBF-21` (`WP-3.2`) | |
| `UX-BM-05` | WP | `WP-2.3`, `WP-3.2` | |
| `UX-BM-06` | WP | `WP-3.2` (thuật toán SRS đã có ở `MistakeBankManager.ts:14-36`; chỉ còn UI) | |
| `UX-BM-07` | WP | `WP-3.1` | |
| `UX-BM-08` | WP | `WP-3.1`, `WP-2.4` (câu chữ pháp lý → §7 D-4) | |
| `UX-BM-09` | WP | `WP-2.1` | |
| `UX-BM-10` | WP | `WP-3.4` | ✓ |
| `UX-BM-11` | WP | `WP-3.4` | ✓ |
| `UX-BM-12` | WP | `WP-2.2` | |
| `UX-BM-13` | WP | `WP-3.2` | |
| `UX-BM-14` | WP | `WP-3.3` | |
| `UX-BM-15` | **Loại (C)** | Trùng với Stage desktop hiện có và Stage v2: `StageScreen` desktop đã chia `lg:grid-cols-12` với transcript là một cột chính (`StageScreen.tsx`, `data-testid="stage-transcript-region"`), wireframe desktop của audit 03 §4.3 cũng đặt transcript cạnh sân khấu. Một chế độ "chat" thứ hai nhân đôi bố cục, thêm bề mặt test mà không có bằng chứng người dùng cần | |
| `UX-AV-01` | WP (ràng buộc) | `WP-3.3` | |
| `UX-AV-02` | WP (ràng buộc) | `WP-3.3` | |
| `UX-AV-03` | WP (ràng buộc) | `WP-2.6` (mức sửa lỗi), `WP-2.5` (Exam không sửa) | |
| `UX-AV-04` | WP (ràng buộc) | `WP-2.1` (trạng thái bằng SVG + chữ, không avatar) | |
| `UX-AV-05` | WP (ràng buộc) | `WP-2.3` | |
| `UX-AV-06` | WP (ràng buộc) | `WP-3.2` | |
| `UX-AV-07` | WP (ràng buộc) | `WP-3.1` | |
| `UX-AV-08` | WP (ràng buộc) | `WP-3.1` | |

### 3.8. Tổng hợp

| Nhóm | Tổng | HF (xong) | Có gói (gồm HF+WP) | Loại A | Loại B (toàn phần) | Loại C |
| :--- | --: | --: | --: | --: | --: | --: |
| `UX-DS` | 30 | 0 | 30 | 0 | 0 | 0 |
| `UX-NAV` | 52 | 1 | 51 | 0 | 0 | 0 |
| `UX-STG` | 35 | 2 | 33 | 0 | 0 | 0 |
| `UX-MODE` | 34 | 0 | 34 | 0 | 0 | 0 |
| `UX-DBF` | 47 | 4 | 43 | 0 | 0 | 0 |
| `UX-XC` | 54 | 1 | 52 | 1 | 0 | 0 |
| `UX-BM` | 15 | 0 | 13 | 0 | 0 | 2 |
| `UX-AV` | 8 | 0 | 8 | 0 | 0 | 0 |
| **Cộng** | **275** | **8** | **264** | **1** | **0** | **2** |

Ngoài ra **2 ID có phần loại (B)** nhưng phần code vẫn nằm trong gói: `UX-NAV-11` (công tắc opt-in & mô hình khóa), `UX-STG-34` (tạo clip giọng mẫu). Có **62 ID** đánh dấu "Thiết bị" (code trong gói, xác minh thiết bị ở §6).

---

## 4. Thứ tự, phụ thuộc và cổng kiểm tra

### 4.1. Đồ thị phụ thuộc

```
WP-1.0 ─┬─► WP-1.1 ┐
        ├─► WP-1.2 ┤
        ├─► WP-1.3 ┼─► [Cổng 1] ─┬─► WP-2.1 ┐
        └─► WP-1.4 ┘             ├─► WP-2.2 ┤
                                 ├─► WP-2.3 ┼─► [Cổng 2A] ─┬─► WP-2.5 ┐
                                 └─► WP-2.4 ┘              ├─► WP-2.6 ┤
                                                           ├─► WP-2.7 ┼─► [Cổng 2] ─┬─► WP-3.1 ┐
                                                           └─► WP-2.8 ┘             ├─► WP-3.2 ┤
                                                                                    ├─► WP-3.3 ┼─► WP-3.5 ─► [Cổng 3]
                                                                                    └─► WP-3.4 ┘
```

Từ `v1.2` (`UX-1.5` chèn giữa Cổng 2A và lượt 2.B; `WP-2.9`, `WP-3.3a/b`, `WP-3.10`):

```
[Cổng 2A] ─► WP-1.5-0 ─► WP-1.5a1 ─┬─► WP-1.5a2 ┐
                                   ├─► WP-1.5a3 ┼─► WP-1.5b ─► [Gate UX-1.5]
                                   └─► WP-1.5c ─┘
[Gate UX-1.5] ─┬─► WP-2.5 ┐
               ├─► WP-2.6 ┤
               ├─► WP-2.7 ┼─► [Cổng 2] ─┬─► WP-3.1 ┐
               └─► WP-2.8 ─► WP-2.9 ┘   ├─► WP-3.2 ┤
                                        ├─► WP-3.3a ─► WP-3.3b ─► WP-3.10 ┼─► WP-3.5 ─► [Cổng 3]
                                        └─► WP-3.4 ┘
```

Hợp đồng trong cùng lượt (không cần chờ code của nhau): lớp `.ll-*` (`WP-1.1` ↔ `WP-1.3`); tên màn `'explore'`/`'review'` (`WP-2.7` ↔ `WP-2.8`). Hợp đồng giữa lượt: `StageContextRail` (`WP-2.2` → gắn bởi `WP-2.5`), `PhaseBar` (`WP-1.3` → `WP-2.5`, `WP-2.6`), `suspendMicGate` và các trường settings (`WP-1.0` → mọi gói).

### 4.2. Lệnh cổng (chạy trên nhánh tích hợp sau khi gộp mọi gói của lượt)

```bash
npm ci
npm run validate:docs
npm run validate:packs
npm run lint
npm run format:check
npm run typecheck
npm run typecheck:functions
node scripts/check-locales.mjs                  # có từ WP-1.0
npx vitest run --coverage --maxWorkers=2
VITE_TARGET=capacitor npm run build && VITE_TARGET=capacitor npm run check:bundle
VITE_TARGET=tauri npm run build && VITE_TARGET=tauri npm run check:bundle
npm run build && npm run check:bundle           # build web cuối cùng, E2E dùng bản này
npx playwright test --project=chromium
npx playwright test --project=mobile-chromium   # project mới từ WP-1.0
npx playwright test --project=webkit --project=mobile-webkit
npx playwright test tests/e2e/ux-v2-a11y-smoke.spec.ts tests/e2e/ux-v2-a11y.spec.ts --project=chromium
```

### 4.3. Tiêu chí đạt từng cổng

| Cổng | Tiêu chí |
| :--- | :--- |
| **Cổng 1** (sau `WP-1.0..1.4`) | Mọi lệnh 4.2 xanh (WebKit: khuyến nghị, lỗi riêng WebKit được ghi lại và sửa ở lượt 2.A). Entry web ≤ **`153.000 B`**. `check-locales`: 0 thiếu. Axe Home/Settings: số vi phạm `serious/critical` **không tăng** so với baseline `WP-1.0` và 0 vi phạm cho mọi primitive (Vitest). Test tương phản xanh hai theme. Số test Vitest không giảm; coverage `src/core/*` ≥ 80%. Delta 1.0–1.4 đã gộp vào tài liệu (§5). |
| **Cổng 2A** (sau `WP-2.1..2.4`) | Như cổng 1 + E2E `chromium` và `mobile-chromium` xanh, gồm: mic + Turn Pill trong màn đầu 360×640; Debrief mobile hiện điểm/trạng thái + lỗi chính + CTA NBA trong màn đầu; Settings có đủ Tap-to-Toggle, VAD, BYO, ngôn ngữ tùy chỉnh. Test ma trận `selectMicUiState` xanh; test `BR-07` (TTS treo mic) xanh; tồn đọng (a) và (b) có test xanh. |
| **`Gate UX-1.5`** (sau `WP-1.5a1..c`; `SPEC-UX-VIS-01` §9.2, `SPEC-QA-01` §4) | Mọi lệnh 4.2 xanh, E2E `chromium` + `mobile-chromium` + `mobile-webkit`; `TC-91..97` PASS; entry ≤ **`156.000 B`** (phán quyết), CSS ≤ `20.480 B`, `woff2` ≤ 45 KiB, không `@capacitor`/`@tauri-apps` trong entry web; axe ≤ ratchet (Home 1, Library 0, Settings 0) **cả hai theme**; Lighthouse trên preview (Perf ≥ 0,90 `/`, ≥ 0,80 route lười, A11y ≥ 0,90, CLS tăng ≤ 0,02, LCP tăng ≤ 100 ms so với baseline); ảnh trước/sau 5 màn × 2 theme × 2 viewport; `check-locales` 0 thiếu; delta đã gộp. **Kết quả 2026-12-11: PASS theo quyết định** — LCP chấm theo throttling thật `devtools` (`/` `+12 ms`) thay vì mô phỏng (`+150 ms` do 2 file `woff2`; `optional` tệ hơn, đã hoàn tác); đo lại trên CI/preview sau deploy; mọi mục khác PASS — `SPEC-QA-01` §4. |
| **Cổng 2** (sau `WP-2.5..2.9`) | Mọi lệnh 4.2 xanh **kể cả WebKit**. Entry web ≤ **`157.000 B`**. Axe E2E 0 `serious/critical` trên Home, Khám phá, Ôn tập, Cài đặt, Stage (roleplay + exam qua mock), Debrief. E2E: Back/`popstate` (`ux-v2-nav.spec.ts`), Exam mobile thấy đồng hồ mọi pha, Home "Nói ngay" trong màn đầu, Pronunciation A0 contract test xanh. |
| **Cổng 3** (sau `WP-3.5`) | Mọi lệnh 4.2 xanh. Entry web ≤ **`159.970 B`** (trần +12 KiB); `capacitor`/`tauri` < `184.320 B`. ESLint i18n ở mức `error` xanh; `check-locales` 0 thiếu/0 thừa. Axe 0 `serious/critical` mọi màn + 7 modal × 2 theme. Visual baseline được duyệt thủ công. First-run ≤ 5 chạm (E2E). Trial: 0 request mạng (E2E). Lighthouse a11y ≥ 0,95 cho 3 route. |

Gói nào làm đỏ cổng thì gói đó sửa trước khi mở lượt sau; người tích hợp không "sửa hộ" ngoài xung đột gộp.

---

## 5. Tài liệu phải cập nhật ở mỗi cổng (gộp từ delta)

| Tài liệu | Cổng 1 | Cổng 2 (2A + 2B) | Cổng 3 |
| :--- | :--- | :--- | :--- |
| `SPEC-UX-01` [ui-ux-spec.md](../../specs/ui-ux-spec.md) | Lên `v1.3`: token v2, sửa 8 giá trị màu lệch, cặp `--on-*`, quy tắc focus/Forced Colors, 44px, `ModalShell`/`Sheet`, `ErrorSurface`/Toast, primitive, mục Trợ năng | Mic Dock + Turn Pill + ma trận trạng thái hiển thị (gồm `WaitingAI`), `ModeShell` `strict/practice`, Debrief v2, IA 4 tab, Settings nhóm, transcript `role="log"` | Onboarding, trial, Ôn tập, tiến độ, nền tảng; component M4 còn thiếu (`UX-XC-54`) |
| `DOC-03` [03-ux-and-wireframes.md](../../03-ux-and-wireframes.md) | — | Wireframe Home v2, Stage v2, Debrief v2; `WaitingAI` là trạng thái hiển thị (không đổi state machine); hành vi Back; phím tắt tắt được (2.1.4) | Luồng first-run ≤ 5 chạm |
| `SPEC-FUNC-01` [functional-spec.md](../../specs/functional-spec.md) | — | `BR-08` áp cho Pronunciation (`OD-06`); pha `ready` Diary/4-3-2; Exam `strict/practice` + dừng đồng hồ khi `Reconnecting`; UC điều hướng/Back; ghi chú `BR-35` về cơ chế khóa Sync hiện tại (`OD-07`) | UC first-run, UC nói thử không key, mức sửa lỗi theo mode |
| `SPEC-SCORE-01` [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) | Trust level + cờ `isLocalPlaceholder` | NBA, nhãn độ tin cậy, "Cách tính" | Xu hướng band chỉ từ phiên audio |
| `SPEC-API-01` [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) | — | `AbortSignal` cho evaluate (không đổi giao thức WS) | `turnIndex` tùy chọn trong phản hồi evaluator |
| `SPEC-ERR-01` [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) | Bảng `LL-*` → bề mặt/CTA (§4 audit 06), `messageKey` cho 50 mã, mã fallback khởi tạo theo target | Mã/hướng dẫn mic theo nền tảng, pill INFO | — |
| `SPEC-QA-01` [qa-and-test-spec.md](../../specs/qa-and-test-spec.md) | `TC-59` axe gate, `TC-60` viewport mobile, `TC-61` tương phản token, `TC-62` modal/select a11y, `TC-63` primitive, `TC-64` ErrorSurface theo severity, `TC-65` offline/preloadError; định nghĩa `Gate UX-1` | `TC-66` ma trận mic + `WaitingAI`, `TC-67` Space/Esc an toàn, `TC-68` transcript log/bàn phím, `TC-69` TTS treo mic, `TC-70` Retell lượt truyện commit muộn, `TC-71` Debrief thứ bậc/NBA, `TC-72` chờ evaluator/hủy, `TC-73` Settings khôi phục tùy chọn, `TC-74` vùng nguy hiểm, `TC-75` Exam Focus mobile/bíp/announcer, `TC-76` Exam dừng khi nối lại, `TC-77` Drill pha `ready`/mốc giờ, `TC-78` Pronunciation A0 không có VI trong audio, `TC-79` Back/`popstate`, `TC-80` 4 tab/deep link, `TC-81` Kho cấp mặc định/tìm toàn kho, `TC-82` Home v2 một CTA; `Gate UX-2` | `TC-83` first-run ≤ 5 chạm, `TC-84` nói thử 0 mạng, `TC-85` A/B đúng clip, `TC-86` ôn lỗi đến hạn, `TC-87` biểu đồ a11y + xu hướng audio, `TC-88` wake lock/Back native (mock), `TC-89` hướng dẫn quyền mic, `TC-90` i18n lint/không literal; `Gate UX-3` |
| `DOC-05` [05-data-models-and-prompts.md](../../05-data-models-and-prompts.md) | Trường settings mới, `isLocalPlaceholder`, `examStrictness` | `reconnectPausedSec`, `altVi`; prompt Pronunciation A0, `correctionLevel` | `dismissedAt`, `mastery`, `turnIndex` |
| `DOC-00` [00-glossary-and-conventions.md](../../00-glossary-and-conventions.md) | UI Glossary (Sổ lỗi, Sổ cụm từ, Tổng kết, Lời thoại, Micro, Rảnh tay…); `TC-59..65` vào ma trận truy vết | `TC-66..82` | `TC-83..90` |
| `ADR-005` [ADR-005-optional-cloud-sync-d1.md](../../adr/ADR-005-optional-cloud-sync-d1.md) | — | Thêm mục "Hiện trạng (2026-12)": key sync dùng `vaultKey` do server cấp (`deriveUserVaultSecret(session.sub)`), **không** phải PBKDF2 passphrase; trạng thái "lệch — chờ quyết định §7 D-1" | Cập nhật theo quyết định D-1 nếu đã có |
| `DOC-01` PRD, `DOC-06` tech stack | — | — | Viết lại câu "100% riêng tư" (`UX-AV-07`); plugin Capacitor mới |
| `SPEC-P4-M4` | — | Home không còn `h1` "Chọn cấu hình luyện nói"/vị trí `home-stat-*` (nếu đổi); số tình huống 2.900 | — |
| `SPEC-UX-V2` [spec](../specs/2026-12-09-ui-ux-overhaul-design.md) | `v0.2`: ghi các quyết định `OD-04..08`, trạng thái `APPROVED` nếu chủ sản phẩm đồng ý | — | — |
| `PROJECT_STATE.md` [STATE-01](../../PROJECT_STATE.md) | Đóng `OD-04/05/06/08` (kèm ngày, quyết định); `OD-07` → "RESOLVED một phần: copy trung thực; mật mã chờ D-1"; mở milestone `M5 — UI/UX v2` `IN_PROGRESS`; đề xuất `FR-22` (Design System & A11y), `FR-23` (Stage & chế độ v2), `FR-24` (IA, Home, Onboarding), `FR-25` (Ôn tập & tiến độ) ở `IN_DEV`; thêm `PLAN-UX-V2` vào bảng tài liệu | Cập nhật FR theo tiến độ; sửa số catalog 2.400 → 2.900 | `M5` → `GATE_REVIEW`; FR → `IN_QA`/`DONE` sau thiết bị |
| `CHANGELOG.md` | `feat(ui):` token/primitive/ErrorSurface; `perf:` ngân sách chunk | `feat:` Stage/Debrief/IA/Home/Settings; `fix:` tồn đọng (a)–(e) | `feat:` onboarding/ôn tập/tiến độ/native; `perf:` quét cuối |

---

## 6. Cần xác minh trên thiết bị thật (gộp từ 7 báo cáo)

**iOS (Safari, PWA standalone, Capacitor iOS/WKWebView)**
1. Header/safe-area dưới notch/Dynamic Island, dọc và ngang; `apple-mobile-web-app-status-bar-style` (`UX-DS-17/30`, `UX-XC-42`).
2. Dock mic `100dvh` khi thanh URL co giãn và khi bàn phím ảo mở; Hint/BYO/KeyVault input không bị che, không auto-zoom (`UX-STG-04/06/07`, `UX-DS-08`, `UX-XC-43`, `UX-NAV-12`).
3. Modal khóa cuộn, không cuộn xuyên nền (`UX-DS-06`).
4. `AudioContext` khởi tạo trong click ở: Nói ngay (Home v2), Tiếp tục sau lưu key, Nói thử không key, Bắt đầu nói (Diary/4-3-2), CTA Debrief (`ADR-002`).
5. A/B: `new Audio(blobURL)` rồi `speechSynthesis` có bị chặn autoplay; có giọng `ja-JP/ko-KR/zh-CN` không (`UX-DBF-20`).
6. Wake lock khi Auto-Lock 30s trong Prep 60s/4-3-2 180s; chế độ Tiết kiệm pin (`UX-XC-41`).
7. Dynamic Type XXL (`UX-XC-49`) và cỡ `rt` furigana ở chữ nhỏ (`UX-DS-15`, `UX-DBF-44`).
8. Từ chối quyền mic → hướng dẫn "Cài đặt › LingoLive › Micro" đúng; hộp thoại quyền tiếng Việt (`UX-XC-25/28`).

**Android (Chrome, PWA, Capacitor; Android 12–15, targetSdk 35)**
9. Back phần cứng/gesture ở Home, Khám phá, modal, Hint sheet, Stage (mở xác nhận, không mất phiên) (`UX-NAV-01`, `UX-XC-40`).
10. Edge-to-edge Android 15: header/bottom bar không chui dưới status/navigation bar (`UX-XC-42`).
11. Text zoom hệ thống 1,3–2,0 (`UX-DS-16`, `UX-XC-49`).
12. Rung PTT qua `@capacitor/haptics` và web `vibrate` (`UX-XC-44`, `UX-BM-10`).
13. `backdrop-blur`, re-render Stage và parse catalog ~0,45 MB trên máy tầm thấp (Snapdragon 6xx) (`UX-DS-19`, `UX-STG-15`, `UX-XC-35/36`, `UX-NAV-31`).
14. Icon maskable không bị crop; cài PWA; banner cập nhật chờ khi đang trong phiên (`UX-XC-45`, `BR-31`).

**Âm thanh & Bluetooth (gộp vào `Gate M3-Device`)**
15. TTS mẫu (Hint/Guided/Coach/WordLookup/Debate) qua loa ngoài ở Hands-Free: không kích `UserSpeaking`, không vào Turn WAV (`UX-STG-08`, `UX-MODE-19`).
16. Tiếng bíp Exam không có trong WAV, mic mở ngay sau bíp (`UX-MODE-02`).
17. Rút tai nghe/đổi Bluetooth giữa phiên → "Bật lại micro" khôi phục được; banner cảnh báo HFP có xuất hiện (`UX-STG-11`, `UX-BM-11`).
18. Cuộc gọi đến giữa phiên → `LL-AUD-306` copy dễ hiểu, "Tiếp tục phiên" hoạt động.
19. Tắt Wi-Fi 5–10s giữa pha `speak`: đồng hồ dừng, không nhảy câu, resume đúng (`UX-MODE-07`).
20. Pronunciation + A0: nghe audio AI không có câu tiếng Việt (`UX-MODE-18`).
21. Diary/4-3-2 với pha `ready`: không thu tiếng ồn đầu buổi (`UX-MODE-20`).

**Trình đọc màn hình (VoiceOver iOS/macOS, TalkBack, NVDA)**
22. `SelectField`: double-tap có mở 2 picker; ↑/↓ có đọc option (`UX-DS-03`, `UX-XC-04`).
23. Transcript `role="log"`, Turn Pill, mốc giờ Exam/Drill có đọc đúng lúc và không chồng tiếng AI (`UX-XC-01/15`, `UX-MODE-03`).
24. Giọng SR qua loa có lọt mic ở Hands-Free (`R3` audit 06).
25. Ruby furigana/pinyin đọc thế nào sau khi thêm `<rp>`; `lang="zh-Latn-pinyin"` (`UX-DS-14/15`).

**Desktop (Tauri Windows/macOS/Linux, trình duyệt desktop)**
26. Hotkey `Ctrl/Cmd+Shift+Space` bị app khác chiếm → toast; menu Edit cho Cmd+C/V trong ô key (`UX-XC-46`).
27. Space sau khi click chuột nút khác trên Chrome/Firefox/Safari/Tauri (`UX-STG-09`).
28. Windows High Contrast/`forced-colors`: focus ring và trạng thái Segmented còn phân biệt được (`UX-DS-04/20`).
29. Đăng nhập Google trên Capacitor/Tauri: copy "chỉ khả dụng trên Web" rõ ràng (`UX-XC-48`).
30. Đồng bộ key qua Google: máy thứ hai có giải mã được key mà không cần passphrase (xác nhận cơ chế để chốt copy `UX-NAV-11`, D-1).

---

## 7. Cần quyết định riêng của chủ sản phẩm

### D-1 (`OD-07`) — Mô hình mật mã đồng bộ API key

**Hiện trạng có bằng chứng:** khi đăng nhập Google, client gọi `GET /api/auth/vault-key` (`appStore.ts:281`); server trả `deriveUserVaultSecret(session.sub, env)` (`functions/api/auth/vault-key.ts:35`, `functions/_lib/googleAuth.ts:275`) — khóa **tất định theo user, dẫn xuất từ secret của server**. Client dùng khóa này mã hóa `encryptedKeyVault` rồi đẩy lên D1. Nghĩa là bên giữ secret server + bản ghi D1 có thể giải mã key. `ADR-005:35` và `BR-35` lại mô tả "mặc định không đồng bộ `apiKeys`; nếu bật thì mã hóa bằng PBKDF2-HMAC-SHA-256 600.000 vòng từ **Sync Passphrase**" — mô tả này không khớp code.

| Phương án | Mô tả | Ưu | Nhược |
| :--- | :--- | :--- | :--- |
| **P1. Giữ nguyên, nói thật** | Giữ `vaultKey` do server cấp; copy ghi rõ "mã hóa bằng khóa do máy chủ LingoLive quản lý"; sửa `ADR-005`/`BR-35` theo thực tế | 0 công sức kỹ thuật; trải nghiệm đa thiết bị liền mạch | Không phải E2EE; người vận hành server về nguyên tắc giải mã được key; trái tinh thần "local-first, BYOK" |
| **P2. Passphrase E2EE (đúng `ADR-005`)** | Bật đồng bộ key là opt-in, người dùng đặt Sync Passphrase (chỉ trên RAM); PBKDF2 600k + AES-256-GCM như ADR; máy mới phải nhập passphrase; quên passphrase → nhập lại key (key vẫn lấy lại được ở AI Studio) | Đúng E2EE, đúng tài liệu; server không giải mã được | Thêm 1 bước nhập passphrase mỗi thiết bị mới; cần migration: giải mã gói cũ bằng `vaultKey` rồi mã hóa lại bằng passphrase ở lần mở app kế tiếp; cần review bảo mật |
| **P3. Lai: bọc khóa** | Khóa dữ liệu ngẫu nhiên; bọc 1 lần bằng passphrase (E2EE) và tùy chọn bọc thêm bằng `vaultKey` cho người chấp nhận "khôi phục qua tài khoản" | Linh hoạt, có đường khôi phục | Phức tạp nhất; dễ hiểu sai; tốn công test |
| **P4. Không đồng bộ key** | Tắt hẳn đồng bộ key; chỉ đồng bộ tiến độ/lỗi; key nhập lại trên từng máy | Đơn giản, an toàn nhất, đúng BYOK | Mất tiện lợi đa thiết bị (key dán lại 1 lần mỗi máy) |

**Đề xuất:** ngắn hạn áp **P1 trong `WP-2.4`** (bắt buộc theo `OD-07`: copy trung thực, không hứa E2EE) **kèm D-2**; trung hạn chọn **P2** như track bảo mật riêng (đúng tài liệu đã duyệt, chi phí UX chấp nhận được với người dùng BYOK). Nếu không có nguồn lực review bảo mật trong quý, chọn **P4** thay vì để P1 lâu dài.

### D-2 (`UX-NAV-11`) — Đồng bộ key bật ngầm khi đăng nhập

Hiện đăng nhập Google là tự đồng bộ key, không có công tắc đồng ý. Đề xuất: thêm công tắc "Đồng bộ API key qua tài khoản Google", **mặc định tắt**, mô tả theo phương án D-1 đang áp dụng. Đây là thay đổi hành vi bảo mật (có thể làm người dùng hiện tại "mất" key ở máy thứ hai), nên cần chủ sản phẩm duyệt; `WP-2.4` chỉ làm copy trung thực cho tới khi có quyết định.

### D-3 (`UX-STG-34`) — Clip "Nghe thử" giọng AI

Cần clip tĩnh `.m4a` ≤ 40 KB cho từng giọng Gemini. Tạo clip đòi hỏi gọi API thật bằng key và cần xác nhận điều khoản cho phép phân phối lại audio sinh bởi model. `WP-2.8` làm nút và ẩn khi thiếu clip; chủ sản phẩm quyết định có tạo/phân phối clip hay không.

### D-4 (`UX-BM-08`, `UX-AV-07`) — Câu chữ về dữ liệu ở free tier Gemini

Audit 07 dẫn điều khoản Gemini API (free tier có thể dùng nội dung để cải thiện sản phẩm, có người duyệt, trừ EEA/CH/UK) nhưng tự ghi "cần đọc lại bản hiện hành". `WP-3.1`/`WP-2.4` viết copy 3 dòng kèm link điều khoản; chủ sản phẩm (hoặc người phụ trách pháp lý) duyệt câu chữ trước khi phát hành.

### D-5 (`UX-XC-20`) — Phạm vi bản dịch tiếng Anh

`WP-1.0` chỉ làm hạ tầng nạp locale động (không tăng entry). Có ra mắt `en.json` trong `M5` không, và ai dịch/duyệt? Nếu có, thêm một gói haiku sau Cổng 3.

> **Đã giải quyết (`D-5` = làm, `WP-3.9`)**: xem `ux-v2-deltas/WP-3.9-en-locale.md` và `OPEN-ITEMS.md` C-05.

### D-6 — Giá trị mặc định đã giả định (chủ sản phẩm có thể đổi mà không cần sửa kế hoạch)

`examStrictnessDefault = 'practice'` (track `beginner` luôn `practice`); `confirmEndSession = true`; `correctionLevel = 'light'`; gợi ý cài PWA sau 2 phiên; ngưỡng "Xem bản nhanh từ chữ" 20s; mục tiêu tuần mặc định = mục tiêu ngày × 5.
