import { Info } from 'lucide-react';
import { getAllowedThicknesses, SHEET_MATERIAL_LABELS } from '../../rules/ductRules';
import { getActiveSheetDimensions } from '../../rules/workshopSettings';
import type { SheetMaterialType, SheetThickness, WorkshopSettings } from '../../types/duct';

export interface MaterialThicknessSectionProps {
  sheetMaterial: SheetMaterialType;
  thickness: SheetThickness;
  workshopSettings: WorkshopSettings;
  onSheetMaterialChange: (material: SheetMaterialType) => void;
  onThicknessChange: (thickness: SheetThickness) => void;
  /** Optional prefix to preserve legacy DOM IDs across products (default: 'btn-sheet-mat-') */
  materialBtnIdPrefix?: string;
  showThickness15Note?: boolean;
}

/**
 * Standardized Material & Sheet Thickness section shared across all 20 products.
 * Syncs live with WorkshopSettings sheet dimensions.
 */
export function MaterialThicknessSection({
  sheetMaterial,
  thickness,
  workshopSettings,
  onSheetMaterialChange,
  onThicknessChange,
  materialBtnIdPrefix = 'btn-sheet-mat-',
  showThickness15Note = false,
}: MaterialThicknessSectionProps) {
  const activeSheet = getActiveSheetDimensions(sheetMaterial, workshopSettings);
  const allowedThicknesses = getAllowedThicknesses(sheetMaterial);

  return (
    <section className="space-y-1.5 border-t border-[#1e2838] pt-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Vật liệu &amp; Độ dày
        </h2>
        <span className="font-mono text-[10px] font-semibold text-sky-300">
          Tấm {activeSheet.widthMm}×{activeSheet.lengthMm}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Chọn vật liệu chế tạo">
        {(
          [
            {
              id: 'galvanized' as const,
              title: SHEET_MATERIAL_LABELS.galvanized,
              sub: `${workshopSettings.galvanizedSheetW}×${workshopSettings.galvanizedSheetL}`,
            },
            {
              id: 'inox' as const,
              title: SHEET_MATERIAL_LABELS.inox,
              sub: `${workshopSettings.inoxSheetW}×${workshopSettings.inoxSheetL}`,
            },
          ] as const
        ).map((mat) => {
          const active = sheetMaterial === mat.id;
          return (
            <button
              key={mat.id}
              id={`${materialBtnIdPrefix}${mat.id}`}
              type="button"
              onClick={() => onSheetMaterialChange(mat.id)}
              className={`rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                active
                  ? 'border-sky-500/60 bg-sky-500/15 text-slate-100'
                  : 'border-[#232e40] bg-[#151c27] text-slate-300 hover:border-[#344662] hover:bg-[#1a2332]'
              }`}
            >
              <div className="truncate text-[11.5px] font-semibold leading-tight">{mat.title}</div>
              <div className="mt-0.5 font-mono text-[9.5px] text-slate-400">Khổ {mat.sub}</div>
            </button>
          );
        })}
      </div>

      <div
        className={`grid gap-1 ${
          allowedThicknesses.length === 3 ? 'grid-cols-3' : 'grid-cols-6'
        }`}
      >
        {allowedThicknesses.map((th: SheetThickness) => {
          const active = thickness === th;
          const label = th === 1 ? '1.0' : String(th);
          return (
            <button
              key={th}
              id={`btn-thick-${String(th).replace('.', '_')}`}
              type="button"
              onClick={() => onThicknessChange(th)}
              className={`rounded-md border py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                active
                  ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                  : 'border-[#232e40] bg-[#151c27] text-slate-400 hover:border-[#334560] hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {showThickness15Note && sheetMaterial === 'galvanized' && thickness === 1.5 && (
        <p className="flex items-start gap-1.5 text-[10px] leading-snug text-slate-400">
          <Info className="mt-0.5 h-3 w-3 shrink-0 text-sky-400" />
          <span>Tôn 1.5 mm vẫn chạy Mí gò Pittsburgh bình thường hoặc đổi sang Mí hàn.</span>
        </p>
      )}
    </section>
  );
}
