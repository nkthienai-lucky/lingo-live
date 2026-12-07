# Đặc tả Giao diện, Design System & Tương tác (UI/UX Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-UX-01` |
| **Phiên bản** | `v1.2` *(Bổ sung `CloudSyncSettingsPanel` & chuẩn hóa 18 components)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [03-ux-and-wireframes.md](../03-ux-and-wireframes.md) · [functional-spec.md](functional-spec.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

---

## 1. Hệ thống Màu sắc & Semantic Tokens (WCAG AA `>= 4.5:1`)

Giao diện ưu tiên **Dark Mode mặc định** và hỗ trợ **Light Mode** theo hệ thống; mọi màu chữ trạng thái trên nền tương ứng bắt buộc đạt độ tương phản **>= 4.5:1**:

| Token | Giá trị Dark *(trên `#0B0F17`/`#131A26`)* | Giá trị Light *(trên `#FFFFFF`/`#F8FAFC`)* | Ngữ nghĩa sử dụng |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F17` | `#F8FAFC` | Nền chính toàn trang |
| `--bg-surface` | `#131A26` | `#FFFFFF` | Thẻ kịch bản, Transcript, Debrief |
| `--bg-elevated` | `#1C2536` | `#F1F5F9` | Modal, Hint drawer, Scratchpad |
| `--text-primary` | `#F1F5F9` | `#0F172A` | Chữ gốc hội thoại, tiêu đề |
| `--text-secondary` | `#94A3B8` | `#475569` | Pinyin/Furigana/Romanization, ghi chú |
| `--state-recording` | `#F87171` *(text >= 6.4:1; nút dùng `#DC2626` + chữ trắng)* | `#B91C1C` *(>= 6.4:1)* | Trạng thái đang thu / PTT active |
| `--state-ai-speaking` | `#38BDF8` *(>= 8.9:1)* | `#0369A1` *(>= 5.9:1)* | Sóng âm AI đang phát 24kHz |
| `--state-waiting` | `#FBBF24` *(>= 10.6:1)* | `#B45309` *(>= 5.0:1)* | Cảnh báo `75% TPM`, `Silence Nudge`, Prep |
| `--state-success` | `#34D399` *(>= 9.7:1)* | `#047857` *(>= 5.4:1)* | Band tăng, lỗi `resolved`, WS OK |
| `--border-subtle` | `#243044` | `#E2E8F0` | Đường viền thẻ & bảng đề thi |

---

## 2. Quy chuẩn Typography Đa ngôn ngữ (System-First, Zero Webfont Bloat)

Không nhúng file font CJK (5–15MB); dùng system font stack:
- **UI & VI/EN**: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` (`16px`, `line-height: 1.5`).
- **Tiếng Trung (`lang="zh"`)**: `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif` (`line-height: 1.85` khi bật Pinyin).
- **Tiếng Nhật (`lang="ja"`)**: `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`.
  - Quy tắc `<ruby>` Furigana: `ruby-position: over; line-height: 2.1;` và `<rt>` tối thiểu **`0.6875em` (~11px)** để đọc rõ trên màn hình di động.
- **Tiếng Hàn (`lang="ko"`)**: `"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif`.
- **Số liệu Đồng hồ & TPM**: `font-variant-numeric: tabular-nums`.

---

## 3. Quy tắc Bố cục Đáp ứng (Responsive Breakpoints)

| Breakpoint | Thiết bị mục tiêu | Quy tắc Bố cục Bắt buộc |
| :--- | :--- | :--- |
| `< 640px` | Mobile dọc (PWA / Capacitor) | 1 cột; thanh điều khiển Mic/PTT, Hint & Slow đặt cố định trong **25% đáy màn hình** + `padding-bottom: env(safe-area-inset-bottom)`; nút Mic `>= 64×64px`; Hint/Scratchpad trượt dạng bottom-sheet. |
| `640px – 1024px` | Tablet / Mobile ngang | Bố cục 2 tầng cân đối, tối ưu chạm ngón cái hai bên. |
| `> 1024px` | Desktop / Laptop | Split 2 cột + thanh gợi ý phím tắt ở chân màn hình. |

---

## 4. Ma trận Trạng thái Thành phần (Component State Matrix — 18 Components)

| Component | Empty / Idle | Loading / Connecting | Active / Speaking | Disabled / Locked | Error / Fallback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `QuickSetupBar` | Nhắc thêm key nếu Vault rỗng; chọn bộ 4 trục + `ExamVariant` nếu chọn `exam`, khóa tổ hợp vô nghĩa (vd `beginner + 8.0`). | Loading danh sách model | Nhớ lựa chọn cuối, hiện nút *Bắt đầu ngay* | Khóa đổi cấu hình khi đang trong phiên | Banner cảnh báo thiếu HTTPS (`!isSecureContext`) |
| `WarmupCard` | Ẩn nếu user tắt Warm-up | Đọc JSON `< 16ms` | Hiện 5–8 cụm + phiên âm + nút nghe mẫu (dùng `speechSynthesis` hệ thống trước khi nối WS) | — | Fallback dùng cụm cơ bản nếu JSON thiếu |
| `WaveformStage` | Sóng phẳng tĩnh | Nhịp pulse *"Đang kết nối..."* | Đỏ (User `rmsEnergy`), xanh (AI 24kHz) | Xám mờ trong pha `ReadingPrompt` / `Prep`; trạng thái vàng nhẹ khi `Reconnecting` (`goAway`) | Đỏ đứt đoạn + nút *Nối lại* khi rớt WS |
| `MicPttControl` | Nhãn *"Giữ SPACE / Chạm giữ"* (PTT) hoặc *"Chạm để bật/tắt"* (Hands-Free / A11y Toggle) | Chờ `setupComplete` | Đỏ phát sáng + rung `15ms` + Active Time; Hands-Free hỗ trợ Tạm dừng (`audioStreamEnd`) | **Khóa cứng** trong `ReadingPrompt` & `Prep` Exam Sim | Lỗi `NotAllowedError` / `NotFoundError` (không tìm thấy micro) kèm hướng dẫn cấp quyền |
| `TranscriptPane` | *"Bắt đầu nói để hiện hội thoại..."* | Typing `...` theo `interimInputTranscription` | 4 mức (Ẩn / Gốc / Phiên âm / Chạm từ); kèm nút **Nghe lại câu AI vừa nói** (cache RAM, 0 token) | Làm mờ khi `Ẩn hoàn toàn` | Giữ nguyên text đã thu khi mất mạng |
| `ExamControlHeader` | Hiện tổng số câu & thời gian | Pha `ReadingPrompt` (chờ AI đọc hết đề) | Đếm ngược `tabular-nums` (Prep → Bíp → Speak) | Khóa nút đổi VAD | Nút *Tạm dừng* / *Nộp sớm* |
| `Scratchpad` | Placeholder *"Ghi nhanh 3–4 từ khóa..."* | — | Nhập text tự do suốt pha Prep (`Prep >= 30s`) | Chuyển `readOnly` khi sang pha nói | Giữ nháp khi chuyển câu trong cùng phiên |
| `ShadowingStage` | Hiện danh sách câu mẫu | Chờ phát câu mẫu `i` | Tách 2 pha: **Nghe mẫu (AI)** → **Nhại lại (PTT WAV)** + phát đối chiếu A/B | Khóa nhảy câu khi đang thu | Báo nếu mic không thu được tiếng |
| `TpmGuardMeter` | `0 / 65K` (hoặc `20K` Translate) | — | Thanh xanh `< 75%`, đồng bộ `usageMetadata` | — | Vàng cảnh báo `>= 75%` + gợi ý nén/kết thúc phiên sạch |
| `SilenceNudgeBanner` | Ẩn | — | Tự hiện sau `> 4.5s` im lặng (PTT: từ `activityEnd`; Hands-Free: từ lúc VAD im vượt `silenceDurationMs`) | Ẩn ngay khi AI phát tiếng | Bấm **[Nhắc AI trả lời]** gửi `clientContent` |
| `HintRescueSheet` / `GuidedTemplates` | Thu gọn | Instant `< 50ms` từ JSON; spinner nhẹ nếu bấm *Gợi ý theo câu vừa nghe* | Hiện `templates[]` (A0) hoặc `staticHints[]` + phiên âm | — | Hiện gợi ý tĩnh khi REST `429` |
| `WordLookupModal` | Đóng | Spinner nếu tra từ ngoài bài qua REST | Hiện nghĩa Việt, phiên âm (`{kanji\|kana}` cho JA) & nút **Ghim Phrasebook** | — | Báo offline nếu không tra được từ ngoài JSON |
| `ConfirmEndExamModal` | Đóng | — | Cảnh báo nếu chưa làm hết 11 câu TOEIC / 3 Part IELTS | — | Hủy hoặc Xác nhận chấm phần đã làm |
| `DebriefScoreCard` | *"Chưa có buổi luyện"* | Skeleton *"Đang phân tích phát âm..."* | Band tổng, 4 tiêu chí (hoặc **5 Tasks TOEIC**), Playback từng lượt, Upgrade Ladder | Vô hiệu nút *Chấm lại* nếu không có WAV | Banner vàng *"Chấm qua Transcript (`429` Fallback)"* + nút thử lại |
| `MistakeBankPanel` & `PhrasebookPanel` | Trạng thái trống + CTA luyện buổi đầu | Đọc từ `IndexedDB` | Lọc theo ngôn ngữ, trạng thái `open/resolved`, đếm số lần gài bẫy | — | Xác nhận trước khi xóa vĩnh viễn |
| `ByoContentModal` | Ô nhập 1 dòng hoặc dán text (`<= 4,000` ký tự) | Spinner sinh `ScenarioPack` qua REST | Đếm ký tự realtime + chọn thái độ AI | Khóa nút Tạo nếu `> 4,000` ký tự | Nếu `429`, cho phép **Vào nói thẳng** bằng prompt gốc |
| `PwaUpdateBanner` & `KeyVaultModal` | Ẩn banner khi chưa có bản mới | Kiểm tra `GET /v1beta/models` | Banner cập nhật **chỉ hiện ở `Idle`/`Debrief` (`BR-31`)**; KeyVault đổi active key 1 chạm | Khóa reload khi `SessionState !== 'Idle' && SessionState !== 'Debrief'` | Báo lỗi `401/403/429` từng key |
| `CloudSyncSettingsPanel` | Tắt (`Local-First`) kèm nút bật & nhập `SYNC_TOKEN` | Đang `POST /api/sync` | Hiện mốc `lastSyncedAt` & số mục đồng bộ | Khóa nút xóa dữ liệu Cloud khi đang Sync | `401` → `LL-SYNC-801` (nhập lại token); Offline/`503` → `LL-SYNC-802` (vẫn học bình thường); khóa URL tương đối trên non-web targets |
| `InterpretControls` *(M3-A)* | Hiện chiều dịch mặc định `VI → Target` | Chờ reconnect sạch khi đổi chiều | Nút đổi chiều `VI ↔ Target` (xóa `resumptionHandle`), ẩn `SilenceNudge`/`Hint`/`[R]` | Khóa đổi chiều khi không ở `Ready` | Auto-rollover ở `18.2K / 20K TPM` (`LL-LIVE-403`) |
| `DiaryTimerBar` & `Drill432Panel` *(M3-A)* | Hiện đồng hồ `02:00` (`Diary`) hoặc `03:00` Vòng 1 (`4-3-2`) | Xả `600ms` transcript / xin tối đa `2` mẹo REST (`<= 5s`) | Đếm ngược im lặng (`audio_24k` tắt, auto-VAD tắt), chuyển tiếp Vòng `180s → 120s → 90s` | Khóa nút trong pha chuyển vòng | Âm thầm bỏ qua mẹo REST khi `429`/`503`/timeout (`BR-29`) |
| `DebateSetupBar` *(M3-A)* | Mặc định motion 1 dòng & stance `pro/con` | — | Ép AI giữ lập trường đối lập trong `systemInstruction` | Khóa khi đang trong phiên | Nhắc nhẹ nếu `targetBand < B2 / 7.0` |
| `StudyPathPanel` & `WeaknessRadarSvg` *(M3-A)* | Radar ẩn kèm ngưỡng `< 3` phiên; 15 bài theo ngôn ngữ | Tải `study-paths/<lang>.json` | SVG Radar 4 trục + bảng số liệu A11y; Progress bar + nút *Luyện bài này* & *Xuất Anki CSV* (OWASP-safe) | Khóa xuất CSV khi rỗng | Báo note ước lượng Phát âm nếu mọi phiên đều `text_fallback` |

---

## 5. Đa ngôn ngữ Giao diện (`i18n`) & Accessibility (A11y)

- **Từ điển Giao diện**: Toàn bộ chuỗi giao diện tách vào `locales/vi.json` (mặc định `vi`, sẵn sàng bật `en.json`).
- **Quy tắc Screen Reader & Timer**: Đặt `aria-live="off"` trên bộ đếm từng giây để không đọc số át tiếng AI; chỉ phát `aria-live="assertive"` tại các mốc thông báo `30s`, `10s`, và `0s (Hết giờ)`. Các trạng thái lượt nói dùng `aria-live="polite"`.
- **Tap-to-Toggle PTT (A11y)**: Ngoài nhấn-giữ `Space`/nút chạm, hỗ trợ tùy chọn bật **Tap-to-Toggle PTT** trong Settings cho người hạn chế vận động hoặc khi dùng VoiceOver/TalkBack.
- **Khóa Phím tắt khi đang gõ**: Mọi phím tắt đơn (`Space`, `H`, `R`, `T`, `Esc`) tự động vô hiệu hóa khi `document.activeElement` nằm trong `INPUT`, `TEXTAREA`, hoặc `[contenteditable]` (ngoại trừ `Esc` để đóng Modal).
