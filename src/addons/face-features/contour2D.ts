import type {
  CutoutPrimitive2D,
  Dimension2D,
  EditableContour2D,
  EditableSegment2D,
  EditableVertex2D,
  Line2D,
  Point2D,
} from '../../core/types/flatPattern2d';
import type { ResolvedFaceFeature } from './types';

function round3(v: number): number {
  return Number(v.toFixed(3));
}

function fmtMm(v: number): string {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
}

/**
 * Converts an EditableContour2D (including analytic round & oval cutouts with true SVG arcs)
 * into a crisp SVG path `d` attribute string for both 2D Viewer and Print/PDF.
 */
export function editableContourToSvgPath(contour: EditableContour2D): string {
  const prim = contour.cutoutPrimitive;
  if (prim) {
    if (prim.kind === 'round' && prim.diameterMm && prim.diameterMm > 0) {
      const r = prim.diameterMm * 0.5;
      const xL = round3(prim.cx - r);
      const xR = round3(prim.cx + r);
      const cy = round3(prim.cy);
      const rr = round3(r);
      return `M ${xL} ${cy} A ${rr} ${rr} 0 1 1 ${xR} ${cy} A ${rr} ${rr} 0 1 1 ${xL} ${cy} Z`;
    }
    if (
      prim.kind === 'oval' &&
      prim.ovalBMm &&
      prim.ovalStraightSMm !== undefined &&
      prim.ovalStraightSMm > 0.05
    ) {
      const r = prim.ovalBMm * 0.5;
      const halfS = prim.ovalStraightSMm * 0.5;
      const ux = prim.majorDirX ?? 0;
      const uy = prim.majorDirY ?? 1;
      const vx = -uy;
      const vy = ux;
      const p0x = round3(prim.cx + halfS * ux - r * vx);
      const p0y = round3(prim.cy + halfS * uy - r * vy);
      const p1x = round3(prim.cx + halfS * ux + r * vx);
      const p1y = round3(prim.cy + halfS * uy + r * vy);
      const p2x = round3(prim.cx - halfS * ux + r * vx);
      const p2y = round3(prim.cy - halfS * uy + r * vy);
      const p3x = round3(prim.cx - halfS * ux - r * vx);
      const p3y = round3(prim.cy - halfS * uy - r * vy);
      const rr = round3(r);
      return `M ${p0x} ${p0y} A ${rr} ${rr} 0 0 1 ${p1x} ${p1y} L ${p2x} ${p2y} A ${rr} ${rr} 0 0 1 ${p3x} ${p3y} Z`;
    }
  }

  const pts = contour.vertices;
  if (pts.length === 0) return '';
  return `M ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`;
}

export interface ProjectedFaceHoles2D {
  innerContours: EditableContour2D[];
  dimensions: Dimension2D[];
}

/**
 * Projects resolved cutouts on ONE duct face into piece-local 2D coordinates (SVG Y-down)
 * using the face's exact `toPiece2D(lx, lz)` transform — works identically for:
 * - Linear body pieces (`buildLinearBodyFlatPiece`)
 * - Detached end caps (`buildDetachedEndCapFlatPiece`)
 * - Free-merge arbitrary rotated spanning-tree nets (`buildMergedTreeFlatPiece`)
 */
export function projectFaceHolesToPiece2D(
  features: readonly ResolvedFaceFeature[],
  toPiece2D: (lx: number, lz: number) => Point2D,
  faceBoundsPiece2D: { minX: number; maxX: number; minY: number; maxY: number },
  evalXBoundsAtY?: (pieceY: number) => { minX: number; maxX: number }
): ProjectedFaceHoles2D {
  const innerContours: EditableContour2D[] = [];
  const dimensions: Dimension2D[] = [];
  if (features.length === 0) return { innerContours, dimensions };

  // Measure face local unit axes in piece-local 2D space
  const o0 = toPiece2D(0, 0);
  const oX = toPiece2D(1, 0);
  const oZ = toPiece2D(0, 1);
  const uxRaw = { x: oX.x - o0.x, y: oX.y - o0.y };
  const uzRaw = { x: oZ.x - o0.x, y: oZ.y - o0.y };
  const uxLen = Math.hypot(uxRaw.x, uxRaw.y) || 1;
  const uzLen = Math.hypot(uzRaw.x, uzRaw.y) || 1;
  const unitX = { x: uxRaw.x / uxLen, y: uxRaw.y / uxLen };
  const unitZ = { x: uzRaw.x / uzLen, y: uzRaw.y / uzLen };

  const faceH2D = faceBoundsPiece2D.maxY - faceBoundsPiece2D.minY;

  const seenRowDimY = new Set<number>();
  const seenColDimX = new Set<number>();

  for (const rf of features) {
    const feat = rf.item;
    const cat = rf.featureCategory;
    const isRefOnly = !rf.cutsHole;
    const uniqueKey = rf.virtualId ?? feat.id;
    const cid = isRefOnly ? `ref-${uniqueKey}` : `hole-${uniqueKey}`;
    const c = toPiece2D(rf.centerX, rf.centerZ);
    const hasWarning = rf.warnings.length > 0;

    let contour: EditableContour2D;
    let bboxMinX: number;
    let bboxMaxX: number;
    let bboxMinY: number;
    let bboxMaxY: number;

    const isRectShape =
      isRefOnly ||
      cat === 'inspection_hatch' ||
      cat === 'access_door' ||
      (cat === 'hole_collar' && feat.holeType === 'rect');
    const isRoundShape =
      !isRectShape &&
      (cat === 'tie_rod' ||
        cat === 'threaded_nipple' ||
        feat.holeType === 'round' ||
        rf.ovalStraightSMm <= 0.05);

    if (isRectShape) {
      const rotRad = rf.rotationRad ?? 0;
      const hasRot = Math.abs(rotRad) > 1e-4;
      const unrotW = rf.unrotatedSpanX ?? rf.holeSpanX;
      const unrotH = rf.unrotatedSpanZ ?? rf.holeSpanZ;
      const hx = (hasRot ? unrotW : rf.holeSpanX) * 0.5;
      const hz = (hasRot ? unrotH : rf.holeSpanZ) * 0.5;
      const ca = Math.cos(rotRad);
      const sa = Math.sin(rotRad);
      const cornersRaw = hasRot
        ? [
            toPiece2D(rf.centerX + (-hx) * ca - (-hz) * sa, rf.centerZ + (-hx) * sa + (-hz) * ca),
            toPiece2D(rf.centerX + hx * ca - (-hz) * sa, rf.centerZ + hx * sa + (-hz) * ca),
            toPiece2D(rf.centerX + hx * ca - hz * sa, rf.centerZ + hx * sa + hz * ca),
            toPiece2D(rf.centerX + (-hx) * ca - hz * sa, rf.centerZ + (-hx) * sa + hz * ca),
          ]
        : [
            toPiece2D(rf.centerX - hx, rf.centerZ - hz),
            toPiece2D(rf.centerX + hx, rf.centerZ - hz),
            toPiece2D(rf.centerX + hx, rf.centerZ + hz),
            toPiece2D(rf.centerX - hx, rf.centerZ + hz),
          ];
      bboxMinX = Math.min(...cornersRaw.map((p) => p.x));
      bboxMaxX = Math.max(...cornersRaw.map((p) => p.x));
      bboxMinY = Math.min(...cornersRaw.map((p) => p.y));
      bboxMaxY = Math.max(...cornersRaw.map((p) => p.y));

      const rectPts: Point2D[] = hasRot
        ? cornersRaw.map((p) => ({ x: round3(p.x), y: round3(p.y) }))
        : [
            { x: round3(bboxMinX), y: round3(bboxMinY) },
            { x: round3(bboxMaxX), y: round3(bboxMinY) },
            { x: round3(bboxMaxX), y: round3(bboxMaxY) },
            { x: round3(bboxMinX), y: round3(bboxMaxY) },
          ];
      const vertices: EditableVertex2D[] = rectPts.map((p, i) => ({
        id: `${cid}-v${i}`,
        x: p.x,
        y: p.y,
        tag: 'cutout_corner',
      }));
      const segments: EditableSegment2D[] = vertices.map((_, i) => ({
        id: `${cid}-s${i}`,
        fromIndex: i,
        toIndex: (i + 1) % vertices.length,
        kind: 'line',
        feature: 'cut',
      }));
      const w2d = round3(bboxMaxX - bboxMinX);
      const h2d = round3(bboxMaxY - bboxMinY);
      let axisXDirX: number | undefined;
      let axisXDirY: number | undefined;
      if (hasRot) {
        const axVecX = cornersRaw[1].x - cornersRaw[0].x;
        const axVecY = cornersRaw[1].y - cornersRaw[0].y;
        const axLen = Math.hypot(axVecX, axVecY) || 1;
        axisXDirX = round3(axVecX / axLen);
        axisXDirY = round3(axVecY / axLen);
      }
      const dispW = hasRot ? round3(unrotW) : w2d;
      const dispH = hasRot ? round3(unrotH) : h2d;
      const vSpecLbl = (feat.stiffenerVSpec ?? 'V30x30').replace('x', '×');
      const rectLabel = isRefOnly
        ? cat === 'inner_v_stiffener'
          ? `V trong ${vSpecLbl}`
          : cat === 'outer_v_frame'
            ? `Khung ${vSpecLbl}`
            : `Tai ${feat.lugStyle === 'u_bracket' ? 'U' : 'V'}`
        : cat === 'inspection_hatch'
          ? `Nắp ${fmtMm(dispW)}×${fmtMm(dispH)}`
          : cat === 'access_door'
            ? `Cửa ${feat.accessDoorVariant === 'ei_fire' ? 'EI' : 'Tôn'}`
            : `${fmtMm(dispW)}×${fmtMm(dispH)}`;
      contour = {
        id: cid,
        closed: true,
        featureId: feat.id,
        label: rectLabel,
        hasWarning,
        isReferenceOnly: isRefOnly,
        vertices,
        segments,
        cutoutPrimitive: {
          kind: 'rect',
          cx: round3(c.x),
          cy: round3(c.y),
          widthMm: w2d,
          heightMm: h2d,
          ...(hasRot
            ? {
                axisXDirX,
                axisXDirY,
                unrotatedWidthMm: round3(unrotW),
                unrotatedHeightMm: round3(unrotH),
              }
            : {}),
        },
      };
    } else if (isRoundShape) {
      const diam =
        cat === 'tie_rod' || cat === 'threaded_nipple' || feat.holeType === 'round'
          ? rf.holeDiameterMm
          : rf.ovalHoleBMm;
      const r = diam * 0.5;
      bboxMinX = c.x - r;
      bboxMaxX = c.x + r;
      bboxMinY = c.y - r;
      bboxMaxY = c.y + r;

      // Exact 2-vertex closed circle with bulge = -1 in SVG Y-down (maps to bulge = +1 in CAD Y-up!)
      const vertices: EditableVertex2D[] = [
        { id: `${cid}-v0`, x: round3(c.x - r), y: round3(c.y), tag: 'cutout_arc', bulge: -1 },
        { id: `${cid}-v1`, x: round3(c.x + r), y: round3(c.y), tag: 'cutout_arc', bulge: -1 },
      ];
      const segments: EditableSegment2D[] = [
        { id: `${cid}-s0`, fromIndex: 0, toIndex: 1, kind: 'arc', feature: 'cut' },
        { id: `${cid}-s1`, fromIndex: 1, toIndex: 0, kind: 'arc', feature: 'cut' },
      ];
      contour = {
        id: cid,
        closed: true,
        featureId: feat.id,
        label:
          cat === 'threaded_nipple'
            ? `Ren Ø${fmtMm(diam)}`
            : cat === 'tie_rod'
              ? `Ø${fmtMm(diam)}`
              : `Ø${fmtMm(diam)}`,
        hasWarning,
        vertices,
        segments,
        cutoutPrimitive: {
          kind: 'round',
          cx: round3(c.x),
          cy: round3(c.y),
          widthMm: round3(diam),
          heightMm: round3(diam),
          diameterMm: round3(diam),
        },
      };
    } else {
      // Flat Oval (Type 1: 2 semicircles + 2 parallel straight segments)
      const majorDir = rf.ovalMajorLocalAxis === 'x' ? unitX : unitZ;
      const perpDir = { x: -majorDir.y, y: majorDir.x };
      const r = rf.ovalHoleBMm * 0.5;
      const halfS = rf.ovalStraightSMm * 0.5;

      const p0: Point2D = {
        x: round3(c.x + halfS * majorDir.x - r * perpDir.x),
        y: round3(c.y + halfS * majorDir.y - r * perpDir.y),
      };
      const p1: Point2D = {
        x: round3(c.x + halfS * majorDir.x + r * perpDir.x),
        y: round3(c.y + halfS * majorDir.y + r * perpDir.y),
      };
      const p2: Point2D = {
        x: round3(c.x - halfS * majorDir.x + r * perpDir.x),
        y: round3(c.y - halfS * majorDir.y + r * perpDir.y),
      };
      const p3: Point2D = {
        x: round3(c.x - halfS * majorDir.x - r * perpDir.x),
        y: round3(c.y - halfS * majorDir.y - r * perpDir.y),
      };

      const extX = Math.abs(majorDir.x) * halfS + r;
      const extY = Math.abs(majorDir.y) * halfS + r;
      bboxMinX = c.x - extX;
      bboxMaxX = c.x + extX;
      bboxMinY = c.y - extY;
      bboxMaxY = c.y + extY;

      // Exact 4-vertex closed stadium: arcs on P0->P1 and P2->P3 (bulge -1 in SVG Y-down => +1 in CAD Y-up!)
      const vertices: EditableVertex2D[] = [
        { id: `${cid}-v0`, x: p0.x, y: p0.y, tag: 'cutout_arc', bulge: -1 },
        { id: `${cid}-v1`, x: p1.x, y: p1.y, tag: 'cutout_arc', bulge: 0 },
        { id: `${cid}-v2`, x: p2.x, y: p2.y, tag: 'cutout_arc', bulge: -1 },
        { id: `${cid}-v3`, x: p3.x, y: p3.y, tag: 'cutout_arc', bulge: 0 },
      ];
      const segments: EditableSegment2D[] = [
        { id: `${cid}-s0`, fromIndex: 0, toIndex: 1, kind: 'arc', feature: 'cut' },
        { id: `${cid}-s1`, fromIndex: 1, toIndex: 2, kind: 'line', feature: 'cut' },
        { id: `${cid}-s2`, fromIndex: 2, toIndex: 3, kind: 'arc', feature: 'cut' },
        { id: `${cid}-s3`, fromIndex: 3, toIndex: 0, kind: 'line', feature: 'cut' },
      ];
      contour = {
        id: cid,
        closed: true,
        featureId: feat.id,
        label: `${fmtMm(rf.ovalHoleBMm)}×${fmtMm(rf.ovalHoleAMm)}`,
        hasWarning,
        vertices,
        segments,
        cutoutPrimitive: {
          kind: 'oval',
          cx: round3(c.x),
          cy: round3(c.y),
          widthMm: round3(bboxMaxX - bboxMinX),
          heightMm: round3(bboxMaxY - bboxMinY),
          ovalBMm: round3(rf.ovalHoleBMm),
          ovalAMm: round3(rf.ovalHoleAMm),
          ovalStraightSMm: round3(rf.ovalStraightSMm),
          majorDirX: round3(majorDir.x),
          majorDirY: round3(majorDir.y),
        },
      };
    }

    // Flip faceUnitX for opposite-face tie_rod projections so dragging either hole on 2D moves BOTH in exact pointer direction!
    const xSign = rf.isOppositeProjection ? -1 : 1;
    contour.faceUnitX = { x: round3(unitX.x * xSign), y: round3(unitX.y * xSign) };
    contour.faceUnitZ = { x: round3(unitZ.x), y: round3(unitZ.y) };
    innerContours.push(contour);

    // Non-cutout reference accessories (Tai treo, Thanh V trong, plain Khung V ngoài) MUST NEVER emit dimensions into 2D/DXF!
    if (isRefOnly) continue;

    // Emit clean, non-cluttered hole size & edge-position dimensions (tier: 'hole')
    const wSpan = bboxMaxX - bboxMinX;
    const hSpan = bboxMaxY - bboxMinY;
    const localXBounds = evalXBoundsAtY
      ? (() => {
          const bTop = evalXBoundsAtY(bboxMinY);
          const bMid = evalXBoundsAtY(c.y);
          const bBot = evalXBoundsAtY(bboxMaxY);
          return {
            minX: Math.max(bTop.minX, bMid.minX, bBot.minX),
            maxX: Math.min(bTop.maxX, bMid.maxX, bBot.maxX),
          };
        })()
      : { minX: faceBoundsPiece2D.minX, maxX: faceBoundsPiece2D.maxX };
    const localFaceW2D = localXBounds.maxX - localXBounds.minX;
    const roomAbove = bboxMinY - faceBoundsPiece2D.minY;
    const roomBelow = faceBoundsPiece2D.maxY - bboxMaxY;
    const roomLeft = bboxMinX - localXBounds.minX;
    const roomRight = localXBounds.maxX - bboxMaxX;

    // For rotated rectangular cutouts (e.g. Cửa thăm xoay 45°), emit TRUE unrotated W × H so
    // neither 2D canvas nor DXF ActualMeasurement inflates to the diagonal AABB (~√2×)!
    const prim = contour.cutoutPrimitive;
    const hasRotatedRect =
      prim?.kind === 'rect' &&
      prim.unrotatedWidthMm !== undefined &&
      prim.unrotatedHeightMm !== undefined;
    const dimW = hasRotatedRect ? prim.unrotatedWidthMm! : wSpan;
    const dimH = hasRotatedRect ? prim.unrotatedHeightMm! : hSpan;
    const hStart = hasRotatedRect ? c.x - dimW * 0.5 : bboxMinX;
    const hEnd = hasRotatedRect ? c.x + dimW * 0.5 : bboxMaxX;
    const vStart = hasRotatedRect ? c.y - dimH * 0.5 : bboxMinY;
    const vEnd = hasRotatedRect ? c.y + dimH * 0.5 : bboxMaxY;

    // 1. Hole width / diameter dimension (include Ø12 M10 & Ø14 M12 tie-rod holes cleanly!)
    const hDimOffset = roomAbove >= 36 ? -24 : roomBelow >= 36 ? 24 : -18;
    const hDimAnchor = hDimOffset < 0 ? bboxMinY : bboxMaxY;
    if (dimW >= 10) {
      dimensions.push({
        axis: 'horizontal',
        start: round3(hStart),
        end: round3(hEnd),
        anchor: round3(hDimAnchor),
        offset: hDimOffset,
        label: isRoundShape ? `Ø${fmtMm(dimW)}` : `${fmtMm(dimW)}`,
        tier: 'hole',
        accent: hasWarning ? 'amber' : 'sky',
      });
    }

    // 2. Hole height dimension (for rect & oval where height differs from width)
    if (!isRoundShape && dimH >= 14) {
      const vDimOffset = roomRight >= 38 ? 24 : roomLeft >= 38 ? -24 : 20;
      const vDimAnchor = vDimOffset > 0 ? bboxMaxX : bboxMinX;
      dimensions.push({
        axis: 'vertical',
        start: round3(vStart),
        end: round3(vEnd),
        anchor: round3(vDimAnchor),
        offset: vDimOffset,
        label: `${fmtMm(dimH)}`,
        tier: 'hole',
        accent: hasWarning ? 'amber' : 'sky',
      });
    }

    // 3. Clean edge-to-edge position dims inside the face (deduplicated per row/col so 4/6/7/9 tie-rod grids stay crystal clear!)
    const rowBucket = Math.round(c.y / 8);
    const colBucket = Math.round(c.x / 8);
    const realHoleCount = features.filter((f) => f.cutsHole).length;
    if (realHoleCount <= 10) {
      const emitRowDim = realHoleCount <= 4 || !seenRowDimY.has(rowBucket);
      const emitColDim = realHoleCount <= 4 || !seenColDimX.has(colBucket);

      // Vertical position dim from nearest horizontal face edge (e.g. Kết nối 1 / Kết nối 2)
      const useBottomEdge = roomBelow <= roomAbove && roomBelow >= 12;
      const useTopEdge = !useBottomEdge && roomAbove >= 12;
      if (emitRowDim && (useBottomEdge || useTopEdge) && faceH2D >= 80) {
        const yEdge = useBottomEdge ? faceBoundsPiece2D.maxY : faceBoundsPiece2D.minY;
        const yHoleEdge = useBottomEdge ? bboxMaxY : bboxMinY;
        const dist = Math.abs(yHoleEdge - yEdge);
        if (dist >= 10) {
          seenRowDimY.add(rowBucket);
          dimensions.push({
            axis: 'vertical',
            start: round3(Math.min(yEdge, yHoleEdge)),
            end: round3(Math.max(yEdge, yHoleEdge)),
            anchor: round3(c.x),
            offset: 0,
            label: `${fmtMm(dist)}`,
            tier: 'hole',
            accent: 'default',
          });
        }
      }

      // Horizontal position dim from nearest vertical face edge (e.g. Trái / Phải / Trên / Dưới)
      const useLeftEdge = roomLeft <= roomRight && roomLeft >= 12;
      const useRightEdge = !useLeftEdge && roomRight >= 12;
      if (emitColDim && (useLeftEdge || useRightEdge) && localFaceW2D >= 80) {
        const xEdge = useLeftEdge ? localXBounds.minX : localXBounds.maxX;
        const xHoleEdge = useLeftEdge ? bboxMinX : bboxMaxX;
        const dist = Math.abs(xHoleEdge - xEdge);
        if (dist >= 10) {
          seenColDimX.add(colBucket);
          dimensions.push({
            axis: 'horizontal',
            start: round3(Math.min(xEdge, xHoleEdge)),
            end: round3(Math.max(xEdge, xHoleEdge)),
            anchor: round3(c.y),
            offset: 0,
            label: `${fmtMm(dist)}`,
            tier: 'hole',
            accent: 'default',
          });
        }
      }
    }
  }

  return { innerContours, dimensions };
}

// ---------------------------------------------------------------------------
// Exact 2D Stiffener Rib Line Clipping Against Rect, Round, and Oval Cutouts
// ---------------------------------------------------------------------------

function intersectSegmentWithBox(
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): [number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const clipAxis = (p0: number, d: number, lo: number, hi: number): boolean => {
    if (Math.abs(d) < 1e-9) {
      return p0 >= lo && p0 <= hi;
    }
    let a = (lo - p0) / d;
    let b = (hi - p0) / d;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    return t0 <= t1;
  };
  if (!clipAxis(ax, dx, minX, maxX)) return null;
  if (!clipAxis(ay, dy, minY, maxY)) return null;
  return t1 > t0 + 1e-6 ? [t0, t1] : null;
}

function intersectSegmentWithCircle(
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number
): [number, number] | null {
  const fx = ax - cx;
  const fy = ay - cy;
  const A = dx * dx + dy * dy;
  if (A < 1e-9) return null;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return null;
  const sq = Math.sqrt(disc);
  const t0 = Math.max(0, (-B - sq) / (2 * A));
  const t1 = Math.min(1, (-B + sq) / (2 * A));
  return t1 > t0 + 1e-6 ? [t0, t1] : null;
}

function getBlockedIntervalsOnHole(
  line: Line2D,
  prim: CutoutPrimitive2D,
  clearanceMm: number
): [number, number][] {
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;

  if (prim.kind === 'rect') {
    if (prim.axisXDirX !== undefined && prim.axisXDirY !== undefined) {
      const ux = prim.axisXDirX;
      const uy = prim.axisXDirY;
      const vx = -uy;
      const vy = ux;
      const hw = (prim.unrotatedWidthMm ?? prim.widthMm) * 0.5 + clearanceMm;
      const hh = (prim.unrotatedHeightMm ?? prim.heightMm) * 0.5 + clearanceMm;
      const axLoc = (line.x1 - prim.cx) * ux + (line.y1 - prim.cy) * uy;
      const ayLoc = (line.x1 - prim.cx) * vx + (line.y1 - prim.cy) * vy;
      const dxLoc = dx * ux + dy * uy;
      const dyLoc = dx * vx + dy * vy;
      const hit = intersectSegmentWithBox(axLoc, ayLoc, dxLoc, dyLoc, -hw, hw, -hh, hh);
      return hit ? [hit] : [];
    }
    const hw = prim.widthMm * 0.5 + clearanceMm;
    const hh = prim.heightMm * 0.5 + clearanceMm;
    const hit = intersectSegmentWithBox(
      line.x1,
      line.y1,
      dx,
      dy,
      prim.cx - hw,
      prim.cx + hw,
      prim.cy - hh,
      prim.cy + hh
    );
    return hit ? [hit] : [];
  }

  if (prim.kind === 'round') {
    const r = (prim.diameterMm ?? prim.widthMm) * 0.5 + clearanceMm;
    const hit = intersectSegmentWithCircle(line.x1, line.y1, dx, dy, prim.cx, prim.cy, r);
    return hit ? [hit] : [];
  }

  // Oval (stadium): exact union of rotated center box + 2 semicircle end caps
  const r = (prim.ovalBMm ?? Math.min(prim.widthMm, prim.heightMm)) * 0.5 + clearanceMm;
  const halfS = (prim.ovalStraightSMm ?? 0) * 0.5;
  const ux = prim.majorDirX ?? 0;
  const uy = prim.majorDirY ?? 1;
  const vx = -uy;
  const vy = ux;
  const hits: [number, number][] = [];

  // Transform segment into oval-local (u, v) frame to intersect center straight box
  const axLoc = (line.x1 - prim.cx) * ux + (line.y1 - prim.cy) * uy;
  const ayLoc = (line.x1 - prim.cx) * vx + (line.y1 - prim.cy) * vy;
  const dxLoc = dx * ux + dy * uy;
  const dyLoc = dx * vx + dy * vy;
  const boxHit = intersectSegmentWithBox(axLoc, ayLoc, dxLoc, dyLoc, -halfS, halfS, -r, r);
  if (boxHit) hits.push(boxHit);

  const c1Hit = intersectSegmentWithCircle(
    line.x1,
    line.y1,
    dx,
    dy,
    prim.cx + halfS * ux,
    prim.cy + halfS * uy,
    r
  );
  if (c1Hit) hits.push(c1Hit);

  const c2Hit = intersectSegmentWithCircle(
    line.x1,
    line.y1,
    dx,
    dy,
    prim.cx - halfS * ux,
    prim.cy - halfS * uy,
    r
  );
  if (c2Hit) hits.push(c2Hit);

  return hits;
}

/**
 * Clips 2D straight stiffener rib lines cleanly around all punched cutouts on a flat piece,
 * removing any portion intersecting a cutout (+ `clearanceMm` buffer) and dropping tiny stubs.
 */
export function clipRibLinesAgainstHoles2D(
  ribLines: readonly Line2D[],
  innerContours: readonly EditableContour2D[],
  clearanceMm = 7,
  minSurvivingLengthMm = 12
): Line2D[] {
  const prims = innerContours
    .filter((c) => !c.isReferenceOnly)
    .map((c) => c.cutoutPrimitive)
    .filter((p): p is CutoutPrimitive2D => Boolean(p));
  if (prims.length === 0 || ribLines.length === 0) return [...ribLines];

  const out: Line2D[] = [];

  for (const line of ribLines) {
    const dx = line.x2 - line.x1;
    const dy = line.y2 - line.y1;
    const len = Math.hypot(dx, dy);
    if (len < minSurvivingLengthMm) continue;

    const blocked: [number, number][] = [];
    for (const prim of prims) {
      blocked.push(...getBlockedIntervalsOnHole(line, prim, clearanceMm));
    }

    if (blocked.length === 0) {
      out.push(line);
      continue;
    }

    // Merge overlapping blocked intervals
    blocked.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const iv of blocked) {
      const last = merged[merged.length - 1];
      if (!last || iv[0] > last[1]) {
        merged.push([iv[0], iv[1]]);
      } else {
        last[1] = Math.max(last[1], iv[1]);
      }
    }

    // Emit surviving complementary intervals inside [0, 1]
    let cursor = 0;
    for (const [b0, b1] of merged) {
      if (b0 > cursor && (b0 - cursor) * len >= minSurvivingLengthMm) {
        out.push({
          ...line,
          x1: round3(line.x1 + dx * cursor),
          y1: round3(line.y1 + dy * cursor),
          x2: round3(line.x1 + dx * b0),
          y2: round3(line.y1 + dy * b0),
        });
      }
      cursor = Math.max(cursor, b1);
    }
    if (cursor < 1 && (1 - cursor) * len >= minSurvivingLengthMm) {
      out.push({
        ...line,
        x1: round3(line.x1 + dx * cursor),
        y1: round3(line.y1 + dy * cursor),
        x2: round3(line.x2),
        y2: round3(line.y2),
      });
    }
  }

  return out;
}
