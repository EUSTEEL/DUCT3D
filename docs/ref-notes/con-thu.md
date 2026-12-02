# EUSTEEL DUCT3D — Ghi Chú Thực Tế Xưởng: Nhóm Côn Thu (`docs/ref-notes/con-thu.md`)

> Sổ tay đối chiếu cấu tạo hình học thực tế từ ảnh chụp xưởng cho **Phân hệ 3 — Nhóm Côn thu (`src/products/con-thu-vuong-vuong/`)**. Làm chuẩn đối chiếu xuyên suốt cho 3D, Mở phôi 3D, Trải phẳng 2D và xuất DXF Laser.

---

## Đợt 2A — Côn thu vuông – vuông (Đối chiếu 4 ảnh chụp thực tế xưởng)

### Danh sách 4 ảnh chụp mẫu đối chiếu (chi tiết thực tế mã xưởng `31-863 EI`)
1. `côn_thu_vuông_cân_2_đầu_tdc_2.jpg` — Góc chụp từ trên xuống qua mặt bích TDC đầu nhỏ nhìn xuống mặt bích TDC đầu lớn đang đặt phẳng trên sàn xưởng.
2. `côn_thu_vuông_cân_2.jpg` — Góc chụp phối cảnh nghiêng 3/4 toàn bộ thân côn thu vuông cân đặt trên mặt bích đầu lớn.
3. `côn_thu_vuông_cân_2_đầu_tdc.jpg` — Góc chụp nghiêng mặt bên (profile) dựng đứng, chỉ tay trực tiếp vào góc bẻ bù của bích TDC đầu nhỏ so với mặt chéo.
4. `côn_thu_vuông_cân_nhìn_từ_bích_tdc_mặt_lớn.jpg` — Góc chụp trực diện xuyên qua lòng côn từ mặt bích TDC đầu lớn.

---

### 1. Hai mặt đầu kết nối song song tuyệt đối & Cấu tạo bích TDC liền thân không chừa cổ thẳng
- **Hai mặt bích đầu `Kết nối 1` (`A × B`) và `Kết nối 2` (`C × D`) luôn nằm trên 2 mặt phẳng song song tuyệt đối với nhau** (khi đặt đầu lớn xuống sàn phẳng, toàn bộ 4 thanh bích + 4 ke góc áp khít xuống mặt sàn, mặt bích đầu nhỏ ở trên song song tuyệt đối với mặt sàn).
- **Không chừa đoạn cổ thẳng mặc định ở 2 đầu bích TDC/TDF:**
  - Quan sát rõ trên cả `côn_thu_vuông_cân_2.jpg` và `côn_thu_vuông_cân_2_đầu_tdc.jpg`: các mặt vách hình thang chạy chéo liên tục từ mép chân bích đầu lớn thẳng tới mép chân bích đầu nhỏ.
- **Tự động bẻ bù góc nghiêng trên vách chéo (`côn_thu_vuông_cân_2_đầu_tdc.jpg`):**
  - Gọi $\alpha$ là góc nghiêng của một mặt côn so với trục dọc ống $Z$ (hướng thu nhỏ dần từ đầu lớn sang đầu nhỏ):
    - **Tại đầu lớn:** đường chấn đầu tiên của bích TDC bẻ ra ngoài với góc **`90° - α`** (góc ngoài giữa mặt chéo và lưng bích là góc tù `90° + α`), đưa mặt phẳng bích dựng thẳng góc với trục $Z$.
    - **Tại đầu nhỏ (vị trí ngón tay chỉ trong ảnh `côn_thu_vuông_cân_2_đầu_tdc.jpg`):** đường chấn đầu tiên của bích TDC bẻ gắt ra ngoài với góc **`90° + α`** (góc ngoài giữa mặt chéo và lưng bích là góc nhọn `90° - α`), nhờ vậy cả 4 thanh bích cùng nằm phẳng tuyệt đối trên 1 mặt phẳng.
  - **Đồng bộ kết cấu bích TDC & 4 ke góc mạ kẽm chuẩn xưởng:**
    - Giữ nguyên rãnh giật bậc giữa mặt bích lõm từ mặt trước vào trong thân **`2.4 mm`** và gập cuốn J-return ở mặt sau bích (tắt đường kẻ sọc đốt con trên 3D).
    - 4 ke góc TDC mạ kẽm đóng kín ở 4 góc, mặt trước ke góc đồng mặt phẳng với 2 dải phẳng bích, lỗ bulong giọt nước quay mũi V vào góc trong lòng ống; trên ảnh thực tế còn bơm keo silicon trắng kín tại 4 góc tiếp giáp ke góc.

---

### 2. Chia 4 mảnh hình thang & Mí gò Pittsburgh dọc cạnh chéo
- **Côn thu vuông cân thực tế chia `4 mảnh` rời (`côn_thu_vuông_cân_nhìn_từ_bích_tdc_mặt_lớn.jpg`):**
  - Mỗi mặt vách là 1 tấm hình thang độc lập được đánh dấu mã sản xuất trực tiếp ở **mặt trong lòng ống** (nhìn thấy rõ nét bút đỏ `31-863 EI` viết trong lòng cả 4 mặt).
  - Các mặt ghép kín với nhau dọc theo 4 cạnh chéo bằng **mí gò Pittsburgh** (bên trong góc ghép bắn keo silicon trắng làm kín dọc đường mí).
- **Khấu góc mí ghép ở 2 đầu bích TDC (`côn_thu_vuông_cân_2_đầu_tdc.jpg`):**
  - Dải mí kép (`+31 mm`) và mí đơn (`+7 mm` vát `8°`) dọc cạnh chéo dừng gọn trước vùng khấu đầu bích TDC (`12 mm` vào thân, tổng khấu `60 mm`), giúp đường chấn bẻ bù góc của bích TDC sạch gọn, không bị cấn rách tôn tại 4 góc.
- **Quy tắc chia mảnh & ưu tiên mí máy chạy mí cho cả 5 dạng côn thu:**
  - **Cân**, **Phẳng 1 mặt**, **Phẳng 2 mặt đối diện**, **Lệch**: chia **`4 mảnh`** rời.
  - **Phẳng 2 mặt kề nhau**: 2 mặt phẳng kề nhau có cạnh giao chung song song trục $Z$ và góc nhị diện đúng `90°` → chấn liền **`1 mảnh chữ L`** + **`2 mặt chéo rời`** (tổng **`3 mảnh`**).
  - **Phẳng 3 mặt**: 3 mặt phẳng liền kề chấn 90° thành **`1 mảnh chữ U`** + **`1 mặt chéo rời`** (tổng **`2 mảnh`**).
  - **Ưu tiên đặt mí theo thực tế đút phôi vào máy chạy mí Pittsburgh:**
    - Cạnh bị gãy khúc (do vách kề bật `Mặt chuyển vuông`) hoặc cạnh chéo (bị vướng chiều đút phôi vào máy chạy mí) ưu tiên đặt **mí đơn (`+7 mm`)**; cạnh thẳng nhận **mí kép (`+31 mm`)**.
    - Khi hai mặt kề cùng là cạnh chéo (hoặc cùng thẳng): ưu tiên đặt **mí đơn (`+7 mm`)** ở **mặt nhỏ hơn**, **mí kép (`+31 mm`)** ở **mặt lớn hơn** (trùng khớp ảnh `côn_thu_vuông_cân_nhìn_từ_bích_tdc_mặt_lớn.jpg`).

---

### 3. Quy tắc `Mặt chuyển vuông` & Đầu kết nối `Bích V / Bích U`
- Mặc định với `TDC/TDF`, `Nẹp C`, `Bẻ chân`, `LCCT`, `Đầu bịt kín`, `Để thẳng`: **KHÔNG có đoạn cổ chuyển vuông** (độ dài = `0 mm`, mặt tôn chạy chéo thẳng tới chân bích đúng như 4 ảnh thực tế).
- Khi xưởng có nhu cầu gập thêm đoạn cổ thẳng vuông góc mặt bích trên mặt chéo: cho phép bật độc lập **`Mặt chuyển vuông`** theo từng mặt (`Trên / Dưới / Trái / Phải`) và từng đầu (`Kết nối 1 / Kết nối 2`), chiều dài nhập tay tự do (không gán mặc định cứng).
- Riêng khi đầu kết nối chọn **`Bích V ngoài`**, **`Bích V trong`** hoặc **`Bích U`**: do cánh ôm của bích rời là thanh thẳng vuông góc mặt bích, không thể ôm sát vách tôn chéo nên hệ thống **tự động bật đoạn chuyển vuông** trên các mặt chéo của đầu đó với chiều dài tối thiểu đủ ôm trọn cánh bích (`cánh ôm + 5 mm`, cho phép nhập tăng thêm nếu cần).
