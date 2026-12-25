import * as THREE from 'three';
import { MM_TO_M } from '../../core/constants';
import {
  appendPieceIntegralEndFlanges,
  buildAllEndAccessories,
  type ExtendedMaterialZone,
} from '../../core/flanges/endConnectionBuilder';
import { createDefaultEndConnection } from '../../core/rules/endConnectionRules';
import type { DuctConfig, FaceId, WallId } from '../../core/types/duct';
import {
  buildAccessDoor3D,
  buildHangingLug3D,
  buildInspectionHatch3D,
  buildThreadedNipple3D,
  type BuiltFeatureAnimatedPart,
  type BuiltFeatureSubmesh,
} from './accessories3D';
import {
  buildCurvedTieRod3D,
  buildInnerVStiffener3D,
  buildOuterVFrame3D,
  buildTieRod3D,
} from './reinforcements3D';
import type { CollarSideId, CurvedTieRodSolution, ResolvedFaceFeature } from './types';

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

// ---------------------------------------------------------------------------
// 1. Sample 2D Cutout Loops in Face-Local (x, z) Coordinates
// ---------------------------------------------------------------------------

/**
 * Generates a strictly CW (in 2D x,z) closed point loop representing a hole cutout,
 * clamped safely inside the face interior (`inset = 0.6 mm`) so triangulation is always watertight.
 */
function sampleHoleLoopCW(
  rf: ResolvedFaceFeature,
  halfX: number,
  halfZ: number
): THREE.Vector2[] | null {
  if (!rf.cutsHole) return null;
  const inset = 0.6;
  const minX = -halfX + inset;
  const maxX = halfX - inset;
  const minZ = -halfZ + inset;
  const maxZ = halfZ - inset;
  if (maxX - minX < 8 || maxZ - minZ < 8) return null;

  const clampPt = (x: number, z: number): THREE.Vector2 =>
    new THREE.Vector2(Math.max(minX, Math.min(maxX, x)), Math.max(minZ, Math.min(maxZ, z)));

  const feat = rf.item;
  const cat = rf.featureCategory;
  const cx = rf.centerX;
  const cz = rf.centerZ;

  // Reject hole completely outside the face
  if (
    cx + rf.holeSpanX * 0.5 <= minX + 1 ||
    cx - rf.holeSpanX * 0.5 >= maxX - 1 ||
    cz + rf.holeSpanZ * 0.5 <= minZ + 1 ||
    cz - rf.holeSpanZ * 0.5 >= maxZ - 1
  ) {
    return null;
  }

  const isRect =
    cat === 'inspection_hatch' ||
    cat === 'access_door' ||
    (cat === 'hole_collar' && feat.holeType === 'rect');
  const isRound =
    !isRect &&
    (cat === 'tie_rod' ||
      cat === 'threaded_nipple' ||
      feat.holeType === 'round' ||
      rf.ovalStraightSMm <= 0.05);

  if (isRect) {
    const rot = rf.rotationRad ?? 0;
    if (Math.abs(rot) > 1e-4) {
      const hx = (rf.unrotatedSpanX ?? rf.holeSpanX) * 0.5;
      const hz = (rf.unrotatedSpanZ ?? rf.holeSpanZ) * 0.5;
      const ca = Math.cos(rot);
      const sa = Math.sin(rot);
      const rc = (lx: number, lz: number) => clampPt(cx + lx * ca - lz * sa, cz + lx * sa + lz * ca);
      return deduplicateLoop([rc(-hx, -hz), rc(-hx, hz), rc(hx, hz), rc(hx, -hz)]);
    }
    const x0 = Math.max(minX, cx - rf.holeSpanX * 0.5);
    const x1 = Math.min(maxX, cx + rf.holeSpanX * 0.5);
    const z0 = Math.max(minZ, cz - rf.holeSpanZ * 0.5);
    const z1 = Math.min(maxZ, cz + rf.holeSpanZ * 0.5);
    if (x1 - x0 < 4 || z1 - z0 < 4) return null;
    // CW in (x right, z up): (x0,z0) -> (x0,z1) -> (x1,z1) -> (x1,z0)
    return [
      new THREE.Vector2(x0, z0),
      new THREE.Vector2(x0, z1),
      new THREE.Vector2(x1, z1),
      new THREE.Vector2(x1, z0),
    ];
  }

  if (isRound) {
    const r =
      (cat === 'tie_rod' || cat === 'threaded_nipple' || feat.holeType === 'round'
        ? rf.holeDiameterMm
        : rf.ovalHoleBMm) * 0.5;
    const segs = cat === 'tie_rod' ? 28 : 48;
    const raw: THREE.Vector2[] = [];
    for (let i = 0; i < segs; i++) {
      // Negative angle -> CW in (x, z)
      const th = -(i / segs) * Math.PI * 2;
      raw.push(clampPt(cx + r * Math.cos(th), cz + r * Math.sin(th)));
    }
    return deduplicateLoop(raw);
  }

  // Oval (stadium): 2 semicircles + 2 straight segments, sampled CW in (x, z)
  const r = rf.ovalHoleBMm * 0.5;
  const halfS = rf.ovalStraightSMm * 0.5;
  const ux = rf.ovalMajorLocalAxis === 'x' ? 1 : 0;
  const uz = rf.ovalMajorLocalAxis === 'z' ? 1 : 0;
  // Right-handed perp in (x,z): v = (-uz, ux)
  const vx = -uz;
  const vz = ux;
  const arcSegs = 22;
  const raw: THREE.Vector2[] = [];

  // Arc 1 at +halfS * u: CW from +v (+π/2) through +u (0) to -v (-π/2)
  for (let i = 0; i <= arcSegs; i++) {
    const ang = Math.PI / 2 - (Math.PI * i) / arcSegs;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    raw.push(clampPt(cx + (halfS + r * ca) * ux + r * sa * vx, cz + (halfS + r * ca) * uz + r * sa * vz));
  }
  // Arc 2 at -halfS * u: CW from -v (-π/2) through -u (-π) to +v (-3π/2)
  for (let i = 0; i <= arcSegs; i++) {
    const ang = -Math.PI / 2 - (Math.PI * i) / arcSegs;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    raw.push(clampPt(cx + (-halfS + r * ca) * ux + r * sa * vx, cz + (-halfS + r * ca) * uz + r * sa * vz));
  }

  return deduplicateLoop(raw);
}

function deduplicateLoop(pts: THREE.Vector2[]): THREE.Vector2[] | null {
  const out: THREE.Vector2[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || prev.distanceTo(p) > 0.15) {
      out.push(p);
    }
  }
  while (out.length > 2 && out[0].distanceTo(out[out.length - 1]) <= 0.15) {
    out.pop();
  }
  return out.length >= 3 ? out : null;
}

/**
 * Generates a strictly CW (in 2D x,z) closed point loop representing a hole cutout inside an
 * arbitrary convex/trapezoidal panel whose X span `[minX(z), maxX(z)]` varies linearly with Z.
 * Clamps safely inside `inset` mm so Earcut triangulation is guaranteed watertight.
 */
export function sampleHoleLoopCWInPolygon(
  rf: ResolvedFaceFeature,
  zMin: number,
  zMax: number,
  evalXBoundsAtZ: (z: number) => { minX: number; maxX: number },
  inset = 0.6
): THREE.Vector2[] | null {
  if (!rf.cutsHole) return null;
  const loZ = zMin + inset;
  const hiZ = zMax - inset;
  if (hiZ - loZ < 4) return null;

  const cx = rf.centerX;
  const cz = rf.centerZ;
  if (cz + rf.holeSpanZ * 0.5 <= loZ + 0.5 || cz - rf.holeSpanZ * 0.5 >= hiZ - 0.5) {
    return null;
  }
  const midBounds = evalXBoundsAtZ(Math.max(loZ, Math.min(hiZ, cz)));
  if (
    cx + rf.holeSpanX * 0.5 <= midBounds.minX + inset + 0.5 ||
    cx - rf.holeSpanX * 0.5 >= midBounds.maxX - inset - 0.5
  ) {
    return null;
  }

  const clampPt = (x: number, z: number): THREE.Vector2 => {
    const czClamped = Math.max(loZ, Math.min(hiZ, z));
    const bx = evalXBoundsAtZ(czClamped);
    const minX = bx.minX + inset;
    const maxX = bx.maxX - inset;
    if (maxX <= minX) {
      return new THREE.Vector2((bx.minX + bx.maxX) * 0.5, czClamped);
    }
    return new THREE.Vector2(Math.max(minX, Math.min(maxX, x)), czClamped);
  };

  const feat = rf.item;
  const cat = rf.featureCategory;
  const isRect =
    cat === 'inspection_hatch' ||
    cat === 'access_door' ||
    (cat === 'hole_collar' && feat.holeType === 'rect');
  const isRound =
    !isRect &&
    (cat === 'tie_rod' ||
      cat === 'threaded_nipple' ||
      feat.holeType === 'round' ||
      rf.ovalStraightSMm <= 0.05);

  let raw: THREE.Vector2[];
  if (isRect) {
    const rot = rf.rotationRad ?? 0;
    if (Math.abs(rot) > 1e-6) {
      const spanX = rf.unrotatedSpanX ?? rf.holeSpanX;
      const spanZ = rf.unrotatedSpanZ ?? rf.holeSpanZ;
      const hx = spanX * 0.5;
      const hz = spanZ * 0.5;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const rotCorner = (dx: number, dz: number) =>
        clampPt(cx + dx * c - dz * s, cz + dx * s + dz * c);
      raw = [
        rotCorner(-hx, -hz),
        rotCorner(-hx, hz),
        rotCorner(hx, hz),
        rotCorner(hx, -hz),
      ];
    } else {
      const z0 = Math.max(loZ, cz - rf.holeSpanZ * 0.5);
      const z1 = Math.min(hiZ, cz + rf.holeSpanZ * 0.5);
      if (z1 - z0 < 4) return null;
      const x0 = cx - rf.holeSpanX * 0.5;
      const x1 = cx + rf.holeSpanX * 0.5;
      raw = [clampPt(x0, z0), clampPt(x0, z1), clampPt(x1, z1), clampPt(x1, z0)];
    }
  } else if (isRound) {
    const r =
      (cat === 'tie_rod' || cat === 'threaded_nipple' || feat.holeType === 'round'
        ? rf.holeDiameterMm
        : rf.ovalHoleBMm) * 0.5;
    const segs = cat === 'tie_rod' ? 28 : 48;
    raw = [];
    for (let i = 0; i < segs; i++) {
      const th = -(i / segs) * Math.PI * 2;
      raw.push(clampPt(cx + r * Math.cos(th), cz + r * Math.sin(th)));
    }
  } else {
    const r = rf.ovalHoleBMm * 0.5;
    const halfS = rf.ovalStraightSMm * 0.5;
    const ux = rf.ovalMajorLocalAxis === 'x' ? 1 : 0;
    const uz = rf.ovalMajorLocalAxis === 'z' ? 1 : 0;
    const vx = -uz;
    const vz = ux;
    const arcSegs = 22;
    raw = [];
    for (let i = 0; i <= arcSegs; i++) {
      const ang = Math.PI / 2 - (Math.PI * i) / arcSegs;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      raw.push(
        clampPt(cx + (halfS + r * ca) * ux + r * sa * vx, cz + (halfS + r * ca) * uz + r * sa * vz)
      );
    }
    for (let i = 0; i <= arcSegs; i++) {
      const ang = -Math.PI / 2 - (Math.PI * i) / arcSegs;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      raw.push(
        clampPt(
          cx + (-halfS + r * ca) * ux + r * sa * vx,
          cz + (-halfS + r * ca) * uz + r * sa * vz
        )
      );
    }
  }

  const cleaned = deduplicateLoop(raw);
  if (!cleaned) return null;
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of cleaned) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minZ) minZ = p.y;
    if (p.y > maxZ) maxZ = p.y;
  }
  if (maxX - minX < 3 || maxZ - minZ < 3) return null;
  return cleaned;
}

/** Checks if a 2D point (x, z) lies inside a real cutout hole (expanded by `padMm`; false for Tai treo) */
export function isPointInsideHoleXZ(
  x: number,
  z: number,
  rf: ResolvedFaceFeature,
  padMm = 0
): boolean {
  if (!rf.cutsHole) return false;
  const dx = x - rf.centerX;
  const dz = z - rf.centerZ;
  const cat = rf.featureCategory;
  if (cat === 'inspection_hatch' || cat === 'access_door' || rf.item.holeType === 'rect') {
    const rot = rf.rotationRad ?? 0;
    if (Math.abs(rot) > 1e-6) {
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const lx = dx * c + dz * s;
      const lz = -dx * s + dz * c;
      const spanX = rf.unrotatedSpanX ?? rf.holeSpanX;
      const spanZ = rf.unrotatedSpanZ ?? rf.holeSpanZ;
      return Math.abs(lx) <= spanX * 0.5 + padMm && Math.abs(lz) <= spanZ * 0.5 + padMm;
    }
    return (
      Math.abs(dx) <= rf.holeSpanX * 0.5 + padMm &&
      Math.abs(dz) <= rf.holeSpanZ * 0.5 + padMm
    );
  }
  if (
    cat === 'tie_rod' ||
    cat === 'threaded_nipple' ||
    rf.item.holeType === 'round' ||
    rf.ovalStraightSMm <= 0.05
  ) {
    const r =
      (cat === 'tie_rod' || cat === 'threaded_nipple' || rf.item.holeType === 'round'
        ? rf.holeDiameterMm
        : rf.ovalHoleBMm) *
        0.5 +
      padMm;
    return dx * dx + dz * dz <= r * r;
  }
  // Oval SDF check
  const halfS = rf.ovalStraightSMm * 0.5;
  const r = rf.ovalHoleBMm * 0.5 + padMm;
  const along = rf.ovalMajorLocalAxis === 'x' ? dx : dz;
  const perp = rf.ovalMajorLocalAxis === 'x' ? dz : dx;
  const clampedAlong = Math.max(-halfS, Math.min(halfS, along));
  const dA = along - clampedAlong;
  return dA * dA + perp * perp <= r * r;
}

/**
 * Finds a clean position along a face for the inner-face decal label (`1-A`, `1-B`...)
 * so it never floats in mid-air over an open cutout hole!
 */
export function findSafeFaceLabelXZ(
  dimX: number,
  dimZ: number,
  defaultX: number,
  defaultZ: number,
  labelW: number,
  labelH: number,
  features: readonly ResolvedFaceFeature[]
): [number, number] {
  if (features.length === 0) return [defaultX, defaultZ];

  const isClear = (cx: number, cz: number): boolean => {
    const hx = labelW * 0.45;
    const hz = labelH * 0.45;
    const probes: [number, number][] = [
      [cx, cz],
      [cx - hx, cz - hz],
      [cx + hx, cz - hz],
      [cx + hx, cz + hz],
      [cx - hx, cz + hz],
    ];
    for (const [px, pz] of probes) {
      for (const rf of features) {
        if (isPointInsideHoleXZ(px, pz, rf, 6)) return false;
      }
    }
    return true;
  };

  if (isClear(defaultX, defaultZ)) return [defaultX, defaultZ];

  const candidates: [number, number][] = [
    [0, dimZ * 0.32],
    [0, -dimZ * 0.32],
    [dimX * 0.25, dimZ * 0.28],
    [-dimX * 0.25, dimZ * 0.28],
    [dimX * 0.25, -dimZ * 0.28],
    [-dimX * 0.25, -dimZ * 0.28],
    [dimX * 0.28, 0],
    [-dimX * 0.28, 0],
  ];
  for (const [cx, cz] of candidates) {
    if (
      Math.abs(cx) + labelW * 0.5 <= dimX * 0.48 &&
      Math.abs(cz) + labelH * 0.5 <= dimZ * 0.48 &&
      isClear(cx, cz)
    ) {
      return [cx, cz];
    }
  }
  return [defaultX, defaultZ];
}

// ---------------------------------------------------------------------------
// 2. Real-Cutout Thick Sheet-Metal Panel Builder + Interrupted 3D Ribs
// ---------------------------------------------------------------------------

export function computeBlocked1DIntervalsOnRib(
  ribPerp: number,
  ribsAlongX: boolean,
  ribHalfW: number,
  features: readonly ResolvedFaceFeature[],
  halfAlong: number,
  minAlong = -halfAlong,
  maxAlong = halfAlong
): [number, number][] {
  const blocked: [number, number][] = [];
  const clearance = ribHalfW + 8.0; // clean smooth ramp clearance around every hole

  for (const rf of features) {
    if (!rf.cutsHole) continue;
    const cat = rf.featureCategory;
    const holeCenterPerp = ribsAlongX ? rf.centerZ : rf.centerX;
    const holeCenterAlong = ribsAlongX ? rf.centerX : rf.centerZ;
    const dp = Math.abs(ribPerp - holeCenterPerp);

    if (cat === 'inspection_hatch' || cat === 'access_door' || rf.item.holeType === 'rect') {
      const rot = rf.rotationRad ?? 0;
      if (Math.abs(rot) > 1e-6) {
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const hx = (rf.unrotatedSpanX ?? rf.holeSpanX) * 0.5 + clearance;
        const hz = (rf.unrotatedSpanZ ?? rf.holeSpanZ) * 0.5 + clearance;
        let t0 = minAlong;
        let t1 = maxAlong;
        const clipSlab = (o: number, d: number, half: number): boolean => {
          if (Math.abs(d) < 1e-9) return Math.abs(o) <= half;
          let a = (-half - o) / d;
          let b = (half - o) / d;
          if (a > b) {
            const tmp = a;
            a = b;
            b = tmp;
          }
          t0 = Math.max(t0, a);
          t1 = Math.min(t1, b);
          return t0 <= t1;
        };
        const u0 = ribsAlongX
          ? -rf.centerX * c + (ribPerp - rf.centerZ) * s
          : (ribPerp - rf.centerX) * c - rf.centerZ * s;
        const du = ribsAlongX ? c : s;
        const v0 = ribsAlongX
          ? rf.centerX * s + (ribPerp - rf.centerZ) * c
          : -(ribPerp - rf.centerX) * s - rf.centerZ * c;
        const dv = ribsAlongX ? -s : c;
        if (clipSlab(u0, du, hx) && clipSlab(v0, dv, hz) && t1 > t0 + 1e-4) {
          blocked.push([t0, t1]);
        }
      } else {
        const halfPerp = (ribsAlongX ? rf.holeSpanZ : rf.holeSpanX) * 0.5 + clearance;
        const halfAl = (ribsAlongX ? rf.holeSpanX : rf.holeSpanZ) * 0.5 + clearance;
        if (dp < halfPerp) {
          blocked.push([
            Math.max(minAlong, holeCenterAlong - halfAl),
            Math.min(maxAlong, holeCenterAlong + halfAl),
          ]);
        }
      }
    } else if (
      cat === 'tie_rod' ||
      cat === 'threaded_nipple' ||
      rf.item.holeType === 'round' ||
      rf.ovalStraightSMm <= 0.05
    ) {
      const r =
        (cat === 'tie_rod' || cat === 'threaded_nipple' || rf.item.holeType === 'round'
          ? rf.holeDiameterMm
          : rf.ovalHoleBMm) *
          0.5 +
        clearance;
      if (dp < r) {
        const dx = Math.sqrt(Math.max(0, r * r - dp * dp));
        blocked.push([
          Math.max(minAlong, holeCenterAlong - dx),
          Math.min(maxAlong, holeCenterAlong + dx),
        ]);
      }
    } else {
      const r = rf.ovalHoleBMm * 0.5 + clearance;
      const halfS = rf.ovalStraightSMm * 0.5;
      const majorIsAlong = (rf.ovalMajorLocalAxis === 'x') === ribsAlongX;
      if (majorIsAlong) {
        if (dp < r) {
          const capDx = Math.sqrt(Math.max(0, r * r - dp * dp));
          const span = halfS + capDx;
          blocked.push([
            Math.max(minAlong, holeCenterAlong - span),
            Math.min(maxAlong, holeCenterAlong + span),
          ]);
        }
      } else {
        // Major axis is perpendicular to rib
        if (dp <= halfS) {
          blocked.push([
            Math.max(minAlong, holeCenterAlong - r),
            Math.min(maxAlong, holeCenterAlong + r),
          ]);
        } else if (dp < halfS + r) {
          const dd = dp - halfS;
          const dx = Math.sqrt(Math.max(0, r * r - dd * dd));
          blocked.push([
            Math.max(minAlong, holeCenterAlong - dx),
            Math.min(maxAlong, holeCenterAlong + dx),
          ]);
        }
      }
    }
  }

  blocked.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const iv of blocked) {
    if (iv[1] <= iv[0]) continue;
    const last = merged[merged.length - 1];
    if (!last || iv[0] > last[1]) merged.push([iv[0], iv[1]]);
    else last[1] = Math.max(last[1], iv[1]);
  }
  return merged;
}

/**
 * Exact 2D convex-polygon Separating Axis Theorem (SAT) overlap test with a small
 * clearance margin (`clearanceMm`). Prevents false rejection when two rotated cutouts
 * overlap in AABB only while staying physically separated.
 */
export function doConvexLoopsOverlap(
  loopA: readonly THREE.Vector2[],
  loopB: readonly THREE.Vector2[],
  clearanceMm = 0.4
): boolean {
  if (loopA.length < 3 || loopB.length < 3) return false;

  // Quick AABB reject
  let minAx = Infinity;
  let maxAx = -Infinity;
  let minAy = Infinity;
  let maxAy = -Infinity;
  for (const p of loopA) {
    if (p.x < minAx) minAx = p.x;
    if (p.x > maxAx) maxAx = p.x;
    if (p.y < minAy) minAy = p.y;
    if (p.y > maxAy) maxAy = p.y;
  }
  let minBx = Infinity;
  let maxBx = -Infinity;
  let minBy = Infinity;
  let maxBy = -Infinity;
  for (const p of loopB) {
    if (p.x < minBx) minBx = p.x;
    if (p.x > maxBx) maxBx = p.x;
    if (p.y < minBy) minBy = p.y;
    if (p.y > maxBy) maxBy = p.y;
  }
  if (
    maxAx + clearanceMm <= minBx ||
    maxBx + clearanceMm <= minAx ||
    maxAy + clearanceMm <= minBy ||
    maxBy + clearanceMm <= minAy
  ) {
    return false;
  }

  const hasSeparatingAxis = (
    polyEdges: readonly THREE.Vector2[],
    polyA: readonly THREE.Vector2[],
    polyB: readonly THREE.Vector2[]
  ): boolean => {
    const n = polyEdges.length;
    for (let i = 0; i < n; i++) {
      const p1 = polyEdges[i];
      const p2 = polyEdges[(i + 1) % n];
      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const len = Math.hypot(ex, ey);
      if (len < 1e-6) continue;
      const nx = -ey / len;
      const ny = ex / len;

      let aMin = Infinity;
      let aMax = -Infinity;
      for (const p of polyA) {
        const proj = p.x * nx + p.y * ny;
        if (proj < aMin) aMin = proj;
        if (proj > aMax) aMax = proj;
      }
      let bMin = Infinity;
      let bMax = -Infinity;
      for (const p of polyB) {
        const proj = p.x * nx + p.y * ny;
        if (proj < bMin) bMin = proj;
        if (proj > bMax) bMax = proj;
      }
      if (aMax + clearanceMm <= bMin || bMax + clearanceMm <= aMin) {
        return true;
      }
    }
    return false;
  };

  if (hasSeparatingAxis(loopA, loopA, loopB)) return false;
  if (hasSeparatingAxis(loopB, loopA, loopB)) return false;
  return true;
}

/**
 * Builds a watertight 3D thick rectangular panel (`y ∈ [-t, 0]`, inner face `+Y` at `y = 0`)
 * with REAL punched through-holes (rect, round, oval) AND automatically interrupted
 * 3D embossed straight stiffener ribs!
 */
export function buildCutoutRectPanelGeometry(
  dimX: number,
  dimZ: number,
  t: number,
  ribPositions: number[],
  ribsAlongX: boolean,
  edgeZones: {
    negX: ExtendedMaterialZone | null;
    posX: ExtendedMaterialZone | null;
    negZ: ExtendedMaterialZone | null;
    posZ: ExtendedMaterialZone | null;
  },
  features: readonly ResolvedFaceFeature[]
): THREE.BufferGeometry {
  const zoneBuffers = createEmptyZoneBuffers();
  const bodyBuf = zoneBuffers[0];
  const halfX = dimX * 0.5;
  const halfZ = dimZ * 0.5;
  const uvScale = 1 / 280;

  // Outer rectangle CCW in 2D (x right, z up)
  const outerContour: THREE.Vector2[] = [
    new THREE.Vector2(-halfX, -halfZ),
    new THREE.Vector2(halfX, -halfZ),
    new THREE.Vector2(halfX, halfZ),
    new THREE.Vector2(-halfX, halfZ),
  ];

  // Filter non-overlapping valid hole loops (exact convex SAT prevents false AABB rejection on rotated doors!)
  const validHoles: THREE.Vector2[][] = [];
  for (const rf of features) {
    const loop = sampleHoleLoopCW(rf, halfX, halfZ);
    if (!loop) continue;
    const overlapsExisting = validHoles.some((existing) =>
      doConvexLoopsOverlap(loop, existing, 0.4)
    );
    if (overlapsExisting) continue;
    validHoles.push(loop);
  }

  // Triangulate panel with all punched holes
  const allPts: THREE.Vector2[] = [...outerContour];
  for (const h of validHoles) {
    for (const p of h) allPts.push(p);
  }
  const faces = THREE.ShapeUtils.triangulateShape(outerContour, validHoles);

  const uvOf = (x: number, z: number): [number, number] => [
    (x + halfX) * uvScale,
    (z + halfZ) * uvScale,
  ];

  for (const [ia, ib, ic] of faces) {
    const a = allPts[ia];
    const b = allPts[ib];
    const c = allPts[ic];
    const uva = uvOf(a.x, a.y);
    const uvb = uvOf(b.x, b.y);
    const uvc = uvOf(c.x, c.y);

    // Outer face (-Y normal): 2D CCW in (x,z) already produces -Y normal in 3D!
    pushTri(bodyBuf, [a.x, -t, a.y], uva, [b.x, -t, b.y], uvb, [c.x, -t, c.y], uvc);
    // Inner face (+Y normal): reverse winding (a, c, b)!
    pushTri(bodyBuf, [a.x, 0, a.y], uva, [c.x, 0, c.y], uvc, [b.x, 0, b.y], uvb);
  }

  // Watertight thickness walls around EVERY punched hole loop (normal facing into hole interior!)
  for (const hole of validHoles) {
    const n = hole.length;
    let arcAcc = 0;
    for (let i = 0; i < n; i++) {
      const p0 = hole[i];
      const p1 = hole[(i + 1) % n];
      const segLen = p0.distanceTo(p1);
      const u0 = arcAcc * uvScale;
      const u1 = (arcAcc + segLen) * uvScale;
      arcAcc += segLen;
      pushQuad(
        bodyBuf,
        [p0.x, 0, p0.y], [u0, t * uvScale],
        [p1.x, 0, p1.y], [u1, t * uvScale],
        [p1.x, -t, p1.y], [u1, 0],
        [p0.x, -t, p0.y], [u0, 0]
      );
    }
  }

  // Outer perimeter thickness caps (using edge zone colors cleanly)
  const negXBuf = zoneBuffers[edgeZones.negX ?? 0];
  const posXBuf = zoneBuffers[edgeZones.posX ?? 0];
  const negZBuf = zoneBuffers[edgeZones.negZ ?? 0];
  const posZBuf = zoneBuffers[edgeZones.posZ ?? 0];

  pushQuad(
    posZBuf,
    [-halfX, -t, halfZ], [0, 0],
    [halfX, -t, halfZ], [dimX * uvScale, 0],
    [halfX, 0, halfZ], [dimX * uvScale, t * uvScale],
    [-halfX, 0, halfZ], [0, t * uvScale]
  );
  pushQuad(
    negZBuf,
    [-halfX, -t, -halfZ], [0, 0],
    [-halfX, 0, -halfZ], [0, t * uvScale],
    [halfX, 0, -halfZ], [dimX * uvScale, t * uvScale],
    [halfX, -t, -halfZ], [dimX * uvScale, 0]
  );
  pushQuad(
    negXBuf,
    [-halfX, -t, -halfZ], [0, 0],
    [-halfX, -t, halfZ], [0, dimZ * uvScale],
    [-halfX, 0, halfZ], [t * uvScale, dimZ * uvScale],
    [-halfX, 0, -halfZ], [t * uvScale, 0]
  );
  pushQuad(
    posXBuf,
    [halfX, -t, -halfZ], [0, 0],
    [halfX, 0, -halfZ], [t * uvScale, 0],
    [halfX, 0, halfZ], [t * uvScale, dimZ * uvScale],
    [halfX, -t, halfZ], [0, dimZ * uvScale]
  );

  // Subtle technical-mode colored edge strips along panel borders (clipped away from any edge-touching hole!)
  const emitTechnicalEdgeStrip = (
    zone: ExtendedMaterialZone | null,
    isAlongX: boolean,
    edgeCoord: number,
    inwardSign: 1 | -1
  ) => {
    if (zone === null || zone === 0) return;
    const stripW = Math.min(3.5, (isAlongX ? dimZ : dimX) * 0.08);
    const halfAlong = (isAlongX ? dimX : dimZ) * 0.5;
    const blocked = computeBlocked1DIntervalsOnRib(
      edgeCoord + inwardSign * stripW * 0.5,
      isAlongX,
      stripW * 0.5,
      features,
      halfAlong
    );
    const zb = zoneBuffers[zone];
    const eps = 0.05; // tiny offset above flat plate to prevent z-fighting
    let cur = -halfAlong;
    const emitRun = (a: number, b: number) => {
      if (b - a < 2) return;
      const pA = edgeCoord;
      const pB = edgeCoord + inwardSign * stripW;
      const pMin = Math.min(pA, pB);
      const pMax = Math.max(pA, pB);
      const x0 = isAlongX ? a : pMin;
      const x1 = isAlongX ? b : pMax;
      const z0 = isAlongX ? pMin : a;
      const z1 = isAlongX ? pMax : b;
      const u0 = (x0 + halfX) * uvScale;
      const u1 = (x1 + halfX) * uvScale;
      const v0 = (z0 + halfZ) * uvScale;
      const v1 = (z1 + halfZ) * uvScale;
      // Inner face (+Y)
      pushQuad(zb, [x0, eps, z0], [u0, v0], [x0, eps, z1], [u0, v1], [x1, eps, z1], [u1, v1], [x1, eps, z0], [u1, v0]);
      // Outer face (-Y)
      pushQuad(zb, [x0, -t - eps, z0], [u0, v0], [x1, -t - eps, z0], [u1, v0], [x1, -t - eps, z1], [u1, v1], [x0, -t - eps, z1], [u0, v1]);
    };
    for (const [b0, b1] of blocked) {
      emitRun(cur, b0);
      cur = Math.max(cur, b1);
    }
    emitRun(cur, halfAlong);
  };

  emitTechnicalEdgeStrip(edgeZones.negX, false, -halfX, 1);
  emitTechnicalEdgeStrip(edgeZones.posX, false, halfX, -1);
  emitTechnicalEdgeStrip(edgeZones.negZ, true, -halfZ, 1);
  emitTechnicalEdgeStrip(edgeZones.posZ, true, halfZ, -1);

  // Interrupted 3D Embossed Straight Stiffener Ribs on outer face (-Y)
  if (ribPositions.length > 0) {
    const ribHalfW = 7.2;
    const ribDepth = Math.max(1.3, Math.min(2.2, t * 2.0));
    const spanAlong = ribsAlongX ? dimX : dimZ;
    const halfAlong = spanAlong * 0.5;
    const ribMargin = Math.min(26, spanAlong * 0.12);
    const ribRamp = Math.min(18, spanAlong * 0.08);
    const perpFracs = [-1, -0.52, 0, 0.52, 1];
    const baseOutY = -t - 0.05;

    for (const rPerp of ribPositions) {
      const blocked = computeBlocked1DIntervalsOnRib(rPerp, ribsAlongX, ribHalfW, features, halfAlong);
      const validRuns: [number, number][] = [];
      let cursor = -halfAlong + ribMargin;
      const runEndMax = halfAlong - ribMargin;
      for (const [b0, b1] of blocked) {
        if (b0 > cursor) validRuns.push([cursor, Math.min(b0, runEndMax)]);
        cursor = Math.max(cursor, b1);
      }
      if (cursor < runEndMax) validRuns.push([cursor, runEndMax]);

      for (const [s0, s1] of validRuns) {
        if (s1 - s0 < 22) continue;
        const localRamp = Math.min(ribRamp, (s1 - s0) * 0.32);
        const alongStops = [
          s0,
          s0 + localRamp * 0.5,
          s0 + localRamp,
          s1 - localRamp,
          s1 - localRamp * 0.5,
          s1,
        ].filter((v, idx, arr) => idx === 0 || v - arr[idx - 1] > 0.4);

        const evalBump = (al: number, perpFrac: number): number => {
          const fade = smoothstep(s0, s0 + localRamp, al) * smoothstep(s0, s0 + localRamp, s0 + (s1 - al));
          const cross = 0.5 * (1 + Math.cos(Math.PI * Math.abs(perpFrac)));
          return fade * cross * ribDepth;
        };

        for (let ia = 0; ia < alongStops.length - 1; ia++) {
          const a0 = alongStops[ia];
          const a1 = alongStops[ia + 1];
          for (let ip = 0; ip < perpFracs.length - 1; ip++) {
            const pf0 = perpFracs[ip];
            const pf1 = perpFracs[ip + 1];
            const p0 = rPerp + pf0 * ribHalfW;
            const p1 = rPerp + pf1 * ribHalfW;

            const y00 = baseOutY - evalBump(a0, pf0);
            const y10 = baseOutY - evalBump(a1, pf0);
            const y11 = baseOutY - evalBump(a1, pf1);
            const y01 = baseOutY - evalBump(a0, pf1);

            if (ribsAlongX) {
              pushQuad(
                bodyBuf,
                [a0, y00, p0], uvOf(a0, p0),
                [a1, y10, p0], uvOf(a1, p0),
                [a1, y11, p1], uvOf(a1, p1),
                [a0, y01, p1], uvOf(a0, p1)
              );
            } else {
              pushQuad(
                bodyBuf,
                [p0, y00, a0], uvOf(p0, a0),
                [p0, y01, a1], uvOf(p0, a1),
                [p1, y11, a1], uvOf(p1, a1),
                [p1, y10, a0], uvOf(p1, a0)
              );
            }
          }
        }
      }
    }
  }

  return finalizeZoneGeometry(zoneBuffers);
}

// ---------------------------------------------------------------------------
// 3. Lightweight Interactive Hit Mesh & Selection Highlight Rim per Cutout Hole
// ---------------------------------------------------------------------------

export interface BuiltFaceHoleInteractive3D {
  featureId: string;
  face: FaceId;
  /** Invisible plane/disc inside the hole opening for effortless 3D click/dblclick/right-click */
  hitGeometry: THREE.BufferGeometry;
  /** Subtle luminous outline rim rendered ONLY when this hole is selected */
  highlightRimGeometry: THREE.BufferGeometry;
}

export function buildFaceHoleInteractive3DFromLoop(
  featureId: string,
  face: FaceId,
  loop: readonly THREE.Vector2[],
  t: number
): BuiltFaceHoleInteractive3D | null {
  if (loop.length < 3) return null;

  // 1. Invisible hit disc inside opening (DoubleSide rendered at y = -t * 0.5)
  const hitFaces = THREE.ShapeUtils.triangulateShape([...loop], []);
  const hitPos: number[] = [];
  for (const [a, b, c] of hitFaces) {
    hitPos.push(
      loop[a].x * MM_TO_M, -t * 0.5 * MM_TO_M, loop[a].y * MM_TO_M,
      loop[b].x * MM_TO_M, -t * 0.5 * MM_TO_M, loop[b].y * MM_TO_M,
      loop[c].x * MM_TO_M, -t * 0.5 * MM_TO_M, loop[c].y * MM_TO_M
    );
  }
  const hitGeometry = new THREE.BufferGeometry();
  hitGeometry.setAttribute('position', new THREE.Float32BufferAttribute(hitPos, 3));
  hitGeometry.computeBoundingSphere();

  // 2. Clean 3D selection rim band (3 mm wide flat ring on inner & outer faces around hole edge)
  const rimPos: number[] = [];
  const rimW = 3.2;
  const n = loop.length;
  for (let i = 0; i < n; i++) {
    const pPrev = loop[(i - 1 + n) % n];
    const pCur = loop[i];
    const pNext = loop[(i + 1) % n];
    // Outward normal from CW loop points LEFT of edge direction (dz, -dx)
    const e1 = new THREE.Vector2(pCur.x - pPrev.x, pCur.y - pPrev.y).normalize();
    const e2 = new THREE.Vector2(pNext.x - pCur.x, pNext.y - pCur.y).normalize();
    const n1 = new THREE.Vector2(-e1.y, e1.x);
    const n2 = new THREE.Vector2(-e2.y, e2.x);
    const avg = n1.add(n2);
    const len = avg.length();
    const dir = len > 1e-4 ? avg.divideScalar(len) : n2;

    const pCur2 = loop[(i + 1) % n];
    const pNext2 = loop[(i + 2) % n];
    const e3 = new THREE.Vector2(pNext2.x - pCur2.x, pNext2.y - pCur2.y).normalize();
    const n3 = new THREE.Vector2(-e3.y, e3.x);
    const avg2 = new THREE.Vector2(-e2.y, e2.x).add(n3);
    const len2 = avg2.length();
    const dir2 = len2 > 1e-4 ? avg2.divideScalar(len2) : new THREE.Vector2(-e2.y, e2.x);

    const o0x = pCur.x + dir.x * rimW;
    const o0z = pCur.y + dir.y * rimW;
    const o1x = pCur2.x + dir2.x * rimW;
    const o1z = pCur2.y + dir2.y * rimW;

    for (const yOff of [-t - 0.18, 0.18]) {
      rimPos.push(
        pCur.x * MM_TO_M, yOff * MM_TO_M, pCur.y * MM_TO_M,
        o0x * MM_TO_M, yOff * MM_TO_M, o0z * MM_TO_M,
        o1x * MM_TO_M, yOff * MM_TO_M, o1z * MM_TO_M,
        pCur.x * MM_TO_M, yOff * MM_TO_M, pCur.y * MM_TO_M,
        o1x * MM_TO_M, yOff * MM_TO_M, o1z * MM_TO_M,
        pCur2.x * MM_TO_M, yOff * MM_TO_M, pCur2.y * MM_TO_M
      );
    }
  }
  const highlightRimGeometry = new THREE.BufferGeometry();
  highlightRimGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
  highlightRimGeometry.computeVertexNormals();
  highlightRimGeometry.computeBoundingSphere();

  return {
    featureId,
    face,
    hitGeometry,
    highlightRimGeometry,
  };
}

export function buildFaceHoleInteractive3D(
  rf: ResolvedFaceFeature,
  t: number
): BuiltFaceHoleInteractive3D | null {
  const halfX = rf.frame.dimX * 0.5;
  const halfZ = rf.frame.dimZ * 0.5;
  const loop = sampleHoleLoopCW(rf, halfX, halfZ);
  if (!loop || loop.length < 3) return null;
  return buildFaceHoleInteractive3DFromLoop(rf.item.id, rf.frame.face, loop, t);
}

// ---------------------------------------------------------------------------
// 4. Detached Straight Collar 3D Builders (Round, Oval & Square with 8 Ends)
// ---------------------------------------------------------------------------

export type BuiltCollarAccessorySubmesh = BuiltFeatureSubmesh;

export interface BuiltCollarAttachment3D {
  id: string;
  featureId: string;
  face: FaceId;
  /** Primary sheet-metal body & integral flanges (uses multi-zone [0..5] sheet materials) */
  geometry: THREE.BufferGeometry;
  /** Clean crisp edges ONLY for flat sheet walls (null for curved collars/nipples to avoid zebra stripes) */
  edgesGeometry: THREE.EdgesGeometry | null;
  /** Static hardware / accessory sub-meshes (TDC brackets, Bích V/U, rivets, bolts, machined threads...) */
  subAccessories: BuiltFeatureSubmesh[];
  /** Articulated 60fps child groups animated during 0->30% unfold (e.g. Nắp thăm sliding lid, Cửa thăm 75° hinge leaf) */
  animatedParts: BuiltFeatureAnimatedPart[];
  /** Folded world-space basis placement (meters & quaternion) */
  basePositionM: [number, number, number];
  baseQuaternion: [number, number, number, number];
  /** World-space outward unit normal of host face (for 60fps explode & 0->30% unfold slide-out!) */
  outwardNormalWorld: [number, number, number];
  explodeOutwardMm: number;
  unfoldOutwardMm: number;
  /** True for duct-spanning items (Tyren & Khung V ngoài) that stay fixed in folded duct frame while walls open during Tách mảnh */
  stayFixedInDuctFrame?: boolean;
  /** Optional host region lookup key (e.g. 'top:body' or 'top:collar_c1') for multi-region animated rigs */
  hostRegionKey?: string;
}

interface SweptLoopPoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
  arc: number;
}

interface CollarProfilePt {
  dr: number; // radial offset outward from nominal collar wall (mm)
  h: number; // axial distance outward from exterior surface of main duct wall (mm; negative = inside duct!)
  zone: ExtendedMaterialZone;
}

/**
 * Sweeps a thick sheet-metal profile `(dr, h)` cleanly around ANY closed CCW 2D loop
 * (Circle or Flat Oval) in face-local coordinates (`y = -t - h`).
 */
function buildSweptRoundOrOvalCollarGeometry(
  loop: readonly SweptLoopPoint[],
  profile: readonly CollarProfilePt[],
  t: number
): THREE.BufferGeometry {
  const zoneBuffers = createEmptyZoneBuffers();
  const nL = loop.length;
  const nP = profile.length;
  const halfT = t * 0.5;
  const uvScale = 1 / 280;

  // Compute segment normals n_p = (+dh, -ddr) / len along profile
  const segN: { dr: number; h: number }[] = [];
  const cumProf: number[] = [0];
  for (let i = 0; i < nP - 1; i++) {
    const ddr = profile[i + 1].dr - profile[i].dr;
    const dh = profile[i + 1].h - profile[i].h;
    const len = Math.hypot(ddr, dh) || 1;
    segN.push({ dr: dh / len, h: -ddr / len });
    cumProf.push(cumProf[i] + len);
  }

  const outCurve: { dr: number; h: number }[] = [];
  const inCurve: { dr: number; h: number }[] = [];
  for (let i = 0; i < nP; i++) {
    let mdr: number;
    let mh: number;
    if (i === 0) {
      mdr = segN[0].dr * halfT;
      mh = segN[0].h * halfT;
    } else if (i === nP - 1) {
      mdr = segN[nP - 2].dr * halfT;
      mh = segN[nP - 2].h * halfT;
    } else {
      const nA = segN[i - 1];
      const nB = segN[i];
      const bdr = nA.dr + nB.dr;
      const bh = nA.h + nB.h;
      const denom = bdr * nA.dr + bh * nA.h;
      if (Math.abs(denom) < 0.2) {
        mdr = nA.dr * halfT;
        mh = nA.h * halfT;
      } else {
        const s = Math.min(halfT * 2.2, halfT / denom);
        mdr = bdr * s;
        mh = bh * s;
      }
    }
    outCurve.push({ dr: profile[i].dr + mdr, h: profile[i].h + mh });
    inCurve.push({ dr: profile[i].dr - mdr, h: profile[i].h - mh });
  }

  const pt3 = (lp: SweptLoopPoint, c: { dr: number; h: number }): [number, number, number] => [
    lp.x + lp.nx * c.dr,
    -t - c.h,
    lp.z + lp.nz * c.dr,
  ];

  const totalArc = loop[nL - 1].arc + Math.hypot(loop[0].x - loop[nL - 1].x, loop[0].z - loop[nL - 1].z);

  for (let j = 0; j < nL; j++) {
    const lp0 = loop[j];
    const lp1 = loop[(j + 1) % nL];
    const u0 = lp0.arc * uvScale;
    const u1 = (j === nL - 1 ? totalArc : lp1.arc) * uvScale;

    for (let i = 0; i < nP - 1; i++) {
      const buf = zoneBuffers[profile[i].zone];
      const v0 = cumProf[i] * uvScale;
      const v1 = cumProf[i + 1] * uvScale;

      const Ao = pt3(lp0, outCurve[i]);
      const Bo = pt3(lp1, outCurve[i]);
      const Co = pt3(lp1, outCurve[i + 1]);
      const Do = pt3(lp0, outCurve[i + 1]);
      pushQuad(buf, Ao, [u0, v0], Bo, [u1, v0], Co, [u1, v1], Do, [u0, v1]);

      const Ai = pt3(lp0, inCurve[i]);
      const Bi = pt3(lp1, inCurve[i]);
      const Ci = pt3(lp1, inCurve[i + 1]);
      const Di = pt3(lp0, inCurve[i + 1]);
      pushQuad(buf, Ai, [u0, v0], Di, [u0, v1], Ci, [u1, v1], Bi, [u1, v0]);
    }

    // Inward flange outer edge cap (i = 0)
    const startBuf = zoneBuffers[profile[0].zone];
    pushQuad(
      startBuf,
      pt3(lp0, inCurve[0]), [u0, 0],
      pt3(lp1, inCurve[0]), [u1, 0],
      pt3(lp1, outCurve[0]), [u1, t * uvScale],
      pt3(lp0, outCurve[0]), [u0, t * uvScale]
    );

    // Outer mouth rim cap (i = nP - 1)
    const last = nP - 1;
    const endBuf = zoneBuffers[profile[last].zone];
    pushQuad(
      endBuf,
      pt3(lp0, outCurve[last]), [u0, 0],
      pt3(lp1, outCurve[last]), [u1, 0],
      pt3(lp1, inCurve[last]), [u1, t * uvScale],
      pt3(lp0, inCurve[last]), [u0, t * uvScale]
    );
  }

  return finalizeZoneGeometry(zoneBuffers);
}

function buildRoundOrOvalCollarProfile(
  collarLengthMm: number,
  t: number,
  inwardFlangeMm: number,
  rollBeadsEnabled: boolean
): CollarProfilePt[] {
  const Lc = Math.max(20, collarLengthMm);
  const hFlange = -t - 0.55 * t; // sits flush against inner duct face y = 0!
  const bendR = Math.min(2.2, Math.max(1.2, t * 1.6));

  const profile: CollarProfilePt[] = [
    // 10 mm continuous outward-turned flange pressing flush against INNER duct face (NO serrated tabs!)
    { dr: inwardFlangeMm, h: hFlange, zone: 5 },
    { dr: bendR, h: hFlange, zone: 5 },
    { dr: bendR * 0.35, h: hFlange + bendR * 0.45, zone: 5 },
    { dr: 0, h: hFlange + bendR, zone: 0 },
    // Through-wall neck
    { dr: 0, h: 0.25, zone: 0 },
  ];

  if (rollBeadsEnabled) {
    // Bead 1: hugs exterior wall right at the cutout foot (locks collar against slipping inward!)
    const beadH = 2.6;
    profile.push(
      { dr: beadH * 0.52, h: 1.0, zone: 5 },
      { dr: beadH, h: 2.1, zone: 5 },
      { dr: beadH, h: 3.1, zone: 5 },
      { dr: beadH * 0.52, h: 4.2, zone: 5 },
      { dr: 0, h: 5.0, zone: 0 }
    );

    // Bead 2: centered 20 mm from free outer mouth rim (for flex-duct clamp & stiffness!)
    const bead2Center = Math.max(12, Lc - 20);
    if (Lc >= 30 && bead2Center - 2.8 > 5.8 && bead2Center + 2.8 < Lc - 1.5) {
      profile.push(
        { dr: 0, h: bead2Center - 2.6, zone: 0 },
        { dr: beadH * 0.55, h: bead2Center - 1.5, zone: 5 },
        { dr: beadH, h: bead2Center - 0.45, zone: 5 },
        { dr: beadH, h: bead2Center + 0.45, zone: 5 },
        { dr: beadH * 0.55, h: bead2Center + 1.5, zone: 5 },
        { dr: 0, h: bead2Center + 2.6, zone: 0 }
      );
    }
  }

  profile.push({ dr: 0, h: Lc, zone: 0 });
  return profile;
}

function sampleCircleLoopCCW(cx: number, cz: number, radius: number, segs = 64): SweptLoopPoint[] {
  const out: SweptLoopPoint[] = [];
  let arc = 0;
  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const nx = Math.cos(th);
    const nz = Math.sin(th);
    const x = cx + radius * nx;
    const z = cz + radius * nz;
    if (i > 0) arc += Math.hypot(x - out[i - 1].x, z - out[i - 1].z);
    out.push({ x, z, nx, nz, arc });
  }
  return out;
}

function sampleOvalLoopCCW(
  cx: number,
  cz: number,
  radius: number,
  straightS: number,
  majorAxis: 'x' | 'z'
): SweptLoopPoint[] {
  const halfS = straightS * 0.5;
  const ux = majorAxis === 'x' ? 1 : 0;
  const uz = majorAxis === 'z' ? 1 : 0;
  const vx = -uz;
  const vz = ux;
  const arcSegs = 24;
  const straightSegs = 4;
  const pts: SweptLoopPoint[] = [];

  const pushPt = (x: number, z: number, nx: number, nz: number) => {
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(x - prev.x, z - prev.z) < 0.05) return;
    const arc = prev ? prev.arc + Math.hypot(x - prev.x, z - prev.z) : 0;
    pts.push({ x, z, nx, nz, arc });
  };

  // Semicircle 1 at +halfS * u: CCW from -v (-π/2) through +u (0) to +v (+π/2)
  for (let i = 0; i <= arcSegs; i++) {
    const ang = -Math.PI / 2 + (Math.PI * i) / arcSegs;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const nx = ca * ux + sa * vx;
    const nz = ca * uz + sa * vz;
    pushPt(cx + halfS * ux + radius * nx, cz + halfS * uz + radius * nz, nx, nz);
  }
  // Straight edge 1 along +v from +halfS to -halfS
  for (let i = 1; i < straightSegs; i++) {
    const s = halfS - (straightS * i) / straightSegs;
    pushPt(cx + s * ux + radius * vx, cz + s * uz + radius * vz, vx, vz);
  }
  // Semicircle 2 at -halfS * u: CCW from +v (+π/2) through -u (π) to -v (3π/2)
  for (let i = 0; i <= arcSegs; i++) {
    const ang = Math.PI / 2 + (Math.PI * i) / arcSegs;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const nx = ca * ux + sa * vx;
    const nz = ca * uz + sa * vz;
    pushPt(cx - halfS * ux + radius * nx, cz - halfS * uz + radius * nz, nx, nz);
  }
  // Straight edge 2 along -v from -halfS to +halfS
  for (let i = 1; i < straightSegs; i++) {
    const s = -halfS + (straightS * i) / straightSegs;
    pushPt(cx + s * ux - radius * vx, cz + s * uz - radius * vz, -vx, -vz);
  }

  return pts;
}

/** Transforms a BufferGeometry (in meters) from collar-local space (c1 at +Z) into face-local space (-Y outward) */
function transformCollarMeterGeomToFaceLocal(
  geom: THREE.BufferGeometry,
  cxMm: number,
  czMm: number,
  collarLengthMm: number,
  tMm: number
): THREE.BufferGeometry {
  // Rx(+π/2) maps (x, y, z) -> (x, -z, y); +Z_collar -> -Y_face (outward!)
  geom.rotateX(Math.PI / 2);
  geom.translate(cxMm * MM_TO_M, (-tMm - collarLengthMm * 0.5) * MM_TO_M, czMm * MM_TO_M);
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Builds a realistic 3D Rectangular Straight Collar:
 * - Watertight 4-wall sleeve `holeSpanX × holeSpanZ × L_cổ`
 * - Base end sitting flush on exterior of main duct wall: 4 sides resolve independently to
 *   `Bẻ chân ra 20 mm` (with clean square corner notches) or `Để thẳng 0 mm` (auto when touching face boundary!)
 * - Outer free end reuses core `appendPieceIntegralEndFlanges` + `buildAllEndAccessories`
 *   for ALL 8 standard core end connections (Để thẳng, TDC/TDF + 4 ke góc, Nẹp C 180°, Bích V/U, Bẻ chân, LCCT)!
 */
function buildSquareStraightCollar3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig
): {
  geometry: THREE.BufferGeometry;
  edgesGeometry: THREE.EdgesGeometry;
  subAccessories: BuiltCollarAccessorySubmesh[];
} {
  const t = config.thickness;
  const Wc = Math.max(15, rf.holeSpanX);
  const Hc = Math.max(15, rf.holeSpanZ);
  const Lc = Math.max(15, rf.collarLengthMm);
  const halfW = Wc * 0.5;
  const halfH = Hc * 0.5;
  const halfL = Lc * 0.5;
  const uvScale = 1 / 280;

  const zoneBuffers = createEmptyZoneBuffers();
  const bodyBuf = zoneBuffers[0];

  // Build 4 thick sleeve walls in collar-local coordinates (Z ∈ [-halfL, +halfL], +Z = outward mouth)
  const addBoxMm = (
    buf: ZoneBuf,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number
  ) => {
    const dx = Math.abs(x1 - x0) * uvScale;
    const dy = Math.abs(y1 - y0) * uvScale;
    const dz = Math.abs(z1 - z0) * uvScale;
    // +Z
    pushQuad(buf, [x0, y0, z1], [0, 0], [x1, y0, z1], [dx, 0], [x1, y1, z1], [dx, dy], [x0, y1, z1], [0, dy]);
    // -Z
    pushQuad(buf, [x0, y0, z0], [0, 0], [x0, y1, z0], [0, dy], [x1, y1, z0], [dx, dy], [x1, y0, z0], [dx, 0]);
    // +Y
    pushQuad(buf, [x0, y1, z0], [0, 0], [x0, y1, z1], [0, dz], [x1, y1, z1], [dx, dz], [x1, y1, z0], [dx, 0]);
    // -Y
    pushQuad(buf, [x0, y0, z0], [0, 0], [x1, y0, z0], [dx, 0], [x1, y0, z1], [dx, dz], [x0, y0, z1], [0, dz]);
    // +X
    pushQuad(buf, [x1, y0, z0], [0, 0], [x1, y1, z0], [dy, 0], [x1, y1, z1], [dy, dz], [x1, y0, z1], [0, dz]);
    // -X
    pushQuad(buf, [x0, y0, z0], [0, 0], [x0, y0, z1], [0, dz], [x0, y1, z1], [dy, dz], [x0, y1, z0], [dy, 0]);
  };

  // Top (+Y), Bottom (-Y), Right (+X), Left (-X) sleeve walls (clean flush corners)
  addBoxMm(bodyBuf, -halfW - t, halfW + t, halfH, halfH + t, -halfL, halfL); // top
  addBoxMm(bodyBuf, -halfW - t, halfW + t, -halfH - t, -halfH, -halfL, halfL); // bottom
  addBoxMm(bodyBuf, halfW, halfW + t, -halfH, halfH, -halfL, halfL); // right
  addBoxMm(bodyBuf, -halfW - t, -halfW, -halfH, halfH, -halfL, halfL); // left

  // Map CollarSideId ('a1_refA'..'a2_refB') -> collar wall ('top'|'bottom'|'left'|'right') under Rx(+π/2)
  // Rx(+π/2): +X_c -> +X_face, -X_c -> -X_face, +Y_c -> +Z_face, -Y_c -> -Z_face
  const wallForAxisDir = (localAxis: 'x' | 'z', sign: 1 | -1): WallId => {
    if (localAxis === 'x') return sign === 1 ? 'right' : 'left';
    return sign === 1 ? 'top' : 'bottom';
  };

  const sideToWall: Record<CollarSideId, WallId> = {
    a1_refA: wallForAxisDir(rf.frame.axis1.localAxis, rf.frame.axis1.refASign),
    a1_refB: wallForAxisDir(rf.frame.axis1.localAxis, (-rf.frame.axis1.refASign) as 1 | -1),
    a2_refA: wallForAxisDir(rf.frame.axis2.localAxis, rf.frame.axis2.refASign),
    a2_refB: wallForAxisDir(rf.frame.axis2.localAxis, (-rf.frame.axis2.refASign) as 1 | -1),
  };

  // Base outward flanges (`Bẻ chân ra 20 mm`, square corner notches!) at z = -halfL (resting cleanly on main duct exterior!)
  const baseF = Math.max(5, Math.min(100, rf.item.rectBaseFlangeWidthMm));
  const flangeBuf = zoneBuffers[5];
  for (const sideId of ['a1_refA', 'a1_refB', 'a2_refA', 'a2_refB'] as CollarSideId[]) {
    if (rf.rectBaseSides[sideId].mode !== 'out') continue;
    const wall = sideToWall[sideId];
    // Clean square notch at corners: each flange spans strictly the inner opening width [-halfW, +halfW] or [-halfH, +halfH]!
    const zBase0 = -halfL + 0.06;
    const zBase1 = -halfL + t + 0.06;
    if (wall === 'top') {
      addBoxMm(flangeBuf, -halfW, halfW, halfH + t, halfH + t + baseF, zBase0, zBase1);
    } else if (wall === 'bottom') {
      addBoxMm(flangeBuf, -halfW, halfW, -halfH - t - baseF, -halfH - t, zBase0, zBase1);
    } else if (wall === 'right') {
      addBoxMm(flangeBuf, halfW + t, halfW + t + baseF, -halfH, halfH, zBase0, zBase1);
    } else {
      addBoxMm(flangeBuf, -halfW - t - baseF, -halfW - t, -halfH, halfH, zBase0, zBase1);
    }
  }

  // Build crisp EdgesGeometry strictly on sleeve walls + base flange (zero zebra stripes on TDC/Nẹp C sub-folds per REF_NOTES.md §52!)
  const sleeveOnlyGeom = transformCollarMeterGeomToFaceLocal(
    finalizeZoneGeometry(zoneBuffers),
    rf.centerX,
    rf.centerZ,
    Lc,
    t
  );
  const edgesGeometry = new THREE.EdgesGeometry(sleeveOnlyGeom, 28);
  sleeveOnlyGeom.dispose();

  // Outer free end (`c1` at +halfL): reuse core integral flanges & detached accessories!
  const safeOuterEnd =
    rf.item.rectOuterEnd.type === 'end_cap'
      ? createDefaultEndConnection('plain')
      : rf.item.rectOuterEnd;

  const miniConfig: DuctConfig = {
    ...config,
    W: Wc,
    H: Hc,
    L: Lc,
    c1: safeOuterEnd,
    c2: createDefaultEndConnection('plain'),
    splitMode: '1_piece',
    freeMergeMode: false,
    customEdgeStates: {},
    stiffenerRibs: false,
    faceFeatures: [],
  };

  appendPieceIntegralEndFlanges(
    zoneBuffers,
    ['top', 'bottom', 'left', 'right'],
    {},
    miniConfig,
    1
  );

  const collarGeom = transformCollarMeterGeomToFaceLocal(
    finalizeZoneGeometry(zoneBuffers),
    rf.centerX,
    rf.centerZ,
    Lc,
    t
  );

  // Detached outer-end hardware (4 TDC corner brackets, Bích V/U frames, LCCT frame + mesh)
  const rawAccs = buildAllEndAccessories(miniConfig, 1, 0, 210);
  const subAccessories: BuiltCollarAccessorySubmesh[] = rawAccs.map((acc) => {
    const transformedGeom = transformCollarMeterGeomToFaceLocal(
      acc.geometry,
      rf.centerX,
      rf.centerZ,
      Lc,
      t
    );
    acc.edgesGeometry?.dispose();
    return {
      id: `${rf.item.id}-${acc.id}`,
      materialKind: acc.kind === 'end_cap' ? 'duct_sheet' : acc.kind,
      geometry: transformedGeom,
      edgesGeometry: acc.kind === 'lcct_mesh' ? null : new THREE.EdgesGeometry(transformedGeom, 24),
    };
  });

  return {
    geometry: collarGeom,
    edgesGeometry,
    subAccessories,
  };
}

export interface FaceBasisInput {
  origin: { x: number; y: number; z: number };
  ex: { x: number; y: number; z: number };
  ey: { x: number; y: number; z: number };
  ez: { x: number; y: number; z: number };
}

/**
 * Builds a complete detached 3D Phase 8A / 8B attachment (Straight Collar, Nắp thăm,
 * Cửa thăm Tôn/EI, Ống ren chờ, Tai treo) positioned in folded world space,
 * ready for 60fps zero-rebuild `Tách mảnh` and `Mở phôi 3D` (0->30% retract, hinge open & fade)!
 */
export function buildCollarAttachment3D(
  rf: ResolvedFaceFeature,
  config: DuctConfig,
  faceBasis: FaceBasisInput,
  opts?: {
    curvedTieRodSolution?: CurvedTieRodSolution | null;
    hostRegionKey?: string;
  }
): BuiltCollarAttachment3D | null {
  const cat = rf.featureCategory;
  if (cat === 'hole_collar' && rf.item.attachmentType !== 'straight_collar') return null;

  const t = config.thickness;
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(faceBasis.ex.x, faceBasis.ex.y, faceBasis.ex.z),
    new THREE.Vector3(faceBasis.ey.x, faceBasis.ey.y, faceBasis.ey.z),
    new THREE.Vector3(faceBasis.ez.x, faceBasis.ez.y, faceBasis.ez.z)
  );
  const quat = new THREE.Quaternion().setFromRotationMatrix(m);
  const basePositionM: [number, number, number] = [
    faceBasis.origin.x * MM_TO_M,
    faceBasis.origin.y * MM_TO_M,
    faceBasis.origin.z * MM_TO_M,
  ];
  const baseQuaternion: [number, number, number, number] = [quat.x, quat.y, quat.z, quat.w];
  // Face ey is INWARD normal, so -ey is OUTWARD normal!
  const outwardNormalWorld: [number, number, number] = [
    -faceBasis.ey.x,
    -faceBasis.ey.y,
    -faceBasis.ey.z,
  ];
  const hostRegionKey = opts?.hostRegionKey;

  /** Đợt 8B & 8C dedicated accessories & reinforcements */
  if (cat !== 'hole_collar') {
    const bundle =
      cat === 'inspection_hatch'
        ? buildInspectionHatch3D(rf, config)
        : cat === 'access_door'
          ? buildAccessDoor3D(rf, config)
          : cat === 'threaded_nipple'
            ? buildThreadedNipple3D(rf, config)
            : cat === 'hanging_lug'
              ? buildHangingLug3D(rf, config)
              : cat === 'tie_rod'
                ? opts?.curvedTieRodSolution
                  ? buildCurvedTieRod3D(rf.item, opts.curvedTieRodSolution, t)
                  : buildTieRod3D(rf, config)
                : cat === 'inner_v_stiffener'
                  ? buildInnerVStiffener3D(rf, config)
                  : buildOuterVFrame3D(rf, config);

    return {
      id: `feat3d-${rf.item.id}`,
      featureId: rf.item.id,
      face: rf.item.face,
      geometry: bundle.geometry,
      edgesGeometry: bundle.edgesGeometry,
      subAccessories: bundle.subAccessories,
      animatedParts: bundle.animatedParts,
      basePositionM: bundle.useWorldOrigin ? [0, 0, 0] : basePositionM,
      baseQuaternion: bundle.useWorldOrigin ? [0, 0, 0, 1] : baseQuaternion,
      outwardNormalWorld,
      explodeOutwardMm: bundle.explodeOutwardMm,
      unfoldOutwardMm: bundle.unfoldOutwardMm,
      stayFixedInDuctFrame: bundle.stayFixedInDuctFrame,
      ...(hostRegionKey ? { hostRegionKey } : {}),
    };
  }

  // Đợt 8A Straight Collars (Square, Round & Flat Oval)
  const explodeOutwardMm = Math.max(95, Math.min(200, rf.collarLengthMm + 55));
  const unfoldOutwardMm = Math.max(155, Math.min(280, rf.collarLengthMm + 115));

  if (rf.item.holeType === 'rect') {
    const built = buildSquareStraightCollar3D(rf, config);
    return {
      id: `collar-${rf.item.id}`,
      featureId: rf.item.id,
      face: rf.item.face,
      geometry: built.geometry,
      edgesGeometry: built.edgesGeometry,
      subAccessories: built.subAccessories,
      animatedParts: [],
      basePositionM,
      baseQuaternion,
      outwardNormalWorld,
      explodeOutwardMm,
      unfoldOutwardMm,
      ...(hostRegionKey ? { hostRegionKey } : {}),
    };
  }

  // Round or Flat Oval Straight Collar (NO serrated tabs, 10 mm inward flange, 2 optional rolled beads)
  const profile = buildRoundOrOvalCollarProfile(
    rf.collarLengthMm,
    t,
    rf.inwardFlangeMm,
    rf.item.rollBeadsEnabled
  );

  const loop =
    rf.item.holeType === 'round' || rf.ovalStraightSMm <= 0.05
      ? sampleCircleLoopCCW(
          rf.centerX,
          rf.centerZ,
          (rf.item.holeType === 'round' ? rf.collarDiameterMm : rf.ovalCollarBMm) * 0.5
        )
      : sampleOvalLoopCCW(
          rf.centerX,
          rf.centerZ,
          rf.ovalCollarBMm * 0.5,
          rf.ovalStraightSMm,
          rf.ovalMajorLocalAxis
        );

  const geometry = buildSweptRoundOrOvalCollarGeometry(loop, profile, t);

  return {
    id: `collar-${rf.item.id}`,
    featureId: rf.item.id,
    face: rf.item.face,
    geometry,
    edgesGeometry: null, // Smooth curved metal without distracting zebra wireframe lines
    subAccessories: [],
    animatedParts: [],
    basePositionM,
    baseQuaternion,
    outwardNormalWorld,
    explodeOutwardMm,
    unfoldOutwardMm,
    ...(hostRegionKey ? { hostRegionKey } : {}),
  };
}
