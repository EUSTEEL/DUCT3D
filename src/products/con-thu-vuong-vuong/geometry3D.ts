import * as THREE from 'three';
import { MM_TO_M, TDC_GROOVE_DEPTH_MM } from '../../core/constants';
import {
  buildSingleEndAccessories,
  type BuiltAccessoryMesh,
  type BuiltFaceLabel,
  type ExtendedMaterialZone,
} from '../../core/flanges/endConnectionBuilder';
import { computeRibLayout, indexToPartCode } from '../../core/rules/ductRules';
import { bichVHasTurnedLip, getEndCapEdgeSeam } from '../../core/rules/endConnectionRules';
import type { CornerId, EndConnectionConfig, WallId } from '../../core/types/duct';
import {
  buildReducerFaceDescriptors,
  computeWallProfileBreakdown,
  evalWallInnerPoint3D,
  evalWallTransverseBoundsAtZ,
  getNeighborWallsForWall,
  type WallProfileBreakdown,
} from './faceGeometry';
import {
  getEndSeamStop3DMm,
  getWallCorners,
  resolveReducerPieces,
  resolveReducerSeams,
  resolveWallTransitions,
} from './rules';
import type {
  ReducerConfig,
  ReducerCornerSeam,
  ReducerFaceDescriptor,
  ResolvedWallTransition,
  Vec3,
} from './types';

const MALE_BEVEL_RAD = (8 * Math.PI) / 180;
const NEP_C_CORNER_CHAMFER_MM = 3.5;

export interface ReducerHingeNode {
  id: string;
  endKey?: 'c1' | 'c2';
  cornerId?: CornerId;
  wall?: WallId;
  /** Hinge pivot in parent's local frame (meters) */
  pivotM: [number, number, number];
  /** Static in-plane Y rotation aligning local +Z along a slanted seam edge (never animates) */
  staticRotYRad?: number;
  /** Animated bend axis ('x' for end flanges & transition collars; 'z' for seams & 90° wall bends) */
  axis: 'x' | 'z';
  /** Folded angle (rad) at unfold = 0%; smoothly goes -> 0 at unfold = 100% */
  foldedAngleRad: number;
  /** True for Pittsburgh hammer-over lip animated by Chưa gò mí <-> Đã gò mí */
  usesSeamLock?: boolean;
  /** True for body-level folds (Mặt chuyển vuông collar bends & L/U 90° bends) */
  isBodyFold?: boolean;
  /** Optional static child offset inside rotated child frame (meters) */
  childOffsetM?: [number, number, number];
  geometry: THREE.BufferGeometry | null;
  edgesGeometry: THREE.EdgesGeometry | null;
  faceLabel?: BuiltFaceLabel;
  children: ReducerHingeNode[];
}

export interface ReducerPieceRig {
  id: string;
  partCode: string;
  name: string;
  walls: WallId[];
  rootWall: WallId;
  rootNode: ReducerHingeNode;
  foldedOriginMm: [number, number, number];
  foldedQuat: [number, number, number, number];
  flatBoundsLocalMm: { minX: number; maxX: number; minZ: number; maxZ: number };
  flatLayoutCenterXMm: number;
  flatLayoutCenterZMm: number;
  explodeDir: [number, number, number];
}

export interface ReducerWeldBeadRig {
  id: string;
  cornerId: CornerId;
  geometry: THREE.BufferGeometry;
}

export interface UnfoldableReducerRig {
  pieces: ReducerPieceRig[];
  weldBeads: ReducerWeldBeadRig[];
  accessories: BuiltAccessoryMesh[];
  faceDescriptors: Record<WallId, ReducerFaceDescriptor>;
  seams: ReducerCornerSeam[];
  maxCrossMm: number;
  L: number;
}

export interface ReducerPieceRuntimePose {
  positionM: [number, number, number];
  quaternion: [number, number, number, number];
  bodyFoldFactor: number;
  detailFoldFactor: number;
}

interface ZoneBuf {
  positions: number[];
  uvs: number[];
}

function createEmptyZoneBuffers(): Record<ExtendedMaterialZone, ZoneBuf> {
  return {
    0: { positions: [], uvs: [] },
    1: { positions: [], uvs: [] },
    2: { positions: [], uvs: [] },
    3: { positions: [], uvs: [] },
    4: { positions: [], uvs: [] },
    5: { positions: [], uvs: [] },
  };
}

function pushTri(
  buf: ZoneBuf,
  a: [number, number, number],
  auv: [number, number],
  b: [number, number, number],
  buv: [number, number],
  c: [number, number, number],
  cuv: [number, number]
): void {
  buf.positions.push(
    a[0] * MM_TO_M, a[1] * MM_TO_M, a[2] * MM_TO_M,
    b[0] * MM_TO_M, b[1] * MM_TO_M, b[2] * MM_TO_M,
    c[0] * MM_TO_M, c[1] * MM_TO_M, c[2] * MM_TO_M
  );
  buf.uvs.push(auv[0], auv[1], buv[0], buv[1], cuv[0], cuv[1]);
}

function pushQuad(
  buf: ZoneBuf,
  a: [number, number, number],
  auv: [number, number],
  b: [number, number, number],
  buv: [number, number],
  c: [number, number, number],
  cuv: [number, number],
  d: [number, number, number],
  duv: [number, number]
): void {
  pushTri(buf, a, auv, b, buv, c, cuv);
  pushTri(buf, a, auv, c, cuv, d, duv);
}

function finalizeZoneGeometry(
  zoneBuffers: Record<ExtendedMaterialZone, ZoneBuf>
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const geom = new THREE.BufferGeometry();
  let offset = 0;
  const zones: ExtendedMaterialZone[] = [0, 1, 2, 3, 4, 5];
  for (const z of zones) {
    const zb = zoneBuffers[z];
    const count = zb.positions.length / 3;
    if (count > 0) {
      for (let i = 0; i < zb.positions.length; i++) positions.push(zb.positions[i]);
      for (let i = 0; i < zb.uvs.length; i++) uvs.push(zb.uvs[i]);
      geom.addGroup(offset, count, z);
      offset += count;
    }
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function basisToQuaternion(ex: Vec3, ey: Vec3, ez: Vec3): THREE.Quaternion {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(ex.x, ex.y, ex.z),
    new THREE.Vector3(ey.x, ey.y, ey.z),
    new THREE.Vector3(ez.x, ez.y, ez.z)
  );
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

// ---------------------------------------------------------------------------
// 1. Piecewise-Planar Trapezoidal Sheet Panel Builder (with Parallel Stiffener Ribs)
// ---------------------------------------------------------------------------

interface PanelSlice {
  zLocal: number;
  uStart: number;
  uEnd: number;
}

function interpolateSlice(slices: readonly PanelSlice[], zLocal: number): { uStart: number; uEnd: number } {
  if (slices.length === 0) return { uStart: 0, uEnd: 0 };
  if (zLocal <= slices[0].zLocal) return { uStart: slices[0].uStart, uEnd: slices[0].uEnd };
  const last = slices[slices.length - 1];
  if (zLocal >= last.zLocal) return { uStart: last.uStart, uEnd: last.uEnd };
  for (let i = 0; i < slices.length - 1; i++) {
    const a = slices[i];
    const b = slices[i + 1];
    if (zLocal <= b.zLocal + 1e-6) {
      const f = (zLocal - a.zLocal) / Math.max(1e-6, b.zLocal - a.zLocal);
      return {
        uStart: a.uStart + (b.uStart - a.uStart) * f,
        uEnd: a.uEnd + (b.uEnd - a.uEnd) * f,
      };
    }
  }
  return { uStart: last.uStart, uEnd: last.uEnd };
}

/**
 * Builds a watertight thick planar panel spanning `z ∈ [zMin, zMax]` whose left/right boundaries
 * follow `slices` (trapezoid or piecewise polygon from adjacent collars), with straight embossed
 * stiffener ribs running strictly parallel to Kết nối 1 / Kết nối 2 (along X).
 */
function buildTrapezoidPanelGeometry(
  slices: readonly PanelSlice[],
  t: number,
  ribLocalZs: readonly number[],
  edgeZones: {
    negX: ExtendedMaterialZone | null;
    posX: ExtendedMaterialZone | null;
    negZ: ExtendedMaterialZone | null;
    posZ: ExtendedMaterialZone | null;
  }
): THREE.BufferGeometry {
  const zoneBuffers = createEmptyZoneBuffers();
  if (slices.length < 2) return finalizeZoneGeometry(zoneBuffers);

  const zMin = slices[0].zLocal;
  const zMax = slices[slices.length - 1].zLocal;
  const spanZ = Math.max(1e-3, zMax - zMin);
  const uvScale = 1 / 280;
  const ribHalfW = 7.2;
  const ribDepth = Math.max(1.3, Math.min(2.2, t * 2.0));
  const hasRibs = ribLocalZs.length > 0;
  const edgeStripZ = Math.min(3.5, spanZ * 0.1);

  // Collect Z breaks: slice knees + edge strips + rib cross-section profiles
  const rawZ: number[] = slices.map((s) => s.zLocal);
  if (edgeZones.negZ !== null) rawZ.push(zMin + edgeStripZ);
  if (edgeZones.posZ !== null) rawZ.push(zMax - edgeStripZ);
  if (hasRibs) {
    for (const rz of ribLocalZs) {
      rawZ.push(rz - ribHalfW, rz - ribHalfW * 0.52, rz, rz + ribHalfW * 0.52, rz + ribHalfW);
    }
  }
  rawZ.sort((a, b) => a - b);
  const zBreaks: number[] = [];
  for (const zv of rawZ) {
    if (zv < zMin - 1e-4 || zv > zMax + 1e-4) continue;
    const cl = Math.max(zMin, Math.min(zMax, zv));
    if (zBreaks.length === 0 || cl - zBreaks[zBreaks.length - 1] > 0.25) {
      zBreaks.push(cl);
    }
  }
  if (zBreaks[zBreaks.length - 1] < zMax - 0.05) zBreaks.push(zMax);

  // Normalized transverse s ∈ [0..1] grid breaks (for smooth rib end-ramps and optional edge bend strips)
  const rawS: number[] = [0, 1];
  if (edgeZones.negX !== null) rawS.push(0.025);
  if (edgeZones.posX !== null) rawS.push(0.975);
  if (hasRibs) {
    rawS.push(0.08, 0.13, 0.18, 0.82, 0.87, 0.92);
  }
  rawS.sort((a, b) => a - b);
  const sBreaks: number[] = [];
  for (const sv of rawS) {
    if (sBreaks.length === 0 || sv - sBreaks[sBreaks.length - 1] > 0.008) {
      sBreaks.push(sv);
    }
  }
  if (sBreaks[sBreaks.length - 1] < 0.999) sBreaks.push(1);

  const evalRibDispY = (s: number, widthAtZ: number, z: number): number => {
    if (!hasRibs || widthAtZ < 45) return 0;
    const along = s * widthAtZ;
    const margin = Math.min(24, widthAtZ * 0.12);
    const ramp = Math.min(16, widthAtZ * 0.08);
    const fade =
      smoothstep(margin, margin + ramp, along) *
      smoothstep(margin, margin + ramp, widthAtZ - along);
    if (fade <= 1e-4) return 0;
    let maxBump = 0;
    for (const rz of ribLocalZs) {
      const d = Math.abs(z - rz);
      if (d < ribHalfW) {
        const w = 0.5 * (1 + Math.cos((Math.PI * d) / ribHalfW));
        if (w > maxBump) maxBump = w;
      }
    }
    return -maxBump * fade * ribDepth; // emboss outward (-Y)
  };

  for (let iz = 0; iz < zBreaks.length - 1; iz++) {
    const z0 = zBreaks[iz];
    const z1 = zBreaks[iz + 1];
    const zMid = (z0 + z1) * 0.5;
    const b0 = interpolateSlice(slices, z0);
    const b1 = interpolateSlice(slices, z1);
    const w0 = Math.max(1, b0.uEnd - b0.uStart);
    const w1 = Math.max(1, b1.uEnd - b1.uStart);
    const v0 = (z0 - zMin) * uvScale;
    const v1 = (z1 - zMin) * uvScale;

    for (let is = 0; is < sBreaks.length - 1; is++) {
      const s0 = sBreaks[is];
      const s1 = sBreaks[is + 1];
      const sMid = (s0 + s1) * 0.5;

      const x00 = b0.uStart + s0 * w0;
      const x10 = b0.uStart + s1 * w0;
      const x01 = b1.uStart + s0 * w1;
      const x11 = b1.uStart + s1 * w1;

      const u00 = x00 * uvScale;
      const u10 = x10 * uvScale;
      const u01 = x01 * uvScale;
      const u11 = x11 * uvScale;

      let zone: ExtendedMaterialZone = 0;
      if (edgeZones.negX !== null && sMid < 0.026) zone = edgeZones.negX;
      else if (edgeZones.posX !== null && sMid > 0.974) zone = edgeZones.posX;
      else if (edgeZones.negZ !== null && zMid < zMin + edgeStripZ + 0.1) zone = edgeZones.negZ;
      else if (edgeZones.posZ !== null && zMid > zMax - edgeStripZ - 0.1) zone = edgeZones.posZ;
      const buf = zoneBuffers[zone];

      const d00 = evalRibDispY(s0, w0, z0);
      const d10 = evalRibDispY(s1, w0, z0);
      const d11 = evalRibDispY(s1, w1, z1);
      const d01 = evalRibDispY(s0, w1, z1);

      // Inner face (+Y normal)
      pushQuad(
        buf,
        [x00, d00, z0], [u00, v0],
        [x01, d01, z1], [u01, v1],
        [x11, d11, z1], [u11, v1],
        [x10, d10, z0], [u10, v0]
      );
      // Outer face (-Y normal)
      pushQuad(
        buf,
        [x00, -t + d00, z0], [u00, v0],
        [x10, -t + d10, z0], [u10, v0],
        [x11, -t + d11, z1], [u11, v1],
        [x01, -t + d01, z1], [u01, v1]
      );
    }

    // Left slanted edge cap (-X side)
    const negXBuf = zoneBuffers[edgeZones.negX ?? 0];
    const segLenL = Math.hypot(b1.uStart - b0.uStart, z1 - z0) * uvScale;
    pushQuad(
      negXBuf,
      [b0.uStart, -t, z0], [0, 0],
      [b1.uStart, -t, z1], [0, segLenL],
      [b1.uStart, 0, z1], [t * uvScale, segLenL],
      [b0.uStart, 0, z0], [t * uvScale, 0]
    );
    // Right slanted edge cap (+X side)
    const posXBuf = zoneBuffers[edgeZones.posX ?? 0];
    const segLenR = Math.hypot(b1.uEnd - b0.uEnd, z1 - z0) * uvScale;
    pushQuad(
      posXBuf,
      [b0.uEnd, -t, z0], [0, 0],
      [b0.uEnd, 0, z0], [t * uvScale, 0],
      [b1.uEnd, 0, z1], [t * uvScale, segLenR],
      [b1.uEnd, -t, z1], [0, segLenR]
    );
  }

  // +Z and -Z end thickness caps
  const bMin = slices[0];
  const bMax = slices[slices.length - 1];
  const negZBuf = zoneBuffers[edgeZones.negZ ?? 0];
  const posZBuf = zoneBuffers[edgeZones.posZ ?? 0];
  pushQuad(
    negZBuf,
    [bMin.uStart, -t, zMin], [0, 0],
    [bMin.uStart, 0, zMin], [0, t * uvScale],
    [bMin.uEnd, 0, zMin], [(bMin.uEnd - bMin.uStart) * uvScale, t * uvScale],
    [bMin.uEnd, -t, zMin], [(bMin.uEnd - bMin.uStart) * uvScale, 0]
  );
  pushQuad(
    posZBuf,
    [bMax.uStart, -t, zMax], [0, 0],
    [bMax.uEnd, -t, zMax], [(bMax.uEnd - bMax.uStart) * uvScale, 0],
    [bMax.uEnd, 0, zMax], [(bMax.uEnd - bMax.uStart) * uvScale, t * uvScale],
    [bMax.uStart, 0, zMax], [0, t * uvScale]
  );

  return finalizeZoneGeometry(zoneBuffers);
}

// ---------------------------------------------------------------------------
// 2. Integral Flange & Slanted Seam Strip Geometry Builders (matching core specs)
// ---------------------------------------------------------------------------

function buildAxialStripGeometry(
  x0: number,
  x1: number,
  lenMm: number,
  t: number,
  endSign: 1 | -1,
  zone: ExtendedMaterialZone,
  opts?: {
    miterStartMm?: number;
    miterEndMm?: number;
    sideVIndent?: boolean;
    tdcRibRidge?: boolean;
  }
): THREE.BufferGeometry {
  const zoneBuffers = createEmptyZoneBuffers();
  const buf = zoneBuffers[zone];
  const halfT = t * 0.5;
  const uvScale = 1 / 280;
  const zMin = Math.min(0, endSign * lenMm);
  const zMax = Math.max(0, endSign * lenMm);
  const mS = Math.max(0, Math.min(opts?.miterStartMm ?? 0, (x1 - x0) * 0.42));
  const mE = Math.max(0, Math.min(opts?.miterEndMm ?? 0, (x1 - x0) * 0.42));
  const useMultiSlice = Boolean(opts?.tdcRibRidge || opts?.sideVIndent);

  if (!useMultiSlice) {
    const tX0 = x0 + mS;
    const tX1 = x1 - mE;
    const xMin0 = endSign === 1 ? x0 : tX0;
    const xMin1 = endSign === 1 ? x1 : tX1;
    const xMax0 = endSign === 1 ? tX0 : x0;
    const xMax1 = endSign === 1 ? tX1 : x1;

    const u1 = (x1 - x0) * uvScale;
    const v1 = lenMm * uvScale;

    pushQuad(buf, [xMin0, halfT, zMin], [0, 0], [xMax0, halfT, zMax], [0, v1], [xMax1, halfT, zMax], [u1, v1], [xMin1, halfT, zMin], [u1, 0]);
    pushQuad(buf, [xMin0, -halfT, zMin], [0, 0], [xMin1, -halfT, zMin], [u1, 0], [xMax1, -halfT, zMax], [u1, v1], [xMax0, -halfT, zMax], [0, v1]);
    pushQuad(buf, [xMax0, -halfT, zMax], [0, 0], [xMax1, -halfT, zMax], [u1, 0], [xMax1, halfT, zMax], [u1, t * uvScale], [xMax0, halfT, zMax], [0, t * uvScale]);
    pushQuad(buf, [xMin0, -halfT, zMin], [0, 0], [xMin0, halfT, zMin], [0, t * uvScale], [xMin1, halfT, zMin], [u1, t * uvScale], [xMin1, -halfT, zMin], [u1, 0]);
    pushQuad(buf, [xMin0, -halfT, zMin], [0, 0], [xMax0, -halfT, zMax], [0, v1], [xMax0, halfT, zMax], [t * uvScale, v1], [xMin0, halfT, zMin], [t * uvScale, 0]);
    pushQuad(buf, [xMin1, -halfT, zMin], [0, 0], [xMin1, halfT, zMin], [t * uvScale, 0], [xMax1, halfT, zMax], [t * uvScale, v1], [xMax1, -halfT, zMax], [0, v1]);
  } else {
    const sSet = new Set<number>([0, lenMm]);
    if (opts?.tdcRibRidge && lenMm >= 22) {
      sSet.add(lenMm * 0.35);
      sSet.add(lenMm * 0.43);
      sSet.add(lenMm * 0.60);
      sSet.add(lenMm * 0.68);
    }
    const vCenterS = lenMm * 0.66;
    const vHalfS = 3.2;
    const vDepth = Math.min(3.2, (x1 - x0) * 0.08);
    if (opts?.sideVIndent && lenMm >= 18 && x1 - x0 >= 50) {
      sSet.add(Math.max(2, vCenterS - vHalfS));
      sSet.add(vCenterS);
      sSet.add(Math.min(lenMm - 2, vCenterS + vHalfS));
    }
    const sVals = Array.from(sSet).sort((a, b) => a - b);

    const evalYOff = (s: number): number => {
      if (!opts?.tdcRibRidge || lenMm < 22) return 0;
      const a0 = lenMm * 0.35;
      const a1 = lenMm * 0.43;
      const b0 = lenMm * 0.60;
      const b1 = lenMm * 0.68;
      const grooveOff = -TDC_GROOVE_DEPTH_MM;
      if (s <= a0 || s >= b1) return 0;
      if (s < a1) return grooveOff * ((s - a0) / (a1 - a0));
      if (s <= b0) return grooveOff;
      return grooveOff * (1 - (s - b0) / (b1 - b0));
    };

    const evalSideInset = (s: number): number => {
      if (!opts?.sideVIndent || lenMm < 18 || x1 - x0 < 50) return 0;
      const ds = Math.abs(s - vCenterS);
      if (ds >= vHalfS) return 0;
      return vDepth * (1 - ds / vHalfS);
    };

    const slices = sVals.map((s) => {
      const ins = evalSideInset(s);
      return { s, z: endSign * s, yOff: evalYOff(s), xl: x0 + ins, xr: x1 - ins };
    });
    if (endSign === -1) slices.reverse();

    for (let i = 0; i < slices.length - 1; i++) {
      const a = slices[i];
      const b = slices[i + 1];
      const u1 = (x1 - x0) * uvScale;
      const v0 = a.s * uvScale;
      const v1 = b.s * uvScale;
      pushQuad(buf, [a.xl, halfT + a.yOff, a.z], [0, v0], [b.xl, halfT + b.yOff, b.z], [0, v1], [b.xr, halfT + b.yOff, b.z], [u1, v1], [a.xr, halfT + a.yOff, a.z], [u1, v0]);
      pushQuad(buf, [a.xl, -halfT + a.yOff, a.z], [0, v0], [a.xr, -halfT + a.yOff, a.z], [u1, v0], [b.xr, -halfT + b.yOff, b.z], [u1, v1], [b.xl, -halfT + b.yOff, b.z], [0, v1]);
      pushQuad(buf, [a.xl, -halfT + a.yOff, a.z], [0, v0], [b.xl, -halfT + b.yOff, b.z], [0, v1], [b.xl, halfT + b.yOff, b.z], [t * uvScale, v1], [a.xl, halfT + a.yOff, a.z], [t * uvScale, v0]);
      pushQuad(buf, [a.xr, -halfT + a.yOff, a.z], [0, v0], [a.xr, halfT + a.yOff, a.z], [t * uvScale, v0], [b.xr, halfT + b.yOff, b.z], [t * uvScale, v1], [b.xr, -halfT + b.yOff, b.z], [0, v1]);
    }
    const first = slices[0];
    const last = slices[slices.length - 1];
    pushQuad(buf, [first.xl, -halfT + first.yOff, first.z], [0, 0], [first.xl, halfT + first.yOff, first.z], [0, t * uvScale], [first.xr, halfT + first.yOff, first.z], [(x1 - x0) * uvScale, t * uvScale], [first.xr, -halfT + first.yOff, first.z], [(x1 - x0) * uvScale, 0]);
    pushQuad(buf, [last.xl, -halfT + last.yOff, last.z], [0, 0], [last.xr, -halfT + last.yOff, last.z], [(x1 - x0) * uvScale, 0], [last.xr, halfT + last.yOff, last.z], [(x1 - x0) * uvScale, t * uvScale], [last.xl, halfT + last.yOff, last.z], [0, t * uvScale]);
  }

  return finalizeZoneGeometry(zoneBuffers);
}

function buildSeamStripGeometry(
  lenMm: number,
  edgeSpanMm: number,
  t: number,
  side: -1 | 1,
  zone: ExtendedMaterialZone,
  chamferTipZMm = 0,
  rollerBead = false,
  stopNegZMm = 0,
  stopPosZMm = 0
): THREE.BufferGeometry {
  const zoneBuffers = createEmptyZoneBuffers();
  const buf = zoneBuffers[zone];
  const halfT = t * 0.5;
  const maxStop = Math.max(0, edgeSpanMm * 0.44);
  const sNeg = Math.max(0, Math.min(stopNegZMm, maxStop));
  const sPos = Math.max(0, Math.min(stopPosZMm, maxStop));
  const zNeg = -edgeSpanMm * 0.5 + sNeg;
  const zPos = edgeSpanMm * 0.5 - sPos;
  const spanZ = Math.max(2, zPos - zNeg);
  const uvScale = 1 / 280;
  const ch = Math.max(0, Math.min(chamferTipZMm, spanZ * 0.32));

  const xMin = Math.min(0, side * lenMm);
  const xMax = Math.max(0, side * lenMm);

  const zMinA = side === 1 ? zNeg : zNeg + ch;
  const zMaxA = side === 1 ? zPos : zPos - ch;
  const zMinB = side === 1 ? zNeg + ch : zNeg;
  const zMaxB = side === 1 ? zPos - ch : zPos;

  const u1 = lenMm * uvScale;
  const v1 = spanZ * uvScale;

  if (!rollerBead || lenMm < 6) {
    pushQuad(buf, [xMin, halfT, zMinA], [0, 0], [xMin, halfT, zMaxA], [0, v1], [xMax, halfT, zMaxB], [u1, v1], [xMax, halfT, zMinB], [u1, 0]);
    pushQuad(buf, [xMin, -halfT, zMinA], [0, 0], [xMax, -halfT, zMinB], [u1, 0], [xMax, -halfT, zMaxB], [u1, v1], [xMin, -halfT, zMaxA], [0, v1]);
    pushQuad(buf, [xMin, -halfT, zMaxA], [0, 0], [xMax, -halfT, zMaxB], [u1, 0], [xMax, halfT, zMaxB], [u1, t * uvScale], [xMin, halfT, zMaxA], [0, t * uvScale]);
    pushQuad(buf, [xMin, -halfT, zMinA], [0, 0], [xMin, halfT, zMinA], [0, t * uvScale], [xMax, halfT, zMinB], [u1, t * uvScale], [xMax, -halfT, zMinB], [u1, 0]);
    pushQuad(buf, [xMin, -halfT, zMinA], [0, 0], [xMin, -halfT, zMaxA], [0, v1], [xMin, halfT, zMaxA], [t * uvScale, v1], [xMin, halfT, zMinA], [t * uvScale, 0]);
    pushQuad(buf, [xMax, -halfT, zMinB], [0, 0], [xMax, halfT, zMinB], [t * uvScale, 0], [xMax, halfT, zMaxB], [t * uvScale, v1], [xMax, -halfT, zMaxB], [0, v1]);
  } else {
    const fracs = [0, 0.25, 0.42, 0.58, 0.75, 1.0];
    const beadOff = (f: number): number => {
      if (f <= 0.25 || f >= 0.75) return 0;
      if (f >= 0.42 && f <= 0.58) return 0.75;
      if (f < 0.42) return 0.75 * ((f - 0.25) / 0.17);
      return 0.75 * ((0.75 - f) / 0.17);
    };
    const pts = fracs.map((f) => ({
      x: side * lenMm * f,
      yOff: -beadOff(f),
      u: lenMm * f * uvScale,
    }));
    if (side === -1) pts.reverse();

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      pushQuad(buf, [a.x, halfT + a.yOff, zNeg], [a.u, 0], [a.x, halfT + a.yOff, zPos], [a.u, v1], [b.x, halfT + b.yOff, zPos], [b.u, v1], [b.x, halfT + b.yOff, zNeg], [b.u, 0]);
      pushQuad(buf, [a.x, -halfT + a.yOff, zNeg], [a.u, 0], [b.x, -halfT + b.yOff, zNeg], [b.u, 0], [b.x, -halfT + b.yOff, zPos], [b.u, v1], [a.x, -halfT + a.yOff, zPos], [a.u, v1]);
      pushQuad(buf, [a.x, -halfT + a.yOff, zPos], [a.u, 0], [b.x, -halfT + b.yOff, zPos], [b.u, 0], [b.x, halfT + b.yOff, zPos], [b.u, t * uvScale], [a.x, halfT + a.yOff, zPos], [a.u, t * uvScale]);
      pushQuad(buf, [a.x, -halfT + a.yOff, zNeg], [a.u, 0], [a.x, halfT + a.yOff, zNeg], [a.u, t * uvScale], [b.x, halfT + b.yOff, zNeg], [b.u, t * uvScale], [b.x, -halfT + b.yOff, zNeg], [b.u, 0]);
    }
    const first = pts[0];
    const last = pts[pts.length - 1];
    pushQuad(buf, [first.x, -halfT + first.yOff, zNeg], [0, 0], [first.x, -halfT + first.yOff, zPos], [0, v1], [first.x, halfT + first.yOff, zPos], [t * uvScale, v1], [first.x, halfT + first.yOff, zNeg], [t * uvScale, 0]);
    pushQuad(buf, [last.x, -halfT + last.yOff, zNeg], [0, 0], [last.x, halfT + last.yOff, zNeg], [t * uvScale, 0], [last.x, halfT + last.yOff, zPos], [t * uvScale, v1], [last.x, -halfT + last.yOff, zPos], [0, v1]);
  }

  return finalizeZoneGeometry(zoneBuffers);
}

function makeHinge(
  id: string,
  pivotMm: [number, number, number],
  axis: 'x' | 'z',
  foldedAngleRad: number,
  geometry: THREE.BufferGeometry | null,
  children: ReducerHingeNode[] = [],
  opts?: {
    staticRotYRad?: number;
    usesSeamLock?: boolean;
    isBodyFold?: boolean;
    childOffsetMm?: [number, number, number];
    endKey?: 'c1' | 'c2';
    cornerId?: CornerId;
    wall?: WallId;
    showEdges?: boolean;
    faceLabel?: BuiltFaceLabel;
  }
): ReducerHingeNode {
  return {
    id,
    endKey: opts?.endKey,
    cornerId: opts?.cornerId,
    wall: opts?.wall,
    pivotM: [pivotMm[0] * MM_TO_M, pivotMm[1] * MM_TO_M, pivotMm[2] * MM_TO_M],
    staticRotYRad: opts?.staticRotYRad,
    axis,
    foldedAngleRad,
    usesSeamLock: opts?.usesSeamLock,
    isBodyFold: opts?.isBodyFold,
    childOffsetM: opts?.childOffsetMm
      ? [
          opts.childOffsetMm[0] * MM_TO_M,
          opts.childOffsetMm[1] * MM_TO_M,
          opts.childOffsetMm[2] * MM_TO_M,
        ]
      : undefined,
    geometry,
    edgesGeometry: geometry && opts?.showEdges ? new THREE.EdgesGeometry(geometry, 24) : null,
    faceLabel: opts?.faceLabel,
    children,
  };
}

// ---------------------------------------------------------------------------
// 3. Angle-Compensated Integral End Flange Hinge Builder
//    (Automatic bend compensation θ = θ_straight - parentAlphaRad!)
// ---------------------------------------------------------------------------

function buildReducerEndFlangeHinge(params: {
  prefix: string;
  wall: WallId;
  endKey: 'c1' | 'c2';
  endSign: 1 | -1;
  conn: EndConnectionConfig;
  uStart: number;
  uEnd: number;
  zAttachLocalMm: number;
  parentAlphaRad: number;
  endMinDimMm: number;
  t: number;
}): ReducerHingeNode | null {
  const {
    prefix,
    wall,
    endKey,
    endSign,
    conn,
    uStart,
    uEnd,
    zAttachLocalMm,
    parentAlphaRad,
    endMinDimMm,
    t,
  } = params;

  if (conn.type === 'bich_v_in' || conn.type === 'bich_u') return null;

  const span = uEnd - uStart;
  if (span < 8) return null;
  const gap = Math.max(0.24, t * 0.28);
  const tag = { endKey };

  // 1. Bích TDC/TDF liền thân (+48 mm, tự bẻ bù góc ±π/2 - parentAlpha để 4 thanh bích đồng mặt phẳng!)
  if (conn.type === 'tdc_tdf') {
    const trim = Math.max(1.0, t * 0.5 + 0.5);
    const x0 = uStart + trim;
    const x1 = uEnd - trim;
    if (x1 - x0 < 6) return null;

    const l1 = 31.5;
    const l2 = 9.4;
    const l3 = 7.8;
    const l4 = 3.0;

    const h4 = makeHinge(`${prefix}-tdc4`, [0, 0, endSign * l3], 'x', endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l4, t, endSign, 5), [], tag);
    const h3 = makeHinge(`${prefix}-tdc3`, [0, 0, endSign * l2], 'x', endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l3, t, endSign, 5), [h4], tag);
    const h2 = makeHinge(`${prefix}-tdc2`, [0, 0, endSign * l1], 'x', endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l2, t, endSign, 5), [h3], tag);
    return makeHinge(
      `${prefix}-tdc1`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      endSign * (Math.PI / 2) - parentAlphaRad,
      buildAxialStripGeometry(x0, x1, l1, t, endSign, 5, {
        tdcRibRidge: true,
        sideVIndent: conn.showEndIndent,
      }),
      [h2],
      tag
    );
  }

  // 2. Nẹp C liền thân (+12.5 mm uốn 180° mượt 6 đoạn + vát 3.5 mm)
  if (conn.type === 'nep_c') {
    const cornerClear = Math.max(1.2, Math.min(1.8, t + 0.5));
    const x0 = uStart + cornerClear;
    const x1 = uEnd - cornerClear;
    if (x1 - x0 < 6) return null;

    const arcSeg = 1.1;
    const stepRad = Math.PI / 5;
    const returnLen = 7.0;
    const tipBevel = Math.min(NEP_C_CORNER_CHAMFER_MM, (x1 - x0) * 0.14);

    let child: ReducerHingeNode = makeHinge(
      `${prefix}-nc6`,
      [0, 0, endSign * arcSeg],
      'x',
      endSign * stepRad,
      buildAxialStripGeometry(x0, x1, returnLen, t, endSign, 5, {
        miterStartMm: tipBevel,
        miterEndMm: tipBevel,
      }),
      [],
      tag
    );
    for (let k = 5; k >= 2; k--) {
      child = makeHinge(
        `${prefix}-nc${k}`,
        [0, 0, endSign * arcSeg],
        'x',
        endSign * stepRad,
        buildAxialStripGeometry(x0, x1, arcSeg, t, endSign, 5),
        [child],
        tag
      );
    }
    return makeHinge(
      `${prefix}-nc1`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      endSign * stepRad - parentAlphaRad,
      buildAxialStripGeometry(x0, x1, arcSeg, t, endSign, 5),
      [child],
      tag
    );
  }

  // 3. Bích V quay ngoài ống thường (+8 mm bẻ lật 90°)
  if (conn.type === 'bich_v_out' && bichVHasTurnedLip(conn)) {
    const trim = t + gap + 1.0;
    const x0 = uStart + trim;
    const x1 = uEnd - trim;
    if (x1 - x0 < 6) return null;
    return makeHinge(
      `${prefix}-bv8`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      endSign * (Math.PI / 2) - parentAlphaRad,
      buildAxialStripGeometry(x0, x1, 8.0, t, endSign, 5),
      [],
      tag
    );
  }

  // 4. Để thẳng (+L_thẳng)
  if (conn.type === 'plain' && conn.plainExtensionMm > 0) {
    const ext = Math.max(0, Math.min(300, conn.plainExtensionMm));
    const isHoriz = wall === 'top' || wall === 'bottom';
    const trim = isHoriz ? -t : gap * 0.4;
    return makeHinge(
      `${prefix}-plain`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      -parentAlphaRad,
      buildAxialStripGeometry(uStart + trim, uEnd - trim, ext, t, endSign, 5),
      [],
      { ...tag, showEdges: true }
    );
  }

  // 5. Bẻ chân (tùy chỉnh từng cạnh Trên/Dưới/Trái/Phải)
  if (conn.type === 'be_chan') {
    const mode = conn.beChanEdges[wall];
    if (mode === 'straight') return null;
    const F = Math.max(5, Math.min(100, conn.beChanWidth));
    if (mode === 'out') {
      const trim = t + gap;
      const x0 = uStart + trim;
      const x1 = uEnd - trim;
      if (x1 - x0 < 6) return null;
      return makeHinge(
        `${prefix}-bco`,
        [0, -0.5 * t, zAttachLocalMm],
        'x',
        endSign * (Math.PI / 2) - parentAlphaRad,
        buildAxialStripGeometry(x0, x1, F, t, endSign, 5),
        [],
        { ...tag, showEdges: true }
      );
    }
    // Bẻ vào (ghép vuông đối đầu)
    const fEff = Math.min(F, endMinDimMm * 0.42);
    const { startWall, endWall } = getNeighborWallsForWall(wall);
    const isVertical = wall === 'left' || wall === 'right';
    const sqTrimS = isVertical && conn.beChanEdges[startWall] === 'in' ? fEff + t + 1.0 : gap * 0.6;
    const sqTrimE = isVertical && conn.beChanEdges[endWall] === 'in' ? fEff + t + 1.0 : gap * 0.6;
    const x0 = uStart + sqTrimS;
    const x1 = uEnd - sqTrimE;
    if (x1 - x0 < 4) return null;
    return makeHinge(
      `${prefix}-bci`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      -endSign * (Math.PI / 2) - parentAlphaRad,
      buildAxialStripGeometry(x0, x1, fEff, t, endSign, 5),
      [],
      { ...tag, showEdges: true }
    );
  }

  // 6. Lưới LCCT (+20 mm vát 45° chấn vào trong)
  if (conn.type === 'lcct') {
    const fEff = Math.min(20.0, endMinDimMm * 0.42);
    const x0 = uStart + gap * 0.6;
    const x1 = uEnd - gap * 0.6;
    if (x1 - x0 < 6) return null;
    return makeHinge(
      `${prefix}-lcct`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      -endSign * (Math.PI / 2) - parentAlphaRad,
      buildAxialStripGeometry(x0, x1, fEff, t, endSign, 5, {
        miterStartMm: fEff,
        miterEndMm: fEff,
      }),
      [],
      { ...tag, showEdges: true }
    );
  }

  // 7. Đầu bịt kín (End Cap): Mí gò (+31 mm Mí kép chờ) hoặc Mí hàn (+0 mm)
  if (conn.type === 'end_cap') {
    const edgeSeam = getEndCapEdgeSeam(conn, wall);
    if (edgeSeam !== 'pittsburgh') return null;
    const trim = t + gap + 1.0;
    const x0 = uStart + trim;
    const x1 = uEnd - trim;
    if (x1 - x0 < 6) return null;

    const l1 = Math.max(1.8, t + gap);
    const l2 = 9.0;
    const l3 = Math.max(2.0, 2 * t + 2 * gap);
    const l4 = 10.5;
    const l5 = 8.5;

    const h5 = makeHinge(`${prefix}-ec5`, [0, 0, endSign * l4], 'x', -endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l5, t, endSign, 1), [], { ...tag, usesSeamLock: true });
    const h4 = makeHinge(`${prefix}-ec4`, [0, 0, endSign * l3], 'x', -endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l4, t, endSign, 1), [h5], tag);
    const h3 = makeHinge(`${prefix}-ec3`, [0, 0, endSign * l2], 'x', -endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l3, t, endSign, 1), [h4], tag);
    const h2 = makeHinge(`${prefix}-ec2`, [0, 0, endSign * l1], 'x', endSign * (Math.PI / 2), buildAxialStripGeometry(x0, x1, l2, t, endSign, 1), [h3], tag);
    return makeHinge(
      `${prefix}-ec1`,
      [0, -0.5 * t, zAttachLocalMm],
      'x',
      endSign * (Math.PI / 2) - parentAlphaRad,
      buildAxialStripGeometry(x0, x1, l1, t, endSign, 1),
      [h2],
      tag
    );
  }

  return null;
}

// ---------------------------------------------------------------------------
// 4. Slanted Edge Longitudinal Seam Hinge Builder (Exact Dihedral Fold Angle!)
// ---------------------------------------------------------------------------

function buildSlantedEdgeSeamHinges(params: {
  prefix: string;
  wall: WallId;
  side: -1 | 1;
  seam: ReducerCornerSeam;
  slices: readonly PanelSlice[];
  panelInwardNormalWorld: Vec3;
  zLocalToWorldZ: (zLocal: number) => number;
  adjProf: WallProfileBreakdown;
  t: number;
  isAtC2End: boolean;
  isAtC1End: boolean;
  stopC2Mm: number;
  stopC1Mm: number;
}): ReducerHingeNode[] {
  const {
    prefix,
    wall,
    side,
    seam,
    slices,
    panelInwardNormalWorld,
    zLocalToWorldZ,
    adjProf,
    t,
    isAtC2End,
    isAtC1End,
    stopC2Mm,
    stopC1Mm,
  } = params;

  const isFemale = seam.femaleWall === wall;
  if (seam.seamType === 'weld_butt') return [];
  if (seam.seamType === 'weld_overlap' && !isFemale) return [];

  const gap = Math.max(0.24, t * 0.28);
  const seamNodes: ReducerHingeNode[] = [];

  for (let i = 0; i < slices.length - 1; i++) {
    const a = slices[i];
    const b = slices[i + 1];
    const ua = side === -1 ? a.uStart : a.uEnd;
    const ub = side === -1 ? b.uStart : b.uEnd;
    const du = ub - ua;
    const dz = b.zLocal - a.zLocal;
    const segLen = Math.hypot(du, dz);
    if (segLen < 3.0) continue;

    // Exact world inward normal of the adjacent wall at this segment's midpoint world Z
    const zMidWorld = zLocalToWorldZ((a.zLocal + b.zLocal) * 0.5);
    const adjNormalWorld: Vec3 =
      zMidWorld >= adjProf.z1Bend - 1e-4 || zMidWorld <= adjProf.z2Bend + 1e-4
        ? adjProf.eN
        : adjProf.bodyEy;

    // Exact dihedral fold angle β = arccos(nA · nB)
    const dotN = Math.max(-0.92, Math.min(0.92, dot3(panelInwardNormalWorld, adjNormalWorld)));
    const dihedralFoldRad = Math.acos(dotN);

    const midU = (ua + ub) * 0.5;
    const midZ = (a.zLocal + b.zLocal) * 0.5;
    // Rotate local +Z along (du, 0, dz): R_y(rotY) * (0,0,1) = (sin(rotY), 0, cos(rotY))
    const rotY = Math.atan2(du, dz);

    const segStopNeg = i === 0 && isAtC2End ? stopC2Mm : 0;
    const segStopPos = i === slices.length - 2 && isAtC1End ? stopC1Mm : 0;
    if (segLen - segStopNeg - segStopPos < 3.0) continue;

    const segPrefix = `${prefix}-${side === -1 ? 'L' : 'R'}-s${i}`;
    const seamTag = { cornerId: seam.cornerId };

    if (seam.seamType === 'pittsburgh') {
      if (isFemale) {
        const l1 = Math.max(2.0, t * 2.1);
        const l2 = 9.5;
        const l3 = Math.max(2.7, 2.4 * t + 1.1);
        const l4 = 10.6;
        const l5a = 1.4;
        const l5b = 7.2;
        const lockHalf = dihedralFoldRad * 0.5;

        const h5b = makeHinge(`${segPrefix}-p5b`, [side * l5a, 0, 0], 'z', side * lockHalf, buildSeamStripGeometry(l5b, segLen, t, side, 1, 0, false, segStopNeg, segStopPos), [], { ...seamTag, usesSeamLock: true });
        const h5a = makeHinge(`${segPrefix}-p5a`, [side * l4, 0, 0], 'z', side * lockHalf, buildSeamStripGeometry(l5a, segLen, t, side, 1, 0, false, segStopNeg, segStopPos), [h5b], { ...seamTag, usesSeamLock: true });
        const h4 = makeHinge(`${segPrefix}-p4`, [side * l3, 0, 0], 'z', side * (Math.PI / 2), buildSeamStripGeometry(l4, segLen, t, side, 1, 0, true, segStopNeg, segStopPos), [h5a], seamTag);
        const h3 = makeHinge(`${segPrefix}-p3`, [side * l2, 0, 0], 'z', side * (Math.PI / 2), buildSeamStripGeometry(l3, segLen, t, side, 1, 0, false, segStopNeg, segStopPos), [h4], seamTag);
        const h2 = makeHinge(`${segPrefix}-p2`, [side * l1, 0, 0], 'z', -side * (Math.PI / 2), buildSeamStripGeometry(l2, segLen, t, side, 1, 0, false, segStopNeg, segStopPos), [h3], seamTag);
        // Offset pivot slightly inward along perpendicular (-side*(gap+0.5*t))
        const perpX = Math.cos(rotY);
        const perpZ = -Math.sin(rotY);
        const inset = gap + 0.5 * t;
        seamNodes.push(
          makeHinge(
            `${segPrefix}-p1`,
            [midU - side * inset * perpX, -0.5 * t, midZ - side * inset * perpZ],
            'z',
            -side * (Math.PI / 2),
            buildSeamStripGeometry(l1, segLen, t, side, 1, 0, false, segStopNeg, segStopPos),
            [h2],
            { ...seamTag, staticRotYRad: rotY }
          )
        );
      } else {
        // Male +7 mm (8° end bevel, folds inward by exact dihedral angle β!)
        const neck = Math.max(2.6, 2.2 * t + 1.0);
        const lipLen = 7.0;
        const chamfer = Math.min(lipLen * Math.tan(MALE_BEVEL_RAD), segLen * 0.25);

        const hLip = makeHinge(`${segPrefix}-mLip`, [side * neck, 0, 0], 'z', side * dihedralFoldRad, buildSeamStripGeometry(lipLen, segLen, t, side, 2, chamfer, false, segStopNeg, segStopPos), [], seamTag);
        seamNodes.push(
          makeHinge(
            `${segPrefix}-mNeck`,
            [midU, -0.5 * t, midZ],
            'z',
            0,
            buildSeamStripGeometry(neck, segLen, t, side, 2, 0, false, segStopNeg, segStopPos),
            [hLip],
            { ...seamTag, staticRotYRad: rotY }
          )
        );
      }
    } else if (seam.seamType === 'weld_overlap' && isFemale) {
      const lapW = Math.max(7, Math.min(25, seam.weldOverlapWidth));
      const neck = t + gap;
      const hFlap = makeHinge(`${segPrefix}-wFlap`, [side * neck, 0, 0], 'z', side * dihedralFoldRad, buildSeamStripGeometry(lapW, segLen, t, side, 4, 0, false, segStopNeg, segStopPos), [], seamTag);
      seamNodes.push(
        makeHinge(
          `${segPrefix}-wNeck`,
          [midU, -0.5 * t, midZ],
          'z',
          0,
          buildSeamStripGeometry(neck, segLen, t, side, 4, 0, false, segStopNeg, segStopPos),
          [hFlap],
          { ...seamTag, staticRotYRad: rotY }
        )
      );
    }
  }

  return seamNodes;
}

// ---------------------------------------------------------------------------
// 5. Complete Single Wall Subtree (Sloped Body + Optional Collar C1/C2 + Seams + End Flanges)
// ---------------------------------------------------------------------------

function buildWallSubtree(params: {
  pieceId: string;
  partCode: string;
  wall: WallId;
  config: ReducerConfig;
  transitions: Record<WallId, ResolvedWallTransition>;
  profiles: Record<WallId, WallProfileBreakdown>;
  seamMap: Map<CornerId, ReducerCornerSeam>;
  bendCornerSet: Set<CornerId>;
  ribWorldZs: readonly number[];
  attachPivotMm: [number, number, number];
  attachFoldAngleRad: number;
  attachChildOffsetMm?: [number, number, number];
}): {
  node: ReducerHingeNode;
  flatBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
} {
  const {
    pieceId,
    partCode,
    wall,
    config,
    transitions,
    profiles,
    seamMap,
    bendCornerSet,
    ribWorldZs,
    attachPivotMm,
    attachFoldAngleRad,
    attachChildOffsetMm,
  } = params;

  const { L, thickness: t, c1, c2 } = config;
  const halfL = L * 0.5;
  const prof = profiles[wall];
  const { startWall, endWall } = getNeighborWallsForWall(wall);
  const { start: startCorner, end: endCorner } = getWallCorners(wall);
  const startIsBend = bendCornerSet.has(startCorner);
  const endIsBend = bendCornerSet.has(endCorner);
  const startSeam = seamMap.get(startCorner);
  const endSeam = seamMap.get(endCorner);

  const stopC1 = getEndSeamStop3DMm(c1);
  const stopC2 = getEndSeamStop3DMm(c2);

  const negXZone: ExtendedMaterialZone | null = startIsBend
    ? 3
    : startSeam && startSeam.seamType !== 'pittsburgh'
      ? 4
      : null;
  const posXZone: ExtendedMaterialZone | null = endIsBend
    ? 3
    : endSeam && endSeam.seamType !== 'pittsburgh'
      ? 4
      : null;

  const hasCollar1 = !prof.isFlat && prof.collarC1Mm > 0.5;
  const hasCollar2 = !prof.isFlat && prof.collarC2Mm > 0.5;

  // Build main body slices in body-local z ∈ [-slantLength/2, +slantLength/2]
  const bodyWorldZs = prof.criticalZBreakpoints.filter(
    (z) => z >= prof.z2Bend - 1e-4 && z <= prof.z1Bend + 1e-4
  );
  if (bodyWorldZs.length === 0 || bodyWorldZs[0] > prof.z2Bend + 0.05) bodyWorldZs.unshift(prof.z2Bend);
  if (bodyWorldZs[bodyWorldZs.length - 1] < prof.z1Bend - 0.05) bodyWorldZs.push(prof.z1Bend);

  const worldZToBodyLocalZ = (z: number) =>
    ((z - prof.z2Bend) / Math.max(1e-6, prof.axialMidMm) - 0.5) * prof.slantLengthMm;
  const bodyLocalZToWorldZ = (lz: number) =>
    prof.z2Bend + (lz / Math.max(1e-6, prof.slantLengthMm) + 0.5) * prof.axialMidMm;

  const bodySlices: PanelSlice[] = bodyWorldZs.map((z) => {
    const b = evalWallTransverseBoundsAtZ(wall, z, config, transitions);
    return { zLocal: worldZToBodyLocalZ(z), uStart: b.uStart, uEnd: b.uEnd };
  });

  // Map parallel stiffener ribs into body local Z (avoiding transition bend lines by >= 18 mm)
  const bodyRibZs: number[] = [];
  for (const rz of ribWorldZs) {
    if (rz > prof.z2Bend + 18 && rz < prof.z1Bend - 18) {
      bodyRibZs.push(worldZToBodyLocalZ(rz));
    }
  }

  const bodyGeom = buildTrapezoidPanelGeometry(bodySlices, t, bodyRibZs, {
    negX: negXZone,
    posX: posXZone,
    negZ: hasCollar2 ? 3 : null,
    posZ: hasCollar1 ? 3 : null,
  });

  const children: ReducerHingeNode[] = [];

  // Body side seams
  if (!startIsBend && startSeam) {
    children.push(
      ...buildSlantedEdgeSeamHinges({
        prefix: `${pieceId}-${wall}-body`,
        wall,
        side: -1,
        seam: startSeam,
        slices: bodySlices,
        panelInwardNormalWorld: prof.bodyEy,
        zLocalToWorldZ: bodyLocalZToWorldZ,
        adjProf: profiles[startWall],
        t,
        isAtC2End: !hasCollar2,
        isAtC1End: !hasCollar1,
        stopC2Mm: stopC2,
        stopC1Mm: stopC1,
      })
    );
  }
  if (!endIsBend && endSeam) {
    children.push(
      ...buildSlantedEdgeSeamHinges({
        prefix: `${pieceId}-${wall}-body`,
        wall,
        side: 1,
        seam: endSeam,
        slices: bodySlices,
        panelInwardNormalWorld: prof.bodyEy,
        zLocalToWorldZ: bodyLocalZToWorldZ,
        adjProf: profiles[endWall],
        t,
        isAtC2End: !hasCollar2,
        isAtC1End: !hasCollar1,
        stopC2Mm: stopC2,
        stopC1Mm: stopC1,
      })
    );
  }

  const bC1 = evalWallTransverseBoundsAtZ(wall, halfL, config, transitions);
  const bC2 = evalWallTransverseBoundsAtZ(wall, -halfL, config, transitions);

  // Kết nối 1 (+Z): either attached via `Mặt chuyển vuông` collar_c1 OR directly to sloped body
  if (hasCollar1) {
    const col1Zs = prof.criticalZBreakpoints.filter((z) => z >= prof.z1Bend - 1e-4);
    if (col1Zs[0] > prof.z1Bend + 0.05) col1Zs.unshift(prof.z1Bend);
    if (col1Zs[col1Zs.length - 1] < halfL - 0.05) col1Zs.push(halfL);
    const col1Slices: PanelSlice[] = col1Zs.map((z) => {
      const b = evalWallTransverseBoundsAtZ(wall, z, config, transitions);
      return { zLocal: z - prof.z1Bend, uStart: b.uStart, uEnd: b.uEnd };
    });
    const col1Ribs = ribWorldZs
      .filter((rz) => rz > prof.z1Bend + 18 && rz < halfL - 18)
      .map((rz) => rz - prof.z1Bend);
    const col1Geom = buildTrapezoidPanelGeometry(col1Slices, t, col1Ribs, {
      negX: negXZone,
      posX: posXZone,
      negZ: 3,
      posZ: null,
    });
    const col1Children: ReducerHingeNode[] = [];
    if (!startIsBend && startSeam) {
      col1Children.push(
        ...buildSlantedEdgeSeamHinges({
          prefix: `${pieceId}-${wall}-col1`,
          wall,
          side: -1,
          seam: startSeam,
          slices: col1Slices,
          panelInwardNormalWorld: prof.eN,
          zLocalToWorldZ: (lz) => prof.z1Bend + lz,
          adjProf: profiles[startWall],
          t,
          isAtC2End: false,
          isAtC1End: true,
          stopC2Mm: 0,
          stopC1Mm: stopC1,
        })
      );
    }
    if (!endIsBend && endSeam) {
      col1Children.push(
        ...buildSlantedEdgeSeamHinges({
          prefix: `${pieceId}-${wall}-col1`,
          wall,
          side: 1,
          seam: endSeam,
          slices: col1Slices,
          panelInwardNormalWorld: prof.eN,
          zLocalToWorldZ: (lz) => prof.z1Bend + lz,
          adjProf: profiles[endWall],
          t,
          isAtC2End: false,
          isAtC1End: true,
          stopC2Mm: 0,
          stopC1Mm: stopC1,
        })
      );
    }
    const f1 = buildReducerEndFlangeHinge({
      prefix: `${pieceId}-${wall}-c1`,
      wall,
      endKey: 'c1',
      endSign: 1,
      conn: c1,
      uStart: bC1.uStart,
      uEnd: bC1.uEnd,
      zAttachLocalMm: prof.collarC1Mm,
      parentAlphaRad: 0,
      endMinDimMm: Math.min(config.A, config.B),
      t,
    });
    if (f1) col1Children.push(f1);

    children.push(
      makeHinge(
        `${pieceId}-${wall}-collar-c1`,
        [0, 0, prof.slantLengthMm * 0.5],
        'x',
        -prof.alphaRad,
        col1Geom,
        col1Children,
        { wall, isBodyFold: true, showEdges: true }
      )
    );
  } else {
    const f1 = buildReducerEndFlangeHinge({
      prefix: `${pieceId}-${wall}-c1`,
      wall,
      endKey: 'c1',
      endSign: 1,
      conn: c1,
      uStart: bC1.uStart,
      uEnd: bC1.uEnd,
      zAttachLocalMm: prof.slantLengthMm * 0.5,
      parentAlphaRad: prof.alphaRad,
      endMinDimMm: Math.min(config.A, config.B),
      t,
    });
    if (f1) children.push(f1);
  }

  // Kết nối 2 (-Z): either attached via `Mặt chuyển vuông` collar_c2 OR directly to sloped body
  if (hasCollar2) {
    const col2Zs = prof.criticalZBreakpoints.filter((z) => z <= prof.z2Bend + 1e-4);
    if (col2Zs[0] > -halfL + 0.05) col2Zs.unshift(-halfL);
    if (col2Zs[col2Zs.length - 1] < prof.z2Bend - 0.05) col2Zs.push(prof.z2Bend);
    const col2Slices: PanelSlice[] = col2Zs.map((z) => {
      const b = evalWallTransverseBoundsAtZ(wall, z, config, transitions);
      return { zLocal: z - prof.z2Bend, uStart: b.uStart, uEnd: b.uEnd };
    });
    const col2Ribs = ribWorldZs
      .filter((rz) => rz > -halfL + 18 && rz < prof.z2Bend - 18)
      .map((rz) => rz - prof.z2Bend);
    const col2Geom = buildTrapezoidPanelGeometry(col2Slices, t, col2Ribs, {
      negX: negXZone,
      posX: posXZone,
      negZ: null,
      posZ: 3,
    });
    const col2Children: ReducerHingeNode[] = [];
    if (!startIsBend && startSeam) {
      col2Children.push(
        ...buildSlantedEdgeSeamHinges({
          prefix: `${pieceId}-${wall}-col2`,
          wall,
          side: -1,
          seam: startSeam,
          slices: col2Slices,
          panelInwardNormalWorld: prof.eN,
          zLocalToWorldZ: (lz) => prof.z2Bend + lz,
          adjProf: profiles[startWall],
          t,
          isAtC2End: true,
          isAtC1End: false,
          stopC2Mm: stopC2,
          stopC1Mm: 0,
        })
      );
    }
    if (!endIsBend && endSeam) {
      col2Children.push(
        ...buildSlantedEdgeSeamHinges({
          prefix: `${pieceId}-${wall}-col2`,
          wall,
          side: 1,
          seam: endSeam,
          slices: col2Slices,
          panelInwardNormalWorld: prof.eN,
          zLocalToWorldZ: (lz) => prof.z2Bend + lz,
          adjProf: profiles[endWall],
          t,
          isAtC2End: true,
          isAtC1End: false,
          stopC2Mm: stopC2,
          stopC1Mm: 0,
        })
      );
    }
    const f2 = buildReducerEndFlangeHinge({
      prefix: `${pieceId}-${wall}-c2`,
      wall,
      endKey: 'c2',
      endSign: -1,
      conn: c2,
      uStart: bC2.uStart,
      uEnd: bC2.uEnd,
      zAttachLocalMm: -prof.collarC2Mm,
      parentAlphaRad: 0,
      endMinDimMm: Math.min(config.C, config.D),
      t,
    });
    if (f2) col2Children.push(f2);

    children.push(
      makeHinge(
        `${pieceId}-${wall}-collar-c2`,
        [0, 0, -prof.slantLengthMm * 0.5],
        'x',
        -prof.alphaRad,
        col2Geom,
        col2Children,
        { wall, isBodyFold: true, showEdges: true }
      )
    );
  } else {
    const f2 = buildReducerEndFlangeHinge({
      prefix: `${pieceId}-${wall}-c2`,
      wall,
      endKey: 'c2',
      endSign: -1,
      conn: c2,
      uStart: bC2.uStart,
      uEnd: bC2.uEnd,
      zAttachLocalMm: -prof.slantLengthMm * 0.5,
      parentAlphaRad: prof.alphaRad,
      endMinDimMm: Math.min(config.C, config.D),
      t,
    });
    if (f2) children.push(f2);
  }

  // Inner face marking decal (`1-A`, `1-B`...) sitting on inner face +Y (MẶT ĐÁNH DẤU)
  const bMid = interpolateSlice(bodySlices, 0);
  const midU = (bMid.uStart + bMid.uEnd) * 0.5;
  const midSpan = Math.max(40, bMid.uEnd - bMid.uStart);
  const labelW = Math.max(46, Math.min(165, midSpan * 0.42, prof.slantLengthMm * 0.42));
  const labelH = labelW * 0.46;
  const faceLabel: BuiltFaceLabel = {
    id: `${pieceId}-${wall}-label`,
    partCode,
    pieceId,
    position: [midU * MM_TO_M, 0.55 * MM_TO_M, 0],
    rotation: [-Math.PI / 2, 0, 0],
    sizeM: [labelW * MM_TO_M, labelH * MM_TO_M],
  };

  const node = makeHinge(
    `${pieceId}-wall-${wall}`,
    attachPivotMm,
    'z',
    attachFoldAngleRad,
    bodyGeom,
    children,
    {
      wall,
      isBodyFold: true,
      childOffsetMm: attachChildOffsetMm,
      showEdges: true,
      faceLabel,
    }
  );

  const minX = Math.min(...bodySlices.map((s) => s.uStart), bC1.uStart, bC2.uStart) - 34;
  const maxX = Math.max(...bodySlices.map((s) => s.uEnd), bC1.uEnd, bC2.uEnd) + 34;
  const minZ = -prof.slantLengthMm * 0.5 - prof.collarC2Mm - 52;
  const maxZ = prof.slantLengthMm * 0.5 + prof.collarC1Mm + 52;

  return {
    node,
    flatBounds: { minX, maxX, minZ, maxZ },
  };
}

// ---------------------------------------------------------------------------
// 6. 3D Welded Corner Beads (visible when Hàn chập / Hàn đấu đầu & Đã gò mí)
// ---------------------------------------------------------------------------

function buildReducerWeldBeads(
  config: ReducerConfig,
  transitions: Record<WallId, ResolvedWallTransition>,
  seams: readonly ReducerCornerSeam[]
): ReducerWeldBeadRig[] {
  const beads: ReducerWeldBeadRig[] = [];
  const halfL = config.L * 0.5;
  const radiusM = Math.max(1.2, config.thickness * 1.45) * MM_TO_M;

  for (const seam of seams) {
    if (seam.seamType === 'pittsburgh') continue;
    const w = seam.femaleWall;
    const { start } = getWallCorners(w);
    const isStart = start === seam.cornerId;
    const prof = computeWallProfileBreakdown(w, config, transitions);
    const zs = prof.criticalZBreakpoints;
    const parts: THREE.BufferGeometry[] = [];

    for (let i = 0; i < zs.length - 1; i++) {
      const z0 = zs[i];
      const z1 = zs[i + 1];
      if (z1 - z0 < 1) continue;
      const b0 = evalWallTransverseBoundsAtZ(w, z0, config, transitions);
      const b1 = evalWallTransverseBoundsAtZ(w, z1, config, transitions);
      const p0 = evalWallInnerPoint3D(w, isStart ? b0.uStart : b0.uEnd, z0, config, transitions);
      const p1 = evalWallInnerPoint3D(w, isStart ? b1.uStart : b1.uEnd, z1, config, transitions);
      const v0 = new THREE.Vector3(p0.x * MM_TO_M, p0.y * MM_TO_M, p0.z * MM_TO_M);
      const v1 = new THREE.Vector3(p1.x * MM_TO_M, p1.y * MM_TO_M, p1.z * MM_TO_M);
      const dir = v1.clone().sub(v0);
      const len = dir.length();
      if (len < 1e-4) continue;
      const cyl = new THREE.CylinderGeometry(radiusM, radiusM, len, 8);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      const mid = v0.clone().add(v1).multiplyScalar(0.5);
      const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
      cyl.applyMatrix4(mat);
      parts.push(cyl);
    }

    if (parts.length > 0) {
      const pos: number[] = [];
      const uvs: number[] = [];
      for (const raw of parts) {
        const g = raw.index ? raw.toNonIndexed() : raw;
        const p = g.getAttribute('position');
        const u = g.getAttribute('uv');
        for (let k = 0; k < p.count; k++) {
          pos.push(p.getX(k), p.getY(k), p.getZ(k));
          uvs.push(u ? u.getX(k) : 0, u ? u.getY(k) : 0);
        }
        if (g !== raw) g.dispose();
        raw.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      merged.computeVertexNormals();
      beads.push({
        id: `weld-${seam.cornerId}`,
        cornerId: seam.cornerId,
        geometry: merged,
      });
    }
  }
  void halfL;
  return beads;
}

// ---------------------------------------------------------------------------
// 7. Master Unfoldable Reducer 3D Rig Builder & 60fps Pose Evaluator
// ---------------------------------------------------------------------------

export function buildUnfoldableReducerRig(
  config: ReducerConfig,
  ribPitchMm = 210
): UnfoldableReducerRig {
  const transitions = resolveWallTransitions(config);
  const { pieces: topologies, bendCorners } = resolveReducerPieces(config);
  const seams = resolveReducerSeams(config);
  const seamMap = new Map<CornerId, ReducerCornerSeam>(seams.map((s) => [s.cornerId, s]));
  const bendCornerSet = new Set<CornerId>(bendCorners);
  const faceDescriptors = buildReducerFaceDescriptors(config);

  const profiles = {} as Record<WallId, WallProfileBreakdown>;
  for (const w of ['top', 'bottom', 'left', 'right'] as WallId[]) {
    profiles[w] = computeWallProfileBreakdown(w, config, transitions);
  }

  const ribWorldZs = computeRibLayout(config.L, config.stiffenerRibs, ribPitchMm).zPositionsMm;

  const builtPieces: ReducerPieceRig[] = topologies.map((topo) => {
    const walls = topo.walls;
    // Choose root wall: middle wall for 3-wall U-piece, first wall for 1-wall / 2-wall L-piece
    const rootIdx = walls.length === 3 ? 1 : 0;
    const rootWall = walls[rootIdx];
    const rootProf = profiles[rootWall];

    const rootBuilt = buildWallSubtree({
      pieceId: topo.id,
      partCode: topo.partCode,
      wall: rootWall,
      config,
      transitions,
      profiles,
      seamMap,
      bendCornerSet,
      ribWorldZs,
      attachPivotMm: [0, 0, 0],
      attachFoldAngleRad: 0,
    });

    let minX = rootBuilt.flatBounds.minX;
    let maxX = rootBuilt.flatBounds.maxX;
    let minZ = rootBuilt.flatBounds.minZ;
    let maxZ = rootBuilt.flatBounds.maxZ;

    // Attach adjacent flat walls (L-piece: +1 CCW wall; U-piece: -1 CW wall & +1 CCW wall)
    const rootB = evalWallTransverseBoundsAtZ(rootWall, 0, config, transitions);

    if (rootIdx > 0) {
      // Previous CCW wall attached along rootWall's start (-X) straight edge (rotation -π/2 around Z)
      const prevWall = walls[rootIdx - 1];
      const prevB = evalWallTransverseBoundsAtZ(prevWall, 0, config, transitions);
      const prevBuilt = buildWallSubtree({
        pieceId: topo.id,
        partCode: topo.partCode,
        wall: prevWall,
        config,
        transitions,
        profiles,
        seamMap,
        bendCornerSet,
        ribWorldZs,
        attachPivotMm: [rootB.uStart, 0, 0],
        attachFoldAngleRad: -Math.PI / 2,
        attachChildOffsetMm: [-prevB.uEnd, 0, 0],
      });
      rootBuilt.node.children.push(prevBuilt.node);
      const shiftX = rootB.uStart - prevB.uEnd;
      minX = Math.min(minX, prevBuilt.flatBounds.minX + shiftX);
      maxX = Math.max(maxX, prevBuilt.flatBounds.maxX + shiftX);
      minZ = Math.min(minZ, prevBuilt.flatBounds.minZ);
      maxZ = Math.max(maxZ, prevBuilt.flatBounds.maxZ);
    }

    if (rootIdx < walls.length - 1) {
      // Next CCW wall attached along rootWall's end (+X) straight edge (rotation +π/2 around Z)
      const nextWall = walls[rootIdx + 1];
      const nextB = evalWallTransverseBoundsAtZ(nextWall, 0, config, transitions);
      const nextBuilt = buildWallSubtree({
        pieceId: topo.id,
        partCode: topo.partCode,
        wall: nextWall,
        config,
        transitions,
        profiles,
        seamMap,
        bendCornerSet,
        ribWorldZs,
        attachPivotMm: [rootB.uEnd, 0, 0],
        attachFoldAngleRad: Math.PI / 2,
        attachChildOffsetMm: [-nextB.uStart, 0, 0],
      });
      rootBuilt.node.children.push(nextBuilt.node);
      const shiftX = rootB.uEnd - nextB.uStart;
      minX = Math.min(minX, nextBuilt.flatBounds.minX + shiftX);
      maxX = Math.max(maxX, nextBuilt.flatBounds.maxX + shiftX);
      minZ = Math.min(minZ, nextBuilt.flatBounds.minZ);
      maxZ = Math.max(maxZ, nextBuilt.flatBounds.maxZ);
    }

    const q = basisToQuaternion(rootProf.bodyEx, rootProf.bodyEy, rootProf.bodyEz);

    // Average outward explode direction across walls in this piece
    let ex = 0;
    let ey = 0;
    let ez = 0;
    for (const w of walls) {
      const p = profiles[w];
      ex -= p.bodyEy.x;
      ey -= p.bodyEy.y;
      ez -= p.bodyEy.z;
    }
    const elen = Math.hypot(ex, ey, ez) || 1;
    // Keep explode primarily radial in XY so pieces fan out cleanly
    const exR = ex / elen;
    const eyR = ey / elen;
    const ezR = (ez / elen) * 0.25;
    const len2 = Math.hypot(exR, eyR, ezR) || 1;

    return {
      id: topo.id,
      partCode: topo.partCode,
      name: topo.name,
      walls,
      rootWall,
      rootNode: rootBuilt.node,
      foldedOriginMm: [
        rootProf.bodyOriginWorld.x,
        rootProf.bodyOriginWorld.y,
        rootProf.bodyOriginWorld.z,
      ],
      foldedQuat: [q.x, q.y, q.z, q.w],
      flatBoundsLocalMm: { minX, maxX, minZ, maxZ },
      flatLayoutCenterXMm: 0,
      flatLayoutCenterZMm: 0,
      explodeDir: [exR / len2, eyR / len2, ezR / len2],
    };
  });

  // Pack unfolded pieces cleanly side-by-side on the y = 0 studio floor with 90 mm gap
  const gapMm = 90;
  const widths = builtPieces.map((p) => p.flatBoundsLocalMm.maxX - p.flatBoundsLocalMm.minX);
  const totalW = widths.reduce((s, w) => s + w, 0) + Math.max(0, builtPieces.length - 1) * gapMm;
  let cursorX = -totalW * 0.5;
  builtPieces.forEach((p, idx) => {
    const b = p.flatBoundsLocalMm;
    const w = widths[idx];
    const localMidX = (b.minX + b.maxX) * 0.5;
    const localMidZ = (b.minZ + b.maxZ) * 0.5;
    p.flatLayoutCenterXMm = cursorX + w * 0.5 - localMidX;
    p.flatLayoutCenterZMm = -localMidZ;
    cursorX += w + gapMm;
  });

  // Build detached end accessories for BOTH Kết nối 1 (A×B @ 0,0,+L/2) and Kết nối 2 (C×D @ offsetX,offsetY,-L/2)
  const cap1Code = indexToPartCode(builtPieces.length);
  const cap2Code = indexToPartCode(builtPieces.length + (config.c1.type === 'end_cap' ? 1 : 0));

  const accessories: BuiltAccessoryMesh[] = [
    ...buildSingleEndAccessories({
      endKey: 'c1',
      endSign: 1,
      conn: config.c1,
      widthMm: config.A,
      heightMm: config.B,
      zPlaneMm: config.L * 0.5,
      centerXMm: 0,
      centerYMm: 0,
      thicknessMm: config.thickness,
      stiffenerRibs: config.stiffenerRibs,
      ribPitchMm,
      seamLockProgress: config.seamState === 'seamed' ? 1 : 0,
      explodeRatio: 0,
      endCapPartCode: cap1Code,
    }),
    ...buildSingleEndAccessories({
      endKey: 'c2',
      endSign: -1,
      conn: config.c2,
      widthMm: config.C,
      heightMm: config.D,
      zPlaneMm: -config.L * 0.5,
      centerXMm: config.offsetX,
      centerYMm: config.offsetY,
      thicknessMm: config.thickness,
      stiffenerRibs: config.stiffenerRibs,
      ribPitchMm,
      seamLockProgress: config.seamState === 'seamed' ? 1 : 0,
      explodeRatio: 0,
      endCapPartCode: cap2Code,
    }),
  ];

  const weldBeads = buildReducerWeldBeads(config, transitions, seams);

  return {
    pieces: builtPieces,
    weldBeads,
    accessories,
    faceDescriptors,
    seams,
    maxCrossMm: Math.max(config.A, config.B, config.C, config.D),
    L: config.L,
  };
}

export function evaluateReducerAccessoryRetract(unfoldRatio: number): number {
  const u = Math.max(0, Math.min(1, unfoldRatio / 0.3));
  return u * u * (3 - 2 * u);
}

const _qFolded = new THREE.Quaternion();
const _qFlat = new THREE.Quaternion(); // identity: inner face +Y points straight UP!
const _qOut = new THREE.Quaternion();

export function evaluateReducerPieceRuntimePose(
  piece: ReducerPieceRig,
  rig: UnfoldableReducerRig,
  explodeRatio: number,
  unfoldRatio: number
): ReducerPieceRuntimePose {
  const uRaw = Math.max(0, Math.min(1, (unfoldRatio - 0.06) / 0.94));
  const uSmooth = uRaw * uRaw * (3 - 2 * uRaw);

  const detailRaw = Math.max(0, Math.min(1, (unfoldRatio - 0.04) / 0.86));
  const detailFoldFactor = 1 - detailRaw * detailRaw * (3 - 2 * detailRaw);
  const bodyFoldFactor = 1 - uSmooth;

  const explodeMaxMm = Math.max(115, Math.min(240, rig.maxCrossMm * 0.34));
  const effExplodeMm = explodeRatio * explodeMaxMm * (1 - uSmooth * 0.85);

  const fx = piece.foldedOriginMm[0] + piece.explodeDir[0] * effExplodeMm;
  const fy = piece.foldedOriginMm[1] + piece.explodeDir[1] * effExplodeMm;
  const fz = piece.foldedOriginMm[2] + piece.explodeDir[2] * effExplodeMm;

  const px = fx * (1 - uSmooth) + piece.flatLayoutCenterXMm * uSmooth;
  const py = fy * (1 - uSmooth);
  const pz = fz * (1 - uSmooth) + piece.flatLayoutCenterZMm * uSmooth;

  _qFolded.set(piece.foldedQuat[0], piece.foldedQuat[1], piece.foldedQuat[2], piece.foldedQuat[3]);
  _qOut.copy(_qFolded).slerp(_qFlat, uSmooth);

  return {
    positionM: [px * MM_TO_M, py * MM_TO_M, pz * MM_TO_M],
    quaternion: [_qOut.x, _qOut.y, _qOut.z, _qOut.w],
    bodyFoldFactor,
    detailFoldFactor,
  };
}

function disposeHingeTree(node: ReducerHingeNode): void {
  node.geometry?.dispose();
  node.edgesGeometry?.dispose();
  for (const child of node.children) disposeHingeTree(child);
}

export function disposeUnfoldableReducerRig(rig: UnfoldableReducerRig): void {
  for (const p of rig.pieces) disposeHingeTree(p.rootNode);
  for (const w of rig.weldBeads) w.geometry.dispose();
  for (const a of rig.accessories) {
    a.geometry.dispose();
    a.edgesGeometry?.dispose();
  }
}
