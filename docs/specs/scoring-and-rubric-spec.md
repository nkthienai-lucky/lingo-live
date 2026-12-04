# Đặc tả Chấm điểm, Thang Band & Chuẩn Nội dung (Scoring & Rubric Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-SCORE-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [02-pedagogy-and-curriculum.md](../02-pedagogy-and-curriculum.md) · [05-data-models-and-prompts.md](../05-data-models-and-prompts.md) · [functional-spec.md](functional-spec.md) |

---

## 1. Công thức Quy đổi & Chấm điểm Chuẩn cho từng Kỳ thi

### 1.1. IELTS Speaking (Band `4.0` → `9.0`, bước `0.5`)
- **4 tiêu chí đồng trọng số (25% mỗi tiêu chí)**:
  1. `FC` — Fluency and Coherence (Độ trôi chảy & mạch lạc)
  2. `LR` — Lexical Resource (Vốn từ vựng & collocations)
  3. `GRA` — Grammatical Range and Accuracy (Độ đa dạng & chính xác ngữ pháp)
  4. `PR` — Pronunciation (Phát âm, âm cuối, trọng âm, ngữ điệu — chấm từ audio WAV)
- **Công thức làm tròn chuẩn IELTS**:
  $$\text{rawMean} = \frac{\text{FC} + \text{LR} + \text{GRA} + \text{PR}}{4}$$
  - Phần thập phân `< 0.25`: làm tròn xuống `.0` (vd `6.125 → 6.0`)
  - Phần thập phân `>= 0.25` và `< 0.75`: làm tròn thành `.5` (vd `6.25 → 6.5`, `6.625 → 6.5`)
  - Phần thập phân `>= 0.75`: làm tròn lên `.0` kế tiếp (vd `6.75 → 7.0`)

| Band | Mô tả neo chuẩn để Evaluator bám sát |
| :--- | :--- |
| **4.0 – 4.5** | Câu rời rạc, dừng ngập ngừng lâu, vốn từ sinh tồn đơn giản, lỗi ngữ pháp & ending sounds dày đặc. |
| **5.0 – 5.5** | Duy trì được hội thoại ngắn nhưng hay lặp từ, câu phức còn sai, phát âm hiểu được nhưng thiếu trọng âm/ending sounds. |
| **6.0 – 6.5** | Nói đủ ý rõ ràng dù còn tự sửa vài chỗ, dùng được từ nối & một số cấu trúc phức, phát âm khá rõ nhưng đôi lúc còn ảnh hưởng giọng mẹ đẻ. |
| **7.0 – 7.5** | Nói trôi chảy tự nhiên không gượng, dùng collocations/idiomatic expressions đúng ngữ cảnh, ít lỗi ngữ pháp, ngữ điệu tự nhiên. |
| **8.0 – 9.0** | Diễn đạt tinh tế, lập luận sâu ở Part 3, làm chủ trọng âm và ngữ điệu như người bản xứ thành thạo. |

---

### 1.2. TOEIC Speaking (Thang `0 – 200`, Levels `1 – 8`, 11 câu ETS)
- **Thang điểm thô từng câu (Raw Task Scores)**:
  - `Q1–Q2` (Read Aloud): `0 – 3` / câu (max `6`)
  - `Q3–Q4` (Describe Picture): `0 – 3` / câu (max `6`)
  - `Q5–Q7` (Respond to Questions): `0 – 3` / câu (max `9`)
  - `Q8–Q10` (Respond Using Info): `0 – 3` / câu (max `9`)
  - `Q11` (Express Opinion): `0 – 5` / câu (max `5`)
  - **Tổng điểm thô tối đa (`rawTotal`)**: `35` điểm.
- **Công thức quy đổi sang thang `0–200` (bước 10 điểm)**:
  $$\text{scaledScore} = \text{round}\left(\frac{\text{rawTotal}}{35} \times 20\right) \times 10$$
  *(Khi luyện lẻ từng Part, tính theo tỉ lệ `sum(partScores) / maxPartRaw` để ước lượng quy đổi tương đương 0–200 và gắn nhãn "Ước lượng theo Part".)*
- **Bảng quy đổi sang Level 1–8 chính thức**:

| Level | Khoảng điểm | Mô tả năng lực |
| :--- | :--- | :--- |
| **Level 1–2** | `0 – 50` | Chưa trả lời được câu hỏi đơn giản, phát âm gây khó hiểu nhiều chỗ. |
| **Level 3** | `60 – 70` | Trả lời được ý cơ bản nhưng phát âm thiếu ổn định, cấu trúc câu hạn chế. |
| **Level 4** | `80 – 100` | Đọc rõ phần lớn từ quen thuộc; mô tả tranh/trả lời câu ngắn hiểu được nhưng thiếu chi tiết. |
| **Level 5** | `110 – 120` | Diễn đạt được ý kiến ngắn gọn nhưng còn lúng túng ở câu hỏi cần thông tin chi tiết/lập luận dài. |
| **Level 6** | `130 – 150` | Đáp ứng tốt các tác vụ văn phòng phổ biến; thông tin từ bảng biểu chính xác; phát âm rõ ràng. |
| **Level 7** | `160 – 180` | Lập luận mạch lạc (Q11), phát âm & ngữ điệu tốt, ít lỗi ngữ pháp ảnh hưởng ý nghĩa. |
| **Level 8** | `190 – 200` | Nói lưu loát, tự nhiên, chính xác toàn diện từ đọc to đến trình bày quan điểm phức tạp. |

---

### 1.3. HSKK (Sơ / Trung / Cao — Thang `0 – 100`, Đạt `>= 60`)
- **Trọng số chấm điểm**:
  - `Thanh điệu & Phát âm chuẩn (Tones & Initials/Finals)`: **35%**
  - `Độ trôi chảy & Ngắt nghỉ (Fluency)`: **25%**
  - `Ngữ pháp & Dùng từ/Lượng từ (Grammar & Vocab)`: **25%**
  - `Hoàn thành yêu cầu đề / Độ phong phú ý (Task Completion)`: **15%**

### 1.4. TOPIK Speaking (`1 – 6`) & JLPT/BJT (`N5–N1` / `J5–J1+`)
- **Trọng số chấm điểm**:
  - `Mức độ phù hợp Kính ngữ / Sắc thái (Register: Keigo / 높임말)`: **25%** *(Trừ điểm trực tiếp nếu dùng sai thể với sếp/khách hàng trong Track Workplace)*
  - `Ngữ pháp & Trợ từ (は/が, 은/는/이/가)`: **25%**
  - `Phát âm, Trường âm / Âm ngắt / Batchim`: **25%**
  - `Độ trôi chảy & Hoàn thành nhiệm vụ`: **25%**

---

## 2. Công thức Chỉ số Phân tích Lời nói (Speech Analytics Formulas)

### 2.1. `Active Speaking Minutes` (Đo trên `AudioWorklet`)
- Không tính theo đồng hồ tổng của phiên.
- Mỗi frame PCM `100ms` được tính là `active` khi `micGate === true && !isPlaying()` **và** thỏa mãn:
  - Ở chế độ `PTT` / `Exam`: người dùng đang giữ nút nói hoặc đồng hồ thi đang mở **và** `rmsEnergy > silenceFloor` (`0.008`) cộng thêm `300ms` hangover debounce giữa các âm tiết tự nhiên.
  - Ở chế độ `Hands-Free`: tổng thời lượng các frame có `rmsEnergy > speechThreshold` (`0.012`) + hangover `300ms`.
- $\text{ActiveSpeakingMinutes} = \frac{\sum \text{activeFrames} \times 0.1}{60}$.

### 2.2. Tốc độ nói (`WPM` vs `SPM`)
- **Ngôn ngữ tách từ bằng khoảng trắng (`en`, và các ngôn ngữ Latin mở rộng)**:
  $$\text{WPM} = \frac{\text{totalSpokenWords}}{\max(\text{activeSpeakingMinutes}, 0.1)}$$
- **Ngôn ngữ CJK (`zh`, `ja`, `ko`) — Dùng `SPM` (Syllables/Characters Per Minute)**:
  - Tiếng Trung (`zh`): Đếm số **Hán tự** (`[\u4e00-\u9fff]`) mỗi phút.
  - Tiếng Hàn (`ko`): Đếm số **âm tiết Hangul** (`[\uac00-\ud7af]`) mỗi phút.
  - Tiếng Nhật (`ja`): Đếm số ký tự **Kana + Kanji** (loại bỏ dấu câu) mỗi phút.
  - UI hiển thị đúng đơn vị (`WPM` cho EN, `âm tiết/phút` cho ZH/JA/KO) để không gây hiểu nhầm.

### 2.3. Từ điển Đếm Từ đệm (Canonical Filler Words)
- **`en`**: `um`, `uh`, `er`, `ah`, `like` (đứng đầu/giữa câu không phải động từ/giới từ), `you know`, `actually` (lặp > 3 lần/phút), `basically`.
- **`zh`**: `那个`, `就是`, `然后` (lặp thừa), `嗯`, `呃`, `怎么说呢`.
- **`ja`**: `えーと`, `あの`, `その`, `まあ`, `なんか`, `ええ`.
- **`ko`**: `음`, `어`, `그`, `저기`, `뭐지`, `있잖아요`.

---

## 3. Quy chuẩn Biên soạn Gói Nội dung (`ScenarioPack` & `ExamPack`)

Mọi file JSON đóng gói sẵn trong ứng dụng phải vượt qua các quy tắc kiểm định sau trước khi merge:
1. **Dung lượng & Độ ngắn gọn**:
   - `warmupPhrases`: `5 – 8` mục/kịch bản; mỗi `example` tối đa 18 từ (EN) hoặc 28 ký tự (CJK).
   - `templates`: `2 – 4` khung câu cho mỗi kịch bản Track `beginner` / `everyday`.
   - `staticHints`: tối thiểu `3` gợi ý dự phòng ngắn gọn cho mỗi kịch bản.
2. **Định dạng Furigana tiếng Nhật**:
   - Mọi Kanji trong `warmupPhrases`, `templates`, `staticHints` phải bọc theo đúng regex `\{[^|{}]+\|[^|{}]+\}` (ví dụ `{会議|かいぎ}`) để component `<RubyText />` render an toàn, không lỗi ký tự.
3. **Tài nguyên Ảnh đề thi (`TOEIC Q3–Q4`, `HSKK`)**:
   - Định dạng `.webp`, chiều rộng tối đa `720px`, dung lượng tối đa **`50KB / ảnh`**, tổng bộ ảnh starter **< 300KB**.
4. **Tính nhất quán Đề bảng biểu (`TOEIC Q8–Q10`)**:
   - Mọi đáp án có thể suy ra trực tiếp 100% từ các dòng `rows[]` trong `infoCard` JSON (không có câu hỏi gài thông tin nằm ngoài bảng).
