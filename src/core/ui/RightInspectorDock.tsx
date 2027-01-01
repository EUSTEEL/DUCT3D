import type { ReactNode } from 'react';
import { CircleDot, MousePointerClick, Sliders, X } from 'lucide-react';

export type RightDockTab = 'properties' | 'features';

export interface RightInspectorDockProps {
  activeTab: RightDockTab;
  onSelectTab: (tab: RightDockTab) => void;
  onClose: () => void;
  featureCount: number;
  hasSelection: boolean;
  selectionBadge?: string | null;
  selectionTitle?: string | null;
  propertiesContent: ReactNode;
  featuresContent: ReactNode;
  onQuickOpenEnd?: (endKey: 'c1' | 'c2') => void;
}

/**
 * Right Flex Inspector Dock (320px) replacing the old `fixed top-14 right-3` floating card.
 * Lives in normal Flex flow so it NEVER covers TopToolbar, Reset button, Camera Presets,
 * DXF/PDF actions, or the right half of `Song song 3D + 2D`.
 */
export function RightInspectorDock({
  activeTab,
  onSelectTab,
  onClose,
  featureCount,
  hasSelection,
  selectionBadge,
  selectionTitle,
  propertiesContent,
  featuresContent,
  onQuickOpenEnd,
}: RightInspectorDockProps) {
  return (
    <aside
      id="floating-inspector"
      aria-label="Bảng thuộc tính và phụ kiện mặt"
      className="flex h-full w-full shrink-0 flex-col border-t border-[#222d3d] bg-[#11161f] text-xs text-slate-100 md:w-[320px] md:border-t-0 md:border-l"
    >
      {/* Top 2-Tab Navigation Bar + Close Dock Button */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-1 border-b border-[#202b3b] bg-[#0e131b] px-2">
        <div
          className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-[#0b1017] p-0.5"
          role="tablist"
          aria-label="Danh mục bảng phải"
        >
          <button
            id="dock-tab-properties"
            type="button"
            role="tab"
            aria-selected={activeTab === 'properties'}
            onClick={() => onSelectTab('properties')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              activeTab === 'properties'
                ? 'bg-[#1c2636] text-sky-200 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="h-3.5 w-3.5 shrink-0" />
            <span>Thuộc tính</span>
          </button>

          <button
            id="dock-tab-features"
            type="button"
            role="tab"
            aria-selected={activeTab === 'features'}
            onClick={() => onSelectTab('features')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              activeTab === 'features'
                ? 'bg-[#1c2636] text-sky-200 shadow-xs'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <CircleDot className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>Phụ kiện ({featureCount})</span>
          </button>
        </div>

        <button
          id="btn-close-inspector"
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng thuộc tính bên phải"
          title="Đóng bảng phải (Esc)"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#243043] bg-[#161e2b] text-slate-400 transition-colors hover:border-sky-500/45 hover:bg-[#1d283a] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Active Selection Context Strip (shown in Thuộc tính tab when a target is selected) */}
      {activeTab === 'properties' && hasSelection && (selectionBadge || selectionTitle) && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-[#1e293b] bg-[#141d2c] px-3 py-1.5">
          {selectionBadge && (
            <span className="shrink-0 rounded bg-sky-500/22 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-sky-200">
              {selectionBadge}
            </span>
          )}
          {selectionTitle && (
            <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-slate-100">
              {selectionTitle}
            </span>
          )}
        </div>
      )}

      {/* Scrollable Dock Body */}
      <div className="cad-scroll min-h-0 flex-1 overflow-y-auto p-3 text-[11px]">
        {activeTab === 'properties' ? (
          hasSelection ? (
            propertiesContent
          ) : (
            <div className="space-y-3 py-4 text-center">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-[#243248] bg-[#151e2c] text-sky-400">
                <MousePointerClick className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-200">Chưa chọn đối tượng</p>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  Nhấn đúp lên mảnh ống, đầu kết nối, đường mí hoặc lỗ/phụ kiện trên 3D và 2D để
                  chỉnh thông số chi tiết tại đây.
                </p>
              </div>
              {onQuickOpenEnd && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onQuickOpenEnd('c1')}
                    className="rounded-lg border border-[#243248] bg-[#151c27] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-amber-400/55 hover:bg-[#1a2434] hover:text-amber-100"
                  >
                    Chỉnh Kết nối 1
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickOpenEnd('c2')}
                    className="rounded-lg border border-[#243248] bg-[#151c27] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-amber-400/55 hover:bg-[#1a2434] hover:text-amber-100"
                  >
                    Chỉnh Kết nối 2
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => onSelectTab('features')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/12 px-3 py-1.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/22 hover:text-white"
              >
                <CircleDot className="h-3.5 w-3.5" />
                <span>Mở danh sách Phụ kiện mặt ({featureCount})</span>
              </button>
            </div>
          )
        ) : (
          featuresContent
        )}
      </div>
    </aside>
  );
}
