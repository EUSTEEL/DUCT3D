# AGENTS.md — Quy chuẩn Dự án Web App EUSTEEL

## Phần A — Quy tắc chung EUS Web App (Bắt buộc mọi dự án)

### 1. Giao tiếp & Phạm vi sửa code
- Luôn trao đổi, lập kế hoạch và báo cáo ngắn gọn bằng tiếng Việt.
- Chỉ sửa đúng các file và phạm vi đã chốt trong kế hoạch; không tự ý refactor, đổi tên file hay đổi giao diện ngoài phạm vi yêu cầu.
- Trước khi thay đổi logic lõi hoặc đụng từ 3 file trở lên, phải chốt phương án ngắn gọn trước khi sửa.

### 2. Kiến trúc 3 lớp bắt buộc
- Tách sạch 3 lớp: **Lõi tính toán/xử lý thuần** (`core/` — không phụ thuộc DOM/React để chạy unit test độc lập), **Lớp dịch vụ/đồng bộ** (`services/` — Google Sheets, Drive, Zalo, import/export file), và **Lớp giao diện** (`components/` hoặc `ui/`).
- Không trộn công thức kỹ thuật, quy tắc tính sản lượng hoặc bộ phân tích file (.CNC, DXF, Excel, PDF) vào trong component giao diện.

### 3. An toàn nghiệp vụ xưởng & dữ liệu
- **Chọn tường minh:** Không tự ý điền giá trị mặc định cho các tham số sản xuất quan trọng (loại bích, chiều quay, vật liệu, nhà máy, phân quyền) nếu người dùng chưa chọn, tránh bấm nhầm gây sai phôi hoặc sai số liệu.
- **Khóa sai số bằng test:** Mọi thay đổi ở lớp lõi bắt buộc có unit test hoặc đối chiếu file mẫu thật trước khi chỉnh giao diện.
- **Bảo mật:** Tuyệt đối không ghi cứng mật khẩu, API key, URL webhook nhạy cảm hoặc commit file `.env` lên GitHub.

### 4. Kỷ luật Remote Workbench & Kiểm chứng
- Trước khi báo hoàn thành bất kỳ đợt nào, bắt buộc chạy test tự động và `npm run build` sạch lỗi (ưu tiên chạy `/eus-verify`).
- Tối đa 2 vòng tự sửa nếu gặp lỗi build/test; nếu vẫn fail thì dừng lại báo nguyên nhân gốc, không tự đoán mò sửa tiếp.
- Khi cần xem trước giao diện trên Remote Workbench, khởi chạy dev/static server trực tiếp từ phiên chat để hiện thẻ Live Preview.
- Không tự ý chạy `git push --force` hoặc xóa lịch sử nhánh chính.

### 5. Quản trị ngữ cảnh & Đóng phiên
- Sau khi hoàn thành một đợt tính năng hoặc sửa lỗi lớn, nhắc người dùng chạy `/eus-sync` để cập nhật file đồng bộ.
- Chủ động cảnh báo người dùng mở phiên chat mới (và gợi ý chạy `/eus-handoff`) khi hội thoại kéo dài nhiều lượt hoặc khi chuyển sang module độc lập khác.

---

## Phần B — Đặc thù riêng của dự án này

- **Tên dự án & Nhóm:** `EUSTEEL DUCT3D` (`EUSTEEL/DUCT3D`) — nhóm **Kỹ thuật CAD/CNC** (thiết kế 3D, mở phôi 3D/2D & xuất DXF ống gió).
- **File đồng bộ:** `SYNC_FOR_GEMINI.md` (đối chiếu thêm `docs/ARCHITECTURE.md`, `docs/01_SPEC_CORE.md` và `REF_NOTES.md`).
- **Bản đồ file lõi:**
  - `src/App.tsx` — Điều phối sản phẩm đang chọn, viewport 3D/2D, cài đặt xưởng và CRUD/kéo thả/xoay phụ kiện.
  - `src/products/registry.ts` — Sổ đăng ký trung tâm 7 nhóm sản phẩm và cờ `capabilities`.
  - `src/core/rules/ductRules.ts` & `src/core/rules/endConnectionRules.ts` — Vật liệu, nhãn tiếng Việt chuẩn, chia mảnh, gân, 9 loại đầu kết nối và tính S Phôi.
  - `src/core/foldGraph/foldGraph.ts` — Đồ thị Mặt–Cạnh 4/5/6 mặt, tự mở mí vòng kín.
  - `src/core/export/dxfExporter.ts` — Xuất ASCII DXF AutoCAD 2021 (`AC1021`) & Bodor Thinker.
  - `src/addons/face-features/rules.ts` — Quy tắc Phân hệ 8 (Gắn mặt & Gia cường) dùng chung cho nhiều sản phẩm.
- **Rào chắn nghiệp vụ bất biến:**
  - Xem chi tiết tại `docs/ARCHITECTURE.md`, `docs/01_SPEC_CORE.md` và `REF_NOTES.md`.
  - Giữ kiến trúc 3 lớp cắm–rút tuyệt đối (**0 import ngược** từ `src/core/` sang `src/addons/` hoặc `src/products/`; kiểm chứng bằng `rg`).
  - Cảnh báo va chạm bích `TDC/TDF` Côn thu dốc (`α > 18.8°`): **chỉ tư vấn + nút 1-click bật `Mặt chuyển vuông`**, tuyệt đối không tự ép thay đổi cấu hình.
  - Tính `S Phôi` mảnh gộp 5–6 mặt theo **diện tích đa giác tôn thực (Shoelace)**, vẫn giữ kiểm tra khổ tấm theo khung bao chữ nhật.
  - Mọi dữ liệu JSON nhập vào phải qua sanitizer thuần (`sanitizeStraightDuctJson` / `sanitizeReducerJson`); trong Three.js luôn tách riêng từng `useEffect` `dispose()` theo từng `useMemo` vật liệu.
  - Dùng đúng nhãn tiếng Việt chuẩn trên giao diện: `Kết nối 1`, `Kết nối 2`, `Trên – Trái`, `Trên – Phải`, `Dưới – Trái`, `Dưới – Phải`.
  - Tuyệt đối không dùng các từ khóa bị cấm trên UI: `SVG`, `kg`, `cửa gió`, `van gió`, `Hàn chồng`, `xước mịn`, `xước mờ`.
- **Quy trình Preview & Phát hành bắt buộc (GitHub Pages — áp dụng riêng cho repo này):**
  - Không dùng `localhost` và không xuất file HTML cục bộ cho người dùng kiểm thử. Thực hiện nghiêm ngặt 3 bước sau:
    1. **Đẩy bản xem thử (`preview/`):**
       - Sau **MỌI** lần thêm tính năng hoặc sửa code, luôn chạy `npm run build` (**0 lỗi**) rồi build bản xem thử với base path `/DUCT3D/preview/` (`npx vite build --base=/DUCT3D/preview/`).
       - Chỉ đẩy kết quả build vào thư mục `preview/` trên nhánh `gh-pages` (`https://eusteel.github.io/DUCT3D/preview/`), **chưa commit/push lên `main`** và **không làm ảnh hưởng trang công khai chính** (`https://eusteel.github.io/DUCT3D/`).
       - Tự kiểm tra link `https://eusteel.github.io/DUCT3D/preview/` trả về HTTP 200 và nạp đúng bundle mới trước khi báo người dùng.
    2. **Dừng chờ người dùng duyệt:**
       - Dừng chờ người dùng mở link xem thử và xác nhận **"Đạt / Chốt"**.
    3. **Phát hành chính thức (chỉ khi người dùng duyệt xong):**
       - Cập nhật `SYNC_FOR_GEMINI.md`.
       - Commit & push lên nhánh `main`.
       - Build cập nhật trang công khai chính `https://eusteel.github.io/DUCT3D/`.
       - Xóa sạch thư mục `preview/` trên nhánh `gh-pages` (về 404).
- **Lệnh kiểm chứng chuẩn:**
  - `npm test` (`vitest run`, bắt buộc pass 100%)
  - `npm run lint` (`oxlint`)
  - `npm run build` (`tsc -b && vite build`, bắt buộc **0 lỗi**)
  - `npx vite build --base=/DUCT3D/preview/` (build bản xem thử GitHub Pages)
