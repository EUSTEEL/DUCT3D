import type { FaceId } from '../../core/types/duct';
export type {
  AccessDoorHardwareCount,
  AccessDoorHingeEdge,
  AccessDoorVariant,
  CollarOuterEndType,
  CollarSideId,
  DiameterToleranceMode,
  FaceFeatureCategory,
  FaceFeatureItem,
  FeatureAttachmentType,
  FeatureDragSnapStep,
  HangingLugHoleDiameter,
  HangingLugHoleShape,
  HangingLugRotationDeg,
  HangingLugStyle,
  HoleShapeType,
  OvalOrientation,
  OvalSizingMode,
  PositionRefEdge,
  RectCollarBaseMode,
  StiffenerVSpec,
  StiffenerVThickness,
  TieRodAxis,
  TieRodPatternCount,
  TieRodSize,
} from '../../core/types/faceFeature';
import type {
  AccessDoorHardwareCount,
  AccessDoorHingeEdge,
  CollarSideId,
  FaceFeatureCategory,
  FaceFeatureItem,
  FeatureDragSnapStep,
  HangingLugHoleDiameter,
  HoleShapeType,
  OvalOrientation,
  RectCollarBaseMode,
  StiffenerVSpec,
  StiffenerVThickness,
  TieRodAxis,
  TieRodPatternCount,
  TieRodSize,
} from '../../core/types/faceFeature';

/**
 * Data contracts for Phân hệ 8 — Gắn mặt & Gia cường (`src/addons/face-features/`).
 * - Đợt 8A: Lỗ trổ (Vuông/Chữ nhật, Tròn, Elip Oval dẹt Dạng 1) & Cổ trích thẳng rời.
 * - Đợt 8B: Nắp thăm (bulong tai chuồn), Cửa thăm (Tôn & EI), Ống ren chờ & Tai treo.
 */

export type FaceFeatureKind =
  | 'hole_cutout'
  | 'branch_takeoff'
  | 'collar_spigot'
  | 'access_door'
  | 'hanging_bracket'
  | 'tie_rod'
  | 'angle_stiffener_v'
  | 'turning_vane'
  | 'neck_offset';

export const FACE_FEATURE_LABELS: Record<FaceFeatureKind, string> = {
  hole_cutout: 'Lỗ trổ trên vách',
  branch_takeoff: 'Chân rẽ',
  collar_spigot: 'Cổ trích',
  access_door: 'Cửa thăm',
  hanging_bracket: 'Tai treo',
  tie_rod: 'Tyren xuyên tâm',
  angle_stiffener_v: 'V gia cường',
  turning_vane: 'Cánh hướng dòng',
  neck_offset: 'Giật cổ',
};

/** 2 user-facing hole creation kinds from Phase 8A (kept for compatibility) */
export type CreationHoleKind = 'rect' | 'round';

/** Unified user-facing creation kinds across Phase 8A + 8B + 8C */
export type CreationFeatureKind =
  | 'rect'
  | 'round'
  | 'inspection_hatch'
  | 'access_door'
  | 'threaded_nipple'
  | 'hanging_lug'
  | 'tie_rod'
  | 'inner_v_stiffener'
  | 'outer_v_frame';

export const ACCESS_DOOR_HINGE_LABELS: Record<AccessDoorHingeEdge, string> = {
  left: 'Trái',
  right: 'Phải',
  top: 'Trên',
  bottom: 'Dưới',
};

export const ACCESS_DOOR_HARDWARE_COUNTS: readonly AccessDoorHardwareCount[] = [1, 2, 3] as const;

export const HANGING_LUG_HOLE_DIAMETERS: readonly HangingLugHoleDiameter[] = [8, 10, 12] as const;
export const HANGING_LUG_ROTATIONS: readonly number[] = [0, 90, 180, 270] as const;

export const THREADED_NIPPLE_DIAMETER_PRESETS: readonly number[] = [15, 20, 25, 32, 40] as const;

export const TIE_ROD_SIZES: readonly TieRodSize[] = ['M10', 'M12'] as const;
export const TIE_ROD_PATTERN_COUNTS: readonly TieRodPatternCount[] = [1, 2, 4, 5, 6, 7, 9] as const;

export const STIFFENER_V_SPECS: readonly StiffenerVSpec[] = ['V30x30', 'V40x40', 'V50x50'] as const;
export const STIFFENER_V_THICKNESSES: readonly StiffenerVThickness[] = [2, 3, 4] as const;

export const OUTER_V_FRAME_TIE_ROD_COUNTS: readonly number[] = [1, 2, 3, 4] as const;

export const FEATURE_DRAG_SNAP_STEPS: readonly FeatureDragSnapStep[] = [10, 20, 50, 0] as const;

export const HOLE_SHAPE_LABELS: Record<HoleShapeType, string> = {
  rect: 'Vuông',
  round: 'Tròn',
  oval: 'Tròn (Bóp Elip)',
};

export type DuctFaceId = FaceId;

/**
 * Per-face mirror capability descriptor attached to `FaceMetrics`.
 * On straight rectangular ducts, all 6 faces support both mirror axes and opposite faces
 * (with end-cap oppositeFaceId dynamically null if the opposite end cap is disabled).
 * Future non-symmetric products (Côn thu, Cút, Z, Tê) declare false / null here so UI adapts automatically.
 */
export interface FaceMirrorCapability {
  /** Cho phép đối xứng dọc (KN1 <-> KN2) trên mặt này */
  canMirrorAlongLength: boolean;
  /** Cho phép đối xứng ngang (mép 1 <-> mép 2) trên mặt này */
  canMirrorAcrossWidth: boolean;
  /** Mặt đối diện tương đương; null nếu phụ kiện không đối xứng hoặc mặt đối diện chưa bật */
  oppositeFaceId: DuctFaceId | null;
}

export interface FaceAxisInfo {
  /** Corresponding face-local coordinate axis in getFaceBasis3D ('x' or 'z') */
  localAxis: 'x' | 'z';
  spanMm: number;
  label: string;
  refALabel: string;
  refBLabel: string;
  /** Sign of refA edge in localAxis (+1 means refA is at +span/2, -1 means at -span/2) */
  refASign: 1 | -1;
}

export type FacePlanarRegionId = 'body' | 'collar_c1' | 'collar_c2';

/**
 * Describes one flat planar sub-region along Axis 1 of a multi-segment face
 * (e.g., Côn thu sloped main trapezoid `'body'` and optional `'collar_c1'` / `'collar_c2'` Mặt chuyển vuông).
 */
export interface FacePlanarRegion {
  id: FacePlanarRegionId;
  label: string;
  /** Start/end coordinates along Axis 1 measured from refA (Kết nối 1) in mm */
  d1StartMm: number;
  d1EndMm: number;
  /** Safety padding (mm) kept clear of interior fold lines so features never straddle a bend */
  padStartMm: number;
  padEndMm: number;
}

export interface FaceAxisFrame {
  face: DuctFaceId;
  isEndCap: boolean;
  dimX: number;
  dimZ: number;
  axis1: FaceAxisInfo;
  axis2: FaceAxisInfo;
  mirrorCapability: FaceMirrorCapability;
  /** Optional piecewise-planar sub-regions along Axis 1 (omitted on simple straight rectangular faces) */
  planarRegions?: readonly FacePlanarRegion[];
  /**
   * Optional exact transverse polygon bounds evaluator for non-rectangular faces (e.g. Côn thu trapezoid).
   * Given Axis-1 interval `[d1StartMm, d1EndMm]` (from refA), returns safe `[minU, maxU]` along local X (`eU`).
   */
  evalAxis2BoundsForAxis1Interval?: (
    d1StartMm: number,
    d1EndMm: number
  ) => { minU: number; maxU: number; spanMm: number; midU: number };
  /**
   * Optional pointwise transverse bounds evaluator at a single Axis-1 coordinate `d1Mm` (from refA),
   * enabling exact 4-corner clamping of rotated `Cửa thăm` & `Tai treo` inside trapezoids!
   */
  evalAxis2BoundsAtAxis1?: (
    d1Mm: number
  ) => { minU: number; maxU: number; spanMm: number; midU: number };
  /**
   * Optional evaluator returning exact perpendicular angles (rad) of the two side seam edges
   * in face-local (x, z) space for automatic Tai treo alignment & magnetic rotation snapping.
   */
  evalSideEdgePerpAnglesRad?: (
    d1StartMm: number,
    d1EndMm: number
  ) => {
    uStartPerpRad: number;
    uEndPerpRad: number;
    uStartEdgeLabel: string;
    uEndEdgeLabel: string;
  };
}

/** Semantic alias for per-face geometric metrics & mirror capabilities (ready for Côn thu, Cút, Z, Tê) */
export type FaceMetrics = FaceAxisFrame;

/** Exact piercing point & normal solution at one end of a curved/bent tie rod */
export interface TieRodEndpointSolution {
  wall: 'top' | 'bottom' | 'left' | 'right';
  regionId: FacePlanarRegionId;
  /** Exact 3D piercing point on the wall's inner surface (mm, world coordinates) */
  pierceWorldMm: { x: number; y: number; z: number };
  /** Unit inward normal of the pierced wall surface */
  inwardNormal: { x: number; y: number; z: number };
  /** Exact hole center in the wall's unfolded local coordinate frame (lx = u, lz = v - L_dev/2) */
  holeLocalX: number;
  holeLocalZ: number;
  /** True when this end pierces a sloped/tilted wall requiring a smooth 5–10 cm bend */
  isSloped: boolean;
  /** Unsigned tilt angle (rad) between main shaft axis and inwardNormal */
  slopeAngleRad: number;
  /** Bend apex distance along main shaft direction from straight-line wall hit (mm) */
  bendApexDistMm: number;
  /** Circular-arc tangent distance T (mm) from bend apex to straight shaft & straight exit stub */
  bendTangentMm: number;
}

/** Full 3D + 2D geometric solution for a bent/straight tie rod spanning two opposite faces */
export interface CurvedTieRodSolution {
  axis: TieRodAxis;
  primaryEnd: TieRodEndpointSolution;
  oppositeEnd: TieRodEndpointSolution;
  /** Straight clear distance between opposite inner walls at the shaft position (mm) */
  clearSpanMm: number;
  /** World Z (mm) and transverse coordinate (X for vertical, Y for horizontal) of straight middle shaft */
  shaftWorldZ: number;
  shaftTransverseMm: number;
}

/**
 * Dependency-inversion host geometry adapter enabling Phase 8 (`src/addons/face-features/`)
 * to mount natively onto non-rectangular products (`Côn thu`, `Cút`, `Z`, `Tê`) without importing `products/`.
 */
export interface FaceHostAdapter {
  /** Returns live FaceMetrics (including trapezoid bounds, planar regions, and mirror capabilities) */
  getFaceMetrics: (face: DuctFaceId) => FaceMetrics;
  /** Default tie-rod axis (parallel to shorter average cross-section side) */
  getDefaultTieRodAxis: () => TieRodAxis;
  /** Display span (mm) shown in Tie Rod inspector axis buttons */
  getTieRodAxisSpanMm: (axis: TieRodAxis) => { minMm: number; maxMm: number; avgMm: number };
  /** Optional custom proportional tie-rod layout builder (e.g. trapezoid S(z) scaling) */
  buildTieRodPatternBatch?: (
    pattern: TieRodPatternCount,
    opts: { size: TieRodSize; axis: TieRodAxis }
  ) => FaceFeatureItem[];
  /** Optional bent-end tie rod geometric solver (syncs 3D bent shaft, 3D holes, 2D/DXF Ø12/Ø14 holes) */
  solveTieRod?: (item: FaceFeatureItem) => CurvedTieRodSolution | null;
}

/** Result of centralized face-bounds clamping (`clampToFaceBounds`) */
export interface FaceBoundsClampResult {
  marginAxis1A: number;
  marginAxis1B: number;
  marginAxis2A: number;
  marginAxis2B: number;
  centerX: number;
  centerZ: number;
  wasClamped: boolean;
  /** Active planar sub-region ('body' | 'collar_c1' | 'collar_c2') on multi-region faces */
  regionId?: FacePlanarRegionId;
  /** Actual local Axis-2 span (mm) at the clamped Axis-1 interval on trapezoidal faces */
  localAxis2SpanMm?: number;
}

export interface FaceFeatureWarning {
  code: 'oval_degenerate' | 'oval_too_narrow' | 'out_of_bounds' | 'near_flange_or_seam' | 'overlap';
  message: string;
}

export interface ResolvedCollarSide {
  side: CollarSideId;
  label: string;
  mode: RectCollarBaseMode;
  autoMode: RectCollarBaseMode;
  isOverridden: boolean;
  marginMm: number;
}

/**
 * Fully resolved geometric & engineering evaluation of a single FaceFeatureItem
 * in face-local coordinates matching `getFaceBasis3D` (x ∈ [-dimX/2, +dimX/2], z ∈ [-dimZ/2, +dimZ/2]).
 */
export interface ResolvedFaceFeature {
  item: FaceFeatureItem;
  /** Optional unique ID when a single feature projects multiple cutouts across faces (tie_rod / outer_v_frame) */
  virtualId?: string;
  /** True when projected onto the opposite face of a through-duct tie_rod (flips 2D drag X axis cleanly) */
  isOppositeProjection?: boolean;
  /** True when feature only drags along longitudinal Axis 1 (Thanh V trong & Khung V ngoài) */
  isDragAxis1Only?: boolean;
  /** Active planar sub-region ('body' | 'collar_c1' | 'collar_c2') on multi-region faces like Côn thu */
  regionId?: FacePlanarRegionId;
  /** Actual local Axis-2 width (mm) at this feature's longitudinal position on trapezoidal faces */
  localAxis2SpanMm?: number;
  /** Normalized category (defaults to 'hole_collar') */
  featureCategory: FaceFeatureCategory;
  /** True if this feature cuts a real hole through the duct wall & deducts S Phôi & exports to DXF CUT; FALSE for Tai treo & non-cutout stiffeners */
  cutsHole: boolean;
  frame: FaceAxisFrame;

  /** Bounding spans along face-local X and Z (mm) — hole size when cutsHole=true, base footprint when Tai treo */
  holeSpanX: number;
  holeSpanZ: number;
  /** Bounding spans along user Axis 1 and Axis 2 (mm) */
  holeSpanAxis1: number;
  holeSpanAxis2: number;
  /** Exact rotation angle (rad) in face-local (x, z) space for rotated Cửa thăm & Tai treo (0 = axis-aligned) */
  rotationRad?: number;
  /** Unrotated width along local X and length along local Z (mm) before rotation */
  unrotatedSpanX?: number;
  unrotatedSpanZ?: number;
  /** Automatic perpendicular angle (rad) of nearest seam edge for Tai treo (0 on straight walls) */
  autoSeamPerpRad?: number;
  /** Human-readable label of the nearest seam edge driving Tai treo default orientation */
  nearestSeamEdgeLabel?: string;

  /** Feature center in face-local coordinates (mm) */
  centerX: number;
  centerZ: number;

  /** Computed margins from edges to face edges (mm, may be negative if out of bounds) */
  marginAxis1A: number;
  marginAxis1B: number;
  marginAxis2A: number;
  marginAxis2B: number;

  /** Round hole & collar actual diameters (mm) */
  holeDiameterMm: number;
  collarDiameterMm: number;

  /** Oval (Type 1) actual dimensions (mm) */
  ovalHoleBMm: number;
  ovalHoleAMm: number;
  ovalCollarBMm: number;
  ovalCollarAMm: number;
  ovalStraightSMm: number;
  /** Which face-local axis carries the oval's major axis A ('x' or 'z') */
  ovalMajorLocalAxis: 'x' | 'z';
  /** Which user axis is squeezed by oval B ('axis1' or 'axis2') */
  ovalSqueezeUserAxis: 'axis1' | 'axis2';

  /** Collar / Nipple protruding length (mm) */
  collarLengthMm: number;
  /** Round & oval inward flange width pressing against inner duct face (fixed 10 mm per workshop spec) */
  inwardFlangeMm: number;
  /** Rectangular collar resolved base edge modes (auto edge-touch + user overrides) */
  rectBaseSides: Record<CollarSideId, ResolvedCollarSide>;

  /** Exact cutout area subtracted from blank area S Phôi (0 for Tai treo!) */
  cutoutAreaMm2: number;
  cutoutAreaM2: number;

  /** Non-blocking yellow workshop warnings */
  warnings: FaceFeatureWarning[];

  /** Compact human-readable Vietnamese label */
  shortLabel: string;
  /** Detail dimension subtitle */
  detailLabel: string;
}

export interface OvalSqueezeSuggestion {
  needed: boolean;
  suggestedMarginMm: number;
  targetOrientation: OvalOrientation;
  squeezeSpanMm: number;
}

export interface DragFeatureResult {
  patch: Partial<FaceFeatureItem>;
  changed: boolean;
  tooltipText: string;
  margin1A: number;
  margin2A: number;
}

/** Legacy lightweight placeholder retained for backwards compatibility */
export interface FaceFeatureAttachment {
  id: string;
  kind: FaceFeatureKind;
  face: FaceId;
  offsetXMm: number;
  offsetYMm: number;
  widthMm?: number;
  heightMm?: number;
  diameterMm?: number;
  note?: string;
}
