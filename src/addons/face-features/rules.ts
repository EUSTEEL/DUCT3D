import { FACE_LABELS, FACE_SHORT_LABELS, isBodyWall } from '../../core/foldGraph/foldGraph';
import { createDefaultEndConnection, getBichVDimensions } from '../../core/rules/endConnectionRules';
import type { DuctConfig, EndConnectionConfig, FaceId, WallId } from '../../core/types/duct';
import type {
  AccessDoorHingeEdge,
  CollarSideId,
  CreationFeatureKind,
  DragFeatureResult,
  FaceAxisFrame,
  FaceBoundsClampResult,
  FaceFeatureCategory,
  FaceFeatureItem,
  FaceFeatureWarning,
  FaceHostAdapter,
  FaceMetrics,
  FacePlanarRegion,
  FacePlanarRegionId,
  FeatureDragSnapStep,
  HangingLugRotationDeg,
  OvalOrientation,
  OvalSizingMode,
  OvalSqueezeSuggestion,
  PositionRefEdge,
  RectCollarBaseMode,
  ResolvedCollarSide,
  ResolvedFaceFeature,
  StiffenerVSpec,
  StiffenerVThickness,
  TieRodAxis,
  TieRodPatternCount,
  TieRodSize,
} from './types';

/** Uniform circumferential installation gap: 1.5 mm per side = 3 mm on diameter */
export const COLLAR_DIAMETER_GAP_MM = 3;
/** Round & oval straight collar inward flange pressing flat against inner duct wall */
export const ROUND_OVAL_INWARD_FLANGE_MM = 10;
/** Distance from free mouth rim of round/oval collar to Bead 2 */
export const COLLAR_OUTER_BEAD_FROM_RIM_MM = 20;
/** Default straight collar protruding length */
export const DEFAULT_COLLAR_LENGTH_MM = 70;
/** Default outward base flange width for rectangular straight collar */
export const DEFAULT_RECT_BASE_FLANGE_MM = 20;
/** Auto-detect threshold (mm) for rectangular collar edge touching face boundary -> switch to 'straight' */
export const RECT_EDGE_TOUCH_THRESHOLD_MM = 2.0;

// --- Đợt 8B workshop standard constants ---
/** Nắp thăm: protruding box collar height (30 mm = 3 cm) */
export const HATCH_COLLAR_HEIGHT_MM = 30;
/** Nắp thăm: inward-folded top seat lip around frame mouth (20 mm) */
export const HATCH_INWARD_SEAT_LIP_MM = 20;
/** Nắp thăm: removable lid downward skirt folded toward duct body (10 mm) */
export const HATCH_LID_SKIRT_MM = 10;
/** Cửa thăm tôn: inward door leaf return (10 mm) + inner C-channel stiffener return (15 mm) */
export const ACCESS_DOOR_SHEET_EDGE_FOLD_MM = 10;
export const ACCESS_DOOR_SHEET_INNER_STIFFENER_MM = 15;
/** Ống ren chờ: defaults D25 × L50 mm */
export const DEFAULT_THREADED_NIPPLE_DIAMETER_MM = 25;
export const DEFAULT_THREADED_NIPPLE_LENGTH_MM = 50;
/** Tai treo: default 50 × 50 × 50 mm, t = 2 mm, oval D12 */
export const DEFAULT_LUG_WIDTH_MM = 50;
export const DEFAULT_LUG_BASE_LEG_MM = 50;
export const DEFAULT_LUG_PROJECT_LEG_MM = 50;
export const DEFAULT_LUG_THICKNESS_MM = 2;

// --- Đợt 8C workshop standard constants (separated cleanly for future company table updates) ---
export const TIE_ROD_LAYOUT_SPEC = {
  /** Reference straight duct length from workshop standard drawing (mm) */
  referenceLengthMm: 1110,
  /** Outer-row inset from duct ends at referenceLengthMm (mm) */
  referenceEndInsetMm: 280,
  /** Proportional inset ratio applied to any duct length L: d = round(L * 280 / 1110) */
  endInsetRatio: 280 / 1110,
  /** Threaded rod protrusion past exterior hex nut outer face (mm) */
  outerTipProtrusionMm: 5,
  /** Minimum clearance from duct ends / adjacent walls when clamping rod centers (mm) */
  minEdgeClearanceMm: 25,
  /** Laser DXF cutout hole diameter by rod size (mm) */
  holeDiameterBySize: {
    M10: 12,
    M12: 14,
  } as const,
  /** Nominal rod shaft outer diameter by rod size (mm) */
  rodDiameterBySize: {
    M10: 10,
    M12: 12,
  } as const,
} as const;

export const DEFAULT_STIFFENER_V_SPEC: StiffenerVSpec = 'V30x30';
export const DEFAULT_STIFFENER_V_THICKNESS_MM: StiffenerVThickness = 2;

export function getStiffenerVLegMm(spec: StiffenerVSpec = DEFAULT_STIFFENER_V_SPEC): number {
  switch (spec) {
    case 'V40x40':
      return 40;
    case 'V50x50':
      return 50;
    default:
      return 30;
  }
}

export function getTieRodHoleDiameterMm(size: TieRodSize = 'M10'): number {
  return TIE_ROD_LAYOUT_SPEC.holeDiameterBySize[size];
}

export function getTieRodDiameterMm(size: TieRodSize = 'M10'): number {
  return TIE_ROD_LAYOUT_SPEC.rodDiameterBySize[size];
}

/** Default tie-rod axis runs parallel to the SHORTER side between W and H (W >= H -> Trên ↔ Dưới; H > W -> Trái ↔ Phải) */
export function getDefaultTieRodAxis(W: number, H: number): TieRodAxis {
  return W >= H ? 'vertical' : 'horizontal';
}

export function getTieRodPrimaryFace(axis: TieRodAxis): WallId {
  return axis === 'vertical' ? 'top' : 'right';
}

export function getTieRodOppositeFace(axis: TieRodAxis): WallId {
  return axis === 'vertical' ? 'bottom' : 'left';
}

export function getTieRodAxisFromFace(face: FaceId, W: number, H: number): TieRodAxis {
  if (face === 'top' || face === 'bottom') return 'vertical';
  if (face === 'left' || face === 'right') return 'horizontal';
  return getDefaultTieRodAxis(W, H);
}

/**
 * Axial offset (mm along world +Z relative to Khung V ngoài center) where through-frame tie rods
 * penetrate the middle of the V-angle axial wrap leg, guaranteed clear of the standing flange leg.
 */
export function getOuterVFrameAxialRodOffsetMm(tv: number): number {
  return -tv * 0.5;
}

/** Computes the 7 proportional workshop tie-rod center coordinates `(sFromRefA, lFromC1)` for a face span `S` and duct length `L` */
export function computeTieRodPatternPoints(
  pattern: TieRodPatternCount,
  S: number,
  L: number
): { sMm: number; lMm: number; isCenterS: boolean; isCenterL: boolean }[] {
  const rawD = Math.round(L * TIE_ROD_LAYOUT_SPEC.endInsetRatio);
  const minSafe = Math.min(L * 0.35, Math.max(TIE_ROD_LAYOUT_SPEC.minEdgeClearanceMm, 35));
  const d = Math.max(minSafe, Math.min(L * 0.45, rawD));
  const halfS = S * 0.5;
  const halfL = L * 0.5;

  const makeRow = (cols: number[], lMm: number, isCenterL: boolean) =>
    cols.map((frac) => ({
      sMm: round1(S * frac),
      lMm: round1(lMm),
      isCenterS: Math.abs(frac - 0.5) < 1e-6,
      isCenterL,
    }));

  switch (pattern) {
    case 1:
      return [{ sMm: round1(halfS), lMm: round1(halfL), isCenterS: true, isCenterL: true }];
    case 2:
      return [
        { sMm: round1(halfS), lMm: round1(d), isCenterS: true, isCenterL: false },
        { sMm: round1(halfS), lMm: round1(L - d), isCenterS: true, isCenterL: false },
      ];
    case 4:
      return [
        ...makeRow([1 / 3, 2 / 3], d, false),
        ...makeRow([1 / 3, 2 / 3], L - d, false),
      ];
    case 5:
      return [
        ...makeRow([1 / 3, 2 / 3], d, false),
        { sMm: round1(halfS), lMm: round1(halfL), isCenterS: true, isCenterL: true },
        ...makeRow([1 / 3, 2 / 3], L - d, false),
      ];
    case 6:
      return [
        ...makeRow([1 / 4, 2 / 4, 3 / 4], d, false),
        ...makeRow([1 / 4, 2 / 4, 3 / 4], L - d, false),
      ];
    case 7:
      return [
        ...makeRow([1 / 4, 2 / 4, 3 / 4], d, false),
        { sMm: round1(halfS), lMm: round1(halfL), isCenterS: true, isCenterL: true },
        ...makeRow([1 / 4, 2 / 4, 3 / 4], L - d, false),
      ];
    case 9:
      return [
        ...makeRow([1 / 4, 2 / 4, 3 / 4], d, false),
        ...makeRow([1 / 4, 2 / 4, 3 / 4], halfL, true),
        ...makeRow([1 / 4, 2 / 4, 3 / 4], L - d, false),
      ];
  }
}

/** Resolves clamped transverse center positions (mm from Trái/Trên) for tie rods passing through an Outer V Frame */
export function resolveOuterVFrameTieRodPositionsMm(
  item: FaceFeatureItem,
  config: DuctConfig
): number[] {
  const axis = item.tieRodAxis ?? getDefaultTieRodAxis(config.W, config.H);
  const spanS = axis === 'vertical' ? config.W : config.H;
  const count = Math.max(1, Math.min(4, Math.round(item.outerVFrameTieRodCount ?? 2)));
  const minClear = Math.min(spanS * 0.4, 28);
  const custom = item.outerVFrameTieRodPositionsMm;

  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const defaultPos = round1((spanS * (i + 1)) / (count + 1));
    const raw =
      custom && custom.length === count && Number.isFinite(custom[i]) ? custom[i] : defaultPos;
    out.push(round1(Math.max(minClear, Math.min(spanS - minClear, raw))));
  }
  return out;
}

export function getFeatureCategory(item: FaceFeatureItem): FaceFeatureCategory {
  return item.featureCategory ?? 'hole_collar';
}

export function doesFeatureCutHole(item: FaceFeatureItem): boolean {
  const cat = getFeatureCategory(item);
  if (cat === 'hanging_lug' || cat === 'inner_v_stiffener') return false;
  if (cat === 'outer_v_frame') return Boolean(item.outerVFrameTieRodEnabled);
  return true;
}

/**
 * Maps user-facing hinge edge ('left' | 'right' | 'top' | 'bottom' when looking from outside)
 * onto face-local coordinate axis ('x' | 'z') and sign (-1 | +1) matching getFaceBasis3D.
 */
export function resolveAccessDoorHingeLocalEdge(
  face: FaceId,
  hingeEdge: AccessDoorHingeEdge
): { localAxis: 'x' | 'z'; sideSign: -1 | 1 } {
  switch (face) {
    case 'top':
      if (hingeEdge === 'left') return { localAxis: 'x', sideSign: 1 };
      if (hingeEdge === 'right') return { localAxis: 'x', sideSign: -1 };
      if (hingeEdge === 'top') return { localAxis: 'z', sideSign: -1 };
      return { localAxis: 'z', sideSign: 1 };
    case 'bottom':
      if (hingeEdge === 'left') return { localAxis: 'x', sideSign: -1 };
      if (hingeEdge === 'right') return { localAxis: 'x', sideSign: 1 };
      if (hingeEdge === 'top') return { localAxis: 'z', sideSign: -1 };
      return { localAxis: 'z', sideSign: 1 };
    case 'right':
      if (hingeEdge === 'left') return { localAxis: 'z', sideSign: 1 };
      if (hingeEdge === 'right') return { localAxis: 'z', sideSign: -1 };
      if (hingeEdge === 'top') return { localAxis: 'x', sideSign: 1 };
      return { localAxis: 'x', sideSign: -1 };
    case 'left':
      if (hingeEdge === 'left') return { localAxis: 'z', sideSign: -1 };
      if (hingeEdge === 'right') return { localAxis: 'z', sideSign: 1 };
      if (hingeEdge === 'top') return { localAxis: 'x', sideSign: -1 };
      return { localAxis: 'x', sideSign: 1 };
    case 'cap_c1':
      if (hingeEdge === 'left') return { localAxis: 'x', sideSign: -1 };
      if (hingeEdge === 'right') return { localAxis: 'x', sideSign: 1 };
      if (hingeEdge === 'top') return { localAxis: 'z', sideSign: 1 };
      return { localAxis: 'z', sideSign: -1 };
    case 'cap_c2':
      if (hingeEdge === 'left') return { localAxis: 'x', sideSign: -1 };
      if (hingeEdge === 'right') return { localAxis: 'x', sideSign: 1 };
      if (hingeEdge === 'top') return { localAxis: 'z', sideSign: -1 };
      return { localAxis: 'z', sideSign: 1 };
  }
}

/** Concise top-left selection pill label shared across 3D ViewportOverlays & pure-2D view */
export function formatFeaturePillLabel(item: FaceFeatureItem): { prefix: string; code: string } {
  const cat = getFeatureCategory(item);
  const faceName = FACE_SHORT_LABELS[item.face];
  if (cat === 'inspection_hatch') {
    return {
      prefix: 'Đang chọn:',
      code: `Nắp thăm ${Math.round(item.rectWidthMm)}×${Math.round(item.rectLengthMm)} (${faceName})`,
    };
  }
  if (cat === 'access_door') {
    const varTxt = item.accessDoorVariant === 'ei_fire' ? 'EI' : 'Tôn';
    return {
      prefix: 'Đang chọn:',
      code: `Cửa thăm ${varTxt} ${Math.round(item.rectWidthMm)}×${Math.round(item.rectLengthMm)} (${faceName})`,
    };
  }
  if (cat === 'threaded_nipple') {
    return {
      prefix: 'Đang chọn:',
      code: `Ống ren D${Math.round(item.diameterMm)}×${Math.round(item.nippleLengthMm ?? DEFAULT_THREADED_NIPPLE_LENGTH_MM)} (${faceName})`,
    };
  }
  if (cat === 'hanging_lug') {
    const st = item.lugStyle === 'u_bracket' ? 'U' : 'V';
    return {
      prefix: 'Đang chọn:',
      code: `Tai treo ${st} ${Math.round(item.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM)}×${Math.round(item.lugProjectLegMm ?? DEFAULT_LUG_PROJECT_LEG_MM)} (${faceName})`,
    };
  }
  if (cat === 'tie_rod') {
    const sz = item.tieRodSize ?? 'M10';
    const axisLbl = item.tieRodAxis === 'horizontal' ? 'Trái↔Phải' : 'Trên↔Dưới';
    return {
      prefix: 'Đang chọn:',
      code: `Tyren ${sz} (${axisLbl})`,
    };
  }
  if (cat === 'inner_v_stiffener') {
    const spec = (item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC).replace('x', '×');
    return {
      prefix: 'Đang chọn:',
      code: `Thanh V trong ${spec} (${faceName})`,
    };
  }
  if (cat === 'outer_v_frame') {
    const spec = (item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC).replace('x', '×');
    const rodNote = item.outerVFrameTieRodEnabled
      ? ` + ${item.outerVFrameTieRodCount ?? 2}× ${item.tieRodSize ?? 'M10'}`
      : '';
    return {
      prefix: 'Đang chọn:',
      code: `Khung V ngoài ${spec}${rodNote}`,
    };
  }
  const shape =
    item.holeType === 'round'
      ? `Tròn Ø${Math.round(item.diameterMm)}`
      : item.holeType === 'oval'
        ? `Elip D${Math.round(item.diameterMm)}`
        : `Vuông ${Math.round(item.rectWidthMm)}×${Math.round(item.rectLengthMm)}`;
  return {
    prefix: 'Đang chọn lỗ:',
    code: `${shape} (${faceName})`,
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function fmtNum(v: number): string {
  const r = round1(v);
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
}

/**
 * Returns the exact 2-axis user frame & face-local coordinate mapping for ANY of the 6 duct faces,
 * guaranteed 100% consistent with `getFaceBasis3D` in `geometry3D.ts` and `flatPattern2D.ts`:
 * - Body walls (`top`, `bottom`, `left`, `right`):
 *   - Axis 1 (Dọc ống L): local Z, refA = Kết nối 1 (+L/2), refB = Kết nối 2 (-L/2)
 *   - Axis 2 (Ngang mặt W/H): local X, refA = Trái (top/bottom) or Trên (left/right), refB = Phải or Dưới
 * - End caps (`cap_c1`, `cap_c2`):
 *   - Axis 1 (Ngang mặt bịt W): local X, refA = Trái (-W/2), refB = Phải (+W/2)
 *   - Axis 2 (Cao mặt bịt H): local Z, refA = Trên (cap_c1: +H/2, cap_c2: -H/2), refB = Dưới
 */
export function getFaceAxisFrame(
  face: FaceId,
  W: number,
  H: number,
  L: number,
  activeCaps?: { c1EndCap?: boolean; c2EndCap?: boolean }
): FaceAxisFrame {
  switch (face) {
    case 'top':
      return {
        face,
        isEndCap: false,
        dimX: W,
        dimZ: L,
        axis1: {
          localAxis: 'z',
          spanMm: L,
          label: 'Dọc chiều dài ống (L)',
          refALabel: 'Kết nối 1',
          refBLabel: 'Kết nối 2',
          refASign: 1,
        },
        axis2: {
          localAxis: 'x',
          spanMm: W,
          label: 'Ngang mặt Trên (W)',
          refALabel: 'Trái',
          refBLabel: 'Phải',
          refASign: 1, // top ex = (-1, 0, 0) => +X local is world -X (Trái)
        },
        mirrorCapability: {
          canMirrorAlongLength: true,
          canMirrorAcrossWidth: true,
          oppositeFaceId: 'bottom',
        },
      };
    case 'bottom':
      return {
        face,
        isEndCap: false,
        dimX: W,
        dimZ: L,
        axis1: {
          localAxis: 'z',
          spanMm: L,
          label: 'Dọc chiều dài ống (L)',
          refALabel: 'Kết nối 1',
          refBLabel: 'Kết nối 2',
          refASign: 1,
        },
        axis2: {
          localAxis: 'x',
          spanMm: W,
          label: 'Ngang mặt Dưới (W)',
          refALabel: 'Trái',
          refBLabel: 'Phải',
          refASign: -1, // bottom ex = (+1, 0, 0) => -X local is world -X (Trái)
        },
        mirrorCapability: {
          canMirrorAlongLength: true,
          canMirrorAcrossWidth: true,
          oppositeFaceId: 'top',
        },
      };
    case 'left':
      return {
        face,
        isEndCap: false,
        dimX: H,
        dimZ: L,
        axis1: {
          localAxis: 'z',
          spanMm: L,
          label: 'Dọc chiều dài ống (L)',
          refALabel: 'Kết nối 1',
          refBLabel: 'Kết nối 2',
          refASign: 1,
        },
        axis2: {
          localAxis: 'x',
          spanMm: H,
          label: 'Cao hông Trái (H)',
          refALabel: 'Trên',
          refBLabel: 'Dưới',
          refASign: -1, // left ex = (0, -1, 0) => -X local is world +Y (Trên)
        },
        mirrorCapability: {
          canMirrorAlongLength: true,
          canMirrorAcrossWidth: true,
          oppositeFaceId: 'right',
        },
      };
    case 'right':
      return {
        face,
        isEndCap: false,
        dimX: H,
        dimZ: L,
        axis1: {
          localAxis: 'z',
          spanMm: L,
          label: 'Dọc chiều dài ống (L)',
          refALabel: 'Kết nối 1',
          refBLabel: 'Kết nối 2',
          refASign: 1,
        },
        axis2: {
          localAxis: 'x',
          spanMm: H,
          label: 'Cao hông Phải (H)',
          refALabel: 'Trên',
          refBLabel: 'Dưới',
          refASign: 1, // right ex = (0, +1, 0) => +X local is world +Y (Trên)
        },
        mirrorCapability: {
          canMirrorAlongLength: true,
          canMirrorAcrossWidth: true,
          oppositeFaceId: 'left',
        },
      };
    case 'cap_c1':
      return {
        face,
        isEndCap: true,
        dimX: W,
        dimZ: H,
        axis1: {
          localAxis: 'x',
          spanMm: W,
          label: 'Ngang mặt bịt (W)',
          refALabel: 'Trái',
          refBLabel: 'Phải',
          refASign: -1, // cap_c1 ex = (+1, 0, 0) => -X is Trái
        },
        axis2: {
          localAxis: 'z',
          spanMm: H,
          label: 'Cao mặt bịt (H)',
          refALabel: 'Trên',
          refBLabel: 'Dưới',
          refASign: 1, // cap_c1 ez = (0, +1, 0) => +Z is Trên
        },
        mirrorCapability: {
          canMirrorAlongLength: true,
          canMirrorAcrossWidth: true,
          oppositeFaceId: activeCaps ? (activeCaps.c2EndCap ? 'cap_c2' : null) : 'cap_c2',
        },
      };
    case 'cap_c2':
      return {
        face,
        isEndCap: true,
        dimX: W,
        dimZ: H,
        axis1: {
          localAxis: 'x',
          spanMm: W,
          label: 'Ngang mặt bịt (W)',
          refALabel: 'Trái',
          refBLabel: 'Phải',
          refASign: -1, // cap_c2 ex = (+1, 0, 0) => -X is Trái
        },
        axis2: {
          localAxis: 'z',
          spanMm: H,
          label: 'Cao mặt bịt (H)',
          refALabel: 'Trên',
          refBLabel: 'Dưới',
          refASign: -1, // cap_c2 ez = (0, -1, 0) => -Z is Trên
        },
        mirrorCapability: {
          canMirrorAlongLength: true,
          canMirrorAcrossWidth: true,
          oppositeFaceId: activeCaps ? (activeCaps.c1EndCap ? 'cap_c1' : null) : 'cap_c1',
        },
      };
  }
}

/** Convenience accessor returning live `FaceMetrics` (delegates to `host` when provided for non-rectangular products) */
export function getFaceMetrics(
  face: FaceId,
  config: DuctConfig,
  host?: FaceHostAdapter
): FaceMetrics {
  if (host) {
    return host.getFaceMetrics(face);
  }
  return getFaceAxisFrame(face, config.W, config.H, config.L, {
    c1EndCap: config.c1.type === 'end_cap',
    c2EndCap: config.c2.type === 'end_cap',
  });
}

function getEffectiveRegionInterval(reg: FacePlanarRegion): { lo: number; hi: number; len: number } {
  const lo = reg.d1StartMm + reg.padStartMm;
  const hi = reg.d1EndMm - reg.padEndMm;
  return { lo, hi, len: Math.max(0, hi - lo) };
}

/**
 * Selects the nearest eligible flat planar sub-region (`collar_c1` | `body` | `collar_c2`)
 * for a feature of longitudinal footprint `span1` and transverse footprint `span2`,
 * guaranteeing that holes/doors/hatches/lugs never straddle a `Mặt chuyển vuông` fold line.
 */
export function selectPlanarRegionForAxis1(
  frame: FaceMetrics,
  targetMarginAxis1A: number,
  span1: number,
  span2: number
): { region: FacePlanarRegion; clampedM1A: number; fitsRegion: boolean } | null {
  const regions = frame.planarRegions;
  if (!regions || regions.length === 0) return null;

  const candidates = regions.map((region) => {
    const { lo, hi, len } = getEffectiveRegionInterval(region);
    const fitsLen = len >= span1 - 0.05;
    const maxM1 = Math.max(lo, hi - span1);
    const clampedM1A = Math.max(lo, Math.min(maxM1, targetMarginAxis1A));
    let fitsWidth = true;
    if (frame.evalAxis2BoundsForAxis1Interval) {
      const b2 = frame.evalAxis2BoundsForAxis1Interval(clampedM1A, clampedM1A + span1);
      fitsWidth = b2.spanMm >= span2 - 0.05;
    }
    const dist = Math.abs(clampedM1A - targetMarginAxis1A);
    return { region, clampedM1A, fitsLen, fitsBoth: fitsLen && fitsWidth, len, dist };
  });

  // Tier 1: regions that fit BOTH length & width; Tier 2: fit length; Tier 3: fallback to 'body' / largest
  const tier1 = candidates.filter((c) => c.fitsBoth);
  const pool =
    tier1.length > 0
      ? tier1
      : candidates.filter((c) => c.fitsLen).length > 0
        ? candidates.filter((c) => c.fitsLen)
        : candidates;

  if (tier1.length === 0 && candidates.every((c) => !c.fitsLen)) {
    const bodyPref = candidates.find((c) => c.region.id === 'body');
    const largest =
      bodyPref ??
      candidates.reduce((best, cur) => (cur.len > best.len ? cur : best), candidates[0]);
    return { region: largest.region, clampedM1A: largest.clampedM1A, fitsRegion: false };
  }

  let best = pool[0];
  for (let i = 1; i < pool.length; i++) {
    const c = pool[i];
    if (c.dist < best.dist - 0.05) {
      best = c;
    } else if (Math.abs(c.dist - best.dist) <= 0.05 && c.region.id === 'body') {
      best = c;
    }
  }
  return { region: best.region, clampedM1A: best.clampedM1A, fitsRegion: best.fitsBoth };
}

/** Normalizes an angle in degrees to `[0, 360)` rounded to 0.1° */
export function normalizeAngleDeg360(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = ((deg % 360) + 360) % 360;
  const r = Math.round(wrapped * 10) / 10;
  return r >= 360 ? 0 : r;
}

/** Normalizes an angle in degrees to `(-180, 180]` rounded to 0.1° */
export function normalizeAngleDegSigned(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let w = ((deg % 360) + 360) % 360;
  if (w > 180) w -= 360;
  const r = Math.round(w * 10) / 10;
  return Math.abs(r) < 0.05 ? 0 : r;
}

/** Shortest signed angular difference `(a - b)` in `(-180, 180]` degrees */
export function shortestAngleDiffDeg(a: number, b: number): number {
  return normalizeAngleDegSigned(a - b);
}

/**
 * Computes the 4 corner offsets `{ dx, dz }` and axis-aligned bounding box `{ aabbX, aabbZ }`
 * for a rectangle of unrotated face-local size `(unrotX, unrotZ)` rotated by `rotRad` in `(x, z)`.
 */
export function computeRotatedRectCornersLocal(
  unrotX: number,
  unrotZ: number,
  rotRad: number
): {
  corners: { dx: number; dz: number }[];
  aabbX: number;
  aabbZ: number;
} {
  const hx = Math.max(0, unrotX) * 0.5;
  const hz = Math.max(0, unrotZ) * 0.5;
  const ca = Math.cos(rotRad);
  const sa = Math.sin(rotRad);
  const rot = (lx: number, lz: number) => ({
    dx: lx * ca - lz * sa,
    dz: lx * sa + lz * ca,
  });
  return {
    corners: [rot(-hx, -hz), rot(-hx, hz), rot(hx, hz), rot(hx, -hz)],
    aabbX: Math.abs(unrotX * ca) + Math.abs(unrotZ * sa),
    aabbZ: Math.abs(unrotX * sa) + Math.abs(unrotZ * ca),
  };
}

export interface EdgeSnapAngleTarget {
  /** Target stored angle (deg) in feature coordinate space */
  angleDeg: number;
  /** Human-readable Vietnamese snap label */
  label: string;
}

/**
 * Builds all 90°-perpendicular/parallel magnetic snap angles against ALL 4 edges of `frame`
 * (`Kết nối 1 / 2` + left & right seam edges, including slanted trapezoid edges on reducers!).
 */
export function getFaceEdgeSnapAnglesDeg(
  frame: FaceMetrics,
  d1StartMm: number,
  d1EndMm: number,
  baseOffsetRad = 0
): EdgeSnapAngleTarget[] {
  const baseDeg = (baseOffsetRad * 180) / Math.PI;
  const targets: EdgeSnapAngleTarget[] = [];

  const pushFamily = (faceAngleDeg: number, label: string) => {
    for (const step of [0, 90, 180, 270]) {
      const storedDeg = normalizeAngleDeg360(faceAngleDeg + step - baseDeg);
      if (!targets.some((t) => Math.abs(shortestAngleDiffDeg(t.angleDeg, storedDeg)) < 0.25)) {
        targets.push({ angleDeg: storedDeg, label });
      }
    }
  };

  if (frame.evalSideEdgePerpAnglesRad) {
    const edges = frame.evalSideEdgePerpAnglesRad(d1StartMm, d1EndMm);
    const sDeg = (edges.uStartPerpRad * 180) / Math.PI;
    const eDeg = (edges.uEndPerpRad * 180) / Math.PI;
    const hasSlant = Math.abs(sDeg) > 0.2 || Math.abs(eDeg) > 0.2;
    if (hasSlant) {
      pushFamily(0, 'Kết nối 1 / 2');
      if (Math.abs(eDeg) > 0.2) pushFamily(eDeg, edges.uEndEdgeLabel);
      if (Math.abs(sDeg) > 0.2) pushFamily(sDeg, edges.uStartEdgeLabel);
    } else {
      pushFamily(0, 'Vuông góc cạnh mặt');
    }
  } else {
    pushFamily(0, frame.isEndCap ? 'Vuông góc cạnh đầu bịt' : 'Vuông góc cạnh mặt');
  }

  return targets;
}

/**
 * Applies magnetic snap (`±snapThresholdDeg`) to any angle relative to ALL 4 edges of `frame`.
 */
export function snapFeatureRotationDeg(
  rawDeg: number,
  frame: FaceMetrics,
  d1StartMm: number,
  d1EndMm: number,
  baseOffsetRad = 0,
  snapThresholdDeg = 4.5,
  signedOutput = false
): { angleDeg: number; snapped: boolean; snapLabel: string | null } {
  const candidates = getFaceEdgeSnapAnglesDeg(frame, d1StartMm, d1EndMm, baseOffsetRad);
  let best: EdgeSnapAngleTarget | null = null;
  let bestDiff = Infinity;
  for (const c of candidates) {
    const d = Math.abs(shortestAngleDiffDeg(rawDeg, c.angleDeg));
    if (d < bestDiff) {
      bestDiff = d;
      best = c;
    }
  }
  if (best && bestDiff <= snapThresholdDeg) {
    return {
      angleDeg: signedOutput
        ? normalizeAngleDegSigned(best.angleDeg)
        : normalizeAngleDeg360(best.angleDeg),
      snapped: true,
      snapLabel: best.label,
    };
  }
  return {
    angleDeg: signedOutput ? normalizeAngleDegSigned(rawDeg) : normalizeAngleDeg360(rawDeg),
    snapped: false,
    snapLabel: null,
  };
}

/**
 * Returns compact quick-align edge pills for Inspector UI (`Kết nối 1 / 2`, `Cạnh mí Trái`, `Cạnh mí Phải`).
 */
export function getQuickEdgeAlignTargets(
  frame: FaceMetrics,
  d1StartMm: number,
  d1EndMm: number,
  baseOffsetRad = 0,
  signedOutput = false
): EdgeSnapAngleTarget[] {
  const baseDeg = (baseOffsetRad * 180) / Math.PI;
  const fmt = (d: number) =>
    signedOutput ? normalizeAngleDegSigned(d) : normalizeAngleDeg360(d);

  if (!frame.evalSideEdgePerpAnglesRad) {
    return [{ angleDeg: fmt(-baseDeg), label: frame.isEndCap ? 'Cạnh chuẩn' : 'Kết nối 1 / 2' }];
  }
  const edges = frame.evalSideEdgePerpAnglesRad(d1StartMm, d1EndMm);
  const sDeg = (edges.uStartPerpRad * 180) / Math.PI;
  const eDeg = (edges.uEndPerpRad * 180) / Math.PI;
  const out: EdgeSnapAngleTarget[] = [{ angleDeg: fmt(-baseDeg), label: 'Kết nối 1 / 2' }];
  if (Math.abs(eDeg) > 0.25) {
    out.push({ angleDeg: fmt(eDeg - baseDeg), label: edges.uEndEdgeLabel.replace('Cạnh ', '') });
  }
  if (Math.abs(sDeg) > 0.25 && Math.abs(sDeg - eDeg) > 0.25) {
    out.push({ angleDeg: fmt(sDeg - baseDeg), label: edges.uStartEdgeLabel.replace('Cạnh ', '') });
  }
  return out;
}

/**
 * Centralized pure face-bounds clamp helper used by ALL mirroring, duplication, and 3D/2D drag operations.
 * Takes active `FaceMetrics` + feature bounding footprint (plus optional exact 4 rotated corners) and returns
 * valid in-bounds margins, face-local `(centerX, centerZ)`, active `regionId`, and `wasClamped` flag.
 * Supports both straight rectangular faces and piecewise-planar trapezoidal faces (Côn thu + Mặt chuyển vuông).
 */
export function clampToFaceBounds(
  frame: FaceMetrics,
  targetMarginAxis1A: number,
  targetMarginAxis2A: number,
  footprintSpanAxis1Mm: number,
  footprintSpanAxis2Mm: number,
  rotatedCornersLocal?: readonly { dx: number; dz: number }[]
): FaceBoundsClampResult {
  const span1 = Math.max(0, footprintSpanAxis1Mm);
  const span2 = Math.max(0, footprintSpanAxis2Mm);

  let clampedM1A: number;
  let regionId: FacePlanarRegionId | undefined;
  const regPick = selectPlanarRegionForAxis1(frame, targetMarginAxis1A, span1, span2);
  if (regPick) {
    regionId = regPick.region.id;
    clampedM1A = round1(regPick.clampedM1A);
  } else {
    const maxM1 = Math.max(0, frame.axis1.spanMm - span1);
    clampedM1A = round1(Math.max(0, Math.min(maxM1, targetMarginAxis1A)));
  }

  const maxM1Full = Math.max(0, frame.axis1.spanMm - span1);
  const clampedM1B = round1(Math.max(0, maxM1Full - clampedM1A));

  // Evaluate exact local Axis-2 transverse bounds (rectangular fallback or exact trapezoid polygon)
  const bounds2 = frame.evalAxis2BoundsForAxis1Interval
    ? frame.evalAxis2BoundsForAxis1Interval(clampedM1A, clampedM1A + span1)
    : {
        minU: -frame.axis2.spanMm * 0.5,
        maxU: frame.axis2.spanMm * 0.5,
        spanMm: frame.axis2.spanMm,
        midU: 0,
      };

  const c1 = frame.axis1.refASign * (frame.axis1.spanMm * 0.5 - clampedM1A - span1 * 0.5);
  let clampedM2A: number;
  let clampedM2B: number;
  let c2: number;

  // Exact 4-corner polygon check on tapered body walls for rotated Cửa thăm & Tai treo!
  if (
    rotatedCornersLocal &&
    rotatedCornersLocal.length >= 4 &&
    frame.axis1.localAxis === 'z' &&
    frame.evalAxis2BoundsAtAxis1
  ) {
    let cxMin = -Infinity;
    let cxMax = Infinity;
    for (const corner of rotatedCornersLocal) {
      const cornerZ = c1 + corner.dz;
      const cornerD1 = frame.axis1.spanMm * 0.5 - frame.axis1.refASign * cornerZ;
      const cb = frame.evalAxis2BoundsAtAxis1(cornerD1);
      cxMin = Math.max(cxMin, cb.minU - corner.dx);
      cxMax = Math.min(cxMax, cb.maxU - corner.dx);
    }
    const desiredC2 =
      bounds2.midU + frame.axis2.refASign * (bounds2.spanMm * 0.5 - targetMarginAxis2A - span2 * 0.5);
    c2 = cxMax >= cxMin ? Math.max(cxMin, Math.min(cxMax, desiredC2)) : (cxMin + cxMax) * 0.5;
    clampedM2A = round1(
      bounds2.spanMm * 0.5 - frame.axis2.refASign * (c2 - bounds2.midU) - span2 * 0.5
    );
    clampedM2B = round1(
      bounds2.spanMm * 0.5 + frame.axis2.refASign * (c2 - bounds2.midU) - span2 * 0.5
    );
  } else {
    const maxM2 = Math.max(0, bounds2.spanMm - span2);
    clampedM2A = round1(Math.max(0, Math.min(maxM2, targetMarginAxis2A)));
    clampedM2B = round1(Math.max(0, maxM2 - clampedM2A));
    c2 =
      bounds2.midU + frame.axis2.refASign * (bounds2.spanMm * 0.5 - clampedM2A - span2 * 0.5);
  }

  const wasClamped =
    Math.abs(clampedM1A - targetMarginAxis1A) > 0.05 ||
    Math.abs(clampedM2A - targetMarginAxis2A) > 0.05;

  const centerX = frame.axis1.localAxis === 'x' ? c1 : c2;
  const centerZ = frame.axis1.localAxis === 'z' ? c1 : c2;

  return {
    marginAxis1A: clampedM1A,
    marginAxis1B: clampedM1B,
    marginAxis2A: clampedM2A,
    marginAxis2B: clampedM2B,
    centerX: round1(centerX),
    centerZ: round1(centerZ),
    wasClamped,
    ...(regionId ? { regionId } : {}),
    localAxis2SpanMm: round1(bounds2.spanMm),
  };
}

export function generateFaceFeatureId(): string {
  return `ff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Minimum gap (mm) between hole edges when auto-placing a new hole on a face that already has holes */
export const AUTO_PLACE_MIN_GAP_MM = 30;

function mergeIntervals(intervals: [number, number][]): [number, number][] {
  if (intervals.length <= 1) return intervals;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const cur = sorted[i];
    if (cur[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      out.push([cur[0], cur[1]]);
    }
  }
  return out;
}

/**
 * Finds the best non-overlapping placement offset in [0, span - newSpan] along a 1D span,
 * leaving at least `minGap` mm from every occupied interval.
 */
function findFreeSlotAlongAxis(
  spanMm: number,
  newHoleSpanMm: number,
  occupied: [number, number][],
  minGapMm = AUTO_PLACE_MIN_GAP_MM
): number | null {
  const merged = mergeIntervals(occupied);
  const centerTarget = (spanMm - newHoleSpanMm) * 0.5;

  for (const edgePad of [20, 0]) {
    const gaps: [number, number][] = [];
    let cursor = edgePad;
    for (const [occStart, occEnd] of merged) {
      const gapEnd = occStart - minGapMm;
      if (gapEnd - cursor >= newHoleSpanMm) {
        gaps.push([cursor, gapEnd]);
      }
      cursor = Math.max(cursor, occEnd + minGapMm);
    }
    if (spanMm - edgePad - cursor >= newHoleSpanMm) {
      gaps.push([cursor, spanMm - edgePad]);
    }

    if (gaps.length > 0) {
      // Pick the gap that can place the new hole closest to center (tie-break by wider gap)
      let bestOffset = gaps[0][0];
      let bestScore = Number.POSITIVE_INFINITY;
      for (const [gStart, gEnd] of gaps) {
        const gMidOffset = gStart + (gEnd - gStart - newHoleSpanMm) * 0.5;
        // If centered position fits directly inside this gap, prefer it!
        const candidateRaw =
          centerTarget >= gStart && centerTarget <= gEnd - newHoleSpanMm
            ? centerTarget
            : gMidOffset;
        // Snap cleanly to 10 mm if still strictly inside the free gap
        const snapped10 = Math.round(candidateRaw / 10) * 10;
        const offset =
          snapped10 >= gStart && snapped10 <= gEnd - newHoleSpanMm
            ? snapped10
            : round1(Math.max(gStart, Math.min(gEnd - newHoleSpanMm, candidateRaw)));
        const score = Math.abs(offset - centerTarget) - (gEnd - gStart) * 0.05;
        if (score < bestScore) {
          bestScore = score;
          bestOffset = offset;
        }
      }
      return round1(bestOffset);
    }
  }
  return null;
}

/**
 * Creates a new Phase 8A / 8B face feature:
 * - 'rect' / 'round': Lỗ trổ & Cổ trích thẳng rời (Cách A)
 * - 'inspection_hatch': Nắp thăm (300×300 mặc định, nhô 30 mm, bẻ vào 20 mm, nắp bẻ 10 mm, 4 tai chuồn)
 * - 'access_door': Cửa thăm (300×300 mặc định, lắp chìm, Tôn / EI)
 * - 'threaded_nipple': Ống ren chờ (D25 × L50 mặc định, khoét lỗ tròn ØD)
 * - 'hanging_lug': Tai treo (50×50×50×2 mặc định, V / U, lỗ oval D12, KHÔNG khoét lỗ)
 *
 * Automatically scans free gaps along the face (min 30 mm between edges) when siblings exist
 * on the same face so new items never blindly overlap existing ones.
 */
export function createDefaultFaceFeature(
  face: FaceId,
  W: number,
  H: number,
  L: number,
  kind: CreationFeatureKind = 'round',
  configForSpacing?: DuctConfig,
  host?: FaceHostAdapter
): FaceFeatureItem {
  const category: FaceFeatureCategory =
    kind === 'rect' || kind === 'round' ? 'hole_collar' : kind;

  const defaultTieAxis = host ? host.getDefaultTieRodAxis() : getDefaultTieRodAxis(W, H);
  const effectiveFace: FaceId =
    category === 'tie_rod'
      ? getTieRodPrimaryFace(defaultTieAxis)
      : category === 'outer_v_frame'
        ? 'top'
        : category === 'inner_v_stiffener' && !isBodyWall(face)
          ? 'top'
          : face;

  const frame = host ? host.getFaceMetrics(effectiveFace) : getFaceAxisFrame(effectiveFace, W, H, L);
  const bodyRegion = frame.planarRegions?.find((r) => r.id === 'body');
  const bodyLo = bodyRegion ? bodyRegion.d1StartMm + bodyRegion.padStartMm : 0;
  const bodyHi = bodyRegion ? bodyRegion.d1EndMm - bodyRegion.padEndMm : frame.axis1.spanMm;
  const bodySpan1 = Math.max(20, bodyHi - bodyLo);
  const bodyMidD1 = (bodyLo + bodyHi) * 0.5;
  const midBounds2 = frame.evalAxis2BoundsForAxis1Interval
    ? frame.evalAxis2BoundsForAxis1Interval(
        Math.max(bodyLo, bodyMidD1 - 40),
        Math.min(bodyHi, bodyMidD1 + 40)
      )
    : { spanMm: frame.axis2.spanMm };
  const refSpan2 = Math.max(40, midBounds2.spanMm);

  let holeType: FaceFeatureItem['holeType'] = kind === 'rect' ? 'rect' : 'round';
  let defaultDiam = host
    ? Math.min(200, Math.max(80, Math.floor((Math.min(refSpan2, bodySpan1) * 0.55) / 10) * 10))
    : 200;
  let defaultRectW = host
    ? Math.min(200, Math.max(80, Math.round((refSpan2 * 0.5) / 10) * 10))
    : Math.min(200, Math.max(80, Math.round((frame.axis2.spanMm * 0.5) / 10) * 10));
  let defaultRectL = host
    ? Math.min(200, Math.max(80, Math.round((bodySpan1 * 0.3) / 10) * 10))
    : Math.min(200, Math.max(80, Math.round((frame.axis1.spanMm * 0.25) / 10) * 10));
  const defaultOvalMargin = Math.max(10, Math.round((refSpan2 * 0.15) / 5) * 5);
  const defaultOvalB = Math.max(60, Math.round(refSpan2 - defaultOvalMargin * 2));

  if (category === 'inspection_hatch' || category === 'access_door') {
    holeType = 'rect';
    // Workshop default 200×200 (trimmed only if host face is smaller than 220 mm so it fits cleanly)
    const maxSafeW = Math.max(80, Math.floor((refSpan2 - 20) / 20) * 20);
    const maxSafeL = Math.max(80, Math.floor((bodySpan1 - 20) / 20) * 20);
    defaultRectW = refSpan2 >= 220 ? 200 : Math.min(200, maxSafeW);
    defaultRectL = bodySpan1 >= 220 ? 200 : Math.min(200, maxSafeL);
  } else if (category === 'threaded_nipple') {
    holeType = 'round';
    defaultDiam = DEFAULT_THREADED_NIPPLE_DIAMETER_MM;
  } else if (category === 'hanging_lug') {
    holeType = 'rect';
    defaultRectW = DEFAULT_LUG_WIDTH_MM;
    defaultRectL = DEFAULT_LUG_BASE_LEG_MM;
  } else if (category === 'tie_rod') {
    holeType = 'round';
    defaultDiam = getTieRodHoleDiameterMm('M10');
  } else if (category === 'inner_v_stiffener' || category === 'outer_v_frame') {
    holeType = 'rect';
    defaultRectW = frame.axis2.spanMm;
    defaultRectL = getStiffenerVLegMm(DEFAULT_STIFFENER_V_SPEC);
  }

  let newSpan1: number;
  let newSpan2: number;
  if (category === 'hanging_lug') {
    newSpan1 = DEFAULT_LUG_WIDTH_MM;
    newSpan2 = DEFAULT_LUG_BASE_LEG_MM;
  } else if (category === 'inner_v_stiffener' || category === 'outer_v_frame') {
    newSpan1 = getStiffenerVLegMm(DEFAULT_STIFFENER_V_SPEC);
    newSpan2 = frame.axis2.spanMm;
  } else if (holeType === 'rect') {
    newSpan1 = frame.isEndCap ? defaultRectW : defaultRectL;
    newSpan2 = frame.isEndCap ? defaultRectL : defaultRectW;
  } else {
    newSpan1 = defaultDiam;
    newSpan2 = defaultDiam;
  }

  let axis1Centered = true;
  let axis1OffsetMm = Math.max(0, round1(bodyLo + (bodySpan1 - newSpan1) * 0.5));
  let axis2Centered = true;
  let axis2OffsetMm = Math.max(0, round1((refSpan2 - newSpan2) * 0.5));

  // Tai treo default placement: flush near top bend line on side walls (2 mm from Trên, ~80 mm from Kết nối 1)
  if (category === 'hanging_lug') {
    const safeEdge1 = Math.max(
      10,
      Math.min(80, Math.floor(((bodySpan1 - newSpan1) * 0.25) / 10) * 10)
    );
    const targetM1 = bodyLo + safeEdge1;
    const lugBounds2 = frame.evalAxis2BoundsForAxis1Interval
      ? frame.evalAxis2BoundsForAxis1Interval(targetM1, targetM1 + newSpan1)
      : { spanMm: frame.axis2.spanMm };
    axis1Centered = false;
    axis1OffsetMm = round1(targetM1);
    axis2Centered = false;
    axis2OffsetMm =
      effectiveFace === 'left' || effectiveFace === 'right'
        ? 2
        : Math.min(20, Math.max(0, round1((lugBounds2.spanMm - newSpan2) * 0.2)));
  }

  // Smart non-overlapping placement when this face already has existing features
  if (configForSpacing) {
    const siblings = (configForSpacing.faceFeatures ?? []).filter((f) => {
      if (!f.enabled) return false;
      if (category === 'inner_v_stiffener' || category === 'outer_v_frame') {
        return getFeatureCategory(f) === category && f.face === effectiveFace;
      }
      return f.face === effectiveFace;
    });
    if (siblings.length > 0) {
      const resolvedSiblings = siblings.map((s) => resolveFaceFeature(s, configForSpacing, [], host));
      const laneM2Start = axis2Centered ? (refSpan2 - newSpan2) * 0.5 : axis2OffsetMm;
      const laneM2End = laneM2Start + newSpan2;

      // Pass 1: Find free slot along Axis 1 (within body region on multi-region faces)
      const occAxis1: [number, number][] = [];
      for (const rs of resolvedSiblings) {
        const s2Start = rs.marginAxis2A;
        const s2End = rs.marginAxis2A + rs.holeSpanAxis2;
        if (
          s2End + AUTO_PLACE_MIN_GAP_MM > laneM2Start &&
          s2Start - AUTO_PLACE_MIN_GAP_MM < laneM2End
        ) {
          occAxis1.push([rs.marginAxis1A - bodyLo, rs.marginAxis1A + rs.holeSpanAxis1 - bodyLo]);
        }
      }

      const slot1Rel = findFreeSlotAlongAxis(
        bodySpan1,
        newSpan1,
        occAxis1,
        AUTO_PLACE_MIN_GAP_MM
      );
      if (slot1Rel !== null) {
        axis1OffsetMm = round1(bodyLo + slot1Rel);
        axis1Centered =
          category !== 'hanging_lug' && Math.abs(slot1Rel - (bodySpan1 - newSpan1) * 0.5) < 0.5;
      } else if (category !== 'inner_v_stiffener' && category !== 'outer_v_frame') {
        // Pass 2: Axis 1 is full in chosen lane — scan free slot along Axis 2
        const laneM1Start = axis1Centered ? bodyLo + (bodySpan1 - newSpan1) * 0.5 : axis1OffsetMm;
        const laneM1End = laneM1Start + newSpan1;
        const laneSpan2 = frame.evalAxis2BoundsForAxis1Interval
          ? frame.evalAxis2BoundsForAxis1Interval(laneM1Start, laneM1End).spanMm
          : frame.axis2.spanMm;
        const occAxis2: [number, number][] = [];
        for (const rs of resolvedSiblings) {
          const s1Start = rs.marginAxis1A;
          const s1End = rs.marginAxis1A + rs.holeSpanAxis1;
          if (
            s1End + AUTO_PLACE_MIN_GAP_MM > laneM1Start &&
            s1Start - AUTO_PLACE_MIN_GAP_MM < laneM1End
          ) {
            occAxis2.push([rs.marginAxis2A, rs.marginAxis2A + rs.holeSpanAxis2]);
          }
        }
        const slot2 = findFreeSlotAlongAxis(
          laneSpan2,
          newSpan2,
          occAxis2,
          AUTO_PLACE_MIN_GAP_MM
        );
        if (slot2 !== null) {
          axis2OffsetMm = slot2;
          axis2Centered =
            category !== 'hanging_lug' && Math.abs(slot2 - (laneSpan2 - newSpan2) * 0.5) < 0.5;
        }
      }
    }
  }

  return {
    id: generateFaceFeatureId(),
    enabled: true,
    featureCategory: category,
    face: effectiveFace,
    holeType,
    rectWidthMm: defaultRectW,
    rectLengthMm: defaultRectL,
    diameterMm: defaultDiam,
    diameterToleranceMode: 'hole_exact',
    ovalOrientation: 'along_axis1',
    ovalSizingMode: 'two_margins',
    ovalSymmetric: true,
    ovalMargin1Mm: defaultOvalMargin,
    ovalMargin2Mm: defaultOvalMargin,
    ovalDirectBMm: defaultOvalB,
    axis1Ref: 'refA',
    axis1OffsetMm,
    axis1Centered,
    axis2Ref: 'refA',
    axis2OffsetMm,
    axis2Centered,
    attachmentType: category === 'hole_collar' ? 'straight_collar' : 'none',
    collarLengthMm: DEFAULT_COLLAR_LENGTH_MM,
    rollBeadsEnabled: true,
    rectBaseFlangeWidthMm: DEFAULT_RECT_BASE_FLANGE_MM,
    rectBaseEdgeOverrides: {},
    rectOuterEnd: createDefaultEndConnection('plain'),
    // Đợt 8B defaults
    accessDoorVariant: 'sheet_metal',
    accessDoorHingeEdge: 'right',
    accessDoorHingeCount: 2,
    accessDoorLatchCount: 2,
    nippleLengthMm: DEFAULT_THREADED_NIPPLE_LENGTH_MM,
    lugStyle: 'v_bracket',
    lugWidthMm: DEFAULT_LUG_WIDTH_MM,
    lugBaseLegMm: DEFAULT_LUG_BASE_LEG_MM,
    lugProjectLegMm: DEFAULT_LUG_PROJECT_LEG_MM,
    lugThicknessMm: DEFAULT_LUG_THICKNESS_MM,
    lugHoleDiameterMm: 12,
    lugHoleShape: 'oval',
    lugRotationDeg: 0,
    // Đợt 8C defaults
    tieRodSize: 'M10',
    tieRodAxis: defaultTieAxis,
    stiffenerVSpec: DEFAULT_STIFFENER_V_SPEC,
    stiffenerVThicknessMm: DEFAULT_STIFFENER_V_THICKNESS_MM,
    outerVFrameTieRodEnabled: false,
    outerVFrameTieRodCount: 2,
  };
}

/**
 * Generates a full batch of independently editable & draggable `tie_rod` items following one of the
 * 7 proportional workshop patterns (1, 2, 4, 5, 6, 7, 9 thanh; reference L = 1110 mm, d = 280 mm).
 * Delegates to `host.buildTieRodPatternBatch` on trapezoidal products (`Côn thu vuông - vuông`).
 */
export function buildTieRodPatternBatch(
  pattern: TieRodPatternCount,
  config: DuctConfig,
  opts?: { size?: TieRodSize; axis?: TieRodAxis },
  host?: FaceHostAdapter
): FaceFeatureItem[] {
  const size: TieRodSize = opts?.size ?? 'M10';
  const axis: TieRodAxis =
    opts?.axis ?? (host ? host.getDefaultTieRodAxis() : getDefaultTieRodAxis(config.W, config.H));
  if (host?.buildTieRodPatternBatch) {
    return host.buildTieRodPatternBatch(pattern, { size, axis });
  }
  const primaryFace = getTieRodPrimaryFace(axis);
  const spanS = axis === 'vertical' ? config.W : config.H;
  const holeD = getTieRodHoleDiameterMm(size);
  const frame = getFaceMetrics(primaryFace, config);
  const pts = computeTieRodPatternPoints(pattern, spanS, config.L);

  return pts.map((pt) => {
    const base = createDefaultFaceFeature(primaryFace, config.W, config.H, config.L, 'tie_rod');
    const clamped = clampToFaceBounds(
      frame,
      pt.lMm - holeD * 0.5,
      pt.sMm - holeD * 0.5,
      holeD,
      holeD
    );
    const a1 = pt.isCenterL
      ? { ref: 'refA' as PositionRefEdge, offsetMm: clamped.marginAxis1A, centered: true }
      : {
          ...pickNearestEdgeAnchor(clamped.marginAxis1A, clamped.marginAxis1B, 'refA'),
          centered: false,
        };
    const a2 = pt.isCenterS
      ? { ref: 'refA' as PositionRefEdge, offsetMm: clamped.marginAxis2A, centered: true }
      : {
          ...pickNearestEdgeAnchor(clamped.marginAxis2A, clamped.marginAxis2B, 'refA'),
          centered: false,
        };

    return {
      ...base,
      id: generateFaceFeatureId(),
      face: primaryFace,
      diameterMm: holeD,
      tieRodSize: size,
      tieRodAxis: axis,
      axis1Ref: a1.ref,
      axis1OffsetMm: a1.offsetMm,
      axis1Centered: a1.centered,
      axis2Ref: a2.ref,
      axis2OffsetMm: a2.offsetMm,
      axis2Centered: a2.centered,
    };
  });
}

const LUG_DEDUP_THRESHOLD_MM = 18;

/** Returns the opposite duct face from live `FaceMetrics.mirrorCapability` */
export function getOppositeFaceId(
  face: FaceId,
  config: DuctConfig,
  host?: FaceHostAdapter
): FaceId | null {
  return getFaceMetrics(face, config, host).mirrorCapability.oppositeFaceId;
}

/** Matches `getLugBaseAngleRad` in `accessories3D.ts` so reflection math stays 100% synced with 3D geometry */
export function getLugBaseAngleRadForRules(face: FaceId): number {
  switch (face) {
    case 'right':
      return 0;
    case 'left':
      return Math.PI;
    case 'cap_c1':
      return Math.PI * 0.5;
    case 'cap_c2':
      return -Math.PI * 0.5;
    default:
      return 0;
  }
}

/**
 * Reflects a Tai treo U (`⊂`) orientation cleanly across the center of `mirroredLocalAxis` ('x' or 'z'):
 * - If the U-spine/opening direction runs ALONG `mirroredLocalAxis`, flips 180° to mirror cleanly.
 * - If it runs PERPENDICULAR to `mirroredLocalAxis`, keeps the angle unchanged.
 */
/** Resolves auto seam-edge perpendicular angle (rad) matching resolveFaceFeature L1905–1934 */
function evalLugAutoSeamPerpRadForMirror(
  frame: FaceMetrics,
  lugW: number,
  lugBase: number,
  estM1A: number,
  estM2A: number,
  isCenteredAxis2: boolean
): number {
  if (!frame.evalSideEdgePerpAnglesRad) return 0;
  const edges = frame.evalSideEdgePerpAnglesRad(estM1A, estM1A + lugW);
  const b2Est = frame.evalAxis2BoundsForAxis1Interval
    ? frame.evalAxis2BoundsForAxis1Interval(estM1A, estM1A + lugW)
    : { spanMm: frame.axis2.spanMm };
  if (isCenteredAxis2) {
    return Math.abs(edges.uStartPerpRad - edges.uEndPerpRad) <= 1e-4 ? edges.uStartPerpRad : 0;
  }
  const m2BEst = b2Est.spanMm - lugBase - estM2A;
  const distUStart = frame.axis2.refASign === -1 ? estM2A : m2BEst;
  const distUEnd = frame.axis2.refASign === 1 ? estM2A : m2BEst;
  return distUStart <= distUEnd ? edges.uStartPerpRad : edges.uEndPerpRad;
}

function mirrorULugRotationAcrossLocalAxis(
  face: FaceId,
  rot: HangingLugRotationDeg,
  mirroredLocalAxis: 'x' | 'z',
  freeRotate = false,
  srcAutoSeamRad = 0,
  dstAutoSeamRad = 0
): HangingLugRotationDeg {
  const baseRad = getLugBaseAngleRadForRules(face);
  const totalRad = baseRad + srcAutoSeamRad + (rot * Math.PI) / 180;
  const dx = Math.cos(totalRad);
  const dz = Math.sin(totalRad);
  const rx = mirroredLocalAxis === 'x' ? -dx : dx;
  const rz = mirroredLocalAxis === 'z' ? -dz : dz;
  const relDeg = ((Math.atan2(rz, rx) - baseRad - dstAutoSeamRad) * 180) / Math.PI;
  if (freeRotate) {
    return normalizeAngleDeg360(relDeg);
  }
  return normalizeAngleDeg360(Math.round(relDeg / 90) * 90);
}

/** Flips hanging lug rotation cleanly when mirroring onto the opposite face */
function mirrorLugRotationToOppositeFace(
  face: FaceId,
  rot: HangingLugRotationDeg
): HangingLugRotationDeg {
  if (face === 'left' || face === 'right') {
    // left <-> right: 0->0 (UP), 180->180 (DOWN), 90<->270 (preserve Kết nối 1 / Kết nối 2!)
    return normalizeAngleDeg360(360 - rot);
  }
  if (face === 'top' || face === 'bottom') {
    // top <-> bottom: ex flips sign (-X vs +X), ez stays +Z => 0<->180, 90->90, 270->270
    return normalizeAngleDeg360(540 - rot);
  }
  // cap_c1 <-> cap_c2: base angles already mirror ex/ez => rotation unchanged
  return normalizeAngleDeg360(rot);
}

/**
 * Picks the nearest edge anchor (`refA` vs `refB`) so mirrored 4-corner lugs cling to their
 * nearest duct corners even when the user later resizes `W / H / L`!
 */
function pickNearestEdgeAnchor(
  marginA: number,
  marginB: number,
  fallbackRef: PositionRefEdge
): { ref: PositionRefEdge; offsetMm: number } {
  if (marginA < marginB - 0.05) {
    return { ref: 'refA', offsetMm: round1(marginA) };
  }
  if (marginB < marginA - 0.05) {
    return { ref: 'refB', offsetMm: round1(marginB) };
  }
  return {
    ref: fallbackRef,
    offsetMm: round1(fallbackRef === 'refA' ? marginA : marginB),
  };
}

/**
 * Mirrors hanging lug(s) longitudinally along Axis 1 (`Kết nối 1 <-> Kết nối 2`) on the SAME face:
 * - For `Tai treo V`: mirrors the selected V-lug keeping transverse distance & rotation unchanged.
 * - For `Tai treo U`: mirrors ALL enabled U-lugs on the current face (so `Đối xứng ngang` -> `Đối xứng dọc`
 *   yields all 4 corners in either tap order!) and reflects U-spine orientation 180° if spine runs along length.
 * - Always respects `FaceMirrorCapability.canMirrorAlongLength`, clamps via `clampToFaceBounds`
 *   with all 4 rotated corners, anchors copies to their nearest edges, and skips near-duplicate positions.
 */
export function buildMirrorLugAlongLength(
  source: FaceFeatureItem,
  config: DuctConfig,
  host?: FaceHostAdapter
): FaceFeatureItem[] {
  if (getFeatureCategory(source) !== 'hanging_lug') return [];
  const frame = getFaceMetrics(source.face, config, host);
  if (!frame.mirrorCapability.canMirrorAlongLength) return [];

  const isU = source.lugStyle === 'u_bracket';
  const sourceStyle = source.lugStyle ?? 'v_bracket';
  const existingSameFace = (config.faceFeatures ?? []).filter(
    (f) => f.enabled && f.face === source.face && getFeatureCategory(f) === 'hanging_lug'
  );
  const existingCoords = existingSameFace.map((f) => {
    const r = resolveFaceFeature(f, config, [], host);
    return { cx: r.centerX, cz: r.centerZ };
  });

  const lugsToMirror = isU
    ? existingSameFace.filter((f) => (f.lugStyle ?? 'v_bracket') === sourceStyle)
    : [source];

  const created: FaceFeatureItem[] = [];
  for (const lug of lugsToMirror) {
    const res = resolveFaceFeature(lug, config, [], host);
    const lugBase = res.unrotatedSpanX ?? res.holeSpanX;
    const lugW = res.unrotatedSpanZ ?? res.holeSpanZ;
    const rot = lug.lugRotationDeg ?? 0;

    const srcAutoSeamRad = evalLugAutoSeamPerpRadForMirror(
      frame,
      lugW,
      lugBase,
      res.marginAxis1A,
      res.marginAxis2A,
      Boolean(lug.axis2Centered)
    );
    const dstAutoSeamRad = evalLugAutoSeamPerpRadForMirror(
      frame,
      lugW,
      lugBase,
      res.marginAxis1B,
      res.marginAxis2A,
      Boolean(lug.axis2Centered)
    );
    const nextRot = isU
      ? mirrorULugRotationAcrossLocalAxis(
          lug.face,
          rot,
          frame.axis1.localAxis,
          Boolean(lug.lugFreeRotate),
          srcAutoSeamRad,
          dstAutoSeamRad
        )
      : rot;

    const nextTotalRad =
      getLugBaseAngleRadForRules(lug.face) + dstAutoSeamRad + (nextRot * Math.PI) / 180;
    const nextGeom = computeRotatedRectCornersLocal(lugBase, lugW, nextTotalRad);
    const nextSpan1 = frame.axis1.localAxis === 'x' ? nextGeom.aabbX : nextGeom.aabbZ;
    const nextSpan2 = frame.axis2.localAxis === 'x' ? nextGeom.aabbX : nextGeom.aabbZ;

    const targetM1A = res.marginAxis1B;
    // Preserve nearest Axis-2 edge distance on tapered trapezoids (refB keeps m2B; centered stays centered)
    const targetSpan2 = frame.evalAxis2BoundsForAxis1Interval
      ? frame.evalAxis2BoundsForAxis1Interval(targetM1A, targetM1A + nextSpan1).spanMm
      : frame.axis2.spanMm;
    const targetM2A = lug.axis2Centered
      ? Math.max(0, (targetSpan2 - nextSpan2) * 0.5)
      : lug.axis2Ref === 'refB' || res.marginAxis2B < res.marginAxis2A - 0.25
        ? Math.max(0, targetSpan2 - nextSpan2 - res.marginAxis2B)
        : res.marginAxis2A;

    const clamped = clampToFaceBounds(
      frame,
      targetM1A,
      targetM2A,
      nextSpan1,
      nextSpan2,
      Math.abs(nextTotalRad) > 1e-4 ? nextGeom.corners : undefined
    );

    const anchor1 = pickNearestEdgeAnchor(
      clamped.marginAxis1A,
      clamped.marginAxis1B,
      lug.axis1Ref === 'refA' ? 'refB' : 'refA'
    );
    const anchor2 = lug.axis2Centered
      ? null
      : pickNearestEdgeAnchor(clamped.marginAxis2A, clamped.marginAxis2B, lug.axis2Ref);

    const candidate: FaceFeatureItem = {
      ...lug,
      id: generateFaceFeatureId(),
      axis1Ref: anchor1.ref,
      axis1Centered: false,
      axis1OffsetMm: anchor1.offsetMm,
      ...(anchor2
        ? {
            axis2Ref: anchor2.ref,
            axis2Centered: false,
            axis2OffsetMm: anchor2.offsetMm,
          }
        : {}),
      lugRotationDeg: nextRot,
    };

    const candRes = resolveFaceFeature(candidate, config, [], host);
    const isDup = existingCoords.some(
      (p) => Math.hypot(p.cx - candRes.centerX, p.cz - candRes.centerZ) < LUG_DEDUP_THRESHOLD_MM
    );
    if (!isDup) {
      existingCoords.push({ cx: candRes.centerX, cz: candRes.centerZ });
      created.push(candidate);
    }
  }
  return created;
}

/** Backward-compatible alias for `buildMirrorLugAlongLength` */
export const buildMirrorLugSameFace = buildMirrorLugAlongLength;

/**
 * Mirrors ALL hanging lugs of the same style on `source.face` across Axis 2 (`mép 1 <-> mép 2`,
 * e.g. `Trái <-> Phải` on `Trên`) on the SAME face — specifically designed for `Tai treo U` 4-corner placement
 * without EVER pushing lugs down to the opposite `Dưới` face!
 * - Reflects U-spine orientation 180° if spine runs across width, keeps unchanged if along length.
 * - Anchors copies to their nearest edges via `clampToFaceBounds` with all 4 rotated corners and deduplicates within 18 mm.
 */
export function buildMirrorLugAcrossWidth(
  source: FaceFeatureItem,
  config: DuctConfig,
  host?: FaceHostAdapter
): FaceFeatureItem[] {
  if (getFeatureCategory(source) !== 'hanging_lug') return [];
  const frame = getFaceMetrics(source.face, config, host);
  if (!frame.mirrorCapability.canMirrorAcrossWidth) return [];

  const isU = source.lugStyle === 'u_bracket';
  const sourceStyle = source.lugStyle ?? 'v_bracket';
  const existingSameFace = (config.faceFeatures ?? []).filter(
    (f) => f.enabled && f.face === source.face && getFeatureCategory(f) === 'hanging_lug'
  );
  const existingCoords = existingSameFace.map((f) => {
    const r = resolveFaceFeature(f, config, [], host);
    return { cx: r.centerX, cz: r.centerZ };
  });

  const lugsToMirror = existingSameFace.filter(
    (f) => (f.lugStyle ?? 'v_bracket') === sourceStyle
  );
  if (lugsToMirror.length === 0) return [];

  const created: FaceFeatureItem[] = [];
  for (const lug of lugsToMirror) {
    const res = resolveFaceFeature(lug, config, [], host);
    const lugBase = res.unrotatedSpanX ?? res.holeSpanX;
    const lugW = res.unrotatedSpanZ ?? res.holeSpanZ;
    const rot = lug.lugRotationDeg ?? 0;

    const srcAutoSeamRad = evalLugAutoSeamPerpRadForMirror(
      frame,
      lugW,
      lugBase,
      res.marginAxis1A,
      res.marginAxis2A,
      Boolean(lug.axis2Centered)
    );
    const dstAutoSeamRad = evalLugAutoSeamPerpRadForMirror(
      frame,
      lugW,
      lugBase,
      res.marginAxis1A,
      res.marginAxis2B,
      false
    );
    const nextRot = isU
      ? mirrorULugRotationAcrossLocalAxis(
          lug.face,
          rot,
          frame.axis2.localAxis,
          Boolean(lug.lugFreeRotate),
          srcAutoSeamRad,
          dstAutoSeamRad
        )
      : rot;

    const nextTotalRad =
      getLugBaseAngleRadForRules(lug.face) + dstAutoSeamRad + (nextRot * Math.PI) / 180;
    const nextGeom = computeRotatedRectCornersLocal(lugBase, lugW, nextTotalRad);
    const nextSpan1 = frame.axis1.localAxis === 'x' ? nextGeom.aabbX : nextGeom.aabbZ;
    const nextSpan2 = frame.axis2.localAxis === 'x' ? nextGeom.aabbX : nextGeom.aabbZ;

    // Mirror across Axis 2 center while preserving Axis 1 position, clamped via 4-corner clampToFaceBounds
    const clamped = clampToFaceBounds(
      frame,
      res.marginAxis1A,
      res.marginAxis2B,
      nextSpan1,
      nextSpan2,
      Math.abs(nextTotalRad) > 1e-4 ? nextGeom.corners : undefined
    );

    const anchor1 = lug.axis1Centered
      ? null
      : pickNearestEdgeAnchor(clamped.marginAxis1A, clamped.marginAxis1B, lug.axis1Ref);
    const anchor2 = pickNearestEdgeAnchor(
      clamped.marginAxis2A,
      clamped.marginAxis2B,
      lug.axis2Ref === 'refA' ? 'refB' : 'refA'
    );

    const candidate: FaceFeatureItem = {
      ...lug,
      id: generateFaceFeatureId(),
      ...(anchor1
        ? {
            axis1Ref: anchor1.ref,
            axis1Centered: false,
            axis1OffsetMm: anchor1.offsetMm,
          }
        : {}),
      axis2Ref: anchor2.ref,
      axis2Centered: false,
      axis2OffsetMm: anchor2.offsetMm,
      lugRotationDeg: nextRot,
    };

    const candRes = resolveFaceFeature(candidate, config, [], host);
    const isDup = existingCoords.some(
      (p) => Math.hypot(p.cx - candRes.centerX, p.cz - candRes.centerZ) < LUG_DEDUP_THRESHOLD_MM
    );
    if (!isDup) {
      existingCoords.push({ cx: candRes.centerX, cz: candRes.centerZ });
      created.push(candidate);
    }
  }
  return created;
}

/**
 * Mirrors ALL hanging lugs of the same style on `source.face` onto `mirrorCapability.oppositeFaceId`
 * (Trái <-> Phải, Trên <-> Dưới, Bịt 1 <-> Bịt 2) with edge-anchored 4-corner clamping & flipped orientation,
 * skipping any target position that already has a lug nearby.
 */
export function buildMirrorLugsToOppositeFace(
  source: FaceFeatureItem,
  config: DuctConfig,
  host?: FaceHostAdapter
): FaceFeatureItem[] {
  if (getFeatureCategory(source) !== 'hanging_lug') return [];
  const sourceFrame = getFaceMetrics(source.face, config, host);
  const oppFace = sourceFrame.mirrorCapability.oppositeFaceId;
  if (!oppFace) return [];

  const oppFrame = getFaceMetrics(oppFace, config, host);
  const sourceStyle = source.lugStyle ?? 'v_bracket';
  const sourceFaceLugs = (config.faceFeatures ?? []).filter(
    (f) =>
      f.enabled &&
      f.face === source.face &&
      getFeatureCategory(f) === 'hanging_lug' &&
      (f.lugStyle ?? 'v_bracket') === sourceStyle
  );
  if (sourceFaceLugs.length === 0) return [];

  const existingOppCoords = (config.faceFeatures ?? [])
    .filter((f) => f.enabled && f.face === oppFace && getFeatureCategory(f) === 'hanging_lug')
    .map((f) => {
      const r = resolveFaceFeature(f, config, [], host);
      return { cx: r.centerX, cz: r.centerZ };
    });

  const created: FaceFeatureItem[] = [];
  for (const lug of sourceFaceLugs) {
    const res = resolveFaceFeature(lug, config, [], host);
    const lugBase = res.unrotatedSpanX ?? res.holeSpanX;
    const lugW = res.unrotatedSpanZ ?? res.holeSpanZ;
    const rot = lug.lugRotationDeg ?? 0;
    const nextRot = mirrorLugRotationToOppositeFace(lug.face, rot);

    const estM1A =
      lug.axis1Ref === 'refB'
        ? oppFrame.axis1.spanMm - res.holeSpanAxis1 - res.marginAxis1B
        : res.marginAxis1A;
    const estOppSpan2 = oppFrame.evalAxis2BoundsForAxis1Interval
      ? oppFrame.evalAxis2BoundsForAxis1Interval(estM1A, estM1A + res.holeSpanAxis1).spanMm
      : oppFrame.axis2.spanMm;
    const estM2A =
      lug.axis2Ref === 'refB'
        ? estOppSpan2 - res.holeSpanAxis2 - res.marginAxis2B
        : res.marginAxis2A;
    const dstAutoSeamRad = evalLugAutoSeamPerpRadForMirror(
      oppFrame,
      lugW,
      lugBase,
      estM1A,
      estM2A,
      Boolean(lug.axis2Centered)
    );
    const nextTotalRad =
      getLugBaseAngleRadForRules(oppFace) + dstAutoSeamRad + (nextRot * Math.PI) / 180;
    const nextGeom = computeRotatedRectCornersLocal(lugBase, lugW, nextTotalRad);
    const nextSpan1 = oppFrame.axis1.localAxis === 'x' ? nextGeom.aabbX : nextGeom.aabbZ;
    const nextSpan2 = oppFrame.axis2.localAxis === 'x' ? nextGeom.aabbX : nextGeom.aabbZ;

    // Preserve nearest-edge distance cleanly on opposite face and clamp via 4-corner clampToFaceBounds
    const targetM1A =
      lug.axis1Ref === 'refB'
        ? oppFrame.axis1.spanMm - nextSpan1 - res.marginAxis1B
        : res.marginAxis1A;
    const oppSpan2 = oppFrame.evalAxis2BoundsForAxis1Interval
      ? oppFrame.evalAxis2BoundsForAxis1Interval(targetM1A, targetM1A + nextSpan1).spanMm
      : oppFrame.axis2.spanMm;
    const targetM2A =
      lug.axis2Ref === 'refB'
        ? oppSpan2 - nextSpan2 - res.marginAxis2B
        : res.marginAxis2A;

    const clamped = clampToFaceBounds(
      oppFrame,
      targetM1A,
      targetM2A,
      nextSpan1,
      nextSpan2,
      Math.abs(nextTotalRad) > 1e-4 ? nextGeom.corners : undefined
    );

    const anchor1 = lug.axis1Centered
      ? null
      : pickNearestEdgeAnchor(clamped.marginAxis1A, clamped.marginAxis1B, lug.axis1Ref);
    const anchor2 = lug.axis2Centered
      ? null
      : pickNearestEdgeAnchor(clamped.marginAxis2A, clamped.marginAxis2B, lug.axis2Ref);

    const candidate: FaceFeatureItem = {
      ...lug,
      id: generateFaceFeatureId(),
      face: oppFace,
      ...(anchor1
        ? {
            axis1Ref: anchor1.ref,
            axis1Centered: false,
            axis1OffsetMm: anchor1.offsetMm,
          }
        : {}),
      ...(anchor2
        ? {
            axis2Ref: anchor2.ref,
            axis2Centered: false,
            axis2OffsetMm: anchor2.offsetMm,
          }
        : {}),
      lugRotationDeg: nextRot,
    };
    const candRes = resolveFaceFeature(candidate, config, [], host);
    const isDup = existingOppCoords.some(
      (p) => Math.hypot(p.cx - candRes.centerX, p.cz - candRes.centerZ) < LUG_DEDUP_THRESHOLD_MM
    );
    if (!isDup) {
      existingOppCoords.push({ cx: candRes.centerX, cz: candRes.centerZ });
      created.push(candidate);
    }
  }
  return created;
}

/**
 * Duplicates a FaceFeatureItem onto the same face, nudging cleanly along Axis 1
 * so the duplicate is immediately visible and non-overlapping when space allows.
 */
export function duplicateFaceFeature(
  source: FaceFeatureItem,
  config: DuctConfig,
  host?: FaceHostAdapter
): FaceFeatureItem {
  const resolved = resolveFaceFeature(source, config, [], host);
  const span1 = resolved.frame.axis1.spanMm;
  const hole1 = resolved.holeSpanAxis1;
  const step = Math.round(hole1 + 40);

  let nextOffset1 = resolved.marginAxis1A + step;
  if (nextOffset1 + hole1 > span1 - 15) {
    const tryBack = resolved.marginAxis1A - step;
    if (tryBack >= 15) {
      nextOffset1 = tryBack;
    } else {
      nextOffset1 = Math.max(0, round1((span1 - hole1) * 0.5 + 30));
    }
  }

  const clamped = clampToFaceBounds(
    resolved.frame,
    nextOffset1,
    resolved.marginAxis2A,
    resolved.holeSpanAxis1,
    resolved.holeSpanAxis2
  );

  return {
    ...source,
    id: generateFaceFeatureId(),
    axis1Ref: 'refA',
    axis1Centered: false,
    axis1OffsetMm: clamped.marginAxis1A,
    rectBaseEdgeOverrides: { ...source.rectBaseEdgeOverrides },
    rectOuterEnd: {
      ...source.rectOuterEnd,
      beChanEdges: { ...source.rectOuterEnd.beChanEdges },
      endCapEdgeSeams: { ...source.rectOuterEnd.endCapEdgeSeams },
    },
  };
}

export function getEndNotchClearanceMm(conn: EndConnectionConfig): number {
  switch (conn.type) {
    case 'tdc_tdf':
      return 15; // 12 mm notch into body + 3 mm safety
    case 'nep_c':
      return 15; // 12.5 mm notch + safety
    case 'bich_v_out':
      return conn.bichVSpec === 'V80x30' ? 10 : getBichVDimensions(conn.bichVSpec).vSize + 5;
    case 'bich_v_in': {
      const spec = conn.bichVSpec === 'V80x30' ? 'V40x40' : conn.bichVSpec;
      return getBichVDimensions(spec).vSize + 5;
    }
    default:
      return 8;
  }
}

/**
 * Resolves exact 3D/2D hole dimensions, collar dimensions, face-local coordinates,
 * auto-edge-touch collar flange modes, cutout area, and non-blocking warnings.
 */
export function resolveFaceFeature(
  item: FaceFeatureItem,
  config: DuctConfig,
  siblingsOnSameFace: readonly FaceFeatureItem[] = [],
  host?: FaceHostAdapter
): ResolvedFaceFeature {
  const frame = getFaceMetrics(item.face, config, host);
  const warnings: FaceFeatureWarning[] = [];
  const featureCategory = getFeatureCategory(item);
  // Note: for outer_v_frame, the frame itself is non-cutout (cutsHole=false); its through-rod holes are projected separately in resolveFeaturesForFace!
  const cutsHole =
    featureCategory !== 'hanging_lug' &&
    featureCategory !== 'inner_v_stiffener' &&
    featureCategory !== 'outer_v_frame';

  const isHoleExact = item.diameterToleranceMode === 'hole_exact';
  const nomD =
    featureCategory === 'tie_rod'
      ? getTieRodHoleDiameterMm(item.tieRodSize ?? 'M10')
      : featureCategory === 'threaded_nipple'
        ? Math.max(10, item.diameterMm)
        : Math.max(20, item.diameterMm);

  let holeSpanAxis1 = 0;
  let holeSpanAxis2 = 0;
  let holeDiameterMm = nomD;
  let collarDiameterMm =
    featureCategory === 'tie_rod'
      ? getTieRodDiameterMm(item.tieRodSize ?? 'M10')
      : featureCategory === 'threaded_nipple'
        ? nomD
        : Math.max(10, nomD - COLLAR_DIAMETER_GAP_MM);

  let ovalHoleBMm = nomD;
  let ovalHoleAMm = nomD;
  let ovalCollarBMm = collarDiameterMm;
  let ovalCollarAMm = collarDiameterMm;
  let ovalStraightSMm = 0;
  const effectiveOvalOrientation: OvalOrientation = frame.isEndCap
    ? item.ovalOrientation
    : 'along_axis1';
  const ovalSqueezeUserAxis: 'axis1' | 'axis2' =
    effectiveOvalOrientation === 'along_axis1' ? 'axis2' : 'axis1';
  const ovalMajorLocalAxis: 'x' | 'z' =
    effectiveOvalOrientation === 'along_axis1' ? frame.axis1.localAxis : frame.axis2.localAxis;

  let cutoutAreaMm2 = 0;
  let rotationRad = 0;
  let unrotatedSpanX: number | undefined;
  let unrotatedSpanZ: number | undefined;
  let autoSeamPerpRad = 0;
  let nearestSeamEdgeLabel: string | undefined;

  // Helper to estimate Axis-1 marginA before final span is known (used for Oval width & seam slant lookup)
  const estimateAxis1M1A = (span1: number): number => {
    const bodyReg = frame.planarRegions?.find((r) => r.id === 'body');
    if (item.axis1Centered) {
      if (bodyReg) {
        const lo = bodyReg.d1StartMm + bodyReg.padStartMm;
        const hi = bodyReg.d1EndMm - bodyReg.padEndMm;
        return Math.max(lo, lo + (hi - lo - span1) * 0.5);
      }
      return Math.max(0, (frame.axis1.spanMm - span1) * 0.5);
    }
    return item.axis1Ref === 'refA'
      ? item.axis1OffsetMm
      : frame.axis1.spanMm - span1 - item.axis1OffsetMm;
  };

  if (featureCategory === 'hanging_lug') {
    const lugW = Math.max(20, item.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM);
    const lugBase = Math.max(20, item.lugBaseLegMm ?? DEFAULT_LUG_BASE_LEG_MM);
    const relRotDeg = item.lugRotationDeg ?? 0;

    // Auto-align Tai treo perpendicular to the NEAREST seam edge (slanted edges on reducers; 0° on straight ducts!)
    if (frame.evalSideEdgePerpAnglesRad) {
      const estM1 = estimateAxis1M1A(lugW);
      const edges = frame.evalSideEdgePerpAnglesRad(estM1, estM1 + lugW);
      const b2Est = frame.evalAxis2BoundsForAxis1Interval
        ? frame.evalAxis2BoundsForAxis1Interval(estM1, estM1 + lugW)
        : { spanMm: frame.axis2.spanMm };
      if (item.axis2Centered) {
        if (Math.abs(edges.uStartPerpRad - edges.uEndPerpRad) <= 1e-4) {
          autoSeamPerpRad = edges.uStartPerpRad;
          nearestSeamEdgeLabel = edges.uStartEdgeLabel;
        } else {
          autoSeamPerpRad = 0;
        }
      } else {
        const m2AEst =
          item.axis2Ref === 'refA'
            ? item.axis2OffsetMm
            : b2Est.spanMm - lugBase - item.axis2OffsetMm;
        const m2BEst = b2Est.spanMm - lugBase - m2AEst;
        const distUStart = frame.axis2.refASign === -1 ? m2AEst : m2BEst;
        const distUEnd = frame.axis2.refASign === 1 ? m2AEst : m2BEst;
        if (distUStart <= distUEnd) {
          autoSeamPerpRad = edges.uStartPerpRad;
          nearestSeamEdgeLabel = edges.uStartEdgeLabel;
        } else {
          autoSeamPerpRad = edges.uEndPerpRad;
          nearestSeamEdgeLabel = edges.uEndEdgeLabel;
        }
      }
    }

    const totalLugRad =
      getLugBaseAngleRadForRules(item.face) + autoSeamPerpRad + (relRotDeg * Math.PI) / 180;
    rotationRad = totalLugRad;
    unrotatedSpanX = lugBase;
    unrotatedSpanZ = lugW;
    const { aabbX, aabbZ } = computeRotatedRectCornersLocal(lugBase, lugW, totalLugRad);
    holeSpanAxis1 = frame.axis1.localAxis === 'x' ? aabbX : aabbZ;
    holeSpanAxis2 = frame.axis2.localAxis === 'x' ? aabbX : aabbZ;
    cutoutAreaMm2 = 0; // Tai treo NEVER cuts a hole or subtracts S Phôi!
  } else if (featureCategory === 'inner_v_stiffener' || featureCategory === 'outer_v_frame') {
    const leg = getStiffenerVLegMm(item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC);
    holeSpanAxis1 = leg;
    holeSpanAxis2 = Math.max(20, frame.axis2.spanMm - (featureCategory === 'inner_v_stiffener' ? 6 : 0));
    cutoutAreaMm2 = 0; // Steel V bars/frames themselves NEVER subtract S Phôi!
  } else if (featureCategory === 'tie_rod') {
    const rodSize = item.tieRodSize ?? 'M10';
    holeDiameterMm = getTieRodHoleDiameterMm(rodSize);
    collarDiameterMm = getTieRodDiameterMm(rodSize);
    holeSpanAxis1 = holeDiameterMm;
    holeSpanAxis2 = holeDiameterMm;
    cutoutAreaMm2 = Math.PI * (holeDiameterMm * 0.5) * (holeDiameterMm * 0.5);
  } else if (featureCategory === 'threaded_nipple') {
    holeDiameterMm = nomD;
    collarDiameterMm = nomD;
    holeSpanAxis1 = holeDiameterMm;
    holeSpanAxis2 = holeDiameterMm;
    cutoutAreaMm2 = Math.PI * (holeDiameterMm * 0.5) * (holeDiameterMm * 0.5);
  } else if (
    featureCategory === 'inspection_hatch' ||
    featureCategory === 'access_door' ||
    item.holeType === 'rect'
  ) {
    const rw = Math.max(15, item.rectWidthMm);
    const rl = Math.max(15, item.rectLengthMm);
    const doorRotDeg = featureCategory === 'access_door' ? (item.accessDoorRotationDeg ?? 0) : 0;
    const doorRotRad = (doorRotDeg * Math.PI) / 180;
    if (featureCategory === 'access_door' && Math.abs(doorRotDeg) > 0.05) {
      rotationRad = doorRotRad;
      unrotatedSpanX = rw;
      unrotatedSpanZ = rl;
      const { aabbX, aabbZ } = computeRotatedRectCornersLocal(rw, rl, doorRotRad);
      holeSpanAxis1 = frame.axis1.localAxis === 'x' ? aabbX : aabbZ;
      holeSpanAxis2 = frame.axis2.localAxis === 'x' ? aabbX : aabbZ;
    } else {
      unrotatedSpanX = rw;
      unrotatedSpanZ = rl;
      if (frame.isEndCap) {
        holeSpanAxis1 = rw;
        holeSpanAxis2 = rl;
      } else {
        holeSpanAxis1 = rl;
        holeSpanAxis2 = rw;
      }
    }
    cutoutAreaMm2 = rw * rl;
  } else if (item.holeType === 'round') {
    if (isHoleExact) {
      holeDiameterMm = nomD;
      collarDiameterMm = Math.max(10, nomD - COLLAR_DIAMETER_GAP_MM);
    } else {
      collarDiameterMm = nomD;
      holeDiameterMm = nomD + COLLAR_DIAMETER_GAP_MM;
    }
    holeSpanAxis1 = holeDiameterMm;
    holeSpanAxis2 = holeDiameterMm;
    cutoutAreaMm2 = Math.PI * (holeDiameterMm * 0.5) * (holeDiameterMm * 0.5);
  } else {
    // Oval (Type 1 — 2 semicircles + 2 parallel straight segments preserving circular circumference π·D)
    const dHole = isHoleExact ? nomD : nomD + COLLAR_DIAMETER_GAP_MM;
    const dCollar = isHoleExact ? Math.max(10, nomD - COLLAR_DIAMETER_GAP_MM) : nomD;
    holeDiameterMm = dHole;
    collarDiameterMm = dCollar;

    const evalOvalWithSqueezeSpan = (squeezeSpanMm: number) => {
      let rBHole: number;
      let rBCollar: number;
      if (item.ovalSizingMode === 'two_margins') {
        rBHole = squeezeSpanMm - item.ovalMargin1Mm - item.ovalMargin2Mm;
        rBCollar = rBHole - COLLAR_DIAMETER_GAP_MM;
      } else if (isHoleExact) {
        rBHole = item.ovalDirectBMm;
        rBCollar = rBHole - COLLAR_DIAMETER_GAP_MM;
      } else {
        rBCollar = item.ovalDirectBMm;
        rBHole = rBCollar + COLLAR_DIAMETER_GAP_MM;
      }
      const effB = Math.min(dHole, Math.max(20, rBHole));
      const effBC = Math.min(dCollar, Math.max(14, rBCollar));
      const s = effB < dHole ? (Math.PI * (dHole - effB)) / 2 : 0;
      return { rBHole, effB, effBC, s: Math.max(0, s), aHole: effB + Math.max(0, s) };
    };

    let squeezeSpanMm =
      ovalSqueezeUserAxis === 'axis2' ? frame.axis2.spanMm : frame.axis1.spanMm;
    if (ovalSqueezeUserAxis === 'axis2' && frame.evalAxis2BoundsForAxis1Interval) {
      // 2-pass fixed point against exact trapezoid width at the oval's Axis-1 span
      const m1Pass1 = estimateAxis1M1A(dHole);
      const bPass1 = frame.evalAxis2BoundsForAxis1Interval(m1Pass1, m1Pass1 + dHole);
      const pass1 = evalOvalWithSqueezeSpan(bPass1.spanMm);
      const m1Pass2 = estimateAxis1M1A(pass1.aHole);
      const bPass2 = frame.evalAxis2BoundsForAxis1Interval(m1Pass2, m1Pass2 + pass1.aHole);
      squeezeSpanMm = bPass2.spanMm;
    }

    const ovalRes = evalOvalWithSqueezeSpan(squeezeSpanMm);
    const rawBHole = ovalRes.rBHole;

    if (rawBHole <= 20) {
      warnings.push({
        code: 'oval_too_narrow',
        message: `Chiều cao bóp B = ${fmtNum(rawBHole)} mm quá nhỏ (≤ 20 mm) — hãy giảm khoảng cách mép hoặc tăng kích thước ống.`,
      });
    } else if (rawBHole >= dHole) {
      warnings.push({
        code: 'oval_degenerate',
        message: `Chiều cao bóp B = ${fmtNum(rawBHole)} mm ≥ D lỗ (${fmtNum(dHole)} mm) — không cần bóp dẹt, có thể tắt Bóp Elip hoặc tăng khoảng cách mép.`,
      });
    }

    ovalStraightSMm = ovalRes.s;
    ovalHoleBMm = ovalRes.effB;
    ovalHoleAMm = ovalRes.aHole;
    ovalCollarBMm = Math.min(ovalRes.effB - COLLAR_DIAMETER_GAP_MM, ovalRes.effBC);
    ovalCollarAMm = ovalCollarBMm + ovalStraightSMm;

    if (effectiveOvalOrientation === 'along_axis1') {
      holeSpanAxis1 = ovalHoleAMm;
      holeSpanAxis2 = ovalHoleBMm;
    } else {
      holeSpanAxis1 = ovalHoleBMm;
      holeSpanAxis2 = ovalHoleAMm;
    }

    cutoutAreaMm2 =
      Math.PI * (ovalHoleBMm * 0.5) * (ovalHoleBMm * 0.5) + ovalHoleBMm * ovalStraightSMm;
  }

  // --- Compute 2D position along Axis 1 & Axis 2 (supports both straight rects & piecewise trapezoids) ---
  const isOvalTwoMargins =
    featureCategory === 'hole_collar' &&
    item.holeType === 'oval' &&
    item.ovalSizingMode === 'two_margins';

  // Axis 1 resolution
  let res1: { center: number; marginA: number; marginB: number };
  let activeRegionId: FacePlanarRegionId | undefined;
  {
    const span1 = frame.axis1.spanMm;
    const s1 = frame.axis1.refASign;
    let m1A: number;
    if (isOvalTwoMargins && ovalSqueezeUserAxis === 'axis1') {
      const m1 = item.ovalMargin1Mm;
      const m2 = item.ovalMargin2Mm;
      const midFromA = m1 + (span1 - m1 - m2) * 0.5;
      const center = s1 * (span1 * 0.5 - midFromA);
      m1A = span1 * 0.5 - s1 * center - holeSpanAxis1 * 0.5;
    } else if (item.axis1Centered) {
      const bodyReg = frame.planarRegions?.find((r) => r.id === 'body');
      if (bodyReg) {
        const lo = bodyReg.d1StartMm + bodyReg.padStartMm;
        const hi = bodyReg.d1EndMm - bodyReg.padEndMm;
        m1A = lo + (hi - lo - holeSpanAxis1) * 0.5;
      } else {
        m1A = (span1 - holeSpanAxis1) * 0.5;
      }
    } else if (item.axis1Ref === 'refA') {
      m1A = item.axis1OffsetMm;
    } else {
      m1A = span1 - holeSpanAxis1 - item.axis1OffsetMm;
    }

    // On multi-region faces (Mặt chuyển vuông enabled), ensure feature stays inside one planar region (never straddling a fold line)
    if (frame.planarRegions && frame.planarRegions.length > 0) {
      if (frame.planarRegions.length > 1) {
        const pick = selectPlanarRegionForAxis1(frame, m1A, holeSpanAxis1, holeSpanAxis2);
        if (pick) {
          activeRegionId = pick.region.id;
          // Only clamp across interior fold lines (allow out-of-bounds warning if user explicitly typed negative or > L_dev)
          const reg = pick.region;
          const crossesInteriorStart = reg.padStartMm > 0 && m1A < reg.d1StartMm + reg.padStartMm;
          const crossesInteriorEnd =
            reg.padEndMm > 0 && m1A + holeSpanAxis1 > reg.d1EndMm - reg.padEndMm;
          if (crossesInteriorStart || crossesInteriorEnd) {
            m1A = pick.clampedM1A;
          }
        }
      } else {
        activeRegionId = frame.planarRegions[0].id;
      }
    }

    const center1 = s1 * (span1 * 0.5 - m1A - holeSpanAxis1 * 0.5);
    res1 = {
      center: center1,
      marginA: m1A,
      marginB: span1 - holeSpanAxis1 - m1A,
    };
  }

  // Axis 2 resolution (evaluates exact local trapezoid width & centerline at [res1.marginA, res1.marginA + holeSpanAxis1])
  const bounds2 = frame.evalAxis2BoundsForAxis1Interval
    ? frame.evalAxis2BoundsForAxis1Interval(res1.marginA, res1.marginA + holeSpanAxis1)
    : {
        minU: -frame.axis2.spanMm * 0.5,
        maxU: frame.axis2.spanMm * 0.5,
        spanMm: frame.axis2.spanMm,
        midU: 0,
      };
  const localAxis2SpanMm = bounds2.spanMm;

  let res2: { center: number; marginA: number; marginB: number };
  {
    const span2 = bounds2.spanMm;
    const midU = bounds2.midU;
    const s2 = frame.axis2.refASign;
    if (isOvalTwoMargins && ovalSqueezeUserAxis === 'axis2') {
      const m1 = item.ovalMargin1Mm;
      const m2 = item.ovalMargin2Mm;
      const midFromA = m1 + (span2 - m1 - m2) * 0.5;
      const center = midU + s2 * (span2 * 0.5 - midFromA);
      const marginA = span2 * 0.5 - s2 * (center - midU) - holeSpanAxis2 * 0.5;
      const marginB = span2 * 0.5 + s2 * (center - midU) - holeSpanAxis2 * 0.5;
      res2 = { center, marginA, marginB };
    } else if (item.axis2Centered) {
      const m = (span2 - holeSpanAxis2) * 0.5;
      res2 = { center: midU, marginA: m, marginB: m };
    } else if (item.axis2Ref === 'refA') {
      const center = midU + s2 * (span2 * 0.5 - item.axis2OffsetMm - holeSpanAxis2 * 0.5);
      res2 = { center, marginA: item.axis2OffsetMm, marginB: span2 - holeSpanAxis2 - item.axis2OffsetMm };
    } else {
      const center = midU - s2 * (span2 * 0.5 - item.axis2OffsetMm - holeSpanAxis2 * 0.5);
      res2 = { center, marginA: span2 - holeSpanAxis2 - item.axis2OffsetMm, marginB: item.axis2OffsetMm };
    }
  }

  let centerX = frame.axis1.localAxis === 'x' ? res1.center : res2.center;
  let centerZ = frame.axis1.localAxis === 'z' ? res1.center : res2.center;
  const holeSpanX = frame.axis1.localAxis === 'x' ? holeSpanAxis1 : holeSpanAxis2;
  const holeSpanZ = frame.axis1.localAxis === 'z' ? holeSpanAxis1 : holeSpanAxis2;

  // Sync hole center with bent-end tie rod 3D solution on non-rectangular hosts (both primary & opposite faces!)
  if (featureCategory === 'tie_rod' && host?.solveTieRod) {
    const tieSol = host.solveTieRod(item);
    const ownEnd =
      tieSol && tieSol.primaryEnd.wall === item.face
        ? tieSol.primaryEnd
        : tieSol && tieSol.oppositeEnd.wall === item.face
          ? tieSol.oppositeEnd
          : null;
    if (ownEnd) {
      centerX = round1(ownEnd.holeLocalX);
      centerZ = round1(ownEnd.holeLocalZ);
      activeRegionId = ownEnd.regionId;
      const span1 = frame.axis1.spanMm;
      const m1A = span1 * 0.5 - frame.axis1.refASign * centerZ - holeSpanAxis1 * 0.5;
      const b2Exact = frame.evalAxis2BoundsForAxis1Interval
        ? frame.evalAxis2BoundsForAxis1Interval(m1A, m1A + holeSpanAxis1)
        : bounds2;
      const m2A =
        b2Exact.spanMm * 0.5 - frame.axis2.refASign * (centerX - b2Exact.midU) - holeSpanAxis2 * 0.5;
      res1 = { center: centerZ, marginA: m1A, marginB: span1 - holeSpanAxis1 - m1A };
      res2 = { center: centerX, marginA: m2A, marginB: b2Exact.spanMm - holeSpanAxis2 - m2A };
    }
  }

  // --- Resolve rectangular collar base edges (auto edge-touch detection + user override) ---
  const makeSide = (side: CollarSideId, label: string, marginMm: number): ResolvedCollarSide => {
    const autoMode: RectCollarBaseMode =
      marginMm <= RECT_EDGE_TOUCH_THRESHOLD_MM ? 'straight' : 'out';
    const override = item.rectBaseEdgeOverrides?.[side];
    return {
      side,
      label,
      mode: override ?? autoMode,
      autoMode,
      isOverridden: override !== undefined && override !== autoMode,
      marginMm: round1(marginMm),
    };
  };

  const rectBaseSides: Record<CollarSideId, ResolvedCollarSide> = {
    a1_refA: makeSide('a1_refA', frame.axis1.refALabel, res1.marginA),
    a1_refB: makeSide('a1_refB', frame.axis1.refBLabel, res1.marginB),
    a2_refA: makeSide('a2_refA', frame.axis2.refALabel, res2.marginA),
    a2_refB: makeSide('a2_refB', frame.axis2.refBLabel, res2.marginB),
  };

  // --- Non-blocking boundary, flange/seam clearance, and overlap warnings ---
  let minMargin = Math.min(res1.marginA, res1.marginB, res2.marginA, res2.marginB);
  // For rotated Cửa thăm or Tai treo on tapered trapezoids, check all 4 ACTUAL rotated corners against slanted edges!
  if (
    Math.abs(rotationRad) > 1e-4 &&
    unrotatedSpanX !== undefined &&
    unrotatedSpanZ !== undefined &&
    frame.axis1.localAxis === 'z' &&
    frame.evalAxis2BoundsAtAxis1
  ) {
    const { corners } = computeRotatedRectCornersLocal(unrotatedSpanX, unrotatedSpanZ, rotationRad);
    let minSideCorner = Infinity;
    for (const c of corners) {
      const czCorner = centerZ + c.dz;
      const cxCorner = centerX + c.dx;
      const d1Corner = frame.axis1.spanMm * 0.5 - frame.axis1.refASign * czCorner;
      const cb = frame.evalAxis2BoundsAtAxis1(d1Corner);
      minSideCorner = Math.min(minSideCorner, cxCorner - cb.minU, cb.maxU - cxCorner);
    }
    minMargin = Math.min(res1.marginA, res1.marginB, minSideCorner);
  }
  const subjectWord = featureCategory === 'hanging_lug' ? 'Tai treo' : 'Lỗ khoét';
  if (minMargin < -0.5) {
    warnings.push({
      code: 'out_of_bounds',
      message: `${subjectWord} đang vượt ra ngoài biên mặt ${FACE_SHORT_LABELS[item.face]} (${fmtNum(minMargin)} mm).`,
    });
  } else {
    if (isBodyWall(item.face) && cutsHole) {
      const c1Clr = getEndNotchClearanceMm(config.c1);
      const c2Clr = getEndNotchClearanceMm(config.c2);
      if (res1.marginA < c1Clr) {
        warnings.push({
          code: 'near_flange_or_seam',
          message: `Mép lỗ cách Kết nối 1 chỉ ${fmtNum(res1.marginA)} mm — sát vùng khấu bích (${c1Clr} mm).`,
        });
      } else if (res1.marginB < c2Clr) {
        warnings.push({
          code: 'near_flange_or_seam',
          message: `Mép lỗ cách Kết nối 2 chỉ ${fmtNum(res1.marginB)} mm — sát vùng khấu bích (${c2Clr} mm).`,
        });
      }
    }
    if (
      featureCategory === 'hole_collar' &&
      (item.holeType === 'round' || item.holeType === 'oval') &&
      item.attachmentType === 'straight_collar' &&
      minMargin < ROUND_OVAL_INWARD_FLANGE_MM - 0.5
    ) {
      warnings.push({
        code: 'near_flange_or_seam',
        message: `Mép lỗ sát biên mặt (${fmtNum(minMargin)} mm < 10 mm chân bẻ trong của cổ tròn/elip).`,
      });
    }
  }

  // Overlap check against other enabled features on the same face
  for (const other of siblingsOnSameFace) {
    if (!other.enabled || other.id === item.id || other.face !== item.face) continue;
    const otherCat = getFeatureCategory(other);
    if (
      featureCategory === 'inner_v_stiffener' ||
      featureCategory === 'outer_v_frame' ||
      otherCat === 'inner_v_stiffener' ||
      otherCat === 'outer_v_frame'
    ) {
      if (otherCat !== featureCategory) continue;
    }
    const otherRes = resolveFaceFeature(other, config, [], host);
    const dx = Math.abs(centerX - otherRes.centerX);
    const dz = Math.abs(centerZ - otherRes.centerZ);
    const minDx = (holeSpanX + otherRes.holeSpanX) * 0.5;
    const minDz = (holeSpanZ + otherRes.holeSpanZ) * 0.5;
    if (dx < minDx - 0.5 && dz < minDz - 0.5) {
      warnings.push({
        code: 'overlap',
        message: `Đang chồng lấn với "${otherRes.shortLabel}" trên cùng ${FACE_LABELS[item.face]}.`,
      });
      break;
    }
  }

  let shortLabel: string;
  let detailLabel: string;
  if (featureCategory === 'inspection_hatch') {
    shortLabel = `Nắp thăm ${fmtNum(item.rectWidthMm)}×${fmtNum(item.rectLengthMm)}`;
    detailLabel = 'Khung nhô 30 • Nắp bẻ 10 • 4 tai chuồn';
  } else if (featureCategory === 'access_door') {
    const isEI = item.accessDoorVariant === 'ei_fire';
    const rotDeg = item.accessDoorRotationDeg ?? 0;
    const rotSuffix = Math.abs(rotDeg) > 0.1 ? ` (${fmtNum(rotDeg)}°)` : '';
    shortLabel = `Cửa thăm ${isEI ? 'EI' : 'Tôn'} ${fmtNum(item.rectWidthMm)}×${fmtNum(item.rectLengthMm)}${rotSuffix}`;
    detailLabel = isEI ? 'Lắp chìm • Tấm chống cháy EI' : 'Lắp chìm • Cánh tôn gờ 10+15 mm';
  } else if (featureCategory === 'threaded_nipple') {
    const nL = Math.max(15, item.nippleLengthMm ?? DEFAULT_THREADED_NIPPLE_LENGTH_MM);
    shortLabel = `Ống ren D${fmtNum(holeDiameterMm)}×${fmtNum(nL)}`;
    detailLabel = `Lỗ Ø${fmtNum(holeDiameterMm)} • Hàn tôn + ren ngoài`;
  } else if (featureCategory === 'hanging_lug') {
    const isU = item.lugStyle === 'u_bracket';
    const lw = Math.max(20, item.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM);
    const lp = Math.max(20, item.lugProjectLegMm ?? DEFAULT_LUG_PROJECT_LEG_MM);
    const hd = item.lugHoleDiameterMm ?? 12;
    const hs = item.lugHoleShape === 'round' ? 'Tròn' : 'Oval';
    shortLabel = `Tai treo ${isU ? 'U' : 'V'} ${fmtNum(lw)}×${fmtNum(lp)}`;
    detailLabel = `Lỗ ${hs} D${hd} • Không khoét lỗ`;
  } else if (featureCategory === 'tie_rod') {
    const sz = item.tieRodSize ?? 'M10';
    const axis = item.tieRodAxis ?? getTieRodAxisFromFace(item.face, config.W, config.H);
    const axisLbl = axis === 'horizontal' ? 'Trái ↔ Phải' : 'Trên ↔ Dưới';
    shortLabel = `Tyren ${sz} (Ø${fmtNum(holeDiameterMm)})`;
    detailLabel = `Xuyên ${axisLbl} • 2 lỗ Ø${fmtNum(holeDiameterMm)}`;
  } else if (featureCategory === 'inner_v_stiffener') {
    const spec = (item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC).replace('x', '×');
    const tv = item.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
    shortLabel = `Thanh V trong ${spec}`;
    detailLabel = `Dày ${tv} mm • Hàn lòng trong`;
  } else if (featureCategory === 'outer_v_frame') {
    const spec = (item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC).replace('x', '×');
    const tv = item.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
    const rodCount = Math.max(1, Math.min(4, Math.round(item.outerVFrameTieRodCount ?? 2)));
    const rodSz = item.tieRodSize ?? 'M10';
    const rodHole = getTieRodHoleDiameterMm(rodSz);
    shortLabel = `Khung V ngoài ${spec}`;
    detailLabel = item.outerVFrameTieRodEnabled
      ? `Dày ${tv} mm • ${rodCount}× Tyren ${rodSz} (Ø${rodHole})`
      : `Dày ${tv} mm • Bọc 4 mặt ngoài`;
  } else if (item.holeType === 'rect') {
    shortLabel = `Vuông ${fmtNum(item.rectWidthMm)}×${fmtNum(item.rectLengthMm)}`;
    detailLabel =
      item.attachmentType === 'straight_collar'
        ? `Cổ vuông L${fmtNum(item.collarLengthMm)}`
        : 'Chỉ trổ lỗ rỗng';
  } else if (item.holeType === 'round') {
    shortLabel = `Tròn Ø${fmtNum(holeDiameterMm)}`;
    detailLabel =
      item.attachmentType === 'straight_collar'
        ? `Cổ Ø${fmtNum(collarDiameterMm)} • L${fmtNum(item.collarLengthMm)}`
        : 'Chỉ trổ lỗ rỗng';
  } else {
    shortLabel = `Elip D${fmtNum(nomD)} (${fmtNum(ovalHoleBMm)}×${fmtNum(ovalHoleAMm)})`;
    detailLabel =
      item.attachmentType === 'straight_collar'
        ? `Cổ ${fmtNum(ovalCollarBMm)}×${fmtNum(ovalCollarAMm)} • L${fmtNum(item.collarLengthMm)}`
        : `Lỗ ${fmtNum(ovalHoleBMm)}×${fmtNum(ovalHoleAMm)} • S=${fmtNum(ovalStraightSMm)}`;
  }

  const resolvedLength =
    featureCategory === 'threaded_nipple'
      ? Math.max(15, item.nippleLengthMm ?? DEFAULT_THREADED_NIPPLE_LENGTH_MM)
      : featureCategory === 'inspection_hatch'
        ? HATCH_COLLAR_HEIGHT_MM
        : featureCategory === 'hanging_lug'
          ? Math.max(20, item.lugProjectLegMm ?? DEFAULT_LUG_PROJECT_LEG_MM)
          : featureCategory === 'inner_v_stiffener' || featureCategory === 'outer_v_frame'
            ? getStiffenerVLegMm(item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC)
            : Math.max(15, item.collarLengthMm);

  return {
    item,
    isDragAxis1Only:
      featureCategory === 'inner_v_stiffener' || featureCategory === 'outer_v_frame',
    ...(activeRegionId ? { regionId: activeRegionId } : {}),
    localAxis2SpanMm: round1(localAxis2SpanMm),
    featureCategory,
    cutsHole,
    frame,
    holeSpanX,
    holeSpanZ,
    holeSpanAxis1,
    holeSpanAxis2,
    ...(Math.abs(rotationRad) > 1e-6 ? { rotationRad } : {}),
    ...(unrotatedSpanX !== undefined ? { unrotatedSpanX } : {}),
    ...(unrotatedSpanZ !== undefined ? { unrotatedSpanZ } : {}),
    ...(Math.abs(autoSeamPerpRad) > 1e-6 ? { autoSeamPerpRad } : {}),
    ...(nearestSeamEdgeLabel ? { nearestSeamEdgeLabel } : {}),
    centerX,
    centerZ,
    marginAxis1A: round1(res1.marginA),
    marginAxis1B: round1(res1.marginB),
    marginAxis2A: round1(res2.marginA),
    marginAxis2B: round1(res2.marginB),
    holeDiameterMm: round1(holeDiameterMm),
    collarDiameterMm: round1(collarDiameterMm),
    ovalHoleBMm: round1(ovalHoleBMm),
    ovalHoleAMm: round1(ovalHoleAMm),
    ovalCollarBMm: round1(ovalCollarBMm),
    ovalCollarAMm: round1(ovalCollarAMm),
    ovalStraightSMm: round1(ovalStraightSMm),
    ovalMajorLocalAxis,
    ovalSqueezeUserAxis,
    collarLengthMm: resolvedLength,
    inwardFlangeMm: ROUND_OVAL_INWARD_FLANGE_MM,
    rectBaseSides,
    cutoutAreaMm2,
    cutoutAreaM2: cutoutAreaMm2 / 1_000_000,
    warnings,
    shortLabel,
    detailLabel,
  };
}

/** Resolves all enabled features belonging to a given duct config */
export function resolveAllFaceFeatures(
  config: DuctConfig,
  host?: FaceHostAdapter
): ResolvedFaceFeature[] {
  const list = config.faceFeatures ?? [];
  return list
    .filter((f) => {
      if (!f.enabled) return false;
      if (f.face === 'cap_c1' && config.c1.type !== 'end_cap') return false;
      if (f.face === 'cap_c2' && config.c2.type !== 'end_cap') return false;
      return true;
    })
    .map((item) => resolveFaceFeature(item, config, list, host));
}

/**
 * Resolves all enabled features & projected opposite-face cutouts on ONE target face:
 * - Standard single-face items on `face`
 * - Opposite-face aligned Ø12/Ø14 hole projections for through-duct `tie_rod` items
 *   (delegates to `host.solveTieRod` on tapered/eccentric reducers so the opposite wall hole sits
 *   at the exact 90° pierced point of the bent-end tie rod!)
 * - Through-frame Ø12/Ø14 hole projections on both pierced walls when `outer_v_frame.outerVFrameTieRodEnabled === true`
 */
export function resolveFeaturesForFace(
  config: DuctConfig,
  face: FaceId,
  host?: FaceHostAdapter
): ResolvedFaceFeature[] {
  const list = config.faceFeatures ?? [];
  if (face === 'cap_c1' && config.c1.type !== 'end_cap') return [];
  if (face === 'cap_c2' && config.c2.type !== 'end_cap') return [];
  const sameFace = list.filter((f) => f.enabled && f.face === face);
  const out: ResolvedFaceFeature[] = sameFace.map((item) =>
    resolveFaceFeature(item, config, sameFace, host)
  );

  // Project opposite-face holes for standalone `tie_rod` items
  if (isBodyWall(face)) {
    const oppFrame = getFaceMetrics(face, config, host);
    for (const item of list) {
      if (!item.enabled) continue;
      const cat = getFeatureCategory(item);
      if (cat === 'tie_rod') {
        const axis = item.tieRodAxis ?? getTieRodAxisFromFace(item.face, config.W, config.H);
        const primaryFace = getTieRodPrimaryFace(axis);
        const oppFace = getTieRodOppositeFace(axis);
        // Own face item already added above; synthesize exact opposite-wall cutout in EITHER direction
        const isForward = item.face === primaryFace && face === oppFace;
        const isReverse = item.face === oppFace && face === primaryFace;
        if (isForward || isReverse) {
          const ownRes = resolveFaceFeature(item, config, [], host);
          const tieSol = host?.solveTieRod?.(item);
          const targetEnd =
            tieSol && tieSol.oppositeEnd.wall === face
              ? tieSol.oppositeEnd
              : tieSol && tieSol.primaryEnd.wall === face
                ? tieSol.primaryEnd
                : null;
          if (targetEnd) {
            const oppX = round1(targetEnd.holeLocalX);
            const oppZ = round1(targetEnd.holeLocalZ);
            const holeD = ownRes.holeSpanAxis1;
            const span1 = oppFrame.axis1.spanMm;
            const m1A = round1(span1 * 0.5 - oppFrame.axis1.refASign * oppZ - holeD * 0.5);
            const m1B = round1(span1 - holeD - m1A);
            const b2 = oppFrame.evalAxis2BoundsForAxis1Interval
              ? oppFrame.evalAxis2BoundsForAxis1Interval(m1A, m1A + holeD)
              : {
                  minU: -oppFrame.axis2.spanMm * 0.5,
                  maxU: oppFrame.axis2.spanMm * 0.5,
                  spanMm: oppFrame.axis2.spanMm,
                  midU: 0,
                };
            const m2A = round1(
              b2.spanMm * 0.5 - oppFrame.axis2.refASign * (oppX - b2.midU) - holeD * 0.5
            );
            const m2B = round1(b2.spanMm - holeD - m2A);
            out.push({
              ...ownRes,
              virtualId: `${item.id}-opp`,
              isOppositeProjection: true,
              regionId: targetEnd.regionId,
              localAxis2SpanMm: round1(b2.spanMm),
              frame: oppFrame,
              centerX: oppX,
              centerZ: oppZ,
              marginAxis1A: m1A,
              marginAxis1B: m1B,
              marginAxis2A: m2A,
              marginAxis2B: m2B,
            });
          } else {
            out.push({
              ...ownRes,
              virtualId: `${item.id}-opp`,
              isOppositeProjection: true,
              frame: oppFrame,
              centerX: round1(-ownRes.centerX),
              centerZ: ownRes.centerZ,
            });
          }
        }
      } else if (cat === 'outer_v_frame' && item.outerVFrameTieRodEnabled) {
        const axis = item.tieRodAxis ?? getDefaultTieRodAxis(config.W, config.H);
        const piercedA = getTieRodPrimaryFace(axis);
        const piercedB = getTieRodOppositeFace(axis);
        if (face === piercedA || face === piercedB) {
          const frameRes = resolveFaceFeature(item, config, [], host);
          const tv = item.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
          const rodSz = item.tieRodSize ?? 'M10';
          const holeD = getTieRodHoleDiameterMm(rodSz);
          const rodD = getTieRodDiameterMm(rodSz);
          const rodZ = round1(frameRes.centerZ + getOuterVFrameAxialRodOffsetMm(tv));
          const sPositions = resolveOuterVFrameTieRodPositionsMm(item, config);
          const holeArea = Math.PI * (holeD * 0.5) * (holeD * 0.5);

          sPositions.forEach((sPos, ri) => {
            const c2 = oppFrame.axis2.refASign * (oppFrame.axis2.spanMm * 0.5 - sPos);
            const m1A = round1(oppFrame.axis1.spanMm * 0.5 - rodZ - holeD * 0.5);
            const m1B = round1(oppFrame.axis1.spanMm - holeD - m1A);
            const m2A = round1(sPos - holeD * 0.5);
            const m2B = round1(oppFrame.axis2.spanMm - holeD - m2A);
            out.push({
              ...frameRes,
              virtualId: `${item.id}-vr-${face}-${ri}`,
              isDragAxis1Only: true,
              featureCategory: 'tie_rod',
              cutsHole: true,
              frame: oppFrame,
              holeSpanX: holeD,
              holeSpanZ: holeD,
              holeSpanAxis1: holeD,
              holeSpanAxis2: holeD,
              centerX: round1(c2),
              centerZ: rodZ,
              marginAxis1A: m1A,
              marginAxis1B: m1B,
              marginAxis2A: m2A,
              marginAxis2B: m2B,
              holeDiameterMm: holeD,
              collarDiameterMm: rodD,
              cutoutAreaMm2: holeArea,
              cutoutAreaM2: holeArea / 1_000_000,
              warnings: [],
              shortLabel: `Lỗ tyren ${rodSz} Ø${holeD}`,
              detailLabel: `Xuyên khung V ngoài`,
            });
          });
        }
      }
    }
  }

  return out;
}

/**
 * Computes total cutout area (m²) & real cutout hole count across a given set of faces.
 * Sums per-face resolved cutouts so through-duct `tie_rod` and `outer_v_frame` (with tie-rods enabled)
 * deduct accurately on BOTH pierced faces, while excluding `Tai treo`, `Thanh V trong` & plain `Khung V ngoài`!
 */
export function computeCutoutAreaForFacesM2(
  config: DuctConfig,
  faces: readonly FaceId[],
  host?: FaceHostAdapter
): { areaM2: number; count: number } {
  const uniqueFaces = Array.from(new Set<FaceId>(faces));
  let areaM2 = 0;
  let count = 0;
  for (const face of uniqueFaces) {
    const faceRes = resolveFeaturesForFace(config, face, host);
    for (const rf of faceRes) {
      if (rf.cutsHole) {
        areaM2 += rf.cutoutAreaM2;
        count++;
      }
    }
  }
  return { areaM2, count };
}

/** Smoothly switches an Oval feature between Cách 1 (2 mép) & Cách 2 (Trực tiếp B) with ZERO position jump */
export function buildOvalModeSwitchPatch(
  item: FaceFeatureItem,
  nextMode: OvalSizingMode,
  config: DuctConfig,
  host?: FaceHostAdapter
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config, [], host);
  if (nextMode === 'two_margins') {
    const m1 = res.ovalSqueezeUserAxis === 'axis2' ? res.marginAxis2A : res.marginAxis1A;
    const m2 = res.ovalSqueezeUserAxis === 'axis2' ? res.marginAxis2B : res.marginAxis1B;
    return {
      ovalSizingMode: 'two_margins',
      ovalMargin1Mm: round1(m1),
      ovalMargin2Mm: round1(m2),
    };
  }
  const directB =
    item.diameterToleranceMode === 'hole_exact' ? res.ovalHoleBMm : res.ovalCollarBMm;
  if (res.ovalSqueezeUserAxis === 'axis2') {
    return {
      ovalSizingMode: 'direct_b',
      ovalDirectBMm: round1(directB),
      axis2Ref: 'refA',
      axis2OffsetMm: round1(res.marginAxis2A),
      axis2Centered: Math.abs(res.marginAxis2A - res.marginAxis2B) < 0.25,
    };
  }
  return {
    ovalSizingMode: 'direct_b',
    ovalDirectBMm: round1(directB),
    axis1Ref: 'refA',
    axis1OffsetMm: round1(res.marginAxis1A),
    axis1Centered: Math.abs(res.marginAxis1A - res.marginAxis1B) < 0.25,
  };
}

/** Flips Axis 1 or Axis 2 reference edge (refA <-> refB) while preserving exact physical hole position */
export function buildFlipRefPatch(
  item: FaceFeatureItem,
  axis: 'axis1' | 'axis2',
  config: DuctConfig,
  host?: FaceHostAdapter
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config, [], host);
  if (axis === 'axis1') {
    const nextRef: PositionRefEdge = item.axis1Ref === 'refA' ? 'refB' : 'refA';
    return {
      axis1Ref: nextRef,
      axis1OffsetMm: nextRef === 'refA' ? res.marginAxis1A : res.marginAxis1B,
    };
  }
  const nextRef: PositionRefEdge = item.axis2Ref === 'refA' ? 'refB' : 'refA';
  return {
    axis2Ref: nextRef,
    axis2OffsetMm: nextRef === 'refA' ? res.marginAxis2A : res.marginAxis2B,
  };
}

/**
 * Checks whether a Round hole is too large for its host face (D_hole > span or < 10 mm per side)
 * and suggests a 1-click `Bóp Elip` margin so the engineer can flatten it immediately.
 */
export function getOvalSqueezeSuggestion(
  item: FaceFeatureItem,
  config: DuctConfig,
  host?: FaceHostAdapter
): OvalSqueezeSuggestion {
  const res = resolveFaceFeature(item, config, [], host);
  const { frame } = res;
  const effSpan2 = res.localAxis2SpanMm ?? frame.axis2.spanMm;
  const targetOrientation: OvalOrientation =
    frame.isEndCap && frame.axis1.spanMm < effSpan2 ? 'along_axis2' : 'along_axis1';
  const squeezeSpanMm =
    targetOrientation === 'along_axis1' ? effSpan2 : frame.axis1.spanMm;

  const needed =
    getFeatureCategory(item) === 'hole_collar' &&
    item.holeType === 'round' &&
    res.holeDiameterMm > squeezeSpanMm - 20 + 0.05;
  let suggestedMarginMm = 10;
  if (squeezeSpanMm - 20 < 40) {
    suggestedMarginMm = Math.max(0, Math.floor((squeezeSpanMm - 30) * 0.5));
  }

  return {
    needed,
    suggestedMarginMm,
    targetOrientation,
    squeezeSpanMm,
  };
}

/** Builds clean patch when toggling `Bóp Elip` ON inside Round hole */
export function buildEnableOvalPatch(
  item: FaceFeatureItem,
  config: DuctConfig,
  forceMarginMm?: number,
  host?: FaceHostAdapter
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config, [], host);
  const { frame } = res;
  const suggestion = getOvalSqueezeSuggestion(item, config, host);
  const orientation: OvalOrientation = frame.isEndCap
    ? suggestion.targetOrientation
    : 'along_axis1';
  const effSpan2 = res.localAxis2SpanMm ?? frame.axis2.spanMm;
  const squeezeSpan = orientation === 'along_axis1' ? effSpan2 : frame.axis1.spanMm;

  let m: number;
  if (forceMarginMm !== undefined) {
    m = forceMarginMm;
  } else if (suggestion.needed) {
    m = suggestion.suggestedMarginMm;
  } else {
    // Face is wide enough for round, yet user manually enabled Bóp Elip -> pick sensible squeeze (B < D) so Oval is immediately visible
    const targetB = Math.max(30, Math.min(res.holeDiameterMm - 40, squeezeSpan - 20));
    m = Math.max(10, Math.round(((squeezeSpan - targetB) * 0.5) / 5) * 5);
  }

  return {
    holeType: 'oval',
    ovalSizingMode: 'two_margins',
    ovalOrientation: orientation,
    ovalSymmetric: true,
    ovalMargin1Mm: round1(m),
    ovalMargin2Mm: round1(m),
  };
}

/** Builds clean patch when toggling `Bóp Elip` OFF back to Round hole */
export function buildDisableOvalPatch(
  item: FaceFeatureItem,
  config: DuctConfig,
  host?: FaceHostAdapter
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config, [], host);
  const { frame } = res;
  const isAxis1Squeezed = res.ovalSqueezeUserAxis === 'axis1';
  const squeezeAxis = isAxis1Squeezed ? frame.axis1 : frame.axis2;
  const effSpan = isAxis1Squeezed
    ? frame.axis1.spanMm
    : (res.localAxis2SpanMm ?? frame.axis2.spanMm);
  const mA = isAxis1Squeezed ? res.marginAxis1A : res.marginAxis2A;
  const mB = isAxis1Squeezed ? res.marginAxis1B : res.marginAxis2B;
  const isSym = item.ovalSymmetric ?? Math.abs(mA - mB) < 0.5;
  const dHole =
    item.diameterToleranceMode === 'hole_exact'
      ? Math.max(20, item.diameterMm)
      : Math.max(20, item.diameterMm) + COLLAR_DIAMETER_GAP_MM;
  // Preserve current center offset relative to actual local trapezoid span when exiting Oval
  const curCenterFromA = mA + (isAxis1Squeezed ? res.holeSpanAxis1 : res.holeSpanAxis2) * 0.5;
  const nextOff = isSym
    ? Math.max(0, round1((effSpan - dHole) * 0.5))
    : round1(Math.max(0, curCenterFromA - dHole * 0.5));
  void squeezeAxis;

  if (isAxis1Squeezed) {
    return {
      holeType: 'round',
      axis1Centered: isSym,
      axis1Ref: 'refA',
      axis1OffsetMm: nextOff,
    };
  }
  return {
    holeType: 'round',
    axis2Centered: isSym,
    axis2Ref: 'refA',
    axis2OffsetMm: nextOff,
  };
}

/**
 * Computes snapped, face-clamped patch & floating tooltip text when dragging a selected
 * hole/collar/accessory directly on a 3D or 2D duct face.
 *
 * Special Oval rule: dragging transversely auto-unlocks `ovalSymmetric: false` and shifts
 * `(ovalMargin1Mm, ovalMargin2Mm)` symmetrically while keeping `B_hole` strictly invariant!
 */
/** Safe end clearance (mm) keeping Thanh V trong & Khung V ngoài clear of end flanges when sliding along L */
export function getStiffenerEndClearanceMm(conn: EndConnectionConfig): number {
  switch (conn.type) {
    case 'bich_v_out':
      return getBichVDimensions(conn.bichVSpec).legAxial + 6;
    case 'bich_v_in': {
      const spec = conn.bichVSpec === 'V80x30' ? 'V40x40' : conn.bichVSpec;
      return getBichVDimensions(spec).legAxial + 6;
    }
    case 'bich_u':
      return Math.max(15, conn.bichUWrapLeg) + 6;
    case 'tdc_tdf':
    case 'nep_c':
      return 18;
    default:
      return 10;
  }
}

export function computeDraggedFeaturePatch(
  item: FaceFeatureItem,
  config: DuctConfig,
  targetCenterX: number,
  targetCenterZ: number,
  snapStep: FeatureDragSnapStep,
  host?: FaceHostAdapter
): DragFeatureResult {
  const res = resolveFaceFeature(item, config, [], host);
  const { frame } = res;
  const cat = getFeatureCategory(item);
  const axis1Only = cat === 'inner_v_stiffener' || cat === 'outer_v_frame';

  const targetC1 = frame.axis1.localAxis === 'x' ? targetCenterX : targetCenterZ;
  const targetC2 = frame.axis2.localAxis === 'x' ? targetCenterX : targetCenterZ;

  const rawM1A =
    frame.axis1.spanMm * 0.5 - frame.axis1.refASign * targetC1 - res.holeSpanAxis1 * 0.5;

  // Evaluate local transverse bounds at the preliminary clamped Axis-1 position
  // so dragging across eccentric/tapered trapezoids tracks cursor 1:1 with zero drift.
  const prelimReg = selectPlanarRegionForAxis1(
    frame,
    rawM1A,
    res.holeSpanAxis1,
    res.holeSpanAxis2
  );
  const prelimM1A = prelimReg
    ? prelimReg.clampedM1A
    : Math.max(0, Math.min(Math.max(0, frame.axis1.spanMm - res.holeSpanAxis1), rawM1A));
  const prelimB2 = frame.evalAxis2BoundsForAxis1Interval
    ? frame.evalAxis2BoundsForAxis1Interval(prelimM1A, prelimM1A + res.holeSpanAxis1)
    : {
        minU: -frame.axis2.spanMm * 0.5,
        maxU: frame.axis2.spanMm * 0.5,
        spanMm: frame.axis2.spanMm,
        midU: 0,
      };

  const rawM2A = axis1Only
    ? res.marginAxis2A
    : prelimB2.spanMm * 0.5 -
      frame.axis2.refASign * (targetC2 - prelimB2.midU) -
      res.holeSpanAxis2 * 0.5;

  const rotatedCornersLocal =
    res.rotationRad !== undefined &&
    Math.abs(res.rotationRad) > 1e-4 &&
    res.unrotatedSpanX !== undefined &&
    res.unrotatedSpanZ !== undefined
      ? computeRotatedRectCornersLocal(res.unrotatedSpanX, res.unrotatedSpanZ, res.rotationRad).corners
      : undefined;

  const rawClamped = clampToFaceBounds(
    frame,
    rawM1A,
    rawM2A,
    res.holeSpanAxis1,
    res.holeSpanAxis2,
    rotatedCornersLocal
  );

  // Additional safe end-flange clearance for Khung V ngoài / Thanh V trong so they never collide with end flanges
  let minM1 = 0;
  let maxM1 = Math.max(0, frame.axis1.spanMm - res.holeSpanAxis1);
  if (axis1Only && !frame.isEndCap) {
    const clr1 = getStiffenerEndClearanceMm(config.c1);
    const clr2 = getStiffenerEndClearanceMm(config.c2);
    if (clr1 + clr2 + res.holeSpanAxis1 <= frame.axis1.spanMm) {
      minM1 = clr1;
      maxM1 = round1(frame.axis1.spanMm - res.holeSpanAxis1 - clr2);
    }
  }
  const safeRawM1 = Math.max(minM1, Math.min(maxM1, rawClamped.marginAxis1A));

  const snapScalar = (clampedRaw: number, currentM: number): number => {
    const deadzone = snapStep > 0 ? snapStep * 0.45 : 0.5;
    if (Math.abs(clampedRaw - currentM) < deadzone) {
      return currentM;
    }
    if (snapStep <= 0) return Math.round(clampedRaw);
    return Math.round(clampedRaw / snapStep) * snapStep;
  };

  const snappedM1 = Math.max(minM1, Math.min(maxM1, snapScalar(safeRawM1, res.marginAxis1A)));
  const snapped = clampToFaceBounds(
    frame,
    snappedM1,
    axis1Only ? res.marginAxis2A : snapScalar(rawClamped.marginAxis2A, res.marginAxis2A),
    res.holeSpanAxis1,
    res.holeSpanAxis2,
    rotatedCornersLocal
  );

  const nextM1A = snapped.marginAxis1A;
  const nextM2A = snapped.marginAxis2A;

  const moved1 = Math.abs(nextM1A - res.marginAxis1A) > 0.05;
  const moved2 = !axis1Only && Math.abs(nextM2A - res.marginAxis2A) > 0.05;
  const changed = moved1 || moved2;

  const patch: Partial<FaceFeatureItem> = {};
  const isOvalTwoMargins =
    cat === 'hole_collar' && item.holeType === 'oval' && item.ovalSizingMode === 'two_margins';

  // Axis 1 update
  if (isOvalTwoMargins && res.ovalSqueezeUserAxis === 'axis1') {
    if (moved1) {
      const totalM = Math.max(0, frame.axis1.spanMm - res.ovalHoleBMm);
      const m1 = Math.max(0, Math.min(totalM, nextM1A));
      patch.ovalSymmetric = false;
      patch.ovalMargin1Mm = round1(m1);
      patch.ovalMargin2Mm = round1(Math.max(0, totalM - m1));
    }
  } else if (moved1) {
    patch.axis1Centered = false;
    patch.axis1OffsetMm = item.axis1Ref === 'refA' ? nextM1A : snapped.marginAxis1B;
  }

  // Axis 2 update
  if (isOvalTwoMargins && res.ovalSqueezeUserAxis === 'axis2') {
    if (moved2) {
      const effSpan2 = snapped.localAxis2SpanMm ?? frame.axis2.spanMm;
      const totalM = Math.max(0, effSpan2 - res.ovalHoleBMm);
      const m1 = Math.max(0, Math.min(totalM, nextM2A));
      patch.ovalSymmetric = false;
      patch.ovalMargin1Mm = round1(m1);
      patch.ovalMargin2Mm = round1(Math.max(0, totalM - m1));
    }
  } else if (moved2) {
    patch.axis2Centered = false;
    patch.axis2OffsetMm = item.axis2Ref === 'refA' ? nextM2A : snapped.marginAxis2B;
  }

  const axis1Prefix = frame.isEndCap ? frame.axis1.refALabel : 'KN1';
  const axis2Prefix = frame.axis2.refALabel;
  const tooltipText = axis1Only
    ? `KN1: ${fmtNum(nextM1A)} | KN2: ${fmtNum(snapped.marginAxis1B)}`
    : `${axis1Prefix}: ${fmtNum(nextM1A)} | ${axis2Prefix}: ${fmtNum(nextM2A)}`;

  return {
    patch,
    changed,
    tooltipText,
    margin1A: nextM1A,
    margin2A: nextM2A,
  };
}
