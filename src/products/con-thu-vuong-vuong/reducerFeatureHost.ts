import type { DuctConfig, FaceId, WallId } from '../../core/types/duct';
import type { SupportedFaceFeatureKind } from '../../core/types/product';
import {
  DEFAULT_COLLAR_LENGTH_MM,
  DEFAULT_LUG_BASE_LEG_MM,
  DEFAULT_LUG_PROJECT_LEG_MM,
  DEFAULT_LUG_THICKNESS_MM,
  DEFAULT_LUG_WIDTH_MM,
  DEFAULT_RECT_BASE_FLANGE_MM,
  DEFAULT_THREADED_NIPPLE_LENGTH_MM,
  generateFaceFeatureId,
  getEndNotchClearanceMm,
  getTieRodHoleDiameterMm,
  getTieRodPrimaryFace,
  TIE_ROD_LAYOUT_SPEC,
} from '../../addons/face-features/rules';
import { createDefaultEndConnection } from '../../core/rules/endConnectionRules';
import type {
  CurvedTieRodSolution,
  FaceFeatureItem,
  FaceHostAdapter,
  FaceMetrics,
  FacePlanarRegion,
  FacePlanarRegionId,
  TieRodAxis,
  TieRodEndpointSolution,
  TieRodPatternCount,
  TieRodSize,
} from '../../addons/face-features/types';
import {
  computeWallProfileBreakdown,
  evalWallInwardCoordAtZ,
  evalWallTransverseBoundsAtZ,
  unfoldedVToWorldZ,
  worldZToUnfoldedV,
  type WallProfileBreakdown,
} from './faceGeometry';
import { resolveWallTransitions } from './rules';
import type { ReducerConfig, ResolvedWallTransition, Vec3 } from './types';

/**
 * Selective Phase 8 feature allowlist for `Côn thu vuông - vuông` (Turn 2A-2):
 * - ENABLED: Vuông, Tròn (+ Bóp Elip Cách A), Nắp thăm, Cửa thăm, Tai treo (V & U), Tyren tăng cứng (M10/M12)
 * - HIDDEN (preserved on Ống vuông thẳng): Ống ren chờ, Thanh V trong, Khung V ngoài
 */
export const REDUCER_ALLOWED_FACE_FEATURES: readonly SupportedFaceFeatureKind[] = [
  'rect',
  'round',
  'inspection_hatch',
  'access_door',
  'hanging_lug',
  'tie_rod',
] as const;

/** Minimum margin (mm) separating any cutout/accessory from a `Mặt chuyển vuông` fold line */
export const REDUCER_FOLD_LINE_CLEARANCE_MM = 2;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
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
 * Creates a clean `DuctConfig` bridge object carrying the reducer's live dimensions,
 * thickness, end connections, and `faceFeatures` so shared Phase 8 builders/UI operate
 * cleanly via dependency inversion without coupling `addons/` to `products/`.
 */
export function toReducerFeatureBridgeConfig(config: ReducerConfig): DuctConfig {
  return {
    W: config.A,
    H: config.B,
    L: config.L,
    sheetMaterial: config.sheetMaterial,
    thickness: config.thickness,
    autoSplit: false,
    splitMode: '4_piece',
    freeMergeMode: false,
    customEdgeStates: {},
    globalSeamType: config.globalSeamType,
    weldOverlapWidth: config.weldOverlapWidth,
    swapSeamRoles: config.swapSeamRoles,
    seamOverrides: config.seamOverrides,
    c1: config.c1,
    c2: config.c2,
    seamState: config.seamState,
    explode: config.explode,
    unfoldProgress: config.unfoldProgress,
    stiffenerRibs: config.stiffenerRibs,
    showFaceLabels: config.showFaceLabels,
    materialMode: config.materialMode,
    faceFeatures: config.faceFeatures ?? [],
  };
}

/**
 * Default tie-rod axis on `Côn thu vuông - vuông`: parallel to the shorter average cross-section
 * dimension (`avgW >= avgH ? 'vertical' : 'horizontal'`), matching straight-duct engineering rules.
 */
export function getReducerDefaultTieRodAxis(config: ReducerConfig): TieRodAxis {
  const avgW = (config.A + config.C) * 0.5;
  const avgH = (config.B + config.D) * 0.5;
  return avgW >= avgH ? 'vertical' : 'horizontal';
}

export function getReducerTieRodAxisSpanMm(
  config: ReducerConfig,
  axis: TieRodAxis
): { minMm: number; maxMm: number; avgMm: number } {
  if (axis === 'vertical') {
    return {
      minMm: Math.min(config.B, config.D),
      maxMm: Math.max(config.B, config.D),
      avgMm: (config.B + config.D) * 0.5,
    };
  }
  return {
    minMm: Math.min(config.A, config.C),
    maxMm: Math.max(config.A, config.C),
    avgMm: (config.A + config.C) * 0.5,
  };
}

/**
 * Builds planar sub-regions (`collar_c1` | `body` | `collar_c2`) along Axis 1 (measured from Kết nối 1)
 * for one body wall. Flat walls return a single continuous `'body'` region with zero fold splits.
 */
export function getWallPlanarRegions(prof: WallProfileBreakdown): FacePlanarRegion[] {
  const total = prof.totalDevelopedLengthMm;
  if (prof.isFlat || (prof.collarC1Mm <= 0.25 && prof.collarC2Mm <= 0.25)) {
    return [
      {
        id: 'body',
        label: 'Mặt thân côn',
        d1StartMm: 0,
        d1EndMm: total,
        padStartMm: 0,
        padEndMm: 0,
      },
    ];
  }
  const hasC1 = prof.collarC1Mm > 0.25;
  const hasC2 = prof.collarC2Mm > 0.25;
  const pad = REDUCER_FOLD_LINE_CLEARANCE_MM;
  const regions: FacePlanarRegion[] = [];
  if (hasC1) {
    regions.push({
      id: 'collar_c1',
      label: 'Mặt chuyển vuông Kết nối 1',
      d1StartMm: 0,
      d1EndMm: prof.collarC1Mm,
      padStartMm: 0,
      padEndMm: pad,
    });
  }
  regions.push({
    id: 'body',
    label: 'Mặt thân côn',
    d1StartMm: prof.collarC1Mm,
    d1EndMm: prof.collarC1Mm + prof.slantLengthMm,
    padStartMm: hasC1 ? pad : 0,
    padEndMm: hasC2 ? pad : 0,
  });
  if (hasC2) {
    regions.push({
      id: 'collar_c2',
      label: 'Mặt chuyển vuông Kết nối 2',
      d1StartMm: prof.collarC1Mm + prof.slantLengthMm,
      d1EndMm: total,
      padStartMm: pad,
      padEndMm: 0,
    });
  }
  return regions;
}

/**
 * Exact 3D local basis and longitudinal Z shift (`zRegion = lz - zLocalOffsetMm`) for any
 * wall + planar region (`body` | `collar_c1` | `collar_c2`).
 * Guarantees 100% perpendicular attachment of Straight Collars, Nắp thăm, Cửa thăm, and Tai treo
 * on BOTH the sloped trapezoidal body and any active `Mặt chuyển vuông` collar!
 */
export function getReducerWallRegionBasis(
  wall: WallId,
  regionId: FacePlanarRegionId,
  prof: WallProfileBreakdown
): {
  origin: Vec3;
  ex: Vec3;
  ey: Vec3;
  ez: Vec3;
  /** Subtract this from unified wall `centerZ` (`lz = v - L_dev/2`) to get sub-panel local Z */
  zLocalOffsetMm: number;
  hostRegionKey: string;
} {
  const Ldev = prof.totalDevelopedLengthMm;
  if (!prof.isFlat && regionId === 'collar_c1' && prof.collarC1Mm > 0.25) {
    return {
      origin: {
        x: prof.eN.x * prof.n1,
        y: prof.eN.y * prof.n1,
        z: prof.z1Bend,
      },
      ex: prof.eU,
      ey: prof.eN,
      ez: prof.eZ,
      zLocalOffsetMm: Ldev * 0.5 - prof.collarC1Mm,
      hostRegionKey: `${wall}:collar_c1`,
    };
  }
  if (!prof.isFlat && regionId === 'collar_c2' && prof.collarC2Mm > 0.25) {
    return {
      origin: {
        x: prof.eN.x * prof.n2,
        y: prof.eN.y * prof.n2,
        z: prof.z2Bend,
      },
      ex: prof.eU,
      ey: prof.eN,
      ez: prof.eZ,
      zLocalOffsetMm: prof.collarC2Mm - Ldev * 0.5,
      hostRegionKey: `${wall}:collar_c2`,
    };
  }
  // Default: main sloped/flat body panel
  return {
    origin: prof.bodyOriginWorld,
    ex: prof.bodyEx,
    ey: prof.bodyEy,
    ez: prof.bodyEz,
    zLocalOffsetMm: (prof.collarC2Mm - prof.collarC1Mm) * 0.5,
    hostRegionKey: `${wall}:body`,
  };
}

/**
 * Exact 3D local basis for detached End Caps (`cap_c1` at KN1 `A×B`, `cap_c2` at KN2 `C×D` shifted by `offsetX/Y`).
 */
export function getReducerEndCapBasis(
  face: 'cap_c1' | 'cap_c2',
  config: ReducerConfig
): { origin: Vec3; ex: Vec3; ey: Vec3; ez: Vec3; hostRegionKey: string } {
  const halfL = config.L * 0.5;
  if (face === 'cap_c1') {
    return {
      origin: { x: 0, y: 0, z: halfL },
      ex: { x: 1, y: 0, z: 0 },
      ey: { x: 0, y: 0, z: -1 },
      ez: { x: 0, y: 1, z: 0 },
      hostRegionKey: 'cap_c1',
    };
  }
  return {
    origin: { x: config.offsetX, y: config.offsetY, z: -halfL },
    ex: { x: 1, y: 0, z: 0 },
    ey: { x: 0, y: 0, z: 1 },
    ez: { x: 0, y: -1, z: 0 },
    hostRegionKey: 'cap_c2',
  };
}

/**
 * Evaluates live `FaceMetrics` (including exact piecewise trapezoidal `evalAxis2BoundsForAxis1Interval`,
 * `planarRegions` for `Mặt chuyển vuông`, and `FaceMirrorCapability`) for any face of `Côn thu vuông - vuông`.
 */
export function getReducerFaceMetrics(
  face: FaceId,
  config: ReducerConfig,
  transitions?: Record<WallId, ResolvedWallTransition>
): FaceMetrics {
  const tr = transitions ?? resolveWallTransitions(config);

  if (face === 'cap_c1') {
    const bothCaps = config.c1.type === 'end_cap' && config.c2.type === 'end_cap';
    const sameCapSize =
      Math.abs(config.A - config.C) <= 0.25 && Math.abs(config.B - config.D) <= 0.25;
    return {
      face: 'cap_c1',
      isEndCap: true,
      dimX: config.A,
      dimZ: config.B,
      axis1: {
        localAxis: 'x',
        spanMm: config.A,
        label: 'Ngang đầu bịt Kết nối 1 (A)',
        refALabel: 'Trái',
        refBLabel: 'Phải',
        refASign: -1,
      },
      axis2: {
        localAxis: 'z',
        spanMm: config.B,
        label: 'Cao đầu bịt Kết nối 1 (B)',
        refALabel: 'Trên',
        refBLabel: 'Dưới',
        refASign: 1,
      },
      mirrorCapability: {
        canMirrorAlongLength: true,
        canMirrorAcrossWidth: true,
        oppositeFaceId: bothCaps && sameCapSize ? 'cap_c2' : null,
      },
    };
  }

  if (face === 'cap_c2') {
    const bothCaps = config.c1.type === 'end_cap' && config.c2.type === 'end_cap';
    const sameCapSize =
      Math.abs(config.A - config.C) <= 0.25 && Math.abs(config.B - config.D) <= 0.25;
    return {
      face: 'cap_c2',
      isEndCap: true,
      dimX: config.C,
      dimZ: config.D,
      axis1: {
        localAxis: 'x',
        spanMm: config.C,
        label: 'Ngang đầu bịt Kết nối 2 (C)',
        refALabel: 'Trái',
        refBLabel: 'Phải',
        refASign: -1,
      },
      axis2: {
        localAxis: 'z',
        spanMm: config.D,
        label: 'Cao đầu bịt Kết nối 2 (D)',
        refALabel: 'Trên',
        refBLabel: 'Dưới',
        refASign: -1,
      },
      mirrorCapability: {
        canMirrorAlongLength: true,
        canMirrorAcrossWidth: true,
        oppositeFaceId: bothCaps && sameCapSize ? 'cap_c1' : null,
      },
    };
  }

  const wall: WallId = face;
  const prof = computeWallProfileBreakdown(wall, config, tr);
  const Ldev = prof.totalDevelopedLengthMm;
  const halfL = config.L * 0.5;
  const bC1 = evalWallTransverseBoundsAtZ(wall, halfL, config, tr);
  const bC2 = evalWallTransverseBoundsAtZ(wall, -halfL, config, tr);
  const maxWidth = Math.max(bC1.width, bC2.width);
  const oppWall = getOppositeWall(wall);
  const oppProf = computeWallProfileBreakdown(oppWall, config, tr);

  const canMirrorAlongLength = Math.abs(prof.collarC1Mm - prof.collarC2Mm) <= 0.25;
  const midU1 = (bC1.uStart + bC1.uEnd) * 0.5;
  const midU2 = (bC2.uStart + bC2.uEnd) * 0.5;
  const canMirrorAcrossWidth = Math.abs(midU1 - midU2) <= 0.25;
  const oppIsCongruent =
    Math.abs(prof.alphaRad - oppProf.alphaRad) <= 0.005 &&
    Math.abs(prof.collarC1Mm - oppProf.collarC1Mm) <= 0.25 &&
    Math.abs(prof.collarC2Mm - oppProf.collarC2Mm) <= 0.25;

  const evalAxis2BoundsForAxis1Interval = (d1StartMm: number, d1EndMm: number) => {
    const vHi = Math.max(0, Math.min(Ldev, Ldev - d1StartMm));
    const vLo = Math.max(0, Math.min(Ldev, Ldev - d1EndMm));
    const zLo = unfoldedVToWorldZ(Math.min(vLo, vHi), prof, config.L);
    const zHi = unfoldedVToWorldZ(Math.max(vLo, vHi), prof, config.L);
    const sampleZs = [zLo, zHi];
    for (const cz of prof.criticalZBreakpoints) {
      if (cz > zLo + 0.05 && cz < zHi - 0.05) {
        sampleZs.push(cz);
      }
    }
    let minU = -Infinity;
    let maxU = Infinity;
    for (const z of sampleZs) {
      const b = evalWallTransverseBoundsAtZ(wall, z, config, tr);
      if (b.uStart > minU) minU = b.uStart;
      if (b.uEnd < maxU) maxU = b.uEnd;
    }
    if (maxU < minU) {
      const bMid = evalWallTransverseBoundsAtZ(wall, (zLo + zHi) * 0.5, config, tr);
      const midU = (bMid.uStart + bMid.uEnd) * 0.5;
      return { minU: midU, maxU: midU, spanMm: 0, midU };
    }
    return {
      minU,
      maxU,
      spanMm: Math.max(0, maxU - minU),
      midU: (minU + maxU) * 0.5,
    };
  };

  const evalAxis2BoundsAtAxis1 = (d1Mm: number) => {
    const v = Math.max(0, Math.min(Ldev, Ldev - d1Mm));
    const z = unfoldedVToWorldZ(v, prof, config.L);
    const b = evalWallTransverseBoundsAtZ(wall, z, config, tr);
    return {
      minU: b.uStart,
      maxU: b.uEnd,
      spanMm: b.width,
      midU: (b.uStart + b.uEnd) * 0.5,
    };
  };

  const evalSideEdgePerpAnglesRad = (d1StartMm: number, d1EndMm: number) => {
    const d1Mid = Math.max(0, Math.min(Ldev, (d1StartMm + d1EndMm) * 0.5));
    const vMid = Math.max(0, Math.min(Ldev, Ldev - d1Mid));
    const eps = Math.min(8, Math.max(1, Ldev * 0.04));
    // Sample strictly inside the same planar region when possible so collar edges return 0° cleanly
    const activeReg = getWallPlanarRegions(prof).find(
      (r) => d1Mid >= r.d1StartMm - 0.1 && d1Mid <= r.d1EndMm + 0.1
    );
    const regVMin = activeReg ? Math.max(0, Ldev - activeReg.d1EndMm) : 0;
    const regVMax = activeReg ? Math.min(Ldev, Ldev - activeReg.d1StartMm) : Ldev;
    const vLo = Math.max(regVMin, vMid - eps);
    const vHi = Math.min(regVMax, vMid + eps);
    const dv = vHi - vLo;
    if (dv < 0.2) {
      return {
        uStartPerpRad: 0,
        uEndPerpRad: 0,
        uStartEdgeLabel: wall === 'top' ? 'Cạnh mí Phải' : wall === 'bottom' ? 'Cạnh mí Trái' : wall === 'right' ? 'Cạnh mí Dưới' : 'Cạnh mí Trên',
        uEndEdgeLabel: wall === 'top' ? 'Cạnh mí Trái' : wall === 'bottom' ? 'Cạnh mí Phải' : wall === 'right' ? 'Cạnh mí Trên' : 'Cạnh mí Dưới',
      };
    }
    const zLo = unfoldedVToWorldZ(vLo, prof, config.L);
    const zHi = unfoldedVToWorldZ(vHi, prof, config.L);
    const bLo = evalWallTransverseBoundsAtZ(wall, zLo, config, tr);
    const bHi = evalWallTransverseBoundsAtZ(wall, zHi, config, tr);
    const duStart = bHi.uStart - bLo.uStart;
    const duEnd = bHi.uEnd - bLo.uEnd;
    // Edge tangent in face-local (x, z) is (du, dv); perpendicular is (dv, -du) => angle = atan2(-du, dv)
    return {
      uStartPerpRad: Math.atan2(-duStart, dv),
      uEndPerpRad: Math.atan2(-duEnd, dv),
      uStartEdgeLabel:
        wall === 'top'
          ? 'Cạnh mí Phải'
          : wall === 'bottom'
            ? 'Cạnh mí Trái'
            : wall === 'right'
              ? 'Cạnh mí Dưới'
              : 'Cạnh mí Trên',
      uEndEdgeLabel:
        wall === 'top'
          ? 'Cạnh mí Trái'
          : wall === 'bottom'
            ? 'Cạnh mí Phải'
            : wall === 'right'
              ? 'Cạnh mí Trên'
              : 'Cạnh mí Dưới',
    };
  };

  const isHoriz = wall === 'top' || wall === 'bottom';
  return {
    face: wall,
    isEndCap: false,
    dimX: maxWidth,
    dimZ: Ldev,
    axis1: {
      localAxis: 'z',
      spanMm: Ldev,
      label: 'Dọc mặt côn (L triển khai)',
      refALabel: 'Kết nối 1',
      refBLabel: 'Kết nối 2',
      refASign: 1,
    },
    axis2: isHoriz
      ? {
          localAxis: 'x',
          spanMm: maxWidth,
          label: 'Ngang mặt côn',
          refALabel: 'Trái',
          refBLabel: 'Phải',
          refASign: wall === 'top' ? 1 : -1,
        }
      : {
          localAxis: 'x',
          spanMm: maxWidth,
          label: 'Cao mặt côn',
          refALabel: 'Trên',
          refBLabel: 'Dưới',
          refASign: wall === 'right' ? 1 : -1,
        },
    mirrorCapability: {
      canMirrorAlongLength,
      canMirrorAcrossWidth,
      oppositeFaceId: oppIsCongruent ? oppWall : null,
    },
    planarRegions: getWallPlanarRegions(prof),
    evalAxis2BoundsForAxis1Interval,
    evalAxis2BoundsAtAxis1,
    evalSideEdgePerpAnglesRad,
  };
}

/**
 * Exact 3D + 2D geometric solver for a workshop-accurate bent-end tie rod on `Côn thu vuông - vuông`:
 * - Middle shaft is straight and strictly parallel to both end flange planes (X-Y plane)
 * - At any sloped wall end, bends smoothly within 50–100 mm (5–10 cm) from the wall (shrinking
 *   smoothly if clear span < 150 mm so opposite bends never intersect) so the exit stub pierces
 *   the sloped wall STRICTLY at 90.000° with inner/outer washers, nuts & 5 mm tip seated flush!
 * - At any flat wall or `Mặt chuyển vuông` collar, stays straight without unnecessary bending.
 */
export function solveReducerTieRodGeometry(
  item: FaceFeatureItem,
  config: ReducerConfig,
  transitions?: Record<WallId, ResolvedWallTransition>
): CurvedTieRodSolution {
  const tr = transitions ?? resolveWallTransitions(config);
  const axis: TieRodAxis = item.tieRodAxis ?? getReducerDefaultTieRodAxis(config);
  const primaryWall: WallId = getTieRodPrimaryFace(axis);
  const oppWall: WallId = getOppositeWall(primaryWall);
  const primaryProf = computeWallProfileBreakdown(primaryWall, config, tr);
  const oppProf = computeWallProfileBreakdown(oppWall, config, tr);

  const size: TieRodSize = item.tieRodSize ?? 'M10';
  const holeD = getTieRodHoleDiameterMm(size);
  const holeR = holeD * 0.5;
  const nutH = size === 'M12' ? 10 : 8;
  const hwClear = 1.0 + 2.0 + nutH + 4.0; // silicone 1 + washer 2 + nut + 4 mm clear bend shoulder

  // 1. Evaluate desired anchor position on primaryWall (without recursive solveTieRod call)
  const pFrame = getReducerFaceMetrics(primaryWall, config, tr);
  const LdevP = primaryProf.totalDevelopedLengthMm;
  let m1A: number;
  if (item.axis1Centered) {
    m1A = (LdevP - holeD) * 0.5;
  } else if (item.axis1Ref === 'refA') {
    m1A = item.axis1OffsetMm;
  } else {
    m1A = LdevP - holeD - item.axis1OffsetMm;
  }
  m1A = Math.max(holeR + 2, Math.min(Math.max(holeR + 2, LdevP - holeD - holeR - 2), m1A));
  const vNom = LdevP - (m1A + holeD * 0.5);
  const halfL = config.L * 0.5;
  const zEdgePad = holeR + 4;
  let shaftWorldZ = Math.max(
    -halfL + zEdgePad,
    Math.min(halfL - zEdgePad, unfoldedVToWorldZ(vNom, primaryProf, config.L))
  );

  // Keep tie-rod holes strictly clear of any Mặt chuyển vuông fold line on BOTH opposing walls!
  const foldClearMm = holeR + REDUCER_FOLD_LINE_CLEARANCE_MM;
  const foldLinesZ: number[] = [];
  for (const pr of [primaryProf, oppProf]) {
    if (!pr.isFlat && pr.collarC1Mm > 0.25) foldLinesZ.push(pr.z1Bend);
    if (!pr.isFlat && pr.collarC2Mm > 0.25) foldLinesZ.push(pr.z2Bend);
  }
  if (foldLinesZ.length > 0) {
    const zMinValid = -halfL + zEdgePad;
    const zMaxValid = halfL - zEdgePad;
    for (let pass = 0; pass < 3; pass++) {
      let shifted = false;
      for (const zFold of foldLinesZ) {
        const dist = shaftWorldZ - zFold;
        if (Math.abs(dist) < foldClearMm) {
          const candNeg = zFold - foldClearMm;
          const candPos = zFold + foldClearMm;
          const negOk = candNeg >= zMinValid;
          const posOk = candPos <= zMaxValid;
          if (negOk && posOk) {
            shaftWorldZ = Math.abs(shaftWorldZ - candNeg) <= Math.abs(shaftWorldZ - candPos) ? candNeg : candPos;
          } else if (negOk) {
            shaftWorldZ = candNeg;
          } else if (posOk) {
            shaftWorldZ = candPos;
          }
          shifted = true;
        }
      }
      if (!shifted) break;
    }
    shaftWorldZ = Math.max(zMinValid, Math.min(zMaxValid, shaftWorldZ));
  }

  // Local transverse coordinate along primary wall at shaftWorldZ
  const bP = evalWallTransverseBoundsAtZ(primaryWall, shaftWorldZ, config, tr);
  const span2P = bP.width;
  const midUP = (bP.uStart + bP.uEnd) * 0.5;
  const s2P = pFrame.axis2.refASign;
  let uNom: number;
  if (item.axis2Centered) {
    uNom = midUP;
  } else if (item.axis2Ref === 'refA') {
    uNom = midUP + s2P * (span2P * 0.5 - item.axis2OffsetMm - holeD * 0.5);
  } else {
    uNom = midUP - s2P * (span2P * 0.5 - item.axis2OffsetMm - holeD * 0.5);
  }

  // Clamp transverse coordinate safely inside the interior cross-section at shaftWorldZ
  // Note: primaryWall is 'top' (eU = -X, eN = -Y) for vertical, and 'right' (eU = +Y, eN = -X) for horizontal!
  let shaftTransverseMm: number;
  let P0Primary: Vec3;
  let P0Opp: Vec3;
  let clearSpanMm: number;
  let axisDir: Vec3;

  if (axis === 'vertical') {
    const rawWorldX = uNom * primaryProf.eU.x; // top eU.x = -1 -> worldX = -uNom
    const xLeft = evalWallInwardCoordAtZ('left', shaftWorldZ, config, tr);
    const xRight = -evalWallInwardCoordAtZ('right', shaftWorldZ, config, tr);
    const minX = xLeft + holeR + 4;
    const maxX = xRight - holeR - 4;
    shaftTransverseMm =
      maxX > minX ? Math.max(minX, Math.min(maxX, rawWorldX)) : (xLeft + xRight) * 0.5;
    const yTop = -evalWallInwardCoordAtZ('top', shaftWorldZ, config, tr);
    const yBot = evalWallInwardCoordAtZ('bottom', shaftWorldZ, config, tr);
    P0Primary = { x: shaftTransverseMm, y: yTop, z: shaftWorldZ };
    P0Opp = { x: shaftTransverseMm, y: yBot, z: shaftWorldZ };
    clearSpanMm = Math.max(12, yTop - yBot);
    axisDir = { x: 0, y: -1, z: 0 }; // top -> bottom (matches primaryProf.eN)
  } else {
    const rawWorldY = uNom * primaryProf.eU.y; // right eU.y = +1 -> worldY = +uNom
    const yBot = evalWallInwardCoordAtZ('bottom', shaftWorldZ, config, tr);
    const yTop = -evalWallInwardCoordAtZ('top', shaftWorldZ, config, tr);
    const minY = yBot + holeR + 4;
    const maxY = yTop - holeR - 4;
    shaftTransverseMm =
      maxY > minY ? Math.max(minY, Math.min(maxY, rawWorldY)) : (yBot + yTop) * 0.5;
    const xLeft = evalWallInwardCoordAtZ('left', shaftWorldZ, config, tr);
    const xRight = -evalWallInwardCoordAtZ('right', shaftWorldZ, config, tr);
    // primaryWall === 'right' (x = xRight), oppWall === 'left' (x = xLeft), axisDir === right.eN (-X)!
    P0Primary = { x: xRight, y: shaftTransverseMm, z: shaftWorldZ };
    P0Opp = { x: xLeft, y: shaftTransverseMm, z: shaftWorldZ };
    clearSpanMm = Math.max(12, xRight - xLeft);
    axisDir = { x: -1, y: 0, z: 0 }; // right -> left (matches primaryProf.eN)
  }

  const getRegionAndSlope = (
    prof: WallProfileBreakdown
  ): { regionId: FacePlanarRegionId; isSloped: boolean; nIn: Vec3; alpha: number } => {
    if (!prof.isFlat && prof.collarC1Mm > 0.25 && shaftWorldZ >= prof.z1Bend - 1e-4) {
      return { regionId: 'collar_c1', isSloped: false, nIn: prof.eN, alpha: 0 };
    }
    if (!prof.isFlat && prof.collarC2Mm > 0.25 && shaftWorldZ <= prof.z2Bend + 1e-4) {
      return { regionId: 'collar_c2', isSloped: false, nIn: prof.eN, alpha: 0 };
    }
    const alpha = prof.isFlat ? 0 : Math.abs(prof.alphaRad);
    return {
      regionId: 'body',
      isSloped: alpha > 0.005,
      nIn: alpha > 0.005 ? prof.bodyEy : prof.eN,
      alpha,
    };
  };

  const info1 = getRegionAndSlope(primaryProf);
  const info2 = getRegionAndSlope(oppProf);
  const bothSloped = info1.isSloped && info2.isSloped;

  const solveOneEnd = (
    wall: WallId,
    prof: WallProfileBreakdown,
    P0: Vec3,
    inwardShaftDir: Vec3,
    info: { regionId: FacePlanarRegionId; isSloped: boolean; nIn: Vec3; alpha: number }
  ): TieRodEndpointSolution => {
    const Ldev = prof.totalDevelopedLengthMm;
    if (!info.isSloped) {
      const u = P0.x * prof.eU.x + P0.y * prof.eU.y + P0.z * prof.eU.z;
      const v = worldZToUnfoldedV(P0.z, prof, config.L);
      return {
        wall,
        regionId: info.regionId,
        pierceWorldMm: P0,
        inwardNormal: info.nIn,
        holeLocalX: round1(u),
        holeLocalZ: round1(v - Ldev * 0.5),
        isSloped: false,
        slopeAngleRad: 0,
        bendApexDistMm: 0,
        bendTangentMm: 0,
      };
    }

    // Workshop 50–100 mm (5–10 cm) bend zone; strictly capped <= 45% clearSpan per side so opposite bends NEVER cross!
    const maxZoneForSpan = bothSloped
      ? Math.max(0, Math.min((clearSpanMm - 6) * 0.48, clearSpanMm * 0.45))
      : Math.max(0, Math.min(clearSpanMm - 10, clearSpanMm * 0.85));
    let targetZone: number;
    if (clearSpanMm >= 150 && maxZoneForSpan >= 50) {
      targetZone = Math.min(100, Math.max(50, Math.min(85, clearSpanMm * 0.28)));
      targetZone = Math.min(targetZone, maxZoneForSpan);
    } else {
      targetZone = Math.min(maxZoneForSpan, Math.max(hwClear + 6, clearSpanMm * (bothSloped ? 0.36 : 0.52)));
    }

    const cosA = Math.cos(info.alpha);
    const nz = info.nIn.z; // = sin(prof.alphaRad)
    const zMinBody = prof.z2Bend + (prof.collarC2Mm > 0.25 ? REDUCER_FOLD_LINE_CLEARANCE_MM : 0) + holeR + 2;
    const zMaxBody = prof.z1Bend - (prof.collarC1Mm > 0.25 ? REDUCER_FOLD_LINE_CLEARANCE_MM : 0) - holeR - 2;
    const u0 = P0.x * prof.eU.x + P0.y * prof.eU.y + P0.z * prof.eU.z;

    const clampDApexToBounds = (rawD: number): number => {
      let d = Math.max(0, Math.min(rawD, maxZoneForSpan));
      if (Math.abs(nz) > 1e-5) {
        const zShiftPerMm = -cosA * nz;
        const rawPierceZ = shaftWorldZ + d * zShiftPerMm;
        if (rawPierceZ < zMinBody && zShiftPerMm < 0) {
          d = Math.max(0, Math.min(d, (zMinBody - shaftWorldZ) / zShiftPerMm));
        } else if (rawPierceZ > zMaxBody && zShiftPerMm > 0) {
          d = Math.max(0, Math.min(d, (zMaxBody - shaftWorldZ) / zShiftPerMm));
        }
      }
      const testPierceZ = shaftWorldZ - d * cosA * nz;
      const bAtPierce = evalWallTransverseBoundsAtZ(wall, testPierceZ, config, tr);
      if (u0 < bAtPierce.uStart + holeR + 2 || u0 > bAtPierce.uEnd - holeR - 2) {
        let lo = 0;
        let hi = d;
        for (let it = 0; it < 10; it++) {
          const mid = (lo + hi) * 0.5;
          const mz = shaftWorldZ - mid * cosA * nz;
          const mb = evalWallTransverseBoundsAtZ(wall, mz, config, tr);
          if (u0 >= mb.uStart + holeR + 2 && u0 <= mb.uEnd - holeR - 2) lo = mid;
          else hi = mid;
        }
        d = lo;
      }
      return d;
    };

    // Solve bend apex distance dApex so pierced point stays inside sloped body Z & U bounds
    let dApex = clampDApexToBounds(targetZone * 0.68);
    // If initial dApex leaves too little clearance past inner nut/washer, try stretching up to maxZoneForSpan
    if (dApex * cosA - hwClear < 2.0 && maxZoneForSpan > dApex + 0.5) {
      const neededD = (hwClear + 3.0) / Math.max(0.2, cosA);
      const stretched = clampDApexToBounds(Math.min(maxZoneForSpan, neededD));
      if (stretched > dApex) dApex = stretched;
    }

    const hPerp = dApex * cosA;
    // Strictly guarantee bend curve starts strictly AFTER inner hex nut + washer + sealant (hPerp - bendTangentMm >= hwClear)!
    const availForTangent = hPerp - hwClear;
    const bendTangentMm =
      dApex >= 4 && availForTangent >= 1.5
        ? Math.min(targetZone * 0.32, availForTangent)
        : 0;
    const canSmoothBend = dApex >= 4 && bendTangentMm >= 1.5;

    // Exact piercing point on wall plane: P_pierce = P0 + dApex*inwardShaftDir - hPerp*nIn
    const pierceWorldMm: Vec3 = {
      x: P0.x + inwardShaftDir.x * dApex - info.nIn.x * hPerp,
      y: P0.y + inwardShaftDir.y * dApex - info.nIn.y * hPerp,
      z: P0.z + inwardShaftDir.z * dApex - info.nIn.z * hPerp,
    };
    const uPierce =
      pierceWorldMm.x * prof.eU.x + pierceWorldMm.y * prof.eU.y + pierceWorldMm.z * prof.eU.z;
    const vPierce = worldZToUnfoldedV(pierceWorldMm.z, prof, config.L);

    return {
      wall,
      regionId: info.regionId,
      pierceWorldMm,
      inwardNormal: info.nIn,
      holeLocalX: round1(uPierce),
      holeLocalZ: round1(vPierce - Ldev * 0.5),
      isSloped: canSmoothBend,
      slopeAngleRad: info.alpha,
      bendApexDistMm: round1(dApex),
      bendTangentMm: round1(bendTangentMm),
    };
  };

  const primaryEnd = solveOneEnd(primaryWall, primaryProf, P0Primary, axisDir, info1);
  const oppositeEnd = solveOneEnd(
    oppWall,
    oppProf,
    P0Opp,
    { x: -axisDir.x, y: -axisDir.y, z: -axisDir.z },
    info2
  );

  return {
    axis,
    primaryEnd,
    oppositeEnd,
    clearSpanMm: round1(clearSpanMm),
    shaftWorldZ: round1(shaftWorldZ),
    shaftTransverseMm: round1(shaftTransverseMm),
  };
}

/**
 * Generates any of the 7 workshop proportional tie-rod layouts (`1 | 2 | 4 | 5 | 6 | 7 | 9`)
 * scaled to the actual trapezoidal cross-section of `Côn thu vuông - vuông`:
 * - Axial row spacing uses the workshop `280 / 1110` ratio (clamped safely inside end notches)
 * - Transverse rod spacing at each row Z scales proportionally to the ACTUAL local width `S(z)`
 *   at that axial position (narrower row near Kết nối 2, wider row near Kết nối 1)!
 */
export function buildReducerTieRodPatternBatch(
  pattern: TieRodPatternCount,
  config: ReducerConfig,
  opts: { size: TieRodSize; axis: TieRodAxis }
): FaceFeatureItem[] {
  const tr = resolveWallTransitions(config);
  const { size, axis } = opts;
  const primaryFace = getTieRodPrimaryFace(axis);
  const holeD = getTieRodHoleDiameterMm(size);
  const prof = computeWallProfileBreakdown(primaryFace, config, tr);
  const Ldev = prof.totalDevelopedLengthMm;
  const halfL = config.L * 0.5;

  // Axial inset d scaled proportionally to L (280/1110) and kept clear of both end notches
  const endClr1 = Math.max(24, getEndNotchClearanceMm(config.c1) + 12);
  const endClr2 = Math.max(24, getEndNotchClearanceMm(config.c2) + 12);
  const rawD = Math.round(config.L * TIE_ROD_LAYOUT_SPEC.endInsetRatio);
  const maxSafeD = Math.max(20, (config.L - 40) * 0.38);
  const dC1 = Math.min(maxSafeD, Math.max(endClr1, rawD));
  const dC2 = Math.min(maxSafeD, Math.max(endClr2, rawD));

  const zC1 = halfL - dC1;
  const zC2 = -halfL + dC2;
  const zMid = 0;

  // Helper: clamp a row Z slightly off a `Mặt chuyển vuông` fold line if it sits right on one
  const avoidFoldZ = (z: number): number => {
    if (prof.isFlat) return z;
    const minSep = holeD * 0.5 + 8;
    if (prof.collarC1Mm > 0.25 && Math.abs(z - prof.z1Bend) < minSep) {
      return prof.z1Bend - minSep;
    }
    if (prof.collarC2Mm > 0.25 && Math.abs(z - prof.z2Bend) < minSep) {
      return prof.z2Bend + minSep;
    }
    return z;
  };

  type RowSpec = { worldZ: number; fracs: number[]; isAxialMid: boolean };
  let rows: RowSpec[];
  switch (pattern) {
    case 1:
      rows = [{ worldZ: zMid, fracs: [0.5], isAxialMid: true }];
      break;
    case 2:
      rows = [{ worldZ: zMid, fracs: [1 / 3, 2 / 3], isAxialMid: true }];
      break;
    case 4:
      rows = [
        { worldZ: zC1, fracs: [1 / 3, 2 / 3], isAxialMid: false },
        { worldZ: zC2, fracs: [1 / 3, 2 / 3], isAxialMid: false },
      ];
      break;
    case 5:
      rows = [
        { worldZ: zC1, fracs: [1 / 3, 2 / 3], isAxialMid: false },
        { worldZ: zMid, fracs: [0.5], isAxialMid: true },
        { worldZ: zC2, fracs: [1 / 3, 2 / 3], isAxialMid: false },
      ];
      break;
    case 6:
      rows = [
        { worldZ: zC1, fracs: [0.25, 0.5, 0.75], isAxialMid: false },
        { worldZ: zC2, fracs: [0.25, 0.5, 0.75], isAxialMid: false },
      ];
      break;
    case 7:
      rows = [
        { worldZ: zC1, fracs: [1 / 3, 2 / 3], isAxialMid: false },
        { worldZ: zMid, fracs: [0.25, 0.5, 0.75], isAxialMid: true },
        { worldZ: zC2, fracs: [1 / 3, 2 / 3], isAxialMid: false },
      ];
      break;
    case 9:
      rows = [
        { worldZ: zC1, fracs: [0.25, 0.5, 0.75], isAxialMid: false },
        { worldZ: zMid, fracs: [0.25, 0.5, 0.75], isAxialMid: true },
        { worldZ: zC2, fracs: [0.25, 0.5, 0.75], isAxialMid: false },
      ];
      break;
  }

  const out: FaceFeatureItem[] = [];
  for (const row of rows) {
    const wz = avoidFoldZ(row.worldZ);
    const vPos = worldZToUnfoldedV(wz, prof, config.L);
    const d1FromC1 = Math.max(
      holeD * 0.5 + 4,
      Math.min(Ldev - holeD * 0.5 - 4, Ldev - vPos - holeD * 0.5)
    );
    const bLocal = evalWallTransverseBoundsAtZ(primaryFace, wz, config, tr);
    const localS = Math.max(holeD + 16, bLocal.width);

    for (const frac of row.fracs) {
      const m2A = Math.max(
        holeD * 0.5 + 4,
        Math.min(localS - holeD - holeD * 0.5 - 4, localS * frac - holeD * 0.5)
      );
      out.push({
        id: generateFaceFeatureId(),
        enabled: true,
        featureCategory: 'tie_rod',
        face: primaryFace,
        holeType: 'round',
        rectWidthMm: holeD,
        rectLengthMm: holeD,
        diameterMm: holeD,
        diameterToleranceMode: 'hole_exact',
        ovalSizingMode: 'two_margins',
        ovalOrientation: 'along_axis1',
        ovalSymmetric: true,
        ovalMargin1Mm: 10,
        ovalMargin2Mm: 10,
        ovalDirectBMm: holeD,
        axis1Ref: 'refA',
        axis1OffsetMm: round1(d1FromC1),
        axis1Centered: row.isAxialMid && Math.abs(prof.collarC1Mm - prof.collarC2Mm) <= 0.25,
        axis2Ref: 'refA',
        axis2OffsetMm: round1(m2A),
        axis2Centered: Math.abs(frac - 0.5) < 1e-4,
        attachmentType: 'none',
        collarLengthMm: DEFAULT_COLLAR_LENGTH_MM,
        rollBeadsEnabled: false,
        rectBaseFlangeWidthMm: DEFAULT_RECT_BASE_FLANGE_MM,
        rectOuterEnd: createDefaultEndConnection('plain'),
        rectBaseEdgeOverrides: {},
        accessDoorVariant: 'sheet_metal',
        accessDoorHingeEdge: 'left',
        accessDoorHingeCount: 2,
        accessDoorLatchCount: 2,
        nippleLengthMm: DEFAULT_THREADED_NIPPLE_LENGTH_MM,
        lugStyle: 'v_bracket',
        lugWidthMm: DEFAULT_LUG_WIDTH_MM,
        lugBaseLegMm: DEFAULT_LUG_BASE_LEG_MM,
        lugProjectLegMm: DEFAULT_LUG_PROJECT_LEG_MM,
        lugThicknessMm: DEFAULT_LUG_THICKNESS_MM,
        lugHoleShape: 'oval',
        lugHoleDiameterMm: 12,
        lugRotationDeg: 0,
        tieRodSize: size,
        tieRodAxis: axis,
      });
    }
  }

  return out;
}

/**
 * Creates a memoizable `FaceHostAdapter` binding `Côn thu vuông - vuông` cleanly to
 * the shared `src/addons/face-features/` engine (rules, UI, dragging, mirroring, and bent tie rods).
 */
export function createReducerFaceHostAdapter(config: ReducerConfig): FaceHostAdapter {
  const transitions = resolveWallTransitions(config);
  const metricsCache = new Map<FaceId, FaceMetrics>();

  return {
    getFaceMetrics(face: FaceId): FaceMetrics {
      let cached = metricsCache.get(face);
      if (!cached) {
        cached = getReducerFaceMetrics(face, config, transitions);
        metricsCache.set(face, cached);
      }
      return cached;
    },
    getDefaultTieRodAxis(): TieRodAxis {
      return getReducerDefaultTieRodAxis(config);
    },
    getTieRodAxisSpanMm(axis: TieRodAxis) {
      return getReducerTieRodAxisSpanMm(config, axis);
    },
    buildTieRodPatternBatch(pattern, opts) {
      return buildReducerTieRodPatternBatch(pattern, config, opts);
    },
    solveTieRod(item: FaceFeatureItem): CurvedTieRodSolution | null {
      return solveReducerTieRodGeometry(item, config, transitions);
    },
  };
}
