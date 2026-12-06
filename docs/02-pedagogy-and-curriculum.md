# 02 — Sư phạm Ngôn ngữ (SLA), Chương trình học & Chuẩn Kỳ thi

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-02` |
| **Phiên bản** | `v1.2` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [scoring-and-rubric-spec.md](specs/scoring-and-rubric-spec.md) · [ADR-003](adr/ADR-003-hybrid-multimodal-evaluation.md) · [ADR-004](adr/ADR-004-lightweight-cjk-phonetics.md) |

Tài liệu này quy định cách **LingoLive** biến công nghệ hội thoại thời gian thực thành một **hệ thống luyện Speaking lên trình thật**, xử lý đặc thù từng ngôn ngữ (EN, ZH, JA, KO) và mô phỏng chuẩn xác các kỳ thi chứng chỉ.

---

## 1. Vòng lặp Sư phạm 5 bước (Core SLA Loop)

Mỗi buổi luyện 5–10 phút tuân theo chu trình khoa học ngôn ngữ học (Input Priming → Output Production → Reflection → Corrective Feedback → Spaced Remediation):

```text
[1. Warm-up Priming (30s)] ──> [2. Live Production (Roleplay / Coach / Exam)]
         ▲                                       │
         │                                       ▼
[5. Spaced Mistake Injection] <── [4. Multimodal Debrief] <── [3. Self-Playback]
```

1. **Warm-up Priming (30s, tùy chọn)**: Đọc từ `ScenarioPack` JSON tĩnh (0ms độ trễ) gồm 5–8 từ/cụm "ăn điểm" đúng Band mục tiêu kèm phiên âm & ví dụ ngắn. Giúp người học nạp sẵn nguyên liệu trước khi mở mic.
2. **Live Production**: Nói trực tiếp với 1 trong 3 chế độ lõi (`Roleplay`, `Coach`, `Exam Sim`), có hỗ trợ `Push-to-Talk` chống cắt ngang và nút `Hint`.
3. **Self-Playback Reflection**: Nghe lại từng lượt clip WAV 16kHz sạch tiếng mình vừa nói (không bị lẫn tiếng AI).
4. **Multimodal Diagnostic Evaluation**: Gửi 3–5 clip WAV tiêu biểu + transcript + rubric cho Evaluator để bắt lỗi phát âm/thanh điệu thật và dựng **Band Upgrade Ladder** (*Bạn nói → Tự nhiên → +1 Band*).
5. **Spaced Mistake Injection**: Lỗi lặp lại vào `Mistake Bank`; buổi sau `systemInstruction` tự động gài tình huống ép người học dùng đúng cấu trúc/âm đó. Đạt 3 lần không tái phạm → đánh dấu `resolved`.

---

## 2. Đặc tả Ngôn ngữ & Bẫy phát âm của Người Việt

### Bảng quy đổi Band chuẩn hóa nội bộ (CEFR Anchor)

| CEFR | Tiếng Anh (IELTS) | Tiếng Anh (TOEIC Speaking) | Tiếng Trung (HSK / HSKK) | Tiếng Nhật (JLPT / BJT) | Tiếng Hàn (TOPIK) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **A0** | Mất gốc (< 3.5) | Lv 1–2 (0–50) | Nhập môn | Nhập môn | Nhập môn |
| **A1** | 3.5 – 4.0 | Lv 3 (60–70) | HSK 1–2 / HSKK Sơ | N5 | TOPIK 1 |
| **A2** | 4.5 – 5.0 | Lv 4–5 (80–120) | HSK 3 / HSKK Sơ–Trung | N4 / J4 | TOPIK 2 |
| **B1** | 5.5 – 6.0 | Lv 6 (130–150) | HSK 4 / HSKK Trung | N3 / J3 | TOPIK 3 |
| **B2** | 6.5 – 7.0 | Lv 7 (160–180) | HSK 5 / HSKK Trung–Cao | N2 / J2 | TOPIK 4 |
| **C1–C2** | 7.5 – 9.0 | Lv 8 (190–200) | HSK 6 / HSKK Cao | N1 / J1–J1+ | TOPIK 5–6 |

### Chi tiết từng ngôn ngữ & Trọng tâm chấm lỗi

#### 2.1. Tiếng Anh (`en`)
- **Trợ đọc / Phiên âm**: Kèm IPA cho các từ hay phát âm sai ở phần Warm-up & Debrief; đánh dấu trọng âm (`ˈ`) và âm cuối cần bật.
- **Bẫy đặc thù của người Việt (Evaluator bắt buộc kiểm tra trên Audio WAV)**:
  1. **Rớt âm cuối (Ending sounds)**: `-s / -es / -z`, `-ed (/t/, /d/, /ɪd/)`, phụ âm tắc cuối `/t, d, k, p, g/`.
  2. **Cặp âm hay nhầm**: `/θ/ – /ð/` (thành `t/đ`), `/r/ – /l/`, `/s/ – /ʃ/`, `/tʃ/ – /dʒ/`, nguyên âm dài/ngắn (`/iː/ – /ɪ/`, `/uː/ – /ʊ/`).
  3. **Ngữ điệu phẳng & Trọng âm sai**: Đọc đều đều như tiếng Việt, không nối âm cơ bản, đặt sai trọng âm từ đa âm tiết.

#### 2.2. Tiếng Trung (`zh`)
- **Trợ đọc / Phiên âm**: Dùng **`pinyin-pro`** (~30KB gzipped, lazy-load chỉ khi chọn `zh`) chuyển Hán tự → Pinyin kèm dấu thanh tức thì 100% client-side. Có nút bật/tắt Pinyin ngay trong buổi học.
- **Lưu ý bẫy ASR đồng âm**: Khi người học nói sai thanh điệu, ASR có thể nhận thành chữ Hán khác → Pinyin trên transcript live có thể lệch so với ý người học. Vì vậy, Evaluator phải nghe trực tiếp **WAV clip** để nhận xét thanh điệu gốc.
- **Bẫy đặc thù của người Việt**:
  1. **4 thanh điệu + thanh nhẹ (`轻声`)**: Đặc biệt hay nhầm thanh 2 (hỏi-sắc) với thanh 3, thanh 4 dứt khoát chưa đủ mạnh, biến điệu hai thanh 3 đi liền (`你好` → `ní hǎo`).
  2. **Âm bật hơi (`p, t, k, q, ch, c`)** vs không bật hơi (`b, d, g, j, zh, z`).
  3. **Âm mặt lưỡi (`j, q, x`)** và **âm đầu lưỡi sau uốn lưỡi (`zh, ch, sh, r`)**.

#### 2.3. Tiếng Nhật (`ja`)
- **Chiến lược Furigana siêu nhẹ (Không nhúng `kuromoji` 17MB)**:
  - Trong **Warm-up Cue Card, Guided Templates, Hint, và Debrief Card**: dữ liệu sử dụng định dạng cặp `{kanji|kana}` (vd `{会議|かいぎ}を始めましょう`) và UI render thành `<ruby>会議<rt>かいぎ</rt></ruby>`.
  - Trong **Live Transcript** thời gian thực: hiển thị nguyên văn chữ Nhật từ `outputAudioTranscription` / `inputAudioTranscription` để đảm bảo bundle khởi đầu < 180KB và độ trễ 0ms.
- **Bẫy đặc thù của người Việt**:
  1. **Mức độ lịch sự (Speech Register)**: Phân biệt rõ 3 nấc: Thể thường (`Plain/Tameguchi`), Lịch sự (`Desu/Masu`), Kính ngữ công sở (`Keigo` — Tôn kính ngữ `Sonkeigo` & Khiêm nhường ngữ `Kenjougo`). Chấm lỗi nặng nếu vào Track Văn phòng Nhật mà nói thể ngắn với sếp/khách hàng.
  2. **Trường âm (`長音`), âm ngắt (`っ / 促音`) và âm mũi (`ん`)**: Sai độ dài mora làm đổi nghĩa từ (`おじさん` vs `おじいさん`).
  3. **Trợ từ**: Nhầm lẫn kinh điển `は` vs `が`, `に` vs `で`, `を`.

#### 2.4. Tiếng Hàn (`ko`)
- **Trợ đọc / Phiên âm**: Thuật toán chuyển **Hangul Jamo → Revised Romanization** viết bằng TypeScript thuần (~2KB, zero dependency), xử lý cả nối âm cơ bản để người mới dễ đọc.
- **Bẫy đặc thù của người Việt**:
  1. **3 nhóm phụ âm (Thường / Bật hơi / Căng)**: `ㄱ/ㅋ/ㄲ`, `ㄷ/ㅌ/ㄸ`, `ㅂ/ㅍ/ㅃ`, `ㅈ/ㅊ/ㅉ`.
  2. **Đuôi câu kính ngữ (`높임말`)**: Phân biệt `-ㅂ니다/습니다` (trang trọng/thuyết trình), `-아/어요` (lịch sự đời sống), và `반말` (thân mật).
  3. **Biến âm & Nối âm Batchim** + tiểu từ `은/는`, `이/가`, `을/를`.

---

## 3. Thiết kế Track Người mới bắt đầu (`Beginner A0 → A1`)

### Quy tắc vàng chống "Accent Bleed" (Giọng lơ lớ)
Các mô hình Native Audio khi bị ép nói xen kẽ 70% tiếng Việt + 30% tiếng Nhật/Anh trong cùng 1 câu thường phát âm tiếng Việt hoặc ngoại ngữ bị biến dạng. Vì vậy:
- **Kênh chữ (UI Screen)**: Hiển thị đầy đủ giải thích, gợi ý nghĩa, câu dịch cứu nguy, mẹo đặt lưỡi và khung câu điền từ bằng **tiếng Việt**.
- **Kênh âm thanh (Gemini Live Audio)**: AI **luôn chỉ phát âm thuần ngôn ngữ đích** (câu ngắn 3–5 từ, tốc độ chậm, tách cụm rõ ràng) — kể cả khi người học cầu cứu để giữ phát âm chuẩn không bị *accent bleed*.

### 4 công cụ dành riêng cho A0
1. **Quick Placement (3 phút)**: Thử thách 4 nấc tăng dần từ chào hỏi 1 câu → trả lời sở thích → kể việc hôm qua → nêu ý kiến ngắn; cuối bài gán ngay cấp độ đề xuất (`A0`, `A1`, `A2`, `B1+`).
2. **Guided Sentence Templates (`templates[]`)**: Mỗi kịch bản A0 đi kèm mảng khung câu tĩnh ngay dưới sóng âm (vd: `I usually [hoạt động] on [ngày/buổi].`), kèm phiên âm + ví dụ mẫu để người mới không bao giờ nhìn màn hình trống trơn.
3. **Code-Switching Rescue (Nói chêm tiếng Việt / Yêu cầu gợi ý)**: Do `inputAudioTranscription` của mô hình ngôn ngữ đích có thể nhận diện lệch tiếng Việt thuần, người học được khuyên ưu tiên bấm nút **Cứu nguy (Hint)** hoặc gõ nhanh vài từ tiếng Việt vào ô cầu cứu; trên UI hiện ngay câu mẫu ngắn kèm phiên âm và AI đọc mẫu thuần bằng ngôn ngữ đích để người học nhại lại.
4. **Sound / Tone Bootcamp**: Danh sách bài tập 5 phút đánh thẳng từng nhóm âm/thanh điệu yếu nhất (không chấm hội thoại mở, chỉ tập trung 1 nhóm âm/buổi).

---

## 4. Đặc tả Lộ trình Giao tiếp, Văn phòng & BYO Content

### Track 2: Giao tiếp đời sống (`Everyday Survival & Social`)
- **Survival (A1–A2)**: Tự giới thiệu, gọi món/dị ứng thực phẩm, hỏi đường/tàu xe, check-in sân bay & khách sạn, mua sắm/đổi trả hàng, đi khám bệnh/mua thuốc.
- **Social (B1–C1)**: Small talk văn hóa công sở, kể chuyện cuối tuần, bàn luận phim/sách/du lịch, phàn nàn dịch vụ lịch sự, từ chối khéo lời mời, xin lỗi và giải thích hiểu nhầm.

### Track 3: Văn phòng & Sự nghiệp (`Business & Workplace`)
- **Họp hằng ngày**: Daily standup (hôm qua làm gì / hôm nay làm gì / vướng gì), báo cáo tiến độ, thông báo trễ deadline và đưa phương án bù.
- **Thuyết trình & Q&A**: Trình bày đề xuất trong 2 phút, sau đó AI vào vai Tech Lead / PM / Khách hàng hỏi vặn 3 câu xoáy.
- **Phỏng vấn xin việc**: Dán JD hoặc tên vị trí → AI đóng vai Interviewer hỏi theo mô hình **STAR** (Situation–Task–Action–Result), đào sâu vào con số và vai trò cá nhân.
- **Tiếp khách & Đàm phán (đặc biệt cho JA/KO)**: Đặt lịch hẹn, tiếp đón đối tác, dùng **Keigo** (Nhật) và **Kính ngữ công sở** (Hàn).

### Track 5: Tự học theo tài liệu riêng (`Bring Your Own Content`)
- **Tạo kịch bản 1 dòng**: Nhập mô tả tình huống + chọn thái độ AI (`Thân thiện` / `Trung lập` / `Khó tính & Vội vã`).
- **Dán bài đọc / Email / Tài liệu họp**: REST Helper chuyển đoạn văn (`<= 4,000 ký tự`) thành gói `ScenarioPack` tạm thời gồm 5 từ khóa mục tiêu, tóm tắt 60s và 4 câu hỏi thảo luận theo đúng Band đang chọn.

---

## 5. Đặc tả Chuẩn các Kỳ thi (`Exam Sim`)

> **Quy tắc bất biến cho mọi Exam Sim**: Ở các phần thi độc thoại có đồng hồ (`TOEIC`, `IELTS P2`, `HSKK`, `TOPIK`), khóa cứng `automaticActivityDetection.disabled = true`; trước khi đếm `Prep/Speak Timer`, hệ thống chờ pha **`ReadingPrompt`** (`turnComplete && !isPlaying()`) để AI đọc hết câu hỏi. Client chỉ gửi `activityStart` khi chuông nói reo và `activityEnd` khi hết giờ. Mọi phần thi có `Prep >= 30s` đều bật ô **Scratchpad** trên màn hình.

### 5.1. TOEIC Speaking (Chuẩn ETS, 0–200, Level 1–8 — 11 câu / 5 dạng)

| Câu | Dạng bài (ETS Task) | Thời gian Chuẩn bị | Thời gian Trả lời | Asset đầu vào | Trọng tâm chấm điểm |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Q1–Q2** | Read a text aloud | 45s / câu (+ Scratchpad) | 45s / câu | Đoạn văn thông báo/quảng cáo (Static JSON) | Phát âm, trọng âm, ngữ điệu ngắt cụm (`0–3` điểm ETS) |
| **Q3–Q4** | Describe a picture | **45s / câu** (+ Scratchpad) | **30s / câu** | Ảnh WebP nhẹ gửi 1 lần qua `clientContent` | Phát âm, ngữ pháp, từ vựng, độ liên kết mô tả ảnh (`0–3`) |
| **Q5–Q7** | Respond to questions | **3s / câu** (sau khi nghe đề) | Q5–6: 15s; Q7: 30s | 3 câu hỏi cùng chủ đề | Độ liên quan, hoàn thành ý, phát âm & ngữ pháp (`0–3`) |
| **Q8–Q10** | Respond using info provided | 45s đọc bảng (+ Scratchpad) + 3s/câu | Q8–9: 15s; Q10: 30s | Thẻ HTML Lịch trình / Bảng giá / Email dựng từ JSON | Đọc chính xác dữ liệu trên bảng, không bịa thông tin (`0–3`) |
| **Q11** | Express an opinion | 45s (+ Scratchpad) | 60s | Câu hỏi quan điểm mở | Luận điểm rõ, có ví dụ minh họa, cấu trúc đa dạng (`0–5`) |

- Hỗ trợ cả **2 chế độ**: *Thi đủ 11 câu liên tiếp* (tự động lưu từng câu) hoặc *Luyện rời từng Part* (vd chỉ luyện Q3–Q4 Tả tranh hoặc Q8–Q10 Đọc bảng).

### 5.2. IELTS Speaking (Band 4.0–9.0 — 3 Parts)
- **Part 1 (4–5 phút)**: Hội thoại nhanh 2–3 chủ đề quen thuộc (3–4 câu/chủ đề) — dùng **nút `[Xong câu trả lời]` / PTT** linh hoạt theo từng câu hỏi (không khóa đồng hồ chết).
- **Part 2 (3–4 phút)**: Hiển thị **Cue Card** + **60s chuẩn bị (có Scratchpad)** + **120s Long Turn** (khóa đồng hồ cứng, báo hết giờ ở 120s).
- **Part 3 (4–5 phút)**: 3–5 câu hỏi trừu tượng & đào sâu mở rộng từ chủ đề Part 2 (linh hoạt theo lượt `[Xong câu trả lời]` / PTT).
- **Chấm điểm**: 4 tiêu chí chính thức **FC, LR, GRA, PR** (sub-scores số nguyên `4..9`, tổng làm tròn theo bậc `0.5`).

### 5.3. HSKK (Sơ / Trung / Cao), TOPIK Speaking (1–6) & BJT / JLPT Topics
- **HSKK (Thang 0–100, đạt >= 60 — phân tách theo cấp)**:
  - *Sơ cấp*: Nghe nhắc lại 15 câu ngắn (`10s/câu`), Nghe trả lời nhanh 10 câu (`10s/câu`), Trả lời 2 câu mở (`90s/câu`, có 7 phút chuẩn bị tổng hoặc 30s/câu trong app).
  - *Trung cấp*: Nghe nhắc lại 10 câu (`10s/câu`), Mô tả 2 tranh (`60s/tranh`), Trả lời 2 câu (`120s/câu`).
  - *Cao cấp*: Nghe nhắc lại 3 đoạn văn ngắn (`25–45s/đoạn`), Đọc thành tiếng 1 đoạn văn (`60s`), Trả lời 2 câu chuyên sâu (`120–150s/câu`).
  - *Nguồn audio Nghe-nhắc-lại*: Phát clip `.m4a` (AAC-LC, 16–24kHz mono, `<= 40KB/clip`, tương thích 100% Safari iOS & WKWebView) tĩnh lazy-load (tách khỏi bundle chính) hoặc câu mẫu chuẩn từ JSON, **không** dùng AI tự bịa câu để đảm bảo đúng chuẩn độ dài. Khóa `setMicGate(false)` trong suốt lúc phát clip mẫu tĩnh. *(Trong bộ starter offline M2, mỗi đề HSKK Sơ/Trung/Cao đóng gói 5–6 câu đại diện đủ cả 3 phần trong ngân sách dung lượng tĩnh: `Q1` dùng `.m4a` `static_audio`, các câu tiếp theo dùng AI Live, đồng thời dùng chung tài nguyên `.webp` trong giới hạn `300KB`.)*
- **TOPIK Speaking (6 câu — Thang 0–200 → Cấp 1–6)**: Trả lời câu hỏi (Q1), Mô tả tranh/hội thoại (Q2), Giải thích biểu đồ/tình huống (Q3–4), Nêu & bảo vệ quan điểm (Q5–6), chấm theo rubric kính ngữ & tiểu từ.
- **BJT (`J5–J1+`, 0–800) & JLPT Topic Speaking (`N5–N1`)**: *(Lưu ý: kỳ thi JLPT chính thức không có môn Speaking)* — dùng **BJT** cho thi thử tiếng Nhật thương mại chuẩn và xếp **JLPT N5–N1** vào luyện nói theo chủ đề & cấp độ ngữ pháp/Keigo.
