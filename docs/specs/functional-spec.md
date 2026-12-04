# Đặc tả Chức năng Chi tiết (SRS / Functional Specification)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-FUNC-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](../00-glossary-and-conventions.md) · [01-product-prd.md](../01-product-prd.md) · [scoring-and-rubric-spec.md](scoring-and-rubric-spec.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

---

## 1. Danh mục Quy tắc Nghiệp vụ Bất biến (Business Rules Catalog)

Mọi triển khai ở UI, Core Logic và Prompt phải tuân thủ tuyệt đối 30 quy tắc sau:

| Mã | Quy tắc Nghiệp vụ | Lý do / Kiểm chứng |
| :--- | :--- | :--- |
| **BR-01** | Không được hardcode duy nhất một Live model ID. App phải lấy danh sách model qua `GET /v1beta/models` (lọc `bidiGenerateContent`) và luôn cho phép nhập tay `customModelId`. | Tương thích giữa `Gemini 4 Live` và `gemini-3.8-live`. |
| **BR-02** | Người dùng có thể lưu nhiều API key (`ApiKeyProfile`), nhưng tại một thời điểm chỉ có đúng 1 key mang cờ `isActive = true`. | Tránh gửi nhầm key giữa phiên Live và phiên Evaluator. |
| **BR-03** | API key chỉ được gửi trực tiếp tới domain `generativelanguage.googleapis.com`; cấm gửi tới bất kỳ endpoint thứ ba nào hoặc log ra `console`. | Bảo mật BYOK. |
| **BR-04** | Mọi phiên Live WebSocket bắt buộc bật `contextWindowCompression: { slidingWindow: {} }` và `sessionResumption` ngay trong gói `setup`. | Tránh chạm trần `65K TPM` và ngắt kết nối ở phút 10/15. |
| **BR-05** | Ở chế độ `Exam Sim`, `automaticActivityDetection.disabled` **bắt buộc bằng `true`**; client tự gửi `activityStart` / `activityEnd` theo đồng hồ đếm ngược. | Không bao giờ ngắt lời thí sinh khi dừng suy nghĩ 2–3s. |
| **BR-06** | Khi nhận `serverContent.interrupted === true`, client phải xóa toàn bộ hàng đợi phát 24kHz trong `< 100ms`. | Đảm bảo barge-in tự nhiên không chồng tiếng. |
| **BR-07** | Không sử dụng `MediaRecorder` song song với `AudioWorklet`. Audio Self-Playback phải đóng gói WAV 16kHz theo từng lượt (`turnId`) khi `micGate === true && !isPlaying()`. | Loại bỏ echo AI, im lặng thừa và lỗi Safari iOS. |
| **BR-08** | Ở Track `Beginner A0`, phần giải thích/hướng dẫn tiếng Việt chỉ hiển thị trên UI Text; luồng Audio AI chỉ đọc thuần ngôn ngữ đích (trừ khi user yêu cầu dịch ngắn khi bí). | Ngăn chặn hiện tượng *Accent Bleed* lơ lớ. |
| **BR-09** | Các thẻ `WarmupPhrase` và `GuidedTemplate` trong buổi học phải đọc từ dữ liệu JSON tĩnh của kịch bản (0ms độ trễ), không chặn phiên chờ REST call đầu buổi. | Đạt Time-to-First-Speak `< 5s` và tiết kiệm quota REST. |
| **BR-10** | Thư viện `pinyin-pro` chỉ được lazy-load khi `language === 'zh'`. Tiếng Nhật không được nhúng từ điển tách từ > 500KB vào bundle mặc định. | Giữ Web JS khởi đầu `< 180KB gzipped`. |
| **BR-11** | Transcript trực tiếp của tiếng Nhật giữ nguyên văn Nhật; Furigana `{kanji|kana}` hiển thị ở Warm-up, Guided Templates, Hint/Tra từ và Debrief. | Không gọi REST phân tích từng dòng realtime gây trễ/đốt RPM. |
| **BR-12** | `Active Speaking Minutes` chỉ cộng tổng thời gian các đoạn PCM vượt ngưỡng RMS khi user nói (không cộng thời gian AI nói hay khoảng lặng). | Chỉ số thực chất, không làm đẹp số ảo. |
| **BR-13** | Thanh `TPM Guard` phải cảnh báo màu vàng khi vượt `75%` ngưỡng trần (`48,750 / 65,000` cho Live; `15,000 / 20,000` cho Translate). | Chủ động nén hoặc reset phiên sạch. |
| **BR-14** | Nếu user kết thúc lượt nói mà sau `4.5 giây` vẫn chưa nhận audio phản hồi từ Live API (do `proactive_audio`), UI phải hiện nút **[Nhắc AI trả lời]** một chạm. | Tránh cảm giác app bị treo mạng. |
| **BR-15** | Khi kết thúc phiên có ít nhất 1 lượt user nói hợp lệ, app ưu tiên chạy Multimodal Evaluator (`generateContent` JSON); nếu phiên không có audio user hợp lệ thì bỏ qua bước chấm hoặc báo chưa đủ dữ liệu. | Không tốn quota chấm một phiên trống. |
| **BR-16** | Payload gửi cho Multimodal Evaluator chỉ được kèm **tối đa 3–5 clip WAV tiêu biểu nhất** (tổng dung lượng Base64 an toàn `<= 6MB`), ưu tiên các lượt có thời lượng dài nhất. | Ngăn lỗi `429` và quá tải token REST (`~32 tok/s`). |
| **BR-17** | Nếu Multimodal Evaluator gặp lỗi `429`, `503` hoặc mất mạng, hệ thống **bắt buộc** fallback sang Text-only Debrief từ transcript và giữ nguyên clip WAV để user bấm **[Chấm lại bằng Audio]** sau. | Không bao giờ làm mất kết quả buổi tập vừa nói. |
| **BR-18** | Mỗi lần khởi tạo `systemInstruction` buổi mới cùng ngôn ngữ, hệ thống chỉ tự động nhúng tối đa **2 lỗi đang `open`** (ưu tiên `occurrences` cao nhất) từ `Mistake Bank`. | Tránh làm AI bị loãng mục tiêu sửa lỗi. |
| **BR-19** | Một mục trong `Mistake Bank` chỉ tự động chuyển `status` từ `'open'` sang `'resolved'` khi được Evaluator xác nhận không tái phạm trong **3 lần** (`resolvedCount >= 3`). | Đảm bảo sửa lỗi thực sự bền vững. |
| **BR-20** | Ảnh đề thi (`TOEIC Q3–Q4`, `HSKK`) phải gửi 1 lần qua `clientContent` (`inlineData`), **cấm** mở luồng `realtimeInput.video`. | Tránh giới hạn phiên Audio+Video 2 phút. |
| **BR-21** | Mọi phần thi có thời gian chuẩn bị `>= 30 giây` (TOEIC Q1–2, Q3–4, Q8–10, Q11; IELTS Part 2) bắt buộc hiển thị đồng hồ prep riêng và `Scratchpad` (với TOEIC Q11 & IELTS Part 2). | Mô phỏng sát điều kiện phòng thi thật. |
| **BR-22** | Tập tin `BackupExportPayload` JSON mặc định đặt `includeApiKeys: false` và **xóa trắng** `apiKey` trước khi tải xuống; chỉ xuất kèm key nếu user tick chọn và xác nhận cảnh báo. | Ngăn lộ key khi gửi file sao lưu qua chat/cloud. |
| **BR-23** | File JSON Backup không nhúng nhị phân `audioBlobs` để giữ kích thước nhẹ (`< 2MB`), chỉ xuất metadata + transcript + điểm số + `mistakes` + `phrasebook` + `customScenarios`. | Đồng bộ cực nhanh giữa PC và Mobile. |
| **BR-24** | Trên trình duyệt không phải `localhost`, nếu `window.isSecureContext === false` (HTTP thường), app phải chặn khởi tạo mic sớm và hiện hướng dẫn mở qua HTTPS. | Tuân thủ ràng buộc `getUserMedia` / `AudioWorklet`. |
| **BR-25** | Chính sách dọn dẹp FIFO (khi `audioBlobs` vượt `50MB` hoặc `15 phiên`) **chỉ xóa dữ liệu Blob WAV cũ nhất**, tuyệt đối không xóa `SessionRecord`, `EvaluationResult`, `MistakeEntry` hay `PhrasebookEntry`. | Lưu giữ lịch sử học tập vĩnh viễn. |
| **BR-26** | Nút **Hint / Cứu nguy** ưu tiên trả ngay gợi ý tĩnh từ `ScenarioPack.staticHints[]` / `templates[]` trong `< 50ms`; chỉ gọi REST Helper nếu user bấm nút *"Gợi ý sát câu AI vừa hỏi"*. | Giữ mạch phản xạ không bị gián đoạn. |
| **BR-27** | Nội dung **BYO Content** do người dùng dán vào tối đa `4,000 ký tự` cho một phiên để không làm phình `systemInstruction` và TPM đầu vào. | Bảo vệ ngân sách TPM của phiên. |
| **BR-28** | Chế độ `Shadowing` phải tách rạch ròi pha `Phát câu mẫu` và pha `User nhại lại` bằng điều khiển `activityStart`/`activityEnd` (không mở auto-VAD liên tục). | Ngăn model hội thoại hiểu nhầm lời nhại là câu chat mới. |
| **BR-29** | Ở `4-3-2 Fluency Drill`, đồng hồ bắt buộc rút ngắn qua 3 vòng `180s → 120s → 90s` trên cùng 1 chủ đề duy nhất và chỉ hiển thị tối đa 2 gạch đầu dòng chỉnh sửa giữa các vòng. | Tuân thủ đúng phương pháp Nation's 4-3-2 technique. |
| **BR-30** | Chế độ `Live Interpret` (M3) sử dụng `translateModelId` với `translationConfig` và theo dõi riêng ngưỡng trần `20K TPM` (cảnh báo vàng ở `15K TPM`). | Khớp giới hạn `Gemini 4 Live Translate` trên AI Studio. |
| **BR-31** | Service Worker PWA không bao giờ được ép reload trang khi `SessionState !== 'Idle'`; chỉ hiển thị banner cập nhật nhẹ ở `Idle` hoặc `Debrief` (chi tiết tại [sdlc-and-cicd-spec.md](sdlc-and-cicd-spec.md)). | Tránh mất dở buổi nói hoặc bài thi vì PWA tự làm mới. |

---

## 2. Đặc tả Ca sử dụng Chi tiết (Use Cases `UC-01` → `UC-08`)

### `UC-01`: Onboarding, Quản lý Multi-Key & Khám phá Model
- **Tác nhân**: Người dùng (Tất cả Persona).
- **Tiền điều kiện**: Thiết bị có kết nối Internet và người dùng đã có ít nhất 1 Gemini API key.
- **Kích hoạt**: Mở app lần đầu chưa có key, hoặc vào `Library & Settings → Key Vault`.
- **Luồng chính**:
  1. Người dùng nhập `label` (vd: *"Personal 1"*) và dán `apiKey`.
  2. App gọi `GET https://generativelanguage.googleapis.com/v1beta/models?key={apiKey}`.
  3. Hệ thống lọc các model hỗ trợ `bidiGenerateContent` đưa vào danh sách `Live Model`, và lọc `generateContent` đưa vào danh sách `Evaluator/Helper Model`.
  4. Hệ thống tự chọn model mặc định tối ưu nhất trong danh sách (ưu tiên model Live mới nhất & Flash audio-capable), đồng thời hiển thị ô cho phép người dùng nhập tay `customModelId`.
  5. Lưu `ApiKeyProfile` vào `IndexedDB` (hoặc Keychain/Keystore trên Native Mobile) và đặt `isActive = true`.
- **Luồng thay thế**:
  - `A1 (Nhiều key)`: Người dùng thêm key dự phòng thứ 2; khi đang ở màn hình Home hoặc gặp lỗi `429`, bấm 1 chạm để chuyển `isActive` sang key khác.
  - `A2 (Gõ tay model)`: Model mới vừa phát hành chưa có trong preset hoặc bị lọc thiếu → người dùng gõ trực tiếp `models/...` vào ô Override.
- **Luồng ngoại lệ**:
  - `E1 (Key sai / 401 / 403)`: Báo rõ *"API key không hợp lệ hoặc chưa bật Gemini Developer API"* và giữ nguyên form để sửa.
- **Hậu điều kiện**: App sẵn sàng mở phiên Live Speaking hoặc gọi Evaluator.
- **Quy tắc liên kết**: `BR-01`, `BR-02`, `BR-03`.

---

### `UC-02`: Kiểm tra Trình độ Nhanh 3 Phút (`Quick Placement`)
- **Tác nhân**: Người mới bắt đầu hoặc khi chuyển sang học ngôn ngữ mới.
- **Tiền điều kiện**: Có active key và microphone được cấp quyền.
- **Luồng chính**:
  1. Người dùng chọn ngôn ngữ muốn kiểm tra và bấm **Kiểm tra trình độ (3 phút)**.
  2. Hệ thống chạy 4 câu hỏi tăng dần độ khó (Rung 1: Chào hỏi/tự giới thiệu → Rung 2: Thói quen hàng ngày → Rung 3: Kể lại một sự việc quá khứ → Rung 4: Nêu ý kiến ngắn).
  3. Sau 4 lượt nói (~4 clip WAV), Evaluator chấm ước lượng quy đổi sang **CEFR (`A0`, `A1`, `A2`, `B1+`)** và cấp độ tương ứng (vd TOEIC ~80, HSK 2, N4).
  4. Hệ thống đề xuất Track & Band khởi đầu phù hợp và lưu vào `AppSettings`.
- **Luồng thay thế**: Nếu người học im lặng/bỏ qua từ Rung 1–2, đánh dấu ngay `A0 (Mất gốc)` và mở khóa Track `Beginner A0`.
- **Quy tắc liên kết**: `BR-08`, `BR-16`.

---

### `UC-03`: Thiết lập Nhanh, Khởi động Warm-up & Tạo Kịch bản BYO
- **Tác nhân**: Người dùng.
- **Luồng chính**:
  1. Tại màn hình `Quick Setup`, người dùng chọn 4 trục: `Ngôn ngữ` × `Track` × `Band mục tiêu` × `Chế độ` (hoặc giữ nguyên lựa chọn gần nhất).
  2. Nếu muốn khởi động, bấm **Warm-up (30s)** → đọc từ `ScenarioPack` tĩnh để hiển thị 5–8 từ/cụm kèm phiên âm (Pinyin/Furigana/Romanization/IPA) và nghĩa Việt.
  3. Bấm **Bắt đầu nói** → chuyển sang `UC-04` hoặc `UC-05`.
- **Luồng thay thế (`BYO Content` / Kịch bản 1 dòng)**:
  - Người dùng nhập 1 câu mô tả tình huống hoặc dán đoạn JD/email (`<= 4,000 ký tự`) + chọn thái độ AI (`Thân thiện` / `Trung lập` / `Khó tính`).
  - App gọi REST Helper `generateContent` tạo nhanh `ScenarioPack` (gồm `aiPersona`, `openingPrompt`, `warmupPhrases[]`, `templates[]`) và lưu vào `customScenarios`.
- **Luồng ngoại lệ**: Nếu REST Helper gặp `429` khi tạo BYO, app cho phép chạy thẳng vào Live Session bằng `systemInstruction` dựng trực tiếp từ đoạn văn gốc của người dùng (không qua bước sinh Warm-up).
- **Quy tắc liên kết**: `BR-09`, `BR-27`.

---

### `UC-04`: Phiên Luyện Speaking Trực tiếp (`Roleplay` / `Coach` / `Shadowing`)
- **Tác nhân**: Người dùng.
- **Tiền điều kiện**: `window.isSecureContext === true` (hoặc Native app).
- **Luồng chính**:
  1. Trong `onClick` nút **Bắt đầu nói**, client gọi đồng bộ `audioEngine.initOnUserGesture()` (`AudioContext.resume()`), sau đó mở WebSocket `BidiGenerateContent` và gửi gói `setup` (đã nhúng tối đa 2 lỗi mở từ `Mistake Bank`).
  2. Nếu ở Track `A0`, các khung câu `templates[]` và mẹo tiếng Việt hiển thị ngay dưới sóng âm; giọng AI đọc thuần ngôn ngữ đích câu mở màn.
  3. Người dùng nói theo chế độ mic đã chọn (`Hands-Free` hoặc `Push-to-Talk`). Khi người dùng bắt đầu nói, `audioEngine` mở buffer WAV theo lượt (`beginTurnRecording`) và tăng đồng hồ `Active Speaking Time` theo frame vượt ngưỡng RMS.
  4. Nếu user nói chêm vào lúc AI đang phát (`barge-in`), server gửi `interrupted: true` → client gọi ngay `flushPlayback()`.
  5. Khi AI trả lời, `outputAudioTranscription` hiển thị theo 1 trong 4 mức transcript đang chọn (có thể bấm vào từ để tra nghĩa và ghim vào `Phrasebook`).
  6. Khi user bấm **Kết thúc (`Esc`)**, client đóng WebSocket sạch sẽ và chuyển sang `UC-06`.
- **Luồng thay thế**:
  - `A1 (Cứu nguy Hint)`: Bấm `H` → hiện tức thì `staticHints[]` / `templates[]` (`< 50ms`), có nút phụ gọi REST gợi ý sát câu vừa nghe.
  - `A2 (Nói chậm lại)`: Bấm `R` → gửi `clientContent` yêu cầu AI lặp lại chậm hơn và đơn giản hơn.
  - `A3 (Shadowing)`: Client tắt auto-VAD, chạy từng cặp lượt: AI đọc 1 câu mẫu → chờ user bấm giữ/nói nhại lại → đóng gói WAV lượt đó để đối chiếu.
- **Luồng ngoại lệ**:
  - `E1 (Im lặng > 4.5s do proactive_audio)`: Hiện nút **[Nhắc AI trả lời]** gửi `clientContent`.
  - `E2 (Nhận goAway hoặc đứt mạng)`: Hiện badge *"Đang nối lại..."* và tự reconnect bằng `sessionResumption.handle`.
- **Quy tắc liên kết**: `BR-04`, `BR-06`, `BR-07`, `BR-08`, `BR-10`, `BR-11`, `BR-12`, `BR-13`, `BR-14`, `BR-18`, `BR-24`, `BR-26`, `BR-28`.

---

### `UC-05`: Thi thử Mô phỏng Kỳ thi (`Exam Sim`)
- **Tác nhân**: Thí sinh ôn thi TOEIC Speaking / IELTS / HSKK / TOPIK / JLPT.
- **Luồng chính**:
  1. Người dùng chọn kỳ thi (vd TOEIC Speaking) và chọn **Thi nguyên đề** hoặc **Chọn từng Part** (vd chỉ Q3–Q4 hoặc Q8–Q10).
  2. Client mở WebSocket với cấu hình khóa cứng `automaticActivityDetection.disabled = true`.
  3. Với mỗi câu/phần thi:
     - Hiển thị đề (Text / Ảnh WebP gửi 1 lần qua `sendClientContent` / Thẻ lịch trình HTML từ JSON).
     - Chạy đồng hồ **Chuẩn bị (Prep Timer)** (có ô **Scratchpad** cho TOEIC Q11 & IELTS Part 2). Mic khóa hoàn toàn trong thời gian Prep.
     - Hết Prep → phát tiếng bíp nhẹ → gửi `activityStart`, mở ghi âm WAV lượt thi và chạy **Speak Timer**.
     - Hết Speak Timer (hoặc user bấm *Nộp sớm*) → gửi `activityEnd`, đóng gói clip WAV câu đó và tự chuyển câu tiếp theo.
  4. Hoàn thành tất cả câu đã chọn → chuyển sang `UC-06` với Rubric chấm chuẩn của kỳ thi đó.
- **Quy tắc liên kết**: `BR-05`, `BR-20`, `BR-21`.

---

### `UC-06`: Chấm điểm Đa phương thức, Self-Playback & Debrief
- **Tác nhân**: Người dùng.
- **Tiền điều kiện**: Phiên vừa kết thúc có tối thiểu 1 lượt user nói (`AudioClip` hoặc `Transcript`).
- **Luồng chính**:
  1. Hệ thống tính ngay các chỉ số local: `Active Speaking Minutes`, `WPM` (hoặc `SPM` cho CJK), `fillerCount`.
  2. Chọn lọc tối đa `3–5` clip WAV dài nhất/nhiều thông tin nhất của user trong phiên (`<= 6MB` Base64).
  3. Gửi các clip WAV + Full Transcript + Rubric + danh sách lỗi đang gài (`injectedMistakeIds`) tới `evaluatorModelId` qua `generateContent` với `responseMimeType: "application/json"`.
  4. Render màn hình `Debrief Card`: Band tổng + 4 điểm thành phần, nhận xét phát âm từ audio thật, trình phát `Self-Playback` từng lượt nói, **Band Upgrade Ladder**, và danh sách lỗi vừa lưu vào `Mistake Bank`.
- **Luồng ngoại lệ**:
  - `E1 (REST trả về 429 / Timeout / Offline)`: Tự động chuyển sang **Text-only Fallback Debrief** (chấm từ transcript, gắn cờ `evaluationMode = 'text_fallback'`), vẫn lưu toàn bộ WAV clips vào `IndexedDB` và hiện nút **[Đổi Key / Chấm lại bằng Audio]**.
- **Quy tắc liên kết**: `BR-12`, `BR-15`, `BR-16`, `BR-17`, `BR-25`.

---

### `UC-07`: Vòng lặp Sổ Lỗi Sai (`Mistake Bank`) & Sổ Tay Cụm Câu (`Phrasebook`)
- **Tác nhân**: Người dùng.
- **Luồng chính**:
  1. Các lỗi trong `extractedMistakes` sau `UC-06` được hợp nhất vào store `mistakes` (nếu trùng `category` + `patternSummary` thì tăng `occurrences`).
  2. Ở lần vào buổi học tiếp theo cùng ngôn ngữ (`UC-04`), tối đa 2 lỗi `status = 'open'` có `occurrences` cao nhất được đưa vào `systemInstruction`.
  3. Cuối buổi đó, nếu `resolvedMistakeIds` từ Evaluator chứa ID của lỗi đã gài, tăng `resolvedCount += 1`; khi `resolvedCount >= 3`, chuyển `status = 'resolved'`.
  4. Người dùng có thể mở `Library` để xem lại cụm hay đã ghim trong `Phrasebook`, nghe lại câu mẫu hoặc xóa thủ công.
- **Quy tắc liên kết**: `BR-18`, `BR-19`.

---

### `UC-08`: Quản lý Dữ liệu Cục bộ, Dọn FIFO & Sao lưu JSON
- **Tác nhân**: Người dùng.
- **Luồng chính**:
  1. Mỗi lần lưu phiên mới vào `audioBlobs`, hệ thống kiểm tra tổng dung lượng bảng `audioBlobs` và số phiên có audio. Nếu `totalSize > 50MB` hoặc `sessionWithAudioCount > 15`, xóa `audioBlobs` của phiên cũ nhất theo FIFO cho đến khi đạt chuẩn (giữ nguyên `sessions`, `mistakes`, `phrasebook`).
  2. Khi bấm **Export Backup JSON**, hệ thống tạo `BackupExportPayload` với `includeApiKeys: false` (xóa trắng mọi `apiKey`) và tải xuống tệp `lingo-live-backup-YYYY-MM-DD.json`.
  3. Trên thiết bị mới, bấm **Import JSON** → kiểm tra schema bằng `zod` → hợp nhất (merge theo `id` / ghi đè có xác nhận) dữ liệu học tập.
- **Luồng thay thế**: Người dùng có thể tick tùy chọn *"Bao gồm API Keys"* sau khi xác nhận hộp thoại cảnh báo bảo mật, hoặc xuất `Phrasebook` / `Mistake Bank` sang CSV chuẩn Anki (Phase 2).
- **Quy tắc liên kết**: `BR-22`, `BR-23`, `BR-25`.
