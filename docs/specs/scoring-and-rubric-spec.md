# Đặc tả Chấm điểm, Thang Band & Chuẩn Nội dung (Scoring & Rubric Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-SCORE-01` |
| **Phiên bản** | `v1.5` *(UX-3: §2.7 xu hướng band & tiến độ **chỉ từ phiên audio**, mục tiêu tuần, celebration có điều kiện; §2.8 `turnIndex` tùy chọn trong phản hồi Evaluator; `practice_weakest` chỉ khi có drill đúng trục; **không đổi công thức chấm điểm**; trước đó `v1.4` — UX-2 lượt A: §2.5 `Next Best Action` & §2.6 giải thích "Cách tính"; **không đổi công thức chấm điểm**; trước đó `v1.3` UX-1: §2.4 Mức tin cậy kết quả & cờ lưu bền `isLocalPlaceholder`; `v1.2`: EMA noise floor, `.m4a` HSKK & Debrief `Live Interpret`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [02-pedagogy-and-curriculum.md](../02-pedagogy-and-curriculum.md) · [05-data-models-and-prompts.md](../05-data-models-and-prompts.md) · [functional-spec.md](functional-spec.md) |

---

## 1. Công thức Quy đổi & Chấm điểm Chuẩn cho từng Kỳ thi

### 1.1. IELTS Speaking (Band `4.0` → `9.0`, bước `0.5`; hỗ trợ `0–3.5` cho A0/A1)
- **4 tiêu chí đồng trọng số (25% mỗi tiêu chí)**: `FC` (Fluency & Coherence), `LR` (Lexical Resource), `GRA` (Grammatical Range & Accuracy), `PR` (Pronunciation — chấm từ audio WAV).
- **Lượng tử hóa & Clamp**:
  - Theo chuẩn IELTS chính thức, sub-score từng tiêu chí là **số nguyên** (`0..9`). Nếu Evaluator trả số thập phân (vd `6.3`), client làm tròn tới số nguyên gần nhất (`Math.round`) và clamp trong `[1, 9]`.
- **Công thức làm tròn chuẩn IELTS**:
  $$\text{rawMean} = \frac{\text{FC} + \text{LR} + \text{GRA} + \text{PR}}{4}$$
  - Phần thập phân `< 0.25`: làm tròn xuống `.0` (vd `6.125 → 6.0`)
  - Phần thập phân `>= 0.25` và `< 0.75`: làm tròn thành `.5` (vd `6.25 → 6.5`, `6.625 → 6.5`)
  - Phần thập phân `>= 0.75`: làm tròn lên `.0` kế tiếp (vd `6.75 → 7.0`)

| Band | Mô tả neo chuẩn để Evaluator bám sát |
| :--- | :--- |
| **< 4.0 (A0–A1)** | Mới làm quen; chỉ nói được từ rời/cụm 2–3 từ khi có khung câu. |
| **4.0 – 4.5** | Câu rời rạc, dừng ngập ngừng lâu, vốn từ sinh tồn đơn giản, lỗi ngữ pháp & ending sounds dày đặc. |
| **5.0 – 5.5** | Duy trì được hội thoại ngắn nhưng hay lặp từ, câu phức còn sai, phát âm hiểu được nhưng thiếu trọng âm/ending sounds. |
| **6.0 – 6.5** | Nói đủ ý rõ ràng dù còn tự sửa vài chỗ, dùng được từ nối & một số cấu trúc phức, phát âm khá rõ nhưng đôi lúc còn ảnh hưởng giọng mẹ đẻ. |
| **7.0 – 7.5** | Nói trôi chảy tự nhiên không gượng, dùng collocations/idiomatic expressions đúng ngữ cảnh, ít lỗi ngữ pháp, ngữ điệu tự nhiên. |
| **8.0 – 9.0** | Diễn đạt tinh tế, lập luận sâu ở Part 3, làm chủ trọng âm và ngữ điệu như người bản xứ thành thạo. |

---

### 1.2. TOEIC Speaking (Thang `0 – 200`, Levels `1 – 8`, 11 câu ETS)
- **Thang điểm thô từng câu (Raw Task Scores)**:
  - `Q1–Q2` (`0–3`/câu, max `6`), `Q3–Q4` (`0–3`/câu, max `6`), `Q5–Q7` (`0–3`/câu, max `9`), `Q8–Q10` (`0–3`/câu, max `9`), `Q11` (`0–5`/câu, max `5`).
  - Tổng điểm thô tối đa đề đầy đủ (`maxRawFull`): `35` điểm.
- **Công thức quy đổi sang thang `0–200` (bước 10 điểm)**:
  - **Thi đủ 11 câu**:
    $$\text{scaledScore} = \text{Math.round}\left(\frac{\text{rawTotal}}{35} \times 20\right) \times 10$$
  - **Luyện rời từng Part (`partRaw / maxPartRaw`)**:
    $$\text{estimatedScore} = \text{Math.round}\left(\frac{\text{partRaw}}{\text{maxPartRaw}} \times 20\right) \times 10$$
    *(Quy tắc làm tròn `Math.round` xử lý các mốc `.5`; nếu `maxPartRaw <= 9`, UI bắt buộc gắn nhãn **"Ước lượng theo Part — mẫu nhỏ"** vì mỗi 1 điểm thô nhảy 20–40 điểm trên thang 200. Debrief UI dùng `dimensions[]` động để hiển thị đủ **5 Task** của TOEIC thay vì cố định 4 tiêu chí.)*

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
- **Trọng số chấm điểm**: Thanh điệu & Phát âm (`35%`) + Lưu loát (`25%`) + Ngữ pháp/Từ vựng (`25%`) + Hoàn thành nhiệm vụ (`15%`).
- $\text{totalScore} = \text{Math.round}(0.35 \cdot S_{\text{tone}} + 0.25 \cdot S_{\text{flu}} + 0.25 \cdot S_{\text{gram}} + 0.15 \cdot S_{\text{task}})$ (mỗi thành phần chấm trên `0–100`).

### 1.4. TOPIK Speaking (`0–200 → Cấp 1–6`) & BJT (`0–800 → J5–J1+`)
- **TOPIK Speaking (6 câu, thang `0–200`)**: 4 tiêu chí đồng trọng số `25%` (Kính ngữ & Sắc thái `높임말`, Ngữ pháp & Tiểu từ `은/는/이/가`, Phát âm/Batchim, Lưu loát & Hoàn thành đề). Quy đổi tổng điểm `0–200` sang cấp chính thức: `1–40` (Cấp 1), `41–70` (Cấp 2), `71–110` (Cấp 3), `111–140` (Cấp 4), `141–170` (Cấp 5), `171–200` (Cấp 6). *(Trừ tối thiểu 15% điểm tiêu chí Kính ngữ nếu dùng sai `반말` trong tình huống trang trọng/công sở.)*
- **BJT Business Japanese (`0–800`)**: Quy đổi sang cấp `J5 (0–199)`, `J4 (200–319)`, `J3 (320–419)`, `J2 (420–529)`, `J1 (530–599)`, `J1+ (600–800)`. *(Kỳ thi JLPT chính thức không có môn Speaking; N5–N1 dùng cho lộ trình Topic Speaking tự do.)*

### 1.5. `Live Interpret` (`M3` — `FR-17`)
- Không gán Band thi hay `Overall Score`; Debrief của `Live Interpret` xuất **tóm tắt song ngữ các lượt dịch**, tổng thời lượng phiên, số token tiêu thụ (`TPM` trên `20K` trần) và tùy chọn xuất cụm từ hay sang `Phrasebook`.

---

## 2. Công thức Chỉ số Phân tích Lời nói (Speech Analytics Formulas)

### 2.1. `Active Speaking Minutes` (Đo trên `AudioWorklet`)
- **Hiệu chỉnh tiếng ồn nền (Adaptive Noise Floor)**: Khởi tạo `noiseFloor = 0.004`, chỉ cập nhật theo đường trung bình trượt chậm (EMA, `alpha = 0.05`) trên các khung năng lượng thấp (`rmsEnergy < 0.05`) và kẹp trong khoảng `[0.002, 0.04]` (tránh bị nói đè ngay mili-giây đầu ở PTT làm phình `noiseFloor`); đặt ngưỡng nói động `speechThreshold = Math.max(0.010, noiseFloor * 2.5)`.
- Mỗi frame `100ms` được cộng vào `activeFrames` khi **`isMicGateOpen() === true && !isPlaying()`** và thỏa `rmsEnergy > speechThreshold` (hoặc đang trong `300ms` hangover debounce sau một frame vượt ngưỡng).
- **Quy tắc Reset bắt buộc**: Ngay khi `isMicGateOpen() === false` hoặc `isPlaying() === true`, bộ đếm `hangoverMs` **bắt buộc reset về `0`** để không cộng lẹm sang lúc AI phát tiếng.
- $\text{ActiveSpeakingMinutes} = \frac{\text{activeFrames} \times 0.1}{60}$.

### 2.2. Tốc độ nói (`WPM` vs `SPM` vs `CPM`)
- **Quy tắc mẫu số nhỏ**: Nếu `activeSpeakingSec < 6` (`activeSpeakingMinutes < 0.1`), trả `speedMetric = null` (UI hiển thị `"—"` thay vì chia cho `0.1` gây méo số).
- **Ngôn ngữ Latin (`en`, v.v.) → `WPM`** (từ/phút): $\frac{\text{totalSpokenWords}}{\text{activeSpeakingMinutes}}$.
- **Tiếng Trung (`zh`) & Tiếng Hàn (`ko`) → `SPM`** (âm tiết/phút — khớp 1-1 với Hán tự `[\u4e00-\u9fff]` và khối Hangul `[\uac00-\ud7af]`): $\frac{\text{syllableCount}}{\text{activeSpeakingMinutes}}$.
- **Tiếng Nhật (`ja`) → `CPM`** (ký tự/phút — Kana + Kanji, **không** gắn nhãn sai là `âm tiết/phút` vì 1 Kanji chứa 1–4 mora).

### 2.3. Đếm Từ đệm theo Ngữ cảnh (`contextualFillerCount`)
- Các từ đa nghĩa như `like`, `actually` (`en`), `就是`, `然后` (`zh`), `その`, `あの` (`ja`), `그`, `어` (`ko`) không thể đếm chính xác bằng đếm chuỗi thô; vì vậy danh sách ứng viên (`um/uh/ờm/えーと/那个/음...`) được đưa vào prompt để **Evaluator LLM phân biệt từ đệm thật theo ngữ cảnh câu** và trả về qua trường `contextualFillerCount`.

### 2.4. Mức tin cậy kết quả (`EvaluationTrustLevel`) & cờ `isLocalPlaceholder`
- `getEvaluationTrustLevel(session)` (`src/state/evaluationHelpers.ts`) suy ra mức hiển thị từ dữ liệu lưu bền: `unscored` (chưa có `evaluation`), `audio` (kết quả Evaluator thật, `evaluationMode !== 'text_fallback'`), `estimated` (chấm bằng transcript hoặc có `decisionCalibration` — hiển thị nhãn "Ước lượng"), `placeholder` (chấm dự phòng cục bộ: `overallBand` chỉ là band mục tiêu, **không** phải điểm thật). `getTrustedBandDisplay()` chỉ trả band cho `audio`/`estimated`.
- **`placeholder` được nhận diện bằng cờ lưu bền `EvaluationResult.isLocalPlaceholder?: true`** do `buildTextFallbackEvaluation` ghi (cùng `evaluationMode === 'text_fallback'` và không có `decisionCalibration`). So khớp chuỗi ghi chú cũ (`TEXT_FALLBACK_NOTES_VI`) **chỉ còn là fallback** cho bản ghi lưu trước UX-1; đổi câu chữ ghi chú không còn làm hỏng nhận diện. Trường tùy chọn, tương thích ngược (`BR-17`).
- Lưu ý: `EvaluationResultSchema` cũng nhận cờ này khi parse phản hồi Evaluator; cờ chỉ khiến bản ghi hiển thị là "điểm tạm thời", không có rủi ro bảo mật.

### 2.5. Next Best Action sau phiên (`src/core/scoring/NextBestActionPlanner.ts`, UX-2 lượt A)
`planNextBestAction(input)` là hàm **thuần** (không UI, không I/O) chọn đúng **1 hành động chính** + tối đa **2 phương án phụ** cho Debrief. Duyệt ứng viên theo thứ tự ưu tiên dưới đây; ứng viên đầu tiên là CTA chính, các ứng viên kế tiếp là phương án phụ, ứng viên trùng `kind` bị loại; không còn ứng viên → `rest`. `goalReached = todayMinutes >= goalMinutes`.

| # | `kind` | Điều kiện | CTA / hành vi |
| :-: | :--- | :--- | :--- |
| 1 | `regrade_audio` | `evaluationMode === 'text_fallback'` và còn WAV (`BR-17`) | *Chấm lại bằng Audio* (sau `429`: CTA chính thành *Đổi API key* + chờ `60s`, xem `SPEC-UX-01` §4.7) |
| 2 | `check_mic` | phiên rỗng (`LL-EVAL-505`) | Thử lại với biến cố mới, kèm gợi ý kiểm tra micro (+ `replay_twist` làm phương án phụ nếu phát lại được) |
| 3 | `retry_drill` | `trustLevel === 'audio'` và có câu sai/nâng câu luyện được | *Luyện lại N câu* (`mode: 'pronunciation'`, tối đa `5` câu — `NBA_MAX_DRILL_SENTENCES`; bổ sung câu *Nâng câu* để đạt tối thiểu `3` — `NBA_MIN_DRILL_SENTENCES` — khi có). Xếp theo `occurrences` giảm dần, ưu tiên lỗi phát âm khi bằng nhau. Truyền `targetMistakeIds` (`BR-19`) |
| 4 | `review_due` | `dailyPlan.dueMistakesCount > 0` | *Ôn N lỗi đến hạn* |
| 5 | `replay_twist` | phát lại được và **chưa** đạt mục tiêu phút | *Nói lại với biến cố mới* (hiện số phút còn lại tới mục tiêu) |
| 6 | `practice_weakest` | `dailyPlan.weakestAxis` **và** `quickDrills` có mục đúng trục `plan-drill-weakness-<axis>` (không nhặt nhầm `upgrade-transfer`; nếu không có thì rơi xuống `plan_primary`/`rest`) | *Luyện kỹ năng yếu nhất* |
| 7 | `plan_primary` | `dailyPlan.primary` (Study Path hiện chưa nạp ở Debrief nên luôn `null`) | *Bài chính của kế hoạch hôm nay* |
| 8 | `replay_twist` | đã đạt mục tiêu nhưng điểm chỉ là chấm bằng chữ | *Nói lại* (phương án phụ) |
| 9 | `rest` | không còn gì | *Hôm nay đủ rồi*, không nút |

- Thuộc UI, không thuộc planner: mọi CTA bắt đầu phiên phải gọi `initOnUserGesture()` đồng bộ; từ chối khi đang chấm nền; thiếu key/không secure context → mở Key Vault (`SPEC-FUNC-01` `UC-06`).
- `SessionRecord`/`EvaluationResult` **không** thêm trường; planner đọc dữ liệu hiện có.

### 2.6. Giải thích "Cách tính" ở Debrief (UX-2 lượt A)
- `ScoreExplanation` chỉ **mô tả lại** quy tắc đã có ở §1, không tính lại điểm: IELTS in phép tính trung bình 4 tiêu chí và quy tắc làm tròn thật (§1.1); TOEIC/HSKK/TOPIK/BJT mô tả thang (§1.2–1.4); nêu tiêu chí yếu nhất; luôn ghi *"Ước lượng bởi AI, không phải điểm chính thức"*. Điểm `placeholder`/`unscored` (§2.4) chỉ giải thích vì sao chưa có điểm.
- Vòng điểm chỉ vẽ khi `trustLevel === 'audio'` và ước được tiến độ; `estimateRingProgressPct` mặc định `null` (không có giá trị mặc định kiểu `70/72%`). Nhãn tiêu chí: **Tốt** `>= 75%`, **Khá** `>= 60%`, còn lại **Cần luyện**.
- Mức tối thiểu (`UX-DBF-05/08`): chưa có biểu đồ so sánh, chưa có bảng điều kiện đầy đủ, chưa trích dẫn bằng chứng/nút nghe đúng câu (`UX-BM-05`).

### 2.7. Xu hướng band & tiến độ (`src/core/scoring/progressSeries.ts`, `SpeakingStreakCalculator.ts`, UX-3)
Các hàm thuần, không đổi công thức §1–§2.3:
- `buildBandSeries` chỉ gán `band` cho phiên có `getEvaluationTrustLevel(session) === 'audio'` (§2.4); phiên `estimated`/`placeholder`/`unscored` trả điểm rỗng (`band: null`) và `fillerCount: null` — UI vẽ chấm rỗng `○` nét đứt và hiển thị `—`; `averageFiller` bỏ qua các phiên này. **Không bao giờ vẽ điểm placeholder như điểm thật.**
- `computeBandDelta` so với phiên **audio** liền trước cùng `language + track`; `null` nếu phiên hiện tại không phải audio (chip Δ ở Lịch sử chỉ hiện khi có tiền nhiệm audio). `computeProgressKpis` so 14 ngày gần nhất với 14 ngày trước (phút nói, ngày đạt mục tiêu, số phiên). `groupSessionsByPeriod`: *Hôm nay / 7 ngày gần nhất / Cũ hơn*.
- `computeWeeklySpeakingGoal`: tuần bắt đầu **thứ Hai**, mục tiêu tuần = mục tiêu ngày × `5` (nghỉ `2` ngày vẫn đạt); `describeStreakContext` trả `hidden | counted | needMore` (không dùng ngôn từ mất mát). Streak vẫn tính theo `SPEC-P4-M4` (`>= 60s` active speaking/ngày).
- `pickDebriefCelebration` (ưu tiên): lỗi lên `3/3` (`BR-19`) → đạt mục tiêu ngày do chính phiên này vượt (chỉ phiên kết thúc hôm nay) → kỷ lục tốc độ (cần `>= 3` phiên trước cùng ngôn ngữ + đơn vị); không có gì thì `null`. `AppSettings.celebrationsEnabled === false` tắt hẳn. Không confetti, không đếm ngược, không league, không bán streak freeze (`UX-AV-01/02`).
- Chia sẻ tóm tắt (`buildShareSummaryText`): band chỉ khi `audio`/`estimated`; placeholder **không** thành điểm; không transcript và không câu của người học mặc định.

### 2.8. `turnIndex` tùy chọn trong phản hồi Evaluator (UX-3)
- `upgradeLadder[]` và `extractedMistakes[]` có thể mang `turnIndex?: integer >= 1` — chỉ số **1-based** của dòng `[n]` (lượt `user`) trong transcript `formatTranscript` gửi cho Evaluator. **Không** nằm trong `required` của `responseSchema`; prompt có *Turn Index Rule* (*"dùng số `[n]` của dòng USER chứa câu trích, bỏ trống nếu không chắc"*). Zod: `.nullish().catch(undefined)` — giá trị sai (`0`, âm, số lẻ, chuỗi, `null`) bị bỏ chứ **không** làm hỏng cả kết quả.
- Debrief dùng `turnIndex` làm nguồn chọn clip của A/B và chip lỗi trên đúng lượt: tin cậy khi trỏ vào lượt `user` và văn bản lượt đó giống câu trích `>= 0,3`; nếu không thì so khớp mờ (Dice bigram, bỏ `{kanji|kana}` và dấu câu) ngưỡng `0,6`; khác → **ẩn A/B** (không đoán lượt cuối). Độ chính xác nhãn `turnIndex` của Gemini **chưa được đo**.
- Không đổi số clip, `MAX_AUDIO_BASE64_BYTES` hay cấu trúc request (`ADR-003`).


---

## 3. Quy chuẩn Biên soạn Gói Nội dung (`ScenarioPack`, `ExamPack` & Assets)

1. **Đóng gói tách biệt (`public/packs/`)**: Đặt file JSON và tài nguyên trong `public/packs/` để `fetch()` theo nhu cầu, không import tĩnh vào bundle JS.
2. **Định mức Văn bản & Furigana**:
   - `warmupPhrases`: `5–8` mục; `example` tối đa 18 từ (EN) / 28 ký tự (CJK).
   - `templates`: `2–4` khung câu; `staticHints`: `>= 3` gợi ý; `objectiveChecklist`: `2–3` mục tiêu hội thoại.
   - Chữ Nhật có Kanji phải bọc theo regex `\{[^|{}]+\|[^|{}]+\}` và render bằng React `<ruby>` parser (cấm `dangerouslySetInnerHTML`).
3. **Tài nguyên Ảnh & Audio Đề thi**:
   - Ảnh (`TOEIC Q3–Q4`, `HSKK`): `.webp`, rộng tối đa `720px`, **`<= 50KB / file`** (bộ starter ban đầu `<= 300KB`).
   - Clip audio mẫu tĩnh (`HSKK Nghe-nhắc-lại`): **`.m4a` (AAC-LC, `16–24kHz` mono, `<= 40KB / clip`)** để tương thích 100% Chrome, Safari iOS & iOS `WKWebView`, chỉ tải lazy-load khi vào đề HSKK đó.
4. **Nhất quán Dữ liệu (`TOEIC Q8–Q10`)**: Mọi đáp án của Q8–Q10 phải đối chiếu được 100% từ bảng `infoCard.rows[]`.
