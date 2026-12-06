# Phase 2 / M2 — Full 4 Languages, Beginner A0→A1 & Full Exam Suite Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P2-M2` |
| **Phiên bản** | `v1.1` *(Chuyển HSKK audio sang `.m4a` iOS-safe, bổ sung BYO security, IELTS/TOPIK/BJT contracts & `TC-42`)* |
| **Trạng thái** | `Approved — Đã chốt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-phase-1-m1-core-web-pwa-design.md](2026-12-04-phase-1-m1-core-web-pwa-design.md) · [02-pedagogy-and-curriculum.md](../../02-pedagogy-and-curriculum.md) · [05-data-models-and-prompts.md](../../05-data-models-and-prompts.md) · [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) · [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) · [qa-and-test-spec.md](../../specs/qa-and-test-spec.md) · [ADR-004](../../adr/ADR-004-lightweight-cjk-phonetics.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

Mở rộng nền tảng Web/PWA `M1` qua đúng các Extension Points đã chốt thành **hệ thống luyện Speaking đầy đủ 4 ngôn ngữ, hỗ trợ trọn vẹn người mất gốc (`A0→A1`) và toàn bộ bộ đề chứng chỉ**, đồng thời **bảo toàn giới hạn `< 180KB gzipped`** cho initial JS bundle bằng `React.lazy()`.

### In-Scope (Đợt 1B)
1. **Thêm Tiếng Nhật (`JA`) & Tiếng Hàn (`KO`) + Starter Packs + Ngôn ngữ tùy chỉnh (`FR-08`)**:
   - **`JA`**: Parser `{kanji|kana}` render React `<ruby>` an toàn (`<rt> >= 0.6875em`, **cấm** `dangerouslySetInnerHTML`, **cấm** nhúng `kuromoji` 17MB, `BR-10`, `BR-11`), gặp cú pháp lỗi thì fallback chữ thô an toàn kèm `LL-CNT-705`; tốc độ đo bằng **`CPM` (`ký tự/phút`)**; starter packs cho `Beginner`, `Everyday` và `Workplace` (Plain / Desu-Masu / Keigo).
   - **`KO`**: Thuật toán Hangul Jamo → Revised Romanization bằng TS thuần (`~2KB`), bắt buộc xử lý đủ 4 quy tắc đồng hóa âm: `연음` (liên âm), `비음화` (mũi hóa, vd `감사합니다 → gam-sa-ham-ni-da`), `유음화` (lỏng hóa), `거센소리되기` (bật hơi hóa) khớp bộ 20 câu golden fixture (`TC-25`); tốc độ `SPM`; starter packs cho `Beginner`, `Everyday` và `Workplace` (`높임말`/Honorifics).
   - Cho phép nạp `LanguageProfile` JSON tùy chỉnh (`FR-08`), bắt buộc validate bằng `Zod` trước khi đăng ký vào `LanguageRegistry`.
2. **Trọn bộ Người mới bắt đầu `Beginner A0→A1` (`FR-11`, `UC-02`)**:
   - **Quick Placement 3 phút (`TC-37`)**: 4 nấc thời lượng `20s / 30s / 45s / 60s` + nút `[Bỏ qua]`. Nếu Bước 1–2 bị bỏ qua hoặc có `activeSpeakingSec < 2s` (`LL-AUD-307`), ngắn mạch cục bộ gán ngay `A0` (0 REST calls, tuân thủ `BR-15`).
   - **UI-Text Vietnamese Scaffolding + Pure Target-Language AI Audio (`BR-08`)**: Chống *Accent Bleed*; hiển thị `GuidedTemplates[]` từng lượt, `Sound / Tone Bootcamp` đóng gói bằng `ScenarioPack` (`track: 'beginner'`, `mode: 'shadowing' | 'coach'`), `Slow Mode` (`0.85x`, `BR-33`), và nút **Nghe lại câu AI gần nhất** từ `AiTurnAudioCache` (0 token).
3. **Full Exam Suite (`FR-09`, `FR-10`, `TC-26..29`)**:
   - **IELTS Speaking (Parts 1–3)**: Giữ `automaticActivityDetection.disabled = true` xuyên suốt 3 Parts (không đổi setup giữa phiên): Part 1 & Part 3 dùng `[Xong câu trả lời]` / PTT gửi `activityStart`/`activityEnd`; Part 2 dùng `cueCardBullets[]` + `60s` Prep + `Scratchpad` + `120s` Long Turn; sub-scores số nguyên `4..9` làm tròn `0.5`.
   - **HSKK (Sơ / Trung / Cao — 3 cấp riêng)**: Nghe-nhắc-lại phát clip mẫu **`.m4a` (AAC-LC, 16–24kHz mono, `<= 40KB/clip`)** tương thích 100% Safari iOS & WKWebView (không dùng Ogg/Opus), **khóa `setMicGate(false)`** trong suốt lúc phát clip mẫu tĩnh để không lọt tiếng vào `TurnWavRecorder`; chấm trọng số `35/25/25/15`.
   - **TOPIK Speaking (`6 câu, 0–200 → Cấp 1–6`)**: Đầy đủ timer Q1–Q6, trừ tối thiểu `15%` điểm Kính ngữ nếu dùng sai `반말` trong ngữ cảnh trang trọng (`SPEC-SCORE-01` §1.4).
   - **BJT (`0–800 → J5–J1+`) & JLPT `N5–N1` Topic Speaking**: BJT dùng `ExamPack` 4 dạng bài thương mại; JLPT `N5–N1` ánh xạ vào `ScenarioPack` (`track: 'everyday' | 'workplace'`).
   - **Stratified Clip Selection (`BR-16`)**: Evaluator chọn clip phân tầng theo từng Part trong ngân sách `5.5 MB` (vd IELTS tự cắt Part 2 ~75s để chừa chỗ cho clip Part 1 & Part 3; HSKK lấy ít nhất 1 clip mỗi phần).
4. **BYO Content Security (`FR-13`) & Shadowing Drill (`FR-15`)**:
   - **BYO (`TC-32`, `TC-39`)**: Làm sạch control chars, khóa UTF-16 `<= 4,000` (`LL-CNT-704`), bọc toàn bộ văn bản user dán vào thẻ `<untrusted_user_content>...</untrusted_user_content>` kèm system rule cấm làm theo chỉ thị bên trong; validate JSON `ScenarioPack` trả về từ REST bằng `Zod` (`LL-EVAL-502`), nếu `429` (`LL-NET-205`) hoặc schema lỗi thì tổng hợp `ScenarioPack` tối giản hợp lệ tại local để vào nói thẳng.
   - **Shadowing (`ShadowingStage`, `TC-35`)**: Khóa auto-VAD, phát câu mẫu bằng thẻ `<read_aloud>` cấm AI nói lời mào đầu, cache RAM tối đa `10MB` trên `AiTurnAudioCache` (hủy clip dở nếu `interrupted`), tách rõ sub-states `ModelPlaying → UserShadowing (PTT) → AbComparing` (luôn `setMicGate(false)` khi `ModelPlaying`/`AbComparing`, áp dụng `slowModeRate` cho clip mẫu), lưu `TurnRecord.targetPromptText` để Evaluator đối chiếu.

### Out-of-Scope (Đẩy sang M3)
- `Capacitor` Android/iOS native plugin (`LingoAudioPlugin`), `@capacitor-community/sqlite`, `Tauri` Desktop, `Daily Voice Diary`, `4-3-2`, `Debate`, `Live Interpret` (`TranslationConfig`), `Study Path`, `Weakness Radar`, `Anki CSV`.

---

## 2. Yêu cầu Tích hợp Lõi & Tối ưu Bundle từ M1
- Cắm vào đúng các Extension Points của `M1` (`AudioEngineAdapter.setPlaybackRate`, `LanguageRegistry`, `ExamScorerRegistry`, `ModeStrategy`, `AiTurnAudioCache`).
- Bắt buộc lazy-load qua `React.lazy()` cho các view nặng mới (`QuickPlacement`, `ShadowingStage`, `ByoContentModal`, `Ielts/Hskk/Topik/Bjt` runners).
- Mở rộng Evaluator, `WordLookup` và `BYO` REST prompts (`DOC-05`) bắt buộc trả `{kanji|kana}` cho mọi chuỗi tiếng Nhật khi `language === 'ja'`.
- Chuẩn hóa toàn bộ lỗi nội dung/mạng mới sang `AppError` (`LL-CNT-701..705`, `LL-NET-205`, `LL-AUD-307`, `LL-EVAL-502`).

---

## 3. Tiêu chí Nghiệm thu (`Gate M2` Exit Criteria)

- [ ] Pass **100% toàn bộ 42 Test Cases (`TC-01..TC-42`)** trong `SPEC-QA-01` (gồm `TC-16, 18, 24..30, 32, 35, 37, 39`).
- [ ] Initial Web JS bundle vẫn **`< 180KB gzipped`** trên CI.
- [ ] Pass `npm run validate:packs` (`Zod` validator) cho toàn bộ JSON `ScenarioPack`, `ExamPack` & `LanguageProfile`; ảnh `.webp <= 50KB/file` và clip HSKK `.m4a <= 40KB/clip`.
- [ ] Cập nhật `docs/PROJECT_STATE.md`: `M2 = COMPLETED`, các **`FR-08 (Full), FR-09 (Full), FR-10, FR-11, FR-13, FR-15 = DONE`**.
