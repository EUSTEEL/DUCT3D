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
import type { FaceId, SelectionTarget } from '../../core/types/duct';
import type {
  BuiltFeatureAnimatedPart,
  FeatureMeshMaterialKind,
} from '../../addons/face-features/accessories3D';
import {
  computeDraggedFeaturePatch,
  getFeatureCategory,
  resolveFaceFeature,
} from '../../addons/face-features/rules';
import type { FaceFeatureItem, FeatureDragSnapStep } from '../../addons/face-features/types';
import { FeatureRotateGizmo3D } from '../../addons/face-features/ui/FeatureRotateGizmo3D';
import {
  buildUnfoldableReducerRig,
  disposeUnfoldableReducerRig,
  evaluateReducerAccessoryRetract,
  evaluateReducerPieceRuntimePose,
  type ReducerHingeNode,
  type UnfoldableReducerRig,
} from './geometry3D';
import {
  createReducerFaceHostAdapter,
  toReducerFeatureBridgeConfig,
} from './reducerFeatureHost';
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

// Reusable scratch math objects for zero-GC 60fps animation frames
const _tmpAssemblyInv = new THREE.Matrix4();
const _tmpFaceLocal = new THREE.Matrix4();
const _tmpFacePos = new THREE.Vector3();
const _tmpFaceQuat = new THREE.Quaternion();
const _tmpFaceScale = new THREE.Vector3();
const _tmpOutNormal = new THREE.Vector3();

function applyReducerRigTransforms(
  rig: UnfoldableReducerRig,
  materialSet: DuctMaterialSet,
  endCapMaterials: THREE.MeshStandardMaterial[],
  extraFadeMaterials: THREE.MeshStandardMaterial[],
  collarFadeMaterials: THREE.MeshStandardMaterial[],
  accessoryEdgeMaterial: THREE.LineBasicMaterial,
  collarEdgeMaterial: THREE.LineBasicMaterial,
  baseEdgeOpacity: number,
  seamLock: number,
  explodeRatio: number,
  unfoldRatio: number,
  assemblyRoot: THREE.Group | null,
  pieceRootMap: Map<string, THREE.Group>,
  hingeMap: Map<string, { group: THREE.Group; node: ReducerHingeNode; pieceId: string }>,
  regionGroupMap: Map<string, THREE.Group>,
  accessoryMap: Map<string, THREE.Group>,
  collarMap: Map<string, THREE.Group>,
  animatedPartMap: Map<string, { group: THREE.Group; part: BuiltFeatureAnimatedPart }>,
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

  // Phase 8 face-mounted attachments & bent-end tie rods:
  // - Mở phôi 3D: fade out rapidly 1 -> 0 in 0% -> 8% and HIDE completely so flat blank stays 100% clean!
  // - Tách mảnh: face attachments follow live host planar panel (body or Mặt chuyển vuông collar) & slide along live normal;
  //   Tyren (`stayFixedInDuctFrame: true`) stays anchored in folded duct frame exposing the 5–10 cm bent ends & nuts!
  const collarFadeProgress = Math.min(1, Math.max(0, unfoldRatio / 0.08));
  const collarVisible = unfoldRatio < 0.08;
  const collarOpacity = 1 - collarFadeProgress;
  const collarTranslucent = collarFadeProgress > 0.005;

  let hasLiveAssemblyInv = false;
  if (collarVisible && rig.collars.length > 0 && assemblyRoot) {
    assemblyRoot.updateMatrixWorld(true);
    _tmpAssemblyInv.copy(assemblyRoot.matrixWorld).invert();
    hasLiveAssemblyInv = true;
  }

  for (const collar of rig.collars) {
    const grp = collarMap.get(collar.id);
    if (!grp) continue;
    grp.visible = collarVisible;
    if (!collarVisible) continue;

    const slideM = explodeRatio * collar.explodeOutwardMm * MM_TO_M;
    const hostRegGrp =
      hasLiveAssemblyInv && !collar.stayFixedInDuctFrame && collar.hostRegionKey
        ? regionGroupMap.get(collar.hostRegionKey)
        : undefined;

    if (hostRegGrp) {
      _tmpFaceLocal.copy(_tmpAssemblyInv).multiply(hostRegGrp.matrixWorld);
      _tmpFaceLocal.decompose(_tmpFacePos, _tmpFaceQuat, _tmpFaceScale);
      // Sub-panel local -Y is ALWAYS outward normal!
      _tmpOutNormal.set(0, -1, 0).applyQuaternion(_tmpFaceQuat).normalize();
      grp.position.copy(_tmpFacePos).addScaledVector(_tmpOutNormal, slideM);
      grp.quaternion.copy(_tmpFaceQuat);
      continue;
    }

    let hostDzM = 0;
    if (!collar.stayFixedInDuctFrame && (collar.face === 'cap_c1' || collar.face === 'cap_c2')) {
      const endKey = collar.face === 'cap_c1' ? 'c1' : 'c2';
      const capAcc = rig.accessories.find((a) => a.kind === 'end_cap' && a.endKey === endKey);
      if (capAcc?.kinematics) {
        const k = capAcc.kinematics;
        const capAx = (1 - seamLock) * k.unseamedAxialMm + explodeRatio * k.explodeAxialMm;
        hostDzM = k.endSign * capAx * MM_TO_M;
      }
    }

    grp.position.set(
      collar.basePositionM[0] + collar.outwardNormalWorld[0] * slideM,
      collar.basePositionM[1] + collar.outwardNormalWorld[1] * slideM,
      collar.basePositionM[2] + hostDzM + collar.outwardNormalWorld[2] * slideM
    );
    grp.quaternion.set(
      collar.baseQuaternion[0],
      collar.baseQuaternion[1],
      collar.baseQuaternion[2],
      collar.baseQuaternion[3]
    );
  }

  // 60fps articulated sub-parts driven by Tách mảnh (Nắp thăm +115 mm lift, Cửa thăm 0° -> 90° hinge)
  animatedPartMap.forEach(({ group, part }) => {
    const tx = (part.retractTranslateLocalMm?.[0] ?? 0) * explodeRatio * MM_TO_M;
    const ty = (part.retractTranslateLocalMm?.[1] ?? 0) * explodeRatio * MM_TO_M;
    const tz = (part.retractTranslateLocalMm?.[2] ?? 0) * explodeRatio * MM_TO_M;
    group.position.set(
      part.pivotLocalM[0] + tx,
      part.pivotLocalM[1] + ty,
      part.pivotLocalM[2] + tz
    );
    group.rotation.order = 'YXZ';
    const baseY = part.baseRotationYRad ?? 0;
    if (part.hingeAxis && part.hingeMaxAngleRad) {
      const ang = part.hingeMaxAngleRad * explodeRatio;
      group.rotation.set(
        part.hingeAxis === 'x' ? ang : 0,
        baseY,
        part.hingeAxis === 'z' ? ang : 0
      );
    } else {
      group.rotation.set(0, baseY, 0);
    }
  });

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

  for (const mat of collarFadeMaterials) {
    if (mat.transparent !== collarTranslucent) {
      mat.transparent = collarTranslucent;
      mat.depthWrite = !collarTranslucent;
      mat.needsUpdate = true;
    }
    mat.opacity = collarOpacity;
  }
  collarEdgeMaterial.opacity = baseEdgeOpacity * collarOpacity;

  if (weldGroup) {
    weldGroup.visible = seamLock > 0.85 && explodeRatio < 0.02 && unfoldRatio < 0.02;
  }
}

interface InnerFaceDecalProps {
  label: BuiltFaceLabel;
  face?: FaceId;
  selected: boolean;
  opacity?: number;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
}

function InnerFaceDecal({
  label,
  face,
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
    ...(face ? { face } : {}),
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
  holeHitMaterial: THREE.MeshBasicMaterial;
  holeHighlightMaterial: THREE.MeshBasicMaterial;
  onRegisterHinge: (id: string, group: THREE.Group | null, node: ReducerHingeNode) => void;
  onRegisterRegionGroup: (regionKey: string, group: THREE.Group | null) => void;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
  onEndPointerDown: (e: ThreeEvent<PointerEvent>, endKey: 'c1' | 'c2') => void;
  onFeaturePointerDown: (e: ThreeEvent<PointerEvent>, featureId: string) => void;
  onFeatureHover: (featureId: string | null) => void;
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
  holeHitMaterial,
  holeHighlightMaterial,
  onRegisterHinge,
  onRegisterRegionGroup,
  onClickTarget,
  onDoubleClickTarget,
  onContextTarget,
  onEndPointerDown,
  onFeaturePointerDown,
  onFeatureHover,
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
        <group
          position={node.childOffsetM ?? [0, 0, 0]}
          ref={
            node.hostRegionKey
              ? (el) => onRegisterRegionGroup(node.hostRegionKey!, el)
              : undefined
          }
        >
          {node.geometry && (
            <mesh
              geometry={node.geometry}
              material={meshMaterials}
              dispose={null}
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
            <lineSegments geometry={node.edgesGeometry} material={baseEdgeMaterial} dispose={null} />
          )}
          {showFaceLabels && node.faceLabel && (
            <InnerFaceDecal
              label={node.faceLabel}
              face={node.wall}
              selected={isPieceSelected}
              onClickTarget={onClickTarget}
              onDoubleClickTarget={onDoubleClickTarget}
              onContextTarget={onContextTarget}
            />
          )}
          {node.holeInteractives?.map((hi, idx) => {
            const featTarget: NonNullable<SelectionTarget> = {
              kind: 'feature',
              featureId: hi.featureId,
            };
            const isFeatSel =
              selection?.kind === 'feature' && selection.featureId === hi.featureId;
            return (
              <group key={`${node.id}-hole-${hi.featureId}-${idx}`} name={`hole-${hi.featureId}`}>
                <mesh
                  geometry={hi.hitGeometry}
                  material={holeHitMaterial}
                  dispose={null}
                  onPointerDown={(e) => onFeaturePointerDown(e, hi.featureId)}
                  onPointerOver={(e) => {
                    if (isFeatSel) {
                      e.stopPropagation();
                      onFeatureHover(hi.featureId);
                    }
                  }}
                  onPointerOut={() => {
                    if (isFeatSel) onFeatureHover(null);
                  }}
                  onClick={(e) => onClickTarget(e, featTarget)}
                  onDoubleClick={(e) => onDoubleClickTarget(e, featTarget)}
                  onPointerUp={(e) => onContextTarget(e, featTarget)}
                />
                {isFeatSel && (
                  <mesh
                    geometry={hi.highlightRimGeometry}
                    material={holeHighlightMaterial}
                    dispose={null}
                    renderOrder={5}
                  />
                )}
              </group>
            );
          })}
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
              holeHitMaterial={holeHitMaterial}
              holeHighlightMaterial={holeHighlightMaterial}
              onRegisterHinge={onRegisterHinge}
              onRegisterRegionGroup={onRegisterRegionGroup}
              onClickTarget={onClickTarget}
              onDoubleClickTarget={onDoubleClickTarget}
              onContextTarget={onContextTarget}
              onEndPointerDown={onEndPointerDown}
              onFeaturePointerDown={onFeaturePointerDown}
              onFeatureHover={onFeatureHover}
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

  const frameMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#0ea5e9',
        transparent: true,
        opacity: 0.55,
      }),
    []
  );
  useEffect(() => {
    frameMat.setValues({ color, opacity: isDragging ? 0.9 : 0.55 });
  }, [frameMat, color, isDragging]);
  useEffect(() => () => frameMat.dispose(), [frameMat]);

  return (
    <group
      name={`drag-gizmo-${endKey}`}
      position={[centerXMm * MM_TO_M, centerYMm * MM_TO_M, zOffset]}
    >
      {/* Opening highlight frame when hovered or actively dragging */}
      {(hovered || isDragging) && (
        <lineSegments geometry={frameGeom} material={frameMat} dispose={null} />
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
  const centerGuideMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.95,
        depthTest: false,
      }),
    []
  );
  const flatGuideMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#34d399',
        transparent: true,
        opacity: 0.95,
        depthTest: false,
      }),
    []
  );
  useEffect(() => () => centerGuideMat.dispose(), [centerGuideMat]);
  useEffect(() => () => flatGuideMat.dispose(), [flatGuideMat]);

  const guides = useMemo(() => {
    if (!snap) return null;
    const halfL = config.L * 0.5 * MM_TO_M;
    const padZ = 0.08;
    const out: { key: string; kind: 'center' | 'flat'; geom: THREE.BufferGeometry }[] = [];

    // Concentric centerline guide
    if (snap.snappedConcentricX && snap.snappedConcentricY) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, -halfL - padZ),
        new THREE.Vector3(0, 0, halfL + padZ),
      ]);
      out.push({ key: 'center-axis', kind: 'center', geom: g });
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
          kind: 'flat',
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
        <lineSegments
          key={g.key}
          geometry={g.geom}
          material={g.kind === 'center' ? centerGuideMat : flatGuideMat}
          dispose={null}
        />
      ))}
    </group>
  );
}

export interface ReducerAssemblyProps {
  config: ReducerConfig;
  ribPitchMm: number;
  selection: SelectionTarget;
  flangeDragEnabled: boolean;
  dragSnapStep: FeatureDragSnapStep;
  onDragEndOffset: (offsetX: number, offsetY: number) => void;
  onUpdateFaceFeature?: (featureId: string, patch: Partial<FaceFeatureItem>) => void;
  onFeatureDragLockedByFlange?: () => void;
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
  onUpdateFaceFeature,
  onFeatureDragLockedByFlange,
  onSelectTarget,
  onOpenInspector,
}: ReducerAssemblyProps) {
  const contextMenuHandler = useSceneContextMenu();
  const setOrbitLocked = useSceneOrbitLock();
  const setDragTooltip = useSceneDragTooltip();
  const { camera, gl } = useThree();

  const [isDraggingEnd, setIsDraggingEnd] = useState(false);
  const [liveSnap, setLiveSnap] = useState<ReducerSnapResult | null>(null);
  const [featureDragCursor, setFeatureDragCursor] = useState<'grab' | 'grabbing' | ''>('');

  const configRef = useRef<ReducerConfig>(config);
  const selectionRef = useRef<SelectionTarget>(selection);
  const flangeDragEnabledRef = useRef(flangeDragEnabled);
  const dragSnapStepRef = useRef<FeatureDragSnapStep>(dragSnapStep);
  const onUpdateFaceFeatureRef = useRef(onUpdateFaceFeature);
  const onFeatureDragLockedRef = useRef(onFeatureDragLockedByFlange);
  const activeFeatureDragCleanupRef = useRef<(() => void) | null>(null);
  const activeEndDragCleanupRef = useRef<(() => void) | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  useEffect(() => {
    configRef.current = config;
    selectionRef.current = selection;
    flangeDragEnabledRef.current = flangeDragEnabled;
    dragSnapStepRef.current = dragSnapStep;
    onUpdateFaceFeatureRef.current = onUpdateFaceFeature;
    onFeatureDragLockedRef.current = onFeatureDragLockedByFlange;
  }, [config, selection, flangeDragEnabled, dragSnapStep, onUpdateFaceFeature, onFeatureDragLockedByFlange]);

  // Clean up any active end-flange drag immediately when toggle is turned off or component unmounts (P1-8)
  useEffect(() => {
    if (!flangeDragEnabled) {
      activeEndDragCleanupRef.current?.();
    }
  }, [flangeDragEnabled]);

  useEffect(() => {
    return () => {
      activeEndDragCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    const canvasEl = gl.domElement;
    if (featureDragCursor) {
      canvasEl.style.setProperty('cursor', featureDragCursor);
    } else if (!isDraggingEnd) {
      canvasEl.style.removeProperty('cursor');
    }
    return () => {
      if (featureDragCursor) canvasEl.style.removeProperty('cursor');
    };
  }, [gl, featureDragCursor, isDraggingEnd]);

  useEffect(() => {
    return () => {
      activeFeatureDragCleanupRef.current?.();
      activeFeatureDragCleanupRef.current = null;
    };
  }, []);

  // Materials (reused from core PBR galvanized/inox/technical materials)
  const materialSet = useMemo(() => createDuctMaterialSet(), []);
  useEffect(() => () => materialSet.dispose(), [materialSet]);

  const isTech = config.materialMode === 'technical';
  const activeMaterials = useMemo(() => {
    if (isTech) return materialSet.technicalMaterials;
    return config.sheetMaterial === 'inox'
      ? materialSet.inoxMaterials
      : materialSet.galvanizedMaterials;
  }, [isTech, config.sheetMaterial, materialSet]);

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
  const collarMaterials = useMemo(() => activeMaterials.map((m) => m.clone()), [activeMaterials]);
  const collarSelectedMaterials = useMemo(
    () => collarMaterials.map((m) => cloneMaterialWithSelectionGlow(m, '#38bdf8', 0.26)),
    [collarMaterials]
  );
  const bracketSelectedMat = useMemo(
    () =>
      cloneMaterialWithSelectionGlow(
        isTech ? materialSet.bracketTechnical : materialSet.bracketRealistic,
        '#38bdf8',
        0.42
      ),
    [isTech, materialSet]
  );
  const flangeSelectedMat = useMemo(
    () =>
      cloneMaterialWithSelectionGlow(
        isTech ? materialSet.structuralFlangeTechnical : materialSet.structuralFlangeRealistic,
        '#38bdf8',
        0.42
      ),
    [isTech, materialSet]
  );
  const lcctSelectedMat = useMemo(
    () =>
      cloneMaterialWithSelectionGlow(
        isTech ? materialSet.lcctFrameTechnical : materialSet.lcctFrameRealistic,
        '#38bdf8',
        0.42
      ),
    [isTech, materialSet]
  );

  // Dedicated PBR materials for Phase 8B/8C accessory & tie-rod hardware
  const featureHardwareMats = useMemo(
    () => ({
      hardware_chrome: new THREE.MeshStandardMaterial({
        color: isTech ? '#b9c9db' : '#dde4ed',
        metalness: isTech ? 0.25 : 0.86,
        roughness: isTech ? 0.45 : 0.24,
      }),
      threaded_steel: new THREE.MeshStandardMaterial({
        color: isTech ? '#cad7e6' : '#e6ecf4',
        metalness: isTech ? 0.3 : 0.92,
        roughness: isTech ? 0.4 : 0.18,
      }),
      ei_board: new THREE.MeshStandardMaterial({
        color: '#eeebe2',
        metalness: 0.02,
        roughness: 0.88,
      }),
      latch_accent: new THREE.MeshStandardMaterial({
        color: '#c92a2a',
        metalness: 0.14,
        roughness: 0.44,
      }),
      v_steel: (isTech
        ? materialSet.structuralFlangeTechnical
        : materialSet.structuralFlangeRealistic
      ).clone(),
      sealant_ring: new THREE.MeshStandardMaterial({
        color: '#d4d8df',
        metalness: 0.04,
        roughness: 0.84,
      }),
    }),
    [isTech, materialSet]
  );

  const selectedFeatureHardwareMats = useMemo(
    () => ({
      hardware_chrome: cloneMaterialWithSelectionGlow(
        featureHardwareMats.hardware_chrome,
        '#38bdf8',
        0.26
      ),
      threaded_steel: cloneMaterialWithSelectionGlow(
        featureHardwareMats.threaded_steel,
        '#38bdf8',
        0.26
      ),
      ei_board: cloneMaterialWithSelectionGlow(featureHardwareMats.ei_board, '#bae6fd', 0.1),
      latch_accent: cloneMaterialWithSelectionGlow(
        featureHardwareMats.latch_accent,
        '#ff6b6b',
        0.14
      ),
      v_steel: cloneMaterialWithSelectionGlow(
        featureHardwareMats.v_steel,
        '#38bdf8',
        isTech ? 0.25 : 0.28
      ),
      sealant_ring: cloneMaterialWithSelectionGlow(
        featureHardwareMats.sealant_ring,
        '#7dd3fc',
        0.16
      ),
    }),
    [featureHardwareMats, isTech]
  );

  useEffect(() => {
    return () => {
      pieceSelectedMaterials.forEach((m) => m.dispose());
    };
  }, [pieceSelectedMaterials]);

  useEffect(() => {
    return () => {
      detailSelectedMaterials.forEach((m) => m.dispose());
    };
  }, [detailSelectedMaterials]);

  useEffect(() => {
    return () => {
      endCapMaterials.forEach((m) => m.dispose());
    };
  }, [endCapMaterials]);

  useEffect(() => {
    return () => {
      endCapSelectedMaterials.forEach((m) => m.dispose());
    };
  }, [endCapSelectedMaterials]);

  useEffect(() => {
    return () => {
      collarMaterials.forEach((m) => m.dispose());
    };
  }, [collarMaterials]);

  useEffect(() => {
    return () => {
      collarSelectedMaterials.forEach((m) => m.dispose());
    };
  }, [collarSelectedMaterials]);

  useEffect(() => {
    return () => {
      bracketSelectedMat.dispose();
    };
  }, [bracketSelectedMat]);

  useEffect(() => {
    return () => {
      flangeSelectedMat.dispose();
    };
  }, [flangeSelectedMat]);

  useEffect(() => {
    return () => {
      lcctSelectedMat.dispose();
    };
  }, [lcctSelectedMat]);

  useEffect(() => {
    return () => {
      Object.values(featureHardwareMats).forEach((m) => m.dispose());
    };
  }, [featureHardwareMats]);

  useEffect(() => {
    return () => {
      Object.values(selectedFeatureHardwareMats).forEach((m) => m.dispose());
    };
  }, [selectedFeatureHardwareMats]);

  const baseEdgeOpacity = isTech ? 0.65 : 0.42;
  const baseEdgeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: isTech ? '#0f172a' : '#263448',
        transparent: true,
        opacity: baseEdgeOpacity,
      }),
    [isTech, baseEdgeOpacity]
  );
  const accessoryEdgeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: isTech ? '#0f172a' : '#263448',
        transparent: true,
        opacity: baseEdgeOpacity,
      }),
    [isTech, baseEdgeOpacity]
  );
  const collarEdgeMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: isTech ? '#0f172a' : '#263448',
        transparent: true,
        opacity: baseEdgeOpacity,
      }),
    [isTech, baseEdgeOpacity]
  );
  useEffect(() => {
    return () => {
      baseEdgeMaterial.dispose();
    };
  }, [baseEdgeMaterial]);

  useEffect(() => {
    return () => {
      accessoryEdgeMaterial.dispose();
    };
  }, [accessoryEdgeMaterial]);

  useEffect(() => {
    return () => {
      collarEdgeMaterial.dispose();
    };
  }, [collarEdgeMaterial]);

  const holeHitMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );
  const holeHighlightMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    []
  );
  const detachedHoleHighlightMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    []
  );
  useEffect(() => () => holeHitMaterial.dispose(), [holeHitMaterial]);
  useEffect(() => () => holeHighlightMaterial.dispose(), [holeHighlightMaterial]);
  useEffect(() => () => detachedHoleHighlightMaterial.dispose(), [detachedHoleHighlightMaterial]);

  // Build static 3D rig ONLY when structural parameters or faceFeatures change
  // (ZERO rebuilds during explode / unfold / seamState!)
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
        ff: config.faceFeatures ?? [],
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
      config.faceFeatures,
      ribPitchMm,
    ]
  );

  const rig = useMemo(() => {
    void structuralKey;
    return buildUnfoldableReducerRig(config, ribPitchMm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structuralKey]);

  const rigRef = useRef(rig);
  useEffect(() => {
    rigRef.current = rig;
  }, [rig]);

  useEffect(() => () => disposeUnfoldableReducerRig(rig), [rig]);

  // Mutable animation & DOM-ref registries for locked 60fps updates
  const assemblyRootRef = useRef<THREE.Group | null>(null);
  const pieceRootMapRef = useRef(new Map<string, THREE.Group>());
  const hingeMapRef = useRef(
    new Map<string, { group: THREE.Group; node: ReducerHingeNode; pieceId: string }>()
  );
  const regionGroupMapRef = useRef(new Map<string, THREE.Group>());
  const accessoryMapRef = useRef(new Map<string, THREE.Group>());
  const collarMapRef = useRef(new Map<string, THREE.Group>());
  const animatedPartMapRef = useRef(
    new Map<string, { group: THREE.Group; part: BuiltFeatureAnimatedPart }>()
  );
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

  const collarFadeMaterials = useMemo(
    () => [
      ...collarMaterials,
      ...collarSelectedMaterials,
      featureHardwareMats.hardware_chrome,
      featureHardwareMats.threaded_steel,
      featureHardwareMats.ei_board,
      featureHardwareMats.latch_accent,
      featureHardwareMats.v_steel,
      featureHardwareMats.sealant_ring,
      selectedFeatureHardwareMats.hardware_chrome,
      selectedFeatureHardwareMats.threaded_steel,
      selectedFeatureHardwareMats.ei_board,
      selectedFeatureHardwareMats.latch_accent,
      selectedFeatureHardwareMats.v_steel,
      selectedFeatureHardwareMats.sealant_ring,
    ],
    [collarMaterials, collarSelectedMaterials, featureHardwareMats, selectedFeatureHardwareMats]
  );

  useLayoutEffect(() => {
    applyReducerRigTransforms(
      rig,
      materialSet,
      endCapMaterials,
      extraFadeMaterials,
      collarFadeMaterials,
      accessoryEdgeMaterial,
      collarEdgeMaterial,
      baseEdgeOpacity,
      animRef.current.seamLock,
      animRef.current.explode,
      animRef.current.unfold,
      assemblyRootRef.current,
      pieceRootMapRef.current,
      hingeMapRef.current,
      regionGroupMapRef.current,
      accessoryMapRef.current,
      collarMapRef.current,
      animatedPartMapRef.current,
      weldGroupRef.current
    );
  }, [
    rig,
    materialSet,
    endCapMaterials,
    extraFadeMaterials,
    collarFadeMaterials,
    accessoryEdgeMaterial,
    collarEdgeMaterial,
    baseEdgeOpacity,
  ]);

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
      collarFadeMaterials,
      accessoryEdgeMaterial,
      collarEdgeMaterial,
      baseEdgeOpacity,
      a.seamLock,
      a.explode,
      a.unfold,
      assemblyRootRef.current,
      pieceRootMapRef.current,
      hingeMapRef.current,
      regionGroupMapRef.current,
      accessoryMapRef.current,
      collarMapRef.current,
      animatedPartMapRef.current,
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

  // Direct 3D feature hover & dragging on sloped trapezoid OR Mặt chuyển vuông collars (STRICTLY locked when Kéo thả mặt bích is ON!)
  const handleFeatureHover = useCallback((featureId: string | null) => {
    if (activeFeatureDragCleanupRef.current) return;
    const cfg = configRef.current;
    const sel = selectionRef.current;
    const canDrag =
      !flangeDragEnabledRef.current &&
      featureId !== null &&
      sel?.kind === 'feature' &&
      sel.featureId === featureId &&
      cfg.unfoldProgress < 2 &&
      cfg.explode < 2 &&
      Boolean(onUpdateFaceFeatureRef.current);
    setFeatureDragCursor(canDrag ? 'grab' : '');
  }, []);

  const handleSelectedFeaturePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>, featureId: string) => {
      if (e.nativeEvent.button !== 0) return;
      const sel = selectionRef.current;
      if (sel?.kind !== 'feature' || sel.featureId !== featureId) return;
      // Mutual exclusion: when `Kéo thả mặt bích` is ON, flange drag takes strict priority — show brief notice!
      if (flangeDragEnabledRef.current) {
        onFeatureDragLockedRef.current?.();
        return;
      }
      const cfg = configRef.current;
      if (cfg.unfoldProgress >= 2 || cfg.explode >= 2) return;
      if (!onUpdateFaceFeatureRef.current) return;
      const startItem = cfg.faceFeatures?.find((f) => f.id === featureId);
      if (!startItem) return;

      const startBridge = toReducerFeatureBridgeConfig(cfg);
      const startHost = createReducerFaceHostAdapter(cfg);
      const startRes = resolveFaceFeature(startItem, startBridge, [], startHost);
      const startRegionKey =
        startItem.face === 'cap_c1' || startItem.face === 'cap_c2'
          ? startItem.face
          : `${startItem.face}:${startRes.regionId ?? 'body'}`;
      const axes =
        rigRef.current.regionWorldAxes[startRegionKey] ??
        rigRef.current.regionWorldAxes[`${startItem.face}:body`];
      if (!axes) return;

      e.stopPropagation();
      activeFeatureDragCleanupRef.current?.();
      setOrbitLocked(true);

      const ex = new THREE.Vector3(axes.ex[0], axes.ex[1], axes.ex[2]);
      const ey = new THREE.Vector3(axes.ey[0], axes.ey[1], axes.ey[2]);
      const ez = new THREE.Vector3(axes.ez[0], axes.ez[1], axes.ez[2]);
      const startHitWorld = e.point.clone();

      // P1-9: Use camera-facing plane containing `ez` for axis-1-only features AND grazing-angle tie_rod views
      let planeNormal = ey;
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);
      const isGrazingTieRod =
        startRes.featureCategory === 'tie_rod' && Math.abs(ey.dot(camDir)) < 0.25;
      if (startRes.isDragAxis1Only || isGrazingTieRod) {
        const perp = camDir.clone().addScaledVector(ez, -camDir.dot(ez));
        if (perp.lengthSq() > 1e-4) {
          planeNormal = perp.normalize();
        }
      }
      const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, startHitWorld);

      const startClientX = e.nativeEvent.clientX;
      const startClientY = e.nativeEvent.clientY;
      let didMove = false;
      let lastKey = '';
      let rafId: number | null = null;
      let pendingPatch: Partial<FaceFeatureItem> | null = null;

      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const hitPt = new THREE.Vector3();
      const deltaW = new THREE.Vector3();

      const flushPending = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (pendingPatch) {
          const patchToApply = pendingPatch;
          pendingPatch = null;
          onUpdateFaceFeatureRef.current?.(featureId, patchToApply);
        }
      };

      const onWindowMove = (ev: PointerEvent) => {
        if (!didMove) {
          if (Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 3) return;
          didMove = true;
          setFeatureDragCursor('grabbing');
        }
        const rect = gl.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        ndc.set(
          ((ev.clientX - rect.left) / rect.width) * 2 - 1,
          -((ev.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        if (!raycaster.ray.intersectPlane(dragPlane, hitPt)) return;

        deltaW.subVectors(hitPt, startHitWorld);
        const dLocalX = isGrazingTieRod ? 0 : deltaW.dot(ex) / MM_TO_M;
        const dLocalZ = deltaW.dot(ez) / MM_TO_M;
        const step = dragSnapStepRef.current;
        const liveCfg = configRef.current;
        const currentItem = liveCfg.faceFeatures?.find((f) => f.id === featureId) ?? startItem;
        const dragRes = computeDraggedFeaturePatch(
          currentItem,
          toReducerFeatureBridgeConfig(liveCfg),
          startRes.centerX + dLocalX,
          startRes.centerZ + dLocalZ,
          step,
          createReducerFaceHostAdapter(liveCfg)
        );

        setDragTooltip({ x: ev.clientX, y: ev.clientY, text: dragRes.tooltipText });

        const key = `${dragRes.margin1A}:${dragRes.margin2A}`;
        if (dragRes.changed && key !== lastKey) {
          lastKey = key;
          if (step === 0) {
            pendingPatch = dragRes.patch;
            if (rafId === null) {
              rafId = requestAnimationFrame(() => {
                rafId = null;
                if (pendingPatch) {
                  const p = pendingPatch;
                  pendingPatch = null;
                  onUpdateFaceFeatureRef.current?.(featureId, p);
                }
              });
            }
          } else {
            onUpdateFaceFeatureRef.current?.(featureId, dragRes.patch);
          }
        }
      };

      const cleanup = () => {
        flushPending();
        window.removeEventListener('pointermove', onWindowMove, true);
        window.removeEventListener('pointerup', onWindowUp, true);
        window.removeEventListener('pointercancel', onWindowUp, true);
        setOrbitLocked(false);
        setDragTooltip(null);
        setFeatureDragCursor('');
        activeFeatureDragCleanupRef.current = null;
      };

      const onWindowUp = () => {
        if (didMove) {
          suppressClickUntilRef.current = performance.now() + 180;
        }
        cleanup();
      };

      activeFeatureDragCleanupRef.current = cleanup;
      window.addEventListener('pointermove', onWindowMove, true);
      window.addEventListener('pointerup', onWindowUp, true);
      window.addEventListener('pointercancel', onWindowUp, true);
    },
    [camera, gl, setDragTooltip, setOrbitLocked]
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

      // Always clean up any previous drag session before starting a new one (P1-8)
      activeEndDragCleanupRef.current?.();

      const endZM = (endKey === 'c1' ? cur.L * 0.5 : -cur.L * 0.5) * MM_TO_M;
      dragPlaneRef.current.set(new THREE.Vector3(0, 0, 1), -endZM);

      const getPlaneIntersection = (clientX: number, clientY: number): THREE.Vector3 | null => {
        const rect = gl.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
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
      let rafId: number | null = null;
      let pendingOffset: { ox: number; oy: number } | null = null;

      setOrbitLocked(true);

      const flushPendingOffset = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (pendingOffset) {
          const { ox, oy } = pendingOffset;
          pendingOffset = null;
          onDragEndOffset(ox, oy);
        }
      };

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
          pendingOffset = { ox: snap.offsetX, oy: snap.offsetY };
          if (rafId === null) {
            rafId = requestAnimationFrame(() => {
              rafId = null;
              if (pendingOffset) {
                const { ox, oy } = pendingOffset;
                pendingOffset = null;
                onDragEndOffset(ox, oy);
              }
            });
          }
        }
      };

      const cleanup = () => {
        flushPendingOffset();
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        setOrbitLocked(false);
        setDragTooltip(null);
        setIsDraggingEnd(false);
        setLiveSnap(null);
        activeEndDragCleanupRef.current = null;
      };

      const onUp = () => {
        if (moved) {
          suppressClickUntilRef.current = performance.now() + 180;
        }
        cleanup();
      };

      activeEndDragCleanupRef.current = cleanup;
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

  const registerRegionGroup = useCallback((regionKey: string, group: THREE.Group | null) => {
    if (group) {
      regionGroupMapRef.current.set(regionKey, group);
    } else {
      regionGroupMapRef.current.delete(regionKey);
    }
  }, []);

  const weldMat = isTech
    ? materialSet.weldBeadTechnical
    : config.sheetMaterial === 'inox'
      ? materialSet.weldBeadInox
      : materialSet.weldBeadGalvanized;

  const getAccessoryMaterial = (kind: AccessoryKind, isSelected: boolean) => {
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

  const getFeatureSubmeshMaterial = (kind: FeatureMeshMaterialKind, highlighted: boolean) => {
    switch (kind) {
      case 'duct_sheet':
        return highlighted ? collarSelectedMaterials : collarMaterials;
      case 'hardware_chrome':
        return highlighted
          ? selectedFeatureHardwareMats.hardware_chrome
          : featureHardwareMats.hardware_chrome;
      case 'threaded_steel':
        return highlighted
          ? selectedFeatureHardwareMats.threaded_steel
          : featureHardwareMats.threaded_steel;
      case 'ei_board':
        return highlighted ? selectedFeatureHardwareMats.ei_board : featureHardwareMats.ei_board;
      case 'latch_accent':
        return highlighted
          ? selectedFeatureHardwareMats.latch_accent
          : featureHardwareMats.latch_accent;
      case 'v_steel':
        return highlighted ? selectedFeatureHardwareMats.v_steel : featureHardwareMats.v_steel;
      case 'sealant_ring':
        return highlighted
          ? selectedFeatureHardwareMats.sealant_ring
          : featureHardwareMats.sealant_ring;
      default:
        return getAccessoryMaterial(kind, highlighted);
    }
  };

  const draggableEndKey: 'c1' | 'c2' =
    selection?.kind === 'end' && selection.endKey === 'c1' ? 'c1' : 'c2';
  const canDragEnd = flangeDragEnabled && config.explode < 2 && config.unfoldProgress < 2;
  const detFadeOpacity = 1 - evaluateReducerAccessoryRetract(config.unfoldProgress / 100) * 0.72;
  useEffect(() => {
    detachedHoleHighlightMaterial.setValues({ opacity: 0.9 * detFadeOpacity });
  }, [detachedHoleHighlightMaterial, detFadeOpacity]);

  return (
    <group ref={assemblyRootRef} name="reducer-assembly-root">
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
              holeHitMaterial={holeHitMaterial}
              holeHighlightMaterial={holeHighlightMaterial}
              onRegisterHinge={registerHingeForPiece(piece.id)}
              onRegisterRegionGroup={registerRegionGroup}
              onClickTarget={handleClickTarget}
              onDoubleClickTarget={handleDoubleClickTarget}
              onContextTarget={handleContextTarget}
              onEndPointerDown={handleEndPointerDown}
              onFeaturePointerDown={handleSelectedFeaturePointerDown}
              onFeatureHover={handleFeatureHover}
            />
          </group>
        );
      })}

      {/* 2. Detached Core End Accessories (4 Ke góc TDC, Bích V/U, Khung LCCT, Mảnh bịt rời) */}
      {rig.accessories.map((acc) => {
        const capFace: FaceId | undefined =
          acc.kind === 'end_cap' && acc.endKey
            ? acc.endKey === 'c1'
              ? 'cap_c1'
              : 'cap_c2'
            : undefined;
        const target: NonNullable<SelectionTarget> =
          acc.kind === 'end_cap' && acc.partCode
            ? { kind: 'piece', partCode: acc.partCode, ...(capFace ? { face: capFace } : {}) }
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
        const detachedHoleGroup =
          acc.kind === 'end_cap'
            ? rig.detachedCapHoleInteractives.find((g) => g.accId === acc.id)
            : undefined;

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
              dispose={null}
              castShadow={acc.kind !== 'lcct_mesh' && config.unfoldProgress < 5}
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
              <lineSegments geometry={acc.edgesGeometry} material={accessoryEdgeMaterial} dispose={null} />
            )}
            {config.showFaceLabels &&
              acc.faceLabels?.map((lbl) => (
                <InnerFaceDecal
                  key={lbl.id}
                  label={lbl}
                  face={capFace}
                  selected={isSelected}
                  opacity={detFadeOpacity}
                  onClickTarget={handleClickTarget}
                  onDoubleClickTarget={handleDoubleClickTarget}
                  onContextTarget={handleContextTarget}
                />
              ))}
            {detachedHoleGroup && (
              <group
                position={detachedHoleGroup.originM}
                quaternion={detachedHoleGroup.quaternion}
              >
                {detachedHoleGroup.interactives.map((hi) => {
                  const featTarget: NonNullable<SelectionTarget> = {
                    kind: 'feature',
                    featureId: hi.featureId,
                  };
                  const isFeatSel =
                    selection?.kind === 'feature' && selection.featureId === hi.featureId;
                  return (
                    <group key={`detached-hole-${hi.featureId}`} name={`hole-${hi.featureId}`}>
                      <mesh
                        geometry={hi.hitGeometry}
                        material={holeHitMaterial}
                        dispose={null}
                        onPointerDown={(e) => handleSelectedFeaturePointerDown(e, hi.featureId)}
                        onPointerOver={(e) => {
                          if (isFeatSel) {
                            e.stopPropagation();
                            handleFeatureHover(hi.featureId);
                          }
                        }}
                        onPointerOut={() => {
                          if (isFeatSel) handleFeatureHover(null);
                        }}
                        onClick={(e) => handleClickTarget(e, featTarget)}
                        onDoubleClick={(e) => handleDoubleClickTarget(e, featTarget)}
                        onPointerUp={(e) => handleContextTarget(e, featTarget)}
                      />
                      {isFeatSel && (
                        <mesh
                          geometry={hi.highlightRimGeometry}
                          material={detachedHoleHighlightMaterial}
                          dispose={null}
                          renderOrder={5}
                        />
                      )}
                    </group>
                  );
                })}
              </group>
            )}
          </group>
        );
      })}

      {/* 3. Phase 8 Selective 3D Attachments (Straight Collars, Nắp thăm, Cửa thăm, Tai treo, Bent-End Tyren) */}
      {rig.collars.map((collar) => {
        const featTarget: NonNullable<SelectionTarget> = {
          kind: 'feature',
          featureId: collar.featureId,
        };
        const isCollarSelected =
          selection?.kind === 'feature' && selection.featureId === collar.featureId;
        return (
          <group
            key={collar.id}
            name={collar.id}
            position={collar.basePositionM}
            quaternion={collar.baseQuaternion}
            ref={(el) => {
              if (el) collarMapRef.current.set(collar.id, el);
              else collarMapRef.current.delete(collar.id);
            }}
          >
            <mesh
              geometry={collar.geometry}
              material={isCollarSelected ? collarSelectedMaterials : collarMaterials}
              dispose={null}
              castShadow={config.unfoldProgress < 5}
              receiveShadow
              onPointerDown={(e) => handleSelectedFeaturePointerDown(e, collar.featureId)}
              onPointerOver={(e) => {
                if (isCollarSelected) {
                  e.stopPropagation();
                  handleFeatureHover(collar.featureId);
                }
              }}
              onPointerOut={() => {
                if (isCollarSelected) handleFeatureHover(null);
              }}
              onClick={(e) => handleClickTarget(e, featTarget)}
              onDoubleClick={(e) => handleDoubleClickTarget(e, featTarget)}
              onPointerUp={(e) => handleContextTarget(e, featTarget)}
            />
            {collar.edgesGeometry && (
              <lineSegments geometry={collar.edgesGeometry} material={collarEdgeMaterial} dispose={null} />
            )}
            {collar.subAccessories.map((sa) => (
              <group key={sa.id} name={sa.id}>
                <mesh
                  geometry={sa.geometry}
                  material={getFeatureSubmeshMaterial(sa.materialKind, isCollarSelected)}
                  dispose={null}
                  castShadow={sa.materialKind !== 'lcct_mesh' && config.unfoldProgress < 5}
                  receiveShadow
                  onPointerDown={(e) => handleSelectedFeaturePointerDown(e, collar.featureId)}
                  onPointerOver={(e) => {
                    if (isCollarSelected) {
                      e.stopPropagation();
                      handleFeatureHover(collar.featureId);
                    }
                  }}
                  onPointerOut={() => {
                    if (isCollarSelected) handleFeatureHover(null);
                  }}
                  onClick={(e) => handleClickTarget(e, featTarget)}
                  onDoubleClick={(e) => handleDoubleClickTarget(e, featTarget)}
                  onPointerUp={(e) => handleContextTarget(e, featTarget)}
                />
                {sa.edgesGeometry && (
                  <lineSegments geometry={sa.edgesGeometry} material={collarEdgeMaterial} dispose={null} />
                )}
              </group>
            ))}
            {collar.animatedParts.map((ap) => (
              <group
                key={ap.id}
                name={ap.id}
                position={ap.pivotLocalM}
                ref={(el) => {
                  if (el) animatedPartMapRef.current.set(ap.id, { group: el, part: ap });
                  else animatedPartMapRef.current.delete(ap.id);
                }}
              >
                {ap.meshes.map((am) => (
                  <group key={am.id} name={am.id}>
                    <mesh
                      geometry={am.geometry}
                      material={getFeatureSubmeshMaterial(am.materialKind, isCollarSelected)}
                      dispose={null}
                      castShadow={config.unfoldProgress < 5}
                      receiveShadow
                      onPointerDown={(e) => handleSelectedFeaturePointerDown(e, collar.featureId)}
                      onPointerOver={(e) => {
                        if (isCollarSelected) {
                          e.stopPropagation();
                          handleFeatureHover(collar.featureId);
                        }
                      }}
                      onPointerOut={() => {
                        if (isCollarSelected) handleFeatureHover(null);
                      }}
                      onClick={(e) => handleClickTarget(e, featTarget)}
                      onDoubleClick={(e) => handleDoubleClickTarget(e, featTarget)}
                      onPointerUp={(e) => handleContextTarget(e, featTarget)}
                    />
                    {am.edgesGeometry && (
                      <lineSegments geometry={am.edgesGeometry} material={collarEdgeMaterial} dispose={null} />
                    )}
                  </group>
                ))}
              </group>
            ))}
          </group>
        );
      })}

      {/* 4. Welded Corner Beads (Hàn chập / Hàn đấu đầu) */}
      <group ref={weldGroupRef} name="reducer-weld-beads">
        {rig.weldBeads.map((wb) => (
          <mesh
            key={wb.id}
            geometry={wb.geometry}
            material={weldMat}
            dispose={null}
            onClick={(e) => handleClickTarget(e, { kind: 'seam', cornerId: wb.cornerId })}
            onDoubleClick={(e) =>
              handleDoubleClickTarget(e, { kind: 'seam', cornerId: wb.cornerId })
            }
            onPointerUp={(e) => handleContextTarget(e, { kind: 'seam', cornerId: wb.cornerId })}
          />
        ))}
      </group>

      {/* 5. Direct 3D End-Drag Handle Gizmo & Magnetic Snap Guides (visible ONLY when Kéo thả mặt bích is ON) */}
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

      {/* 6. Interactive 3D Free-Rotation Handle Gizmo for selected Tai treo / Cửa thăm in Xoay tự do mode */}
      {!flangeDragEnabled &&
        config.explode < 2 &&
        config.unfoldProgress < 2 &&
        selection?.kind === 'feature' &&
        onUpdateFaceFeature &&
        (() => {
          const selItem = config.faceFeatures?.find((f) => f.id === selection.featureId);
          if (!selItem) return null;
          const cat = getFeatureCategory(selItem);
          const isFree =
            (cat === 'access_door' && Boolean(selItem.accessDoorFreeRotate)) ||
            (cat === 'hanging_lug' && Boolean(selItem.lugFreeRotate));
          if (!isFree) return null;
          const bridge = toReducerFeatureBridgeConfig(config);
          const host = createReducerFaceHostAdapter(config);
          const selRes = resolveFaceFeature(selItem, bridge, [], host);
          const frame = host.getFaceMetrics(selItem.face);
          const regionKey =
            selItem.face === 'cap_c1' || selItem.face === 'cap_c2'
              ? selItem.face
              : `${selItem.face}:${selRes.regionId ?? 'body'}`;
          const axes =
            rig.regionWorldAxes[regionKey] ?? rig.regionWorldAxes[`${selItem.face}:body`];
          if (!axes) return null;
          return (
            <FeatureRotateGizmo3D
              feature={selItem}
              resolved={{ ...selRes, centerZ: selRes.centerZ - axes.zLocalOffsetMm }}
              frame={frame}
              originWorldM={[
                axes.originMm[0] * MM_TO_M,
                axes.originMm[1] * MM_TO_M,
                axes.originMm[2] * MM_TO_M,
              ]}
              axesWorld={{ ex: axes.ex, ey: axes.ey, ez: axes.ez }}
              thicknessMm={config.thickness}
              onRotateChange={(fid, p) => onUpdateFaceFeatureRef.current?.(fid, p)}
              setOrbitLocked={setOrbitLocked}
              setDragTooltip={setDragTooltip}
              onSuppressClick={() => {
                suppressClickUntilRef.current = performance.now() + 180;
              }}
            />
          );
        })()}
    </group>
  );
}
