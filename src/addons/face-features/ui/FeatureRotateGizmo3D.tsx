import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ThreeEvent, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MM_TO_M } from '../../../core/constants';
import {
  DEFAULT_LUG_BASE_LEG_MM,
  DEFAULT_LUG_PROJECT_LEG_MM,
  DEFAULT_LUG_WIDTH_MM,
  getFaceEdgeSnapAnglesDeg,
  getLugBaseAngleRadForRules,
  snapFeatureRotationDeg,
} from '../rules';
import type { FaceFeatureItem, FaceMetrics, ResolvedFaceFeature } from '../types';

export interface FeatureRotateGizmo3DProps {
  feature: FaceFeatureItem;
  resolved: ResolvedFaceFeature;
  frame: FaceMetrics;
  originWorldM: [number, number, number];
  axesWorld: {
    ex: [number, number, number];
    ey: [number, number, number];
    ez: [number, number, number];
  };
  thicknessMm: number;
  onRotateChange: (featureId: string, patch: Partial<FaceFeatureItem>) => void;
  setOrbitLocked: (locked: boolean) => void;
  setDragTooltip: (tip: { x: number; y: number; text: string } | null) => void;
  onSuppressClick: () => void;
}

function fmtDeg(v: number): string {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
}

/**
 * Interactive 3D in-plane rotation ring + draggable knob for `Cửa thăm` and `Tai treo`
 * when `Xoay tự do` mode is enabled, featuring magnetic snap to all 4 host face edges
 * (including slanted trapezoidal seam edges on `Côn thu vuông - vuông`).
 */
export function FeatureRotateGizmo3D({
  feature,
  resolved,
  frame,
  originWorldM,
  axesWorld,
  thicknessMm,
  onRotateChange,
  setOrbitLocked,
  setDragTooltip,
  onSuppressClick,
}: FeatureRotateGizmo3DProps) {
  const { camera, gl } = useThree();
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  const isLug = resolved.featureCategory === 'hanging_lug';
  const accentColor = isLug ? '#34d399' : '#38bdf8';
  const activeColor = '#fbbf24';

  const d1Start = resolved.marginAxis1A;
  const d1End = Math.max(d1Start, frame.axis1.spanMm - resolved.marginAxis1B);
  const baseLugRad = isLug ? getLugBaseAngleRadForRules(feature.face) : 0;
  const autoSeamRad = isLug ? (resolved.autoSeamPerpRad ?? 0) : 0;

  const visAngleRad = isLug
    ? baseLugRad + autoSeamRad + ((feature.lugRotationDeg ?? 0) * Math.PI) / 180
    : (resolved.rotationRad ?? 0);

  const radiusMm = useMemo(() => {
    if (isLug) {
      const w = feature.lugWidthMm ?? DEFAULT_LUG_WIDTH_MM;
      const b = feature.lugBaseLegMm ?? DEFAULT_LUG_BASE_LEG_MM;
      return Math.max(58, Math.hypot(w, b) * 0.5 + 30);
    }
    const w = resolved.unrotatedSpanX ?? resolved.holeSpanX;
    const h = resolved.unrotatedSpanZ ?? resolved.holeSpanZ;
    return Math.max(80, Math.hypot(w, h) * 0.5 + 32);
  }, [
    isLug,
    feature.lugWidthMm,
    feature.lugBaseLegMm,
    resolved.unrotatedSpanX,
    resolved.unrotatedSpanZ,
    resolved.holeSpanX,
    resolved.holeSpanZ,
  ]);

  const liftMm = isLug
    ? Math.max(24, (feature.lugProjectLegMm ?? DEFAULT_LUG_PROJECT_LEG_MM) * 0.52)
    : 22;

  const radiusM = radiusMm * MM_TO_M;
  const tubeM = Math.max(0.0022, radiusM * 0.022);
  const knobRM = Math.max(0.009, radiusM * 0.085);

  const regionQuat = useMemo(() => {
    const vx = new THREE.Vector3(axesWorld.ex[0], axesWorld.ex[1], axesWorld.ex[2]).normalize();
    const vy = new THREE.Vector3(axesWorld.ey[0], axesWorld.ey[1], axesWorld.ey[2]).normalize();
    const vz = new THREE.Vector3(axesWorld.ez[0], axesWorld.ez[1], axesWorld.ez[2]).normalize();
    const m = new THREE.Matrix4().makeBasis(vx, vy, vz);
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }, [axesWorld]);

  const snapTicks = useMemo(() => {
    const targets = getFaceEdgeSnapAnglesDeg(frame, d1Start, d1End, autoSeamRad);
    return targets.map((t) => {
      const aRad = isLug
        ? baseLugRad + autoSeamRad + (t.angleDeg * Math.PI) / 180
        : (t.angleDeg * Math.PI) / 180;
      return {
        angleRad: aRad,
        isSlanted: t.label.includes('mí'),
      };
    });
  }, [frame, d1Start, d1End, autoSeamRad, isLug, baseLugRad]);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (e.nativeEvent.button !== 0) return;
      e.stopPropagation();
      cleanupRef.current?.();

      const vx = new THREE.Vector3(axesWorld.ex[0], axesWorld.ex[1], axesWorld.ex[2]).normalize();
      const vy = new THREE.Vector3(axesWorld.ey[0], axesWorld.ey[1], axesWorld.ey[2]).normalize();
      const vz = new THREE.Vector3(axesWorld.ez[0], axesWorld.ez[1], axesWorld.ez[2]).normalize();

      const centerLocalM = new THREE.Vector3(
        resolved.centerX * MM_TO_M,
        (-thicknessMm - liftMm) * MM_TO_M,
        resolved.centerZ * MM_TO_M
      );
      const centerWorldM = new THREE.Vector3(originWorldM[0], originWorldM[1], originWorldM[2])
        .addScaledVector(vx, centerLocalM.x)
        .addScaledVector(vy, centerLocalM.y)
        .addScaledVector(vz, centerLocalM.z);

      const rotPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(vy, centerWorldM);
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const hitPt = new THREE.Vector3();
      const rel = new THREE.Vector3();

      const samplePointerAngle = (clientX: number, clientY: number): number | null => {
        const rect = gl.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        ndc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        if (!raycaster.ray.intersectPlane(rotPlane, hitPt)) return null;
        rel.subVectors(hitPt, centerWorldM);
        const lx = rel.dot(vx);
        const lz = rel.dot(vz);
        if (lx * lx + lz * lz < 1e-8) return null;
        return Math.atan2(lz, lx);
      };

      const startPtrAng = samplePointerAngle(e.nativeEvent.clientX, e.nativeEvent.clientY);
      if (startPtrAng === null) return;
      const angleOffsetRad = startPtrAng - visAngleRad;

      setOrbitLocked(true);
      setDragging(true);
      document.body.style.cursor = 'grabbing';

      let lastApplied = Number.NaN;
      let didMove = false;
      const featureId = feature.id;

      const onWindowMove = (ev: PointerEvent) => {
        const curPtrAng = samplePointerAngle(ev.clientX, ev.clientY);
        if (curPtrAng === null) return;
        didMove = true;
        const targetVisRad = curPtrAng - angleOffsetRad;
        const rawStoredDeg = isLug
          ? ((targetVisRad - baseLugRad - autoSeamRad) * 180) / Math.PI
          : (targetVisRad * 180) / Math.PI;
        const snapped = snapFeatureRotationDeg(
          rawStoredDeg,
          frame,
          d1Start,
          d1End,
          autoSeamRad,
          4.5,
          !isLug
        );

        const tipText =
          snapped.snapped && snapped.snapLabel
            ? `Góc xoay: ${fmtDeg(snapped.angleDeg)}° • Hít vuông góc ${snapped.snapLabel}`
            : `Góc xoay: ${fmtDeg(snapped.angleDeg)}°`;
        setDragTooltip({ x: ev.clientX, y: ev.clientY, text: tipText });

        if (!Number.isFinite(lastApplied) || Math.abs(snapped.angleDeg - lastApplied) >= 0.1) {
          lastApplied = snapped.angleDeg;
          onRotateChange(
            featureId,
            isLug
              ? { lugFreeRotate: true, lugRotationDeg: snapped.angleDeg }
              : { accessDoorFreeRotate: true, accessDoorRotationDeg: snapped.angleDeg }
          );
        }
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onWindowMove, true);
        window.removeEventListener('pointerup', onWindowUp, true);
        window.removeEventListener('pointercancel', onWindowUp, true);
        setOrbitLocked(false);
        setDragging(false);
        setDragTooltip(null);
        document.body.style.cursor = '';
        cleanupRef.current = null;
      };

      const onWindowUp = () => {
        if (didMove) onSuppressClick();
        cleanup();
      };

      cleanupRef.current = cleanup;
      window.addEventListener('pointermove', onWindowMove, true);
      window.addEventListener('pointerup', onWindowUp, true);
      window.addEventListener('pointercancel', onWindowUp, true);
    },
    [
      axesWorld,
      resolved.centerX,
      resolved.centerZ,
      thicknessMm,
      liftMm,
      originWorldM,
      gl,
      camera,
      visAngleRad,
      setOrbitLocked,
      feature.id,
      isLug,
      baseLugRad,
      autoSeamRad,
      frame,
      d1Start,
      d1End,
      setDragTooltip,
      onRotateChange,
      onSuppressClick,
    ]
  );

  const knobX = Math.cos(visAngleRad) * radiusM;
  const knobZ = Math.sin(visAngleRad) * radiusM;
  const ringColor = dragging ? activeColor : hovered ? '#7dd3fc' : accentColor;

  return (
    <group position={originWorldM} quaternion={regionQuat} name={`rotate-gizmo-${feature.id}`}>
      <group
        position={[
          resolved.centerX * MM_TO_M,
          (-thicknessMm - liftMm) * MM_TO_M,
          resolved.centerZ * MM_TO_M,
        ]}
      >
        {/* Main circular rotation ring in host face XZ plane */}
        <mesh
          rotation={[Math.PI * 0.5, 0, 0]}
          renderOrder={12}
          onPointerDown={handlePointerDown}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
            if (!dragging) document.body.style.cursor = 'grab';
          }}
          onPointerOut={() => {
            setHovered(false);
            if (!dragging) document.body.style.cursor = '';
          }}
        >
          <torusGeometry args={[radiusM, tubeM, 10, 64]} />
          <meshBasicMaterial
            color={ringColor}
            transparent
            opacity={dragging ? 0.95 : hovered ? 0.9 : 0.72}
            depthTest={false}
          />
        </mesh>

        {/* Generous invisible hit torus for easy grabbing */}
        <mesh
          rotation={[Math.PI * 0.5, 0, 0]}
          onPointerDown={handlePointerDown}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
            if (!dragging) document.body.style.cursor = 'grab';
          }}
          onPointerOut={() => {
            setHovered(false);
            if (!dragging) document.body.style.cursor = '';
          }}
        >
          <torusGeometry args={[radiusM, Math.max(knobRM * 1.1, 0.012), 8, 36]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* 4-edge magnetic snap tick notches around the ring */}
        {snapTicks.map((tk, idx) => {
          const tickR = radiusM + tubeM * 2.8;
          return (
            <mesh
              key={idx}
              position={[Math.cos(tk.angleRad) * tickR, 0, Math.sin(tk.angleRad) * tickR]}
              rotation={[0, -tk.angleRad, 0]}
              renderOrder={12}
            >
              <boxGeometry args={[tubeM * 3.8, tubeM * 1.2, tubeM * 1.2]} />
              <meshBasicMaterial
                color={tk.isSlanted ? '#fbbf24' : '#e2e8f0'}
                transparent
                opacity={0.85}
                depthTest={false}
              />
            </mesh>
          );
        })}

        {/* Radial pointer spoke from center to draggable knob */}
        <mesh
          position={[knobX * 0.5, 0, knobZ * 0.5]}
          rotation={[0, -visAngleRad, 0]}
          renderOrder={12}
        >
          <boxGeometry args={[radiusM, tubeM * 1.1, tubeM * 1.1]} />
          <meshBasicMaterial color={ringColor} transparent opacity={0.78} depthTest={false} />
        </mesh>

        {/* Draggable handle knob */}
        <mesh
          position={[knobX, 0, knobZ]}
          renderOrder={13}
          onPointerDown={handlePointerDown}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
            if (!dragging) document.body.style.cursor = 'grab';
          }}
          onPointerOut={() => {
            setHovered(false);
            if (!dragging) document.body.style.cursor = '';
          }}
        >
          <sphereGeometry args={[knobRM, 16, 16]} />
          <meshBasicMaterial color={dragging ? activeColor : '#ffffff'} depthTest={false} />
        </mesh>
        <mesh position={[knobX, 0, knobZ]} renderOrder={12}>
          <sphereGeometry args={[knobRM * 1.35, 16, 16]} />
          <meshBasicMaterial
            color={ringColor}
            transparent
            opacity={0.45}
            depthTest={false}
          />
        </mesh>
      </group>
    </group>
  );
}
