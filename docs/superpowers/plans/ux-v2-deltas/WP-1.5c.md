# Delta WP-1.5c — Mốc hành trình theo ngôn ngữ, bộ máy XP và `xpAwarded` (UX-1.5)

Nhánh `feat/ux-1.5-visual-foundation`. Gói gồm 3 task:

| Task | Nội dung                                                                                   | Commit                                                                                                                            |
| :--- | :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| 9    | Kiểu `JourneyAnchor` / `SessionXpAward`, schema, backup, gộp đồng bộ, `mapBandToCefrFloor` | `67c4fcc`, sửa vòng 1 `403a609`                                                                                                   |
| 10   | Bộ máy thuần `src/core/scoring/xpProgress.ts`                                              | `d4c5d54`, sửa theo phán quyết `80afc69`                                                                                          |
| 11   | Nối dây vào tầng state: mốc `placement`, mốc `self`, `xpAwarded` khi lưu phiên             | `977f5bb` (sửa engine), `c242b90` (nối dây), `c0b47cb` (`bandEditedByUser`), `1e0c32f` (XP không chặn lưu phiên, ghi mốc im lặng) |

Theo ràng buộc chung, gói **không sửa trực tiếp** `docs/specs/*`, `PROJECT_STATE.md`, `CHANGELOG.md`: các mục ở §3 để Task 12 gộp.

Gói **chưa có giao diện**. Người dùng chưa thấy XP hay chặng ở đâu (thanh XP, `StageTrack`, chip "Bước n/N" thuộc `WP-2.9`). Thay đổi người dùng "chạm" được chỉ là dữ liệu: settings có thêm `speakingJourneyByLanguage`, phiên mới lưu có thêm `xpAwarded`, cả hai đi qua backup và Cloud Sync.

## 1. Hành vi đổi

### 1.1 Kiểu và schema (Task 9)

- `src/core/storage/types.ts`:
  - `JourneySource = 'placement' | 'checkpoint' | 'self'`;
  - `JourneyAnchor = { cefr: CefrLevel; anchoredAt: number; source: JourneySource }`;
  - `SessionXpAward = { speaking: number; completion: number; mistakes: number; rulesVersion: number }`;
  - `AppSettings.speakingJourneyByLanguage?: Partial<Record<LanguageCode, JourneyAnchor>>`;
  - `SessionRecord.xpAwarded?: SessionXpAward`.
- `src/core/storage/schemas.ts`:
  - `JourneyAnchorSchema`: `cefr` theo `CefrLevelSchema`, `anchoredAt` hữu hạn và `≥ 0`, `source` là enum.
  - `SessionXpAwardSchema`: 3 số không âm, `rulesVersion` là số nguyên không âm.
  - `AppSettingsSchema.speakingJourneyByLanguage = safeRecord(JourneyAnchorSchema).nullish()`, `null` của D1 thành "không có". Khóa prototype bị từ chối.
  - `SessionRecordSchema.xpAwarded` cũng `nullish`.
- **Không migration**: cả hai là trường JSON tùy chọn (IndexedDB, SQLite, D1).
- **Backup** (`BackupCrypto.ts`): `sanitizeSettingsForBackup` chép mốc từng ngôn ngữ qua `setSafeOwnProperty` (bỏ khóa prototype, chỉ chép `cefr`/`anchoredAt`/`source`, không chia sẻ tham chiếu). Bản xuất phiên chép riêng `xpAwarded`. Backup cũ nhập vào không tự sinh mốc.

### 1.2 Gộp mốc khi đồng bộ và khôi phục (Task 9)

`mergeJourneyAnchors(local, incoming)` trong `settingsSync.ts`, được gọi ở **cả hai** hàm gộp `mergeMonotonicSettingsFields` và `mergeLocalSyncFields`. Mọi đường gộp của `IndexedDbAdapter` và `CapacitorSqliteAdapter` (khôi phục backup, áp bản ghi từ xa, hòa, bản đến cũ hơn) đều đi qua một trong hai hàm, nên không cần sửa adapter. Máy chủ `functions/api/sync.ts` lưu payload nguyên vẹn, không lọc trường mới.

Luật gộp theo từng ngôn ngữ:

1. Mỗi phía đều tùy chọn. Map hay mục bị thiếu **không bao giờ xóa** phía kia (thiết bị chạy bản cũ có Zod sẽ bỏ trường lạ).
2. Mốc đã xác minh (`checkpoint` hoặc `placement`) luôn thắng `self`, bất kể mức và thời điểm.
3. Giữa hai mốc đã xác minh:
   - mức CEFR cao hơn thắng (**không bao giờ hạ cấp**), kể cả khi đó là `placement` gặp `checkpoint` thấp hơn;
   - cùng mức thì `checkpoint` thắng `placement`;
   - cùng nguồn, cùng mức thì giữ `anchoredAt` **sớm hơn**.
4. Giữa hai mốc `self`:
   - **cùng mức** thì giữ `anchoredAt` **sớm hơn** (sửa ở `403a609`);
   - khác mức thì mốc mới hơn thắng (`self` đi theo band người dùng sửa); trùng thời điểm thì mức cao hơn thắng, chỉ để thứ tự xác định.
5. Khóa prototype (`FORBIDDEN_RECORD_KEYS`) và mục sai dạng bị bỏ. Đầu ra là bản sao mới, đầu vào không bị sửa.

**Lệch có chủ ý so với chữ của spec §5.5** ("cùng nguồn thì `anchoredAt` mới hơn thắng"): với cùng mức, gói giữ `anchoredAt` sớm hơn, theo câu khác cùng mục "Mốc mới cùng mức thì giữ nguyên `anchoredAt` (XP trong chặng không mất)". Khác mức thì luật "không hạ cấp" (mốc xác minh) hoặc "mới hơn thắng" (mốc `self`) đã quyết định.

**Tính chất đại số**: phép gộp giao hoán và lũy đẳng. Nó chỉ **kết hợp** khi không có hai mốc `self` cùng mức. Chuỗi như `self` B1@100 / B2@200 / B1@300 cho kết quả phụ thuộc thứ tự gộp. Test thuộc tính kiểm cả ba tính chất trên một tập 8 mốc và bỏ qua phép kết hợp cho bộ ba có hai mốc `self` cùng mức.

**Mốc đã gộp chưa được đẩy lại ngay**: `mergeMonotonicSettingsFields` không tăng `updatedAt`, nên mốc vừa gộp từ máy khác chỉ được đẩy lên ở lần ghi settings cục bộ kế tiếp. Đây là hành vi sẵn có, giống `studyPathProgress` / `completedSituationIds`.

### 1.3 Band → CEFR sàn (Task 9, chuyển module ở Task 11)

`mapBandToCefrFloor(language, band)`, nay ở **`src/core/languages/bandCefrFloor.ts`**. Task 11 tách nó khỏi `LanguageRegistry.ts` để hàm nằm trong chunk lazy của XP thay vì entry; `LanguageRegistry` export thêm `CEFR_TO_BAND_BY_LANGUAGE` và `matchBandToCatalogLevel` cho module này.

- Band được chuẩn hóa bằng `matchBandToCatalogLevel`, sau khi bỏ dấu `+` của mã CEFR (`B1+` → `B1`).
- Kết quả là CEFR **cao nhất** có band trong `CEFR_TO_BAND_BY_LANGUAGE` nằm **ở hoặc dưới** mức đó theo thứ tự catalog. Hòa (ko C1/C2 = TOPIK 6) thì lấy CEFR thấp hơn.
- Ngôn ngữ ngoài 4 ngôn ngữ dựng sẵn, hoặc band không nhận ra, cho `A0`.
- `mapBandToCatalogLevel` (hàm cũ) giữ nguyên hành vi: không khớp thì vẫn mặc định B1 / HSK 3 / N3 / TOPIK 3.

| Ngôn ngữ                                 | Band → CEFR                                                                                                                                  |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| en                                       | A0..C2 → chính nó; IELTS 5.5 → B1, 6.5 → B2, 7.5 → C1, 8.0 / 8.5 → C2; TOEIC 140+ → B1, 180+ → C1; B1+ → B1                                  |
| zh                                       | A0; HSK 1 / HSK 1-2 → A1; HSK 2 → A2; HSK 3, HSK 4 → B1; HSK 5 → B2; HSK 6 → C1; HSK 7 / 8 / 9 / 7-9 / 7–9 → C2; mã CEFR → qua HSK tương ứng |
| ja                                       | A0; N5 / J5 → A1; N4 / J4 → A2; N3 / J3 → B1; N2 / J2 → B2; N1 / J1 → C1; N1+ / J1+ → C2                                                     |
| ko                                       | A0; TOPIK 1 / TOPIK I → A1; TOPIK 2 → A2; TOPIK 3, TOPIK 4, TOPIK II → B1; TOPIK 5 → B2; TOPIK 6 (và C1 / C2) → C1                           |
| khác / tự thêm                           | luôn A0                                                                                                                                      |
| band lạ (`en` "whatever", `zh` "HSK 99") | A0 (không phải mặc định B1 cũ)                                                                                                               |

Test khẳng định bảng phủ **đúng** mọi `bandOptions` của 4 hồ sơ dựng sẵn.

### 1.4 Công thức XP (Task 10, sửa ở `80afc69` và `977f5bb`)

Hằng số (`xpProgress.ts`, `XP_RULES_VERSION = 1`): `SPEAKING_XP_PER_10_SEC = 1`, `SPEAKING_XP_DAILY_CAP = 120`, `MIN_SESSION_COMPLETION_SEC = 60`, `COMPLETION_XP_PER_MIN = 2`, `COMPLETION_XP_MAX = 20` (mỗi phiên), **`COMPLETION_XP_DAILY_CAP = 20`** (mỗi ngày, mỗi ngôn ngữ), `MISTAKE_RESOLVED_XP = 25`, `STEP_XP = 100`. Hệ số chế độ: `shadowing`, `pronunciation`, `interpret` = 0.5; `placement` = 0; chế độ khác = 1.

Đặt `sec = max(0, activeSpeakingSec hữu hạn)`, `m` = hệ số chế độ, `ngày` = ngày địa phương của `endedAt ?? createdAt`.

- **Nói**: `min(floor(sec / 10 × m), max(0, 120 − XP nói đã có trong ngày))`. "Đã có" là tổng XP nói của các phiên trước **cùng ngôn ngữ, cùng ngày**. Phiên trước dùng `xpAwarded.speaking` đã ghi, nếu chưa có thì dựng lại theo thứ tự thời gian.
- **Xong buổi**: `max(0, min(floor(sec × 2 / 60), 20, 20 − XP xong buổi đã có trong ngày))`.
  - Chỉ trả khi `sec ≥ 60` và `m > 0`. Không nhân với `m`; `placement` (`m = 0`) được 0.
  - **Quy ước họ thi** (`exam_sim`): chỉ trả khi `(examPartFilter ?? 'all') === 'all'` **và** có `evaluation`. Làm lẻ một phần hoặc không có kết quả chấm thì không có XP xong buổi (XP nói vẫn có).
  - **Làm tròn**: `floor(sec × 2 / 60)` tức `floor(sec / 30)`. Phán quyết viết `2 × floor(sec / 60)`; hai cách trùng nhau ở số phút chẵn và ở mọi test của brief, khác ở phút lẻ (90 giây: 3 so với 2). Cả hai đều giữ bất biến bên dưới. Đổi là sửa một dòng.
  - **Phán quyết trần ngày**: thiếu trần ngày thì bất biến "một phiên dài không bao giờ được ít XP hơn cùng thời gian chia nhỏ" sai sau 600 giây/ngày (1.200 giây: 1 phiên = 120 + 20 = 140, 20 × 60 giây = 120 + 40 = 160). Có trần ngày 20 thì mọi cách chia trong một ngày cho tổng ≤ phiên dài, vì `Σ floor(xᵢ) ≤ floor(Σ xᵢ)` và hai trần ngày cắt tổng phiên vụn ở đúng `min(trần, floor(S·k))` mà phiên dài nhận. Hệ quả sản phẩm: thưởng "xong buổi" gần như chỉ một lần mỗi ngày mỗi ngôn ngữ. **Cần chủ sản phẩm xác nhận** (phương án khác: trần ngày 40, bỏ trần phiên).
- **Sửa lỗi**: `25 ×` số id trong `confirmedMistakeIds(phiên)` mà phiên này là **lần xác nhận thứ 3** (đúng 2 lần trước đó trong các phiên còn sống cùng ngôn ngữ). Mỗi lỗi chỉ được trả **một lần**.
  - `confirmedMistakeIds` = bỏ trùng (`decisionCalibration?.resolvedMistakeIdsConfirmed ?? evaluation.resolvedMistakeIds ?? []`) ∩ `injectedMistakeIds`, trừ mọi `pronunciationMetrics.sentences[].avoidedMistakeIds`. Chế độ `pronunciation` cho `[]`. Mảng `resolvedMistakeIdsConfirmed: []` rỗng vẫn được ưu tiên hơn `resolvedMistakeIds`.
- **Thứ tự thời gian** (`977f5bb`): phiên được xếp theo (`createdAt`, `id`). `computeSessionXpAward(phiên, priors)` chỉ coi một phiên là "trước" khi (`createdAt`, `id`) của nó **nhỏ hơn hẳn** của phiên đang tính, cùng ngôn ngữ, không có `deletedAt`. Trước đây hòa `createdAt` phụ thuộc thứ tự đầu vào.

Ví dụ: 600 giây nhập vai → 60 + 20 + 0 = 80. 59 giây → 5 + 0. 180 giây → 18 + 6. 600 giây Phát âm → 30 + 20. Ba phiên 600 giây trong một ngày cùng xác nhận `m1` → (60, 20, 0), (60, 0, 0), (0, 0, 25).

### 1.5 Chặng và bước (Task 10)

| Chặng | CEFR | `nameKey`            | XP mở Checkpoint | `stepsTotal` |
| :---- | :--- | :------------------- | ---------------: | -----------: |
| 1     | A0   | `uxJourney.stage.a0` |              150 |            2 |
| 2     | A1   | `uxJourney.stage.a1` |              300 |            3 |
| 3     | A2   | `uxJourney.stage.a2` |              600 |            6 |
| 4     | B1   | `uxJourney.stage.b1` |            1.100 |           11 |
| 5     | B2   | `uxJourney.stage.b2` |            1.900 |           19 |
| 6     | C1   | `uxJourney.stage.c1` |            3.000 |           30 |
| 7     | C2   | `uxJourney.stage.c2` |                — |            0 |

`computeJourney({ language, sessions, anchor })`:

- `lifetimeXp` = tổng mọi phiên còn sống của ngôn ngữ; `xpInStage` = tổng các phiên có `createdAt ≥ anchoredAt`, không bao giờ bị cắt.
- `stepIndex` = số bước **đã xong** (0 khi 0 XP), tối đa `stepsTotal`; `checkpointUnlocked = xpInStage ≥ ngưỡng`; `overflowXp` = phần vượt ngưỡng khi đã mở, ngược lại 0.
- `verified = source !== 'self'`; `nativeLabel = mapCefrToTargetBand(language, cefr)`; `lastSessionBreakdown` = award của phiên mới nhất.
- **C2**: `xpToCheckpoint null`, `checkpointUnlocked false`, `overflowXp 0`, `stepsTotal 0`, `stepIndex = floor(xpInStage / 100)` không trần.
- CEFR lạ trong mốc rơi về chặng 0.

`deriveSelfAnchor(language, sessions, fallbackBand, now)`: band = `targetBand` không rỗng của phiên còn sống mới nhất của ngôn ngữ, nếu không thì `fallbackBand`; `cefr = mapBandToCefrFloor` (không có band thì `A0`; ngôn ngữ tự thêm ra `A0`); `anchoredAt` = `createdAt` của phiên đầu tiên, không có phiên thì `now`.

### 1.6 Nối dây ở tầng state (Task 11)

- **Mốc `placement`** (`runPlacementWithGuard`, `sessionStore.ts`):
  - Chỉ ghi khi **đủ cả**: `!skipped && outcome.usedRestCall && !outcome.fallbackUsed && !outcome.warningCode && current.clips.length > 0`. Điều kiện nằm trong `placementJourneyAnchor()` của `placementRunner.ts` (chunk lazy).
  - `cefr` lấy thẳng từ `outcome.recommendedLevel` (`B1+` → `B1`), **không** qua `mapBandToCefrFloor`, nên ngôn ngữ tự thêm vẫn có mức thật.
  - Mốc đi trong patch `selectSetupAxis({ language, track, band, journeyAnchor })` (trường mới `SetupAxisPatch.journeyAnchor`) và được ghi **trong cùng một lần `saveSettings`** với trục cài đặt. Kể cả khi trục không đổi (band khuyến nghị trùng band hiện tại), mốc vẫn được ghi.
  - Gộp bằng `mergeJourneyAnchors`: không bao giờ hạ mốc đã xác minh. Mốc mới **cùng mức** với mốc hiện có (kể cả `self`) giữ `anchoredAt` cũ; khác mức thì chặng bắt đầu lúc `now`.
  - Logic số thứ tự yêu cầu (`reqSeq`, `axisSelectionSeq`) không đổi: kết quả cũ bị bỏ thì mốc cũng bị bỏ.
  - **Phần dư chấp nhận**: bài kiểm tra bị hủy **trong lúc** `selectSetupAxis` đang `await` vẫn có thể ghi trục và mốc (giống hành vi ghi trục có sẵn). Các cuộc đua đọc-sửa-ghi settings tự lành: phép gộp mốc là đơn điệu, và `ensureJourneyAnchor` tạo lại mốc `self` nếu bị mất.
- **Mốc `self`**:
  - Action mới `ensureJourneyAnchor(language)`: tạo mốc bằng `deriveSelfAnchor` **chỉ khi** ngôn ngữ chưa có mốc nào, rồi lưu bằng `updateSettings`. `fallbackBand` = `preferredBand` nếu đó là ngôn ngữ đang chọn.
  - `evaluationRunner` gọi nó sau khi lưu phiên thành công (cả nhánh `interpret`), chạy nền, lỗi bị nuốt, không chặn Debrief.
  - **Đi theo band người dùng sửa** (spec §5.5 "Mốc `self` đi theo band người dùng sửa"): patch có cờ mới `SetupAxisPatch.bandEditedByUser?: true`. Chỉ **ô chọn "Trình độ mục tiêu" của `QuickSetupBar`** truyền cờ này (đó là nơi duy nhất người dùng chọn thẳng band; ô cấp độ của `CatalogBrowser` chỉ là bộ lọc cục bộ, Settings không có ô band).
    - Khi có cờ và ngôn ngữ đích đang có mốc `self`, thì `cefr` = `mapBandToCefrFloor(ngôn ngữ, band mới)`. Cùng mức thì giữ `anchoredAt`; khác mức thì `anchoredAt = now` (đổi mức là chặng mới).
    - Band đến từ **chọn tình huống catalog, phát lại phiên, bài học lộ trình / Home hub, hay bài kiểm tra trình độ không xác minh** (bỏ qua, AI lỗi) vẫn đổi `preferredBand` (mục tiêu) như cũ, nhưng **không** dời mốc `self`. Nếu không, XP trong chặng đang hiển thị sẽ bị xóa liên tục.
    - Không bao giờ đụng mốc `placement`/`checkpoint`, không tạo mốc mới từ việc sửa band, không đổi mốc khi chỉ đổi ngôn ngữ hoặc track.
- **`xpAwarded`** (`evaluationRunner.ts`): tính bằng `computeSessionXpAward(phiên, sessions của store trừ chính id này)` **chỉ ở lần lưu đầu**. Phiên đã có `xpAwarded` (lưu lại khi chấm lại) giữ nguyên. Áp cho cả nhánh `interpret`.
  - Phép tính **không bao giờ chặn việc lưu phiên**: `withXpAward` bắt mọi ngoại lệ và lưu phiên không có `xpAwarded` (engine dựng lại sau bằng `resolveSessionXp`), vẫn tới Debrief. Không ghi log nội dung phiên.
- **Ghi mốc `self` im lặng**: `ensureJourneyAnchor` lưu qua `updateSettings(patch, { silent: true })` (tùy chọn mới). Lưu lỗi vẫn ném (người gọi nền nuốt lỗi) nhưng **không** đặt `lastAppError`, nên không hiện banner lỗi cho một việc chạy nền; lần lưu phiên sau sẽ thử lại.
- **Chunk**: `xpProgress` (kèm `bandCefrFloor`, `settingsSync`) là chunk lazy riêng. `appStore` nạp bằng `import()` (một hàm `loadXpEngine` dùng chung) chỉ khi cần: có `journeyAnchor`, hoặc có cờ `bandEditedByUser` và settings đã có map mốc. Lỗi nạp chunk chỉ bỏ qua mốc, không làm hỏng việc đổi trục. `evaluationRunner` import **tĩnh** vì nó đã là chunk lazy (`sessionStore` nạp bằng `import()`); như vậy đường lưu phiên không thêm `await` nào. Đã kiểm `grep -l XP_RULES_VERSION dist/assets/index-*.js`: không có kết quả.

## 2. Lưu ý và giới hạn đã biết

- **+25 của engine khác huy hiệu 3/3 của Sổ lỗi sai** (phán quyết). Engine đếm "lần xác nhận thứ 3 từ trước tới nay, một lần" từ chính các phiên, có tính xác định và chỉ trả một lần. Sổ lỗi sai (`MistakeBankManager`) có luật riêng:
  - lỗi tái xuất hiện khi đã `resolved` thì về `open` với `resolvedCount = 0`; đang `open` thì `resolvedCount` giảm 1;
  - chế độ Phát âm tăng `resolvedCount` tối đa tới 2 (không bao giờ tự lên 3/3).

  Vì vậy +25 có thể đến ở phiên khác với lúc huy hiệu 3/3 hiện, hoặc khi huy hiệu đã bị đặt lại. Không suy +25 từ chuyển trạng thái của Sổ lỗi sai.

- **Xóa phiên có thể trả +25 lần nữa**: `xpAwarded` không ghi id lỗi đã được trả. Xóa một phiên xác nhận trước đó làm số lần xác nhận giảm, nên phiên sau có thể lại là "lần thứ 3" và nhận +25. Xóa phiên đã là thao tác chủ động mất XP (spec §5.5), nên chấp nhận.
- **`xpAwarded` đã ghi có thể vượt trần ngày khi gộp nhiều thiết bị**: mỗi máy tính trần theo phiên nó biết lúc lưu. Sau đồng bộ, tổng trong ngày có thể vượt 120 / 20. Theo luật "XP ổn định (không tự giảm)", engine giữ nguyên giá trị đã ghi.
- **Lần lưu đầu thất bại**: `finalSession` (đã mang `xpAwarded`) vẫn thành `activeSessionRecord`, nên lần chấm lại **giữ** award tính ở lần lưu hỏng, không tính lại. Phiên cũ chưa có `xpAwarded` (hoặc phiên mà phép tính XP lỗi) được engine dựng lại tại chỗ (`resolveSessionXp`).
- **Sửa band thủ công vẫn đặt lại chặng `self`**: đổi sang band có mức CEFR khác ở `QuickSetupBar` đặt `anchoredAt = now`, XP trong chặng hiển thị về 0 (XP trọn đời không mất). Đây là chủ ý (đổi mức là chặng mới). Nơi mới nào cho người dùng chọn thẳng band (ví dụ ô band ở Settings sau này) phải truyền `bandEditedByUser: true`; nơi suy band từ nội dung thì không.
- **`UX-3` (Checkpoint)**: một lần hạ cấp do người dùng xác nhận sẽ bị đồng bộ khôi phục lại, vì phép gộp không bao giờ hạ mức đã xác minh. `UX-3` cần cơ chế ghi đè tường minh (dấu hạ cấp, hoặc `checkpoint` mới hơn có cờ).
- **Tồn đọng (chuyển `WP-2.9`) — lật band qua lại làm mất XP trong chặng**: mốc `self` lật B1 → B2 → B1 đặt lại `anchoredAt` ở mỗi lần đổi mức, nên quay về B1 cũng bắt đầu chặng mới và XP trong chặng về 0 (XP trọn đời không mất). `WP-2.9` phải quyết có nhớ thời điểm bắt đầu theo từng mức hay không **trước khi** hiện UI chặng.
- **Ghi chú cho `WP-2.9` (giao diện)**:
  - `stepIndex` là số bước **đã xong**; chip "Bước n/N" cho bước đang đi nên hiển thị `min(stepIndex + 1, stepsTotal)` khi chưa mở Checkpoint.
  - C2 có `stepsTotal = 0` (không giới hạn): không vẽ "n/0", dùng số bước hoặc trạng thái "Về đích".
  - Nơi đầu tiên gọi `BongCelebrate` phải gắn `animate` theo `celebrationsEnabled !== false` và có test (từ `WP-1.5b`).
  - Engine phải nạp lazy (`import()`); test chunk sẽ không tự bắt nếu ai đó import tĩnh `xpProgress` từ đồ thị entry, nên giữ lệnh `grep` ở §1.6 trong checklist.
- `interpret` giữ hệ số 0.5; chưa tách được phần tiếng Việt (spec: "builder xác minh"), để tinh chỉnh sau.

## 3. Mục cần sửa trong tài liệu (Task 12)

- **`SPEC-SCORE-01`** (`docs/specs/scoring-and-rubric-spec.md`): thêm mục §2.7 "XP nỗ lực và chặng hành trình" theo §1.4–§1.5: hằng số, công thức (gồm trần ngày xong buổi, làm tròn `floor(sec/30)`, quy ước họ thi, thứ tự (`createdAt`, `id`)), luật +25 của engine và chênh lệch với Sổ lỗi sai, ba giới hạn ở §2.
- **`SPEC-FUNC-01`**: mốc hành trình theo ngôn ngữ (§1.2, §1.6): điều kiện mốc `placement`, mốc `self` lưu sau phiên đầu và chỉ đi theo band người dùng chọn thẳng (`bandEditedByUser`), không bao giờ hạ cấp tự động.
- **`SPEC-API-01`** / schema dữ liệu: `AppSettings.speakingJourneyByLanguage`, `SessionRecord.xpAwarded`, luật gộp đồng bộ (§1.2), không migration.
- **Ngân sách chunk Stage 30 KiB → 31 KiB** (Task 9 vòng sửa, phán quyết: chunk dao động ±13 B chỉ vì hash, gate chập chờn). `scripts/check-bundle.mjs` đã là `31 * 1024`; tài liệu còn ghi 30 KiB ở:
  - `docs/specs/ui-ux-spec.md:324`;
  - `docs/specs/sdlc-and-cicd-spec.md:65`;
  - `docs/specs/qa-and-test-spec.md:128` và chữ `30.720 B` ở `:186`.
- **`SPEC-QA-01`**: thêm dòng cho `tests/core/storage/ux-v15-journey-anchor.test.ts`, `tests/core/languages/ux-v15-band-to-cefr.test.ts`, `tests/core/scoring/ux-v15-xp-progress.test.ts`, `tests/state/ux-v15-journey-wiring.test.ts`, `tests/ui/ux-v15-band-edit-flag.test.tsx`.
- **`CHANGELOG.md`**:
  - `feat(core): journey anchors per language with monotonic sync merge`;
  - `feat(core): xpProgress engine for effort XP, stages and steps`;
  - `fix(core): daily completion cap keeps long sessions ≥ split sessions`;
  - `fix(core): deterministic (createdAt, id) order for XP priors`;
  - `feat(state): record journey anchors and per-session XP awards`.

## 4. Số đo

### 4.1 Bundle (gzip-9, `npm run check:bundle`)

| Mốc                        | Entry `index-*.js` | Entry tổng (+ `theme-boot.js`) | `StageScreen` (trần) |
| :------------------------- | -----------------: | -----------------------------: | -------------------: |
| Trước gói (`25e5948`)      |            154.508 |                        155.035 |      30.718 (30.720) |
| Sau Task 9 (`403a609`)     |            154.549 |                        155.076 |      30.716 (31.744) |
| Sau Task 10 (`80afc69`)    |            154.549 |                        155.076 |               30.716 |
| Sau sửa engine (`977f5bb`) |            154.549 |                        155.076 |               30.716 |
| Sau Task 11 (`c242b90`)    |            154.828 |                        155.355 |               30.714 |
| Sau sửa `bandEditedByUser` |            154.846 |                        155.373 |               30.716 |
| Sau sửa vòng 1             |        **154.849** |                    **155.376** |               30.720 |

- Cả gói: entry **+341 B** (Task 9 +41, Task 11 **+300** gồm cả hai bản sửa, đúng trần mỗi task ≤ 300 B), còn 624 B tới trần đợt ≤ 156.000 B.
- Task 11 trong entry: phần mốc của `selectSetupAxis`, `ensureJourneyAnchor`, hàm nạp `xpProgress` và 2 tên chunk mới trong bảng preload của Vite. Bản nối dây đầu tiên tốn +677 B; tách `mapBandToCefrFloor` khỏi `LanguageRegistry`, dồn logic mốc vào `xpProgress` và điều kiện `placement` vào `placementRunner` đưa về +279 B; cờ `bandEditedByUser` ở `QuickSetupBar` (entry) thêm 18 B.
- Chunk lazy sau Task 11 (gzip-9): `xpProgress` 2.284, `settingsSync` 1.805 (mới tách ra vì nay dùng chung giữa `IndexedDbAdapter` và `xpProgress`; `IndexedDbAdapter` 7.062 → 5.799), `evaluationRunner` 4.295, `placementRunner` 4.756, `SpeakingStreakCalculator` 1.117.
- CSS chunk 19.427 B và woff2 22.744 B không đổi.

## 5. Test

- **Task 9**: `ux-v15-journey-anchor.test.ts` (23 test) và `ux-v15-band-to-cefr.test.ts` (6 test); vòng sửa thêm 2 test: hai mốc `self` cùng mức, `anchoredAt` âm. RED: 24/25 FAIL (`mapBandToCefrFloor is not a function`, `mergeJourneyAnchors is not a function`).
- **Task 10**: `ux-v15-xp-progress.test.ts`, 27 test sau phán quyết (gồm 1.200 giây so với 20 × 60 giây = 140 / 140, vòng thuộc tính chia nhỏ ≤ phiên dài, trần ngày xong buổi). RED: không resolve được module; tắt tạm trần ngày làm 5 test đỏ.
- **Task 11**:
  - `ux-v15-xp-progress.test.ts` +1 test hòa `createdAt` (RED: `expected 20 to be 100`), nay 28 test. Các test cũ dùng `createdAt` bằng nhau được cho phiên đang tính `createdAt` muộn hơn (helper `cur`), để không phụ thuộc id ngẫu nhiên.
  - `tests/state/ux-v15-journey-wiring.test.ts` (mới, 17 test): mốc `placement` ghi trong **đúng 1** lần `saveSettings` cùng trục, kể cả khi trục không đổi; 5 trường hợp không ghi (`skipped`, `fallbackUsed`, `LL-AUD-307`, 0 clip, không gọi REST); không hạ `checkpoint` C1; cùng mức giữ `anchoredAt`; thay mốc `self` khác mức; ngôn ngữ tự thêm giữ mức thật và `B1+` → `B1`; `ensureJourneyAnchor` chỉ tạo một lần; mốc `self` sau phiên đầu (zh, HSK 4 → B1); mốc `self` đi theo band, mốc xác minh thì không; không tạo mốc từ việc sửa band; `xpAwarded` = (60, 20, 25) với hai phiên trước đã xác nhận `m1`, phiên Phát âm = (30, 20, 0); lưu lại giữ `xpAwarded` cũ, phiên không tự làm "phiên trước" của mình.
  - Sửa theo phán quyết (`bandEditedByUser`): +4 test trong file wiring (band từ tình huống catalog / bài học lộ trình / phát lại phiên không dời mốc `self`; bỏ qua hoặc AI lỗi ở bài kiểm tra trình độ không dời mốc `self`), các test "đi theo band" truyền cờ; `tests/ui/ux-v15-band-edit-flag.test.tsx` (mới, 1 test): đổi ô "Trình độ mục tiêu" gọi `selectSetupAxis({ band: 'B2', bandEditedByUser: true })`. RED: test UI đỏ; với điều kiện cũ (`patch.band`) 4 test mới đỏ. GREEN: wiring 21/21, UI 1/1.
  - Sửa vòng 1 (review): +3 test. `computeSessionXpAward` ném lỗi (mock) thì phiên thường và phiên `interpret` vẫn được lưu (không có `xpAwarded`) và tới Debrief không lỗi; `ensureJourneyAnchor` lưu lỗi thì không có `lastAppError` và không có mốc. RED: 3/24 FAIL (`Error: boom`, `lastAppError` là `LL-DB-603`). GREEN: 24/24.
  - RED: 9/16 FAIL (`ensureJourneyAnchor is not a function`, mốc và `xpAwarded` `undefined`); 7 test "không ghi" xanh sẵn, đúng kỳ vọng trước khi nối dây.
- **Toàn bộ**: `npm test` trên máy rảnh, mã nguồn cuối: 129 file / **1.388 test PASS** (1.385 sau `c0b47cb` + 3 test của vòng sửa 1). Giữa chừng từng có vài lần chạy đỏ vì tiến trình ngoài chiếm CPU, không liên quan gói. `typecheck` sạch; `lint` 0 lỗi (188 cảnh báo có từ trước); Prettier sạch; `validate:docs` OK.
- **E2E** (`chromium` + `mobile-chromium`, sau `npm run build`): `ux-v2-debrief` và `m1-core-flows` 14 PASS, 5 skip (có sẵn: 5 test Debrief chỉ chạy trên viewport mobile; `m1-core-flows` không thuộc `testMatch` của `mobile-chromium`). Thêm `m2-full-flows` trên `chromium` (gồm TC-30/TC-37 Quick Placement): 5/5 PASS.
