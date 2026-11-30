# EUSTEEL DUCT3D — Quy tắc làm việc bắt buộc cho AI Agent (`AGENTS.md`)

Tài liệu này định nghĩa các quy tắc bắt buộc cho mọi phiên làm việc mới trên repo `EUSTEEL/DUCT3D`.

## 1. Quy trình Preview & Phát hành bắt buộc (GitHub Pages)

Không dùng `localhost` và không xuất file HTML cục bộ cho người dùng kiểm thử. Thực hiện nghiêm ngặt 3 bước sau:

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

## 2. Nguyên tắc kiến trúc & UI bất di bất dịch
- Xem chi tiết tại `docs/ARCHITECTURE.md`, `docs/01_SPEC_CORE.md` và `REF_NOTES.md`.
- Giữ kiến trúc 3 lớp cắm–rút (`src/core/` độc lập, import một chiều).
- Dùng đúng nhãn tiếng Việt chuẩn trên giao diện (`Kết nối 1`, `Kết nối 2`, `Trên – Trái`, `Trên – Phải`, `Dưới – Trái`, `Dưới – Phải`).
- Tuyệt đối không dùng các từ khóa bị cấm trên UI: `SVG`, `kg`, `cửa gió`, `van gió`, `Hàn chồng`, `xước mịn`, `xước mờ`.
