import {
  CORNER_SHORT_LABELS,
  END_LABELS,
  SHEET_MATERIAL_LABELS,
  WALL_LABELS,
  computeRibLayout,
  indexToPartCode,
} from '../../core/rules/ductRules';
import {
  END_CONNECTION_SHORT_LABELS,
  bichVHasTurnedLip,
  getEndCapEdgeSeam,
  getEndCapPanelEdgeAllowance,
  getPieceEndAllowanceMm,
  getWallEndAllowanceMm,
} from '../../core/rules/endConnectionRules';
import { DEFAULT_WORKSHOP_SETTINGS, getActiveSheetDimensions } from '../../core/rules/workshopSettings';
import type {
  CornerId,
  DuctConfig,
  EndConnectionConfig,
  FaceId,
  SeamType,
  WallId,
  WorkshopSettings,
} from '../../core/types/duct';
import {
  clipRibLinesAgainstHoles2D,
  projectFaceHolesToPiece2D,
  resolveFeaturesForFace,
} from '../../addons/face-features';
import type { FaceHostAdapter } from '../../addons/face-features/types';
import type {
  Callout2D,
  Dimension2D,
  EditableContour2D,
  EditableSegment2D,
  EditableVertex2D,
  FaceHitZone2D,
  FlatPatternDocument,
  FlatPatternPiece,
  Line2D,
  Point2D,
  SegmentFeatureKind,
  SheetLimitCheck2D,
  VertexFeatureTag,
  WallRegionLabel2D,
  ZoneFill2D,
  ZoneFillKind,
} from '../../core/types/flatPattern2d';
import {
  computeWallProfileBreakdown,
  evalWallTransverseBoundsAtZ,
  unfoldedVToWorldZ,
  worldZToUnfoldedV,
} from './faceGeometry';
import {
  createReducerFaceHostAdapter,
  toReducerFeatureBridgeConfig,
} from './reducerFeatureHost';
import {
  getEndSeamStopMm,
  getWallSeamAllowance,
  REDUCER_SPLIT_LABELS,
  resolveReducerPieces,
  resolveReducerSeams,
  resolveWallTransitions,
} from './rules';
import type { ReducerConfig, ReducerCornerSeam } from './types';

const MALE_SEAM_BEVEL_RAD = (8 * Math.PI) / 180;
const NEP_C_CORNER_CHAMFER_MM = 3.5;

function fmtMm(v: number): string {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
}

interface TaggedPoint2D {
  x: number;
  y: number;
  tag?: VertexFeatureTag;
  segFeature?: SegmentFeatureKind;
}

function buildEditableContour(
  contourId: string,
  rawPts: readonly TaggedPoint2D[]
): { contour: EditableContour2D; polygon: Point2D[] } {
  const cleaned: TaggedPoint2D[] = [];
  for (const p of rawPts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.05) {
      cleaned.push({
        x: Number(p.x.toFixed(3)),
        y: Number(p.y.toFixed(3)),
        tag: p.tag,
        segFeature: p.segFeature,
      });
    }
  }
  while (
    cleaned.length > 2 &&
    Math.hypot(
      cleaned[0].x - cleaned[cleaned.length - 1].x,
      cleaned[0].y - cleaned[cleaned.length - 1].y
    ) <= 0.05
  ) {
    cleaned.pop();
  }

  const vertices: EditableVertex2D[] = cleaned.map((p, i) => ({
    id: `${contourId}-v${i}`,
    x: p.x,
    y: p.y,
    ...(p.tag ? { tag: p.tag } : {}),
  }));
  const segments: EditableSegment2D[] = vertices.map((_, i) => ({
    id: `${contourId}-s${i}`,
    fromIndex: i,
    toIndex: (i + 1) % vertices.length,
    kind: 'line',
    feature: cleaned[i].segFeature ?? 'cut',
  }));
  return {
    contour: { id: contourId, closed: true, vertices, segments },
    polygon: vertices.map((v) => ({ x: v.x, y: v.y })),
  };
}

function computePolygonAreaMm2(pts: readonly Point2D[]): number {
  if (pts.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function evaluateReducerSheetLimit(
  widthMm: number,
  heightMm: number,
  sheetWidthMm: number,
  sheetLengthMm: number,
  rollFormerLimitMm: number,
  hasRibs: boolean,
  rollCheckSpanMm: number
): SheetLimitCheck2D {
  const shortSide = Math.min(widthMm, heightMm);
  const longSide = Math.max(widthMm, heightMm);
  const fitsHorizontal = heightMm <= sheetWidthMm && widthMm <= sheetLengthMm;
  const fitsRotated = widthMm <= sheetWidthMm && heightMm <= sheetLengthMm;
  const exceedsSheetLimit = !(fitsHorizontal || fitsRotated);
  const requiresNoiC = shortSide > sheetWidthMm;
  const exceedsRollFormer = hasRibs && rollCheckSpanMm > rollFormerLimitMm;

  if (exceedsSheetLimit) {
    const statusText =
      longSide > sheetLengthMm && shortSide <= sheetWidthMm
        ? `VƯỢT CHIỀU DÀI TẤM ${sheetLengthMm} mm (${fmtMm(widthMm)} × ${fmtMm(heightMm)} mm) — Cần chia mảnh`
        : `VƯỢT KHỔ ${sheetWidthMm}×${sheetLengthMm} (${fmtMm(widthMm)} × ${fmtMm(heightMm)} mm) — Cần chia mảnh hoặc Nối C (17+17)`;
    return {
      sheetWidthMm,
      sheetLengthMm,
      rollFormerLimitMm,
      orientation: 'vuot_kho',
      exceedsSheetLimit: true,
      requiresNoiC,
      exceedsRollFormer,
      statusText,
      severity: 'danger',
    };
  }

  const orientation: SheetLimitCheck2D['orientation'] = fitsHorizontal ? 'ngang_chuan' : 'doc_6000';
  if (exceedsRollFormer) {
    return {
      sheetWidthMm,
      sheetLengthMm,
      rollFormerLimitMm,
      orientation,
      exceedsSheetLimit: false,
      requiresNoiC: false,
      exceedsRollFormer: true,
      statusText: `Vượt khổ máy lăn gân ${rollFormerLimitMm} mm (chiều vuông góc gân ${fmtMm(rollCheckSpanMm)} > ${rollFormerLimitMm} mm)`,
      severity: 'warn',
    };
  }

  return {
    sheetWidthMm,
    sheetLengthMm,
    rollFormerLimitMm,
    orientation,
    exceedsSheetLimit: false,
    requiresNoiC: false,
    exceedsRollFormer: false,
    statusText: fitsHorizontal
      ? `Đạt — Cắt ngang khổ ${sheetWidthMm} mm (${fmtMm(widthMm)} × ${fmtMm(heightMm)} mm)`
      : `Đạt — Xoay dọc tấm ${sheetWidthMm}×${sheetLengthMm} (${fmtMm(widthMm)} ≤ ${sheetWidthMm} mm)`,
    severity: 'ok',
  };
}

// ---------------------------------------------------------------------------
// 1. End Edge Flange Profile Builder (C2 at Y=0 going -Y; C1 at Y=L_dev going +Y)
// ---------------------------------------------------------------------------

function buildEndFlangeEdgePointsLR(
  walls: readonly WallId[],
  wallX0: readonly number[],
  wallX1: readonly number[],
  yBody: number,
  outDirY: -1 | 1,
  conn: EndConnectionConfig,
  zoneFills: ZoneFill2D[]
): TaggedPoint2D[] {
  const pts: TaggedPoint2D[] = [];
  const n = walls.length;
  const pushPt = (x: number, y: number, tag?: VertexFeatureTag, segFeature?: SegmentFeatureKind) => {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev.x, y - prev.y) > 0.05) {
      pts.push({ x, y, tag, segFeature });
    }
  };

  for (let i = 0; i < n; i++) {
    const w = walls[i];
    const x0 = wallX0[i];
    const x1 = wallX1[i];
    const span = x1 - x0;
    const allow = getWallEndAllowanceMm(conn, w);
    const yOut = yBody + outDirY * allow;

    if (allow <= 0.05) {
      pushPt(x0, yBody, 'body_corner', 'flange_edge');
      pushPt(x1, yBody, 'body_corner', 'flange_edge');
      continue;
    }

    const fillKind: ZoneFillKind =
      conn.type === 'plain' ? 'plain_ext' : conn.type === 'end_cap' ? 'female_seam' : 'flange';
    zoneFills.push({
      kind: fillKind,
      points: [
        { x: x0, y: yBody },
        { x: x1, y: yBody },
        { x: x1, y: yOut },
        { x: x0, y: yOut },
      ],
    });

    const isFirst = i === 0;
    const isLast = i === n - 1;

    if (conn.type === 'tdc_tdf') {
      const slotHalf = 1.0; // exact 2 mm bend slot between adjacent walls
      const vTipIn = 1.5;
      const sideStep = 1.5;
      const xL = isFirst ? x0 + sideStep : x0 + slotHalf;
      const xR = isLast ? x1 - sideStep : x1 - slotHalf;

      if (isFirst) {
        pushPt(x0, yBody, 'tdc_notch', 'tdc_step');
        pushPt(xL, yBody, 'tdc_notch', 'tdc_step');
      } else {
        pushPt(x0, yBody - outDirY * vTipIn, 'bend_notch', 'bend_slot');
        pushPt(xL, yBody, 'bend_notch', 'bend_slot');
      }

      if (conn.showEndIndent && allow >= 30 && span >= 60) {
        const indY = yOut - outDirY * 18;
        const indD = 3.5;
        const indHalf = 3.5;
        pushPt(xL, indY - outDirY * indHalf, 'tdc_tdf_indent', 'tdc_step');
        pushPt(xL + indD, indY, 'tdc_tdf_indent', 'tdc_step');
        pushPt(xL, indY + outDirY * indHalf, 'tdc_tdf_indent', 'tdc_step');
      }

      pushPt(xL, yOut, 'flange_tip', 'flange_edge');
      pushPt(xR, yOut, 'flange_tip', 'flange_edge');

      if (conn.showEndIndent && allow >= 30 && span >= 60) {
        const indY = yOut - outDirY * 18;
        const indD = 3.5;
        const indHalf = 3.5;
        pushPt(xR, indY + outDirY * indHalf, 'tdc_tdf_indent', 'tdc_step');
        pushPt(xR - indD, indY, 'tdc_tdf_indent', 'tdc_step');
        pushPt(xR, indY - outDirY * indHalf, 'tdc_tdf_indent', 'tdc_step');
      }

      if (isLast) {
        pushPt(xR, yBody, 'tdc_notch', 'tdc_step');
        pushPt(x1, yBody, 'tdc_notch', 'tdc_step');
      } else {
        pushPt(xR, yBody, 'bend_notch', 'bend_slot');
        pushPt(x1, yBody - outDirY * vTipIn, 'bend_notch', 'bend_slot');
      }
    } else if (conn.type === 'nep_c') {
      const ch = Math.min(NEP_C_CORNER_CHAMFER_MM, span * 0.16, allow * 0.72);
      const slotHalf = 1.0;
      const xL = isFirst ? x0 : x0 + slotHalf;
      const xR = isLast ? x1 : x1 - slotHalf;

      pushPt(x0, yBody, 'body_corner', 'cut');
      if (!isFirst) pushPt(xL, yBody, 'bend_notch', 'bend_slot');
      pushPt(xL, yOut - outDirY * ch, 'nep_c_chamfer', 'nep_c_chamfer');
      pushPt(xL + ch, yOut, 'nep_c_chamfer', 'flange_edge');
      pushPt(xR - ch, yOut, 'nep_c_chamfer', 'nep_c_chamfer');
      pushPt(xR, yOut - outDirY * ch, 'nep_c_chamfer', 'cut');
      if (!isLast) pushPt(xR, yBody, 'bend_notch', 'bend_slot');
      pushPt(x1, yBody, 'body_corner', 'cut');
    } else if (conn.type === 'lcct') {
      const bev = Math.min(18, allow * 0.9, span * 0.25);
      pushPt(x0, yBody, 'body_corner', 'cut');
      pushPt(x0 + bev, yOut, 'flange_tip', 'flange_edge');
      pushPt(x1 - bev, yOut, 'flange_tip', 'cut');
      pushPt(x1, yBody, 'body_corner', 'cut');
    } else if (conn.type === 'bich_v_out' && bichVHasTurnedLip(conn)) {
      const stepIn = 1.5;
      pushPt(x0, yBody, 'tdc_notch', 'tdc_step');
      pushPt(x0 + stepIn, yBody, 'tdc_notch', 'cut');
      pushPt(x0 + stepIn, yOut, 'flange_tip', 'flange_edge');
      pushPt(x1 - stepIn, yOut, 'flange_tip', 'cut');
      pushPt(x1 - stepIn, yBody, 'tdc_notch', 'tdc_step');
      pushPt(x1, yBody, 'tdc_notch', 'cut');
    } else if (conn.type === 'be_chan') {
      const mode = conn.beChanEdges[w];
      const slotHalf = mode === 'in' ? 1.0 : 1.0;
      const xL = isFirst ? x0 : x0 + slotHalf;
      const xR = isLast ? x1 : x1 - slotHalf;
      pushPt(x0, yBody, 'body_corner', 'cut');
      if (!isFirst) pushPt(xL, yBody, 'bend_notch', 'bend_slot');
      pushPt(xL, yOut, 'flange_tip', 'flange_edge');
      pushPt(xR, yOut, 'flange_tip', 'cut');
      if (!isLast) pushPt(xR, yBody, 'bend_notch', 'bend_slot');
      pushPt(x1, yBody, 'body_corner', 'cut');
    } else {
      // plain extension or end_cap (+31)
      pushPt(x0, yBody, 'body_corner', 'cut');
      pushPt(x0, yOut, 'flange_tip', 'flange_edge');
      pushPt(x1, yOut, 'flange_tip', 'cut');
      pushPt(x1, yBody, 'body_corner', 'cut');
    }
  }

  return pts;
}

// ---------------------------------------------------------------------------
// 2. Slanted / Piecewise Side Edge Seam Strip Generator (2D)
// ---------------------------------------------------------------------------

/**
 * Computes exact point at arc-length distance `dist` along a polyline `pts` from its start.
 */
function samplePolylineAtArcLength(pts: readonly Point2D[], dist: number): {
  pt: Point2D;
  segIdx: number;
} {
  if (dist <= 0 || pts.length < 2) return { pt: pts[0], segIdx: 0 };
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + len >= dist || i === pts.length - 2) {
      const f = len > 1e-6 ? Math.max(0, Math.min(1, (dist - acc) / len)) : 0;
      return {
        pt: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f },
        segIdx: i,
      };
    }
    acc += len;
  }
  return { pt: pts[pts.length - 1], segIdx: Math.max(0, pts.length - 2) };
}

function polylineTotalLength(pts: readonly Point2D[]): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return len;
}

/**
 * Generates exact 2D cut points along a side boundary polyline `edgePts` (ordered from start -> end)
 * where `outSide = +1` offsets to the RIGHT of travel (used for Right edge going Top->Bottom
 * and Left edge going Bottom->Top in SVG Y-down — wait: check cross product explicitly!).
 *
 * Explicit outward normal check in SVG Y-down (X right, Y down):
 * - Right edge travels TOP -> BOTTOM: tangent T = (dx, dy) with dy > 0.
 *   We want outward normal pointing RIGHT (+X): N = (+dy/L, -dx/L)!
 *   Check for vertical edge T = (0, +1): N = (+1, 0) (+X, RIGHT!). ✓
 * - Left edge travels BOTTOM -> TOP: tangent T = (dx, dy) with dy < 0.
 *   We want outward normal pointing LEFT (-X): N = (+dy/L, -dx/L)!
 *   Check for vertical edge T = (0, -1): N = (-1, 0) (-X, LEFT!). ✓
 * BOTH edges share the EXACT SAME formula N = (+dy/len, -dx/len)!!
 */
function buildSlantedSideSeamPoints(params: {
  edgePts: readonly Point2D[]; // ordered in clockwise travel direction around the piece!
  seam: ReducerCornerSeam;
  wall: WallId;
  stopStartMm: number; // notch depth at start of travel (C2 for right edge, C1 for left edge)
  stopEndMm: number; // notch depth at end of travel (C1 for right edge, C2 for left edge)
  zoneFills: ZoneFill2D[];
  foldLines: Line2D[];
}): TaggedPoint2D[] {
  const { edgePts, seam, wall, stopStartMm, stopEndMm, zoneFills, foldLines } = params;
  const { allowance, isFemale } = getWallSeamAllowance(seam, wall);
  const totalLen = polylineTotalLength(edgePts);

  if (allowance <= 0.05 || totalLen < 4) {
    return edgePts.map((p) => ({ x: p.x, y: p.y, tag: 'body_corner', segFeature: 'cut' }));
  }

  let sStart = Math.max(0, stopStartMm);
  let sEnd = Math.max(0, stopEndMm);
  const maxTotalNotch = Math.max(0, totalLen - 6);
  if (sStart + sEnd > maxTotalNotch && sStart + sEnd > 1e-4) {
    const scale = maxTotalNotch / (sStart + sEnd);
    sStart *= scale;
    sEnd *= scale;
  }
  const activeSpan = totalLen - sStart - sEnd;
  if (activeSpan < 4) {
    return edgePts.map((p) => ({ x: p.x, y: p.y, tag: 'body_corner', segFeature: 'cut' }));
  }

  // Extract trimmed sub-polyline from arc-length sStart to totalLen - sEnd
  const subPts: Point2D[] = [];
  const pA = samplePolylineAtArcLength(edgePts, sStart);
  const pB = samplePolylineAtArcLength(edgePts, totalLen - sEnd);
  subPts.push(pA.pt);

  let acc = 0;
  for (let i = 0; i < edgePts.length - 1; i++) {
    acc += Math.hypot(edgePts[i + 1].x - edgePts[i].x, edgePts[i + 1].y - edgePts[i].y);
    if (acc > sStart + 0.1 && acc < totalLen - sEnd - 0.1) {
      subPts.push(edgePts[i + 1]);
    }
  }
  subPts.push(pB.pt);

  // Compute outward offset polyline using clean miter joints along subPts
  const isMalePitts = seam.seamType === 'pittsburgh' && !isFemale;
  const bevelInset = isMalePitts
    ? Math.min(allowance * Math.tan(MALE_SEAM_BEVEL_RAD), activeSpan * 0.25)
    : 0;

  const segNormals: Point2D[] = [];
  const segTangents: Point2D[] = [];
  for (let i = 0; i < subPts.length - 1; i++) {
    const dx = subPts[i + 1].x - subPts[i].x;
    const dy = subPts[i + 1].y - subPts[i].y;
    const len = Math.hypot(dx, dy) || 1;
    segTangents.push({ x: dx / len, y: dy / len });
    segNormals.push({ x: dy / len, y: -dx / len }); // exact outward normal in SVG Y-down!
  }

  const yMinBody = Math.min(edgePts[0].y, edgePts[edgePts.length - 1].y);
  const yMaxBody = Math.max(edgePts[0].y, edgePts[edgePts.length - 1].y);

  const offPts: Point2D[] = [];
  for (let i = 0; i < subPts.length; i++) {
    const base = subPts[i];
    if (i === 0) {
      const n0 = segNormals[0];
      const t0 = segTangents[0];
      let ox = base.x + n0.x * allowance + t0.x * bevelInset;
      let oy = base.y + n0.y * allowance + t0.y * bevelInset;
      // Clip start offset against horizontal end-flange boundary so slanted seam NEVER crosses into end flange
      if (oy < yMinBody && Math.abs(t0.y) > 1e-4) {
        const u = (yMinBody - oy) / t0.y;
        ox += t0.x * u;
        oy = yMinBody;
      } else if (oy > yMaxBody && Math.abs(t0.y) > 1e-4) {
        const u = (yMaxBody - oy) / t0.y;
        ox += t0.x * u;
        oy = yMaxBody;
      }
      offPts.push({ x: ox, y: oy });
    } else if (i === subPts.length - 1) {
      const nL = segNormals[segNormals.length - 1];
      const tL = segTangents[segTangents.length - 1];
      let ox = base.x + nL.x * allowance - tL.x * bevelInset;
      let oy = base.y + nL.y * allowance - tL.y * bevelInset;
      // Clip end offset against horizontal end-flange boundary so slanted seam NEVER crosses into end flange
      if (oy < yMinBody && Math.abs(tL.y) > 1e-4) {
        const u = (yMinBody - oy) / tL.y;
        ox += tL.x * u;
        oy = yMinBody;
      } else if (oy > yMaxBody && Math.abs(tL.y) > 1e-4) {
        const u = (yMaxBody - oy) / tL.y;
        ox += tL.x * u;
        oy = yMaxBody;
      }
      offPts.push({ x: ox, y: oy });
    } else {
      const nP = segNormals[i - 1];
      const nX = segNormals[i];
      const bx = nP.x + nX.x;
      const by = nP.y + nX.y;
      const denom = bx * nP.x + by * nP.y;
      const scale = Math.abs(denom) > 0.25 ? Math.min(allowance * 1.45, allowance / denom) : allowance;
      const ox = base.x + bx * scale;
      const oy = Math.max(yMinBody, Math.min(yMaxBody, base.y + by * scale));
      offPts.push({ x: ox, y: oy });
    }
  }

  // Guard against inverted segments (e.g. steep taper near L_min or concave knee on short transition collar):
  // Ensure offset polyline progresses strictly monotonically along travel Y direction!
  const yTravelSign = edgePts[edgePts.length - 1].y >= edgePts[0].y ? 1 : -1;
  const cleanedOffPts: Point2D[] = [];
  for (let i = 0; i < offPts.length; i++) {
    const pt = offPts[i];
    if (cleanedOffPts.length === 0) {
      cleanedOffPts.push(pt);
    } else {
      const prev = cleanedOffPts[cleanedOffPts.length - 1];
      const dyProg = (pt.y - prev.y) * yTravelSign;
      if (dyProg > 0.2) {
        cleanedOffPts.push(pt);
      } else if (i === offPts.length - 1 && cleanedOffPts.length >= 2) {
        // Trim any interior concave knee overshoot that went past the clipped end
        while (
          cleanedOffPts.length >= 2 &&
          (pt.y - cleanedOffPts[cleanedOffPts.length - 1].y) * yTravelSign <= 0.2
        ) {
          cleanedOffPts.pop();
        }
        if ((pt.y - cleanedOffPts[cleanedOffPts.length - 1].y) * yTravelSign > 0.2) {
          cleanedOffPts.push(pt);
        }
      }
    }
  }

  // If clipping/inversion collapsed the entire seam strip, omit the seam cleanly instead of self-intersecting!
  if (
    cleanedOffPts.length < 2 ||
    (cleanedOffPts[cleanedOffPts.length - 1].y - cleanedOffPts[0].y) * yTravelSign <= 0.5
  ) {
    return edgePts.map((p) => ({ x: p.x, y: p.y, tag: 'body_corner', segFeature: 'cut' }));
  }

  // Record zone fill & fold line along seam root
  const zoneKind: ZoneFillKind =
    seam.seamType === 'pittsburgh'
      ? isFemale
        ? 'female_seam'
        : 'male_seam'
      : 'weld_seam';
  zoneFills.push({
    kind: zoneKind,
    points: [...subPts, ...[...cleanedOffPts].reverse()],
  });
  for (let i = 0; i < subPts.length - 1; i++) {
    foldLines.push({
      x1: subPts[i].x,
      y1: subPts[i].y,
      x2: subPts[i + 1].x,
      y2: subPts[i + 1].y,
    });
  }

  // Assemble clockwise side cut path:
  // Start edgePts up to sStart -> cleanedOffPts (start -> end) -> remaining edgePts from (totalLen - sEnd) -> end
  const out: TaggedPoint2D[] = [];
  out.push({ x: edgePts[0].x, y: edgePts[0].y, tag: 'body_corner', segFeature: 'cut' });
  if (sStart > 0.2) {
    let a2 = 0;
    for (let i = 0; i < edgePts.length - 1; i++) {
      a2 += Math.hypot(edgePts[i + 1].x - edgePts[i].x, edgePts[i + 1].y - edgePts[i].y);
      if (a2 < sStart - 0.1) {
        out.push({ x: edgePts[i + 1].x, y: edgePts[i + 1].y, tag: 'body_corner', segFeature: 'cut' });
      }
    }
    out.push({ x: pA.pt.x, y: pA.pt.y, tag: 'tdc_notch', segFeature: isMalePitts ? 'male_bevel' : 'seam_edge' });
  }
  for (let i = 0; i < cleanedOffPts.length; i++) {
    out.push({
      x: cleanedOffPts[i].x,
      y: cleanedOffPts[i].y,
      tag: isMalePitts ? 'male_bevel' : 'seam_corner',
      segFeature: 'seam_edge',
    });
  }
  if (sEnd > 0.2) {
    out.push({ x: pB.pt.x, y: pB.pt.y, tag: 'tdc_notch', segFeature: 'cut' });
    let a2 = 0;
    for (let i = 0; i < edgePts.length - 1; i++) {
      a2 += Math.hypot(edgePts[i + 1].x - edgePts[i].x, edgePts[i + 1].y - edgePts[i].y);
      if (a2 > totalLen - sEnd + 0.1) {
        out.push({ x: edgePts[i + 1].x, y: edgePts[i + 1].y, tag: 'body_corner', segFeature: 'cut' });
      }
    }
  } else {
    const last = edgePts[edgePts.length - 1];
    out.push({ x: last.x, y: last.y, tag: 'body_corner', segFeature: 'cut' });
  }

  return out;
}

// ---------------------------------------------------------------------------
// 3. Standalone Detached End Cap Flat Pattern Builder (Kết nối 1: A×B, Kết nối 2: C×D)
// ---------------------------------------------------------------------------

function buildReducerEndCapPiece(
  endKey: 'c1' | 'c2',
  partCode: string,
  capWBase: number,
  capHBase: number,
  conn: EndConnectionConfig,
  config: ReducerConfig,
  bridgeCfg: DuctConfig,
  featureHost: FaceHostAdapter,
  sheetW: number,
  sheetL: number,
  settings: WorkshopSettings
): FlatPatternPiece {
  const leftA = getEndCapPanelEdgeAllowance(conn, 'left');
  const rightA = getEndCapPanelEdgeAllowance(conn, 'right');
  const topA = getEndCapPanelEdgeAllowance(conn, 'top');
  const botA = getEndCapPanelEdgeAllowance(conn, 'bottom');

  const widthMm = Number((capWBase + leftA + rightA).toFixed(2));
  const heightMm = Number((capHBase + topA + botA).toFixed(2));
  const xL = leftA;
  const xR = leftA + capWBase;
  const yT = topA;
  const yB = topA + capHBase;

  const seamL = getEndCapEdgeSeam(conn, 'left');
  const seamR = getEndCapEdgeSeam(conn, 'right');
  const seamT = getEndCapEdgeSeam(conn, 'top');
  const seamB = getEndCapEdgeSeam(conn, 'bottom');
  const bev = (s: SeamType, a: number) =>
    s === 'pittsburgh' ? a * Math.tan(MALE_SEAM_BEVEL_RAD) : s === 'weld_overlap' ? 1.0 : 0;

  const bT = bev(seamT, topA);
  const bB = bev(seamB, botA);
  const bL = bev(seamL, leftA);
  const bR = bev(seamR, rightA);

  const rawPts: TaggedPoint2D[] = [
    { x: xL, y: yT, tag: 'body_corner' },
    ...(topA > 0
      ? [
          { x: xL + bT, y: 0, tag: 'male_bevel' as const },
          { x: xR - bT, y: 0, tag: 'male_bevel' as const },
        ]
      : []),
    { x: xR, y: yT, tag: 'body_corner' },
    ...(rightA > 0
      ? [
          { x: widthMm, y: yT + bR, tag: 'male_bevel' as const },
          { x: widthMm, y: yB - bR, tag: 'male_bevel' as const },
        ]
      : []),
    { x: xR, y: yB, tag: 'body_corner' },
    ...(botA > 0
      ? [
          { x: xR - bB, y: heightMm, tag: 'male_bevel' as const },
          { x: xL + bB, y: heightMm, tag: 'male_bevel' as const },
        ]
      : []),
    { x: xL, y: yB, tag: 'body_corner' },
    ...(leftA > 0
      ? [
          { x: 0, y: yB - bL, tag: 'male_bevel' as const },
          { x: 0, y: yT + bL, tag: 'male_bevel' as const },
        ]
      : []),
  ];

  const { contour, polygon } = buildEditableContour(`cap-${endKey}`, rawPts);
  const zoneFills: ZoneFill2D[] = [];
  const foldLines: Line2D[] = [];
  const addCapEdge = (s: SeamType, a: number, rect: Point2D[], line: Line2D) => {
    if (a <= 0) return;
    zoneFills.push({ kind: s === 'pittsburgh' ? 'male_seam' : 'weld_seam', points: rect });
    foldLines.push(line);
  };
  addCapEdge(seamT, topA, [{ x: xL, y: 0 }, { x: xR, y: 0 }, { x: xR, y: yT }, { x: xL, y: yT }], { x1: xL, y1: yT, x2: xR, y2: yT });
  addCapEdge(seamB, botA, [{ x: xL, y: yB }, { x: xR, y: yB }, { x: xR, y: heightMm }, { x: xL, y: heightMm }], { x1: xL, y1: yB, x2: xR, y2: yB });
  addCapEdge(seamL, leftA, [{ x: 0, y: yT }, { x: xL, y: yT }, { x: xL, y: yB }, { x: 0, y: yB }], { x1: xL, y1: yT, x2: xL, y2: yB });
  addCapEdge(seamR, rightA, [{ x: xR, y: yT }, { x: widthMm, y: yT }, { x: widthMm, y: yB }, { x: xR, y: yB }], { x1: xR, y1: yT, x2: xR, y2: yB });

  // Straight stiffener ribs parallel to longer side
  let ribLines: Line2D[] = [];
  const ribAlongX = capWBase >= capHBase;
  const ribSpanPerp = ribAlongX ? capHBase : capWBase;
  const ribLayout = computeRibLayout(ribSpanPerp, config.stiffenerRibs, settings.ribPitchMm);
  const padRib = 20;
  for (const pos of ribLayout.zPositionsMm) {
    if (ribAlongX) {
      const y = yT + capHBase * 0.5 + pos;
      ribLines.push({ x1: xL + padRib, y1: y, x2: xR - padRib, y2: y });
    } else {
      const x = xL + capWBase * 0.5 + pos;
      ribLines.push({ x1: x, y1: yT + padRib, x2: x, y2: yB - padRib });
    }
  }

  // Phase 8 selective cutouts & Tai treo reference projection on detached End Cap
  const capFace: FaceId = endKey === 'c1' ? 'cap_c1' : 'cap_c2';
  const faceHitZones: FaceHitZone2D[] = [
    { face: capFace, x: xL, y: yT, w: capWBase, h: capHBase },
  ];
  const capFeatures = resolveFeaturesForFace(bridgeCfg, capFace, featureHost);
  const capProj = projectFaceHolesToPiece2D(
    capFeatures,
    (lx, lz) => ({
      x: xL + capWBase * 0.5 + lx,
      y: endKey === 'c1' ? yT + capHBase * 0.5 - lz : yT + capHBase * 0.5 + lz,
    }),
    { minX: xL, maxX: xR, minY: yT, maxY: yB }
  );
  const innerContours = capProj.innerContours;
  if (innerContours.length > 0) {
    ribLines = clipRibLinesAgainstHoles2D(ribLines, innerContours);
  }
  let cutoutAreaM2 = 0;
  let cutoutCount = 0;
  for (const rf of capFeatures) {
    if (rf.cutsHole) {
      cutoutAreaM2 += rf.cutoutAreaM2;
      cutoutCount++;
    }
  }

  const grossAreaM2 = computePolygonAreaMm2(polygon) / 1_000_000;
  const areaM2 = Math.max(0, grossAreaM2 - cutoutAreaM2);
  const bendCount = [topA, botA, leftA, rightA].filter((a) => a > 0).length;
  const limitCheck = evaluateReducerSheetLimit(
    widthMm,
    heightMm,
    sheetW,
    sheetL,
    settings.rollFormerLimitMm,
    ribLines.length > 0,
    ribSpanPerp
  );

  const dimensions: Dimension2D[] = [
    { axis: 'horizontal', start: 0, end: widthMm, anchor: 0, offset: -74, label: fmtMm(widthMm), tier: 'total', accent: 'sky' },
    { axis: 'horizontal', start: xL, end: xR, anchor: 0, offset: -36, label: `${endKey === 'c1' ? 'A' : 'C'}=${fmtMm(capWBase)}`, tier: 'segment' },
    { axis: 'vertical', start: 0, end: heightMm, anchor: 0, offset: -74, label: fmtMm(heightMm), tier: 'total', accent: 'sky' },
    { axis: 'vertical', start: yT, end: yB, anchor: 0, offset: -36, label: `${endKey === 'c1' ? 'B' : 'D'}=${fmtMm(capHBase)}`, tier: 'segment' },
    ...capProj.dimensions,
  ];

  return {
    id: `cap-${endKey}`,
    partCode,
    name: `Mảnh bịt ${END_LABELS[endKey]}`,
    subtitle: `${fmtMm(capWBase)} × ${fmtMm(capHBase)} mm`,
    isEndCap: true,
    endKey,
    bodyTopY: yT,
    bodyBottomY: yB,
    widthMm,
    heightMm,
    areaM2,
    ...(cutoutAreaM2 > 0 ? { cutoutAreaM2 } : {}),
    ...(cutoutCount > 0 ? { cutoutCount } : {}),
    bendCount,
    originX: 0,
    originY: 0,
    outerContour: contour,
    ...(innerContours.length > 0 ? { innerContours } : {}),
    faceHitZones,
    cutPolygon: polygon,
    zoneFills,
    bendLines: [],
    foldLines,
    ribLines,
    wallLabels: [
      {
        x: xL + capWBase * 0.5,
        y: yT + capHBase * 0.5 + 36,
        text: `BỊT ${END_LABELS[endKey].toUpperCase()}`,
        subtext: `${fmtMm(capWBase)} × ${fmtMm(capHBase)} mm`,
      },
    ],
    dimensions,
    callouts: [],
    centerLabelPos: { x: xL + capWBase * 0.5, y: yT + capHBase * 0.5 - 10 },
    limitCheck,
    viewingFaceNote: 'Nhìn từ mặt trong lòng côn (Mặt đánh dấu)',
  };
}

// ---------------------------------------------------------------------------
// 4. Master 2D Flat Pattern Document Builder for `Côn thu vuông - vuông`
// ---------------------------------------------------------------------------

export function buildReducerFlatPattern(
  config: ReducerConfig,
  workshopSettings: WorkshopSettings = DEFAULT_WORKSHOP_SETTINGS
): FlatPatternDocument {
  const { widthMm: sheetW, lengthMm: sheetL } = getActiveSheetDimensions(
    config.sheetMaterial,
    workshopSettings
  );
  const { pieces: topologies, classification, effectiveSplitMode } = resolveReducerPieces(config);
  const seams = resolveReducerSeams(config);
  const seamMap = new Map<CornerId, ReducerCornerSeam>(seams.map((s) => [s.cornerId, s]));
  const transitions = resolveWallTransitions(config);
  const bridgeCfg = toReducerFeatureBridgeConfig(config);
  const featureHost = createReducerFaceHostAdapter(config);
  const ribWorldZs = computeRibLayout(config.L, config.stiffenerRibs, workshopSettings.ribPitchMm).zPositionsMm;

  const halfL = config.L * 0.5;
  const stopC1 = getEndSeamStopMm(config.c1);
  const stopC2 = getEndSeamStopMm(config.c2);

  const builtPieces: FlatPatternPiece[] = topologies.map((topo) => {
    const walls = topo.walls;
    const isSingleWall = walls.length === 1;
    const profiles = walls.map((w) => computeWallProfileBreakdown(w, config, transitions));
    const L_dev = profiles[0].totalDevelopedLengthMm;

    // Align multi-wall pieces seamlessly along their straight internal 90° bend edges
    const wallXShifts: number[] = [];
    for (let i = 0; i < walls.length; i++) {
      if (i === 0) {
        wallXShifts.push(0);
      } else {
        const prevB = evalWallTransverseBoundsAtZ(walls[i - 1], 0, config, transitions);
        const curB = evalWallTransverseBoundsAtZ(walls[i], 0, config, transitions);
        wallXShifts.push(wallXShifts[i - 1] + prevB.uEnd - curB.uStart);
      }
    }

    const topX0: number[] = [];
    const topX1: number[] = [];
    const botX0: number[] = [];
    const botX1: number[] = [];
    for (let i = 0; i < walls.length; i++) {
      const bTop = evalWallTransverseBoundsAtZ(walls[i], -halfL, config, transitions);
      const bBot = evalWallTransverseBoundsAtZ(walls[i], halfL, config, transitions);
      const sh = wallXShifts[i];
      topX0.push(bTop.uStart + sh);
      topX1.push(bTop.uEnd + sh);
      botX0.push(bBot.uStart + sh);
      botX1.push(bBot.uEnd + sh);
    }

    const zoneFills: ZoneFill2D[] = [];
    const bendLines: Line2D[] = [];
    const foldLines: Line2D[] = [];
    const ribLines: Line2D[] = [];
    const wallLabels: WallRegionLabel2D[] = [];
    const callouts: Callout2D[] = [];

    // 1. Top edge (Kết nối 2 at Y = 0, extends upward along -Y)
    const topPts = buildEndFlangeEdgePointsLR(
      walls,
      topX0,
      topX1,
      0,
      -1,
      config.c2,
      zoneFills
    );
    const c2MaxAllow = getPieceEndAllowanceMm(config.c2, walls);
    if (c2MaxAllow > 0.05) {
      foldLines.push({ x1: topX0[0], y1: 0, x2: topX1[walls.length - 1], y2: 0 });
    }

    // 2. Right edge polyline (endCorner, from C2 Y=0 down to C1 Y=L_dev)
    const rightWallIdx = walls.length - 1;
    const rightWall = walls[rightWallIdx];
    const rightProf = profiles[rightWallIdx];
    const rightShift = wallXShifts[rightWallIdx];
    const rightEdgePoly: Point2D[] = rightProf.criticalZBreakpoints.map((z) => {
      const b = evalWallTransverseBoundsAtZ(rightWall, z, config, transitions);
      return { x: b.uEnd + rightShift, y: worldZToUnfoldedV(z, rightProf, config.L) };
    });
    const rightSeam = seamMap.get(topo.endCorner)!;
    const rightPts = buildSlantedSideSeamPoints({
      edgePts: rightEdgePoly,
      seam: rightSeam,
      wall: rightWall,
      stopStartMm: stopC2,
      stopEndMm: stopC1,
      zoneFills,
      foldLines,
    });

    // 3. Bottom edge (Kết nối 1 at Y = L_dev, extends downward along +Y; reversed for clockwise!)
    const botPtsLR = buildEndFlangeEdgePointsLR(
      walls,
      botX0,
      botX1,
      L_dev,
      1,
      config.c1,
      zoneFills
    );
    const botPtsRL = [...botPtsLR].reverse();
    const c1MaxAllow = getPieceEndAllowanceMm(config.c1, walls);
    if (c1MaxAllow > 0.05) {
      foldLines.push({ x1: botX0[0], y1: L_dev, x2: botX1[walls.length - 1], y2: L_dev });
    }

    // 4. Left edge polyline (startCorner, from C1 Y=L_dev up to C2 Y=0 for clockwise!)
    const leftWall = walls[0];
    const leftProf = profiles[0];
    const leftShift = wallXShifts[0];
    const leftEdgePolyBottomUp: Point2D[] = [...leftProf.criticalZBreakpoints]
      .reverse()
      .map((z) => {
        const b = evalWallTransverseBoundsAtZ(leftWall, z, config, transitions);
        return { x: b.uStart + leftShift, y: worldZToUnfoldedV(z, leftProf, config.L) };
      });
    const leftSeam = seamMap.get(topo.startCorner)!;
    const leftPts = buildSlantedSideSeamPoints({
      edgePts: leftEdgePolyBottomUp,
      seam: leftSeam,
      wall: leftWall,
      stopStartMm: stopC1,
      stopEndMm: stopC2,
      zoneFills,
      foldLines,
    });

    const rawAllPts: TaggedPoint2D[] = [...topPts, ...rightPts, ...botPtsRL, ...leftPts];

    // Internal 90° vertical bend lines for multi-wall L-piece and U-piece
    let bendCount = Math.max(0, walls.length - 1);
    for (let i = 1; i < walls.length; i++) {
      bendLines.push({
        x1: topX0[i],
        y1: 0,
        x2: botX0[i],
        y2: L_dev,
        label: `Chấn 90° (${CORNER_SHORT_LABELS[topo.bendCorners[i - 1]]})`,
      });
    }

    // Horizontal `Mặt chuyển vuông` transition bend lines (single sloped wall with active collars)
    if (isSingleWall && !leftProf.isFlat) {
      const deg = Math.abs((leftProf.alphaRad * 180) / Math.PI);
      if (leftProf.collarC2Mm > 0.5) {
        const b2 = evalWallTransverseBoundsAtZ(leftWall, leftProf.z2Bend, config, transitions);
        const y2 = leftProf.collarC2Mm;
        bendLines.push({
          x1: b2.uStart + leftShift,
          y1: y2,
          x2: b2.uEnd + leftShift,
          y2,
          label: `Chuyển vuông ${deg.toFixed(1)}°`,
        });
        callouts.push({
          x: (b2.uStart + b2.uEnd) * 0.5 + leftShift,
          y: y2 - 10,
          text: `Chấn chuyển vuông ${deg.toFixed(1)}° (Kết nối 2: ${fmtMm(leftProf.collarC2Mm)} mm)`,
          align: 'middle',
          tone: 'emerald',
        });
        bendCount++;
      }
      if (leftProf.collarC1Mm > 0.5) {
        const b1 = evalWallTransverseBoundsAtZ(leftWall, leftProf.z1Bend, config, transitions);
        const y1 = leftProf.collarC2Mm + leftProf.slantLengthMm;
        bendLines.push({
          x1: b1.uStart + leftShift,
          y1,
          x2: b1.uEnd + leftShift,
          y2: y1,
          label: `Chuyển vuông ${deg.toFixed(1)}°`,
        });
        callouts.push({
          x: (b1.uStart + b1.uEnd) * 0.5 + leftShift,
          y: y1 + 22,
          text: `Chấn chuyển vuông ${deg.toFixed(1)}° (Kết nối 1: ${fmtMm(leftProf.collarC1Mm)} mm)`,
          align: 'middle',
          tone: 'emerald',
        });
        bendCount++;
      }
    }

    // Parallel stiffener ribs (horizontal lines strictly parallel to Kết nối 1 & Kết nối 2!)
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const p = profiles[i];
      const sh = wallXShifts[i];
      for (const rz of ribWorldZs) {
        // Skip ribs too close to transition bend lines
        if (!p.isFlat && p.collarC2Mm > 0.5 && Math.abs(rz - p.z2Bend) < 18) continue;
        if (!p.isFlat && p.collarC1Mm > 0.5 && Math.abs(rz - p.z1Bend) < 18) continue;
        const y = worldZToUnfoldedV(rz, p, config.L);
        const b = evalWallTransverseBoundsAtZ(w, rz, config, transitions);
        const pad = Math.min(22, b.width * 0.14);
        if (b.width - pad * 2 >= 24) {
          ribLines.push({
            x1: b.uStart + sh + pad,
            y1: y,
            x2: b.uEnd + sh - pad,
            y2: y,
          });
        }
      }

      // Per-wall watermark label
      const midZ = (p.z1Bend + p.z2Bend) * 0.5;
      const bMid = evalWallTransverseBoundsAtZ(w, midZ, config, transitions);
      const yMid = worldZToUnfoldedV(midZ, p, config.L);
      wallLabels.push({
        x: (bMid.uStart + bMid.uEnd) * 0.5 + sh,
        y: yMid + (isSingleWall ? 34 : 0),
        text: WALL_LABELS[w].toUpperCase(),
        subtext: `${fmtMm(botX1[i] - botX0[i])}→${fmtMm(topX1[i] - topX0[i])}`,
      });
    }

    // Normalize piece coordinates so minX = 0, minY = 0
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of rawAllPts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }

    const shiftX = -minX;
    const shiftY = -minY;
    const widthMm = Number((maxX - minX).toFixed(2));
    const heightMm = Number((maxY - minY).toFixed(2));

    const shiftedPts = rawAllPts.map((p) => ({ ...p, x: p.x + shiftX, y: p.y + shiftY }));
    const shiftLine = (l: Line2D): Line2D => ({
      ...l,
      x1: l.x1 + shiftX,
      y1: l.y1 + shiftY,
      x2: l.x2 + shiftX,
      y2: l.y2 + shiftY,
    });

    const { contour, polygon } = buildEditableContour(`piece-${topo.id}`, shiftedPts);
    const shiftedZones = zoneFills.map((z) => ({
      ...z,
      points: z.points.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY })),
    }));
    const shiftedBends = bendLines.map(shiftLine);
    const shiftedFolds = foldLines.map(shiftLine);
    const shiftedRibs = ribLines.map(shiftLine);
    const shiftedWallLabels = wallLabels.map((wl) => ({
      ...wl,
      x: wl.x + shiftX,
      y: wl.y + shiftY,
    }));
    const shiftedCallouts = callouts.map((c) => ({ ...c, x: c.x + shiftX, y: c.y + shiftY }));

    // Dimensions (total + segment breakdown -> exported to DXF layer DIM cleanly!)
    const dimensions: Dimension2D[] = [
      {
        axis: 'horizontal',
        start: 0,
        end: widthMm,
        anchor: 0,
        offset: -86,
        label: fmtMm(widthMm),
        tier: 'total',
        accent: 'sky',
      },
      {
        axis: 'vertical',
        start: 0,
        end: heightMm,
        anchor: 0,
        offset: -86,
        label: fmtMm(heightMm),
        tier: 'total',
        accent: 'sky',
      },
    ];

    // Segment dimensions for top (C2) widths & bottom (C1) widths
    for (let i = 0; i < walls.length; i++) {
      const wTop = topX1[i] - topX0[i];
      if (wTop >= 10) {
        dimensions.push({
          axis: 'horizontal',
          start: topX0[i] + shiftX,
          end: topX1[i] + shiftX,
          anchor: 0,
          offset: -42,
          label: fmtMm(wTop),
          tier: 'segment',
        });
      }
      const wBot = botX1[i] - botX0[i];
      if (wBot >= 10 && Math.abs(wBot - wTop) > 0.5) {
        dimensions.push({
          axis: 'horizontal',
          start: botX0[i] + shiftX,
          end: botX1[i] + shiftX,
          anchor: heightMm,
          offset: 42,
          label: fmtMm(wBot),
          tier: 'segment',
        });
      }
    }

    // Vertical segment dimensions: C2 flange + Collar2 + Slant Body + Collar1 + C1 flange
    const bodyTopY = shiftY;
    const bodyBotY = L_dev + shiftY;
    if (c2MaxAllow > 0.5) {
      dimensions.push({
        axis: 'vertical',
        start: 0,
        end: bodyTopY,
        anchor: 0,
        offset: -42,
        label: `+${fmtMm(c2MaxAllow)}`,
        tier: 'segment',
        accent: 'amber',
      });
    }
    if (isSingleWall && !leftProf.isFlat && (leftProf.collarC2Mm > 0.5 || leftProf.collarC1Mm > 0.5)) {
      let curY = bodyTopY;
      if (leftProf.collarC2Mm > 0.5) {
        dimensions.push({
          axis: 'vertical',
          start: curY,
          end: curY + leftProf.collarC2Mm,
          anchor: 0,
          offset: -42,
          label: fmtMm(leftProf.collarC2Mm),
          tier: 'segment',
        });
        curY += leftProf.collarC2Mm;
      }
      dimensions.push({
        axis: 'vertical',
        start: curY,
        end: curY + leftProf.slantLengthMm,
        anchor: 0,
        offset: -42,
        label: fmtMm(leftProf.slantLengthMm),
        tier: 'segment',
      });
      curY += leftProf.slantLengthMm;
      if (leftProf.collarC1Mm > 0.5) {
        dimensions.push({
          axis: 'vertical',
          start: curY,
          end: curY + leftProf.collarC1Mm,
          anchor: 0,
          offset: -42,
          label: fmtMm(leftProf.collarC1Mm),
          tier: 'segment',
        });
      }
    } else {
      dimensions.push({
        axis: 'vertical',
        start: bodyTopY,
        end: bodyBotY,
        anchor: 0,
        offset: -42,
        label: fmtMm(L_dev),
        tier: 'segment',
      });
    }
    if (c1MaxAllow > 0.5) {
      dimensions.push({
        axis: 'vertical',
        start: bodyBotY,
        end: heightMm,
        anchor: 0,
        offset: -42,
        label: `+${fmtMm(c1MaxAllow)}`,
        tier: 'segment',
        accent: 'amber',
      });
    }

    // Phase 8 selective 2D cutout projection, trapezoidal horizontal edge dims, rib clipping, & S Phôi deduction
    const innerContours: EditableContour2D[] = [];
    const faceHitZones: FaceHitZone2D[] = [];
    let cutoutAreaM2 = 0;
    let cutoutCount = 0;

    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const p = profiles[i];
      const sh = wallXShifts[i];
      const wallMinX = Math.min(topX0[i], botX0[i]) + shiftX;
      const wallMaxX = Math.max(topX1[i], botX1[i]) + shiftX;
      faceHitZones.push({
        face: w,
        x: wallMinX,
        y: bodyTopY,
        w: Math.max(1, wallMaxX - wallMinX),
        h: Math.max(1, bodyBotY - bodyTopY),
      });

      const wallFeatures = resolveFeaturesForFace(bridgeCfg, w, featureHost);
      if (wallFeatures.length > 0) {
        const proj = projectFaceHolesToPiece2D(
          wallFeatures,
          (lx, lz) => ({
            x: lx + sh + shiftX,
            y: lz + L_dev * 0.5 + shiftY,
          }),
          { minX: wallMinX, maxX: wallMaxX, minY: bodyTopY, maxY: bodyBotY },
          (pieceY: number) => {
            const v = Math.max(0, Math.min(L_dev, pieceY - shiftY));
            const wz = unfoldedVToWorldZ(v, p, config.L);
            const b = evalWallTransverseBoundsAtZ(w, wz, config, transitions);
            return { minX: b.uStart + sh + shiftX, maxX: b.uEnd + sh + shiftX };
          }
        );
        // P1-9: Scale opposite-face tie_rod 2D drag along Z by primary/current L_dev ratio
        // so dragging on a sloped or flat opposite wall tracks the cursor 1:1 with zero drift!
        for (let ci = 0; ci < proj.innerContours.length; ci++) {
          const ic = proj.innerContours[ci];
          const rf = wallFeatures[ci];
          if (
            rf &&
            rf.featureCategory === 'tie_rod' &&
            rf.isOppositeProjection &&
            ic.faceUnitZ &&
            (rf.item.face === 'top' ||
              rf.item.face === 'bottom' ||
              rf.item.face === 'left' ||
              rf.item.face === 'right')
          ) {
            const ownerProf = computeWallProfileBreakdown(rf.item.face, config, transitions);
            const zScale = ownerProf.totalDevelopedLengthMm / Math.max(1, p.totalDevelopedLengthMm);
            if (Math.abs(zScale - 1) > 1e-4) {
              ic.faceUnitZ = {
                x: Math.round(ic.faceUnitZ.x * zScale * 1000) / 1000,
                y: Math.round(ic.faceUnitZ.y * zScale * 1000) / 1000,
              };
            }
          }
        }
        innerContours.push(...proj.innerContours);
        dimensions.push(...proj.dimensions);
        for (const rf of wallFeatures) {
          if (rf.cutsHole) {
            cutoutAreaM2 += rf.cutoutAreaM2;
            cutoutCount++;
          }
        }
      }
    }

    const clippedRibs =
      innerContours.length > 0
        ? clipRibLinesAgainstHoles2D(shiftedRibs, innerContours)
        : shiftedRibs;

    const leftAllowInfo = getWallSeamAllowance(leftSeam, leftWall);
    const rightAllowInfo = getWallSeamAllowance(rightSeam, rightWall);
    const subtitle = `${walls.map((w) => WALL_LABELS[w]).join(' + ')} • ${leftAllowInfo.label} / ${rightAllowInfo.label}`;

    // P1-9: Exact slanted seam hit polygons following tapered/stepped reducer side edges
    const buildSeamHitPoly = (
      edgePolyline: readonly Point2D[],
      inwardSignX: 1 | -1,
      seamAllowMm: number
    ): Point2D[] => {
      if (edgePolyline.length < 2) return [];
      const outBand = Math.max(18, seamAllowMm + 4);
      const inBand = 16;
      const outerSide = edgePolyline.map((pt) => ({
        x: Math.round((pt.x + shiftX - inwardSignX * outBand) * 100) / 100,
        y: Math.round((pt.y + shiftY) * 100) / 100,
      }));
      const innerSide = [...edgePolyline].reverse().map((pt) => ({
        x: Math.round((pt.x + shiftX + inwardSignX * inBand) * 100) / 100,
        y: Math.round((pt.y + shiftY) * 100) / 100,
      }));
      return [...outerSide, ...innerSide];
    };
    const leftSeamHitPolygon = buildSeamHitPoly(
      [...leftEdgePolyBottomUp].reverse(),
      1,
      leftAllowInfo.allowance
    );
    const rightSeamHitPolygon = buildSeamHitPoly(rightEdgePoly, -1, rightAllowInfo.allowance);

    const grossAreaM2 = computePolygonAreaMm2(polygon) / 1_000_000;
    const areaM2 = Math.max(0, grossAreaM2 - cutoutAreaM2);
    const limitCheck = evaluateReducerSheetLimit(
      widthMm,
      heightMm,
      sheetW,
      sheetL,
      workshopSettings.rollFormerLimitMm,
      clippedRibs.length > 0,
      heightMm
    );

    const centerX =
      isSingleWall
        ? (topX0[0] + topX1[0] + botX0[0] + botX1[0]) * 0.25 + shiftX
        : widthMm * 0.5;
    const centerY = (bodyTopY + bodyBotY) * 0.5 - (isSingleWall ? 8 : 0);

    return {
      id: topo.id,
      partCode: topo.partCode,
      name: topo.name,
      subtitle,
      isEndCap: false,
      leftCornerId: topo.startCorner,
      rightCornerId: topo.endCorner,
      leftSeamHitPolygon,
      rightSeamHitPolygon,
      bodyTopY,
      bodyBottomY: bodyBotY,
      widthMm,
      heightMm,
      areaM2,
      ...(cutoutAreaM2 > 0 ? { cutoutAreaM2 } : {}),
      ...(cutoutCount > 0 ? { cutoutCount } : {}),
      bendCount,
      originX: 0,
      originY: 0,
      outerContour: contour,
      ...(innerContours.length > 0 ? { innerContours } : {}),
      faceHitZones,
      cutPolygon: polygon,
      zoneFills: shiftedZones,
      bendLines: shiftedBends,
      foldLines: shiftedFolds,
      ribLines: clippedRibs,
      wallLabels: shiftedWallLabels,
      dimensions,
      callouts: shiftedCallouts,
      centerLabelPos: { x: centerX, y: centerY },
      limitCheck,
      viewingFaceNote: 'Nhìn từ mặt trong lòng côn (Mặt đánh dấu)',
    };
  });

  // Optional detached End Cap pieces when Kết nối 1 or Kết nối 2 uses Đầu bịt kín
  if (config.c1.type === 'end_cap') {
    builtPieces.push(
      buildReducerEndCapPiece(
        'c1',
        indexToPartCode(builtPieces.length),
        config.A,
        config.B,
        config.c1,
        config,
        bridgeCfg,
        featureHost,
        sheetW,
        sheetL,
        workshopSettings
      )
    );
  }
  if (config.c2.type === 'end_cap') {
    builtPieces.push(
      buildReducerEndCapPiece(
        'c2',
        indexToPartCode(builtPieces.length),
        config.C,
        config.D,
        config.c2,
        config,
        bridgeCfg,
        featureHost,
        sheetW,
        sheetL,
        workshopSettings
      )
    );
  }

  // Pack pieces cleanly onto 2D nesting canvas (2 columns per row, generous dimension gutters)
  const gapX = 240;
  const gapY = 250;
  const cols = builtPieces.length <= 2 ? builtPieces.length : 2;
  let cursorY = 0;
  let globalMaxX = 0;
  let globalMaxY = 0;

  for (let rowStart = 0; rowStart < builtPieces.length; rowStart += cols) {
    const row = builtPieces.slice(rowStart, rowStart + cols);
    let cursorX = 0;
    let rowMaxH = 0;
    for (const p of row) {
      p.originX = cursorX;
      p.originY = cursorY;
      cursorX += p.widthMm + gapX;
      if (p.heightMm > rowMaxH) rowMaxH = p.heightMm;
      if (p.originX + p.widthMm > globalMaxX) globalMaxX = p.originX + p.widthMm;
      if (p.originY + p.heightMm > globalMaxY) globalMaxY = p.originY + p.heightMm;
    }
    cursorY += rowMaxH + gapY;
  }

  const totalAreaM2 = builtPieces.reduce((s, p) => s + p.areaM2, 0);
  const totalCutoutAreaM2 = builtPieces.reduce((s, p) => s + (p.cutoutAreaM2 ?? 0), 0);
  const c1Short = END_CONNECTION_SHORT_LABELS[config.c1.type];
  const c2Short = END_CONNECTION_SHORT_LABELS[config.c2.type];
  const endSummary =
    c1Short === c2Short ? `2× ${c1Short}` : `Kết nối 1: ${c1Short} • Kết nối 2: ${c2Short}`;

  return {
    title: `Bản vẽ trải phẳng — Côn thu vuông - vuông ${config.A}×${config.B} → ${config.C}×${config.D} • L${config.L}`,
    specSummary: `${classification.shortLabel} • ${REDUCER_SPLIT_LABELS[effectiveSplitMode]} • ${endSummary}${
      totalCutoutAreaM2 > 0 ? ` • Đã trừ lỗ −${totalCutoutAreaM2.toFixed(3)} m²` : ''
    }`,
    materialLabel: SHEET_MATERIAL_LABELS[config.sheetMaterial],
    thicknessMm: config.thickness,
    sheetWidthMm: sheetW,
    sheetLengthMm: sheetL,
    rollFormerLimitMm: workshopSettings.rollFormerLimitMm,
    ribPitchMm: workshopSettings.ribPitchMm,
    totalAreaM2,
    totalCutoutAreaM2: totalCutoutAreaM2 > 0 ? totalCutoutAreaM2 : undefined,
    pieces: builtPieces,
    bounds: {
      minX: -140,
      minY: -150,
      maxX: globalMaxX + 140,
      maxY: globalMaxY + 140,
      width: globalMaxX + 280,
      height: globalMaxY + 290,
    },
    exportFileName: `ConThu_${config.A}x${config.B}_${config.C}x${config.D}_L${config.L}`,
  };
}
