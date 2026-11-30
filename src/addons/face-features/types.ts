import type { EndConnectionConfig, EndConnectionType, FaceId } from '../../core/types/duct';

/**
 * Data contracts for Phân hệ 8 — Gắn mặt & Gia cường (`src/addons/face-features/`).
 * Đợt 8A: Lỗ trổ (Vuông/Chữ nhật, Tròn, Elip Oval dẹt Dạng 1) & Cổ trích thẳng rời.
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

/** 3 supported internal hole cutout shapes in Phase 8A ('oval' is toggled via Bóp Elip inside Round) */
export type HoleShapeType = 'rect' | 'round' | 'oval';

/** 2 user-facing creation kinds (Cách A: Vuông | Tròn — Elip lives inside Tròn via Bóp Elip toggle) */
export type CreationHoleKind = 'rect' | 'round';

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
 * Primary persistent configuration item for a single Hole Cutout + Optional Straight Collar
 * attached to any face of a duct or fitting.
 */
export interface FaceFeatureItem {
  id: string;
  enabled: boolean;
  /** Target face on the duct ('top' | 'bottom' | 'left' | 'right' | 'cap_c1' | 'cap_c2') */
  face: FaceId;
  /** Hole shape: rectangular, round, or flat oval (Type 1 racetrack) */
  holeType: HoleShapeType;

  // --- Rectangular hole dimensions (mm) ---
  /** Width across face transverse axis (Axis 2 on body walls; Axis 1 on end caps) */
  rectWidthMm: number;
  /** Length along duct longitudinal axis (Axis 1 on body walls; Axis 2 on end caps) */
  rectLengthMm: number;

  // --- Round & Oval nominal diameter & tolerance (mm) ---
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

  // --- Attachment mounted onto this hole ---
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

export interface FaceAxisFrame {
  face: FaceId;
  isEndCap: boolean;
  dimX: number;
  dimZ: number;
  axis1: FaceAxisInfo;
  axis2: FaceAxisInfo;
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
  frame: FaceAxisFrame;

  /** Hole bounding spans along face-local X and Z (mm) */
  holeSpanX: number;
  holeSpanZ: number;
  /** Hole bounding spans along user Axis 1 and Axis 2 (mm) */
  holeSpanAxis1: number;
  holeSpanAxis2: number;

  /** Hole center in face-local coordinates (mm) */
  centerX: number;
  centerZ: number;

  /** Computed margins from hole edges to face edges (mm, may be negative if out of bounds) */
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

  /** Collar dimensions (mm) */
  collarLengthMm: number;
  /** Round & oval inward flange width pressing against inner duct face (fixed 10 mm per workshop spec) */
  inwardFlangeMm: number;
  /** Rectangular collar resolved base edge modes (auto edge-touch + user overrides) */
  rectBaseSides: Record<CollarSideId, ResolvedCollarSide>;

  /** Exact cutout area subtracted from blank area S Phôi */
  cutoutAreaMm2: number;
  cutoutAreaM2: number;

  /** Non-blocking yellow workshop warnings */
  warnings: FaceFeatureWarning[];

  /** Compact human-readable Vietnamese label (e.g. 'Tròn Ø200', 'Elip D250 (150×307)', 'Vuông 200×150') */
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

export interface FaceFeatureAddonState {
  enabled: boolean;
  items: FaceFeatureItem[];
}

export const EMPTY_FACE_FEATURE_STATE: FaceFeatureAddonState = {
  enabled: false,
  items: [],
};
