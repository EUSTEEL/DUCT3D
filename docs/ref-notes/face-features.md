# EUSTEEL DUCT3D — Ghi Chú Thực Tế Xưởng: Lỗ Trổ & Cổ Trích (`docs/ref-notes/face-features.md`)

> Sổ tay đối chiếu cấu tạo hình học thực tế từ ảnh chụp xưởng cho **Phân hệ 8 — Gắn mặt & Gia cường (`src/addons/face-features/`)**. Làm chuẩn đối chiếu cho 3D, 2D trải phẳng và DXF Laser.

---

## Đợt 8A — Lỗ trổ (Vuông / Tròn / Elip Oval dẹt) & Cổ trích thẳng rời

### 1. Cổ tròn thẳng rời (`cổ_tròn.jpg`)
- **Chiều dài cổ tiêu chuẩn xưởng:** mặc định **`L_cổ = 70 mm`** (cho phép nhập tự do theo LSX).
- **Cấu tạo đầu gắn lên lỗ (đút từ mặt trong lòng ống ra ngoài):**
  - **TUYỆT ĐỐI KHÔNG dùng vấu răng cưa (tabs)** bẻ vào trong.
  - Mép gốc cổ được **bẻ chân ra ngoài `10 mm`** đều quanh toàn bộ chu vi tròn, nằm **áp sát vào mặt trong lòng ống chính** (`MẶT ĐÁNH DẤU`). Khi lắp, thợ luồn cổ từ bên trong lòng ống đưa ra ngoài lỗ khoét.
- **2 đường gân lăn nổi liên tục quanh chu vi thân cổ** (công tắc `Lăn gân cổ` mặc định **BẬT**, có thể tắt nếu LSX không yêu cầu):
  1. **Gân 1 (gân chặn chân):** lăn nổi ôm sát **mặt ngoài thành ống chính** ngay tại chân lỗ khoét, khóa chặt cổ không tụt ngược vào trong lòng ống (trên ảnh thực tế có bắn vòng keo silicon trắng kín quanh chân gân 1).
  2. **Gân 2 (gân miệng cổ):** nằm cách **mép miệng ngoài cổ đúng `20 mm`**, vừa tăng cứng chống méo tròn, vừa làm gờ chống tuột khi buộc đai/lắp ống gió mềm.
- **Dung sai đường kính lắp ráp (`±3 mm` — khe hở đều `1.5 mm` quanh chu vi):**
  - Mặc định (**Lỗ đúng `D`, cổ giảm `-3 mm`**): `D_lỗ = D`, `D_cổ = D - 3`.
  - Tùy chọn (**Cổ đúng `D`, lỗ tăng `+3 mm`**): `D_cổ = D`, `D_lỗ = D + 3`.

### 2. Cổ Elip dạng Oval dẹt — Dạng 1 (`cổ_elip_nhìn_chếch_từ_bên.jpg`, `cổ_elip_nhìn_từ_trên.jpg`)
- **Hình dạng thực tế (Stadium / Racetrack — Dạng 1):** gồm **2 nửa đường tròn** (bán kính `R = B / 2`) nối liền mượt bởi **2 đoạn thẳng song song** (chiều dài `S`), KHÔNG phải elip toán học thuần có bán kính cong biến thiên liên tục.
- **Bố trí thực tế trên thân ống hẹp & Giao diện Cách A (gộp vào trong `Cổ tròn`):**
  - Trên ảnh chụp thực tế, nhiều cổ elip gắn liên tiếp dọc theo mặt bên hẹp của ống gió; trên 4 vách thân (`Trên`, `Dưới`, `Trái`, `Phải`), **trục lớn luôn chạy dọc theo chiều dài ống `L`** để bóp gọn chiều ngang vừa khít mặt ống (chỉ giữ tùy chọn `Xoay 90°` trên 2 mặt bịt đầu).
  - Trên UI chỉ có 2 loại tạo/chọn (**`Vuông`** | **`Tròn`**); **`Bóp Elip`** là công tắc gộp ngay trong `Tròn`, có **nút gợi ý 1 chạm** khi đường kính lỗ lớn hơn `Bề_rộng_mặt − 20 mm` (chừa 2 mép nhỏ hơn `10 mm`).
  - Khống chế bằng **1 hàng 2 khoảng cách mép ngang + nút khóa đối xứng `🔗`** ở giữa (mặc định khóa đối xứng; mở khóa cho phép đặt lệch bất đối xứng mà không cần ô lệch ngang thừa).
- **Bảo toàn chu vi khi bóp từ cổ tròn danh nghĩa `D`:**
  - Chu vi đường tròn `P = π · D` bằng đúng chu vi Oval dẹt `P = π · B + 2 · S`.
  - Chiều dài đoạn thẳng song song: **`S = π · (D - B) / 2`** (với `B < D`).
  - Tổng chiều dài trục lớn: **`A = B + S`**.
  - Khi áp dung sai `3 mm` (`1.5 mm` đều quanh chu vi): giữ nguyên đoạn thẳng `S`, nên `B_lỗ - B_cổ = 3 mm` và `A_lỗ - A_cổ = 3 mm`, chu vi cổ đạt đúng `π · D_cổ`.
- **Cấu tạo thân cổ Elip:** giống hệt cổ tròn — chiều dài mặc định `70 mm`, **KHÔNG có vấu răng cưa**, đầu gốc **bẻ chân ra `10 mm` áp mặt trong lòng ống** (đút từ trong ra ngoài), và **2 gân lăn nổi chạy liên tục quanh toàn bộ chu vi oval** (Gân 1 sát mặt ngoài thành ống tại chân lỗ, Gân 2 cách mép miệng ngoài `20 mm`, bật/tắt được).

### 3. Cổ vuông thẳng rời & Ghi chú tham chiếu Chân rẽ (`chân_rẽ_dạng_côn_thu_nhìn_từ_bên_thể_hiện_bẻ_chân.jpg`, `chân_rẽ_dạng_côn_thu_tdc.jpg`, `ống_thẳng_gắn_chân_rẽ_vuông_tròn.jpg`, `ống_thẳng_gắn_2_chân_rẽ_vuông_tròn.jpg`)
- **Đầu gắn lỗ của cổ vuông thẳng (Đợt 8A):**
  - Dựng như 1 đoạn ống vuông thẳng rời gắn vuông góc mặt lỗ, chiều dài mặc định `L_cổ = 70 mm`.
  - Mặc định 4 cạnh đầu gắn lỗ **`Bẻ chân ra`** bản rộng **`20 mm`** (cho chỉnh tay) áp sát **mặt ngoài** vách ống chính, **khấu vuông 90° gọn tại 4 góc chân bẻ** (nhìn rõ trên ảnh `chân_rẽ_dạng_côn_thu_nhìn_từ_bên_thể_hiện_bẻ_chân.jpg`).
  - **Trường hợp mép lỗ chạm sát biên mặt ống chính:** cạnh chạm biên tự chuyển sang **`Để thẳng` (`0 mm`)** để hàn ốp phẳng vào mặt vách vuông góc của ống chính (vẫn cho phép bật/tắt đổi tay từng cạnh).
  - **Đầu tự do bên ngoài:** hỗ trợ đầy đủ 8 loại đầu kết nối chuẩn từ lõi (`Để thẳng` mặc định, `TDC/TDF`, `Nẹp C`, `Bích V ngoài`, `Bích V trong`, `Bích U`, `Bẻ chân`, `Lưới LCCT`).
- **Thao tác nhanh & Trải phẳng 2D/DXF (chốt Đợt 8A):**
  - Tự động quét chỗ trống dọc mặt (tối thiểu `30 mm` giữa các mép lỗ) để không đặt đè lên lỗ cũ; nút chọn mặt hiển thị 2 dòng kèm kích thước thực tế; bỏ nút `Nhân đôi`; hỗ trợ kéo thả trực tiếp trên 3D & 2D theo bước lưới `10 / 20 / 50 mm` hoặc `Tự do`.
  - Phạm vi 2D/DXF chỉ cắt biên lỗ khoét (`LWPOLYLINE` cung `bulge = 1` vào layer `CUT`), tự ngắt gân tăng cứng tại lỗ và trừ đúng diện tích lỗ khoét vào `S Phôi` (chưa trải phôi cổ rời).
- **Ghi chú dự phòng cho chặng sau (chưa triển khai trong Đợt 8A):**
  - Chân rẽ dạng côn vuông–vuông / vuông–tròn (như trên các ảnh `ống_thẳng_gắn_chân_rẽ_vuông_tròn.jpg`, `chân_rẽ_dạng_côn_thu_tdc.jpg`) sẽ ghép từ Phân hệ 3 (`Côn thu`) ở chặng sau.
  - Các chi tiết Cổ liền mảnh, Giật về cổ, Cửa thăm, Tai treo, Tyren, V gia cường sẽ triển khai ở các đợt tiếp theo của Phân hệ 8.
