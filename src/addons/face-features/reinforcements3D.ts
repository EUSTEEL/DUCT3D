import * as THREE from 'three';
import { MM_TO_M } from '../../core/constants';
import type { DuctConfig } from '../../core/types/duct';
import type { BuiltAccessoryBundle3D, BuiltFeatureSubmesh } from './accessories3D';
import {
  DEFAULT_STIFFENER_V_SPEC,
  DEFAULT_STIFFENER_V_THICKNESS_MM,
  getDefaultTieRodAxis,
  getOuterVFrameAxialRodOffsetMm,
  getStiffenerVLegMm,
  getTieRodDiameterMm,
  getTieRodHoleDiameterMm,
  resolveOuterVFrameTieRodPositionsMm,
  TIE_ROD_LAYOUT_SPEC,
} from './rules';
import type { ResolvedFaceFeature, TieRodSize } from './types';

// ---------------------------------------------------------------------------
// Low-level Geometry Accumulator (mm -> meters, guaranteed outward normals)
// ---------------------------------------------------------------------------

interface MeshBuilder {
  positions: number[];
  uvs: number[];
}

function createMeshBuilder(): MeshBuilder {
  return { positions: [], uvs: [] };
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
  p0: [number, number, number],
  uv0: [number, number],
  p1: [number, number, number],
  uv1: [number, number],
  p2: [number, number, number],
  uv2: [number, number],
  p3: [number, number, number],
  uv3: [number, number]
): void {
  pushTriMm(b, p0, uv0, p1, uv1, p2, uv2);
  pushTriMm(b, p0, uv0, p2, uv2, p3, uv3);
}

function finalizeBuilder(b: MeshBuilder): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function createEmptyMultiGroupGeom(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
  g.addGroup(0, 0, 0);
  return g;
}

function addBoxMm(
  b: MeshBuilder,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number
): void {
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);
  const za = Math.min(z0, z1);
  const zb = Math.max(z0, z1);
  if (xb - xa < 1e-4 || yb - ya < 1e-4 || zb - za < 1e-4) return;
  const s = 1 / 120;
  // +Y
  pushQuadMm(b, [xa, yb, za], [xa * s, za * s], [xa, yb, zb], [xa * s, zb * s], [xb, yb, zb], [xb * s, zb * s], [xb, yb, za], [xb * s, za * s]);
  // -Y
  pushQuadMm(b, [xa, ya, za], [xa * s, za * s], [xb, ya, za], [xb * s, za * s], [xb, ya, zb], [xb * s, zb * s], [xa, ya, zb], [xa * s, zb * s]);
  // +Z
  pushQuadMm(b, [xa, ya, zb], [xa * s, ya * s], [xb, ya, zb], [xb * s, ya * s], [xb, yb, zb], [xb * s, yb * s], [xa, yb, zb], [xa * s, yb * s]);
  // -Z
  pushQuadMm(b, [xb, ya, za], [xb * s, ya * s], [xa, ya, za], [xa * s, ya * s], [xa, yb, za], [xa * s, yb * s], [xb, yb, za], [xb * s, yb * s]);
  // +X
  pushQuadMm(b, [xb, ya, zb], [zb * s, ya * s], [xb, ya, za], [za * s, ya * s], [xb, yb, za], [za * s, yb * s], [xb, yb, zb], [zb * s, yb * s]);
  // -X
  pushQuadMm(b, [xa, ya, za], [za * s, ya * s], [xa, ya, zb], [zb * s, ya * s], [xa, yb, zb], [zb * s, yb * s], [xa, yb, za], [za * s, yb * s]);
}

/**
 * Adds a revolved cylinder / hex prism / annulus washer along arbitrary axis (`'x'` | `'y'` | `'z'`)
 * centered at `(cA, cB)` spanning `[a0, a1]`.
 */
function addAxisCylinderMm(
  b: MeshBuilder,
  axis: 'x' | 'y' | 'z',
  cA: number,
  cB: number,
  a0: number,
  a1: number,
  rOuter: number,
  rInner: number,
  segs: number,
  phaseRad = 0
): void {
  const lo = Math.min(a0, a1);
  const hi = Math.max(a0, a1);
  if (hi - lo < 1e-4 || rOuter < 1e-4) return;
  const pt = (u: number, v: number, axial: number): [number, number, number] => {
    if (axis === 'y') return [cA + u, axial, cB + v];
    if (axis === 'x') return [axial, cA + u, cB + v];
    return [cA + u, cB + v, axial];
  };
  for (let i = 0; i < segs; i++) {
    const t0 = phaseRad + (i / segs) * Math.PI * 2;
    const t1 = phaseRad + ((i + 1) / segs) * Math.PI * 2;
    const ca0 = Math.cos(t0), sa0 = Math.sin(t0);
    const ca1 = Math.cos(t1), sa1 = Math.sin(t1);
    const u0 = ca0 * rOuter, v0 = sa0 * rOuter;
    const u1 = ca1 * rOuter, v1 = sa1 * rOuter;

    // Outer lateral wall (check outward winding for axis orientation)
    if (axis === 'y') {
      pushQuadMm(b, pt(u0, v0, lo), [i / segs, 0], pt(u0, v0, hi), [i / segs, 1], pt(u1, v1, hi), [(i + 1) / segs, 1], pt(u1, v1, lo), [(i + 1) / segs, 0]);
    } else {
      pushQuadMm(b, pt(u0, v0, lo), [i / segs, 0], pt(u1, v1, lo), [(i + 1) / segs, 0], pt(u1, v1, hi), [(i + 1) / segs, 1], pt(u0, v0, hi), [i / segs, 1]);
    }

    if (rInner > 1e-3 && rInner < rOuter - 1e-3) {
      const iu0 = ca0 * rInner, iv0 = sa0 * rInner;
      const iu1 = ca1 * rInner, iv1 = sa1 * rInner;
      // Inner bore
      if (axis === 'y') {
        pushQuadMm(b, pt(iu0, iv0, lo), [0, 0], pt(iu1, iv1, lo), [1, 0], pt(iu1, iv1, hi), [1, 1], pt(iu0, iv0, hi), [0, 1]);
        // Top & bottom annulus caps
        pushQuadMm(b, pt(iu0, iv0, hi), [0, 0], pt(iu1, iv1, hi), [1, 0], pt(u1, v1, hi), [1, 1], pt(u0, v0, hi), [0, 1]);
        pushQuadMm(b, pt(u0, v0, lo), [0, 0], pt(u1, v1, lo), [1, 0], pt(iu1, iv1, lo), [1, 1], pt(iu0, iv0, lo), [0, 1]);
      } else {
        pushQuadMm(b, pt(iu0, iv0, lo), [0, 0], pt(iu0, iv0, hi), [0, 1], pt(iu1, iv1, hi), [1, 1], pt(iu1, iv1, lo), [1, 0]);
        pushQuadMm(b, pt(iu0, iv0, hi), [0, 0], pt(u0, v0, hi), [0, 1], pt(u1, v1, hi), [1, 1], pt(iu1, iv1, hi), [1, 0]);
        pushQuadMm(b, pt(u0, v0, lo), [0, 0], pt(iu0, iv0, lo), [0, 1], pt(iu1, iv1, lo), [1, 1], pt(u1, v1, lo), [1, 0]);
      }
    } else {
      // Solid end caps
      if (axis === 'y') {
        pushTriMm(b, pt(0, 0, hi), [0.5, 0.5], pt(u1, v1, hi), [1, 0], pt(u0, v0, hi), [0, 0]);
        pushTriMm(b, pt(0, 0, lo), [0.5, 0.5], pt(u0, v0, lo), [0, 0], pt(u1, v1, lo), [1, 0]);
      } else {
        pushTriMm(b, pt(0, 0, hi), [0.5, 0.5], pt(u0, v0, hi), [0, 0], pt(u1, v1, hi), [1, 0]);
        pushTriMm(b, pt(0, 0, lo), [0.5, 0.5], pt(u1, v1, lo), [1, 0], pt(u0, v0, lo), [0, 0]);
      }
    }
  }
}

/**
 * Appends a complete realistic threaded rod assembly along `axis` (`'x'` or `'y'`):
 * - Continuous zinc-plated threaded shaft with visual screw-thread profile rings
 * - Inner thin sealing gasket/silicone ring + inner wide flat fender washer + inner hex nut at BOTH ends
 * - Outer wide flat fender washer (or V-leg sized washer) + outer hex nut at BOTH ends
 * - Rod ends protrude EXACTLY `5 mm` past the outer face of BOTH exterior hex nuts!
 */
function appendCompleteTieRodAssembly(
  rodBuilder: MeshBuilder,
  hwBuilder: MeshBuilder,
  sealantBuilder: MeshBuilder,
  opts: {
    axis: 'x' | 'y';
    cA: number;
    cB: number;
    /** Inner duct sheet surface coordinate of End 1 (smaller coordinate) & End 2 (larger coordinate) */
    inner1: number;
    inner2: number;
    /** Outer seating surface coordinate of End 1 (< inner1) & End 2 (> inner2) — equals sheet outer OR V-wrap outer! */
    outerSeat1: number;
    outerSeat2: number;
    size: TieRodSize;
    /** Optional max outer washer OD (used on Khung V ngoài axial leg so washer never clips standing leg) */
    maxOuterWasherOdMm?: number;
  }
): void {
  const { axis, cA, cB, inner1, inner2, outerSeat1, outerSeat2, size, maxOuterWasherOdMm } = opts;
  const rodD = getTieRodDiameterMm(size);
  const rodR = rodD * 0.5;
  const washerThk = 2.0;
  const sealantThk = 1.0;
  const innerWasherOd = size === 'M12' ? 36 : 30;
  const outerWasherOd = maxOuterWasherOdMm
    ? Math.min(innerWasherOd, maxOuterWasherOdMm)
    : innerWasherOd;
  const nutAF = size === 'M12' ? 19 : 17;
  const nutR = nutAF / Math.sqrt(3);
  const nutH = size === 'M12' ? 10 : 8;
  const tipProtrusion = TIE_ROD_LAYOUT_SPEC.outerTipProtrusionMm; // EXACT 5 mm!

  // End 1 (at smaller coordinate):
  // - Inside duct wall (>= inner1): sealant ring -> inner fender washer -> inner hex nut
  addAxisCylinderMm(sealantBuilder, axis, cA, cB, inner1, inner1 + sealantThk, innerWasherOd * 0.5 + 2.4, rodR + 0.3, 18);
  addAxisCylinderMm(hwBuilder, axis, cA, cB, inner1 + sealantThk, inner1 + sealantThk + washerThk, innerWasherOd * 0.5, rodR + 0.4, 20);
  addAxisCylinderMm(hwBuilder, axis, cA, cB, inner1 + sealantThk + washerThk, inner1 + sealantThk + washerThk + nutH, nutR, rodR + 0.1, 6, Math.PI / 6);

  // - Outside seating face (<= outerSeat1): outer flat washer -> outer hex nut -> 5 mm rod tip!
  const outerNut1End = outerSeat1 - washerThk - nutH;
  addAxisCylinderMm(hwBuilder, axis, cA, cB, outerSeat1 - washerThk, outerSeat1, outerWasherOd * 0.5, rodR + 0.4, 20);
  addAxisCylinderMm(hwBuilder, axis, cA, cB, outerNut1End, outerSeat1 - washerThk, nutR, rodR + 0.1, 6, Math.PI / 6);

  // End 2 (at larger coordinate):
  // - Inside duct wall (<= inner2): sealant ring -> inner fender washer -> inner hex nut
  addAxisCylinderMm(sealantBuilder, axis, cA, cB, inner2 - sealantThk, inner2, innerWasherOd * 0.5 + 2.4, rodR + 0.3, 18);
  addAxisCylinderMm(hwBuilder, axis, cA, cB, inner2 - sealantThk - washerThk, inner2 - sealantThk, innerWasherOd * 0.5, rodR + 0.4, 20);
  addAxisCylinderMm(hwBuilder, axis, cA, cB, inner2 - sealantThk - washerThk - nutH, inner2 - sealantThk - washerThk, nutR, rodR + 0.1, 6, Math.PI / 6);

  // - Outside seating face (>= outerSeat2): outer flat washer -> outer hex nut -> 5 mm rod tip!
  const outerNut2End = outerSeat2 + washerThk + nutH;
  addAxisCylinderMm(hwBuilder, axis, cA, cB, outerSeat2, outerSeat2 + washerThk, outerWasherOd * 0.5, rodR + 0.4, 20);
  addAxisCylinderMm(hwBuilder, axis, cA, cB, outerSeat2 + washerThk, outerNut2End, nutR, rodR + 0.1, 6, Math.PI / 6);

  // Continuous threaded rod shaft spanning EXACTLY 5 mm beyond both exterior hex nuts
  const rodStart = outerNut1End - tipProtrusion;
  const rodEnd = outerNut2End + tipProtrusion;
  addAxisCylinderMm(rodBuilder, axis, cA, cB, rodStart, rodEnd, rodR * 0.88, 0, 12);

  // Crisp visual thread crest rings along exposed shaft & 5 mm outer tips (faithful to close-up workshop photos)
  const addThreadZone = (zA: number, zB: number, pitchMm: number) => {
    const lo = Math.min(zA, zB);
    const hi = Math.max(zA, zB);
    if (hi - lo < pitchMm * 0.8) return;
    const count = Math.min(64, Math.max(1, Math.floor((hi - lo) / pitchMm)));
    const actualPitch = (hi - lo) / count;
    const ringThick = actualPitch * 0.46;
    for (let k = 0; k < count; k++) {
      const r0 = lo + k * actualPitch + actualPitch * 0.25;
      addAxisCylinderMm(rodBuilder, axis, cA, cB, r0, r0 + ringThick, rodR, rodR * 0.86, 10);
    }
  };
  // Outer 5 mm protruding tips (fine pitch)
  addThreadZone(rodStart + 0.5, outerNut1End - 0.2, 1.5);
  addThreadZone(outerNut2End + 0.2, rodEnd - 0.5, 1.5);
  // Inner exposed shaft between the two inner hex nuts
  const innerShaftA = inner1 + sealantThk + washerThk + nutH + 0.5;
  const innerShaftB = inner2 - sealantThk - washerThk - nutH - 0.5;
  const spanInner = innerShaftB - innerShaftA;
  const innerPitch = Math.max(2.6, spanInner / 55);
  addThreadZone(innerShaftA, innerShaftB, innerPitch);
}

// ---------------------------------------------------------------------------
// 1. Tyren tăng cứng (`tie_rod`) — Full cross-section threaded rod + dual nuts/washers
// ---------------------------------------------------------------------------

export function buildTieRod3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): BuiltAccessoryBundle3D {
  const { W, H, thickness: t } = config;
  const size: TieRodSize = rf.item.tieRodSize ?? 'M10';
  const span = rf.item.face === 'top' || rf.item.face === 'bottom' ? H : W;

  const rodBuilder = createMeshBuilder();
  const hwBuilder = createMeshBuilder();
  const sealantBuilder = createMeshBuilder();

  // In primary face local space:
  // - y = 0 is inner surface of primary wall, y = -t is outer surface of primary wall
  // - y = +span is inner surface of opposite wall, y = +span + t is outer surface of opposite wall
  appendCompleteTieRodAssembly(rodBuilder, hwBuilder, sealantBuilder, {
    axis: 'y',
    cA: rf.centerX,
    cB: rf.centerZ,
    inner1: 0,
    inner2: span,
    outerSeat1: -t,
    outerSeat2: span + t,
    size,
  });

  const subAccessories: BuiltFeatureSubmesh[] = [
    {
      id: `${rf.item.id}-rod-shaft`,
      materialKind: 'threaded_steel',
      geometry: finalizeBuilder(rodBuilder),
      edgesGeometry: null,
    },
    {
      id: `${rf.item.id}-rod-hw`,
      materialKind: 'hardware_chrome',
      geometry: finalizeBuilder(hwBuilder),
      edgesGeometry: null,
    },
    {
      id: `${rf.item.id}-rod-sealant`,
      materialKind: 'sealant_ring',
      geometry: finalizeBuilder(sealantBuilder),
      edgesGeometry: null,
    },
  ];

  return {
    geometry: createEmptyMultiGroupGeom(),
    edgesGeometry: null,
    subAccessories,
    animatedParts: [],
    explodeOutwardMm: 0,
    unfoldOutwardMm: 0,
    stayFixedInDuctFrame: true,
  };
}

// ---------------------------------------------------------------------------
// 2. Thanh V gia cường lòng trong (`inner_v_stiffener`)
// ---------------------------------------------------------------------------

/** Adds a 45° inner rolled-steel root fillet prism along a V-angle bar in face-local space (along X) */
function addInnerFilletAlongX(
  b: MeshBuilder,
  x0: number,
  x1: number,
  yBase: number,
  yDir: 1 | -1,
  zBase: number,
  zDir: 1 | -1,
  size: number
): void {
  if (size < 0.25 || x1 - x0 < 1) return;
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  const y0 = yBase;
  const y1 = yBase + yDir * size;
  const z0 = zBase;
  const z1 = zBase + zDir * size;
  // Diagonal bevel face facing into (+yDir, +zDir)
  if (yDir * zDir > 0) {
    pushQuadMm(b, [xa, y1, z0], [0, 0], [xb, y1, z0], [1, 0], [xb, y0, z1], [1, 1], [xa, y0, z1], [0, 1]);
  } else {
    pushQuadMm(b, [xa, y0, z1], [0, 0], [xb, y0, z1], [1, 0], [xb, y1, z0], [1, 1], [xa, y1, z0], [0, 1]);
  }
}

export function buildInnerVStiffener3D(
  rf: ResolvedFaceFeature,
  _config: DuctConfig
): BuiltAccessoryBundle3D {
  const spec = rf.item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC;
  const tv = rf.item.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
  const leg = getStiffenerVLegMm(spec);
  const clearSpan = Math.max(20, rf.frame.axis2.spanMm - 6);
  const hx = clearSpan * 0.5;
  const cz = rf.centerZ;
  const z0 = cz - leg * 0.5;
  const z1 = cz + leg * 0.5;
  const fillet = Math.min(2.4, tv * 0.85, leg * 0.12);

  const vSteel = createMeshBuilder();
  const welds = createMeshBuilder();

  // 1. Flat contact leg hugging inner duct surface (y = 0 .. tv)
  addBoxMm(vSteel, -hx, hx, 0.15, 0.15 + tv, z0, z1);
  // 2. Standing vertical stiffening rib projecting inward into duct cavity (y = tv .. leg)
  addBoxMm(vSteel, -hx, hx, 0.15 + tv, 0.15 + leg, z0, z0 + tv);
  // 3. Rolled-steel inner root fillet
  addInnerFilletAlongX(vSteel, -hx, hx, 0.15 + tv, 1, z0 + tv, 1, fillet);

  // 4. Subtle stitch-weld beads along contact leg edges inside duct wall
  const nWelds = Math.max(3, Math.round(clearSpan / 110) + 1);
  for (let i = 0; i < nWelds; i++) {
    const wx = -hx + 16 + ((clearSpan - 32) * i) / Math.max(1, nWelds - 1);
    addBoxMm(welds, wx - 6, wx + 6, 0.15, 0.15 + Math.min(1.6, tv * 0.7), z1, z1 + 1.8);
    addBoxMm(welds, wx - 6, wx + 6, 0.15, 0.15 + Math.min(1.6, tv * 0.7), z0 - 1.8, z0);
  }

  const steelGeom = finalizeBuilder(vSteel);

  return {
    geometry: createEmptyMultiGroupGeom(),
    edgesGeometry: null,
    subAccessories: [
      {
        id: `${rf.item.id}-inner-v-steel`,
        materialKind: 'v_steel',
        geometry: steelGeom,
        edgesGeometry: new THREE.EdgesGeometry(steelGeom, 24),
      },
      {
        id: `${rf.item.id}-inner-v-welds`,
        materialKind: 'hardware_chrome',
        geometry: finalizeBuilder(welds),
        edgesGeometry: null,
      },
    ],
    animatedParts: [],
    // Slide 38 mm inward off the inner duct wall during Tách mảnh so its V-profile & welds are clearly visible!
    explodeOutwardMm: -38,
    unfoldOutwardMm: 0,
    stayFixedInDuctFrame: false,
  };
}

// ---------------------------------------------------------------------------
// 3. Khung V gia cường ngoài (`outer_v_frame`) — Identical to Bích V quay ngoài + Optional Through-Frame Tie Rods!
// ---------------------------------------------------------------------------

/** Triangulates and extrudes a 2D axial wrap leg plate with 45° rear corner chamfers AND optional real circular tie-rod holes! */
function appendExtrudedWrapLegWithOptionalHoles(
  b: MeshBuilder,
  spanMin: number,
  spanMax: number,
  zBack: number,
  zTail: number,
  chamferMm: number,
  thicknessMm: number,
  holeCentersSpan: number[],
  holeCenterZ: number,
  holeDiameterMm: number,
  mapPt: (spanCoord: number, zCoord: number, depth: number) => [number, number, number]
): void {
  const zLo = Math.min(zBack, zTail);
  const zHi = Math.max(zBack, zTail);
  const axialLen = zHi - zLo;
  const spanLen = spanMax - spanMin;
  if (axialLen < 1 || spanLen < 4) return;
  const ch = Math.max(0, Math.min(chamferMm, axialLen * 0.55, spanLen * 0.25));
  const tailIsLo = zTail < zBack;

  // Outer 2D contour in (u = spanCoord, v = zCoord)
  const outer: THREE.Vector2[] = tailIsLo
    ? [
        new THREE.Vector2(spanMin + ch, zLo),
        new THREE.Vector2(spanMax - ch, zLo),
        new THREE.Vector2(spanMax, zLo + ch),
        new THREE.Vector2(spanMax, zHi),
        new THREE.Vector2(spanMin, zHi),
        new THREE.Vector2(spanMin, zLo + ch),
      ]
    : [
        new THREE.Vector2(spanMin, zLo),
        new THREE.Vector2(spanMax, zLo),
        new THREE.Vector2(spanMax, zHi - ch),
        new THREE.Vector2(spanMax - ch, zHi),
        new THREE.Vector2(spanMin + ch, zHi),
        new THREE.Vector2(spanMin, zHi - ch),
      ];

  const holes: THREE.Vector2[][] = [];
  const r = holeDiameterMm * 0.5;
  const segs = 18;
  for (const hc of holeCentersSpan) {
    if (
      hc - r <= spanMin + 1.5 ||
      hc + r >= spanMax - 1.5 ||
      holeCenterZ - r <= zLo + 0.6 ||
      holeCenterZ + r >= zHi - 0.6
    ) {
      continue;
    }
    const loop: THREE.Vector2[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      loop.push(new THREE.Vector2(hc + Math.cos(a) * r, holeCenterZ + Math.sin(a) * r));
    }
    holes.push(loop);
  }

  const faces = THREE.ShapeUtils.triangulateShape(outer, holes);
  const allPts: THREE.Vector2[] = [...outer];
  for (const h of holes) allPts.push(...h);
  const uvScale = 1 / 120;

  for (const [i0, i1, i2] of faces) {
    const a = allPts[i0];
    const bp = allPts[i1];
    const c = allPts[i2];
    const p0a = mapPt(a.x, a.y, 0);
    const p1a = mapPt(bp.x, bp.y, 0);
    const p2a = mapPt(c.x, c.y, 0);
    const p0b = mapPt(a.x, a.y, thicknessMm);
    const p1b = mapPt(bp.x, bp.y, thicknessMm);
    const p2b = mapPt(c.x, c.y, thicknessMm);

    const ux = p1a[0] - p0a[0], uy = p1a[1] - p0a[1], uz = p1a[2] - p0a[2];
    const vx = p2a[0] - p0a[0], vy = p2a[1] - p0a[1], vz = p2a[2] - p0a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const dotIn = nx * (p0b[0] - p0a[0]) + ny * (p0b[1] - p0a[1]) + nz * (p0b[2] - p0a[2]);

    if (dotIn < 0) {
      pushTriMm(b, p0a, [a.x * uvScale, a.y * uvScale], p1a, [bp.x * uvScale, bp.y * uvScale], p2a, [c.x * uvScale, c.y * uvScale]);
      pushTriMm(b, p0b, [a.x * uvScale, a.y * uvScale], p2b, [c.x * uvScale, c.y * uvScale], p1b, [bp.x * uvScale, bp.y * uvScale]);
    } else {
      pushTriMm(b, p0a, [a.x * uvScale, a.y * uvScale], p2a, [c.x * uvScale, c.y * uvScale], p1a, [bp.x * uvScale, bp.y * uvScale]);
      pushTriMm(b, p0b, [a.x * uvScale, a.y * uvScale], p1b, [bp.x * uvScale, bp.y * uvScale], p2b, [c.x * uvScale, c.y * uvScale]);
    }
  }

  // Side walls around outer perimeter & inner hole bores
  const o = mapPt(0, 0, 0);
  const ex = mapPt(1, 0, 0);
  const ey = mapPt(0, 1, 0);
  const ez = mapPt(0, 0, thicknessMm);
  const e1 = [ex[0] - o[0], ex[1] - o[1], ex[2] - o[2]];
  const e2 = [ey[0] - o[0], ey[1] - o[1], ey[2] - o[2]];
  const e3 = [ez[0] - o[0], ez[1] - o[1], ez[2] - o[2]];
  const det =
    e1[0] * (e2[1] * e3[2] - e2[2] * e3[1]) -
    e1[1] * (e2[0] * e3[2] - e2[2] * e3[0]) +
    e1[2] * (e2[0] * e3[1] - e2[1] * e3[0]);

  const stitchLoop = (loop: THREE.Vector2[], isHole: boolean) => {
    let area2 = 0;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % loop.length];
      area2 += p.x * q.y - q.x * p.y;
    }
    const wantFlip = (area2 > 0) !== (det > 0) ? !isHole : isHole;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i];
      const q = loop[(i + 1) % loop.length];
      const p0 = mapPt(p.x, p.y, 0);
      const q0 = mapPt(q.x, q.y, 0);
      const q1 = mapPt(q.x, q.y, thicknessMm);
      const p1 = mapPt(p.x, p.y, thicknessMm);
      if (!wantFlip) {
        pushQuadMm(b, p0, [0, 0], q0, [1, 0], q1, [1, 1], p1, [0, 1]);
      } else {
        pushQuadMm(b, p0, [0, 0], p1, [0, 1], q1, [1, 1], q0, [1, 0]);
      }
    }
  };

  stitchLoop(outer, false);
  for (const h of holes) stitchLoop(h, true);
}

/** Adds rolled-steel root fillet along X or Y bar on the Outer V Frame */
function addOuterFrameRootFillet(
  b: MeshBuilder,
  barAxis: 'x' | 'y',
  sMin: number,
  sMax: number,
  rBase: number,
  rDir: 1 | -1,
  zBack: number,
  zDir: 1 | -1,
  size: number
): void {
  if (size < 0.25 || sMax - sMin < 1) return;
  const r1 = rBase + rDir * size;
  const z1 = zBack + zDir * size;
  const pt = (s: number, r: number, z: number): [number, number, number] =>
    barAxis === 'x' ? [s, r, z] : [r, s, z];
  const pA = pt(sMin, r1, zBack);
  const pB = pt(sMax, r1, zBack);
  const pC = pt(sMax, rBase, z1);
  const pD = pt(sMin, rBase, z1);
  // Orient outward toward (+rDir, +zDir)
  const ux = pB[0] - pA[0], uy = pB[1] - pA[1], uz = pB[2] - pA[2];
  const vx = pC[0] - pA[0], vy = pC[1] - pA[1], vz = pC[2] - pA[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const targetDot = (barAxis === 'x' ? ny * rDir : nx * rDir) + nz * zDir;
  if (targetDot >= 0) {
    pushQuadMm(b, pA, [0, 0], pB, [1, 0], pC, [1, 1], pD, [0, 1]);
  } else {
    pushQuadMm(b, pA, [0, 0], pD, [0, 1], pC, [1, 1], pB, [1, 0]);
  }
}

export function buildOuterVFrame3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): BuiltAccessoryBundle3D {
  const { W, H, thickness: t } = config;
  const spec = rf.item.stiffenerVSpec ?? DEFAULT_STIFFENER_V_SPEC;
  const tv = rf.item.stiffenerVThicknessMm ?? DEFAULT_STIFFENER_V_THICKNESS_MM;
  const leg = getStiffenerVLegMm(spec);
  const cz = rf.centerZ;
  const buttGap = 0.08;

  // Closely hugs the exterior duct surface (matching Bích V quay ngoài welded around mid-body!)
  const wrapClearance = 0.6;
  const innerW = W + 2 * (t + wrapClearance);
  const innerH = H + 2 * (t + wrapClearance);
  const outerW = innerW + 2 * leg;
  const outerH = innerH + 2 * leg;
  const hIW = innerW * 0.5;
  const hIH = innerH * 0.5;
  const hOW = outerW * 0.5;
  const hOH = outerH * 0.5;

  // Axial extent centered at `cz`: standing leg at [zBack .. zFront], axial wrap leg at [zTail .. zBack]
  const zFront = cz + leg * 0.5;
  const zBack = zFront - tv;
  const zTail = cz - leg * 0.5;

  const tieEnabled = Boolean(rf.item.outerVFrameTieRodEnabled);
  const tieAxis = rf.item.tieRodAxis ?? getDefaultTieRodAxis(W, H);
  const tieSize: TieRodSize = rf.item.tieRodSize ?? 'M10';
  const tieHoleD = getTieRodHoleDiameterMm(tieSize);
  const zRod = cz + getOuterVFrameAxialRodOffsetMm(tv);
  const sPositions = tieEnabled ? resolveOuterVFrameTieRodPositionsMm(rf.item, config) : [];

  // Map sPos (measured from Trái = -W/2 for vertical, or Trên = +H/2 for horizontal) into world X or Y!
  const topBottomHoleXs =
    tieEnabled && tieAxis === 'vertical' ? sPositions.map((s) => -W * 0.5 + s) : [];
  const leftRightHoleYs =
    tieEnabled && tieAxis === 'horizontal' ? sPositions.map((s) => H * 0.5 - s) : [];

  const vSteel = createMeshBuilder();

  // 1. Standing flange face: 2 full-length outer bars (Top/Bottom phủ bì) + 2 clear-span inner bars (Left/Right lọt lòng) — identical to bich_v_out!
  addBoxMm(vSteel, -hOW, hOW, hIH, hOH, zBack, zFront); // Top
  addBoxMm(vSteel, -hOW, hOW, -hOH, -hIH, zBack, zFront); // Bottom
  addBoxMm(vSteel, -hOW, -hIW, -hIH + buttGap, hIH - buttGap, zBack, zFront); // Left
  addBoxMm(vSteel, hIW, hOW, -hIH + buttGap, hIH - buttGap, zBack, zFront); // Right

  // 2. Axial wrap legs hugging outer duct walls with 45° corner tail chamfers + REAL punched tie-rod holes when enabled!
  const tailChamfer = Math.min(leg * 0.5, Math.max(8, tv * 3.4));
  const filletMm = Math.min(2.4, tv * 0.85, leg * 0.12);

  // Top wrap leg (y = hIH .. hIH + tv)
  appendExtrudedWrapLegWithOptionalHoles(
    vSteel,
    -hIW - tv,
    hIW + tv,
    zBack,
    zTail,
    tailChamfer,
    tv,
    topBottomHoleXs,
    zRod,
    tieHoleD,
    (x, z, d) => [x, hIH + d, z]
  );
  // Bottom wrap leg (y = -hIH - tv .. -hIH)
  appendExtrudedWrapLegWithOptionalHoles(
    vSteel,
    -hIW - tv,
    hIW + tv,
    zBack,
    zTail,
    tailChamfer,
    tv,
    topBottomHoleXs,
    zRod,
    tieHoleD,
    (x, z, d) => [x, -hIH - tv + d, z]
  );
  // Left wrap leg (x = -hIW - tv .. -hIW)
  appendExtrudedWrapLegWithOptionalHoles(
    vSteel,
    -hIH + buttGap,
    hIH - buttGap,
    zBack,
    zTail,
    tailChamfer,
    tv,
    leftRightHoleYs,
    zRod,
    tieHoleD,
    (y, z, d) => [-hIW - tv + d, y, z]
  );
  // Right wrap leg (x = hIW .. hIW + tv)
  appendExtrudedWrapLegWithOptionalHoles(
    vSteel,
    -hIH + buttGap,
    hIH - buttGap,
    zBack,
    zTail,
    tailChamfer,
    tv,
    leftRightHoleYs,
    zRod,
    tieHoleD,
    (y, z, d) => [hIW + d, y, z]
  );

  // 3. Rolled-steel inner root fillets along all 4 bars (matching bich_v_out)
  addOuterFrameRootFillet(vSteel, 'x', -hIW - tv, hIW + tv, hIH + tv, 1, zBack, -1, filletMm);
  addOuterFrameRootFillet(vSteel, 'x', -hIW - tv, hIW + tv, -hIH - tv, -1, zBack, -1, filletMm);
  addOuterFrameRootFillet(vSteel, 'y', -hIH + buttGap, hIH - buttGap, -hIW - tv, -1, zBack, -1, filletMm);
  addOuterFrameRootFillet(vSteel, 'y', -hIH + buttGap, hIH - buttGap, hIW + tv, 1, zBack, -1, filletMm);

  const steelGeom = finalizeBuilder(vSteel);
  const subAccessories: BuiltFeatureSubmesh[] = [
    {
      id: `${rf.item.id}-outer-v-steel`,
      materialKind: 'v_steel',
      geometry: steelGeom,
      edgesGeometry: new THREE.EdgesGeometry(steelGeom, 20),
    },
  ];

  // 4. Optional through-frame tie rods (`Xỏ tyren qua khung V ngoài`):
  //    - Inner side: sealant + washer + hex nut against inner duct wall
  //    - Outer side: washer + hex nut seated DIRECTLY on outer face of the V-frame wrap leg + 5 mm rod protrusion!
  if (tieEnabled && sPositions.length > 0) {
    const rodBuilder = createMeshBuilder();
    const hwBuilder = createMeshBuilder();
    const sealantBuilder = createMeshBuilder();
    // Cap outer washer OD cleanly so it sits flat on the wrap leg clear of the standing V flange & fillet
    const clearWrapWidth = Math.max(16, leg - tv - filletMm - 1.0);
    const maxOuterWasherOd = Math.min(tieSize === 'M12' ? 32 : 26, clearWrapWidth * 0.94);

    if (tieAxis === 'vertical') {
      const outerVSeat = hIH + tv;
      for (const wx of topBottomHoleXs) {
        appendCompleteTieRodAssembly(rodBuilder, hwBuilder, sealantBuilder, {
          axis: 'y',
          cA: wx,
          cB: zRod,
          inner1: -H * 0.5,
          inner2: H * 0.5,
          outerSeat1: -outerVSeat,
          outerSeat2: outerVSeat,
          size: tieSize,
          maxOuterWasherOdMm: maxOuterWasherOd,
        });
      }
    } else {
      const outerVSeat = hIW + tv;
      for (const wy of leftRightHoleYs) {
        appendCompleteTieRodAssembly(rodBuilder, hwBuilder, sealantBuilder, {
          axis: 'x',
          cA: wy,
          cB: zRod,
          inner1: -W * 0.5,
          inner2: W * 0.5,
          outerSeat1: -outerVSeat,
          outerSeat2: outerVSeat,
          size: tieSize,
          maxOuterWasherOdMm: maxOuterWasherOd,
        });
      }
    }

    subAccessories.push(
      {
        id: `${rf.item.id}-frame-rods`,
        materialKind: 'threaded_steel',
        geometry: finalizeBuilder(rodBuilder),
        edgesGeometry: null,
      },
      {
        id: `${rf.item.id}-frame-rod-hw`,
        materialKind: 'hardware_chrome',
        geometry: finalizeBuilder(hwBuilder),
        edgesGeometry: null,
      },
      {
        id: `${rf.item.id}-frame-rod-sealant`,
        materialKind: 'sealant_ring',
        geometry: finalizeBuilder(sealantBuilder),
        edgesGeometry: null,
      }
    );
  }

  return {
    geometry: createEmptyMultiGroupGeom(),
    edgesGeometry: null,
    subAccessories,
    animatedParts: [],
    explodeOutwardMm: 0,
    unfoldOutwardMm: 0,
    stayFixedInDuctFrame: true,
    useWorldOrigin: true,
  };
}
