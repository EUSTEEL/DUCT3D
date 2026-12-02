import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { MM_TO_M } from '../../core/constants';
import type { AccessoryKind, BuiltFaceLabel } from '../../core/flanges/endConnectionBuilder';
import { createFaceLabelTexture } from '../../core/materials/faceLabelTexture';
import { createDuctMaterialSet, type DuctMaterialSet } from '../../core/materials/galvanizedMaterial';
import {
  useSceneContextMenu,
  useSceneDragTooltip,
  useSceneOrbitLock,
} from '../../core/scene/sceneContext';
import type { SelectionTarget, WallId } from '../../core/types/duct';
import {
  buildUnfoldableReducerRig,
  disposeUnfoldableReducerRig,
  evaluateReducerAccessoryRetract,
  evaluateReducerPieceRuntimePose,
  type ReducerHingeNode,
  type UnfoldableReducerRig,
} from './geometry3D';
import { computeReducerDragSnap } from './rules';
import type { ReducerConfig, ReducerSnapResult } from './types';

function cloneMaterialWithSelectionGlow(
  mat: THREE.MeshStandardMaterial,
  emissiveHex: string,
  intensity: number
): THREE.MeshStandardMaterial {
  const cloned = mat.clone();
  cloned.emissive = new THREE.Color(emissiveHex);
  cloned.emissiveIntensity = intensity;
  return cloned;
}

function applyReducerRigTransforms(
  rig: UnfoldableReducerRig,
  materialSet: DuctMaterialSet,
  endCapMaterials: THREE.MeshStandardMaterial[],
  extraFadeMaterials: THREE.MeshStandardMaterial[],
  accessoryEdgeMaterial: THREE.LineBasicMaterial,
  baseEdgeOpacity: number,
  seamLock: number,
  explodeRatio: number,
  unfoldRatio: number,
  pieceRootMap: Map<string, THREE.Group>,
  hingeMap: Map<string, { group: THREE.Group; node: ReducerHingeNode; pieceId: string }>,
  accessoryMap: Map<string, THREE.Group>,
  weldGroup: THREE.Group | null
): void {
  const poseByPiece = new Map<string, ReturnType<typeof evaluateReducerPieceRuntimePose>>();
  for (const piece of rig.pieces) {
    const pose = evaluateReducerPieceRuntimePose(piece, rig, explodeRatio, unfoldRatio);
    poseByPiece.set(piece.id, pose);
    const rootGrp = pieceRootMap.get(piece.id);
    if (rootGrp) {
      rootGrp.position.set(pose.positionM[0], pose.positionM[1], pose.positionM[2]);
      rootGrp.quaternion.set(
        pose.quaternion[0],
        pose.quaternion[1],
        pose.quaternion[2],
        pose.quaternion[3]
      );
    }
  }

  hingeMap.forEach(({ group, node, pieceId }) => {
    const pose = poseByPiece.get(pieceId);
    if (!pose) return;
    const factor = node.isBodyFold ? pose.bodyFoldFactor : pose.detailFoldFactor;
    const lockMult = node.usesSeamLock ? seamLock : 1;
    const angle = node.foldedAngleRad * factor * lockMult;
    if (node.axis === 'x') {
      group.rotation.x = angle;
      group.rotation.z = 0;
    } else {
      group.rotation.z = angle;
      group.rotation.x = 0;
    }
  });

  const detRetract = evaluateReducerAccessoryRetract(unfoldRatio);
  const accOpacity = 1 - detRetract * 0.72;
  const isTranslucent = detRetract > 0.01;

  for (const acc of rig.accessories) {
    const grp = accessoryMap.get(acc.id);
    if (!grp || !acc.kinematics) continue;
    const k = acc.kinematics;
    const unseamedShift = (1 - seamLock) * (1 - detRetract) * k.unseamedAxialMm;
    const radShift = explodeRatio * k.explodeRadialMm + detRetract * k.unfoldRadialMm;
    const axShift =
      unseamedShift + explodeRatio * k.explodeAxialMm + detRetract * k.unfoldAxialMm;
    grp.position.set(
      k.radialDir[0] * radShift * MM_TO_M,
      k.radialDir[1] * radShift * MM_TO_M,
      k.endSign * axShift * MM_TO_M
    );
  }

  const accMats: THREE.MeshStandardMaterial[] = [
    materialSet.bracketRealistic,
    materialSet.bracketTechnical,
    materialSet.structuralFlangeRealistic,
    materialSet.structuralFlangeTechnical,
    materialSet.lcctFrameRealistic,
    materialSet.lcctFrameTechnical,
    ...endCapMaterials,
    ...extraFadeMaterials,
  ];
  for (const mat of accMats) {
    if (mat.transparent !== isTranslucent) {
      mat.transparent = isTranslucent;
      mat.depthWrite = !isTranslucent;
      mat.needsUpdate = true;
    }
    mat.opacity = accOpacity;
  }
  materialSet.lcctWireMeshRealistic.opacity = accOpacity;
  materialSet.lcctWireMeshTechnical.opacity = accOpacity;
  accessoryEdgeMaterial.opacity = baseEdgeOpacity * accOpacity;

  if (weldGroup) {
    weldGroup.visible = seamLock > 0.85 && explodeRatio < 0.02 && unfoldRatio < 0.02;
  }
}

interface InnerFaceDecalProps {
  label: BuiltFaceLabel;
  wall?: WallId;
  selected: boolean;
  opacity?: number;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
}

function InnerFaceDecal({
  label,
  wall,
  selected,
  opacity = 1,
  onClickTarget,
  onDoubleClickTarget,
  onContextTarget,
}: InnerFaceDecalProps) {
  const texture = useMemo(
    () => createFaceLabelTexture(label.partCode, selected),
    [label.partCode, selected]
  );
  useEffect(() => () => texture.dispose(), [texture]);

  const target: NonNullable<SelectionTarget> = {
    kind: 'piece',
    partCode: label.partCode,
    ...(wall ? { face: wall } : {}),
  };

  return (
    <mesh
      position={label.position}
      rotation={label.rotation}
      onClick={(e) => onClickTarget(e, target)}
      onDoubleClick={(e) => onDoubleClickTarget(e, target)}
      onPointerUp={(e) => onContextTarget(e, target)}
      renderOrder={2}
    >
      <planeGeometry args={label.sizeM} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        side={THREE.FrontSide}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </mesh>
  );
}

interface ReducerHingeBranchProps {
  node: ReducerHingeNode;
  partCode: string;
  selection: SelectionTarget;
  isPieceSelected: boolean;
  showFaceLabels: boolean;
  draggableEndKey: 'c1' | 'c2';
  canDragEnd: boolean;
  activeMaterials: THREE.MeshStandardMaterial[];
  pieceSelectedMaterials: THREE.MeshStandardMaterial[];
  detailSelectedMaterials: THREE.MeshStandardMaterial[];
  baseEdgeMaterial: THREE.LineBasicMaterial;
  onRegisterHinge: (id: string, group: THREE.Group | null, node: ReducerHingeNode) => void;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
  onEndPointerDown: (e: ThreeEvent<PointerEvent>, endKey: 'c1' | 'c2') => void;
}

function ReducerHingeBranch({
  node,
  partCode,
  selection,
  isPieceSelected,
  showFaceLabels,
  draggableEndKey,
  canDragEnd,
  activeMaterials,
  pieceSelectedMaterials,
  detailSelectedMaterials,
  baseEdgeMaterial,
  onRegisterHinge,
  onClickTarget,
  onDoubleClickTarget,
  onContextTarget,
  onEndPointerDown,
}: ReducerHingeBranchProps) {
  const target: NonNullable<SelectionTarget> = node.endKey
    ? { kind: 'end', endKey: node.endKey }
    : node.cornerId
      ? { kind: 'seam', cornerId: node.cornerId }
      : { kind: 'piece', partCode, ...(node.wall ? { face: node.wall } : {}) };

  const isDetailSelected = Boolean(
    (node.endKey && selection?.kind === 'end' && selection.endKey === node.endKey) ||
      (node.cornerId && selection?.kind === 'seam' && selection.cornerId === node.cornerId)
  );

  const meshMaterials = isDetailSelected
    ? detailSelectedMaterials
    : isPieceSelected
      ? pieceSelectedMaterials
      : activeMaterials;

  const isDragEnd = Boolean(canDragEnd && node.endKey && node.endKey === draggableEndKey);

  return (
    <group
      name={node.id}
      position={node.pivotM}
      rotation={[0, node.staticRotYRad ?? 0, 0]}
    >
      <group ref={(el) => onRegisterHinge(node.id, el, node)}>
        <group position={node.childOffsetM ?? [0, 0, 0]}>
          {node.geometry && (
            <mesh
              geometry={node.geometry}
              material={meshMaterials}
              castShadow
              receiveShadow
              onPointerDown={
                isDragEnd && node.endKey
                  ? (e) => onEndPointerDown(e, node.endKey!)
                  : undefined
              }
              onClick={(e) => onClickTarget(e, target)}
              onDoubleClick={(e) => onDoubleClickTarget(e, target)}
              onPointerUp={(e) => onContextTarget(e, target)}
            />
          )}
          {node.edgesGeometry && (
            <lineSegments geometry={node.edgesGeometry} material={baseEdgeMaterial} />
          )}
          {showFaceLabels && node.faceLabel && (
            <InnerFaceDecal
              label={node.faceLabel}
              wall={node.wall}
              selected={isPieceSelected}
              onClickTarget={onClickTarget}
              onDoubleClickTarget={onDoubleClickTarget}
              onContextTarget={onContextTarget}
            />
          )}
          {node.children.map((child) => (
            <ReducerHingeBranch
              key={child.id}
              node={child}
              partCode={partCode}
              selection={selection}
              isPieceSelected={isPieceSelected}
              showFaceLabels={showFaceLabels}
              draggableEndKey={draggableEndKey}
              canDragEnd={canDragEnd}
              activeMaterials={activeMaterials}
              pieceSelectedMaterials={pieceSelectedMaterials}
              detailSelectedMaterials={detailSelectedMaterials}
              baseEdgeMaterial={baseEdgeMaterial}
              onRegisterHinge={onRegisterHinge}
              onClickTarget={onClickTarget}
              onDoubleClickTarget={onDoubleClickTarget}
              onContextTarget={onContextTarget}
              onEndPointerDown={onEndPointerDown}
            />
          ))}
        </group>
      </group>
    </group>
  );
}

interface EndDragHandleGizmoProps {
  endKey: 'c1' | 'c2';
  widthMm: number;
  heightMm: number;
  centerXMm: number;
  centerYMm: number;
  zPlaneMm: number;
  isDragging: boolean;
  onPointerDown: (e: ThreeEvent<PointerEvent>, endKey: 'c1' | 'c2') => void;
  onClickEnd: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickEnd: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextEnd: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
}

/**
 * Intuitive 4-way drag handle centered in the active draggable end opening (Kết nối 2 default, or Kết nối 1 if selected).
 * Lets the user click-and-drag directly parallel to the flange plane to smoothly morph across all 5 reducer forms!
 */
function EndDragHandleGizmo({
  endKey,
  widthMm,
  heightMm,
  centerXMm,
  centerYMm,
  zPlaneMm,
  isDragging,
  onPointerDown,
  onClickEnd,
  onDoubleClickEnd,
  onContextEnd,
}: EndDragHandleGizmoProps) {
  const [hovered, setHovered] = useState(false);
  const { gl } = useThree();

  useEffect(() => {
    const canvasEl = gl.domElement;
    if (isDragging) {
      canvasEl.style.setProperty('cursor', 'grabbing');
    } else if (hovered) {
      canvasEl.style.setProperty('cursor', 'grab');
    } else {
      canvasEl.style.removeProperty('cursor');
    }
    return () => {
      canvasEl.style.removeProperty('cursor');
    };
  }, [hovered, isDragging, gl]);

  const minDim = Math.min(widthMm, heightMm);
  const outerR = Math.max(24, Math.min(44, minDim * 0.16)) * MM_TO_M;
  const innerR = outerR * 0.62;
  const armLen = outerR * 1.45;
  const armThick = outerR * 0.14;
  const arrowSize = outerR * 0.34;
  const endSign = endKey === 'c1' ? 1 : -1;
  const zOffset = (zPlaneMm + endSign * 6) * MM_TO_M;
  const color = isDragging ? '#38bdf8' : hovered ? '#7dd3fc' : '#0ea5e9';
  const opacity = isDragging ? 0.96 : hovered ? 0.9 : 0.62;
  const target: NonNullable<SelectionTarget> = { kind: 'end', endKey };

  // Subtle dashed outer guide rectangle tracing the draggable opening
  const hw = (widthMm * 0.5) * MM_TO_M;
  const hh = (heightMm * 0.5) * MM_TO_M;
  const frameGeom = useMemo(() => {
    const pts = [
      new THREE.Vector3(-hw, -hh, 0),
      new THREE.Vector3(hw, -hh, 0),
      new THREE.Vector3(hw, -hh, 0),
      new THREE.Vector3(hw, hh, 0),
      new THREE.Vector3(hw, hh, 0),
      new THREE.Vector3(-hw, hh, 0),
      new THREE.Vector3(-hw, hh, 0),
      new THREE.Vector3(-hw, -hh, 0),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [hw, hh]);
  useEffect(() => () => frameGeom.dispose(), [frameGeom]);

  return (
    <group
      name={`drag-gizmo-${endKey}`}
      position={[centerXMm * MM_TO_M, centerYMm * MM_TO_M, zOffset]}
    >
      {/* Opening highlight frame when hovered or actively dragging */}
      {(hovered || isDragging) && (
        <lineSegments geometry={frameGeom}>
          <lineBasicMaterial color={color} transparent opacity={isDragging ? 0.9 : 0.55} />
        </lineSegments>
      )}

      {/* Interactive 4-way center move disc */}
      <group
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
        onPointerDown={(e) => onPointerDown(e, endKey)}
        onClick={(e) => onClickEnd(e, target)}
        onDoubleClick={(e) => onDoubleClickEnd(e, target)}
        onPointerUp={(e) => onContextEnd(e, target)}
      >
        {/* Invisible larger hit disc for effortless grabbing */}
        <mesh>
          <circleGeometry args={[armLen * 1.15, 24]} />
          <meshBasicMaterial transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>

        {/* Ring */}
        <mesh>
          <ringGeometry args={[innerR, outerR, 32]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={opacity}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>

        {/* Center dot */}
        <mesh>
          <circleGeometry args={[outerR * 0.24, 16]} />
          <meshBasicMaterial
            color="#e0f2fe"
            transparent
            opacity={opacity}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>

        {/* 4 directional arrows (+X, -X, +Y, -Y) */}
        {[
          { rot: 0, x: armLen, y: 0 },
          { rot: Math.PI, x: -armLen, y: 0 },
          { rot: Math.PI / 2, x: 0, y: armLen },
          { rot: -Math.PI / 2, x: 0, y: -armLen },
        ].map((dir, i) => (
          <group key={i} rotation={[0, 0, dir.rot]}>
            <mesh position={[outerR + (armLen - outerR) * 0.45, 0, 0]}>
              <planeGeometry args={[armLen - outerR, armThick]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={opacity}
                side={THREE.DoubleSide}
                depthTest={false}
              />
            </mesh>
            <mesh position={[armLen + arrowSize * 0.35, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
              <circleGeometry args={[arrowSize, 3]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={opacity}
                side={THREE.DoubleSide}
                depthTest={false}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/** Glowing 3D snap guide lines displayed while dragging when magnetically locked onto Cân or Phẳng mặt */
function DragSnapGuides3D({
  config,
  snap,
}: {
  config: ReducerConfig;
  snap: ReducerSnapResult | null;
}) {
  const guides = useMemo(() => {
    if (!snap) return null;
    const halfL = config.L * 0.5 * MM_TO_M;
    const padZ = 0.08;
    const out: { key: string; color: string; geom: THREE.BufferGeometry }[] = [];

    // Concentric centerline guide
    if (snap.snappedConcentricX && snap.snappedConcentricY) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, -halfL - padZ),
        new THREE.Vector3(0, 0, halfL + padZ),
      ]);
      out.push({ key: 'center-axis', color: '#38bdf8', geom: g });
    }

    // Flat wall plane guides
    for (const w of snap.snappedFlatWalls) {
      let pts: THREE.Vector3[] = [];
      if (w === 'top') {
        const y = (config.B * 0.5 + 1.5) * MM_TO_M;
        const x1 = (config.A * 0.5) * MM_TO_M;
        const x2L = (config.offsetX - config.C * 0.5) * MM_TO_M;
        const x2R = (config.offsetX + config.C * 0.5) * MM_TO_M;
        pts = [
          new THREE.Vector3(-x1, y, halfL), new THREE.Vector3(x1, y, halfL),
          new THREE.Vector3(x1, y, halfL), new THREE.Vector3(x2R, y, -halfL),
          new THREE.Vector3(x2R, y, -halfL), new THREE.Vector3(x2L, y, -halfL),
          new THREE.Vector3(x2L, y, -halfL), new THREE.Vector3(-x1, y, halfL),
        ];
      } else if (w === 'bottom') {
        const y = (-config.B * 0.5 - 1.5) * MM_TO_M;
        const x1 = (config.A * 0.5) * MM_TO_M;
        const x2L = (config.offsetX - config.C * 0.5) * MM_TO_M;
        const x2R = (config.offsetX + config.C * 0.5) * MM_TO_M;
        pts = [
          new THREE.Vector3(-x1, y, halfL), new THREE.Vector3(x1, y, halfL),
          new THREE.Vector3(x1, y, halfL), new THREE.Vector3(x2R, y, -halfL),
          new THREE.Vector3(x2R, y, -halfL), new THREE.Vector3(x2L, y, -halfL),
          new THREE.Vector3(x2L, y, -halfL), new THREE.Vector3(-x1, y, halfL),
        ];
      } else if (w === 'left') {
        const x = (-config.A * 0.5 - 1.5) * MM_TO_M;
        const y1 = (config.B * 0.5) * MM_TO_M;
        const y2B = (config.offsetY - config.D * 0.5) * MM_TO_M;
        const y2T = (config.offsetY + config.D * 0.5) * MM_TO_M;
        pts = [
          new THREE.Vector3(x, -y1, halfL), new THREE.Vector3(x, y1, halfL),
          new THREE.Vector3(x, y1, halfL), new THREE.Vector3(x, y2T, -halfL),
          new THREE.Vector3(x, y2T, -halfL), new THREE.Vector3(x, y2B, -halfL),
          new THREE.Vector3(x, y2B, -halfL), new THREE.Vector3(x, -y1, halfL),
        ];
      } else if (w === 'right') {
        const x = (config.A * 0.5 + 1.5) * MM_TO_M;
        const y1 = (config.B * 0.5) * MM_TO_M;
        const y2B = (config.offsetY - config.D * 0.5) * MM_TO_M;
        const y2T = (config.offsetY + config.D * 0.5) * MM_TO_M;
        pts = [
          new THREE.Vector3(x, -y1, halfL), new THREE.Vector3(x, y1, halfL),
          new THREE.Vector3(x, y1, halfL), new THREE.Vector3(x, y2T, -halfL),
          new THREE.Vector3(x, y2T, -halfL), new THREE.Vector3(x, y2B, -halfL),
          new THREE.Vector3(x, y2B, -halfL), new THREE.Vector3(x, -y1, halfL),
        ];
      }
      if (pts.length > 0) {
        out.push({
          key: `flat-${w}`,
          color: '#34d399',
          geom: new THREE.BufferGeometry().setFromPoints(pts),
        });
      }
    }
    return out;
  }, [config.A, config.B, config.C, config.D, config.L, config.offsetX, config.offsetY, snap]);

  useEffect(() => {
    return () => {
      guides?.forEach((g) => g.geom.dispose());
    };
  }, [guides]);

  if (!guides || guides.length === 0) return null;
  return (
    <group name="reducer-snap-guides">
      {guides.map((g) => (
        <lineSegments key={g.key} geometry={g.geom}>
          <lineBasicMaterial color={g.color} transparent opacity={0.95} depthTest={false} />
        </lineSegments>
      ))}
    </group>
  );
}

export interface ReducerAssemblyProps {
  config: ReducerConfig;
  ribPitchMm: number;
  selection: SelectionTarget;
  flangeDragEnabled: boolean;
  dragSnapStep: 10 | 20 | 50 | 0;
  onDragEndOffset: (offsetX: number, offsetY: number) => void;
  onSelectTarget: (target: SelectionTarget) => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
}

export function ReducerAssembly({
  config,
  ribPitchMm,
  selection,
  flangeDragEnabled,
  dragSnapStep,
  onDragEndOffset,
  onSelectTarget,
  onOpenInspector,
}: ReducerAssemblyProps) {
  const contextMenuHandler = useSceneContextMenu();
  const setOrbitLocked = useSceneOrbitLock();
  const setDragTooltip = useSceneDragTooltip();
  const { camera, gl } = useThree();

  const [isDraggingEnd, setIsDraggingEnd] = useState(false);
  const [liveSnap, setLiveSnap] = useState<ReducerSnapResult | null>(null);

  const configRef = useRef<ReducerConfig>(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const flangeDragEnabledRef = useRef(flangeDragEnabled);
  useEffect(() => {
    flangeDragEnabledRef.current = flangeDragEnabled;
  }, [flangeDragEnabled]);

  const dragSnapStepRef = useRef(dragSnapStep);
  useEffect(() => {
    dragSnapStepRef.current = dragSnapStep;
  }, [dragSnapStep]);

  const suppressClickUntilRef = useRef<number>(0);

  // Materials (reused from core PBR galvanized/inox/technical materials)
  const materialSet = useMemo(() => createDuctMaterialSet(), []);
  useEffect(() => () => materialSet.dispose(), [materialSet]);

  const activeMaterials = useMemo(() => {
    if (config.materialMode === 'technical') return materialSet.technicalMaterials;
    return config.sheetMaterial === 'inox'
      ? materialSet.inoxMaterials
      : materialSet.galvanizedMaterials;
  }, [config.materialMode, config.sheetMaterial, materialSet]);

  const pieceSelectedMaterials = useMemo(
    () => activeMaterials.map((m) => cloneMaterialWithSelectionGlow(m, '#38bdf8', 0.24)),
    [activeMaterials]
  );
  const detailSelectedMaterials = useMemo(
    () => activeMaterials.map((m) => cloneMaterialWithSelectionGlow(m, '#38bdf8', 0.44)),
    [activeMaterials]
  );
  const endCapMaterials = useMemo(() => activeMaterials.map((m) => m.clone()), [activeMaterials]);
  const endCapSelectedMaterials = useMemo(
    () => endCapMaterials.map((m) => cloneMaterialWithSelectionGlow(m, '#38bdf8', 0.26)),
    [endCapMaterials]
  );
  const bracketSelectedMat = useMemo(
    () =>
      cloneMaterialWithSelectionGlow(
        config.materialMode === 'technical'
          ? materialSet.bracketTechnical
          : materialSet.bracketRealistic,
        '#38bdf8',
        0.42
      ),
    [config.materialMode, materialSet]
  );
  const flangeSelectedMat = useMemo(
    () =>
      cloneMaterialWithSelectionGlow(
        config.materialMode === 'technical'
          ? materialSet.structuralFlangeTechnical
          : materialSet.structuralFlangeRealistic,
        '#38bdf8',
        0.42
      ),
    [config.materialMode, materialSet]
  );
  const lcctSelectedMat = useMemo(
    () =>
      cloneMaterialWithSelectionGlow(
        config.materialMode === 'technical'
          ? materialSet.lcctFrameTechnical
          : materialSet.lcctFrameRealistic,
        '#38bdf8',
        0.42
      ),
    [config.materialMode, materialSet]
  );

  useEffect(() => {
    return () => {
      pieceSelectedMaterials.forEach((m) => m.dispose());
      detailSelectedMaterials.forEach((m) => m.dispose());
      endCapMaterials.forEach((m) => m.dispose());
      endCapSelectedMaterials.forEach((m) => m.dispose());
      bracketSelectedMat.dispose();
      flangeSelectedMat.dispose();
      lcctSelectedMat.dispose();
    };
  }, [
    pieceSelectedMaterials,
    detailSelectedMaterials,
    endCapMaterials,
    endCapSelectedMaterials,
    bracketSelectedMat,
    flangeSelectedMat,
    lcctSelectedMat,
  ]);

  const baseEdgeOpacity = config.materialMode === 'technical' ? 0.65 : 0.42;
  const baseEdgeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: config.materialMode === 'technical' ? '#0f172a' : '#263448',
        transparent: true,
        opacity: baseEdgeOpacity,
      }),
    [config.materialMode, baseEdgeOpacity]
  );
  const accessoryEdgeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: config.materialMode === 'technical' ? '#0f172a' : '#263448',
        transparent: true,
        opacity: baseEdgeOpacity,
      }),
    [config.materialMode, baseEdgeOpacity]
  );
  useEffect(() => {
    return () => {
      baseEdgeMaterial.dispose();
      accessoryEdgeMaterial.dispose();
    };
  }, [baseEdgeMaterial, accessoryEdgeMaterial]);

  // Build static 3D rig ONLY when structural parameters change (ZERO rebuilds during explode / unfold / seamState!)
  const structuralKey = useMemo(
    () =>
      JSON.stringify({
        A: config.A,
        B: config.B,
        C: config.C,
        D: config.D,
        L: config.L,
        ox: config.offsetX,
        oy: config.offsetY,
        t: config.thickness,
        as: config.autoSplit,
        sm: config.splitMode,
        gs: config.globalSeamType,
        wo: config.weldOverlapWidth,
        sw: config.swapSeamRoles,
        so: config.seamOverrides,
        c1: config.c1,
        c2: config.c2,
        sq: config.squareTransitions,
        ribs: config.stiffenerRibs,
        rp: ribPitchMm,
      }),
    [
      config.A,
      config.B,
      config.C,
      config.D,
      config.L,
      config.offsetX,
      config.offsetY,
      config.thickness,
      config.autoSplit,
      config.splitMode,
      config.globalSeamType,
      config.weldOverlapWidth,
      config.swapSeamRoles,
      config.seamOverrides,
      config.c1,
      config.c2,
      config.squareTransitions,
      config.stiffenerRibs,
      ribPitchMm,
    ]
  );

  const rig = useMemo(() => {
    void structuralKey;
    return buildUnfoldableReducerRig(config, ribPitchMm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structuralKey]);

  useEffect(() => () => disposeUnfoldableReducerRig(rig), [rig]);

  // Mutable animation & DOM-ref registries for locked 60fps updates
  const pieceRootMapRef = useRef(new Map<string, THREE.Group>());
  const hingeMapRef = useRef(
    new Map<string, { group: THREE.Group; node: ReducerHingeNode; pieceId: string }>()
  );
  const accessoryMapRef = useRef(new Map<string, THREE.Group>());
  const weldGroupRef = useRef<THREE.Group | null>(null);

  const animRef = useRef({
    seamLock: config.seamState === 'seamed' ? 1 : 0,
    explode: config.explode / 100,
    unfold: config.unfoldProgress / 100,
  });
  const targetsRef = useRef({
    seamLock: config.seamState === 'seamed' ? 1 : 0,
    explode: config.explode / 100,
    unfold: config.unfoldProgress / 100,
  });
  useEffect(() => {
    targetsRef.current = {
      seamLock: config.seamState === 'seamed' ? 1 : 0,
      explode: config.explode / 100,
      unfold: config.unfoldProgress / 100,
    };
  }, [config.seamState, config.explode, config.unfoldProgress]);

  const extraFadeMaterials = useMemo(
    () => [bracketSelectedMat, flangeSelectedMat, lcctSelectedMat, ...endCapSelectedMaterials],
    [bracketSelectedMat, flangeSelectedMat, lcctSelectedMat, endCapSelectedMaterials]
  );

  useLayoutEffect(() => {
    applyReducerRigTransforms(
      rig,
      materialSet,
      endCapMaterials,
      extraFadeMaterials,
      accessoryEdgeMaterial,
      baseEdgeOpacity,
      animRef.current.seamLock,
      animRef.current.explode,
      animRef.current.unfold,
      pieceRootMapRef.current,
      hingeMapRef.current,
      accessoryMapRef.current,
      weldGroupRef.current
    );
  }, [rig, materialSet, endCapMaterials, extraFadeMaterials, accessoryEdgeMaterial, baseEdgeOpacity]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const speed = Math.min(1, dt * 12);
    const a = animRef.current;
    const t = targetsRef.current;
    const changed =
      Math.abs(a.seamLock - t.seamLock) > 1e-4 ||
      Math.abs(a.explode - t.explode) > 1e-4 ||
      Math.abs(a.unfold - t.unfold) > 1e-4;
    if (!changed) return;

    a.seamLock += (t.seamLock - a.seamLock) * speed;
    a.explode += (t.explode - a.explode) * speed;
    a.unfold += (t.unfold - a.unfold) * speed;
    if (Math.abs(a.seamLock - t.seamLock) < 1e-4) a.seamLock = t.seamLock;
    if (Math.abs(a.explode - t.explode) < 1e-4) a.explode = t.explode;
    if (Math.abs(a.unfold - t.unfold) < 1e-4) a.unfold = t.unfold;

    applyReducerRigTransforms(
      rig,
      materialSet,
      endCapMaterials,
      extraFadeMaterials,
      accessoryEdgeMaterial,
      baseEdgeOpacity,
      a.seamLock,
      a.explode,
      a.unfold,
      pieceRootMapRef.current,
      hingeMapRef.current,
      accessoryMapRef.current,
      weldGroupRef.current
    );
  });

  // Pointer handlers (single click select, double click inspector, stationary right-click context menu)
  const handleClickTarget = useCallback(
    (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => {
      e.stopPropagation();
      if (performance.now() < suppressClickUntilRef.current) return;
      onSelectTarget(target);
    },
    [onSelectTarget]
  );

  const handleDoubleClickTarget = useCallback(
    (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => {
      e.stopPropagation();
      if (performance.now() < suppressClickUntilRef.current) return;
      onOpenInspector(target);
    },
    [onOpenInspector]
  );

  const handleContextTarget = useCallback(
    (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => {
      contextMenuHandler(e, target);
    },
    [contextMenuHandler]
  );

  // Direct 3D dragging of Kết nối 2 (or selected Kết nối 1) parallel to flange XY plane with magnetic snap
  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcRef = useRef(new THREE.Vector2());
  const dragPlaneRef = useRef(new THREE.Plane());
  const hitPtRef = useRef(new THREE.Vector3());

  const handleEndPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>, endKey: 'c1' | 'c2') => {
      if (!flangeDragEnabledRef.current) return;
      if (e.nativeEvent.button !== 0) return;
      const cur = configRef.current;
      if (cur.explode > 2 || cur.unfoldProgress > 2) return;
      e.stopPropagation();

      const endZM = (endKey === 'c1' ? cur.L * 0.5 : -cur.L * 0.5) * MM_TO_M;
      dragPlaneRef.current.set(new THREE.Vector3(0, 0, 1), -endZM);

      const getPlaneIntersection = (clientX: number, clientY: number): THREE.Vector3 | null => {
        const rect = gl.domElement.getBoundingClientRect();
        ndcRef.current.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        raycasterRef.current.setFromCamera(ndcRef.current, camera);
        const res = raycasterRef.current.ray.intersectPlane(dragPlaneRef.current, hitPtRef.current);
        return res ? res.clone() : null;
      };

      const startHit = getPlaneIntersection(e.nativeEvent.clientX, e.nativeEvent.clientY);
      if (!startHit) return;

      const startClientX = e.nativeEvent.clientX;
      const startClientY = e.nativeEvent.clientY;
      const startOX = cur.offsetX;
      const startOY = cur.offsetY;
      let moved = false;
      let lastOX = startOX;
      let lastOY = startOY;

      setOrbitLocked(true);

      const onMove = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 4) {
          return;
        }
        if (!moved) {
          moved = true;
          setIsDraggingEnd(true);
        }
        const curHit = getPlaneIntersection(ev.clientX, ev.clientY);
        if (!curHit) return;

        const dxMm = (curHit.x - startHit.x) / MM_TO_M;
        const dyMm = (curHit.y - startHit.y) / MM_TO_M;
        const rawOX = endKey === 'c2' ? startOX + dxMm : startOX - dxMm;
        const rawOY = endKey === 'c2' ? startOY + dyMm : startOY - dyMm;

        const snap = computeReducerDragSnap(rawOX, rawOY, configRef.current, dragSnapStepRef.current);
        setLiveSnap(snap);
        setDragTooltip({ x: ev.clientX, y: ev.clientY, text: snap.tooltipText });

        if (Math.abs(snap.offsetX - lastOX) > 0.05 || Math.abs(snap.offsetY - lastOY) > 0.05) {
          lastOX = snap.offsetX;
          lastOY = snap.offsetY;
          onDragEndOffset(snap.offsetX, snap.offsetY);
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        setOrbitLocked(false);
        setDragTooltip(null);
        setIsDraggingEnd(false);
        setLiveSnap(null);
        if (moved) {
          suppressClickUntilRef.current = performance.now() + 180;
        }
      };

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
    },
    [camera, gl, onDragEndOffset, setDragTooltip, setOrbitLocked]
  );

  const registerHingeForPiece = useCallback(
    (pieceId: string) =>
      (id: string, group: THREE.Group | null, node: ReducerHingeNode) => {
        if (group) {
          hingeMapRef.current.set(id, { group, node, pieceId });
        } else {
          hingeMapRef.current.delete(id);
        }
      },
    []
  );

  const weldMat =
    config.materialMode === 'technical'
      ? materialSet.weldBeadTechnical
      : config.sheetMaterial === 'inox'
        ? materialSet.weldBeadInox
        : materialSet.weldBeadGalvanized;

  const getAccessoryMaterial = (kind: AccessoryKind, isSelected: boolean) => {
    const isTech = config.materialMode === 'technical';
    if (kind === 'end_cap') return isSelected ? endCapSelectedMaterials : endCapMaterials;
    if (kind === 'bracket') {
      return isSelected
        ? bracketSelectedMat
        : isTech
          ? materialSet.bracketTechnical
          : materialSet.bracketRealistic;
    }
    if (kind === 'structural_flange') {
      return isSelected
        ? flangeSelectedMat
        : isTech
          ? materialSet.structuralFlangeTechnical
          : materialSet.structuralFlangeRealistic;
    }
    if (kind === 'lcct_frame') {
      return isSelected
        ? lcctSelectedMat
        : isTech
          ? materialSet.lcctFrameTechnical
          : materialSet.lcctFrameRealistic;
    }
    return isTech ? materialSet.lcctWireMeshTechnical : materialSet.lcctWireMeshRealistic;
  };

  const draggableEndKey: 'c1' | 'c2' =
    selection?.kind === 'end' && selection.endKey === 'c1' ? 'c1' : 'c2';
  const canDragEnd = flangeDragEnabled && config.explode < 2 && config.unfoldProgress < 2;

  return (
    <group name="reducer-assembly-root">
      {/* 1. Articulated 60fps Sheet-Metal Reducer Pieces (2 / 3 / 4 mảnh) */}
      {rig.pieces.map((piece) => {
        const isPieceSelected =
          selection?.kind === 'piece' && selection.partCode === piece.partCode;
        return (
          <group
            key={piece.id}
            name={`piece-${piece.partCode}`}
            ref={(el) => {
              if (el) pieceRootMapRef.current.set(piece.id, el);
              else pieceRootMapRef.current.delete(piece.id);
            }}
          >
            <ReducerHingeBranch
              node={piece.rootNode}
              partCode={piece.partCode}
              selection={selection}
              isPieceSelected={isPieceSelected}
              showFaceLabels={config.showFaceLabels}
              draggableEndKey={draggableEndKey}
              canDragEnd={canDragEnd}
              activeMaterials={activeMaterials}
              pieceSelectedMaterials={pieceSelectedMaterials}
              detailSelectedMaterials={detailSelectedMaterials}
              baseEdgeMaterial={baseEdgeMaterial}
              onRegisterHinge={registerHingeForPiece(piece.id)}
              onClickTarget={handleClickTarget}
              onDoubleClickTarget={handleDoubleClickTarget}
              onContextTarget={handleContextTarget}
              onEndPointerDown={handleEndPointerDown}
            />
          </group>
        );
      })}

      {/* 2. Detached Core End Accessories (4 Ke góc TDC, Bích V/U, Khung LCCT, Mảnh bịt rời) */}
      {rig.accessories.map((acc) => {
        const target: NonNullable<SelectionTarget> =
          acc.kind === 'end_cap' && acc.partCode
            ? { kind: 'piece', partCode: acc.partCode }
            : { kind: 'end', endKey: acc.endKey ?? 'c1' };
        const isSelected = Boolean(
          (acc.kind === 'end_cap' &&
            acc.partCode &&
            selection?.kind === 'piece' &&
            selection.partCode === acc.partCode) ||
            (acc.kind !== 'end_cap' &&
              acc.endKey &&
              selection?.kind === 'end' &&
              selection.endKey === acc.endKey)
        );
        const isDragEnd = Boolean(canDragEnd && acc.endKey && acc.endKey === draggableEndKey);

        return (
          <group
            key={acc.id}
            name={acc.partCode ? `piece-${acc.partCode}` : acc.id}
            ref={(el) => {
              if (el) accessoryMapRef.current.set(acc.id, el);
              else accessoryMapRef.current.delete(acc.id);
            }}
          >
            <mesh
              geometry={acc.geometry}
              material={getAccessoryMaterial(acc.kind, isSelected)}
              castShadow={acc.kind !== 'lcct_mesh'}
              receiveShadow={acc.kind !== 'lcct_mesh'}
              onPointerDown={
                isDragEnd && acc.endKey
                  ? (e) => handleEndPointerDown(e, acc.endKey!)
                  : undefined
              }
              onClick={(e) => handleClickTarget(e, target)}
              onDoubleClick={(e) => handleDoubleClickTarget(e, target)}
              onPointerUp={(e) => handleContextTarget(e, target)}
            />
            {acc.edgesGeometry && (
              <lineSegments geometry={acc.edgesGeometry} material={accessoryEdgeMaterial} />
            )}
            {config.showFaceLabels &&
              acc.faceLabels?.map((lbl) => (
                <InnerFaceDecal
                  key={lbl.id}
                  label={lbl}
                  selected={isSelected}
                  onClickTarget={handleClickTarget}
                  onDoubleClickTarget={handleDoubleClickTarget}
                  onContextTarget={handleContextTarget}
                />
              ))}
          </group>
        );
      })}

      {/* 3. Welded Corner Beads (Hàn chập / Hàn đấu đầu) */}
      <group ref={weldGroupRef} name="reducer-weld-beads">
        {rig.weldBeads.map((wb) => (
          <mesh
            key={wb.id}
            geometry={wb.geometry}
            material={weldMat}
            onClick={(e) => handleClickTarget(e, { kind: 'seam', cornerId: wb.cornerId })}
            onDoubleClick={(e) =>
              handleDoubleClickTarget(e, { kind: 'seam', cornerId: wb.cornerId })
            }
            onPointerUp={(e) => handleContextTarget(e, { kind: 'seam', cornerId: wb.cornerId })}
          />
        ))}
      </group>

      {/* 4. Direct 3D End-Drag Handle Gizmo & Magnetic Snap Guides */}
      {canDragEnd && (
        <EndDragHandleGizmo
          endKey={draggableEndKey}
          widthMm={draggableEndKey === 'c1' ? config.A : config.C}
          heightMm={draggableEndKey === 'c1' ? config.B : config.D}
          centerXMm={draggableEndKey === 'c1' ? 0 : config.offsetX}
          centerYMm={draggableEndKey === 'c1' ? 0 : config.offsetY}
          zPlaneMm={draggableEndKey === 'c1' ? config.L * 0.5 : -config.L * 0.5}
          isDragging={isDraggingEnd}
          onPointerDown={handleEndPointerDown}
          onClickEnd={handleClickTarget}
          onDoubleClickEnd={handleDoubleClickTarget}
          onContextEnd={handleContextTarget}
        />
      )}

      {isDraggingEnd && <DragSnapGuides3D config={config} snap={liveSnap} />}
    </group>
  );
}
