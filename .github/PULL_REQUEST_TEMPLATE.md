## Mô tả thay đổi (Summary)
<!-- Tóm tắt ngắn gọn thay đổi và lý do -->

## Liên kết Tài liệu & Yêu cầu (Traceability)
- **Feature / Bug ID**: <!-- vd: FR-03, UC-04, R-03 -->
- **Milestone**: <!-- M0 / M1 / M2 / M3 -->
- **Tài liệu Spec/ADR đã cập nhật (nếu đổi hành vi)**: <!-- link file hoặc "Không đổi Spec" -->

## Danh sách Kiểm tra Bắt buộc (PR Checklist)
- [ ] `npm run lint` và `tsc --noEmit` không có lỗi.
- [ ] Unit tests (`Vitest`) & E2E Mock-WS (`Playwright`) pass 100%.
- [ ] Initial Web JS bundle (`dist/index.html` script + modulepreload) vẫn **< 180KB gzipped**.
- [ ] Không chứa API key thật, `.env` hay log nhạy cảm ra console.
- [ ] Đã cập nhật `docs/PROJECT_STATE.md` (nếu đổi trạng thái `FR` / Milestone) và dùng mã lỗi chuẩn `LL-<DOMAIN>-<NNN>`.
- [ ] Đã cập nhật `CHANGELOG.md` (nếu là PR `feat:` / `fix:` / `perf:`).

## Kiểm thử Thiết bị Thật (Bắt buộc nếu đụng tới Audio / WS / Exam Timer / PWA)
- [ ] Chrome/Edge Desktop (Tai nghe / Loa ngoài)
- [ ] Safari iOS qua HTTPS Preview URL (Kiểm tra `AudioContext.resume()` & Self-Playback WAV)
- [ ] Android Chrome / Capacitor (Nếu liên quan Mobile)
