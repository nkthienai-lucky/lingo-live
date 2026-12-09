# UI/UX Audit 05 — Debrief, Điểm số, Tiến độ & Vòng lặp Ghi nhớ

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Phạm vi** | `DebriefScreen`, `DebriefScoreCard`, `components/debrief/*`, `MistakeBankPanel`, `SpeakingProgressChart`, `WeaknessRadarSvg`, `StudyPathPanel` (phần tiến độ), `LibraryHistoryPanel`, `mistakeLabels`, `formatUiError`, `evaluationRunner`, `evaluationHelpers`, `DailySpeakingPlanner`, `SpeakingStreakCalculator` |
| **Phương pháp** | Đọc code tĩnh (không chạy dev server, không sửa source), đối chiếu `SPEC-UX-01` v1.2, `SPEC-SCORE-01` v1.2, `SPEC-FUNC-01` v1.2 (`UC-06`, `UC-07`, `BR-15..19`, `BR-25`) |
| **Ngày** | 2026-12-09 |
| **Trạng thái** | `DRAFT` — đầu vào cho spec nâng cấp UI/UX toàn diện |

---

## 1. Tóm tắt điều hành

1. Debrief **có đủ dữ liệu** (điểm, tiêu chí, Upgrade Ladder, lỗi, A/B, Retry Drill, streak) nhưng **thứ bậc bị đảo**: trên mobile, người học gặp 2 CTA trước khi thấy điểm, và phải cuộn qua toàn bộ danh sách lượt nói trước khi tới "lỗi chính" — không trả lời được 3 câu hỏi cốt lõi trong 10 giây.
2. **Rủi ro niềm tin lớn nhất (P0)**: khi fallback text-only, `overallBand` mặc định = **band mục tiêu người dùng tự chọn**, 4 tiêu chí cùng một tỉ lệ cứng (0.65/0.45/0.35), nhưng hero vẫn hiển thị vòng điểm xanh "Điểm tổng ước lượng"; mục lỗi lại báo xanh "Không ghi nhận lỗi mới".
3. Lịch sử và biểu đồ tiến độ cũng hiển thị `targetBand` như điểm đạt được khi phiên chưa có đánh giá.
4. Trải nghiệm chờ evaluator là checklist **giả** (bước 1 luôn tick, bước 2–3 quay đồng thời), không có thời gian đã chờ, không hủy được, và mọi điều hướng bị khóa; timeout thực tế có thể ~90 giây+.
5. Chưa có **"Next Best Action"** trong Debrief dù `DailySpeakingPlanner` đã có sẵn logic ưu tiên (lỗi đến hạn SRS → cụm câu → kỹ năng yếu nhất).
6. A/B so sánh có thể phát **sai clip** (fallback về lượt cuối), và vế "B" là TTS trình duyệt chứ không phải giọng mẫu thống nhất.
7. Biểu đồ: cột 14 ngày phân biệt "đạt mục tiêu" chỉ bằng màu, không có bảng thay thế, không dùng được bằng bàn phím; chưa có biểu đồ xu hướng **điểm** (chỉ có tốc độ nói).
8. Động lực nhìn chung lành mạnh (streak 60s/ngày, có Freeze, không gamification thừa) nhưng thiếu khoảnh khắc ghi nhận tiến bộ thật (kỷ lục cá nhân, lỗi chuyển `resolved`).
9. Bảo trì: 4 file > 600 dòng, nhiều chuỗi tiếng Việt hardcode trái `SPEC-UX-01` §5, logic TTS/Pin/key-guard bị nhân bản 3–4 lần.

---

## 2. Luồng & màn hình hiện tại (theo code thực tế)

### 2.1. Luồng trạng thái
```
Stage ──endSession──▶ Evaluating ──runEvaluatorAndPersist──▶ Debrief
                         │  (evaluationRunner.ts:56)
                         ├─ interpret → lưu luôn, evaluationMode='interpret_summary' (:76-108)
                         ├─ chọn tối đa 5 clip (pronunciation: 8) (:111-116)
                         ├─ Decision rubric song song (tùy chọn) (:154-182)
                         ├─ OK  → multimodal_audio | text_only_success (:236-237)
                         └─ Lỗi → text_fallback + buildTextFallbackEvaluation (:238-272)
                                  · KHÔNG merge mistakes khi evalError (:341-350)
Debrief ──[Chấm lại bằng Audio]──▶ Evaluating(origin='debrief') ──▶ Debrief  (sessionStore.ts:1352-1420)
Library/History ──viewPastSession──▶ Debrief  (LibraryHistoryPanel.tsx:44-52)
```

### 2.2. Cấu trúc Debrief (thứ tự DOM)
| # | Khối | File | Nội dung |
| :--- | :--- | :--- | :--- |
| 0 | Header | `DebriefScreen.tsx:36-78` | H1 + subtitle; 3 nút: *Về trang chủ*, *Sổ lỗi sai*, *Phiên mới* (nút 1 và 3 cùng gọi `handleNavigate('home')`) |
| 1 | Evaluating | `DebriefScoreCard.tsx:41-88` | Spinner + checklist 3 bước tĩnh |
| 2 | Empty session | `DebriefScoreCard.tsx:90-107` | Text có mã `LL-EVAL-505`, không CTA |
| 3 | Banner fallback | `DebriefScoreCard.tsx:214-256` | Banner vàng + nút *Chấm lại bằng Audio* |
| 4 | Hero | `DebriefHeroCard.tsx:355-663` | Ngôn ngữ/track/mode, tiêu đề, 2 CTA (Retry tất cả, Nói lại + biến cố), vòng điểm + tối đa ~6 badge, 3 KPI (thời gian nói, tốc độ + benchmark CEFR, từ đệm), dải "impact" (phút hôm nay/mục tiêu, streak, lỗi đã xử lý, Δ tốc độ, Δ từ đệm, 2 link) |
| 5 | Mode summary | `DebriefModeSummary.tsx:96-463` | Interpret / 4-3-2 / Reflex / Retell / Pronunciation / Diary |
| 6 | Diagnostics | `DebriefDiagnosticsGrid.tsx:471-665` | Trái: tiêu chí + "Hiệu chuẩn Gemini Decision 1"; Phải: nhận xét phát âm + Self-playback mọi lượt user |
| 7 | Coaching | `DebriefCoachingSection.tsx:343-620` | Upgrade Ladder 3 bậc + Lỗi trích xuất (gạch/sửa, meter 3 đoạn, Nghe mẫu/0.85x/A-B/Ghim/Luyện lại) |

### 2.3. Thư viện / Tiến độ
- `LibraryScreen.tsx:313-327`: tab *Tiến độ* gồm `SpeakingProgressChart` (bộ lọc ngôn ngữ riêng) + `WeaknessRadarSvg` (cứng theo `settings.preferredLanguage`) hoặc `StudyPathPanel`.
- `MistakeBankPanel`: lọc ngôn ngữ / trạng thái (`all|due|open|resolved`) / nhóm lỗi; Retry Drill từng lỗi; Anki CSV; xóa 2 bước.
- `LibraryHistoryPanel`: danh sách phiên, chip "Band", chip chế độ chấm, nút *Xem Debrief*.
- `DailySpeakingPlanner` + streak Freeze **chỉ dùng ở Home** (`HomeSpeakingHub.tsx:120-140, 371-380`), không xuất hiện ở Debrief.

---

## 3. Bảng phát hiện

> Mức: **P0** = sai lệch thông tin/niềm tin hoặc chặn luồng chính · **P1** = ảnh hưởng lớn tới hiểu/hành động · **P2** = chất lượng/a11y/nhất quán · **P3** = đánh bóng. Công sức: S ≤ 1 ngày, M 2–4 ngày, L ≥ 1 tuần.

### 3.1. Điểm số & giải thích điểm

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-01` | **P0** | `evaluationHelpers.ts:109` (`overallBand = params.targetBand`), `:63-85` (tỉ lệ cứng 0.65/0.45/0.35), `:110` (CEFR B1/A2 theo số từ); `DebriefHeroCard.tsx:158, 427-443` | Ở text fallback không phải đề thi (và không có Decision), "điểm" chính là **band mục tiêu người dùng chọn**; 4 tiêu chí bằng nhau. Hero vẫn vẽ vòng xanh + Award + "Điểm tổng ước lượng" → người học tin rằng mình đạt band mục tiêu. | (a) Khi `evaluationMode==='text_fallback'` và không có `decisionCalibration`: **ẩn số band**, thay bằng trạng thái "Chưa chấm được điểm — đã lưu ghi âm" + CTA *Chấm lại bằng Audio*; (b) nếu có Decision: hiển thị band kèm nhãn "Ước lượng từ văn bản · độ tin cậy X%" màu trung tính (không dùng `--state-success`); (c) ẩn thanh tiêu chí giả hoặc hiện "—". | M | `BR-17`, `LL-EVAL-503`, `SPEC-SCORE-01` §1 |
| `UX-DBF-02` | **P0** | `evaluationHelpers.ts:136-139` (`extractedMistakes: []`, `upgradeLadder: []`); `DebriefCoachingSection.tsx:352-356, 485-489`; `vi.json:352, 359` | Fallback trả mảng rỗng → UI báo **xanh** "Không ghi nhận lỗi mới nào" và "Chưa có gợi ý nâng cấp". Đây là trấn an sai: lỗi chưa được phân tích, không phải không có lỗi. Đồng thời `evaluationRunner.ts:341-350` không merge Mistake Bank khi lỗi. | Thêm trạng thái "pending analysis" riêng cho Coaching khi fallback: icon trung tính, copy "Lỗi và gợi ý nâng câu sẽ xuất hiện sau khi chấm bằng audio", nút chấm lại ngay tại chỗ. Chỉ dùng thông điệp xanh khi `evaluationMode==='multimodal_audio'` và mảng rỗng thật. | S | `BR-17`, `BR-19` |
| `UX-DBF-03` | **P0** | `DebriefScoreCard.tsx:146-150` | Banner fallback chỉ hiện khi `evaluationNotice==='text_fallback'` **hoặc** phiên cũ còn `hasAudioClip`. Phiên cũ đã bị FIFO dọn WAV (`BR-25`) mở lại từ Lịch sử → **không có bất kỳ cảnh báo nào** mà vẫn hiện điểm giả (xem 01). | Tách điều kiện: banner "Chấm từ transcript" luôn hiện khi `session.evaluationMode==='text_fallback'`; nút chấm lại chỉ hiện khi còn WAV, nếu không thì copy "Ghi âm đã được dọn để tiết kiệm bộ nhớ — không thể chấm lại". | S | `BR-17`, `BR-25` |
| `UX-DBF-04` | **P0** | `LibraryHistoryPanel.tsx:133, 148-150`; `SpeakingProgressChart.tsx:533, 549-551` | Lịch sử và bảng xu hướng dùng `evaluation?.overallBand ?? session.targetBand` và tô màu success → phiên chưa/không chấm được hiển thị "Band: 6.5" như kết quả thật. Dữ liệu xu hướng bị nhiễm. | Hiển thị "—" + chip "Chưa chấm" khi không có `evaluation`; với text_fallback hiển thị band kèm ký hiệu "≈" và màu trung tính; loại các phiên này khỏi mọi đường xu hướng điểm. | S | `SPEC-SCORE-01` |
| `UX-DBF-05` | P1 | `DebriefDiagnosticsGrid.tsx:475-509`; `SPEC-SCORE-01` §1.1–1.4 | Thanh tiêu chí chỉ có `score/max` + 1 màu; không nói tiêu chí nghĩa là gì, trọng số, cách quy ra điểm tổng (vd làm tròn IELTS .25/.75, TOEIC ×20×10, HSKK 35/25/25/15). Người học không biết "điểm đến từ đâu". | Thêm dòng "Cách tính" có thể mở (`<details>`) dưới điểm tổng, sinh từ scorer (vd "(6+6+5+6)/4 = 5.75 → 6.0 theo quy tắc làm tròn IELTS"); mỗi tiêu chí có 1 câu mô tả neo band (bảng band descriptor trong `SPEC-SCORE-01`) và vạch đánh dấu band mục tiêu trên thanh. | M | `SPEC-SCORE-01` §1 |
| `UX-DBF-06` | P1 | `DebriefHeroCard.tsx:40-87` | `estimateRingProgressPct` trả **72%** khi không có evaluation và 70% mặc định, sàn 12%; ring luôn màu success. Vòng tròn không mang thông tin đáng tin. | Bỏ ring khi không có điểm thật; nếu giữ, ring phải biểu diễn "vị trí so với band mục tiêu" (có vạch mục tiêu) và màu trung tính; không đặt giá trị mặc định. | S | — |
| `UX-DBF-07` | P1 | `DebriefDiagnosticsGrid.tsx:512-608` | Khối "Hiệu chuẩn bởi Gemini Decision 1", "0 output tokens", "latencyMs", phân phối xác suất CEFR — thuật ngữ kỹ thuật chiếm vị trí cao trong cột chẩn đoán. | Đổi thành 1 dòng "Độ tin cậy chấm điểm: Cao/Trung bình/Thấp (X%)" gắn vào hero; chuyển chi tiết kỹ thuật xuống `<details>` "Dành cho người tò mò" ở cuối trang hoặc Settings > Diagnostics. | S | — |
| `UX-DBF-08` | P2 | `DebriefHeroCard.tsx:446-513` | Cột phải hero có thể xếp chồng tới 6 badge (TOEIC/IELTS/HSKK/TOPIK/BJT label, penalty, partial sample, CEFR, divergence) — trên mobile rất dày, cùng màu vàng/xanh. | Gom thành: dòng 1 điểm quy đổi chính thức; dòng 2 CEFR; tối đa 1 chip cảnh báo (ưu tiên: partial sample > divergence > penalty), các chip còn lại vào "Cách tính". | S | `SPEC-SCORE-01` §1.2 (nhãn "mẫu nhỏ" bắt buộc) |
| `UX-DBF-09` | P2 | `DebriefHeroCard.tsx:247-259, 609-613`; `BR-19` | "Đã xử lý N lỗi" đếm `resolvedMistakeIds` (mỗi lần xác nhận đúng), trong khi `resolved` cần 3 lần — chip nói quá mức tiến bộ. | Đổi copy: "N lỗi tiến thêm 1 bước (x/3)"; chỉ dùng "Đã sửa dứt điểm" khi `resolvedCount` vừa chạm 3 trong phiên này. | S | `BR-19` |

### 3.2. Thứ bậc thông tin & "10 giây đầu"

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-10` | **P1** | `DebriefHeroCard.tsx:357-400` (CTA ở cột trái trước) vs `:401-516` (ring ở sau); `sm:flex-row` | Trên mobile (`flex-col`), 2 nút lớn "Luyện nói lại tất cả…" và "Nói lại ngay (+ Biến cố mới)" nằm **trên** điểm. Câu hỏi "tôi nói tốt cỡ nào" bị đẩy xuống. | Hero v2: điểm + 1 câu nhận xét tổng → 1 lỗi chính → 1 CTA chính (xem §4). Chỉ 1 CTA primary/màn hình. | M | — |
| `UX-DBF-11` | **P1** | `DebriefScoreCard.tsx:258-289` (thứ tự Hero → ModeSummary → Diagnostics → Coaching); `DebriefDiagnosticsGrid.tsx:635-662` | Trên mobile, "lỗi chính" (Coaching, cuối trang) xuất hiện **sau** toàn bộ danh sách self-playback mọi lượt nói. Không có "top 1–2 lỗi" tóm tắt ở trên. | Thêm khối "Lỗi chính hôm nay" (≤ 2 mục, lấy theo `occurrences`/mức nghiêm trọng) ngay dưới hero; chuyển Self-playback xuống cuối dạng accordion "Nghe lại các lượt (N)". | M | `BR-32` (1–2 lỗi cốt lõi) |
| `UX-DBF-12` | P1 | `DebriefScreen.tsx:48-76`; `DebriefHeroCard.tsx:375-384` | Có **2 primary CTA** cạnh tranh (`Phiên mới` solid ở header + `Luyện nói lại tất cả` solid ở hero); "Về trang chủ" và "Phiên mới" làm **cùng một việc** (`handleNavigate('home')` dòng 51 và 71). | Header chỉ giữ icon "Đóng/Về trang chủ" (secondary); "Phiên mới" bỏ hoặc trỏ vào Next Best Action thực sự. Một nút primary duy nhất trong hero. | S | — |
| `UX-DBF-13` | P1 | Không có tham chiếu `buildDailySpeakingPlan` trong `src/ui/components/debrief/*`; planner chỉ ở `HomeSpeakingHub.tsx:140` | Câu hỏi "tiếp theo làm gì" chỉ được trả lời bằng các nút rời rạc (Retry tất cả, Nói lại + biến cố, Sổ cụm từ, Tiến độ). Planner đã có thứ tự ưu tiên SRS → cụm câu → kỹ năng yếu (`DailySpeakingPlanner.ts:240-330`) nhưng không được tái dùng. | Thêm khối **Next Best Action** trong Debrief: tái dùng `buildDailySpeakingPlan` + ngữ cảnh phiên vừa xong (xem §4.3). | M | `BR-18` |
| `UX-DBF-14` | P2 | `DebriefScoreCard.tsx:90-107`; `vi.json:314` | Phiên rỗng: hiển thị mã `LL-EVAL-505` trong copy cho người học, không có hướng dẫn hay CTA trong thẻ. | Copy thân thiện: "Mình chưa nghe thấy lượt nói nào — kiểm tra micro hoặc thử giữ nút nói lâu hơn" + CTA "Thử lại tình huống này" + link "Kiểm tra micro". Mã lỗi để trong `<details>`/diagnostics. | S | `SPEC-ERR-01`, `BR-15` |
| `UX-DBF-15` | P2 | `DebriefHeroCard.tsx:519-590` | 3 KPI (thời gian nói, tốc độ, từ đệm) có trọng lượng thị giác ngang điểm tổng; từ đệm là "—" khi fallback mà không giải thích. | Hạ KPI xuống hàng "Chỉ số nói" nhỏ hơn; tooltip/caption cho "—" ("Cần chấm audio để đếm từ đệm theo ngữ cảnh"). | S | `SPEC-SCORE-01` §2.2–2.3 |

### 3.3. Trải nghiệm chờ evaluator & lỗi 429

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-16` | **P0** | `DebriefScoreCard.tsx:42-85` (bước 0 luôn `CheckCircle2`, bước 1–2 cùng quay); `RestClient.ts:14` (`EVALUATE_TIMEOUT_MS = 45_000`), retry timeout 1 lần (`RestClient.ts` ~`:866-868`), fallback tối đa 3 model (`evaluationRunner.ts:131-136`); `DebriefScreen.tsx:18-23, 50, 60, 70` | Checklist **không phản ánh tiến trình thật**; bước "Phân tích phát âm từ Audio" vẫn hiện cả khi không có clip. Thời gian chờ có thể ~90s+ (45s × 2 lần thử, chưa tính model dự phòng), không có đồng hồ, không có nút hủy, mọi nút điều hướng bị disable → người học tưởng app treo. | (a) Tiến trình theo sự kiện thật (chuẩn bị clip → gửi → nhận → chấm điểm → lưu); (b) hiển thị thời gian đã chờ + ước lượng "thường 10–30 giây"; (c) sau 20s hiện nút **"Xem bản nhanh từ transcript"** (chủ động fallback, giữ WAV để chấm lại — đúng `BR-17`); (d) cho phép rời màn hình, phiên vẫn chấm nền; (e) dùng `AbortSignal` khi hủy (cần hỗ trợ trong `evaluateJson`). | M | `BR-16`, `BR-17`, `ADR-003`, `LL-EVAL-503` |
| `UX-DBF-17` | P1 | `vi.json:360` ("dự phòng 429/503"); `formatUiError.ts:31-34` (tiền tố `LL-…:`); `DebriefScoreCard.tsx:225-229` | Banner dùng biệt ngữ "429/503"; lỗi retry hiển thị dạng `LL-EVAL-503: …`. Người học không hiểu, không biết khi nào nên thử lại. | Copy: "Máy chấm âm thanh đang bận nên mình chấm nhanh bằng chữ. Ghi âm vẫn còn — thử chấm lại sau khoảng 1 phút." Mã lỗi để ở dòng phụ nhỏ/diagnostics. Nếu 429 do hạn mức key: gợi ý đổi key trong Key Vault. | S | `SPEC-ERR-01`, `LL-EVAL-503` |
| `UX-DBF-18` | P2 | `DebriefScoreCard.tsx:41, 125-138` | Khi chấm lại, toàn bộ Debrief cũ vẫn hiển thị với điểm giả và chỉ có spinner trên nút; không có trạng thái "đang cập nhật" trên hero/coaching. Kết thúc chấm lại thành công không có thông báo "đã cập nhật điểm từ audio". | Overlay mờ/skeleton trên hero + coaching khi `isRetrying`; toast `role="status"` "Đã chấm lại bằng audio — điểm và lỗi đã cập nhật" + highlight phần thay đổi. | S | `BR-17` |

### 3.4. Self-playback & A/B

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-19` | **P1** | `DebriefCoachingSection.tsx:167-194` (khớp chuỗi con, nếu không khớp → `audioTurns[audioTurns.length - 1]`) | A/B có thể phát **lượt cuối cùng** thay vì lượt chứa lỗi → so sánh sai, mất niềm tin. Không có cách nào biết clip nào đang phát. | Lưu `turnId` nguồn trong `extractedMistakes`/`upgradeLadder` (yêu cầu evaluator trả về chỉ số lượt) hoặc so khớp mờ có ngưỡng; nếu không chắc chắn → ẩn nút A/B thay vì đoán. Hiển thị "A: Lượt #3 của bạn → B: Mẫu". | M | `ADR-002`, `ADR-003` |
| `UX-DBF-20` | P1 | `DebriefCoachingSection.tsx:30-51, 312-335` | Vế B là `speechSynthesis` của hệ điều hành (giọng/chất lượng khác nhau theo thiết bị, có thể không có giọng `ja`/`ko`); nếu thiếu blob thì "A/B" lặng lẽ chỉ phát TTS. Không có tùy chọn phát A rồi B lặp lại, không có điều khiển tách A/B. | Nút A và B tách riêng + "Phát A→B"; báo rõ khi thiếu giọng hệ thống ("Thiết bị chưa có giọng tiếng Nhật"); cân nhắc tái dùng cache audio AI từ phiên (0 token) khi câu mẫu trùng câu AI đã nói. | M | `BR-28` (A/B), `ADR-002` |
| `UX-DBF-21` | P2 | `DebriefDiagnosticsGrid.tsx:288-444, 647-660` | Danh sách self-playback chỉ có lượt **user**, thiếu câu AI hỏi (ngữ cảnh), không gắn đánh dấu lỗi trên từng lượt; danh sách dài với phiên nhiều lượt. | Hiển thị cặp "AI hỏi → Bạn trả lời"; gắn chip lỗi/upgrade vào lượt tương ứng; cho phép lọc "Chỉ lượt có góp ý"; thu gọn mặc định. | M | — |
| `UX-DBF-22` | P2 | `DebriefDiagnosticsGrid.tsx:395-433` | Slider sóng âm `role="slider"` thiếu `aria-valuetext` (đọc "3" thay vì "0:03 / 0:12"); chỉ click (không kéo/touch-drag); mỗi item có `<audio>` riêng → nhiều player có thể phát chồng nhau. | Thêm `aria-valuetext` dạng thời gian; hỗ trợ pointer drag; dừng player khác khi một player bắt đầu (single active player). | S | — |

### 3.5. Coaching, Mistake Bank & Retry Drill

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-23` | P1 | `DebriefScoreCard.tsx:152-187` | "Luyện nói lại tất cả câu cần sửa" gom **mọi** câu natural + plusOne + corrected (không giới hạn), trong khi evaluator pronunciation chỉ nhận 8 clip (`evaluationRunner.ts:113-115`); không kiểm tra key/secure context như các nút khác. | Giới hạn drill 3–5 câu ưu tiên lỗi lặp nhiều nhất; hiện trước "Drill 4 câu · ~3 phút"; dùng chung key-guard. | S | `BR-16`, `BR-24` |
| `UX-DBF-24` | P1 | `MistakeBankPanel.tsx:82-103, 310-311` | Danh sách lỗi không sắp xếp theo "đến hạn"/mức độ; không có hành động **"Ôn tất cả lỗi đến hạn"** (planner đã có `plan-drill-mistakes` tối đa 4 lỗi, `DailySpeakingPlanner.ts:266-296`). | Thêm thanh hành động đầu panel: "N lỗi đến hạn hôm nay — Ôn ngay (~X phút)" tái dùng planner; mặc định sắp: đến hạn → open theo `occurrences` → resolved. | S | `BR-18`, `UC-07` |
| `UX-DBF-25` | P1 | `MistakeBankPanel.tsx:426-431`; `WeaknessRadarSvg.tsx:457-460` | Retry Drill từ Sổ lỗi và Radar gọi `startSession` **không truyền `track`/`targetBand`** (khác Debrief `DebriefScoreCard.tsx:157-165`) → drill có thể chạy sai cấp độ. | Truyền `track`/`targetBand` từ phiên gốc của lỗi hoặc từ `settings`; tập trung vào 1 hàm `launchRetryDrill` dùng chung. | S | — |
| `UX-DBF-26` | P2 | `MistakeBankPanel.tsx:337-338`; `DebriefCoachingSection.tsx:524-526` | Mọi nhóm lỗi dùng cùng chip vàng `--state-waiting`; nhãn "Tiến độ: x/3" + meter 3 đoạn + "Ôn lại sau N ngày" nhưng **không giải thích** cơ chế SRS (1/3/7/21 ngày, `MistakeBankManager.ts:14`) hay điều kiện 3 lần. | Chip nhóm lỗi dùng icon + nhãn (không phụ thuộc màu); tooltip/legend "Sửa đúng 3 buổi khác nhau để hoàn thành · lịch ôn 1→3→7→21 ngày". | S | `BR-19` |
| `UX-DBF-27` | P2 | `MistakeBankPanel.tsx:276-282` | Trạng thái trống (thực chất là tin tốt hoặc người mới) dùng icon `ShieldAlert` + nền vàng cảnh báo → tone sai. | Icon trung tính/tích cực, copy "Sổ lỗi sẽ tự điền sau buổi nói đầu tiên — bạn không cần ghi chép gì". | S | — |
| `UX-DBF-28` | P2 | `MistakeBankPanel.tsx:413-418` (`setDeleteError` cho lỗi thiếu key) | Thông báo thiếu API key dùng chung state `deleteError` → khó bảo trì, và hiển thị ở đầu panel xa nút vừa bấm. | Tách state `actionError` và hiển thị inline gần item; dùng hook `useKeyGuard()` chung. | S | — |
| `UX-DBF-29` | P2 | `MistakeBankPanel.tsx:441-454` | Chỉ có "Xóa" (vĩnh viễn) — không có "Đánh dấu đã nắm"/"Không phải lỗi" (evaluator có thể sai). | Thêm "Không phải lỗi (báo sai)" → ẩn và loại khỏi `BR-18` injection, có Undo 5s. | M | `BR-18`, `BR-19` |
| `UX-DBF-30` | P3 | `DebriefCoachingSection.tsx:398-433`; `vi.json:354-355` | Upgrade Ladder 3 cột trên `md`, mobile xếp 3 hộp dọc nặng; nhãn "Ăn điểm (+1 Band)" mang tính "luyện gà" thi cử. | Mobile: hiển thị dạng diff (bạn nói → bản +1) với bản tự nhiên thu gọn; nhãn "Nâng cấp +1 band". | S | — |

### 3.6. Biểu đồ tiến độ & Radar

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-31` | **P1** | `SpeakingProgressChart.tsx:302-388` (chỉ `aria-label` chung, `onMouseEnter` trên `<rect>`), `:365` | Biểu đồ cột 14 ngày: "đạt mục tiêu" chỉ phân biệt bằng **màu** (xanh lá vs xanh dương); không truy cập bàn phím/screen reader (không có bảng thay thế, rect không focus được); tooltip chỉ hover → không dùng được trên cảm ứng. | Thêm marker phi màu (dấu ✓ trên cột đạt mục tiêu hoặc pattern), `<table>` ẩn trực quan (sr-only) hoặc toggle "Xem dạng bảng", focus/tap cho từng cột. | S | `SPEC-UX-01` §5 (A11y), WCAG 1.4.1 |
| `UX-DBF-32` | P1 | `SpeakingProgressChart.tsx:391-557`; `WeaknessRadarSvg.tsx:67` | Không có biểu đồ **xu hướng điểm/tiêu chí** theo thời gian; tab tiến độ chỉ có phút nói + tốc độ. Radar là ảnh chụp tĩnh, không có so sánh với kỳ trước → không trả lời "tôi có tiến bộ không". | Thêm "Xu hướng band" (chỉ phiên `multimodal_audio`, đánh dấu khác cho fallback), và Δ radar so với 5 phiên trước (vòng ngoài mờ). | M | `SPEC-SCORE-01` |
| `UX-DBF-33` | P2 | `SpeakingProgressChart.tsx:73-75` vs `LibraryScreen.tsx:316-318`; `WeaknessRadarSvg.tsx:64` | Cùng tab: chart có bộ lọc ngôn ngữ riêng, Radar cứng theo `preferredLanguage` → hai biểu đồ cạnh nhau có thể nói về 2 ngôn ngữ khác nhau. | Nâng bộ lọc ngôn ngữ lên cấp tab, dùng chung cho chart + radar. | S | — |
| `UX-DBF-34` | P2 | `SpeakingProgressChart.tsx:444-512` | Biểu đồ tốc độ: trục Y chỉ có min/max không đơn vị, không có dải benchmark CEFR (đã có `getCefrPaceBenchmark`), tooltip hiển thị ở tiêu đề xa điểm; chấm tròn r=3 khó chạm. | Thêm dải "vùng tối ưu" theo benchmark, nhãn đơn vị, hit-area ≥ 24px, tooltip bám điểm. | S | `SPEC-SCORE-01` §2.2 |
| `UX-DBF-35` | P2 | `SpeakingProgressChart.tsx:531-532`; `evaluationRunner.ts:336` | Bảng xu hướng hiển thị từ đệm `0` cho phiên fallback (vì `fillerCount = contextualFillerCount ?? 0`), trong khi Hero hiển thị "—" → không nhất quán, số 0 bị hiểu là "không có từ đệm". | Hiển thị "—" khi `evaluationMode==='text_fallback'`; loại khỏi trung bình Δ. | S | `SPEC-SCORE-01` §2.3 |
| `UX-DBF-36` | P2 | `SpeakingProgressChart.tsx:263-285` | KPI "Ngày đạt mục tiêu" dùng icon Flame (streak), "Phiên đã ghi nhận" dùng Gauge; KPI không có so sánh kỳ trước. | Chuẩn hóa icon theo ngữ nghĩa; thêm Δ "so với 14 ngày trước". | S | — |
| `UX-DBF-37` | P3 | `WeaknessRadarSvg.tsx:41-52` | Ánh xạ trục yếu → mode (lexical → `retell`, fluency → `drill_432`) không được giải thích; nút "Luyện kỹ năng yếu nhất" không nói sẽ vào chế độ gì. | Nút: "Luyện Từ vựng · Nghe & Kể lại (~5 phút)". | S | — |

### 3.7. Động lực, streak, lịch sử, chia sẻ

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-38` | P2 | `DebriefHeroCard.tsx:604-607`; `SpeakingStreakCalculator.ts:3, 196` | Chip "Streak 0 ngày" luôn hiện kể cả khi 0; không nói phiên này có được tính cho streak hay không (ngưỡng 60s/ngày); Freeze chỉ hiện ở Home. | Hiển thị theo ngữ cảnh: "Hôm nay đã tính streak ✓ (ngày thứ N)" hoặc "Nói thêm 25 giây để giữ streak"; ẩn khi chưa từng có streak; nhắc Freeze nếu vừa dùng. | S | — |
| `UX-DBF-39` | P2 | `DebriefHeroCard.tsx:163-193` (ring/count-up giống nhau mọi phiên) | Ăn mừng chung chung, không gắn với tiến bộ thật. Thiếu khoảnh khắc "kỷ lục tốc độ", "lỗi X đã sửa dứt điểm", "đạt mục tiêu ngày". | Celebration có điều kiện, nhẹ (1 dòng + icon, tôn trọng `prefers-reduced-motion` đã có ở `:97-101`): personal best, mistake resolved 3/3, goal met. Không confetti lặp, không đếm ngược gây áp lực, không thông báo "mất streak". | S | — |
| `UX-DBF-40` | P2 | `LibraryHistoryPanel.tsx:131-197` | Lịch sử: không có Δ so với phiên trước, không lọc theo mode/track, không phân trang, ngày giờ đầy đủ dài; không có cách so sánh 2 phiên. | Nhóm theo tuần, chip Δ band (chỉ phiên chấm audio), bộ lọc mode, "Tải thêm". | M | — |
| `UX-DBF-41` | P2 | Không có chức năng share/export trong `src/ui/components/debrief/*`, `DebriefScreen.tsx` (grep `share`/`navigator.share` không có kết quả) | Không xuất/chia sẻ được kết quả buổi học (cho giáo viên/bạn học); chỉ Anki CSV cho Mistake Bank. | "Chia sẻ tóm tắt" (ảnh/văn bản: band, tiêu chí, 2 lỗi chính, KHÔNG kèm transcript mặc định, tùy chọn bật) qua `navigator.share`/tải file; không gửi qua server, không log. | M | Không log transcript (`SPEC-ERR-01`), `BR-35` local-first |
| `UX-DBF-42` | P3 | `DebriefCoachingSection.tsx:358-359` ("Đã tự động lưu vào Sổ lỗi sai để AI gài lại…") | Tone: "gài lại" nghe như bẫy; nhìn chung copy tích cực nhưng lẫn thuật ngữ (Band, CEFR, WPM/SPM/CPM, SRS) không giải thích. | Glossary nhỏ (tooltip) cho Band/CEFR/WPM/SPM/CPM/SRS; đổi "gài lại" → "nhắc lại một cách tự nhiên trong buổi sau". | S | `BR-18` |

### 3.8. Mật độ mobile, a11y chung & bảo trì

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DBF-43` | P1 | `DebriefHeroCard.tsx:592-662` (5 chip + 2 nút trong 1 dải), `:519` (3 KPI), `:374-398` (2 CTA) | Hero trên mobile có ~14 phần tử tương tác/thông tin trước khi tới phần chẩn đoán; dải "impact" chữ `text-xs`, nhiều màu. | Mobile: hero ≤ 5 phần tử (điểm, 1 câu nhận xét, lỗi chính, CTA, link "Chi tiết"); chuyển impact/streak xuống thẻ "Hôm nay" gọn. | M | — |
| `UX-DBF-44` | P2 | `RubyText.tsx:22` (`rt` = `0.7em`); dùng trong khối `text-xs` ở `DebriefCoachingSection.tsx:559-578`, `MistakeBankPanel.tsx:466-484` | Với chữ 12px, furigana ≈ 8.4px < ngưỡng tối thiểu ~11px của `SPEC-UX-01` §2. Một số chỗ gọi `RubyText` không truyền `lang` (vd `DebriefCoachingSection.tsx:404, 418, 431, 563, 574`; `MistakeBankPanel.tsx:471, 479`). | Đặt cỡ chữ tối thiểu cho dòng có ruby (`text-sm`+) hoặc `rt { font-size: max(0.6875em, 11px) }`; luôn truyền `lang`. | S | `ADR-004`, `SPEC-UX-01` §2 |
| `UX-DBF-45` | P2 | Chuỗi hardcode: `DebriefHeroCard.tsx:382, 395, 563-569, 600, 606, 611, 623-637, 650, 659`; `DebriefCoachingSection.tsx:98, 132, 149, 161, 552`; `DebriefDiagnosticsGrid.tsx:297, 330, 384, 398, 521, 533`; `MistakeBankPanel.tsx:198, 240, 282, 381-391, 415, 437`; `SpeakingProgressChart.tsx:231-430` | Trái `SPEC-UX-01` §5 (mọi chuỗi trong `locales/vi.json`); khó chỉnh tone thống nhất, khó bật `en.json`. | Chuyển toàn bộ sang `t()`; thêm lint rule cấm JSX text tiếng Việt literal. | M | `SPEC-UX-01` §5 |
| `UX-DBF-46` | P2 | `DebriefDiagnosticsGrid.tsx` 666 dòng, `DebriefHeroCard.tsx` 665, `DebriefCoachingSection.tsx` 621, `SpeakingProgressChart.tsx` 565 (comment `:60` ghi "<= 300 lines"), `MistakeBankPanel.tsx` 530 | File lớn trộn logic dữ liệu (tính Δ, replay, A/B, WAV parsing) với trình bày. Trùng lặp: 2 hàm TTS (`DebriefCoachingSection.tsx:30-51` vs `speakSampleWithBrowserTts`), logic Pin ×3 (`DebriefCoachingSection.tsx:263-285`, `DebriefModeSummary.tsx:65-84`, `DebriefScoreCard.tsx:199-210`), key-guard ×3 (`MistakeBankPanel.tsx:413`, `WeaknessRadarSvg.tsx:444`, `StudyPathPanel.tsx:186`). | Tách: `useDebriefViewModel(session)` (thuần, test được: điểm hiển thị, độ tin cậy, top lỗi, NBA), `WavWaveform` util, `TurnPlayer`, `AbCompareButton`, `useKeyGuard`, `usePinPhrase`, `launchRetryDrill` dùng chung. Mục tiêu ≤ 300 dòng/file. | L | `ADR-001` (bundle — giữ lazy-load) |
| `UX-DBF-47` | P3 | `DebriefHeroCard.tsx:136-146` | Hero đọc 11 selector store và chứa logic khởi động phiên (`handleReplayWithNewTwist` 70 dòng, `:271-353`) — component trình bày nhưng làm việc của controller. | Chuyển replay sang action trong store/session controller. | M | `BR-07` (AudioContext trong click handler — giữ `initOnUserGesture` đồng bộ khi refactor) |

---

## 4. Wireframe Debrief v2 & "Next Best Action"

### 4.1. Mobile (< 640px) — 1 cột, trả lời 3 câu hỏi trên màn hình đầu tiên

```
┌──────────────────────────────────────┐
│ ←  Kết quả buổi nói          [⋯]     │  ⋯ = Chia sẻ tóm tắt · Xuất · Chi tiết kỹ thuật
├──────────────────────────────────────┤
│ EN · Giao tiếp · Coach               │
│ "Gọi món ở nhà hàng"                 │
│                                      │
│  ┌────────┐  Band ước lượng  6.0     │ ① TÔI NÓI TỐT CỠ NÀO
│  │  6.0   │  Mục tiêu 6.5 · còn 0.5  │   (thanh vị trí có vạch mục tiêu,
│  │ ▓▓▓▓░  │  Tin cậy: Cao (audio)     │    màu trung tính, không ring giả)
│  └────────┘  [Cách tính ▾]           │
│ "Bạn giữ hội thoại trôi chảy; điểm   │
│  cần chú ý nhất là âm cuối."         │  1 câu tổng kết từ evaluator
├──────────────────────────────────────┤
│ LỖI CHÍNH HÔM NAY (2)                │ ② LỖI CHÍNH LÀ GÌ
│ 🔊 Âm cuối  ×3 lần   ●●○ 2/3          │
│   ~~I want order~~ → I'd like to     │
│   order …          [A] [B] [A→B]     │
│ 🔤 Thì động từ ×1                     │
│   ~~I go yesterday~~ → I went …      │
├──────────────────────────────────────┤
│ ▶ TIẾP THEO (≈3 phút)                │ ③ TIẾP THEO LÀM GÌ
│ ┌──────────────────────────────────┐ │
│ │ Luyện lại 3 câu có âm cuối        │ │  Next Best Action (1 primary)
│ │ [  Bắt đầu luyện ngay  ]          │ │
│ └──────────────────────────────────┘ │
│  Hoặc: Nói lại với biến cố mới ·     │  secondary text links
│        Ôn 2 lỗi đến hạn              │
├──────────────────────────────────────┤
│ Hôm nay: 8/10 phút · Streak 5 ✓      │  thẻ gọn, 1 dòng
├──────────────────────────────────────┤
│ ▸ Nâng cấp câu (+1 band) (3)         │  accordion
│ ▸ Điểm từng tiêu chí (4)             │
│ ▸ Nghe lại các lượt nói (7)          │  (AI hỏi → Bạn đáp, chip lỗi/lượt)
│ ▸ Chỉ số nói: 1:42 · 112 WPM · 4 từ đệm│
└──────────────────────────────────────┘
   [ Về trang chủ ]   (sticky đáy, safe-area)
```

**Biến thể fallback text-only** (thay khối ① và ②):
```
│ ⓘ Chưa chấm được bằng âm thanh       │
│ Máy chấm đang bận — ghi âm vẫn được   │
│ giữ. Bản nhanh từ chữ: ≈ 6.0 (tin cậy │
│ thấp) hoặc "—" nếu không có Decision  │
│ [ Chấm lại bằng audio ]               │
│ Lỗi & nâng cấp câu sẽ có sau khi chấm │
│ bằng audio.                           │
```

**Trạng thái chờ evaluator:**
```
│ Đang chấm buổi nói…   0:18           │
│ ✓ Chuẩn bị 4 đoạn ghi âm (2.1 MB)     │
│ ● Gửi tới máy chấm…                   │
│ ○ Chấm tiêu chí & tìm lỗi             │
│ Thường mất 10–30 giây.               │
│ (sau 20s) [Xem bản nhanh từ chữ]      │  → fallback chủ động, giữ WAV (BR-17)
│ [Về trang chủ — chấm tiếp ở nền]      │
```

### 4.2. Desktop (> 1024px) — 2 cột

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Kết quả buổi nói · EN · "Gọi món ở nhà hàng"        [Chia sẻ] [Về trang chủ]│
├──────────────────────────────────────────┬────────────────────────────────┤
│ ① ĐIỂM                                   │ ③ TIẾP THEO (≈3 phút)          │
│  6.0 / mục tiêu 6.5   Tin cậy: Cao       │  ┌──────────────────────────┐  │
│  FC 6 ▓▓▓▓▓▓░░░ │ LR 6 ▓▓▓▓▓▓░░░        │  │ Luyện lại 3 câu âm cuối   │  │
│  GRA 5 ▓▓▓▓▓░░░░│ PR 6 ▓▓▓▓▓▓░░░        │  │ [ Bắt đầu luyện ngay ]   │  │
│  [Cách tính: (6+6+5+6)/4=5.75 → 6.0]     │  └──────────────────────────┘  │
│  "Bạn giữ hội thoại trôi chảy…"          │  Hoặc: Biến cố mới · Ôn 2 lỗi  │
├──────────────────────────────────────────┤────────────────────────────────┤
│ ② LỖI CHÍNH (2)  + Nâng cấp câu (3)      │ HÔM NAY                        │
│  [diff card + A/B + Ghim + Luyện lại]    │  8/10 phút ▓▓▓▓▓▓▓▓░░          │
│  ...                                     │  Streak 5 ✓ · Freeze 1         │
│                                          │  Kỷ lục mới: 118 WPM ★         │
├──────────────────────────────────────────┤────────────────────────────────┤
│ NGHE LẠI CÁC LƯỢT (AI → Bạn, chip lỗi)   │ CHỈ SỐ NÓI                     │
│  #1 AI: "What would you like?"           │  1:42 nói · 112 WPM (B1 tối ưu)│
│     Bạn: "I want order…"  ▶ ▁▃▅▇▅▃ 0:04  │  4 từ đệm (−2 vs 5 buổi)       │
│  ...                                     │ ▸ Chi tiết kỹ thuật (Decision)  │
└──────────────────────────────────────────┴────────────────────────────────┘
```

### 4.3. Next Best Action (NBA) — luồng quyết định

Tái dùng `buildDailySpeakingPlan` (`DailySpeakingPlanner.ts:130`) + ngữ cảnh phiên vừa xong. Chỉ **1** đề xuất primary, tối đa 2 phương án phụ.

```
Debrief sẵn sàng
   │
   ├─ evaluationMode = text_fallback & còn WAV? ──yes──▶ NBA = "Chấm lại bằng audio"
   │                                                    (phụ: "Luyện lại tình huống")
   ├─ emptySession? ──yes──▶ NBA = "Kiểm tra micro & thử lại"
   │
   ├─ Phiên này có extractedMistakes (audio)? ──yes──▶ NBA = Retry Drill 3–5 câu
   │      (ưu tiên lỗi occurrences cao / phonological → mode pronunciation,
   │       còn lại → coach; truyền track/targetBand/targetMistakeIds)
   │
   ├─ Có lỗi SRS đến hạn (plan.dueMistakesCount > 0)? ──yes──▶ NBA = "Ôn N lỗi đến hạn"
   │
   ├─ Hôm nay chưa đạt mục tiêu phút? ──yes──▶ NBA = "Nói lại với biến cố mới (~X phút để đạt mục tiêu)"
   │
   ├─ Radar eligible & weakestAxis? ──yes──▶ NBA = "Luyện <trục yếu> · <mode>"
   │
   └─ else ──▶ NBA = plan.primary (bài tiếp theo trong Study Path) hoặc "Nghỉ ngơi — hôm nay đủ rồi ✓"
```

Nguyên tắc: hiển thị thời lượng ước tính; không ép tiếp tục khi đã đạt mục tiêu ngày (chống "nghiện giả tạo"); CTA khởi động phiên vẫn gọi `initOnUserGesture()` đồng bộ trong click handler (`ADR-002`, `BR-07`).

---

## 5. Khung chỉ số tiến độ & biểu đồ đề xuất

### 5.1. Phân tầng chỉ số
| Tầng | Câu hỏi người học | Chỉ số | Nguồn | Quy tắc hiển thị |
| :--- | :--- | :--- | :--- | :--- |
| **Thói quen (Effort)** | "Tôi có luyện đều không?" | Phút nói thực/ngày, ngày đạt mục tiêu/14, streak (≥60s), Freeze | `SpeakingStreakCalculator` | Luôn hiện; không dùng ngôn ngữ mất mát |
| **Lưu loát (Fluency)** | "Tôi nói trôi hơn chưa?" | WPM/SPM/CPM theo ngôn ngữ (không gộp đơn vị), từ đệm/phút | `SPEC-SCORE-01` §2.2–2.3 | Ẩn khi `activeSpeakingSec < 6`; từ đệm chỉ từ phiên audio |
| **Chất lượng (Proficiency)** | "Điểm tôi có lên không?" | Band/điểm quy đổi, 4 tiêu chí (hoặc 5 Task TOEIC), CEFR | Evaluator + ExamScorer | **Chỉ phiên `multimodal_audio`** trên đường xu hướng; fallback = điểm rỗng/mờ, chú thích riêng |
| **Sửa lỗi (Accuracy loop)** | "Lỗi cũ đã hết chưa?" | Lỗi open / đến hạn / resolved, tỉ lệ resolved 30 ngày, lỗi tái phát | `MistakeBankManager` | Hiển thị thanh "open → resolved" theo nhóm lỗi |
| **Lộ trình (Path)** | "Tôi đang ở đâu?" | Bài Study Path hoàn thành / tổng | `StudyPathPanel.tsx:147-156` | Progress bar có `role="progressbar"` (đã có) |

### 5.2. Biểu đồ
| Biểu đồ | Loại | Empty / ít dữ liệu | A11y bắt buộc |
| :--- | :--- | :--- | :--- |
| Phút nói 14 ngày | Cột + đường mục tiêu nét đứt | < 1 phiên: khung xám + CTA; luôn hiện 14 cột 0 | Marker phi màu cho ngày đạt mục tiêu (✓ trên cột), `<table>` sr-only, cột focus được, tooltip tap |
| Xu hướng band (mới) | Đường bậc (step) theo phiên audio, vạch band mục tiêu | < 3 phiên audio: hiển thị các điểm rời + "Cần thêm N phiên để thấy xu hướng" | Bảng thay thế, điểm fallback hiển thị bằng hình rỗng (○) + chú giải chữ |
| Tốc độ nói | Đường + dải tối ưu CEFR | Đơn vị hỗn hợp: yêu cầu chọn ngôn ngữ (đã có `:434-441`) | Nhãn đơn vị trục Y, hit-area ≥ 24px |
| Radar 4 trục | Radar + đa giác kỳ trước mờ | < 3 phiên: placeholder + tiến độ mở khóa (đã có `:138-266`) | Bảng số liệu (đã có `:367-411`), trục yếu nhất đánh dấu bằng chữ + hình (không chỉ màu) |
| Vòng đời lỗi | Thanh xếp chồng open/đến hạn/resolved theo nhóm | 0 lỗi: thông điệp tích cực | Nhãn số trên từng đoạn |

Quy ước màu: `--state-success` chỉ cho kết quả **đã xác nhận** (đạt mục tiêu, resolved, audio-graded); ước lượng/fallback dùng `--text-secondary`/viền nét đứt; mọi khác biệt màu phải đi kèm icon/nhãn (WCAG 1.4.1).

---

## 6. Rủi ro

| Rủi ro | Ảnh hưởng | Giảm thiểu |
| :--- | :--- | :--- |
| Ẩn điểm khi fallback làm người học thấy "mất kết quả" | Giảm hài lòng | Vẫn hiện thời gian nói, tốc độ, transcript; CTA chấm lại nổi bật; tuân `BR-17` "không bao giờ mất kết quả" |
| Tiến trình chờ thật cần sự kiện từ `RestClient`/runner | Tăng độ phức tạp state | Chỉ phát 4–5 mốc thô; không log nội dung/transcript (`SPEC-ERR-01`) |
| Hủy chấm/"chấm nền" khi rời màn hình | Race condition với `seqAtStart` | Tái dùng guard `isStale()` (`evaluationRunner.ts:74`); không cho bắt đầu phiên mới khi còn chấm nền, hoặc hủy rõ ràng |
| Gắn `turnId` vào lỗi/upgrade đòi đổi `responseSchema` evaluator | Đổi contract | Cập nhật `SPEC-API-01`/schema + CHANGELOG; giữ tương thích bản ghi cũ (A/B ẩn khi thiếu `turnId`) |
| Thêm biểu đồ xu hướng band, share | Tăng bundle | Lazy-load trong tab Tiến độ (đã có `LibraryScreen.tsx:12-14`), SVG thuần, giữ `< 180KB` gzip (`ADR-001`) |
| Chia sẻ kết quả rò rỉ transcript | Quyền riêng tư | Mặc định không kèm transcript, xử lý hoàn toàn client-side, không qua `/api/sync` |
| Refactor file lớn làm vỡ `initOnUserGesture` đồng bộ | Mất âm trên iOS Safari | Test E2E WebKit cho mọi CTA khởi động phiên từ Debrief |
| Ăn mừng/streak quá đà | Động lực ngoại sinh, áp lực | Không thông báo "sắp mất streak", không confetti lặp, cho tắt celebration trong Settings |

---

## 7. Cần xác minh bằng mắt / thiết bị thật

1. Mobile 360–390px: chiều cao hero thực tế (số lần cuộn để tới "Lỗi trích xuất") với phiên 6–10 lượt; kiểm tra `max-sm:pb-24` của `DebriefScreen.tsx:34` có đè thanh điều hướng đáy không.
2. Thời gian chờ evaluator thực tế (p50/p95) với 5 clip trên 4G; hành vi khi 429 xảy ra ở lần thử 2 (tổng thời gian trước khi rơi fallback).
3. `startSession` gọi trực tiếp từ trạng thái `Debrief` (Retry Drill `DebriefScoreCard.tsx:157`, Replay `DebriefHeroCard.tsx:292`) không qua `resetToIdle()` — xác nhận chuyển trạng thái/PWA banner (`BR-31`) đúng.
4. A/B trên iOS Safari/WKWebView: `new Audio(blobURL)` + `speechSynthesis` nối tiếp có bị chặn autoplay sau `onended` không; có giọng `ja-JP`/`ko-KR`/`zh-CN` trên Android WebView không.
5. Furigana trong thẻ lỗi (`text-xs`) trên màn hình nhỏ: cỡ `rt` thực tế và chồng dòng.
6. Contrast thực tế của chip `--state-waiting` trên `--tint-wait-bg` và chữ `text-[11px]` ở Light mode.
7. VoiceOver/TalkBack: thứ tự đọc Debrief, slider sóng âm, biểu đồ cột (hiện chỉ đọc 1 `aria-label`), checklist `role="status"` có đọc lặp không.
8. Nhiều player `<audio>` cùng phát chồng nhau trong danh sách self-playback.
9. Phiên cũ đã bị FIFO dọn WAV (`BR-25`) mở lại từ Lịch sử: xác nhận không có cảnh báo fallback (UX-DBF-03).
10. Hành vi streak quanh nửa đêm/múi giờ (`toLocalDateKey`) khi phiên kéo qua 00:00.
