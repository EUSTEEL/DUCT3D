import type { FaceId, WallId } from '../../core/types/duct';
import type { Point2D } from '../../core/types/flatPattern2d';
import type { FaceMetrics, FaceMirrorCapability } from '../../addons/face-features/types';
import {
  getWallEndInwardCoords,
  getWallEndSpans,
  resolveWallTransitions,
  WALL_ORDER_UI,
} from './rules';
import type {
  ReducerConfig,
  ReducerFaceDescriptor,
  ResolvedWallTransition,
  Vec3,
} from './types';

/**
 * Straight reference basis `(eU, eN, eZ)` for each wall looking from +Z (Kết nối 1) toward -Z (Kết nối 2):
 * - eU = CCW tangent along wall cross-section (local +X)
 * - eN = inward normal pointing into duct interior (local +Y, MẶT ĐÁNH DẤU)
 * - eZ = axial unit vector (0, 0, +1)
 */
export function getStraightWallBasis(wall: WallId): { eU: Vec3; eN: Vec3; eZ: Vec3 } {
  switch (wall) {
    case 'bottom':
      return { eU: { x: 1, y: 0, z: 0 }, eN: { x: 0, y: 1, z: 0 }, eZ: { x: 0, y: 0, z: 1 } };
    case 'right':
      return { eU: { x: 0, y: 1, z: 0 }, eN: { x: -1, y: 0, z: 0 }, eZ: { x: 0, y: 0, z: 1 } };
    case 'top':
      return { eU: { x: -1, y: 0, z: 0 }, eN: { x: 0, y: -1, z: 0 }, eZ: { x: 0, y: 0, z: 1 } };
    case 'left':
      return { eU: { x: 0, y: -1, z: 0 }, eN: { x: 1, y: 0, z: 0 }, eZ: { x: 0, y: 0, z: 1 } };
  }
}

export function getNeighborWallsForWall(wall: WallId): { startWall: WallId; endWall: WallId } {
  // CCW order: bottom -> right -> top -> left
  switch (wall) {
    case 'bottom':
      return { startWall: 'left', endWall: 'right' };
    case 'right':
      return { startWall: 'bottom', endWall: 'top' };
    case 'top':
      return { startWall: 'right', endWall: 'left' };
    case 'left':
      return { startWall: 'top', endWall: 'bottom' };
  }
}

/**
 * Evaluates a wall's exact inward coordinate `n_w(z)` (along straight `eN`) at any world `z ∈ [-L/2, +L/2]`,
 * accounting for independent `Mặt chuyển vuông` collars at Kết nối 1 (+L/2) and Kết nối 2 (-L/2).
 */
export function evalWallInwardCoordAtZ(
  wall: WallId,
  z: number,
  config: ReducerConfig,
  transitions: Record<WallId, ResolvedWallTransition>
): number {
  const { n1, n2, isFlat } = getWallEndInwardCoords(wall, config);
  if (isFlat) return n1;

  const halfL = config.L * 0.5;
  const tr = transitions[wall];
  const z1Bend = halfL - tr.c1Mm;
  const z2Bend = -halfL + tr.c2Mm;

  if (z >= z1Bend - 1e-6) return n1;
  if (z <= z2Bend + 1e-6) return n2;
  const frac = (z - z2Bend) / Math.max(1e-6, z1Bend - z2Bend);
  return n2 + (n1 - n2) * frac;
}

/**
 * Evaluates the exact transverse bounds `[uMin(z), uMax(z)]` along wall's `eU` axis at world `z`.
 * Because every point on the shared edge between `wall` and its adjacent wall satisfies
 * `(u_start, n_wall) = intersection of both piecewise-planar walls`, every sub-panel is 100% watertight!
 */
export function evalWallTransverseBoundsAtZ(
  wall: WallId,
  z: number,
  config: ReducerConfig,
  transitions: Record<WallId, ResolvedWallTransition>
): { uStart: number; uEnd: number; width: number } {
  const { startWall, endWall } = getNeighborWallsForWall(wall);
  // Looking in wall's (eU, eN):
  // - startWall has inward normal +eU -> its inner plane is at u = +n_startWall(z)
  // - endWall has inward normal -eU -> its inner plane is at u = -n_endWall(z)
  const uStart = evalWallInwardCoordAtZ(startWall, z, config, transitions);
  const uEnd = -evalWallInwardCoordAtZ(endWall, z, config, transitions);
  return {
    uStart,
    uEnd,
    width: Math.max(0, uEnd - uStart),
  };
}

/**
 * Evaluates the exact world 3D position on a wall's inner surface at `(u, z)`.
 */
export function evalWallInnerPoint3D(
  wall: WallId,
  u: number,
  z: number,
  config: ReducerConfig,
  transitions: Record<WallId, ResolvedWallTransition>
): Vec3 {
  const { eU, eN } = getStraightWallBasis(wall);
  const n = evalWallInwardCoordAtZ(wall, z, config, transitions);
  return {
    x: eU.x * u + eN.x * n,
    y: eU.y * u + eN.y * n,
    z,
  };
}

export interface WallProfileBreakdown {
  wall: WallId;
  isFlat: boolean;
  /** Straight reference basis */
  eU: Vec3;
  eN: Vec3;
  eZ: Vec3;
  /** Tilted body basis (rotated by +alpha around +eU) */
  bodyEx: Vec3;
  bodyEy: Vec3;
  bodyEz: Vec3;
  /** Center of sloped body panel in world coordinates (u = 0, n = (n1+n2)/2, z = (z1Bend+z2Bend)/2) */
  bodyOriginWorld: Vec3;
  n1: number;
  n2: number;
  deltaN: number;
  z1Bend: number;
  z2Bend: number;
  axialMidMm: number;
  slantLengthMm: number;
  collarC1Mm: number;
  collarC2Mm: number;
  totalDevelopedLengthMm: number;
  /** Signed tilt angle α around +eU (radians; > 0 tapers inward going C1 -> C2) */
  alphaRad: number;
  /** All critical Z breakpoints along this wall (ascending from -L/2 to +L/2) */
  criticalZBreakpoints: number[];
}

export function computeWallProfileBreakdown(
  wall: WallId,
  config: ReducerConfig,
  transitions: Record<WallId, ResolvedWallTransition>
): WallProfileBreakdown {
  const { eU, eN, eZ } = getStraightWallBasis(wall);
  const { n1, n2, deltaN, isFlat } = getWallEndInwardCoords(wall, config);
  const tr = transitions[wall];
  const halfL = config.L * 0.5;
  const z1Bend = halfL - tr.c1Mm;
  const z2Bend = -halfL + tr.c2Mm;
  const axialMidMm = Math.max(1e-3, z1Bend - z2Bend);
  const slantLengthMm = Math.hypot(axialMidMm, deltaN);
  const alphaRad = isFlat ? 0 : Math.atan2(deltaN, axialMidMm);

  const cA = Math.cos(alphaRad);
  const sA = Math.sin(alphaRad);
  // Rotate straight basis (eU, eN, eZ) around +eU by +alphaRad:
  // bodyEy = cos(a)*eN + sin(a)*eZ (inward normal of sloped body!)
  // bodyEz = -sin(a)*eN + cos(a)*eZ (runs from z2Bend toward z1Bend along sloped surface!)
  const bodyEx = { ...eU };
  const bodyEy: Vec3 = {
    x: eN.x * cA + eZ.x * sA,
    y: eN.y * cA + eZ.y * sA,
    z: eN.z * cA + eZ.z * sA,
  };
  const bodyEz: Vec3 = {
    x: -eN.x * sA + eZ.x * cA,
    y: -eN.y * sA + eZ.y * cA,
    z: -eN.z * sA + eZ.z * cA,
  };

  const nMid = (n1 + n2) * 0.5;
  const zMid = (z1Bend + z2Bend) * 0.5;
  const bodyOriginWorld: Vec3 = {
    x: eN.x * nMid,
    y: eN.y * nMid,
    z: zMid,
  };

  // Collect exact Z breakpoints from this wall + both neighbors so piecewise boundaries are exact
  const { startWall, endWall } = getNeighborWallsForWall(wall);
  const rawZ = [
    -halfL,
    halfL,
    z2Bend,
    z1Bend,
    -halfL + transitions[startWall].c2Mm,
    halfL - transitions[startWall].c1Mm,
    -halfL + transitions[endWall].c2Mm,
    halfL - transitions[endWall].c1Mm,
  ].sort((a, b) => a - b);

  const criticalZBreakpoints: number[] = [];
  for (const zv of rawZ) {
    const clamped = Math.max(-halfL, Math.min(halfL, zv));
    if (
      criticalZBreakpoints.length === 0 ||
      clamped - criticalZBreakpoints[criticalZBreakpoints.length - 1] > 0.05
    ) {
      criticalZBreakpoints.push(clamped);
    }
  }
  if (criticalZBreakpoints[criticalZBreakpoints.length - 1] < halfL - 0.01) {
    criticalZBreakpoints.push(halfL);
  }

  return {
    wall,
    isFlat,
    eU,
    eN,
    eZ,
    bodyEx,
    bodyEy,
    bodyEz,
    bodyOriginWorld,
    n1,
    n2,
    deltaN,
    z1Bend,
    z2Bend,
    axialMidMm,
    slantLengthMm,
    collarC1Mm: tr.c1Mm,
    collarC2Mm: tr.c2Mm,
    totalDevelopedLengthMm: tr.c2Mm + slantLengthMm + tr.c1Mm,
    alphaRad,
    criticalZBreakpoints,
  };
}

/**
 * Maps world `z ∈ [-L/2, +L/2]` to exact unfolded surface coordinate `v ∈ [0, totalDevelopedLengthMm]`
 * (where `v = 0` at Kết nối 2 `z = -L/2` and `v = totalDevelopedLengthMm` at Kết nối 1 `z = +L/2`).
 */
export function worldZToUnfoldedV(z: number, prof: WallProfileBreakdown, L: number): number {
  const halfL = L * 0.5;
  if (z <= prof.z2Bend) {
    return Math.max(0, z + halfL);
  }
  if (z >= prof.z1Bend) {
    return prof.collarC2Mm + prof.slantLengthMm + (z - prof.z1Bend);
  }
  const frac = (z - prof.z2Bend) / Math.max(1e-6, prof.axialMidMm);
  return prof.collarC2Mm + frac * prof.slantLengthMm;
}

/**
 * Inverse map: unfolded surface coordinate `v ∈ [0, totalDevelopedLengthMm]` -> world `z ∈ [-L/2, +L/2]`.
 */
export function unfoldedVToWorldZ(v: number, prof: WallProfileBreakdown, L: number): number {
  const halfL = L * 0.5;
  const clamped = Math.max(0, Math.min(prof.totalDevelopedLengthMm, v));
  if (clamped <= prof.collarC2Mm) {
    return -halfL + clamped;
  }
  if (clamped >= prof.collarC2Mm + prof.slantLengthMm) {
    return prof.z1Bend + (clamped - prof.collarC2Mm - prof.slantLengthMm);
  }
  const frac = (clamped - prof.collarC2Mm) / Math.max(1e-6, prof.slantLengthMm);
  return prof.z2Bend + frac * prof.axialMidMm;
}

function getOppositeWall(wall: WallId): WallId {
  switch (wall) {
    case 'top':
      return 'bottom';
    case 'bottom':
      return 'top';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
  }
}

/**
 * Builds complete `ReducerFaceDescriptor` records for all 4 body walls (and optional end caps),
 * providing exact 3D corners, orthonormal local frames, trapezoidal 2D polygon bounds,
 * `getWidthBoundsAtZ`, `FaceMirrorCapability`, and `FaceMetrics` ready for Turn 2A-2 (`face-features`).
 */
export function buildReducerFaceDescriptors(
  config: ReducerConfig
): Record<WallId, ReducerFaceDescriptor> {
  const transitions = resolveWallTransitions(config);
  const halfL = config.L * 0.5;
  const result = {} as Record<WallId, ReducerFaceDescriptor>;

  for (const wall of WALL_ORDER_UI) {
    const prof = computeWallProfileBreakdown(wall, config, transitions);
    const bC1 = evalWallTransverseBoundsAtZ(wall, halfL, config, transitions);
    const bC2 = evalWallTransverseBoundsAtZ(wall, -halfL, config, transitions);
    const bZ1 = evalWallTransverseBoundsAtZ(wall, prof.z1Bend, config, transitions);
    const bZ2 = evalWallTransverseBoundsAtZ(wall, prof.z2Bend, config, transitions);

    const endCorners3D: [Vec3, Vec3, Vec3, Vec3] = [
      evalWallInnerPoint3D(wall, bC1.uStart, halfL, config, transitions),
      evalWallInnerPoint3D(wall, bC1.uEnd, halfL, config, transitions),
      evalWallInnerPoint3D(wall, bC2.uEnd, -halfL, config, transitions),
      evalWallInnerPoint3D(wall, bC2.uStart, -halfL, config, transitions),
    ];

    const bodyCorners3D: [Vec3, Vec3, Vec3, Vec3] = [
      evalWallInnerPoint3D(wall, bZ1.uStart, prof.z1Bend, config, transitions),
      evalWallInnerPoint3D(wall, bZ1.uEnd, prof.z1Bend, config, transitions),
      evalWallInnerPoint3D(wall, bZ2.uEnd, prof.z2Bend, config, transitions),
      evalWallInnerPoint3D(wall, bZ2.uStart, prof.z2Bend, config, transitions),
    ];

    // Local polygon in body's (x = u, z = localZ along slant ∈ [-slantLengthMm/2, +slantLengthMm/2])
    const bodyZs = prof.criticalZBreakpoints.filter(
      (z) => z >= prof.z2Bend - 1e-4 && z <= prof.z1Bend + 1e-4
    );
    const zToLocalBody = (z: number) =>
      ((z - prof.z2Bend) / Math.max(1e-6, prof.axialMidMm) - 0.5) * prof.slantLengthMm;

    const rightChain: Point2D[] = [];
    const leftChain: Point2D[] = [];
    for (const z of bodyZs) {
      const b = evalWallTransverseBoundsAtZ(wall, z, config, transitions);
      const lz = zToLocalBody(z);
      rightChain.push({ x: b.uEnd, y: lz });
      leftChain.push({ x: b.uStart, y: lz });
    }
    const polygon2D: Point2D[] = [...rightChain, ...leftChain.reverse()];

    const getWidthBoundsAtZ = (localZMm: number) => {
      const frac = Math.max(0, Math.min(1, localZMm / Math.max(1e-6, prof.slantLengthMm) + 0.5));
      const worldZ = prof.z2Bend + frac * prof.axialMidMm;
      const b = evalWallTransverseBoundsAtZ(wall, worldZ, config, transitions);
      return { minX: b.uStart, maxX: b.uEnd, widthMm: b.width };
    };

    const { spanC1, spanC2 } = getWallEndSpans(wall, config);
    const minWidthMm = Math.min(spanC1, spanC2);
    const maxWidthMm = Math.max(spanC1, spanC2);

    // Mirror capability for Turn 2A-2 (`FaceMirrorCapability`)
    const oppWall = getOppositeWall(wall);
    const oppProf = computeWallProfileBreakdown(oppWall, config, transitions);
    const canMirrorAlongLength =
      Math.abs(spanC1 - spanC2) <= 0.25 &&
      Math.abs(prof.collarC1Mm - prof.collarC2Mm) <= 0.25;
    const midU1 = (bC1.uStart + bC1.uEnd) * 0.5;
    const midU2 = (bC2.uStart + bC2.uEnd) * 0.5;
    const canMirrorAcrossWidth = Math.abs(midU1 - midU2) <= 0.25;
    const oppIsCongruent =
      Math.abs(prof.alphaRad - oppProf.alphaRad) <= 0.005 &&
      Math.abs(prof.collarC1Mm - oppProf.collarC1Mm) <= 0.25 &&
      Math.abs(prof.collarC2Mm - oppProf.collarC2Mm) <= 0.25;

    const mirrorCapability: FaceMirrorCapability = {
      canMirrorAlongLength,
      canMirrorAcrossWidth,
      oppositeFaceId: oppIsCongruent ? oppWall : null,
    };

    const isHoriz = wall === 'top' || wall === 'bottom';
    const faceMetrics: FaceMetrics = {
      face: wall as FaceId,
      isEndCap: false,
      dimX: maxWidthMm,
      dimZ: prof.slantLengthMm,
      axis1: {
        localAxis: 'z',
        spanMm: prof.slantLengthMm,
        label: 'Dọc chiều dài côn',
        refALabel: 'Kết nối 1',
        refBLabel: 'Kết nối 2',
        refASign: 1,
      },
      axis2: isHoriz
        ? {
            localAxis: 'x',
            spanMm: maxWidthMm,
            label: 'Ngang mặt côn',
            refALabel: 'Trái',
            refBLabel: 'Phải',
            refASign: wall === 'top' ? 1 : -1,
          }
        : {
            localAxis: 'x',
            spanMm: maxWidthMm,
            label: 'Cao mặt côn',
            refALabel: 'Trên',
            refBLabel: 'Dưới',
            refASign: wall === 'right' ? 1 : -1,
          },
      mirrorCapability,
    };

    result[wall] = {
      face: wall,
      wall,
      isFlat: prof.isFlat,
      slopeAngleRad: prof.alphaRad,
      slopeAngleDeg: (prof.alphaRad * 180) / Math.PI,
      bodyCorners3D,
      endCorners3D,
      localBasis: {
        originMm: prof.bodyOriginWorld,
        ex: prof.bodyEx,
        ey: prof.bodyEy,
        ez: prof.bodyEz,
      },
      polygon2D,
      getWidthBoundsAtZ,
      spanC1Mm: spanC1,
      spanC2Mm: spanC2,
      minWidthMm,
      maxWidthMm,
      axialMidMm: prof.axialMidMm,
      slantLengthMm: prof.slantLengthMm,
      collarC1Mm: prof.collarC1Mm,
      collarC2Mm: prof.collarC2Mm,
      totalDevelopedLengthMm: prof.totalDevelopedLengthMm,
      mirrorCapability,
      faceMetrics,
    };
  }

  return result;
}
