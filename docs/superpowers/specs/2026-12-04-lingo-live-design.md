# LingoLive — Tài liệu Thiết kế Hệ thống (Design Specification)

- **Ngày tạo**: 2026-12-04
- **Phiên bản**: v1.1 (Đã tinh chỉnh kỹ thuật sau Builder Check & Product/Pedagogy Review)
- **Trạng thái**: Chờ duyệt thiết kế trước khi lập kế hoạch code

> **Lưu ý lịch sử (Archive Notice)**: Đây là tài liệu thiết kế tổng hợp từ bước Brainstorming ban đầu. Khi lập kế hoạch và code, luôn tham chiếu bộ tài liệu chuẩn hóa chính thức tại [PROJECT_STATE.md](../../PROJECT_STATE.md), [README.md](../../../README.md), `docs/specs/*` và `docs/adr/*`.
>
> Xem chi tiết báo cáo phản biện và kiểm tra khả thi tại: [2026-12-04-lingo-live-review.md](2026-12-04-lingo-live-review.md)

---

## 1. Mục tiêu & Lý do (Intent & Why)

Dựng một ứng dụng luyện **Speaking đa ngôn ngữ** (Tiếng Anh, Tiếng Trung, Tiếng Nhật, Tiếng Hàn và dễ mở rộng thêm ngôn ngữ khác) dành cho **cá nhân tự dùng, tự quản lý và tự nhập API key (BYOK)**, đáp ứng 3 yêu cầu xuyên suốt:

1. **Cực nhẹ (Ultra-lightweight)**: Không cần vận hành server/database riêng, mở lên là bấm nói trong vài giây, hoạt động mượt trên cả máy tính lẫn điện thoại.
2. **Tận dụng tối đa Gemini Live API**: Nói chuyện hai chiều độ trễ thấp (speech-to-speech), hỗ trợ đa phương thức (vừa nói vừa nhìn ảnh/lịch trình như đề thi thật), nén ngữ cảnh để luyện lâu không nghẽn hạn mức TPM.
3. **Sư phạm thực chiến — đi từ Mất gốc (A0) đến Giao tiếp, Văn phòng và Chứng chỉ**: Khắc phục trực diện 4 lý do khiến người học bỏ dở hoặc không lên trình khi dùng các app AI Speaking hiện có:
   - *Ảo giác trôi chảy*: AI quá lịch sự, ít sửa lỗi khiến người học nói sai lặp đi lặp lại.
   - *Đơ họng khi mở mic*: Người mới bị "ném" vào hội thoại hoàn toàn bằng ngoại ngữ mà thiếu từ vựng/khung câu mồi.
   - *Bị AI cắt ngang giữa câu*: Auto-VAD tự ngắt khi người học dừng 1–2 giây để nghĩ từ.
   - *Thiếu đặc thù từng ngôn ngữ*: Thiếu Pinyin/thanh điệu (Trung), Furigana/Keigo (Nhật), Romanization/kính ngữ (Hàn), ending sounds/trọng âm (Anh).

---

## 2. Mục tiêu, Không làm & Tiêu chí thất bại (Goals, Non-Goals, Anti-Goals)

### Goals (Mục tiêu phải đạt)
- Mở app → bắt đầu một buổi nói trong **dưới 5 giây** (sau lần nhập key đầu tiên).
- Hoạt động mượt trên **cả Desktop (phím tắt nhanh) và Mobile (PWA, chạm một tay)**.
- Chạy **100% local-first** trên trình duyệt; dữ liệu, lịch sử buổi học, file ghi âm giọng mình và sổ lỗi sai lưu cục bộ, xuất/nhập được bằng file JSON.
- Đủ chiều sâu sư phạm cho cả **Người mới bắt đầu (A0→A1)**, **Giao tiếp đời sống**, **Tiếng Anh/ngoại ngữ văn phòng**, và **Luyện thi (TOEIC Speaking 5 phần, IELTS, HSKK, TOPIK, JLPT/BJT)**.
- Kiến trúc mở rộng ngôn ngữ & chủ đề bằng **cấu hình JSON tách biệt** khỏi code giao diện.

### Non-Goals (Chủ động không làm)
- Không xây hệ thống tài khoản đăng nhập, phân quyền đa người dùng hay đồng bộ cloud phức tạp.
- Không tích hợp thanh toán, gói cước hay quảng cáo.
- Không dựng nhân vật 3D/avatar hoạt hình nặng máy (chỉ dùng sóng âm tối giản và trạng thái rõ ràng).
- Không nhồi nhét gamification màu mè (chuỗi ngày giả tạo, bảng xếp hạng, rương quà).

### Anti-Goals (Làm sai những điểm này là thất bại dù app chạy được)
- **Phình to bộ cài**: Bundle JS khởi đầu nặng (>1MB) hoặc nhúng sẵn từ điển hàng chục MB (như nhúng `kuromoji` ~17MB vào gói tải ban đầu).
- **Cắt ngang người học**: Bắt buộc dùng auto-VAD nhạy quá mức mà không có Push-to-Talk hoặc chế độ chờ lâu cho người mới.
- **Nói chuyện cho vui mà không sửa**: Kết thúc buổi học chỉ khen chung chung mà không chỉ ra lỗi cụ thể ở cấp độ âm/thanh điệu/ngữ pháp và câu nâng cấp theo band.
- **Hardcode cứng 1 model ID**: Đóng cứng tên model khiến app lỗi ngay khi tài khoản AI Studio khác nhau mở model khác nhau (`Gemini 4 Live` vs `gemini-3.8-live`).
- **Đụng trần 65K TPM giữa buổi**: Không bật nén ngữ cảnh hoặc không cảnh báo mức token âm thanh khiến phiên nói bị ngắt đột ngột sau vài phút.

---

## 3. Ràng buộc kỹ thuật đã xác minh (Verified Constraints)

### 3.1. Hạn mức Free Tier & Tiêu thụ Token
Theo bảng rate limit thực tế trên Google AI Studio của người dùng và tài liệu Gemini Live API:
- **Gemini 4 Live**: RPM = `Unlimited`, RPD = `Unlimited`, **TPM = `65K`**.
- **Gemini 4 Live Translate**: RPM = `Unlimited`, RPD = `Unlimited`, **TPM = `20K`**.
- **Tốc độ tích lũy token âm thanh**: Âm thanh native tích lũy xấp xỉ **25 tokens/giây** (~1.500 tokens/phút cho riêng luồng audio thô), cộng với ngữ cảnh tích lũy qua các lượt hội thoại.
- **Hệ quả thiết kế**:
  - Phải bật `contextWindowCompression: { slidingWindow: {} }` ngay trong gói `setup` của phiên Live để tránh chạm trần 65K TPM và vượt giới hạn 15 phút audio chưa nén.
  - Phải hiển thị thanh ước lượng **TPM đang dùng / 65K** trong phiên để người dùng chủ động khi nói liên tục hoặc nén ngữ cảnh.

### 3.2. Giao thức Gemini Live API (WebSocket `BidiGenerateContent`)
- **Endpoint**: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={API_KEY}` (hoặc qua `@google/genai` SDK `ai.live.connect()`).
- **Định dạng âm thanh**:
  - **Đầu vào (Mic → Server)**: Raw PCM, little-endian, 16-bit, mono, **16kHz** (`audio/pcm;rate=16000`).
  - **Đầu ra (Server → Loa)**: Raw PCM, little-endian, 16-bit, mono, **24kHz**.
- **Modalities & Transcription**:
  - Trong một phiên Live chỉ chọn `responseModalities: ["AUDIO"]` hoặc `["TEXT"]` (không chọn cả hai). Để vừa nghe giọng AI vừa hiện chữ và chấm bài, cấu hình `responseModalities: ["AUDIO"]` kết hợp bật `inputAudioTranscription: {}` và `outputAudioTranscription: {}`.
- **Vòng đời kết nối**:
  - Kết nối WebSocket có thời lượng khoảng ~10 phút trước khi server reset. Phải bật `sessionResumption` và lắng nghe thông báo `goAway` từ server để nối lại phiên mượt mà mà không mất mạch hội thoại.
- **Xử lý ngắt lời (Barge-in)**:
  - Khi nhận `serverContent.interrupted === true`, client phải lập tức xóa hàng đợi phát âm thanh (`AudioBufferSourceNode` queue) để tránh giọng AI nói chồng lên người dùng.

### 3.3. Khác biệt tên Model & Cơ chế nhận diện động
- Tài khoản AI Studio của người dùng hiển thị tên dịch vụ **`Gemini 4 Live`** và **`Gemini 4 Live Translate`**, trong khi tài liệu SDK hiện tại ghi các mã model `gemini-3.8-live`, `gemini-3.8-live-extended-thinking`, `gemini-3.5-live-translate-preview`.
- **Quyết định bắt buộc**: **Không bao giờ hardcode duy nhất một model ID**.
  - Khi người dùng thêm API key, app gọi `GET https://generativelanguage.googleapis.com/v1beta/models?key={API_KEY}` để tự lọc:
    - Các model hỗ trợ `supportedGenerationMethods` chứa `bidiGenerateContent` → đưa vào danh sách chọn **Live Model** và **Translate Model**.
    - Các model hỗ trợ `generateContent` → đưa vào danh sách chọn **Evaluator / Helper Model** (ví dụ `gemini-3.8-flash` / `gemini-2.5-flash` hoặc bản mới nhất tài khoản hỗ trợ).
  - Cho phép người dùng **gõ tay (override) bất kỳ model ID nào** nếu muốn thử model preview mới.

### 3.4. Ràng buộc trình duyệt & Âm thanh trên Mobile/Desktop
- `navigator.mediaDevices.getUserMedia` và `AudioWorklet` **bắt buộc chạy trên HTTPS** (ngoại trừ `localhost`). Do đó app khi dùng trên điện thoại phải truy cập qua HTTPS (deploy tĩnh lên GitHub Pages / Cloudflare Pages hoặc local HTTPS).
- **Safari iOS Autoplay Policy**: `AudioContext` bắt buộc phải được khởi tạo và gọi `resume()` **đồng bộ ngay trong event handler click nút "Bắt đầu nói"** (không được trì hoãn sau khi `await` WebSocket kết nối xong, nếu không iOS Safari sẽ khóa tiếng loa).
- Khi không đeo tai nghe, phải bật `{ echoCancellation: true, noiseSuppression: true, autoGainControl: true }` ở luồng micro để tránh loa ngoài dội ngược làm AI tự ngắt chính mình.
- **Ghi âm tự nghe lại (Self-Playback) từ `AudioWorklet` PCM**: Không chạy `MediaRecorder` song song (vốn dễ lỗi glitch trên iOS Safari, dính tiếng AI từ loa ngoài, thu thừa khoảng lặng và bị lệch mốc thời gian). Thay vào đó, client đóng gói trực tiếp buffer PCM 16kHz **theo từng lượt nói (`turnId`)** ngay khi gate mic người dùng mở và loa AI đang im, tạo các clip WAV 16kHz rời (nhẹ, sạch tuyệt đối, tua chính xác từng câu).
- **Xử lý `proactive_audio` & Kênh ảnh tĩnh**: Các model `gemini-3.8-live` bật mặc định `proactive_audio` (có thể chủ động im lặng nếu thu thấy tiếng rời rạc/tạp âm). Nếu quá 4–5 giây sau khi người dùng dừng nói mà AI chưa đáp, UI hiện nút nhắc 1 chạm (*"Gửi nhắc AI trả lời"* qua `sendClientContent`). Ảnh đề thi (TOEIC Q3–Q4) gửi 1 lần qua `sendClientContent` thay vì stream kênh `video` để không kích hoạt giới hạn 2 phút của phiên audio+video.

---

## 4. Các phương án kiến trúc đã cân nhắc (Approaches Considered)

| Tiêu chí | Phương án A: Pure Static Local-First PWA *(Đề xuất — Tự chốt)* | Phương án B: Local Full-Stack (Python/Node Proxy + SQLite + Web UI) | Phương án C: Native App (Tauri / Electron / Flutter) |
| :--- | :--- | :--- | :--- |
| **Độ nhẹ** | **Nhẹ nhất**: chỉ là web tĩnh + IndexedDB, không tiến trình nền, không cài runtime. | Trung bình: phải bật server cục bộ mỗi lần dùng. | Nặng: phải cài app riêng cho từng HĐH, toolchain lớn. |
| **Desktop + Mobile** | **Dùng chung 1 bản**: chạy trực tiếp hoặc cài PWA lên màn hình chính điện thoại/máy tính. | Khó dùng trên điện thoại (phải mở mạng LAN + cấu hình chứng chỉ HTTPS). | Phải build riêng bản Desktop và Mobile. |
| **Bảo mật API Key** | Key lưu trong `IndexedDB`/`localStorage` của trình duyệt người dùng. *Chấp nhận được vì là app cá nhân tự dùng (BYOK), không phải SaaS nhiều người.* | Key giấu ở `.env` phía backend proxy. | Key lưu trong keychain cục bộ. |
| **Độ trễ Live Audio** | **Thấp nhất**: trình duyệt mở WebSocket thẳng tới Gemini Live API, không qua trạm trung chuyển. | Thêm 1 bước hop qua local proxy. | Thấp, nhưng Web Audio API trên trình duyệt đã đủ chuẩn cho PCM 16k/24k. |

**Kết luận chọn Phương án A**: Vite + React + TypeScript + Tailwind CSS + Web Audio (`AudioWorklet`) + Gemini Live WebSocket / `@google/genai` + `IndexedDB` + PWA (`manifest.json` + service worker tối giản). Phù hợp tuyệt đối với tiêu chí **cực nhẹ, cá nhân tự quản lý key, chạy được ngay cả máy tính lẫn điện thoại**.

---

## 5. Thiết kế Sư phạm & Sản phẩm chi tiết (Product & Pedagogical Design)

### 5.1. Ma trận cấu hình buổi luyện (3 trục + Chế độ)
Mỗi buổi luyện được định nghĩa gọn bởi 4 lựa chọn (lưu mặc định lần gần nhất để lần sau vào nói ngay trong 1 chạm):
1. **Ngôn ngữ (Language)**
2. **Lộ trình / Mục đích (Track)**
3. **Trình độ / Band mục tiêu (Target Level / Band)**
4. **Chế độ luyện (Training Mode)**

### 5.2. Đặc tả theo từng Ngôn ngữ (Languages & Native Support)

Mỗi ngôn ngữ là một cấu hình dữ liệu độc lập (`LanguageProfile` JSON) gồm: thang Band, quy đổi CEFR (A0–C2), quy tắc phiên âm hiển thị, danh sách giọng đọc gợi ý và tiêu chí chấm lỗi đặc thù:

| Ngôn ngữ | Thang Band / Cấp độ | Phiên âm / Trợ đọc nhẹ trên Client | Trọng tâm sư phạm & Chấm lỗi đặc thù |
| :--- | :--- | :--- | :--- |
| **Tiếng Anh (EN)** | **CEFR** A0–C2, **IELTS** 4.0–9.0, **TOEIC Speaking** 0–200 (Lv 1–8) | IPA từ điển gọn cho các từ lỗi + đánh dấu trọng âm / âm cuối | Ending sounds (`-s/-es`, `-ed`, `/t/ /d/ /k/ /p/`), cặp âm người Việt hay nhầm (`/θ/ /ð/`, `/r/ /l/`, `/s/ /ʃ/`), nối âm, trọng âm câu, dùng cụm từ tự nhiên đúng ngữ cảnh công sở/học thuật. |
| **Tiếng Trung (ZH)** | **HSK** 1–6, **HSKK** Sơ / Trung / Cao | **`pinyin-pro`** (~30KB gzipped) chuyển Hán tự → Pinyin + dấu thanh tức thì 100% client-side | Độ chuẩn **4 thanh điệu + thanh nhẹ**, biến điệu thanh 3, âm bật hơi (`p/t/k/q/ch/c`), âm uốn lưỡi (`zh/ch/sh/r`), từ loại/lượng từ tự nhiên. |
| **Tiếng Nhật (JA)** | **JLPT** N5–N1, **BJT** J5–J1+ | **Chiến lược Furigana siêu nhẹ**: Không nhúng `kuromoji` (~17MB). Dùng cặp `{kanji\|kana}` do Gemini trả về trong phần gợi ý/đánh giá, hoặc tùy chọn tải từ điển tách từ theo nhu cầu (lazy-load). | **Mức độ lịch sự (Register)**: Thể thường (`Plain`), lịch sự (`Desu/Masu`), kính ngữ công sở (`Keigo` — tôn kính/khiêm nhường); trợ từ (`は/が`, `に/で/へ`), trường âm & âm ngắt (`っ`). |
| **Tiếng Hàn (KO)** | **TOPIK Speaking** 1–6 | **Thuật toán chuyển Hangul → Romanization chuẩn Revised Romanization** viết bằng JS thuần (~2KB, zero dependency) | Đuôi kính ngữ (`-습니다/ㅂ니다`, `-아/어요`, `반말`), tiểu từ chủ/tân ngữ (`이/가`, `은/는`, `을/를`), phụ âm căng (`ㄲ/ㄸ/ㅃ`) và quy tắc nối âm batchim. |
| **Mở rộng** | Tùy chỉnh theo CEFR A0–C2 | Tùy chọn bật/tắt phiên âm | Cho phép thêm Pháp, Đức, Tây Ban Nha… chỉ bằng cách thêm 1 file JSON cấu hình (không cần sửa code UI). |

---

### 5.3. Năm Lộ trình học (Tracks)

#### Track 1: Người mới bắt đầu / Mất gốc (`Beginner A0 → A1`)
Thiết kế riêng để người mới **không bị sốc và không đơ họng**:
- **Kiểm tra trình độ nhanh 3 phút (Quick Placement)**: Nói thử 3–5 lượt từ siêu dễ → tăng dần độ khó → app ước lượng trình độ đầu vào (vd: *Mất gốc A0 / TOEIC ~60 / HSK 1 / N5*) và gợi ý lộ trình tương ứng.
- **Song ngữ dẫn dắt theo nấc (Bilingual Scaffolding Slider)**:
  - *Nguyên tắc chống "Accent Bleed"*: Phần hướng dẫn, giải thích mẹo và khung câu tiếng Việt hiển thị thành **thẻ chữ trên màn hình**; còn **giọng nói AI tập trung đọc thuần ngôn ngữ đích** (câu ngắn 3–5 từ, phát âm chuẩn) để tránh 1 model đọc trộn hai thứ tiếng bị lơ lớ.
  - *Mức 0 (Mất gốc)*: Thẻ chữ giải thích tiếng Việt đầy đủ + AI nói từng câu mẫu cực ngắn 3–5 từ.
  - *Mức 1 (Làm quen)*: Thẻ chữ gợi ý ngắn + AI nói cụm câu tự nhiên hơn.
  - *Mức 2 (Độc lập)*: Thuần ngôn ngữ đích, chỉ hiện tiếng Việt khi bấm cầu cứu.
  - **Cho phép nói chêm tiếng Việt**: Khi người học nói *"ý mình là muốn hỏi giá..."*, AI hiểu ngay, cung cấp 1 câu mẫu ngắn đúng trình độ rồi mời người học đọc lại bằng ngôn ngữ đích.
- **Khung câu "phao cứu sinh" (Guided Sentence Templates)**: Hiển thị sẵn 2–3 khung câu điền chỗ trống ngay dưới sóng âm ở mỗi lượt (lấy từ mảng `templates[]` soạn sẵn theo từng kịch bản JSON để không tạo độ trễ/đốt quota REST giữa buổi), kèm cách đọc.
- **Luyện âm & Thanh điệu nền tảng (Sound / Tone Bootcamp)**: Bài tập 5 phút tách riêng các lỗi phát âm kinh điển của người Việt (ending sound tiếng Anh, 4 thanh điệu tiếng Trung, trường âm/âm ngắt tiếng Nhật, batchim tiếng Hàn).
- **Chế độ chậm & tách cụm (Chunking & Slow Mode)**: Tốc độ nói 0.75x–0.85x, tách câu ngắn và tăng thời gian chờ im lặng (2.5–3 giây) trước khi AI phản hồi.

#### Track 2: Giao tiếp đời sống (`Everyday Survival & Social`)
- **Sinh tồn (A1–A2)**: Tự giới thiệu, gọi món nhà hàng, đi siêu thị/mặc cả, hỏi đường, làm thủ tục sân bay, nhận phòng khách sạn, đi khám bệnh/nhà thuốc.
- **Xã giao tự nhiên (B1–C1)**: Small talk với đồng nghiệp/hàng xóm, kể chuyện cuối tuần, bàn luận phim/nhạc/du lịch, phàn nàn dịch vụ, từ chối khéo, xử lý hiểu nhầm.

#### Track 3: Văn phòng & Sự nghiệp (`Business & Workplace`)
- **Họp hằng ngày & Báo cáo**: Daily standup, báo cáo tiến độ, giải thích lý do trễ deadline, đề xuất giải pháp.
- **Thuyết trình & Q&A**: Trình bày ý tưởng/sản phẩm trong 2 phút, sau đó AI đóng vai sếp/khách hàng hỏi vặn lại.
- **Phỏng vấn xin việc**: Dán mô tả công việc (JD) hoặc vị trí ứng tuyển → AI đóng vai interviewer hỏi theo cấu trúc **STAR** (Situation–Task–Action–Result) và chấm điểm phản hồi.
- **Giao tiếp cấp trên & Khách hàng**: Đàm phán lịch trình/giá cả, xử lý khiếu nại qua điện thoại — gắn chặt với **Keigo** (tiếng Nhật) và **kính ngữ công sở** (tiếng Hàn).

#### Track 4: Luyện thi Chứng chỉ (`Exam Prep`)
Mô phỏng sát cấu trúc đề và **đồng hồ đếm ngược chuẩn kỳ thi**:
- **TOEIC Speaking (Thang 0–200, Level 1–8) — đủ 5 dạng bài chính thức ETS**:
  1. *Q1–Q2: Read a text aloud* (Đọc to đoạn văn ngắn 45s chuẩn bị + 45s đọc — chấm phát âm, trọng âm, ngắt nhịp).
  2. *Q3–Q4: Describe a picture* (Mô tả ảnh — 30s chuẩn bị + 30s nói; dùng ảnh WebP nhẹ đóng gói sẵn hoặc ảnh người dùng tự tải/dán, gửi trực tiếp qua multimodal frame cho Gemini Live).
  3. *Q5–Q7: Respond to questions* (Trả lời nhanh 3 câu liên quan một chủ đề — 15s / 15s / 30s nói ngay không thời gian chuẩn bị).
  4. *Q8–Q10: Respond using information provided* (Màn hình hiển thị lịch trình hội nghị / bảng giá / email mẫu dạng HTML thẻ sạch từ JSON → nghe câu hỏi và trả lời dựa trên thông tin đó trong 15s / 15s / 30s).
  5. *Q11: Express an opinion* (Nêu quan điểm và lập luận — 45s chuẩn bị + 60s nói).
- **IELTS Speaking (Band 4.0–9.0)**:
  - *Part 1* (Phỏng vấn nhanh 4–5 phút), *Part 2* (Cue Card + 1 phút ghi chú + đồng hồ 2 phút Long Turn), *Part 3* (Thảo luận trừu tượng & hỏi đào sâu).
- **HSKK (Sơ / Trung / Cao)**: Nghe nhắc lại, mô tả tranh, trả lời câu hỏi ngắn/dài dưới áp lực đồng hồ, chấm kỹ thanh điệu.
- **TOPIK Speaking (1–6) & JLPT / BJT**: Trả lời câu hỏi tình huống, mô tả biểu đồ/tranh, nêu quan điểm có sử dụng kính ngữ đúng cấp độ.

#### Track 5: Tự học theo tài liệu riêng (`Bring Your Own Content`)
- **Tạo kịch bản 1 dòng**: Gõ nhanh *"Thuyết phục khách hàng Nhật gia hạn hợp đồng nhưng vẫn lịch sự"* → AI sinh vai diễn, thái độ (dễ tính / khó tính / vội vã) và mục tiêu giao tiếp.
- **Dán bài đọc / ghi chú công việc**: Dán 1 đoạn bài báo, email hoặc tài liệu họp → AI biến thành buổi luyện **tóm tắt bằng lời + hỏi đáp mở rộng** khớp trình độ bạn đang chọn.

---

### 5.4. Các Chế độ luyện tập (Training Modes)

| Giai đoạn | Chế độ | Cơ chế hoạt động |
| :--- | :--- | :--- |
| **Giai đoạn 1 (Core)** | **Roleplay (Nhập vai)** | Hội thoại tự nhiên theo kịch bản; AI tự điều chỉnh tốc độ & độ khó từ vựng theo band; hỗ trợ nút Gợi ý khi bí. |
| **Giai đoạn 1 (Core)** | **Coach (Gia sư sửa ngay)** | Nói xong từng câu, AI chỉ ra 1–2 điểm cần sửa (phát âm/thanh điệu/từ tự nhiên hơn), đọc mẫu rồi mời bạn nói lại. |
| **Giai đoạn 1 (Core)** | **Exam Sim (Thi thử)** | Đóng vai giám khảo nghiêm túc, chạy đúng đồng hồ từng phần, **không sửa lỗi giữa chừng**, cuối buổi xuất bảng điểm chi tiết. |
| **Giai đoạn 1 (Core)** | **Shadowing (Nhại giọng)** | AI đọc câu mẫu bản xứ từng cụm/câu → bạn nhại lại → đối chiếu lỗi phát âm, trọng âm hoặc thanh điệu và lặp lại đến khi đạt. |
| **Giai đoạn 1 (Core)** | **Quick Placement** | Kiểm tra trình độ 3 phút cho người mới hoặc khi đổi sang ngôn ngữ mới. |
| **Giai đoạn 2 (Mở rộng)** | **Daily Voice Diary** | Nói nhật ký 2 phút không bị ngắt lời → cuối lượt nhận bản viết lại tự nhiên + bản nâng thêm 1 band. |
| **Giai đoạn 2 (Mở rộng)** | **4-3-2 Fluency Drill** | Nói cùng 1 chủ đề 3 vòng rút ngắn thời gian (**3 phút → 2 phút → 1.5 phút**), giữa mỗi vòng AI góp ý nhanh 2 điểm sửa. |
| **Giai đoạn 2 (Mở rộng)** | **Debate (Phản biện)** | AI đứng phe ngược lại hỏi vặn liên tục để luyện tư duy phản xạ cho band cao (IELTS 7.0+ / phỏng vấn cấp cao). |
| **Giai đoạn 2 (Mở rộng)** | **Live Interpret** | Dùng `Live Translate` model để luyện dịch phản xạ câu Việt → ngôn ngữ đích trong vài giây. |
| **Giai đoạn 2 (Mở rộng)** | **Study Path & Radar** | Lộ trình 15–30 bài ngắn theo mục tiêu + Radar điểm yếu cá nhân + Export Anki CSV. |

---

### 5.5. Trải nghiệm trong buổi nói (In-Session UX)
- **Khởi động 30 giây (Warm-up Cue Card — tùy chọn)**: Đọc trực tiếp từ ngân hàng JSON tĩnh của kịch bản (mở ngay lập tức, 0ms độ trễ, không tốn RPM REST), hiện sẵn 5–8 từ/cụm câu ăn điểm đúng band & chủ đề (kèm Pinyin/Furigana/Romanization và nghĩa Việt) để người học chủ động áp dụng.
- **2 Chế độ Micro (chuyển đổi rõ ràng)**:
  - **Hands-Free (Tự do)**: Server VAD tự bắt lượt nói, có mức chọn thời gian chờ im lặng (`1.2s` cho phản xạ nhanh / `2.5s` cho người mới đang nghĩ từ). Có thêm **cổng mic phía client + `audioStreamEnd`** (Hybrid VAD) để tạm dừng/bật mic mượt mà không cần rớt kết nối.
  - **Push-to-Talk (Nhấn giữ để nói)**: Tắt auto-VAD (`automaticActivityDetection.disabled = true`), gửi `activityStart` khi nhấn giữ phím `Space` (Desktop) hoặc giữ nút Mic (Mobile) và `activityEnd` khi thả ra.
  - **Quy tắc riêng cho `Exam Sim`**: Bắt buộc khóa cứng `automaticActivityDetection.disabled = true` và Client tự phát `activityStart`/`activityEnd` theo đồng hồ thi để thí sinh dừng suy nghĩ 3 giây không bị AI cắt lời; kèm **ô nháp nhanh (Scratchpad)** trong đồng hồ chuẩn bị (45s/60s).
- **Nút "Cứu nguy" (Hint / Rescue)**: Ưu tiên lấy gợi ý soạn sẵn theo ngữ cảnh kịch bản; chỉ gọi sidecar REST nhanh khi người học cần gợi ý thích ứng theo câu vừa nghe (có fallback offline nếu chạm rate limit).
- **Điều khiển Transcript 4 mức**:
  1. `Ẩn hoàn toàn` (Luyện nghe chay như giao tiếp thật).
  2. `Chỉ chữ gốc` (EN / 汉字 / 日本語 / 한국어).
  3. `Kèm phiên âm`: Real-time Pinyin (`pinyin-pro`) cho tiếng Trung và Romanization thuần JS cho tiếng Hàn. Với tiếng Nhật, transcript trực tiếp giữ nguyên văn Nhật (do giới hạn không trả `{kanji|kana}` realtime và Anti-Goal không nhúng `kuromoji` 17MB); Furigana `{kanji|kana}` hiển thị đầy đủ ở Warm-up, Guided Templates, Hint/Tra từ và Debrief cuối buổi.
  4. `Chạm vào từ`: Tra nhanh trong danh sách từ vựng bài trước, nếu chưa có mới gọi REST sidecar giải thích & bấm **Ghim vào Sổ tay cụm câu (Instant Phrasebook)**.
- **Điều khiển giọng & tốc độ**: Chọn prebuilt voice từ danh sách Live API hỗ trợ; có nút **"Nói lại chậm hơn"** để gửi lệnh yêu cầu AI lặp lại câu vừa rồi với tốc độ chậm và từ đơn giản hơn.
- **Phím tắt Desktop**: `Space` (Push-to-Talk), `H` (Hiện gợi ý cứu nguy), `T` (Ẩn/hiện transcript), `R` (Nhờ AI nói lại chậm hơn), `Esc` (Kết thúc & chấm điểm).

---

### 5.6. Chấm điểm sau buổi học & Chu trình sửa lỗi (Post-Session Evaluation & Remediation)

#### Tại sao cần Kiến trúc Đánh giá Lai (Hybrid Multimodal Evaluation)?
Trong khi nói trực tiếp, `Live API` ưu tiên độ trễ thấp và hội thoại mượt; đồng thời các mô hình đôi khi tự "đoán đúng" ý dù người học phát âm sai âm cuối hoặc sai thanh điệu. Do đó, khi kết thúc buổi học:
1. **Chế độ chuẩn (Multimodal Audio + Transcript Review)**: App chọn **3–5 lượt nói dài/tiêu biểu nhất** trong buổi (các clip WAV 16kHz sạch, không dính khoảng lặng hay tiếng AI) gửi kèm **transcript toàn buổi + rubric chấm thi của Track/Ngôn ngữ tương ứng** tới một **Evaluator Model** đa phương thức (`generateContent` trả về JSON có cấu trúc). Cách lọc 3–5 clip này giúp tối ưu hạn mức RPM/TPM Free Tier của REST `generateContent` (~32 tokens/giây audio) mà vẫn nghe trực tiếp được **phát âm thực, thanh điệu tiếng Trung, ending sounds tiếng Anh, ngập ngừng và ngữ điệu**.
2. **Chế độ dự phòng (Live-only Text Fallback)**: Nếu Evaluator Model chưa được cấu hình hoặc bị chạm rate limit Free Tier (`429`), hệ thống tự động fallback sang chấm dựa trên transcript + nhật ký phát âm ghi nhận trong phiên (và ghi chú rõ là điểm đánh giá chỉ dựa trên transcript, chưa phân tích âm thanh sâu).

#### Đầu ra sau mỗi buổi học (Debrief Card)
- **Band ước lượng tổng & 4 điểm thành phần** (theo đúng thang của Track đang chọn, vd IELTS 4 tiêu chí, TOEIC 0–200, HSKK, TOPIK, hoặc A0–C2).
- **Thang nâng cấp câu (Band Upgrade Ladder)**: Trích 3–5 câu người học nói chưa tối ưu và đặt song song:
  - *Bạn đã nói*: `"Yesterday I very tired because work many."`
  - *Tự nhiên (Band mục tiêu 6.0)*: `"I was really tired yesterday because I had a lot of work."`
  - *Nâng band (+1 band / 7.5)*: `"I was completely drained yesterday due to an overwhelming workload."`
- **Nghe lại giọng mình (Self-Playback)**: Trình phát gọn ngay trên thẻ Debrief kèm mốc thời gian từng lượt nói.
- **Sổ lỗi sai tự động (Mistake Bank) & Gài bẫy ôn lại**:
  - Tự động trích 2–4 lỗi cốt lõi (gắn nhãn loại lỗi: `ending_sound`, `tone_2_3`, `particle_wa_ga`, `honorifics`, `tense`, `word_choice`).
  - Ở buổi luyện tiếp theo cùng ngôn ngữ, `systemInstruction` tự động nhúng nhẹ 1–2 điểm yếu đang mở từ Mistake Bank để AI **chủ động dẫn dắt tình huống** buộc người học dùng lại cho tới khi tự sửa được.
- **Chỉ số thực chất (No-Fluff Metrics)**:
  - **Active User Speaking Minutes**: Chỉ tính tổng thời gian micro thực sự thu tiếng bạn nói (loại bỏ thời gian AI nói và khoảng lặng chờ), tránh con số ảo.
  - Tốc độ nói (WPM / âm tiết mỗi phút), tỉ lệ từ đệm (`um/uh/ờm/eto/nage`), biểu đồ xu hướng Band theo thời gian.

---

## 6. Kiến trúc kỹ thuật chi tiết (Technical Architecture — Approach A)

### 6.1. Sơ đồ luồng dữ liệu tổng thể

```mermaid
flowchart LR
    UI["UI Layer (React + Tailwind PWA)"] --> SC["Session Controller"]
    SC --> LiveWS["Gemini Live WS Client (BidiGenerateContent)"]
    SC --> Audio["Audio Pipeline (AudioWorklet 16k/24k + Turn WAV Capture)"]
    Audio <--> LiveWS
    SC --> Eval["Sidecar REST Client (generateContent JSON)"]
    UI --> KeyMgr["Key & Model Discovery Manager"]
    SC --> DB["Local IndexedDB Store"]
    KeyMgr --> DB
    Eval --> DB
```

### 6.2. Quản lý Key, Model & Bộ đếm TPM Guard
- **Multi-Key Vault**: Lưu danh sách `{ id, label, apiKey, status, lastError }` tại `IndexedDB`. Hỗ trợ đặt 1 key mặc định và nút **Switch Key** nhanh trong 1 chạm nếu 1 key gặp lỗi quota/network. (Mặc định **không** xuất raw API key khi Export backup JSON để tránh lộ key khi chia sẻ file sao lưu; có tùy chọn riêng nếu người dùng chủ động tick "Include API keys").
- **Model Discovery & Presets**:
  - Khi thêm key, gọi `GET /v1beta/models?key={key}` để lấy danh sách model thực tế tài khoản đó mở quyền.
  - Lưu tách biệt 3 cấu hình model:
    1. `liveModelId`: các model có `bidiGenerateContent` (cho phép chọn/gõ tay, vd `gemini-4-live` hoặc `gemini-3.8-live`).
    2. `translateModelId`: cho chế độ Live Interpret (Phase 2).
    3. `evaluatorModelId`: model `generateContent` hỗ trợ audio input + JSON schema output để chấm điểm và sinh Warm-up/Hint.
- **TPM Guard (Chống đụng trần 65K TPM)**:
  - Bộ đếm ước lượng realtime: `(activeAudioSeconds * 25) + estimatedTranscriptTokens`.
  - Bật mặc định `contextWindowCompression: { slidingWindow: {} }` cho mọi phiên Live.
  - Khi ước lượng phiên chạm ngưỡng 75% trần TPM hoặc khi WebSocket báo sắp hết thời gian kết nối (`goAway`), hiển thị chỉ báo nhẹ và tự động chuẩn bị `sessionResumption` handle.

### 6.3. Lược đồ lưu trữ Cục bộ (IndexedDB Schema)
Mọi dữ liệu nằm hoàn toàn trên thiết bị qua `IndexedDB` (sử dụng wrapper nhẹ như `idb`):
- `settings`: Ngôn ngữ/Track/Band mặc định, chế độ mic, tốc độ nói, dung lượng audio tối đa (mặc định giữ tối đa **50MB** hoặc **15 phiên gần nhất**, tự động dọn audio cũ nhất theo FIFO khi vượt ngưỡng nhưng vẫn giữ vĩnh viễn transcript + điểm số).
- `apiKeys`: Danh sách API keys và cấu hình model đã chọn.
- `sessions`: `{ id, createdAt, language, track, targetBand, mode, topic, activeSpeakingSec, wpm, fillerCount, turns[], evaluationJson }`.
- `audioBlobs`: `{ id, sessionId, turnId, mimeType, sizeBytes, blob }` (lưu các clip WAV 16kHz tách store để không làm chậm truy vấn danh sách lịch sử).
- `mistakes`: `{ id, language, category, userUtterance, correctedUtterance, explanationVi, nextReviewAt, resolvedCount, status }`.
- `phrasebook`: `{ id, language, phrase, phonetics, meaningVi, contextNote, createdAt }`.
- `customScenarios`: Kịch bản 1 dòng hoặc bài đọc người dùng tự tạo.

### 6.4. Cấu trúc mã nguồn dự kiến (cho giai đoạn triển khai sau)

```text
lingo-live/
├── docs/superpowers/specs/      # Tài liệu thiết kế & review
├── public/                      # PWA manifest, icons, starter TOEIC WebP images (<300KB total)
├── src/
│   ├── audio/                   # AudioWorklet capture (16kHz PCM), playback queue (24kHz), Opus recorder
│   ├── gemini/                  # Live WebSocket client, Model discovery, REST Evaluator & Prompt builders
│   ├── languages/               # LanguageProfile JSON configs (EN, ZH, JA, KO) + Pinyin/Hangul helpers
│   ├── tracks/                  # Track & Exam specs (Beginner, Everyday, Workplace, TOEIC 5 parts, IELTS, HSKK, TOPIK)
│   ├── storage/                 # IndexedDB repositories + JSON Export/Import
│   ├── state/                   # Session state machine (Idle -> Warmup -> Live -> Evaluating -> Debrief)
│   └── ui/                      # Screens tối giản: QuickSetup, LiveStage, DebriefCard, MistakeBank, Settings
└── tests/                       # Unit tests cho audio resampling, Romanization, TPM guard, DB & JSON schemas
```

---

## 7. Lộ trình triển khai 2 giai đoạn (Phased Delivery)

### Giai đoạn 1 (Core MVP — Dùng ngon & đầy đủ nền tảng)
- **Quản lý Key & Model**: Multi-key vault, auto-discovery model, chỉnh sửa tên model thủ công, thanh ước lượng TPM + `contextWindowCompression` + `sessionResumption`.
- **Lõi Live Audio**: WebSocket `BidiGenerateContent`, `AudioWorklet` 16kHz/24kHz, barge-in queue clearing, Push-to-Talk (`Space`/touch) + Hands-Free (chọn thời gian chờ + Hybrid VAD `audioStreamEnd`), đóng gói WAV theo lượt từ PCM cho Self-Playback.
- **4 Ngôn ngữ & 5 Track**:
  - Anh (`IELTS`, `TOEIC Speaking 5 phần`, `CEFR`, Giao tiếp, Văn phòng), Trung (`HSK/HSKK` + `pinyin-pro`), Nhật (`JLPT/BJT` + Furigana nhẹ từ Gemini), Hàn (`TOPIK` + Romanization thuần JS).
  - Track `Beginner A0→A1` (Quick Placement, Song ngữ dẫn dắt, Guided Templates, Slow Mode) + Track `BYO Content` (tạo kịch bản 1 dòng / dán JD).
- **Chế độ**: Roleplay, Coach, Exam Sim (đồng hồ chuẩn TOEIC 5 phần & IELTS Part 1–3), Shadowing, Quick Placement.
- **Đánh giá & Lưu trữ**: Hybrid Multimodal Debrief (audio + transcript, có fallback khi quota REST hạn chế), Band Upgrade Ladder, Mistake Bank + tự gài vào buổi sau, Instant Phrasebook, Active Speaking Minutes, Export/Import JSON.

### Giai đoạn 2 (Mở rộng nâng cao)
- Daily Voice Diary (nhật ký 2 phút).
- 4-3-2 Fluency Drill.
- Debate Mode (phản biện band cao).
- Live Interpret (tận dụng `Live Translate` model).
- Study Path 15–30 bài & Weakness Radar dashboard.
- Export Sổ lỗi sai / Phrasebook sang định dạng **Anki CSV**.

---

## 8. Các quyết định đã tự chốt & Phần mở cho Builder / Người dùng

### Quyết định kiến trúc đã tự chốt (có thể điều chỉnh nếu bạn muốn)
1. **Chọn Phương án A (Pure Static Local-First PWA)** để dùng chung ngay trên cả máy tính và điện thoại mà không cần chạy backend.
2. **Chiến lược dữ liệu tĩnh + AI mở rộng (Static JSON Banks + On-Demand AI)**: Các bài Warm-up, Guided Templates, đề thi mẫu TOEIC/IELTS/HSKK/TOPIK đóng gói dạng JSON tĩnh để mở nói < 5s và không tốn quota REST; chỉ gọi REST helper khi người dùng chủ động tạo chủ đề mới hoặc bấm Hint/Tra từ mở rộng.
3. **Đóng gói Audio từng lượt từ `AudioWorklet` (bỏ `MediaRecorder` song song)**: Giữ âm thanh sạch tuyệt đối, tương thích iOS Safari, tua chuẩn từng câu và tiết kiệm token REST Evaluator (chỉ gửi 3–5 clip tiêu biểu).
4. **Chiến lược Furigana nhẹ cho tiếng Nhật**: Dùng cặp `{kanji|kana}` cho Warm-up, Templates, Hint và Debrief; giữ transcript realtime là tiếng Nhật thuần để không phình bundle 17MB.
5. **Tách hướng dẫn tiếng Việt cho A0 ra UI Text**: Luồng audio AI đọc thuần ngôn ngữ đích để giữ phát âm chuẩn, không bị lơ lớ.
6. **Phạm vi lập kế hoạch code đợt đầu**: Kế hoạch triển khai tiếp theo chỉ lập cho **Phase 1** (các tính năng Phase 2 như `Live Interpret` với `TranslationConfig` chỉ giữ trường cấu hình chờ sẵn).
7. **An toàn sao lưu**: Export JSON mặc định loại bỏ API key thô để tránh rò rỉ khi gửi file qua lại giữa máy tính và điện thoại.

### Câu hỏi chốt phạm vi Phase 1 (chỉ cần bạn chọn trước khi lập kế hoạch code)
1. **Độ gọn Phase 1**: Làm trước **2 ngôn ngữ + Roleplay + Coach + 1 Exam Sim hoàn chỉnh** (làm nhanh, test kỹ trên PC & iOS Safari rồi mở rộng tiếp) hay làm **đủ 4 ngôn ngữ** ngay từ đầu?
2. **Phạm vi Exam Sim**: Phase 1 tập trung runner tự động cho **TOEIC Speaking (5 phần) + IELTS (Part 1–3)** trước hay cần cả HSKK/TOPIK/JLPT ngay; và bạn thích chế độ **thi 1 mạch từ đầu đến cuối**, **chọn từng Part**, hay **cả hai**?

### Phần để lại cho Builder (khi lập kế hoạch code)
- Lựa chọn chi tiết thư viện UI/icon nhẹ (vd `lucide-react`), thư viện IndexedDB wrapper (`idb`), và cấu trúc chi tiết Web Audio `AudioWorkletNode` resampling từ `AudioContext.sampleRate` (thường 44.1/48kHz) xuống 16kHz PCM.
- Bộ ảnh WebP khởi đầu (~5–10 ảnh nén nhẹ) và JSON dữ liệu mẫu cho TOEIC Part 2 & Part 4, IELTS Cue Cards, HSKK/TOPIK prompts.
