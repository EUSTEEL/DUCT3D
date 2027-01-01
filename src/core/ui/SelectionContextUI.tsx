import { useEffect, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Circle,
  Copy,
  Crosshair,
  GitBranch,
  Layers,
  Lock,
  RotateCcw,
  Scissors,
  Sliders,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  calculateBlankAnalysis,
  CORNER_SHORT_LABELS,
  END_DIRECTION_LABELS,
  END_LABELS,
  resolveActiveSeams,
  WALL_LABELS,
} from '../rules/ductRules';
import {
  BE_CHAN_MODE_LABELS,
  BE_CHAN_PRESETS,
  BICH_U_OUTER_LIP_MM,
  END_CONNECTION_SHORT_LABELS,
  getEndAllowanceMm,
  getEndCapEdgeSeam,
  getEndNotchSummary,
} from '../rules/endConnectionRules';
import {
  FACE_LABELS,
  FACE_SHORT_LABELS,
  FOLD_EDGE_DEFS,
  isBodyEdge,
  resolveFoldGraph,
  validateSetEdgeToBend,
} from '../foldGraph/foldGraph';
import type {
  BeChanEdgeMode,
  BichUThickness,
  BichVSpec,
  BichVThickness,
  ContextMenuState,
  CornerId,
  DuctConfig,
  EdgeJoinMode,
  EndConnectionConfig,
  EndConnectionType,
  FaceId,
  FoldEdgeId,
  SeamType,
  SelectionTarget,
  WallId,
  WorkshopSettings,
} from '../types/duct';
import {
  BICH_U_THICKNESSES,
  BICH_V_IN_SPECS,
  BICH_V_SPECS,
  BICH_V_THICKNESSES,
} from '../types/duct';
import type { FlatPatternDocument } from '../types/flatPattern2d';
import { NumericDraftInput } from './NumericDraftInput';

type AddFaceFeatureKind =
  | 'rect'
  | 'round'
  | 'inspection_hatch'
  | 'access_door'
  | 'threaded_nipple'
  | 'hanging_lug'
  | 'tie_rod'
  | 'inner_v_stiffener'
  | 'outer_v_frame';

function formatFeatureSummary(
  feat: NonNullable<DuctConfig['faceFeatures']>[number] | undefined
): { badge: string; title: string; subtitle: string } {
  if (!feat) {
    return { badge: 'Phụ kiện', title: 'Lỗ trổ / Phụ kiện mặt', subtitle: '' };
  }
  const faceShort = FACE_SHORT_LABELS[feat.face];
  const cat = feat.featureCategory ?? 'hole_collar';
  if (cat === 'inspection_hatch') {
    return {
      badge: `Mặt ${faceShort}`,
      title: `Nắp thăm ${Math.round(feat.rectWidthMm)}×${Math.round(feat.rectLengthMm)}`,
      subtitle: 'Hộp 30 • Tai chuồn',
    };
  }
  if (cat === 'access_door') {
    const isEI = feat.accessDoorVariant === 'ei_fire';
    return {
      badge: `Mặt ${faceShort}`,
      title: `${isEI ? 'Cửa thăm EI' : 'Cửa thăm tôn'} ${Math.round(feat.rectWidthMm)}×${Math.round(feat.rectLengthMm)}`,
      subtitle: 'Lắp chìm',
    };
  }
  if (cat === 'threaded_nipple') {
    return {
      badge: `Mặt ${faceShort}`,
      title: `Ống ren chờ D${Math.round(feat.diameterMm)}`,
      subtitle: `L${Math.round(feat.nippleLengthMm ?? 50)}`,
    };
  }
  if (cat === 'hanging_lug') {
    const style = feat.lugStyle === 'u_bracket' ? 'U' : 'V';
    const w = Math.round(feat.lugWidthMm ?? 50);
    const b = Math.round(feat.lugBaseLegMm ?? 50);
    return {
      badge: `Mặt ${faceShort}`,
      title: `Tai treo ${style} ${w}×${b}`,
      subtitle: `D${feat.lugHoleDiameterMm ?? 12} • Không khoét`,
    };
  }
  if (cat === 'tie_rod') {
    const sz = feat.tieRodSize ?? 'M10';
    const holeD = sz === 'M12' ? 14 : 12;
    const axLbl = feat.tieRodAxis === 'horizontal' ? 'Trái ↔ Phải' : 'Trên ↔ Dưới';
    return {
      badge: axLbl,
      title: `Tyren tăng cứng ${sz}`,
      subtitle: `2 lỗ Ø${holeD} • Nhô 5 mm`,
    };
  }
  if (cat === 'inner_v_stiffener') {
    const sp = (feat.stiffenerVSpec ?? 'V30x30').replace('x', '×');
    const tv = feat.stiffenerVThicknessMm ?? 2;
    return {
      badge: `Mặt ${faceShort}`,
      title: `Thanh V trong ${sp}`,
      subtitle: `Dày ${tv} mm • Không khoét`,
    };
  }
  if (cat === 'outer_v_frame') {
    const sp = (feat.stiffenerVSpec ?? 'V30x30').replace('x', '×');
    const tv = feat.stiffenerVThicknessMm ?? 2;
    const sub = feat.outerVFrameTieRodEnabled
      ? `Dày ${tv} mm • ${feat.outerVFrameTieRodCount ?? 2}× ${feat.tieRodSize ?? 'M10'}`
      : `Dày ${tv} mm • Bọc 4 mặt ngoài`;
    return {
      badge: '4 mặt ngoài',
      title: `Khung V ngoài ${sp}`,
      subtitle: sub,
    };
  }
  const shapeText =
    feat.holeType === 'round'
      ? `Tròn Ø${Math.round(feat.diameterMm)}`
      : feat.holeType === 'oval'
        ? `Elip D${Math.round(feat.diameterMm)}`
        : `Vuông ${Math.round(feat.rectWidthMm)}×${Math.round(feat.rectLengthMm)}`;
  const attText =
    feat.attachmentType === 'straight_collar'
      ? `Cổ L${Math.round(feat.collarLengthMm)}`
      : 'Chỉ trổ lỗ';
  return {
    badge: `Mặt ${faceShort}`,
    title: shapeText,
    subtitle: attText,
  };
}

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

const ALL_END_OPTIONS = [...INTEGRAL_END_OPTIONS, ...DETACHED_END_OPTIONS];
const PLAIN_EXT_PRESETS = [0, 20, 30, 40, 50] as const;
const WALL_ORDER: WallId[] = ['top', 'bottom', 'left', 'right'];

export interface SelectionContextUIProps {
  config: DuctConfig;
  workshopSettings: WorkshopSettings;
  flatPatternDoc: FlatPatternDocument;
  selection: SelectionTarget;
  inspectorOpen: boolean;
  contextMenu: ContextMenuState | null;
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
  onSetEdgeMode: (edgeId: FoldEdgeId, nextMode: EdgeJoinMode) => void;
  onSwapEdgeMerge: (mergeEdgeId: FoldEdgeId, splitEdgeId: FoldEdgeId) => void;
  onPatchConfig: (patch: Partial<DuctConfig>) => void;
  onAddFaceFeature?: (face: FaceId, kind: AddFaceFeatureKind) => void;
  onDeleteFaceFeature?: (featureId: string) => void;
  /** Optional capability allowlist — when omitted, all 9 straight-duct feature kinds are shown */
  allowedFeatureKinds?: readonly AddFaceFeatureKind[];
  renderFeatureInspector?: (featureId: string) => ReactNode;
  /** 'both' (legacy floating card) | 'context-menu-only' (fixed menu + Esc) | 'inspector-dock-body' (embedded in RightInspectorDock) */
  renderMode?: 'both' | 'context-menu-only' | 'inspector-dock-body';
}

export function SelectionContextUI(props: SelectionContextUIProps) {
  const {
    selection,
    inspectorOpen,
    contextMenu,
    onCloseContextMenu,
    onSelectTarget,
    onCloseInspector,
    renderMode = 'both',
  } = props;

  // Close ContextMenu -> Right Inspector Dock -> Selection cleanly on Esc key (once, from context-menu / both layer)
  useEffect(() => {
    if (renderMode === 'inspector-dock-body') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (contextMenu) {
        onCloseContextMenu();
      } else if (inspectorOpen) {
        onCloseInspector();
      } else if (selection) {
        onSelectTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [renderMode, contextMenu, inspectorOpen, selection, onCloseContextMenu, onCloseInspector, onSelectTarget]);

  // Skip heavy fold-graph / seam / blank calculations while nothing in this mode needs rendering
  if (renderMode === 'context-menu-only') {
    if (!contextMenu) return null;
  } else if (renderMode === 'inspector-dock-body') {
    if (!selection) return null;
  } else {
    if (!contextMenu && !(inspectorOpen && selection)) {
      return null;
    }
  }

  return <SelectionContextUIBody {...props} renderMode={renderMode} />;
}

function SelectionContextUIBody({
  config,
  workshopSettings,
  flatPatternDoc,
  selection,
  inspectorOpen,
  contextMenu,
  onCloseContextMenu,
  onSelectTarget,
  onOpenInspector,
  onCloseInspector,
  onFocusPiece,
  onUpdateEndConnection,
  onApplyEndToBoth,
  onUpdateCornerSeam,
  onResetCornerOverrides,
  onSetEdgeMode,
  onSwapEdgeMerge,
  onPatchConfig,
  onAddFaceFeature,
  onDeleteFaceFeature,
  allowedFeatureKinds,
  renderFeatureInspector,
  renderMode = 'both',
}: SelectionContextUIProps) {
  const isFeatureAllowed = (k: AddFaceFeatureKind): boolean =>
    !allowedFeatureKinds || allowedFeatureKinds.includes(k);

  // Dismiss ContextMenu on any outside pointerdown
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

  const foldGraph = resolveFoldGraph(config);
  const activeSeams = resolveActiveSeams(config);
  const blankPieces = calculateBlankAnalysis(config, workshopSettings, flatPatternDoc);

  const selectEndType = (endKey: 'c1' | 'c2', type: EndConnectionType) => {
    const cur = config[endKey];
    if (type === 'bich_v_in' && cur.bichVSpec === 'V80x30') {
      onUpdateEndConnection(endKey, { type, bichVSpec: 'V40x40' });
    } else {
      onUpdateEndConnection(endKey, { type });
    }
  };

  // Clamp context menu coordinates inside current browser viewport
  const menuW = 286;
  const menuH = 480;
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
          className="cad-scroll fixed z-50 max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-[#2d405c] bg-[#0f1724]/98 text-xs text-slate-100 shadow-2xl backdrop-blur-md"
          onContextMenu={(e) => e.preventDefault()}
        >
          {contextMenu.target.kind === 'piece' && (() => {
            const code = contextMenu.target.partCode;
            const piece = blankPieces.find((p) => p.partCode === code);
            const targetFace: FaceId =
              contextMenu.target.face ??
              (piece?.isEndCap
                ? piece.endKey === 'c2'
                  ? 'cap_c2'
                  : 'cap_c1'
                : piece?.walls?.[0] ?? 'top');
            const pieceSeams =
              piece && !piece.isEndCap
                ? activeSeams.filter(
                    (s) =>
                      piece.walls.includes(s.femaleWall) || piece.walls.includes(s.maleWall)
                  )
                : [];
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between bg-[#141f30] px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-sky-500/25 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                      {code}
                    </span>
                    <span className="max-w-[140px] truncate font-semibold text-slate-100">
                      {piece?.name ?? `Mảnh ${code}`}
                    </span>
                  </div>
                  {piece && (
                    <span className="font-mono text-[10px] text-sky-300">
                      {piece.developedWidth}×{piece.blankLength}
                    </span>
                  )}
                </div>

                <div className="space-y-1 p-1.5">
                  {(isFeatureAllowed('rect') || isFeatureAllowed('round')) && (
                    <div className="grid grid-cols-2 gap-1">
                      {isFeatureAllowed('rect') && (
                        <button
                          id="ctx-add-face-feature-rect"
                          type="button"
                          onClick={() => {
                            onAddFaceFeature?.(targetFace, 'rect');
                            onCloseContextMenu();
                          }}
                          className="flex items-center justify-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/12 px-2 py-1.5 text-[11px] font-semibold text-sky-100 transition-colors hover:border-sky-400/70 hover:bg-sky-500/24 hover:text-white"
                        >
                          <Square className="h-3 w-3 text-sky-400" />
                          <span>+ Vuông</span>
                        </button>
                      )}
                      {isFeatureAllowed('round') && (
                        <button
                          id="ctx-add-face-feature-round"
                          type="button"
                          onClick={() => {
                            onAddFaceFeature?.(targetFace, 'round');
                            onCloseContextMenu();
                          }}
                          className="flex items-center justify-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/12 px-2 py-1.5 text-[11px] font-semibold text-sky-100 transition-colors hover:border-sky-400/70 hover:bg-sky-500/24 hover:text-white"
                        >
                          <Circle className="h-3 w-3 text-sky-400" />
                          <span>+ Tròn</span>
                        </button>
                      )}
                    </div>
                  )}
                  {(isFeatureAllowed('inspection_hatch') ||
                    isFeatureAllowed('access_door') ||
                    isFeatureAllowed('threaded_nipple') ||
                    isFeatureAllowed('hanging_lug')) && (
                    <div className="rounded-lg border border-[#1f2e44] bg-[#0c1320] p-1">
                      <div className="mb-1 flex items-center justify-between px-1">
                        <span className="text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                          Phụ kiện gắn mặt
                        </span>
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                          {FACE_SHORT_LABELS[targetFace]}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {isFeatureAllowed('inspection_hatch') && (
                          <button
                            id="ctx-add-face-feature-hatch"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'inspection_hatch');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/15 hover:text-white"
                          >
                            Nắp thăm
                          </button>
                        )}
                        {isFeatureAllowed('access_door') && (
                          <button
                            id="ctx-add-face-feature-door"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'access_door');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/15 hover:text-white"
                          >
                            Cửa thăm
                          </button>
                        )}
                        {isFeatureAllowed('threaded_nipple') && (
                          <button
                            id="ctx-add-face-feature-nipple"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'threaded_nipple');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-[#243248] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-medium text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/15 hover:text-white"
                          >
                            Ống ren chờ
                          </button>
                        )}
                        {isFeatureAllowed('hanging_lug') && (
                          <button
                            id="ctx-add-face-feature-lug"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'hanging_lug');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-center text-[10.5px] font-medium text-emerald-200 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20 hover:text-white"
                          >
                            Tai treo
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {(isFeatureAllowed('tie_rod') ||
                    isFeatureAllowed('inner_v_stiffener') ||
                    isFeatureAllowed('outer_v_frame')) && (
                    <div className="rounded-lg border border-[#1f2e44] bg-[#0c1320] p-1">
                      <div className="mb-1 px-1 text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                        Gia cường
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {isFeatureAllowed('tie_rod') && (
                          <button
                            id="ctx-add-face-feature-tie-rod"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'tie_rod');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1 py-1 text-center text-[10px] font-medium text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 hover:text-white"
                          >
                            Tyren
                          </button>
                        )}
                        {isFeatureAllowed('inner_v_stiffener') && (
                          <button
                            id="ctx-add-face-feature-inner-v"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'inner_v_stiffener');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1 py-1 text-center text-[10px] font-medium text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 hover:text-white"
                          >
                            Thanh V trong
                          </button>
                        )}
                        {isFeatureAllowed('outer_v_frame') && (
                          <button
                            id="ctx-add-face-feature-outer-v"
                            type="button"
                            onClick={() => {
                              onAddFaceFeature?.(targetFace, 'outer_v_frame');
                              onCloseContextMenu();
                            }}
                            className="rounded border border-amber-500/30 bg-amber-500/10 px-1 py-1 text-center text-[10px] font-medium text-amber-200 transition-colors hover:border-amber-400/60 hover:bg-amber-500/20 hover:text-white"
                          >
                            Khung V ngoài
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <button
                    id="ctx-focus-piece"
                    type="button"
                    onClick={() => {
                      onSelectTarget({ kind: 'piece', partCode: code });
                      onFocusPiece(code);
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-medium text-sky-200 transition-colors hover:bg-sky-500/18 hover:text-white"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-sky-400" />
                    <span>Phóng to mảnh này</span>
                  </button>
                  <button
                    id="ctx-open-piece-inspector"
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'piece', partCode: code, face: targetFace });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-medium text-slate-200 transition-colors hover:bg-[#1c283b] hover:text-white"
                  >
                    <Sliders className="h-3.5 w-3.5 text-slate-400" />
                    <span>Tùy chỉnh chi tiết mảnh {code}</span>
                  </button>
                </div>

                {pieceSeams.length > 0 && (
                  <div className="space-y-1.5 p-2">
                    <div className="px-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Mí ghép dọc của mảnh {code}
                    </div>
                    {pieceSeams.map((seam) => (
                      <div key={seam.cornerId} className="rounded-lg bg-[#0b111b] p-1.5">
                        <div className="mb-1 flex items-center justify-between text-[10.5px]">
                          <span className="font-semibold text-slate-200">{seam.label}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCornerSeam(seam.cornerId, {
                                inverted: !config.seamOverrides[seam.cornerId]?.inverted,
                              })
                            }
                            className="rounded bg-[#1a2638] px-1.5 py-0.5 text-[9.5px] font-medium text-sky-300 hover:bg-[#24344d]"
                          >
                            ⇄ Đảo mí
                          </button>
                        </div>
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
                                onUpdateCornerSeam(seam.cornerId, { seamType: opt.tp })
                              }
                              className={`rounded py-1 text-[10px] font-medium transition-colors ${
                                seam.seamType === opt.tp
                                  ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/60'
                                  : 'bg-[#141e2e] text-slate-400 hover:text-slate-100'
                              }`}
                            >
                              {opt.lb}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1 p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'end', endKey: 'c1' });
                      onCloseContextMenu();
                    }}
                    className="rounded-md border border-[#233248] bg-[#131d2c] px-2 py-1 text-left text-[10.5px] text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                  >
                    <div className="text-[9.5px] text-slate-400">Kết nối 1</div>
                    <div className="truncate font-semibold">
                      {END_CONNECTION_SHORT_LABELS[config.c1.type]}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'end', endKey: 'c2' });
                      onCloseContextMenu();
                    }}
                    className="rounded-md border border-[#233248] bg-[#131d2c] px-2 py-1 text-left text-[10.5px] text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
                  >
                    <div className="text-[9.5px] text-slate-400">Kết nối 2</div>
                    <div className="truncate font-semibold">
                      {END_CONNECTION_SHORT_LABELS[config.c2.type]}
                    </div>
                  </button>
                </div>

                {/* Disabled Coming-Soon Extension Placeholder */}
                <div className="space-y-0.5 bg-[#0b111b]/80 p-1.5">
                  <button
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[10.5px] text-slate-500"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 opacity-60" />
                      <span>+ Lớp bọc mặt này</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-800/80 px-1 py-0.5 text-[9px] text-slate-500">
                      <Lock className="h-2.5 w-2.5" />
                      Chặng sau
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'end' && (() => {
            const endKey = contextMenu.target.endKey;
            const conn = config[endKey];
            const endTitle = END_DIRECTION_LABELS[endKey];
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between bg-[#141f30] px-3 py-2">
                  <span className="font-semibold text-amber-200">{endTitle}</span>
                  <span className="font-mono text-[10.5px] text-sky-300">
                    {END_CONNECTION_SHORT_LABELS[conn.type]} (+{getEndAllowanceMm(conn)})
                  </span>
                </div>
                <div className="p-2">
                  <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Đổi nhanh kiểu kết nối
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {ALL_END_OPTIONS.map((opt) => {
                      const active = conn.type === opt.type;
                      return (
                        <button
                          key={opt.type}
                          type="button"
                          onClick={() => {
                            selectEndType(endKey, opt.type);
                            onSelectTarget({ kind: 'end', endKey });
                            onCloseContextMenu();
                          }}
                          className={`rounded-md border px-1.5 py-1.5 text-center transition-colors ${
                            active
                              ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                              : 'border-[#233248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                          }`}
                        >
                          <div className="truncate text-[10px] font-semibold">{opt.label}</div>
                          <div className="font-mono text-[9px] text-slate-400">{opt.badge}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1 p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyEndToBoth(endKey);
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/15"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Áp dụng giống nhau cho cả Kết nối 1 &amp; Kết nối 2</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'end', endKey });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-sky-200 hover:bg-sky-500/15"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Mở thông số chi tiết {END_LABELS[endKey]}...</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'seam' && (() => {
            const cornerId = contextMenu.target.cornerId;
            const seam = activeSeams.find((s) => s.cornerId === cornerId);
            if (!seam) return null;
            const cornerShort = CORNER_SHORT_LABELS[cornerId];
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between bg-[#141f30] px-3 py-2">
                  <span className="font-semibold text-emerald-200">{seam.label}</span>
                  <span className="text-[10px] font-medium text-slate-400">Mí dọc</span>
                </div>
                <div className="space-y-2 p-2.5">
                  <button
                    id="ctx-seam-merge-bend"
                    type="button"
                    onClick={() => {
                      onSetEdgeMode(cornerId, 'bend');
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>Gộp liền mảnh (Chấn 90°) tại {cornerShort}</span>
                  </button>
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
                        onClick={() => onUpdateCornerSeam(cornerId, { seamType: opt.tp })}
                        className={`rounded-md py-1.5 text-[10.5px] font-semibold transition-colors ${
                          seam.seamType === opt.tp
                            ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/60'
                            : 'bg-[#152030] text-slate-300 hover:bg-[#1e2d44]'
                        }`}
                      >
                        {opt.lb}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCornerSeam(cornerId, {
                        inverted: !config.seamOverrides[cornerId]?.inverted,
                      })
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2a3b55] bg-[#162234] px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:border-sky-400/50"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
                    <span>Đảo mí kép ↔ mí đơn tại góc này</span>
                  </button>
                  {seam.seamType === 'weld_overlap' && (
                    <div className="rounded-lg bg-[#0b111b] p-2">
                      <div className="mb-1 flex justify-between text-[10.5px]">
                        <span className="text-slate-300">Độ rộng hàn chập</span>
                        <span className="font-mono font-semibold text-amber-300">
                          {seam.weldOverlapWidth} mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={7}
                        max={25}
                        step={1}
                        value={seam.weldOverlapWidth}
                        onChange={(e) =>
                          onUpdateCornerSeam(cornerId, {
                            weldOverlapWidth: Number(e.target.value),
                          })
                        }
                        className="cad-slider w-full"
                      />
                    </div>
                  )}
                </div>
                <div className="p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'seam', cornerId });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-sky-200 hover:bg-sky-500/15"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Mở thẻ chỉnh nhanh mí {cornerShort}...</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'edge' && (() => {
            const edgeId = contextMenu.target.edgeId;
            const edge = foldGraph.edges[edgeId];
            if (!edge) return null;
            const isBend = edge.mode === 'bend';
            const mergeCheck = isBend
              ? { allowed: true, wouldFormCycle: false, breakableCycleEdges: [] as FoldEdgeId[] }
              : validateSetEdgeToBend(config, edgeId);
            const suggestedId = mergeCheck.suggestedSplitEdgeId;
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between bg-[#141f30] px-3 py-2">
                  <span className="truncate font-semibold text-sky-200">{edge.label}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                      isBend
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {isBend ? 'Chấn 90°' : 'Mí ghép'}
                  </span>
                </div>

                <div className="space-y-2 p-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      id="ctx-edge-bend"
                      type="button"
                      onClick={() => {
                        onSetEdgeMode(edgeId, 'bend');
                        onCloseContextMenu();
                      }}
                      className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10.5px] font-semibold transition-colors ${
                        isBend
                          ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                          : 'border-[#26354a] bg-[#141f2f] text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200'
                      }`}
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      <span>Liền mảnh</span>
                    </button>
                    <button
                      id="ctx-edge-seam"
                      type="button"
                      onClick={() => {
                        onSetEdgeMode(edgeId, 'seam');
                        onCloseContextMenu();
                      }}
                      className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10.5px] font-semibold transition-colors ${
                        !isBend
                          ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                          : 'border-[#26354a] bg-[#141f2f] text-slate-300 hover:border-amber-400/50 hover:text-amber-200'
                      }`}
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      <span>Tách mảnh</span>
                    </button>
                  </div>

                  {!isBend && mergeCheck.wouldFormCycle && suggestedId && (
                    <div className="space-y-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 p-2 text-[10px] text-sky-100">
                      <div className="flex items-start gap-1 leading-snug text-sky-200">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-sky-400" />
                        <span>
                          Gộp <strong>{edge.shortLabel}</strong> sẽ tự mở{' '}
                          <strong>{FOLD_EDGE_DEFS[suggestedId].shortLabel}</strong> để trải phẳng (hoặc chọn cạnh mở):
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {mergeCheck.breakableCycleEdges.map((splitCandidate) => (
                          <button
                            key={splitCandidate}
                            id={`ctx-edge-swap-merge-${splitCandidate}`}
                            type="button"
                            onClick={() => {
                              onSwapEdgeMerge(edgeId, splitCandidate);
                              onCloseContextMenu();
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                              splitCandidate === suggestedId
                                ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/45 hover:bg-emerald-500/35'
                                : 'bg-[#172436] text-slate-200 hover:bg-sky-500/25 hover:text-white'
                            }`}
                          >
                            Mở {FOLD_EDGE_DEFS[splitCandidate].shortLabel} &amp; gộp {edge.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isBend && isBodyEdge(edgeId) && (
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
                          onClick={() => onUpdateCornerSeam(edgeId, { seamType: opt.tp })}
                          className={`rounded-md py-1 text-[10px] font-semibold ${
                            edge.seamType === opt.tp
                              ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/60'
                              : 'bg-[#152030] text-slate-300 hover:bg-[#1e2d44]'
                          }`}
                        >
                          {opt.lb}
                        </button>
                      ))}
                    </div>
                  )}

                  {!isBend && edge.endKey && edge.wall && (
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
                            onUpdateEndConnection(edge.endKey!, {
                              endCapEdgeSeams: {
                                ...config[edge.endKey!].endCapEdgeSeams,
                                [edge.wall!]: opt.tp,
                              },
                            })
                          }
                          className={`rounded-md py-1 text-[10px] font-semibold ${
                            edge.seamType === opt.tp
                              ? 'bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/60'
                              : 'bg-[#152030] text-slate-300 hover:bg-[#1e2d44]'
                          }`}
                        >
                          {opt.lb}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'edge', edgeId });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-sky-200 hover:bg-sky-500/15"
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Mở thẻ chỉnh nhanh cạnh {edge.shortLabel}...</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {contextMenu.target.kind === 'feature' && (() => {
            const featureId = contextMenu.target.featureId;
            const feat = config.faceFeatures?.find((f) => f.id === featureId);
            const sum = formatFeatureSummary(feat);
            return (
              <div className="divide-y divide-[#1e2b3e]">
                <div className="flex items-center justify-between gap-2 bg-[#141f30] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                      {sum.badge}
                    </span>
                    <span className="truncate font-semibold text-slate-100">{sum.title}</span>
                  </div>
                  {sum.subtitle && (
                    <span className="shrink-0 font-mono text-[10px] text-sky-300">
                      {sum.subtitle}
                    </span>
                  )}
                </div>
                <div className="space-y-1 p-1.5">
                  <button
                    id="ctx-feature-edit"
                    type="button"
                    onClick={() => {
                      onOpenInspector({ kind: 'feature', featureId });
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-medium text-sky-200 transition-colors hover:bg-sky-500/18 hover:text-white"
                  >
                    <Sliders className="h-3.5 w-3.5 text-sky-400" />
                    <span>Chỉnh thông số</span>
                  </button>
                  <button
                    id="ctx-feature-delete"
                    type="button"
                    onClick={() => {
                      onDeleteFaceFeature?.(featureId);
                      onCloseContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-medium text-red-300 transition-colors hover:bg-red-500/18 hover:text-red-100"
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
      {renderMode !== 'context-menu-only' &&
        (renderMode === 'inspector-dock-body' ? Boolean(selection) : inspectorOpen && Boolean(selection)) &&
        selection && (
        <div
          id={renderMode === 'inspector-dock-body' ? 'dock-inspector-content' : 'floating-inspector'}
          className={
            renderMode === 'inspector-dock-body'
              ? 'flex flex-col text-xs text-slate-100'
              : 'fixed top-14 right-3 z-40 flex max-h-[calc(100vh-5.5rem)] w-[328px] flex-col overflow-hidden rounded-xl border border-[#2d405c] bg-[#0f1622]/96 text-xs text-slate-100 shadow-2xl backdrop-blur-md'
          }
        >
          {/* Legacy Floating Header (omitted in Dock mode because RightInspectorDock owns the unified header) */}
          {renderMode !== 'inspector-dock-body' && (
            <div className="flex items-center justify-between border-b border-[#202d40] bg-[#141e2e] px-3 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                {selection.kind === 'piece' && (
                  <>
                    <span className="rounded bg-sky-500/25 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                      {selection.partCode}
                    </span>
                    <span className="truncate font-semibold text-slate-100">
                      {blankPieces.find((p) => p.partCode === selection.partCode)?.name ??
                        `Mảnh ${selection.partCode}`}
                    </span>
                  </>
                )}
                {selection.kind === 'end' && (
                  <>
                    <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[11px] font-bold text-amber-200">
                      {END_LABELS[selection.endKey]}
                    </span>
                    <span className="truncate font-semibold text-slate-100">
                      {selection.endKey === 'c1' ? 'Đầu trước' : 'Đầu sau'}
                    </span>
                  </>
                )}
                {selection.kind === 'seam' && (
                  <>
                    <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[11px] font-bold text-emerald-200">
                      {CORNER_SHORT_LABELS[selection.cornerId]}
                    </span>
                    <span className="truncate font-semibold text-slate-100">
                      Mí ghép dọc
                    </span>
                  </>
                )}
                {selection.kind === 'edge' && (
                  <>
                    <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[11px] font-bold text-sky-200">
                      {FOLD_EDGE_DEFS[selection.edgeId].shortLabel}
                    </span>
                    <span className="truncate font-semibold text-slate-100">
                      {FOLD_EDGE_DEFS[selection.edgeId].label}
                    </span>
                  </>
                )}
                {selection.kind === 'feature' && (() => {
                  const feat = config.faceFeatures?.find((f) => f.id === selection.featureId);
                  const sum = formatFeatureSummary(feat);
                  return (
                    <>
                      <span className="shrink-0 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10.5px] font-bold text-sky-200">
                        {sum.badge}
                      </span>
                      <span className="truncate font-semibold text-slate-100">
                        {sum.title} {sum.subtitle ? `• ${sum.subtitle}` : ''}
                      </span>
                    </>
                  );
                })()}
              </div>
              <button
                id="btn-close-inspector"
                type="button"
                onClick={onCloseInspector}
                aria-label="Đóng bảng tùy chỉnh nhanh"
                title="Đóng (Esc)"
                className="rounded p-1 text-slate-400 transition-colors hover:bg-[#223047] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Scrollable Content */}
          <div
            className={
              renderMode === 'inspector-dock-body'
                ? 'space-y-3 text-[11px]'
                : 'cad-scroll space-y-3 overflow-y-auto p-3 text-[11px]'
            }
          >
            {/* PIECE INSPECTOR */}
            {selection.kind === 'piece' && (() => {
              const piece = blankPieces.find((p) => p.partCode === selection.partCode);
              if (!piece) {
                return (
                  <p className="text-slate-400">
                    Mảnh này không còn tồn tại trong kiểu chia hiện tại.
                  </p>
                );
              }
              const pieceSeams = !piece.isEndCap
                ? activeSeams.filter(
                    (s) =>
                      piece.walls.includes(s.femaleWall) || piece.walls.includes(s.maleWall)
                  )
                : [];

              return (
                <>
                  <div className="flex items-center justify-between rounded-lg border border-[#223045] bg-[#0b111b] px-2.5 py-2">
                    <div>
                      <div className="font-mono text-xs font-bold text-sky-300">
                        {piece.developedWidth} × {piece.blankLength} mm
                      </div>
                      <div className="text-[10px] text-slate-400">
                        S phôi: {piece.areaM2.toFixed(2)} m² • {piece.bendCount} đường chấn
                      </div>
                    </div>
                    <button
                      id="btn-inspector-focus-piece"
                      type="button"
                      onClick={() => onFocusPiece(piece.partCode)}
                      className="inline-flex items-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/15 px-2 py-1 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/25 hover:text-white"
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>Phóng to</span>
                    </button>
                  </div>

                  <div
                    className={`rounded-md px-2 py-1 text-[10.5px] font-medium ${
                      piece.cutOrientation === 'can_noi_c'
                        ? 'bg-red-500/15 text-red-200'
                        : 'bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    {piece.cutNote}
                  </div>

                  {piece.isEndCap && piece.endKey ? (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                        Cạnh ghép mảnh bịt ({END_LABELS[piece.endKey]})
                      </div>
                      {WALL_ORDER.map((wall) => {
                        const endK = piece.endKey!;
                        const endConn = config[endK];
                        const cur = getEndCapEdgeSeam(endConn, wall);
                        return (
                          <div
                            key={wall}
                            className="flex items-center justify-between gap-1.5 rounded bg-[#0b111b] px-2 py-1"
                          >
                            <span className="w-10 font-semibold text-slate-300">
                              {WALL_LABELS[wall]}
                            </span>
                            <div className="grid flex-1 grid-cols-3 gap-1">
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
                                    onUpdateEndConnection(endK, {
                                      endCapEdgeSeams: {
                                        ...endConn.endCapEdgeSeams,
                                        [wall]: opt.tp,
                                      },
                                    })
                                  }
                                  className={`rounded py-0.5 text-[10px] font-medium ${
                                    cur === opt.tp
                                      ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/60'
                                      : 'bg-[#151e2d] text-slate-400 hover:text-slate-100'
                                  }`}
                                >
                                  {opt.lb}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <>
                      {pieceSeams.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                            Mí dọc tiếp giáp mảnh {piece.partCode}
                          </div>
                          {pieceSeams.map((seam) => (
                            <div
                              key={seam.cornerId}
                              className="space-y-1.5 rounded-lg border border-[#202d40] bg-[#0b111b] p-2"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-200">{seam.label}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateCornerSeam(seam.cornerId, {
                                      inverted: !config.seamOverrides[seam.cornerId]?.inverted,
                                    })
                                  }
                                  className="rounded bg-[#1a2638] px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-[#24344d]"
                                >
                                  ⇄ Đảo góc
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {(
                                  [
                                    { tp: 'pittsburgh', lb: 'Mí gò' },
                                    { tp: 'weld_overlap', lb: 'Hàn chập' },
                                    { tp: 'weld_butt', lb: 'Hàn đấu đầu' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.tp}
                                    type="button"
                                    onClick={() =>
                                      onUpdateCornerSeam(seam.cornerId, { seamType: opt.tp })
                                    }
                                    className={`rounded py-1 text-[10px] font-medium ${
                                      seam.seamType === opt.tp
                                        ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/60'
                                        : 'bg-[#151e2d] text-slate-400 hover:text-slate-100'
                                    }`}
                                  >
                                    {opt.lb}
                                  </button>
                                ))}
                              </div>
                              {seam.seamType === 'weld_overlap' && (
                                <div className="pt-1">
                                  <div className="mb-0.5 flex justify-between text-[10px]">
                                    <span className="text-slate-400">Bản mí hàn chập</span>
                                    <span className="font-mono text-amber-300">
                                      {seam.weldOverlapWidth} mm
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={7}
                                    max={25}
                                    step={1}
                                    value={seam.weldOverlapWidth}
                                    onChange={(e) =>
                                      onUpdateCornerSeam(seam.cornerId, {
                                        weldOverlapWidth: Number(e.target.value),
                                      })
                                    }
                                    className="cad-slider w-full"
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quick Bẻ chân editor for this piece's walls when C1 or C2 is be_chan */}
                      {(['c1', 'c2'] as const).map((endK) => {
                        const endConn = config[endK];
                        if (endConn.type !== 'be_chan') return null;
                        return (
                          <div key={endK} className="space-y-1">
                            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                              Cạnh Bẻ chân ({END_LABELS[endK]}) trên {piece.partCode}
                            </div>
                            {piece.walls.map((w) => {
                              const cur = endConn.beChanEdges[w];
                              return (
                                <div
                                  key={w}
                                  className="flex items-center justify-between gap-1.5 rounded bg-[#0b111b] px-2 py-1"
                                >
                                  <span className="w-10 font-semibold text-slate-300">
                                    {WALL_LABELS[w]}
                                  </span>
                                  <div className="grid flex-1 grid-cols-3 gap-1">
                                    {(['in', 'out', 'straight'] as BeChanEdgeMode[]).map((m) => (
                                      <button
                                        key={m}
                                        type="button"
                                        onClick={() =>
                                          onUpdateEndConnection(endK, {
                                            beChanEdges: { ...endConn.beChanEdges, [w]: m },
                                          })
                                        }
                                        className={`rounded py-0.5 text-[10px] font-medium ${
                                          cur === m
                                            ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/60'
                                            : 'bg-[#151e2d] text-slate-400 hover:text-slate-100'
                                        }`}
                                      >
                                        {BE_CHAN_MODE_LABELS[m]}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </>
                  )}

                  {/* Quick Add Hole / Collar (Cách A: Vuông | Tròn) + Future Insulation Placeholder */}
                  <div className="space-y-1.5 border-t border-[#1e2b3e] pt-2">
                    {(() => {
                      const targetFace: FaceId =
                        selection.face ??
                        (piece.isEndCap
                          ? piece.endKey === 'c2'
                            ? 'cap_c2'
                            : 'cap_c1'
                          : piece.walls[0] ?? 'top');
                      return (
                        <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/8 p-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10.5px] font-semibold text-sky-200">
                              + Thêm lỗ và cổ trích:
                            </span>
                            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-100">
                              Mặt {FACE_SHORT_LABELS[targetFace]}
                            </span>
                          </div>
                          {(isFeatureAllowed('rect') || isFeatureAllowed('round')) && (
                            <div className="grid grid-cols-2 gap-1.5">
                              {isFeatureAllowed('rect') && (
                                <button
                                  id="btn-inspector-add-rect"
                                  type="button"
                                  onClick={() => onAddFaceFeature?.(targetFace, 'rect')}
                                  className="inline-flex items-center justify-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/18 px-2 py-1.5 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/30 hover:text-white"
                                >
                                  <Square className="h-3 w-3" />
                                  <span>Vuông</span>
                                </button>
                              )}
                              {isFeatureAllowed('round') && (
                                <button
                                  id="btn-inspector-add-round"
                                  type="button"
                                  onClick={() => onAddFaceFeature?.(targetFace, 'round')}
                                  className="inline-flex items-center justify-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/18 px-2 py-1.5 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/30 hover:text-white"
                                >
                                  <Circle className="h-3 w-3" />
                                  <span>Tròn</span>
                                </button>
                              )}
                            </div>
                          )}
                          {(isFeatureAllowed('inspection_hatch') ||
                            isFeatureAllowed('access_door') ||
                            isFeatureAllowed('threaded_nipple') ||
                            isFeatureAllowed('hanging_lug')) && (
                            <div className="border-t border-sky-500/20 pt-1.5">
                              <div className="mb-1 text-[10px] font-semibold text-slate-300">
                                Phụ kiện gắn mặt:
                              </div>
                              <div className="grid grid-cols-2 gap-1">
                                {isFeatureAllowed('inspection_hatch') && (
                                  <button
                                    id="btn-inspector-add-hatch"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'inspection_hatch')}
                                    className="rounded border border-[#283a54] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/18 hover:text-white"
                                  >
                                    Nắp thăm
                                  </button>
                                )}
                                {isFeatureAllowed('access_door') && (
                                  <button
                                    id="btn-inspector-add-door"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'access_door')}
                                    className="rounded border border-[#283a54] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/18 hover:text-white"
                                  >
                                    Cửa thăm
                                  </button>
                                )}
                                {isFeatureAllowed('threaded_nipple') && (
                                  <button
                                    id="btn-inspector-add-nipple"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'threaded_nipple')}
                                    className="rounded border border-[#283a54] bg-[#131d2c] px-2 py-1 text-center text-[10.5px] font-semibold text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-sky-500/18 hover:text-white"
                                  >
                                    Ống ren chờ
                                  </button>
                                )}
                                {isFeatureAllowed('hanging_lug') && (
                                  <button
                                    id="btn-inspector-add-lug"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'hanging_lug')}
                                    className="rounded border border-emerald-500/35 bg-emerald-500/12 px-2 py-1 text-center text-[10.5px] font-semibold text-emerald-200 transition-colors hover:border-emerald-400/65 hover:bg-emerald-500/22 hover:text-white"
                                  >
                                    Tai treo
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                          {(isFeatureAllowed('tie_rod') ||
                            isFeatureAllowed('inner_v_stiffener') ||
                            isFeatureAllowed('outer_v_frame')) && (
                            <div className="border-t border-sky-500/20 pt-1.5">
                              <div className="mb-1 text-[10px] font-semibold text-slate-300">
                                Gia cường:
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {isFeatureAllowed('tie_rod') && (
                                  <button
                                    id="btn-inspector-add-tie-rod"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'tie_rod')}
                                    className="rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-1 text-center text-[10px] font-semibold text-amber-200 transition-colors hover:border-amber-400/65 hover:bg-amber-500/22 hover:text-white"
                                  >
                                    Tyren
                                  </button>
                                )}
                                {isFeatureAllowed('inner_v_stiffener') && (
                                  <button
                                    id="btn-inspector-add-inner-v"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'inner_v_stiffener')}
                                    className="rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-1 text-center text-[10px] font-semibold text-amber-200 transition-colors hover:border-amber-400/65 hover:bg-amber-500/22 hover:text-white"
                                  >
                                    Thanh V trong
                                  </button>
                                )}
                                {isFeatureAllowed('outer_v_frame') && (
                                  <button
                                    id="btn-inspector-add-outer-v"
                                    type="button"
                                    onClick={() => onAddFaceFeature?.(targetFace, 'outer_v_frame')}
                                    className="rounded border border-amber-500/35 bg-amber-500/12 px-1.5 py-1 text-center text-[10px] font-semibold text-amber-200 transition-colors hover:border-amber-400/65 hover:bg-amber-500/22 hover:text-white"
                                  >
                                    Khung V ngoài
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <button
                      type="button"
                      disabled
                      className="flex w-full cursor-not-allowed items-center justify-between rounded-lg border border-[#1d2737] bg-[#0b111b]/60 px-2.5 py-1.5 text-[10.5px] text-slate-500"
                    >
                      <span>+ Lớp bọc mặt này</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px]">
                        Chặng sau
                      </span>
                    </button>
                  </div>
                </>
              );
            })()}

            {/* END CONNECTION INSPECTOR (C1 / C2) */}
            {selection.kind === 'end' && (() => {
              const endKey = selection.endKey;
              const conn = config[endKey];
              const handlePatch = (p: Partial<EndConnectionConfig>) =>
                onUpdateEndConnection(endKey, p);
              const hasEndCapOverlap =
                conn.type === 'end_cap' &&
                WALL_ORDER.some((w) => getEndCapEdgeSeam(conn, w) === 'weld_overlap');

              return (
                <>
                  {/* Quick C1 <-> C2 switcher */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['c1', 'c2'] as const).map((ek) => (
                      <button
                        key={ek}
                        id={`inspector-tab-end-${ek}`}
                        type="button"
                        onClick={() => onSelectTarget({ kind: 'end', endKey: ek })}
                        className={`rounded-lg border px-2 py-1.5 text-left transition-colors ${
                          endKey === ek
                            ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                            : 'border-[#233248] bg-[#131d2c] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="flex justify-between text-[9.5px] font-semibold uppercase">
                          <span>{END_DIRECTION_LABELS[ek]}</span>
                          <span className="font-mono text-sky-300">
                            +{getEndAllowanceMm(config[ek])}
                          </span>
                        </div>
                        <div className="truncate text-[11px] font-semibold text-slate-100">
                          {END_CONNECTION_SHORT_LABELS[config[ek].type]}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Copy to both ends */}
                  <button
                    id="btn-inspector-apply-both-ends"
                    type="button"
                    onClick={() => onApplyEndToBoth(endKey)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Áp dụng giống nhau cho cả Kết nối 1 &amp; Kết nối 2</span>
                  </button>

                  {/* Integral & Detached connection grid */}
                  <div className="space-y-1.5">
                    <div className="text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                      Bích liền thân ống
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {INTEGRAL_END_OPTIONS.map((opt) => (
                        <button
                          key={opt.type}
                          id={`btn-conn-${endKey}-${opt.type}`}
                          type="button"
                          onClick={() => selectEndType(endKey, opt.type)}
                          className={`flex items-center justify-between rounded-md border px-2 py-1.5 text-left transition-colors ${
                            conn.type === opt.type
                              ? 'border-sky-500/70 bg-sky-500/20 text-sky-100'
                              : 'border-[#222f43] bg-[#131c2b] text-slate-300 hover:border-[#354967]'
                          }`}
                        >
                          <span className="truncate font-semibold">{opt.label}</span>
                          <span className="font-mono text-[9.5px] text-slate-400">{opt.badge}</span>
                        </button>
                      ))}
                    </div>
                    <div className="pt-1 text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                      Bích rời (Không lỗ)
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {DETACHED_END_OPTIONS.map((opt) => (
                        <button
                          key={opt.type}
                          id={`btn-conn-${endKey}-${opt.type}`}
                          type="button"
                          onClick={() => selectEndType(endKey, opt.type)}
                          className={`rounded-md border px-1 py-1.5 text-center transition-colors ${
                            conn.type === opt.type
                              ? 'border-sky-500/70 bg-sky-500/20 text-sky-100'
                              : 'border-[#222f43] bg-[#131c2b] text-slate-300 hover:border-[#354967]'
                          }`}
                        >
                          <div className="truncate text-[10px] font-semibold">{opt.label}</div>
                          <div className="font-mono text-[9px] text-slate-400">{opt.badge}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Contextual sub-parameters */}
                  {conn.type === 'tdc_tdf' && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#223045] bg-[#0b111b] px-2.5 py-2">
                      <div>
                        <div className="font-semibold text-slate-200">
                          Vết khấu V cạnh tai (TDF)
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Tắt = TDC phẳng trơn • Bật = Vết V lõm cạnh tai +48
                        </div>
                      </div>
                      <button
                        id={`toggle-tdc-indent-${endKey}`}
                        type="button"
                        onClick={() => handlePatch({ showEndIndent: !conn.showEndIndent })}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          conn.showEndIndent ? 'bg-sky-500' : 'bg-[#263244]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                            conn.showEndIndent ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}

                  {conn.type === 'bich_v_out' && (
                    <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
                      <div className="grid grid-cols-4 gap-1">
                        {BICH_V_SPECS.map((spec: BichVSpec) => (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => handlePatch({ bichVSpec: spec })}
                            className={`rounded border py-1 font-mono text-[10px] font-semibold ${
                              conn.bichVSpec === spec
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#121a28] text-slate-400'
                            }`}
                          >
                            {spec.replace('x', '×')}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_V_THICKNESSES.map((th: BichVThickness) => (
                          <button
                            key={th}
                            type="button"
                            onClick={() => handlePatch({ bichVThickness: th })}
                            className={`rounded border py-1 font-mono text-[10.5px] font-semibold ${
                              conn.bichVThickness === th
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#121a28] text-slate-400'
                            }`}
                          >
                            Dày {th} mm
                          </button>
                        ))}
                      </div>
                      {conn.bichVSpec !== 'V80x30' && (
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => handlePatch({ bichVOutStyle: 'standard' })}
                            className={`rounded border px-2 py-1 text-left ${
                              conn.bichVOutStyle === 'standard'
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                                : 'border-[#243043] bg-[#121a28] text-slate-300'
                            }`}
                          >
                            <div className="font-semibold">Ống thường</div>
                            <div className="font-mono text-[9.5px] text-slate-400">W+5 • +8 mm</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePatch({ bichVOutStyle: 'ei' })}
                            className={`rounded border px-2 py-1 text-left ${
                              conn.bichVOutStyle === 'ei'
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                                : 'border-[#243043] bg-[#121a28] text-slate-300'
                            }`}
                          >
                            <div className="font-semibold">Ống EI</div>
                            <div className="font-mono text-[9.5px] text-slate-400">W−3 • +0 mm</div>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {conn.type === 'bich_v_in' && (
                    <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_V_IN_SPECS.map((spec: BichVSpec) => (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => handlePatch({ bichVSpec: spec })}
                            className={`rounded border py-1 font-mono text-[10px] font-semibold ${
                              conn.bichVSpec === spec
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#121a28] text-slate-400'
                            }`}
                          >
                            {spec.replace('x', '×')}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_V_THICKNESSES.map((th: BichVThickness) => (
                          <button
                            key={th}
                            type="button"
                            onClick={() => handlePatch({ bichVThickness: th })}
                            className={`rounded border py-1 font-mono text-[10.5px] font-semibold ${
                              conn.bichVThickness === th
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#121a28] text-slate-400'
                            }`}
                          >
                            Dày {th} mm
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {conn.type === 'bich_u' && (
                    <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
                      <div className="grid grid-cols-3 gap-1">
                        {BICH_U_THICKNESSES.map((th: BichUThickness) => (
                          <button
                            key={th}
                            type="button"
                            onClick={() => handlePatch({ bichUThickness: th })}
                            className={`rounded border py-1 font-mono text-[10.5px] font-semibold ${
                              conn.bichUThickness === th
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#121a28] text-slate-400'
                            }`}
                          >
                            Dày {th} mm
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor={`inspector-bichu-wrap-${endKey}`}
                            className="mb-1 block text-[10px] text-slate-400"
                          >
                            Cánh ôm (mm)
                          </label>
                          <NumericDraftInput
                            id={`inspector-bichu-wrap-${endKey}`}
                            value={conn.bichUWrapLeg}
                            min={15}
                            max={80}
                            step={5}
                            onCommit={(v) => handlePatch({ bichUWrapLeg: v })}
                            className="w-full rounded bg-[#141d2c] px-2 py-1 text-center font-mono text-xs font-semibold text-slate-100 ring-1 ring-[#26354d]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`inspector-bichu-face-${endKey}`}
                            className="mb-1 block text-[10px] text-slate-400"
                          >
                            Mặt bích (mm)
                          </label>
                          <NumericDraftInput
                            id={`inspector-bichu-face-${endKey}`}
                            value={conn.bichUFlangeFace}
                            min={20}
                            max={100}
                            step={5}
                            onCommit={(v) => handlePatch({ bichUFlangeFace: v })}
                            className="w-full rounded bg-[#141d2c] px-2 py-1 text-center font-mono text-xs font-semibold text-slate-100 ring-1 ring-[#26354d]"
                          />
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Gờ bẻ ngoài cố định: <strong className="text-sky-300">{BICH_U_OUTER_LIP_MM} mm</strong> quay về thân
                      </div>
                    </div>
                  )}

                  {conn.type === 'plain' && (
                    <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <label
                            htmlFor={`inspector-plain-ext-${endKey}`}
                            className="block font-semibold text-slate-200"
                          >
                            Chiều dài đoạn để thẳng (mm)
                          </label>
                          <div className="text-[10px] text-slate-400">Đoạn trơn không chạy mí</div>
                        </div>
                        <NumericDraftInput
                          id={`inspector-plain-ext-${endKey}`}
                          value={conn.plainExtensionMm}
                          min={0}
                          max={300}
                          step={10}
                          onCommit={(v) => handlePatch({ plainExtensionMm: v })}
                          className="w-16 rounded bg-[#141d2c] px-1.5 py-1 text-center font-mono text-xs font-semibold text-sky-200 ring-1 ring-[#26354d]"
                        />
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {PLAIN_EXT_PRESETS.map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => handlePatch({ plainExtensionMm: v })}
                            className={`rounded border py-1 font-mono text-[10px] font-semibold ${
                              conn.plainExtensionMm === v
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-[#243043] bg-[#121a28] text-slate-400'
                            }`}
                          >
                            {v === 0 ? '0' : `+${v}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {conn.type === 'be_chan' && (
                    <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`inspector-bechan-f-${endKey}`}
                          className="font-semibold text-slate-200"
                        >
                          Bẻ chân F (mm)
                        </label>
                        <NumericDraftInput
                          id={`inspector-bechan-f-${endKey}`}
                          value={conn.beChanWidth}
                          min={5}
                          max={100}
                          step={5}
                          onCommit={(v) => handlePatch({ beChanWidth: v })}
                          className="w-16 rounded bg-[#141d2c] px-1.5 py-1 text-center font-mono text-xs font-semibold text-sky-200 ring-1 ring-[#26354d]"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {BE_CHAN_PRESETS.map((pr) => (
                          <button
                            key={pr.id}
                            type="button"
                            onClick={() => handlePatch({ beChanEdges: { ...pr.edges } })}
                            className="rounded border border-[#243043] bg-[#131c2b] px-2 py-0.5 text-[10px] text-slate-300 hover:border-sky-500/50 hover:text-sky-200"
                          >
                            {pr.label}
                          </button>
                        ))}
                      </div>
                      {WALL_ORDER.map((wall) => (
                        <div
                          key={wall}
                          className="flex items-center justify-between gap-1.5 rounded bg-[#111927] px-2 py-1"
                        >
                          <span className="w-10 font-semibold text-slate-300">
                            {WALL_LABELS[wall]}
                          </span>
                          <div className="grid flex-1 grid-cols-3 gap-1">
                            {(['in', 'out', 'straight'] as BeChanEdgeMode[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  handlePatch({
                                    beChanEdges: { ...conn.beChanEdges, [wall]: m },
                                  })
                                }
                                className={`rounded py-0.5 text-[10px] font-medium ${
                                  conn.beChanEdges[wall] === m
                                    ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/60'
                                    : 'bg-[#172133] text-slate-400'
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
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#223045] bg-[#0b111b] px-2.5 py-2">
                      <span className="font-semibold text-slate-200">Hiển thị khung lưới LCCT</span>
                      <button
                        type="button"
                        onClick={() => handlePatch({ showLcctMesh: !conn.showLcctMesh })}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          conn.showLcctMesh ? 'bg-sky-500' : 'bg-[#263244]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                            conn.showLcctMesh ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}

                  {conn.type === 'end_cap' && (
                    <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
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
                              handlePatch({ endCapSeamType: opt.tp, endCapEdgeSeams: {} })
                            }
                            className={`rounded border py-1 text-[10px] font-semibold ${
                              WALL_ORDER.every((w) => getEndCapEdgeSeam(conn, w) === opt.tp)
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                                : 'border-[#243043] bg-[#121a28] text-slate-300'
                            }`}
                          >
                            {opt.lb}
                          </button>
                        ))}
                      </div>
                      {hasEndCapOverlap && (
                        <div>
                          <div className="mb-0.5 flex justify-between text-[10px]">
                            <span className="text-slate-400">Độ rộng hàn chập</span>
                            <span className="font-mono text-amber-300">
                              {conn.endCapWeldOverlapWidth} mm
                            </span>
                          </div>
                          <input
                            type="range"
                            min={7}
                            max={25}
                            step={1}
                            value={conn.endCapWeldOverlapWidth}
                            onChange={(e) =>
                              handlePatch({ endCapWeldOverlapWidth: Number(e.target.value) })
                            }
                            className="cad-slider w-full"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-lg border border-sky-500/25 bg-sky-500/8 px-2.5 py-1.5 text-[10.5px] leading-snug text-sky-200">
                    {getEndNotchSummary(conn)}
                  </div>
                </>
              );
            })()}

            {/* SEAM INSPECTOR */}
            {selection.kind === 'seam' && (() => {
              const seam = activeSeams.find((s) => s.cornerId === selection.cornerId);
              if (!seam) {
                return (
                  <p className="text-slate-400">
                    Góc này không phải đường mí ghép trong kiểu chia hiện tại.
                  </p>
                );
              }
              return (
                <>
                  <button
                    id="btn-inspector-seam-merge-bend"
                    type="button"
                    onClick={() => onSetEdgeMode(seam.cornerId, 'bend')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    <span>Gộp liền mảnh (Chấn 90°) tại {CORNER_SHORT_LABELS[seam.cornerId]}</span>
                  </button>

                  <div className="rounded-lg border border-[#223045] bg-[#0b111b] p-2.5 text-[10.5px] text-slate-300">
                    <div className="flex items-center justify-between">
                      <span>
                        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-red-500" />
                        {seam.seamType === 'pittsburgh' ? 'Mí kép (+31)' : 'Tấm đè'}:{' '}
                        <strong className="text-white">{WALL_LABELS[seam.femaleWall]}</strong>
                      </span>
                      <span>
                        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-blue-500" />
                        {seam.seamType === 'pittsburgh' ? 'Mí đơn (+7)' : 'Tấm nhận'}:{' '}
                        <strong className="text-white">{WALL_LABELS[seam.maleWall]}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { tp: 'pittsburgh', lb: 'Mí gò', sub: '+31 / +7' },
                        { tp: 'weld_overlap', lb: 'Hàn chập', sub: `${seam.weldOverlapWidth} mm` },
                        { tp: 'weld_butt', lb: 'Đấu đầu', sub: '0 – 0' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.tp}
                        type="button"
                        onClick={() => onUpdateCornerSeam(seam.cornerId, { seamType: opt.tp })}
                        className={`rounded-lg border px-1.5 py-2 text-center transition-colors ${
                          seam.seamType === opt.tp
                            ? 'border-emerald-400/65 bg-emerald-500/20 text-emerald-100'
                            : 'border-[#233248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50'
                        }`}
                      >
                        <div className="font-semibold">{opt.lb}</div>
                        <div className="font-mono text-[9.5px] text-slate-400">{opt.sub}</div>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCornerSeam(seam.cornerId, {
                        inverted: !config.seamOverrides[seam.cornerId]?.inverted,
                      })
                    }
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2a3b55] bg-[#162234] px-2.5 py-1.5 font-medium text-sky-200 hover:border-sky-400/50"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
                    <span>Đảo mí kép ↔ mí đơn tại góc {CORNER_SHORT_LABELS[seam.cornerId]}</span>
                  </button>

                  {seam.seamType === 'weld_overlap' && (
                    <div className="rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
                      <div className="mb-1 flex justify-between">
                        <span className="text-slate-300">Độ rộng hàn chập (7–25 mm)</span>
                        <span className="font-mono font-semibold text-amber-300">
                          {seam.weldOverlapWidth} mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={7}
                        max={25}
                        step={1}
                        value={seam.weldOverlapWidth}
                        onChange={(e) =>
                          onUpdateCornerSeam(seam.cornerId, {
                            weldOverlapWidth: Number(e.target.value),
                          })
                        }
                        className="cad-slider w-full"
                      />
                    </div>
                  )}

                  <div className="flex gap-1.5 border-t border-[#1e2b3e] pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        onPatchConfig({
                          globalSeamType: seam.seamType,
                          weldOverlapWidth: seam.weldOverlapWidth,
                          seamOverrides: {},
                        })
                      }
                      className="flex-1 rounded-md border border-[#283850] bg-[#152031] px-2 py-1 text-[10.5px] font-medium text-slate-200 hover:border-sky-500/50 hover:text-sky-200"
                    >
                      Áp dụng cho mọi góc
                    </button>
                    {seam.isOverridden && (
                      <button
                        type="button"
                        onClick={onResetCornerOverrides}
                        className="inline-flex items-center gap-1 rounded-md border border-[#283850] bg-[#152031] px-2 py-1 text-[10.5px] text-amber-300 hover:border-amber-400/50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Đặt lại</span>
                      </button>
                    )}
                  </div>
                </>
              );
            })()}

            {/* FACE-EDGE GRAPH INSPECTOR */}
            {selection.kind === 'edge' && (() => {
              const edgeId = selection.edgeId;
              const edge = foldGraph.edges[edgeId];
              if (!edge) {
                return (
                  <p className="text-slate-400">
                    Cạnh này không còn hiện diện trong cấu hình hiện tại.
                  </p>
                );
              }
              const isBend = edge.mode === 'bend';
              const mergeCheck = isBend
                ? { allowed: true, wouldFormCycle: false, breakableCycleEdges: [] as FoldEdgeId[] }
                : validateSetEdgeToBend(config, edgeId);
              const suggestedId = mergeCheck.suggestedSplitEdgeId;

              return (
                <>
                  <div className="rounded-lg border border-[#223045] bg-[#0b111b] px-2.5 py-2 text-[10.5px]">
                    <div className="flex items-center justify-between text-slate-300">
                      <span>Hai mặt tiếp giáp:</span>
                      <span className="font-semibold text-white">
                        {FACE_LABELS[edge.faces[0]]} ↔ {FACE_LABELS[edge.faces[1]]}
                      </span>
                    </div>
                  </div>

                  {/* Primary Merge (Chấn 90°) vs Split (Mí ghép) toggle */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      id="btn-inspector-edge-bend"
                      type="button"
                      onClick={() => onSetEdgeMode(edgeId, 'bend')}
                      className={`flex flex-col items-center gap-0.5 rounded-lg border px-2 py-2 transition-colors ${
                        isBend
                          ? 'border-emerald-400/75 bg-emerald-500/22 text-emerald-100'
                          : 'border-[#253349] bg-[#131d2c] text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200'
                      }`}
                    >
                      <GitBranch className="h-4 w-4" />
                      <span className="font-semibold">Liền mảnh</span>
                      <span className="text-[9.5px] text-slate-400">Chấn 90° liền tấm</span>
                    </button>
                    <button
                      id="btn-inspector-edge-seam"
                      type="button"
                      onClick={() => onSetEdgeMode(edgeId, 'seam')}
                      className={`flex flex-col items-center gap-0.5 rounded-lg border px-2 py-2 transition-colors ${
                        !isBend
                          ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                          : 'border-[#253349] bg-[#131d2c] text-slate-300 hover:border-amber-400/50 hover:text-amber-200'
                      }`}
                    >
                      <Scissors className="h-4 w-4" />
                      <span className="font-semibold">Tách mảnh</span>
                      <span className="text-[9.5px] text-slate-400">Mí gò / Hàn ghép</span>
                    </button>
                  </div>

                  {/* Smart Loop Resolution Preview + Multi-Choice Cut Switcher */}
                  {!isBend && mergeCheck.wouldFormCycle && suggestedId && (
                    <div className="space-y-2 rounded-lg border border-sky-500/40 bg-sky-500/10 p-2.5 text-[10.5px] text-sky-100">
                      <div className="flex items-start gap-1.5 leading-snug text-sky-200">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                        <span>
                          {mergeCheck.reason}. Bấm <strong>Liền mảnh</strong> sẽ tự mở{' '}
                          <strong>{FOLD_EDGE_DEFS[suggestedId].shortLabel}</strong>, hoặc chọn cạnh mở
                          bên dưới:
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {mergeCheck.breakableCycleEdges.map((splitCandidate) => (
                          <button
                            key={splitCandidate}
                            id={`btn-inspector-edge-swap-${splitCandidate}`}
                            type="button"
                            onClick={() => onSwapEdgeMerge(edgeId, splitCandidate)}
                            className={`rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                              splitCandidate === suggestedId
                                ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/45 hover:bg-emerald-500/35'
                                : 'bg-[#172436] text-slate-200 hover:bg-sky-500/25 hover:text-white'
                            }`}
                          >
                            Mở {FOLD_EDGE_DEFS[splitCandidate].shortLabel} &amp; gộp {edge.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* When split ('seam'), show seam type options */}
                  {!isBend && isBodyEdge(edgeId) && (
                    <div className="space-y-2 border-t border-[#1e2b3e] pt-2">
                      <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                        Kiểu mí ghép góc {CORNER_SHORT_LABELS[edgeId]}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { tp: 'pittsburgh', lb: 'Mí gò', sub: '+31 / +7' },
                            { tp: 'weld_overlap', lb: 'Hàn chập', sub: `${edge.weldOverlapWidth} mm` },
                            { tp: 'weld_butt', lb: 'Đấu đầu', sub: '0 – 0' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.tp}
                            type="button"
                            onClick={() => onUpdateCornerSeam(edgeId, { seamType: opt.tp })}
                            className={`rounded-lg border px-1.5 py-1.5 text-center transition-colors ${
                              edge.seamType === opt.tp
                                ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                                : 'border-[#233248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50'
                            }`}
                          >
                            <div className="font-semibold">{opt.lb}</div>
                            <div className="font-mono text-[9.5px] text-slate-400">{opt.sub}</div>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCornerSeam(edgeId, {
                            inverted: !config.seamOverrides[edgeId]?.inverted,
                          })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2a3b55] bg-[#162234] px-2.5 py-1.5 font-medium text-sky-200 hover:border-sky-400/50"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400" />
                        <span>Đảo mí kép ↔ mí đơn</span>
                      </button>
                    </div>
                  )}

                  {!isBend && edge.endKey && edge.wall && (
                    <div className="space-y-2 border-t border-[#1e2b3e] pt-2">
                      <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                        Kiểu mí ghép cạnh {edge.shortLabel}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { tp: 'pittsburgh', lb: 'Mí gò', sub: '+31 / +7' },
                            { tp: 'weld_overlap', lb: 'Hàn chập', sub: `${edge.weldOverlapWidth} mm` },
                            { tp: 'weld_butt', lb: 'Đấu đầu', sub: '0 – 0' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.tp}
                            type="button"
                            onClick={() =>
                              onUpdateEndConnection(edge.endKey!, {
                                endCapEdgeSeams: {
                                  ...config[edge.endKey!].endCapEdgeSeams,
                                  [edge.wall!]: opt.tp,
                                },
                              })
                            }
                            className={`rounded-lg border px-1.5 py-1.5 text-center transition-colors ${
                              edge.seamType === opt.tp
                                ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                                : 'border-[#233248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50'
                            }`}
                          >
                            <div className="font-semibold">{opt.lb}</div>
                            <div className="font-mono text-[9.5px] text-slate-400">{opt.sub}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            {/* FACE FEATURE INSPECTOR (Phase 8A — injected via pluggable slot) */}
            {selection.kind === 'feature' && (
              renderFeatureInspector ? (
                renderFeatureInspector(selection.featureId)
              ) : (
                <p className="text-slate-400">Không tìm thấy lỗ trổ đã chọn.</p>
              )
            )}
          </div>
        </div>
      )}
    </>
  );
}
