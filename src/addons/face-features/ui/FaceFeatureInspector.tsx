import {
  AlertTriangle,
  ArrowLeftRight,
  Link2,
  Lock,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlink2,
} from 'lucide-react';
import { FACE_SHORT_LABELS } from '../../../core/foldGraph/foldGraph';
import {
  BE_CHAN_MODE_LABELS,
  BE_CHAN_PRESETS,
  BICH_U_OUTER_LIP_MM,
  createDefaultEndConnection,
} from '../../../core/rules/endConnectionRules';
import type {
  BeChanEdgeMode,
  BichUThickness,
  BichVSpec,
  BichVThickness,
  DuctConfig,
  EndConnectionConfig,
  FaceId,
  WallId,
} from '../../../core/types/duct';
import {
  BICH_U_THICKNESSES,
  BICH_V_IN_SPECS,
  BICH_V_SPECS,
  BICH_V_THICKNESSES,
} from '../../../core/types/duct';
import { NumericDraftInput } from '../../../core/ui/NumericDraftInput';
import {
  buildDisableOvalPatch,
  buildEnableOvalPatch,
  buildFlipRefPatch,
  buildMirrorLugAcrossWidth,
  buildMirrorLugAlongLength,
  buildMirrorLugsToOppositeFace,
  buildTieRodPatternBatch,
  DEFAULT_LUG_BASE_LEG_MM,
  DEFAULT_LUG_PROJECT_LEG_MM,
  DEFAULT_LUG_THICKNESS_MM,
  DEFAULT_LUG_WIDTH_MM,
  DEFAULT_STIFFENER_V_SPEC,
  DEFAULT_STIFFENER_V_THICKNESS_MM,
  DEFAULT_THREADED_NIPPLE_LENGTH_MM,
  getDefaultTieRodAxis,
  getFaceMetrics,
  getFeatureCategory,
  getOvalSqueezeSuggestion,
  getQuickEdgeAlignTargets,
  getTieRodHoleDiameterMm,
  getTieRodPrimaryFace,
  normalizeAngleDeg360,
  normalizeAngleDegSigned,
  resolveFaceFeature,
  resolveOuterVFrameTieRodPositionsMm,
  snapFeatureRotationDeg,
  TIE_ROD_LAYOUT_SPEC,
} from '../rules';
import {
  ACCESS_DOOR_HARDWARE_COUNTS,
  ACCESS_DOOR_HINGE_LABELS,
  FEATURE_DRAG_SNAP_STEPS,
  HANGING_LUG_HOLE_DIAMETERS,
  OUTER_V_FRAME_TIE_ROD_COUNTS,
  STIFFENER_V_SPECS,
  STIFFENER_V_THICKNESSES,
  THREADED_NIPPLE_DIAMETER_PRESETS,
  TIE_ROD_PATTERN_COUNTS,
  TIE_ROD_SIZES,
  type AccessDoorHingeEdge,
  type CollarOuterEndType,
  type CollarSideId,
  type CreationFeatureKind,
  type FaceFeatureCategory,
  type FaceFeatureItem,
  type FaceHostAdapter,
  type FeatureDragSnapStep,
  type StiffenerVSpec,
  type StiffenerVThickness,
  type TieRodAxis,
  type TieRodPatternCount,
  type TieRodSize,
} from '../types';

const ACCESS_DOOR_HINGE_ORDER: AccessDoorHingeEdge[] = ['left', 'right', 'top', 'bottom'];

const COLLAR_OUTER_END_OPTIONS: { type: CollarOuterEndType; label: string; badge: string }[] = [
  { type: 'plain', label: 'Để thẳng', badge: '+L' },
  { type: 'tdc_tdf', label: 'TDC/TDF', badge: '+48' },
  { type: 'nep_c', label: 'Nẹp C', badge: '+12.5' },
  { type: 'be_chan', label: 'Bẻ chân', badge: '+F' },
  { type: 'lcct', label: 'Lưới LCCT', badge: '+20' },
  { type: 'bich_v_out', label: 'Bích V ngoài', badge: 'V30–80' },
  { type: 'bich_v_in', label: 'Bích V trong', badge: 'W−3' },
  { type: 'bich_u', label: 'Bích U rời', badge: 'Lệch' },
];

const COLLAR_SIDE_ORDER: CollarSideId[] = ['a1_refA', 'a1_refB', 'a2_refA', 'a2_refB'];
const WALL_ORDER: WallId[] = ['top', 'bottom', 'left', 'right'];
const COLLAR_WALL_SHORT: Record<WallId, string> = {
  top: 'Cạnh 1',
  bottom: 'Cạnh 2',
  left: 'Cạnh 3',
  right: 'Cạnh 4',
};

function fmtMm(v: number): string {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
}

export interface FaceFeatureInspectorProps {
  feature: FaceFeatureItem;
  config: DuctConfig;
  /** Optional host geometry adapter (e.g. Côn thu vuông - vuông) */
  host?: FaceHostAdapter;
  dragSnapStep: FeatureDragSnapStep;
  onChangeDragSnapStep: (step: FeatureDragSnapStep) => void;
  onUpdateFeature: (featureId: string, patch: Partial<FaceFeatureItem>) => void;
  onAddFeatureBatch?: (items: FaceFeatureItem[], replaceFeatureId?: string) => void;
  onReplaceCategoryFeatures?: (category: FaceFeatureCategory, items: FaceFeatureItem[]) => void;
  onUpdateCategoryFeatures?: (category: FaceFeatureCategory, patch: Partial<FaceFeatureItem>) => void;
  onAddSingleFeature?: (face: FaceId, kind: CreationFeatureKind) => void;
  onDeleteFeature: (featureId: string) => void;
}

export function FaceFeatureInspector({
  feature,
  config,
  host,
  dragSnapStep,
  onChangeDragSnapStep,
  onUpdateFeature,
  onAddFeatureBatch,
  onReplaceCategoryFeatures,
  onUpdateCategoryFeatures,
  onAddSingleFeature,
  onDeleteFeature,
}: FaceFeatureInspectorProps) {
  const siblings = config.faceFeatures ?? [];
  const res = resolveFaceFeature(feature, config, siblings, host);
  const { frame } = res;
  const cat = res.featureCategory;
  const isHoleCollar = cat === 'hole_collar';
  const isTieRod = cat === 'tie_rod';
  const isInnerV = cat === 'inner_v_stiffener';
  const isOuterVFrame = cat === 'outer_v_frame';

  const patch = (p: Partial<FaceFeatureItem>) => onUpdateFeature(feature.id, p);

  const availableFaces: FaceId[] = ['top', 'bottom', 'left', 'right'];
  if (!isInnerV) {
    if (config.c1.type === 'end_cap') availableFaces.push('cap_c1');
    if (config.c2.type === 'end_cap') availableFaces.push('cap_c2');
  }

  const isRoundFamily = isHoleCollar && (feature.holeType === 'round' || feature.holeType === 'oval');
  const isOvalOn = isHoleCollar && feature.holeType === 'oval';
  const isSymLocked =
    feature.ovalSymmetric ?? Math.abs(feature.ovalMargin1Mm - feature.ovalMargin2Mm) < 0.05;
  const squeezeAxisInfo = res.ovalSqueezeUserAxis === 'axis2' ? frame.axis2 : frame.axis1;
  const ovalSuggestion = getOvalSqueezeSuggestion(feature, config, host);

  const updateRectOuterEnd = (endPatch: Partial<EndConnectionConfig>) => {
    patch({
      rectOuterEnd: {
        ...feature.rectOuterEnd,
        ...endPatch,
      },
    });
  };

  const selectOuterEndType = (type: CollarOuterEndType) => {
    const cur = feature.rectOuterEnd;
    if (type === 'bich_v_in' && cur.bichVSpec === 'V80x30') {
      updateRectOuterEnd({ type, bichVSpec: 'V40x40' });
    } else if (type === 'plain') {
      updateRectOuterEnd({ type, plainExtensionMm: 0 });
    } else {
      updateRectOuterEnd({ type });
    }
  };

  const hasRectOverrides = Object.keys(feature.rectBaseEdgeOverrides ?? {}).length > 0;
  const outerConn =
    feature.rectOuterEnd.type === 'end_cap'
      ? createDefaultEndConnection('plain')
      : feature.rectOuterEnd;

  const tieRodSiblings = siblings.filter((s) => getFeatureCategory(s) === 'tie_rod');
  const recommendedTieRodAxis = host
    ? host.getDefaultTieRodAxis()
    : getDefaultTieRodAxis(config.W, config.H);

  return (
    <div className="space-y-3">
      {/* 1. Target Face Selection (hidden for Tyren & Khung V ngoài which span opposite / all 4 walls) */}
      {!isTieRod && !isOuterVFrame && (
        <div className="space-y-1">
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {isInnerV
              ? 'Mặt hàn thanh V trong'
              : res.cutsHole
                ? 'Mặt khoét lỗ'
                : 'Mặt gắn phụ kiện'}
          </div>
          <div className={`grid gap-1 ${availableFaces.length > 4 ? 'grid-cols-3' : 'grid-cols-4'}`}>
            {availableFaces.map((f) => {
              const active = feature.face === f;
              const fFrame = getFaceMetrics(f, config, host);
              return (
                <button
                  key={f}
                  id={`btn-feature-face-${f}`}
                  type="button"
                  onClick={() =>
                    patch({
                      face: f,
                      rectBaseEdgeOverrides: {},
                      ...(!fFrame.isEndCap ? { ovalOrientation: 'along_axis1' } : {}),
                    })
                  }
                  className={`flex flex-col items-center justify-center rounded-md border px-1 py-1 text-center transition-colors ${
                    active
                      ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                      : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                  }`}
                >
                  <span className="max-w-full truncate text-[10.5px] font-bold leading-tight">
                    {FACE_SHORT_LABELS[f]}
                  </span>
                  <span
                    className={`mt-0.5 font-mono text-[9px] leading-none tabular-nums ${
                      active ? 'text-sky-200/85' : 'text-slate-400'
                    }`}
                  >
                    {fmtMm(fFrame.dimX)}×{fmtMm(fFrame.dimZ)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Phase 8C Card E: Tyren tăng cứng (Tie Rod — M10/M12, 7 proportional layouts + free edit) */}
      {isTieRod && (() => {
        const curSize: TieRodSize = feature.tieRodSize ?? 'M10';
        const curAxis: TieRodAxis = feature.tieRodAxis ?? recommendedTieRodAxis;
        const insetD = Math.round(config.L * TIE_ROD_LAYOUT_SPEC.endInsetRatio);
        return (
          <div className="space-y-2.5 rounded-lg border border-amber-500/30 bg-[#0b111b] p-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Cỡ Tyren (Khoét 2 mặt đối diện)
                </span>
                {tieRodSiblings.length > 1 && onUpdateCategoryFeatures && (
                  <button
                    id="btn-tierod-apply-size-all"
                    type="button"
                    onClick={() =>
                      onUpdateCategoryFeatures('tie_rod', {
                        tieRodSize: curSize,
                        diameterMm: getTieRodHoleDiameterMm(curSize),
                      })
                    }
                    className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200 hover:bg-amber-500/28 hover:text-white"
                    title={`Áp cỡ ${curSize} cho toàn bộ ${tieRodSiblings.length} thanh tyren`}
                  >
                    Áp cả {tieRodSiblings.length} thanh
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {TIE_ROD_SIZES.map((sz) => {
                  const active = curSize === sz;
                  const holeD = getTieRodHoleDiameterMm(sz);
                  return (
                    <button
                      key={sz}
                      id={`btn-tierod-size-${sz}`}
                      type="button"
                      onClick={() =>
                        patch({
                          tieRodSize: sz,
                          diameterMm: holeD,
                        })
                      }
                      className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-amber-500/50 hover:text-white'
                      }`}
                    >
                      {sz} <span className="font-mono text-[10px] opacity-80">(Ø{holeD})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1 border-t border-[#1b273a] pt-2">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Trục xuyên (ưu tiên chiều ngắn hơn)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      id: 'vertical' as const,
                      label: 'Trên ↔ Dưới',
                      spanInfo: host
                        ? host.getTieRodAxisSpanMm('vertical')
                        : { minMm: config.H, maxMm: config.H, avgMm: config.H },
                    },
                    {
                      id: 'horizontal' as const,
                      label: 'Trái ↔ Phải',
                      spanInfo: host
                        ? host.getTieRodAxisSpanMm('horizontal')
                        : { minMm: config.W, maxMm: config.W, avgMm: config.W },
                    },
                  ] as const
                ).map((opt) => {
                  const active = curAxis === opt.id;
                  const isRec = recommendedTieRodAxis === opt.id;
                  const spanText =
                    Math.abs(opt.spanInfo.maxMm - opt.spanInfo.minMm) > 0.5
                      ? `${fmtMm(opt.spanInfo.minMm)}–${fmtMm(opt.spanInfo.maxMm)}`
                      : `L=${fmtMm(opt.spanInfo.avgMm)}`;
                  return (
                    <button
                      key={opt.id}
                      id={`btn-tierod-axis-${opt.id}`}
                      type="button"
                      onClick={() => {
                        if (active) return;
                        patch({
                          tieRodAxis: opt.id,
                          face: getTieRodPrimaryFace(opt.id),
                          diameterMm: getTieRodHoleDiameterMm(curSize),
                        });
                      }}
                      className={`flex flex-col items-center rounded-lg border px-2 py-1 text-center transition-colors ${
                        active
                          ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                      }`}
                    >
                      <span className="text-[10.5px] font-semibold">{opt.label}</span>
                      <span className="font-mono text-[9px] text-slate-400">
                        {spanText}
                        {isRec ? ' • Gợi ý' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {onReplaceCategoryFeatures && (
              <div className="space-y-1.5 border-t border-[#1b273a] pt-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold tracking-wider text-slate-400 uppercase">
                    Mẫu bố trí chuẩn (7 kiểu)
                  </span>
                  <span className="font-mono text-[9.5px] text-amber-200/85">
                    d = {insetD} mm
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {TIE_ROD_PATTERN_COUNTS.map((cnt: TieRodPatternCount) => {
                    const active = tieRodSiblings.length === cnt;
                    return (
                      <button
                        key={cnt}
                        id={`btn-tierod-pattern-${cnt}`}
                        type="button"
                        onClick={() => {
                          const batch = buildTieRodPatternBatch(
                            cnt,
                            config,
                            { size: curSize, axis: curAxis },
                            host
                          );
                          onReplaceCategoryFeatures('tie_rod', batch);
                        }}
                        title={`Bố trí nhanh ${cnt} thanh tyren ${curSize} tỷ lệ theo chiều dài L = ${fmtMm(config.L)} mm (d = ${insetD} mm)`}
                        className={`rounded border py-1 font-mono text-[11px] font-bold transition-colors ${
                          active
                            ? 'border-amber-400/80 bg-amber-500/25 text-amber-100'
                            : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-amber-400/50 hover:text-white'
                        }`}
                      >
                        {cnt}
                      </button>
                    );
                  })}
                </div>
                {onAddSingleFeature && (
                  <button
                    id="btn-tierod-add-one"
                    type="button"
                    onClick={() => onAddSingleFeature(getTieRodPrimaryFace(curAxis), 'tie_rod')}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-[#2a3b55] bg-[#131d2c] px-2 py-1 text-[10.5px] font-semibold text-sky-200 transition-colors hover:border-sky-400/60 hover:bg-[#19283d] hover:text-white"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Thêm 1 thanh lẻ (hiện có {tieRodSiblings.length})</span>
                  </button>
                )}
              </div>
            )}

            <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
              {host && (
                <>
                  Đầu uốn <strong className="text-emerald-300">5–10 cm</strong> xuyên{' '}
                  <strong className="text-emerald-300">vuông góc 90°</strong> vách chéo •{' '}
                </>
              )}
              Long đen + ê-cu <strong className="text-amber-200">trong &amp; ngoài</strong> • Keo mặt
              trong • Đầu ren nhô <strong className="text-sky-200">5 mm</strong> • Kéo{' '}
              <strong className="text-sky-200">Tách mảnh</strong> để mở vách xem toàn bộ thanh tyren.
            </div>
          </div>
        );
      })()}

      {/* Phase 8C Card F: Thanh V gia cường lòng trong (NO cutout, NO DXF) */}
      {isInnerV && (() => {
        const curSpec: StiffenerVSpec = feature.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC;
        const curThick: StiffenerVThickness =
          feature.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
        return (
          <div className="space-y-2.5 rounded-lg border border-emerald-500/30 bg-[#0b111b] p-2.5">
            <div className="space-y-1">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Quy cách Thanh V lòng trong
              </div>
              <div className="grid grid-cols-3 gap-1">
                {STIFFENER_V_SPECS.map((sp: StiffenerVSpec) => {
                  const active = curSpec === sp;
                  return (
                    <button
                      key={sp}
                      id={`btn-inner-v-spec-${sp}`}
                      type="button"
                      onClick={() => patch({ stiffenerVSpec: sp })}
                      className={`rounded-md border py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-emerald-500/50 hover:text-white'
                      }`}
                    >
                      {sp.replace('x', '×')}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#1b273a] pt-2">
              <span className="text-[10px] font-semibold text-slate-400">Độ dày thép V:</span>
              <div className="grid grid-cols-3 gap-1">
                {STIFFENER_V_THICKNESSES.map((th: StiffenerVThickness) => {
                  const active = curThick === th;
                  return (
                    <button
                      key={th}
                      id={`btn-inner-v-thick-${th}`}
                      type="button"
                      onClick={() => patch({ stiffenerVThicknessMm: th })}
                      className={`rounded border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:text-white'
                      }`}
                    >
                      {th} mm
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
              Hàn áp sát mặt trong thành ống • Chỉ trượt dọc theo chiều dài{' '}
              <strong className="text-sky-200">L</strong> • Kéo{' '}
              <strong className="text-sky-200">Tách mảnh</strong> để xem tách rời khỏi vách.
            </div>
          </div>
        );
      })()}

      {/* Phase 8C Card G: Khung V gia cường ngoài + Toggle "Xỏ tyren qua khung V ngoài" */}
      {isOuterVFrame && (() => {
        const curSpec: StiffenerVSpec = feature.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC;
        const curThick: StiffenerVThickness =
          feature.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
        const tieRodOn = Boolean(feature.outerVFrameTieRodEnabled);
        const rodSize: TieRodSize = feature.tieRodSize ?? 'M10';
        const rodAxis: TieRodAxis = feature.tieRodAxis ?? recommendedTieRodAxis;
        const rodCount = Math.max(1, Math.min(4, Math.round(feature.outerVFrameTieRodCount ?? 2)));
        const rodPositions = resolveOuterVFrameTieRodPositionsMm(feature, config);
        const spanS = rodAxis === 'vertical' ? config.W : config.H;
        const refSideLabel = rodAxis === 'vertical' ? 'Trái' : 'Trên';

        return (
          <div className="space-y-2.5 rounded-lg border border-sky-500/30 bg-[#0b111b] p-2.5">
            <div className="space-y-1">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Quy cách Khung V bọc 4 mặt ngoài
              </div>
              <div className="grid grid-cols-3 gap-1">
                {STIFFENER_V_SPECS.map((sp: StiffenerVSpec) => {
                  const active = curSpec === sp;
                  return (
                    <button
                      key={sp}
                      id={`btn-outer-v-spec-${sp}`}
                      type="button"
                      onClick={() => patch({ stiffenerVSpec: sp })}
                      className={`rounded-md border py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                      }`}
                    >
                      {sp.replace('x', '×')}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#1b273a] pt-2">
              <span className="text-[10px] font-semibold text-slate-400">Độ dày thép V:</span>
              <div className="grid grid-cols-3 gap-1">
                {STIFFENER_V_THICKNESSES.map((th: StiffenerVThickness) => {
                  const active = curThick === th;
                  return (
                    <button
                      key={th}
                      id={`btn-outer-v-thick-${th}`}
                      type="button"
                      onClick={() => patch({ stiffenerVThicknessMm: th })}
                      className={`rounded border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:text-white'
                      }`}
                    >
                      {th} mm
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Special Workshop Pill-Switch Toggle (same clean style as TDF Vết lõm V, default OFF) */}
            <div className="space-y-2 border-t border-[#1b273a] pt-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10.5px] font-semibold text-slate-100">
                    Xỏ tyren qua khung V ngoài
                  </div>
                  <div className="text-[9.5px] text-slate-400">
                    Khoan xuyên cánh V &amp; vách tôn (chỉ xuất lỗ tyren vào DXF)
                  </div>
                </div>
                <button
                  id="btn-toggle-outer-v-tie-rod"
                  type="button"
                  onClick={() => {
                    if (tieRodOn) {
                      patch({ outerVFrameTieRodEnabled: false });
                    } else {
                      patch({
                        outerVFrameTieRodEnabled: true,
                        tieRodSize: rodSize,
                        tieRodAxis: rodAxis,
                        outerVFrameTieRodCount: rodCount,
                      });
                    }
                  }}
                  aria-pressed={tieRodOn}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    tieRodOn ? 'bg-amber-500' : 'bg-[#263244]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                      tieRodOn ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {tieRodOn && (
                <div className="space-y-2 rounded-md border border-amber-500/30 bg-[#101826] p-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {TIE_ROD_SIZES.map((sz) => {
                      const active = rodSize === sz;
                      const holeD = getTieRodHoleDiameterMm(sz);
                      return (
                        <button
                          key={sz}
                          id={`btn-outer-v-rod-size-${sz}`}
                          type="button"
                          onClick={() => patch({ tieRodSize: sz, diameterMm: holeD })}
                          className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                            active
                              ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                              : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:text-white'
                          }`}
                        >
                          {sz} <span className="font-mono text-[9.5px] opacity-80">(Ø{holeD})</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'vertical' as const, label: 'Trên ↔ Dưới' },
                        { id: 'horizontal' as const, label: 'Trái ↔ Phải' },
                      ] as const
                    ).map((opt) => {
                      const active = rodAxis === opt.id;
                      return (
                        <button
                          key={opt.id}
                          id={`btn-outer-v-rod-axis-${opt.id}`}
                          type="button"
                          onClick={() =>
                            patch({
                              tieRodAxis: opt.id,
                              outerVFrameTieRodPositionsMm: undefined,
                            })
                          }
                          className={`rounded border py-1 text-[10px] font-semibold transition-colors ${
                            active
                              ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                              : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-slate-400">Số thanh xỏ:</span>
                    <div className="grid grid-cols-4 gap-1">
                      {OUTER_V_FRAME_TIE_ROD_COUNTS.map((cnt) => {
                        const active = rodCount === cnt;
                        return (
                          <button
                            key={cnt}
                            id={`btn-outer-v-rod-count-${cnt}`}
                            type="button"
                            onClick={() =>
                              patch({
                                outerVFrameTieRodCount: cnt,
                                outerVFrameTieRodPositionsMm: undefined,
                              })
                            }
                            className={`rounded border px-2 py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                              active
                                ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                                : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:text-white'
                            }`}
                          >
                            {cnt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1 border-t border-[#1c293e] pt-1.5">
                    <div className="flex items-center justify-between text-[9.5px]">
                      <span className="text-slate-400">
                        Tâm thanh từ cạnh <strong className="text-sky-200">{refSideLabel}</strong> (mm)
                      </span>
                      {feature.outerVFrameTieRodPositionsMm && (
                        <button
                          id="btn-outer-v-rod-reset-pos"
                          type="button"
                          onClick={() => patch({ outerVFrameTieRodPositionsMm: undefined })}
                          className="inline-flex items-center gap-0.5 text-sky-300 hover:text-white"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>Chia đều</span>
                        </button>
                      )}
                    </div>
                    <div
                      className={`grid gap-1 ${
                        rodPositions.length <= 2 ? 'grid-cols-2' : 'grid-cols-2'
                      }`}
                    >
                      {rodPositions.map((posMm, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <span className="font-mono text-[9.5px] text-slate-400">#{idx + 1}</span>
                          <NumericDraftInput
                            id={`input-outer-v-rod-pos-${idx}`}
                            value={posMm}
                            min={28}
                            max={Math.max(28, spanS - 28)}
                            step={10}
                            onCommit={(v) => {
                              const nextArr = [...rodPositions];
                              nextArr[idx] = v;
                              patch({ outerVFrameTieRodPositionsMm: nextArr });
                            }}
                            className="w-full rounded border border-[#243247] bg-[#0b111b] px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-amber-200 outline-none focus:border-amber-400"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
              {tieRodOn ? (
                <>
                  Long đen + ê-cu tựa trực tiếp <strong className="text-amber-200">mặt ngoài cánh V</strong>{' '}
                  + đầu ren nhô <strong className="text-sky-200">5 mm</strong> • Trượt khung kéo đồng bộ cả
                  tyren &amp; lỗ DXF.
                </>
              ) : (
                <>
                  Khung thép V khép kín 4 mặt đồng bộ Bích V ngoài • Tự chừa khoảng an toàn tránh chạm
                  bích 2 đầu.
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Phase 8B Card A: Nắp thăm (Inspection Hatch — compact W×L inputs, default 200×200) */}
      {cat === 'inspection_hatch' && (
        <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Kích thước lỗ Nắp thăm (mm)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="input-feature-rect-w"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Rộng lỗ W (mm)
              </label>
              <NumericDraftInput
                id="input-feature-rect-w"
                value={feature.rectWidthMm}
                min={80}
                max={1500}
                step={10}
                onCommit={(v) => patch({ rectWidthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label
                htmlFor="input-feature-rect-l"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Dài lỗ L (mm)
              </label>
              <NumericDraftInput
                id="input-feature-rect-l"
                value={feature.rectLengthMm}
                min={80}
                max={1500}
                step={10}
                onCommit={(v) => patch({ rectLengthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
          </div>
          <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
            Khung nhô <strong className="text-sky-200">30 mm</strong> • Vành bẻ vào{' '}
            <strong className="text-sky-200">20 mm</strong> • Nắp bẻ{' '}
            <strong className="text-sky-200">10 mm</strong> + 4 tai chuồn • Kéo{' '}
            <strong className="text-sky-200">Tách mảnh</strong> để tách nắp xem bên trong.
          </div>
        </div>
      )}

      {/* Phase 8B Card B: Cửa thăm (Access Door — Sheet Metal & EI, default 200×200 + hinge/latch counts) */}
      {cat === 'access_door' && (
        <div className="space-y-2.5 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
          <div className="space-y-1">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Loại Cửa thăm (Lắp chìm bằng mặt)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                id="btn-door-variant-sheet"
                type="button"
                onClick={() => patch({ accessDoorVariant: 'sheet_metal' })}
                className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                  (feature.accessDoorVariant ?? 'sheet_metal') === 'sheet_metal'
                    ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                    : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                }`}
              >
                Cửa thăm tôn
              </button>
              <button
                id="btn-door-variant-ei"
                type="button"
                onClick={() => patch({ accessDoorVariant: 'ei_fire' })}
                className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                  feature.accessDoorVariant === 'ei_fire'
                    ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                    : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-amber-500/50 hover:text-white'
                }`}
              >
                Cửa thăm EI
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="input-feature-rect-w"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Rộng lỗ W (mm)
              </label>
              <NumericDraftInput
                id="input-feature-rect-w"
                value={feature.rectWidthMm}
                min={100}
                max={1500}
                step={10}
                onCommit={(v) => patch({ rectWidthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label
                htmlFor="input-feature-rect-l"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Dài lỗ L (mm)
              </label>
              <NumericDraftInput
                id="input-feature-rect-l"
                value={feature.rectLengthMm}
                min={100}
                max={1500}
                step={10}
                onCommit={(v) => patch({ rectLengthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#1b273a] pt-2">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Cạnh đặt bản lề
            </div>
            <div className="grid grid-cols-4 gap-1">
              {ACCESS_DOOR_HINGE_ORDER.map((edge) => {
                const active = (feature.accessDoorHingeEdge ?? 'right') === edge;
                return (
                  <button
                    key={edge}
                    id={`btn-door-hinge-${edge}`}
                    type="button"
                    onClick={() => patch({ accessDoorHingeEdge: edge })}
                    className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                        : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                    }`}
                  >
                    {ACCESS_DOOR_HINGE_LABELS[edge]}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-slate-400">Số bản lề</div>
                <div className="grid grid-cols-3 gap-1">
                  {ACCESS_DOOR_HARDWARE_COUNTS.map((cnt) => {
                    const active = (feature.accessDoorHingeCount ?? 2) === cnt;
                    return (
                      <button
                        key={cnt}
                        id={`btn-door-hinge-count-${cnt}`}
                        type="button"
                        onClick={() => patch({ accessDoorHingeCount: cnt })}
                        className={`rounded border py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                          active
                            ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                            : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                        }`}
                      >
                        {cnt}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-slate-400">Số chốt cài</div>
                <div className="grid grid-cols-3 gap-1">
                  {ACCESS_DOOR_HARDWARE_COUNTS.map((cnt) => {
                    const active = (feature.accessDoorLatchCount ?? 2) === cnt;
                    return (
                      <button
                        key={cnt}
                        id={`btn-door-latch-count-${cnt}`}
                        type="button"
                        onClick={() => patch({ accessDoorLatchCount: cnt })}
                        className={`rounded border py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                          active
                            ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                            : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                        }`}
                      >
                        {cnt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {(() => {
              const isDoorFree = Boolean(feature.accessDoorFreeRotate);
              const curDoorDeg = normalizeAngleDegSigned(feature.accessDoorRotationDeg ?? 0);
              const d1Start = res.marginAxis1A;
              const d1End = Math.max(d1Start, frame.axis1.spanMm - res.marginAxis1B);
              const snapCheck = snapFeatureRotationDeg(curDoorDeg, frame, d1Start, d1End, 0, 0.35, true);
              const quickTargets = getQuickEdgeAlignTargets(frame, d1Start, d1End, 0, true);
              return (
                <div className="space-y-1.5 border-t border-[#1b273a] pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-400">Góc xoay cửa:</span>
                      <span className="rounded bg-[#131d2c] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                        {fmtMm(curDoorDeg)}°
                      </span>
                      {!isDoorFree && Math.abs(curDoorDeg) > 0.05 && (
                        <button
                          id="btn-door-rot-reset-inline"
                          type="button"
                          onClick={() => patch({ accessDoorRotationDeg: 0 })}
                          title="Đặt lại góc xoay về 0°"
                          className="rounded border border-[#243248] bg-[#131d2c] px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-300 hover:border-sky-400/60 hover:text-white"
                        >
                          0°
                        </button>
                      )}
                    </div>
                    <button
                      id="btn-door-free-rotate"
                      type="button"
                      onClick={() => patch({ accessDoorFreeRotate: !isDoorFree })}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        isDoorFree
                          ? 'border-sky-400/80 bg-sky-500/25 text-sky-100'
                          : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                      }`}
                    >
                      <RotateCw className="h-3 w-3" />
                      Xoay tự do
                    </button>
                  </div>

                  {isDoorFree && (
                    <div className="space-y-1.5 rounded-md border border-sky-500/30 bg-[#0d1624] p-2">
                      <div className="flex items-center gap-2">
                        <input
                          id="slider-door-rot"
                          type="range"
                          min={-180}
                          max={180}
                          step={0.5}
                          value={curDoorDeg}
                          onChange={(e) => {
                            const raw = Number(e.target.value);
                            const snapped = snapFeatureRotationDeg(
                              raw,
                              frame,
                              d1Start,
                              d1End,
                              0,
                              4.5,
                              true
                            );
                            patch({ accessDoorRotationDeg: snapped.angleDeg });
                          }}
                          className="h-1.5 flex-1 cursor-pointer accent-sky-400"
                        />
                        <div className="w-16">
                          <NumericDraftInput
                            id="input-door-rot-deg"
                            value={curDoorDeg}
                            min={-180}
                            max={180}
                            step={1}
                            onCommit={(v) =>
                              patch({ accessDoorRotationDeg: normalizeAngleDegSigned(v) })
                            }
                            className="w-full rounded border border-[#243247] bg-[#111926] px-1.5 py-0.5 text-center font-mono text-[10.5px] font-semibold text-sky-200 outline-none focus:border-sky-400"
                          />
                        </div>
                        <button
                          id="btn-door-rot-reset"
                          type="button"
                          onClick={() => patch({ accessDoorRotationDeg: 0 })}
                          title="Đặt góc về 0°"
                          className="rounded border border-[#243248] bg-[#131d2c] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300 hover:border-sky-400/60 hover:text-white"
                        >
                          0°
                        </button>
                      </div>

                      {quickTargets.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[9.5px] text-slate-400">Căn 90° cạnh:</span>
                          {quickTargets.map((qt, idx) => {
                            const isAt = Math.abs(curDoorDeg - qt.angleDeg) < 0.25;
                            return (
                              <button
                                key={`${qt.label}-${idx}`}
                                id={`btn-door-align-${idx}`}
                                type="button"
                                onClick={() => patch({ accessDoorRotationDeg: qt.angleDeg })}
                                className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                  isAt
                                    ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                                    : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-400/50 hover:text-white'
                                }`}
                              >
                                {qt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-1 text-[9.5px] leading-snug text-slate-400">
                        {snapCheck.snapped && snapCheck.snapLabel ? (
                          <span className="font-semibold text-amber-200">
                            Hít vuông góc: {snapCheck.snapLabel}
                          </span>
                        ) : (
                          <span>Kéo vòng xoay 3D trực tiếp hoặc thanh trượt — tự hít 4 cạnh.</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
            {feature.accessDoorVariant === 'ei_fire' ? (
              <>
                Cánh bọc <strong className="text-amber-200">tấm chống cháy EI trắng</strong> • Khung
                tựa cắt gọn đúng chiều dày cánh • Kéo <strong className="text-sky-200">Tách mảnh</strong>{' '}
                để mở cánh 90°.
              </>
            ) : (
              <>
                Cánh tôn bẻ cạnh <strong className="text-sky-200">10 mm</strong> + gập C tăng cứng{' '}
                <strong className="text-sky-200">15 mm</strong> • Kéo{' '}
                <strong className="text-sky-200">Tách mảnh</strong> để mở cánh 90°.
              </>
            )}
          </div>
        </div>
      )}

      {/* Phase 8B Card C: Ống ren chờ (Threaded Nipple) */}
      {cat === 'threaded_nipple' && (
        <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Thông số Ống ren chờ (mm)
          </div>
          <div className="grid grid-cols-5 gap-1">
            {THREADED_NIPPLE_DIAMETER_PRESETS.map((d) => {
              const active = Math.round(feature.diameterMm) === d;
              return (
                <button
                  key={d}
                  id={`btn-nipple-d-${d}`}
                  type="button"
                  onClick={() => patch({ diameterMm: d })}
                  className={`rounded border py-1 font-mono text-[10px] font-semibold transition-colors ${
                    active
                      ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                      : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                  }`}
                >
                  D{d}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="input-feature-diameter"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Đường kính D (mm)
              </label>
              <NumericDraftInput
                id="input-feature-diameter"
                value={feature.diameterMm}
                min={10}
                max={200}
                step={5}
                onCommit={(v) => patch({ diameterMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label
                htmlFor="input-nipple-length"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Chiều dài L ren (mm)
              </label>
              <NumericDraftInput
                id="input-nipple-length"
                value={feature.nippleLengthMm ?? DEFAULT_THREADED_NIPPLE_LENGTH_MM}
                min={20}
                max={300}
                step={5}
                onCommit={(v) => patch({ nippleLengthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
          </div>
          <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
            Lỗ khoét tròn <strong className="text-sky-200">Ø{fmtMm(res.holeDiameterMm)} mm</strong> •
            Đầu chân trơn hàn vào tôn, nửa ngoài tiện ren chờ.
          </div>
        </div>
      )}

      {/* Phase 8B Card D: Tai treo (Hanging Lug — V & horizontal ⊂ U bracket, NO cutout, NO DXF) */}
      {cat === 'hanging_lug' && (() => {
        const isLugU = feature.lugStyle === 'u_bracket';
        const { canMirrorAlongLength, canMirrorAcrossWidth, oppositeFaceId } =
          frame.mirrorCapability;
        return (
          <div className="space-y-2.5 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
            <div className="space-y-1">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Kiểu Tai treo (Không khoét lỗ)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  id="btn-lug-style-v"
                  type="button"
                  onClick={() => patch({ lugStyle: 'v_bracket' })}
                  className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                    !isLugU
                      ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                      : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-emerald-500/50 hover:text-white'
                  }`}
                >
                  Tai treo V
                </button>
                <button
                  id="btn-lug-style-u"
                  type="button"
                  onClick={() => {
                    if (isLugU) return;
                    const moveTop = feature.face === 'left' || feature.face === 'right';
                    patch(
                      moveTop
                        ? {
                            lugStyle: 'u_bracket',
                            face: 'top',
                            axis2Ref: 'refA',
                            axis2Centered: false,
                            axis2OffsetMm: 20,
                            lugRotationDeg: 0,
                          }
                        : { lugStyle: 'u_bracket' }
                    );
                  }}
                  className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                    isLugU
                      ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                      : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-emerald-500/50 hover:text-white'
                  }`}
                >
                  Tai treo U (⊂)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              <div>
                <label htmlFor="input-lug-width" className="mb-0.5 block text-[9.5px] text-slate-400">
                  Rộng
                </label>
                <NumericDraftInput
                  id="input-lug-width"
                  value={feature.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM}
                  min={25}
                  max={150}
                  step={5}
                  onCommit={(v) => patch({ lugWidthMm: v })}
                  className="w-full rounded border border-[#243247] bg-[#111926] px-1 py-1 text-center font-mono text-[11px] font-semibold text-emerald-200 outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label htmlFor="input-lug-base" className="mb-0.5 block text-[9.5px] text-slate-400">
                  Cánh ốp
                </label>
                <NumericDraftInput
                  id="input-lug-base"
                  value={feature.lugBaseLegMm ?? DEFAULT_LUG_BASE_LEG_MM}
                  min={25}
                  max={150}
                  step={5}
                  onCommit={(v) => patch({ lugBaseLegMm: v })}
                  className="w-full rounded border border-[#243247] bg-[#111926] px-1 py-1 text-center font-mono text-[11px] font-semibold text-emerald-200 outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label
                  htmlFor="input-lug-project"
                  className="mb-0.5 block text-[9.5px] text-slate-400"
                >
                  {isLugU ? 'Cao thân' : 'Cánh vươn'}
                </label>
                <NumericDraftInput
                  id="input-lug-project"
                  value={feature.lugProjectLegMm ?? DEFAULT_LUG_PROJECT_LEG_MM}
                  min={25}
                  max={150}
                  step={5}
                  onCommit={(v) => patch({ lugProjectLegMm: v })}
                  className="w-full rounded border border-[#243247] bg-[#111926] px-1 py-1 text-center font-mono text-[11px] font-semibold text-emerald-200 outline-none focus:border-emerald-400"
                />
              </div>
              <div>
                <label
                  htmlFor="input-lug-thickness"
                  className="mb-0.5 block text-[9.5px] text-slate-400"
                >
                  Dày (mm)
                </label>
                <NumericDraftInput
                  id="input-lug-thickness"
                  value={feature.lugThicknessMm ?? DEFAULT_LUG_THICKNESS_MM}
                  min={1.2}
                  max={6}
                  step={0.5}
                  onCommit={(v) => patch({ lugThicknessMm: v })}
                  className="w-full rounded border border-[#243247] bg-[#111926] px-1 py-1 text-center font-mono text-[11px] font-semibold text-emerald-200 outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[#1b273a] pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-slate-400">Lỗ ti treo:</span>
                <div className="flex items-center gap-1">
                  {HANGING_LUG_HOLE_DIAMETERS.map((d) => {
                    const active = (feature.lugHoleDiameterMm ?? 12) === d;
                    return (
                      <button
                        key={d}
                        id={`btn-lug-hole-d-${d}`}
                        type="button"
                        onClick={() => patch({ lugHoleDiameterMm: d })}
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                          active
                            ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-100'
                            : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:text-white'
                        }`}
                      >
                        D{d}
                      </button>
                    );
                  })}
                  <div className="ml-1 inline-flex rounded border border-[#243248] bg-[#131d2c] p-0.5">
                    <button
                      id="btn-lug-hole-oval"
                      type="button"
                      onClick={() => patch({ lugHoleShape: 'oval' })}
                      className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                        (feature.lugHoleShape ?? 'oval') === 'oval'
                          ? 'bg-emerald-500/25 text-emerald-100'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Oval
                    </button>
                    <button
                      id="btn-lug-hole-round"
                      type="button"
                      onClick={() => patch({ lugHoleShape: 'round' })}
                      className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                        feature.lugHoleShape === 'round'
                          ? 'bg-emerald-500/25 text-emerald-100'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Tròn
                    </button>
                  </div>
                </div>
              </div>

              {(() => {
                const isLugFree = Boolean(feature.lugFreeRotate);
                const curLugDeg = normalizeAngleDeg360(feature.lugRotationDeg ?? 0);
                const d1Start = res.marginAxis1A;
                const d1End = Math.max(d1Start, frame.axis1.spanMm - res.marginAxis1B);
                const autoRad = res.autoSeamPerpRad ?? 0;
                const snapCheck = snapFeatureRotationDeg(
                  curLugDeg,
                  frame,
                  d1Start,
                  d1End,
                  autoRad,
                  0.35,
                  false
                );
                const quickTargets = getQuickEdgeAlignTargets(frame, d1Start, d1End, autoRad, false);
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-semibold text-slate-400">Hướng treo:</span>
                        <span className="rounded bg-[#131d2c] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                          {fmtMm(curLugDeg)}°
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          id="btn-lug-rotate-90"
                          type="button"
                          onClick={() => {
                            const nextDeg = normalizeAngleDeg360(
                              Math.round(curLugDeg / 90) * 90 + 90
                            );
                            patch({ lugFreeRotate: false, lugRotationDeg: nextDeg });
                          }}
                          title="Xoay tiếp +90° liên tục quanh 4 hướng"
                          className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/18 px-2 py-0.5 text-[10px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30 hover:text-white"
                        >
                          <RotateCw className="h-3 w-3" />
                          Xoay 90°
                        </button>
                        <button
                          id="btn-lug-free-rotate"
                          type="button"
                          onClick={() => patch({ lugFreeRotate: !isLugFree })}
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                            isLugFree
                              ? 'border-amber-400/80 bg-amber-500/22 text-amber-100'
                              : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-emerald-400/60 hover:text-white'
                          }`}
                        >
                          Xoay tự do
                        </button>
                      </div>
                    </div>

                    {isLugFree && (
                      <div className="space-y-1.5 rounded-md border border-emerald-500/30 bg-[#0d1624] p-2">
                        <div className="flex items-center gap-2">
                          <input
                            id="slider-lug-rot"
                            type="range"
                            min={0}
                            max={360}
                            step={0.5}
                            value={curLugDeg}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const snapped = snapFeatureRotationDeg(
                                raw,
                                frame,
                                d1Start,
                                d1End,
                                autoRad,
                                4.5,
                                false
                              );
                              patch({ lugRotationDeg: snapped.angleDeg });
                            }}
                            className="h-1.5 flex-1 cursor-pointer accent-emerald-400"
                          />
                          <div className="w-16">
                            <NumericDraftInput
                              id="input-lug-rot-deg"
                              value={curLugDeg}
                              min={0}
                              max={360}
                              step={1}
                              onCommit={(v) =>
                                patch({ lugRotationDeg: normalizeAngleDeg360(v) })
                              }
                              className="w-full rounded border border-[#243247] bg-[#111926] px-1.5 py-0.5 text-center font-mono text-[10.5px] font-semibold text-emerald-200 outline-none focus:border-emerald-400"
                            />
                          </div>
                          <button
                            id="btn-lug-rot-reset"
                            type="button"
                            onClick={() => patch({ lugRotationDeg: 0 })}
                            title="Đặt lại hướng mặc định 0°"
                            className="rounded border border-[#243248] bg-[#131d2c] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300 hover:border-emerald-400/60 hover:text-white"
                          >
                            0°
                          </button>
                        </div>

                        {quickTargets.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[9.5px] text-slate-400">Căn 90° cạnh:</span>
                            {quickTargets.map((qt, idx) => {
                              const isAt = Math.abs(curLugDeg - qt.angleDeg) < 0.25;
                              return (
                                <button
                                  key={`${qt.label}-${idx}`}
                                  id={`btn-lug-align-${idx}`}
                                  type="button"
                                  onClick={() => patch({ lugRotationDeg: qt.angleDeg })}
                                  className={`rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                    isAt
                                      ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                                      : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-emerald-400/50 hover:text-white'
                                  }`}
                                >
                                  {qt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="text-[9.5px] leading-snug text-slate-400">
                          {snapCheck.snapped && snapCheck.snapLabel ? (
                            <span className="font-semibold text-amber-200">
                              Hít vuông góc: {snapCheck.snapLabel}
                            </span>
                          ) : (
                            <span>Kéo vòng xoay 3D trực tiếp hoặc thanh trượt — tự hít 4 cạnh.</span>
                          )}
                        </div>
                      </div>
                    )}

                    {res.nearestSeamEdgeLabel && (
                      <div className="text-[9.5px] leading-snug text-slate-400">
                        Mặc định <span className="font-mono text-emerald-200">0°</span> tự căn vuông góc{' '}
                        <span className="text-slate-200">{res.nearestSeamEdgeLabel}</span>.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {onAddFeatureBatch && (
              <div className="space-y-1.5 border-t border-[#1b273a] pt-2">
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  {isLugU
                    ? `Nhân đối xứng 4 góc trên mặt ${FACE_SHORT_LABELS[feature.face]} (2 chạm)`
                    : 'Nhân đối xứng 4 góc (2 chạm)'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    id="btn-lug-mirror-length"
                    type="button"
                    disabled={!canMirrorAlongLength}
                    onClick={() => {
                      const created = buildMirrorLugAlongLength(feature, config, host);
                      if (created.length > 0) onAddFeatureBatch(created);
                    }}
                    title={
                      canMirrorAlongLength
                        ? isLugU
                          ? `Nhân tai treo U trên mặt ${FACE_SHORT_LABELS[feature.face]} sang đầu đối diện (${frame.axis1.refALabel} ↔ ${frame.axis1.refBLabel})`
                          : `Nhân tai treo V đang chọn sang đầu đối diện (${frame.axis1.refALabel} ↔ ${frame.axis1.refBLabel}) trên cùng mặt`
                        : 'Mặt này không hỗ trợ đối xứng dọc'
                    }
                    className={`rounded-md border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                      canMirrorAlongLength
                        ? 'border-emerald-500/45 bg-emerald-500/14 text-emerald-100 hover:bg-emerald-500/25 hover:text-white'
                        : 'cursor-not-allowed border-[#1d2738] bg-[#0d1420] text-slate-500'
                    }`}
                  >
                    Đối xứng dọc
                  </button>

                  {isLugU ? (
                    <button
                      id="btn-lug-mirror-width"
                      type="button"
                      disabled={!canMirrorAcrossWidth}
                      onClick={() => {
                        const created = buildMirrorLugAcrossWidth(feature, config, host);
                        if (created.length > 0) onAddFeatureBatch(created);
                      }}
                      title={
                        canMirrorAcrossWidth
                          ? `Nhân toàn bộ tai treo U trên mặt ${FACE_SHORT_LABELS[feature.face]} sang mép ngang đối diện (${frame.axis2.refALabel} ↔ ${frame.axis2.refBLabel})`
                          : 'Mặt này không hỗ trợ đối xứng ngang'
                      }
                      className={`rounded-md border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                        canMirrorAcrossWidth
                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-100 hover:bg-sky-500/28 hover:text-white'
                          : 'cursor-not-allowed border-[#1d2738] bg-[#0d1420] text-slate-500'
                      }`}
                    >
                      Đối xứng ngang
                    </button>
                  ) : (
                    <button
                      id="btn-lug-mirror-opposite-face"
                      type="button"
                      disabled={!oppositeFaceId}
                      onClick={() => {
                        const created = buildMirrorLugsToOppositeFace(feature, config, host);
                        if (created.length > 0) onAddFeatureBatch(created);
                      }}
                      title={
                        oppositeFaceId
                          ? `Nhân toàn bộ tai treo V trên mặt ${FACE_SHORT_LABELS[feature.face]} sang mặt ${FACE_SHORT_LABELS[oppositeFaceId]}`
                          : 'Mặt này không có mặt đối diện tương đương'
                      }
                      className={`rounded-md border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
                        oppositeFaceId
                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-100 hover:bg-sky-500/28 hover:text-white'
                          : 'cursor-not-allowed border-[#1d2738] bg-[#0d1420] text-slate-500'
                      }`}
                    >
                      Sang mặt đối diện
                      {oppositeFaceId ? ` (${FACE_SHORT_LABELS[oppositeFaceId]})` : ''}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 2 & 3. Streamlined 2-Option Hole Shape Selector & Dimensions (hole_collar ONLY) */}
      {isHoleCollar && (
        <>
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Kiểu lỗ và cổ trích
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                id="btn-feature-type-rect"
                type="button"
                onClick={() => patch({ holeType: 'rect' })}
                className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                  feature.holeType === 'rect'
                    ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                    : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                }`}
              >
                Vuông
              </button>
              <button
                id="btn-feature-type-round"
                type="button"
                onClick={() => {
                  if (!isRoundFamily) patch({ holeType: 'round' });
                }}
                className={`rounded-lg border px-2 py-1.5 text-center text-[11px] font-semibold transition-colors ${
                  isRoundFamily
                    ? 'border-sky-400/75 bg-sky-500/22 text-sky-100'
                    : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50 hover:text-white'
                }`}
              >
                Tròn
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
            {feature.holeType === 'rect' && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="input-feature-rect-w"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Rộng lỗ{' '}
                {frame.isEndCap
                  ? '(W)'
                  : `(ngang ${fmtMm(res.localAxis2SpanMm ?? frame.axis2.spanMm)})`}
              </label>
              <NumericDraftInput
                id="input-feature-rect-w"
                value={feature.rectWidthMm}
                min={20}
                max={3000}
                step={10}
                onCommit={(v) => patch({ rectWidthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label
                htmlFor="input-feature-rect-l"
                className="mb-1 block text-[10px] text-slate-400"
              >
                Dài lỗ {frame.isEndCap ? '(H)' : `(dọc ${fmtMm(frame.axis1.spanMm)})`}
              </label>
              <NumericDraftInput
                id="input-feature-rect-l"
                value={feature.rectLengthMm}
                min={20}
                max={3000}
                step={10}
                onCommit={(v) => patch({ rectLengthMm: v })}
                className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
              />
            </div>
          </div>
        )}

        {isRoundFamily && (
          <>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor="input-feature-diameter"
                  className="mb-1 block text-[10px] text-slate-400"
                >
                  Đường kính gốc D (mm)
                </label>
                <NumericDraftInput
                  id="input-feature-diameter"
                  value={feature.diameterMm}
                  min={40}
                  max={2000}
                  step={10}
                  onCommit={(v) => patch({ diameterMm: v })}
                  className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
                />
              </div>
              {/* Rotate 90° kept ONLY on End Caps; on 4 body walls Oval always runs along duct length L */}
              {isOvalOn && frame.isEndCap && (
                <button
                  id="btn-oval-rotate"
                  type="button"
                  onClick={() =>
                    patch({
                      ovalOrientation:
                        feature.ovalOrientation === 'along_axis1' ? 'along_axis2' : 'along_axis1',
                    })
                  }
                  className="rounded-md border border-[#2a3b55] bg-[#152236] px-2 py-1.5 text-[10px] font-semibold text-sky-200 transition-colors hover:border-sky-400/60 hover:text-white"
                  title="Xoay hướng trục lớn Oval dẹt trên mặt bịt"
                >
                  {feature.ovalOrientation === 'along_axis1' ? 'Ngang W' : 'Xoay 90°'}
                </button>
              )}
            </div>

            {/* Diameter Tolerance Mode (±3 mm) */}
            <div className="space-y-1">
              <div className="text-[10px] text-slate-400">
                Dung sai đường kính D (khe hở đều 1.5 mm)
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  id="btn-tol-hole-exact"
                  type="button"
                  onClick={() => patch({ diameterToleranceMode: 'hole_exact' })}
                  className={`rounded-md border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                    feature.diameterToleranceMode === 'hole_exact'
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-[#233248] bg-[#131d2c] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Lỗ đúng D (Cổ −3)
                </button>
                <button
                  id="btn-tol-collar-exact"
                  type="button"
                  onClick={() => patch({ diameterToleranceMode: 'collar_exact' })}
                  className={`rounded-md border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                    feature.diameterToleranceMode === 'collar_exact'
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-[#233248] bg-[#131d2c] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Cổ đúng D (Lỗ +3)
                </button>
              </div>
            </div>

            {/* Auto 1-click suggestion when Round hole doesn't fit cleanly on host face */}
            {ovalSuggestion.needed && (
              <button
                id="btn-suggest-squeeze-oval"
                type="button"
                onClick={() =>
                  patch(
                    buildEnableOvalPatch(
                      feature,
                      config,
                      ovalSuggestion.suggestedMarginMm,
                      host
                    )
                  )
                }
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-500/18 px-2 py-1.5 text-center text-[10.5px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/28 hover:text-white"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>
                  Không đủ đất → Bóp Elip (chừa 2 mép {ovalSuggestion.suggestedMarginMm} mm)
                </span>
              </button>
            )}

            {/* Compact Bóp Elip Toggle Switch (merged inside Cổ tròn) */}
            <div className="flex items-center justify-between border-t border-[#1e2b3e] pt-2">
              <span className="text-[10.5px] font-semibold text-slate-200">Bóp Elip</span>
              <button
                id="btn-toggle-oval-squeeze"
                type="button"
                onClick={() =>
                  patch(
                    isOvalOn
                      ? buildDisableOvalPatch(feature, config, host)
                      : buildEnableOvalPatch(feature, config, undefined, host)
                  )
                }
                aria-pressed={isOvalOn}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  isOvalOn ? 'bg-sky-500' : 'bg-[#263244]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                    isOvalOn ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Round readout when Bóp Elip is OFF */}
            {!isOvalOn && (
              <div
                id="readout-round-dims"
                className="flex items-center justify-between rounded bg-[#111a28] px-2 py-1 font-mono text-[10.5px] text-slate-200"
              >
                <span>
                  Lỗ: <strong className="text-sky-300">Ø{fmtMm(res.holeDiameterMm)}</strong>
                </span>
                <span>
                  Cổ: <strong className="text-emerald-300">Ø{fmtMm(res.collarDiameterMm)}</strong>
                </span>
              </div>
            )}

            {/* Streamlined Bóp Elip row: 1 single row (Cách mép A — 🔗 — Cách mép B) + 1 readout line */}
            {isOvalOn && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                  <div>
                    <label
                      htmlFor="input-oval-m1"
                      className="mb-0.5 block text-[10px] text-slate-400"
                    >
                      Cách mép {squeezeAxisInfo.refALabel}
                    </label>
                    <NumericDraftInput
                      id="input-oval-m1"
                      value={feature.ovalMargin1Mm}
                      min={-200}
                      max={2000}
                      step={5}
                      onCommit={(v) =>
                        patch(
                          isSymLocked
                            ? {
                                ovalSizingMode: 'two_margins',
                                ovalSymmetric: true,
                                ovalMargin1Mm: v,
                                ovalMargin2Mm: v,
                              }
                            : {
                                ovalSizingMode: 'two_margins',
                                ovalSymmetric: false,
                                ovalMargin1Mm: v,
                              }
                        )
                      }
                      className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
                    />
                  </div>
                  <button
                    id="btn-oval-sym-lock"
                    type="button"
                    onClick={() => {
                      if (isSymLocked) {
                        patch({ ovalSymmetric: false });
                      } else {
                        const avg =
                          Math.round(((feature.ovalMargin1Mm + feature.ovalMargin2Mm) * 0.5) * 10) /
                          10;
                        patch({
                          ovalSizingMode: 'two_margins',
                          ovalSymmetric: true,
                          ovalMargin1Mm: avg,
                          ovalMargin2Mm: avg,
                        });
                      }
                    }}
                    aria-pressed={isSymLocked}
                    title={
                      isSymLocked
                        ? 'Khóa đối xứng ĐANG BẬT (đồng bộ 2 mép) — Bấm để mở khóa đặt lệch'
                        : 'Đang mở khóa đặt lệch 2 mép — Bấm để khóa đối xứng (căn giữa)'
                    }
                    className={`mb-0.5 flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                      isSymLocked
                        ? 'border-sky-400/75 bg-sky-500/22 text-sky-200 hover:bg-sky-500/32'
                        : 'border-[#26344a] bg-[#131d2c] text-slate-400 hover:border-sky-400/50 hover:text-slate-100'
                    }`}
                  >
                    {isSymLocked ? (
                      <Link2 className="h-3.5 w-3.5" />
                    ) : (
                      <Unlink2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <div>
                    <label
                      htmlFor="input-oval-m2"
                      className="mb-0.5 block text-[10px] text-slate-400"
                    >
                      Cách mép {squeezeAxisInfo.refBLabel}
                    </label>
                    <NumericDraftInput
                      id="input-oval-m2"
                      value={feature.ovalMargin2Mm}
                      min={-200}
                      max={2000}
                      step={5}
                      onCommit={(v) =>
                        patch(
                          isSymLocked
                            ? {
                                ovalSizingMode: 'two_margins',
                                ovalSymmetric: true,
                                ovalMargin1Mm: v,
                                ovalMargin2Mm: v,
                              }
                            : {
                                ovalSizingMode: 'two_margins',
                                ovalSymmetric: false,
                                ovalMargin2Mm: v,
                              }
                        )
                      }
                      className="w-full rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
                    />
                  </div>
                </div>

                {/* Single auto-calculated Oval info line */}
                <div
                  id="readout-oval-dims"
                  className="flex items-center justify-between rounded bg-[#111a28] px-2 py-1 font-mono text-[10px] text-slate-200"
                >
                  <span className="font-sans text-slate-400">Sau bóp (Oval dẹt):</span>
                  <strong className="text-sky-300">
                    {fmtMm(res.ovalHoleBMm)} × {fmtMm(res.ovalHoleAMm)} mm
                  </strong>
                </div>
              </div>
            )}
          </>
        )}
          </div>
        </>
      )}

      {/* 4. Position & Direct-Drag Snap Step Selector (10 / 20 / 50 / Tự do) */}
      <div className="space-y-2 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {isInnerV || isOuterVFrame
              ? 'Vị trí dọc ống (L)'
              : isTieRod
                ? 'Vị trí thanh đang chọn'
                : isOvalOn && !frame.isEndCap
                  ? 'Vị trí dọc ống'
                  : res.cutsHole
                    ? 'Vị trí (từ mép lỗ)'
                    : 'Vị trí (từ mép tai)'}
          </div>
          <div className="inline-flex items-center gap-0.5 rounded bg-[#131d2c] p-0.5 text-[9.5px]">
            <Move className="mx-1 h-2.5 w-2.5 text-sky-400" />
            {FEATURE_DRAG_SNAP_STEPS.map((st) => {
              const active = dragSnapStep === st;
              return (
                <button
                  key={st}
                  id={`btn-snap-${st}`}
                  type="button"
                  onClick={() => onChangeDragSnapStep(st)}
                  title={st === 0 ? 'Kéo thả tự do (1 mm)' : `Kéo thả theo bước lưới ${st} mm`}
                  className={`rounded px-1.5 py-0.5 font-mono font-semibold transition-colors ${
                    active
                      ? 'bg-sky-500/30 text-sky-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st === 0 ? 'Tự do' : st}
                </button>
              );
            })}
          </div>
        </div>

        {(res.regionId === 'collar_c1' || res.regionId === 'collar_c2') && (
          <div className="rounded bg-sky-500/12 px-2 py-1 text-[10px] font-medium text-sky-200 ring-1 ring-sky-400/25">
            Đang gắn vuông góc trên{' '}
            <strong>
              Mặt chuyển vuông ({res.regionId === 'collar_c1' ? 'Kết nối 1' : 'Kết nối 2'})
            </strong>
          </div>
        )}

        {/* Axis 1 (hidden only if end-cap oval is squeezed along axis1) */}
        {!(isOvalOn && res.ovalSqueezeUserAxis === 'axis1') && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-300">
                Cách{' '}
                <strong className="text-sky-200">
                  {feature.axis1Ref === 'refA' ? frame.axis1.refALabel : frame.axis1.refBLabel}
                </strong>
              </span>
              <div className="flex items-center gap-1">
                <button
                  id="btn-flip-axis1-ref"
                  type="button"
                  onClick={() => patch(buildFlipRefPatch(feature, 'axis1', config, host))}
                  className="inline-flex items-center gap-0.5 rounded bg-[#162234] px-1.5 py-0.5 text-[9.5px] font-medium text-sky-300 hover:bg-[#20324b]"
                  title={`Đảo đo từ ${frame.axis1.refALabel} ↔ ${frame.axis1.refBLabel}`}
                >
                  <ArrowLeftRight className="h-2.5 w-2.5" />
                  <span>
                    {feature.axis1Ref === 'refA' ? frame.axis1.refBLabel : frame.axis1.refALabel}
                  </span>
                </button>
                <button
                  id="btn-center-axis1"
                  type="button"
                  onClick={() => patch({ axis1Centered: true })}
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                    feature.axis1Centered
                      ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/50'
                      : 'bg-[#162234] text-slate-300 hover:text-white'
                  }`}
                >
                  Căn giữa
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <NumericDraftInput
                id="input-feature-axis1-offset"
                value={feature.axis1Ref === 'refA' ? res.marginAxis1A : res.marginAxis1B}
                min={-500}
                max={3000}
                step={dragSnapStep || 10}
                onCommit={(v) => patch({ axis1Centered: false, axis1OffsetMm: v })}
                className="w-24 rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-slate-100 outline-none focus:border-sky-400"
              />
              <span className="font-mono text-[10px] text-slate-400">
                mm • Đầu kia:{' '}
                {fmtMm(feature.axis1Ref === 'refA' ? res.marginAxis1B : res.marginAxis1A)}
              </span>
            </div>
          </div>
        )}

        {/* Axis 2 (hidden when Bóp Elip controls axis2 OR for Axis-1-only V stiffeners) */}
        {!(isOvalOn && res.ovalSqueezeUserAxis === 'axis2') && !res.isDragAxis1Only && (
          <div className="space-y-1 border-t border-[#1a2536] pt-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-300">
                Cách{' '}
                <strong className="text-sky-200">
                  {feature.axis2Ref === 'refA' ? frame.axis2.refALabel : frame.axis2.refBLabel}
                </strong>
              </span>
              <div className="flex items-center gap-1">
                <button
                  id="btn-flip-axis2-ref"
                  type="button"
                  onClick={() => patch(buildFlipRefPatch(feature, 'axis2', config, host))}
                  className="inline-flex items-center gap-0.5 rounded bg-[#162234] px-1.5 py-0.5 text-[9.5px] font-medium text-sky-300 hover:bg-[#20324b]"
                  title={`Đảo đo từ ${frame.axis2.refALabel} ↔ ${frame.axis2.refBLabel}`}
                >
                  <ArrowLeftRight className="h-2.5 w-2.5" />
                  <span>
                    {feature.axis2Ref === 'refA' ? frame.axis2.refBLabel : frame.axis2.refALabel}
                  </span>
                </button>
                <button
                  id="btn-center-axis2"
                  type="button"
                  onClick={() => patch({ axis2Centered: true })}
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                    feature.axis2Centered
                      ? 'bg-sky-500/30 text-sky-100 ring-1 ring-sky-400/50'
                      : 'bg-[#162234] text-slate-300 hover:text-white'
                  }`}
                >
                  Căn giữa
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <NumericDraftInput
                id="input-feature-axis2-offset"
                value={feature.axis2Ref === 'refA' ? res.marginAxis2A : res.marginAxis2B}
                min={-500}
                max={3000}
                step={dragSnapStep || 5}
                onCommit={(v) => patch({ axis2Centered: false, axis2OffsetMm: v })}
                className="w-24 rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-slate-100 outline-none focus:border-sky-400"
              />
              <span className="font-mono text-[10px] text-slate-400">
                mm • Cạnh kia:{' '}
                {fmtMm(feature.axis2Ref === 'refA' ? res.marginAxis2B : res.marginAxis2A)}
              </span>
            </div>
          </div>
        )}

        <p className="text-[9.5px] leading-snug text-slate-400">
          {isTieRod
            ? 'Giữ chuột trái kéo trực tiếp thanh tyren trên 3D hoặc lỗ tròn trên 2D — 2 lỗ đối diện luôn dịch chuyển đồng bộ.'
            : isInnerV || isOuterVFrame
              ? 'Giữ chuột trái kéo trực tiếp dọc theo chiều dài ống L trên 3D hoặc vạch định vị nét đứt trên 2D.'
              : res.cutsHole
                ? 'Giữ chuột trái kéo trực tiếp đối tượng đang chọn trên 3D hoặc 2D để trượt theo bước lưới.'
                : 'Giữ chuột trái kéo trực tiếp tai treo trên 3D hoặc dấu định vị nét đứt trên 2D.'}
        </p>
      </div>

      {/* 5. Non-blocking Amber Warnings */}
      {res.warnings.length > 0 && (
        <div
          id="feature-warnings-box"
          className="space-y-1 rounded-lg border border-amber-500/45 bg-amber-500/12 p-2 text-[10.5px] leading-snug text-amber-200"
        >
          {res.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* 6. Attachment on Hole (hole_collar ONLY) */}
      {isHoleCollar && (
      <div className="space-y-2 border-t border-[#1e2b3e] pt-2.5">
        <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
          Chi tiết gắn lên lỗ
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            id="btn-attach-none"
            type="button"
            onClick={() => patch({ attachmentType: 'none' })}
            className={`rounded-lg border px-2 py-1.5 text-center text-[10.5px] font-semibold transition-colors ${
              feature.attachmentType === 'none'
                ? 'border-sky-400/75 bg-sky-500/20 text-sky-100'
                : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50'
            }`}
          >
            Chỉ trổ lỗ rỗng
          </button>
          <button
            id="btn-attach-straight-collar"
            type="button"
            onClick={() => patch({ attachmentType: 'straight_collar' })}
            className={`rounded-lg border px-2 py-1.5 text-center text-[10.5px] font-semibold transition-colors ${
              feature.attachmentType === 'straight_collar'
                ? 'border-sky-400/75 bg-sky-500/20 text-sky-100'
                : 'border-[#243248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50'
            }`}
          >
            Cổ trích thẳng rời
          </button>
          <button
            type="button"
            disabled
            className="col-span-2 flex cursor-not-allowed items-center justify-between rounded-lg border border-[#1d2738] bg-[#0d1420] px-2 py-1 text-[10px] text-slate-500"
          >
            <span>Chân rẽ côn</span>
            <span className="inline-flex items-center gap-0.5 text-[9px]">
              <Lock className="h-2.5 w-2.5" />
              Chặng sau
            </span>
          </button>
        </div>

        {/* Straight Collar Configuration */}
        {feature.attachmentType === 'straight_collar' && (
          <div className="space-y-2.5 rounded-lg border border-[#223045] bg-[#0b111b] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="input-collar-length"
                className="text-[10.5px] font-medium text-slate-300"
              >
                Chiều dài cổ (L cổ)
              </label>
              <div className="flex items-center gap-1">
                <NumericDraftInput
                  id="input-collar-length"
                  value={feature.collarLengthMm}
                  min={20}
                  max={1000}
                  step={10}
                  onCommit={(v) => patch({ collarLengthMm: v })}
                  className="w-20 rounded border border-[#243247] bg-[#111926] px-2 py-1 text-center font-mono text-xs font-semibold text-sky-200 outline-none focus:border-sky-400"
                />
                <span className="font-mono text-[10px] text-slate-400">mm</span>
              </div>
            </div>

            {/* Round & Oval Collar Controls */}
            {isRoundFamily && (
              <div className="space-y-2 border-t border-[#1b273a] pt-2">
                <div className="rounded bg-[#111a28] px-2 py-1.5 text-[10px] leading-snug text-slate-300">
                  Đầu gắn lỗ: <strong className="text-sky-200">Bẻ chân ra 10 mm</strong> áp mặt
                  trong lòng ống (đút từ trong ra ngoài, không vấu răng cưa).
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10.5px] font-semibold text-slate-200">Lăn gân cổ</div>
                    <div className="text-[9.5px] text-slate-400">
                      2 gân: sát thành ống &amp; cách miệng 20 mm
                    </div>
                  </div>
                  <button
                    id="btn-toggle-collar-beads"
                    type="button"
                    onClick={() => patch({ rollBeadsEnabled: !feature.rollBeadsEnabled })}
                    aria-pressed={feature.rollBeadsEnabled}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      feature.rollBeadsEnabled ? 'bg-sky-500' : 'bg-[#263244]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        feature.rollBeadsEnabled ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* Square Collar Controls */}
            {feature.holeType === 'rect' && (
              <div className="space-y-2.5 border-t border-[#1b273a] pt-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Đầu gắn lỗ (Bẻ chân ra)
                    </span>
                    {hasRectOverrides && (
                      <button
                        type="button"
                        onClick={() => patch({ rectBaseEdgeOverrides: {} })}
                        className="inline-flex items-center gap-0.5 text-[9.5px] text-sky-300 hover:text-white"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>Tự động</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-300">Bản rộng chân bẻ</span>
                    <div className="flex items-center gap-1">
                      <NumericDraftInput
                        id="input-rect-base-flange"
                        value={feature.rectBaseFlangeWidthMm}
                        min={5}
                        max={100}
                        step={5}
                        onCommit={(v) => patch({ rectBaseFlangeWidthMm: v })}
                        className="w-16 rounded border border-[#243247] bg-[#111926] px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-amber-200 outline-none focus:border-sky-400"
                      />
                      <span className="font-mono text-[10px] text-slate-400">mm</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {COLLAR_SIDE_ORDER.map((sideId) => {
                      const info = res.rectBaseSides[sideId];
                      const isOut = info.mode === 'out';
                      return (
                        <button
                          key={sideId}
                          id={`btn-rect-base-side-${sideId}`}
                          type="button"
                          onClick={() =>
                            patch({
                              rectBaseEdgeOverrides: {
                                ...feature.rectBaseEdgeOverrides,
                                [sideId]: isOut ? 'straight' : 'out',
                              },
                            })
                          }
                          title={`Phía ${info.label} (cách biên ${fmtMm(info.marginMm)} mm) — Nhấn để đổi Bẻ chân ra ↔ Để thẳng`}
                          className={`flex items-center justify-between rounded border px-2 py-1 text-[10px] transition-colors ${
                            isOut
                              ? 'border-amber-500/45 bg-amber-500/12 text-amber-100'
                              : 'border-sky-500/45 bg-sky-500/12 text-sky-100'
                          }`}
                        >
                          <span className="truncate font-medium">{info.label}</span>
                          <span className="font-mono text-[9.5px] font-bold">
                            {isOut ? `Bẻ ${fmtMm(feature.rectBaseFlangeWidthMm)}` : 'Thẳng'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Outer Free End Connection (8 Core Types) */}
                <div className="space-y-1.5 border-t border-[#1b273a] pt-2">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Đầu tự do bên ngoài
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {COLLAR_OUTER_END_OPTIONS.map((opt) => {
                      const active = outerConn.type === opt.type;
                      return (
                        <button
                          key={opt.type}
                          id={`btn-collar-end-${opt.type}`}
                          type="button"
                          onClick={() => selectOuterEndType(opt.type)}
                          className={`flex items-center justify-between rounded border px-2 py-1 text-[10px] transition-colors ${
                            active
                              ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                              : 'border-[#233248] bg-[#131d2c] text-slate-300 hover:border-sky-500/50'
                          }`}
                        >
                          <span className="truncate font-semibold">{opt.label}</span>
                          <span className="font-mono text-[9px] text-slate-400">{opt.badge}</span>
                        </button>
                      );
                    })}
                  </div>

                  {outerConn.type === 'tdc_tdf' && (
                    <div className="flex items-center justify-between rounded bg-[#111a28] px-2 py-1 text-[10px]">
                      <span className="text-slate-300">Vết V lõm cạnh tai (TDF)</span>
                      <button
                        type="button"
                        onClick={() => updateRectOuterEnd({ showEndIndent: !outerConn.showEndIndent })}
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          outerConn.showEndIndent
                            ? 'bg-sky-500/30 text-sky-100'
                            : 'bg-[#1c293c] text-slate-400'
                        }`}
                      >
                        {outerConn.showEndIndent ? 'BẬT' : 'TẮT'}
                      </button>
                    </div>
                  )}

                  {outerConn.type === 'plain' && (
                    <div className="flex items-center justify-between rounded bg-[#111a28] px-2 py-1 text-[10px]">
                      <span className="text-slate-300">Kéo dài thêm (+L thẳng)</span>
                      <NumericDraftInput
                        id="input-ff-collar-plain-ext"
                        value={outerConn.plainExtensionMm}
                        min={0}
                        max={300}
                        step={10}
                        onCommit={(v) => updateRectOuterEnd({ plainExtensionMm: v })}
                        className="w-16 rounded border border-[#243247] bg-[#0b111b] px-1 py-0.5 text-center font-mono text-[10.5px] text-sky-200 outline-none"
                      />
                    </div>
                  )}

                  {(outerConn.type === 'bich_v_out' || outerConn.type === 'bich_v_in') && (
                    <div className="space-y-1.5 rounded bg-[#111a28] p-2 text-[10px]">
                      <div className="grid grid-cols-4 gap-1">
                        {(outerConn.type === 'bich_v_in' ? BICH_V_IN_SPECS : BICH_V_SPECS).map(
                          (sp: BichVSpec) => (
                            <button
                              key={sp}
                              type="button"
                              onClick={() => updateRectOuterEnd({ bichVSpec: sp })}
                              className={`rounded border py-0.5 font-mono text-[9.5px] font-semibold ${
                                outerConn.bichVSpec === sp
                                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                                  : 'border-[#233248] bg-[#141f30] text-slate-400'
                              }`}
                            >
                              {sp.replace('x', '×')}
                            </button>
                          )
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-slate-400">Dày V:</span>
                        <div className="flex gap-1">
                          {BICH_V_THICKNESSES.map((th: BichVThickness) => (
                            <button
                              key={th}
                              type="button"
                              onClick={() => updateRectOuterEnd({ bichVThickness: th })}
                              className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] ${
                                outerConn.bichVThickness === th
                                  ? 'bg-sky-500/30 text-sky-100'
                                  : 'bg-[#1a2638] text-slate-400'
                              }`}
                            >
                              {th}mm
                            </button>
                          ))}
                        </div>
                      </div>
                      {outerConn.type === 'bich_v_out' && outerConn.bichVSpec !== 'V80x30' && (
                        <div className="grid grid-cols-2 gap-1">
                          {(['standard', 'ei'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => updateRectOuterEnd({ bichVOutStyle: st })}
                              className={`rounded py-0.5 font-semibold ${
                                outerConn.bichVOutStyle === st
                                  ? 'bg-amber-500/25 text-amber-100'
                                  : 'bg-[#1a2638] text-slate-400'
                              }`}
                            >
                              {st === 'standard' ? 'Thường (+8)' : 'Kiểu EI (+0)'}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {outerConn.type === 'bich_u' && (
                    <div className="space-y-1.5 rounded bg-[#111a28] p-2 text-[10px]">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <div className="mb-0.5 text-[9.5px] text-slate-400">Cánh ôm (mm)</div>
                          <NumericDraftInput
                            id="input-ff-collar-bichu-wrap"
                            value={outerConn.bichUWrapLeg}
                            min={15}
                            max={120}
                            step={5}
                            onCommit={(v) => updateRectOuterEnd({ bichUWrapLeg: v })}
                            className="w-full rounded border border-[#243247] bg-[#0b111b] px-1 py-0.5 text-center font-mono text-[10.5px] text-sky-200 outline-none"
                          />
                        </div>
                        <div>
                          <div className="mb-0.5 text-[9.5px] text-slate-400">Mặt bích (mm)</div>
                          <NumericDraftInput
                            id="input-ff-collar-bichu-face"
                            value={outerConn.bichUFlangeFace}
                            min={15}
                            max={120}
                            step={5}
                            onCommit={(v) => updateRectOuterEnd({ bichUFlangeFace: v })}
                            className="w-full rounded border border-[#243247] bg-[#0b111b] px-1 py-0.5 text-center font-mono text-[10.5px] text-sky-200 outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[9.5px] text-slate-400">
                          Gờ ngoài cố định {BICH_U_OUTER_LIP_MM} mm • Dày:
                        </span>
                        <div className="flex gap-1">
                          {BICH_U_THICKNESSES.map((th: BichUThickness) => (
                            <button
                              key={th}
                              type="button"
                              onClick={() => updateRectOuterEnd({ bichUThickness: th })}
                              className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] ${
                                outerConn.bichUThickness === th
                                  ? 'bg-sky-500/30 text-sky-100'
                                  : 'bg-[#1a2638] text-slate-400'
                              }`}
                            >
                              {th}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {outerConn.type === 'be_chan' && (
                    <div className="space-y-1.5 rounded bg-[#111a28] p-2 text-[10px]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-300">Bản bẻ chân F (mm)</span>
                        <NumericDraftInput
                          id="input-ff-collar-bechan-w"
                          value={outerConn.beChanWidth}
                          min={5}
                          max={100}
                          step={5}
                          onCommit={(v) => updateRectOuterEnd({ beChanWidth: v })}
                          className="w-16 rounded border border-[#243247] bg-[#0b111b] px-1 py-0.5 text-center font-mono text-[10.5px] text-amber-200 outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {BE_CHAN_PRESETS.slice(0, 3).map((pr) => (
                          <button
                            key={pr.id}
                            type="button"
                            onClick={() => updateRectOuterEnd({ beChanEdges: { ...pr.edges } })}
                            className="rounded bg-[#1a2638] px-1.5 py-0.5 text-[9.5px] text-slate-300 hover:text-white"
                          >
                            {pr.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {WALL_ORDER.map((w) => {
                          const curMode = outerConn.beChanEdges[w];
                          const nextMode: BeChanEdgeMode =
                            curMode === 'out' ? 'in' : curMode === 'in' ? 'straight' : 'out';
                          return (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                updateRectOuterEnd({
                                  beChanEdges: { ...outerConn.beChanEdges, [w]: nextMode },
                                })
                              }
                              className="flex justify-between rounded bg-[#162234] px-1.5 py-0.5 text-[9.5px] text-slate-200"
                            >
                              <span>{COLLAR_WALL_SHORT[w]}</span>
                              <span className="text-amber-200">{BE_CHAN_MODE_LABELS[curMode]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {outerConn.type === 'lcct' && (
                    <div className="flex items-center justify-between rounded bg-[#111a28] px-2 py-1 text-[10px]">
                      <span className="text-slate-300">Khung lưới LCCT</span>
                      <button
                        type="button"
                        onClick={() => updateRectOuterEnd({ showLcctMesh: !outerConn.showLcctMesh })}
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          outerConn.showLcctMesh
                            ? 'bg-sky-500/30 text-sky-100'
                            : 'bg-[#1c293c] text-slate-400'
                        }`}
                      >
                        {outerConn.showLcctMesh ? 'BẬT' : 'TẮT'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* 7. Cutout Area Info + Delete Footer (no redundant Duplicate button) */}
      {(() => {
        if (isTieRod) {
          return (
            <div className="flex items-center justify-between rounded-lg border border-[#1d2a3d] bg-[#0b111b] px-2.5 py-1.5 text-[10.5px] text-slate-300">
              <span>Diện tích 2 lỗ trừ S Phôi:</span>
              <span className="font-mono font-semibold text-sky-300">
                −{(res.cutoutAreaM2 * 2).toFixed(4)} m²
              </span>
            </div>
          );
        }
        if (isOuterVFrame) {
          if (feature.outerVFrameTieRodEnabled) {
            const cnt = Math.max(1, Math.min(4, Math.round(feature.outerVFrameTieRodCount ?? 2)));
            const holeD = getTieRodHoleDiameterMm(feature.tieRodSize ?? 'M10');
            const totalHoles = cnt * 2;
            const totalAreaM2 = (totalHoles * Math.PI * (holeD * 0.5) * (holeD * 0.5)) / 1_000_000;
            return (
              <div className="flex items-center justify-between rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-100">
                <span>Diện tích {totalHoles} lỗ tyren trừ S Phôi:</span>
                <span className="font-mono font-semibold text-amber-200">
                  −{totalAreaM2.toFixed(4)} m²
                </span>
              </div>
            );
          }
          return (
            <div
              id="badge-no-cutout-dxf"
              className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-center text-[10px] font-medium text-emerald-200"
            >
              Không khoét lỗ • Không trừ S Phôi • Không xuất DXF
            </div>
          );
        }
        if (res.cutsHole) {
          return (
            <div className="flex items-center justify-between rounded-lg border border-[#1d2a3d] bg-[#0b111b] px-2.5 py-1.5 text-[10.5px] text-slate-300">
              <span>Diện tích lỗ trừ S Phôi:</span>
              <span className="font-mono font-semibold text-sky-300">
                −{res.cutoutAreaM2.toFixed(4)} m²
              </span>
            </div>
          );
        }
        return (
          <div
            id="badge-no-cutout-dxf"
            className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-center text-[10px] font-medium text-emerald-200"
          >
            Không khoét lỗ • Không trừ S Phôi • Không xuất DXF
          </div>
        );
      })()}

      <div className="border-t border-[#1e2b3e] pt-2">
        <button
          id="btn-inspector-delete-feature"
          type="button"
          onClick={() => onDeleteFeature(feature.id)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/12 px-2 py-1.5 text-[10.5px] font-semibold text-red-200 transition-colors hover:bg-red-500/22 hover:text-white"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>
            {cat === 'inspection_hatch'
              ? 'Xóa nắp thăm'
              : cat === 'access_door'
                ? 'Xóa cửa thăm'
                : cat === 'threaded_nipple'
                  ? 'Xóa ống ren chờ'
                  : cat === 'hanging_lug'
                    ? 'Xóa tai treo'
                    : cat === 'tie_rod'
                      ? 'Xóa thanh tyren'
                      : cat === 'inner_v_stiffener'
                        ? 'Xóa thanh V trong'
                        : cat === 'outer_v_frame'
                          ? 'Xóa khung V ngoài'
                          : 'Xóa lỗ trổ'}
          </span>
        </button>
      </div>
    </div>
  );
}
