# EUSTEEL DUCT3D — Tài Liệu Đồng Bộ Trạng Thái Chuẩn (`SYNC_FOR_GEMINI.md`)

> **Nguồn sự thật:** Đọc trực tiếp từ mã nguồn thực tế trên nhánh `main` sau mốc hoàn thành **Đợt Đại tu Vỏ Giao diện Phương án B (CAD Workstation 3 vùng + Dock phải Flex)** (khóa 100% bảng màu tối CAD & font `Inter + JetBrains Mono`, khóa tuyệt đối Canvas 3D/2D & lõi hình học/DXF/PDF; `WorkbenchShell.tsx` 3 vùng Flex không remount Canvas; Command Bar `52px` 1 hàng trên laptop `1366px` gồm `ProductSelector` có ô tìm nhanh 20 sản phẩm, tự ẩn cụm 3D ở 2D thuần, menu `Hiển thị`, `Về mặc định`, `Cài đặt xưởng`, `Phụ kiện (N)`; 2 thanh kéo trượt trực tiếp `Tách mảnh` & `Mở phôi 3D` kèm `%` và nút đặt lại đặt nổi tại chính giữa mép trên khung 3D với cơ chế chống chồng lấn & đẩy Toast xuống `top-16`; `LeftSidebar.tsx` `288px` + `src/core/ui/sections/` chuẩn hóa `ParamsTab` & `ReducerParamsTab` 2 phân tầng `Cơ bản | Kết cấu`; `RightInspectorDock.tsx` `320px` Flex 2 tab `Thuộc tính | Phụ kiện (N)` hợp nhất inspector Ống thẳng & Côn thu, tự thu gọn cột trái khi mở đồng thời `3D + 2D` + Dock phải trên `< 1440px`), kế thừa trọn vẹn Đợt Kiểm toán & Tối ưu Nhóm 1 + Nhóm 2, Đợt Chuẩn hóa API 3D (`three ^0.187.0` / React 19), Đợt Kiểm toán & Vá nóng và Đợt 2A (`Côn thu vuông - vuông` + Phân hệ 8).
> **Phạm vi hiện tại:** Kiến trúc 3 lớp cắm–rút sạch tuyệt đối (**0 import ngược** trên toàn bộ `src/core/` kể cả `__tests__/`) + **2 sản phẩm sẵn sàng** (**`Ống vuông thẳng`** đầy đủ Đợt 8A/8B/8C & **`Côn thu vuông - vuông`** đầy đủ 5 dạng Cân / Phẳng 1–2–3 mặt / Lệch tự do, `L_min` thông minh có đệm độ dốc, cảnh báo va chạm bích TDC `α > 18.8°` + nút 1-click bật `Mặt chuyển vuông`, công tắc `Kéo thả mặt bích`, nút `Về mặc định` trên Command Bar, Mở phôi 3D 60fps, Trải phẳng 2D hình thang & Xuất DXF `AC1021`, đấu nối chọn lọc Phân hệ 8) + Menu cây 7 nhóm sản phẩm có tìm nhanh (**2 sẵn sàng**, 18 mục `Chặng sau`) + **30/30 Unit Test Vitest** + **0 lỗi / 0 cảnh báo `oxlint`**.

---

## 1. Cấu trúc dự án hiện tại

### Thư mục gốc & `docs/`
- `AGENTS.md` — Quy tắc làm việc bắt buộc cho AI Agent (quy trình Preview `gh-pages/preview/` → duyệt → phát hành chính thức & nguyên tắc kiến trúc/UI).
- `README.md` — Giới thiệu nhanh dự án & lệnh chạy/build.
- `SPEC_MODULE_1.md` — Đặc tả chi tiết Ống vuông thẳng (Chặng 1 → Chặng 3).
- `REF_NOTES.md` — Sổ tay đối chiếu hình học thực tế từ 50 ảnh chụp xưởng & bản vẽ mẫu (Đợt 1).
- `SYNC_FOR_GEMINI.md` — File đồng bộ trạng thái chuẩn hiện tại (tài liệu này).
- `docs/ARCHITECTURE.md` — Kiến trúc 3 lớp cắm–rút, cây Menu 7 nhóm sản phẩm, quy ước nhãn tiếng Việt & quy trình Preview/Phát hành GitHub Pages (§5).
- `docs/01_SPEC_CORE.md` — Quy chuẩn lõi kỹ thuật dùng chung (vật liệu, bích, mí, FoldGraph, 2D & DXF).
- `docs/03_SPEC_CON_THU.md` — Đặc tả kỹ thuật sản phẩm `Côn thu vuông - vuông` (Đợt 2A: hình học 5 dạng, `L_min` thông minh, bích bù góc liền thân, chia mảnh 2/3/4 mảnh, 2D hình thang & DXF, đấu nối chọn lọc Phân hệ 8).
- `docs/ref-notes/con-thu.md` — Ghi chú đối chiếu 4 ảnh chụp thực tế xưởng cho `Côn thu vuông cân` (2 đầu bích song song, bích TDC liền thân tự bẻ bù góc không chừa cổ thẳng, chia 4 mảnh ghép mí gò Pittsburgh).
- `docs/08_SPEC_GAN_MAT.md` — Đặc tả kỹ thuật Phân hệ 8 — Gắn mặt & Gia cường (Đợt 8A + Đợt 8B + Đợt 8C: Lỗ trổ, Cổ trích thẳng rời, Nắp thăm, Cửa thăm Tôn & EI, Ống ren chờ, Tai treo V/U, Tyren tăng cứng, Thanh V trong, Khung V ngoài & kiến trúc đối xứng/neo mép/kẹp biên).
- `docs/ref-notes/face-features.md` — Ghi chú đối chiếu ảnh chụp xưởng thực tế cho Đợt 8A, Đợt 8B & Đợt 8C.

### Cây thư mục `src/` (Kiến trúc 3 lớp — 0 import ngược trong `src/core/`)
```text
src/
├── main.tsx                                    # Điểm khởi chạy React 19 gắn vào #root
├── App.tsx                                     # Điều phối WorkbenchShell 3 vùng, activeProduct, WorkshopSettings, RightInspectorDock + tự thu cột trái (<1440px Split+Dock), memo 2D, dragSnapStep, flangeDragEnabled & CRUD/Xoay/Kéo thả phụ kiện
├── index.css                                   # Tailwind CSS v4 + nền studio 3D/2D, scrollbar và slider tùy biến (khóa bảng màu tối CAD & Inter + JetBrains Mono)
├── core/                                       # LÕI DÙNG CHUNG (import một chiều 100% — KHÔNG import từ addons/ hay products/)
│   ├── constants.ts                            # Hằng số hình học lõi (MM_TO_M = 0.001)
│   ├── types/
│   │   ├── faceFeature.ts                      # Hợp đồng kiểu cơ sở FaceFeatureItem & các enum gắn mặt dùng chung
│   │   ├── duct.ts                             # Kiểu dữ liệu ống, vật liệu, đầu kết nối, FoldEdgeId, WorkshopSettings, SelectionTarget (gồm 'feature'), faceFeatures
│   │   ├── flatPattern2d.ts                    # Kiểu dữ liệu 2D phẳng mở (EditableContour2D, CutoutPrimitive2D, left/rightSeamHitPolygon, isReferenceOnly, faceUnitX/Z, cutoutAreaM2, Dimension2D)
│   │   └── product.ts                          # Kiểu ProductGroupId (7 nhóm), ProductGroupMeta, ProductStatus, ProductCapabilities, ProductDefinition
│   ├── rules/
│   │   ├── workshopSettings.ts                 # Hằng số & lưu/đọc localStorage (eusteel_duct3d_workshop_settings_v1) cho Cài đặt xưởng
│   │   ├── ductRules.ts                        # Vật liệu, nhãn tiếng Việt chuẩn (END_LABELS, CORNER_SHORT_LABELS), chia mảnh, gân, S Phôi (Shoelace cho mảnh gộp 5–6 mặt) & LSX (lọc V\d+x\d+, dấu phẩy, Tôn mạ kẽm)
│   │   ├── endConnectionRules.ts               # Quy tắc bù phôi (+mm), khấu góc/khấu mí dùng chung 3D↔2D (getSeamNotchDepthIntoBody), kích thước 9 loại đầu kết nối
│   │   └── jsonSanitizer.ts                    # Bộ kiểm duyệt & chuẩn hóa JSON an toàn cho Ống thẳng & phụ kiện dùng chung (sanitizeStraightDuctJson, sanitizeFaceFeaturesJson)
│   ├── foldGraph/
│   │   └── foldGraph.ts                        # Đồ thị Mặt–Cạnh 4/5/6 mặt, tự mở mí vòng kín, nhãn tiếng Việt chuẩn cho mặt & cạnh
│   ├── flanges/
│   │   └── endConnectionBuilder.ts             # Dựng mesh 3D chi tiết rời (4 ke góc TDC, Bích V/U rời, khung lưới LCCT, mảnh bịt rời kèm callback lỗ khoét tùy biến) + helper đầu cổ vuông
│   ├── export/
│   │   ├── dxfExporter.ts                      # Xuất ASCII DXF AutoCAD 2021 (AC1021) & Bodor Thinker (2 layer CUT + DIM; LWPOLYLINE cung bulge=1 & hình chữ nhật xoay 4 đỉnh; %%C<> cho cả dim ngang & dọc; loại trừ tuyệt đối isReferenceOnly)
│   │   └── flatPatternSvgExport.ts             # Tiện ích dựng path hình học & bản in/lưu PDF
│   ├── materials/
│   │   ├── galvanizedMaterial.ts               # Vật liệu PBR procedural: Tôn Mạ Kẽm hoa nhỏ, Inox & 6 vùng Tô màu kỹ thuật
│   │   └── faceLabelTexture.ts                 # Texture nhãn đánh dấu lòng trong 1-A, 1-B... (canvas decal)
│   ├── scene/
│   │   ├── sceneContext.ts                     # React Context chia sẻ thao tác chuột phải, khóa tạm OrbitControls & thẻ số nổi kéo thả/xoay 3D
│   │   └── DuctScene.tsx                       # Canvas Three.js, ánh sáng HDRI, Grid/ContactShadows (không remount theo explode), OrbitControls, Right-drag Pan & tooltip kéo/xoay 3D
│   ├── ui/
│   │   ├── WorkbenchShell.tsx                  # Khung CAD Workstation 3 vùng Flex (Command Bar 52px + Cột trái 288px + Viewport cố định không remount + Dock phải 320px)
│   │   ├── RightInspectorDock.tsx              # Dock phải Flex 320px (2 tab Thuộc tính | Phụ kiện (N)) chống chồng lấn 100% với 3D, 2D & Song song 3D + 2D
│   │   ├── LeftSidebar.tsx                     # Khung cột trái gọn 288px gồm 3 tab (Thông số | Nhập LSX | S Phôi)
│   │   ├── ProductSelector.tsx                 # Menu chọn sản phẩm cây 7 nhóm tích hợp ô tìm nhanh 20 sản phẩm theo tên/nhóm (tiêm groups/products qua props)
│   │   ├── TopToolbar.tsx                      # Command Bar 1 hàng 52px đọc capabilities (Logo + Toggle trái + ProductSelector + 3D/2D/3D+2D + Vật liệu + Gò mí + Hiển thị + Về mặc định + Cài đặt + Phụ kiện)
│   │   ├── ViewportOverlays.tsx                # Cụm 2 thanh trượt trực tiếp Tách mảnh & Mở phôi 3D giữa mép trên 3D, cụm góc trên-trái tự tránh va chạm (Kéo bích, Đang chọn, Bước kéo), chú giải màu & camera preset
│   │   ├── FlatPattern2DViewer.tsx             # Trình xem 2D cắm–rút (Zoom/Pan, header gọn 1 hàng khi Split, polygon hit mí chéo, chọn 2 chiều, kéo thả lỗ & dấu 2D, Tải DXF, In/Lưu PDF)
│   │   ├── SelectionContextUI.tsx              # Context Menu chuột phải (fixed) + thân Inspector gắn Dock phải (`renderMode`) tự lọc theo supportedFeatureKinds
│   │   ├── EndConnectionPanel.tsx              # Bảng chọn đầy đủ 9 loại đầu kết nối (Kết nối 1 / Kết nối 2) & thông số riêng
│   │   ├── WorkshopSettingsModal.tsx           # Popup Cài đặt xưởng (khổ lăn gân, bước gân, khổ tấm Tôn/Inox)
│   │   ├── numericDraftUtils.ts                # Hàm thuần xử lý nhập số âm (`min < 0`), thập phân (`.`/`,`) & bước phím ArrowUp/ArrowDown theo draft
│   │   ├── NumericDraftInput.tsx               # Ô nhập số cho phép gõ tay tự do (âm/thập phân), xóa trắng, Enter/Blur xác nhận, Escape & ArrowUp/ArrowDown
│   │   └── sections/                           # 5 khối UI thuần dùng chung cho 20 sản phẩm (CollapsibleSection, CompactDimField, MaterialThicknessSection, EndConnectionSummaryCards, SeamAndRibsSection)
│   └── __tests__/coreAuditTurn2.test.ts        # Unit test Vitest khóa P0-4 (NumericDraftInput), P0-6 (JSON sanitizer), P1-12 (LSX parser)
├── products/                                   # CÁC SẢN PHẨM CẮM–RÚT
│   ├── registry.ts                             # Sổ đăng ký trung tâm 7 nhóm sản phẩm (20 mục: 2 sẵn sàng, 18 Chặng sau) & cờ capabilities
│   ├── ong-vuong-thang/                        # Sản phẩm 1: Ống vuông thẳng (đủ Đợt 8A, 8B & 8C + vòng xoay 3D Cửa thăm/Tai treo)
│   │   ├── index.ts                            # Đăng ký ONG_VUONG_THANG_PRODUCT & re-export module
│   │   ├── geometry3D.ts                       # Hệ bản lề 6 mặt 60fps + khoét lỗ thật xuyên vách, ngắt gân 3D, phụ kiện 8B & gia cường 8C
│   │   ├── flatPattern2D.ts                    # Trải phẳng 2D (tuyến tính, bịt rời, Euler-Tour 5–6 mặt) + chiếu lỗ/dấu tham chiếu, ngắt gân 2D & trừ S Phôi
│   │   ├── DuctAssembly.tsx                    # Render cây bản lề 3D + phụ kiện/gia cường 60fps + kéo thả 3D + FeatureRotateGizmo3D
│   │   └── ui/                                 # ParamsTab.tsx, LsxTab.tsx, BlankAnalysisTab.tsx
│   └── con-thu-vuong-vuong/                    # Sản phẩm 2: Côn thu vuông - vuông (Đợt 2A-1 + 2A-2 hoàn chỉnh)
│       ├── index.ts                            # Đăng ký CON_THU_VUONG_VUONG_PRODUCT (supportedFeatureKinds chọn lọc)
│       ├── types.ts                            # ReducerConfig, ReducerFormKind (5 dạng), SquareTransitionConfig, ReducerFaceDescriptor
│       ├── rules.ts                            # 5 dạng côn, L_min thông minh (getMinValidLengthMm), hít từ tính kéo mặt bích, chia 2/3/4 mảnh, mí ghép & LSX
│       ├── faceGeometry.ts                     # Hệ trục từng vách côn/phẳng, WallProfileBreakdown (thân vát + cổ chuyển vuông C1/C2), biến đổi hình thang 3D↔2D
│       ├── reducerFeatureHost.ts               # FaceHostAdapter cho Côn thu: biên hình thang từng mặt, evalSideEdgePerpAnglesRad, giải hình học Tyren đầu uốn 50–100 mm cả 2 trục Trên↔Dưới & Trái↔Phải
│       ├── geometry3D.ts                       # Hệ bản lề mở phôi 3D 60fps (bích tự bẻ bù góc liền thân, 2/3/4 mảnh, lỗ khoét 3D trên vách vát & cổ chuyển vuông, ngắt gân 3D, phụ kiện & Tyren)
│       ├── flatPattern2D.ts                    # Trải phẳng 2D hình thang + đoạn chuyển vuông + chiếu lỗ/dấu tham chiếu xoay góc + ngắt gân 2D + trừ S Phôi + xuất DXF
│       ├── ReducerAssembly.tsx                 # Render 3D 60fps + kéo thả mặt bích (tự loại trừ lẫn nhau với kéo lỗ) + kéo thả lỗ 3D + FeatureRotateGizmo3D
│       └── ui/                                 # ReducerParamsTab.tsx (có Về mặc định), ReducerLsxTab.tsx, ReducerBlankAnalysisTab.tsx, ReducerSelectionUI.tsx
└── addons/                                     # MÔ-ĐUN MỞ RỘNG TÁI SỬ DỤNG CHO NHIỀU SẢN PHẨM
    ├── face-features/                          # PHÂN HỆ 8 — ĐỢT 8A, 8B & 8C (dùng chung cho Ống vuông thẳng & Côn thu vuông - vuông)
    │   ├── index.ts                            # Barrel export của Phân hệ 8 (gồm FeatureRotateGizmo3D)
    │   ├── types.ts                            # FaceFeatureItem (hỗ trợ accessDoorFreeRotate/RotationDeg, lugFreeRotate/RotationDeg), FaceHostAdapter, FaceMetrics, CurvedTieRodSolution...
    │   ├── rules.ts                            # Hệ trục 6 mặt, clampToFaceBounds (hỗ trợ biên hình thang 4 góc xoay), snapFeatureRotationDeg hít 4 cạnh, autoSeamPerpRad cho Tai treo, TIE_ROD_LAYOUT_SPEC
    │   ├── contour2D.ts                        # Chiếu lỗ (gồm hình chữ nhật xoay 4 đỉnh & dấu Tai treo xoay) lên 2D, ngắt gân 2D theo OBB xoay
    │   ├── accessories3D.ts                    # Hình học 3D Đợt 8B: Nắp thăm, Cửa thăm Tôn/EI (hỗ trợ xoay tự do + baseRotationYRad mở cánh 90°), Ống ren chờ, Tai treo V & U (tự căn vuông góc cạnh mí)
    │   ├── reinforcements3D.ts                 # Hình học 3D Đợt 8C: Tyren tăng cứng thẳng & đầu uốn cong 50–100 mm (buildCurvedTieRod3D), Thanh V trong, Khung V ngoài
    │   ├── geometry3D.ts                       # Khoét lỗ thật triangulateShape (kể cả hình chữ nhật xoay trên vách hình thang), ngắt gân 3D theo OBB xoay, Cổ trích rời & hit/highlight rim 3D
    │   └── ui/
    │       ├── FaceFeatureInspector.tsx        # Thẻ chỉnh nhanh nổi: Tai treo (nút quay vòng Xoay 90° + Xoay tự do hít 4 cạnh, bỏ nút 180°/270°), Cửa thăm (Xoay tự do hít 4 cạnh) & đầy đủ 8 nhóm
    │       ├── FaceFeatureAccordion.tsx        # Accordion cột trái Lỗ & Phụ kiện mặt (N) tự lọc theo supportedFeatureKinds + nút Xóa hết
    │       └── FeatureRotateGizmo3D.tsx        # Vòng kéo xoay 3D trực tiếp trên mặt ống/côn kèm vạch hít từ tính 4 cạnh cho Cửa thăm & Tai treo
    └── insulation-ei/
        └── index.ts                            # Kiểu nền chờ cho tấm bọc chống cháy EI, xốp PE, bông thủy tinh, vỏ bọc tôn... (chặng sau)
```

### Cây Menu sản phẩm 7 nhóm (`src/products/registry.ts`, không hiển thị mã M1–M5)
1. **Ống thẳng:** `Ống vuông thẳng` *(Sẵn sàng — mặc định)*
2. **Côn thu:** `Côn thu vuông - vuông` *(Sẵn sàng)*, `Côn thu vuông - tròn`, `Côn thu vuông - tròn EI` *(Chặng sau)*
3. **Cút vuông:** `Cút vuông` *(gộp 90°, 45°, lẻ độ vào thông số góc)*, `Cút vuông EI` *(Chặng sau)*
4. **Z vuông:** `Z vuông`, `Z lượn tròn` *(Chặng sau)*
5. **Tê & Chạc:** `Tê vuông`, `Chạc 3`, `Chạc 4`, `Tê / Chạc EI` *(Chặng sau)*
6. **Hộp gió:** `Hộp gió / Máng`, `Hộp đầu máy` *(Chặng sau)*
7. **Ống & Phụ kiện tròn:** `Ống tròn trơn`, `Ống tròn xoắn`, `Cút tròn`, `Côn tròn`, `Z tròn`, `Tê / Chạc tròn` *(Chặng sau)*

### Thư viện & Công cụ cốt lõi (`package.json`)
- **UI & Build:** `react` `^19.3.1`, `react-dom` `^19.3.1`, `typescript` `~7.0.2`, `vite` `^8.3.6`, `tailwindcss` `^4.3.5` (`@tailwindcss/vite`), `lucide-react` `^1.79.0`, `oxlint` `^1.90.0`.
- **3D Engine:** `three` `^0.187.0`, `@react-three/fiber` `^9.8.2`, `@react-three/drei` `^10.7.9`.
- **CAD / DXF:** `@tarikjabiri/dxf` `^2.10.1`.

---

## 2. Thông số vật liệu, máy móc & kiểm tra khổ

### Vật liệu, khổ tấm chuẩn & độ dày (`src/core/types/duct.ts`, `src/core/rules/ductRules.ts`, `src/core/rules/workshopSettings.ts`)
| Vật liệu (`SheetMaterialType`) | Nhãn giao diện | Khổ tấm chuẩn mặc định | Các độ dày chuẩn (mm) | Mặc định |
| :--- | :--- | :---: | :--- | :---: |
| `galvanized` | `Tôn Mạ Kẽm` | **`1200 × 6000 mm`** | `0.58`, `0.75`, `0.95`, `1.15`, `1.2`, `1.5` | **`0.75 mm`** |
| `inox` | `Inox` | **`1250 × 6000 mm`** | `0.6`, `0.8`, `1.0` | **`0.8 mm`** |

- **Kích thước ống mặc định (`DEFAULT_DUCT_CONFIG`):** `W = 500 mm`, `H = 320 mm`, `L = 1100 mm`, `Tôn Mạ Kẽm 0.75 mm`, 2 đầu `TDC/TDF`, `1 mảnh (O)`, `Mí gò Pittsburgh`, `Đã gò mí`, `Gân tăng cứng BẬT`, `Nhãn mặt BẬT`, `faceFeatures = []`.

### Quy tắc tính `S Phôi` (`src/core/rules/ductRules.ts`, `flatPattern2D.ts` & `BlankAnalysisTab.tsx`)
- **Chỉ tính diện tích (`m²`), TUYỆT ĐỐI không tính hoặc hiển thị khối lượng.**
- Công thức cho từng mảnh:
  - `L_phôi` (thân ống) = `L + bù Kết nối 1 + bù Kết nối 2` (lấy `max` bù phôi theo các mặt thuộc mảnh).
  - `B_phôi` (chiều rộng triển khai) = tổng bề rộng các mặt thuộc mảnh + phụ cấp mí 2 đầu biên (đồng bộ theo khung bao `widthMm × heightMm` từ `FlatPatternDocument`).
  - **Trừ diện tích lỗ khoét (Đợt 8A):** với mọi lỗ trên các mặt thuộc mảnh, trừ chính xác diện tích khoét (`W_lỗ × L_lỗ`, `π·(D_lỗ/2)²`, hoặc `π·(B_lỗ/2)² + B_lỗ·S`) → `areaM2 = max(0, grossAreaM2 - cutoutAreaM2)` và hiển thị tổng `Đã trừ lỗ` (`totalCutoutAreaM2`) trên bảng `S Phôi` & thanh tiêu đề 2D.

### Logic kiểm tra lọt khổ tấm (xoay `0° / 90°`) (`evaluateSheetLimit` & `evaluateCutOrientation`)
Với mỗi mảnh có kích thước bao `(B_phôi, L_phôi)` và khổ tấm `(W_tấm, L_tấm)`:
1. **Cắt ngang khổ (`ngang_chuan`, `0°` — `ĐẠT` xanh):** `L_phôi ≤ W_tấm` **VÀ** `B_phôi ≤ L_tấm`.
2. **Xoay dọc tấm (`doc_6000`, `90°` — `ĐẠT` xanh):** `B_phôi ≤ W_tấm` **VÀ** `L_phôi ≤ L_tấm`.
3. **Vượt khổ (`vuot_kho` / `can_noi_c` — `ĐỎ`):** không thỏa cả hai hướng trên (tức `min(B_phôi, L_phôi) > W_tấm` hoặc `max(B_phôi, L_phôi) > L_tấm`) → yêu cầu chia mảnh hoặc **Nối C (`17 + 17 mm`)**.

- **Đề xuất chia mảnh tự động (`evaluateSplitRecommendation`):**
  - Nếu `L_phôi ≤ W_tấm`: chu vi `2*(W+H) ≤ 2400 mm` → `1 mảnh (O)`; `> 2400 mm` & `(W+H) ≤ 3000 mm` → `2 mảnh L`; `(W+H) > 3000 mm` → `4 mảnh rời`.
  - Nếu `L_phôi > W_tấm` nhưng `≤ L_tấm`: lần lượt kiểm tra xoay dọc `90°` cho `1 mảnh` (`2*(W+H)+38 ≤ W_tấm`) → `2 mảnh L` (`W+H+38 ≤ W_tấm`) → `4 mảnh` (`max(W,H)+62 ≤ W_tấm`); nếu vẫn vượt thì đề xuất `4 mảnh` kèm Nối C.

### Gân tăng cứng & Máy lăn gân (`computeRibLayout`, `flatPattern2D.ts`, `workshopSettings.ts`)
- **Chỉ 1 dạng gân thẳng** (dập lồi ra mặt ngoài 3D), **LUÔN chạy song song 2 đầu bích `Kết nối 1` & `Kết nối 2`** (chạy ngang theo trục triển khai trên bản 2D, vuông góc trục dài `L`). Với mảnh bịt rời, gân chạy song song cạnh dài (`W ≥ H` thì song song trục `W`).
- **Tự động ngắt gân tại lỗ khoét (Đợt 8A):** các đoạn gân cắt qua biên lỗ khoét tự động ngắt sạch trên cả 3D và 2D.
- **Hằng số bố trí gân:** bước mặc định `STIFFENER_RIB_PITCH_MM = 210 mm`, khoảng hở 2 đầu tối thiểu `STIFFENER_RIB_MIN_END_CLEARANCE_MM = 90 mm`, chỉ sinh gân khi `enabled && L ≥ 220 mm`; phân bố đối xứng qua tâm với số gân `count = max(1, floor((L - 180) / pitchMm) + 1)`.
- **Kiểm tra khổ máy lăn gân:** kiểm tra theo **chiều vuông góc với đường gân** (`rollCheckSpanMm` = `L_phôi` với mảnh thân ống; chiều vuông góc gân của mảnh bịt). Nếu `hasRibs && rollCheckSpanMm > rollFormerLimitMm` → cảnh báo vàng (`warn`) kể cả khi lọt khổ tấm.

### Các thông số trong popup `Cài đặt xưởng` (`WorkshopSettingsModal.tsx`, lưu `localStorage` key `eusteel_duct3d_workshop_settings_v1`)
| Thông số (`WorkshopSettings`) | Mặc định | Giới hạn (min – max) |
| :--- | :---: | :---: |
| `rollFormerLimitMm` — Khổ máy lăn gân tối đa | **`1900 mm`** | `600 – 4000 mm` |
| `ribPitchMm` — Khoảng cách bước gân tăng cứng | **`210 mm`** | `80 – 600 mm` |
| `galvanizedSheetW × galvanizedSheetL` — Khổ Tôn Mạ Kẽm | **`1200 × 6000 mm`** | `500–3000 × 1000–12000 mm` |
| `inoxSheetW × inoxSheetL` — Khổ Inox | **`1250 × 6000 mm`** | `500–3000 × 1000–12000 mm` |

---

## 3. Thư viện Đầu kết nối (`Kết nối 1` / `Kết nối 2`) & Mí ghép

### A. 9 loại Đầu kết nối (`EndConnectionType` — ID nội bộ `c1`/`c2`, hiển thị UI là `Kết nối 1 (Trước)` và `Kết nối 2 (Sau)`)
| Loại (`type`) | Phân loại | Bù phôi thân (+mm) | Khấu mí vào thân (`getSeamNotchDepthIntoBody`) | Quy cách 3D / 2D thực tế trong code |
| :--- | :---: | :---: | :---: | :--- |
| **`tdc_tdf`** (`TDC/TDF`) | Liền thân | **`+48`** | **`12 mm`** (khấu tổng `60 mm`) | Cao bích 3D `32 mm` (`l1=31.5`, `l2=9.4`, `l3=7.8`, `l4=3.0` cuốn J-hook), **rãnh giật bậc giữa mặt bích lõm từ ngoài vào trong `2.4 mm`** (tạo gờ nổi nhẹ mặt sau), tắt đường kẻ sọc đốt con bích, 4 ke góc rời mạ kẽm đồng mặt phẳng lỗ giọt nước. 2D: bậc khấu 90° sắc nét + bậc chuyển `~1.5 mm`, khe bẻ giữa các mặt song song rộng **`2 mm`** (`slotHalf = 1 mm`) kết mũi V nhỏ. Tùy chọn `showEndIndent` (mặc định TẮT): vết V lõm cạnh bên tai `+48` (sâu `3.5 mm`, miệng `7 mm`, cách mép ngoài `~18 mm`). |
| **`nep_c`** (`Nẹp C`) | Liền thân | **`+12.5`** | **`12.5 mm`** (khấu tổng `25 mm`) | **Không** vẽ thanh cài rời màu vàng. 3D: uốn cong **180°** mượt 6 đoạn (5 cung `1.1 mm × 36°` + đoạn gập `7.0 mm` = `12.5 mm`) ôm sát mặt ngoài, chạy sát 4 góc (hở kỹ thuật `1.2–1.8 mm`), không kẻ sọc đốt con. 2D/DXF/3D: vát chéo 2 góc ngoài đầu mép **`3.5 mm`** (`NEP_C_CORNER_CHAMFER_MM = 3.5`). |
| **`be_chan`** (`Bẻ chân`) | Liền thân | **`+F`** (`5–100`, mặc định `20`) hoặc `0` nếu `straight` | `0` | Chọn độc lập từng cạnh `Trên/Dưới/Trái/Phải`: `Bẻ vào` (`in`), `Bẻ ra` (`out`), `Để thẳng` (`straight`) + 5 preset nhanh (`4 vào`, `4 ra`, `2 vào–2 ra`, `2 vào–2 thẳng`, `2 ra–2 thẳng`). Góc bẻ vào ghép **vuông đối đầu** (`sqTrim = F + 1.5 mm` ở vách đứng hông), không vát 45° hở lớn. |
| **`lcct`** (`Lưới LCCT`) | Liền thân + khung rời | **`+20`** | `0` | Chấn 90° quay vào lòng trong `+20 mm` (2D vát 45° sâu `≤ 18 mm`). Tùy chọn `showLcctMesh` (mặc định BẬT): khung viền rời + nẹp chia ô + lưới thép mắt vuông. |
| **`end_cap`** (`Đầu bịt kín`) | Liền thân / tự do + tấm rời | **`+31`** (cạnh Mí gò) / **`+0`** (cạnh Mí hàn) | `0` | 4 cạnh độc lập chọn `Mí gò` / `Hàn chập` (`7–25 mm`, mặc định `10`) / `Hàn đấu đầu` (`0`). Nếu không gộp bằng `Ghép tự do`, tự sinh mảnh bịt rời (`1-B/1-E/1-F...`) kích thước `(W + trái + phải) × (H + trên + dưới)`: cạnh Mí gò bù **`+7 mm` vát `8°`** (`~0.984 mm`), cạnh Hàn chập bù `7–25 mm` vát `1 mm`, cạnh Đấu đầu `+0`, có dập gân thẳng. |
| **`plain`** (`Để thẳng`) | Liền thân | **`+L_thẳng`** (`0–300`, mặc định `0`) | `0` | Nếu `plainExtensionMm > 0`: đoạn kéo dài trơn hoàn toàn, **KHÔNG chạy mí dọc thân** trên đoạn kéo dài; `0` là cắt phẳng không bích. |
| **`bich_v_out`** (`Bích V ngoài`) | **Bích rời** (không lỗ) | **`+8`** (`V30/40/50` thường) / **`+0`** (`EI` & `V80×30`) | **`vSize + 5`** (`35/45/55 mm`) với V30/40/50; **`0`** với `V80×30` | Quy cách `V30×30`, `V40×40` (mặc định), `V50×50`, `V80×30`, dày `2/3/4 mm` (mặc định `3`). Kiểu `standard`: lòng trong `W+5 × H+5`, mép tôn lật `+8 mm` (2D có bậc lõm nhỏ `1.5 mm` sát góc). Kiểu `ei` & `V80×30` (cánh 30 lọt lòng): cánh ôm lọt lòng `W−3 × H−3`, cắt thẳng `+0 mm`. |
| **`bich_v_in`** (`Bích V trong`) | **Bích rời** (không lỗ) | **`+0`** | **`vSize + 5`** (`35/45/55 mm`) | Quy cách `V30×30`, `V40×40`, `V50×50`, dày `2/3/4 mm`. Phủ bì nằm gọn lòng trong `W−3 × H−3`, mặt bích phẳng đồng mặt miệng ống, cắt thẳng `+0 mm`. |
| **`bich_u`** (`Bích U`) | **Bích rời** (không lỗ) | **`+0`** | `0` | Bích chấn chữ U không cân: dày `1.5/2/3 mm` (mặc định `2`), cánh ôm thân `15–120 mm` (mặc định `30`), mặt bích `15–120 mm` (mặc định `40`), **gờ bẻ ngoài cố định `BICH_U_OUTER_LIP_MM = 10 mm`** quay ngược về phía thân, nối kín vuông góc tại cả 4 góc ngoài. |

- **Quy tắc chung cho Bích V & Bích U rời:** Ghép 2 thanh ngang phủ bì + 2 thanh đứng lọt lòng (KHÔNG cắt vát 45° mặt trước), KHÔNG vẽ lỗ bulong; phía sau cánh ôm có vát góc 45° tránh cấn mí ống.

### B. Mí ghép dọc & Mí hàn (`SeamType`, `src/core/rules/ductRules.ts`, `flatPattern2D.ts`, `geometry3D.ts`)
- **`pittsburgh` — Mí gò Pittsburgh:**
  - **Mí kép (Female):** bù **`+31 mm`** (`PITTSBURGH_FEMALE_ALLOWANCE = 31`), tắt đường kẻ sọc đốt con trên 3D. Mặc định đặt trên cạnh lớn hơn (`W ≥ H` → `Trên/Dưới`; riêng `2 mảnh U+I` đặt mí kép trên 2 hông `Trái/Phải` của mảnh U). Hỗ trợ nút `Đảo mí` toàn cục hoặc đảo riêng từng góc (`seamOverrides`).
  - **Mí đơn (Male):** bù **`+7 mm`** (`PITTSBURGH_MALE_ALLOWANCE = 7`). Hai đầu dải mí đơn trên **cả 3D, 2D và DXF** vát nhẹ góc **`8°`** (`DEFAULT_MALE_SEAM_BEVEL_DEG = 8`, kẹp trong `5°–10°`, độ vát vào `7 × tan(8°) ≈ 0.984 mm`).
- **`weld_overlap` — Hàn chập:** cánh cái (Female) bù **`7–25 mm`** (mặc định **`10 mm`**), cánh đối diện `+0 mm`. Có dựng mối hàn 3D dọc góc khi `Đã gò mí` & `explode/unfold < 2%`.
- **`weld_butt` — Hàn đấu đầu:** **`0 – 0 mm`**, dựng mối hàn góc 3D.
- **Cảnh báo ống ngắn:** Khi `L < 140 mm` hiện gợi ý nhẹ nên cân nhắc Mí hàn (vẫn cho chọn tự do).
- **Nối C (`17 + 17 mm`):** Đã ghi nhận trong thông báo vượt khổ & `REF_NOTES.md`.

---

## 4. Tính năng 3D, Mở phôi 3D, Ghép mảnh tự do, Phân hệ 8 (Đợt 8A & 8B) & Trải phẳng 2D / DXF

### A. Đồ thị Mặt–Cạnh `FoldGraph` & Chế độ `Ghép tự do` (`src/core/foldGraph/foldGraph.ts`)
- Quản lý tối đa **6 mặt** (ID nội bộ: `top`, `bottom`, `left`, `right`, `cap_c1`, `cap_c2`) và **12 cạnh tiếp giáp** (ID nội bộ: `TL`, `TR`, `BR`, `BL`, `C1_top..right`, `C2_top..right`), mỗi cạnh có trạng thái độc lập: `'bend'` (**Chấn 90° liền mảnh**, xanh lá) hoặc `'seam'` (**Mí ghép rời**, vàng cam).
- **Nhãn hiển thị tiếng Việt chuẩn (đồng bộ 100% ở mọi nơi trên UI):**
  - 4 cạnh dọc thân ống (lưới **2 cột × 2 hàng** trong `ParamsTab.tsx`): `Trên – Trái` (`TL`), `Trên – Phải` (`TR`) ở hàng trên; `Dưới – Trái` (`BL`), `Dưới – Phải` (`BR`) ở hàng dưới.
  - Cạnh tiếp giáp bịt Kết nối 1 / Kết nối 2: `Kết nối 1 – Trên`, `Kết nối 1 – Dưới`, `Kết nối 1 – Trái`, `Kết nối 1 – Phải` (tương tự cho `Kết nối 2`).
- **Quy tắc trải phẳng thực tế & Tự động mở mí thông minh (`validateSetEdgeToBend`, `App.tsx`):**
  - Toàn bộ **45** cây khung 5 mặt và **384** cây khung 6 mặt của hộp chữ nhật đều trải phẳng 2D với **0 chồng đè**.
  - **Không chặn cứng khi bấm ghép cạnh:** Nếu bấm gộp cạnh mới làm khép kín một vòng mặt qua các nếp chấn sẵn có, hệ thống **gộp ngay lập tức** và **tự động mở 1 cạnh xung đột thông minh nhất**, kèm thanh thông báo xanh ngọc có nút **`Đổi mở <tên cạnh>`** và **`Hoàn tác`**.
- **6 preset trong bảng `Ghép tự do` (`FreeMergePresetId`):** `Gộp Bịt Kết nối 1 + Trên`, `Bịt Kết nối 1 nối Trên+Dưới`, `Chữ thập 5 mặt`, `Hộp kín 6 mặt`, `Tách hết`, `Đặt lại`.

### B. Phân hệ 8 — Đợt 8A & Đợt 8B (`src/addons/face-features/`)
- **Điểm đấu nối cắm–rút vào `src/products/ong-vuong-thang/`:**
  - `geometry3D.ts`: khoét lỗ thủng thật xuyên vách tôn trên cả 6 mặt (`buildPunchedWallGeometry`, bỏ qua `Tai treo`), ngắt gân tăng cứng 3D (`clipRibSegmentsAroundHoles`), dựng Cổ trích rời & 4 phụ kiện Đợt 8B (`buildCollarAttachment3D` → `accessories3D.ts`, xuất `subAccessories` + `animatedParts`) và xuất `faceWorldAxes` cho kéo thả 3D.
  - `flatPattern2D.ts`: chiếu lỗ khoét & dấu định vị tham chiếu `Tai treo` (`isReferenceOnly: true`) lên 2D (`projectFaceHolesToPiece2D`, kèm `faceUnitX/faceUnitZ` hoạt động đúng trên mọi cây ghép 5–6 mặt xoay bất kỳ), ngắt gân 2D, thêm kích thước định vị lỗ vào `DIM` và trừ diện tích lỗ khoét vào `S Phôi` (bỏ qua `Tai treo`).
  - `DuctAssembly.tsx`: render toàn bộ phụ kiện mặt 60fps — ẩn hẳn khi `Mở phôi 3D` (`0% → 8%` rồi `visible = false`), bám chính xác góc nghiêng & pháp tuyến thực của vách chủ khi `Tách mảnh` (trình diễn mở cánh Cửa thăm `90°`, tách Nắp thăm `+115 mm`, tách thẳng Cổ trích / Ống ren chờ / Tai treo) và xử lý kéo thả trực tiếp 3D.
  - `ParamsTab.tsx`, `BlankAnalysisTab.tsx`, `LsxTab.tsx`: tích hợp accordion **`Lỗ & Phụ kiện mặt (N)`** kèm nút **`Xóa hết`**, hiển thị `Đã trừ lỗ` trên `S Phôi`, bảo toàn mảng `faceFeatures` khi sao chép/nhập JSON cấu hình.
- **Đợt 8A — Lỗ trổ & Cổ trích thẳng rời:**
  - Gắn nhiều lỗ/cổ lên 6 mặt, nút chọn mặt 2 dòng kèm kích thước thực tế, tự xếp chỗ cách `≥ 30 mm` tránh đè nhau, kéo thả 3D/2D bước `10 / 20 / 50 mm | Tự do`.
  - **Cách A gộp `Bóp Elip` vào `Tròn`:** nút gợi ý vàng 1 chạm khi `D_lỗ > Bề_rộng_mặt − 20 mm`, 1 hàng 2 mép ngang + khóa đối xứng **`🔗`**, bảo toàn chu vi Oval dẹt Dạng 1 ($S = \pi(D - B)/2$, $A = B + S$), dung sai `±3 mm` (`hole_exact` mặc định / `collar_exact` tùy chọn).
  - **Cổ vuông thẳng (`L70`):** chân bẻ ra `20 mm` áp mặt ngoài (tự chuyển `Để thẳng` khi chạm biên), đầu tự do đủ 8 loại đầu kết nối; **Cổ tròn / Oval (`L70`):** đút từ trong ra với chân bẻ `10 mm` áp mặt trong + 2 gân lăn bật/tắt.
- **Đợt 8B — 4 Phụ kiện gắn mặt (`accessories3D.ts`, `rules.ts`, `FaceFeatureInspector.tsx`):**
  1. **Nắp thăm (`inspection_hatch`):** mặc định **`200 × 200 mm`** (nhập tay tự do, không hàng nút mẫu sẵn); khung hộp nhô `30 mm` + viền chân `15 mm` bấm hàn + vành đỡ bẻ vào `20 mm` + 4 bulong lục giác chờ + nắp phẳng bẻ xuống `10 mm` + tay nắm U + 4 tai chuồn. `Tách mảnh` tách khung `75 mm` + nắp & 4 tai chuồn bung xa thêm **`115 mm`**. Khoét lỗ, ngắt gân, trừ `S Phôi`, xuất `CUT` + `DIM`.
  2. **Cửa thăm lắp chìm (`access_door`):** mặc định **`200 × 200 mm`** (nhập tay tự do), 2 biến thể **`Cửa thăm tôn`** (cánh bẻ `10 mm` + gập C tăng cứng `15 mm`) & **`Cửa thăm EI`** (lõi tấm chống cháy trắng mờ `#eeebe2`); chọn cạnh bản lề `Trái/Phải/Trên/Dưới`, **`Số bản lề` (`1 | 2 | 3`)** & **`Số chốt cài` (`1 | 2 | 3`)** chia đều tự động + tay nắm U tránh chốt giữa. **Khung cửa gọn hết tôn thừa:** vách thụt vào trong sâu đúng khít chiều dày cánh (`9.45 mm` tôn / `13.25 mm` EI) rồi bẻ 90° vào trong tạo gờ tựa `15–18 mm` và kết thúc hẳn. `Tách mảnh` tách khung `105 mm` + **cánh xoay mở `0° → 90°`** (+ nhích `14 mm`). Khoét lỗ, ngắt gân, trừ `S Phôi`, xuất `CUT` + `DIM`.
  3. **Ống ren chờ (`threaded_nipple`):** mặc định `D25`, `L_ren = 50 mm` (`D15 / D20 / D25 / D32 / D40`); ống thép thành dày, nửa chân trơn + mối hàn vòng gắn thành ống, nửa ngoài tiện rãnh ren nổi + vát 45°. Khoét lỗ tròn `ØD`, ngắt gân, trừ `π(D/2)²`, xuất `LWPOLYLINE` cung `bulge = 1` (`CUT` + `DIM`).
  4. **Tai treo (`hanging_lug`):** `50×50×50 mm`, `t = 2 mm`, lỗ `D8/D10/D12` (`Oval | Tròn`), **`Hướng treo`** `0°/90°/180°/270°`. **KHÔNG khoét lỗ, KHÔNG ngắt gân, KHÔNG trừ `S Phôi`, TUYỆT ĐỐI KHÔNG xuất vào DXF** (chỉ hiện dấu nét đứt tham chiếu trên 2D Viewer):
     - **`Tai treo V`** (chữ L 90°, mặc định sát mép trên `2 mm`, cách `Kết nối 1` `80 mm` trên mặt hông): nhân 4 góc trong 2 chạm bằng **`Đối xứng dọc`** + **`Sang mặt đối diện`**.
     - **`Tai treo U`** (dáng chữ **`⊂`** nằm ngang, mặc định trên mặt **`Trên`**: cánh dưới trơn không lỗ + **thân đứng giữa phẳng liền khối không lỗ** + **cánh trên gập 90° đột duy nhất 1 lỗ hướng thẳng lên trên**): nhân 4 góc ngay trên **cùng 1 mặt** bằng **`Đối xứng dọc`** + **`Đối xứng ngang`** (bấm thứ tự nào cũng ra đủ 4 góc, không bao giờ đẩy xuống mặt `Dưới`, tự phản xạ đảo `180°` lưng chữ `⊂` theo trục đối xứng, chống trùng `< 18 mm`).
- **Đợt 8C — 3 Chi tiết gia cường (`reinforcements3D.ts`, `rules.ts`, `FaceFeatureInspector.tsx` — không bao gồm Vách ngăn):**
  1. **Tyren tăng cứng (`tie_rod`):** cỡ **`M10`** (mặc định, thân `Ø10`, lỗ DXF **`Ø12`**) & **`M12`** (thân `Ø12`, lỗ DXF **`Ø14`**); trục mặc định song song **chiều ngắn hơn** (`W ≥ H` → `Trên ↔ Dưới`, `H > W` → `Trái ↔ Phải`, đổi trục tự do); **7 mẫu bố trí tỷ lệ chuẩn xưởng** tách riêng tại `TIE_ROD_LAYOUT_SPEC` (`1 | 2 | 4 | 5 | 6 | 7 | 9 thanh`, tham chiếu `L = 1110 mm → d = 280 mm`, tổng quát `d = round(L × 280 / 1110)`) + thêm lẻ, sửa tự do & kéo thả 3D/2D đồng bộ **cả 2 mặt đối diện**. 3D theo 4 ảnh xưởng: thân ren suốt + **mặt trong** (vòng keo silicon + long đen bản rộng + ê-cu lục giác) + **mặt ngoài** (long đen bản rộng + ê-cu lục giác + **đầu ren nhô đúng `5.0 mm`**). Khoét lỗ cả 2 mặt, ngắt gân, trừ diện tích **2 lỗ/thanh** vào `S Phôi`, xuất `LWPOLYLINE` (`bulge = 1`) vào `CUT` + `DIM`.
  2. **Thanh V lòng trong (`inner_v_stiffener`):** quy cách **`V30×30`** (mặc định) | `V40×40` | `V50×50`, dày **`2`** | `3` | `4 mm`; hàn áp sát mặt trong 1 trong 4 vách thân (`Trên / Dưới / Trái / Phải`), mặc định căn giữa `L`, chỉ trượt dọc `L` tránh bích 2 đầu. **KHÔNG khoét lỗ, KHÔNG ngắt gân, KHÔNG trừ `S Phôi`, KHÔNG xuất DXF** (chỉ hiện vạch nét đứt tham chiếu trên 2D Viewer).
  3. **Khung V ngoài (`outer_v_frame`) + Công tắc `Xỏ tyren qua khung V ngoài` (mặc định TẮT):** khung thép V khép kín 4 mặt đồng bộ chuẩn `Bích V ngoài` (`V30×30` mặc định | `V40×40` | `V50×50`, dày `2 | 3 | 4 mm`), mặc định căn giữa `L`, trượt dọc `L` tránh bích 2 đầu. Khi **TẮT**: KHÔNG khoét lỗ, KHÔNG trừ `S Phôi`, KHÔNG xuất DXF. Khi **BẬT**: chọn `M10`/`M12`, trục xỏ, `1..4` thanh & tọa độ ngang từng thanh; khoan xuyên **cả vách tôn lẫn cánh ôm thép V**, **long đen + ê-cu ngoài tựa trực tiếp mặt ngoài cánh V + nhô đúng `5.0 mm`**; kéo trượt khung đồng bộ khung + tyren + lỗ DXF (chỉ xuất `2 × N` lỗ tyren vào `CUT` + `DIM` và trừ vào `S Phôi`).
- **Lớp kiến trúc mở rộng cho Nhịp 2–3 (`Côn thu`, `Cút`, `Z`, `Tê`):**
  - **`FaceMirrorCapability`** gắn vào **`FaceMetrics`** (`canMirrorAlongLength`, `canMirrorAcrossWidth`, `oppositeFaceId: DuctFaceId | null`) — UI đọc trực tiếp 3 cờ này để bật/khóa mờ nút nhân mà không hardcode tên mặt.
  - **Neo mép gần nhất (`Edge-Anchored`)** khi nhân đối xứng: bản sao tự chuyển mốc tham chiếu sang đầu/mép gần nhất nên đổi `W / H / L` cả 4 tai treo ở 4 góc vẫn bám khít mép ống.
  - **Kẹp biên tập trung (`clampToFaceBounds`)** trong `src/addons/face-features/rules.ts`: gom toàn bộ kẹp biên của nhân bản, sao chép và kéo thả 3D/2D về 1 hàm thuần duy nhất (trả về khoảng cách mép hợp lệ, tâm mặt và cờ `wasClamped`).

### C. Kiến trúc Bản lề 3D 60fps, `Mở phôi 3D`, `Tách mảnh` & Nhãn mặt (`geometry3D.ts`, `DuctAssembly.tsx`)
- **Zero-rebuild 60fps:** `buildUnfoldableDuctRig` chỉ chạy khi đổi kích thước/kết cấu. Kéo `Mở phôi 3D`, `Tách mảnh` hay chuyển `Chưa gò mí ↔ Đã gò mí` chỉ cập nhật `position`, `quaternion`, `rotation`, `visible` và độ mờ vật liệu của các `THREE.Group` pivot.
- **`Mở phôi 3D (0% → 100%)`:**
  - Chi tiết đầu ống rời (ke góc TDC, Bích V/U, khung lưới LCCT, mảnh bịt rời) trượt lùi & mờ dần (`1 → 0.28`) trong `0% → 30%`.
  - **Toàn bộ phụ kiện gắn mặt & gia cường rời** (`Cổ trích thẳng`, `Nắp thăm`, `Cửa thăm`, `Ống ren chờ`, `Tai treo`, `Tyren`, `Thanh V trong`, `Khung V ngoài`) mờ nhanh về `0` trong **`0% → 8%`** và **ẩn hẳn (`visible = false`)** ngay sau đó (không xoay cánh cửa thăm), giữ phôi trải `1-A / 1-B` sạch thoáng hoàn toàn.
  - `6% → 100%`: xoay mở phẳng toàn bộ mặt thân + bịt đã gộp + lỗ khoét về mặt phẳng `y = 0`, lòng trong `MẶT ĐÁNH DẤU` ngửa lên trên.
- **`Tách mảnh (0% → 100%)` & `Chưa gò mí`:**
  - Đa mảnh trượt tách không va chạm; khối liền 1 mảnh bung mở góc chấn tới `24°` (`16°` nếu gốc là mặt bịt); khi `Chưa gò mí` trên `1 mảnh (O)`, vách mí đơn hé nhẹ (`~13.5 mm` mí gò / `8.5 mm` mí hàn).
  - **Phụ kiện gắn mặt bám theo ma trận thế giới thực của vách chủ (`faceGroupRefs`)** và trượt thẳng ra ngoài theo pháp tuyến sống của vách (kể cả khi vách nghiêng ở chế độ 1 mảnh chữ `O`), đồng thời chạy hoạt ảnh mở cánh `Cửa thăm 0° → 90°`, tách lớp `Nắp thăm +115 mm`, tách `Thanh V trong` vào trong `38 mm`; riêng **`Tyren`** và **`Khung V ngoài`** đứng cố định trong khung ống (`stayFixedInDuctFrame = true`) để lộ rõ toàn bộ cấu tạo bên trong khi vách mở ra.
- **Nhãn mặt trong lòng ống (`1-A, 1-B...`):** tự dịch vị trí tránh rơi vào lòng lỗ khoét, đồng bộ 3D, 2D và bảng `S Phôi`.

### D. Trải phẳng 2D (`flatPattern2D.ts`, `FlatPattern2DViewer.tsx`) & Xuất DXF (`src/core/export/dxfExporter.ts`)
- **Kiến trúc 2D mở:** Đường bao cắt lưu thành `EditableContour2D` (`vertices` gắn tag + `segments` + `innerContours` chứa biên lỗ khoét kèm `cutoutPrimitive`, cờ `isReferenceOnly` cho Tai treo / Thanh V trong / Khung V ngoài và `faceUnitX/Z`). Với mảnh gộp 5–6 mặt, tự đi chu trình Euler-Tour tạo 1 đường bao khép kín duy nhất và phát hiện chồng lấn 2D.
- **Quy chuẩn file `.dxf` thực tế (`src/core/export/dxfExporter.ts`):**
  - **Thư viện:** `@tarikjabiri/dxf` (`DxfWriter`), ASCII DXF chuẩn **AutoCAD 2021 (`AC1021`) & Bodor Thinker 3.0**.
  - **Đơn vị & Hệ tọa độ:** tỷ lệ **`1:1` (mm)** (`$INSUNITS = 4`, `$MEASUREMENT = 1`), trục Y hướng lên trên (chuẩn CAD), tự điền `$LIMMIN/$LIMMAX/$EXTMIN/$EXTMAX` và `activeVPort`, xếp mảnh cách đều `DXF_PIECE_GAP_MM = 20 mm`.
  - **Định dạng tên file:** **`YYYYMMDD_HHmmss.dxf`** (`formatDxfTimestampFileName`).
  - **Đúng 2 Layer đối tượng (Layer `0` để trống):**
    1. **`CUT`** (màu ACI `7`): duy nhất biên cắt ngoài và biên cắt lỗ khoét thực (`!isReferenceOnly`) dạng **`LWPOLYLINE` khép kín** (lỗ vuông/Nắp thăm/Cửa thăm 4 đỉnh; lỗ tròn/Ống ren chờ/Tyren `Ø12`/`Ø14` 2 đỉnh `bulge = 1`; lỗ Oval dẹt 4 đỉnh `bulge = 1 / 0 / 1 / 0`).
    2. **`DIM`** (màu ACI `3`): duy nhất đối tượng **`DIMENSION` gốc DXF** (`addLinearDim`, style `Standard`) cho kích thước `total` (offset `92 mm`), `segment` (offset `44 mm`) và kích thước lỗ khoét thực (gồm lỗ tyren `Ø12`/`Ø14` có khử trùng theo hàng/cột).
  - **Loại bỏ 100% khỏi DXF:** mọi biên tham chiếu **`Tai treo`, `Thanh V trong`, `Khung V ngoài` (`isReferenceOnly: true`)**, đường chấn nét đứt, đường gân tăng cứng, đường giới hạn khổ tôn/lăn gân, mọi ghi chú callout và chữ `1-A, 1-B...`.

---

## 5. Giao diện, Tương tác UI & Quy trình Preview / Phát hành

- **Bố cục tổng thể (CAD Workstation 3 vùng — Phương án B, `WorkbenchShell.tsx`):**
  - **Command Bar trên cùng (`52 px`, 1 hàng gọn trên laptop `1366 px`, `TopToolbar.tsx`):**
    - Trái: Logo gọn `EU DUCT3D` • nút ẩn/hiện Cột trái (`#btn-collapse-sidebar` / `#btn-expand-sidebar`) • **`ProductSelector`** (cây **7 nhóm sản phẩm** kèm ô tìm nhanh 20 sản phẩm theo tên/nhóm).
    - Giữa: `Xem 3D` | `2D` | `3D + 2D` • `Tôn Mạ Kẽm / Inox` | `Tô màu` • `Chưa gò mí` | `Đã gò mí` *(tự ẩn ở 2D thuần)* • menu **`Hiển thị ▾`** (`Nhãn mặt`, `Gân tăng cứng`, `Đảo mí`).
    - Phải: **`Về mặc định`** • **`Cài đặt xưởng`** • nút bật/tắt **`Phụ kiện (N)`** (`#btn-toggle-right-dock`).
  - **Cột trái (`288 px`, `LeftSidebar.tsx`):** 3 tab **`Thông số`** | **`Nhập LSX`** | **`S Phôi`**. Tab `Thông số` của cả `Ống vuông thẳng` & `Côn thu vuông - vuông` chuẩn hóa thành 2 phân tầng **`Cơ bản | Kết cấu`** dùng bộ 5 shared sections (`src/core/ui/sections/`): tầng `Cơ bản` (Mẫu nhanh đóng mặc định, Kích thước gọn 1 dòng `CompactDimField`, Vật liệu & Độ dày, thẻ `Kết nối 1` / `Kết nối 2`, cảnh báo TDC `α > 18.8°` + nút 1-click bật `Mặt chuyển vuông` trên Côn thu, nút nhảy nhanh `Phụ kiện mặt`); tầng `Kết cấu` (Chia mảnh, `Ghép tự do` lưới 2×2 / `Mặt chuyển vuông`, Mí ghép dọc, bỏ trùng lặp `Gân`/`Đảo mí`).
  - **Dock phải Flex (`320 px`, `RightInspectorDock.tsx`):** Nằm trong luồng Flex (không dùng `fixed`, không bao giờ đè `TopToolbar`, nút `DXF/PDF`, `Camera` hay bản vẽ 2D ở `Song song 3D + 2D`). Gồm 2 tab **`Thuộc tính`** (hợp nhất thân inspector của `SelectionContextUI` & `ReducerSelectionUI`) và **`Phụ kiện (N)`** (chứa `FaceFeatureAccordion` chế độ `embedded`). Tự động thu gọn Cột trái khi mở đồng thời `Song song 3D + 2D` + Dock phải trên màn `< 1440 px`. Đóng/mở Cột trái & Dock phải chỉ co giãn Flex, **không remount Canvas 3D/2D**.
  - **Lớp phủ Viewport 3D (`ViewportOverlays.tsx`) & 2D thuần:** Cụm thanh nổi **`Tách mảnh` & `Mở phôi 3D`** (kéo trượt trực tiếp kèm `%` và nút đặt lại `0%`, tự thu gọn slider khi khung 3D hẹp) đặt tại **chính giữa mép trên khung 3D** (`top-3 left-1/2 -translate-x-1/2`); cụm góc trên-trái (`Kéo thả mặt bích`, thẻ đang chọn, `Bước kéo: 10 | 20 | 50 | Tự do`) tự tránh va chạm (tự hạ xuống hàng `top-14` khi Split hoặc mở đồng thời cả 2 cột); 2 Toast thông báo đẩy xuống `top-16` ngay dưới thanh trượt 3D; đáy trái là chú giải màu & thanh tóm tắt; đáy phải là 5 nút camera preset.
  - **Thanh công cụ 2D (`FlatPattern2DViewer.tsx`):** Zoom `− / +`, `%`, `Vừa màn hình`, `Tải file DXF`, `In / Lưu PDF` (rút gọn nhãn thành icon / `DXF` / `PDF` khi `compact` ở chế độ Split để luôn giữ 1 hàng) và thanh trạng thái khổ tấm / lăn gân / Tổng S (`m²`, đã trừ lỗ).
- **Quy chuẩn tương tác chuột (đồng bộ 2 chiều 3D ↔ 2D):**
  - **3D:** Kéo chuột trái trên vùng trống/thân ống = Xoay; **Giữ chuột trái kéo trực tiếp trên lỗ/phụ kiện/gia cường đang chọn = Trượt trên mặt ống theo bước lưới** (`Thanh V trong` & `Khung V ngoài` trượt dọc `L`); Cuộn = Zoom; **Kéo chuột phải (`≥ 4 px`) = Pan**.
  - **2D:** Cuộn = Zoom theo tâm trỏ; Kéo chuột trái ngoài đối tượng đang chọn = Pan; **Giữ chuột trái kéo trực tiếp trên lỗ / dấu định vị 2D đang chọn = Trượt trên mặt 2D theo bước lưới**.
  - **Click đơn chuột trái:** chỉ chọn & tô sáng đối tượng.
  - **Click đúp chuột trái** (hoặc bấm `Chỉnh`): mở **`RightInspectorDock`** tại tab `Thuộc tính` (thẻ mảnh có đủ 3 nhóm thêm nhanh `Lỗ & Cổ trích` + `Phụ kiện gắn mặt` + `Gia cường`; thẻ đối tượng là `FaceFeatureInspector`).
  - **Click chuột phải đứng yên (`< 4 px`):** mở `Context Menu` (`fixed` tại con trỏ; trên mặt ống có đủ 3 nhóm `Lỗ & Cổ trích` + `Phụ kiện gắn mặt` + `Gia cường`; trên đối tượng đang có chỉ giữ `Chỉnh thông số` và `Xóa`). Phím `Esc` đóng lần lượt Context Menu → Dock phải → Bỏ chọn.
- **Chế độ hiển thị màu (`galvanizedMaterial.ts`):**
  - **Vật liệu thật:** `Tôn Mạ Kẽm` hoa nhỏ hoặc `Inox` sáng mịn.
  - **Tô màu kỹ thuật (6 vùng):** Thân tôn `#9eb0c4`, **Đỏ `#e13f3f` = Mí kép (+31)**, **Xanh dương `#2f7cf6` = Mí đơn (+7)**, **Xanh lá `#22c55e` = Đường chấn 90°**, **Cam `#f97316` = Mí hàn**, **Vàng `#eab308` = Bích kết nối**.
- **Từ khóa bị cấm tuyệt đối trên toàn bộ UI (kể cả Menu sản phẩm):** `SVG`, `kg`, `cửa gió`, `van gió`, `Hàn chồng`, `xước mịn`, `xước mờ`.
- **Quy trình Preview & Phát hành bắt buộc (`AGENTS.md`, `docs/ARCHITECTURE.md` §5):**
  1. Mọi thay đổi/tính năng mới chạy `npm run build` (0 lỗi) rồi build với `--base=/DUCT3D/preview/`, đẩy **duy nhất vào `preview/` trên `gh-pages`** (`https://eusteel.github.io/DUCT3D/preview/`), chưa commit `main` và không đụng trang chính.
  2. Dừng chờ người dùng duyệt trực tiếp và xác nhận **"Đạt / Chốt"**.
  3. Khi duyệt xong mới cập nhật `SYNC_FOR_GEMINI.md`, commit & push lên `main`, build cập nhật trang công khai chính `https://eusteel.github.io/DUCT3D/` và xóa sạch `preview/` trên `gh-pages` về HTTP 404.

---

## 6. Tổng hợp các chỉnh sửa riêng đã chốt (từ `git log`, `REF_NOTES.md` & `docs/ref-notes/face-features.md`)

Danh sách các tinh chỉnh thực tế đã chốt — **bắt buộc giữ nguyên, không ghi đè mất ở các chặng sau:**

1. **Bích TDC/TDF & Ke góc 3D/2D (`2cb2e89`, `bdac3d3`, `7540f91`, `REF_NOTES.md` §1–2):**
   - Bỏ vết khấu tam giác giữa cạnh dài bích; giữ khe khấu đường chấn song song rộng đúng **`2 mm`** kết mũi V nhỏ.
   - Bậc khấu 2D góc ngoài TDC/TDF cắt vuông 90° + bậc chuyển `~1.5 mm`; dấu lõm TDF nằm trên cạnh bên tai `+48 mm`.
   - 3D mặt bích TDC có **rãnh giật bậc giữa mặt bích lõm từ ngoài vào trong `2.4 mm`** (mặt sau nổi gờ nhẹ), mép cuốn J-return sát mặt sau; 4 ke góc TDC đồng mặt phẳng với mặt bích, có gân dập nổi dọc chân, ngạnh giữ, vát chéo ngoài và lỗ bulong giọt nước quay mũi V vào góc trong.
   - **Tắt toàn bộ đường kẻ sọc đốt con** trên bích TDC/TDF, Nẹp C và mí kép Pittsburgh 3D.
2. **Mí kép Pittsburgh & Mí đơn (`bdac3d3`, `7540f91`, `REF_NOTES.md` §7):**
   - 3D Mí kép `+31 mm` dạng chuỗi bản lề lăn 6 đoạn có vai lăn nổi & rãnh chữ U (không kẻ sọc đốt con); dừng đúng trước vùng khấu đầu ống (`12 mm` TDC, `12.5 mm` Nẹp C, `10 mm` Bích V).
   - Mí đơn `+7 mm` vát nhẹ **`8°`** (`~0.984 mm` trên `7 mm`) đồng bộ 3D, 2D và DXF.
3. **Nẹp C liền thân (`3c01564`, `bdac3d3`, `REF_NOTES.md` §5):**
   - Không vẽ thanh cài rời màu vàng; uốn cong **180° mượt 6 đoạn** ôm sát mặt ngoài; vát chéo 2 góc ngoài đầu mép **`3.5 mm`** đồng bộ 3D, 2D và DXF.
4. **Bích V & Bích U rời (`7c638da`, `2cb2e89`, `bdac3d3`, `REF_NOTES.md` §3–4):**
   - Ghép vuông 2 thanh phủ bì + 2 thanh lọt lòng, không vát 45° mặt trước, không vẽ lỗ bulong; Bích V có bo gốc trong & vát 45° đuôi cánh ôm; Bích U có gờ bẻ ngoài cố định **`10 mm`** nối kín 4 góc ngoài.
5. **Bẻ chân & Để thẳng (`3c01564`, `2cb2e89`, `REF_NOTES.md` §6):**
   - `Bẻ chân vào` ghép vuông đối đầu; `Để thẳng` không chạy mí dọc trên đoạn `+L_thẳng`.
6. **Gân tăng cứng & Kiểm tra khổ (`3c01564`, `2cb2e89`):**
   - Hướng gân luôn song song `Kết nối 1 / Kết nối 2`, bước mặc định `210 mm`, kiểm tra khổ máy lăn gân (`1900 mm`) theo `L_phôi`; kiểm tra lọt khổ tấm cho phép xoay `0° / 90°`; tự động ngắt gân tại vùng lỗ khoét trên cả 3D và 2D (không ngắt tại `Tai treo`, `Thanh V trong`, `Khung V ngoài`).
7. **DXF & Tương tác UI (`2cb2e89`, `bdac3d3`):**
   - Xuất DXF `AC1021` tên `YYYYMMDD_HHmmss.dxf`, chỉ 2 layer `CUT` + `DIM`; lỗ tròn/oval/tyren xuất `LWPOLYLINE` khép kín có cung `bulge = 1`; loại trừ tuyệt đối `isReferenceOnly` (`Tai treo`, `Thanh V trong`, `Khung V ngoài`).
   - Click đơn chỉ chọn/tô sáng, click đúp mới mở Inspector; dải bắt cạnh 3D bật depth-test chuẩn.
8. **`Tách mảnh` 1 mảnh (`8d20145`) & `Ghép tự do` thực tế (`e062776`):**
   - Bung mở góc chấn (`≤ 24°` / `≤ 16°`) khi kéo `Tách mảnh` trên cấu hình 1 mảnh + hé vách mí đơn khi `Chưa gò mí`.
   - Bỏ chặn cứng khi ghép cạnh vòng kín: tự mở 1 cạnh xung đột thông minh + toast không chặn với nút `Đổi mở ...` & `Hoàn tác`.
9. **Tái cấu trúc 3 lớp + Menu 7 nhóm + Việt hóa nhãn UI (`d223ae5`):**
   - Tách sạch `src/core/`, `src/products/`, `src/addons/`; chuẩn hóa cây Menu 7 nhóm sản phẩm (không mã `M1–M5`) và đồng bộ nhãn tiếng Việt (`Trên – Trái`, `Trên – Phải`, `Dưới – Trái`, `Dưới – Phải`, `Kết nối 1`, `Kết nối 2`, `Kết nối 1 → 2`, `Bịt Kết nối 1 / 2`).
10. **Phân hệ 8 — Đợt 8A (`0d676b3`):**
    - Cổ vuông thẳng `L70` chân bẻ `20 mm` (tự chuyển `Để thẳng` khi chạm biên, 8 đầu tự do); Cổ tròn / Oval dẹt `L70` đút từ trong ra với chân bẻ `10 mm` áp mặt trong + 2 gân lăn bật/tắt; dung sai `±3 mm`.
    - Cách A chỉ 2 loại tạo/chọn `Vuông | Tròn`, gộp `Bóp Elip` vào trong `Tròn` kèm nút gợi ý 1 chạm khi chừa 2 mép `< 10 mm`, khóa đối xứng `🔗`, tự xếp lỗ mới cách `≥ 30 mm`, nút mặt 2 dòng kèm kích thước thực tế, bỏ `Nhân đôi`, kéo thả trực tiếp 3D/2D theo bước `10 / 20 / 50 mm | Tự do`, trừ `S Phôi` và cắt lỗ `CUT` trên 2D/DXF.
11. **Phân hệ 8 — Đợt 8B (`67d2e10`):**
    - 4 phụ kiện gắn mặt trong `src/addons/face-features/accessories3D.ts`: **Nắp thăm** (`200×200`, nhô `30 mm`, vành trong `20 mm`, nắp bẻ `10 mm`, 4 tai chuồn), **Cửa thăm Tôn & EI** (`200×200`, lắp chìm bằng mặt, khung gọn kết thúc đúng tại gờ tựa không tôn thừa, chọn `Số bản lề` & `Số chốt cài` `1|2|3`), **Ống ren chờ** (`D15–D40`, chân trơn hàn tôn + nửa ngoài tiện ren), **Tai treo V & U** (`U` chữ `⊂` nằm ngang thân đứng liền khối không lỗ, mặc định mặt `Trên`, không khoét lỗ / không trừ `S Phôi` / không xuất DXF).
    - Tách bạch hoạt ảnh 60fps: **`Mở phôi 3D`** ẩn hẳn phụ kiện mặt trong `0% → 8%`; **`Tách mảnh`** bám đúng pháp tuyến sống của vách chủ (kể cả vách nghiêng 1 mảnh O), xoay cánh `Cửa thăm 0° → 90°` & tách `Nắp thăm +115 mm`.
    - Tách riêng nhân đối xứng 4 góc neo mép cho **`Tai treo V`** (`Đối xứng dọc` + `Sang mặt đối diện`) và **`Tai treo U`** (`Đối xứng dọc` + `Đối xứng ngang` trên cùng 1 mặt, tự phản xạ lưng chữ `⊂` `180°`, bấm thứ tự nào cũng ra đủ 4 góc, đổi `W/H/L` giữ nguyên 4 góc); sẵn sàng cổng **`FaceMirrorCapability`** trong `FaceMetrics` & **`clampToFaceBounds`** tập trung cho Nhịp 2–3; bổ sung nút **`Xóa hết`** trên tiêu đề `Lỗ & Phụ kiện mặt (N)`.
12. **Phân hệ 8 — Đợt 8C (chốt phát hành):**
    - 3 chi tiết gia cường trong `src/addons/face-features/reinforcements3D.ts` (không làm Vách ngăn): **Tyren tăng cứng** (`M10` → `Ø12`, `M12` → `Ø14`, mặc định trục chiều ngắn hơn, 7 mẫu bố trí tỷ lệ `1|2|4|5|6|7|9 thanh` tại `TIE_ROD_LAYOUT_SPEC` tham chiếu `L=1110 / d=280`, vòng keo + long đen + ê-cu trong/ngoài + đầu ren nhô đúng `5.0 mm`, khoét 2 mặt đối diện đồng bộ DXF & `S Phôi`), **Thanh V trong** (`V30×30 / V40×40 / V50×50`, dày `2/3/4 mm`, trượt dọc `L`, không lỗ / không DXF / không trừ `S Phôi`, tách vào trong `38 mm` khi `Tách mảnh`), và **Khung V ngoài** (đồng bộ chuẩn `Bích V ngoài`, mặc định không lỗ / không DXF, công tắc **`Xỏ tyren qua khung V ngoài`** khoan xuyên vách tôn & cánh ôm thép V, long đen + ê-cu ngoài tựa trực tiếp mặt ngoài cánh V + nhô `5.0 mm`, chỉ xuất `2 × N` lỗ tyren vào DXF & trừ `S Phôi`).
    - Đồng bộ nhóm thứ 3 **`Gia cường`** (`Tyren` | `Thanh V trong` | `Khung V ngoài`) trên Dock phải `Phụ kiện (N)`, Inspector & Context Menu; `Mở phôi 3D` ẩn hẳn toàn bộ gia cường trong `0% → 8%`; `Tách mảnh` giữ cố định `Tyren` & `Khung V ngoài` (`stayFixedInDuctFrame = true`).
13. **Quy trình Preview & Phát hành GitHub Pages (`AGENTS.md`, `docs/ARCHITECTURE.md` §5):**
    - Cố định quy trình 3 bước `gh-pages/preview/` → duyệt → phát hành chính thức `https://eusteel.github.io/DUCT3D/` + dọn `preview/` về 404.
14. **Chặng Nhịp 2 — Đợt 2A: Sản phẩm `Côn thu vuông - vuông` (Lượt 2A-1 + 2A-2, chốt phát hành):**
    - **Lõi sản phẩm (`src/products/con-thu-vuong-vuong/`):** đủ 5 dạng hình học (`Cân`, `Phẳng 1 mặt`, `Phẳng 2 mặt`, `Phẳng 3 mặt`, `Lệch tự do`) với 2 mặt đầu song song `A × B` và `C × D`, cơ chế **`L_min` thông minh** (`getMinValidLengthMm`) tính động theo khấu mí 2 đầu & `Mặt chuyển vuông` (bỏ chặn cứng `80 mm`), bích `TDC/TDF` liền thân tự bẻ bù góc trên mặt chéo không chừa cổ thẳng (theo 4 ảnh thực tế tại `docs/ref-notes/con-thu.md`), chia 2/3/4 mảnh ghép mí gò/mí hàn, `Mở phôi 3D` 60fps, trải phẳng 2D hình thang + DXF `AC1021`, công tắc **`Kéo thả mặt bích`** trên thanh phủ 3D & nút **`Về mặc định`**.
    - **Đấu nối chọn lọc Phân hệ 8 qua `supportedFeatureKinds` & `FaceHostAdapter` (`reducerFeatureHost.ts`):** mở **Lỗ & Cổ trích** (`Vuông`, `Tròn`, `Bóp Elip`), **Nắp thăm**, **Cửa thăm** (Tôn & EI), **Tai treo** (V & U), và **Tyren tăng cứng** (đầu uốn cong `50–100 mm` khi tiếp giáp vách chéo, xuyên đúng tâm lỗ & áp phẳng 4 cụm keo/long đen/ê-cu chuẩn trên cả 2 trục `Trên ↔ Dưới` và `Trái ↔ Phải` cho đủ 5 dạng côn); ẩn hoàn toàn `Ống ren chờ`, `Thanh V trong`, `Khung V ngoài` trên Côn thu (giữ nguyên 100% trên `Ống vuông thẳng`).
    - **Nâng cấp xoay & hít từ tính 4 cạnh (dùng chung cho cả `Côn thu` & `Ống vuông thẳng`):**
      - **`Tai treo` (V & U):** mặc định `0°` tự căn **vuông góc cạnh mí gần nhất** (tự nghiêng theo cạnh hình thang vát trên Côn thu, tự đảo hướng khi kéo/nhân sang cạnh đối diện); bỏ 2 nút `180°` / `270°`, thay bằng nút quay vòng **`Xoay 90°`** + chế độ **`Xoay tự do`** (thanh trượt, ô nhập độ, vòng kéo xoay 3D `FeatureRotateGizmo3D` tự hít 4 cạnh, nét đứt 2D xoay đồng bộ & loại trừ tuyệt đối khỏi DXF / `S Phôi`).
      - **`Cửa thăm` (Tôn & EI):** thêm chế độ **`Xoay tự do`** kèm vòng kéo xoay 3D `FeatureRotateGizmo3D` tự hít vuông góc cả 4 cạnh (`Kết nối 1`, `Kết nối 2`, `Cạnh mí Trái`, `Cạnh mí Phải`), đồng bộ tuyệt đối lỗ khoét 3D, khung + cánh mở `0° → 90°` theo trục bản lề xoay (`baseRotationYRad` thứ tự `'YXZ'`), kẹp biên 4 góc hình thang, ngắt gân 3D/2D theo hình chữ nhật xoay, `LWPOLYLINE` 4 đỉnh xoay trên DXF `CUT` và trừ chính xác `S Phôi`.
15. **Đợt Kiểm toán & Vá nóng + Tối ưu Nhóm 1–2 Trước Đợt 2B (chốt phát hành — 30/30 Unit Test Vitest):**
    - **Hình học 3D/2D/DXF & S Phôi:** clip 2 đầu mí chéo + khử góc lõm chống tự cắt `CUT` trên Côn thu (`flatPattern2D.ts`) & đệm độ dốc `getMinValidLengthInfo`; sửa góc gập `Nẹp C` Côn thu `216° → 180°`; chặn trần `Bóp Elip` suy biến; vá 4 ca biên `Tyren` uốn `50–100 mm`; cảnh báo thuần `detectReducerTdcInterference` (`α > 18.8°`) + nút 1-click bật `Mặt chuyển vuông`; thống nhất khấu mí Bích V 3D↔2D; tính `S Phôi` mảnh gộp 5–6 mặt bằng Shoelace; SAT đa giác lồi lọc overlap lỗ 3D; `PDF-1/2/3`, `DXF-1` (`$EXTMIN/$EXTMAX` oval), `CUR-1`, `R3F-1` (`dispose={null}` + material memoized), `VITE-1` (lazy load + tách vendor chunks).
    - **Unit Test (`vitest`):** 4 bộ test tự động (`npm test` → **30/30 pass**): `coreAuditTurn2.test.ts`, `faceFeaturesAudit.test.ts`, `straightDuctAudit.test.ts`, `reducerGeometryAudit.test.ts`.
16. **Đợt Đại tu Vỏ Giao diện Phương án B — CAD Workstation 3 vùng + Dock phải Flex (chốt phát hành):**
    - **Khung `WorkbenchShell.tsx` & Command Bar `52 px` (`TopToolbar.tsx`, `ProductSelector.tsx`):** nâng thanh đỉnh thoáng `52 px` 1 hàng gọn trên laptop `1366 px`, tích hợp Logo + nút ẩn/hiện Cột trái + `ProductSelector` có ô tìm nhanh 20 sản phẩm + tự ẩn cụm 3D ở 2D thuần + menu `Hiển thị` + `Về mặc định` + `Cài đặt xưởng` + nút `Phụ kiện (N)`; gỡ hoàn toàn 2 chip `Tách` & `Mở phôi` khỏi thanh đỉnh.
    - **2 thanh kéo trượt trực tiếp giữa mép trên khung 3D (`ViewportOverlays.tsx` & `App.tsx`):** chuyển `Tách mảnh` & `Mở phôi 3D` (kèm `%` và nút đặt lại `0%`) thành 1 thanh nổi tại `top-3 left-1/2 -translate-x-1/2` (thu gọn thanh trượt khi khung 3D hẹp, tự đẩy cụm góc trên-trái xuống `top-14` khi Split hoặc mở đồng thời 2 cột, và đẩy 2 Toast thông báo xuống `top-16` ngay dưới thanh trượt 3D).
    - **Cột trái `288 px` & 5 Shared Sections (`src/core/ui/sections/`):** chuẩn hóa `ParamsTab.tsx` và `ReducerParamsTab.tsx` thành 2 phân tầng **`Cơ bản | Kết cấu`**, bỏ `Gân`/`Đảo mí` trùng lặp ở đáy, sẵn sàng nền tảng cắm–rút cho 18 sản phẩm sắp tới.
    - **Dock phải Flex `320 px` (`RightInspectorDock.tsx`):** hợp nhất vỏ Inspector của `SelectionContextUI` & `ReducerSelectionUI` vào 2 tab **`Thuộc tính | Phụ kiện (N)`** (đưa `FaceFeatureAccordion` `embedded` vào tab 2, giữ Context Menu chuột phải dạng `fixed` & phím `Esc`), tự thu gọn Cột trái khi mở đồng thời `Song song 3D + 2D` + Dock phải trên `< 1440 px`, **không remount Canvas 3D/2D**; khóa 100% bảng màu tối CAD & font `Inter + JetBrains Mono` và **0 import ngược** trong `src/core/`.

---

## 7. Mục tiêu Đợt tiếp theo (Đợt 2B)
- Triển khai **Đợt 2B** theo lộ trình sản phẩm mới (tận dụng khung `WorkbenchShell` + `RightInspectorDock` + `src/core/ui/sections/` đã chuẩn hóa, kèm tùy chọn **Giữ L** khi chỉnh `Mặt chuyển vuông` trên Côn thu).

