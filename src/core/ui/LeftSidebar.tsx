import type { ReactNode } from 'react';
import { FileSpreadsheet, FileText, SlidersHorizontal } from 'lucide-react';
import type { SidebarTab } from '../types/duct';

interface LeftSidebarProps {
  activeTab: SidebarTab;
  onSelectTab: (tab: SidebarTab) => void;
  paramsContent: ReactNode;
  lsxContent: ReactNode;
  blankContent: ReactNode;
}

/**
 * Slim Left Parameter Sidebar (`288px`).
 * Brand header & ProductSelector moved up to the 44px Command Bar, reclaiming ~108px
 * of vertical working space so basic dimensions + material + connections fit without scrolling.
 */
export function LeftSidebar({
  activeTab,
  onSelectTab,
  paramsContent,
  lsxContent,
  blankContent,
}: LeftSidebarProps) {
  const tabs: { id: SidebarTab; label: string; icon: typeof SlidersHorizontal }[] = [
    { id: 'params', label: 'Thông số', icon: SlidersHorizontal },
    { id: 'lsx', label: 'Nhập LSX', icon: FileText },
    { id: 'blank', label: 'S Phôi', icon: FileSpreadsheet },
  ];

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-b border-[#222d3d] bg-[#11161f] md:w-[288px] md:border-r md:border-b-0">
      {/* 3-Tab Navigation: Thông số | Nhập LSX | S Phôi */}
      <nav
        className="grid h-10 shrink-0 grid-cols-3 border-b border-[#202b3b] bg-[#0e131b] p-1"
        aria-label="Danh mục cấu hình"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                active
                  ? 'bg-[#1c2636] text-sky-200 shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Scrollable Tab Body (injected per active product) */}
      <div className="cad-scroll min-h-0 flex-1 overflow-y-auto px-3 pt-2.5">
        {activeTab === 'params' && paramsContent}
        {activeTab === 'lsx' && lsxContent}
        {activeTab === 'blank' && blankContent}
      </div>
    </aside>
  );
}
