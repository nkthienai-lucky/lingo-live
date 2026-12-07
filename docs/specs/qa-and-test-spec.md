# Đặc tả Kiểm thử & Tiêu chuẩn Nghiệm thu (QA & Test Spec)

| Thuộc tính             | Giá trị                                                                                                                                                                                                                            |
| :--------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Doc ID**             | `SPEC-QA-01`                                                                                                                                                                                                                       |
| **Phiên bản**          | `v1.2` _(Bổ sung `FR-19` Cloud Sync `TC-41..42`, M3 `TC-43..50`, và tách `Gate M0-Auto`/`Live`)_                                                                                                                                   |
| **Trạng thái**         | `Draft — Chờ duyệt`                                                                                                                                                                                                                |
| **Cập nhật lần cuối**  | `2026-12-04`                                                                                                                                                                                                                       |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](../00-glossary-and-conventions.md) · [functional-spec.md](functional-spec.md) · [interface-and-protocol-spec.md](interface-and-protocol-spec.md) · [sdlc-and-cicd-spec.md](sdlc-and-cicd-spec.md) |

---

## 1. Chiến lược & Tháp Kiểm thử (Testing Pyramid)

1. **Tầng 1 — Unit & Contract Tests (`Vitest` + `Zod`)**: Kiểm thử anti-aliasing resample + WAV 44-byte header, Hangul Romanization, React `<ruby>` parser (XSS safety), `TPM Guard`, công thức chấm điểm (`IELTS`, `TOEIC`, `WPM/SPM/CPM`), thuật toán chọn clip `<= 5.5MB` Base64, FIFO `IndexedDB` + `VersionError` fallback, và redaction chẩn đoán.
2. **Tầng 2 — Integration & Protocol E2E (`Playwright` + Mock WebSocket/REST)**:
   - **Chromium**: Dùng `--use-fake-ui-for-media-stream` & `--use-fake-device-for-media-stream`.
   - **WebKit Linux**: Dùng `page.addInitScript()` tiêm mock `AudioEngineAdapter` (do WebKit headless thiếu fake audio flags). Cho `TC-12`, mock `window.isSecureContext = false`.
3. **Tầng 3 — Real-Device Audio Matrix**: Kiểm thử thủ công trên thiết bị thật (Desktop + Safari iOS HTTPS Preview + Android Bluetooth).
4. **Tầng 4 — Automated Performance & Bundle Gate**: Đo tổng `gzip -9` của `<script src>` + `<link rel="modulepreload">` trong `dist/index.html` `< 180KB`.

---

## 2. Ma trận Ca Kiểm thử Chính thức (`TC-01` → `TC-50`, Xếp tăng dần)

### Nhóm A: Key Vault, Model Discovery & Bảo mật (`TC-01` → `TC-04`)

| Mã        | Tên Test Case                   | Điều kiện & Bước thực hiện          | Kết quả mong đợi                                                                                                                 | Liên kết          |
| :-------- | :------------------------------ | :---------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| **TC-01** | Thêm key & lọc model qua Header | Nhập key hợp lệ, bấm Kiểm tra       | Gọi `GET /v1beta/models?pageSize=1000` bằng header `x-goog-api-key` (không có `?key=` trên URL), lọc đúng danh sách Live & Eval. | `FR-01` / `UC-01` |
| **TC-02** | Báo lỗi key không hợp lệ        | Nhập key sai → nhận `401/403`       | Hiện thông báo lỗi rõ, không lưu làm active key.                                                                                 | `UC-01`           |
| **TC-03** | Override tên model thủ công     | Gõ tay `gemini-4-live` vào ô custom | Gói `setup` gửi đi chứa `models/gemini-4-live`.                                                                                  | `BR-01`           |
| **TC-04** | Đổi key nhanh & WebCrypto Vault | Lưu 2 key, bấm đổi sang key #2      | Request tiếp theo dùng key #2; `IndexedDB` trên Web lưu bản bọc WebCrypto; không log key ra console.                             | `BR-02`, `BR-03`  |

### Nhóm B: Live WebSocket, Audio Engine & Session Resumption (`TC-05` → `TC-14`)

| Mã        | Tên Test Case                          | Điều kiện & Bước thực hiện                                     | Kết quả mong đợi                                                                                                                   | Liên kết               |
| :-------- | :------------------------------------- | :------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| **TC-05** | `setupComplete` gate & compression     | Mở phiên Live mới                                              | Gói `setup` có `slidingWindow`, `sessionResumption: {}`; client chặn gửi `realtimeInput` cho tới khi nhận `setupComplete`.         | `BR-04`                |
| **TC-06** | `TPM Guard` đồng bộ `usageMetadata`    | Giả lập `usageMetadata.totalTokenCount = 49,000`               | Thanh TPM cập nhật theo server và chuyển vàng cảnh báo (`>= 75%`).                                                                 | `BR-13`                |
| **TC-07** | `goAway` & `resumable` guard           | Server gửi `resumable: false, newHandle: ""` rồi gửi `goAway`  | Không ghi đè handle hợp lệ trước đó bằng chuỗi rỗng; parse `goAway.timeLeft` và reconnect mượt.                                    | `FR-02`, `SPEC-API-01` |
| **TC-08** | Nút nhắc khi `proactive_audio` im lặng | User dừng nói `> 4.5s` không nhận audio                        | Hiện banner **[Nhắc AI trả lời]**; bấm gửi `clientContent`.                                                                        | `BR-14`                |
| **TC-09** | Push-to-Talk & A11y Toggle             | Chọn PTT → giữ `Space` (hoặc Tap-to-Toggle)                    | Setup có `disabled: true`; phát `activityStart` khi bật, `activityEnd` khi tắt (`< 50ms`).                                         | `FR-03`, `BR-33`       |
| **TC-10** | Hands-Free Hybrid `audioStreamEnd`     | Chọn Hands-Free → bấm Tạm dừng mic                             | Gửi `{ realtimeInput: { audioStreamEnd: true } }` không đóng WS.                                                                   | `FR-03`                |
| **TC-11** | Barge-in & `turnComplete` drain        | AI đang phát 24kHz → nhận `interrupted: true` / `turnComplete` | Barge-in xóa `Set<AudioBufferSourceNode>` (`< 50ms` Web); `turnComplete` chỉ mở `Listening` sau khi `onPlaybackDrained` + `150ms`. | `BR-06`, `SPEC-API-01` |
| **TC-12** | Cảnh báo HTTP non-HTTPS                | Mock `window.isSecureContext = false`                          | Chặn bật mic sớm và hiện hướng dẫn mở qua HTTPS.                                                                                   | `BR-24`                |
| **TC-13** | Anti-aliasing resample + Turn WAV      | Đưa Float32 48kHz & 44.1kHz qua resampler                      | Xuất `audio/wav` hợp lệ (44-byte RIFF, 16kHz mono 16-bit) giữ `fractionalPhase` không rớt mẫu.                                     | `BR-07`                |
| **TC-14** | Turn WAV sạch & Adaptive Noise         | Phát AI (`isPlaying === true`) hoặc tiếng ồn nền               | `TurnWavRecorder` không thu lúc AI nói; `hangover` reset `0`; `Active Speaking` không tăng ảo.                                     | `BR-07`, `BR-12`       |

### Nhóm C: Roleplay, Coach, Multimodal Debrief & Mistake Bank (`TC-15` → `TC-22`)

| Mã        | Tên Test Case                            | Điều kiện & Bước thực hiện                                                 | Kết quả mong đợi                                                                                                   | Liên kết         |
| :-------- | :--------------------------------------- | :------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- | :--------------- |
| **TC-15** | Roleplay Hint `< 50ms` & Replay AI       | Trong phiên bấm `H` hoặc bấm Nghe lại câu AI                               | Hint tĩnh hiện `< 50ms` không chờ REST; Nghe lại câu AI phát từ RAM cache (0 token).                               | `BR-26`          |
| **TC-16** | Lệnh Nói chậm (`R`) & Slow Mode          | Bấm `R` hoặc bật `0.85x`                                                   | Gửi `clientContent` yêu cầu nói chậm/đơn giản; chỉnh tốc độ phát phù hợp.                                          | `UC-04`, `BR-33` |
| **TC-17** | Ngân sách `<= 5.5 MB` Base64 (3–5 clips) | Kết thúc phiên có 10 lượt nói (~4 phút audio)                              | Chọn lọc tối đa 5 clip WAV dài nhất, tổng Base64 **`<= 5,500,000` bytes**; clip đơn > 5.5MB được trim theo cửa sổ. | `BR-16`          |
| **TC-18** | Toán học IELTS, TOEIC & WPM/SPM/CPM      | Test IELTS `[7, 6, 6, 6]`, `[7, 7, 6, 6]`, TOEIC `28/35`, `activeSec = 4s` | IELTS `6.25 → 6.5`, `6.5 → 6.5`; TOEIC `28/35 → 160` (Lv7); `activeSec < 6s → speedMetric = null`; JA dùng `CPM`.  | `SPEC-SCORE-01`  |
| **TC-19** | Fallback `429` giữ WAV & chấm lại        | Mock Evaluator trả HTTP `429`                                              | Hiện Debrief từ transcript (`text_fallback`), giữ WAV clips, hiện nút **[Chấm lại Audio]**.                        | `BR-17`          |
| **TC-20** | Phiên trống không gọi Evaluator          | Kết thúc phiên khi chưa có lượt nói hợp lệ                                 | Không gọi REST Evaluator; thông báo _"Chưa ghi nhận lượt nói nào"_.                                                | `BR-15`          |
| **TC-21** | Auto-injection tối đa 2 lỗi mở           | Có 4 lỗi `open` trong `Mistake Bank`, bắt đầu buổi mới                     | `systemInstruction` chỉ nhúng đúng 2 lỗi `occurrences` cao nhất.                                                   | `BR-18`          |
| **TC-22** | Vòng đời `resolved` sau 3 lần            | Evaluator trả `resolvedMistakeIds` 3 lần liên tiếp                         | `resolvedCount` tăng `1 → 2 → 3` và tự chuyển `status = 'resolved'`.                                               | `BR-19`          |

### Nhóm D: CJK, Exams, Beginner, BYO, Storage & PLM (`TC-23` → `TC-40`)

| Mã        | Tên Test Case                                  | Điều kiện & Bước thực hiện                                                 | Kết quả mong đợi                                                                                          | Liên kết         |
| :-------- | :--------------------------------------------- | :------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- | :--------------- |
| **TC-23** | Lazy-load `pinyin-pro` chỉ khi chọn ZH         | Load app ở `EN`, sau đó chuyển sang `ZH`                                   | Ở `EN` không tải chunk `pinyin-pro`; sang `ZH` mới tải và hiển thị Pinyin có thanh điệu.                  | `BR-10`          |
| **TC-24** | Render `{kanji\|kana}` an toàn XSS _(M2)_      | Đưa chuỗi `{会議\|かいぎ}<img src=x onerror=alert(1)>`                     | Render `<ruby>` hợp lệ và escape HTML text, zero script injection.                                        | `BR-10`, `BR-11` |
| **TC-25** | Thuật toán Hangul Romanization _(M2)_          | Test 20 câu mẫu có batchim & nối âm (`한국어`, `감사합니다`)               | Trả chuỗi Revised Romanization chuẩn bằng JS thuần (`<= 2KB`).                                            | `FR-08`          |
| **TC-26** | Exam Sim khóa Auto-VAD & `ReadingPrompt`       | Vào TOEIC Q11 hoặc IELTS P2                                                | Setup có `disabled: true`; `Prep Timer` chỉ chạy sau khi AI đọc hết đề (`turnComplete && !isPlaying()`).  | `BR-05`          |
| **TC-27** | Exam Sim Prep Timer + Scratchpad               | Chạy TOEIC Q11 (45s Prep) / IELTS P2 (60s Prep)                            | Mic khóa lúc Prep, Scratchpad cho gõ; hết Prep phát `activityStart` và chuyển Scratchpad sang `readOnly`. | `BR-21`          |
| **TC-28** | TOEIC Q3–Q4 ảnh tĩnh & Q8–Q10 HTML             | Chạy Q3 và Q8 khi phiên đang `IDLE`                                        | Ảnh Q3 gửi qua `clientContent` (không dùng `video` stream); Q8 hiển thị bảng HTML khớp JSON.              | `BR-20`          |
| **TC-29** | HSKK / TOPIK / BJT Exam Runners _(M2)_         | Chạy bộ timer & rubric từng kỳ thi                                         | Đúng thời gian chuẩn bị/nói từng cấp HSKK/TOPIK/BJT và phát clip mẫu lazy-load.                           | `FR-10`          |
| **TC-30** | Beginner A0 Anti-Accent-Bleed _(M2)_           | Chọn `Track: beginner`, `Band: A0`                                         | Audio AI thuần ngôn ngữ đích câu ngắn; hướng dẫn Việt & `templates[]` nằm trên UI.                        | `BR-08`, `BR-09` |
| **TC-31** | Transcript 4 mức & Instant Phrasebook          | Xoay vòng phím `T`, chạm từ → bấm Ghim                                     | Ẩn → Gốc → Phiên âm → Chi tiết; ghim vào `phrasebook` `IndexedDB`.                                        | `FR-12`, `BR-34` |
| **TC-32** | BYO Content giới hạn 4,000 ký tự _(M2)_        | Dán đoạn văn 5,000 ký tự                                                   | Cảnh báo & chặn tạo trước khi gửi quá `4,000` ký tự.                                                      | `BR-27`          |
| **TC-33** | Dọn `audioBlobs` FIFO bảo toàn lịch sử         | Lưu 16 phiên (hoặc `> 50MB`) WAV vào `IndexedDB`                           | Blob cũ nhất bị xóa trong transaction (`<= 50MB`), nhưng `sessions` và `mistakes` vẫn còn.                | `BR-25`          |
| **TC-34** | Export/Import Backup an toàn Key               | Export mặc định (và Export có mã hóa mật khẩu)                             | Mặc định omit `encryptedApiKeys`; khi tick chọn phải nhập passphrase mã hóa `PBKDF2-AES-GCM`.             | `BR-22`, `BR-23` |
| **TC-35** | Shadowing pha tách biệt & A/B replay _(M2)_    | Chọn mode `Shadowing`                                                      | Ép câu mẫu qua `clientContent`, ghi WAV riêng lúc nhại và cho phát đối chiếu A/B.                         | `BR-28`          |
| **TC-36** | PWA Update an toàn khi đang nói (`BR-31`)      | Đang ở `Ready/UserSpeaking`, giả lập SW có bản mới                         | Không ép reload trang; chỉ hiện `PwaUpdateBanner` sau khi chuyển về `Debrief`/`Idle`.                     | `BR-31`          |
| **TC-37** | Quick Placement 3 phút 4 nấc _(M2)_            | Chạy `UC-02` và im lặng ở nấc 1–2                                          | Gán đúng trình độ đầu vào (`A0` khi im lặng, hoặc `A1..B1+` theo Evaluator).                              | `UC-02`          |
| **TC-38** | Chế độ `Coach` sửa câu từng lượt               | Nói 1 câu sai ngữ pháp ở `Coach`                                           | `systemInstruction` ép sửa tối đa 1–2 lỗi và mời nói lại câu vừa sửa.                                     | `FR-05`, `BR-32` |
| **TC-39** | BYO Happy-path & Fallback `429` _(M2)_         | Tạo kịch bản 1 dòng khi REST bình thường và khi `429`                      | Sinh `ScenarioPack` khi OK; fallback vào nói trực tiếp bằng prompt gốc khi `429`.                         | `FR-13`          |
| **TC-40** | Diagnostic Redaction & `VersionError` Fallback | Xuất file chẩn đoán sau lỗi WS có `?key=AIza...`; mở DB cũ hơn version đĩa | File chẩn đoán `[REDACTED]` 100% key/token/transcript/body; DB mở version-less không crash khi rollback.  | `SPEC-OPS-01`    |

### Nhóm E: Optional Cloud Sync — Cloudflare D1 (`TC-41` → `TC-42`)

| Mã        | Tên Test Case                               | Điều kiện & Bước thực hiện                                                       | Kết quả mong đợi                                                                                                                                                     | Liên kết               |
| :-------- | :------------------------------------------ | :------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| **TC-41** | Cloud Sync Delta Push/Pull & LWW (`D1`)     | Device A hoàn thành 1 buổi nói + sửa 1 phrase → `POST /api/sync` → Device B pull | D1 nhận delta text (không có WAV blob), Device B nhận bản mới theo `client_updated_at` qua `server_updated_at` cursor; E2EE key giải mã đúng với passphrase.         | `FR-19`, `BR-35`       |
| **TC-42** | Cloud Sync Offline/401/503 Graceful Degrade | Mock `/api/sync` trả `500`/offline/`503` và `401`                                | `500`/offline/`503` phát `LL-SYNC-802` nhưng vẫn học & lưu local bình thường; `401` phát `LL-SYNC-801` dừng auto-sync; `SYNC_TOKEN` không rò vào Backup/Diagnostics. | `FR-19`, `SPEC-ERR-01` |

### Nhóm F: Native Mobile, Desktop & Advanced Modes — M3 (`TC-43` → `TC-50`)

| Mã        | Tên Test Case                                     | Điều kiện & Bước thực hiện                                              | Kết quả mong đợi                                                                                                                                        | Liên kết                  |
| :-------- | :------------------------------------------------ | :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------ |
| **TC-43** | `LingoAudioPlugin` BT HFP & `onAudioInterruption` | Nhận cuộc gọi đến / đổi tai nghe Bluetooth trên Capacitor Android/iOS   | `requestAudioPermissions()` xử lý `BLUETOOTH_CONNECT`; `began` chốt Turn WAV, `ended` khôi phục `AVAudioSession.setActive(true)`; hardware drain chuẩn. | `FR-18`, `LL-AUD-306`     |
| **TC-44** | Mobile SQLite + Filesystem & D1 Sync Parity       | Lưu phiên có WAV trên Capacitor rồi chạy `CloudSyncAdapter`             | `.wav` nằm trong `Directory.Data/audio/`, Key/Token nằm ở Keychain/Keystore, đồng bộ LWW 2 chiều với Web qua `CORS` allowlist.                          | `FR-18`, `FR-19`, `UC-09` |
| **TC-45** | Native Slow Mode `0.85x` & Store Compliance Build | Bật `0.85x` trên `LingoAudioPlugin` và chạy `release-mobile.yml`        | Âm thanh phát tốc độ `0.85x` đúng mạch drain; APK `< 12MB`, `sync-version.mjs` (`v1.0.0 → 1000099`), đủ `PrivacyInfo.xcprivacy` & ProGuard rules.       | `FR-18`, `SPEC-OPS-01`    |
| **TC-46** | Tauri v2 Desktop & Global Hotkey PTT              | Build `VITE_TARGET=tauri` trên Linux/macOS/Windows                      | Service Worker bị tắt hoàn toàn; `keyring` crate (`get_secret`/`set_secret`/`delete_secret`) lưu key; Global Hotkey Tap-to-Toggle PTT kích hoạt mượt.   | `FR-18`, `BR-33`          |
| **TC-47** | `4-3-2 Fluency Drill` & `Daily Voice Diary`       | Chạy `4-3-2` (`180s → 120s → 90s`) và `Diary` `120s`                    | `4-3-2` skip text tip khi `429`, đo delta tốc độ 3 vòng; `Diary` khóa VAD & tắt giọng AI trong 120s.                                                    | `FR-16`, `BR-29`          |
| **TC-48** | `Debate Mode` & `Live Interpret` (`20K TPM`)      | Chạy `Live Interpret` với `translationConfig` & đổi chiều `VI ↔ Target` | Đổi chiều reconnect WS sạch; khóa cứng `sendClientContent` (ẩn Nudge/Hint/`R`); cảnh báo `15K / 20K TPM` (`LL-LIVE-403`).                               | `FR-16`, `FR-17`, `BR-30` |
| **TC-49** | `Study Path`, `Weakness Radar` & Anki CSV Safety  | Xuất Anki CSV có chuỗi bắt đầu bằng `=cmd\|...`, `+SUM(...)`            | `Study Path` sync qua `settings`; Radar SVG chỉ render khi `>= 3` phiên; Anki CSV kèm UTF-8 BOM và prefix `'` vô hiệu hóa formula injection.            | `UC-11`, `FR-16`          |
| **TC-50** | Weekly Canary `maintenance.yml` Idempotency       | Mock `GET /v1beta/models` lệch preset khi đã có 1 Issue mở              | Không mở trùng Issue thứ 2 nếu đã có Canary Issue đang mở (`R-01`).                                                                                     | `SPEC-OPS-01`             |

### Nhóm G: Phase 4 Speaking Studio (`TC-51` → `TC-58`)

| Mã        | Tên Test Case                                             | Điều kiện & Bước thực hiện                                                                   | Kết quả mong đợi                                                                                                                                                         | Liên kết               |
| :-------- | :-------------------------------------------------------- | :------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| **TC-51** | Kho 2,400 tình huống & 14 Đề (`validate:packs`)           | Chạy `validate:packs` trên 4 catalog `A0..C1`, 14 đề thi, 60 bài StudyPath                   | Đúng `2,400` tình huống (`1..100` × 6 cấp × 4 ngôn ngữ, đủ 12 domain, `< 358,400 B`), `14` đề (`2`/loại), `60` bài lộ trình không trùng.                                 | `FR-20`, `SPEC-P4-M4`  |
| **TC-52** | Trang chủ Speaking-First, Catalog Browser & Streak        | Duyệt `A0..C1`, lọc 12 domain, bật Random Twist, bấm `Nói ngay` `0ms` & nói `>= 60s`         | Khởi chạy Live với đúng `situationId` + `twistApplied` (không rò rỉ twist cũ), tự đánh dấu hoàn thành khi `>= 30s` và tăng Streak khi `>= 60s/ngày`.                     | `FR-20`, `SPEC-P4-M4`  |
| **TC-53** | AI Forge (`+10` Tình huống, AI Đề & Warmup)               | Bấm `+10 tình huống AI`, `AI Sinh Đề Mới`, và mở `Warm-up` khi `429`/offline                 | Sinh `#101+` không trùng `titleVi` (lưu `customScenarios`), đề AI FIFO tối đa `8` (`LL-CNT-707` khi sai schema), `WarmupCard` fallback mượt & cache ngoài `AppSettings`. | `FR-20`, `LL-CNT-707`  |
| **TC-54** | BackupCrypto & D1 Sync Parity cho M4                      | Export/Import encrypted backup & kéo sync LWW 2 chiều `completedSituationIds`                | Giữ nguyên + deep-clone mọi trường M4; `completedSituationIds` union monotonic không ghi đè mất tiến độ; `CloudSyncAdapter` phân lô `<= 750 KB`.                         | `FR-19`, `FR-20`       |
| **TC-55** | Chế độ `Reflex` (Phản xạ nhanh `8s/12s/20s`)              | Chọn `reflex`, đổi ngưỡng `8s/12s/20s`, bật tiếng trước & sau khi hết giờ                    | Đếm ngược chạy khi AI dứt lời, đo `avgResponseLatencyMs`, ghi `onTimeTurns`, tắt Silence Nudge chung, đổi limit sau expiry khởi động lại bộ đếm.                         | `FR-21`, `SPEC-P4-M4`  |
| **TC-56** | Chế độ `Pronunciation` & `8`-Clip Eval                    | Bật `hands_free` hoặc `push_to_talk` vào `pronunciation`                                     | Tự động khóa mic theo lượt PTT `user_speak` (`activityStart`/`activityEnd`), cho nghe mẫu `0.85x`/`1.0x`, chấm tối đa `8` clip mới nhất không lỗi.                       | `FR-21`, `SPEC-API-01` |
| **TC-57** | Chế độ `Retell` 3 Pha & `user_retell` PTT                 | Vào `retell` dưới cả `hands_free` và `push_to_talk`, replay Pha 1 → Kể Pha 2 → Hỏi đáp Pha 3 | Giữ `disableAutoVad: true` không ngắt WS; nút/Spacebar Tạm dừng hoạt động ở Pha 2 kể cả khi đặt `push_to_talk`; Evaluator trả `retellKeyPointsCovered`.                  | `FR-21`, `SPEC-P4-M4`  |
| **TC-58** | `Retry Drill`, Partner Controls & `SpeakingProgressChart` | Bấm `Luyện nói lại câu này` từ Debrief/Ngân hàng lỗi; mở tab Tiến độ                         | Truyền `targetMistakeIds` bỏ qua giới hạn top-2 (`BR-19` tăng `resolvedCount`), kẹp band nếu chéo ngôn ngữ; vẽ đủ SVG 14 ngày & điểm đơn lẻ.                             | `FR-21`, `BR-19`       |

---

## 3. Checklist Kiểm thử Thiết bị Thật (Real-Device Audio Matrix)

- [ ] **Chrome / Edge Desktop + Tai nghe dây**: Echo = 0, `Space` PTT mượt, barge-in `< 50ms`.
- [ ] **Chrome Desktop + Loa ngoài**: Browser AEC hoạt động, AI không tự nghe giọng mình.
- [ ] **Safari iOS (iPhone, qua HTTPS Preview)**: `AudioContext` phát tiếng ngay sau click _Bắt đầu_, `TurnWavRecorder` ghi & phát lại WAV rõ, không lỗi CSP `AudioWorklet`.
- [ ] **Android Chrome + Tai nghe Bluetooth**: Thu mic & phát tiếng ổn định.
- [ ] **Capacitor Android APK & iOS App (M3)**: Bluetooth HFP mượt, sống sót qua cuộc gọi đến (`onAudioInterruption`), lưu key ở Keychain/Keystore.

---

## 4. Tiêu chí Nghiệm thu Cột mốc (Go / No-Go Release Gates)

- **Gate M0 (Foundational Core & Spike)**:
  - `Gate M0-Auto`: `typecheck + lint + vitest (>= 80% trên src/core/*)` + `vite build` giữ `dist/worklets/pcm-processor.js` tĩnh & `< 180KB`.
  - `Gate M0-Live`: Kết nối được Live model thực tế của user + nghe nói 2 chiều trên Desktop & iOS Safari + đo latency REST Evaluator.
- **Gate M1 (Phase 1A Web/PWA)**: Pass 100% Unit/E2E cho phạm vi M1 (**`TC-01..23, TC-26..28, TC-31, TC-33, TC-34, TC-36, TC-38, TC-40..42`**), Bundle `< 180KB gzipped`, pass Real-Device Audio Matrix trên Desktop + iOS Safari.
- **Gate M2 (Full 4-Lang & Exam)**: Pass toàn bộ **`TC-01..TC-42`** và validator `Zod` cho `ScenarioPack`/`ExamPack`/`LanguageProfile` (ảnh `.webp <= 50KB`, audio `.m4a <= 40KB`).
- **Gate M3 (Native Mobile & Advanced)**:
  - `Gate M3-Auto` (DONE): Unit/Contract (`>= 80%` `src/core/*`) + Mocked Capacitor/Tauri Adapter Parity (`TC-43..46`) + Chromium E2E (`m1-core-flows`, `m2-full-flows`, `m3-advanced-modes` cho `TC-47..49`) + `validate:packs` (`60` bài Study Path) + `canaryModels` (`TC-50`) + `syncVersion` + Tauri Origin CORS + Bundle `< 180 KiB` across `web`/`capacitor`/`tauri` (0 native bytes trong Web entry).
  - `Gate M3-CI` (PASS): `release-mobile.yml` (`#47744211273`: Android `arm64-v8a` APK `< 12MB` + `.aab`, iOS Simulator `.app`, Store Compliance), `release-desktop.yml` (`#47746609721`: Tauri v2 `cargo test` + bundle trên Ubuntu/macOS/Windows), và `test-native-emulators.yml` (`#47749894576`: Android Emulator API 30 & API 34 `:app:connectedDebugAndroidTest` + GSM interruption smoke, iOS Simulator `xcodebuild`/`swiftc` AVFoundation/`.m4a`/launch screenshot).
  - `Gate M3-Device` (`CHỜ THIẾT BỊ THẬT`): kiểm thử radio Bluetooth HFP pairing/SCO/BLE mic & âm thanh cuộc gọi mạng di động thật trên phần cứng Android/iOS cho `TC-43..TC-46`.
- **Gate M4 (Speaking Studio `M4-A` & `M4-B`)**:
  - `Gate M4-Auto` (`DONE`): Pass **`TC-51..TC-58`** (`validate:packs` 2,400 tình huống + 14 đề + 60 bài StudyPath, `59` file Vitest / `539` test PASS, Chromium E2E `20/20` PASS, Bundle `< 180 KiB` gzip-9 với `0 B` catalog JSON & `0` Zod trong entry JS: `web` `127,201 B`, `capacitor` `127,165 B`, `tauri` `127,115 B`).
  - `Gate M4-Cloud` (`PASS`): Cloud `CI` (`#47798037655`: Chromium `20/20` + WebKit `20/20` + Cloudflare Pages `https://lingo-live-ea1.pages.dev/` PWA smoke + Lighthouse `perf=0.92`/`a11y=1`) & `release-mobile.yml` (`#47791635374`: Android `arm64-v8a` APK `7,724,310 B < 12 MB`, iOS Simulator `.app`, Store Compliance PASS).
