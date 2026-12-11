# Benchmark UI/UX — StudyChill (studychill.net)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `RES-UX-SC-01` |
| **Loại** | Ghi chú nghiên cứu (đầu vào cho đợt nâng cấp thị giác LingoLive) |
| **Ngày chụp** | `2026-12-11` |
| **Phạm vi** | 30 template trang công khai × desktop `1440×900` + mobile `390×844`, cùng 17 ảnh trạng thái tương tác |
| **Ảnh chụp** | `screens/` — **không commit** (đã thêm vào `.gitignore`), chỉ dùng tham khảo nội bộ |

> **Phạm vi và giới hạn**: Chỉ chụp trang công khai và tôn trọng danh sách `Disallow` trong `robots.txt` (`/login`, `/my-library`, `/vocab/study`, `/video/`…). Bài báo (287) và tài liệu (688) dùng chung template nên mỗi loại chỉ chụp một trang đại diện. Các màn làm bài thật (nghe chép, luyện đề) yêu cầu đăng nhập nên **chưa quan sát được**. Mục tiêu là học **pattern**, không sao chép linh vật, minh họa hay nhận diện thương hiệu.

## 1. Danh mục ảnh

Tên file: `<trang>--<desktop|mobile>-<fold|full>.jpg` (fold = màn đầu, full = toàn trang). Ảnh tương tác: `x-<luồng>-<bước>.jpg`.

| Nhóm | Trang |
| :--- | :--- |
| Hub & thương hiệu | `home`, `about`, `ung-ho`, `dang-ky-ctv`, `x-home-ban-do-1` (overlay Bản đồ), `x-home-mob-menu-1` |
| Luyện nghe | `listening` (workspace 3 cột), `listening-dictation`, `listening-dictation-toeic`, `listening-passage`, `listening-fill-blank`, `listening-video`, `listening-lo-trinh` |
| Luyện đọc | `reading`, `reading-bao-song-ngu`, `reading-bao-song-ngu-article` (+ `x-article-1/2`), `reading-scanning-skimming` |
| Luyện đề | `luyen-de`, `toeic-part1-lv1`, `toeic-part5-lv1`, `toeic-full-test`, `x-toeic-p1-mob-1` |
| Ngữ pháp & từ vựng | `ngu-phap` (+ `x-ngu-phap-1/2`, `x-ngu-phap-mob-1`), `vocab-notebook*` (bị chặn bằng modal đăng nhập) |
| Cộng đồng | `community`, `bang-xep-hang`, `documents`, `documents-detail` |
| Pháp lý | `chinh-sach`, `chinh-sach-dieu-khoan` |

`screens/pages-meta.json`: tiêu đề, cây heading và chiều cao từng trang (desktop).

## 2. Ngôn ngữ thị giác

| Yếu tố | Quan sát |
| :--- | :--- |
| **Bảng màu** | Nền kem ấm (`rgb(243,238,227)`), chữ và viền xanh navy đậm, nút chính xanh rừng đậm, nhấn vàng mù tạt. Mỗi tính năng có một màu pastel riêng (lime, hồng, teal, cam đào) để nhận diện nhanh. |
| **Nền** | Hoa văn rất nhạt: lưới giấy kẻ ô, hình tam giác/tròn/vuông rải rác. Tạo chiều sâu mà không gây rối. |
| **Typography** | `Plus Jakarta Sans`. Tiêu đề hero rất đậm, giãn chữ âm. Eyebrow in hoa giãn chữ (`LUYỆN ĐỌC · SONG NGỮ`). **Từ khóa được tô highlight** bằng khối màu hoặc nét gạch kiểu bút dạ (`Đọc báo [song ngữ]`, `Nghe chép [chính tả]`). |
| **Hình khối** | Kiểu "sticker" (neo-brutalist mềm): viền đậm 2px, **bóng đổ lệch cứng** không blur, bo góc 16–24px, chip dạng viên thuốc. Card "Bản đồ" có hai lỗ bấm giấy giả. |
| **Linh vật** | Chillo xuất hiện ở hero, màn trống, modal đăng nhập, góc card, nút chat nổi, mỗi chỗ một tư thế (đọc sách, đeo tai nghe, vẫy tay). Linh vật là nguồn cảm xúc chính của sản phẩm. |
| **Số lớn** | Mốc tiến độ hiển thị bằng số khổng lồ (`250+`, `450+`, `990`, `10.000+`), dễ quét mắt. |
| **Trang trí theo ngữ cảnh** | Card bài nghe có waveform giả, chữ chìm cỡ lớn (`LISTEN`, `READ`, `01`) làm nền. |
| **Tiện ích đọc** | Nút chế độ tối và chỉnh cỡ chữ `A- / A+` ngay trong workspace. |

## 3. Kiến trúc thông tin & điều hướng

1. **Trang chủ là hub, không phải form**: hero, rồi "Bản đồ" (4 card lớn + 4 card nhỏ), rồi "Game nổi bật" (4 card, mỗi card một màu, ảnh xem trước, 2 gạch đầu dòng giá trị, nút `CHƠI NGAY`).
2. **Overlay "Bản đồ" toàn cục** (nút trên header, đóng bằng `ESC`): danh sách 8 tính năng có số thứ tự, nhãn `HOT`, sao đánh giá, cạnh một quả địa cầu vẽ nét có ghim tính năng, cuối là 4 ô truy cập nhanh. Hoạt động như command palette có hình minh họa.
3. **Mọi trang mục có cùng khung hero**: eyebrow, tiêu đề có highlight, mô tả một dòng, **một** nút chính, cụm chỉ số. Sau đó mới đến nội dung.
4. **Workspace luyện tập 3 cột** (desktop, `listening`): sidebar trái liệt kê Part; giữa là lưới card bài (huy hiệu mức `450+`, waveform, % hoàn thành, nút play); cột phải có vòng tiến độ, số liệu và "Làm gần đây". Toggle phân đoạn `Theo cấp độ / Theo dạng câu`.
5. **Mobile**: thanh tab dưới **theo module** (Luyện đề / Luyện Nghe / Luyện Đọc), cụm CTA dính đáy ở trang chủ, chip "chặng" cuộn ngang, cây chuyên đề dạng timeline dọc.

## 4. Ngôn ngữ tiến độ thống nhất: "Chặng"

- Mọi module đều nói cùng một ngôn ngữ: **5 chặng `250+ → 450+ → 650+ → 800+ → 990`** kèm tên cảm xúc (Khởi động, Phản xạ, Tăng tốc, Bứt phá, Về đích).
- Mỗi module hiển thị chặng theo một kiểu: vòng tròn nối nhau đậm dần (ngữ pháp), hàng card nền navy (đọc báo), timeline dọc có huy hiệu (nghe chép).
- **Checkpoint khóa**: `Checkpoint 250+ — Xong 8/9 chuyên đề để mở` với thanh tiến độ mảnh.
- Bộ ba chỉ số lặp lại khắp nơi: `Đã học · Cần ôn · Tiến độ %`.

## 5. Luồng chọn bài luyện (trang Part TOEIC)

Tiêu đề hỏi người học: **"Hôm nay bạn muốn luyện thế nào?"**, linh vật ở góc, bộ ba chỉ số `Đã làm / Chưa làm / Cần ôn sai`.

- **Bước 1 — Chọn chế độ**: thẻ radio lớn có icon, tiêu đề và mô tả. Ví dụ: Tiếp tục học, Ôn lại câu sai, Tạo bài ngẫu nhiên, Xem lại bài chữa. Thẻ chưa khả dụng làm mờ và có lý do ("Chưa có câu nào chấm sai").
- **Bước 2 — Kiểu luyện**: thẻ có gợi ý cho người mới.

Đây là thiết kế "từng bước, có ngữ cảnh". Ngược lại, LingoLive đang dùng 4 dropdown song song.

## 6. Động lực & game hóa

EXP mỗi hoạt động, bảng xếp hạng (Tuần / Tháng / Mọi lúc / **Chuỗi ngày**), vinh danh top 3 theo tháng bằng avatar, card "Một chút động lực" với câu trích dẫn, nhãn `HOT`, sao, số liệu xã hội (`10.000+ học viên`).

## 7. Điểm yếu — không nên học

| Vấn đề | Bằng chứng | LingoLive hiện tại |
| :--- | :--- | :--- |
| Chặn bằng tường đăng nhập | `vocab-notebook*`, `listening-passage`, `listening-dictation-toeic` | Local-first, không cần tài khoản (lợi thế) |
| **Lộ lỗi thô tiếng Anh** cho người dùng | `x-lo-trinh-mob-1`: "Authentication credentials were not provided."; `toeic-full-test` | `ErrorSurface` + mã `LL-*` (tốt hơn) |
| Tải nặng | Không đạt `networkidle` sau 45 giây; minh họa hero PNG lớn | Ngân sách `< 180KB` gzipped |
| Tương phản thấp | Chữ xám cỡ ~11px trên nền kem (mô tả card) | Token v2 đạt WCAG AA |
| Upsell trong lúc học | Banner Premium 499K/năm ở trang Nghe chép | Không có |
| Điều hướng thiếu nhất quán | Có trang có tab module trên đầu, có trang không | 3 tab cố định |

## 8. Bài học áp dụng cho LingoLive (đề xuất, chưa chốt)

| # | Pattern | Áp dụng | Ràng buộc liên quan |
| :--- | :--- | :--- | :--- |
| L1 | Trang chủ là hub với **một CTA chính** | Hero "Nói ngay" + "Tiếp tục bài lộ trình"; chuyển kho 700 tình huống sang tab Khám phá | `OD-05` (4 tab), `WP-2.7` |
| L2 | Luồng chọn bài "từng bước" bằng thẻ radio | Thay 4 dropdown bằng các bước: mục tiêu → tình huống → chế độ; thẻ bị khóa phải nêu lý do | `BR-05/08` (Exam, A0) |
| L3 | Ngôn ngữ tiến độ "chặng" thống nhất | CEFR `A0 → C2` thành chặng có tên cảm xúc; checkpoint khóa | Lộ trình 15 bài hiện có |
| L4 | Card kiểu sticker + highlight từ khóa + eyebrow | Thêm vào token và primitive (viền đậm, bóng lệch cứng, `<mark>` kiểu bút dạ) | `tokens.css`, WCAG AA |
| L5 | Màu nhận diện theo tính năng | Roleplay / Coach / Exam / Shadowing mỗi chế độ một màu pastel | Không chỉ dùng màu để mã hóa trạng thái |
| L6 | Linh vật / minh họa cho màn trống, Warm-up, Debrief | SVG nhỏ, lazy-load, **không** đưa vào bundle ban đầu | `ADR-001`, ngân sách `< 180KB` |
| L7 | Overlay "Bản đồ" kiểu command palette | Bảng truy cập nhanh `Ctrl/⌘+K`: tình huống, chế độ, thư viện | Hệ thống overlay `UX-1` |
| L8 | Workspace 3 cột trên desktop | Thư viện/Khám phá: sidebar lọc, lưới card, cột tiến độ | Responsive `390px` |
| L9 | Câu động viên + chuỗi ngày nổi bật | Câu động viên tại Debrief, mốc chuỗi ngày | Không thêm tầng mạng/xã hội |
| L10 | Font cá tính | Cân nhắc webfont Latin + Vietnamese tự host (subset `woff2`) | **Xung đột** `SPEC-UX-V2` §7 ("không thêm font") — cần quyết định |
