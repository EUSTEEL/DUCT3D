import { AlertTriangle, Flame } from 'lucide-react';
import type { SeamType } from '../../types/duct';

export interface SeamAndRibsSectionProps {
  title?: string;
  globalSeamType: SeamType;
  hasAnyOverride?: boolean;
  hasOverlapSeam: boolean;
  weldOverlapWidth: number;
  onSelectGlobalSeam: (seamType: SeamType) => void;
  onChangeWeldOverlapWidth: (width: number) => void;
  /** Optional short-duct warning (e.g. L < 140 mm on straight duct) */
  shortLengthWarning?: {
    lengthMm: number;
    allPittsburgh: boolean;
  } | null;
  /** Optional read-only ribs summary chip (avoids duplicating the toggle already in TopToolbar) */
  ribsSummaryText?: string;
  seamBtnIdPrefix?: string;
}

/**
 * Standardized Seam type selector + weld-overlap slider + concise ribs info line.
 * Removes redundant bottom toggles (`Gân` & `Đảo mí` live in Command Bar).
 */
export function SeamAndRibsSection({
  title = 'Mí ghép dọc mặc định',
  globalSeamType,
  hasAnyOverride = false,
  hasOverlapSeam,
  weldOverlapWidth,
  onSelectGlobalSeam,
  onChangeWeldOverlapWidth,
  shortLengthWarning,
  ribsSummaryText,
  seamBtnIdPrefix = 'btn-seam-type-',
}: SeamAndRibsSectionProps) {
  const seamOptions = [
    { type: 'pittsburgh' as const, label: 'Mí gò', sub: '+31 / +7' },
    { type: 'weld_overlap' as const, label: 'Hàn chập', sub: `${weldOverlapWidth} mm` },
    { type: 'weld_butt' as const, label: 'Hàn đấu đầu', sub: '0 – 0' },
  ];

  return (
    <section className="space-y-2 border-t border-[#1e2838] pt-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          {title}
        </h2>
        {ribsSummaryText && (
          <span className="truncate font-mono text-[10px] text-slate-400" title="Bật/tắt gân tăng cứng trong menu Hiển thị trên thanh đỉnh">
            {ribsSummaryText}
          </span>
        )}
      </div>

      {shortLengthWarning && (
        <div
          id="notice-short-length-weld"
          className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-200"
        >
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <div className="space-y-1">
              <p className="leading-snug">
                L = {shortLengthWarning.lengthMm} &lt; 140 mm: Cân nhắc chuyển sang{' '}
                <strong>Mí hàn</strong>.
              </p>
              {shortLengthWarning.allPittsburgh && (
                <button
                  id="btn-apply-suggested-weld"
                  type="button"
                  onClick={() => onSelectGlobalSeam('weld_overlap')}
                  className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-amber-100 ring-1 ring-amber-400/40"
                >
                  <Flame className="h-3 w-3" />
                  <span>Áp dụng Hàn chập ({weldOverlapWidth} mm)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-1">
        {seamOptions.map((item) => {
          const active = !hasAnyOverride && globalSeamType === item.type;
          return (
            <button
              key={item.type}
              id={`${seamBtnIdPrefix}${item.type}`}
              type="button"
              onClick={() => onSelectGlobalSeam(item.type)}
              className={`rounded-lg border px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                active
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-100'
                  : 'border-[#232e40] bg-[#151c27] text-slate-300 hover:border-[#344662]'
              }`}
            >
              <div className="text-[10.5px] font-semibold leading-tight">{item.label}</div>
              <div className="mt-0.5 font-mono text-[9.5px] text-slate-400">{item.sub}</div>
            </button>
          );
        })}
      </div>

      {hasOverlapSeam && (
        <div className="rounded-lg border border-[#232e40] bg-[#151c27] px-2.5 py-1.5">
          <div className="mb-1 flex items-center justify-between text-[10.5px]">
            <label htmlFor="slider-weld-overlap" className="font-medium text-slate-300">
              Bản mí hàn chập (7–25 mm)
            </label>
            <span className="font-mono font-semibold text-amber-300">{weldOverlapWidth} mm</span>
          </div>
          <input
            id="slider-weld-overlap"
            type="range"
            min={7}
            max={25}
            step={1}
            value={weldOverlapWidth}
            onChange={(e) => onChangeWeldOverlapWidth(Number(e.target.value))}
            className="cad-slider w-full"
          />
        </div>
      )}
    </section>
  );
}
