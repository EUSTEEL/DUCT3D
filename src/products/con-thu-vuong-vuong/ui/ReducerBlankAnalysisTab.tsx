import { AlertTriangle, CheckCircle2, Ruler } from 'lucide-react';
import { SHEET_MATERIAL_LABELS } from '../../../core/rules/ductRules';
import { getActiveSheetDimensions } from '../../../core/rules/workshopSettings';
import type { WorkshopSettings } from '../../../core/types/duct';
import type { FlatPatternDocument } from '../../../core/types/flatPattern2d';
import { REDUCER_SPLIT_LABELS, resolveReducerPieces } from '../rules';
import type { ReducerConfig } from '../types';

interface ReducerBlankAnalysisTabProps {
  config: ReducerConfig;
  workshopSettings: WorkshopSettings;
  flatPatternDoc: FlatPatternDocument;
  selectedPartCode: string | null;
  onSelectPart: (partCode: string | null) => void;
  onOpenPartInspector: (partCode: string) => void;
}

export function ReducerBlankAnalysisTab({
  config,
  workshopSettings,
  flatPatternDoc,
  selectedPartCode,
  onSelectPart,
  onOpenPartInspector,
}: ReducerBlankAnalysisTabProps) {
  const pieces = flatPatternDoc.pieces;
  const { widthMm: sheetWidth, lengthMm: sheetLength } = getActiveSheetDimensions(
    config.sheetMaterial,
    workshopSettings
  );
  const matLabel = SHEET_MATERIAL_LABELS[config.sheetMaterial];
  const { classification, effectiveSplitMode } = resolveReducerPieces(config);

  const totalAreaM2 = flatPatternDoc.totalAreaM2;
  const totalCutoutAreaM2 = pieces.reduce((acc, p) => acc + (p.cutoutAreaM2 ?? 0), 0);
  const totalCutoutCount = pieces.reduce((acc, p) => acc + (p.cutoutCount ?? 0), 0);
  const anyExceeds = pieces.some((p) => p.limitCheck.exceedsSheetLimit);
  const anyRollFormer = pieces.some((p) => p.limitCheck.exceedsRollFormer);
  const endCapCount = pieces.filter((p) => p.isEndCap).length;

  return (
    <div className="space-y-4 pb-5">
      {/* KPI Summary: S Phôi (m²) + Khổ tấm chuẩn — tuyệt đối không có đơn vị khối lượng */}
      <section className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-[#232e40] bg-[#151c27] p-2.5">
          <div className="text-[10px] font-medium text-slate-400 uppercase">
            Tổng diện tích phôi
          </div>
          <div
            id="kpi-reducer-total-area"
            className="mt-0.5 font-mono text-base font-semibold tabular-nums text-sky-300"
          >
            {totalAreaM2.toFixed(2)} <span className="text-xs font-normal text-slate-400">m²</span>
          </div>
          <div className="mt-0.5 truncate text-[10px] text-slate-400">
            {endCapCount > 0
              ? `${pieces.length - endCapCount} thân + ${endCapCount} bịt đầu`
              : `${pieces.length} mảnh thân côn`}
          </div>
          {totalCutoutCount > 0 && (
            <div className="mt-0.5 truncate font-mono text-[9.5px] text-amber-300/90">
              Đã trừ {totalCutoutCount} lỗ (−{totalCutoutAreaM2.toFixed(3)} m²)
            </div>
          )}
        </div>
        <div className="rounded-lg border border-[#232e40] bg-[#151c27] p-2.5">
          <div className="text-[10px] font-medium text-slate-400 uppercase">Khổ tấm chuẩn</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
            {sheetWidth}×{sheetLength}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-slate-400">{matLabel} (mm)</div>
        </div>
      </section>

      {/* Sheet Standard & Roll-former Check */}
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Kiểm tra khổ tấm {sheetWidth}×{sheetLength} mm
        </h2>
        <div
          id="reducer-sheet-limit-summary"
          className={`rounded-lg border p-2.5 text-[11px] leading-relaxed ${
            anyExceeds
              ? 'border-red-500/45 bg-red-500/10 text-red-200'
              : anyRollFormer
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {anyExceeds || anyRollFormer ? (
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  anyExceeds ? 'text-red-400' : 'text-amber-400'
                }`}
              />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <div>
              <div className="font-semibold">
                {anyExceeds
                  ? `Có mảnh vượt khổ tấm ${sheetWidth}×${sheetLength} mm`
                  : anyRollFormer
                    ? `Đạt khổ tấm, nhưng vượt khổ máy lăn gân ${workshopSettings.rollFormerLimitMm} mm`
                    : `Đạt — Tất cả ${pieces.length} mảnh lọt tấm ${sheetWidth}×${sheetLength} mm`}
              </div>
              <div className="mt-0.5 text-slate-300">
                {classification.shortLabel} •{' '}
                <strong>{REDUCER_SPLIT_LABELS[effectiveSplitMode]}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Per-Piece Blank Table (1-A, 1-B, 1-C, 1-D...) */}
      <section className="space-y-2 border-t border-[#1e2838] pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            <Ruler className="h-3.5 w-3.5 shrink-0" />
            <span>Bảng phôi ({pieces.length} mảnh)</span>
          </h2>
          <span className="shrink-0 font-mono text-[10px] text-slate-400">Đơn vị: mm / m²</span>
        </div>

        <div className="space-y-2">
          {pieces.map((p) => {
            const isSelected = selectedPartCode === p.partCode;
            return (
              <div
                key={p.id}
                data-part-code={p.partCode}
                onClick={() => onSelectPart(p.partCode)}
                onDoubleClick={() => onOpenPartInspector(p.partCode)}
                className={`cursor-pointer rounded-lg border p-2.5 text-[11px] transition-colors ${
                  isSelected
                    ? 'border-sky-400 bg-sky-500/12 ring-1 ring-sky-400/40'
                    : p.isEndCap
                      ? 'border-sky-500/40 bg-[#131d2c] hover:border-sky-400/60'
                      : 'border-[#232e40] bg-[#141b26] hover:border-[#344662]'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-sky-300 ring-1 ring-sky-500/35">
                      {p.partCode}
                    </span>
                    <span className="truncate">{p.name}</span>
                  </div>
                  <span className="shrink-0 rounded bg-[#1e2a3c] px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                    {p.bendCount} đường chấn
                  </span>
                </div>

                <div className="mb-1.5 flex items-center justify-between rounded bg-[#0d121a] px-2 py-1.5 font-mono">
                  <span className="text-slate-400">Khung bao phôi:</span>
                  <span className="font-semibold text-slate-100">
                    {Math.round(p.widthMm)} × {Math.round(p.heightMm)} mm
                  </span>
                </div>

                <div className="space-y-1 text-[10.5px] text-slate-400">
                  <div className="truncate text-slate-300">{p.subtitle}</div>
                  {(p.cutoutCount ?? 0) > 0 && p.cutoutAreaM2 !== undefined ? (
                    <div className="flex justify-between text-[10px] text-amber-300/90">
                      <span>Trừ lỗ khoét ({p.cutoutCount ?? 0}):</span>
                      <span className="font-mono">−{p.cutoutAreaM2.toFixed(3)} m²</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between border-t border-[#1f2938] pt-1">
                    <span>Diện tích phôi thực:</span>
                    <span className="font-mono font-medium text-sky-300">
                      {p.areaM2.toFixed(3)} m²
                    </span>
                  </div>
                </div>

                <div
                  className={`mt-2 rounded px-2 py-1 text-[10px] font-medium ${
                    p.limitCheck.severity === 'danger'
                      ? 'bg-red-500/15 text-red-200'
                      : p.limitCheck.severity === 'warn'
                        ? 'bg-amber-500/15 text-amber-200'
                        : 'bg-emerald-500/12 text-emerald-300'
                  }`}
                >
                  {p.limitCheck.statusText}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
