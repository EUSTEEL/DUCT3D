# EUSTEEL DUCT3D — Đặc Tả Kỹ Thuật Phân Hệ 8: Gắn Mặt & Gia Cường (`docs/08_SPEC_GAN_MAT.md`)

> Tài liệu chuẩn hóa cấu trúc mô-đun mở rộng `src/addons/face-features/` theo kiến trúc 3 lớp cắm–rút, dùng chung cho `Ống vuông thẳng` (Đợt 8A) và tái sử dụng trực tiếp cho `Côn thu`, `Hộp gió` ở các chặng tiếp theo.

---

## 1. Phạm vi Đợt 8A
- **Đã triển khai trong Đợt 8A:**
  - Gắn nhiều **Lỗ trổ** lên bất kỳ mặt nào của ống (`Trên`, `Dưới`, `Trái`, `Phải`, `Bịt Kết nối 1`, `Bịt Kết nối 2`), các nút chọn mặt hiển thị **2 dòng** gồm tên mặt và kích thước thực tế `Rộng × Dài` tự cập nhật theo `W / H / L`.
  - **Thao tác thêm theo Cách A (chỉ 2 loại: `Vuông` | `Tròn`, bỏ mục `Nhân đôi`):** đồng bộ trên thẻ nổi mảnh (`Floating Inspector`), menu chuột phải 3D/2D và accordion cột trái; **tự động quét khoảng trống dọc mặt (tối thiểu `30 mm` giữa các mép lỗ)** để không đặt đè lên lỗ cũ (chỉ đặt chồng kèm cảnh báo vàng khi mặt hết sạch chỗ trống).
  - 3 biên dạng hình học (2 mục chọn trên UI): **Vuông / Chữ nhật (`rect`)**, **Tròn (`round`)**, và **Bóp Elip — Oval dẹt Dạng 1 (`oval`)** tích hợp ngay bên trong **Tròn**.
  - Chi tiết gắn lên lỗ: **Chỉ trổ lỗ rỗng (`none`)** hoặc **Cổ trích thẳng rời (`straight_collar`, mặc định `L_cổ = 70 mm`)**:
    - **Cổ vuông thẳng:** chân bẻ ra `20 mm` áp mặt ngoài vách ống (tự động chuyển `Để thẳng` khi cạnh chạm biên mặt ống, chỉnh tay độc lập từng cạnh); đầu tự do bên ngoài hỗ trợ đủ 8 loại đầu kết nối chuẩn.
    - **Cổ tròn / Oval dẹt:** đút từ mặt trong lòng ống ra ngoài với **chân bẻ `10 mm` áp mặt trong** (không vấu răng cưa) + **2 gân lăn nổi liên tục quanh chu vi** (Gân 1 sát thành ống, Gân 2 cách miệng `20 mm`, bật/tắt được).
  - **Kéo thả trực tiếp trên 3D & 2D theo bước lưới (`10 / 20 / 50 mm` | `Tự do`):** click 1 lần để chọn lỗ/cổ, giữ chuột trái kéo trực tiếp để trượt mượt trên mặt ống (khóa tạm xoay camera 3D / kéo khung 2D, hiện thẻ số nổi theo con trỏ, tự chặn trong biên mặt).
  - Khoét lỗ thủng thật xuyên vách tôn trên 3D, tự động **ngắt gân tăng cứng** tại vùng giao lỗ trên cả 3D và 2D.
  - Trải phẳng 2D tương thích cả 4 chế độ chia mảnh tiêu chuẩn lẫn **Ghép mảnh tự do 5–6 mặt**, trừ đúng diện tích lỗ khoét vào **`S Phôi` (`m²`)**.
  - Xuất DXF chuẩn `AC1021` (2 layer `CUT` + `DIM`): xuất đường cắt lỗ dạng **`LWPOLYLINE` khép kín** trên layer `CUT` (tròn 2 cung `bulge = 1`, oval 4 đỉnh `bulge = 1 / 0 / 1 / 0`, vuông 4 đỉnh) và kích thước gốc `DIMENSION` trên layer `DIM`.
- **Chưa triển khai trong Đợt 8A (khóa chờ chặng sau):**
  - Không trải phôi rời cho thân cổ trích trên 2D/DXF.
  - Chưa làm Cổ liền mảnh, Giật về cổ, Chân rẽ côn (ghép từ Phân hệ 3), Cửa thăm, Tai treo, Tyren, V gia cường.

---

## 2. Cấu trúc mô-đun (`src/addons/face-features/`)
```text
src/addons/face-features/
├── index.ts                     # Barrel export của Phân hệ 8
├── types.ts                     # Kiểu dữ liệu Lỗ trổ, Cổ trích thẳng, định vị 2 chiều, bước kéo lưới
├── rules.ts                     # Hệ trục chuẩn 6 mặt, bảo toàn chu vi Oval, gợi ý Bóp Elip, xếp chỗ cách ≥30 mm, logic kéo trượt
├── contour2D.ts                 # Chiếu lỗ lên 2D (tuyến tính, bịt đầu, cây Euler-Tour) + vector trục mặt cho kéo 2D, ngắt gân 2D
├── geometry3D.ts                # Khoét lỗ thật trên vách 3D + ngắt gân 3D + dựng Cổ vuông/tròn/oval rời 60fps
└── ui/
    ├── FaceFeatureInspector.tsx # Thẻ chỉnh nhanh nổi Cách A (Vuông | Tròn + Bóp Elip + khóa đối xứng 🔗 + bước kéo)
    └── FaceFeatureAccordion.tsx # Mục accordion gọn trên Tab Thông số cột trái (+ Vuông | + Tròn)
```
- **Nguyên tắc phụ thuộc 1 chiều:** `src/addons/face-features/*` chỉ import kiểu/quy tắc dùng chung từ `src/core/*`. Các sản phẩm (`src/products/ong-vuong-thang/*`, sau này `con-thu`, `hop-gio`) gọi trực tiếp vào `src/addons/face-features/*`.

---

## 3. Quy chuẩn toán học Lỗ trổ & Dung sai lắp ráp

### 3.1. Dung sai đường kính `D` (Tròn & Bóp Elip Oval dẹt)
| Chế độ (`diameterToleranceMode`) | Tròn (`round`) | Bóp Elip Oval dẹt (`oval`) | Khe hở quanh chu vi |
| :--- | :--- | :--- | :---: |
| **`hole_exact`** *(Mặc định — Lỗ đúng D, cổ −3 mm)* | `D_lỗ = D`, `D_cổ = D - 3` | `D_lỗ = D`, `D_cổ = D - 3`, giữ nguyên `S`; `B_cổ = B_lỗ - 3`, `A_cổ = A_lỗ - 3` | `1.5 mm` đều |
| **`collar_exact`** *(Tùy chọn — Cổ đúng D, lỗ +3 mm)* | `D_cổ = D`, `D_lỗ = D + 3` | `D_cổ = D`, `D_lỗ = D + 3`, giữ nguyên `S`; `B_lỗ = B_cổ + 3`, `A_lỗ = A_cổ + 3` | `1.5 mm` đều |

### 3.2. Gộp `Bóp Elip` trong `Tròn` — Bảo toàn chu vi (Dạng 1: 2 nửa đường tròn + 2 đoạn thẳng song song)
- Trên UI chỉ còn 2 lựa chọn biên dạng **`Vuông`** | **`Tròn`**. Bên trong **`Tròn`** có công tắc **`Bóp Elip`** (mặc định tắt).
- **Gợi ý 1 chạm tự động:** khi `Bóp Elip` đang tắt và `D_lỗ > Bề_rộng_mặt - 20 mm`, hiện nút vàng cảnh báo: **`Không đủ đất → Bóp Elip (chừa 2 mép 10 mm)`** (hoặc giá trị chừa mép an toàn nhỏ hơn nếu mặt quá hẹp).
- **Khi bật `Bóp Elip`:**
  - Trên 4 vách thân (`Trên`, `Dưới`, `Trái`, `Phải`), trục dài Oval luôn chạy dọc chiều dài ống `L` (ẩn `Xoay 90°`; chỉ giữ `Xoay 90°` trên 2 mặt bịt đầu).
  - Hiển thị duy nhất **1 hàng 2 khoảng cách mép ngang + nút khóa đối xứng `🔗`** ở giữa (mặc định bật `ovalSymmetric = true`: sửa một bên tự đồng bộ hai bên; mở khóa `🔗` cho phép đặt lệch bất đối xứng mà không cần ô lệch ngang thừa).
  - Hiển thị **1 dòng đọc kết quả duy nhất:** `Sau bóp (Oval dẹt): B × A mm`.
- Công thức:
  - $B_{\text{lỗ}} = \text{Bề\_rộng\_mặt} - \text{mép}_1 - \text{mép}_2$
  - Đoạn thẳng song song: $S = \dfrac{\pi \cdot (D_{\text{lỗ}} - B_{\text{lỗ}})}{2}$ (với $B_{\text{lỗ}} < D_{\text{lỗ}}$; trường hợp `collar_exact` tương đương $\dfrac{\pi \cdot (D_{\text{cổ}} - B_{\text{cổ}})}{2}$).
  - Tổng chiều dài trục lớn: $A_{\text{lỗ}} = B_{\text{lỗ}} + S$.
  - Cảnh báo vàng không chặn khi $B_{\text{lỗ}} \ge D_{\text{lỗ}}$ (gợi ý tắt `Bóp Elip`) hoặc $B_{\text{lỗ}} \le 20\text{ mm}$.

### 3.3. Định vị 2 chiều theo mép lỗ & Kéo thả trực tiếp (3D / 2D)
- **Chiều 1:**
  - Trên 4 vách thân (`Trên`, `Dưới`, `Trái`, `Phải`): dọc chiều dài ống `L`, đo từ mép lỗ tới **`Kết nối 1`** (đảo được sang **`Kết nối 2`**) + `Căn giữa`.
  - Trên mặt bịt (`Bịt Kết nối 1`, `Bịt Kết nối 2`): ngang mặt bịt `W`, đo từ mép lỗ tới **`Trái`** (đảo sang **`Phải`**) + `Căn giữa`.
- **Chiều 2:**
  - Trên `Trên` / `Dưới`: ngang mặt `W`, đo từ mép lỗ tới **`Trái`** / **`Phải`** + `Căn giữa` (ẩn khi đang bật `Bóp Elip` vì đã gộp chung vào 2 mép bóp).
  - Trên `Trái` / `Phải` và 2 mặt bịt: cao mặt `H`, đo từ mép lỗ tới **`Trên`** / **`Dưới`** + `Căn giữa`.
- **Kéo thả trực tiếp theo bước lưới (`10 / 20 / 50 mm` | `Tự do`, mặc định `10 mm`):**
  - **Trên 3D:** click chọn lỗ/cổ, sau đó giữ chuột trái kéo trực tiếp trên thân cổ hoặc miệng lỗ đang chọn → khóa tạm `OrbitControls`, chiếu tia lên mặt phẳng song song vách chủ đi qua điểm bấm, hiển thị thẻ số nổi (`KN1: ... | Trái: ...`), chặn trong biên mặt và chỉ rebuild mesh khi qua nấc lưới (rAF throttle ở chế độ `Tự do`).
  - **Trên 2D:** giữ chuột trái kéo trực tiếp lên lỗ đang chọn (khóa tạm kéo khung Pan 2D), chiếu vector dịch chuyển lên trục mặt thực tế (`faceUnitX`, `faceUnitZ`) nên chạy chính xác trên mọi chế độ chia mảnh kể cả cây ghép 5–6 mặt xoay bất kỳ.
  - **Quy tắc kéo Elip:** kéo dọc cập nhật `Cách Kết nối 1`; kéo ngang tự động mở khóa `🔗` (`ovalSymmetric = false`), giữ nguyên bất biến chiều cao bóp $B_{\text{lỗ}}$ ($\text{mép}_1 + \text{mép}_2 = \text{const}$) và dịch chuyển cả 2 mép theo bước lưới.

### 3.4. Trừ diện tích lỗ khoét vào `S Phôi` (`m²`)
- Vuông / Chữ nhật: $S_{\text{lỗ}} = W_{\text{lỗ}} \times L_{\text{lỗ}}$
- Tròn: $S_{\text{lỗ}} = \pi \cdot (D_{\text{lỗ}} / 2)^2$
- Oval dẹt: $S_{\text{lỗ}} = \pi \cdot (B_{\text{lỗ}} / 2)^2 + B_{\text{lỗ}} \cdot S$
- Diện tích mảnh ròng: $S_{\text{mảnh}} = \max(0, S_{\text{gốc}} - \sum S_{\text{lỗ}})$ (tuyệt đối không tính/hiển thị khối lượng).

---

## 4. Hình học 3D, Chuyển động 60fps & Xuất DXF
- **Khoét lỗ thật 3D:** Vách có lỗ được triangulate thực (`THREE.ShapeUtils.triangulateShape`) tạo biên lỗ xuyên thủng có đủ độ dày tôn `t`, giữ nguyên UV vật liệu `Tôn Mạ Kẽm` / `Inox` / `Tô màu kỹ thuật` và tự dịch nhãn mặt `1-A...` tránh rơi vào lòng lỗ.
- **Ngắt gân tăng cứng:** Các đoạn gân đi qua lỗ tự động ngắt sạch cả trên 3D (dập lồi mặt ngoài theo đoạn rời) và 2D (cắt đoạn thẳng gân quanh vùng lỗ).
- **Chuyển động 60fps không rebuild geometry:**
  - Lỗ khoét nằm trực tiếp trong mesh vách nên tự xoay phẳng theo cây bản lề `Mở phôi 3D`.
  - **Khi kéo `Mở phôi 3D` (`unfold > 0`):** Toàn bộ phụ kiện gắn mặt rời (`Cổ trích thẳng`, `Nắp thăm`, `Cửa thăm`, `Ống ren chờ`, `Tai treo`) mờ nhanh về `0` trong `0% → 8%` và **ẩn hẳn (`visible = false`)** ngay sau đó (không chạy xoay cánh cửa thăm), giúp mặt phẳng phôi trải `1-A`, `1-B` sạch thoáng hoàn toàn.
  - **Khi kéo `Tách mảnh` (`explode > 0`):** Trình diễn đầy đủ chuyển động tách/mở chi tiết 60fps: `Cửa thăm` tách thẳng `105 mm` + cánh xoay mở bản lề **`0° → 90°`** (+ nhích tách `14 mm`); `Nắp thăm` tách khung `75 mm` + nắp & 4 tai chuồn bung xa thêm `115 mm`; `Cổ trích`, `Ống ren chờ`, `Tai treo` tách thẳng rõ ràng theo pháp tuyến mặt tôn.
- **Chuẩn DXF (`src/core/export/dxfExporter.ts`):**
  - Layer `CUT` (ACI `7`):
    - Lỗ vuông/CN (cổ vuông, Nắp thăm, Cửa thăm): `LWPOLYLINE` 4 đỉnh khép kín (`bulge = 0`).
    - Lỗ tròn (cổ tròn, Ống ren chờ): `LWPOLYLINE` 2 đỉnh khép kín với 2 cung `180°` (`bulge = 1`).
    - Lỗ Oval dẹt: `LWPOLYLINE` 4 đỉnh khép kín (`bulge = 1, 0, 1, 0`).
  - Layer `DIM` (ACI `3`): `DIMENSION` gốc DXF cho kích thước & định vị lỗ (chỉ xuất khi rõ ràng, không đè nhau).
  - **Loại trừ tuyệt đối `isReferenceOnly`:** mọi biên tham chiếu của **`Tai treo`** (`isReferenceOnly: true`) bị bỏ qua hoàn toàn tại `dxfExporter.ts`, đảm bảo không bao giờ xuất đường cắt hay đường kích thước thừa vào DXF Laser.

---

## 5. Đặc tả mở rộng Đợt 8B — Nắp thăm, Cửa thăm (Tôn & EI), Ống ren chờ & Tai treo

### 5.1. Kiến trúc mô-đun cập nhật (`src/addons/face-features/`)
- Bổ sung tệp hình học chuyên biệt **`src/addons/face-features/accessories3D.ts`** dựng toàn bộ 4 phụ kiện Đợt 8B và xuất mảng **`animatedParts`** (các cụm con có chuyển động độc lập 60fps trong `applyRigTransforms` không rebuild geometry).
- Phân loại `featureCategory` trong `FaceFeatureItem` (mặc định `'hole_collar'` tương thích 100% dữ liệu Đợt 8A):
  - `'hole_collar'` — Lỗ trổ & Cổ trích thẳng rời (Đợt 8A)
  - `'inspection_hatch'` — Nắp thăm bắt bulong tai chuồn
  - `'access_door'` — Cửa thăm lắp chìm (`'sheet_metal'` | `'ei_fire'`)
  - `'threaded_nipple'` — Ống ren chờ
  - `'hanging_lug'` — Tai treo (`'v_bracket'` | `'u_bracket'`)

### 5.2. Bảng tổng hợp 4 phụ kiện Đợt 8B
| Phụ kiện | Mặc định & Tùy chọn | Hình học 3D đặc trưng | Chuyển động `Tách mảnh` (`0% → 100%`) | 2D / DXF / `S Phôi` / Gân |
| :--- | :--- | :--- | :--- | :--- |
| **Nắp thăm** (`inspection_hatch`) | Mặc định **`200×200 mm`** (nhập tay tự do `W × L`, bỏ hàng mẫu sẵn) | Khung hộp nhô `30 mm` + viền chân `15 mm` bấm hàn; vành đỡ bẻ vào trong `20 mm` + 4 bulong lục giác hướng ra ngoài; nắp phẳng bẻ 4 cạnh xuống `10 mm` + tay nắm U + 4 tai chuồn. | Khung tách thẳng `75 mm` + **nắp úp & 4 tai chuồn bung tách xa thêm `115 mm`** để lộ vành `20 mm`, 4 bulong chờ & mép bẻ `10 mm` (ẩn hẳn khi `Mở phôi 3D ≥ 8%`). | Khoét lỗ `W×L`, ngắt gân 3D/2D, trừ `S Phôi`, xuất `CUT` + `DIM`. |
| **Cửa thăm** (`access_door`) | Mặc định **`200×200 mm`** + `Cửa thăm tôn` \| `Cửa thăm EI`; bản lề `Trái / Phải / Trên / Dưới`; **`Số bản lề` (`1\|2\|3`)** & **`Số chốt cài` (`1\|2\|3`)** | **Lắp chìm bằng mặt**: viền ngoài tán đinh rút; vách khung thụt sâu **đúng khít chiều dày cánh** rồi bẻ 90° vào trong `15–18 mm` tạo gờ tựa và **kết thúc hẳn** (không tôn thừa trong lòng ống); bản lề & chốt cài chia đều theo số lượng + tay nắm U tránh chốt giữa. **Tôn:** bẻ cạnh `10 mm` + gập C tăng cứng `15 mm`. **EI:** lõi tấm chống cháy trắng mờ `#eeebe2`. | Khung tách thẳng `105 mm` + **cánh cửa xoay mở bản lề `0° → 90°`** (+ nhích tách `14 mm`) để lộ gờ tựa & tăng cứng (ẩn hẳn khi `Mở phôi 3D ≥ 8%`, không xoay khi mở phôi). | Khoét lỗ `W×L`, ngắt gân 3D/2D, trừ `S Phôi`, xuất `CUT` + `DIM`. |
| **Ống ren chờ** (`threaded_nipple`) | `D25`, `L_ren = 50 mm` (`D15 / D20 / D25 / D32 / D40`) | Ống thép tròn thành dày vuông góc vách; nửa chân trơn + mối hàn vòng gắn thành ống; nửa ngoài tiện rãnh ren nổi & vát mép 45°. | Tách thẳng theo pháp tuyến `≥ 85 mm` (ẩn hẳn khi `Mở phôi 3D ≥ 8%`). | Khoét lỗ tròn `ØD`, ngắt gân 3D/2D, trừ `π(D/2)²`, xuất `LWPOLYLINE` cung `bulge = 1` (`CUT` + `DIM`). |
| **Tai treo** (`hanging_lug`) | `50×50×50 mm`, `t = 2 mm`; `Tai treo V` (mặc định sát mép trên `2 mm` mặt hông) \| `Tai treo U` (chữ `⊂` mặc định mặt `Trên`); lỗ `D8/D10/D12` `Oval\|Tròn`; **`Hướng treo`** `0°/90°/180°/270°` | **`V`:** chữ L 90° cánh ốp vát 45° + 1 cánh vươn bo đầu đột lỗ; nhân 4 góc bằng **`Đối xứng dọc`** + **`Sang mặt đối diện`**. **`U`:** chữ `⊂` nằm ngang gồm cánh dưới trơn áp mặt ống + **thân đứng giữa phẳng liền khối (không lỗ)** + **cánh trên gập 90° song song mặt ống đục duy nhất 1 lỗ hướng thẳng lên trên**; nhân 4 góc ngay trên **cùng 1 mặt** bằng **`Đối xứng dọc`** + **`Đối xứng ngang`** (tự đảo `180°` khi lưng chữ U nằm dọc trục đối xứng, không bao giờ đẩy xuống mặt `Dưới`). | Tách thẳng theo pháp tuyến `≥ 85 mm` (ẩn hẳn khi `Mở phôi 3D ≥ 8%`). | **KHÔNG khoét lỗ**, **KHÔNG ngắt gân**, **KHÔNG trừ `S Phôi`**, **KHÔNG vào DXF**; chỉ hiện dấu định vị nét đứt tương tác trên 2D Viewer. |

### 5.3. Giao diện gộp 2 nhóm đồng nhất & Nút `Xóa hết`
- **Accordion cột trái (`Lỗ & Phụ kiện mặt (N)`), Thẻ nổi mảnh (`Floating Inspector`) và Menu chuột phải mặt (`Context Menu`):** trình bày gọn đúng 2 nhóm:
  1. **Lỗ & Cổ trích:** `Vuông` | `Tròn` (với `Bóp Elip` gộp bên trong `Tròn`).
  2. **Phụ kiện gắn mặt:** `Nắp thăm` | `Cửa thăm` | `Ống ren chờ` | `Tai treo`.
- **Nút `Xóa hết`** đặt ngay thanh tiêu đề mục `Lỗ & Phụ kiện mặt (N)` (chỉ hiện khi `N > 0`): xóa sạch toàn bộ `faceFeatures` và tự đóng `Floating Inspector`.
- **Menu chuột phải trên đối tượng đang chọn:** giữ đúng 2 mục gọn **`Chỉnh thông số`** và **`Xóa`** (không lặp nút `Nhân đôi`).
- **Tái sử dụng trọn bộ tiện ích Đợt 8A:** toàn bộ 4 phụ kiện mới dùng chung nút chọn 6 mặt 2 dòng kèm kích thước, định vị 2 chiều từ mép, tự động xếp cách `≥ 30 mm` tránh chồng đè và kéo thả trực tiếp trên 3D & 2D theo bước lưới `10 / 20 / 50 mm | Tự do`.

### 5.4. Kiến trúc đối xứng, Neo mép 4 góc & Kẹp biên tập trung (sẵn sàng cho Côn thu, Cút, Z, Tê)
- **Tách riêng quy tắc nhân đối xứng `Tai treo V` và `Tai treo U`:**
  - **`Tai treo V`** (`buildMirrorLugAlongLength` + `buildMirrorLugsToOppositeFace`): **`Đối xứng dọc`** nhân tai đang chọn sang đầu đối diện (`Kết nối 1 ↔ Kết nối 2`) trên cùng mặt (giữ nguyên mép ngang & hướng treo); **`Sang mặt đối diện`** nhân toàn bộ tai V trên mặt sang mặt đối diện (`Trái ↔ Phải`, `Trên ↔ Dưới`, `Bịt Kết nối 1 ↔ Bịt Kết nối 2`) và tự lật hướng vươn.
  - **`Tai treo U`** (`buildMirrorLugAlongLength` + `buildMirrorLugAcrossWidth`): nhân đủ 4 góc **trên cùng 1 mặt** theo cả 2 thứ tự (`Đối xứng dọc → Đối xứng ngang` hoặc `Đối xứng ngang → Đối xứng dọc`), tuyệt đối không đẩy xuống mặt `Dưới`; tự đảo `180°` hướng lưng chữ `⊂` khi hướng lưng nằm dọc theo trục đối xứng và giữ nguyên khi vuông góc; luôn chống trùng trong bán kính `< 18 mm`.
- **Cổng khai báo khả năng đối xứng theo mặt (`FaceMirrorCapability`):** định nghĩa trong `src/addons/face-features/types.ts` và gắn trực tiếp vào `FaceMetrics` (`FaceAxisFrame`) với 3 trường `canMirrorAlongLength`, `canMirrorAcrossWidth`, `oppositeFaceId: DuctFaceId | null`. `FaceFeatureInspector.tsx` đọc trực tiếp cờ này để tự động bật/khóa mờ nút nhân mà không hardcode theo tên mặt (trên `Ống vuông thẳng`, cả 6 mặt bật đầy đủ 2 trục đối xứng và `oppositeFaceId` chuẩn theo trạng thái bịt đầu).
- **Neo theo mép gần nhất (`Edge-Anchored`) khi nhân bản:** mọi bản sao đối xứng tự động đổi mốc tham chiếu sang mép gần nhất (`Kết nối 1 ↔ Kết nối 2`, `Trái ↔ Phải`, `Trên ↔ Dưới`), đảm bảo khi thay đổi `W / H / L` cả 4 tai treo ở 4 góc vẫn bám khít đúng khoảng cách tới 4 góc mép ống mà không trôi lệch.
- **Kẹp biên tập trung (`clampToFaceBounds`):** toàn bộ logic kiểm tra & kẹp tọa độ trong mặt khi nhân bản, sao chép hoặc kéo thả 3D/2D đi qua 1 hàm thuần duy nhất `clampToFaceBounds` trong `src/addons/face-features/rules.ts` (trả về khoảng cách mép hợp lệ, tâm mặt và cờ `wasClamped`), sẵn sàng cắm hàm biên hình thang/góc khuyết của `Côn thu`, `Cút`, `Z`, `Tê` ở Nhịp 2–3.

---

## 6. Đặc tả mở rộng Đợt 8C — Tyren tăng cứng, Thanh V lòng trong & Khung V ngoài

### 6.1. Kiến trúc mô-đun cập nhật (`src/addons/face-features/`)
- Bổ sung tệp hình học chuyên biệt **`src/addons/face-features/reinforcements3D.ts`** dựng 3 chi tiết gia cường Đợt 8C (không triển khai Vách ngăn trong Đợt 8C):
  - `'tie_rod'` — Tyren tăng cứng xuyên 2 mặt đối diện (`buildTieRod3D`)
  - `'inner_v_stiffener'` — Thanh V gia cường lòng trong (`buildInnerVStiffener3D`)
  - `'outer_v_frame'` — Khung V gia cường bọc 4 mặt ngoài (`buildOuterVFrame3D`, tích hợp tùy chọn `Xỏ tyren qua khung V ngoài` với khoan lỗ xuyên thực cánh ôm thép V)
- Tách riêng hằng số tỷ lệ bố trí tyren vào đối tượng **`TIE_ROD_LAYOUT_SPEC`** trong `src/addons/face-features/rules.ts` (`referenceLengthMm = 1110`, `referenceEndInsetMm = 280`, `endInsetRatio = 280/1110`, `outerTipProtrusionMm = 5`, `M10 -> Ø12`, `M12 -> Ø14`) để dễ dàng thay đổi bảng quy chuẩn công ty sau này.

### 6.2. Bảng tổng hợp 3 chi tiết gia cường Đợt 8C
| Chi tiết gia cường | Mặc định & Tùy chọn | Hình học 3D đặc trưng | Chuyển động `Tách mảnh` & `Mở phôi 3D` | 2D / DXF / `S Phôi` / Gân |
| :--- | :--- | :--- | :--- | :--- |
| **Tyren tăng cứng** (`tie_rod`) | **`M10`** (`Ø10`, lỗ **`Ø12`**) \| `M12` (`Ø12`, lỗ **`Ø14`**); trục mặc định song song **chiều ngắn hơn** (`W ≥ H` → `Trên ↔ Dưới`, `H > W` → `Trái ↔ Phải`); **7 mẫu tỷ lệ** `1 \| 2 \| 4 \| 5 \| 6 \| 7 \| 9 thanh` (`d = round(L × 280 / 1110)`) + thêm lẻ & sửa/kéo thả tự do từng thanh | Thân ren mạ kẽm suốt xuyên 2 vách đối diện; mặt trong có **vòng keo silicon + long đen bản rộng + ê-cu lục giác**; mặt ngoài có **long đen bản rộng + ê-cu lục giác + đầu ren nhô đúng `5 mm`** tính từ mặt ngoài ê-cu. | `Tách mảnh`: **đứng yên cố định trong lòng ống (`stayFixedInDuctFrame = true`)** trong khi 4 vách ống tách rời để lộ toàn bộ thanh tyren & phụ kiện.<br>`Mở phôi 3D`: mờ & ẩn hẳn trong `0% → 8%`. | Khoét lỗ `Ø12`/`Ø14` trên **cả 2 mặt đối diện**, ngắt gân, trừ diện tích **2 lỗ** vào `S Phôi`, xuất `LWPOLYLINE` (`bulge = 1`) vào `CUT` + `DIM`. Kéo thả 1 thanh dịch đồng bộ 2 mặt. |
| **Thanh V trong** (`inner_v_stiffener`) | Quy cách **`V30×30`** (mặc định) \| `V40×40` \| `V50×50`; dày **`2`** \| `3` \| `4 mm`; chọn 1 trong 4 vách thân (`Trên / Dưới / Trái / Phải`), mặc định căn giữa `L` | 1 thanh thép góc V đơn cắt lọt lòng, hàn áp sát mặt trong thành ống, chỉ trượt dọc theo chiều dài `L` (tự chừa khoảng an toàn tránh chạm bích 2 đầu). | `Tách mảnh`: đi theo vách chủ và **tách trượt vào trong `38 mm`** khỏi mặt tôn.<br>`Mở phôi 3D`: mờ & ẩn hẳn trong `0% → 8%`. | **KHÔNG khoét lỗ**, **KHÔNG ngắt gân**, **KHÔNG trừ `S Phôi`**, **KHÔNG vào DXF**; 2D Viewer chỉ hiện vạch tâm nét đứt tham chiếu (`isReferenceOnly = true`) để kéo trượt dọc `L`. |
| **Khung V ngoài** (`outer_v_frame`) | Quy cách **`V30×30`** (mặc định) \| `V40×40` \| `V50×50`; dày **`2`** \| `3` \| `4 mm`; mặc định căn giữa `L`; công tắc **`Xỏ tyren qua khung V ngoài`** (**mặc định TẮT**): chọn `M10`/`M12`, trục xuyên, `1..4` thanh & tọa độ ngang từng thanh | Khung thép V khép kín 4 mặt ngoài đồng bộ chuẩn `Bích V ngoài` (`REF_NOTES.md`). Khi **BẬT `Xỏ tyren`**: khoan lỗ xuyên **cả vách tôn lẫn cánh ôm thép V**, mặt trong có keo + long đen + ê-cu trên mặt tôn, **mặt ngoài có long đen + ê-cu tựa trực tiếp mặt ngoài cánh V + nhô đúng `5 mm`**. | `Tách mảnh`: **đứng yên cố định trong khung ống (`stayFixedInDuctFrame = true`)** đồng bộ cả tyren xỏ xuyên.<br>`Mở phôi 3D`: mờ & ẩn hẳn trong `0% → 8%`. | **Khi TẮT `Xỏ tyren`:** KHÔNG khoét lỗ, KHÔNG trừ `S Phôi`, KHÔNG xuất DXF.<br>**Khi BẬT `Xỏ tyren`:** chỉ xuất `2 × N` lỗ tyren (`CUT` + `DIM`) và trừ `2 × N` lỗ vào `S Phôi`; trượt khung dọc `L` kéo đồng bộ khung + tyren + lỗ DXF. |

### 6.3. Giao diện gộp 3 nhóm đồng nhất
- **Accordion cột trái (`Lỗ & Phụ kiện mặt (N)`), Thẻ nổi mảnh (`Floating Inspector`) và Menu chuột phải mặt (`Context Menu`):** trình bày gọn đúng 3 nhóm:
  1. **Lỗ & Cổ trích:** `Vuông` | `Tròn` (với `Bóp Elip` gộp bên trong `Tròn`).
  2. **Phụ kiện gắn mặt:** `Nắp thăm` | `Cửa thăm` | `Ống ren chờ` | `Tai treo`.
  3. **Gia cường:** `Tyren` | `Thanh V trong` | `Khung V ngoài`.
- Nút **`Xóa hết`** trên thanh tiêu đề xóa sạch đồng bộ toàn bộ 8A + 8B + 8C.




