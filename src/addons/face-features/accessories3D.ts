import * as THREE from 'three';
import { MM_TO_M } from '../../core/constants';
import type { DuctConfig, FaceId } from '../../core/types/duct';
import {
  ACCESS_DOOR_SHEET_EDGE_FOLD_MM,
  ACCESS_DOOR_SHEET_INNER_STIFFENER_MM,
  DEFAULT_LUG_BASE_LEG_MM,
  DEFAULT_LUG_PROJECT_LEG_MM,
  DEFAULT_LUG_THICKNESS_MM,
  DEFAULT_LUG_WIDTH_MM,
  HATCH_COLLAR_HEIGHT_MM,
  HATCH_INWARD_SEAT_LIP_MM,
  HATCH_LID_SKIRT_MM,
  resolveAccessDoorHingeLocalEdge,
} from './rules';
import type { ResolvedFaceFeature } from './types';

export type FeatureMeshMaterialKind =
  | 'duct_sheet'
  | 'hardware_chrome'
  | 'threaded_steel'
  | 'ei_board'
  | 'latch_accent'
  | 'v_steel'
  | 'sealant_ring'
  | 'bracket'
  | 'structural_flange'
  | 'lcct_frame'
  | 'lcct_mesh';

export interface BuiltFeatureSubmesh {
  id: string;
  materialKind: FeatureMeshMaterialKind;
  geometry: THREE.BufferGeometry;
  edgesGeometry: THREE.EdgesGeometry | null;
}

export interface BuiltFeatureAnimatedPart {
  id: string;
  /** Pivot location in face-local meters */
  pivotLocalM: [number, number, number];
  /** Optional extra translation along face-local (x, y, z) mm at detRetract = 1 (-Y is outward) */
  retractTranslateLocalMm?: [number, number, number];
  /** Optional static rotation around face-local Y (rad) applied BEFORE hinge swing (for rotated Cửa thăm!) */
  baseRotationYRad?: number;
  /** Optional hinge rotation axis in face-local space ('x' or 'z') & max opening angle in radians at detRetract = 1 */
  hingeAxis?: 'x' | 'z';
  hingeMaxAngleRad?: number;
  /** Child meshes built in coordinates relative to pivotLocalM */
  meshes: BuiltFeatureSubmesh[];
}

export interface BuiltAccessoryBundle3D {
  /** Primary duct-sheet static mesh (may be empty BufferGeometry if hardware-only) */
  geometry: THREE.BufferGeometry;
  edgesGeometry: THREE.EdgesGeometry | null;
  subAccessories: BuiltFeatureSubmesh[];
  animatedParts: BuiltFeatureAnimatedPart[];
  explodeOutwardMm: number;
  unfoldOutwardMm: number;
  /** If true, stays anchored to the folded duct frame during Tách mảnh (used for through-duct Tyren & 4-sided Khung V ngoài) */
  stayFixedInDuctFrame?: boolean;
  /** If true, meshes are already built in duct world coordinates (basePositionM = [0,0,0], identity quaternion) */
  useWorldOrigin?: boolean;
}

// ---------------------------------------------------------------------------
// Low-level Geometry Accumulator (mm -> meters, automatic outward normals)
// ---------------------------------------------------------------------------

interface MeshBuilder {
  positions: number[];
  uvs: number[];
}

function createMeshBuilder(): MeshBuilder {
  return { positions: [], uvs: [] };
}

/** Rotates all vertices in a MeshBuilder in-plane around (cxMm, czMm) in face-local XZ by rotRad */
function rotateMeshBuilderAroundXZ(
  b: MeshBuilder,
  cxMm: number,
  czMm: number,
  rotRad: number
): void {
  if (Math.abs(rotRad) <= 1e-6) return;
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  const cxM = cxMm * MM_TO_M;
  const czM = czMm * MM_TO_M;
  const pos = b.positions;
  for (let i = 0; i < pos.length; i += 3) {
    const dx = pos[i] - cxM;
    const dz = pos[i + 2] - czM;
    pos[i] = cxM + dx * c - dz * s;
    pos[i + 2] = czM + dx * s + dz * c;
  }
}

function pushTriMm(
  b: MeshBuilder,
  p0: [number, number, number],
  uv0: [number, number],
  p1: [number, number, number],
  uv1: [number, number],
  p2: [number, number, number],
  uv2: [number, number]
): void {
  b.positions.push(
    p0[0] * MM_TO_M, p0[1] * MM_TO_M, p0[2] * MM_TO_M,
    p1[0] * MM_TO_M, p1[1] * MM_TO_M, p1[2] * MM_TO_M,
    p2[0] * MM_TO_M, p2[1] * MM_TO_M, p2[2] * MM_TO_M
  );
  b.uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
}

function pushQuadMm(
  b: MeshBuilder,
  a: [number, number, number],
  auv: [number, number],
  bPt: [number, number, number],
  buv: [number, number],
  c: [number, number, number],
  cuv: [number, number],
  d: [number, number, number],
  duv: [number, number]
): void {
  pushTriMm(b, a, auv, bPt, buv, c, cuv);
  pushTriMm(b, a, auv, c, cuv, d, duv);
}

/** Appends a watertight axis-aligned box in mm with proper outward CCW winding */
function addBoxMm(
  b: MeshBuilder,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  uvScale = 1 / 280
): void {
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);
  const za = Math.min(z0, z1);
  const zb = Math.max(z0, z1);
  if (xb - xa < 0.05 || yb - ya < 0.05 || zb - za < 0.05) return;

  // +Y
  pushQuadMm(
    b,
    [xa, yb, zb], [xa * uvScale, zb * uvScale],
    [xb, yb, zb], [xb * uvScale, zb * uvScale],
    [xb, yb, za], [xb * uvScale, za * uvScale],
    [xa, yb, za], [xa * uvScale, za * uvScale]
  );
  // -Y
  pushQuadMm(
    b,
    [xa, ya, za], [xa * uvScale, za * uvScale],
    [xb, ya, za], [xb * uvScale, za * uvScale],
    [xb, ya, zb], [xb * uvScale, zb * uvScale],
    [xa, ya, zb], [xa * uvScale, zb * uvScale]
  );
  // +Z
  pushQuadMm(
    b,
    [xa, ya, zb], [xa * uvScale, ya * uvScale],
    [xb, ya, zb], [xb * uvScale, ya * uvScale],
    [xb, yb, zb], [xb * uvScale, yb * uvScale],
    [xa, yb, zb], [xa * uvScale, yb * uvScale]
  );
  // -Z
  pushQuadMm(
    b,
    [xb, ya, za], [xb * uvScale, ya * uvScale],
    [xa, ya, za], [xa * uvScale, ya * uvScale],
    [xa, yb, za], [xa * uvScale, yb * uvScale],
    [xb, yb, za], [xb * uvScale, yb * uvScale]
  );
  // +X
  pushQuadMm(
    b,
    [xb, ya, zb], [zb * uvScale, ya * uvScale],
    [xb, ya, za], [za * uvScale, ya * uvScale],
    [xb, yb, za], [za * uvScale, yb * uvScale],
    [xb, yb, zb], [zb * uvScale, yb * uvScale]
  );
  // -X
  pushQuadMm(
    b,
    [xa, ya, za], [za * uvScale, ya * uvScale],
    [xa, ya, zb], [zb * uvScale, ya * uvScale],
    [xa, yb, zb], [zb * uvScale, yb * uvScale],
    [xa, yb, za], [za * uvScale, yb * uvScale]
  );
}

/** Appends a watertight cylinder aligned along Y (`y0..y1`) at `(cx, cz)` */
function addCylinderYMm(
  b: MeshBuilder,
  cx: number,
  cz: number,
  y0: number,
  y1: number,
  rBottom: number,
  rTop = rBottom,
  segs = 14
): void {
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);
  if (yb - ya < 0.05 || (rBottom < 0.05 && rTop < 0.05)) return;
  const uv = 1 / 120;

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const p00: [number, number, number] = [cx + rBottom * c0, ya, cz + rBottom * s0];
    const p10: [number, number, number] = [cx + rBottom * c1, ya, cz + rBottom * s1];
    const p11: [number, number, number] = [cx + rTop * c1, yb, cz + rTop * s1];
    const p01: [number, number, number] = [cx + rTop * c0, yb, cz + rTop * s0];

    // Side wall (outward normal)
    pushQuadMm(
      b,
      p00, [i / segs, ya * uv],
      p01, [i / segs, yb * uv],
      p11, [(i + 1) / segs, yb * uv],
      p10, [(i + 1) / segs, ya * uv]
    );
    // Top cap (+Y)
    if (rTop >= 0.05) {
      pushTriMm(
        b,
        [cx, yb, cz], [0.5, 0.5],
        p11, [0.5 + 0.5 * c1, 0.5 + 0.5 * s1],
        p01, [0.5 + 0.5 * c0, 0.5 + 0.5 * s0]
      );
    }
    // Bottom cap (-Y)
    if (rBottom >= 0.05) {
      pushTriMm(
        b,
        [cx, ya, cz], [0.5, 0.5],
        p00, [0.5 + 0.5 * c0, 0.5 + 0.5 * s0],
        p10, [0.5 + 0.5 * c1, 0.5 + 0.5 * s1]
      );
    }
  }
}

/** Appends a watertight cylinder aligned along X or Z axis (for hinge barrels, handle grips, sliding latch rods) */
function addCylinderAxisMm(
  b: MeshBuilder,
  axis: 'x' | 'z',
  c0: number,
  c1: number,
  fixedA: number, // y
  fixedB: number, // z (when axis='x') or x (when axis='z')
  radius: number,
  segs = 12
): void {
  const aMin = Math.min(c0, c1);
  const aMax = Math.max(c0, c1);
  if (aMax - aMin < 0.05 || radius < 0.05) return;

  const pt = (along: number, ang: number): [number, number, number] => {
    const u = Math.cos(ang) * radius;
    const v = Math.sin(ang) * radius;
    return axis === 'x' ? [along, fixedA + u, fixedB + v] : [fixedB + v, fixedA + u, along];
  };

  for (let i = 0; i < segs; i++) {
    const th0 = (i / segs) * Math.PI * 2;
    const th1 = ((i + 1) / segs) * Math.PI * 2;
    const p00 = pt(aMin, th0);
    const p01 = pt(aMin, th1);
    const p11 = pt(aMax, th1);
    const p10 = pt(aMax, th0);
    if (axis === 'x') {
      pushQuadMm(b, p00, [0, 0], p01, [1, 0], p11, [1, 1], p10, [0, 1]);
      pushTriMm(b, [aMax, fixedA, fixedB], [0.5, 0.5], p10, [0, 0], p11, [1, 0]);
      pushTriMm(b, [aMin, fixedA, fixedB], [0.5, 0.5], p01, [1, 0], p00, [0, 0]);
    } else {
      pushQuadMm(b, p00, [0, 0], p10, [0, 1], p11, [1, 1], p01, [1, 0]);
      pushTriMm(b, [fixedB, fixedA, aMax], [0.5, 0.5], p11, [1, 0], p10, [0, 0]);
      pushTriMm(b, [fixedB, fixedA, aMin], [0.5, 0.5], p00, [0, 0], p01, [1, 0]);
    }
  }
}

/** Adds a realistic U-shaped pull handle on the outer (-Y) surface of a hatch lid or access door */
function addUHandleMm(
  b: MeshBuilder,
  cx: number,
  cz: number,
  baseY: number,
  spanAxis: 'x' | 'z',
  spanMm = 92
): void {
  const half = spanMm * 0.5;
  const barR = 3.8;
  const standH = 22;
  const padW = 18;
  const padL = 22;
  const padT = 2.4;

  // Two decorative mounting pads + standoffs
  for (const s of [-1, 1]) {
    const px = spanAxis === 'x' ? cx + s * half : cx;
    const pz = spanAxis === 'z' ? cz + s * half : cz;
    addBoxMm(b, px - padW * 0.5, px + padW * 0.5, baseY - padT, baseY, pz - padL * 0.5, pz + padL * 0.5);
    // 2 small rivet buttons per pad
    addCylinderYMm(b, px, pz + (spanAxis === 'x' ? 6 : 0) + (spanAxis === 'z' ? s * 6 : 0), baseY - padT - 1.2, baseY - padT, 2.0, 1.5, 8);
    // Vertical leg rising outward (-Y)
    addCylinderYMm(b, px, pz, baseY - standH, baseY - padT, barR, barR, 10);
  }
  // Horizontal grip bar
  if (spanAxis === 'x') {
    addCylinderAxisMm(b, 'x', cx - half, cx + half, baseY - standH, cz, barR, 12);
  } else {
    addCylinderAxisMm(b, 'z', cz - half, cz + half, baseY - standH, cx, barR, 12);
  }
}

/** Adds a realistic Wing Nut (đai ốc tai chuồn / tai hồng) at `(cx, baseY, cz)` facing outward (-Y) */
function addWingNutMm(
  b: MeshBuilder,
  cx: number,
  cz: number,
  baseY: number,
  angleRad: number
): void {
  // Washer + threaded hub
  addCylinderYMm(b, cx, cz, baseY - 2.0, baseY, 7.5, 7.5, 12);
  addCylinderYMm(b, cx, cz, baseY - 10.0, baseY - 2.0, 5.2, 4.6, 10);
  // Protruding bolt tip
  addCylinderYMm(b, cx, cz, baseY - 15.0, baseY - 10.0, 3.0, 2.7, 10);

  // Two angled butterfly wings rotated by angleRad in XZ
  const ca = Math.cos(angleRad);
  const sa = Math.sin(angleRad);
  const wingT = 2.6;
  const rotPt = (u: number, y: number, v: number): [number, number, number] => [
    cx + u * ca - v * sa,
    y,
    cz + u * sa + v * ca,
  ];

  for (const s of [-1, 1]) {
    const u0 = s * 4.2;
    const u1 = s * 14.5;
    const yBot0 = baseY - 3.2;
    const yBot1 = baseY - 6.8;
    const yTop0 = baseY - 10.5;
    const yTop1 = baseY - 16.2;
    const v0 = -wingT * 0.5;
    const v1 = wingT * 0.5;

    const p000 = rotPt(u0, yBot0, v0);
    const p100 = rotPt(u1, yBot1, v0);
    const p110 = rotPt(u1, yTop1, v0);
    const p010 = rotPt(u0, yTop0, v0);
    const p001 = rotPt(u0, yBot0, v1);
    const p101 = rotPt(u1, yBot1, v1);
    const p111 = rotPt(u1, yTop1, v1);
    const p011 = rotPt(u0, yTop0, v1);

    // Ensure outward winding regardless of wing sign s
    if (s > 0) {
      pushQuadMm(b, p001, [0, 0], p101, [1, 0], p111, [1, 1], p011, [0, 1]);
      pushQuadMm(b, p100, [0, 0], p000, [1, 0], p010, [1, 1], p110, [0, 1]);
      pushQuadMm(b, p010, [0, 0], p011, [1, 0], p111, [1, 1], p110, [0, 1]);
      pushQuadMm(b, p100, [0, 0], p101, [1, 0], p001, [1, 1], p000, [0, 1]);
      pushQuadMm(b, p101, [0, 0], p100, [1, 0], p110, [1, 1], p111, [0, 1]);
    } else {
      pushQuadMm(b, p101, [0, 0], p001, [1, 0], p011, [1, 1], p111, [0, 1]);
      pushQuadMm(b, p000, [0, 0], p100, [1, 0], p110, [1, 1], p010, [0, 1]);
      pushQuadMm(b, p110, [0, 0], p111, [1, 0], p011, [1, 1], p010, [0, 1]);
      pushQuadMm(b, p000, [0, 0], p001, [1, 0], p101, [1, 1], p100, [0, 1]);
      pushQuadMm(b, p100, [0, 0], p101, [1, 0], p111, [1, 1], p110, [0, 1]);
    }
  }
}

function finalizeBuilder(b: MeshBuilder, singleGroupZero = false): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  if (singleGroupZero && b.positions.length > 0) {
    geom.addGroup(0, b.positions.length / 3, 0);
  }
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/** Finalizes a multi-zone sheet-metal BufferGeometry compatible with the 6-material duct array */
function finalizeSheetZones(body: MeshBuilder, flange: MeshBuilder): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const geom = new THREE.BufferGeometry();
  let offset = 0;

  if (body.positions.length > 0) {
    for (let i = 0; i < body.positions.length; i++) positions.push(body.positions[i]);
    for (let i = 0; i < body.uvs.length; i++) uvs.push(body.uvs[i]);
    const c = body.positions.length / 3;
    geom.addGroup(offset, c, 0);
    offset += c;
  }
  if (flange.positions.length > 0) {
    for (let i = 0; i < flange.positions.length; i++) positions.push(flange.positions[i]);
    for (let i = 0; i < flange.uvs.length; i++) uvs.push(flange.uvs[i]);
    const c = flange.positions.length / 3;
    geom.addGroup(offset, c, 5);
    offset += c;
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

// ---------------------------------------------------------------------------
// 1. Nắp thăm (Inspection Hatch — 3 workshop photos `CT`)
// ---------------------------------------------------------------------------

export function buildInspectionHatch3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): BuiltAccessoryBundle3D {
  const t = config.thickness;
  const frameT = Math.max(1.0, t);
  const cx = rf.centerX;
  const cz = rf.centerZ;
  const W = Math.max(60, rf.holeSpanX);
  const H = Math.max(60, rf.holeSpanZ);
  const hw = W * 0.5;
  const hh = H * 0.5;

  const collarH = HATCH_COLLAR_HEIGHT_MM; // 30 mm protruding outward
  const baseFlange = 15;
  const inLip = Math.min(HATCH_INWARD_SEAT_LIP_MM, Math.min(hw, hh) * 0.42); // 20 mm inward top seat lip
  const lidSkirt = HATCH_LID_SKIRT_MM; // 10 mm downward lid skirt

  const frameBody = createMeshBuilder();
  const frameFlange = createMeshBuilder();
  const frameHw = createMeshBuilder();

  // 1a. Outer 15 mm base mounting flange pressing flat on exterior duct wall (y = -t - frameT .. -t)
  addBoxMm(frameFlange, cx - hw - baseFlange, cx + hw + baseFlange, -t - frameT, -t, cz + hh, cz + hh + baseFlange);
  addBoxMm(frameFlange, cx - hw - baseFlange, cx + hw + baseFlange, -t - frameT, -t, cz - hh - baseFlange, cz - hh);
  addBoxMm(frameFlange, cx - hw - baseFlange, cx - hw, -t - frameT, -t, cz - hh, cz + hh);
  addBoxMm(frameFlange, cx + hw, cx + hw + baseFlange, -t - frameT, -t, cz - hh, cz + hh);

  // Spot-weld dimples along the 15 mm base flange (matching real side & inner photos)
  const weldSpacing = 70;
  const nxWelds = Math.max(2, Math.round(W / weldSpacing) + 1);
  const nzWelds = Math.max(2, Math.round(H / weldSpacing) + 1);
  for (let i = 0; i < nxWelds; i++) {
    const x = cx - hw + (W * i) / Math.max(1, nxWelds - 1);
    addCylinderYMm(frameHw, x, cz + hh + baseFlange * 0.55, -t - frameT - 1.1, -t - frameT, 2.2, 1.5, 8);
    addCylinderYMm(frameHw, x, cz - hh - baseFlange * 0.55, -t - frameT - 1.1, -t - frameT, 2.2, 1.5, 8);
  }
  for (let i = 1; i < nzWelds - 1; i++) {
    const z = cz - hh + (H * i) / Math.max(1, nzWelds - 1);
    addCylinderYMm(frameHw, cx + hw + baseFlange * 0.55, z, -t - frameT - 1.1, -t - frameT, 2.2, 1.5, 8);
    addCylinderYMm(frameHw, cx - hw - baseFlange * 0.55, z, -t - frameT - 1.1, -t - frameT, 2.2, 1.5, 8);
  }

  // 1b. 4 Protruding box collar walls (30 mm outward: y = -t - collarH .. -t)
  const yMouth = -t - collarH;
  addBoxMm(frameBody, cx - hw - frameT, cx + hw + frameT, yMouth, -t, cz + hh, cz + hh + frameT);
  addBoxMm(frameBody, cx - hw - frameT, cx + hw + frameT, yMouth, -t, cz - hh - frameT, cz - hh);
  addBoxMm(frameBody, cx - hw - frameT, cx - hw, yMouth, -t, cz - hh, cz + hh);
  addBoxMm(frameBody, cx + hw, cx + hw + frameT, yMouth, -t, cz - hh, cz + hh);

  // 1c. 20 mm Inward-folded top seat lip around frame mouth (clearly visible from inside duct & when lid slides off!)
  addBoxMm(frameFlange, cx - hw, cx + hw, yMouth, yMouth + frameT, cz + hh - inLip, cz + hh);
  addBoxMm(frameFlange, cx - hw, cx + hw, yMouth, yMouth + frameT, cz - hh, cz - hh + inLip);
  addBoxMm(frameFlange, cx - hw, cx - hw + inLip, yMouth, yMouth + frameT, cz - hh + inLip, cz + hh - inLip);
  addBoxMm(frameFlange, cx + hw - inLip, cx + hw, yMouth, yMouth + frameT, cz - hh + inLip, cz + hh - inLip);

  // 1d. 4 Corner stud bolts mounted through the 20 mm inward lip pointing straight outward (-Y)
  const studInset = Math.max(7, Math.min(inLip * 0.52, 11));
  const corners: [number, number][] = [
    [-hw + studInset, -hh + studInset],
    [hw - studInset, -hh + studInset],
    [hw - studInset, hh - studInset],
    [-hw + studInset, hh - studInset],
  ];
  for (const [dx, dz] of corners) {
    // Bolt head on inner side of the 20 mm lip (visible looking from inside duct!)
    addCylinderYMm(frameHw, cx + dx, cz + dz, yMouth + frameT, yMouth + frameT + 4.5, 5.4, 5.4, 6);
    // Threaded stud shaft protruding 18 mm outward past frame mouth
    addCylinderYMm(frameHw, cx + dx, cz + dz, yMouth - 18.0, yMouth + frameT, 3.1, 3.1, 10);
  }

  // 2. Removable Lid + Center U-Handle + 4 Wing Nuts (animated sub-group sliding extra 85 mm outward on unfold!)
  const lidBody = createMeshBuilder();
  const lidFlange = createMeshBuilder();
  const lidHw = createMeshBuilder();

  const lidClear = 1.6;
  const lhw = hw + frameT + lidClear;
  const lhh = hh + frameT + lidClear;
  // Relative to pivotLocalM = (cx, yMouth, cz)
  // Flat cover plate
  addBoxMm(lidBody, -lhw - frameT, lhw + frameT, -frameT - 0.8, -0.8, -lhh - frameT, lhh + frameT);
  // 4 downward-folded 10 mm skirts wrapping snugly over the 30 mm collar
  addBoxMm(lidFlange, -lhw - frameT, lhw + frameT, -0.8, lidSkirt - 0.8, lhh, lhh + frameT);
  addBoxMm(lidFlange, -lhw - frameT, lhw + frameT, -0.8, lidSkirt - 0.8, -lhh - frameT, -lhh);
  addBoxMm(lidFlange, -lhw - frameT, -lhw, -0.8, lidSkirt - 0.8, -lhh, lhh);
  addBoxMm(lidFlange, lhw, lhw + frameT, -0.8, lidSkirt - 0.8, -lhh, lhh);

  // Center U-shaped pull handle (oriented along wider dimension for balance)
  const handleAxis: 'x' | 'z' = W >= H ? 'x' : 'z';
  const handleSpan = Math.min(98, Math.max(54, Math.min(W, H) * 0.36));
  addUHandleMm(lidHw, 0, 0, -frameT - 0.8, handleAxis, handleSpan);

  // 4 Wing nuts (tai chuồn) tightened onto the 4 corner studs
  corners.forEach(([dx, dz], idx) => {
    const diagAng = Math.atan2(dz, dx) + (idx % 2 === 0 ? 0.35 : -0.35);
    addWingNutMm(lidHw, dx, dz, -frameT - 0.8, diagAng);
  });

  const frameGeom = finalizeSheetZones(frameBody, frameFlange);
  const frameHwGeom = finalizeBuilder(frameHw);
  const lidGeom = finalizeSheetZones(lidBody, lidFlange);
  const lidHwGeom = finalizeBuilder(lidHw);

  return {
    geometry: frameGeom,
    edgesGeometry: new THREE.EdgesGeometry(frameGeom, 24),
    subAccessories: [
      {
        id: `${rf.item.id}-hatch-frame-hw`,
        materialKind: 'hardware_chrome',
        geometry: frameHwGeom,
        edgesGeometry: null,
      },
    ],
    animatedParts: [
      {
        id: `${rf.item.id}-hatch-lid`,
        pivotLocalM: [cx * MM_TO_M, yMouth * MM_TO_M, cz * MM_TO_M],
        retractTranslateLocalMm: [0, -115, 0], // Explodes 115 mm further outward past collar to reveal 20 mm lip + 4 studs!
        meshes: [
          {
            id: `${rf.item.id}-hatch-lid-sheet`,
            materialKind: 'duct_sheet',
            geometry: lidGeom,
            edgesGeometry: new THREE.EdgesGeometry(lidGeom, 24),
          },
          {
            id: `${rf.item.id}-hatch-lid-hw`,
            materialKind: 'hardware_chrome',
            geometry: lidHwGeom,
            edgesGeometry: null,
          },
        ],
      },
    ],
    explodeOutwardMm: 75,
    unfoldOutwardMm: 0,
  };
}

// ---------------------------------------------------------------------------
// 2. Cửa thăm (Access Door — Cửa thăm tôn & Cửa thăm EI, flush-mounted + 90° explode swing!)
// ---------------------------------------------------------------------------

/** Evenly distributes 1, 2, or 3 hinges/latches along a door edge of span `edgeSpan` (mm) */
function computeEdgeHardwareOffsets(edgeSpan: number, count: 1 | 2 | 3): number[] {
  if (count === 1) return [0];
  if (count === 3) {
    const endOff = Math.min(edgeSpan * 0.35, Math.max(edgeSpan * 0.28, edgeSpan * 0.5 - 30));
    return [-endOff, 0, endOff];
  }
  const off2 = Math.min(edgeSpan * 0.29, Math.max(edgeSpan * 0.22, edgeSpan * 0.5 - 38));
  return [-off2, off2];
}

export function buildAccessDoor3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): BuiltAccessoryBundle3D {
  const t = config.thickness;
  const frameT = Math.max(1.2, t);
  const cx = rf.centerX;
  const cz = rf.centerZ;
  const rotRad = rf.rotationRad ?? 0;
  const W = Math.max(80, rf.unrotatedSpanX ?? rf.holeSpanX);
  const H = Math.max(80, rf.unrotatedSpanZ ?? rf.holeSpanZ);
  const hw = W * 0.5;
  const hh = H * 0.5;
  const isEI = rf.item.accessDoorVariant === 'ei_fire';
  const hingeCount: 1 | 2 | 3 = rf.item.accessDoorHingeCount ?? 2;
  const latchCount: 1 | 2 | 3 = rf.item.accessDoorLatchCount ?? 2;

  const trimW = Math.min(24, Math.max(16, Math.min(W, H) * 0.11)); // Flush exterior border trim
  const eiThick = 14.0;
  const inStopLip = Math.min(18, Math.max(14, Math.min(hw, hh) * 0.24));

  const { localAxis: hingeLocalAxis, sideSign: hingeSideSign } = resolveAccessDoorHingeLocalEdge(
    rf.item.face,
    rf.item.accessDoorHingeEdge ?? 'right'
  );

  // --- Static Flush Frame + Exact-Depth Inner Stop Lip (ZERO excess sheet protruding deeper into duct!) ---
  const frameBody = createMeshBuilder();
  const frameFlange = createMeshBuilder();
  const frameHw = createMeshBuilder();

  const trimTarget = isEI ? frameHw : frameFlange;
  const trimY0 = -t - 1.6;
  const trimY1 = -t;

  // Exact back seating depth of closed door leaf so frame terminates flush right at the stop lip!
  const stopY = isEI
    ? trimY0 + eiThick + 0.4
    : trimY0 + 0.2 + ACCESS_DOOR_SHEET_EDGE_FOLD_MM + 0.4;
  const frameEndY = stopY + frameT;

  // 2a. Flush exterior surround frame (border around cutout)
  addBoxMm(trimTarget, cx - hw - trimW, cx + hw + trimW, trimY0, trimY1, cz + hh, cz + hh + trimW);
  addBoxMm(trimTarget, cx - hw - trimW, cx + hw + trimW, trimY0, trimY1, cz - hh - trimW, cz - hh);
  addBoxMm(trimTarget, cx - hw - trimW, cx - hw, trimY0, trimY1, cz - hh, cz + hh);
  addBoxMm(trimTarget, cx + hw, cx + hw + trimW, trimY0, trimY1, cz - hh, cz + hh);

  // Pop-rivets around all 4 sides of the exterior surround frame (faithful to EI photo)
  const rivetStep = 80;
  const nxR = Math.max(3, Math.round((W + trimW) / rivetStep) + 1);
  const nzR = Math.max(3, Math.round((H + trimW) / rivetStep) + 1);
  for (let i = 0; i < nxR; i++) {
    const x = cx - hw - trimW * 0.5 + ((W + trimW) * i) / Math.max(1, nxR - 1);
    addCylinderYMm(frameHw, x, cz + hh + trimW * 0.5, trimY0 - 1.3, trimY0, 2.2, 1.7, 8);
    addCylinderYMm(frameHw, x, cz - hh - trimW * 0.5, trimY0 - 1.3, trimY0, 2.2, 1.7, 8);
  }
  for (let i = 1; i < nzR - 1; i++) {
    const z = cz - hh - trimW * 0.5 + ((H + trimW) * i) / Math.max(1, nzR - 1);
    addCylinderYMm(frameHw, cx + hw + trimW * 0.5, z, trimY0 - 1.3, trimY0, 2.2, 1.7, 8);
    addCylinderYMm(frameHw, cx - hw - trimW * 0.5, z, trimY0 - 1.3, trimY0, 2.2, 1.7, 8);
  }

  // 2b. Exact-depth inward return wall (ends flush at frameEndY = stopY + frameT, ZERO protruding tail!)
  addBoxMm(frameBody, cx - hw - frameT, cx + hw + frameT, trimY1, frameEndY, cz + hh, cz + hh + frameT);
  addBoxMm(frameBody, cx - hw - frameT, cx + hw + frameT, trimY1, frameEndY, cz - hh - frameT, cz - hh);
  addBoxMm(frameBody, cx - hw - frameT, cx - hw, trimY1, frameEndY, cz - hh, cz + hh);
  addBoxMm(frameBody, cx + hw, cx + hw + frameT, trimY1, frameEndY, cz - hh, cz + hh);

  // 90° inward door-seating stop lip right at the exact back of the door leaf (terminates cleanly here!)
  addBoxMm(frameFlange, cx - hw, cx + hw, stopY, frameEndY, cz + hh - inStopLip, cz + hh);
  addBoxMm(frameFlange, cx - hw, cx + hw, stopY, frameEndY, cz - hh, cz - hh + inStopLip);
  addBoxMm(frameFlange, cx - hw, cx - hw + inStopLip, stopY, frameEndY, cz - hh + inStopLip, cz + hh - inStopLip);
  addBoxMm(frameFlange, cx + hw - inStopLip, cx + hw, stopY, frameEndY, cz - hh + inStopLip, cz + hh - inStopLip);

  // --- Hinge Pivot & Outward Swing Calculation (guaranteed 0° -> 90° outward -Y on ALL 24 face×edge combos!) ---
  const rawPivotDx = hingeLocalAxis === 'x' ? hingeSideSign * hw : 0;
  const rawPivotDz = hingeLocalAxis === 'z' ? hingeSideSign * hh : 0;
  const pivotX = cx + rawPivotDx;
  const pivotZ = cz + rawPivotDz;
  const pivotY = trimY0; // Right on exterior flush plane!
  const rotCos = Math.cos(rotRad);
  const rotSin = Math.sin(rotRad);
  const rotPivotX = cx + rawPivotDx * rotCos - rawPivotDz * rotSin;
  const rotPivotZ = cz + rawPivotDx * rotSin + rawPivotDz * rotCos;
  const hingeAxis3D: 'x' | 'z' = hingeLocalAxis === 'x' ? 'z' : 'x';
  const openAngleRad = Math.PI * 0.5; // Full 90° outward swing on Tách mảnh!
  const hingeMaxAngleRad =
    hingeAxis3D === 'z' ? hingeSideSign * openAngleRad : -hingeSideSign * openAngleRad;

  // Fixed hinge mounting leaves & latch strike keepers on the STATIC outer trim
  const edgeSpan = hingeLocalAxis === 'x' ? H : W;
  const hingeOffsets = computeEdgeHardwareOffsets(edgeSpan, hingeCount);
  const latchOffsets = computeEdgeHardwareOffsets(edgeSpan, latchCount);
  const hingeHalfH = Math.min(16, Math.max(10, edgeSpan * 0.08));
  const hingeLeafW = Math.min(15, trimW - 3);

  for (const off of hingeOffsets) {
    if (hingeLocalAxis === 'x') {
      const fx0 = cx + hingeSideSign * hw;
      const fx1 = fx0 + hingeSideSign * hingeLeafW;
      addBoxMm(frameHw, fx0, fx1, trimY0 - 2.4, trimY0, cz + off - hingeHalfH, cz + off + hingeHalfH);
      for (const rOff of [-hingeHalfH * 0.58, 0, hingeHalfH * 0.58]) {
        addCylinderYMm(frameHw, (fx0 + fx1) * 0.5, cz + off + rOff, trimY0 - 3.6, trimY0 - 2.4, 1.8, 1.3, 8);
      }
      addCylinderAxisMm(frameHw, 'z', cz + off - hingeHalfH, cz + off + hingeHalfH, trimY0 - 2.6, cx + hingeSideSign * hw, 3.0, 10);
    } else {
      const fz0 = cz + hingeSideSign * hh;
      const fz1 = fz0 + hingeSideSign * hingeLeafW;
      addBoxMm(frameHw, cx + off - hingeHalfH, cx + off + hingeHalfH, trimY0 - 2.4, trimY0, fz0, fz1);
      for (const rOff of [-hingeHalfH * 0.58, 0, hingeHalfH * 0.58]) {
        addCylinderYMm(frameHw, cx + off + rOff, (fz0 + fz1) * 0.5, trimY0 - 3.6, trimY0 - 2.4, 1.8, 1.3, 8);
      }
      addCylinderAxisMm(frameHw, 'x', cx + off - hingeHalfH, cx + off + hingeHalfH, trimY0 - 2.6, cz + hingeSideSign * hh, 3.0, 10);
    }
  }

  // Latch strike catch loops on the OPPOSITE side of the static outer trim
  const latchSideSign = -hingeSideSign;
  for (const off of latchOffsets) {
    if (hingeLocalAxis === 'x') {
      const kx = cx + latchSideSign * (hw + Math.min(9, trimW * 0.42));
      addBoxMm(frameHw, kx - 4.5, kx + 4.5, trimY0 - 8.2, trimY0, cz + off - 8.5, cz + off + 8.5);
    } else {
      const kz = cz + latchSideSign * (hh + Math.min(9, trimW * 0.42));
      addBoxMm(frameHw, cx + off - 8.5, cx + off + 8.5, trimY0 - 8.2, trimY0, kz - 4.5, kz + 4.5);
    }
  }

  // Rotate static frame & frame hardware in-plane around (cx, cz) when Cửa thăm is freely rotated!
  if (Math.abs(rotRad) > 1e-6) {
    rotateMeshBuilderAroundXZ(frameBody, cx, cz, rotRad);
    rotateMeshBuilderAroundXZ(frameFlange, cx, cz, rotRad);
    rotateMeshBuilderAroundXZ(frameHw, cx, cz, rotRad);
  }

  // --- Animated Door Leaf (coordinates relative to unrotated pivotX, pivotY, pivotZ; animated group applies baseRotationYRad = -rotRad!) ---
  const leafGap = 2.0;
  const xMin = cx - hw + leafGap - pivotX;
  const xMax = cx + hw - leafGap - pivotX;
  const zMin = cz - hh + leafGap - pivotZ;
  const zMax = cz + hh - leafGap - pivotZ;
  const lxCenter = (xMin + xMax) * 0.5;
  const lzCenter = (zMin + zMax) * 0.5;
  const leafW = xMax - xMin;
  const leafH = zMax - zMin;
  const depthAlongLatch = hingeLocalAxis === 'x' ? leafW : leafH;

  const leafSheetBody = createMeshBuilder();
  const leafSheetFlange = createMeshBuilder();
  const leafHw = createMeshBuilder();
  const leafEiBoard = createMeshBuilder();
  const leafAccent = createMeshBuilder();

  if (isEI) {
    // Variant: Cửa thăm EI — bright metallic border frame wrapping matte white fireproof panel
    const border = Math.min(18, Math.min(leafW, leafH) * 0.18);
    addBoxMm(leafHw, xMin, xMax, 0, eiThick, zMax - border, zMax);
    addBoxMm(leafHw, xMin, xMax, 0, eiThick, zMin, zMin + border);
    addBoxMm(leafHw, xMin, xMin + border, 0, eiThick, zMin + border, zMax - border);
    addBoxMm(leafHw, xMax - border, xMax, 0, eiThick, zMin + border, zMax - border);
    addBoxMm(
      leafEiBoard,
      xMin + border - 0.5,
      xMax - border + 0.5,
      0.5,
      eiThick - 0.5,
      zMin + border - 0.5,
      zMax - border + 0.5
    );
  } else {
    // Variant: Cửa thăm tôn — matching duct sheet + 10 mm inward fold + 15 mm inner C-stiffener!
    const edgeFold = ACCESS_DOOR_SHEET_EDGE_FOLD_MM;
    const innerFold = Math.min(
      ACCESS_DOOR_SHEET_INNER_STIFFENER_MM,
      Math.min(leafW, leafH) * 0.25
    );
    addBoxMm(leafSheetBody, xMin, xMax, 0.2, 0.2 + frameT, zMin, zMax);
    addBoxMm(leafSheetFlange, xMin, xMax, 0.2 + frameT, 0.2 + edgeFold, zMax - frameT, zMax);
    addBoxMm(leafSheetFlange, xMin, xMax, 0.2 + frameT, 0.2 + edgeFold, zMin, zMin + frameT);
    addBoxMm(leafSheetFlange, xMin, xMin + frameT, 0.2 + frameT, 0.2 + edgeFold, zMin + frameT, zMax - frameT);
    addBoxMm(leafSheetFlange, xMax - frameT, xMax, 0.2 + frameT, 0.2 + edgeFold, zMin + frameT, zMax - frameT);
    const yBack0 = 0.2 + edgeFold - frameT;
    const yBack1 = 0.2 + edgeFold;
    addBoxMm(leafSheetFlange, xMin + frameT, xMax - frameT, yBack0, yBack1, zMax - innerFold, zMax - frameT);
    addBoxMm(leafSheetFlange, xMin + frameT, xMax - frameT, yBack0, yBack1, zMin + frameT, zMin + innerFold);
    addBoxMm(leafSheetFlange, xMin + frameT, xMin + innerFold, yBack0, yBack1, zMin + innerFold, zMax - innerFold);
    addBoxMm(leafSheetFlange, xMax - innerFold, xMax - frameT, yBack0, yBack1, zMin + innerFold, zMax - innerFold);
  }

  // Moving half of the butt leaf hinges (count = 1 | 2 | 3)
  for (const off of hingeOffsets) {
    if (hingeLocalAxis === 'x') {
      const m0 = 0;
      const m1 = -hingeSideSign * hingeLeafW;
      addBoxMm(leafHw, m0, m1, -2.4, 0.2, cz + off - pivotZ - hingeHalfH, cz + off - pivotZ + hingeHalfH);
      for (const rOff of [-hingeHalfH * 0.58, 0, hingeHalfH * 0.58]) {
        addCylinderYMm(leafHw, (m0 + m1) * 0.5, cz + off - pivotZ + rOff, -3.6, -2.4, 1.8, 1.3, 8);
      }
    } else {
      const m0 = 0;
      const m1 = -hingeSideSign * hingeLeafW;
      addBoxMm(leafHw, cx + off - pivotX - hingeHalfH, cx + off - pivotX + hingeHalfH, -2.4, 0.2, m0, m1);
      for (const rOff of [-hingeHalfH * 0.58, 0, hingeHalfH * 0.58]) {
        addCylinderYMm(leafHw, cx + off - pivotX + rOff, (m0 + m1) * 0.5, -3.6, -2.4, 1.8, 1.3, 8);
      }
    }
  }

  // Horizontal sliding barrel latches (count = 1 | 2 | 3) on opposite edge of door leaf
  const latchLen = Math.min(42, Math.max(28, depthAlongLatch * 0.22));
  const latchHalfW = Math.min(11, Math.max(8, edgeSpan * 0.055));
  for (const off of latchOffsets) {
    if (hingeLocalAxis === 'x') {
      const edgeX = latchSideSign > 0 ? xMax : xMin;
      const dirIn = -latchSideSign;
      const p0 = edgeX;
      const p1 = edgeX + dirIn * latchLen;
      const lz = cz + off - pivotZ;
      addBoxMm(leafHw, p0, p1, -2.8, 0.2, lz - latchHalfW, lz + latchHalfW);
      addCylinderAxisMm(leafHw, 'x', edgeX - dirIn * 9, edgeX + dirIn * (latchLen - 4), -6.0, lz, 2.8, 10);
      addCylinderYMm(leafHw, edgeX + dirIn * (latchLen * 0.34), lz + 4.5, -13.0, -5.2, 2.3, 2.6, 8);
      addBoxMm(leafAccent, edgeX + dirIn * 8, edgeX + dirIn * (latchLen - 8), -3.6, -2.6, lz - latchHalfW + 1.5, lz - latchHalfW + 6.5);
    } else {
      const edgeZ = latchSideSign > 0 ? zMax : zMin;
      const dirIn = -latchSideSign;
      const p0 = edgeZ;
      const p1 = edgeZ + dirIn * latchLen;
      const lx = cx + off - pivotX;
      addBoxMm(leafHw, lx - latchHalfW, lx + latchHalfW, -2.8, 0.2, p0, p1);
      addCylinderAxisMm(leafHw, 'z', edgeZ - dirIn * 9, edgeZ + dirIn * (latchLen - 4), -6.0, lx, 2.8, 10);
      addCylinderYMm(leafHw, lx + 4.5, edgeZ + dirIn * (latchLen * 0.34), -13.0, -5.2, 2.3, 2.6, 8);
      addBoxMm(leafAccent, lx - latchHalfW + 1.5, lx - latchHalfW + 6.5, -3.6, -2.6, edgeZ + dirIn * 8, edgeZ + dirIn * (latchLen - 8));
    }
  }

  // 1 U-shaped pull handle (clears center latch cleanly when latchCount is 1 or 3!)
  const handleSpan = Math.min(84, Math.max(44, edgeSpan * 0.29));
  const hasCenterLatch = latchCount === 1 || latchCount === 3;
  const handleDistFromLatch = hasCenterLatch
    ? Math.min(depthAlongLatch * 0.5, Math.max(latchLen + 18, depthAlongLatch * 0.36))
    : Math.min(54, Math.max(28, depthAlongLatch * 0.22));
  if (hingeLocalAxis === 'x') {
    const hx = (latchSideSign > 0 ? xMax : xMin) - latchSideSign * handleDistFromLatch;
    addUHandleMm(leafHw, hx, lzCenter, 0.0, 'z', handleSpan);
  } else {
    const hz = (latchSideSign > 0 ? zMax : zMin) - latchSideSign * handleDistFromLatch;
    addUHandleMm(leafHw, lxCenter, hz, 0.0, 'x', handleSpan);
  }

  const frameGeom = finalizeSheetZones(frameBody, frameFlange);
  const frameHwGeom = finalizeBuilder(frameHw);
  const leafHwGeom = finalizeBuilder(leafHw);
  const leafAccentGeom = finalizeBuilder(leafAccent);

  const animatedMeshes: BuiltFeatureSubmesh[] = [];
  if (isEI) {
    const eiGeom = finalizeBuilder(leafEiBoard);
    animatedMeshes.push({
      id: `${rf.item.id}-door-ei-board`,
      materialKind: 'ei_board',
      geometry: eiGeom,
      edgesGeometry: new THREE.EdgesGeometry(eiGeom, 24),
    });
  } else {
    const leafSheetGeom = finalizeSheetZones(leafSheetBody, leafSheetFlange);
    animatedMeshes.push({
      id: `${rf.item.id}-door-leaf-sheet`,
      materialKind: 'duct_sheet',
      geometry: leafSheetGeom,
      edgesGeometry: new THREE.EdgesGeometry(leafSheetGeom, 24),
    });
  }
  animatedMeshes.push(
    {
      id: `${rf.item.id}-door-leaf-hw`,
      materialKind: 'hardware_chrome',
      geometry: leafHwGeom,
      edgesGeometry: new THREE.EdgesGeometry(leafHwGeom, 32),
    },
    {
      id: `${rf.item.id}-door-leaf-accent`,
      materialKind: 'latch_accent',
      geometry: leafAccentGeom,
      edgesGeometry: null,
    }
  );

  return {
    geometry: frameGeom,
    edgesGeometry: new THREE.EdgesGeometry(frameGeom, 24),
    subAccessories: [
      {
        id: `${rf.item.id}-door-frame-hw`,
        materialKind: 'hardware_chrome',
        geometry: frameHwGeom,
        edgesGeometry: new THREE.EdgesGeometry(frameHwGeom, 32),
      },
    ],
    animatedParts: [
      {
        id: `${rf.item.id}-door-leaf`,
        pivotLocalM: [rotPivotX * MM_TO_M, pivotY * MM_TO_M, rotPivotZ * MM_TO_M],
        retractTranslateLocalMm: [0, -14, 0], // Slight outward lift during Tách mảnh for clear hinge/stiffener inspection
        baseRotationYRad: Math.abs(rotRad) > 1e-6 ? -rotRad : undefined,
        hingeAxis: hingeAxis3D,
        hingeMaxAngleRad, // Smooth 0° -> 90° outward door swing driven strictly by Tách mảnh!
        meshes: animatedMeshes,
      },
    ],
    explodeOutwardMm: 105,
    unfoldOutwardMm: 0,
  };
}

// ---------------------------------------------------------------------------
// 3. Ống ren chờ (Threaded Pipe Nipple — photo `ống_ren_chờ...jpg`)
// ---------------------------------------------------------------------------

export function buildThreadedNipple3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): BuiltAccessoryBundle3D {
  const t = config.thickness;
  const cx = rf.centerX;
  const cz = rf.centerZ;
  const D = Math.max(10, rf.holeDiameterMm);
  const L = Math.max(18, rf.collarLengthMm);
  const outerR = D * 0.5;
  const wallT = Math.min(3.2, Math.max(2.0, D * 0.11));
  const innerR = Math.max(2.5, outerR - wallT);
  const segs = 44;

  // Build revolved thick-walled profile in (r, h) where h=0 is outer duct wall (y=-t) and +h goes outward (-Y)
  const addRevolvedRingStrip = (
    b: MeshBuilder,
    r0: number,
    h0: number,
    r1: number,
    h1: number,
    flipNormal = false
  ) => {
    const y0 = -t - h0;
    const y1 = -t - h1;
    const uv = 1 / 90;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const p00: [number, number, number] = [cx + r0 * c0, y0, cz + r0 * s0];
      const p10: [number, number, number] = [cx + r0 * c1, y0, cz + r0 * s1];
      const p11: [number, number, number] = [cx + r1 * c1, y1, cz + r1 * s1];
      const p01: [number, number, number] = [cx + r1 * c0, y1, cz + r1 * s0];

      if (!flipNormal) {
        pushQuadMm(b, p00, [i / segs, h0 * uv], p10, [(i + 1) / segs, h0 * uv], p11, [(i + 1) / segs, h1 * uv], p01, [i / segs, h1 * uv]);
      } else {
        pushQuadMm(b, p00, [i / segs, h0 * uv], p01, [i / segs, h1 * uv], p11, [(i + 1) / segs, h1 * uv], p10, [(i + 1) / segs, h0 * uv]);
      }
    }
  };

  const smoothBody = createMeshBuilder();
  const threadPart = createMeshBuilder();

  const hSplit = L * 0.45;
  const bevelLen = Math.min(1.8, wallT * 0.65);

  // Outer profile of smooth unthreaded base + weld fillet bead at duct sheet contact
  const smoothOuter: [number, number][] = [
    [outerR + 2.0, 0],
    [outerR + 1.5, 1.2],
    [outerR + 0.5, 2.3],
    [outerR, 3.2],
    [outerR, hSplit],
  ];
  for (let i = 0; i < smoothOuter.length - 1; i++) {
    addRevolvedRingStrip(
      smoothBody,
      smoothOuter[i][0],
      smoothOuter[i][1],
      smoothOuter[i + 1][0],
      smoothOuter[i + 1][1],
      false
    );
  }
  // Base annular cap against wall & inner bore through wall
  addRevolvedRingStrip(smoothBody, innerR, -t, outerR + 2.0, 0, true);
  addRevolvedRingStrip(smoothBody, innerR, -t, innerR, L, true);

  // Machined external threads on outer half (hSplit -> L - bevelLen): crisp triangular/trapezoidal ridges!
  const threadLen = Math.max(8, L - hSplit - bevelLen);
  const numThreads = Math.max(5, Math.min(11, Math.round(threadLen / 2.6)));
  const pitch = threadLen / numThreads;
  const crestR = outerR + 0.45;
  const rootR = Math.max(innerR + 0.9, outerR - 0.95);

  const threadOuter: [number, number][] = [[outerR, hSplit]];
  for (let k = 0; k < numThreads; k++) {
    const hs = hSplit + k * pitch;
    threadOuter.push(
      [rootR, hs + pitch * 0.22],
      [crestR, hs + pitch * 0.52],
      [crestR, hs + pitch * 0.68],
      [rootR, hs + pitch * 0.96]
    );
  }
  // Chamfered outer mouth rim + flat front wall thickness annulus
  threadOuter.push(
    [outerR - bevelLen * 0.75, L],
    [innerR, L]
  );

  for (let i = 0; i < threadOuter.length - 1; i++) {
    addRevolvedRingStrip(
      threadPart,
      threadOuter[i][0],
      threadOuter[i][1],
      threadOuter[i + 1][0],
      threadOuter[i + 1][1],
      false
    );
  }

  const smoothGeom = finalizeBuilder(smoothBody, true);
  const threadGeom = finalizeBuilder(threadPart);

  return {
    geometry: smoothGeom,
    edgesGeometry: null,
    subAccessories: [
      {
        id: `${rf.item.id}-nipple-threads`,
        materialKind: 'threaded_steel',
        geometry: threadGeom,
        edgesGeometry: null,
      },
    ],
    animatedParts: [],
    explodeOutwardMm: Math.max(85, L + 40),
    unfoldOutwardMm: 0,
  };
}

// ---------------------------------------------------------------------------
// 4. Tai treo (Hanging Lug — V-bracket & U-bracket, rounded corners + punched oval/round hole!)
// ---------------------------------------------------------------------------

/** Returns base alignment angle (rad) in face-local XZ so 0° puts projecting wing horizontal for vertical rods on side walls */
function getLugBaseAngleRad(face: FaceId): number {
  switch (face) {
    case 'right':
      return 0; // local +W = +X (world +Y UP) -> projecting wing horizontal at top!
    case 'left':
      return Math.PI; // local +W = -X (world +Y UP) -> projecting wing horizontal at top!
    case 'cap_c1':
      return Math.PI * 0.5; // local +W = +Z (world +Y UP)
    case 'cap_c2':
      return -Math.PI * 0.5; // local +W = -Z (world +Y UP)
    default:
      return 0; // top/bottom: local +W along face X (horizontal across W)
  }
}

/** Triangulates a 2D shape with optional oval/round hole and extrudes it cleanly along a 3D frame */
function appendExtrudedPlateWithHole(
  b: MeshBuilder,
  outerCW: THREE.Vector2[],
  holeCCW: THREE.Vector2[] | null,
  thicknessMm: number,
  mapPt: (u: number, v: number, depth: number) => [number, number, number]
): void {
  const holes = holeCCW ? [holeCCW] : [];
  const faces = THREE.ShapeUtils.triangulateShape(outerCW, holes);
  const allPts: THREE.Vector2[] = [...outerCW, ...(holeCCW ?? [])];
  const uvScale = 1 / 120;

  // Front face (depth = 0) & Back face (depth = thicknessMm)
  // Determine winding sign from first triangle via 3D normal comparison
  const d0 = 0;
  const d1 = thicknessMm;
  for (const [i0, i1, i2] of faces) {
    const a = allPts[i0];
    const bPt = allPts[i1];
    const c = allPts[i2];
    const p0a = mapPt(a.x, a.y, d0);
    const p1a = mapPt(bPt.x, bPt.y, d0);
    const p2a = mapPt(c.x, c.y, d0);
    const p0b = mapPt(a.x, a.y, d1);
    const p1b = mapPt(bPt.x, bPt.y, d1);
    const p2b = mapPt(c.x, c.y, d1);

    // Check normal of (p0a,p1a,p2a) against (p0b - p0a) to guarantee outward orientation!
    const ux = p1a[0] - p0a[0];
    const uy = p1a[1] - p0a[1];
    const uz = p1a[2] - p0a[2];
    const vx = p2a[0] - p0a[0];
    const vy = p2a[1] - p0a[1];
    const vz = p2a[2] - p0a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const dx = p0b[0] - p0a[0];
    const dy = p0b[1] - p0a[1];
    const dz = p0b[2] - p0a[2];
    const dotInward = nx * dx + ny * dy + nz * dz;

    if (dotInward < 0) {
      // (a, b, c) faces outward on d0 side
      pushTriMm(b, p0a, [a.x * uvScale, a.y * uvScale], p1a, [bPt.x * uvScale, bPt.y * uvScale], p2a, [c.x * uvScale, c.y * uvScale]);
      pushTriMm(b, p0b, [a.x * uvScale, a.y * uvScale], p2b, [c.x * uvScale, c.y * uvScale], p1b, [bPt.x * uvScale, bPt.y * uvScale]);
    } else {
      pushTriMm(b, p0a, [a.x * uvScale, a.y * uvScale], p2a, [c.x * uvScale, c.y * uvScale], p1a, [bPt.x * uvScale, bPt.y * uvScale]);
      pushTriMm(b, p0b, [a.x * uvScale, a.y * uvScale], p1b, [bPt.x * uvScale, bPt.y * uvScale], p2b, [c.x * uvScale, c.y * uvScale]);
    }
  }

  // Side walls around outer loop & inner hole bore
  const stitchLoop = (loop: THREE.Vector2[], isHole: boolean) => {
    const n = loop.length;
    if (n < 3) return;
    // Compute signed 2D area to know loop direction
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % n];
      area2 += p.x * q.y - q.x * p.y;
    }
    // Verify orientation of 3D basis (du x dv) . dDepth
    const o = mapPt(0, 0, d0);
    const ex = mapPt(1, 0, d0);
    const ey = mapPt(0, 1, d0);
    const ez = mapPt(0, 0, d1);
    const e1 = [ex[0] - o[0], ex[1] - o[1], ex[2] - o[2]];
    const e2 = [ey[0] - o[0], ey[1] - o[1], ey[2] - o[2]];
    const e3 = [ez[0] - o[0], ez[1] - o[1], ez[2] - o[2]];
    const det =
      e1[0] * (e2[1] * e3[2] - e2[2] * e3[1]) -
      e1[1] * (e2[0] * e3[2] - e2[2] * e3[0]) +
      e1[2] * (e2[0] * e3[1] - e2[1] * e3[0]);

    const wantFlip = (area2 > 0) !== (det > 0) ? !isHole : isHole;

    for (let i = 0; i < n; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % n];
      const p0 = mapPt(p.x, p.y, d0);
      const q0 = mapPt(q.x, q.y, d0);
      const q1 = mapPt(q.x, q.y, d1);
      const p1 = mapPt(p.x, p.y, d1);
      if (!wantFlip) {
        pushQuadMm(b, p0, [0, 0], q0, [1, 0], q1, [1, 1], p1, [0, 1]);
      } else {
        pushQuadMm(b, p0, [0, 0], p1, [0, 1], q1, [1, 1], q0, [1, 0]);
      }
    }
  };

  stitchLoop(outerCW, false);
  if (holeCCW) stitchLoop(holeCCW, true);
}

/** Generates a 2D rounded-tip wing contour: u ∈ [-W/2, +W/2], v ∈ [0, L], rounded corners at v = L */
function buildWingOuterLoop(W: number, L: number): THREE.Vector2[] {
  const hw = W * 0.5;
  const r = Math.min(7.5, hw * 0.32, L * 0.25);
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(-hw, 0),
    new THREE.Vector2(hw, 0),
  ];
  // Top-right fillet centered at (hw - r, L - r), angles 0 -> π/2
  const segs = 6;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(hw - r + Math.cos(a) * r, L - r + Math.sin(a) * r));
  }
  // Top-left fillet centered at (-hw + r, L - r), angles π/2 -> π
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI * 0.5 + (i / segs) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(-hw + r + Math.cos(a) * r, L - r + Math.sin(a) * r));
  }
  return pts;
}

/** Generates a 2D base leg contour with 45° chamfered bottom corners (matching tai_treo_trên_bản_vẽ.png!) */
function buildBaseLegLoop(W: number, L: number, chamferBottom: boolean): THREE.Vector2[] {
  const hw = W * 0.5;
  const hl = L * 0.5;
  const ch = chamferBottom ? Math.min(6.0, hw * 0.25, L * 0.2) : 0;
  if (ch <= 0.1) {
    return [
      new THREE.Vector2(-hw, -hl),
      new THREE.Vector2(hw, -hl),
      new THREE.Vector2(hw, hl),
      new THREE.Vector2(-hw, hl),
    ];
  }
  return [
    new THREE.Vector2(-hw + ch, -hl),
    new THREE.Vector2(hw - ch, -hl),
    new THREE.Vector2(hw, -hl + ch),
    new THREE.Vector2(hw, hl),
    new THREE.Vector2(-hw, hl),
    new THREE.Vector2(-hw, -hl + ch),
  ];
}

/** Generates a 2D punched oval or round hole loop centered at (0, vCenter) */
function buildLugHoleLoop(
  vCenter: number,
  holeDiamMm: number,
  isOval: boolean
): THREE.Vector2[] {
  const r = Math.max(3, holeDiamMm * 0.5);
  const pts: THREE.Vector2[] = [];
  if (!isOval) {
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector2(Math.cos(a) * r, vCenter + Math.sin(a) * r));
    }
    return pts;
  }
  // Oval slot elongated horizontally along wing width u (total length ~ 1.5 × D, matching tai_treo_trên_bản_vẽ.png!)
  const halfS = holeDiamMm * 0.26;
  const arcSegs = 10;
  for (let i = 0; i <= arcSegs; i++) {
    const a = -Math.PI * 0.5 + (i / arcSegs) * Math.PI;
    pts.push(new THREE.Vector2(halfS + Math.cos(a) * r, vCenter + Math.sin(a) * r));
  }
  for (let i = 0; i <= arcSegs; i++) {
    const a = Math.PI * 0.5 + (i / arcSegs) * Math.PI;
    pts.push(new THREE.Vector2(-halfS + Math.cos(a) * r, vCenter + Math.sin(a) * r));
  }
  return pts;
}

export function buildHangingLug3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): BuiltAccessoryBundle3D {
  const t = config.thickness;
  const cx = rf.centerX;
  const cz = rf.centerZ;
  const W = Math.max(20, rf.item.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM);
  const baseL = Math.max(20, rf.item.lugBaseLegMm ?? DEFAULT_LUG_BASE_LEG_MM);
  const projL = Math.max(20, rf.item.lugProjectLegMm ?? DEFAULT_LUG_PROJECT_LEG_MM);
  const tl = Math.max(1.2, Math.min(6, rf.item.lugThicknessMm ?? DEFAULT_LUG_THICKNESS_MM));
  const isU = rf.item.lugStyle === 'u_bracket';
  const holeD = Math.min(rf.item.lugHoleDiameterMm ?? 12, Math.min(W, projL) * 0.6);
  const isOvalHole = (rf.item.lugHoleShape ?? 'oval') === 'oval';

  const totalAngleRad =
    getLugBaseAngleRad(rf.item.face) +
    (rf.autoSeamPerpRad ?? 0) +
    ((rf.item.lugRotationDeg ?? 0) * Math.PI) / 180;
  const ca = Math.cos(totalAngleRad);
  const sa = Math.sin(totalAngleRad);

  // Maps lug-local (u across width, w along base leg, hOut outward -Y) -> face-local (x, y, z)
  // Note: at angle=0, w aligns with +X and u aligns with +Z so on Right/Left walls w = UP/DOWN!
  const toFace = (u: number, w: number, hOut: number): [number, number, number] => {
    const lx = cx + w * ca - u * sa;
    const lz = cz + w * sa + u * ca;
    return [lx, -t - hOut, lz];
  };

  const lugSteel = createMeshBuilder();
  const lugHw = createMeshBuilder();

  if (isU) {
    // Tai treo U — true horizontal ⊂ profile (typically mounted on Top face):
    // 1. Cánh dưới (solid flat base leg on duct surface, NO hole)
    const baseOuter = buildBaseLegLoop(W, baseL, false);
    appendExtrudedPlateWithHole(lugSteel, baseOuter, null, tl, (u, w, depth) =>
      toFace(u, w, depth)
    );
    // 2 subtle spot-weld dimples on inside of bottom flange
    for (const uOff of [-W * 0.24, W * 0.24]) {
      const [rx, , rz] = toFace(uOff, baseL * 0.14, tl);
      addCylinderYMm(lugHw, rx, rz, -t - tl - 1.1, -t - tl, 2.3, 1.7, 8);
    }

    // 2. Thân đứng giữa (100% solid flat vertical web rising perpendicular at spine w = -baseL/2, NO slot/hole)
    const webH = projL;
    const innerWebH = Math.max(4, webH - 2 * tl);
    const webOuter = buildBaseLegLoop(W, innerWebH, false);
    appendExtrudedPlateWithHole(lugSteel, webOuter, null, tl, (u, v, depth) =>
      toFace(u, -baseL * 0.5 + depth, tl + innerWebH * 0.5 + v)
    );

    // 3. Cánh trên (horizontal top wing parallel to duct at hOut = webH - tl .. webH, ONLY wing with 1 punched hole pointing straight UP!)
    const topHoleD = Math.min(rf.item.lugHoleDiameterMm ?? 12, Math.min(W, baseL) * 0.6);
    const topWingOuter = buildWingOuterLoop(W, baseL);
    const topWingHole = buildLugHoleLoop(baseL * 0.56, topHoleD, isOvalHole);
    appendExtrudedPlateWithHole(lugSteel, topWingOuter, topWingHole, tl, (u, v, depth) =>
      toFace(u, -baseL * 0.5 + v, webH - tl + depth)
    );
  } else {
    // Tai treo V — 90° L-bracket (base leg with 45° bottom chamfers + 1 projecting wing with rounded tip & punched hole)
    const baseOuter = buildBaseLegLoop(W, baseL, true);
    appendExtrudedPlateWithHole(lugSteel, baseOuter, null, tl, (u, w, depth) =>
      toFace(u, w, depth)
    );
    for (const uOff of [-W * 0.24, W * 0.24]) {
      const [rx, , rz] = toFace(uOff, 0, tl);
      addCylinderYMm(lugHw, rx, rz, -t - tl - 1.2, -t - tl, 2.4, 1.8, 8);
    }
    const wingOuter = buildWingOuterLoop(W, projL);
    const wingHole = buildLugHoleLoop(projL * 0.56, holeD, isOvalHole);
    const wTopStart = baseL * 0.5 - tl;
    appendExtrudedPlateWithHole(lugSteel, wingOuter, wingHole, tl, (u, vOut, depth) =>
      toFace(u, wTopStart + depth, vOut)
    );
  }

  const lugGeom = finalizeBuilder(lugSteel, true);
  const lugHwGeom = finalizeBuilder(lugHw);

  return {
    geometry: lugGeom,
    edgesGeometry: new THREE.EdgesGeometry(lugGeom, 24),
    subAccessories: [
      {
        id: `${rf.item.id}-lug-hw`,
        materialKind: 'hardware_chrome',
        geometry: lugHwGeom,
        edgesGeometry: null,
      },
    ],
    animatedParts: [],
    explodeOutwardMm: Math.max(85, projL + 40),
    unfoldOutwardMm: 0,
  };
}
