import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  Sliders,
  Square,
  Trash2,
} from 'lucide-react';
import { FACE_SHORT_LABELS } from '../../../core/foldGraph/foldGraph';
import type { DuctConfig, FaceId, SelectionTarget } from '../../../core/types/duct';
import { resolveAllFaceFeatures } from '../rules';
import type { CreationHoleKind } from '../types';

export interface FaceFeatureAccordionProps {
  config: DuctConfig;
  selection: SelectionTarget;
  onAddFeature: (face: FaceId, kind: CreationHoleKind) => void;
  onSelectFeature: (featureId: string) => void;
  onOpenFeatureInspector: (featureId: string) => void;
  onDeleteFeature: (featureId: string) => void;
}

/**
 * Slim collapsible accordion for Left Sidebar ParamsTab (`Lỗ trổ & Cổ trích (N)`).
 * Defaults CLOSED when N === 0 so the 320 px sidebar remains uncluttered.
 * Streamlined Cách A creation: 2 quick buttons (`+ Vuông` | `+ Tròn`).
 */
export function FaceFeatureAccordion({
  config,
  selection,
  onAddFeature,
  onSelectFeature,
  onOpenFeatureInspector,
  onDeleteFeature,
}: FaceFeatureAccordionProps) {
  const resolvedList = resolveAllFaceFeatures(config);
  const count = resolvedList.length;
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const isOpen = userOpen ?? count > 0;

  return (
    <section className="rounded-lg border border-[#212c3d] bg-[#121823]">
      <button
        id="btn-toggle-face-features"
        type="button"
        onClick={() => setUserOpen(!isOpen)}
        className="flex w-full items-center justify-between px-2.5 py-2 text-left text-[11px] font-semibold tracking-wider text-slate-300 uppercase transition-colors hover:text-white"
      >
        <span className="inline-flex items-center gap-1.5">
          <CircleDot className="h-3.5 w-3.5 text-sky-400" />
          <span>Lỗ trổ &amp; Cổ trích ({count})</span>
        </span>
        {isOpen ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-2 border-t border-[#1e2838] p-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              id="btn-sidebar-add-rect"
              type="button"
              onClick={() => {
                setUserOpen(true);
                onAddFeature('top', 'rect');
              }}
              className="flex items-center justify-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/14 px-2 py-1.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/24 hover:text-white"
            >
              <Square className="h-3 w-3" />
              <span>+ Vuông</span>
            </button>
            <button
              id="btn-sidebar-add-round"
              type="button"
              onClick={() => {
                setUserOpen(true);
                onAddFeature('top', 'round');
              }}
              className="flex items-center justify-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/14 px-2 py-1.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/24 hover:text-white"
            >
              <Circle className="h-3 w-3" />
              <span>+ Tròn</span>
            </button>
          </div>

          {count === 0 ? (
            <p className="px-1 text-[10px] leading-snug text-slate-400">
              Chưa có lỗ trổ nào. Bấm nút trên hoặc chuột phải lên bất kỳ mặt ống 3D / 2D để thêm
              lỗ/cổ Vuông hoặc Tròn.
            </p>
          ) : (
            <div className="space-y-1">
              {resolvedList.map((rf) => {
                const feat = rf.item;
                const isSel = selection?.kind === 'feature' && selection.featureId === feat.id;
                const hasWarn = rf.warnings.length > 0;
                return (
                  <div
                    key={feat.id}
                    data-feature-list-id={feat.id}
                    onClick={() => onSelectFeature(feat.id)}
                    onDoubleClick={() => onOpenFeatureInspector(feat.id)}
                    className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 transition-colors ${
                      isSel
                        ? 'border-sky-400/75 bg-sky-500/18 text-white'
                        : 'border-[#232e40] bg-[#151c27] text-slate-200 hover:border-[#344662]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[11px] font-semibold">
                        <span className="shrink-0 rounded bg-[#1e2a3c] px-1 py-0.5 text-[9.5px] font-bold text-sky-300">
                          {FACE_SHORT_LABELS[feat.face]}
                        </span>
                        <span className="truncate">{rf.shortLabel}</span>
                        {hasWarn && (
                          <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[9.5px] text-slate-400">
                        {rf.detailLabel}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenFeatureInspector(feat.id);
                        }}
                        title="Mở thẻ chỉnh nhanh"
                        className="rounded p-1 text-slate-400 hover:bg-sky-500/20 hover:text-sky-200"
                      >
                        <Sliders className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFeature(feat.id);
                        }}
                        title="Xóa lỗ trổ"
                        className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
