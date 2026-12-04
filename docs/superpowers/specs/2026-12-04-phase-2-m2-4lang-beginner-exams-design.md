# Phase 2 / M2 — Full 4 Languages, Beginner A0→A1 & Full Exam Suite Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P2-M2` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-phase-1-m1-core-web-pwa-design.md](2026-12-04-phase-1-m1-core-web-pwa-design.md) · [02-pedagogy-and-curriculum.md](../../02-pedagogy-and-curriculum.md) · [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) · [ADR-004](../../adr/ADR-004-lightweight-cjk-phonetics.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

Mở rộng nền tảng Web/PWA `M1` thành **hệ thống luyện Speaking đầy đủ 4 ngôn ngữ, hỗ trợ trọn vẹn người mất gốc (`A0→A1`) và toàn bộ bộ đề chứng chỉ**, đồng thời **bảo toàn giới hạn `< 180KB gzipped`** cho initial JS bundle.

### In-Scope (Đợt 1B)
1. **Thêm Tiếng Nhật (`JA`) & Tiếng Hàn (`KO`) + Ngôn ngữ tùy chỉnh (`FR-08`)**:
   - **`JA`**: Parser `{kanji|kana}` render React `<ruby>` an toàn (`<rt> >= 0.6875em`, **cấm** `dangerouslySetInnerHTML`, **cấm** nhúng `kuromoji` 17MB, `BR-10`, `BR-11`), tốc độ đo bằng **`CPM` (`ký tự/phút`)**, rubric kiểm tra `Plain / Desu-Masu / Keigo` + trợ từ.
   - **`KO`**: Thuật toán Hangul Jamo → Revised Romanization bằng TS thuần (`~2KB`), tốc độ `SPM`, rubric kiểm tra đuôi kính ngữ (`-습니다/-아요/반말`) & tiểu từ.
   - Cho phép nạp thêm `LanguageProfile` JSON mới (`FR-08`).
2. **Trọn bộ Người mới bắt đầu `Beginner A0→A1` (`FR-11`, `UC-02`)**:
   - **Quick Placement 3 phút**: Thử thách 4 nấc tăng dần, gán CEFR `A0/A1/A2/B1+` (`TC-37`).
   - **UI-Text Vietnamese Scaffolding + Pure Target-Language AI Audio (`BR-08`)**: Chống *Accent Bleed*; hiển thị `templates[]` từng lượt, `Sound / Tone Bootcamp`, `Slow Mode` (`playbackRate 0.85x`, `BR-33`), và nút **Nghe lại câu AI gần nhất** từ cache RAM (0 token).
3. **Full Exam Suite (`FR-09`, `FR-10`)**:
   - **IELTS Speaking (Parts 1–3)**: Part 1 & Part 3 linh hoạt theo lượt (`[Xong câu trả lời]` / PTT), Part 2 `60s` Prep + `Scratchpad` + `120s` Long Turn, sub-scores số nguyên `4..9` + làm tròn `0.5` (`SPEC-SCORE-01` §1.1).
   - **HSKK (Sơ / Trung / Cao — 3 cấp riêng)**: Timer & cấu trúc chuẩn từng cấp, phát clip mẫu lazy-load `.ogg/.opus` (`<= 40KB/clip`), chấm trọng số `35/25/25/15`.
   - **TOPIK Speaking (`6 câu, 0–200 → Cấp 1–6`)** & **BJT (`0–800 → J5–J1+`)** + JLPT `N5–N1` Topic Speaking (`TC-29`).
4. **BYO Content (`FR-13`) & Shadowing Drill (`FR-15`)**:
   - Dán JD / bài đọc / kịch bản 1 dòng (`<= 4,000` ký tự, `BR-27`) kèm fallback trực tiếp khi REST `429` (`TC-39`).
   - `ShadowingStage`: Khóa auto-VAD, phát từng câu mẫu qua `clientContent`, giữ audio mẫu trong RAM để đối chiếu A/B với clip WAV vừa nhại (`BR-28`, `TC-35`).

### Out-of-Scope (Đẩy sang M3)
- `Capacitor` Android/iOS native plugin, `@capacitor-community/sqlite`, `Tauri` Desktop, `Daily Voice Diary`, `4-3-2`, `Debate`, `Live Interpret` (`TranslationConfig`), `Study Path`, `Weakness Radar`, `Anki CSV`.

---

## 2. Yêu cầu Tích hợp Lõi từ M1
- Tái sử dụng nguyên vẹn `AudioEngineAdapter`, `TurnWavRecorder`, `LiveWsClient` và `RestEvaluatorClient` từ `M1` — chỉ mở rộng `packs/`, `core/languages/{ja,ko}`, `core/scoring/` và `ui/` components (`QuickPlacement`, `ShadowingStage`, `ByoContentModal`).
- Mở rộng Evaluator prompt schema (`DOC-05`) yêu cầu trả `{kanji|kana}` cho mọi câu ví dụ khi `language === 'ja'`.

---

## 3. Tiêu chí Nghiệm thu (`Gate M2` Exit Criteria)

- [ ] Pass **100% toàn bộ 40 Test Cases (`TC-01..TC-40`)** trong `SPEC-QA-01`.
- [ ] Initial Web JS bundle vẫn **`< 180KB gzipped`** (verify CI không bị phình do gói tiếng Nhật/Hàn hoặc bộ đề).
- [ ] Pass `Zod` validator cho toàn bộ JSON `ScenarioPack` & `ExamPack`; ảnh `<= 50KB/webp` và clip HSKK `<= 40KB/opus`.
- [ ] Cập nhật `docs/PROJECT_STATE.md`: `M2 = COMPLETED`, các `FR-08..15` = `DONE`.
