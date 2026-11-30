import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  computeDraggedFeaturePatch,
  resolveFaceFeature,
  type FaceFeatureItem,
  type FeatureDragSnapStep,
} from '../../addons/face-features';
import { MM_TO_M } from '../../core/constants';
import type { AccessoryKind, BuiltFaceLabel } from '../../core/flanges/endConnectionBuilder';
import { createFaceLabelTexture } from '../../core/materials/faceLabelTexture';
import { createDuctMaterialSet, type DuctMaterialSet } from '../../core/materials/galvanizedMaterial';
import {
  useSceneContextMenu,
  useSceneDragTooltip,
  useSceneOrbitLock,
} from '../../core/scene/sceneContext';
import type { DuctConfig, FaceId, FoldEdgeId, SelectionTarget } from '../../core/types/duct';
import {
  buildUnfoldableDuctRig,
  disposeUnfoldableDuctRig,
  evaluateAccessoryRetractFactor,
  evaluatePieceRuntimePose,
  type EdgeHitStrip3D,
  type HingeSegmentNode,
  type UnfoldableDuctRig,
  type WallRigNode,
} from './geometry3D';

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

function applyRigTransforms(
  rig: UnfoldableDuctRig,
  materialSet: DuctMaterialSet,
  endCapMaterials: THREE.MeshStandardMaterial[],
  extraFadeMaterials: THREE.MeshStandardMaterial[],
  accessoryEdgeMaterial: THREE.LineBasicMaterial,
  baseEdgeOpacity: number,
  seamLock: number,
  explodeRatio: number,
  unfoldRatio: number,
  pieceRootMap: Map<string, THREE.Group>,
  wallHingeMap: Map<string, { group: THREE.Group; node: WallRigNode; pieceId: string }>,
  detailHingeMap: Map<string, { group: THREE.Group; node: HingeSegmentNode; pieceId: string }>,
  accessoryMap: Map<string, THREE.Group>,
  collarMap: Map<string, THREE.Group>,
  weldGroup: THREE.Group | null
): void {
  const poseByPiece = new Map<string, ReturnType<typeof evaluatePieceRuntimePose>>();
  for (const piece of rig.pieces) {
    const pose = evaluatePieceRuntimePose(piece, rig, seamLock, explodeRatio, unfoldRatio);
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

  wallHingeMap.forEach(({ group, node, pieceId }) => {
    const pose = poseByPiece.get(pieceId);
    if (!pose) return;
    const unseamedOpen =
      node.unseamedOpenFactor && node.unseamedOpenFactor > 0
        ? (1 - seamLock) * node.unseamedOpenFactor
        : 0;
    const openFrac = Math.max(pose.singlePieceExplodeOpen, unseamedOpen);
    const effectiveFold = Math.max(0, (1 - pose.unfoldBodyBlend) * (1 - openFrac));
    const angle = node.hingeFoldedAngleRad * effectiveFold;
    if (node.hingeAxis === 'x') {
      group.rotation.x = angle;
      group.rotation.z = 0;
    } else {
      group.rotation.z = angle;
      group.rotation.x = 0;
    }
  });

  detailHingeMap.forEach(({ group, node, pieceId }) => {
    const pose = poseByPiece.get(pieceId);
    if (!pose) return;
    const lockMult = node.usesSeamLock ? seamLock : 1;
    const angle = node.foldedAngleRad * pose.detailFoldFactor * lockMult;
    if (node.axis === 'x') {
      group.rotation.x = angle;
      group.rotation.z = 0;
    } else {
      group.rotation.z = angle;
      group.rotation.x = 0;
    }
  });

  const detRetract = evaluateAccessoryRetractFactor(unfoldRatio);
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

  // 60fps detached Straight Collars: sync with host piece explode, slide outward along face normal & fade 1 -> 0.28 during 0->30% unfold
  for (const collar of rig.collars) {
    const grp = collarMap.get(collar.id);
    if (!grp) continue;
    let hostDxM = 0;
    let hostDyM = 0;
    let hostDzM = 0;
    const keepWithHost = 1 - detRetract;

    const ownerPieceId = rig.faceToPieceId[collar.face];
    if (ownerPieceId) {
      const ownerPiece = rig.pieces.find((p) => p.id === ownerPieceId);
      const pose = poseByPiece.get(ownerPieceId);
      if (ownerPiece && pose) {
        hostDxM = (pose.positionM[0] - ownerPiece.foldedCenterMm[0] * MM_TO_M) * keepWithHost;
        hostDyM = (pose.positionM[1] - ownerPiece.foldedCenterMm[1] * MM_TO_M) * keepWithHost;
        hostDzM = (pose.positionM[2] - ownerPiece.foldedCenterMm[2] * MM_TO_M) * keepWithHost;
      }
    } else if (collar.face === 'cap_c1' || collar.face === 'cap_c2') {
      const endKey = collar.face === 'cap_c1' ? 'c1' : 'c2';
      const capAcc = rig.accessories.find((a) => a.kind === 'end_cap' && a.endKey === endKey);
      if (capAcc?.kinematics) {
        const k = capAcc.kinematics;
        const capAx =
          ((1 - seamLock) * k.unseamedAxialMm + explodeRatio * k.explodeAxialMm) * keepWithHost;
        hostDzM = k.endSign * capAx * MM_TO_M;
      }
    }

    const slideMm =
      explodeRatio * collar.explodeOutwardMm * keepWithHost +
      detRetract * collar.unfoldOutwardMm;
    grp.position.set(
      collar.basePositionM[0] + hostDxM + collar.outwardNormalWorld[0] * slideMm * MM_TO_M,
      collar.basePositionM[1] + hostDyM + collar.outwardNormalWorld[1] * slideMm * MM_TO_M,
      collar.basePositionM[2] + hostDzM + collar.outwardNormalWorld[2] * slideMm * MM_TO_M
    );
    grp.quaternion.set(
      collar.baseQuaternion[0],
      collar.baseQuaternion[1],
      collar.baseQuaternion[2],
      collar.baseQuaternion[3]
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

interface DuctAssemblyProps {
  config: DuctConfig;
  ribPitchMm: number;
  selection: SelectionTarget;
  dragSnapStep?: FeatureDragSnapStep;
  onUpdateFaceFeature?: (featureId: string, patch: Partial<FaceFeatureItem>) => void;
  onSelectTarget: (target: SelectionTarget) => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
  onContextMenuTarget?: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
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

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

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

interface HingeBranchProps {
  node: HingeSegmentNode;
  partCode: string;
  selection: SelectionTarget;
  isPieceSelected: boolean;
  activeMaterials: THREE.MeshStandardMaterial[];
  pieceSelectedMaterials: THREE.MeshStandardMaterial[];
  detailSelectedMaterials: THREE.MeshStandardMaterial[];
  baseEdgeMaterial: THREE.LineBasicMaterial;
  onRegisterHinge: (id: string, group: THREE.Group | null, node: HingeSegmentNode) => void;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
}

function HingeBranch({
  node,
  partCode,
  selection,
  isPieceSelected,
  activeMaterials,
  pieceSelectedMaterials,
  detailSelectedMaterials,
  baseEdgeMaterial,
  onRegisterHinge,
  onClickTarget,
  onDoubleClickTarget,
  onContextTarget,
}: HingeBranchProps) {
  const target: NonNullable<SelectionTarget> = node.endKey
    ? { kind: 'end', endKey: node.endKey }
    : node.cornerId
      ? { kind: 'seam', cornerId: node.cornerId }
      : node.edgeId
        ? { kind: 'edge', edgeId: node.edgeId }
        : { kind: 'piece', partCode };

  const isDetailSelected = Boolean(
    (node.endKey && selection?.kind === 'end' && selection.endKey === node.endKey) ||
      (node.cornerId && selection?.kind === 'seam' && selection.cornerId === node.cornerId) ||
      (node.edgeId && selection?.kind === 'edge' && selection.edgeId === node.edgeId)
  );
  const meshMaterials = isDetailSelected
    ? detailSelectedMaterials
    : isPieceSelected
      ? pieceSelectedMaterials
      : activeMaterials;

  return (
    <group
      name={node.id}
      position={node.pivotM}
      ref={(el) => onRegisterHinge(node.id, el, node)}
    >
      <mesh
        geometry={node.geometry}
        material={meshMaterials}
        castShadow
        receiveShadow
        onClick={(e) => onClickTarget(e, target)}
        onDoubleClick={(e) => onDoubleClickTarget(e, target)}
        onPointerUp={(e) => onContextTarget(e, target)}
      />
      {node.edgesGeometry && (
        <lineSegments geometry={node.edgesGeometry} material={baseEdgeMaterial} />
      )}
      {node.children.map((child) => (
        <HingeBranch
          key={child.id}
          node={child}
          partCode={partCode}
          selection={selection}
          isPieceSelected={isPieceSelected}
          activeMaterials={activeMaterials}
          pieceSelectedMaterials={pieceSelectedMaterials}
          detailSelectedMaterials={detailSelectedMaterials}
          baseEdgeMaterial={baseEdgeMaterial}
          onRegisterHinge={onRegisterHinge}
          onClickTarget={onClickTarget}
          onDoubleClickTarget={onDoubleClickTarget}
          onContextTarget={onContextTarget}
        />
      ))}
    </group>
  );
}

interface WallBranchProps {
  node: WallRigNode;
  partCode: string;
  selection: SelectionTarget;
  isSelected: boolean;
  showFaceLabels: boolean;
  activeMaterials: THREE.MeshStandardMaterial[];
  pieceSelectedMaterials: THREE.MeshStandardMaterial[];
  detailSelectedMaterials: THREE.MeshStandardMaterial[];
  edgeMaterial: THREE.LineBasicMaterial;
  onRegisterWallHinge: (id: string, group: THREE.Group | null, node: WallRigNode) => void;
  onRegisterDetailHinge: (id: string, group: THREE.Group | null, node: HingeSegmentNode) => void;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
  onFeaturePointerDown: (e: ThreeEvent<PointerEvent>, featureId: string) => void;
  onFeatureHover: (featureId: string | null) => void;
}

function WallBranch({
  node,
  partCode,
  selection,
  isSelected,
  showFaceLabels,
  activeMaterials,
  pieceSelectedMaterials,
  detailSelectedMaterials,
  edgeMaterial,
  onRegisterWallHinge,
  onRegisterDetailHinge,
  onClickTarget,
  onDoubleClickTarget,
  onContextTarget,
  onFeaturePointerDown,
  onFeatureHover,
}: WallBranchProps) {
  const pieceTarget: NonNullable<SelectionTarget> = {
    kind: 'piece',
    partCode,
    face: node.face,
  };
  const wallMaterials = isSelected ? pieceSelectedMaterials : activeMaterials;

  const wallBody = (
    <>
      <mesh
        geometry={node.geometry}
        material={wallMaterials}
        castShadow
        receiveShadow
        onClick={(e) => onClickTarget(e, pieceTarget)}
        onDoubleClick={(e) => onDoubleClickTarget(e, pieceTarget)}
        onPointerUp={(e) => onContextTarget(e, pieceTarget)}
      />
      <lineSegments geometry={node.edgesGeometry} material={edgeMaterial} />

      {showFaceLabels && (
        <InnerFaceDecal
          label={node.faceLabel}
          face={node.face}
          selected={isSelected}
          onClickTarget={onClickTarget}
          onDoubleClickTarget={onDoubleClickTarget}
          onContextTarget={onContextTarget}
        />
      )}

      {/* Interactive hit & selection-rim meshes for holes punched directly into this face (Phase 8A) */}
      {node.holeInteractives.map((hi) => {
        const featTarget: NonNullable<SelectionTarget> = {
          kind: 'feature',
          featureId: hi.featureId,
        };
        const isFeatSel =
          selection?.kind === 'feature' && selection.featureId === hi.featureId;
        return (
          <group key={`hole-${hi.featureId}`} name={`hole-${hi.featureId}`}>
            <mesh
              geometry={hi.hitGeometry}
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
            >
              <meshBasicMaterial
                transparent
                opacity={0}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            {isFeatSel && (
              <mesh geometry={hi.highlightRimGeometry} renderOrder={5}>
                <meshBasicMaterial
                  color="#38bdf8"
                  transparent
                  opacity={0.9}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Integral seams & end flanges hinged directly onto this face */}
      {node.flangeHinges.map((hinge) => (
        <HingeBranch
          key={hinge.id}
          node={hinge}
          partCode={partCode}
          selection={selection}
          isPieceSelected={isSelected}
          activeMaterials={activeMaterials}
          pieceSelectedMaterials={pieceSelectedMaterials}
          detailSelectedMaterials={detailSelectedMaterials}
          baseEdgeMaterial={edgeMaterial}
          onRegisterHinge={onRegisterDetailHinge}
          onClickTarget={onClickTarget}
          onDoubleClickTarget={onDoubleClickTarget}
          onContextTarget={onContextTarget}
        />
      ))}

      {/* Adjacent faces (body walls OR merged end caps) hinged around 90° bend edges */}
      {node.childWalls.map((child) => (
        <WallBranch
          key={child.id}
          node={child}
          partCode={partCode}
          selection={selection}
          isSelected={isSelected}
          showFaceLabels={showFaceLabels}
          activeMaterials={activeMaterials}
          pieceSelectedMaterials={pieceSelectedMaterials}
          detailSelectedMaterials={detailSelectedMaterials}
          edgeMaterial={edgeMaterial}
          onRegisterWallHinge={onRegisterWallHinge}
          onRegisterDetailHinge={onRegisterDetailHinge}
          onClickTarget={onClickTarget}
          onDoubleClickTarget={onDoubleClickTarget}
          onContextTarget={onContextTarget}
          onFeaturePointerDown={onFeaturePointerDown}
          onFeatureHover={onFeatureHover}
        />
      ))}
    </>
  );

  if (node.isRoot) {
    return <group name={`wall-${node.id}`}>{wallBody}</group>;
  }

  return (
    <group
      name={`hinge-${node.id}`}
      position={node.hingePivotInParentM}
      ref={(el) => onRegisterWallHinge(node.id, el, node)}
    >
      <group rotation={[0, node.flatRotYRad, 0]}>
        <group name={`wall-${node.id}`} position={node.childOffsetInLocalM}>
          {wallBody}
        </group>
      </group>
    </group>
  );
}

interface EdgeHitStripMeshProps {
  strip: EdgeHitStrip3D;
  freeMergeMode: boolean;
  selected: boolean;
  hovered: boolean;
  onHover: (edgeId: FoldEdgeId | null) => void;
  onClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onDoubleClickTarget: (e: ThreeEvent<MouseEvent>, target: NonNullable<SelectionTarget>) => void;
  onContextTarget: (e: ThreeEvent<PointerEvent>, target: NonNullable<SelectionTarget>) => void;
}

function EdgeHitStripMesh({
  strip,
  freeMergeMode,
  selected,
  hovered,
  onHover,
  onClickTarget,
  onDoubleClickTarget,
  onContextTarget,
}: EdgeHitStripMeshProps) {
  const target: NonNullable<SelectionTarget> = { kind: 'edge', edgeId: strip.edgeId };
  const visible = freeMergeMode || selected || hovered;
  const color = selected
    ? '#38bdf8'
    : strip.mode === 'bend'
      ? hovered
        ? '#4ade80'
        : '#22c55e'
      : hovered
        ? '#fbbf24'
        : '#f59e0b';
  const visualRadius = selected ? 0.0048 : hovered ? 0.004 : 0.003;
  const hitRadius = freeMergeMode ? 0.011 : 0.0065;

  return (
    <group position={strip.centerM} rotation={strip.rotation} name={`edge-strip-${strip.edgeId}`}>
      {visible && (
        <mesh renderOrder={4}>
          <cylinderGeometry args={[visualRadius, visualRadius, strip.lengthM, 8]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={selected ? 0.98 : hovered ? 0.9 : 0.78}
          />
        </mesh>
      )}
      <mesh
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(strip.edgeId);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHover(null);
        }}
        onClick={(e) => onClickTarget(e, target)}
        onDoubleClick={(e) => onDoubleClickTarget(e, target)}
        onPointerUp={(e) => onContextTarget(e, target)}
      >
        <cylinderGeometry args={[hitRadius, hitRadius, strip.lengthM, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/**
 * Renders the parametric 3D straight duct assembly with hierarchical zero-rebuild
 * 60fps pivot groups supporting:
 * - Smooth `Mở phôi 3D` (0% -> 100%) unfolding of arbitrary Face–Edge spanning trees (4/5/6 faces)
 * - Smooth detached accessory axial retraction & fade during 0% -> 30% unfold
 * - Smooth `Tách mảnh` (0% -> 100%) and `Chưa gò mí <-> Đã gò mí` lock animation
 * - Single-click highlight, double-click Floating Inspector, and right-click Context Menu
 *   for pieces, C1/C2 ends, longitudinal seams, and shared fold edges
 */
export function DuctAssembly({
  config,
  ribPitchMm,
  selection,
  dragSnapStep = 10,
  onUpdateFaceFeature,
  onSelectTarget,
  onOpenInspector,
  onContextMenuTarget: onContextMenuTargetProp,
}: DuctAssemblyProps) {
  const sceneContextMenu = useSceneContextMenu();
  const setOrbitLocked = useSceneOrbitLock();
  const setDragTooltip = useSceneDragTooltip();
  const { camera, gl } = useThree();
  const onContextMenuTarget = onContextMenuTargetProp ?? sceneContextMenu;
  const [hoveredEdgeId, setHoveredEdgeId] = useState<FoldEdgeId | null>(null);
  const materialSet = useMemo(() => createDuctMaterialSet(), []);

  useEffect(() => {
    return () => {
      materialSet.dispose();
    };
  }, [materialSet]);

  const {
    W,
    H,
    L,
    thickness,
    splitMode,
    freeMergeMode,
    customEdgeStates,
    globalSeamType,
    weldOverlapWidth,
    swapSeamRoles,
    seamOverrides,
    c1,
    c2,
    stiffenerRibs,
    showFaceLabels,
    faceFeatures,
  } = config;

  // Build static hierarchical pivot rig ONCE per structural config change —
  // `unfoldProgress`, `explode`, and `seamState` NEVER trigger geometry rebuilds!
  const rig = useMemo(() => {
    const geomConfig: DuctConfig = {
      W,
      H,
      L,
      sheetMaterial: 'galvanized',
      thickness,
      autoSplit: false,
      splitMode,
      freeMergeMode,
      customEdgeStates,
      globalSeamType,
      weldOverlapWidth,
      swapSeamRoles,
      seamOverrides,
      c1,
      c2,
      seamState: 'seamed',
      explode: 0,
      unfoldProgress: 0,
      stiffenerRibs,
      showFaceLabels,
      materialMode: 'realistic',
      faceFeatures,
    };
    return buildUnfoldableDuctRig(geomConfig, ribPitchMm);
  }, [
    W,
    H,
    L,
    thickness,
    splitMode,
    freeMergeMode,
    customEdgeStates,
    globalSeamType,
    weldOverlapWidth,
    swapSeamRoles,
    seamOverrides,
    c1,
    c2,
    stiffenerRibs,
    showFaceLabels,
    faceFeatures,
    ribPitchMm,
  ]);

  useEffect(() => {
    return () => {
      disposeUnfoldableDuctRig(rig);
    };
  }, [rig]);

  const isTech = config.materialMode === 'technical';
  const activeMaterials = isTech
    ? materialSet.technicalMaterials
    : config.sheetMaterial === 'inox'
      ? materialSet.inoxMaterials
      : materialSet.galvanizedMaterials;

  // Dedicated cloned materials for detached End Cap & Straight Collars so 0->30% opacity fade NEVER affects body pieces
  const endCapMaterials = useMemo(
    () => activeMaterials.map((m) => m.clone()),
    [activeMaterials]
  );

  const collarMaterials = useMemo(
    () => activeMaterials.map((m) => m.clone()),
    [activeMaterials]
  );

  // Pre-cloned uniform soft sky-blue surface highlight materials (60fps zero-rebuild on selection change!)
  const pieceSelectedMaterials = useMemo(
    () =>
      activeMaterials.map((m) =>
        cloneMaterialWithSelectionGlow(m, '#38bdf8', isTech ? 0.24 : 0.22)
      ),
    [activeMaterials, isTech]
  );

  const detailSelectedMaterials = useMemo(
    () =>
      activeMaterials.map((m) =>
        cloneMaterialWithSelectionGlow(m, '#38bdf8', isTech ? 0.25 : 0.28)
      ),
    [activeMaterials, isTech]
  );

  const endCapSelectedMaterials = useMemo(
    () =>
      endCapMaterials.map((m) =>
        cloneMaterialWithSelectionGlow(m, '#38bdf8', isTech ? 0.22 : 0.22)
      ),
    [endCapMaterials, isTech]
  );

  const collarSelectedMaterials = useMemo(
    () =>
      collarMaterials.map((m) =>
        cloneMaterialWithSelectionGlow(m, '#38bdf8', isTech ? 0.26 : 0.28)
      ),
    [collarMaterials, isTech]
  );

  const weldBeadMat = isTech
    ? materialSet.weldBeadTechnical
    : config.sheetMaterial === 'inox'
      ? materialSet.weldBeadInox
      : materialSet.weldBeadGalvanized;

  const selectedWeldBeadMat = useMemo(
    () => cloneMaterialWithSelectionGlow(weldBeadMat, '#38bdf8', 0.30),
    [weldBeadMat]
  );

  const selectedAccessoryMats = useMemo(
    () => ({
      bracket: cloneMaterialWithSelectionGlow(
        isTech ? materialSet.bracketTechnical : materialSet.bracketRealistic,
        '#38bdf8',
        isTech ? 0.25 : 0.26
      ),
      structural_flange: cloneMaterialWithSelectionGlow(
        isTech ? materialSet.structuralFlangeTechnical : materialSet.structuralFlangeRealistic,
        '#38bdf8',
        isTech ? 0.25 : 0.26
      ),
      lcct_frame: cloneMaterialWithSelectionGlow(
        isTech ? materialSet.lcctFrameTechnical : materialSet.lcctFrameRealistic,
        '#38bdf8',
        isTech ? 0.25 : 0.26
      ),
      lcct_mesh: cloneMaterialWithSelectionGlow(
        isTech ? materialSet.lcctWireMeshTechnical : materialSet.lcctWireMeshRealistic,
        '#38bdf8',
        0.28
      ),
    }),
    [materialSet, isTech]
  );

  const extraFadeMaterials = useMemo(
    () => [
      ...endCapSelectedMaterials,
      ...collarMaterials,
      ...collarSelectedMaterials,
      selectedAccessoryMats.bracket,
      selectedAccessoryMats.structural_flange,
      selectedAccessoryMats.lcct_frame,
    ],
    [endCapSelectedMaterials, collarMaterials, collarSelectedMaterials, selectedAccessoryMats]
  );

  useEffect(() => {
    return () => {
      endCapMaterials.forEach((m) => m.dispose());
    };
  }, [endCapMaterials]);

  useEffect(() => {
    return () => {
      collarMaterials.forEach((m) => m.dispose());
    };
  }, [collarMaterials]);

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
      endCapSelectedMaterials.forEach((m) => m.dispose());
    };
  }, [endCapSelectedMaterials]);

  useEffect(() => {
    return () => {
      collarSelectedMaterials.forEach((m) => m.dispose());
    };
  }, [collarSelectedMaterials]);

  useEffect(() => {
    return () => {
      selectedWeldBeadMat.dispose();
    };
  }, [selectedWeldBeadMat]);

  useEffect(() => {
    return () => {
      selectedAccessoryMats.bracket.dispose();
      selectedAccessoryMats.structural_flange.dispose();
      selectedAccessoryMats.lcct_frame.dispose();
      selectedAccessoryMats.lcct_mesh.dispose();
    };
  }, [selectedAccessoryMats]);

  const baseEdgeOpacity =
    config.materialMode === 'technical'
      ? 0.62
      : config.sheetMaterial === 'inox'
        ? 0.36
        : 0.42;

  const edgeMaterial = useMemo(() => {
    return new THREE.LineBasicMaterial({
      color: config.materialMode === 'realistic' ? '#0c131f' : '#090e17',
      transparent: true,
      opacity: baseEdgeOpacity,
      depthWrite: false,
    });
  }, [config.materialMode, baseEdgeOpacity]);

  const accessoryEdgeMaterial = useMemo(() => {
    return new THREE.LineBasicMaterial({
      color: config.materialMode === 'realistic' ? '#0c131f' : '#090e17',
      transparent: true,
      opacity: baseEdgeOpacity,
      depthWrite: false,
    });
  }, [config.materialMode, baseEdgeOpacity]);

  useEffect(() => {
    return () => {
      edgeMaterial.dispose();
      accessoryEdgeMaterial.dispose();
    };
  }, [edgeMaterial, accessoryEdgeMaterial]);

  const getAccessoryMaterial = (kind: AccessoryKind, highlighted: boolean) => {
    switch (kind) {
      case 'end_cap':
        return highlighted ? endCapSelectedMaterials : endCapMaterials;
      case 'bracket':
        return highlighted
          ? selectedAccessoryMats.bracket
          : isTech
            ? materialSet.bracketTechnical
            : materialSet.bracketRealistic;
      case 'structural_flange':
        return highlighted
          ? selectedAccessoryMats.structural_flange
          : isTech
            ? materialSet.structuralFlangeTechnical
            : materialSet.structuralFlangeRealistic;
      case 'lcct_frame':
        return highlighted
          ? selectedAccessoryMats.lcct_frame
          : isTech
            ? materialSet.lcctFrameTechnical
            : materialSet.lcctFrameRealistic;
      case 'lcct_mesh':
        return highlighted
          ? selectedAccessoryMats.lcct_mesh
          : isTech
            ? materialSet.lcctWireMeshTechnical
            : materialSet.lcctWireMeshRealistic;
    }
  };

  // Live imperative refs for 60fps zero-allocation transforms
  const pieceRootRefs = useRef<Map<string, THREE.Group>>(new Map());
  const wallHingeRefs = useRef<
    Map<string, { group: THREE.Group; node: WallRigNode; pieceId: string }>
  >(new Map());
  const detailHingeRefs = useRef<
    Map<string, { group: THREE.Group; node: HingeSegmentNode; pieceId: string }>
  >(new Map());
  const accessoryRefs = useRef<Map<string, THREE.Group>>(new Map());
  const collarRefs = useRef<Map<string, THREE.Group>>(new Map());
  const weldGroupRef = useRef<THREE.Group | null>(null);

  const targetSeamLock = config.seamState === 'seamed' ? 1 : 0;
  const explodeRatio = config.explode / 100;
  const unfoldRatio = config.unfoldProgress / 100;

  // Live animated refs updated strictly inside effects & useFrame (React Compiler clean!)
  const animStateRef = useRef<{
    targetSeamLock: number;
    currentSeamLock: number;
    explodeRatio: number;
    unfoldRatio: number;
    rig: typeof rig;
    endCapMaterials: THREE.MeshStandardMaterial[];
    extraFadeMaterials: THREE.MeshStandardMaterial[];
    selectedLcctWireMesh: THREE.MeshStandardMaterial;
    accessoryEdgeMaterial: THREE.LineBasicMaterial;
    baseEdgeOpacity: number;
  }>({
    targetSeamLock,
    currentSeamLock: targetSeamLock,
    explodeRatio,
    unfoldRatio,
    rig,
    endCapMaterials,
    extraFadeMaterials,
    selectedLcctWireMesh: selectedAccessoryMats.lcct_mesh,
    accessoryEdgeMaterial,
    baseEdgeOpacity,
  });

  // Apply pose synchronously on mount and whenever rig/slider props change (zero flash, zero geometry rebuild!)
  useLayoutEffect(() => {
    const st = animStateRef.current;
    st.targetSeamLock = targetSeamLock;
    st.explodeRatio = explodeRatio;
    st.unfoldRatio = unfoldRatio;
    st.rig = rig;
    st.endCapMaterials = endCapMaterials;
    st.extraFadeMaterials = extraFadeMaterials;
    st.selectedLcctWireMesh = selectedAccessoryMats.lcct_mesh;
    st.accessoryEdgeMaterial = accessoryEdgeMaterial;
    st.baseEdgeOpacity = baseEdgeOpacity;

    applyRigTransforms(
      st.rig,
      materialSet,
      st.endCapMaterials,
      st.extraFadeMaterials,
      st.accessoryEdgeMaterial,
      st.baseEdgeOpacity,
      st.currentSeamLock,
      st.explodeRatio,
      st.unfoldRatio,
      pieceRootRefs.current,
      wallHingeRefs.current,
      detailHingeRefs.current,
      accessoryRefs.current,
      collarRefs.current,
      weldGroupRef.current
    );
    const detRetract = evaluateAccessoryRetractFactor(st.unfoldRatio);
    st.selectedLcctWireMesh.opacity = 1 - detRetract * 0.72;
  }, [
    rig,
    materialSet,
    targetSeamLock,
    explodeRatio,
    unfoldRatio,
    endCapMaterials,
    extraFadeMaterials,
    selectedAccessoryMats,
    accessoryEdgeMaterial,
    baseEdgeOpacity,
  ]);

  // Smoothly animate Chưa gò mí <-> Đã gò mí at 60fps via pure rotation updates
  useFrame((_, delta) => {
    const st = animStateRef.current;
    const diff = st.targetSeamLock - st.currentSeamLock;
    if (Math.abs(diff) > 0.001) {
      const step = Math.min(1, delta * 9.5);
      const next = st.currentSeamLock + diff * step;
      st.currentSeamLock = Math.abs(st.targetSeamLock - next) < 0.005 ? st.targetSeamLock : next;
      applyRigTransforms(
        st.rig,
        materialSet,
        st.endCapMaterials,
        st.extraFadeMaterials,
        st.accessoryEdgeMaterial,
        st.baseEdgeOpacity,
        st.currentSeamLock,
        st.explodeRatio,
        st.unfoldRatio,
        pieceRootRefs.current,
        wallHingeRefs.current,
        detailHingeRefs.current,
        accessoryRefs.current,
        collarRefs.current,
        weldGroupRef.current
      );
      const detRetract = evaluateAccessoryRetractFactor(st.unfoldRatio);
      st.selectedLcctWireMesh.opacity = 1 - detRetract * 0.72;
    }
  });

  // Sync live refs cleanly inside effects for window pointer listeners during 3D drag
  const configRef = useRef(config);
  const rigRef = useRef(rig);
  const selectionRef = useRef(selection);
  const dragSnapStepRef = useRef<FeatureDragSnapStep>(dragSnapStep);
  const onUpdateFeatureRef = useRef(onUpdateFaceFeature);
  const suppressNextClickRef = useRef(false);
  const activeDragCleanupRef = useRef<(() => void) | null>(null);
  const [dragCursor, setDragCursor] = useState<'grab' | 'grabbing' | ''>('');

  useEffect(() => {
    const canvasEl = gl.domElement;
    if (dragCursor) {
      canvasEl.style.setProperty('cursor', dragCursor);
    } else {
      canvasEl.style.removeProperty('cursor');
    }
    return () => {
      canvasEl.style.removeProperty('cursor');
    };
  }, [gl, dragCursor]);

  useEffect(() => {
    configRef.current = config;
    rigRef.current = rig;
    selectionRef.current = selection;
    dragSnapStepRef.current = dragSnapStep;
    onUpdateFeatureRef.current = onUpdateFaceFeature;
  }, [config, rig, selection, dragSnapStep, onUpdateFaceFeature]);

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.();
      activeDragCleanupRef.current = null;
    };
  }, []);

  const handleFeatureHover = useCallback((featureId: string | null) => {
    if (activeDragCleanupRef.current) return;
    const cfg = configRef.current;
    const sel = selectionRef.current;
    const canDrag =
      featureId !== null &&
      sel?.kind === 'feature' &&
      sel.featureId === featureId &&
      cfg.unfoldProgress < 2 &&
      cfg.explode < 2 &&
      Boolean(onUpdateFeatureRef.current);
    setDragCursor(canDrag ? 'grab' : '');
  }, []);

  const handleSelectedFeaturePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>, featureId: string) => {
      if (e.nativeEvent.button !== 0) return;
      const sel = selectionRef.current;
      if (sel?.kind !== 'feature' || sel.featureId !== featureId) return;
      const cfg = configRef.current;
      if (cfg.unfoldProgress >= 2 || cfg.explode >= 2) return;
      if (!onUpdateFeatureRef.current) return;
      const startItem = cfg.faceFeatures?.find((f) => f.id === featureId);
      if (!startItem) return;

      const axes = rigRef.current.faceWorldAxes[startItem.face];
      if (!axes) return;

      // Synchronously stop propagation & lock OrbitControls BEFORE camera controls start rotating
      e.stopPropagation();
      activeDragCleanupRef.current?.();
      setOrbitLocked(true);

      const startRes = resolveFaceFeature(startItem, cfg);
      const ex = new THREE.Vector3(axes.ex[0], axes.ex[1], axes.ex[2]);
      const ey = new THREE.Vector3(axes.ey[0], axes.ey[1], axes.ey[2]);
      const ez = new THREE.Vector3(axes.ez[0], axes.ez[1], axes.ez[2]);
      const startHitWorld = e.point.clone();
      const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(ey, startHitWorld);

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
          onUpdateFeatureRef.current?.(featureId, patchToApply);
        }
      };

      const onWindowMove = (ev: PointerEvent) => {
        if (!didMove) {
          if (Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 3) return;
          didMove = true;
          setDragCursor('grabbing');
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
        const dLocalX = deltaW.dot(ex) / MM_TO_M;
        const dLocalZ = deltaW.dot(ez) / MM_TO_M;
        const step = dragSnapStepRef.current;
        const currentItem =
          configRef.current.faceFeatures?.find((f) => f.id === featureId) ?? startItem;
        const dragRes = computeDraggedFeaturePatch(
          currentItem,
          configRef.current,
          startRes.centerX + dLocalX,
          startRes.centerZ + dLocalZ,
          step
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
                  onUpdateFeatureRef.current?.(featureId, p);
                }
              });
            }
          } else {
            onUpdateFeatureRef.current?.(featureId, dragRes.patch);
          }
        }
      };

      const cleanup = () => {
        flushPending();
        window.removeEventListener('pointermove', onWindowMove);
        window.removeEventListener('pointerup', onWindowUp);
        window.removeEventListener('pointercancel', onWindowUp);
        activeDragCleanupRef.current = null;
        setDragCursor('');
        setOrbitLocked(false);
        setDragTooltip(null);
      };

      const onWindowUp = () => {
        const moved = didMove;
        cleanup();
        if (moved) {
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 60);
        }
      };

      activeDragCleanupRef.current = cleanup;
      window.addEventListener('pointermove', onWindowMove);
      window.addEventListener('pointerup', onWindowUp);
      window.addEventListener('pointercancel', onWindowUp);
    },
    [camera, gl, setDragTooltip, setOrbitLocked]
  );

  // Single-click ONLY selects & highlights (does NOT open Floating Inspector, does NOT toggle off so dblclick works smoothly)
  const handleClickTarget = (
    e: ThreeEvent<MouseEvent>,
    target: NonNullable<SelectionTarget>
  ) => {
    if (suppressNextClickRef.current) return;
    if (e.delta > 4) return;
    e.stopPropagation();
    onSelectTarget(target);
  };

  // Double-click opens Floating Inspector for the clicked piece, end, seam, or edge
  const handleDoubleClickTarget = (
    e: ThreeEvent<MouseEvent>,
    target: NonNullable<SelectionTarget>
  ) => {
    if (suppressNextClickRef.current) return;
    if (e.delta > 4) return;
    e.stopPropagation();
    onOpenInspector(target);
  };

  const selectedPartCode = selection?.kind === 'piece' ? selection.partCode : null;
  const selectedEdgeId = selection?.kind === 'edge' ? selection.edgeId : null;
  const detFadeOpacity = 1 - evaluateAccessoryRetractFactor(config.unfoldProgress / 100) * 0.72;
  const showEdgeHitStrips = config.explode < 2 && config.unfoldProgress < 2;
  const visibleEdgeStrips = useMemo(() => {
    if (!showEdgeHitStrips) return [];
    // In freeMergeMode show ALL active shared edges (body + end caps) interactively.
    // In standard mode, only attach subtle edge hit strips on 'bend' edges so normal seam/end hits stay crisp.
    return freeMergeMode
      ? rig.edgeHitStrips
      : rig.edgeHitStrips.filter((s) => s.mode === 'bend' || s.edgeId === selectedEdgeId);
  }, [showEdgeHitStrips, freeMergeMode, rig.edgeHitStrips, selectedEdgeId]);

  return (
    <group name="duct-assembly-root">
      {/* Hierarchical Sheet-Metal Duct Pieces (60fps zero-rebuild pivot tree) */}
      {rig.pieces.map((piece) => {
        const isSelected = selectedPartCode === piece.partCode;

        return (
          <group
            key={piece.id}
            name={`piece-${piece.partCode}`}
            ref={(el) => {
              if (el) pieceRootRefs.current.set(piece.id, el);
              else pieceRootRefs.current.delete(piece.id);
            }}
          >
            <WallBranch
              node={piece.rootWall}
              partCode={piece.partCode}
              selection={selection}
              isSelected={isSelected}
              showFaceLabels={showFaceLabels}
              activeMaterials={activeMaterials}
              pieceSelectedMaterials={pieceSelectedMaterials}
              detailSelectedMaterials={detailSelectedMaterials}
              edgeMaterial={edgeMaterial}
              onRegisterWallHinge={(id, grp, node) => {
                if (grp) wallHingeRefs.current.set(id, { group: grp, node, pieceId: piece.id });
                else wallHingeRefs.current.delete(id);
              }}
              onRegisterDetailHinge={(id, grp, node) => {
                if (grp) detailHingeRefs.current.set(id, { group: grp, node, pieceId: piece.id });
                else detailHingeRefs.current.delete(id);
              }}
              onClickTarget={handleClickTarget}
              onDoubleClickTarget={handleDoubleClickTarget}
              onContextTarget={onContextMenuTarget}
              onFeaturePointerDown={handleSelectedFeaturePointerDown}
              onFeatureHover={handleFeatureHover}
            />
          </group>
        );
      })}

      {/* Interactive Shared Edge Hit Strips (Face–Edge Graph: click / double-click / right-click in 3D) */}
      {visibleEdgeStrips.map((strip) => (
        <EdgeHitStripMesh
          key={strip.edgeId}
          strip={strip}
          freeMergeMode={freeMergeMode}
          selected={selectedEdgeId === strip.edgeId}
          hovered={hoveredEdgeId === strip.edgeId}
          onHover={setHoveredEdgeId}
          onClickTarget={handleClickTarget}
          onDoubleClickTarget={handleDoubleClickTarget}
          onContextTarget={onContextMenuTarget}
        />
      ))}

      {/* Longitudinal Weld Beads (hidden automatically when exploding or unfolding) */}
      <group ref={weldGroupRef} name="weld-beads-group">
        {rig.weldBeads.map((bead) => {
          const seamTarget: NonNullable<SelectionTarget> = {
            kind: 'seam',
            cornerId: bead.cornerId,
          };
          const isBeadSelected = Boolean(
            (selection?.kind === 'seam' && selection.cornerId === bead.cornerId) ||
              (selection?.kind === 'edge' && selection.edgeId === bead.cornerId)
          );
          return (
            <mesh
              key={bead.id}
              name={bead.id}
              geometry={bead.geometry}
              material={isBeadSelected ? selectedWeldBeadMat : weldBeadMat}
              castShadow
              onClick={(e) => handleClickTarget(e, seamTarget)}
              onDoubleClick={(e) => handleDoubleClickTarget(e, seamTarget)}
              onPointerUp={(e) => onContextMenuTarget(e, seamTarget)}
            />
          );
        })}
      </group>

      {/* Detached Stage 2 End Accessories (smooth 0->30% axial retract + fade during unfold) */}
      {rig.accessories.map((acc) => {
        const isPieceSelected = Boolean(acc.partCode && selectedPartCode === acc.partCode);
        const isEndSelected = Boolean(
          acc.endKey && selection?.kind === 'end' && selection.endKey === acc.endKey
        );
        const isAccHighlighted = isPieceSelected || isEndSelected;
        const capFace: FaceId | undefined =
          acc.kind === 'end_cap' && acc.endKey
            ? acc.endKey === 'c1'
              ? 'cap_c1'
              : 'cap_c2'
            : undefined;
        const accTarget: NonNullable<SelectionTarget> | null = acc.partCode
          ? { kind: 'piece', partCode: acc.partCode, ...(capFace ? { face: capFace } : {}) }
          : acc.endKey
            ? { kind: 'end', endKey: acc.endKey }
            : null;
        const detachedHoleGroup =
          acc.kind === 'end_cap'
            ? rig.detachedCapHoleInteractives.find((g) => g.accId === acc.id)
            : undefined;

        return (
          <group
            key={acc.id}
            name={acc.partCode ? `piece-${acc.partCode}` : acc.id}
            ref={(el) => {
              if (el) accessoryRefs.current.set(acc.id, el);
              else accessoryRefs.current.delete(acc.id);
            }}
          >
            <mesh
              geometry={acc.geometry}
              material={getAccessoryMaterial(acc.kind, isAccHighlighted)}
              castShadow={acc.kind !== 'lcct_mesh' && config.unfoldProgress < 5}
              receiveShadow
              onClick={accTarget ? (e) => handleClickTarget(e, accTarget) : undefined}
              onDoubleClick={accTarget ? (e) => handleDoubleClickTarget(e, accTarget) : undefined}
              onPointerUp={accTarget ? (e) => onContextMenuTarget(e, accTarget) : undefined}
            />
            {acc.edgesGeometry && (
              <lineSegments geometry={acc.edgesGeometry} material={accessoryEdgeMaterial} />
            )}
            {showFaceLabels &&
              acc.faceLabels &&
              acc.faceLabels.map((lbl) => (
                <InnerFaceDecal
                  key={lbl.id}
                  label={lbl}
                  face={capFace}
                  selected={isPieceSelected}
                  opacity={detFadeOpacity}
                  onClickTarget={handleClickTarget}
                  onDoubleClickTarget={handleDoubleClickTarget}
                  onContextTarget={onContextMenuTarget}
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
                        onPointerUp={(e) => onContextMenuTarget(e, featTarget)}
                      >
                        <meshBasicMaterial
                          transparent
                          opacity={0}
                          depthWrite={false}
                          side={THREE.DoubleSide}
                        />
                      </mesh>
                      {isFeatSel && (
                        <mesh geometry={hi.highlightRimGeometry} renderOrder={5}>
                          <meshBasicMaterial
                            color="#38bdf8"
                            transparent
                            opacity={0.9 * detFadeOpacity}
                            side={THREE.DoubleSide}
                            depthWrite={false}
                          />
                        </mesh>
                      )}
                    </group>
                  );
                })}
              </group>
            )}
          </group>
        );
      })}

      {/* Phase 8A: Detached Straight Collars (Round / Oval / Square with 8 outer end types) */}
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
              if (el) collarRefs.current.set(collar.id, el);
              else collarRefs.current.delete(collar.id);
            }}
          >
            <mesh
              geometry={collar.geometry}
              material={isCollarSelected ? collarSelectedMaterials : collarMaterials}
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
              onPointerUp={(e) => onContextMenuTarget(e, featTarget)}
            />
            {collar.edgesGeometry && (
              <lineSegments geometry={collar.edgesGeometry} material={accessoryEdgeMaterial} />
            )}
            {collar.subAccessories.map((sa) => (
              <group key={sa.id} name={sa.id}>
                <mesh
                  geometry={sa.geometry}
                  material={getAccessoryMaterial(sa.kind, isCollarSelected)}
                  castShadow={sa.kind !== 'lcct_mesh' && config.unfoldProgress < 5}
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
                  onPointerUp={(e) => onContextMenuTarget(e, featTarget)}
                />
                {sa.edgesGeometry && (
                  <lineSegments geometry={sa.edgesGeometry} material={accessoryEdgeMaterial} />
                )}
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}
