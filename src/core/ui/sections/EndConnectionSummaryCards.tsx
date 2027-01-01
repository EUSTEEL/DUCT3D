import { Copy, Sliders } from 'lucide-react';
import { END_CONNECTION_SHORT_LABELS, getEndAllowanceMm } from '../../rules/endConnectionRules';
import type { EndConnectionConfig, SelectionTarget } from '../../types/duct';

export interface EndConnectionSummaryCardsProps {
  c1: EndConnectionConfig;
  c2: EndConnectionConfig;
  selection: SelectionTarget;
  c1Dims?: string;
  c2Dims?: string;
  copyButtonId?: string;
  cardIdPrefix?: string;
  onOpenEndInspector: (endKey: 'c1' | 'c2') => void;
  onCopyC1ToC2: () => void;
}

/**
 * Standardized Kết nối 1 / Kết nối 2 summary cards (clicking opens Right Inspector Dock).
 * Preserves Vietnamese workshop labels `Kết nối 1` / `Kết nối 2`.
 */
export function EndConnectionSummaryCards({
  c1,
  c2,
  selection,
  c1Dims,
  c2Dims,
  copyButtonId = 'btn-copy-c1-c2',
  cardIdPrefix = 'card-end-',
  onOpenEndInspector,
  onCopyC1ToC2,
}: EndConnectionSummaryCardsProps) {
  const cards = [
    {
      key: 'c1' as const,
      label: 'Kết nối 1',
      subLabel: 'Trước',
      conn: c1,
      allow: getEndAllowanceMm(c1),
      dims: c1Dims,
    },
    {
      key: 'c2' as const,
      label: 'Kết nối 2',
      subLabel: 'Sau',
      conn: c2,
      allow: getEndAllowanceMm(c2),
      dims: c2Dims,
    },
  ];

  return (
    <section className="space-y-1.5 border-t border-[#1e2838] pt-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Kết nối 1 &amp; Kết nối 2
        </h2>
        <button
          id={copyButtonId}
          type="button"
          onClick={onCopyC1ToC2}
          className="inline-flex items-center gap-1 rounded border border-[#243248] bg-[#141d2b] px-1.5 py-0.5 text-[10px] font-medium text-sky-300 transition-colors hover:border-sky-400/50 hover:bg-sky-500/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          title="Áp dụng cấu hình Kết nối 1 cho cả Kết nối 2"
        >
          <Copy className="h-3 w-3" />
          <span>Kết nối 1 → 2</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {cards.map((item) => {
          const active = selection?.kind === 'end' && selection.endKey === item.key;
          return (
            <button
              key={item.key}
              id={`${cardIdPrefix}${item.key}`}
              type="button"
              onClick={() => onOpenEndInspector(item.key)}
              className={`rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                active
                  ? 'border-amber-400/70 bg-amber-500/15 text-amber-100 ring-1 ring-amber-400/40'
                  : 'border-[#232e40] bg-[#151c27] text-slate-200 hover:border-amber-500/50 hover:bg-[#1a2332]'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="truncate font-semibold">
                  {item.label} <span className="font-normal opacity-80">({item.subLabel})</span>
                </span>
                <span className="shrink-0 font-mono text-sky-300">+{item.allow}</span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span className="truncate text-xs font-semibold text-slate-100">
                  {END_CONNECTION_SHORT_LABELS[item.conn.type]}
                </span>
                <Sliders className="h-3 w-3 shrink-0 text-slate-400" />
              </div>
              {item.dims && (
                <div className="mt-0.5 font-mono text-[9.5px] text-slate-400">{item.dims}</div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
