import { FACE_LABELS, FACE_SHORT_LABELS, isBodyWall } from '../../core/foldGraph/foldGraph';
import { createDefaultEndConnection, getBichVDimensions } from '../../core/rules/endConnectionRules';
import type { DuctConfig, EndConnectionConfig, FaceId } from '../../core/types/duct';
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
  FaceMetrics,
  FeatureDragSnapStep,
  HangingLugRotationDeg,
  OvalOrientation,
  OvalSizingMode,
  OvalSqueezeSuggestion,
  PositionRefEdge,
  RectCollarBaseMode,
  ResolvedCollarSide,
  ResolvedFaceFeature,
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

export function getFeatureCategory(item: FaceFeatureItem): FaceFeatureCategory {
  return item.featureCategory ?? 'hole_collar';
}

export function doesFeatureCutHole(item: FaceFeatureItem): boolean {
  return getFeatureCategory(item) !== 'hanging_lug';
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

/** Convenience accessor returning live `FaceMetrics` (including active end-cap `oppositeFaceId`) */
export function getFaceMetrics(face: FaceId, config: DuctConfig): FaceMetrics {
  return getFaceAxisFrame(face, config.W, config.H, config.L, {
    c1EndCap: config.c1.type === 'end_cap',
    c2EndCap: config.c2.type === 'end_cap',
  });
}

/**
 * Centralized pure face-bounds clamp helper used by ALL mirroring, duplication, and 3D/2D drag operations.
 * Takes active `FaceMetrics` + feature bounding footprint and returns valid in-bounds margins,
 * face-local `(centerX, centerZ)`, and `wasClamped` flag.
 * Future non-rectangular faces (Côn thu trapezoid, Cút, Z, Tê) only need to extend boundary evaluation here.
 */
export function clampToFaceBounds(
  frame: FaceMetrics,
  targetMarginAxis1A: number,
  targetMarginAxis2A: number,
  footprintSpanAxis1Mm: number,
  footprintSpanAxis2Mm: number
): FaceBoundsClampResult {
  const span1 = Math.max(0, footprintSpanAxis1Mm);
  const span2 = Math.max(0, footprintSpanAxis2Mm);
  const maxM1 = Math.max(0, frame.axis1.spanMm - span1);
  const maxM2 = Math.max(0, frame.axis2.spanMm - span2);

  const clampedM1A = round1(Math.max(0, Math.min(maxM1, targetMarginAxis1A)));
  const clampedM2A = round1(Math.max(0, Math.min(maxM2, targetMarginAxis2A)));
  const clampedM1B = round1(Math.max(0, maxM1 - clampedM1A));
  const clampedM2B = round1(Math.max(0, maxM2 - clampedM2A));

  const wasClamped =
    Math.abs(clampedM1A - targetMarginAxis1A) > 0.05 ||
    Math.abs(clampedM2A - targetMarginAxis2A) > 0.05;

  const c1 = frame.axis1.refASign * (frame.axis1.spanMm * 0.5 - clampedM1A - span1 * 0.5);
  const c2 = frame.axis2.refASign * (frame.axis2.spanMm * 0.5 - clampedM2A - span2 * 0.5);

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
  configForSpacing?: DuctConfig
): FaceFeatureItem {
  const frame = getFaceAxisFrame(face, W, H, L);
  const category: FaceFeatureCategory =
    kind === 'rect' || kind === 'round' ? 'hole_collar' : kind;

  let holeType: FaceFeatureItem['holeType'] = kind === 'rect' ? 'rect' : 'round';
  let defaultDiam = 200;
  let defaultRectW = Math.min(200, Math.max(80, Math.round((frame.axis2.spanMm * 0.5) / 10) * 10));
  let defaultRectL = Math.min(200, Math.max(80, Math.round((frame.axis1.spanMm * 0.25) / 10) * 10));
  const defaultOvalMargin = Math.max(10, Math.round((frame.axis2.spanMm * 0.15) / 5) * 5);
  const defaultOvalB = Math.max(60, Math.round(frame.axis2.spanMm - defaultOvalMargin * 2));

  if (category === 'inspection_hatch' || category === 'access_door') {
    holeType = 'rect';
    // Workshop default 200×200 (trimmed only if host face is smaller than 220 mm so it fits cleanly)
    const maxSafeW = Math.max(80, Math.floor((frame.axis2.spanMm - 20) / 20) * 20);
    const maxSafeL = Math.max(80, Math.floor((frame.axis1.spanMm - 20) / 20) * 20);
    defaultRectW = frame.axis2.spanMm >= 220 ? 200 : Math.min(200, maxSafeW);
    defaultRectL = frame.axis1.spanMm >= 220 ? 200 : Math.min(200, maxSafeL);
  } else if (category === 'threaded_nipple') {
    holeType = 'round';
    defaultDiam = DEFAULT_THREADED_NIPPLE_DIAMETER_MM;
  } else if (category === 'hanging_lug') {
    holeType = 'rect';
    defaultRectW = DEFAULT_LUG_WIDTH_MM;
    defaultRectL = DEFAULT_LUG_BASE_LEG_MM;
  }

  let newSpan1: number;
  let newSpan2: number;
  if (category === 'hanging_lug') {
    newSpan1 = DEFAULT_LUG_WIDTH_MM;
    newSpan2 = DEFAULT_LUG_BASE_LEG_MM;
  } else if (holeType === 'rect') {
    newSpan1 = frame.isEndCap ? defaultRectW : defaultRectL;
    newSpan2 = frame.isEndCap ? defaultRectL : defaultRectW;
  } else {
    newSpan1 = defaultDiam;
    newSpan2 = defaultDiam;
  }

  let axis1Centered = true;
  let axis1OffsetMm = Math.max(0, round1((frame.axis1.spanMm - newSpan1) * 0.5));
  let axis2Centered = true;
  let axis2OffsetMm = Math.max(0, round1((frame.axis2.spanMm - newSpan2) * 0.5));

  // Tai treo default placement: flush near top bend line on side walls (2 mm from Trên, 80 mm from Kết nối 1)
  if (category === 'hanging_lug') {
    const safeEdge1 = Math.max(
      10,
      Math.min(80, Math.floor(((frame.axis1.spanMm - newSpan1) * 0.25) / 10) * 10)
    );
    axis1Centered = false;
    axis1OffsetMm = safeEdge1;
    axis2Centered = false;
    axis2OffsetMm = face === 'left' || face === 'right' ? 2 : Math.min(20, Math.max(0, round1((frame.axis2.spanMm - newSpan2) * 0.2)));
  }

  // Smart non-overlapping placement when this face already has existing features
  if (configForSpacing) {
    const siblings = (configForSpacing.faceFeatures ?? []).filter(
      (f) => f.enabled && f.face === face
    );
    if (siblings.length > 0) {
      const resolvedSiblings = siblings.map((s) => resolveFaceFeature(s, configForSpacing, []));
      const laneM2Start = axis2Centered ? (frame.axis2.spanMm - newSpan2) * 0.5 : axis2OffsetMm;
      const laneM2End = laneM2Start + newSpan2;

      // Pass 1: Find free slot along Axis 1 (longitudinal L on body walls, W on end caps)
      const occAxis1: [number, number][] = [];
      for (const rs of resolvedSiblings) {
        const s2Start = rs.marginAxis2A;
        const s2End = rs.marginAxis2A + rs.holeSpanAxis2;
        if (
          s2End + AUTO_PLACE_MIN_GAP_MM > laneM2Start &&
          s2Start - AUTO_PLACE_MIN_GAP_MM < laneM2End
        ) {
          occAxis1.push([rs.marginAxis1A, rs.marginAxis1A + rs.holeSpanAxis1]);
        }
      }

      const slot1 = findFreeSlotAlongAxis(
        frame.axis1.spanMm,
        newSpan1,
        occAxis1,
        AUTO_PLACE_MIN_GAP_MM
      );
      if (slot1 !== null) {
        axis1OffsetMm = slot1;
        axis1Centered =
          category !== 'hanging_lug' && Math.abs(slot1 - (frame.axis1.spanMm - newSpan1) * 0.5) < 0.5;
      } else {
        // Pass 2: Axis 1 is full in chosen lane — scan free slot along Axis 2
        const laneM1Start = axis1Centered ? (frame.axis1.spanMm - newSpan1) * 0.5 : axis1OffsetMm;
        const laneM1End = laneM1Start + newSpan1;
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
          frame.axis2.spanMm,
          newSpan2,
          occAxis2,
          AUTO_PLACE_MIN_GAP_MM
        );
        if (slot2 !== null) {
          axis2OffsetMm = slot2;
          axis2Centered =
            category !== 'hanging_lug' && Math.abs(slot2 - (frame.axis2.spanMm - newSpan2) * 0.5) < 0.5;
        }
      }
    }
  }

  return {
    id: generateFaceFeatureId(),
    enabled: true,
    featureCategory: category,
    face,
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
  };
}

const LUG_DEDUP_THRESHOLD_MM = 18;

/** Returns the opposite duct face from live `FaceMetrics.mirrorCapability` */
export function getOppositeFaceId(face: FaceId, config: DuctConfig): FaceId | null {
  return getFaceMetrics(face, config).mirrorCapability.oppositeFaceId;
}

/** Matches `getLugBaseAngleRad` in `accessories3D.ts` so reflection math stays 100% synced with 3D geometry */
function getLugBaseAngleRadForRules(face: FaceId): number {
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
function mirrorULugRotationAcrossLocalAxis(
  face: FaceId,
  rot: HangingLugRotationDeg,
  mirroredLocalAxis: 'x' | 'z'
): HangingLugRotationDeg {
  const baseRad = getLugBaseAngleRadForRules(face);
  const totalRad = baseRad + (rot * Math.PI) / 180;
  const dx = Math.cos(totalRad);
  const dz = Math.sin(totalRad);
  const rx = mirroredLocalAxis === 'x' ? -dx : dx;
  const rz = mirroredLocalAxis === 'z' ? -dz : dz;
  const relDeg = ((Math.atan2(rz, rx) - baseRad) * 180) / Math.PI;
  const snapped = ((Math.round(relDeg / 90) * 90) % 360 + 360) % 360;
  return snapped as HangingLugRotationDeg;
}

/** Flips hanging lug rotation cleanly when mirroring onto the opposite face */
function mirrorLugRotationToOppositeFace(
  face: FaceId,
  rot: HangingLugRotationDeg
): HangingLugRotationDeg {
  if (face === 'left' || face === 'right') {
    // left <-> right: 0->0 (UP), 180->180 (DOWN), 90<->270 (preserve Kết nối 1 / Kết nối 2!)
    return (((360 - rot) % 360) as HangingLugRotationDeg);
  }
  if (face === 'top' || face === 'bottom') {
    // top <-> bottom: ex flips sign (-X vs +X), ez stays +Z => 0<->180, 90->90, 270->270
    return (((540 - rot) % 360) as HangingLugRotationDeg);
  }
  // cap_c1 <-> cap_c2: base angles already mirror ex/ez => rotation unchanged
  return rot;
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
 * - Always respects `FaceMirrorCapability.canMirrorAlongLength`, clamps via `clampToFaceBounds`,
 *   anchors copies to their nearest edges, and skips near-duplicate positions.
 */
export function buildMirrorLugAlongLength(
  source: FaceFeatureItem,
  config: DuctConfig
): FaceFeatureItem[] {
  if (getFeatureCategory(source) !== 'hanging_lug') return [];
  const frame = getFaceMetrics(source.face, config);
  if (!frame.mirrorCapability.canMirrorAlongLength) return [];

  const isU = source.lugStyle === 'u_bracket';
  const sourceStyle = source.lugStyle ?? 'v_bracket';
  const existingSameFace = (config.faceFeatures ?? []).filter(
    (f) => f.enabled && f.face === source.face && getFeatureCategory(f) === 'hanging_lug'
  );
  const existingCoords = existingSameFace.map((f) => {
    const r = resolveFaceFeature(f, config, []);
    return { cx: r.centerX, cz: r.centerZ };
  });

  const lugsToMirror = isU
    ? existingSameFace.filter((f) => (f.lugStyle ?? 'v_bracket') === sourceStyle)
    : [source];

  const created: FaceFeatureItem[] = [];
  for (const lug of lugsToMirror) {
    const res = resolveFaceFeature(lug, config, []);
    // Mirror across Axis 1 center while preserving Axis 2 position, clamped via centralized clampToFaceBounds
    const clamped = clampToFaceBounds(
      frame,
      res.marginAxis1B,
      res.marginAxis2A,
      res.holeSpanAxis1,
      res.holeSpanAxis2
    );

    const anchor1 = pickNearestEdgeAnchor(
      clamped.marginAxis1A,
      clamped.marginAxis1B,
      lug.axis1Ref === 'refA' ? 'refB' : 'refA'
    );
    const anchor2 = lug.axis2Centered
      ? null
      : pickNearestEdgeAnchor(clamped.marginAxis2A, clamped.marginAxis2B, lug.axis2Ref);

    const rot = lug.lugRotationDeg ?? 0;
    const nextRot = isU
      ? mirrorULugRotationAcrossLocalAxis(lug.face, rot, frame.axis1.localAxis)
      : rot;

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

    const candRes = resolveFaceFeature(candidate, config, []);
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
 * - Anchors copies to their nearest edges via `clampToFaceBounds` and deduplicates within 18 mm.
 */
export function buildMirrorLugAcrossWidth(
  source: FaceFeatureItem,
  config: DuctConfig
): FaceFeatureItem[] {
  if (getFeatureCategory(source) !== 'hanging_lug') return [];
  const frame = getFaceMetrics(source.face, config);
  if (!frame.mirrorCapability.canMirrorAcrossWidth) return [];

  const isU = source.lugStyle === 'u_bracket';
  const sourceStyle = source.lugStyle ?? 'v_bracket';
  const existingSameFace = (config.faceFeatures ?? []).filter(
    (f) => f.enabled && f.face === source.face && getFeatureCategory(f) === 'hanging_lug'
  );
  const existingCoords = existingSameFace.map((f) => {
    const r = resolveFaceFeature(f, config, []);
    return { cx: r.centerX, cz: r.centerZ };
  });

  const lugsToMirror = existingSameFace.filter(
    (f) => (f.lugStyle ?? 'v_bracket') === sourceStyle
  );
  if (lugsToMirror.length === 0) return [];

  const created: FaceFeatureItem[] = [];
  for (const lug of lugsToMirror) {
    const res = resolveFaceFeature(lug, config, []);
    // Mirror across Axis 2 center while preserving Axis 1 position, clamped via centralized clampToFaceBounds
    const clamped = clampToFaceBounds(
      frame,
      res.marginAxis1A,
      res.marginAxis2B,
      res.holeSpanAxis1,
      res.holeSpanAxis2
    );

    const anchor1 = lug.axis1Centered
      ? null
      : pickNearestEdgeAnchor(clamped.marginAxis1A, clamped.marginAxis1B, lug.axis1Ref);
    const anchor2 = pickNearestEdgeAnchor(
      clamped.marginAxis2A,
      clamped.marginAxis2B,
      lug.axis2Ref === 'refA' ? 'refB' : 'refA'
    );

    const rot = lug.lugRotationDeg ?? 0;
    const nextRot = isU
      ? mirrorULugRotationAcrossLocalAxis(lug.face, rot, frame.axis2.localAxis)
      : rot;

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

    const candRes = resolveFaceFeature(candidate, config, []);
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
 * (Trái <-> Phải, Trên <-> Dưới, Bịt 1 <-> Bịt 2) with edge-anchored clamping & flipped orientation,
 * skipping any target position that already has a lug nearby.
 */
export function buildMirrorLugsToOppositeFace(
  source: FaceFeatureItem,
  config: DuctConfig
): FaceFeatureItem[] {
  if (getFeatureCategory(source) !== 'hanging_lug') return [];
  const sourceFrame = getFaceMetrics(source.face, config);
  const oppFace = sourceFrame.mirrorCapability.oppositeFaceId;
  if (!oppFace) return [];

  const oppFrame = getFaceMetrics(oppFace, config);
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
      const r = resolveFaceFeature(f, config, []);
      return { cx: r.centerX, cz: r.centerZ };
    });

  const created: FaceFeatureItem[] = [];
  for (const lug of sourceFaceLugs) {
    const res = resolveFaceFeature(lug, config, []);
    const rot = lug.lugRotationDeg ?? 0;

    // Preserve nearest-edge distance cleanly on opposite face and clamp via centralized clampToFaceBounds
    const targetM1A =
      lug.axis1Ref === 'refB'
        ? oppFrame.axis1.spanMm - res.holeSpanAxis1 - res.marginAxis1B
        : res.marginAxis1A;
    const targetM2A =
      lug.axis2Ref === 'refB'
        ? oppFrame.axis2.spanMm - res.holeSpanAxis2 - res.marginAxis2B
        : res.marginAxis2A;

    const clamped = clampToFaceBounds(
      oppFrame,
      targetM1A,
      targetM2A,
      res.holeSpanAxis1,
      res.holeSpanAxis2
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
      lugRotationDeg: mirrorLugRotationToOppositeFace(lug.face, rot),
    };
    const candRes = resolveFaceFeature(candidate, config, []);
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
  config: DuctConfig
): FaceFeatureItem {
  const resolved = resolveFaceFeature(source, config);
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

function getEndNotchClearanceMm(conn: EndConnectionConfig): number {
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
  siblingsOnSameFace: readonly FaceFeatureItem[] = []
): ResolvedFaceFeature {
  const frame = getFaceMetrics(item.face, config);
  const warnings: FaceFeatureWarning[] = [];
  const featureCategory = getFeatureCategory(item);
  const cutsHole = featureCategory !== 'hanging_lug';

  const isHoleExact = item.diameterToleranceMode === 'hole_exact';
  const nomD =
    featureCategory === 'threaded_nipple'
      ? Math.max(10, item.diameterMm)
      : Math.max(20, item.diameterMm);

  let holeSpanAxis1 = 0;
  let holeSpanAxis2 = 0;
  let holeDiameterMm = nomD;
  let collarDiameterMm =
    featureCategory === 'threaded_nipple'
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

  if (featureCategory === 'hanging_lug') {
    const lugW = Math.max(20, item.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM);
    const lugBase = Math.max(20, item.lugBaseLegMm ?? DEFAULT_LUG_BASE_LEG_MM);
    const rot = item.lugRotationDeg ?? 0;
    const isRot90 = rot === 90 || rot === 270;
    // Base footprint on face plane
    if (frame.isEndCap) {
      holeSpanAxis1 = isRot90 ? lugBase : lugW;
      holeSpanAxis2 = isRot90 ? lugW : lugBase;
    } else {
      holeSpanAxis1 = isRot90 ? lugBase : lugW;
      holeSpanAxis2 = isRot90 ? lugW : lugBase;
    }
    cutoutAreaMm2 = 0; // Tai treo NEVER cuts a hole or subtracts S Phôi!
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
    if (frame.isEndCap) {
      holeSpanAxis1 = rw;
      holeSpanAxis2 = rl;
    } else {
      holeSpanAxis1 = rl;
      holeSpanAxis2 = rw;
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
    const squeezeAxis = ovalSqueezeUserAxis === 'axis2' ? frame.axis2 : frame.axis1;
    const dHole = isHoleExact ? nomD : nomD + COLLAR_DIAMETER_GAP_MM;
    const dCollar = isHoleExact ? Math.max(10, nomD - COLLAR_DIAMETER_GAP_MM) : nomD;
    holeDiameterMm = dHole;
    collarDiameterMm = dCollar;

    let rawBHole: number;
    let rawBCollar: number;

    if (item.ovalSizingMode === 'two_margins') {
      rawBHole = squeezeAxis.spanMm - item.ovalMargin1Mm - item.ovalMargin2Mm;
      rawBCollar = rawBHole - COLLAR_DIAMETER_GAP_MM;
    } else {
      if (isHoleExact) {
        rawBHole = item.ovalDirectBMm;
        rawBCollar = rawBHole - COLLAR_DIAMETER_GAP_MM;
      } else {
        rawBCollar = item.ovalDirectBMm;
        rawBHole = rawBCollar + COLLAR_DIAMETER_GAP_MM;
      }
    }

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

    const effBHole = Math.max(20, rawBHole);
    const effBCollar = Math.max(14, rawBCollar);
    // Exact perimeter preservation: S = π * (D_lỗ - B_lỗ) / 2  ===  π * (D_cổ - B_cổ) / 2
    const rawS = effBHole < dHole ? (Math.PI * (dHole - effBHole)) / 2 : 0;
    ovalStraightSMm = Math.max(0, rawS);
    ovalHoleBMm = effBHole;
    ovalHoleAMm = effBHole + ovalStraightSMm;
    ovalCollarBMm = Math.min(effBHole - COLLAR_DIAMETER_GAP_MM, effBCollar);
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

  // --- Compute 2D position along Axis 1 & Axis 2 ---
  const resolveAxisCenterAndMargins = (
    axisInfo: FaceAxisFrame['axis1'],
    holeSpan: number,
    isTwoMarginOvalOnThisAxis: boolean,
    ref: PositionRefEdge,
    offsetMm: number,
    centered: boolean
  ): { center: number; marginA: number; marginB: number } => {
    const span = axisInfo.spanMm;
    const s = axisInfo.refASign;

    if (isTwoMarginOvalOnThisAxis) {
      const m1 = item.ovalMargin1Mm;
      const m2 = item.ovalMargin2Mm;
      const midFromA = m1 + (span - m1 - m2) * 0.5;
      const center = s * (span * 0.5 - midFromA);
      const marginA = span * 0.5 - s * center - holeSpan * 0.5;
      const marginB = span * 0.5 + s * center - holeSpan * 0.5;
      return { center, marginA, marginB };
    }

    if (centered) {
      const m = (span - holeSpan) * 0.5;
      return { center: 0, marginA: m, marginB: m };
    }

    if (ref === 'refA') {
      const center = s * (span * 0.5 - offsetMm - holeSpan * 0.5);
      return { center, marginA: offsetMm, marginB: span - holeSpan - offsetMm };
    }

    const center = -s * (span * 0.5 - offsetMm - holeSpan * 0.5);
    return { center, marginA: span - holeSpan - offsetMm, marginB: offsetMm };
  };

  const isOvalTwoMargins =
    featureCategory === 'hole_collar' &&
    item.holeType === 'oval' &&
    item.ovalSizingMode === 'two_margins';
  const res1 = resolveAxisCenterAndMargins(
    frame.axis1,
    holeSpanAxis1,
    isOvalTwoMargins && ovalSqueezeUserAxis === 'axis1',
    item.axis1Ref,
    item.axis1OffsetMm,
    item.axis1Centered
  );
  const res2 = resolveAxisCenterAndMargins(
    frame.axis2,
    holeSpanAxis2,
    isOvalTwoMargins && ovalSqueezeUserAxis === 'axis2',
    item.axis2Ref,
    item.axis2OffsetMm,
    item.axis2Centered
  );

  const centerX = frame.axis1.localAxis === 'x' ? res1.center : res2.center;
  const centerZ = frame.axis1.localAxis === 'z' ? res1.center : res2.center;
  const holeSpanX = frame.axis1.localAxis === 'x' ? holeSpanAxis1 : holeSpanAxis2;
  const holeSpanZ = frame.axis1.localAxis === 'z' ? holeSpanAxis1 : holeSpanAxis2;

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
  const minMargin = Math.min(res1.marginA, res1.marginB, res2.marginA, res2.marginB);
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
    const otherRes = resolveFaceFeature(other, config, []);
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
    shortLabel = `Cửa thăm ${isEI ? 'EI' : 'Tôn'} ${fmtNum(item.rectWidthMm)}×${fmtNum(item.rectLengthMm)}`;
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
          : Math.max(15, item.collarLengthMm);

  return {
    item,
    featureCategory,
    cutsHole,
    frame,
    holeSpanX,
    holeSpanZ,
    holeSpanAxis1,
    holeSpanAxis2,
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
export function resolveAllFaceFeatures(config: DuctConfig): ResolvedFaceFeature[] {
  const list = config.faceFeatures ?? [];
  return list
    .filter((f) => {
      if (!f.enabled) return false;
      if (f.face === 'cap_c1' && config.c1.type !== 'end_cap') return false;
      if (f.face === 'cap_c2' && config.c2.type !== 'end_cap') return false;
      return true;
    })
    .map((item) => resolveFaceFeature(item, config, list));
}

/** Resolves all enabled features attached specifically to one target face */
export function resolveFeaturesForFace(config: DuctConfig, face: FaceId): ResolvedFaceFeature[] {
  const list = config.faceFeatures ?? [];
  if (face === 'cap_c1' && config.c1.type !== 'end_cap') return [];
  if (face === 'cap_c2' && config.c2.type !== 'end_cap') return [];
  const sameFace = list.filter((f) => f.enabled && f.face === face);
  return sameFace.map((item) => resolveFaceFeature(item, config, sameFace));
}

/** Computes total cutout area (m²) & real cutout hole count across a given set of faces (excludes Tai treo!) */
export function computeCutoutAreaForFacesM2(
  config: DuctConfig,
  faces: readonly FaceId[]
): { areaM2: number; count: number } {
  const faceSet = new Set<FaceId>(faces);
  const all = resolveAllFaceFeatures(config);
  let areaM2 = 0;
  let count = 0;
  for (const rf of all) {
    if (faceSet.has(rf.item.face) && rf.cutsHole) {
      areaM2 += rf.cutoutAreaM2;
      count++;
    }
  }
  return { areaM2, count };
}

/** Smoothly switches an Oval feature between Cách 1 (2 mép) & Cách 2 (Trực tiếp B) with ZERO position jump */
export function buildOvalModeSwitchPatch(
  item: FaceFeatureItem,
  nextMode: OvalSizingMode,
  config: DuctConfig
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config);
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
  config: DuctConfig
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config);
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
  config: DuctConfig
): OvalSqueezeSuggestion {
  const res = resolveFaceFeature(item, config);
  const { frame } = res;
  const targetOrientation: OvalOrientation =
    frame.isEndCap && frame.axis1.spanMm < frame.axis2.spanMm ? 'along_axis2' : 'along_axis1';
  const squeezeSpanMm =
    targetOrientation === 'along_axis1' ? frame.axis2.spanMm : frame.axis1.spanMm;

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
  forceMarginMm?: number
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config);
  const { frame } = res;
  const suggestion = getOvalSqueezeSuggestion(item, config);
  const orientation: OvalOrientation = frame.isEndCap
    ? suggestion.targetOrientation
    : 'along_axis1';
  const squeezeSpan = orientation === 'along_axis1' ? frame.axis2.spanMm : frame.axis1.spanMm;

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
  config: DuctConfig
): Partial<FaceFeatureItem> {
  const res = resolveFaceFeature(item, config);
  const { frame } = res;
  const isAxis1Squeezed = res.ovalSqueezeUserAxis === 'axis1';
  const squeezeAxis = isAxis1Squeezed ? frame.axis1 : frame.axis2;
  const squeezeCenter = squeezeAxis.localAxis === 'x' ? res.centerX : res.centerZ;
  const mA = isAxis1Squeezed ? res.marginAxis1A : res.marginAxis2A;
  const mB = isAxis1Squeezed ? res.marginAxis1B : res.marginAxis2B;
  const isSym = item.ovalSymmetric ?? Math.abs(mA - mB) < 0.5;
  const dHole =
    item.diameterToleranceMode === 'hole_exact'
      ? Math.max(20, item.diameterMm)
      : Math.max(20, item.diameterMm) + COLLAR_DIAMETER_GAP_MM;
  const nextOff = isSym
    ? Math.max(0, round1((squeezeAxis.spanMm - dHole) * 0.5))
    : round1(
        Math.max(0, squeezeAxis.spanMm * 0.5 - squeezeAxis.refASign * squeezeCenter - dHole * 0.5)
      );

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
export function computeDraggedFeaturePatch(
  item: FaceFeatureItem,
  config: DuctConfig,
  targetCenterX: number,
  targetCenterZ: number,
  snapStep: FeatureDragSnapStep
): DragFeatureResult {
  const res = resolveFaceFeature(item, config);
  const { frame } = res;

  const targetC1 = frame.axis1.localAxis === 'x' ? targetCenterX : targetCenterZ;
  const targetC2 = frame.axis2.localAxis === 'x' ? targetCenterX : targetCenterZ;

  const rawM1A =
    frame.axis1.spanMm * 0.5 - frame.axis1.refASign * targetC1 - res.holeSpanAxis1 * 0.5;
  const rawM2A =
    frame.axis2.spanMm * 0.5 - frame.axis2.refASign * targetC2 - res.holeSpanAxis2 * 0.5;

  const rawClamped = clampToFaceBounds(
    frame,
    rawM1A,
    rawM2A,
    res.holeSpanAxis1,
    res.holeSpanAxis2
  );

  const snapScalar = (clampedRaw: number, currentM: number): number => {
    const deadzone = snapStep > 0 ? snapStep * 0.45 : 0.5;
    if (Math.abs(clampedRaw - currentM) < deadzone) {
      return currentM;
    }
    if (snapStep <= 0) return Math.round(clampedRaw);
    return Math.round(clampedRaw / snapStep) * snapStep;
  };

  const snapped = clampToFaceBounds(
    frame,
    snapScalar(rawClamped.marginAxis1A, res.marginAxis1A),
    snapScalar(rawClamped.marginAxis2A, res.marginAxis2A),
    res.holeSpanAxis1,
    res.holeSpanAxis2
  );

  const nextM1A = snapped.marginAxis1A;
  const nextM2A = snapped.marginAxis2A;

  const moved1 = Math.abs(nextM1A - res.marginAxis1A) > 0.05;
  const moved2 = Math.abs(nextM2A - res.marginAxis2A) > 0.05;
  const changed = moved1 || moved2;

  const patch: Partial<FaceFeatureItem> = {};
  const isOvalTwoMargins =
    getFeatureCategory(item) === 'hole_collar' &&
    item.holeType === 'oval' &&
    item.ovalSizingMode === 'two_margins';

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
      const totalM = Math.max(0, frame.axis2.spanMm - res.ovalHoleBMm);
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
  const tooltipText = `${axis1Prefix}: ${fmtNum(nextM1A)} | ${axis2Prefix}: ${fmtNum(nextM2A)}`;

  return {
    patch,
    changed,
    tooltipText,
    margin1A: nextM1A,
    margin2A: nextM2A,
  };
}
