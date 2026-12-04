# Đặc tả Kiểm thử & Tiêu chuẩn Nghiệm thu (QA & Test Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-QA-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](../00-glossary-and-conventions.md) · [functional-spec.md](functional-spec.md) · [interface-and-protocol-spec.md](interface-and-protocol-spec.md) |

---

## 1. Chiến lược & Tháp Kiểm thử (Testing Pyramid)

1. **Tầng 1 — Unit & Contract Tests (`Vitest` + `Zod`)**: Kiểm thử toàn bộ thuật toán xử lý PCM/WAV, Hangul Romanization, parser `{kanji|kana}`, bộ đếm `TPM Guard`, công thức chấm điểm (`IELTS`, `TOEIC`, `WPM/SPM`), logic FIFO `IndexedDB` và schema validation JSON.
2. **Tầng 2 — Integration & Protocol E2E (`Playwright` + Mock WebSocket/REST Server)**: Chạy toàn bộ luồng người dùng trên Chromium & WebKit với WebSocket giả lập `BidiGenerateContent` (kiểm tra barge-in, `goAway` reconnect, Exam Sim timers, `429` fallback).
3. **Tầng 3 — Real-Device Audio Matrix**: Kiểm thử thủ công theo checklist trên thiết bị thật (vì `AudioWorklet` + echo loa ngoài + tai nghe Bluetooth không thể giả lập hoàn toàn bằng headless browser).
4. **Tầng 4 — Automated Performance & Bundle Gate**: Cấm merge nếu initial Web JS bundle `> 180KB gzipped`.

---

## 2. Ma trận Ca Kiểm thử Chính thức (`TC-01` → `TC-35`)

### Nhóm A: Key Vault, Model Discovery & Bảo mật (`FR-01`, `FR-14`)
| Mã | Tên Test Case | Điều kiện & Bước thực hiện | Kết quả mong đợi | Liên kết |
| :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Thêm key hợp lệ & lọc model | Nhập key hợp lệ, bấm Kiểm tra | Gọi `GET /v1beta/models`, lọc đúng danh sách `bidiGenerateContent` & `generateContent`. | `FR-01` / `UC-01` |
| **TC-02** | Báo lỗi key không hợp lệ | Nhập key sai → nhận `401/403` | Hiện thông báo lỗi rõ ràng, không lưu làm active key. | `UC-01` |
| **TC-03** | Override tên model thủ công | Gõ tay `gemini-4-live` vào ô custom | Gói `setup` gửi đi chứa đúng `models/gemini-4-live`. | `BR-01` |
| **TC-04** | Đổi key nhanh 1 chạm | Lưu 2 key, bấm chuyển active sang key #2 | Mọi request Live & REST kế tiếp dùng key #2; không log key ra console. | `BR-02`, `BR-03` |

### Nhóm B: Live WebSocket, Audio Engine & Session Resumption (`FR-02`, `FR-03`, `FR-04`)
| Mã | Tên Test Case | Điều kiện & Bước thực hiện | Kết quả mong đợi | Liên kết |
| :--- | :--- | :--- | :--- | :--- |
| **TC-05** | Nén ngữ cảnh & Resumption setup | Mở phiên Live bất kỳ | Gói `setup` có `contextWindowCompression.slidingWindow` và `sessionResumption`. | `BR-04` |
| **TC-06** | Bộ đếm `TPM Guard` & cảnh báo 75% | Giả lập luồng audio + text đạt `49,000` tokens | Thanh TPM chuyển màu vàng cảnh báo trước khi chạm `65,000`. | `BR-13` |
| **TC-07** | Xử lý `goAway` reconnect mượt | Server giả lập gửi `sessionResumptionUpdate` rồi gửi `goAway` | Client tự mở WS mới kèm `handle`, giữ nguyên transcript trên UI. | `FR-02` |
| **TC-08** | Nút nhắc khi `proactive_audio` im lặng | Kết thúc lượt user nói, server không gửi audio trong `4.6s` | UI hiện banner kèm nút **[Nhắc AI trả lời]**; bấm vào gửi `clientContent`. | `BR-14` |
| **TC-09** | Push-to-Talk (`Space`/chạm giữ) | Chọn PTT → nhấn giữ `Space` 2s → thả ra | Setup có `disabled: true`; nhấn gửi `activityStart`, thả gửi `activityEnd` trong `< 50ms`. | `FR-03` |
| **TC-10** | Hands-Free Hybrid `audioStreamEnd` | Chọn Hands-Free → bấm Tạm dừng mic | Gửi `{ realtimeInput: { audioStreamEnd: true } }` không đóng WS. | `FR-03` |
| **TC-11** | Barge-in ngắt loa AI tức thì | AI đang phát 24kHz queue → server gửi `interrupted: true` | `flushPlayback()` xóa toàn bộ audio node trong `< 100ms`, không chồng tiếng. | `BR-06` |
| **TC-12** | Cảnh báo môi trường HTTP không an toàn | Mở trang qua `http://192.168.1.10` | `isSecureContext === false` → chặn mic sớm và hiện hướng dẫn mở HTTPS. | `BR-24` |
| **TC-13** | Resample PCM 48kHz → 16kHz + WAV header | Đưa chuỗi Float32 48kHz qua worklet/resampler | Xuất Blob `audio/wav` hợp lệ (RIFF header 44 bytes, sampleRate 16000, mono 16-bit). | `BR-07` |
| **TC-14** | Turn WAV sạch không dính giọng AI | Phát audio AI (`isPlaying() === true`) đồng thời có input mic | Ring buffer không ghi khung âm thanh lúc AI đang nói; `Active Speaking` không tăng. | `BR-07`, `BR-12` |

### Nhóm C: Sư phạm, CJK, Roleplay/Coach & Exam Sim (`FR-05`, `FR-08` → `FR-15`)
| Mã | Tên Test Case | Điều kiện & Bước thực hiện | Kết quả mong đợi | Liên kết |
| :--- | :--- | :--- | :--- | :--- |
| **TC-15** | Roleplay & Hint tức thì (`< 50ms`) | Trong phiên Roleplay bấm phím `H` | Hiện ngay `staticHints[]` / `templates[]` từ JSON không cần chờ REST. | `BR-26` |
| **TC-16** | Lệnh Nói chậm lại (`R`) | Trong phiên bấm phím `R` | Gửi `clientContent` yêu cầu nói chậm và dùng từ đơn giản hơn. | `UC-04` |
| **TC-23** | Lazy-load `pinyin-pro` chỉ khi chọn ZH | Load trang ở ngôn ngữ `EN`, kiểm tra network chunks | Chunk `pinyin-pro` **không tải** ở màn hình EN; chỉ tải khi chuyển sang `ZH` và render đúng thanh điệu. | `BR-10` |
| **TC-24** | Render Furigana `{kanji\|kana}` không lỗi | Đưa chuỗi `{会議\|かいぎ}を始めます` qua `<RubyText />` | Render `<ruby>会議<rt>かいぎ</rt></ruby>を始めます`; không nhúng từ điển 17MB. | `BR-10`, `BR-11` |
| **TC-25** | Thuật toán Hangul Romanization | Kiểm tra 20 câu mẫu có batchim & nối âm (`한국어`, `감사합니다`) | Trả về chuỗi Romanization chuẩn Revised Romanization bằng JS thuần (`<= 2KB`). | `FR-08` |
| **TC-26** | Exam Sim khóa cứng Auto-VAD | Vào TOEIC Q11 hoặc IELTS Part 2 | Gói `setup` bắt buộc có `automaticActivityDetection.disabled = true`. | `BR-05` |
| **TC-27** | Exam Sim Prep Timer + Scratchpad | Chạy TOEIC Q11 (45s Prep) hoặc IELTS Part 2 (60s Prep) | Trong pha Prep mic bị khóa, Scratchpad cho gõ nháp; hết giờ tự phát `activityStart` và chuyển Scratchpad sang `readOnly`. | `BR-21` |
| **TC-28** | TOEIC Q3–Q4 ảnh tĩnh + Q8–Q10 HTML | Chạy Q3 và Q8 | Ảnh Q3 gửi 1 lần qua `clientContent` (không dùng `video` stream); Q8 hiện đúng bảng HTML từ JSON. | `BR-20` |
| **TC-29** | HSKK / TOPIK / JLPT Exam Runners | Chạy đủ bộ timer từng kỳ thi | Đồng hồ và prompt đúng cấu trúc; rubric chấm đúng trọng số thanh điệu/kính ngữ. | `FR-10` |
| **TC-30** | Beginner A0 Anti-Accent-Bleed | Chọn `Track: beginner`, `Band: A0` | `systemInstruction` khóa AI nói thuần ngôn ngữ đích câu ngắn; giải thích Việt nằm trên thẻ UI; hiện `templates[]`. | `BR-08`, `BR-09` |
| **TC-31** | Transcript 4 mức & Instant Phrasebook | Xoay vòng phím `T`, chạm từ → bấm Ghim | Ẩn hoàn toàn → Gốc → Phiên âm → Chi tiết; từ đã ghim lưu vào `phrasebook` IndexedDB. | `FR-12` |
| **TC-32** | BYO Content vượt 4,000 ký tự | Dán đoạn văn 5,000 ký tự vào ô BYO | UI giới hạn/cảnh báo trần `4,000` ký tự trước khi sinh kịch bản. | `BR-27` |
| **TC-35** | Shadowing tách pha mẫu và pha nhại | Chọn mode `Shadowing` | Tắt auto-VAD, chạy lần lượt pha nghe mẫu → pha giữ/nhại thu WAV riêng từng câu. | `BR-28` |

### Nhóm D: Multimodal Debrief, Mistake Bank & Lưu trữ (`FR-06`, `FR-07`, `FR-14`)
| Mã | Tên Test Case | Điều kiện & Bước thực hiện | Kết quả mong đợi | Liên kết |
| :--- | :--- | :--- | :--- | :--- |
| **TC-17** | Giới hạn 3–5 clip WAV gửi Evaluator | Kết thúc phiên có 12 lượt nói của user | Request `generateContent` chỉ đính kèm tối đa 5 clip WAV dài nhất (`<= 6MB`). | `BR-16` |
| **TC-18** | Công thức làm tròn IELTS & TOEIC 0–200 | Test điểm `[6.5, 6.5, 6.0, 6.0]` và raw `28/35` | IELTS ra `6.5` (mean `6.25` làm tròn lên `.5`); TOEIC `28/35 → 160` (Lv 7). | `SPEC-SCORE-01` |
| **TC-19** | Fallback `429` giữ WAV & chấm lại | Giả lập Evaluator trả HTTP `429` | Hiển thị Debrief từ transcript (`text_fallback`), giữ WAV clips, hiện nút **[Chấm lại Audio]**. | `BR-17` |
| **TC-20** | Phiên trống không gọi Evaluator | Mở phiên rồi bấm Kết thúc ngay khi chưa nói gì | Không gọi `generateContent` Evaluator; báo *"Chưa ghi nhận lượt nói nào"*. | `BR-15` |
| **TC-21** | Auto-injection tối đa 2 lỗi mở | Tạo 4 lỗi `open` trong `Mistake Bank`, bắt đầu buổi mới | `systemInstruction` chỉ nhúng đúng 2 lỗi có `occurrences` cao nhất. | `BR-18` |
| **TC-22** | Vòng đời lỗi `resolved` sau 3 lần | Evaluator trả `resolvedMistakeIds` chứa lỗi A 3 lần liên tiếp | `resolvedCount` tăng `1 → 2 → 3` và tự chuyển `status = 'resolved'`. | `BR-19` |
| **TC-33** | Dọn `audioBlobs` FIFO bảo toàn lịch sử | Lưu 16 phiên (hoặc > 50MB) WAV vào IndexedDB | Blob phiên #1 bị xóa, tổng dung lượng `<= 50MB`; nhưng `sessions #1` và `mistakes` vẫn còn nguyên. | `BR-25` |
| **TC-34** | Export/Import Backup an toàn Key | Bấm Export mặc định rồi kiểm tra file JSON tải xuống | `includeApiKeys === false`, toàn bộ `apiKey` đã bị xóa trắng; Import khôi phục đủ dữ liệu trên máy mới. | `BR-22`, `BR-23` |

---

## 3. Checklist Kiểm thử Thiết bị Thật (Real-Device Audio Matrix)

Bắt buộc chạy pass 100% trước khi đánh dấu phát hành `M1` và `M3`:
- [ ] **Chrome / Edge Desktop + Tai nghe có dây**: Echo bằng 0, `Space` Push-to-Talk mượt, barge-in ngắt tức thì.
- [ ] **Chrome Desktop + Loa ngoài**: Hardware/Browser AEC hoạt động, AI không tự nghe giọng chính mình thành câu hỏi mới.
- [ ] **Safari iOS (iPhone, qua HTTPS Cloudflare Pages)**: `AudioContext` phát tiếng ngay sau khi bấm *Bắt đầu nói* (không bị Autoplay block); ghi & phát lại WAV `Self-Playback` nghe rõ.
- [ ] **Android Chrome + Tai nghe Bluetooth**: Thu mic & phát tiếng ổn định.
- [ ] **Capacitor Android APK & iOS App (M3)**: Chuyển đổi loa ngoài ↔ Bluetooth HFP mượt, app sống sót khi có cuộc gọi đến (`onAudioInterruption`).

---

## 4. Tiêu chí Nghiệm thu Cột mốc (Go / No-Go Release Gates)

- **Gate M0 (Spike)**: Kết nối được Live model thực tế của user + nghe nói 2 chiều ổn định trên iOS Safari & Desktop + đo được latency REST Evaluator.
- **Gate M1 (Phase 1A Web/PWA)**: Pass 100% Unit Tests (`Vitest`), E2E Mock Tests (`Playwright`) cho `TC-01..TC-28` thuộc phạm vi M1, Bundle Gate `< 180KB gzipped`, và pass Real-Device Audio Matrix trên Chrome Desktop + iOS Safari.
- **Gate M2 (Full 4-Lang & Exam)**: Pass toàn bộ `TC-01..TC-35` và kiểm định JSON chuẩn cho toàn bộ `ScenarioPack` / `ExamPack`.
- **Gate M3 (Native Mobile & Advanced)**: APK `< 12MB`, pass kiểm thử Bluetooth HFP & Keychain/Keystore trên thiết bị thật Android/iOS.
