# EUSTEEL DUCT3D — Đặc Tả Kỹ Thuật Phân Hệ 3: Nhóm Côn Thu (`docs/03_SPEC_CON_THU.md`)

> Tài liệu khóa chuẩn kiến trúc, toán học hình học 3D/2D, tương tác kéo thả, đấu nối chọn lọc **Phân hệ 8 (`src/addons/face-features/`)** và xuất CNC Laser DXF cho **Đợt 2A — `Côn thu vuông - vuông` (`src/products/con-thu-vuong-vuong/`)** trong kiến trúc 3 lớp của EUSTEEL DUCT3D.

---

## 1. Phạm vi Đợt 2A (Lượt 2A-1 & Lượt 2A-2)

- **Lượt 2A-1 (Đã khóa mốc cục bộ `4ac9402`):**
  - Mở khóa sản phẩm **`Côn thu vuông - vuông`** (`id: 'con-thu-vuong-vuong'`, nhóm `Côn thu`) trong `src/products/registry.ts`.
  - Hỗ trợ đủ **5 dạng hình học**, công tắc **`Kéo thả mặt bích`** (mặc định TẮT) kéo thả trực tiếp 1 đầu kết nối trên 3D có tự hít (snap) + bước lưới `10 / 20 / 50 mm | Tự do`, cơ chế `L_min` động thông minh (`getMinValidLengthMm`), và nút **`Về mặc định`** toàn hệ thống.
  - Chia mảnh tự động (`4 / 3 / 2 mảnh`) + quy tắc ưu tiên mí theo thực tế máy chạy mí Pittsburgh (`+31 / +7` vát `8°`), `Hàn chập (7–25 mm)`, `Hàn đấu đầu (0–0 mm)`, `Đảo mí` toàn cục & từng góc.
  - Hỗ trợ đầy đủ **9 loại đầu kết nối** chuẩn lõi cho cả `Kết nối 1` (`A × B`) và `Kết nối 2` (`C × D`), bích TDC liền thân tự bẻ bù góc nghiêng, tùy chọn **`Mặt chuyển vuông`** độc lập từng mặt/từng đầu và tự bật cho `Bích V ngoài / trong` & `Bích U`.
  - Gân tăng cứng song song 2 mặt bích, hoạt ảnh 60fps **`Tách mảnh`** & **`Mở phôi 3D`**, **`Trải phẳng 2D`**, xuất **DXF `AC1021` (`CUT` + `DIM`)**, và tính **`S Phôi` (`m²`)**.
- **Lượt 2A-2 (Hoàn thành trong đợt này):**
  - Đấu nối có chọn lọc **Phân hệ 8 (`src/addons/face-features/`)** vào `Côn thu vuông - vuông` thông qua cơ chế đảo chiều phụ thuộc **`FaceHostAdapter`** (`src/products/con-thu-vuong-vuong/reducerFeatureHost.ts`) và năng lực `capabilities.supportedFaceFeatures`, **bảo toàn 100%** `src/products/ong-vuong-thang/` (0 dòng thay đổi).

---

## 2. Hệ tọa độ & Hình học 5 dạng Côn thu vuông – vuông

### 2.1. Quy ước hệ tọa độ chuẩn (đồng bộ `Ống vuông thẳng`)
- **`Kết nối 1` (Trước, `c1`):** nằm trên mặt phẳng $z = +L/2$, tâm tại $(0,\; 0,\; +L/2)$, kích thước lòng trong **`A × B`** ($A$ theo trục $X$ Trái–Phải, $B$ theo trục $Y$ Dưới–Trên).
- **`Kết nối 2` (Sau, `c2`):** nằm trên mặt phẳng $z = -L/2$, song song tuyệt đối với `Kết nối 1`, tâm tại **`(offsetX, offsetY, -L/2)`**, kích thước lòng trong **`C × D`**.
- **Kích thước mẫu khởi tạo mặc định:** `A = 600 mm`, `B = 400 mm`, `C = 400 mm`, `D = 250 mm`, `L = 500 mm`, `offsetX = 0`, `offsetY = 0` (`Cân`), vật liệu `Tôn Mạ Kẽm 0.75 mm`, 2 đầu `TDC/TDF`, `Mí gò Pittsburgh`, `Đã gò mí`, `Gân tăng cứng BẬT`, `Nhãn mặt BẬT`.

### 2.2. Điều kiện mặt phẳng & Phân loại tự động 5 dạng
Với độ lệch tâm `(offsetX, offsetY)` (`offsetX > 0` lệch sang Phải, `offsetY > 0` lệch lên Trên):
- Mặt **`Trên`** phẳng khi `offsetY = +(B - D) / 2`
- Mặt **`Dưới`** phẳng khi `offsetY = -(B - D) / 2`
- Mặt **`Phải`** phẳng khi `offsetX = +(A - C) / 2`
- Mặt **`Trái`** phẳng khi `offsetX = -(A - C) / 2`

| STT | Dạng hình học | Điều kiện hình học | Số mảnh mặc định | Kết cấu mảnh |
| :-: | :--- | :--- | :---: | :--- |
| 1 | **Cân (đồng tâm)** | `offsetX = 0`, `offsetY = 0` (`A ≠ C`, `B ≠ D`) | **4 mảnh** | 4 tấm hình thang rời |
| 2 | **Phẳng 1 mặt** | Đúng 1 mặt phẳng (`Trên` / `Dưới` / `Trái` / `Phải`) | **4 mảnh** | 4 mảnh rời |
| 3 | **Phẳng 2 mặt** | • **Kề nhau** (vd: `Dưới – Trái`)<br>• **Đối diện** (vd: `Trên – Dưới`, yêu cầu `B = D`) | **3 mảnh**<br>**4 mảnh** | • 1 mảnh chữ L (2 mặt phẳng chấn 90°) + 2 mặt chéo rời<br>• 4 mảnh rời |
| 4 | **Phẳng 3 mặt** | 3 mặt phẳng liền kề (`B = D` hoặc `A = C`) | **2 mảnh** | 1 mảnh chữ U (3 mặt phẳng chấn 90°) + 1 mặt chéo rời |
| 5 | **Lệch** | Lệch tâm tự do cả 2 trục, không phẳng mặt nào | **4 mảnh** | 4 mảnh rời |

### 2.3. Tương tác kéo thả 1 đầu kết nối trực tiếp trên 3D
- Kéo trực tiếp đầu kết nối đang kích hoạt (`Kết nối 2` mặc định, hoặc `Kết nối 1` khi đang chọn `Kết nối 1`) trượt song song mặt phẳng bích $XY$ (khóa tạm `OrbitControls` qua `useSceneOrbitLock`, hiển thị thẻ số nổi theo con trỏ qua `useSceneDragTooltip`).
- **Tự hít từ tính (Magnetic Snap):** luôn ưu tiên bắt dính chính xác vào vị trí **`Cân`** (`0`) và các vị trí **`Phẳng mặt`** (`±(A - C)/2`, `±(B - D)/2`) kèm đường dẫn hướng sáng trên 3D; khi rời khỏi vùng hít sẽ làm tròn theo thanh chọn bước lưới **`10 | 20 | 50 mm | Tự do`** đồng bộ Đợt 8.

---

## 3. Quy tắc Chia mảnh, Mí ghép & Bố trí theo Máy chạy mí

- **Mảnh chữ L (3 mảnh) & Mảnh chữ U (2 mảnh):** Cạnh tiếp giáp giữa hai mặt phẳng kề nhau luôn song song trục $Z$ với góc nhị diện đúng `90°`, nên chấn liền mảnh sạch trên máy chấn 90° (giữ khe bẻ `2 mm` giữa các thanh bích đầu ống). Người dùng vẫn có thể chọn chia tay thêm thành `4 mảnh` nếu cần lọt khổ tấm.
- **Mí ghép dọc cạnh côn:** Tái sử dụng quy chuẩn lõi `Mí gò Pittsburgh` (`Mí kép +31 mm`, `Mí đơn +7 mm` vát `8°`), `Hàn chập (7–25 mm)`, `Hàn đấu đầu (0–0 mm)` + `Đảo mí` toàn cục & chỉnh riêng từng góc (`Trên – Trái`, `Trên – Phải`, `Dưới – Trái`, `Dưới – Phải`).
- **Ưu tiên tự động theo chiều đút phôi máy chạy mí:**
  1. Nếu một cạnh dọc bị gãy khúc (do vách kề bật `Mặt chuyển vuông`) còn cạnh ghép đối diện thẳng → cạnh gãy khúc nhận **Mí đơn (`+7`)**, cạnh thẳng nhận **Mí kép (`+31`)**.
  2. Nếu một bên là cạnh chéo (bị vướng cổ máy chạy mí) còn bên kia là cạnh thẳng (`skew ≤ 0.5°`) → **cạnh chéo nhận Mí đơn (`+7`)**, **cạnh thẳng nhận Mí kép (`+31`)**.
  3. Khi hai bên cùng chéo (hoặc cùng thẳng) → **mặt nhỏ hơn nhận Mí đơn (`+7`)**, **mặt lớn hơn nhận Mí kép (`+31`)**.
- **Góc gập mí thực tế trên cạnh chéo 3D:** tính chính xác theo góc nhị diện giữa hai mặt vách $\beta_{\text{gập}} = \arccos(\mathbf{n}_A \cdot \mathbf{n}_B)$ nên mép mí đơn, cánh khóa mí kép và mí hàn chập luôn áp khít tuyệt đối vào vách kề ngay cả với côn rất dốc hoặc lệch lớn.

---

## 4. Đủ 9 loại Đầu kết nối & Tùy chọn `Mặt chuyển vuông`

- Tái sử dụng quy chuẩn `src/core/rules/endConnectionRules.ts` và `buildSingleEndAccessories` từ `src/core/flanges/endConnectionBuilder.ts` cho cả `Kết nối 1` (`A × B`) và `Kết nối 2` (`C × D`): `TDC/TDF`, `Nẹp C`, `Bẻ chân`, `Lưới LCCT`, `Đầu bịt kín`, `Để thẳng`, `Bích V ngoài`, `Bích V trong`, `Bích U`.
- **Bù góc bích liền thân trên mặt chéo:** Với góc nghiêng vách $\alpha = \operatorname{atan2}(\Delta n,\; L_{\text{mid}})$, bản lề bích đầu tiên xoay đúng góc $\theta_{\text{bích}} = \text{endSign} \cdot \frac{\pi}{2} - \alpha$ để cả 4 thanh bích nằm đồng mặt phẳng song song đầu đối diện, lắp vừa khít 4 ke góc mạ kẽm và giữ nguyên rãnh lõm `2.4 mm`.
- **Tùy chọn `Mặt chuyển vuông`:**
  - Chọn độc lập từng mặt (`Trên / Dưới / Trái / Phải`) và từng đầu (`Kết nối 1 / Kết nối 2`).
  - **Không có giá trị mặc định cứng:** khi chưa bật độ dài = `0 mm`; khi bật tay, ô chiều dài để trống chờ người dùng tự nhập (chỉ sinh đường gấp chuyển vuông khi chiều dài nhập $> 0$).
  - Khi đầu kết nối chọn **`Bích V ngoài`**, **`Bích V trong`** hoặc **`Bích U`**, hệ thống **tự động bật đoạn chuyển vuông** trên các mặt chéo của đầu đó với chiều dài tối thiểu bằng **`Cánh ôm + 5 mm`** (`35 / 45 / 55 mm` cho `V30 / V40 / V50`, `35 mm` cho `V80×30`, `bichUWrapLeg + 5 mm` cho `Bích U`), vẫn cho phép người dùng nhập tăng thêm chiều dài nếu muốn.
  - Hình học vách đa đoạn phẳng `P_w(z)` đảm bảo khi các mặt kề có chiều dài chuyển vuông khác nhau, giao tuyến cạnh vẫn khớp kín tuyệt đối 0 mm cả trên 3D và 2D.

---

## 5. Gân tăng cứng, Hoạt ảnh 60fps, Trải phẳng 2D, DXF & `S Phôi`

- **Gân tăng cứng:** dập lồi mặt ngoài, luôn chạy **song song 2 đầu bích** (tự né đường gấp chuyển vuông `≥ 18 mm`), đồng bộ bước gân (`ribPitchMm`) và giới hạn máy lăn gân (`rollFormerLimitMm`) trong `WorkshopSettings`.
- **Hoạt ảnh 60fps không dựng lại mesh:**
  - **`Tách mảnh (0% → 100%)`:** tách đều `2 / 3 / 4` mảnh thân + phụ kiện đầu ống rời rõ ràng, giữ nguyên cấu trúc mảnh liền chữ L / chữ U.
  - **`Mở phôi 3D (0% → 100%)`:** trải phẳng toàn bộ mảnh (gồm mảnh chữ L, chữ U, đường gấp `Mặt chuyển vuông`, mí dọc cạnh chéo và bích liền thân) về mặt phẳng `y = 0`, mặt đánh dấu `1-A, 1-B...` ngửa lên trên.
- **Trải phẳng 2D & Xuất DXF (`dxfExporter.ts`):**
  - Xuất chuẩn AutoCAD 2021 (`AC1021`), tên file `YYYYMMDD_HHmmss.dxf`, đúng 2 layer **`CUT`** (`LWPOLYLINE` khép kín) và **`DIM`** (`DIMENSION` gốc DXF).
  - Hiển thị đủ đường chấn `90°`, đường gấp `Mặt chuyển vuông` kèm số độ, đường gân song song bích, vùng tô màu kỹ thuật và nhãn mảnh đồng bộ 3D–2D–S Phôi.
- **`S Phôi` (`m²`):** tính diện tích thực tế từng mảnh bằng công thức đa giác khép kín trên biên cắt phẳng (tuyệt đối không có đơn vị khối lượng) và kiểm tra lọt khổ tấm (xoay `0° / 90°`) + khổ máy lăn gân theo khung bao từng mảnh.

---

## 6. Sẵn sàng đấu nối Phân hệ 8 ở Lượt 2A-2 (`faceGeometry.ts`)

Mỗi mặt côn thu xuất sẵn đối tượng **`ReducerFaceDescriptor`** gồm:
- `corners3D`: tọa độ 4 góc 3D chính xác trên hệ tọa độ ống.
- `localBasis`: hệ trục cục bộ trực chuẩn `(ex, ey, ez)` với `ey` là pháp tuyến hướng vào trong (`MẶT ĐÁNH DẤU`).
- `polygon2D` & `getWidthBoundsAtZ(localZMm)`: biên đa giác hình thang cho phép `clampToFaceBounds` kẹp chính xác lỗ trổ / phụ kiện theo bề rộng thu hẹp thực tế tại từng vị trí dọc trục.
- `mirrorCapability: FaceMirrorCapability`: khai báo tự động `canMirrorAlongLength`, `canMirrorAcrossWidth`, `oppositeFaceId` theo độ đối xứng hình học thực tế của từng mặt côn.

---

## 7. Chiều dài tối thiểu động (`L_min`) & Điều khiển trực tiếp trên màn hình 3D

- **Hàm tính `L_min` động (`getMinValidLengthMm`):** thay thế hoàn toàn mức chặn cứng `80 mm`, tính tự động từ 4 ràng buộc vật lý và hình học thực tế:
  1. **Vùng khấu mí vào thân** (`getSeamNotchDepthIntoBody(c1) + getSeamNotchDepthIntoBody(c2) + 10 mm`) từ `src/core/rules/endConnectionRules.ts` giúp đường bao `LWPOLYLINE` 2D/DXF luôn sạch và không tự cắt.
  2. **Tổng đoạn `Mặt chuyển vuông` 2 đầu trên từng mặt chéo** (gồm đoạn tự bật cho `Bích V ngoài`, `Bích V trong`, `Bích U` và đoạn người dùng nhập tay) cộng tối thiểu `15 mm` thân côn chuyển giữa 2 nếp gấp.
  3. **Độ sâu phần cứng đầu rời trên 3D** (`getAccessoryInwardDepthMm` cho `Bích V`, `Bích U`, `Lưới LCCT`) cộng `4 mm` chống va chạm trên 3D.
  4. **Sàn hình học tối thiểu khả thi `20 mm`** khi 2 đầu không có khấu mí và không có đoạn chuyển vuông (như `Để thẳng`, `Bẻ chân`, `Đầu bịt kín`).
  - Ô nhập `L` nhận `min = getMinValidLengthMm(config)`, hiển thị chú thích `Tối thiểu: XX mm`, và hệ thống tự động nâng `L` lên đúng `L_min` mới mỗi khi đổi loại đầu kết nối hoặc tăng `Mặt chuyển vuông`.
- **Công tắc `Kéo thả mặt bích` (mặc định TẮT):** đặt ở góc trên–trái màn hình 3D (`ViewportOverlays.tsx`), hiển thị theo năng lực `capabilities.flangeDragSupported`. Khi TẮT sẽ khóa hoàn toàn kéo thả mặt bích để xoay camera bình thường (và tránh xung đột với kéo thả lỗ trổ/phụ kiện ở Lượt 2A-2); khi BẬT mới hiện tay nắm kéo 3D cùng thanh bước kéo `10 | 20 | 50 mm | Tự do`.
- **Nút `Về mặc định` dùng chung toàn hệ thống:** đặt cố định ở góc trên–phải màn hình 3D (`ViewportOverlays.tsx` + `ProductDefinition.createDefaultConfig`), đặt lại toàn bộ thông số sản phẩm đang mở về mặc định, dọn sạch phụ kiện gắn mặt (nếu có), tắt `Kéo thả mặt bích`, đặt `Tách mảnh = 0%`, `Mở phôi 3D = 0%`, bỏ chọn và đóng toàn bộ menu/thẻ chỉnh nhanh.

---

## 8. Đấu nối có chọn lọc Phân hệ 8 — Lượt 2A-2 (`reducerFeatureHost.ts`)

### 8.1. Khai báo danh mục mở theo năng lực sản phẩm (`capabilities.supportedFaceFeatures`)
- **Được mở trên `Côn thu vuông - vuông` (`REDUCER_ALLOWED_FACE_FEATURES` — 6 hạng mục):**
  1. **Lỗ & Cổ trích:** `Vuông` (`rect`), `Tròn` (`round` — gồm tùy chọn `Bóp Elip` Cách A, dung sai `±3 mm`, cổ thẳng `L70`, chân bẻ `20 mm / 10 mm`).
  2. **Phụ kiện gắn mặt:** `Nắp thăm` (`200×200`), `Cửa thăm` (Tôn & EI `200×200`), `Tai treo` (`V` & `U`).
  3. **Gia cường:** `Tyren tăng cứng` (`M10` cắt lỗ `Ø12`, `M12` cắt lỗ `Ø14`).
- **Ẩn hoàn toàn trên `Côn thu vuông - vuông` (bảo toàn 100% trên `Ống vuông thẳng`):** `Ống ren chờ`, `Thanh V trong`, `Khung V ngoài`, chưa làm `Vách ngăn`.
- Nút **`Xóa hết`** trên accordion `Lỗ & Phụ kiện mặt (N)` và nút **`Về mặc định`** dọn sạch toàn bộ `faceFeatures` của côn thu.

### 8.2. Gắn vuông góc mặt tôn, Kẹp biên hình thang & Vùng phẳng `Mặt chuyển vuông`
- Mỗi mặt vách thân côn được chia thành tối đa 3 vùng phẳng độc lập (`collar_c1` | `body` | `collar_c2`) theo đúng đường gấp `Mặt chuyển vuông` (chừa khoảng hở an toàn `≥ 2 mm` khỏi đường gấp).
- `clampToFaceBounds` kẹp chính xác theo bề rộng thu hẹp thực tế `S(z)` tại đúng khoảng dọc `L` của chi tiết trên đa giác hình thang, và **tuyệt đối không cho chi tiết nằm vắt ngang đường gấp `Mặt chuyển vuông`**. Nếu vùng phẳng `Mặt chuyển vuông` đủ rộng, người dùng có thể đặt và kéo thả chi tiết gắn vuông góc trực tiếp vào chính vùng chuyển vuông đó.
- **Loại trừ xung đột tương tác kéo thả:**
  - Khi công tắc **`Kéo thả mặt bích`** đang **TẮT** (mặc định): kéo thả lỗ trổ & phụ kiện trực tiếp trên mặt 3D và 2D hoạt động bình thường theo bước lưới `10 | 20 | 50 mm | Tự do` (khóa tạm Orbit/Pan).
  - Khi công tắc **`Kéo thả mặt bích`** đang **BẬT**: ưu tiên kéo thả đầu kết nối, tự khóa kéo thả lỗ/phụ kiện để tránh cướp chuột.
- **`Tai treo` (`V` & `U`):** hỗ trợ đối xứng dọc / ngang / sang mặt đối diện qua `FaceMirrorCapability`, neo mép gần nhất trên biên hình thang, gắn nhãn `isReferenceOnly: true` (không xuất vào DXF `CUT`/`DIM`, không trừ `S Phôi`, không cắt gân tăng cứng).

### 8.3. `Tyren tăng cứng` uốn gập đầu chuẩn xưởng (`solveReducerTieRodGeometry` & `buildCurvedTieRod3D`)
- **Trục mặc định:** song song cạnh có kích thước trung bình ngắn hơn (`avgW >= avgH ? 'vertical' : 'horizontal'`), hỗ trợ chuyển đổi `Trên ↔ Dưới` | `Trái ↔ Phải`.
- **7 sơ đồ bố trí tỉ lệ (`1 | 2 | 4 | 5 | 6 | 7 | 9` thanh):** khoảng cách dọc lấy theo tỉ lệ xưởng `280 / 1110`, khoảng cách ngang từng hàng co tỉ lệ theo đúng bề rộng hình thang `S(z)` tại hàng đó (hàng gần `Kết nối 2` hẹp hơn hàng gần `Kết nối 1`). Mỗi thanh chỉnh sửa và kéo thả độc lập trên 3D/2D, đồng bộ tức thì cả 2 lỗ đối diện.
- **Hình học 3D chuẩn xưởng:**
  - Phần thân giữa thẳng song song 2 mặt bích (`XY`).
  - Tại đầu xuyên vào mặt nghiêng, thanh tyren **uốn cong tròn mượt (liên tục $C^1$) trong vùng `50–100 mm` (`5–10 cm`) tính từ vách** (tự thu nhỏ mượt khi lòng ống hẹp `< 150 mm` để 2 đoạn uốn không bao giờ tự cắt nhau) sao cho đoạn đầu xuyên qua mặt tôn nghiêng **vuông góc tuyệt đối `90.0°`**.
  - Tại đầu gặp vách phẳng hoặc đoạn `Mặt chuyển vuông`, thanh đi thẳng không uốn thừa.
  - Đủ trọn bộ phần cứng 2 đầu: **gioăng silicon** + **long đen rộng trong & ngoài** + **ê-cu lục giác trong & ngoài** + **đầu ren ló đúng `5.0 mm`**.

### 8.4. Khoét lỗ thật 3D/2D, Cắt gân, DXF, `S Phôi` & Hoạt ảnh 60fps
- **3D & Cắt gân:** khoét lỗ xuyên tôn thật trên mặt hình thang, đoạn `Mặt chuyển vuông` và `Đầu bịt kín` (`cap_c1`/`cap_c2`); tự động ngắt gân tăng cứng 3D và 2D quanh mọi lỗ khoét thật (không ngắt với `Tai treo`).
- **2D & DXF (`AC1021`):** xuất đúng 2 layer `CUT` (`bulge = 1` cho lỗ tròn, Bóp Elip và đủ **2 lỗ `Ø12`/`Ø14`** trên mỗi thanh `Tyren`) + `DIM` (đường gióng ngang bắt chính xác vào cạnh xiên hình thang).
- **`S Phôi` (`m²`):** trừ chính xác diện tích từng lỗ khoét thật (gồm đủ 2 lỗ/thanh `Tyren`; không trừ `Tai treo`), hiển thị rõ tổng số lỗ và diện tích đã trừ trên tab `S Phôi` (tuyệt đối không có `kg`).
- **Hoạt ảnh 60fps:**
  - `Mở phôi 3D`: tự động mờ nhanh và ẩn sạch toàn bộ cổ trích, phụ kiện gắn mặt và `Tyren` trong đoạn `0% → 8%` để phôi trải phẳng tuyệt đối sạch.
  - `Tách mảnh`: phụ kiện gắn mặt trượt theo đúng pháp tuyến mặt tôn sống (`body` hoặc `Mặt chuyển vuông`), kích hoạt chuyển động bản lề `Cửa thăm 90°` & nhấc `Nắp thăm +115 mm`; riêng **`Tyren tăng cứng`** giữ nguyên vị trí trong khung ống (`stayFixedInDuctFrame: true`) để lộ rõ 2 đầu uốn gập và bộ ê-cu/long đen.


