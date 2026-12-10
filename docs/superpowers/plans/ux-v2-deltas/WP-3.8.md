# WP-3.8 — "Nghe thử" giọng AI phát trên máy người dùng (`D-3`, `UX-STG-34`) (delta)

Nhánh `claude/fervent-cray-9a3hkw`. Không sửa `docs/` khác ngoài `PROJECT_STATE.md` (dòng `D-3`) và `CHANGELOG.md`; file này ghi quyết định, hành vi, chi phí và rủi ro. `OPEN-ITEMS.md` §C-03 và `WP-2.8.md` còn mô tả cơ chế clip tĩnh cũ, cần gộp sau.

## 1. Quyết định

**Không phân phối clip tĩnh.** Nút _Nghe thử giọng {{voice}}_ không còn đọc bảng `voicePreviewClips.ts` (đã xóa). Khi bấm, app tạo mẫu giọng **ngay trên máy người dùng bằng key của chính họ** rồi phát.

**Lý do tránh phân phối audio**: chưa rõ điều khoản Gemini có cho phép đóng gói/phân phối lại audio do model sinh trong bản build công khai hay không; clip tĩnh còn buộc phải sinh lại khi model đổi giọng, thêm `~8 x 40 KB` vào precache và phải duyệt pháp lý (`D-3`). Sinh tại chỗ không chuyển giao audio nào từ chúng ta tới người dùng: người dùng tự gọi API bằng key của mình (cùng mô hình BYOK với phiên luyện nói).

## 2. Hành vi

- Module `src/state/voicePreview.ts` (`startVoicePreview`), nút trong `m4/SpeakingPartnerBar.tsx`.
- Chỉ hiện khi `SessionState === 'Idle'` **và** có key đang dùng; không có key thì ẩn (CTA _Nói ngay_ mới là nơi dẫn tới KeyVault, `UX-NAV-19`); đang có phiên thì ẩn và hủy preview đang chạy.
- Bấm: `adapters.audio.initOnUserGesture()` chạy **đồng bộ** đầu tiên trong click (ADR-002, iOS Safari), rồi mới `await`. Model Live lấy từ `settings.liveModelId` + `discoveredLiveModels` qua `resolveModelFallbackCandidates` (BR-01, không có model nào hardcode); thiếu model -> `LL-NET-207`.
- Mở `LiveWsClient` với `voiceName`, `disableAutoVad`, `allowClientContent`, `omitInputLanguageCodes`. **Chỉ gửi sau `setupComplete`**: một `clientContent` "Đọc đúng câu sau, không thêm gì: <câu chào 1 dòng theo ngôn ngữ>" (`en/zh/ja/ko`; ngôn ngữ tùy chỉnh dùng câu tiếng Anh).
- Thu PCM 24 kHz tới `turnComplete`; trần `8 s` kể từ chunk đầu hoặc `512.000` ký tự base64 (≈ `8 s`), tổng chờ `15 s` (`LL-LIVE-401`). Đóng WS ngay khi xong, phát bằng `playPcm24kChunks` của engine dùng chung.
- Cache trong bộ nhớ theo `(voice, language)`, tối đa `16` mục, **không** ghi IndexedDB/server/WAV. Lần sau phát lại không mở WS (không tốn quota); mất khi tải lại trang.
- Trạng thái: nút đổi thành _Đang tạo giọng…_ (bấm lần nữa = hủy); đóng sheet, đổi giọng hoặc có phiên bắt đầu thì abort: đóng WS, `flushPlayback()`.
- Lỗi hiện ngay dưới nút bằng `InlineAlert` + `formatUiError`: offline `LL-NET-201`, ngữ cảnh không an toàn `LL-AUD-301`, không key `LL-AUTH-101`, `429`/quota `LL-NET-205`, thiếu model/`1007` `LL-NET-207`, đóng bất thường `LL-NET-202`, quá giờ `LL-LIVE-401`, `AudioContext` không mở `LL-AUD-304`. Không log key, URL `?key=`, transcript hay body.

## 3. Chi phí quota

Một phiên Live ngắn cho mỗi cặp (giọng, ngôn ngữ) chưa cache: một lượt vào ~`60` token văn bản và `<= 8 s` audio ra (cùng bậc với ~`8 s` của một lượt AI trong phiên thường, xem bảng token Cài đặt). Dò 8 giọng x 4 ngôn ngữ chỉ tốn tối đa `32` phiên ngắn mỗi lần mở app; free tier có thể trả `429` nếu bấm dồn (hiện `LL-NET-205`, không retry tự động).

## 4. Rủi ro

- Model Live "native audio" có thể không nhận `clientContent` ở mọi phiên bản (app đã dựa vào nó cho nudge/Exam); nếu không có audio, kết thúc bằng `LL-NET-202`/`LL-LIVE-401` chứ không treo.
- Model có thể thêm lời dẫn dù đã dặn "không thêm gì"; bị cắt ở `8 s`.
- Mẫu cache có thể lệch giọng nếu model đổi; cache chỉ sống trong phiên trang.
- Ngôn ngữ tùy chỉnh đọc câu tiếng Anh (chưa có bảng câu chào theo profile).

## 5. Test

`tests/state/voicePreview.test.ts` (9): AudioContext mở đồng bộ trước mọi socket, không gửi gì trước `setupComplete`, cache hit không mở WS, không key/offline/insecure/thiếu model không mở WS, `429` -> `LL-NET-205`, quá giờ, trần audio, hủy giữa chừng đóng WS và flush, không có key trong lỗi. `tests/ui/ux-voice-preview.test.tsx` (5): ẩn khi không key/đang có phiên, trạng thái đang tạo, lỗi `LL-*`, hủy. E2E `tests/e2e/ux-v2-voice-preview.spec.ts` (chromium + mobile-chromium, `setupMockLiveWs`): Setup -> Bạn đối thoại AI -> Nghe thử -> _Đang tạo giọng…_ -> audio mock -> nút trở lại -> bấm lại phát từ cache (không mở WS thứ hai).

## 6. Cần kiểm trên thiết bị thật

- `AudioContext` trên iOS Safari: tạo trong click rồi phát sau `~1-3 s` chờ mạng (autoplay có thể chặn nếu context bị `suspended` lại).
- Bluetooth: đổi route/độ trễ khi phát mẫu ngắn; mẫu đầu có thể mất vài trăm ms đầu.
- Capacitor/Tauri: WS tới Gemini từ webview và `playPcm24kChunks` của engine native.
- Chất lượng thật của 8 giọng ở `zh/ja/ko` và việc model đọc đúng nguyên văn.
