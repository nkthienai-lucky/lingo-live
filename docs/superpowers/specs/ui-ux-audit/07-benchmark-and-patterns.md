# 07 — Benchmark UX & Pattern đề xuất cho LingoLive

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `UX-AUDIT-07` |
| **Loại** | Báo cáo nghiên cứu (đầu vào cho spec nâng cấp UI/UX) |
| **Ngày** | `2026-12-09` |
| **Phạm vi** | Speak, ELSA Speak, Duolingo Max (Video Call / Roleplay), Praktika, Talkpal, Gemini Live, ChatGPT Voice, LingQ, Language Reactor, Anki/FSRS, nguyên tắc voice UI & A11y |
| **Tài liệu nền đã đọc** | `docs/01-product-prd.md` (`DOC-01`), `docs/03-ux-and-wireframes.md` (`DOC-03`), `docs/specs/ui-ux-spec.md` (`SPEC-UX-01`) |

> **Quy ước độ tin cậy**: Mỗi nhận định về đối thủ đều gắn mã nguồn `[Sx]` (xem §6). **(NCC)** = nguồn do chính nhà cung cấp viết (marketing / help center). **(chưa xác minh)** = nguồn mâu thuẫn, chỉ có 1 nguồn thứ cấp, hoặc không tìm được nguồn — không dùng làm căn cứ ra quyết định khi chưa kiểm chứng trực tiếp trên app.

---

## 1. Tóm tắt điều hành

1. **Rào cản lớn nhất của LingoLive là BYOK trước lần nói đầu tiên**: đối thủ (Duolingo Video Call: 1 nút "call" [S5]; Speak: "nói ngay từ bài đầu" (NCC) [S1]) không bắt người dùng làm gì trước khi mở miệng. LingoLive nên cho **"nói thử không cần key"** (Warm-up + tự thu/nghe lại giọng, chạy 100% local) rồi mới mời nhập key.
2. **Thể hiện trạng thái Nghe / Nghĩ / Nói phải tách biệt, không chỉ bằng màu**: hướng dẫn voice UI nhấn mạnh "im lặng không trung lập" [S20], các hệ thống lớn dùng tín hiệu riêng cho *thinking* [S20]. Spec hiện tại thiếu trạng thái hiển thị riêng cho `WaitingAI`.
3. **Sửa lỗi theo "núm vặn" theo mode**: Duolingo cố ý **không sửa** trong Video Call [S5]; Praktika đưa mẹo **sau mỗi lượt, không ngắt mạch** (NCC) [S6]; Speak sửa phát âm **real-time + bắt nói lại** trong Tutor Lesson [S3]. Nghiên cứu SLA: elicitation tạo uptake cao hơn recast nhưng không chắc chuyển thành kết quả kiểm tra [S22]. → Roleplay: recast ngầm + Debrief; Coach: prompt/bắt nói lại; Exam: im lặng tuyệt đối.
4. **BYOK là điểm khác biệt nhưng có "nợ minh bạch"**: Free tier Gemini API thuộc "Unpaid Services" — Google **có thể dùng nội dung để cải thiện sản phẩm và có human reviewer** (trừ EEA/CH/UK) [S16]. Claim "100% riêng tư" phải được viết lại trung thực, và UI phải giải thích chi phí theo **phút nói** (25 token/giây audio, có nguồn ghi 32) [S17] thay vì TPM thô.
5. **Gamification lành mạnh**: Speak có **toggle tắt Leagues** [S4]; Duolingo bị liệt kê dark pattern vì **trả tiền sửa streak** [S9]. LingoLive không có tài khoản bắt buộc → nên dùng **mục tiêu "phút nói chủ động / tuần"** khoan dung, không league, không thông báo đánh vào nỗi sợ mất.
6. **Hai lỗi kỹ thuật-UX trong spec hiện tại**: `navigator.vibrate(15)` **không chạy trên iOS Safari/mọi trình duyệt iOS** [S25]; tai nghe Bluetooth chuyển sang HFP làm mic xuống **narrowband/mono chất lượng điện thoại** [S26] → ảnh hưởng trực tiếp chấm phát âm.
7. **SRS cho lỗi nói là khoảng trống thị trường**: Speak có Smart Review dùng spaced repetition [S3]; LingoLive đã có Mistake Bank + tự gài lỗi vào phiên sau — chỉ cần thêm **lịch đến hạn** (Leitner/FSRS-lite) là thành điểm khác biệt hiếm có cho *lỗi nói* (không chỉ thẻ từ).

---

## 2. Bảng so sánh sản phẩm × trục UX

Ký hiệu: ✅ có (đã xác minh) · ◐ có một phần / nguồn NCC · ❓ chưa xác minh · — không thấy nguồn.

| Sản phẩm | Onboarding & time-to-first-speech | Hiển thị Nghe/Nghĩ/Nói | Sửa lỗi trong hội thoại | Scoring / giải thích | Gamification | Ôn tập (SRS) | Luyện thi | Ngôn ngữ mẹ đẻ / phiên âm | Riêng tư / chi phí |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Speak** | ◐ "Nói từ bài đầu" (NCC) [S1]; onboarding dạng hội thoại với AI tutor rồi soft paywall [S2] | ❓ | ✅ Tutor Lesson: phát hiện lỗi âm (vd "ch") real-time, bắt thử lại [S3]; Roleplay: không rõ inline hay sau [S3] | ◐ "real-time feedback on pronunciation and phrasing" (NCC) [S1]; ❓ màn điểm | ✅ Leagues 10 bậc, nhóm ≤30, reset tuần, **có toggle tắt** [S4] | ✅ Smart Review theo dõi lỗi mọi bài, spaced repetition (LLM-driven) [S3] | — | ❓ | Thuê bao; AI Tutor Calls 8–10 phút ở gói Premium Plus (theo [S30], không mở được để kiểm tra — chưa xác minh) |
| **ELSA Speak** | ❓ | — | Theo từng âm vị trong bài drill [S7] | ✅ Tô màu âm/âm tiết/từ (xanh = đúng; vàng/hổ phách = cần cải thiện; đỏ = sai — **các review mô tả không thống nhất**) [S7][S8]; điểm 0–100 (review) [S8] | — | — | ❓ IELTS mock/estimated band trong Speech Analyzer — trang NCC ghi "coming soon", review khác nói không có band [S27] | ❓ | Thuê bao năm |
| **Duolingo Max** | ✅ Nút call trên node path, có **Skip** để làm sau [S5] | ✅ Mặt Lily chiếm màn hình, miệng chuyển động khi nói; có khoảng dừng "suy nghĩ" giả lập tự nhiên [S5] | ✅ **Không sửa ngữ pháp trong cuộc gọi, không phạt lỗi** [S5]; người học có thể xin nhắc lại / nói chậm bằng lời [S5] | ✅ Transcript sau cuộc gọi; Lily nhớ các cuộc gọi trước [S10]; Explain My Answer miễn phí từ 1/1/2026 [S10] | ✅ Streak + Streak Freeze dựa trên loss aversion [S11]; **trả tiền sửa streak** bị Deceptive Patterns liệt kê [S9]; Leagues tắt được qua "Make my profile public" [S12] | — (không xác minh) | — | — | Thuê bao |
| **Praktika** | ❓ | ◐ Avatar AI [S6] | ◐ "Sau mỗi phản hồi có mẹo và sửa nhẹ, không ngắt mạch" (NCC) [S6] | ◐ Phát âm, ngữ pháp, từ vựng, tốc độ, chọn từ (NCC) [S6] | — | — | — | ✅ Cài đặt cho tutor giải thích bằng tiếng mẹ đẻ [S13] | Review phàn nàn: nhận dạng sai ngôn ngữ, không nhớ giữa các buổi [S13] |
| **Talkpal** | ◐ Free 10 phút/ngày hoặc trial 14 ngày [S14] | ❓ | ◐ Review: sửa ngữ pháp đồng thời trong Call Mode [S14] | ❓ | — | — | — | ❓ | Giới hạn phút/ngày |
| **Gemini Live** | ✅ Toàn màn hình, 1 chạm | ✅ Captions nổi tùy chọn [S15]; "Tap to interrupt"; nút **mute mic** thay cho "pause" để không vô tình cắt lời AI nhưng vẫn nghe [S15] | n/a | n/a | n/a | n/a | n/a | Caption theo cài đặt hệ thống [S15] | — |
| **ChatGPT Voice** | ✅ Voice ngay trong khung chat (25/11/2025), transcript live + hình ảnh trong cùng thread; vẫn có "Separate mode" (orb) [S18] | ✅ Orb (chế độ tách riêng) [S18] | n/a | n/a | n/a | n/a | n/a | — | — |
| **LingQ** | n/a | n/a | n/a | n/a | — | ✅ Trạng thái từ: xanh dương = mới, vàng = đang học (đậm/nhạt theo mức), trắng = đã biết; lật trang có thể tự đánh dấu "known" (LingQ 7 thêm tùy chọn tắt) [S19] | n/a | Tra từ trong ngữ cảnh | — |
| **Language Reactor** | n/a | n/a | n/a | n/a | — | ◐ Lưu từ, xuất Anki ở bản Pro [S21] | n/a | ✅ Phụ đề kép + click/hover tra từ [S21] | — |
| **Anki / FSRS** | n/a | n/a | n/a | n/a | — | ✅ "Desired retention" (gợi ý 0.90) — càng cao càng nhiều lượt ôn; workload tối thiểu ở mức trung gian [S23][S24] | n/a | n/a | Local-first |
| **LingoLive (hiện trạng spec)** | ✗ Cần key trước khi nói (Key Vault) | ◐ Sóng đỏ/xanh, `Silence Nudge` 4.5s; **thiếu trạng thái "AI đang nghĩ" riêng** | ◐ Coach mode sửa từng lượt; Roleplay chưa định nghĩa kiểu sửa | ✅ Band + 4 tiêu chí + Upgrade Ladder + Self-Playback WAV | — | ◐ Mistake Bank, gài 1–2 lỗi, `resolved` sau 3 lần đúng (chưa có lịch đến hạn) | ✅ Exam Sim TOEIC/IELTS/HSKK/TOPIK/BJT, khóa VAD, Prep/Speak timer | ✅ UI tiếng Việt, Pinyin, Furigana `<ruby>`, Romanization | ✅ BYOK, local-first, zero telemetry — **nhưng chưa nói rõ chính sách dữ liệu free tier của Google** |

---

## 3. Pattern nên áp dụng (xếp theo Giá trị ÷ Công sức)

Thang Giá trị: **Cao / TB / Thấp**. Công sức: **S** (≤1 ngày, chỉ UI/copy), **M** (2–5 ngày, chạm logic), **L** (>1 tuần hoặc native). Cột "Tương thích ràng buộc" xét: < 180KB gzip, không webfont CJK, local-first, các invariant trong `AGENTS.md`.

| ID | Pattern | Nguồn | Áp vào màn LingoLive | Giá trị | Công sức | Tương thích ràng buộc |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UX-BM-01** | **Trạng thái 4 pha có nhãn chữ + hình dạng + màu**: *Đang nghe* (sóng theo RMS), *Đang nghĩ* (chuyển động kiểu progress, không dao động theo âm), *AI đang nói*, *Tạm khóa mic*. Không phụ thuộc màu (WCAG 1.4.1). Tôn trọng `prefers-reduced-motion`. | Tín hiệu riêng cho listening/thinking/responding; "silence isn't neutral" [S20]; Meta: phản hồi tiếp nhận giảm cảm nhận độ trễ [S20] | `WaveformStage`, `MicPttControl` (thêm state hiển thị cho `WaitingAI`) | Cao | S | ✅ CSS/SVG thuần, 0 KB thư viện |
| **UX-BM-02** | **"Nói thử không cần key" (time-to-first-speech < 30s)**: Home lần đầu mở → Warm-up Cue Card + `speechSynthesis` đọc mẫu + thu & nghe lại giọng mình (local), sau đó mới hiện CTA "Thêm Gemini key để nói với AI". | Duolingo: 1 nút call + Skip [S5]; Speak: nói từ bài đầu (NCC) [S1]; review UX: placement test làm tăng ma sát cho người mới [S2] | `QuickSetupBar` (Empty), `WarmupCard`, `ShadowingStage` | Cao | M | ✅ Không cần mạng; phải tuân `BR-07` (thu WAV chỉ khi mic gate mở & `!isPlaying()`); AudioContext tạo đồng bộ trong click |
| **UX-BM-03** | **Núm vặn sửa lỗi theo mode**: *Roleplay* = recast ngầm (AI nhắc lại dạng đúng trong câu trả lời) + toàn bộ ghi vào Debrief; *Coach* = elicitation/bắt nói lại 1 lần; *Exam* = 0 sửa trong phiên. Cho người dùng chọn "Mức sửa: Không / Nhẹ / Kỹ". | Duolingo không sửa trong call [S5]; Praktika sửa sau mỗi lượt không ngắt (NCC) [S6]; Speak bắt thử lại [S3]; Loewen & Philp: elicitation uptake 83.1% vs recast 59.6% nhưng không chắc vào post-test [S22] | Setup mode, `systemInstruction` template, `TranscriptPane` | Cao | S–M | ✅ Chỉ prompt + 1 setting; Exam giữ `BR-05` |
| **UX-BM-04** | **Chip lỗi không chặn trên transcript**: sau khi lượt user kết thúc, câu của user hiện chấm/gạch chân nhỏ ở cụm nghi lỗi; chạm mới mở giải thích (Việt). Không popup, không âm thanh. | Praktika "tips after each response" (NCC) [S6]; LingQ tô trạng thái từ trong ngữ cảnh [S19] | `TranscriptPane` (mức "Chạm từ"), `WordLookupModal` | Cao | M | ✅ React thuần; dùng `outputTranscription`/hint text hiện có; không gọi REST thêm trong phiên (giữ TPM) |
| **UX-BM-05** | **Scoring có bằng chứng**: mỗi tiêu chí trong Debrief kèm (a) 1 câu trích của chính user, (b) nút ▶ nghe đúng clip lượt đó, (c) 1 mẹo hành động; nhãn rõ "Ước lượng bởi AI, không phải điểm chính thức" và độ tin cậy thấp hơn khi `text_fallback`. | ELSA: mỗi khu vực có điểm + tip (NCC, chưa xác minh trạng thái phát hành) [S27]; ELSA tô màu theo âm [S7][S8] | `DebriefScoreCard`, Self-Playback | Cao | M | ✅ Dữ liệu đã có trong JSON evaluator; không thêm request |
| **UX-BM-06** | **Lịch ôn Mistake Bank (Leitner/FSRS-lite)**: mỗi lỗi có `dueAt`; Home hiển thị "Đến hạn hôm nay: 2 lỗi"; đúng → giãn khoảng, sai → rút ngắn; vẫn giữ quy tắc 3 lần đúng → `resolved`. Không cần hiển thị "retention" cho người mới. | Speak Smart Review dùng spaced repetition cho lỗi [S3]; FSRS desired retention 0.90, trade-off workload [S23][S24] | Home ("Hôm nay ôn lại"), `MistakeBankPanel`, auto-injection `FR-07` | Cao | M | ✅ Thuật toán vài chục dòng tự viết; **chưa xác minh** kích thước thư viện `ts-fsrs` — nếu dùng phải lazy-load |
| **UX-BM-07** | **Chi phí theo "phút nói" thay vì token**: thanh TPM hiển thị kèm "≈ X phút nói còn lại trong phút này" và, ở Settings, bảng ước tính "1 phiên 10 phút ≈ N token". Dùng hằng số tra từ cấu hình, ghi rõ nguồn và ngày. | Gemini: 25 token/giây audio (có nguồn ghi 32), input bị tính trong suốt thời gian Live đang nghe [S17] | `TpmGuardMeter`, `KeyVaultModal`, Settings | Cao | S | ✅ Thuần tính toán; hằng số **không hardcode cứng** — để trong config để cập nhật khi giá đổi |
| **UX-BM-08** | **Minh bạch dữ liệu BYOK**: màn "Dữ liệu của bạn đi đâu" 3 dòng: (1) lịch sử/lỗi/WAV ở máy; (2) giọng nói & transcript đi thẳng tới Google; (3) **free tier: Google có thể dùng nội dung để cải thiện sản phẩm, có thể có người duyệt** (paid tier thì không; EEA/CH/UK áp điều khoản paid) + link điều khoản. | Gemini API Additional Terms & logs policy [S16] | Onboarding Key, `KeyVaultModal`, Settings → Riêng tư | Cao | S | ✅ Chỉ copy; tránh claim sai "100% riêng tư" trong PRD §1 |
| **UX-BM-09** | **Mute mic ≠ Dừng phiên**: nút "Tắt mic" giữ AI tiếp tục nói (chống tạp âm cắt lời), tách khỏi "Tạm dừng" và "Kết thúc". Hành vi "chạm vào sân khấu để ngắt AI" cho Hands-Free. | Gemini Live chuyển pause → mute mic, thêm "Tap to interrupt" [S15] | `MicPttControl`, `WaveformStage` | TB–Cao | S | ✅ Map sang `audioStreamEnd`/gate mic hiện có; ngắt AI = flush queue như barge-in (`FR-03`) |
| **UX-BM-10** | **Haptics đúng nền tảng**: Web dùng `navigator.vibrate` chỉ khi có (Android); iOS PWA không có rung → bù bằng tín hiệu hình + earcon ngắn tùy chọn; Capacitor dùng haptics native. | iOS Safari/WebKit không hỗ trợ Vibration API [S25] | `MicPttControl` (spec ghi `navigator.vibrate(15)`) | TB | S | ✅ Feature-detect; earcon tạo bằng WebAudio oscillator (0 file) — **không phát trong lúc thu WAV** để không lẫn vào clip |
| **UX-BM-11** | **Cảnh báo tai nghe Bluetooth khi chấm phát âm**: phát hiện thiết bị input là BT (qua label `enumerateDevices` nếu có / native plugin) → gợi ý "Dùng mic điện thoại + tai nghe để chấm phát âm chính xác hơn". | HFP: mono, narrowband, chất lượng điện thoại cho cả mic [S26] | Pre-session check, `DebriefScoreCard` (ghi chú độ tin cậy Phát âm) | TB–Cao | M (web) / L (native) | ✅ Web chỉ heuristic theo label (chưa xác minh độ tin cậy trên Safari); native qua `LingoAudioPlugin` (`FR-18`) |
| **UX-BM-12** | **Scaffold tiếng mẹ đẻ có thể vặn nhỏ dần**: A0 = gợi ý & giải thích tiếng Việt trên UI; B1+ mặc định ẩn tiếng Việt, chạm để hiện. AI audio luôn thuần ngôn ngữ đích (`BR-08`). | Praktika: setting cho tutor giải thích bằng tiếng mẹ đẻ [S13]; Language Reactor phụ đề kép [S21] | `TranscriptPane` (4 mức), `HintRescueSheet`, Setup | TB–Cao | S | ✅ Dùng mức transcript hiện có; Vietnamese chỉ ở UI text |
| **UX-BM-13** | **Trạng thái từ/cụm theo màu kiểu LingQ cho Phrasebook**: cụm mới / đang luyện / đã dùng được trong hội thoại; **không tự đánh dấu "đã biết"** khi người dùng chỉ lướt qua. | LingQ blue/yellow/known; tự chuyển known khi lật trang là điểm bị phàn nàn, LingQ 7 thêm tùy chọn tắt [S19] | `PhrasebookPanel`, `TranscriptPane` | TB | M | ✅ Thêm 1 trường status trong IndexedDB; cần migration có `VersionError` fallback (`LL-DB-601`) |
| **UX-BM-14** | **Mục tiêu tuần khoan dung thay vì streak mong manh**: "Tuần này: 18/30 phút nói chủ động", cho phép nghỉ ngày; không thông báo ép buộc. Có thể có streak *tuần*, không bán/khóa sửa streak. | Speak Leagues có opt-out [S4]; Duolingo streak dựa loss aversion & paid repair bị phê bình [S9][S11]; nghiên cứu (thứ cấp, chưa xác minh) cho thấy biết có thể sửa streak làm giảm động lực [S28] | Home, Library → Lịch sử | TB | S | ✅ Tính từ dữ liệu phiên local; khớp metric `Active Speaking Minutes` trong PRD §5 |
| **UX-BM-15** | **Voice in chat cho Roleplay trên desktop**: transcript là trục chính, sân khấu sóng âm thu nhỏ — giống ChatGPT Voice in-chat; giữ chế độ "Sân khấu" (orb) cho mobile/Exam. | ChatGPT Voice chuyển vào khung chat, vẫn giữ Separate mode [S18]; Gemini captions tùy chọn [S15] | `Live Speaking Stage` desktop | TB | M | ✅ Chỉ layout; không thêm thư viện |

**Đề xuất thứ tự triển khai**: Đợt 1 (S, giá trị cao): 01, 07, 08, 09, 10, 12, 14 → Đợt 2 (M): 02, 03, 04, 05, 06 → Đợt 3: 11, 13, 15.

---

## 4. Pattern nên tránh

| ID | Pattern tránh | Vì sao (nguồn) | Thay thế trong LingoLive |
| :--- | :--- | :--- | :--- |
| **UX-AV-01** | **Trả tiền / đánh đổi để "sửa streak"; thông báo đánh vào nỗi sợ mất streak** | Deceptive Patterns liệt kê paid streak repair [S9]; Duolingo tự nhận dùng loss aversion [S11]; Mobbin: streak "chạy bằng nỗi sợ mất" [S29] | UX-BM-14 (mục tiêu tuần khoan dung) |
| **UX-AV-02** | **League/bảng xếp hạng mặc định bật, công khai** | Duolingo chỉ tắt được gián tiếp qua quyền riêng tư hồ sơ [S12]; Speak phải thêm toggle opt-out [S4]. LingoLive không có tài khoản bắt buộc → league còn mâu thuẫn với local-first | Không làm league; nếu có so sánh thì chỉ "so với chính bạn tuần trước" |
| **UX-AV-03** | **Ngắt lời người học để sửa giữa câu trong Roleplay/Exam** | Duolingo cố ý không sửa trong Video Call [S5]; Praktika nhấn "không ngắt mạch" [S6]; persona C cần không bị cắt khi đang nghĩ (PRD) | UX-BM-03, UX-BM-04 |
| **UX-AV-04** | **Avatar 3D/video người ảo nặng** | Vi phạm ngân sách < 180KB & APK 6–12MB (`ADR-001`); review Praktika vẫn phàn nàn chất lượng nhận dạng/phát âm hơn là thiếu avatar [S13] | Sóng âm SVG + trạng thái chữ (UX-BM-01) |
| **UX-AV-05** | **Một con số điểm duy nhất, không giải thích; màu xanh/vàng/đỏ không có nhãn** | Các review ELSA mô tả bảng màu không thống nhất → người dùng khó hiểu ngưỡng [S7][S8]; WCAG 1.4.1 cấm dùng màu là kênh duy nhất | UX-BM-05 (bằng chứng + nhãn chữ + "ước lượng") |
| **UX-AV-06** | **Tự động đánh dấu "đã thuộc / đã sửa" khi người dùng chỉ lướt qua** | LingQ: lật trang tự chuyển known gây phàn nàn, phải thêm tùy chọn tắt [S19] | Giữ quy tắc `resolved` chỉ sau 3 lần **nói đúng** (`FR-07`) |
| **UX-AV-07** | **Che giấu chính sách dữ liệu của nhà cung cấp model / quảng bá "100% riêng tư" khi audio vẫn đi tới cloud** | Free tier Gemini = Unpaid Services, có thể dùng để cải thiện sản phẩm & human review [S16] | UX-BM-08 |
| **UX-AV-08** | **Placement test / form dài trước lần nói đầu tiên; chỉ có nhấn-giữ không có tap-toggle** | Placement tăng ma sát, có thể làm người mới sợ [S2]; WCAG 2.5.8 & A11y yêu cầu mục tiêu đủ lớn và thao tác thay thế [S31] | UX-BM-02; giữ Tap-to-Toggle PTT đã có trong `SPEC-UX-01 §5` |

---

## 5. Điểm khác biệt chiến lược nên đào sâu

1. **"Lỗi nói của chính bạn, quay lại đúng lúc"** — Vòng khép kín *Nói → Debrief có clip giọng mình → Mistake Bank có lịch đến hạn → AI gài lỗi vào phiên sau → resolved khi nói đúng 3 lần*. Speak có Smart Review [S3] nhưng không thấy nguồn nào cho thấy đối thủ cho **nghe lại clip lượt nói của chính mình gắn với từng lỗi**. Đây là narrative sản phẩm mạnh nhất (UX-BM-05 + 06).
2. **Exam Sim "phòng thi thật" đa kỳ thi châu Á** — TOEIC/IELTS/HSKK/TOPIK/BJT với khóa VAD, Prep/Speak timer, Scratchpad. Trong phạm vi tìm kiếm, trạng thái IELTS mock của ELSA còn mâu thuẫn [S27]; không thấy đối thủ trong benchmark có HSKK/TOPIK/BJT speaking runner (chưa xác minh toàn thị trường). Nên đầu tư màn thi giống thật (header đề, bíp, đồng hồ `tabular-nums`, chế độ "Luyện có thêm giờ" bên cạnh "Thi nghiêm ngặt").
3. **BYOK trung thực = niềm tin** — Biến điểm yếu (phải có key) thành điểm mạnh: hướng dẫn tạo key 3 bước, kiểm tra key tức thì, quy đổi **phút nói**, giải thích rõ free vs paid tier về dữ liệu [S16][S17]. Không đối thủ thuê bao nào có động lực minh bạch chi phí như vậy.
4. **Người học Việt × CJK không cần webfont** — UI tiếng Việt, AI audio thuần đích, Pinyin/Furigana `<ruby>`/Romanization trên system font. Scaffold vặn nhỏ dần theo band (UX-BM-12) là thứ Praktika chỉ có ở dạng "giải thích bằng tiếng mẹ đẻ" [S13].
5. **Siêu nhẹ, mở là nói, chạy được khi mạng kém** — Warm-up/Shadowing tự thu không cần key/mạng (UX-BM-02) vừa giảm time-to-first-speech vừa là demo giá trị local-first; Debrief text-only fallback khi `429` đã là lợi thế độ bền mà app thuê bao hiếm khi cần nói ra.

---

## 6. Danh sách nguồn

| Mã | Nguồn | Ghi chú |
| :--- | :--- | :--- |
| S1 | Speak — trang chủ: https://www.speak.com/ | NCC |
| S2 | ScreensDesign — Language learning app onboarding / Speak showcase: https://screensdesign.com/articles/language-learning-app-onboarding/ · https://screensdesign.com/showcase/speak-learn-spanish-french | Thứ cấp |
| S3 | The Neuron — Hands on with Speak's AI tutor (12/2025): https://www.theneuron.ai/explainer-articles/hands-on-with-speaks-ai-language-tutor-stop-memorizing-words-and-start-building-micro-fluency/ | Review thực hành |
| S4 | Speak Help — What are Leagues: https://help.speak.com/en/articles/12554257-what-are-leagues | NCC |
| S5 | Duolingo Blog — Video Call: https://blog.duolingo.com/video-call | NCC |
| S6 | Praktika Help — Feedback features: https://intercom.help/praktika-ai/en/articles/11684894-feedback-features | NCC |
| S7 | ELSA Blog — ELSA feedback: https://blog.elsaspeak.com/en/advantage-of-elsa-feedback · All Language Resources review: https://www.alllanguageresources.com/elsa-speak/ | NCC + review |
| S8 | Headway — ELSA review: https://makeheadway.com/blog/elsa-speak-review/ · Medium review: https://medium.com/@emmamillerw1990/elsa-speak-review-can-it-perfect-your-pronunciation-8c737d8ffdd1 | Review (bảng màu mâu thuẫn) |
| S9 | Deceptive Patterns — Duolingo paid streak repair: https://deceptive.design/articles/when-a-user-uses-duolingo-on-a-series-of-consecutive-days-this-is-called-a-streak-if-users-miss-a-day-they-can-pay-to-repair-it | Thứ cấp |
| S10 | Duolingo Blog — Duolingo Max: https://blog.duolingo.com/duolingo-max · Explain My Answer now free: https://blog.duolingo.com/explain-my-answer-now-free | NCC |
| S11 | Duolingo Blog — How the streak builds habit: https://blog.duolingo.com/how-duolingo-streak-builds-habit | NCC |
| S12 | Duolingo Blog — Leagues/leaderboards: https://blog.duolingo.com/duolingo-leagues-leaderboards/ | NCC (có thể cũ) |
| S13 | Praktika — App Store: https://apps.apple.com/us/app/-/id1624701477 · Trustpilot: https://www.trustpilot.com/review/praktika.ai?page=4 | NCC + review người dùng |
| S14 | Talkpal — Google Play: https://play.google.com/store/apps/details?id=ai.talkpal · App Store: https://apps.apple.com/us/app/talkpal-ai/id6468219825 | NCC + review |
| S15 | 9to5Google — Gemini Live captions: https://9to5google.com/2025/06/25/gemini-live-captions/ · Gemini Live mute: https://9to5google.com/2025/12/12/gemini-live-mute/ · Android Authority redesign teardown: https://androidauthority.com/gemini-live-redesign-apk-teardown-3721755 | Báo công nghệ; tính năng teardown chưa phát hành |
| S16 | Google — Gemini API Additional Terms: https://ai.google.dev/terms · archive 09/2025: https://ai.google.dev/gemini-api/terms-archive/terms_09_25_25 · Data logging & sharing: https://ai.google.dev/gemini-api/docs/logs-policy | Chính thức; cần đọc lại bản hiện hành trước khi viết copy |
| S17 | Google — Gemini API pricing: https://ai.google.dev/gemini-api/docs/pricing · Forum "Live API pricing – audio tokens/second": https://discuss.ai.google.dev/t/live-api-pricing-audio-tokens-second-silent-audio/92653 | 25 vs 32 token/s mâu thuẫn |
| S18 | Engadget — ChatGPT Voice in chat: https://www.engadget.com/ai/now-you-can-use-chatgpt-voice-without-leaving-your-chat-195000538.html · OpenAI Help Voice Mode FAQ: https://help.openai.com/en/articles/8400625-voice-mode-faq | |
| S19 | LingQ forum new learner guide: https://forum.lingq.com/t/new-learner-guide/8719 · status update: https://forum.lingq.com/t/visible-lingq-status-update/3644 · LingQ 7: https://www.lingq.com/blog/lingq-7/ | Forum + blog NCC |
| S20 | Salesforce — Designing trust in Agentforce Voice: https://www.salesforce.com/blog/design-trust-agentforce-voice/ · Meta — Voice technology design: https://developers.meta.com/horizon/design/voice-technology/ | Hướng dẫn thiết kế |
| S21 | Language Reactor — Chrome Web Store: https://chromewebstore.google.com/detail/language-reactor/hoombieeljmmljlkjmnheibnpciblicm | NCC |
| S22 | Lyster & Saito (2010), SSLA: https://www.cambridge.org/core/product/4999EE1C8379B2BF026B148EAF373CA1 · Tóm tắt Loewen & Philp (2006) trong SALT (Columbia): https://journals.library.columbia.edu/index.php/SALT/article/download/1367/429/3467 | Số liệu 83.1%/59.6% qua nguồn thứ cấp |
| S23 | Anki Manual — Deck options (FSRS): https://docs.ankiweb.net/deck-options.html · Anki FAQ: https://faqs.ankiweb.net/what-spaced-repetition-algorithm | Chính thức |
| S24 | FSRS4Anki wiki — The optimal retention: https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention | |
| S25 | Can I use — Vibration API: https://caniuse.com/vibration · W3C implementation report: https://w3c.github.io/vibration/reports/implementation.html · MDN: https://developer.mozilla.org/docs/Web/API/Vibration_API | |
| S26 | Daily.co — Why Bluetooth audio quality suffers in video calls: https://www.daily.co/blog/why-bluetooth-audio-quality-suffers-in-video-calls/ · Unity Vivox Bluetooth profile comparison: https://docs.unity.com/vivox-core/developer-guide/android/bluetooth-profile-comparison | |
| S27 | ELSA — Speech Analyzer announcement: https://elsaspeak.com/?p=16114 · ELSA support Speech Analyzer: https://elsanow.freshdesk.com/en/support/solutions/articles/31000178887-coach-speech-analyzer · Bestforandroid: https://bestforandroid.com/ielts-speaking-practice-apps/ | Mâu thuẫn → chưa xác minh |
| S28 | The Decision Lab — Streak creep: https://thedecisionlab.com/fr-CA/insights/consumer-insights/streak-creep-the-perils-of-too-much-gamification | Trích nghiên cứu JCR gián tiếp — chưa xác minh |
| S29 | Mobbin — Streaks are about losing (859 streak designs): https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs.md | |
| S30 | Android Authority — Speak AI Tutor Call: https://androidauthority.com/speak-ai-tutor-call-3725246 | Không truy cập được (403); thông tin qua snippet tìm kiếm — chưa xác minh |
| S31 | W3C — Understanding SC 2.5.8 Target Size (Minimum): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html | Chính thức (24×24 CSS px AA; 44×44 là AAA 2.5.5) |

> **Giới hạn của báo cáo**: Không cài đặt/dùng thử trực tiếp các app; nhận định dựa trên nguồn công khai, nhiều nguồn là NCC hoặc review. Các mục gắn "chưa xác minh" cần kiểm tra trên app thật trước khi đưa vào spec như sự thật về đối thủ. Không có nguồn nào trong lần tìm kiếm này xác nhận chi tiết UI thể hiện trạng thái "nghĩ" của Speak/Praktika/Talkpal.
