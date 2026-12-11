# 01 — Product Requirements Document (PRD): LingoLive

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-01` |
| **Phiên bản** | `v1.3` *(UX-1.5: thêm `FR-26` Hành trình nói; trước đó `v1.2` — UX v2: viết lại câu "100% riêng tư" cho trung thực (`UX-AV-07`); thêm `FR-22..25` UI/UX v2; trước đó `v1.1`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](00-glossary-and-conventions.md) · [functional-spec.md](specs/functional-spec.md) · [qa-and-test-spec.md](specs/qa-and-test-spec.md) |

- **Sản phẩm**: LingoLive — Multi-Language AI Speaking Trainer
- **Mô hình vận hành**: Local-First, BYOK (Bring Your Own Key), Cross-Platform (Web/PWA + Mobile App + Desktop App)

---

## 1. Tầm nhìn & Định vị sản phẩm (Vision & Positioning)

**LingoLive** là ứng dụng luyện **Speaking đa ngôn ngữ** (Tiếng Anh, Tiếng Trung, Tiếng Nhật, Tiếng Hàn và mở rộng tùy biến) có độ trễ thấp, siêu nhẹ, không phụ thuộc backend thuê bao, hoạt động trực tiếp bằng API key cá nhân trên **Gemini Live API** (`Gemini 4 Live` / `gemini-3.8-live`) kết hợp **Multimodal REST Evaluator**.

### Tại sao LingoLive vượt trội hơn các app hiện tại?

| Tiêu chí | ChatGPT Voice | Speak / Praktika | ELSA Speak | **LingoLive (Thiết kế này)** |
| :--- | :--- | :--- | :--- | :--- |
| **Chi phí / Chủ động** | Giới hạn hoặc \$20/tháng | Thuê bao đắt, dark pattern gia hạn | Thuê bao theo năm | **BYOK (Free Tier Unlimited RPM/RPD Live API)**, tự quản lý key |
| **Chống "ảo giác trôi chảy"** | Quá lịch sự, ít sửa phát âm | Sửa theo giáo trình cứng | Mạnh chấm âm, yếu hội thoại tự do | **Hội thoại Live + Chấm audio thật cuối buổi + Sổ lỗi tự gài lại** |
| **Chống AI cắt lời khi nghĩ từ** | Hay cướp lời khi dừng 1–2s | Hay cắt ngang | Nút bấm đọc từng câu | **Push-to-Talk (`Space`/chạm) + Hands-Free chỉnh độ trễ + Exam Lock** |
| **Hỗ trợ đa ngôn ngữ & CJK** | Không có Pinyin/Furigana | Chủ yếu tiếng Anh / vài ngôn ngữ | Chỉ tiếng Anh | **EN / ZH (`pinyin-pro`) / JA (Furigana + Keigo) / KO (Romanization + kính ngữ)** |
| **Hỗ trợ Mất gốc (A0) & Luyện thi** | Không có khung bài/đồng hồ thi | Lộ trình cố định, dễ nhàm | Luyện âm rời rạc | **Đủ 5 Track**: Mất gốc A0, Giao tiếp, Văn phòng, Exam (TOEIC/IELTS/HSKK/TOPIK), BYO |
| **Độ nhẹ & Quyền riêng tư** | App nặng, dữ liệu lên cloud | Avatar 3D nặng máy | App nặng | **Web < 180KB gzipped, APK ~6–12MB; lịch sử, sổ lỗi, ghi âm và key lưu trên máy bạn (Cloud Sync là tùy chọn, không gửi bản ghi âm); khi luyện nói, giọng nói và lời thoại đi thẳng tới Google bằng key của bạn, không qua máy chủ LingoLive** |

---

## 2. Chân dung người dùng mục tiêu (User Personas)

### Persona A — Người mới bắt đầu / Mất gốc (A0 → A1)
- **Bối cảnh**: Nghe hiểu lõm bõm, mở miệng là đơ vì thiếu từ vựng và sợ sai, bỏ cuộc khi app nói quá nhanh hoặc không có chữ/phiên âm bám víu.
- **Nhu cầu cốt lõi**: Có bài kiểm tra nhanh 3 phút xếp đúng chỗ; được hướng dẫn bằng thẻ chữ tiếng Việt; AI nói câu ngắn 3–5 từ tốc độ chậm; có khung câu điền chỗ trống (`templates[]`) và nút Cứu nguy; luyện âm/thanh điệu cơ bản không áp lực.

### Persona B — Người đi làm / Văn phòng & Phỏng vấn (B1 → C1)
- **Bối cảnh**: Biết đọc viết cơ bản nhưng họp Daily Standup, báo cáo trễ deadline, thuyết trình Q&A, tiếp khách hàng Nhật (Keigo) / Hàn (kính ngữ) hay phỏng vấn tiếng Anh bị ấp úng, dùng từ quá đơn giản.
- **Nhu cầu cốt lõi**: Tình huống sát công việc thực tế, dán thẳng mô tả công việc (JD) hoặc email họp để luyện ngay; thang nâng cấp câu từ mức giao tiếp bình thường lên chuyên nghiệp; đo chỉ số nói thực (`Active Speaking Minutes`, WPM, từ đệm).

### Persona C — Thí sinh luyện thi chứng chỉ (TOEIC Speaking, IELTS, HSKK, TOPIK, BJT)
- **Bối cảnh**: Cần mô phỏng áp lực đồng hồ thật của phòng thi, không bị AI ngắt lời khi đang dừng 2–3 giây suy nghĩ, và cần biết mình đang ở Band nào theo đúng tiêu chí giám khảo.
- **Nhu cầu cốt lõi**: Chế độ `Exam Sim` có đồng hồ chuẩn bị (`Scratchpad`), đồng hồ nói, hiển thị ảnh/lịch trình chuẩn đề **TOEIC Speaking 5 phần**, cue card **IELTS Part 1–3**, **HSKK**, **TOPIK**, **BJT** (và luyện nói theo cấp độ **JLPT N5–N1**), chấm điểm bám sát tiêu chí chính thức.

### Persona D — Người tự học đa ngôn ngữ (Polyglot / Self-Host Enthusiast)
- **Bối cảnh**: Học song song Anh + Trung/Nhật/Hàn, hiểu về API key, ghét app thu phí hàng tháng hoặc giao diện rườm rà.
- **Nhu cầu cốt lõi**: Nạp nhiều API key dự phòng, chọn/gõ tay tên model mới nhất, theo dõi thanh `TPM` trực quan, export/import toàn bộ dữ liệu học qua JSON giữa máy tính và điện thoại.

---

## 3. Ma trận Yêu cầu Chức năng (Functional Requirements)

| Mã | Tên tính năng | Mô tả cốt lõi | Ưu tiên / Giai đoạn | Tiêu chí nghiệm thu (Acceptance Criteria) |
| :--- | :--- | :--- | :--- | :--- |
| **FR-01** | **Multi-Key Vault & Model Discovery** | Thêm/sửa/xóa nhiều Gemini API key; gọi `GET /v1beta/models` lọc `bidiGenerateContent` và `generateContent`; cho phép override tên model thủ công. | `P0 / M1` | Nhập key hợp lệ trả về danh sách Live/Evaluator model trong < 2s; đổi active key chỉ cần 1 chạm; hỗ trợ gõ tay `gemini-4-live` hoặc `gemini-3.8-live`. |
| **FR-02** | **Session Lifecycle & TPM Guard** | Kết nối `BidiGenerateContent` với `contextWindowCompression`, `sessionResumption`, xử lý `goAway`, thanh đo ước lượng `TPM / 65K`. | `P0 / M1` | Phiên 15+ phút không rớt mất ngữ cảnh; thanh TPM cập nhật realtime mỗi giây audio; tự nối lại khi nhận `goAway` với gián đoạn < 1.5s. |
| **FR-03** | **Dual Mic Modes & Barge-in** | Hỗ trợ `Hands-Free` (chỉnh `silenceDurationMs` 1.2s / 2.5s + Hybrid `audioStreamEnd`) và `Push-to-Talk` (`Space`/chạm giữ); xóa queue phát khi `interrupted: true`. | `P0 / M1` | Thả phím `Space`/nút chạm gửi `activityEnd` ngay < 50ms; khi user ngắt lời, loa AI im hẳn trong < 100ms không chồng tiếng. |
| **FR-04** | **Turn-Segmented Self-Playback** | Đóng gói clip WAV 16kHz tại `TurnWavRecorder` (Shared Core) từ luồng PCM 16kHz theo từng lượt user nói (không chạy `MediaRecorder` song song). | `P0 / M1` | Clip chỉ chứa giọng người dùng (0% giọng AI, loại bỏ im lặng đầu/cuối); phát lại chính xác từng câu trên màn hình Debrief cả Chrome lẫn iOS Safari. |
| **FR-05** | **Roleplay & Coach Modes** | Roleplay (hội thoại tự nhiên theo vai) và Coach (sửa phát âm/từ vựng/ngữ pháp từng lượt). | `P0 / M1` | Coach phản hồi cụ thể câu vừa nói và mời nói lại; Roleplay giữ đúng persona và target band xuyên suốt buổi. |
| **FR-06** | **Hybrid Multimodal Debrief** | Gửi tối đa 3–5 clip WAV tiêu biểu + transcript + rubric cho Evaluator `generateContent` JSON; tự động fallback text-only nếu lỗi `429`/offline. | `P0 / M1` | Trả về Overall Band, 4 sub-scores, Band Upgrade Ladder (3–5 câu), danh sách Mistake Bank; nếu `429` vẫn hiển thị Debrief text-only kèm thông báo rõ. |
| **FR-07** | **Mistake Bank & Auto-Injection** | Lưu lỗi lặp lại theo danh mục (`ending_sound`, `tone`, `particle`, `honorifics`, `grammar`); tự nhúng 1–2 lỗi mở vào `systemInstruction` buổi sau. | `P0 / M1` | Sau 3 lần người dùng nói đúng lỗi đó ở các buổi sau, trạng thái chuyển sang `resolved`. |
| **FR-08** | **Multi-Language Profiles & CJK Phonetics** | Cấu hình tách biệt EN, ZH (`pinyin-pro` lazy-load), JA (Furigana `{kanji|kana}` nhẹ + Keigo), KO (2KB pure-JS Romanization), + Custom JSON. | `P0 (EN+ZH) / M1`<br>`P1 (JA+KO) / M2` | Transcript tiếng Trung hiện đúng Pinyin có dấu thanh; tiếng Hàn hiện đúng Romanization; bundle khởi đầu < 180KB gzipped. |
| **FR-09** | **Exam Sim (TOEIC 5 phần & IELTS P1–P3)** | Đồng hồ chuẩn bị (`Scratchpad`) + đồng hồ nói; **khóa cứng tắt Auto-VAD**; gửi ảnh đề qua `sendClientContent`; thẻ lịch trình HTML cho TOEIC Q8–Q10. | `P0 (1 Exam) / M1`<br>`P1 (Full) / M2` | Không bao giờ bị AI cắt lời giữa lúc dừng suy nghĩ trong đồng hồ thi; hỗ trợ cả thi nguyên đề lẫn chọn từng Part. |
| **FR-10** | **HSKK / TOPIK / BJT Exam Runners** | Bộ runner và rubric chấm chuẩn cho HSKK (Sơ/Trung/Cao), TOPIK Speaking (1–6), BJT (cùng lộ trình JLPT N5–N1 Topic Speaking). | `P1 / M2` | Đúng cấu trúc thời gian chuẩn bị/trả lời và tiêu chí chấm thanh điệu/kính ngữ riêng của từng kỳ thi. |
| **FR-11** | **Beginner A0→A1 Suite** | Quick Placement 3 phút, UI-text tiếng Việt + AI audio thuần ngôn ngữ đích, Guided Sentence Templates (`templates[]`), Sound/Tone Bootcamp, Slow Mode. | `P1 / M2` | Người mới chọn A0 có ngay khung câu điền từ ở mỗi lượt; giọng AI không bị *accent bleed* trộn tiếng Việt. |
| **FR-12** | **In-Session Scaffolding & Phrasebook** | Transcript 4 mức (Ẩn / Gốc / Phiên âm / Chạm từ), nút Hint/Rescue, `proactive_audio` Silence Nudge sau 4–5s, ghim cụm hay vào Phrasebook. | `P0 (Core) / M1` | Bấm Hint/Warm-up từ dữ liệu tĩnh hiện ra trong < 50ms; nút nhắc AI hiện ra khi model im lặng bất thường > 4.5s. |
| **FR-13** | **Bring Your Own Content (BYO)** | Tạo kịch bản từ 1 dòng mô tả hoặc dán JD/bài đọc để AI sinh vai diễn, từ vựng mục tiêu và câu hỏi. | `P1 / M2` | Từ 1 đoạn text dán vào, sinh ra kịch bản sẵn sàng bấm nói trong < 5s. |
| **FR-14** | **Local Storage & Backup Export/Import** | Lưu `IndexedDB` hoàn toàn trên máy; tự dọn `audioBlobs` FIFO khi vượt 50MB/15 phiên; Export/Import JSON (mặc định không xuất raw API key). | `P0 / M1` | File JSON export nhẹ (không kèm audio thô mặc định hoặc tùy chọn), import sang thiết bị khác khôi phục toàn bộ lịch sử, Mistake Bank, Phrasebook. |
| **FR-15** | **Shadowing Drill** | Đọc câu mẫu bản xứ + thu clip nhại lại của user + đối chiếu âm/thanh điệu/nhịp. | `P1 / M2` | Tách rõ lượt nghe mẫu và lượt ghi nhại để model hội thoại không nhảy cóc sang câu chuyện khác. |
| **FR-16** | **Advanced Drills (Diary, 4-3-2, Debate)** | Daily Voice Diary (2p), 4-3-2 Fluency (3p→2p→1.5p), Debate phản biện band cao. | `P2 / M3` | Đồng hồ đếm ngược 3 vòng 4-3-2 tự giữ nguyên đề tài và trích góp ý ngắn giữa 2 vòng. |
| **FR-17** | **Live Interpret (`Translate` model)** | Luyện dịch phản xạ nhanh Việt ↔ Ngôn ngữ đích dùng `Gemini 4 Live Translate` / `TranslationConfig`. | `P2 / M3` | Dùng đúng cấu hình `translationConfig` và quản lý riêng ngưỡng `20K TPM`. |
| **FR-18** | **Native Mobile & Desktop Packaging** | Đóng gói Capacitor (Android/iOS) với `LingoAudioPlugin` (AEC phần cứng, Bluetooth HFP, Keystore/Keychain) và tùy chọn Tauri v2 Desktop. | `P2 / M3` | Chạy mượt với tai nghe Bluetooth trên Android/iOS; lưu dữ liệu bền vững trong SQLite. |
| **FR-19** | **Optional Cloud Sync (Cloudflare D1)** | Đồng bộ tự động metadata học tập (`sessions`, `mistakes`, `phrasebook`, `settings`, `customScenarios`) giữa PC ↔ Điện thoại qua `functions/api/sync.ts` + Cloudflare D1 (`ADR-005`). | `P1 / M1` | Bật/tắt tùy ý (vẫn chạy 100% Local-First nếu tắt hoặc offline); không đồng bộ WAV thô; Live Audio không đi vòng qua server; hỗ trợ E2EE API key bằng Sync Passphrase. |
| **FR-20** | **Kho 2.900 Tình huống `A0..C2`, 14 Đề & Speaking-First Home** | Kho tình huống tĩnh (đếm bởi `validate:packs`: `en 700`, `zh 800`, `ja 700`, `ko 700`), 14 đề thi, `AI Forge +10`; từ UX v2 kho nằm ở tab *Khám phá*, Home là hero một CTA (`FR-24`). | `M4` / `M5` | `validate:packs` đếm `2.900` tình huống; Home không còn form 4 trục (`TC-51..54`, `TC-82`). |
| **FR-21** | **Chế độ Speaking Sâu** | `reflex`, `pronunciation`, `retell`, Retry Drill, Partner Controls. | `M4` | `TC-55..58`. |
| **FR-22** | **Design System & A11y (UX v2)** | Token v2, primitive, overlay, `ErrorSurface`, WCAG 2.2 AA, tương phản/viền control, locale theo namespace. | `M5` (`UX-1`) | `TC-59..65`, `TC-90`; axe `serious+critical` không vượt baseline. |
| **FR-23** | **Stage & chế độ v2 (UX v2)** | Mic/lượt (Turn Pill), transcript `role="log"`, Exam Focus (`strict`/`practice`), thanh pha Drill, wake lock/haptics/sóng AI. | `M5` (`UX-2`/`UX-3`) | `TC-66..70`, `TC-75..78`, `TC-88`, `TC-89`. |
| **FR-24** | **IA 4 tab, Home v2, Onboarding & Cài đặt (UX v2)** | Nói · Khám phá · Ôn tập · Cài đặt, Back an toàn, first-run ≤ 5 chạm, nói thử không cần key, Cài đặt 8 nhóm. | `M5` (`UX-2`/`UX-3`) | `TC-73`, `TC-74`, `TC-79..84`; first-run `<= 5` chạm. |
| **FR-25** | **Ôn tập, Debrief & Tiến độ (UX v2)** | Debrief thứ bậc + Next Best Action, Sổ lỗi theo lịch, A/B đúng lượt, xu hướng band chỉ từ phiên audio, mục tiêu tuần. | `M5` (`UX-2`/`UX-3`) | `TC-71`, `TC-72`, `TC-85..87`. |
| **FR-26** | **Hành trình nói: XP nỗ lực, Chặng, Checkpoint (UX-1.5)** | XP chỉ từ nói thật, xong buổi và lỗi đã sửa (`BR-36`); chặng theo mốc hành trình từng ngôn ngữ (`BR-38`), chỉ Checkpoint chấm audio đổi chặng, không hạ chặng (`BR-37`). | `M5` (`UX-1.5`, Checkpoint `WP-3.10`) | `TC-96`, `TC-97`; `SPEC-SCORE-01` §2.9. |

---

## 4. Yêu cầu Phi chức năng (Non-Functional Requirements)

- **Hiệu năng & Kích thước (Ultra-Lightweight)**:
  - Bundle JS khởi đầu trên Web **< 180KB gzipped** (`pinyin-pro` được code-split và chỉ tải khi chọn tiếng Trung).
  - First Contentful Paint < 1.0s trên mạng 4G; mở bài luyện từ Static JSON Bank **< 5 giây**.
  - Kích thước file cài Android APK mục tiêu **6–12MB**; Desktop Tauri **6–10MB**.
- **Độ trễ & Độ tin cậy Âm thanh**:
  - Giữ độ trễ đóng gói frame mic 100ms (`3,200 bytes` PCM 16kHz); xóa queue phát trong < 100ms khi barge-in.
  - Phục hồi WebSocket tự động qua `sessionResumption` khi gặp `goAway` hoặc đứt mạng tạm thời.
- **Tương thích nền tảng**:
  - Web/PWA: Chrome/Edge Desktop & Android, Safari iOS 16.4+ (chạy qua HTTPS).
  - Native App: Android 10+ (API 29+), iOS 15+.
- **An toàn & Quyền riêng tư (BYOK)** *(câu chữ trung thực theo `UX-AV-07`; bản 3 dòng trong ứng dụng chờ duyệt `D-4`)*:
  - Lịch sử, sổ lỗi, bản ghi âm từng lượt (WAV) và key nằm trên máy; ứng dụng **không** tải bản ghi âm lên máy chủ LingoLive (Cloud Sync tùy chọn chỉ đồng bộ metadata văn bản). **Không còn tuyên bố "100% riêng tư".**
  - Khi nói/chấm điểm, âm thanh và lời thoại được gửi **trực tiếp tới Google** (Gemini API) bằng key của người dùng; ở free tier Google có thể dùng nội dung để cải thiện sản phẩm và có thể có người duyệt, bản trả phí thì không (EEA/CH/UK áp như bản trả phí) — xem Điều khoản Gemini API.
  - Đồng bộ API key qua tài khoản Google (nếu đăng nhập) dùng khóa do máy chủ cấp theo tài khoản, **không** phải mã hóa đầu-cuối bằng mật khẩu của bạn (`ADR-005` §4.1, `OD-07`).
  - Zero telemetry mặc định; API key chỉ gửi trực tiếp tới domain chính thức của Google (`generativelanguage.googleapis.com`).
  - Export JSON mặc định **loại bỏ `apiKey`** trừ khi người dùng chủ động bật xác nhận xuất kèm key.

---

## 5. Chỉ số đo lường hiệu quả học tập (Success Metrics)

1. **Active User Speaking Minutes / ngày**: Tổng thời gian thực sự phát ra tiếng nói của người học (không tính thời gian AI nói hay khoảng lặng).
2. **Tỉ lệ giải quyết lỗi (`Mistake Resolution Rate`)**: Phần trăm các lỗi trong `Mistake Bank` chuyển từ `open` sang `resolved` sau các buổi gài bẫy tự động.
3. **Chỉ số lưu loát (`WPM` & `Filler Ratio`)**: Theo dõi tốc độ nói và tần suất từ đệm (`um, uh, ờm, eto, nage`) giảm dần theo tuần.
4. **Xu hướng Band ước lượng (`Band Trajectory`)**: Đường tiến bộ theo 4 tiêu chí qua ít nhất 5 buổi cùng Track.
