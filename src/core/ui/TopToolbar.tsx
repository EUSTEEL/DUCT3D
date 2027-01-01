import { memo, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Box,
  ChevronDown,
  Columns2,
  Eye,
  Hammer,
  Layers,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Scissors,
  Settings,
  Sparkles,
  Tag,
  Wrench,
} from 'lucide-react';
import { SHEET_MATERIAL_LABELS } from '../rules/ductRules';
import type { DuctConfig, ViewportMode } from '../types/duct';
import type {
  ProductCapabilities,
  ProductDefinition,
  ProductGroupMeta,
} from '../types/product';
import { ProductSelector } from './ProductSelector';

interface TopToolbarProps {
  config: DuctConfig;
  viewportMode: ViewportMode;
  onChangeViewportMode: (mode: ViewportMode) => void;
  capabilities?: ProductCapabilities;
  flatPatternSupported?: boolean;
  activeProduct: ProductDefinition;
  productGroups: readonly ProductGroupMeta[];
  products: readonly ProductDefinition[];
  onSelectProduct: (productId: string) => void;
  leftSidebarOpen: boolean;
  onToggleLeftSidebar: () => void;
  rightDockOpen: boolean;
  featureCount: number;
  onToggleRightDock: () => void;
  onResetProduct: () => void;
  onChange: (patch: Partial<DuctConfig>) => void;
  onSwapSeams: () => void;
  onOpenWorkshopSettings: () => void;
}

/**
 * Unified 52px CAD Command Bar (single row cleanly fitting 1366px laptops).
 * Explode (`Tách mảnh`) & 3D Unfold (`Mở phôi 3D`) direct sliders live centered at the
 * top edge of the 3D viewport (`ViewportOverlays`) so the top bar stays spacious and easy to click.
 */
function TopToolbarInner({
  config,
  viewportMode,
  onChangeViewportMode,
  capabilities,
  flatPatternSupported = true,
  activeProduct,
  productGroups,
  products,
  onSelectProduct,
  leftSidebarOpen,
  onToggleLeftSidebar,
  rightDockOpen,
  featureCount,
  onToggleRightDock,
  onResetProduct,
  onChange,
  onSwapSeams,
  onOpenWorkshopSettings,
}: TopToolbarProps) {
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayMenuRef = useRef<HTMLDivElement | null>(null);

  const canFlatPattern = capabilities?.flatPatternSupported ?? flatPatternSupported;
  const isRealistic = config.materialMode === 'realistic';
  const isSeamed = config.seamState === 'seamed';
  const isPure2D = viewportMode === '2d';
  const materialLabel = SHEET_MATERIAL_LABELS[config.sheetMaterial];

  useEffect(() => {
    if (!displayOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (displayMenuRef.current && !displayMenuRef.current.contains(e.target as Node)) {
        setDisplayOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDisplayOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [displayOpen]);

  const viewModes: {
    id: ViewportMode;
    label: string;
    fullLabel: string;
    icon: typeof Box;
    needs2d?: boolean;
  }[] = [
    { id: '3d', label: 'Xem 3D', fullLabel: 'Xem 3D', icon: Box },
    { id: '2d', label: '2D', fullLabel: 'Trải phẳng 2D', icon: Scissors, needs2d: true },
    { id: 'split', label: '3D + 2D', fullLabel: 'Song song 3D + 2D', icon: Columns2, needs2d: true },
  ];

  return (
    <header className="relative z-30 flex h-[52px] shrink-0 items-center justify-between gap-2.5 border-b border-[#222d3d] bg-[#11161f]/98 px-3 backdrop-blur-sm">
      {/* LEFT CLUSTER: Brand + Left Panel Toggle + Product Switcher */}
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-2 pr-0.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-sky-500/15 font-mono text-xs font-bold text-sky-400 ring-1 ring-sky-500/35">
            EU
          </span>
          <h1 className="hidden text-sm font-bold tracking-tight text-slate-100 sm:block">
            <span className="hidden 2xl:inline">EUSTEEL </span>
            <span className="font-mono font-semibold text-sky-400">DUCT3D</span>
          </h1>
        </div>

        <button
          id={leftSidebarOpen ? 'btn-collapse-sidebar' : 'btn-expand-sidebar'}
          type="button"
          onClick={onToggleLeftSidebar}
          aria-pressed={leftSidebarOpen}
          title={
            leftSidebarOpen
              ? 'Thu gọn bảng thông số bên trái'
              : 'Mở bảng thông số bên trái'
          }
          aria-label={
            leftSidebarOpen
              ? 'Thu gọn bảng điều khiển bên trái'
              : 'Mở bảng điều khiển bên trái'
          }
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            leftSidebarOpen
              ? 'border-sky-500/45 bg-sky-500/14 text-sky-200 hover:bg-sky-500/22'
              : 'border-[#253347] bg-[#161e2b] text-slate-400 hover:border-sky-500/45 hover:bg-[#1d283a] hover:text-sky-200'
          }`}
        >
          {leftSidebarOpen ? (
            <PanelLeftClose className="h-4 w-4" />
          ) : (
            <PanelLeftOpen className="h-4 w-4" />
          )}
        </button>

        <ProductSelector
          activeProductId={activeProduct.id}
          groups={productGroups}
          products={products}
          onSelectProduct={onSelectProduct}
          compact
        />
      </div>

      {/* CENTER CLUSTER: Viewport Switcher + Material + Seam State + Display Popover */}
      <div className="flex min-w-0 items-center gap-2">
        {/* 3-Mode Viewport Switcher */}
        <div
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-sky-500/35 bg-[#0a1019] p-0.5"
          role="group"
          aria-label="Chế độ hiển thị khung nhìn"
        >
          {viewModes.map((vm) => {
            const Icon = vm.icon;
            const disabled = Boolean(vm.needs2d && !canFlatPattern);
            const active = viewportMode === vm.id;
            return (
              <button
                key={vm.id}
                id={`btn-view-${vm.id}`}
                type="button"
                disabled={disabled}
                onClick={() => onChangeViewportMode(vm.id)}
                title={
                  disabled
                    ? 'Chi tiết hiện tại không sử dụng trải phẳng 2D'
                    : vm.fullLabel
                }
                className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                  disabled
                    ? 'cursor-not-allowed text-slate-600'
                    : active
                      ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/50 shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{vm.label}</span>
              </button>
            );
          })}
        </div>

        {/* Material / Technical Color Switch (applies to both 3D & 2D technical mode) */}
        <div
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#243043] bg-[#0c1119] p-0.5"
          role="group"
          aria-label="Chế độ vật liệu"
        >
          <button
            id="btn-mat-realistic"
            type="button"
            onClick={() => onChange({ materialMode: 'realistic' })}
            title={`Hiển thị vật liệu ${materialLabel}`}
            className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              isRealistic
                ? 'bg-[#223044] text-sky-200 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{materialLabel}</span>
          </button>
          <button
            id="btn-mat-technical"
            type="button"
            onClick={() => onChange({ materialMode: 'technical' })}
            title="Tô màu kỹ thuật phân biệt mí, bích, chấn"
            className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              !isRealistic
                ? 'bg-[#223044] text-sky-200 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="h-3.5 w-3.5 shrink-0" />
            <span>Tô màu</span>
          </button>
        </div>

        {/* 3D-Only Seam Lock State Switch (automatically hidden in Pure 2D mode) */}
        {!isPure2D && (
          <div
            className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#243043] bg-[#0c1119] p-0.5"
            role="group"
            aria-label="Trạng thái mí ghép"
          >
            <button
              id="btn-seam-unseamed"
              type="button"
              onClick={() => onChange({ seamState: 'unseamed' })}
              title="Hiển thị trạng thái chưa gò mí"
              className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                !isSeamed
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wrench className="h-3.5 w-3.5 shrink-0" />
              <span>Chưa gò mí</span>
            </button>
            <button
              id="btn-seam-seamed"
              type="button"
              onClick={() => onChange({ seamState: 'seamed' })}
              title="Hiển thị trạng thái đã gò mí kín"
              className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                isSeamed
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Hammer className="h-3.5 w-3.5 shrink-0" />
              <span>Đã gò mí</span>
            </button>
          </div>
        )}

        {/* Display & Workshop Quick Actions Popover (Nhãn mặt, Gân tăng cứng, Đảo mí) */}
        <div ref={displayMenuRef} className="relative shrink-0">
          <button
            id="btn-display-menu"
            type="button"
            onClick={() => setDisplayOpen((prev) => !prev)}
            aria-expanded={displayOpen}
            title="Nhãn mặt, Gân tăng cứng và Đảo mí"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              displayOpen
                ? 'border-sky-500/55 bg-sky-500/18 text-sky-100'
                : 'border-[#253347] bg-[#141d2b] text-slate-200 hover:border-sky-500/45 hover:text-sky-200'
            }`}
          >
            <Eye className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>Hiển thị</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                displayOpen ? 'rotate-180 text-sky-300' : ''
              }`}
            />
          </button>

          {displayOpen && (
            <div className="absolute top-full right-0 z-50 mt-1.5 w-64 space-y-1 rounded-xl border border-[#2b3c56] bg-[#0e1522]/98 p-2 shadow-2xl backdrop-blur-md">
              {!isPure2D && (
                <button
                  id="btn-toggle-face-labels"
                  type="button"
                  onClick={() => onChange({ showFaceLabels: !config.showFaceLabels })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-[#192538]"
                  title="Bật hoặc tắt chữ đánh dấu mảnh và mặt trong lòng ống (1-A, 1-B, 1-C...)"
                >
                  <span className="inline-flex items-center gap-2">
                    <Tag className="h-3.5 w-3.5 text-sky-400" />
                    <span>Nhãn mặt (1-A, 1-B)</span>
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      config.showFaceLabels
                        ? 'bg-sky-500/22 text-sky-200'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {config.showFaceLabels ? 'BẬT' : 'TẮT'}
                  </span>
                </button>
              )}

              <button
                id="btn-toggle-ribs"
                type="button"
                onClick={() => onChange({ stiffenerRibs: !config.stiffenerRibs })}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-[#192538]"
                title="Bật hoặc tắt gân tăng cứng thẳng luôn chạy song song 2 đầu bích Kết nối 1 và Kết nối 2"
              >
                <span className="inline-flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-sky-400" />
                  <span>Gân tăng cứng</span>
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    config.stiffenerRibs
                      ? 'bg-sky-500/22 text-sky-200'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {config.stiffenerRibs ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              <div className="my-1 border-t border-[#1d293b]" />

              <button
                id="btn-swap-seams"
                type="button"
                onClick={onSwapSeams}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-[#192538] hover:text-sky-200"
                title="Đảo vị trí Mí kép ↔ Mí đơn trên toàn bộ sản phẩm"
              >
                <span className="inline-flex items-center gap-2">
                  <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
                  <span>Đảo mí kép ↔ mí đơn</span>
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* RIGHT CLUSTER: Reset + Workshop Settings + Right Inspector Dock Toggle */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          id="btn-reset-product"
          type="button"
          onClick={onResetProduct}
          title="Đưa toàn bộ thông số, phụ kiện và góc nhìn của sản phẩm hiện tại về mặc định"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#28364d] bg-[#161e2b] px-2.5 text-xs font-medium whitespace-nowrap text-slate-200 transition-colors hover:border-amber-400/55 hover:bg-[#1f293b] hover:text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="hidden lg:inline">Về mặc định</span>
        </button>

        <button
          id="btn-workshop-settings"
          type="button"
          onClick={onOpenWorkshopSettings}
          title="Cài đặt khổ tấm vật liệu, bước gân tăng cứng và khổ máy lăn gân"
          aria-label="Cài đặt xưởng"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#253347] bg-[#161e2b] text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-[#1c2638] hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <Settings className="h-4 w-4 text-sky-400" />
        </button>

        <button
          id="btn-toggle-right-dock"
          type="button"
          onClick={onToggleRightDock}
          aria-pressed={rightDockOpen}
          title={
            rightDockOpen
              ? 'Đóng bảng thuộc tính & phụ kiện bên phải'
              : 'Mở bảng thuộc tính & phụ kiện bên phải'
          }
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            rightDockOpen
              ? 'border-sky-500/55 bg-sky-500/18 text-sky-100'
              : 'border-[#253347] bg-[#161e2b] text-slate-200 hover:border-sky-500/50 hover:bg-[#1c2638] hover:text-sky-200'
          }`}
        >
          {rightDockOpen ? (
            <PanelRightClose className="h-4 w-4 shrink-0 text-sky-300" />
          ) : (
            <PanelRightOpen className="h-4 w-4 shrink-0 text-sky-400" />
          )}
          <span className="hidden md:inline">Phụ kiện</span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] leading-none tabular-nums ${
              featureCount > 0
                ? 'bg-sky-400/25 text-sky-100'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {featureCount}
          </span>
        </button>
      </div>
    </header>
  );
}

export const TopToolbar = memo(TopToolbarInner);
