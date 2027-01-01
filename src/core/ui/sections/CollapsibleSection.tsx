import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface CollapsibleSectionProps {
  id?: string;
  buttonId?: string;
  title: string;
  badge?: ReactNode;
  rightActions?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (nextOpen: boolean) => void;
  children: ReactNode;
}

/**
 * Reusable CAD dark-theme collapsible section with live summary badge when collapsed.
 * Pure UI shell inside `src/core/ui/sections/` (zero imports from products/ or addons/).
 */
export function CollapsibleSection({
  id,
  buttonId,
  title,
  badge,
  rightActions,
  defaultOpen = false,
  open,
  onToggle,
  children,
}: CollapsibleSectionProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = open ?? internalOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (open === undefined) {
      setInternalOpen(next);
    }
    onToggle?.(next);
  };

  return (
    <section
      id={id}
      className="rounded-lg border border-[#212c3d] bg-[#121823]"
    >
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5">
        <button
          id={buttonId}
          type="button"
          onClick={handleToggle}
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-semibold tracking-wider text-slate-300 uppercase transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          {isOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
          <span className="truncate">{title}</span>
          {badge && !isOpen && (
            <span className="ml-auto shrink-0 rounded bg-[#1a2333] px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-normal text-sky-300 normal-case">
              {badge}
            </span>
          )}
        </button>
        {rightActions && <div className="flex shrink-0 items-center gap-1">{rightActions}</div>}
      </div>

      {isOpen && (
        <div className="border-t border-[#1e2838] p-2">
          {children}
        </div>
      )}
    </section>
  );
}
