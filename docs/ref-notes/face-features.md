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
- **Ghi chú dự phòng cho chặng sau:**
  - Chân rẽ dạng côn vuông–vuông / vuông–tròn (như trên các ảnh `ống_thẳng_gắn_chân_rẽ_vuông_tròn.jpg`, `chân_rẽ_dạng_côn_thu_tdc.jpg`) sẽ ghép từ Phân hệ 3 (`Côn thu`) ở chặng sau.
  - Các chi tiết Cổ liền mảnh, Giật về cổ, Tyren xuyên tâm, V gia cường sẽ triển khai ở các đợt tiếp theo của Phân hệ 8.

---

## Đợt 8B — Nắp thăm, Cửa thăm (Tôn & EI), Ống ren chờ và Tai treo

### 1. Nắp thăm bắt bulong tai chuồn (`nắp_thăm_bắt_bulong_tai_hồng_nhìn_chính_diện.jpg`, `nắp_thăm_nhìn_từ_bên.jpg`, `mặt_trong_nắp_thăm.jpg`)
- **Cấu tạo thực tế nhìn từ bên ngoài & chính diện:**
  - Kích thước lỗ mặc định **`200 × 200 mm`** (nhập tay tự do `Rộng lỗ W × Dài lỗ L`, không cần hàng mẫu sẵn rườm rà).
  - Bộ khung hộp **nhô nổi lên khỏi mặt vách ống gió khoảng `30 mm`**, chân khung bẻ viền ra ngoài rộng **`15 mm`** áp sát mặt ngoài ống gió và bấm điểm hàn chập (spot-weld) dọc quanh chu vi.
  - Phần **nắp đậy phẳng rời** có **4 cạnh bẻ xuống `10 mm`** hướng về phía thân ống gió để úp chụp khít lên cổ khung `30 mm` (hở rõ phần cổ nhô phía dưới khoảng `20 mm` khi nhìn ngang).
  - Mặt ngoài nắp có **1 tay nắm chữ U** (2 chân đế tán đinh rút ở tâm nắp) và **4 bộ bulong tai chuồn** (`tai hồng`) siết ở 4 góc để tháo lắp nhanh khi vệ sinh/bảo trì.
- **Cấu tạo thực tế nhìn từ bên trong lòng ống (`mặt_trong_nắp_thăm.jpg`):**
  - Miệng trên của khung hộp nhô `30 mm` được **bẻ gập vào bên trong lòng lỗ một vành đỡ rộng `20 mm`** chạy liền quanh 4 cạnh (khấu gọn 4 góc 90°).
  - Trên 4 góc của vành đỡ `20 mm` có **4 thân bulong đầu lục giác bắt xuyên từ trong lòng ống hướng thẳng ra ngoài** để làm ty chờ cho 4 tai chuồn bên ngoài siết nắp.
- **Trình diễn `Tách mảnh` & `Mở phôi 3D`:** Khi kéo **`Tách mảnh`**, khung cổ tách thẳng khỏi lỗ ống `75 mm` đồng thời nắp + 4 tai chuồn bung tách xa thêm `115 mm` để lộ rõ vành `20 mm` & 4 bulong chờ. Khi kéo **`Mở phôi 3D`**, toàn bộ nắp thăm mờ nhanh về `0` trong `0% → 8%` và ẩn hẳn (`visible = false`) để tấm phôi trải sạch hoàn toàn.
- **2D / DXF & S Phôi:** Khoét lỗ vuông/chữ nhật `W × L` xuyên vách, ngắt gân tăng cứng tại lỗ, trừ đúng `W × L` vào `S Phôi` và xuất biên cắt vào layer `CUT` + `DIM` (không trải phôi khung/nắp rời).

### 2. Cửa thăm lắp chìm bằng mặt — Cửa thăm tôn & Cửa thăm EI (`Cửa_thăm_EI_nhìn_từ_ngoài.jpg`)
- **Cấu tạo chung (lắp chìm bằng mặt vách ống gió):**
  - Kích thước lỗ mặc định **`200 × 200 mm`** (nhập tay tự do `W × L`, bỏ hàng mẫu sẵn).
  - **Không nhô hộp như Nắp thăm** — cánh cửa nằm **phẳng chìm đồng phẳng với mặt ngoài ống gió**.
  - Bao quanh lỗ khoét là viền nẹp khung ngoài tán đinh rút đều quanh 4 cạnh; **vách thụt vào trong lòng ống của khung chỉ sâu đúng bằng chiều dày cánh cửa** (tôn ~`10 mm`, EI ~`14 mm`), tại đúng đáy chiều dày đó **bẻ gập 90° hướng vào trong lòng lỗ tạo gờ tựa giữ cánh (`15–18 mm`) và KẾT THÚC HẲN tại mép gờ tựa** — tuyệt đối không có đoạn vách tôn thừa nhô sâu thêm vào lòng ống.
  - Chọn tự do cạnh đặt bản lề (`Trái`, `Phải`, `Trên`, `Dưới`), **`Số bản lề`** (`1 | 2 | 3`, mặc định `2`) và **`Số chốt cài`** (`1 | 2 | 3`, mặc định `2`) tự chia đều khoảng cách dọc cạnh (`1` ở giữa, `2` đối xứng hai đầu, `3` hai đầu + giữa) kèm **1 tay nắm chữ U** đặt gọn tránh va chạm chốt giữa.
- **Phân biệt 2 biến thể:**
  - **`Cửa thăm tôn` (mặc định):** cánh cửa bằng đúng vật liệu tôn của ống gió, **4 cạnh cánh bẻ gập vào trong `10 mm`** và tiếp tục **bẻ gập tăng cứng chữ C vào trong `15 mm`** ở mặt sau cánh cửa.
  - **`Cửa thăm EI` (theo ảnh thực tế `Cửa_thăm_EI_nhìn_từ_ngoài.jpg`):** khung viền kim loại sáng bọc quanh **lõi tấm chống cháy EI màu trắng mờ** (`#eeebe2`) phẳng khít mặt ngoài và mặt trong.
- **Trình diễn `Tách mảnh` & `Mở phôi 3D`:** Khi kéo **`Tách mảnh`**, khung cửa tách thẳng ra ngoài `105 mm` đồng thời **cánh cửa xoay mở bản lề `0° → 90°`** (kèm nhích tách nhẹ `14 mm`) để quan sát rõ gờ tựa khung, gờ C tăng cứng mặt trong và bản lề/chốt cài. Khi kéo **`Mở phôi 3D`**, cửa thăm KHÔNG xoay cánh mà mờ nhanh về `0` trong `0% → 8%` rồi ẩn hẳn.
- **2D / DXF & S Phôi:** Khoét lỗ `W × L` xuyên vách, ngắt gân tăng cứng, trừ `W × L` vào `S Phôi`, xuất `CUT` + `DIM` (không trải phôi khung/cánh rời).

### 3. Ống ren chờ (`ống_ren_chờ,_đầu_không_ren_hàn_vào_chi_tiết.jpg`)
- **Cấu tạo thực tế:**
  - Đoạn ống thép tròn thành dày (`~2.5–3 mm`) gắn vuông góc trên mặt vách ống gió (mặc định **`D25`**, dài **`L_ren = 50 mm`**; các cỡ chọn nhanh `D15`, `D20`, `D25`, `D32`, `D40`).
  - **Nửa chân gắn ống:** thân trơn không tiện ren, có đường mối hàn vòng bám kín vào mặt vách tôn.
  - **Nửa đầu tự do bên ngoài:** tiện **rãnh ren ngoài** sắc nét liên tục và vát mép 45° đầu miệng ống.
- **2D / DXF & S Phôi:** Khoét lỗ tròn `ØD` xuyên vách, ngắt gân tăng cứng tại lỗ, trừ `π · (D/2)²` vào `S Phôi`, xuất `LWPOLYLINE` 2 đỉnh cung `bulge = 1` vào layer `CUT` + `DIM`.

### 4. Tai treo (`tai_treo_trên_bản_vẽ.png`)
- **Cấu tạo thực tế từ bản vẽ phôi xưởng (`t = 2 mm`, mặc định `50 × 50 × 50 mm`):**
  - **Gắn ốp mặt ngoài vách ống gió — TUYỆT ĐỐI KHÔNG khoét lỗ** trên thành ống.
  - **`Tai treo V` (chữ L 90°, mặc định trên mặt hông):** đặt mặc định **sát mép trên gần đường gập** (`Cách Trên: 2 mm`, `Cách Kết nối 1: 80 mm`); cánh ốp vát 45° hai góc dưới, cánh vươn ngang 90° bo tròn hai góc ngoài (`R ≈ 7 mm`) đột 1 lỗ ti treo **`D12` Oval ngang** (cho chọn `D8 / D10 / D12`, `Oval | Tròn`) hướng thẳng lên trên để xỏ tyren treo trần.
  - **`Tai treo U` (chữ `⊂` nằm ngang, mặc định gắn trên mặt `Trên`, vẫn cho đổi mặt):**
    - **Cánh dưới (trơn, không lỗ):** áp phẳng lên mặt trên ống/hộp gió để hàn hoặc bắn vít (`50 × 50 mm`).
    - **Thân đứng giữa (phẳng, liền khối hoàn toàn — KHÔNG khoét khe hay đục lỗ):** dựng vuông góc từ mép cánh dưới đi thẳng lên trên (`Cao thân = 50 mm`).
    - **Cánh trên (duy nhất cánh này có lỗ):** bẻ ngang 90° quay ngược lại song song mặt trên ống (`50 mm`, bo tròn đầu ngoài), đục **duy nhất 1 lỗ oval/tròn `D8 / D10 / D12` hướng thẳng lên trên** giống `Tai treo V` để xỏ tyren treo trần.
  - **Tùy chỉnh `Hướng treo` (`0° / 90° / 180° / 270°`)** xoay quanh trục pháp tuyến mặt gắn và **nhân đối xứng 4 góc neo theo mép gần nhất trong 2 chạm** (chống trùng `< 18 mm`, đổi `W / H / L` vẫn bám khít 4 góc):
    - **`Tai treo V`:** **`Đối xứng dọc`** (cùng mặt) + **`Sang mặt đối diện`**.
    - **`Tai treo U`:** **`Đối xứng dọc`** + **`Đối xứng ngang`** trên **cùng 1 mặt** (không đẩy xuống mặt `Dưới`, tự đảo `180°` hướng lưng chữ `⊂` theo trục đối xứng, bấm thứ tự nào cũng ra đủ 4 góc).
- **Quy tắc bất biến trên 2D & DXF:**
  - **KHÔNG khoét lỗ** xuyên vách 3D, **KHÔNG ngắt gân tăng cứng** 3D/2D, **KHÔNG trừ `S Phôi`**.
  - **TUYỆT ĐỐI KHÔNG xuất vào file DXF** (cả layer `CUT` và `DIM`).
  - Trên khung xem **2D tương tác**, chỉ hiển thị dấu định vị nét đứt tham chiếu (`isReferenceOnly = true`) để người dùng chọn và kéo thả chỉnh vị trí trực tiếp theo bước lưới.

---

## Đợt 8C — Tyren tăng cứng, Thanh V gia cường lòng trong và Khung V gia cường ngoài

### 1. Tyren tăng cứng xuyên 2 mặt đối diện (`tyren_tăng_cứng_toàn_cảnh.jpg`, `tyren_tăng_cứng_toàn_cảnh_2.jpg`, `tyren_tăng_cứng_nhìn_từ_mặt_trong_chi_tiết.jpg`, `tyren_tăng_cứng_phần_đầu_bên_ngoài_chi_tiết.jpg`)
- **Đối chiếu cấu tạo thực tế từ 4 ảnh xưởng:**
  - **Thanh tyren suốt ren mạ kẽm** xuyên vuông góc giữa 2 vách đối diện của ống gió, ưu tiên mặc định chạy song song **chiều ngắn hơn** giữa `W` và `H` (`W ≥ H` → `Trên ↔ Dưới`; `H > W` → `Trái ↔ Phải`, vẫn cho phép đổi trục tự do).
  - **Cỡ tyren & lỗ khoét DXF:**
    - **`M10` (mặc định):** thân ren `Ø10 mm` → khoét lỗ laser **`Ø12 mm`** trên **cả 2 mặt đối diện**.
    - **`M12`:** thân ren `Ø12 mm` → khoét lỗ laser **`Ø14 mm`** trên **cả 2 mặt đối diện**.
  - **Bộ phụ kiện khóa chặt 2 mặt (khớp từng chi tiết trên ảnh chụp mặt trong & mặt ngoài):**
    - **Mặt trong lòng ống (`tyren_tăng_cứng_nhìn_từ_mặt_trong_chi_tiết.jpg`):** lớp **vòng keo silicon/chống xì mỏng** màu trắng xám áp sát mặt tôn trong → **long đen phẳng bản rộng** (`~30 mm` cho `M10`, `~36 mm` cho `M12`) → **ê-cu lục giác siết chặt mặt trong** để chặn cố định vách ống không bị móp vào trong.
    - **Mặt ngoài vách ống (`tyren_tăng_cứng_phần_đầu_bên_ngoài_chi_tiết.jpg`):** **long đen phẳng bản rộng** áp sát mặt tôn ngoài → **ê-cu lục giác siết chặt mặt ngoài** → **đầu thanh ren cắt gọn nhô thừa đúng `5 mm`** tính từ mặt ngoài ê-cu.
- **7 mẫu bố trí tỷ lệ chuẩn xưởng (`TIE_ROD_LAYOUT_SPEC` trong `rules.ts`):**
  - Tham chiếu theo bản vẽ chuẩn xưởng `L = 1110 mm` với khoảng cách hàng ngoài tới 2 đầu ống `d = 280 mm`; với mọi chiều dài ống `L` khác, tự động tính tỷ lệ **`d = round(L × 280 / 1110)`** (có kẹp an toàn biên).
  - 7 nút chọn nhanh **`1 | 2 | 4 | 5 | 6 | 7 | 9 thanh`** sinh ra các thanh tyren độc lập để sau đó người dùng vẫn thêm thanh lẻ, xóa bớt hoặc kéo thả trực tiếp từng thanh trên 3D/2D (`10 / 20 / 50 mm | Tự do`) — dịch chuyển 1 thanh tự động đồng bộ **cả 2 lỗ trên 2 mặt đối diện**.
- **2D / DXF & `S Phôi`:** Khoét lỗ tròn `Ø12`/`Ø14` thật xuyên cả 2 mặt đối diện, ngắt gân tăng cứng tại lỗ, trừ đúng diện tích **cả 2 lỗ** vào `S Phôi`, xuất `LWPOLYLINE` 2 đỉnh cung `bulge = 1` trên layer `CUT` và `DIMENSION` trên layer `DIM`.

### 2. Thanh V gia cường lòng trong (`inner_v_stiffener`)
- **Cấu tạo thực tế:** 1 thanh thép góc V đơn (`V30×30` mặc định | `V40×40` | `V50×50`; độ dày `2` mặc định | `3` | `4 mm`) cắt đúng khẩu độ lọt lòng thành ống, **hàn áp sát mặt trong** của mặt được chọn (`Trên / Dưới / Trái / Phải`).
- **Định vị & kéo thả:** Mặc định nằm giữa chiều dài ống `L`, chỉ trượt dọc theo chiều dài `L` (`10 / 20 / 50 mm | Tự do`), tự kẹp khoảng hở an toàn tránh chạm bích 2 đầu.
- **2D / DXF & `S Phôi`:** **KHÔNG khoét lỗ**, **KHÔNG ngắt gân**, **KHÔNG trừ `S Phôi`**, **KHÔNG xuất vào DXF** (trên 2D Viewer chỉ hiện đường tâm nét đứt tham chiếu `isReferenceOnly = true` để kéo trượt dọc `L`).

### 3. Khung V gia cường ngoài (`outer_v_frame`) & Tùy chọn `Xỏ tyren qua khung V ngoài`
- **Cấu tạo thực tế khung V ngoài:** Khung thép góc V khép kín 4 mặt bọc mặt ngoài ống gió, dựng đồng bộ tuyệt đối chuẩn `Bích V ngoài` đã chốt trong `REF_NOTES.md` (2 thanh Trên/Dưới phủ bì, 2 thanh Trái/Phải lọt lòng, có bo góc gốc cán nóng và vát 45° cánh ôm sau; quy cách `V30×30` mặc định | `V40×40` | `V50×50`, dày `2` | `3` | `4 mm`).
- **Tùy chọn đặc thù `Xỏ tyren qua khung V ngoài`** (công tắc bật/tắt gọn giống `Vết lõm V`, **mặc định TẮT**):
  - Khi **TẮT:** khung V ngoài hoàn toàn **KHÔNG khoét lỗ**, **KHÔNG trừ `S Phôi`**, **KHÔNG xuất DXF**.
  - Khi **BẬT:** chọn cỡ `M10 (Ø12)` / `M12 (Ø14)`, trục xỏ (`Trên ↔ Dưới` | `Trái ↔ Phải`), số thanh (`1..4`) và tọa độ ngang từng thanh (mặc định chia đều).
  - **Hình học 3D chuẩn xưởng:** khoan lỗ xuyên **cả vách tôn lẫn cánh ôm trục dọc của khung V ngoài**; mặt trong vẫn có vòng keo + long đen + ê-cu tựa mặt tôn trong; **mặt ngoài có long đen + ê-cu tựa trực tiếp lên mặt ngoài cánh thép V ngoài + đầu ren nhô đúng `5 mm`** tính từ mặt ngoài ê-cu.
  - **Đồng bộ vị trí & DXF:** khi trượt `Khung V ngoài` dọc theo `L`, toàn bộ khung V, các thanh tyren xỏ xuyên và 2 hàng lỗ khoét 2D/DXF trượt đồng bộ 100%; trong file DXF **chỉ xuất các lỗ tyren** (layer `CUT` + `DIM`) và trừ đúng diện tích `2 × N` lỗ tyren vào `S Phôi`.


