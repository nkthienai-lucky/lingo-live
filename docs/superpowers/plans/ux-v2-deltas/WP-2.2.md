# Delta WP-2.2 — Transcript v2 & panel phụ thành Sheet (UX v2)

Nhánh `feat/ux-2-screens`, chưa commit. Người tích hợp gộp vào tài liệu thật ở cổng 2.

## 1. Hành vi đổi

- **Transcript** (`UX-XC-01/02/05/11`, `UX-STG-14/15/16/17/18/19/21`, `UX-XC-35/36`): `TranscriptPane` là `React.memo`; vùng cuộn là `role="log" tabIndex=0 aria-live="polite" aria-relevant="additions"` (`aria-live="off"` khi `settings.srAnnouncements==='off'`). Mỗi lượt là `TurnItem` (memo) = `article tabIndex=0 aria-label="Lượt AI n"/"Lượt của bạn n"`; nút từ `tabIndex=-1` + `data-transcript-word`; ←/→/Home/End trên article hoặc từ chuyển từ, từ đầu + ← về article, Enter/click tra từ. Nháp (`interimUserText`, `aiDraftText`) tách thành `InterimBubble` tự subscribe store và `aria-hidden` → chữ đang stream không re-render lượt cũ và không vào cây truy cập. Token hóa memo theo `(language, text, level)`; `Intl.Segmenter` cache theo ngôn ngữ (`transcript/wordSegmenter.ts`; `tokenizeWords` thay `segmentSentenceWords` cho zh/ja/ko). `onWordClick` đi qua ref nên `TurnItem` không bị phá memo bởi closure inline của `StageScreen`. Lượt cũ (trước 6 lượt cuối) có `content-visibility:auto`.
- Bỏ `opacity-75/60` lồng lên chữ của lượt cũ và cụm nút; lượt mới nhất phân biệt bằng viền (`--state-ai-speaking`/`--accent-text` /50), lượt cũ bằng `--border-subtle`.
- **Nút hành động lượt AI** (`UX-STG-18`): mỗi lượt AI hiện 1 nút phát lại ("Nghe lại" cho lượt mới nhất còn replay được, "1.0x" cho lượt cũ; `data-testid="ai-replay-1x-<id>"` giữ nguyên) + nút `⋯` (`aria-expanded`, Esc đóng và trả focus) mở hàng phụ: `0.85x` (`ai-replay-slow-<id>`) và "Dịch VI" (`ai-translate-vi-<id>`). Nhãn có số lượt và chứa chữ hiển thị (`UX-XC-11`, 2.5.3): "Phát lại lượt AI 3 (1.0x)", "Nghe lại câu AI vừa nói (lượt 3)", "Dịch VI lượt AI 3", `aria-busy` khi đang dịch. Nút ≥ 44px trên mobile (`min-h-11`, `sm:min-h-9`).
- **Dịch VI lỗi** (`UX-STG-19`): `role="alert"` inline "Không dịch được lượt này (LL-…)." + "Thử lại". `translateAiTurn` resolve im lặng khi thiếu key/phiên đã đổi nên kết quả không có `translationVi` cũng tính là lỗi (không kèm mã). Không log gì.
- **Mức transcript** (`UX-STG-20` phần ẩn mức chết): ngôn ngữ `phoneticsMode==='none'` (EN) không hiện "2: Phiên âm"; nếu store đang là mức 2 thì hiển thị mức 1 được chọn (store không bị ghi đè). Mức 1–3 vẫn đều tokenise từng từ (kế hoạch audit đề xuất chỉ mức 3; giữ nguyên để không phá `onWordClick` ở mức 1–2). **Không làm** pinyin ruby theo từ (điểm tách `WP-3.5`).
- **Cỡ chữ** (`UX-STG-21` phần đọc): theo `settings.transcriptFontScale` (`sm|md|lg`, `data-font-scale` trên log). UI chỉnh nằm ở `WP-2.4`.
- **Scaffold tiếng Việt theo band** (`UX-BM-12`): bản dịch VI của lượt AI mặc định hiện ở A0–A2 (và HSK1-2/N5-N4/TOPIK1-2 theo `LanguageRegistry` catalog), từ B1 gập sau nút "Hiện bản dịch"; vừa bấm "Dịch VI" thành công thì tự mở. Không đụng audio (`BR-08`). Mức transcript mặc định theo band **không** đổi (nằm ở `sessionStore`/`appStore` của gói khác).
- **TTS mẫu không lọt WAV** (`UX-STG-08`, `UX-MODE-19`, `BR-07`): `speakSampleWithBrowserTts(text, bcp47, {rate?})` — trong `sessionState==='Ready'` gọi `suspendMicGate('sample_tts')` trước `speak()` và nhả khi `onend`/`onerror`/`speak()` ném lỗi/hết 45 s (an toàn nếu engine không bắn sự kiện); nhả chỉ một lần. Ngoài phiên không đổi gì. Vì mọi chip "Nghe mẫu" (Hint, Guided, Coach recast, Debate, Phrasebook, Mistake, Warmup, Debrief summary) gọi hàm này nên đã chặn tập trung; `WordLookupModal` bỏ `speakSlowBrowserTts` riêng và dùng `{rate: 0.85}`. Giữ gate đóng từ lúc gọi (sớm hơn `onstart` của kế hoạch) để không có khoảng hở độ trễ.
- **`useAutoPauseMicWhile(active, reason)`** (mới): `suspendMicGate` khi `active` và `Ready` và `activeMode!=='exam_sim'`; nhả khi `active` đổi/unmount. Dùng cho `WordLookupModal` (khi mở) và ô "Bí từ?" của Hint khi focus.
- **`HintRescueSheet`** (`UX-STG-06/07`, `UX-XC-12`): viewport < 640px (`matchMedia`) → `ui/Sheet` (`role="dialog"`, tên "Gợi ý hội thoại", Esc đóng, trả focus, nút đóng "Đóng gợi ý" `min-h-11 min-w-11`, inert nền); ≥ 640px (và không có `matchMedia`) giữ panel inline như cũ, thêm tiêu đề + nút đóng 44px. Ô dịch: `text-base` (16px), `min-h-11`, focus → mic tạm dừng + chip "Mic tạm dừng khi gõ" (chỉ khi thực sự có thể tạm dừng). Chuỗi cứng chuyển sang `uxStage.hint.*`. Card thu gọn (toggle + Chậm/Lặp chậm) giữ nguyên chỗ.
- **`StageContextRail`** (`UX-STG-29`, file mới `ui/components/stage/StageContextRail.tsx`): tab "Mục tiêu · Gợi ý · Mẫu câu" (dùng `ui/Tabs`), tab rỗng bị bỏ, chỉ còn 1 mục thì không có thanh tab, không nội dung thì `null`; `showTemplates` bật tab Mẫu câu. **Chưa gắn vào `StageScreen`** (`WP-2.5`). `ObjectiveChecklistPanel`: prop `defaultExpanded`, mỗi mục là hàng `min-h-11`, checkbox 20px, chuỗi qua `uxStage.objectives.*`.
- **Retell tồn đọng (a)** (`UX-MODE-17`): `startRetellSpeakingOps` gọi `commitAiDraftTurn` ngay sau `flushPlayback()` và trước khi đếm `storyTurnCount`, nên truyện còn đang stream được tính là lượt truyện (bị che) thay vì lượt Q&A. `output_transcript` đến muộn trong `user_retell && isSpeakingRetell` đã bị `liveEventHandler` bỏ sẵn.
- **`getPhoneticsLangAttr`** (`UX-DS-14`): `zh-Latn-pinyin` / `ko-Latn` thay `zh`/`ko` cho dòng phiên âm Latin (mọi nơi dùng helper này).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` §4/§5: hợp đồng transcript (log, 1 tab-stop/lượt, roving từ, nháp `aria-hidden`), nút `⋯`, Hint = Sheet < 640px, `StageContextRail`, `suspendMicGate` cho Hint/WordLookup/TTS mẫu, `transcriptFontScale`, scaffold VI theo band.
- `SPEC-FUNC-01`/`BR-07`: bổ sung "TTS mẫu trình duyệt trong phiên `Ready` đóng gate tạm qua `suspendMicGate`".
- `SPEC-QA-01`: TC dưới đây.

## 3. Dòng CHANGELOG đề xuất

- `feat: transcript là role="log", mỗi lượt 1 tab-stop, từ chọn bằng phím mũi tên, nháp tách khỏi cây truy cập (UX-XC-01/02, UX-STG-14/16)`
- `perf: memo TranscriptPane/TurnItem, InterimBubble riêng, cache Intl.Segmenter theo ngôn ngữ (UX-STG-14/15, UX-XC-35/36)`
- `fix: gộp nút hành động lượt AI vào ⋯, nhãn có số lượt, hiện lỗi dịch inline có Thử lại, bỏ opacity lồng nhau (UX-STG-17/18/19, UX-XC-05/11)`
- `fix: TTS mẫu đóng gate mic trong phiên (suspendMicGate) để không lọt Turn WAV (UX-STG-08, UX-MODE-19, BR-07)`
- `feat: Hint thành bottom-sheet dialog trên mobile, mic tạm dừng khi gõ/tra từ (UX-STG-06/07, UX-XC-12)`
- `fix: Retell commit lượt truyện đang phát khi bắt đầu kể lại để không lộ chữ (UX-MODE-17)`
- `feat: StageContextRail, cỡ chữ transcript theo cài đặt, phiên âm lang zh-Latn-pinyin/ko-Latn (UX-STG-21/29, UX-DS-14)`

## 4. TC mới (đề xuất)

| Đề xuất     | Test                                                                       | Nội dung                                                                                                                                                                 |
| :---------- | :------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-WP22-1` | `tests/state/ux-v2-retell-story-turn.test.ts`                              | commit truyện đang stream vào `storyTurnCount`; không đổi khi không có draft                                                                                             |
| `TC-WP22-2` | `tests/ui/ux-v2-tts-mic-guard.test.ts`                                     | gate đóng/nhả (end, error, một lần, timeout, speak ném lỗi, `rate`), ngoài phiên không đổi                                                                               |
| `TC-WP22-3` | `tests/ui/ux-v2-transcript-a11y.test.tsx`                                  | log/live, nháp aria-hidden, srAnnouncements off, 1 tab-stop + phím, ẩn mức 2 EN, lang phiên âm, nhãn, `⋯`, không `opacity-*`, dịch lỗi/thử lại, cỡ chữ, scaffold VI, axe |
| `TC-WP22-4` | `tests/ui/ux-v2-transcript-perf.test.tsx`                                  | nháp không token hóa lại lượt cũ; thêm lượt chỉ token hóa lượt mới; 1 Segmenter/ngôn ngữ                                                                                 |
| `TC-WP22-5` | `tests/ui/ux-v2-hint-sheet.test.tsx`                                       | dialog mobile, Esc, trả focus, nút 44px, inline desktop, mic tạm dừng + chip, nhả khi đóng                                                                               |
| `TC-WP22-6` | `tests/ui/ux-v2-auto-pause-mic.test.tsx`, `ux-v2-word-lookup-mic.test.tsx` | hook; WordLookup giữ mic đóng; "chậm" qua TTS có guard                                                                                                                   |
| `TC-WP22-7` | `tests/ui/ux-v2-context-rail.test.tsx`                                     | tab rail, bỏ tab rỗng, 1 mục, null, checkbox 44px, axe                                                                                                                   |

TDD: các test trên được viết trước và đỏ đúng lý do (thiếu hành vi) trước khi code: retell (`aiTurns` rỗng), TTS (`suspend` không gọi), transcript a11y 13/15 đỏ, perf 3/3 đỏ (276 lời gọi tokenise thay vì 12), hint 4/6 đỏ; hook/rail/word-lookup đỏ do thiếu module/hành vi.

## 5. Bundle (gzip-9, `npm run build && npm run check:bundle`)

Đo cô lập (HEAD `b79028b` giải nén vào thư mục tạm + chỉ chép file của gói này): entry `154.635 B` → `155.295 B` (**+660 B ≈ +0,64 KiB**; kế hoạch ghi "entry 0": phần lớn là fragment `uxStage` ≈ 0,5 KiB vì locale nằm trong entry, phần còn lại là guard TTS trong `languageHelpers`). Chunk `StageScreen` `25.257 B` → `27.216 B` (+1.959 B, dưới ngưỡng 30 KiB). Cây làm việc chung hiện tại (cả 4 gói song song): entry `162.259 B`, vượt trần UX v2 `159.970 B` — **người tích hợp cần cân đối** (không riêng gói này).

## 6. Lệch kế hoạch / lưu ý

- **Test của gói khác bị đỏ vì hành vi mới (không sửa, thuộc `WP-2.1`):** `tests/ui/StageScreen.test.tsx` "…renders HintRescueSheet mobile drawer classes" (dòng ~2067-2073) khẳng định `.max-sm\:fixed.max-sm\:inset-x-0` chứa `--stage-dock-h` — lớp cũ bị thay bởi `Sheet`. Đề xuất sửa khẳng định cho khớp hành vi mới: stub `matchMedia` (`(max-width: 639px)` → `matches:true`) rồi `expect(screen.getByRole('dialog', {name:'Gợi ý hội thoại'}))`, không còn phụ thuộc `--stage-dock-h`. Các đỏ khác trong cây (`ux-v2-turn-pill`, `ux-v2-my-content`, `ux-v2-settings`, `ux-v2-danger-zone`, `ux-v2-debrief-hierarchy`, `StageShortcutsMicUi`, `M2Features` đếm "4.001", `HomeAndVault`/`DebriefAndLibrary` sign-out) thuộc `WP-2.1/2.3/2.4`, không do gói này.
- `Hint` giữ panel inline ≥ 640px thay vì dialog mọi cỡ: dialog trên desktop làm nền `inert`, chặn PTT/phím tắt khi đọc gợi ý. Nếu muốn Sheet mọi cỡ, bỏ nhánh `isMobile` trong `HintRescueSheet.tsx`.
- `max-h-[60dvh]` của audit không áp: `ModalShell` giữ `90dvh`.
- Tokenise từng từ vẫn ở mức 1–2 (đề xuất audit: chỉ mức 3). Chạm-giữ/double-tap tra từ ở mức 1–2 chưa làm. Header pane chưa thu 1 dòng 32px, mức transcript chưa vào menu `⋯` (`UX-STG-21` phần bố cục).
- "Mỗi lượt 1 tab-stop" tính theo từ: nút hành động của lượt AI (Nghe lại/1.0x, `⋯`, Dịch…) vẫn là tab-stop riêng.
- `UX-XC-01` "chỉ đọc khi AI audio không phát" chưa làm: lượt AI được chốt tại `turnComplete` (có thể còn phát nốt) nên log vẫn `polite`; người dùng SR đã có `srAnnouncements='off'`. `WP-2.1` có thể thêm cờ nếu cần.
- Tồn đọng (a): chunk transcript đến muộn **sau** `finishRetellSpeakingOps` (pha `qa`) vẫn thành lượt Q&A — cần cờ runtime ở `sessionTypes` (thuộc `WP-2.1`); trường hợp bắt đầu kể lại khi truyện còn phát đã sửa.
- `StageScreen.tsx` đang render `<CoachRecastSpotlight />` hai lần liền nhau (trong `Suspense` của mode `coach`) — không thuộc gói này; `WP-2.5` nên dọn khi gắn `StageContextRail`.
- `WordLookupModal.tsx` còn 4 chuỗi tiếng Việt cứng ngoài phạm vi (cảnh báo eslint `no-restricted-syntax` có từ trước); `Scratchpad`/`PhrasebookPanel`/`GuidedTemplatesBar`/`CoachRecastSpotlight` không cần đổi vì đã đi qua helper TTS và `getPhoneticsLangAttr`. `Scratchpad` chỉ có trong `exam_sim` nên không dùng auto-pause (cố ý, `BR-05`).
- Hook mới `useAutoPauseMicWhile` tự bỏ qua `exam_sim`; `StageScreen` vẫn tự `setMicPaused` khi mở WordLookup ở Hands-Free (cùng hiệu ứng, không xung đột).

## 7. Cần xác minh trên thiết bị thật

- iOS Safari/Android: gõ vào ô "Bí từ?" trong Sheet với bàn phím ảo (`scrollIntoView` + `visualViewport` của `useDialogFocus`), mic thật sự im; chip hiện đúng.
- Loa ngoài ở Hands-Free: bấm "Nghe mẫu" (Hint/Guided/Debate) — Turn WAV và `UserSpeaking` không bị kích (`D6`); lúc đang nói dở mà bấm Nghe mẫu thì lượt nói bị cắt (hạn chế đã ghi ở `WP-1.0` §6).
- VoiceOver/TalkBack: `role="log"` đọc lượt chốt, không đọc chữ stream; mũi tên chọn từ; `⋯` đọc đúng nhãn.
- Android tầm trung: nói liên tục 60s với transcript 30+ lượt ZH/JA (`D13`), `content-visibility` không gây giật khi cuộn.

## 8. Sửa sau review (lượt 2.A)

- **P2-e Gợi ý mất blur khi xoay qua mốc 640 px:** ô gõ bị unmount khi đang focus nên `viFocused` kẹt `true`, mic treo đến khi đóng Hint. Effect nay suy lại cờ từ DOM (`activeElement`) mỗi khi `isOpen`/`isMobile` đổi, nên cleanup của `useAutoPauseMicWhile` nhả mic. Test: `ux-v2-hint-sheet.test.tsx` (matchMedia điều khiển được).
- **Hội thoại bị co ở desktop 1280x720 khi Gợi ý mở:** nguyên nhân gốc là ngân sách chiều cao: `main` cao cố định `100vh-4rem`, header (~109 px) + dock mic (~240 px) + footer phím tắt chiếm gần hết, vùng lưới còn ~181 px; cột Hội thoại `lg:min-h-0` và lưới `lg:overflow-hidden` nên phần chrome của pane (header + gợi ý "chạm vào từ" + padding ~133 px) chỉ chừa `role="log"` ~48 px, nút "Về cuối" (`absolute bottom-2`, cao 44 px) phủ gần hết log và chặn chạm vào từ. Sửa: cột Hội thoại `lg:min-h-[21rem]`, log `lg:min-h-40` (160 px), lưới `lg:overflow-y-auto` (cuộn thay vì cắt; dock vẫn ghim). Mobile (<1024 px, dùng Sheet <640 px) không đổi. Test CSS-contract `ux-v2-stage-desktop-layout.test.tsx` (jsdom không có layout; cần đo lại bằng Playwright ở 1280x720: log >= 160 px và click `coffee` không bị chặn). `StageScreen` `30.620 B`.
