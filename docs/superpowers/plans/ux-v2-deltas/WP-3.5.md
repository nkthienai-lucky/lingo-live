# WP-3.5 — Quét cuối, khóa lint, hoàn tất mục hoãn (delta)

Nhánh `claude/fervent-cray-9a3hkw`. Không sửa `docs/` khác và `CHANGELOG.md` (agent tài liệu làm riêng); file này ghi những gì tài liệu cần biết.

## 1. Khóa chất lượng (cổng 3)

- **ESLint `UX-XC-18` ở mức `error`** (`eslint.config.js`): JSX text có chữ Việt có dấu là lỗi. Chuỗi cứng còn lại (`WarmupCard`, `WordLookupModal`, `CatalogBrowser`, `StudyPathPanel`, `CoachRecastSpotlight`) đã chuyển `t()` (`uxOnboarding.warmup.*`, `components.wordLookupModal/catalogBrowser/coachRecast/studyPath.*`). Test `tests/scripts/ux-v2-eslint-i18n.test.ts` đổi sang severity 2.
- **`check-locales --strict`**: khóa thừa là lỗi (`npm run check:locales` dùng `--strict`; chạy trần vẫn chỉ cảnh báo). Khóa dựng bằng template có ép kiểu (`` t(`ns.group.${x}` as 'ns.group.y') ``) nay được tính là dùng theo tiền tố. Đã xóa 135 khóa chết (và khỏi `tests/locales/fixtures/vi-flat-snapshot.json`, nay 438 khóa); còn 0 thừa.
- **Grep guard** `tests/scripts/ux-v2-ui-hygiene.test.ts`: cấm `text-[10px]`/`text-[11px]` (→ `text-2xs`, sàn 12px), `focus-visible:ring-*` (→ `.lingo-focusable`), chiều cao `vh` tùy ý (→ `dvh`), `'vi-VN'`/`'en-US'` ngoài `format.ts`, `dangerouslySetInnerHTML=`. Đã codemod toàn `src/ui`; `max-sm:min-h-11` thêm cho mọi nút `min-h-9/10` còn lại (và `max-sm:h-11` ở ô/nút lọc Kho).
- **`format.ts`**: thêm `formatDateTime`, `FALLBACK_SPEECH_BCP47`; `CloudSyncSettingsPanel`, `GeminiApiKeyPanel`, `KeyVaultModal`, `TpmGuardMeter` dùng `formatDateTime`/`formatNumber` (số nay phân cách nghìn theo vi-VN: `50.000 / 65.000`; test Vitest và E2E `m1-core-flows` đã cập nhật).
- **`role="alert"` → `InlineAlert`** cho 19 chỗ dạng đoạn văn lỗi đơn giản. Chưa đổi (bố cục riêng): `TurnItem` (lỗi dịch), `PwaUpdateBanner`, 2 khối `CloudSyncSettingsPanel`, `WordLookupModal`, `QuickPlacementModal`, `GeminiApiKeyPanel`, `MicPttControl` (2), `MoreSuggestions`, `AiExamGeneratorModal` (2), `CatalogBrowser` (2), `WaveformStage`, `AppErrorBoundary`, `ByoContentModal`, `WarmupCard` (2), `StageScreen`.
- **Xóa `QuickSetupBar.tsx`** (1.022 dòng). Test: `ux-v2-block-while-grading-ui` chạy trên hero Home (`HomeScreen`); `M4SpeakingModes` và `M2Features` dùng `SetupSheet`; `ux-v2-setup-sheet` thêm 3 ca (ngôn ngữ/track gồm tùy chỉnh + BYO, track thi bị khóa khi ngôn ngữ không có đề, IELTS không có lọc TOEIC và track thi không có A0); `HomeAndVault` bỏ 5 ca QuickSetupBar mà Home v2/Setup sheet đã phủ (HTTPS `LL-AUD-301`, axis switching, combo không hợp lệ, gate TOEIC, thiếu key); `M4CatalogHome` kiểm tra `selectByoScenarios`/`selectAiCatalogScenarios` trực tiếp, bỏ ca danh sách "Tình huống" dạng dropdown (Home v2 không còn).
- **axe E2E** `tests/e2e/ux-v2-a11y.spec.ts`: 11 cảnh (first-run, Home, Setup sheet, Khám phá, Ôn tập, Cài đặt, modal Kiểm tra trình độ, Warm-up, Stage, hộp thoại kết thúc phiên, Debrief) x dark/light x (chromium + mobile-chromium) = 44 ca, 0 `serious/critical`. Sửa một lỗi thật: nút ghim Warm-up có nhãn nhìn thấy "Ghim sổ tay" nhưng `aria-label` "Ghim vào Phrasebook" (`label-content-name-mismatch`) → nhãn nhìn thấy nay là "Ghim vào Phrasebook". Baseline `ux-v2-a11y-smoke` Home 1 → 0. Helper dùng chung: `helpers/scenes.ts`, `helpers/mockEvaluator.ts` (tách từ spec Debrief).
- **Visual** `tests/e2e/ux-v2-visual.spec.ts` (+ `ux-v2-visual.spec.ts-snapshots/`, 44 ảnh, ~3,4 MB): 11 cảnh x light/dark x phone 360x640 / desktop 1280x720, chỉ chromium, mask hero Home (gợi ý do planner chọn, đổi theo lần chạy), đồng hồ, canvas, vùng ngày giờ; animation bị đóng băng. Cập nhật bằng `--update-snapshots`. Chạy 3 lần liên tiếp ổn định. Plan nói ≈25 trạng thái: làm 11 (Stage 8 mode qua mock, 7 modal: chưa).

## 2. Mục hoãn đã làm

- `vite.config.ts` precache thêm `wav` (bíp thi `/audio/exam-beep.wav` có trong `sw.js`).
- `src/state/haptics.ts` `vibrateShort` → `lightImpact` (native Capacitor, `navigator.vibrate` 15 ms; test cập nhật 10 → 15).
- Cài đặt → Trợ năng: công tắc **"Ghi nhận khi có tiến bộ"** (`celebrationsEnabled`).
- Hero Home giữ bài chọn ở Khám phá khi quay lại Home: `heroSource`/`heroSelectionKey` chuyển sang `uiEphemeralStore` (có test remount).
- `UX-BM-13`: bộ lọc Cụm câu theo trạng thái (Tất cả/Mới/Đang luyện/Dùng được), `phrasebook/filterPhrases.ts`.
- Đồng bộ tự động: `requestAutoGoogleSync()` (export từ `appStore`) được gọi khi đổi trạng thái cụm câu và khi "Không phải lỗi" (`phraseMastery.ts`, `mistakeReview.ts`); có test.
- Tách file: `DebriefHeroCard` 599 → 298 (+ `DebriefHeroDetails.tsx` 298), `PhrasebookPanel` 552 → 290 (+ `phrasebook/PhraseRow`, `PhrasebookParts`, `filterPhrases`, `useDuePracticeTarget`, `exportPhrasesAsAnki`).
- Kiểm tra: `drillTimeExtension` (`RetellPhaseBar`, `drillTime.ts`), `hapticsEnabled` (`useHoldPttPointer`, `haptics.ts`), `motionPreference` (`App.tsx`) đều có người đọc. `UX-BM-12` (mức transcript theo band) có ở `SetupSheet` + test. `UX-BM-06` đã có trong thẻ "Ôn nhanh" (`uxHome.review.summary`: lỗi/cụm đến hạn). §0.5 #11: `startSession`/`viewPastSession` đã chặn khi `Evaluating` (`refuseWhileGrading`); `resetToIdle` giữ nguyên có chủ đích (test `sessionStore` dùng làm đường hủy chấm) và mọi nơi UI gọi nó đều chỉ gọi ở `Debrief`/`ErrorFallback`/`Warmup` hoặc đã rẽ nhánh `isEvaluating`.

## 3. Hoãn tiếp (chưa làm, lý do)

- `UX-MODE-11/12` (lightbox, biểu đồ HTML TOPIK), `UX-NAV-31/34`, `UX-NAV-25` (sheet đối tác AI riêng), `UX-STG-34`, `UX-STG-12` (mic mode vào `⋯`), `UX-MODE-16` (interstitial giữa Part; lệch nhịp fake-timer `sessionStore.test`), `UX-NAV-49`/`UX-NAV-11`, tô màu theo trạng thái cụm câu trong `TranscriptPane`: vượt cỡ lượt này hoặc chờ quyết định `D-2/D-3`.
- §0.5 #12 phần còn lại (chunk transcript đến muộn sau `finishRetellSpeakingOps` thành lượt Q&A): cần cờ ở `sessionTypes`/`liveEventHandler`, rủi ro chạm bất biến giao thức.
- `speakSampleWithBrowserTts` → `debrief/playback/tts.speakSample`: bản cũ giữ `suspendMicGate('sample_tts')` (BR-07), đổi cần chuyển cả logic gate; hoãn.
- `uxMode` chuyển lazy: entry đang 142,5 KB (trần 159,97 KB) nên không cần.
- 5 chỗ còn nhãn tiếng Việt trong thuộc tính (`aria-label`, label `SegmentedControl` ở `WarmupCard`): rule i18n chỉ bắt JSX text.
- Các file > 300 dòng còn lại trong `src/ui` (`CatalogBrowser` 1.012, `WarmupCard` 977, `WordLookupModal` 861, `StageScreen` 809, ...).

## 4. Số liệu cổng cuối

Vitest 157 file / 1.541 ca xanh; `tsc`, `typecheck:functions`, `lint` (0 error, 0 warning), `format:check`, `check-locales --strict` (1.628 khóa, 0 thừa), `validate:packs` xanh; entry web 142.534 B (trần 159.970), capacitor 142.283, tauri 142.372 (< 184.320); Playwright chromium + mobile-chromium 154 pass / 0 fail / 78 skip (theo project).
