import type { EndConnectionConfig, EndConnectionType, FaceId } from '../../core/types/duct';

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

/**
 * Top-level feature category in Phase 8A + 8B + 8C:
 * - 'hole_collar' (default when omitted): Lỗ trổ & Cổ trích thẳng rời
 * - 'inspection_hatch': Nắp thăm bắt bulong tai chuồn (khung cổ nhô 30 mm, bẻ vào 20 mm, nắp úp bẻ 10 mm)
 * - 'access_door': Cửa thăm lắp chìm bằng mặt (Cửa thăm tôn | Cửa thăm EI)
 * - 'threaded_nipple': Ống ren chờ (có khoét lỗ tròn ØD, nửa chân trơn hàn vào tôn, nửa ngoài tiện ren)
 * - 'hanging_lug': Tai treo gắn mặt ngoài (KHÔNG khoét lỗ, KHÔNG vào DXF)
 * - 'tie_rod': Tyren tăng cứng xuyên 2 mặt đối diện (khoét lỗ Ø12 cho M10 / Ø14 cho M12, long đen + ê-cu trong/ngoài, đầu ren nhô 5 mm)
 * - 'inner_v_stiffener': Thanh V gia cường hàn áp mặt trong thành ống (KHÔNG khoét lỗ, KHÔNG vào DXF)
 * - 'outer_v_frame': Khung V gia cường bọc 4 mặt ngoài (tùy chọn xỏ tyren xuyên cánh V -> chỉ xuất lỗ tyren vào DXF & trừ S Phôi)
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

/** 3 supported internal hole cutout shapes in Phase 8A ('oval' is toggled via Bóp Elip inside Round) */
export type HoleShapeType = 'rect' | 'round' | 'oval';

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

/** Access door leaf variants (Đợt 8B) */
export type AccessDoorVariant = 'sheet_metal' | 'ei_fire';

/**
 * Hinge edge for Cửa thăm mapped cleanly to external face viewing directions:
 * 'left' (Trái), 'right' (Phải), 'top' (Trên), 'bottom' (Dưới)
 */
export type AccessDoorHingeEdge = 'left' | 'right' | 'top' | 'bottom';

export const ACCESS_DOOR_HINGE_LABELS: Record<AccessDoorHingeEdge, string> = {
  left: 'Trái',
  right: 'Phải',
  top: 'Trên',
  bottom: 'Dưới',
};

/** Selectable hinge / latch count on Cửa thăm (Đợt 8B) */
export type AccessDoorHardwareCount = 1 | 2 | 3;
export const ACCESS_DOOR_HARDWARE_COUNTS: readonly AccessDoorHardwareCount[] = [1, 2, 3] as const;

/** Hanging lug profile styles (Đợt 8B) */
export type HangingLugStyle = 'v_bracket' | 'u_bracket';
export type HangingLugHoleShape = 'oval' | 'round';
export type HangingLugHoleDiameter = 8 | 10 | 12;
export type HangingLugRotationDeg = number;

export const HANGING_LUG_HOLE_DIAMETERS: readonly HangingLugHoleDiameter[] = [8, 10, 12] as const;
export const HANGING_LUG_ROTATIONS: readonly number[] = [0, 90, 180, 270] as const;

export const THREADED_NIPPLE_DIAMETER_PRESETS: readonly number[] = [15, 20, 25, 32, 40] as const;

// --- Đợt 8C: Tyren tăng cứng, Thanh V trong & Khung V ngoài ---
export type TieRodSize = 'M10' | 'M12';
export const TIE_ROD_SIZES: readonly TieRodSize[] = ['M10', 'M12'] as const;

/** 'vertical' = xuyên Trên ↔ Dưới (mặc định khi W >= H); 'horizontal' = xuyên Trái ↔ Phải (mặc định khi H > W) */
export type TieRodAxis = 'vertical' | 'horizontal';

/** 7 standard proportional workshop layout counts (referenced to L = 1110 mm, d = 280 mm) */
export type TieRodPatternCount = 1 | 2 | 4 | 5 | 6 | 7 | 9;
export const TIE_ROD_PATTERN_COUNTS: readonly TieRodPatternCount[] = [1, 2, 4, 5, 6, 7, 9] as const;

export type StiffenerVSpec = 'V30x30' | 'V40x40' | 'V50x50';
export const STIFFENER_V_SPECS: readonly StiffenerVSpec[] = ['V30x30', 'V40x40', 'V50x50'] as const;

export type StiffenerVThickness = 2 | 3 | 4;
export const STIFFENER_V_THICKNESSES: readonly StiffenerVThickness[] = [2, 3, 4] as const;

export const OUTER_V_FRAME_TIE_ROD_COUNTS: readonly number[] = [1, 2, 3, 4] as const;

/** Direct-drag grid snap step in mm (0 = Tự do / free 1 mm) */
export type FeatureDragSnapStep = 10 | 20 | 50 | 0;

export const FEATURE_DRAG_SNAP_STEPS: readonly FeatureDragSnapStep[] = [10, 20, 50, 0] as const;

export const HOLE_SHAPE_LABELS: Record<HoleShapeType, string> = {
  rect: 'Vuông',
  round: 'Tròn',
  oval: 'Tròn (Bóp Elip)',
};

/**
 * Diameter tolerance mode for Round & Oval cutouts/collars (uniform 1.5 mm radial gap = 3 mm diameter):
 * - 'hole_exact' (Default): Hole = D, Collar = D - 3 mm
 * - 'collar_exact': Collar = D, Hole = D + 3 mm
 */
export type DiameterToleranceMode = 'hole_exact' | 'collar_exact';

/**
 * Oval (Racetrack / Stadium — Type 1) squeezing control mode:
 * - 'two_margins' (Default): user inputs 2 distances to opposite edges of the squeezed axis -> computes B_hole & position
 * - 'direct_b': legacy / programmatic direct B input
 */
export type OvalSizingMode = 'two_margins' | 'direct_b';

/**
 * Oval major-axis direction on the target face:
 * - 'along_axis1' (Default): along duct length L on body walls (matching workshop photos), or along W on end caps
 * - 'along_axis2': rotated 90° (end caps only in streamlined Cách A UI)
 */
export type OvalOrientation = 'along_axis1' | 'along_axis2';

/** Reference edge selection along an axis ('refA' = Kết nối 1 / Trái / Trên, 'refB' = Kết nối 2 / Phải / Dưới) */
export type PositionRefEdge = 'refA' | 'refB';

/** Active attachment types on a hole in Phase 8A */
export type FeatureAttachmentType = 'none' | 'straight_collar';

/** Allowed outer end connection types for Square Straight Collar (all core types except end_cap) */
export type CollarOuterEndType = Exclude<EndConnectionType, 'end_cap'>;

/** The 4 sides of a rectangular collar's base flange relative to the host face's 2 axes */
export type CollarSideId = 'a1_refA' | 'a1_refB' | 'a2_refA' | 'a2_refB';

export type RectCollarBaseMode = 'out' | 'straight';

/**
 * Primary persistent configuration item for any Phase 8A/8B face feature
 * (Hole/Collar, Nắp thăm, Cửa thăm Tôn/EI, Ống ren chờ, Tai treo)
 * attached to any of the 6 duct faces.
 */
export interface FaceFeatureItem {
  id: string;
  enabled: boolean;
  /** Feature category (omitted in Phase 8A JSON defaults to 'hole_collar') */
  featureCategory?: FaceFeatureCategory;
  /** Target face on the duct ('top' | 'bottom' | 'left' | 'right' | 'cap_c1' | 'cap_c2') */
  face: FaceId;
  /** Hole shape: rectangular, round, or flat oval (Type 1 racetrack) */
  holeType: HoleShapeType;

  // --- Rectangular hole / Nắp thăm / Cửa thăm dimensions (mm) ---
  /** Width across face transverse axis (Axis 2 on body walls; Axis 1 on end caps) */
  rectWidthMm: number;
  /** Length along duct longitudinal axis (Axis 1 on body walls; Axis 2 on end caps) */
  rectLengthMm: number;

  // --- Round / Oval / Ống ren chờ nominal diameter & tolerance (mm) ---
  /** Nominal diameter D (mm) as written on LSX */
  diameterMm: number;
  /** Tolerance mode (±3 mm diameter / 1.5 mm uniform circumferential gap) */
  diameterToleranceMode: DiameterToleranceMode;

  // --- Oval (Type 1: 2 semicircles + 2 parallel straight segments, toggled via Bóp Elip inside Round) ---
  ovalOrientation: OvalOrientation;
  ovalSizingMode: OvalSizingMode;
  /** Symmetry lock 🔗 for two_margins mode (default true: editing either side keeps both margins equal) */
  ovalSymmetric?: boolean;
  /** Cách 1 (two_margins): distance from hole edge to refA of the squeezed axis (mm) */
  ovalMargin1Mm: number;
  /** Cách 1 (two_margins): distance from hole edge to refB of the squeezed axis (mm) */
  ovalMargin2Mm: number;
  /** Legacy / fallback direct squeeze height B (mm) */
  ovalDirectBMm: number;

  // --- 2D Edge-to-Edge Positioning on the host face ---
  /** Axis 1 (Longitudinal L on body walls; Horizontal W on end caps) */
  axis1Ref: PositionRefEdge;
  axis1OffsetMm: number;
  axis1Centered: boolean;

  /** Axis 2 (Transverse W/H on body walls; Vertical H on end caps) */
  axis2Ref: PositionRefEdge;
  axis2OffsetMm: number;
  axis2Centered: boolean;

  // --- Attachment mounted onto a hole_collar (Đợt 8A) ---
  attachmentType: FeatureAttachmentType;
  /** Straight collar length L_cổ protruding outside duct wall (mm, default 70 mm) */
  collarLengthMm: number;
  /** Round & Oval collar: toggle 2 circumferential rolled beads (base against outer wall & 20 mm from rim; default ON) */
  rollBeadsEnabled: boolean;
  /** Rectangular collar: outward base flange width (mm, default 20 mm) */
  rectBaseFlangeWidthMm: number;
  /** Rectangular collar: optional manual override per base side (omitted = auto edge-touch detection) */
  rectBaseEdgeOverrides: Partial<Record<CollarSideId, RectCollarBaseMode>>;
  /** Rectangular collar: outer free end connection (reuses core EndConnectionConfig, excluding end_cap) */
  rectOuterEnd: EndConnectionConfig;

  // --- Đợt 8B: Cửa thăm (Tôn & EI) ---
  /** Variant: 'sheet_metal' (Cửa thăm tôn, default) | 'ei_fire' (Cửa thăm EI lõi trắng chống cháy) */
  accessDoorVariant?: AccessDoorVariant;
  /** Hinge placement edge ('left' | 'right' | 'top' | 'bottom', default 'right') */
  accessDoorHingeEdge?: AccessDoorHingeEdge;
  /** Number of butt hinges evenly distributed on hinge edge (1 | 2 | 3, default 2) */
  accessDoorHingeCount?: AccessDoorHardwareCount;
  /** Number of horizontal sliding barrel latches evenly distributed on opposite edge (1 | 2 | 3, default 2) */
  accessDoorLatchCount?: AccessDoorHardwareCount;
  /** Free-rotation mode toggle for Cửa thăm (enables continuous angle control + 3D rotate gizmo + snap to all 4 edges) */
  accessDoorFreeRotate?: boolean;
  /** Rotation angle (degrees) of Cửa thăm in host face plane (0° = aligned with Kết nối 1 / 2) */
  accessDoorRotationDeg?: number;

  // --- Đợt 8B: Ống ren chờ ---
  /** Protruding length L_ren (mm, default 50 mm) */
  nippleLengthMm?: number;

  // --- Đợt 8B: Tai treo ---
  /** Style: 'v_bracket' (Tai treo V chữ L 90°, default) | 'u_bracket' (Tai treo U) */
  lugStyle?: HangingLugStyle;
  /** Width of bracket strip (mm, default 50 mm) */
  lugWidthMm?: number;
  /** Base leg length flat against outer duct wall (mm, default 50 mm) */
  lugBaseLegMm?: number;
  /** Projecting wing length perpendicular to duct wall (mm, default 50 mm) */
  lugProjectLegMm?: number;
  /** Sheet/plate thickness of hanging lug (mm, default 2 mm) */
  lugThicknessMm?: number;
  /** Punched hanging rod hole diameter (D8 | D10 | D12, default 12 mm) */
  lugHoleDiameterMm?: HangingLugHoleDiameter;
  /** Punched hole shape on projecting wing ('oval' default | 'round') */
  lugHoleShape?: HangingLugHoleShape;
  /** Rotation in host face plane (degrees, relative to nearest seam-edge perpendicular base) */
  lugRotationDeg?: HangingLugRotationDeg;
  /** Free-rotation mode toggle for Tai treo (enables continuous angle + 3D rotate gizmo + snap to all 4 edges) */
  lugFreeRotate?: boolean;

  // --- Đợt 8C: Tyren tăng cứng, Thanh V trong & Khung V ngoài ---
  /** Tie-rod thread size: 'M10' (hole Ø12, default) | 'M12' (hole Ø14) */
  tieRodSize?: TieRodSize;
  /** Tie-rod through-axis: 'vertical' (Trên ↔ Dưới) | 'horizontal' (Trái ↔ Phải) */
  tieRodAxis?: TieRodAxis;
  /** Angle steel spec for Thanh V trong & Khung V ngoài ('V30x30' default | 'V40x40' | 'V50x50') */
  stiffenerVSpec?: StiffenerVSpec;
  /** Angle steel thickness (2 default | 3 | 4 mm) */
  stiffenerVThicknessMm?: StiffenerVThickness;
  /** Khung V ngoài: toggle 'Xỏ tyren qua khung V ngoài' (default OFF) */
  outerVFrameTieRodEnabled?: boolean;
  /** Khung V ngoài: number of tie rods passing through the V frame (1..4, default 2) */
  outerVFrameTieRodCount?: number;
  /** Khung V ngoài: optional custom transverse center positions (mm from Trái/Trên) for each through-frame rod */
  outerVFrameTieRodPositionsMm?: number[];
}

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
