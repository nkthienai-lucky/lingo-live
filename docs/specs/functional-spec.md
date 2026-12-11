# Đặc tả Chức năng Chi tiết (SRS / Functional Specification)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-FUNC-01` |
| **Phiên bản** | `v1.6` *(UX-1.5 (gộp sau UX-2 lượt B/UX-3): thêm `BR-36` (nguồn XP, hệ số, trần, chống cày), `BR-37` (chỉ Checkpoint chấm audio đổi chặng, không hạ chặng), `BR-38` (ghi/ưu tiên/gộp mốc hành trình); ghi chú `UC-02` (mốc `placement`); trước đó `v1.5` — UX-2 lượt B + UX-3: `BR-08` áp cho Pronunciation (`OD-06`), pha `ready` Diary/4-3-2, Exam `strict/practice` + bíp + dừng đồng hồ khi `Reconnecting`, ghi chú `BR-05/07/17/18/19/22/31/35`, `UC-03/05/06/07/10` cập nhật, thêm `UC-12` Điều hướng & Back, `UC-13` First-run, `UC-14` Nói thử không key; **không đổi nội dung các `BR`**; trước đó `v1.4` — UX-2 lượt A: ghi chú bổ sung `BR-07` (TTS mẫu, `restartMicCapture`, trường hiển thị), `BR-17` (hủy chấm giữ WAV, backoff `429`), `BR-19`, `BR-22`, `BR-31` (`Evaluating` cho về Home, xóa dữ liệu bị chặn trong phiên), `BR-33`, `BR-35` (copy trung thực) và cập nhật `UC-04`/`UC-06`/`UC-08`; **không đổi nội dung các `BR`**; trước đó `v1.3` UX-1: `suspendMicGate`, `vite:preloadError`, đính chính `BR-35`; `v1.2`: 35 BRs, 11 UCs)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](../00-glossary-and-conventions.md) · [01-product-prd.md](../01-product-prd.md) · [scoring-and-rubric-spec.md](scoring-and-rubric-spec.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

---

## 1. Danh mục Quy tắc Nghiệp vụ Bất biến (38 Business Rules: `BR-01` → `BR-38`)

| Mã | Quy tắc Nghiệp vụ | Lý do / Kiểm chứng |
| :--- | :--- | :--- |
| **BR-01** | Không được hardcode duy nhất một Live model ID. App phải lấy danh sách model qua `GET /v1beta/models` (lọc `bidiGenerateContent`) và luôn cho phép nhập tay `customModelId`. | Tương thích giữa `Gemini 4 Live` và `gemini-3.8-live`. |
| **BR-02** | Người dùng có thể lưu nhiều API key (`ApiKeyProfile`), nhưng tại một thời điểm chỉ có đúng 1 key mang cờ `isActive = true`. | Tránh gửi nhầm key giữa Live và Evaluator. |
| **BR-03** | API key chỉ gửi trực tiếp tới `generativelanguage.googleapis.com` (dùng header `x-goog-api-key` cho REST); cấm log key hoặc URL chứa key ra console/diagnostics. | Bảo mật BYOK. |
| **BR-04** | Mọi phiên Live WebSocket bắt buộc bật `contextWindowCompression: { slidingWindow: {} }` và `sessionResumption` (chỉ gửi `handle` khi `resumable: true`). | Tránh chạm trần `65K TPM` và rớt ở phút 10/15. |
| **BR-05** | Ở các phần thi độc thoại có đồng hồ (`TOEIC`, `IELTS P2`, `HSKK`, `TOPIK`), khóa cứng `automaticActivityDetection.disabled = true`, chờ pha `ReadingPrompt` kết thúc (`turnComplete && !isPlaying()`) mới chạy Prep/Speak Timer. *(IELTS P1/P3 dùng nút `[Xong câu trả lời]` / PTT linh hoạt.)* | Không bao giờ ngắt lời thí sinh khi dừng suy nghĩ 2–3s và không mất audio lúc AI đọc đề. |
| **BR-06** | Khi nhận `serverContent.interrupted === true`, client phải xóa toàn bộ hàng đợi phát 24kHz (`< 50ms` Web / `< 100ms` Native). | Barge-in tức thì không chồng tiếng. |
| **BR-07** | Không sử dụng `MediaRecorder` song song với `AudioWorklet`. `TurnWavRecorder` ở Shared Core đóng gói WAV 16kHz theo từng lượt (`turnId`) chỉ khi `isMicGateOpen() === true && !isPlaying()`. | Loại bỏ echo AI, im lặng thừa và lỗi Safari iOS. |
| **BR-08** | Ở Track `Beginner A0`, luồng Audio AI **luôn phát âm thuần ngôn ngữ đích** (kể cả lúc user bấm cầu cứu); toàn bộ giải thích, dịch nghĩa & khung câu tiếng Việt hiển thị trên UI Text. | Ngăn chặn hiện tượng *Accent Bleed* lơ lớ. |
| **BR-09** | `WarmupPhrase`, `GuidedTemplate` và đề thi phải đọc từ Static JSON Banks (`public/packs/`) bằng `fetch()` theo nhu cầu (0ms chờ REST đầu buổi). | Đạt Time-to-First-Speak `< 5s` và tiết kiệm quota REST. |
| **BR-10** | Thư viện `pinyin-pro` chỉ được lazy-load khi `language === 'zh'`. Tiếng Nhật không được nhúng từ điển tách từ > 500KB vào bundle mặc định. | Giữ initial Web JS `< 180KB gzipped`. |
| **BR-11** | Live Transcript tiếng Nhật giữ nguyên văn Nhật; `{kanji|kana}` Furigana hiển thị ở Warm-up, Guided Templates, Hint, WordLookup và Debrief (Evaluator/Helper bắt buộc trả định dạng `{kanji|kana}`). | Không gọi REST từng dòng live và giữ bundle nhẹ. |
| **BR-12** | `Active Speaking Minutes` chỉ cộng tổng thời lượng các frame PCM `100ms` vượt `speechThreshold` (adaptive noise floor) khi `isMicGateOpen() && !isPlaying()`; reset `hangover` về `0` ngay khi khóa mic hoặc AI nói. | Chỉ số nói thực chất. |
| **BR-13** | Thanh `TPM Guard` đồng bộ theo `usageMetadata.totalTokenCount` (khi có) và cảnh báo màu vàng khi vượt `75%` trần (`48,750 / 65,000` Live; `15,000 / 20,000` Translate). | Chủ động nén hoặc kết thúc phiên sạch. |
| **BR-14** | Nếu user kết thúc lượt nói (PTT `activityEnd` hoặc Hands-Free im vượt `silenceDurationMs`) mà sau `4.5 giây` vẫn chưa nhận audio AI (`proactive_audio`), UI hiện nút **[Nhắc AI trả lời]**. | Tránh cảm giác app bị treo mạng. |
| **BR-15** | Khi kết thúc phiên có ít nhất 1 lượt user nói hợp lệ, app chạy Multimodal Evaluator (`generateContent` JSON); phiên rỗng bỏ qua bước chấm. | Không đốt quota cho phiên trống. |
| **BR-16** | Payload gửi Multimodal Evaluator chọn lọc **tối đa 3–5 clip WAV** theo ngân sách cứng **`<= 5.5 MB` Base64** (~125s audio, giữ tổng request `<= 6 MB`), ưu tiên các lượt dài nhất. | Ngăn lỗi `429` và quá tải kích thước request. |
| **BR-17** | Nếu Multimodal Evaluator gặp `429`, `503` hoặc mất mạng, tự động fallback sang **Text-only Debrief** từ transcript và giữ WAV để bấm **[Chấm lại bằng Audio]** sau. | Không bao giờ mất kết quả buổi tập. |
| **BR-18** | Mỗi lần biên dịch `systemInstruction` buổi mới cùng ngôn ngữ, tự động nhúng tối đa **2 lỗi đang `open`** (ưu tiên `occurrences` cao nhất) từ `Mistake Bank`. | Tập trung sửa lỗi thực sự lặp lại. |
| **BR-19** | Một lỗi trong `Mistake Bank` chỉ chuyển `status = 'resolved'` khi được Evaluator xác nhận qua `resolvedMistakeIds` **3 lần** (`resolvedCount >= 3`). | Đảm bảo sửa lỗi bền vững. |
| **BR-20** | Ảnh đề thi (`TOEIC Q3–Q4`, `HSKK`) chỉ gửi 1 lần qua `clientContent` khi phiên đang rảnh (`setupComplete` xong hoặc `turnComplete && !isPlaying()`); cấm stream `realtimeInput.video`. | Tránh giới hạn 2 phút audio+video và không ngắt giọng AI. |
| **BR-21** | Mọi phần thi có `Prep >= 30s` (`TOEIC Q1–2, Q3–4, Q8–10, Q11` và `IELTS Part 2`) đều bật đồng hồ Prep riêng và ô **Scratchpad**. | Đồng bộ trải nghiệm chuẩn bị phòng thi. |
| **BR-22** | `BackupExportPayload` mặc định đặt `includeApiKeys = false` và **omit hoàn toàn** trường khóa; nếu `includeApiKeys = true`, bắt buộc mã hóa `encryptedApiKeys` bằng `PBKDF2 + AES-GCM`. | Ngăn rò rỉ key khi sao lưu/đồng bộ. |
| **BR-23** | File JSON Backup không nhúng nhị phân `audioBlobs`. | Giữ file đồng bộ nhẹ vài trăm KB. |
| **BR-24** | Nếu `window.isSecureContext === false` (HTTP non-localhost), chặn khởi tạo mic sớm và hướng dẫn mở HTTPS. | Tuân thủ ràng buộc trình duyệt cho `getUserMedia`. |
| **BR-25** | Dọn `audioBlobs` FIFO (`> 50MB` hoặc `> 15 phiên`) chỉ xóa Blob WAV cũ nhất, giữ vĩnh viễn `sessions`, `mistakes`, `phrasebook`. | Lưu lịch sử học tập lâu dài. |
| **BR-26** | Nút **Hint / Cứu nguy** ưu tiên mở gợi ý tĩnh `staticHints[]` / `templates[]` trong `< 50ms`; chỉ gọi REST Helper nếu user yêu cầu gợi ý sát câu vừa nghe. | Không ngắt mạch phản xạ. |
| **BR-27** | Nội dung **BYO Content** do người dùng dán vào tối đa `4,000` ký tự cho một phiên. | Bảo vệ ngân sách TPM. |
| **BR-28** | Chế độ `Shadowing` tắt auto-VAD, ép AI đọc nguyên văn câu mẫu qua `clientContent`, lưu clip mẫu tạm trong RAM để đối chiếu A/B với clip WAV user nhại lại. | Không trôi kịch bản và so sánh âm chuẩn. |
| **BR-29** | `4-3-2 Fluency Drill` (M3) rút ngắn qua 3 vòng `180s → 120s → 90s` cùng 1 chủ đề với tối đa 2 gạch đầu dòng góp ý giữa các vòng. | Chuẩn phương pháp Nation 4-3-2. |
| **BR-30** | `Live Interpret` (M3) dùng `translateModelId` với `translationConfig` (`generationConfig`), không gọi `sendClientContent`, và cảnh báo riêng ở `15K / 20K TPM`. | Khớp giới hạn `Gemini 4 Live Translate`. |
| **BR-31** | Service Worker PWA không được ép `skipWaiting()` / reload trang khi chưa về `Idle` hoặc `Debrief`; chỉ hiện banner cập nhật ở `Idle` hoặc `Debrief` (tắt SW trên Capacitor & Tauri). | Không làm đứt buổi nói hoặc bài thi. |
| **BR-32** | Ở chế độ `Coach`, sau mỗi lượt user nói AI chỉ góp ý tối đa 1–2 lỗi cốt lõi, đọc mẫu câu sửa và mời user nói lại câu đó trước khi chuyển ý. | Chống "ảo giác trôi chảy" mà không làm ngợp người học. |
| **BR-33** | Chế độ `Push-to-Talk` luôn đặt `automaticActivityDetection.disabled = true`, phát `activityStart` khi nhấn giữ (hoặc chạm bật ở A11y Toggle) và `activityEnd` khi thả/tắt; chế độ `Slow Mode` chỉnh `playbackRate` (`0.85x / 1.0x`) ổn định ở Audio Playback. | Kiểm soát chính xác lượt nói và tốc độ nghe A0. |
| **BR-34** | Người dùng có thể chạm bất kỳ từ/cụm nào trên Transcript để tra nghĩa (ưu tiên từ vựng bài trước, thiếu mới gọi REST) và lưu vào `Phrasebook` (`IndexedDB`). | Gắn kết trực tiếp thực hành nói với tích lũy từ vựng. |
| **BR-35** | Cloud Sync (`POST /api/sync` + Cloudflare D1) luôn là **tùy chọn Local-First**: app phải chạy bình thường khi tắt Sync hoặc offline (`LL-SYNC-802`); chỉ đồng bộ JSON metadata (`LWW + deletedAt`), **không** upload `audioBlobs` WAV, **không** route Live Audio qua Cloudflare, và **bắt buộc** mã hóa đầu-cuối `PBKDF2-AES-GCM` nếu user chọn đồng bộ API key. | Giữ độ trễ audio tối thiểu, chi phí D1 gần 0 và bảo vệ key. |
| **BR-36** | **Nguồn XP, hệ số, trần & chống cày** (`UX-1.5`): XP chỉ đến từ (1) nói thật `+1 / 10 giây activeSpeakingSec × hệ số chế độ` (trần `120 XP/ngày/ngôn ngữ`, không trần theo phiên), (2) xong buổi `floor(sec / 30)` khi `sec >= 60` (trần `20/phiên` **và** `20/ngày/ngôn ngữ`; `exam_sim` chỉ khi làm đủ mọi phần và có kết quả chấm), (3) `+25` một lần khi phiên là **lần xác nhận thứ 3** của một lỗi đã gài (loại đọc nhại của Phát âm). Hệ số: `shadowing`/`pronunciation`/`interpret` `0.5`, `placement` `0`, còn lại `1`. Một phiên dài **không bao giờ** được ít XP hơn cùng thời gian chia nhỏ trong ngày. XP đã trao được ghi `xpAwarded` khi lưu phiên lần đầu và **không tự giảm** khi đổi hằng số, cập nhật app hay đồng bộ (chỉ mất khi người dùng xóa phiên). Không thưởng XP cho mục tiêu ngày. | XP phản ánh công sức nói thật, không cày được bằng chia nhỏ phiên, lặp drill dễ hay đọc nhại (`SPEC-SCORE-01` §2.9). |
| **BR-37** | **Chỉ Checkpoint chấm audio mới đổi chặng** (`UX-1.5`, hiệu lực đầy đủ ở `WP-3.10`): XP chỉ **mở** Checkpoint, không tự lên chặng. Một lần thi chỉ được kết luận khi thật sự gửi clip audio và được chấm (`clips.length > 0`, không `fallbackUsed`); rơi về chấm bằng chữ (`LL-EVAL-503`/`429`) là **không kết luận** ("thử lại sau"), không tính rớt. **Không bao giờ hạ chặng** tự động (kể cả qua Checkpoint, đồng bộ hay khôi phục); hạ cấp chỉ khi người dùng xác nhận (`UX-3`). Trạng thái "mở Checkpoint" ẩn sau `JOURNEY_CHECKPOINT_ENABLED = false` cho tới `WP-3.10`. | Chặng = trình độ đã xác minh; chặn thanh XP đầy mà không có gì mở. |
| **BR-38** | **Ghi, ưu tiên và gộp mốc hành trình** (`AppSettings.speakingJourneyByLanguage`, `UX-1.5`): mỗi ngôn ngữ một mốc `{ cefr, anchoredAt, source: 'placement' \| 'checkpoint' \| 'self' }`. **`placement`** chỉ ghi khi bài kiểm tra trình độ **không** bị bỏ qua, có `usedRestCall`, không `fallbackUsed`, không `warningCode` (vd `LL-AUD-307`) và **thật sự gửi clip audio**; `cefr` = `recommendedLevel` (`B1+` → `B1`), ghi **trong cùng một** `saveSettings` với trục cài đặt. **`self`** (chưa xác minh) được tạo một lần sau phiên đầu của ngôn ngữ (`mapBandToCefrFloor(targetBand)`; ngôn ngữ tự thêm → `A0`) và chỉ đi theo band khi người dùng **chọn thẳng** band (`bandEditedByUser`, ô *Trình độ mục tiêu* của `SetupSheet` — trước UX-2 lượt B là `QuickSetupBar`); band đến từ tình huống catalog, phát lại phiên, bài học lộ trình hay placement không xác minh **không** dời mốc. Gộp (đồng bộ/khôi phục) theo từng ngôn ngữ: mốc xác minh luôn thắng `self`; giữa hai mốc xác minh, CEFR cao hơn thắng (không hạ cấp), cùng mức thì `checkpoint` > `placement`; cùng mức thì giữ `anchoredAt` **sớm hơn** (XP trong chặng không mất); khác mức giữa hai `self` thì mốc mới hơn thắng. **Dữ liệu đến thiếu trường hay thiếu ngôn ngữ không bao giờ xóa mốc cục bộ** (client cũ có Zod bỏ trường lạ). | Chặng không nhảy khi đổi band/ngôn ngữ, không mất khi đồng bộ với thiết bị chạy bản cũ, mốc `self` không đè mốc xác minh. |


### Ghi chú bổ sung UX-1 (2026-12-09) — không đổi nội dung các `BR`

- **`BR-07` — `suspendMicGate(reason): () => void`**: cơ chế **chỉ đóng** cho lớp phủ (Hint sheet, modal...) tạm khóa mic an toàn. Runtime giữ `micSuspensions: string[]` (đếm tham chiếu); `shouldMicGateBeOpen` trả `false` khi còn hold, đặt **sau** các kiểm tra `aiAudioLock`/`replayingAi`/`isPlaying()` nên **không bao giờ mở** gate. Hàm gỡ hold idempotent và đồng bộ lại gate; nếu runtime đã bị thay thì chỉ gỡ hold, không đụng audio adapter dùng chung. Không chạm `TurnWavRecorder`. `selectMicUiState` chưa phản ánh hold (đợt 2). `StartSessionParams.examStrictness?` chỉ được truyền qua, chưa có hành vi.
- **`BR-31` — phạm vi áp dụng**: ngoài `PwaUpdateBanner`, việc nạp lại trang do **`vite:preloadError`** (chunk lỗi) và nút *Tải lại ứng dụng* của **`AppErrorBoundary`**/`ErrorSurface` (`RELOAD_PWA`) cũng chỉ được thực hiện khi `SessionState` là `Idle` hoặc `Debrief` và **chỉ sau khi người dùng bấm**; trong phiên chỉ báo phần này tạm chưa tải được hoặc cho *Thử lại* (render lại). Điểm kiểm tập trung: `canReloadNow()`/`reloadApp()` ở `src/ui/utils/reloadApp.ts`.

### Ghi chú bổ sung UX-2 lượt A (2026-12-09) — không đổi nội dung các `BR`

- **`BR-07` — TTS mẫu & khôi phục mic không làm lọt WAV**:
  - `speakSampleWithBrowserTts` (mọi chip *Nghe mẫu*, *chậm* của `WordLookupModal`) trong `sessionState === 'Ready'` gọi `suspendMicGate('sample_tts')` **trước** `speak()` và nhả đúng một lần khi `onend`/`onerror`/`speak()` ném lỗi/quá `45s`; ngoài phiên không đổi gì. `useAutoPauseMicWhile` (Hint khi gõ, `WordLookupModal` mở) cũng chỉ dùng `suspendMicGate`; bỏ qua `exam_sim`. Hệ quả đã biết: bấm *Nghe mẫu* lúc đang nói dở sẽ cắt lượt nói.
  - `restartMicCapture()` (store) gọi `adapters.audio.startCapture` **đồng bộ trong click** (giữ user-gesture cho `AudioContext.resume()`, `ADR-002`), xóa `LL-AUD-306` khi xong rồi `syncMicGate` (**không bao giờ mở cổng khi AI đang giữ khóa**); lỗi thì giữ lỗi mới. `AudioContext` không tạo lại ngoài click.
  - Ba trường store `aiFinishing`, `reconnectAttempt` (`1..3`), `reconnectReason` (`network | mic_mode_switch | direction_swap | tpm_rollover`) **chỉ để hiển thị**, không được đọc trong `shouldMicGateBeOpen`; `AiSpeaking → Listening` vẫn chỉ khi `serverTurnComplete && !isPlaying()` (+`150ms`).
  - `selectMicUiState` là nguồn duy nhất của UI mic/lượt và gọi lại `shouldMicGateBeOpen` (không tự suy cổng); `waiting_ai`/`ai_finishing` chỉ là trạng thái hiển thị, **không** thêm trạng thái vào state machine (`DOC-03` §3).
- **`BR-33` — đổi chế độ micro giữa phiên**: *Rảnh tay ↔ Push-to-Talk* phải hỏi xác nhận và **nối lại kết nối (~1 giây)** (`reconnectReason = mic_mode_switch`; cổng mic đóng bằng `suspendMicGate('mic_mode_confirm')` trong lúc hỏi); *Nhấn giữ ↔ Chạm bật-tắt* áp dụng ngay, không reconnect. PTT vẫn luôn `automaticActivityDetection.disabled = true`.
- **Kết thúc phiên (`UC-04`)**: `Esc` và nút *Kết thúc phiên* ở Stage (khi `Ready`/`Reconnecting`, không phải `exam_sim`) **không** kết thúc ngay mà mở `EndSessionConfirm`, trừ khi `AppSettings.confirmEndSession === false`; `Enter` xác nhận, `Esc` ở lại; cổng mic đóng bằng `suspendMicGate('end_session_confirm')` trong lúc hỏi. `exam_sim` giữ `ConfirmEndExamModal`. Khi `Reconnecting`, Pill có lối thoát *Kết thúc & chấm phần đã nói*.
- **`BR-17` — hủy chấm & chấm lại (`UC-06`)**: người dùng có thể hủy lần gọi Evaluator đang chờ (sau `20s` ở bước *gửi*) để lấy **bản nhanh từ chữ**: `AbortSignal` hủy request (`LL-EVAL-506`, `reason: 'aborted'` là hành động của người dùng, **không** phải lỗi hiển thị), bỏ qua model-fallback, **giữ nguyên WAV** và `error = null`. Sau `429` (`LL-EVAL-503`) nút *Chấm lại bằng Audio* bị khóa `60s` (theo mốc đồng hồ thật) và CTA chính là *Đổi API key*; hết WAV (`BR-25`) nút `disabled` kèm lý do. Logic chấm, ngưỡng, `429 → text fallback` và guard `isStale()`/`seqAtStart` không đổi.
- **`BR-31` — `Evaluating` & xóa dữ liệu**: chấm điểm là tác vụ nền; ở `Evaluating` người dùng được về Trang chủ (không `resetToIdle`, chấm tiếp ở nền) và được báo bằng toast khi xong nếu đã rời Debrief/Stage; Library/Settings/đăng nhập Google vẫn khóa. Từ UX-2 lượt B, `startSession`/`viewPastSession` bị chặn ở `sessionStore` khi `Evaluating` (`refuseWhileGrading`, có test); `resetToIdle` **cố ý chưa chặn** (là đường hủy chấm và lối thoát của `AppErrorBoundary`), nên nút ở Trang chủ phải kiểm `Evaluating` trước khi gọi. **Xóa toàn bộ dữ liệu cục bộ** bị chặn khi `SessionState ∉ {Idle, Debrief}` (`appStore.eraseAllLocalData()` trả `false`; nút `disabled` ở UI).
- **`BR-19` — hiển thị tiến độ lỗi**: UI chỉ ghi *"Đã sửa x/3 lần"*/*"tiến thêm 1 bước (x/3)"*; *"đã nắm vững"* chỉ khi `resolvedCount >= 3`.
- **`BR-08` — scaffold tiếng Việt theo band**: bản dịch VI của lượt AI mặc định hiện ở `A0–A2`, gập sau *Hiện bản dịch* từ `B1`; chỉ là chữ UI, audio AI vẫn thuần ngôn ngữ đích.
- **`BR-22`/`BR-03` — xóa dữ liệu & sao lưu**: xuất mặc định vẫn bỏ key thô; hộp thoại *Xóa toàn bộ dữ liệu trên máy này* nhắc xuất sao lưu trước. Lỗi form key (`addAndTestApiKey`/`switchActiveKey`/`deleteApiKey`) chỉ hiện trong form, không ghi `lastAppError`; không log key.
- **`BR-35` — đồng bộ API key E2EE bằng cụm mật khẩu của người dùng (`OD-07` RESOLVED, `D-1`=P2, `D-2`)**: đồng bộ key là **opt-in, mặc định tắt** (`settings.syncIncludeApiKeys`), chỉ trên Web và cần đăng nhập Google. Người dùng tự đặt **Sync Passphrase** (≥ `12` ký tự); client mã hóa `PBKDF2-HMAC-SHA-256` `600.000` vòng + `AES-256-GCM` ngay trên máy rồi mới đẩy `encryptedKeyVault`; máy chủ chỉ giữ bản mã hóa. Passphrase **chỉ nằm trong RAM** (mất khi tải lại/đăng xuất) và không bao giờ vào `AppSettings`, backup, diagnostics hay log. UI có 5 trạng thái `KeySyncNotice` (`native`/`local`/`off`/`locked`/`synced`) theo `settings.syncIncludeApiKeys` và `appStore.keySyncUnlocked`. Bật: `create` (chưa có bản trên máy chủ), `enter` (nhập passphrase đã đặt ở máy khác), `migrate` (nâng cấp gói cũ mã hóa bằng khóa do máy chủ cấp). Tắt: giữ key trên máy, tùy chọn ghi đè+xóa bản trên máy chủ. Sai passphrase → `LL-SYNC-804` ngay trong hộp thoại. Đăng xuất Google cần xác nhận, **giữ** key cục bộ và khóa lại passphrase. Xem `ADR-005` §4.2.

### Ghi chú bổ sung UX-2 lượt B & UX-3 (2026-12-09) — không đổi nội dung các `BR`

- **`BR-08` — Pronunciation với A0 (`OD-06`)**: `compileLiveSystemInstruction` với `mode = 'pronunciation'` và `track = 'beginner'` hoặc band `A0` **không** còn chỉ thị *"add 1 ultra-short Vietnamese tip"* trong audio; khối 4 là `[4. Beginner A0 Anti-Accent-Bleed]` kèm *"any Vietnamese pronunciation tip is shown as UI text only"*. Mẹo/`feedbackVi` vẫn hiển thị trên panel (chữ UI). Từ `B1` trở lên giữ nguyên prompt cũ. Scaffold VI theo band: bản dịch VI lượt AI mặc định hiện ở `A0–A2`, gập từ `B1`; `SetupSheet` đặt `transcriptLevel` mặc định (`3` với `A0–A2`, `1` từ `B1`) khi *Áp dụng* làm band qua ranh `A2/B1`.
- **`BR-05` — Exam `strict`/`practice`, bíp & mất kết nối**: `examStrictness` = `params.examStrictness ?? settings.examStrictnessDefault ?? 'practice'`; track `beginner` luôn `practice` (`resolveExamStrictness`). `strict` ẩn Hint/Transcript/đồng hồ nói/*Bỏ qua chuẩn bị* và **không** dừng đồng hồ khi mở hộp thoại *Nộp bài*; `practice` dừng đồng hồ + đóng gate (`suspendMicGate('exam_submit_confirm')`). Ở nhánh `locked_timer` (không phải resume, không phải `flexible_ptt`), tiếng bíp (`public/audio/exam-beep.wav`) phát **khi gate còn đóng**; mic chỉ mở **sau khi phát xong** (trần chờ `1,5s`, lỗi phát vẫn mở mic) rồi mới `sendActivityStart`. Khi `SessionState !== 'Ready'` ba vòng đồng hồ của `examRunner` bỏ qua tick; ở `Reconnecting` cộng dồn giây vào `getExamReconnectPausedSec()` (`SessionRecord.reconnectPausedSec?`; **chưa được ghi** vào bản ghi phiên). Exam không có khối `[Correction Policy]` bất kể `correctionLevel` (`UX-AV-03`).
- **`BR-07` — cue tĩnh & trial**: tiếng bíp Exam và clip nghe thử đi qua engine phát chung, không vào Turn WAV (cổng đóng khi phát). *Nói thử không key* (`UC-14`) dùng `TurnWavRecorder` chỉ khi `isMicGateOpen() && !isPlaying()`, **không** `MediaRecorder`.
- **`BR-17` — A/B & `turnIndex`**: Evaluator có thể trả `turnIndex` (1-based theo `[n]` của `formatTranscript`) cho `upgradeLadder[]`/`extractedMistakes[]`; Debrief chọn clip nguồn của A/B theo `turnIndex` tin cậy → khớp mờ `>= 0,6` → **ẩn A/B** (không đoán lượt cuối). Hủy chấm (`AbortSignal`) vẫn giữ WAV.
- **`BR-18` — lỗi đã báo sai & Ôn ngay**: `MistakeEntry.dismissedAt` loại lỗi khỏi chèn vào `systemInstruction`, khỏi `isMistakeDue`, `applyResolvedMistakes` và không bị mở lại khi Evaluator nêu lại. Sổ lỗi sắp đến hạn → `occurrences` → resolved; *Ôn ngay* khởi động mục `plan-drill-mistakes` của planner; Retry Drill giữ `track`/`targetBand`/`situationId` từ phiên đã chèn lỗi, nếu không có thì phiên gần nhất cùng ngôn ngữ, nếu không thì `settings` chỉ khi cùng `preferredLanguage`.
- **`BR-19` — mức sửa lỗi theo mode (`AppSettings.correctionLevel`: `none | light | thorough`, mặc định `light`)**: khối `[Correction Policy]` chỉ có ở **Roleplay** (recast ngầm, không ngắt, dồn Debrief; `none` = không sửa) và **Coach** (elicitation, nói lại **một** lần; `thorough` tối đa 2 lỗi/lượt). Khi có cả `correctionIntensity` (thanh đối tác) và policy thì policy *overrides*; `none` bỏ dòng intensity. *Hiện chưa có điều khiển trong Cài đặt cho `correctionLevel`/`celebrationsEnabled`* (chỉ schema/mặc định).
- **`BR-22`/`BR-35` — Cloud Sync**: chia sẻ tóm tắt (Debrief) và nói thử không đi qua mạng; xóa dữ liệu cục bộ đăng xuất Google trước, không xóa bản trên máy chủ. **`BR-35` (`OD-07`)**: `RESOLVED` — đồng bộ key dùng Sync Passphrase của người dùng (E2EE đúng `ADR-005`), opt-in; `vaultKey` do server cấp chỉ còn dùng **một lần** để đọc gói cũ khi nâng cấp.
- **`BR-31` — điều hướng**: Back phần cứng/cử chỉ **không** kết thúc phiên và không reload (`UC-12`); thẻ cài PWA (`InstallPrompt`) chỉ hiện khi `Idle`; `vite:preloadError` không `preventDefault()` và không reload trong phiên.
- **`AppSettings` UX v2 (đọc qua `resolveUxSettings`)**: `singleKeyShortcuts` (`true`), `transcriptFontScale` (`md`), `hapticsEnabled` (`true`), `motionPreference` (`system`), `drillTimeExtension` (`1`/`1.5`/`2`; nhân đồng hồ Nhật ký, 4-3-2, ngưỡng Retell; **không** áp Exam), `srAnnouncements` (`short`), `confirmEndSession` (`true`), `examStrictnessDefault` (`practice`), `correctionLevel` (`light`), `celebrationsEnabled` (`true`), `weeklyGoalMinutes` (`1..10080`, **không có mặc định lưu và chưa có người đọc/điều khiển**: mục tiêu tuần luôn = mục tiêu ngày × `5` từ `computeWeeklySpeakingGoal`), `onboarding` (không mặc định). Bản ghi cũ không có trường → mặc định; không đổi version IndexedDB (`DOC-05`).

### Ghi chú đính chính `BR-35` (2026-12-09) — *lịch sử, đã được thay thế bởi `ADR-005` §4.2 (2026-12-10)*

> Mô tả bên dưới là hành vi **trước** khi triển khai `D-1`=P2; giữ lại để hiểu gói cũ và đường nâng cấp.

Câu "**bắt buộc** mã hóa đầu-cuối `PBKDF2-AES-GCM` nếu user chọn đồng bộ API key" ở `BR-35` mô tả quy trình mã hóa (PBKDF2 `600.000` vòng + AES-256-GCM, `BackupCrypto`) đúng với code, nhưng **không** nên đọc là "khóa do người dùng nắm giữ". Theo code đã đọc:

- Khi đăng nhập Google, client gọi `GET /api/auth/vault-key` (`functions/api/auth/vault-key.ts`); server trả `vaultKey = deriveUserVaultSecret(session.sub, env)` (`functions/_lib/googleAuth.ts`) — một chuỗi **tất định theo user**, dẫn xuất ở server bằng HMAC-SHA-256 từ secret của máy chủ (`KEY_VAULT_SECRET`, nếu không có thì `SESSION_SECRET`, nếu không có thì `GOOGLE_CLIENT_SECRET` kèm hậu tố cố định) và `session.sub`.
- Client dùng `vaultKey` đó làm "passphrase" để mã hóa `encryptedKeyVault` rồi đẩy lên D1 (`runCloudSync` trong `appStore.ts`; `CloudSyncAdapter`). Trong các lời gọi UI đã đọc, `runCloudSync()` được gọi **không** kèm passphrase do người dùng nhập (`CloudSyncSettingsPanel.tsx:70`).
- Hệ quả: bên giữ secret của máy chủ và đọc được bản ghi D1 **về nguyên tắc có khả năng suy ra khóa giải mã** `encryptedKeyVault`. Đây **không** phải E2EE bằng passphrase của người dùng. Tài liệu này không khẳng định máy chủ đã hay sẽ làm vậy.
- Phương án passphrase E2EE (đúng nghĩa `ADR-005`) là mục cần quyết định riêng (`OD-07`, kế hoạch `PLAN-UX-V2` §7 `D-1`); trong UX-1 **không** thay đổi mật mã. Xem ghi chú đính chính tương ứng trong `ADR-005`.

---

## 2. Đặc tả Ca sử dụng Chi tiết (Use Cases `UC-01` → `UC-14`)

### `UC-01`: Onboarding, Quản lý Multi-Key & Khám phá Model
- **Tác nhân**: Người dùng.
- **Luồng chính**: Nhập `label` + `apiKey` → gọi `GET /v1beta/models?pageSize=1000` (header `x-goog-api-key`) → lọc `bidiGenerateContent` (Live/Translate) và `generateContent` (Evaluator flash/pro) → lưu qua `SecureKeyStorageAdapter` (WebCrypto AES-GCM / Keychain & Keystore) → cho phép gõ tay `customModelId` và đổi active key trong 1 chạm.
- **Quy tắc liên kết**: `BR-01`, `BR-02`, `BR-03`.

### `UC-02`: Kiểm tra Trình độ Nhanh 3 Phút (`Quick Placement`)
- **Tác nhân**: Người mới bắt đầu hoặc khi thêm ngôn ngữ mới.
- **Luồng chính**: Chạy 4 nấc tăng dần (Chào hỏi → Thói quen → Quá khứ → Ý kiến ngắn) → thu tối đa 4 clip WAV → Evaluator chấm ước lượng quy đổi CEFR (`A0`, `A1`, `A2`, `B1+`) và cấp độ Track đề xuất → lưu vào `AppSettings`.
- **Ngoại lệ**: Nếu bỏ qua hoặc im lặng ở Rung 1–2 → gán ngay `A0 (Mất gốc)` mở khóa `Track: beginner`.
- **Mốc hành trình (`UX-1.5`)**: kết quả chấm audio hợp lệ (không bỏ qua, có REST, không fallback/`warningCode`, có clip) ghi thêm mốc `placement` của ngôn ngữ vào `AppSettings.speakingJourneyByLanguage` trong cùng lần lưu trục cài đặt (`BR-38`); bỏ qua hoặc AI lỗi **không** tạo mốc xác minh (chỉ đổi `preferredBand` như cũ).
- **Quy tắc liên kết**: `BR-08`, `BR-16`, `BR-38`.

### `UC-03`: Thiết lập Nhanh, Khởi động Warm-up & Tạo Kịch bản BYO
- **Tác nhân**: Người dùng.
- **Luồng chính (Home v2)**: Home hiện *Hero* một CTA **Nói ngay** (bài từ `plan.primary` của `buildDailySpeakingPlan` hoặc axes đang lưu; `launchPlanItem` gọi `unlockAudioOnGesture()` đồng bộ ở dòng đầu). Muốn đổi cấu hình, mở `SetupSheet` (sửa trên bản nháp, *Áp dụng* gọi **một** `selectSetupAxis`, *Hủy* không ghi gì); muốn đổi bài, *Đổi bài* → tab Khám phá. CTA **không bị vô hiệu hóa**: thiếu key → KeyVault + `pendingIntent`; HTTP → `LL-AUD-301`; offline → *Cần có mạng để nói với AI*; tổ hợp sai → lý do + *Sửa cấu hình*. *(Mô tả cũ — còn đúng ở `SetupSheet`:)* Chọn bộ 4 trục (`Ngôn ngữ × Track × Band × Chế độ` + `ExamVariant` nếu chọn `exam`, khóa tổ hợp vô nghĩa) → nạp `ScenarioPack` từ `public/packs/` (`< 50ms`) → tùy chọn xem `WarmupCard` (có nút nghe mẫu bằng `speechSynthesis` hệ thống) → bấm **Bắt đầu nói**.
- **Luồng thay thế (`BYO`)**: Nhập 1 dòng hoặc dán bài/JD (`<= 4,000` ký tự) → REST tạo `ScenarioPack` tạm lưu vào `customScenarios` (nếu `429`, cho nói thẳng bằng prompt gốc).
- **Quy tắc liên kết**: `BR-09`, `BR-27`.

### `UC-04`: Phiên Luyện Speaking Trực tiếp (`Roleplay` / `Coach` / `Shadowing`)
- **Tác nhân**: Người dùng.
- **Luồng chính**:
  1. Trong `onClick` *Bắt đầu nói*, gọi đồng bộ `audioEngine.initOnUserGesture()` (`AudioContext.resume()`), mở WS và **chờ `setupComplete`** (`SetupPending → Ready`) trước khi gửi `realtimeInput`.
  2. `TurnWavRecorder` (Core) ghi clip WAV từng lượt chỉ khi `isMicGateOpen() && !isPlaying()`; cập nhật `Active Speaking Minutes` theo ngưỡng RMS động.
  3. Khi nhận `interrupted: true`, gọi ngay `flushPlayback()`. Khi nhận `turnComplete && !isPlaying()` (+150ms guard), chuyển `AiSpeaking → Listening`.
  4. Hỗ trợ nút **Nghe lại câu AI vừa nói** (cache RAM, 0 token), nút `R` (nói chậm/đơn giản hơn), nút `H` (`staticHints[]` `< 50ms`), nút `Silence Nudge` (`> 4.5s`, chỉ khi cổng mic mở), 4 mức Transcript + chạm từ lưu `Phrasebook` (`BR-34`), và nút **Cảnh báo cập nhật PWA** chỉ hiện khi về `Idle`/`Debrief` (`BR-31`). Khi AI đang nói ở Hands-Free, chạm nút mic = chen lời (`bargeInAndSpeak`; cảm ứng giữ `>= 300ms`).
  5. Kết thúc phiên bằng `Esc`/nút header phải qua xác nhận (trừ khi tắt `confirmEndSession`; `exam_sim` dùng hộp thoại thi). Đổi chế độ micro giữa phiên xem `BR-33` (ghi chú UX-2).
  6. Back (phím/cử chỉ) khi phiên đang chạy **không** kết thúc phiên: hỏi xác nhận (`UC-12`). Khi `Reconnecting`, Turn Pill có lối thoát *Kết thúc & chấm phần đã nói*.
  7. Với `Shadowing`: chạy tuần tự danh sách câu mẫu qua `clientContent`, lưu clip mẫu tạm trong RAM để user nghe đối chiếu A/B với clip WAV vừa nhại.
- **Quy tắc liên kết**: `BR-04`, `BR-06`, `BR-07`, `BR-08`, `BR-10..14`, `BR-18`, `BR-24`, `BR-26`, `BR-28`, `BR-31..34`.

### `UC-05`: Thi thử Mô phỏng Kỳ thi (`Exam Sim`)
- **Tác nhân**: Thí sinh ôn thi TOEIC Speaking / IELTS / HSKK / TOPIK / BJT.
- **Luồng chính**:
  1. Chọn thi nguyên đề hoặc chọn từng Part. Khóa cứng `automaticActivityDetection.disabled = true` cho các phần độc thoại.
  2. Mỗi câu chạy tuần tự: gửi ảnh tĩnh qua `clientContent` lúc phiên đang `IDLE` (nếu có) → pha **`ReadingPrompt`** (khóa mic tới khi `turnComplete && !isPlaying()`) → pha **`ExamPrep`** (chạy đồng hồ chuẩn bị + bật `Scratchpad` nếu `Prep >= 30s`) → tiếng bíp → gửi `activityStart` và chạy pha **`UserSpeaking`** → hết giờ gửi `activityEnd`, lưu clip WAV câu đó.
  3. Với `IELTS Part 1 & Part 3`: dùng nút `[Xong câu trả lời]` / PTT linh hoạt thay cho đồng hồ chết; header chỉ có *Xong câu trả lời*, điều khiển nói duy nhất là nút mic chính.
  4. **`strict` / `practice`** (UX-2.B): `strict` mô phỏng thi thật (không Gợi ý/Transcript/đồng hồ nói/*Bỏ qua chuẩn bị*; đồng hồ không dừng khi mở hộp thoại *Nộp bài*); `practice` giữ trợ giúp và dừng đồng hồ khi mở hộp thoại; track `beginner` luôn `practice`. Chọn ở `SetupSheet` hoặc `examStrictnessDefault`.
  5. **Bíp & mất kết nối**: bíp phát khi gate đóng, mic mở sau khi bíp xong; mất kết nối giữa lúc đếm giờ → đồng hồ **dừng** và không nhảy câu, khi nối lại thông báo *Tiếp tục câu N · còn M:SS* (chỉ dừng vì mất kết nối thật, không có nút tạm dừng thủ công).
- **Quy tắc liên kết**: `BR-05`, `BR-07`, `BR-20`, `BR-21`, `BR-33`.

### `UC-06`: Chấm điểm Đa phương thức, Self-Playback & Debrief
- **Luồng chính**: Chọn tối đa `3–5` clip WAV trong ngân sách `<= 5.5 MB` Base64 → gọi REST Evaluator (header `x-goog-api-key`) → hiển thị Band tổng, 4 tiêu chí (hoặc 5 Task TOEIC), `Self-Playback` WAV từng lượt, `Band Upgrade Ladder` (kèm `{kanji|kana}` cho JA) và danh sách lỗi trích xuất. Gặp `429`/`503` → fallback Text-only Debrief + giữ WAV để **[Chấm lại Audio]**.
- **Trình bày (UX-2.A)**: Debrief hiện theo thứ bậc điểm kèm mức tin cậy → tối đa 2 lỗi chính → **Next Best Action** (1 CTA chính; cây quyết định ở `SPEC-SCORE-01` §2.5). Mọi CTA bắt đầu phiên gọi `initOnUserGesture()` đồng bộ ở đầu handler, bị từ chối khi đang chấm nền, và mở Key Vault nếu thiếu key/không secure context. Retry Drill luôn `mode: 'pronunciation'`, tối đa 5 câu (`BR-19`, `UC-07`).
- **A/B & chia sẻ (UX-3)**: nút **A**/**B**/**A→B** dùng clip WAV của đúng lượt (`turnIndex` → khớp mờ `>= 0,6` → ẩn), B là TTS hệ thống (báo khi thiếu giọng); chỉ một player phát tại một thời điểm. *Chia sẻ tóm tắt* chỉ tạo văn bản client-side (không transcript mặc định, `0` request mạng). Xu hướng band chỉ dùng phiên có `trustLevel === 'audio'` (`SPEC-SCORE-01` §2.4).
- **Quy tắc liên kết**: `BR-12`, `BR-15`, `BR-16`, `BR-17`, `BR-25`, `BR-31`.

### `UC-07`: Vòng lặp Sổ Lỗi Sai (`Mistake Bank`) & Sổ Tay Cụm Câu (`Phrasebook`)
- **Luồng chính**: Hợp nhất `extractedMistakes` vào `mistakes` → tự nhúng tối đa 2 lỗi `open` vào `systemInstruction` buổi sau → khi Evaluator trả về trong `resolvedMistakeIds` đủ 3 lần (`resolvedCount >= 3`), chuyển sang `resolved`. Quản lý từ đã ghim trong `Phrasebook`.
- **UX-3**: tab *Ôn tập* sắp lỗi đến hạn trước, có thanh *N lỗi đến hạn — Ôn ngay (~X phút)*; người dùng có thể đánh dấu *Không phải lỗi* (`dismissedAt`, Hoàn tác `5s`); cụm câu có trạng thái *Mới/Đang luyện/Dùng được* chỉ đổi khi người dùng chạm (`PhrasebookEntry.mastery`). Mục tiêu tuần = mục tiêu ngày × `5` (khoan dung, không league, không trả tiền sửa streak — `UX-AV-01/02`).
- **Quy tắc liên kết**: `BR-18`, `BR-19`, `BR-34`.

### `UC-08`: Quản lý Dữ liệu Cục bộ, Dọn FIFO, `VersionError` & Sao lưu JSON
- **Luồng chính**: Tự dọn `audioBlobs` FIFO trong transaction khi `> 50MB` hoặc `> 15 phiên` (bảo toàn lịch sử); xử lý `VersionError` fallback mở DB version-less khi rollback Web; Export `BackupExportPayload` mặc định omit raw keys (hoặc mã hóa `PBKDF2 + AES-GCM` nếu user chọn xuất kèm key); Import validate bằng `zod` và check `schemaVersion`.
- **Xóa toàn bộ dữ liệu cục bộ (UX-2.A, Cài đặt › Vùng nguy hiểm)**: chỉ khi `SessionState ∈ {Idle, Debrief}` (`BR-31`); hộp thoại xác nhận nhắc xuất sao lưu trước. `appStore.eraseAllLocalData(): Promise<boolean>` (trả `false` nếu phiên đang chạy) theo thứ tự: đăng xuất Google (để cookie phiên không kéo dữ liệu về lại) → xóa mọi API key và `sync_token` → `LocalDbAdapter.eraseAllData()` → xóa `localStorage` do app sở hữu (`lingo_live_last_backup_at`, `lingo_live_catalog_warmup_v1`, `lingo.wordLookupCache.v1`) → (nếu đang ở `Debrief`) `resetToIdle` → `bootstrap` lại. IndexedDB xóa `settings, sessions, audioBlobs, mistakes, phrasebook, customScenarios` trong **một** transaction; SQLite (Capacitor) `DELETE` 7 bảng trong transaction + xóa file WAV + reset cache `sync_meta`. Thao tác này **không** gọi API xóa dữ liệu đã đồng bộ trên máy chủ (`UC-09`); hộp thoại nói rõ *"Bản đồng bộ trên máy chủ không bị xóa"* và người dùng đang đăng nhập Google sẽ bị đăng xuất.
- **Quy tắc liên kết**: `BR-22`, `BR-23`, `BR-25`, `BR-31`.

### `UC-09`: Bật & Đồng bộ Dữ liệu Đa thiết bị (`Cloudflare D1 Sync` — Tùy chọn)
- **Tác nhân**: Người dùng sử dụng cả PC và Điện thoại (hoặc muốn chống mất dữ liệu iOS Safari 7 ngày).
- **Tiền điều kiện**: Đã triển khai `functions/api/sync.ts` gắn Cloudflare D1 và secret `SYNC_TOKEN` trên Cloudflare Pages.
- **Luồng chính**:
  1. Tại `Settings → Cloud Sync`, người dùng bật Sync và nhập `SYNC_TOKEN` (cùng Sync Passphrase nếu muốn đồng bộ luôn `encryptedKeyVault`).
  2. Khi mở app hoặc kết thúc buổi học (`Debrief`), `CloudSyncAdapter` gửi `POST /api/sync` (`sinceUpdatedAt` + thay đổi local `upserts[]`).
  3. Server đối chiếu `SYNC_TOKEN` hằng thời gian, hợp nhất vào bảng `sync_items` theo `updatedAt` (Last-Write-Wins) và trả về `changes[]` mới hơn từ thiết bị khác.
  4. Client hợp nhất `changes[]` vào `IndexedDB` / `SQLite` cục bộ và cập nhật `lastSyncedAt`.
- **Luồng ngoại lệ**:
  - `E1 (401 SYNC_TOKEN sai)`: Báo `LL-SYNC-801`, tạm dừng auto-sync nhưng vẫn cho dùng app offline/local bình thường.
  - `E2 (Offline / 500)`: Báo nhẹ `LL-SYNC-802` (`DEGRADED`), xếp hàng thay đổi local để sync ở lần kế tiếp.
- **Quy tắc liên kết**: `BR-35`.

### `UC-10`: Luyện Chế độ Nâng cao (`Diary`, `4-3-2`, `Debate`, `Live Interpret` — `M3`)
- **Luồng chính**:
  - `Diary` / `4-3-2` (pha `ready`, UX-2.B): sau `setupComplete` vào pha `ready` — đồng hồ đứng, cổng mic **đóng**, **không** gửi `activityStart`; *Bắt đầu nói* (`startDrillSpeaking()`, đồng bộ trong click) mở cổng + `activityStart`; bị bỏ qua nếu chưa `setupComplete`; reconnect khi `ready` giữ `ready`.
  - `Diary`: khóa auto-VAD & tắt giọng AI trong 120s nói nhật ký, chấm Debrief bản tự nhiên + bản nâng band.
  - `4-3-2`: chạy 3 vòng `180s → 120s → 90s` (`TurnRecord.roundIndex`), nhận xét ngắn text-only giữa vòng (tự skip nếu `429`), đo tốc độ tăng qua 3 vòng.
  - `Debate`: AI phản biện liên tục theo lập luận user.
  - `Live Interpret`: dùng `translateModelId` với `translationConfig`, đổi chiều `VI ↔ Target` bằng reconnect sạch, chặn `sendClientContent`, giám sát `15K / 20K TPM`.
- **Quy tắc liên kết**: `BR-13`, `BR-29`, `BR-30`.

### `UC-11`: Lộ trình Học (`Study Path`), `Weakness Radar` & Xuất `Anki CSV` (`M3`)
- **Luồng chính**: Theo dõi hoàn thành 15–30 bài trong `AppSettings.studyPathProgress`; hiển thị biểu đồ `Weakness Radar` bằng SVG thuần khi có `>= 3` phiên; xuất `Mistake Bank` & `Phrasebook` sang CSV kèm UTF-8 BOM và trung hòa formula injection (`=`, `+`, `-`, `@`).
- **Quy tắc liên kết**: `FR-16`, `FR-18`, `FR-19`.

### `UC-12`: Điều hướng 4 tab, Back & Deep link (UX-2.B)
- **Luồng chính**: Điều hướng `Nói · Khám phá · Ôn tập · Cài đặt`; rời *Nói* sang tab → đẩy lịch sử, tab ↔ tab → thay thế (Back từ mọi tab về *Nói*). Back ưu tiên: đóng dialog trên cùng → nếu `SessionState ∈ {Connecting, SetupPending, Ready, Reconnecting}` hỏi *Rời khỏi buổi nói?* (*Ở lại* / *Kết thúc buổi nói*) → `Evaluating` bỏ qua → màn trước. Android (Capacitor) dùng `@capacitor/app` `backButton` cùng thứ tự; ở *Nói* thoát app.
- **Deep link**: `?screen=`/`?tab=`/`?level=&q=`/`?situation=` chỉ **chọn sẵn**, không tự bắt đầu phiên (`ADR-002`); manifest `shortcuts` *Nói ngay*, *Ôn lỗi* chỉ mở màn.
- **Ràng buộc**: Back **không** gọi `endSession` và không reload (`BR-31`); chỉ nút *Kết thúc buổi nói* gọi `endSession()`.
- **Quy tắc liên kết**: `BR-31`, `BR-33`, `BR-35`.

### `UC-13`: First-run — Thiết lập nhanh ≤ 5 chạm (UX-3)
- **Luồng chính**: Home trống key/phiên hiện thẻ first-run → *Thiết lập nhanh*: chọn ngôn ngữ → *Dán từ clipboard* → *Kiểm tra & Lưu Key* → chọn trình độ → *Nói ngay* (tới `Connecting` trong 5 chạm; mọi bước có *Bỏ qua*). Lưu key chỉ chuyển bước; `unlockAudioOnGesture()` là dòng đầu của click *Nói ngay*. Chưa có key mà bấm *Nói ngay*/*Vào nói* → lưu `pendingIntent` rồi mở KeyVault; lưu xong chỉ một chạm **mới** *Tiếp tục: {bài}* mới chạy intent (không tự khởi động). Checklist 3 bước (Key → Trình độ → Nói 60s đầu) tới khi có phiên `activeSpeakingSec >= 60`.
- **Minh bạch dữ liệu**: KeyVault/Cài đặt hiện khối *Dữ liệu của bạn đi đâu?* 3 dòng (câu chữ chờ duyệt, `D-4`).
- **Quy tắc liên kết**: `BR-01`, `BR-03`, `BR-09`, `BR-35`.

### `UC-14`: Nói thử không cần key (UX-3, `OD-04`)
- **Luồng chính**: Từ thẻ first-run hoặc thẻ *Kết nối key* → nghe câu mẫu (`speechSynthesis`) → thu giọng mình tối đa `20s` → nghe lại. `initOnUserGesture()` đồng bộ trong click; ghi bằng `TurnWavRecorder` chỉ khi `isMicGateOpen() && !isPlaying()`; **không** `MediaRecorder`, **không** WebSocket/REST (`BR-09`: không có key thì không có REST); đóng/unmount → nhả mic.
- **Quy tắc liên kết**: `BR-07`, `BR-09`.
