import { NumericDraftInput } from '../NumericDraftInput';

export interface CompactDimFieldProps {
  id: string;
  label: string;
  code: string;
  value: number;
  min: number;
  max: number;
  step: number;
  hint?: string;
  hintTitle?: string;
  onChange: (v: number) => void;
}

/**
 * Compact single-row CAD numeric dimension field (`− [ value ] +`),
 * cutting vertical height nearly in half (~52px vs ~92px) to eliminate sidebar scrolling.
 */
export function CompactDimField({
  id,
  label,
  code,
  value,
  min,
  max,
  step,
  hint,
  hintTitle,
  onChange,
}: CompactDimFieldProps) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));

  return (
    <div className="rounded-lg border border-[#232e40] bg-[#151c27] px-2 py-1.5">
      <div className="mb-1 flex items-center justify-between gap-1">
        <label htmlFor={id} className="truncate text-[10.5px] font-medium text-slate-400">
          {label}
        </label>
        <div className="flex shrink-0 items-center gap-1">
          {hint && (
            <span
              id={`hint-${code}`}
              title={hintTitle}
              className="rounded bg-sky-500/12 px-1 py-0.5 font-mono text-[9.5px] font-medium text-sky-300/90"
            >
              {hint}
            </span>
          )}
          <span className="font-mono text-[10px] font-semibold text-sky-400">{code}</span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        <button
          id={`btn-dec-${code}`}
          type="button"
          onClick={() => onChange(clamp(value - step))}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#1d2736] text-xs font-semibold text-slate-300 transition-colors hover:bg-[#273549] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          aria-label={`Giảm ${label} ${step} mm`}
        >
          −
        </button>
        <NumericDraftInput
          id={id}
          value={value}
          min={min}
          max={max}
          step={step}
          onCommit={onChange}
          className="h-6 min-w-0 flex-1 rounded bg-[#0d121a] px-1 text-center font-mono text-xs font-semibold tabular-nums text-slate-100 ring-1 ring-[#202b3c] outline-none focus:ring-sky-500/70"
        />
        <button
          id={`btn-inc-${code}`}
          type="button"
          onClick={() => onChange(clamp(value + step))}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#1d2736] text-xs font-semibold text-slate-300 transition-colors hover:bg-[#273549] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          aria-label={`Tăng ${label} ${step} mm`}
        >
          +
        </button>
      </div>
    </div>
  );
}
