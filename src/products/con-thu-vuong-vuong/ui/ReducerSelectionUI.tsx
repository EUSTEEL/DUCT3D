import { useEffect, useMemo } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Crosshair,
  RotateCcw,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import {
  FaceFeatureInspector,
  formatFeaturePillLabel,
  type CreationFeatureKind,
  type FaceFeatureCategory,
  type FaceFeatureItem,
  type FeatureDragSnapStep,
} from '../../../addons/face-features';
import { FACE_SHORT_LABELS } from '../../../core/foldGraph/foldGraph';
import {
  CORNER_SHORT_LABELS,
  END_DIRECTION_LABELS,
  END_LABELS,
  WALL_LABELS,
} from '../../../core/rules/ductRules';
import {
  BE_CHAN_MODE_LABELS,
  BE_CHAN_PRESETS,
  BICH_U_OUTER_LIP_MM,
  END_CONNECTION_SHORT_LABELS,
  getEndAllowanceMm,
  getEndCapEdgeSeam,
  getEndNotchSummary,
} from '../../../core/rules/endConnectionRules';
import type {
  BeChanEdgeMode,
  BichUThickness,
  BichVSpec,
  BichVThickness,
  ContextMenuState,
  CornerId,
  EndConnectionConfig,
  EndConnectionType,
  FaceId,
  SeamType,
  SelectionTarget,
  WallId,
} from '../../../core/types/duct';
import {
  BICH_U_THICKNESSES,
  BICH_V_IN_SPECS,
  BICH_V_SPECS,
  BICH_V_THICKNESSES,
} from '../../../core/types/duct';
import type { FlatPatternDocument } from '../../../core/types/flatPattern2d';
import { NumericDraftInput } from '../../../core/ui/NumericDraftInput';
import {
  createReducerFaceHostAdapter,
  REDUCER_ALLOWED_FACE_FEATURES,
  toReducerFeatureBridgeConfig,
} from '../reducerFeatureHost';
import { getWallSeamAllowance, resolveReducerSeams, WALL_ORDER_UI } from '../rules';
import type { ReducerConfig } from '../types';

const INTEGRAL_END_OPTIONS: { type: EndConnectionType; label: string; badge: string }[] = [
  { type: 'tdc_tdf', label: 'TDC/TDF', badge: '+48' },
  { type: 'nep_c', label: 'Nẹp C', badge: '+12.5' },
  { type: 'be_chan', label: 'Bẻ chân', badge: '+F' },
  { type: 'lcct', label: 'Lưới LCCT', badge: '+20' },
  { type: 'end_cap', label: 'Đầu bịt kín', badge: 'Mí/Hàn' },
  { type: 'plain', label: 'Để thẳng', badge: '+L' },
];

const DETACHED_END_OPTIONS: { type: EndConnectionType; label: string; badge: string }[] = [
  { type: 'bich_v_out', label: 'Bích V ngoài', badge: 'V30–80' },
  { type: 'bich_v_in', label: 'Bích V trong', badge: 'W−3' },
  { type: 'bich_u', label: 'Bích U rời', badge: 'Lệch' },
];

const PLAIN_EXT_PRESETS = [0, 20, 30, 40, 50] as const;

export interface ReducerSelectionUIProps {
  config: ReducerConfig;
  flatPatternDoc: FlatPatternDocument;
  selection: SelectionTarget;
  inspectorOpen: boolean;
  contextMenu: ContextMenuState | null;
  dragSnapStep: FeatureDragSnapStep;
  onChangeDragSnapStep: (step: FeatureDragSnapStep) => void;
  onCloseContextMenu: () => void;
  onSelectTarget: (target: SelectionTarget) => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
  onCloseInspector: () => void;
  onFocusPiece: (partCode: string) => void;
  onUpdateEndConnection: (end: 'c1' | 'c2', patch: Partial<EndConnectionConfig>) => void;
  onApplyEndToBoth: (sourceEnd: 'c1' | 'c2') => void;
  onUpdateCornerSeam: (
    cornerId: CornerId,
    patch: { seamType?: SeamType; weldOverlapWidth?: number; inverted?: boolean }
  ) => void;
  onResetCornerOverrides: () => void;
  onAddFaceFeature: (face: FaceId, kind: CreationFeatureKind) => void;
  onUpdateFaceFeature: (featureId: string, patch: Partial<FaceFeatureItem>) => void;
  onAddFeatureBatch: (items: FaceFeatureItem[], replaceFeatureId?: string) => void;
  onReplaceCategoryFeatures: (category: FaceFeatureCategory, items: FaceFeatureItem[]) => void;
  onUpdateCategoryFeatures: (category: FaceFeatureCategory, patch: Partial<FaceFeatureItem>) => void;
  onDeleteFaceFeature: (featureId: string) => void;
  /** 'both' (legacy floating card) | 'context-menu-only' (fixed menu + Esc) | 'inspector-dock-body' (embedded in RightInspectorDock) */
  renderMode?: 'both' | 'context-menu-only' | 'inspector-dock-body';
}

export function ReducerSelectionUI(props: ReducerSelectionUIProps) {
  const {
    selection,
    inspectorOpen,
    contextMenu,
    onCloseContextMenu,
    onSelectTarget,
    onCloseInspector,
    renderMode = 'both',
  } = props;

  useEffect(() => {
    if (renderMode === 'inspector-dock-body') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (contextMenu) onCloseContextMenu();
      else if (inspectorOpen) onCloseInspector();
      else if (selection) onSelectTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [renderMode, contextMenu, inspectorOpen, selection, onCloseContextMenu, onCloseInspector, onSelectTarget]);

  // Skip seam / feature bridge adapter work while nothing in this mode needs rendering
  if (renderMode === 'context-menu-only') {
    if (!contextMenu) return null;
  } else if (renderMode === 'inspector-dock-body') {
    if (!selection) return null;
  } else {
    if (!contextMenu && !(inspectorOpen && selection)) {
      return null;
    }
  }

  return <ReducerSelectionUIBody {...props} renderMode={renderMode} />;
}

function ReducerSelectionUIBody({
  config,
  flatPatternDoc,
  selection,
  inspectorOpen,
  contextMenu,
  dragSnapStep,
  onChangeDragSnapStep,
  onCloseContextMenu,
  onOpenInspector,
  onCloseInspector,
  onFocusPiece,
  onUpdateEndConnection,
  onApplyEndToBoth,
  onUpdateCornerSeam,
  onResetCornerOverrides,
  onAddFaceFeature,
  onUpdateFaceFeature,
  onAddFeatureBatch,
  onReplaceCategoryFeatures,
  onUpdateCategoryFeatures,
  onDeleteFaceFeature,
  renderMode = 'both',
}: ReducerSelectionUIProps) {
  useEffect(() => {
    if (renderMode === 'inspector-dock-body' || !contextMenu) return;
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.('#cad-context-menu')) return;
      onCloseContextMenu();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [renderMode, contextMenu, onCloseContextMenu]);

  const activeSeams = resolveReducerSeams(config);
  const featureBridgeConfig = useMemo(() => toReducerFeatureBridgeConfig(config), [config]);
  const featureHost = useMemo(() => createReducerFaceHostAdapter(config), [config]);
  const isFeatureAllowed = (k: CreationFeatureKind) => REDUCER_ALLOWED_FACE_FEATURES.includes(k);

  const selectEndType = (endKey: 'c1' | 'c2', type: EndConnectionType) => {
    const cur = config[endKey];
    if (type === 'bich_v_in' && cur.bichVSpec === 'V80x30') {
      onUpdateEndConnection(endKey, { type, bichVSpec: 'V40x40' });
    } else {
      onUpdateEndConnection(endKey, { type });
    }
  };

  const menuW = 264;
  const menuH = 440;
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuX = contextMenu ? Math.max(8, Math.min(contextMenu.x, winW - menuW - 8)) : 0;
  const menuY = contextMenu ? Math.max(8, Math.min(contextMenu.y, winH - menuH - 8)) : 0;

  return (
    <>
      {/* 1. Right-Click Context Menu */}
      {renderMode !== 'inspector-dock-body' && contextMenu && (
        <div
          id="cad-context-menu"
          role="menu"
          style={{ left: menuX, top: menuY, width: menuW }}
          className="fixed z-50 rounded-xl border border-[#2d405c] bg-[#0f1724]/98 text-xs text-slate-100 shadow-2xl backdrop-blur-md"
          onContextMenu={(e) => e.preventDefault()}
        >
          {contextMenu.target.kind === 'piece' && (() => {
            const code = contextMenu.target.partCode;
            const piece = flatPatternDoc.pieces.find((p) => p.partCode === code);
            const targetFace: FaceId =
              contextMenu.target.face ??
              (piece?.isEndCap
                ? piece.endKey === 'c2'
                  ? 'cap_c2'
                  : 'cap_c1'
                : piece?.faceHitZones?.[0]?.face ?? 'top');
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between bg-[#141f30] px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-sky-500/25 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                      {code}
                    </span>
                    <span className="max-w-[130px] truncate font-semibold">
                      {piece?.name ?? `Mảnh ${code}`}
                    </span>
                  </div>
                  {piece && (
                    <span className="font-mono text-[10px] text-sky-300">
                      {Math.round(piece.widthMm)}×{Math.round(piece.heightMm)}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 p-1.5">
                  {/* Filtered Phase 8 Quick-Add (strictly REDUCER_ALLOWED_FACE_FEATURES) */}
                  {(isFeatureAllowed('rect') || isFeatureAllowed('round')) && (
                    <div className="rounded-lg border border-[#1f2e44] bg-[#0c1320] p-1">
                      <div className="mb-1 flex items-center justify-between px-1">
                        <span className="text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                          Lỗ &amp; Cổ trích
                        </span>
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                          {FACE_SHORT_LABELS[targetFace]}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {isFeatureAllowed('rect') && (
                          <button
                            id="ctx-red-add-rect"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature(targetFace, 'rect');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-medium text-sky-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/18 hover:text-white"
                          >
                            + Vuông
                          </button>
                        )}
                        {isFeatureAllowed('round') && (
                          <button
                            id="ctx-red-add-round"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature(targetFace, 'round');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-medium text-sky-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/18 hover:text-white"
                          >
                            + Tròn
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {(isFeatureAllowed('inspection_hatch') ||
                    isFeatureAllowed('access_door') ||
                    isFeatureAllowed('hanging_lug')) && (
                    <div className="rounded-lg border border-[#1f2e44] bg-[#0c1320] p-1">
                      <div className="mb-1 px-1 text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                        Phụ kiện gắn mặt
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {isFeatureAllowed('inspection_hatch') && (
                          <button
                            id="ctx-red-add-hatch"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature(targetFace, 'inspection_hatch');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-1 py-1 text-center text-[10px] font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/15 hover:text-white"
                          >
                            Nắp thăm
                          </button>
                        )}
                        {isFeatureAllowed('access_door') && (
                          <button
                            id="ctx-red-add-door"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature(targetFace, 'access_door');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-1 py-1 text-center text-[10px] font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/15 hover:text-white"
                          >
                            Cửa thăm
                          </button>
                        )}
                        {isFeatureAllowed('hanging_lug') && (
                          <button
                            id="ctx-red-add-lug"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature(targetFace, 'hanging_lug');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1 py-1 text-center text-[10px] font-medium text-emerald-200 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20 hover:text-white"
                          >
                            Tai treo
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {isFeatureAllowed('tie_rod') && (
                    <div className="rounded-lg border border-[#1f2e44] bg-[#0c1320] p-1">
                      <div className="mb-1 px-1 text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                        Gia cường
                      </div>
                      <button
                        id="ctx-red-add-tie-rod"
                        type="button"
                        onClick={() => {
                          onAddFaceFeature(targetFace, 'tie_rod');
                          onCloseContextMenu();
                        }}
                        className="w-full rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-center text-[10.5px] font-medium text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 hover:text-white"
                      >
                        + Tyren tăng cứng (M10 / M12)
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onFocusPiece(code);
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-[#1a283d] hover:text-white"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-sky-400" />
                    <span>Phóng to mảnh này</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'piece', partCode: code, face: targetFace });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-[#1a283d] hover:text-white"
                  >
                    <Sliders className="h-3.5 w-3.5 text-sky-400" />
                    <span>Xem chi tiết mảnh</span>
                  </button>
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenInspector({ kind: 'end', endKey: 'c1' });
                        onCloseContextMenu();
                      }}
                      className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-[10.5px] font-medium text-sky-200 hover:border-sky-400/50"
                    >
                      Đổi Kết nối 1
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenInspector({ kind: 'end', endKey: 'c2' });
                        onCloseContextMenu();
                      }}
                      className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-[10.5px] font-medium text-sky-200 hover:border-sky-400/50"
                    >
                      Đổi Kết nối 2
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'end' && (() => {
            const ek = contextMenu.target.endKey;
            const conn = config[ek];
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between bg-[#141f30] px-3 py-2 font-semibold">
                  <span>{END_DIRECTION_LABELS[ek]}</span>
                  <span className="font-mono text-[10.5px] text-sky-300">
                    {END_CONNECTION_SHORT_LABELS[conn.type]}
                  </span>
                </div>
                <div className="space-y-1 p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'end', endKey: ek });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg bg-sky-500/18 px-2 py-1.5 text-left font-semibold text-sky-100 hover:bg-sky-500/28"
                  >
                    <Sliders className="h-3.5 w-3.5 text-sky-400" />
                    <span>Chỉnh 9 loại đầu kết nối</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyEndToBoth(ek);
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-[#1a283d]"
                  >
                    <Copy className="h-3.5 w-3.5 text-sky-400" />
                    <span>Áp dụng cho cả 2 đầu</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'seam' && (() => {
            const cid = contextMenu.target.cornerId;
            const seam = activeSeams.find((s) => s.cornerId === cid);
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="bg-[#141f30] px-3 py-2 font-semibold">
                  Mí ghép {CORNER_SHORT_LABELS[cid]}
                </div>
                <div className="space-y-1 p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateCornerSeam(cid, { inverted: !config.seamOverrides[cid]?.inverted });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-slate-200 hover:bg-[#1a283d]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
                    <span>Đảo mí kép ↔ mí đơn góc này</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'seam', cornerId: cid });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg bg-sky-500/18 px-2 py-1.5 text-left font-semibold text-sky-100 hover:bg-sky-500/28"
                  >
                    <Sliders className="h-3.5 w-3.5 text-sky-400" />
                    <span>Chỉnh loại mí góc {CORNER_SHORT_LABELS[cid]}</span>
                  </button>
                  {seam && (
                    <div className="px-2 py-1 text-[10px] text-slate-400">{seam.autoReason}</div>
                  )}
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'feature' && (() => {
            const featureId = contextMenu.target.featureId;
            const feat = config.faceFeatures?.find((f) => f.id === featureId);
            const pill = feat ? formatFeaturePillLabel(feat) : { prefix: '', code: 'Phụ kiện mặt' };
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between gap-2 bg-[#141f30] px-3 py-2">
                  <span className="truncate font-semibold text-sky-200">{pill.code}</span>
                </div>
                <div className="space-y-1 p-1.5">
                  <button
                    id="ctx-red-feature-edit"
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'feature', featureId });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sky-200 hover:bg-sky-500/18 hover:text-white"
                  >
                    <Sliders className="h-3.5 w-3.5 text-sky-400" />
                    <span>Chỉnh thông số</span>
                  </button>
                  <button
                    id="ctx-red-feature-delete"
                    type="button"
                    onClick={() => {
                      onDeleteFaceFeature(featureId);
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-red-300 hover:bg-red-500/18 hover:text-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    <span>Xóa</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 2. Inspector Content (Docked inside RightInspectorDock when renderMode='inspector-dock-body', or legacy floating card) */}
      {renderMode !== 'context-menu-only' && (renderMode === 'inspector-dock-body' ? Boolean(selection) : inspectorOpen && Boolean(selection)) && selection && (
        <div
          id={renderMode === 'inspector-dock-body' ? 'dock-inspector-content' : 'floating-inspector-card'}
          className={
            renderMode === 'inspector-dock-body'
              ? 'space-y-3 text-xs text-slate-100'
              : `cad-scroll fixed right-3 top-14 z-40 max-h-[calc(100vh-84px)] overflow-y-auto rounded-xl border border-[#2c3f5a] bg-[#0f1622]/96 text-xs text-slate-100 shadow-2xl backdrop-blur-md ${
                  selection.kind === 'feature' ? 'w-[328px]' : 'w-[310px]'
                }`
          }
        >
          {/* Legacy Floating Header (omitted in Dock mode because RightInspectorDock owns the unified header) */}
          {renderMode !== 'inspector-dock-body' && (
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#1e2c40] bg-[#131d2d] px-3 py-2">
              <span className="truncate font-semibold text-sky-200">
                {selection.kind === 'end'
                  ? END_DIRECTION_LABELS[selection.endKey]
                  : selection.kind === 'seam'
                    ? `Mí ghép ${CORNER_SHORT_LABELS[selection.cornerId]}`
                    : selection.kind === 'piece'
                      ? `Chi tiết mảnh ${selection.partCode}`
                      : selection.kind === 'feature'
                        ? (() => {
                            const feat = config.faceFeatures?.find((f) => f.id === selection.featureId);
                            return feat ? formatFeaturePillLabel(feat).code : 'Phụ kiện mặt';
                          })()
                        : 'Thông số đối tượng'}
              </span>
              <button
                type="button"
                onClick={onCloseInspector}
                aria-label="Đóng thẻ chỉnh nhanh"
                className="rounded p-0.5 text-slate-400 hover:bg-[#223149] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className={renderMode === 'inspector-dock-body' ? 'space-y-3' : 'space-y-3 p-3'}>
            {/* Feature Inspector (Selective Phase 8 on Reducer) */}
            {selection.kind === 'feature' && (() => {
              const feat = config.faceFeatures?.find((f) => f.id === selection.featureId);
              if (!feat) {
                return <p className="text-slate-400">Phụ kiện và lỗ trổ này không còn tồn tại.</p>;
              }
              return (
                <FaceFeatureInspector
                  feature={feat}
                  config={featureBridgeConfig}
                  host={featureHost}
                  dragSnapStep={dragSnapStep}
                  onChangeDragSnapStep={onChangeDragSnapStep}
                  onUpdateFeature={onUpdateFaceFeature}
                  onAddFeatureBatch={onAddFeatureBatch}
                  onReplaceCategoryFeatures={onReplaceCategoryFeatures}
                  onUpdateCategoryFeatures={onUpdateCategoryFeatures}
                  onAddSingleFeature={onAddFaceFeature}
                  onDeleteFeature={onDeleteFaceFeature}
                />
              );
            })()}

            {/* Piece Inspector */}
            {selection.kind === 'piece' && (() => {
              const p = flatPatternDoc.pieces.find((it) => it.partCode === selection.partCode);
              if (!p) return <p className="text-slate-400">Không tìm thấy mảnh.</p>;
              const targetFace: FaceId =
                selection.face ??
                (p.isEndCap
                  ? p.endKey === 'c2'
                    ? 'cap_c2'
                    : 'cap_c1'
                  : p.faceHitZones?.[0]?.face ?? 'top');
              return (
                <div className="space-y-2.5">
                  <div className="rounded-lg border border-[#223045] bg-[#141d2b] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{p.name}</span>
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                        {p.partCode}
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Khung bao phôi:</span>
                        <span className="font-mono font-semibold">
                          {Math.round(p.widthMm)} × {Math.round(p.heightMm)} mm
                        </span>
                      </div>
                      {(p.cutoutCount ?? 0) > 0 && p.cutoutAreaM2 !== undefined ? (
                        <div className="flex justify-between text-amber-300/90">
                          <span>Trừ lỗ khoét ({p.cutoutCount ?? 0}):</span>
                          <span className="font-mono">−{p.cutoutAreaM2.toFixed(3)} m²</span>
                        </div>
                      ) : null}
                      <div className="flex justify-between">
                        <span className="text-slate-400">Diện tích thực:</span>
                        <span className="font-mono font-semibold text-sky-300">
                          {p.areaM2.toFixed(3)} m²
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Số đường chấn:</span>
                        <span className="font-mono">{p.bendCount}</span>
                      </div>
                    </div>
                  </div>

                  {/* Quick-Add Filtered Phase 8 Features on this face */}
                  <div className="space-y-1.5 rounded-lg border border-[#223045] bg-[#111927] p-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold tracking-wider text-slate-400 uppercase">
                        Thêm lên mặt
                      </span>
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-bold text-sky-200">
                        {FACE_SHORT_LABELS[targetFace]}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => onAddFaceFeature(targetFace, 'rect')}
                        className="rounded border border-[#243248] bg-[#141f30] py-1 text-[10.5px] font-medium text-sky-200 hover:border-sky-400/60"
                      >
                        + Lỗ vuông
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddFaceFeature(targetFace, 'round')}
                        className="rounded border border-[#243248] bg-[#141f30] py-1 text-[10.5px] font-medium text-sky-200 hover:border-sky-400/60"
                      >
                        + Lỗ tròn
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => onAddFaceFeature(targetFace, 'inspection_hatch')}
                        className="rounded border border-[#243248] bg-[#141f30] py-1 text-[10px] font-medium text-slate-200 hover:border-sky-400/60"
                      >
                        Nắp thăm
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddFaceFeature(targetFace, 'access_door')}
                        className="rounded border border-[#243248] bg-[#141f30] py-1 text-[10px] font-medium text-slate-200 hover:border-sky-400/60"
                      >
                        Cửa thăm
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddFaceFeature(targetFace, 'hanging_lug')}
                        className="rounded border border-emerald-500/30 bg-emerald-500/10 py-1 text-[10px] font-medium text-emerald-200 hover:border-emerald-400/60"
                      >
                        Tai treo
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddFaceFeature(targetFace, 'tie_rod')}
                      className="w-full rounded border border-amber-500/30 bg-amber-500/10 py-1 text-[10.5px] font-medium text-amber-200 hover:border-amber-400/60"
                    >
                      + Tyren tăng cứng (M10 / M12)
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onFocusPiece(p.partCode)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 py-1.5 text-xs font-semibold text-sky-100 hover:bg-sky-500/25"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>Phóng to mảnh {p.partCode}</span>
                  </button>
                </div>
              );
            })()}

            {/* End Connection Inspector (All 9 core connection types!) */}
            {selection.kind === 'end' && (() => {
              const ek = selection.endKey;
              const conn = config[ek];
              const dimsTxt = ek === 'c1' ? `${config.A} × ${config.B}` : `${config.C} × ${config.D}`;
              const hasEndCapOverlap =
                conn.type === 'end_cap' &&
                WALL_ORDER_UI.some((w) => getEndCapEdgeSeam(conn, w) === 'weld_overlap');

              return (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between rounded-lg bg-[#141d2b] px-2.5 py-1.5">
                    <span className="text-[11px] text-slate-400">Tiết diện {END_LABELS[ek]}:</span>
                    <span className="font-mono text-xs font-bold text-sky-300">
                      {dimsTxt} mm (+{getEndAllowanceMm(conn)})
                    </span>
                  </div>

                  {/* Integral 6 types */}
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold text-slate-400 uppercase">
                      Bích liền thân
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {INTEGRAL_END_OPTIONS.map((opt) => (
                        <button
                          key={opt.type}
                          id={`insp-red-conn-${ek}-${opt.type}`}
                          type="button"
                          onClick={() => selectEndType(ek, opt.type)}
                          className={`flex items-center justify-between rounded border px-2 py-1.5 text-left transition-colors ${
                            conn.type === opt.type
                              ? 'border-sky-500/65 bg-sky-500/22 text-sky-100'
                              : 'border-[#232f42] bg-[#141b26] text-slate-300 hover:border-[#344662]'
                          }`}
                        >
                          <span className="truncate text-[10.5px] font-semibold">{opt.label}</span>
                          <span className="font-mono text-[9.5px] text-slate-400">{opt.badge}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Detached 3 types (auto-enables Mặt chuyển vuông on sloped faces!) */}
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold text-slate-400 uppercase">
                      Bích rời (tự bật đoạn chuyển vuông)
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {DETACHED_END_OPTIONS.map((opt) => (
                        <button
                          key={opt.type}
                          id={`insp-red-conn-${ek}-${opt.type}`}
                          type="button"
                          onClick={() => selectEndType(ek, opt.type)}
                          className={`rounded border px-1 py-1.5 text-center transition-colors ${
                            conn.type === opt.type
                              ? 'border-sky-500/65 bg-sky-500/22 text-sky-100'
                              : 'border-[#232f42] bg-[#141b26] text-slate-300 hover:border-[#344662]'
                          }`}
                        >
                          <div className="truncate text-[10px] font-semibold">{opt.label}</div>
                          <div className="font-mono text-[9px] text-slate-400">{opt.badge}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sub-options per end type */}
                  {conn.type === 'tdc_tdf' && (
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#232e40] bg-[#141b26] px-2.5 py-2">
                      <span className="text-[11px] font-medium text-slate-200">
                        Dấu lõm V phân biệt đầu
                      </span>
                      <input
                        type="checkbox"
                        checked={conn.showEndIndent}
                        onChange={(e) => onUpdateEndConnection(ek, { showEndIndent: e.target.checked })}
                        className="h-3.5 w-3.5 accent-sky-500"
                      />
                    </label>
                  )}

                  {conn.type === 'bich_v_out' && (
                    <div className="space-y-2 rounded-lg border border-[#232e40] bg-[#141b26] p-2">
                      <div className="grid grid-cols-4 gap-1">
                        {BICH_V_SPECS.map((sp: BichVSpec) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichVSpec: sp })}
                            className={`rounded border py-1 font-mono text-[10px] font-semibold ${
                              conn.bichVSpec === sp
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {sp.replace('x', '×')}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_V_THICKNESSES.map((th: BichVThickness) => (
                          <button
                            key={th}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichVThickness: th })}
                            className={`rounded border py-1 font-mono text-[10.5px] font-semibold ${
                              conn.bichVThickness === th
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {th} mm
                          </button>
                        ))}
                      </div>
                      {conn.bichVSpec !== 'V80x30' && (
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichVOutStyle: 'standard' })}
                            className={`rounded border py-1 text-[10.5px] font-semibold ${
                              conn.bichVOutStyle === 'standard'
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            Ống thường (+8)
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichVOutStyle: 'ei' })}
                            className={`rounded border py-1 text-[10.5px] font-semibold ${
                              conn.bichVOutStyle === 'ei'
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            Ống EI (+0)
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {conn.type === 'bich_v_in' && (
                    <div className="space-y-2 rounded-lg border border-[#232e40] bg-[#141b26] p-2">
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_V_IN_SPECS.map((sp: BichVSpec) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichVSpec: sp })}
                            className={`rounded border py-1 font-mono text-[10px] font-semibold ${
                              conn.bichVSpec === sp
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {sp.replace('x', '×')}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_V_THICKNESSES.map((th: BichVThickness) => (
                          <button
                            key={th}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichVThickness: th })}
                            className={`rounded border py-1 font-mono text-[10.5px] font-semibold ${
                              conn.bichVThickness === th
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {th} mm
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {conn.type === 'bich_u' && (
                    <div className="space-y-2 rounded-lg border border-[#232e40] bg-[#141b26] p-2">
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_U_THICKNESSES.map((th: BichUThickness) => (
                          <button
                            key={th}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { bichUThickness: th })}
                            className={`rounded border py-1 font-mono text-[10.5px] font-semibold ${
                              conn.bichUThickness === th
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {th} mm
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <div className="mb-0.5 text-[10px] text-slate-400">Cánh ôm (mm)</div>
                          <NumericDraftInput
                            id={`insp-red-bichu-wrap-${ek}`}
                            value={conn.bichUWrapLeg}
                            min={15}
                            max={80}
                            step={5}
                            onCommit={(v) => onUpdateEndConnection(ek, { bichUWrapLeg: v })}
                            className="w-full rounded bg-[#0e141d] px-1.5 py-1 text-center font-mono text-xs text-slate-100 ring-1 ring-[#243043]"
                          />
                        </div>
                        <div>
                          <div className="mb-0.5 text-[10px] text-slate-400">Mặt bích (mm)</div>
                          <NumericDraftInput
                            id={`insp-red-bichu-face-${ek}`}
                            value={conn.bichUFlangeFace}
                            min={20}
                            max={100}
                            step={5}
                            onCommit={(v) => onUpdateEndConnection(ek, { bichUFlangeFace: v })}
                            className="w-full rounded bg-[#0e141d] px-1.5 py-1 text-center font-mono text-xs text-slate-100 ring-1 ring-[#243043]"
                          />
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Gờ ngoài cố định: <strong className="text-sky-300">{BICH_U_OUTER_LIP_MM} mm</strong>
                      </div>
                    </div>
                  )}

                  {conn.type === 'plain' && (
                    <div className="space-y-1.5 rounded-lg border border-[#232e40] bg-[#141b26] p-2">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="text-slate-300">Đoạn để thẳng (mm)</span>
                        <NumericDraftInput
                          id={`insp-red-plain-ext-${ek}`}
                          value={conn.plainExtensionMm}
                          min={0}
                          max={300}
                          step={10}
                          onCommit={(v) => onUpdateEndConnection(ek, { plainExtensionMm: v })}
                          className="w-16 rounded bg-[#0e141d] px-1.5 py-0.5 text-center font-mono text-xs text-sky-200 ring-1 ring-[#243043]"
                        />
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {PLAIN_EXT_PRESETS.map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { plainExtensionMm: v })}
                            className={`rounded border py-0.5 font-mono text-[10px] ${
                              conn.plainExtensionMm === v
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {v === 0 ? '0' : `+${v}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {conn.type === 'be_chan' && (
                    <div className="space-y-2 rounded-lg border border-[#232e40] bg-[#141b26] p-2">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="text-slate-300">Chiều rộng F (mm)</span>
                        <NumericDraftInput
                          id={`insp-red-bechan-f-${ek}`}
                          value={conn.beChanWidth}
                          min={5}
                          max={100}
                          step={5}
                          onCommit={(v) => onUpdateEndConnection(ek, { beChanWidth: v })}
                          className="w-14 rounded bg-[#0e141d] px-1.5 py-0.5 text-center font-mono text-xs text-sky-200 ring-1 ring-[#243043]"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {BE_CHAN_PRESETS.map((pr) => (
                          <button
                            key={pr.id}
                            type="button"
                            onClick={() => onUpdateEndConnection(ek, { beChanEdges: { ...pr.edges } })}
                            className="rounded border border-[#243043] bg-[#0e141d] px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:border-sky-400/50"
                          >
                            {pr.label}
                          </button>
                        ))}
                      </div>
                      {WALL_ORDER_UI.map((w: WallId) => (
                        <div key={w} className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="w-10 font-semibold text-slate-300">{WALL_LABELS[w]}</span>
                          <div className="grid flex-1 grid-cols-3 gap-1">
                            {(['in', 'out', 'straight'] as BeChanEdgeMode[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  onUpdateEndConnection(ek, {
                                    beChanEdges: { ...conn.beChanEdges, [w]: m },
                                  })
                                }
                                className={`rounded py-0.5 text-[9.5px] ${
                                  conn.beChanEdges[w] === m
                                    ? 'bg-sky-500/25 text-sky-200'
                                    : 'bg-[#0e141d] text-slate-400'
                                }`}
                              >
                                {BE_CHAN_MODE_LABELS[m]}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {conn.type === 'lcct' && (
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#232e40] bg-[#141b26] px-2.5 py-2">
                      <span className="text-[11px] font-medium text-slate-200">
                        Hiển thị khung lưới LCCT
                      </span>
                      <input
                        type="checkbox"
                        checked={conn.showLcctMesh}
                        onChange={(e) => onUpdateEndConnection(ek, { showLcctMesh: e.target.checked })}
                        className="h-3.5 w-3.5 accent-sky-500"
                      />
                    </label>
                  )}

                  {conn.type === 'end_cap' && (
                    <div className="space-y-2 rounded-lg border border-[#232e40] bg-[#141b26] p-2">
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { tp: 'pittsburgh', lb: 'Mí gò' },
                            { tp: 'weld_overlap', lb: 'Hàn chập' },
                            { tp: 'weld_butt', lb: 'Đấu đầu' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.tp}
                            type="button"
                            onClick={() =>
                              onUpdateEndConnection(ek, {
                                endCapSeamType: opt.tp,
                                endCapEdgeSeams: {},
                              })
                            }
                            className={`rounded border py-1 text-[10px] font-semibold ${
                              conn.endCapSeamType === opt.tp
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                                : 'border-[#243043] bg-[#0e141d] text-slate-400'
                            }`}
                          >
                            {opt.lb}
                          </button>
                        ))}
                      </div>
                      {hasEndCapOverlap && (
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-400">Hàn chập bịt (mm):</span>
                          <NumericDraftInput
                            id={`insp-red-endcap-lap-${ek}`}
                            value={conn.endCapWeldOverlapWidth}
                            min={7}
                            max={25}
                            step={1}
                            onCommit={(v) =>
                              onUpdateEndConnection(ek, { endCapWeldOverlapWidth: v })
                            }
                            className="w-14 rounded bg-[#0e141d] px-1 py-0.5 text-center font-mono text-amber-300"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded bg-[#0d131d] px-2 py-1.5 text-[10px] leading-snug text-slate-400">
                    {getEndNotchSummary(conn)}
                  </div>

                  <button
                    type="button"
                    onClick={() => onApplyEndToBoth(ek)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#26354d] bg-[#151e2c] py-1.5 text-[11px] font-semibold text-sky-200 hover:border-sky-400/50 hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Áp dụng kiểu này cho cả 2 đầu</span>
                  </button>
                </div>
              );
            })()}

            {/* Corner Seam Inspector */}
            {selection.kind === 'seam' && (() => {
              const cid = selection.cornerId;
              const seam = activeSeams.find((s) => s.cornerId === cid);
              if (!seam) return <p className="text-slate-400">Góc này đang chấn 90° liền mảnh.</p>;
              const fInfo = getWallSeamAllowance(seam, seam.femaleWall);
              const mInfo = getWallSeamAllowance(seam, seam.maleWall);

              return (
                <div className="space-y-2.5">
                  <div className="rounded-lg border border-[#223044] bg-[#141d2b] p-2 text-[10.5px]">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Mặt nhận Mí kép / Chập:</span>
                      <span className="font-semibold text-red-300">
                        {WALL_LABELS[seam.femaleWall]} ({fInfo.shortDim})
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <span className="text-slate-400">Mặt nhận Mí đơn:</span>
                      <span className="font-semibold text-sky-300">
                        {WALL_LABELS[seam.maleWall]} ({mInfo.shortDim})
                      </span>
                    </div>
                    <div className="mt-1.5 border-t border-[#1f2d42] pt-1.5 text-[10px] text-slate-400">
                      {seam.autoReason}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'pittsburgh', label: 'Mí gò' },
                        { id: 'weld_overlap', label: 'Hàn chập' },
                        { id: 'weld_butt', label: 'Đấu đầu' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateCornerSeam(cid, { seamType: opt.id })}
                        className={`rounded border py-1.5 text-[10.5px] font-semibold ${
                          seam.seamType === opt.id
                            ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                            : 'border-[#243043] bg-[#141b26] text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {seam.seamType === 'weld_overlap' && (
                    <div className="flex items-center justify-between rounded-lg bg-[#141b26] px-2.5 py-1.5">
                      <span className="text-[10.5px] text-slate-300">Độ rộng hàn chập (mm)</span>
                      <NumericDraftInput
                        id={`insp-red-seam-lap-${cid}`}
                        value={seam.weldOverlapWidth}
                        min={7}
                        max={25}
                        step={1}
                        onCommit={(v) => onUpdateCornerSeam(cid, { weldOverlapWidth: v })}
                        className="w-14 rounded bg-[#0e141d] px-1 py-0.5 text-center font-mono text-amber-300"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCornerSeam(cid, { inverted: !config.seamOverrides[cid]?.inverted })
                      }
                      className="flex items-center justify-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 py-1.5 text-[11px] font-semibold text-sky-100 hover:bg-sky-500/25"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Đảo mí góc này</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResetCornerOverrides}
                      className="flex items-center justify-center gap-1 rounded-lg border border-[#26354d] bg-[#151e2c] py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Mặc định tự động</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
}
