import { useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  DoorOpen,
  Minus,
  PanelTop,
  Sliders,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import { FACE_SHORT_LABELS } from '../../../core/foldGraph/foldGraph';
import type { DuctConfig, FaceId, SelectionTarget } from '../../../core/types/duct';
import { resolveAllFaceFeatures } from '../rules';
import type { CreationFeatureKind, FaceHostAdapter } from '../types';

export interface FaceFeatureAccordionProps {
  config: DuctConfig;
  selection: SelectionTarget;
  /** Optional capability allowlist — when omitted, all 9 straight-duct feature kinds are shown */
  allowedKinds?: readonly CreationFeatureKind[];
  /** Optional host geometry adapter (e.g. Côn thu vuông - vuông) */
  host?: FaceHostAdapter;
  /** When true, renders expanded flat inside RightInspectorDock tab without nested accordion box */
  embedded?: boolean;
  onAddFeature: (face: FaceId, kind: CreationFeatureKind) => void;
  onSelectFeature: (featureId: string) => void;
  onOpenFeatureInspector: (featureId: string) => void;
  onDeleteFeature: (featureId: string) => void;
  onClearAllFeatures?: () => void;
}

/**
 * Collapsible accordion (or flat embedded panel for RightInspectorDock) managing
 * `Lỗ & Phụ kiện mặt (N)` across 3 compact groups filtered automatically by `allowedKinds`:
 * - Lỗ & Cổ trích: + Vuông | + Tròn (Cách A: Bóp Elip lives inside Tròn)
 * - Phụ kiện gắn mặt: Nắp thăm | Cửa thăm | (Ống ren chờ) | Tai treo
 * - Gia cường: Tyren | (Thanh V trong | Khung V ngoài)
 */
export function FaceFeatureAccordion({
  config,
  selection,
  allowedKinds,
  host,
  embedded = false,
  onAddFeature,
  onSelectFeature,
  onOpenFeatureInspector,
  onDeleteFeature,
  onClearAllFeatures,
}: FaceFeatureAccordionProps) {
  const resolvedList = resolveAllFaceFeatures(config, host);
  const count = resolvedList.length;
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const isOpen = embedded || (userOpen ?? count > 0);

  const isAllowed = (k: CreationFeatureKind): boolean =>
    !allowedKinds || allowedKinds.includes(k);

  const allowRect = isAllowed('rect');
  const allowRound = isAllowed('round');
  const allowHatch = isAllowed('inspection_hatch');
  const allowDoor = isAllowed('access_door');
  const allowNipple = isAllowed('threaded_nipple');
  const allowLug = isAllowed('hanging_lug');
  const allowTieRod = isAllowed('tie_rod');
  const allowInnerV = isAllowed('inner_v_stiffener');
  const allowOuterV = isAllowed('outer_v_frame');

  const accessoryCount = [allowHatch, allowDoor, allowNipple, allowLug].filter(Boolean).length;
  const stiffenerCount = [allowTieRod, allowInnerV, allowOuterV].filter(Boolean).length;

  const triggerAdd = (face: FaceId, kind: CreationFeatureKind) => {
    setUserOpen(true);
    onAddFeature(face, kind);
  };

  return (
    <section
      className={
        embedded
          ? 'space-y-2.5'
          : 'rounded-lg border border-[#212c3d] bg-[#121823]'
      }
    >
      {embedded ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-semibold tracking-wider text-slate-300 uppercase">
            <CircleDot className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">Lỗ &amp; Phụ kiện mặt ({count})</span>
          </div>
          {count > 0 && onClearAllFeatures && (
            <button
              id="btn-clear-all-face-features"
              type="button"
              onClick={onClearAllFeatures}
              title="Xóa toàn bộ lỗ trổ, phụ kiện gắn mặt và gia cường"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-red-500/35 bg-red-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-red-200 transition-colors hover:border-red-400/60 hover:bg-red-500/24 hover:text-white"
            >
              <Trash2 className="h-2.5 w-2.5" />
              <span>Xóa hết</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-1 px-2.5 py-2">
          <button
            id="btn-toggle-face-features"
            type="button"
            onClick={() => setUserOpen(!isOpen)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[10.5px] font-semibold tracking-wide text-slate-300 uppercase transition-colors hover:text-white"
          >
            <CircleDot className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">Lỗ &amp; Phụ kiện mặt ({count})</span>
          </button>
          {count > 0 && onClearAllFeatures && (
            <button
              id="btn-clear-all-face-features"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearAllFeatures();
              }}
              title="Xóa toàn bộ lỗ trổ, phụ kiện gắn mặt và gia cường"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-red-500/35 bg-red-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-red-200 transition-colors hover:border-red-400/60 hover:bg-red-500/24 hover:text-white"
            >
              <Trash2 className="h-2.5 w-2.5" />
              <span>Xóa hết</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setUserOpen(!isOpen)}
            aria-label={isOpen ? 'Thu gọn mục Lỗ & Phụ kiện mặt' : 'Mở rộng mục Lỗ & Phụ kiện mặt'}
            className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:text-white"
          >
            {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}

      {isOpen && (
        <div className={embedded ? 'space-y-2.5' : 'space-y-2 border-t border-[#1e2838] p-2'}>
          {/* Group 1: Lỗ & Cổ trích (Cách A) */}
          {(allowRect || allowRound) && (
            <div className="space-y-1">
              <div className="px-0.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Lỗ &amp; Cổ trích
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {allowRect && (
                  <button
                    id="btn-sidebar-add-rect"
                    type="button"
                    onClick={() => triggerAdd('top', 'rect')}
                    className="flex items-center justify-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/14 px-2 py-1.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/24 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <Square className="h-3 w-3" />
                    <span>+ Vuông</span>
                  </button>
                )}
                {allowRound && (
                  <button
                    id="btn-sidebar-add-round"
                    type="button"
                    onClick={() => triggerAdd('top', 'round')}
                    className="flex items-center justify-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/14 px-2 py-1.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/24 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <Circle className="h-3 w-3" />
                    <span>+ Tròn</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Group 2: Phụ kiện gắn mặt */}
          {accessoryCount > 0 && (
            <div className="space-y-1">
              <div className="px-0.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Phụ kiện gắn mặt
              </div>
              <div
                className={`grid gap-1 ${accessoryCount === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
              >
                {allowHatch && (
                  <button
                    id="btn-sidebar-add-hatch"
                    type="button"
                    onClick={() => triggerAdd('right', 'inspection_hatch')}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#2d3d54] bg-[#162030] px-1.5 py-1.5 text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-sky-400/55 hover:bg-sky-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <PanelTop className="h-3 w-3 shrink-0 text-sky-300" />
                    <span className="truncate">Nắp thăm</span>
                  </button>
                )}
                {allowDoor && (
                  <button
                    id="btn-sidebar-add-door"
                    type="button"
                    onClick={() => triggerAdd('right', 'access_door')}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#2d3d54] bg-[#162030] px-1.5 py-1.5 text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-sky-400/55 hover:bg-sky-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <DoorOpen className="h-3 w-3 shrink-0 text-sky-300" />
                    <span className="truncate">Cửa thăm</span>
                  </button>
                )}
                {allowNipple && (
                  <button
                    id="btn-sidebar-add-nipple"
                    type="button"
                    onClick={() => triggerAdd('top', 'threaded_nipple')}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#2d3d54] bg-[#162030] px-1.5 py-1.5 text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-sky-400/55 hover:bg-sky-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <Wrench className="h-3 w-3 shrink-0 text-amber-300" />
                    <span className="truncate">Ống ren chờ</span>
                  </button>
                )}
                {allowLug && (
                  <button
                    id="btn-sidebar-add-lug"
                    type="button"
                    onClick={() => triggerAdd('right', 'hanging_lug')}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#2d3d54] bg-[#162030] px-1.5 py-1.5 text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-emerald-400/55 hover:bg-emerald-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <Anchor className="h-3 w-3 shrink-0 text-emerald-300" />
                    <span className="truncate">Tai treo</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Group 3: Gia cường */}
          {stiffenerCount > 0 && (
            <div className="space-y-1">
              <div className="px-0.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Gia cường
              </div>
              <div
                className={
                  stiffenerCount === 3
                    ? 'grid grid-cols-[minmax(0,0.82fr)_minmax(0,1.06fr)_minmax(0,1.12fr)] gap-1'
                    : stiffenerCount === 2
                      ? 'grid grid-cols-2 gap-1'
                      : 'grid grid-cols-1 gap-1'
                }
              >
                {allowTieRod && (
                  <button
                    id="btn-sidebar-add-tie-rod"
                    type="button"
                    onClick={() => triggerAdd('top', 'tie_rod')}
                    className="flex items-center justify-center gap-1 rounded-md border border-[#2d3d54] bg-[#162030] px-2 py-1.5 text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-amber-400/55 hover:bg-amber-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <Minus className="h-3 w-3 shrink-0 rotate-90 text-amber-300" />
                    <span>{stiffenerCount === 1 ? '+ Tyren tăng cứng (M10 hoặc M12)' : 'Tyren'}</span>
                  </button>
                )}
                {allowInnerV && (
                  <button
                    id="btn-sidebar-add-inner-v"
                    type="button"
                    onClick={() => triggerAdd('top', 'inner_v_stiffener')}
                    className="flex items-center justify-center rounded-md border border-[#2d3d54] bg-[#162030] px-1 py-1.5 text-[10px] font-semibold text-slate-200 transition-colors hover:border-amber-400/55 hover:bg-amber-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <span>Thanh V trong</span>
                  </button>
                )}
                {allowOuterV && (
                  <button
                    id="btn-sidebar-add-outer-v"
                    type="button"
                    onClick={() => triggerAdd('top', 'outer_v_frame')}
                    className="flex items-center justify-center rounded-md border border-[#2d3d54] bg-[#162030] px-1 py-1.5 text-[10px] font-semibold text-slate-200 transition-colors hover:border-amber-400/55 hover:bg-amber-500/14 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <span>Khung V ngoài</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {count === 0 ? (
            <p className="px-1 text-[10px] leading-snug text-slate-400">
              Chưa có lỗ trổ hay phụ kiện mặt nào. Bấm nút trên hoặc chuột phải lên bất kỳ mặt ống
              3D và 2D để thêm nhanh.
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
                        <span className="shrink-0 rounded bg-[#1e2a3c] px-1 py-0.5 text-[10px] font-bold text-sky-300">
                          {rf.featureCategory === 'outer_v_frame'
                            ? '4 mặt'
                            : rf.featureCategory === 'tie_rod'
                              ? feat.tieRodAxis === 'horizontal'
                                ? 'Trái–Phải'
                                : 'Trên–Dưới'
                              : FACE_SHORT_LABELS[feat.face]}
                        </span>
                        <span className="truncate">{rf.shortLabel}</span>
                        {hasWarn && (
                          <AlertTriangle
                            className="h-3 w-3 shrink-0 text-amber-400"
                            aria-label="Có cảnh báo kiểm tra"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                        {rf.detailLabel}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        title="Mở thẻ chỉnh nhanh"
                        aria-label={`Chỉnh thông số ${rf.shortLabel}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenFeatureInspector(feat.id);
                        }}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-sky-500/20 hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                      >
                        <Sliders className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Xóa"
                        aria-label={`Xóa ${rf.shortLabel}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFeature(feat.id);
                        }}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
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
