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
  - Cổ trích rời trượt tịnh tiến tách dần theo pháp tuyến mặt ra ngoài và mờ dần (`opacity: 1 → 0.28` trong `0% → 30%`) đồng bộ với các phụ kiện rời (ke góc TDC, bích V/U, đầu bịt rời).
- **Chuẩn DXF (`src/core/export/dxfExporter.ts`):**
  - Layer `CUT` (ACI `7`):
    - Lỗ vuông/CN: `LWPOLYLINE` 4 đỉnh khép kín (`bulge = 0`).
    - Lỗ tròn: `LWPOLYLINE` 2 đỉnh khép kín với 2 cung `180°` (`bulge = 1`).
    - Lỗ Oval dẹt: `LWPOLYLINE` 4 đỉnh khép kín (`bulge = 1, 0, 1, 0`).
  - Layer `DIM` (ACI `3`): `DIMENSION` gốc DXF cho kích thước & định vị lỗ (chỉ xuất khi rõ ràng, không đè nhau).
