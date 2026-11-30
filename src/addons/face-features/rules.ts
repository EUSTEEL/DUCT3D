import { FACE_LABELS, FACE_SHORT_LABELS, isBodyWall } from '../../core/foldGraph/foldGraph';
import { createDefaultEndConnection, getBichVDimensions } from '../../core/rules/endConnectionRules';
import type { DuctConfig, EndConnectionConfig, FaceId } from '../../core/types/duct';
import type {
  CollarSideId,
  CreationHoleKind,
  DragFeatureResult,
  FaceAxisFrame,
  FaceFeatureItem,
  FaceFeatureWarning,
  FeatureDragSnapStep,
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
export function getFaceAxisFrame(face: FaceId, W: number, H: number, L: number): FaceAxisFrame {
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
      };
  }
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
 * Creates a new Phase 8A Hole + Straight Collar (Cách A: 'rect' Vuông or 'round' Tròn).
 * Automatically scans free gaps along the face (min 30 mm between hole edges) when siblings exist
 * on the same face so new holes never blindly overlap existing holes.
 */
export function createDefaultFaceFeature(
  face: FaceId,
  W: number,
  H: number,
  L: number,
  kind: CreationHoleKind = 'round',
  configForSpacing?: DuctConfig
): FaceFeatureItem {
  const frame = getFaceAxisFrame(face, W, H, L);
  const defaultDiam = 200;
  const defaultRectW = Math.min(200, Math.max(80, Math.round((frame.axis2.spanMm * 0.5) / 10) * 10));
  const defaultRectL = Math.min(200, Math.max(80, Math.round((frame.axis1.spanMm * 0.25) / 10) * 10));
  const defaultOvalMargin = Math.max(10, Math.round((frame.axis2.spanMm * 0.15) / 5) * 5);
  const defaultOvalB = Math.max(60, Math.round(frame.axis2.spanMm - defaultOvalMargin * 2));

  const newSpan1 =
    kind === 'rect'
      ? frame.isEndCap
        ? defaultRectW
        : defaultRectL
      : defaultDiam;
  const newSpan2 =
    kind === 'rect'
      ? frame.isEndCap
        ? defaultRectL
        : defaultRectW
      : defaultDiam;

  let axis1Centered = true;
  let axis1OffsetMm = Math.max(0, round1((frame.axis1.spanMm - newSpan1) * 0.5));
  let axis2Centered = true;
  let axis2OffsetMm = Math.max(0, round1((frame.axis2.spanMm - newSpan2) * 0.5));

  // Smart non-overlapping placement when this face already has existing holes
  if (configForSpacing) {
    const siblings = (configForSpacing.faceFeatures ?? []).filter(
      (f) => f.enabled && f.face === face
    );
    if (siblings.length > 0) {
      const resolvedSiblings = siblings.map((s) => resolveFaceFeature(s, configForSpacing, []));
      const centeredM2Start = (frame.axis2.spanMm - newSpan2) * 0.5;
      const centeredM2End = centeredM2Start + newSpan2;

      // Pass 1: Find free slot along Axis 1 (longitudinal L on body walls, W on end caps)
      const occAxis1: [number, number][] = [];
      for (const rs of resolvedSiblings) {
        const s2Start = rs.marginAxis2A;
        const s2End = rs.marginAxis2A + rs.holeSpanAxis2;
        // Only treat sibling as blocking our centered Axis-2 lane if Axis-2 bands are within 30 mm
        if (s2End + AUTO_PLACE_MIN_GAP_MM > centeredM2Start && s2Start - AUTO_PLACE_MIN_GAP_MM < centeredM2End) {
          occAxis1.push([rs.marginAxis1A, rs.marginAxis1A + rs.holeSpanAxis1]);
        }
      }

      const slot1 = findFreeSlotAlongAxis(frame.axis1.spanMm, newSpan1, occAxis1, AUTO_PLACE_MIN_GAP_MM);
      if (slot1 !== null) {
        axis1OffsetMm = slot1;
        axis1Centered = Math.abs(slot1 - (frame.axis1.spanMm - newSpan1) * 0.5) < 0.5;
      } else {
        // Pass 2: Axis 1 is full in center lane — scan free slot along Axis 2
        const centeredM1Start = (frame.axis1.spanMm - newSpan1) * 0.5;
        const centeredM1End = centeredM1Start + newSpan1;
        const occAxis2: [number, number][] = [];
        for (const rs of resolvedSiblings) {
          const s1Start = rs.marginAxis1A;
          const s1End = rs.marginAxis1A + rs.holeSpanAxis1;
          if (s1End + AUTO_PLACE_MIN_GAP_MM > centeredM1Start && s1Start - AUTO_PLACE_MIN_GAP_MM < centeredM1End) {
            occAxis2.push([rs.marginAxis2A, rs.marginAxis2A + rs.holeSpanAxis2]);
          }
        }
        const slot2 = findFreeSlotAlongAxis(frame.axis2.spanMm, newSpan2, occAxis2, AUTO_PLACE_MIN_GAP_MM);
        if (slot2 !== null) {
          axis2OffsetMm = slot2;
          axis2Centered = Math.abs(slot2 - (frame.axis2.spanMm - newSpan2) * 0.5) < 0.5;
        }
        // Pass 3 (fallback): truly no space left -> keep centered so non-blocking yellow overlap warning fires
      }
    }
  }

  return {
    id: generateFaceFeatureId(),
    enabled: true,
    face,
    holeType: kind,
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
    attachmentType: 'straight_collar',
    collarLengthMm: DEFAULT_COLLAR_LENGTH_MM,
    rollBeadsEnabled: true,
    rectBaseFlangeWidthMm: DEFAULT_RECT_BASE_FLANGE_MM,
    rectBaseEdgeOverrides: {},
    rectOuterEnd: createDefaultEndConnection('plain'),
  };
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

  return {
    ...source,
    id: generateFaceFeatureId(),
    axis1Ref: 'refA',
    axis1Centered: false,
    axis1OffsetMm: round1(nextOffset1),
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
  const { W, H, L } = config;
  const frame = getFaceAxisFrame(item.face, W, H, L);
  const warnings: FaceFeatureWarning[] = [];

  const isHoleExact = item.diameterToleranceMode === 'hole_exact';
  const nomD = Math.max(20, item.diameterMm);

  let holeSpanAxis1 = 0;
  let holeSpanAxis2 = 0;
  let holeDiameterMm = nomD;
  let collarDiameterMm = Math.max(10, nomD - COLLAR_DIAMETER_GAP_MM);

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

  if (item.holeType === 'rect') {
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
      // Exact margin from refA = ovalMargin1Mm, from refB = ovalMargin2Mm
      const m1 = item.ovalMargin1Mm;
      const m2 = item.ovalMargin2Mm;
      // When B was clamped (degenerate <= 20), keep center between the two margin lines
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

  const isOvalTwoMargins = item.holeType === 'oval' && item.ovalSizingMode === 'two_margins';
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
  if (minMargin < -0.5) {
    warnings.push({
      code: 'out_of_bounds',
      message: `Lỗ khoét đang vượt ra ngoài biên mặt ${FACE_SHORT_LABELS[item.face]} (${fmtNum(minMargin)} mm).`,
    });
  } else {
    // Check flange/notch proximity on body walls
    if (isBodyWall(item.face)) {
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
    // For round & oval collars with 10 mm inward flange, warn if closer than 10 mm to any face boundary
    if (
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
        message: `Đang chồng lấn với lỗ "${otherRes.shortLabel}" trên cùng ${FACE_LABELS[item.face]}.`,
      });
      break;
    }
  }

  let shortLabel: string;
  let detailLabel: string;
  if (item.holeType === 'rect') {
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

  return {
    item,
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
    collarLengthMm: Math.max(15, item.collarLengthMm),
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

/** Computes total cutout area (m²) across a given set of faces (for S Phôi subtraction) */
export function computeCutoutAreaForFacesM2(
  config: DuctConfig,
  faces: readonly FaceId[]
): { areaM2: number; count: number } {
  const faceSet = new Set<FaceId>(faces);
  const all = resolveAllFaceFeatures(config);
  let areaM2 = 0;
  let count = 0;
  for (const rf of all) {
    if (faceSet.has(rf.item.face)) {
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

  const needed = item.holeType === 'round' && res.holeDiameterMm > squeezeSpanMm - 20 + 0.05;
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
 * hole/collar directly on a 3D or 2D duct face.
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

  const maxM1 = Math.max(0, frame.axis1.spanMm - res.holeSpanAxis1);
  const maxM2 = Math.max(0, frame.axis2.spanMm - res.holeSpanAxis2);

  const snapAndClamp = (raw: number, currentM: number, maxM: number): number => {
    const clamped = Math.max(0, Math.min(maxM, raw));
    const deadzone = snapStep > 0 ? snapStep * 0.45 : 0.5;
    if (Math.abs(clamped - currentM) < deadzone) {
      return round1(Math.max(0, Math.min(maxM, currentM)));
    }
    if (snapStep <= 0) return round1(Math.max(0, Math.min(maxM, Math.round(clamped))));
    const snapped = Math.round(clamped / snapStep) * snapStep;
    return round1(Math.max(0, Math.min(maxM, snapped)));
  };

  const nextM1A = snapAndClamp(rawM1A, res.marginAxis1A, maxM1);
  const nextM2A = snapAndClamp(rawM2A, res.marginAxis2A, maxM2);

  const moved1 = Math.abs(nextM1A - res.marginAxis1A) > 0.05;
  const moved2 = Math.abs(nextM2A - res.marginAxis2A) > 0.05;
  const changed = moved1 || moved2;

  const patch: Partial<FaceFeatureItem> = {};
  const isOvalTwoMargins = item.holeType === 'oval' && item.ovalSizingMode === 'two_margins';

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
    patch.axis1OffsetMm =
      item.axis1Ref === 'refA' ? nextM1A : round1(Math.max(0, maxM1 - nextM1A));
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
    patch.axis2OffsetMm =
      item.axis2Ref === 'refA' ? nextM2A : round1(Math.max(0, maxM2 - nextM2A));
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
