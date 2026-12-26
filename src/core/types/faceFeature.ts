import type { EndConnectionConfig, EndConnectionType, FaceId } from './duct';

/**
 * Pure core data contracts for face-mounted features (Phân hệ 8).
 * Kept in `src/core/types/` so `core/` remains 100% independent with strict
 * unidirectional imports (`addons/` and `products/` import from `core/`, never reverse).
 */

export type FaceFeatureCategory =
  | 'hole_collar'
  | 'inspection_hatch'
  | 'access_door'
  | 'threaded_nipple'
  | 'hanging_lug'
  | 'tie_rod'
  | 'inner_v_stiffener'
  | 'outer_v_frame';

export type HoleShapeType = 'rect' | 'round' | 'oval';

export type AccessDoorVariant = 'sheet_metal' | 'ei_fire';
export type AccessDoorHingeEdge = 'left' | 'right' | 'top' | 'bottom';
export type AccessDoorHardwareCount = 1 | 2 | 3;

export type HangingLugStyle = 'v_bracket' | 'u_bracket';
export type HangingLugHoleShape = 'oval' | 'round';
export type HangingLugHoleDiameter = 8 | 10 | 12;
export type HangingLugRotationDeg = number;

export type TieRodSize = 'M10' | 'M12';
export type TieRodAxis = 'vertical' | 'horizontal';
export type TieRodPatternCount = 1 | 2 | 4 | 5 | 6 | 7 | 9;

export type StiffenerVSpec = 'V30x30' | 'V40x40' | 'V50x50';
export type StiffenerVThickness = 2 | 3 | 4;

export type FeatureDragSnapStep = 10 | 20 | 50 | 0;

export type DiameterToleranceMode = 'hole_exact' | 'collar_exact';
export type OvalSizingMode = 'two_margins' | 'direct_b';
export type OvalOrientation = 'along_axis1' | 'along_axis2';
export type PositionRefEdge = 'refA' | 'refB';
export type FeatureAttachmentType = 'none' | 'straight_collar';
export type CollarOuterEndType = Exclude<EndConnectionType, 'end_cap'>;
export type CollarSideId = 'a1_refA' | 'a1_refB' | 'a2_refA' | 'a2_refB';
export type RectCollarBaseMode = 'out' | 'straight';

/**
 * Primary persistent configuration item for any face feature attached to a duct face.
 */
export interface FaceFeatureItem {
  id: string;
  enabled: boolean;
  featureCategory?: FaceFeatureCategory;
  face: FaceId;
  holeType: HoleShapeType;

  rectWidthMm: number;
  rectLengthMm: number;

  diameterMm: number;
  diameterToleranceMode: DiameterToleranceMode;

  ovalOrientation: OvalOrientation;
  ovalSizingMode: OvalSizingMode;
  ovalSymmetric?: boolean;
  ovalMargin1Mm: number;
  ovalMargin2Mm: number;
  ovalDirectBMm: number;

  axis1Ref: PositionRefEdge;
  axis1OffsetMm: number;
  axis1Centered: boolean;

  axis2Ref: PositionRefEdge;
  axis2OffsetMm: number;
  axis2Centered: boolean;

  attachmentType: FeatureAttachmentType;
  collarLengthMm: number;
  rollBeadsEnabled: boolean;
  rectBaseFlangeWidthMm: number;
  rectBaseEdgeOverrides: Partial<Record<CollarSideId, RectCollarBaseMode>>;
  rectOuterEnd: EndConnectionConfig;

  accessDoorVariant?: AccessDoorVariant;
  accessDoorHingeEdge?: AccessDoorHingeEdge;
  accessDoorHingeCount?: AccessDoorHardwareCount;
  accessDoorLatchCount?: AccessDoorHardwareCount;
  accessDoorFreeRotate?: boolean;
  accessDoorRotationDeg?: number;

  nippleLengthMm?: number;

  lugStyle?: HangingLugStyle;
  lugWidthMm?: number;
  lugBaseLegMm?: number;
  lugProjectLegMm?: number;
  lugThicknessMm?: number;
  lugHoleDiameterMm?: HangingLugHoleDiameter;
  lugHoleShape?: HangingLugHoleShape;
  lugRotationDeg?: HangingLugRotationDeg;
  lugFreeRotate?: boolean;

  tieRodSize?: TieRodSize;
  tieRodAxis?: TieRodAxis;
  stiffenerVSpec?: StiffenerVSpec;
  stiffenerVThicknessMm?: StiffenerVThickness;
  outerVFrameTieRodEnabled?: boolean;
  outerVFrameTieRodCount?: number;
  outerVFrameTieRodPositionsMm?: number[];
}
