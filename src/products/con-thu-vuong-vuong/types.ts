import type {
  CornerId,
  CornerSeamOverride,
  EndConnectionConfig,
  FaceId,
  MaterialMode,
  SeamState,
  SeamType,
  SheetMaterialType,
  SheetThickness,
  WallId,
} from '../../core/types/duct';
import type { Point2D } from '../../core/types/flatPattern2d';
import type {
  FaceFeatureItem,
  FaceMetrics,
  FaceMirrorCapability,
} from '../../addons/face-features/types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * 5 geometric forms of a Square-to-Square Reducer (Côn thu vuông - vuông):
 * - 'concentric': Cân (đồng tâm)
 * - 'flat_1': Phẳng 1 mặt (Trên / Dưới / Trái / Phải)
 * - 'flat_2': Phẳng 2 mặt (kề nhau -> 3 mảnh; đối diện -> 4 mảnh)
 * - 'flat_3': Phẳng 3 mặt liền kề (-> 2 mảnh chữ U + 1 mặt chéo)
 * - 'eccentric': Lệch tâm tự do theo cả 2 trục ngang/đứng (-> 4 mảnh)
 */
export type ReducerFormKind = 'concentric' | 'flat_1' | 'flat_2' | 'flat_3' | 'eccentric';

/** Automatic / manual piece splitting modes for Square-to-Square Reducer */
export type ReducerSplitMode = '4_piece' | '3_piece_L' | '2_piece_UI';

/**
 * Independent square-transition segment ("Mặt chuyển vuông") for one wall at one end.
 * IMPORTANT: No hardcoded default length! When disabled or lengthMm is null, effective length is 0 mm.
 */
export interface WallSquareTransitionConfig {
  enabled: boolean;
  /** User-entered length in mm (null when blank/unset — no hardcoded default!) */
  lengthMm: number | null;
}

export type EndSquareTransitions = Record<WallId, WallSquareTransitionConfig>;

export interface ReducerConfig {
  /** Kết nối 1 (Trước, z = +L/2): kích thước lòng trong A × B (mm) */
  A: number;
  B: number;
  /** Kết nối 2 (Sau, z = -L/2): kích thước lòng trong C × D (mm) */
  C: number;
  D: number;
  /** Chiều dài dọc trục L (mm) giữa 2 mặt phẳng bích song song */
  L: number;
  /** Độ lệch tâm ngang của Kết nối 2 so với Kết nối 1 (mm; > 0 lệch Phải, < 0 lệch Trái) */
  offsetX: number;
  /** Độ lệch tâm đứng của Kết nối 2 so với Kết nối 1 (mm; > 0 lệch Trên, < 0 lệch Dưới) */
  offsetY: number;

  sheetMaterial: SheetMaterialType;
  thickness: SheetThickness;

  /** Tự động chia mảnh theo dạng côn thu (4 / 3 / 2 mảnh) */
  autoSplit: boolean;
  splitMode: ReducerSplitMode;

  globalSeamType: SeamType;
  weldOverlapWidth: number; // 7–25 mm (default 10 mm)
  swapSeamRoles: boolean;
  seamOverrides: Partial<Record<CornerId, CornerSeamOverride>>;

  /** Đủ 9 loại đầu kết nối giống Ống vuông thẳng cho cả 2 đầu */
  c1: EndConnectionConfig;
  c2: EndConnectionConfig;

  /** Mặt chuyển vuông độc lập từng mặt (Trên/Dưới/Trái/Phải) và từng đầu (Kết nối 1 / Kết nối 2) */
  squareTransitions: {
    c1: EndSquareTransitions;
    c2: EndSquareTransitions;
  };

  seamState: SeamState;
  explode: number; // 0..100 (%)
  unfoldProgress: number; // 0..100 (%)
  stiffenerRibs: boolean;
  showFaceLabels: boolean;
  materialMode: MaterialMode;
  /** Phase 8 face features selectively enabled for Côn thu vuông - vuông (Turn 2A-2) */
  faceFeatures?: FaceFeatureItem[];
}

export interface ResolvedWallTransition {
  wall: WallId;
  isFlat: boolean;
  /** Effective square-transition length at Kết nối 1 (mm) */
  c1Mm: number;
  /** Effective square-transition length at Kết nối 2 (mm) */
  c2Mm: number;
  /** Minimum length automatically required by Bích V / Bích U on sloped wall (0 otherwise) */
  autoMinC1Mm: number;
  autoMinC2Mm: number;
  autoActiveC1: boolean;
  autoActiveC2: boolean;
  /** True if requested transition lengths were clamped to preserve minimum sloped span */
  wasClamped: boolean;
}

export interface ReducerFormClassification {
  form: ReducerFormKind;
  flatWalls: WallId[];
  flat2Subkind?: 'adjacent' | 'opposite';
  isConcentric: boolean;
  bendableCorners: CornerId[];
  recommendedSplitMode: ReducerSplitMode;
  allowedSplitModes: ReducerSplitMode[];
  label: string;
  shortLabel: string;
  detailLabel: string;
}

export interface ReducerPieceTopology {
  id: string;
  partCode: string; // '1-A', '1-B', '1-C', '1-D'
  name: string;
  /** Walls in strict counter-clockwise order looking from +Z toward -Z */
  walls: WallId[];
  /** Active seam corner at start (-X) of piece */
  startCorner: CornerId;
  /** Active seam corner at end (+X) of piece */
  endCorner: CornerId;
  /** Internal 90° bend corners between adjacent flat walls in this piece */
  bendCorners: CornerId[];
}

export interface ReducerCornerSeam {
  cornerId: CornerId;
  label: string;
  shortLabel: string;
  seamType: SeamType;
  weldOverlapWidth: number;
  femaleWall: WallId;
  maleWall: WallId;
  isOverridden: boolean;
  /** Workshop machine-feed reason explaining why auto priority assigned Mí kép / Mí đơn */
  autoReason: string;
}

export interface ReducerSnapResult {
  offsetX: number;
  offsetY: number;
  snappedXLabel: string | null;
  snappedYLabel: string | null;
  snappedFlatWalls: WallId[];
  snappedConcentricX: boolean;
  snappedConcentricY: boolean;
  tooltipText: string;
}

export interface ReducerPreset {
  id: string;
  label: string;
  subtitle: string;
  patch: Partial<ReducerConfig>;
}

/**
 * Rich per-face geometric descriptor prepared cleanly for Turn 2A-2 (`src/addons/face-features/`)
 * so `FaceMirrorCapability` and trapezoidal `clampToFaceBounds` plug straight in without refactoring core.
 */
export interface ReducerFaceDescriptor {
  face: FaceId;
  wall?: WallId;
  isFlat: boolean;
  /** Signed tilt angle α around local +X (rad; > 0 tapers inward going C1 -> C2) */
  slopeAngleRad: number;
  slopeAngleDeg: number;
  /** Exact 4 world corners of the sloped/flat main body (mm): [c1Start, c1End, c2End, c2Start] */
  bodyCorners3D: [Vec3, Vec3, Vec3, Vec3];
  /** Exact 4 world corners at Kết nối 1 & Kết nối 2 planes (mm): [c1Start, c1End, c2End, c2Start] */
  endCorners3D: [Vec3, Vec3, Vec3, Vec3];
  /** Right-handed orthonormal basis on the main body panel (ey = inward normal MẶT ĐÁNH DẤU) */
  localBasis: {
    originMm: Vec3;
    ex: Vec3;
    ey: Vec3;
    ez: Vec3;
  };
  /** Closed 2D polygon in face-local (x, z) mm coordinates (trapezoid / polygon with collar knees) */
  polygon2D: Point2D[];
  /** Exact left/right transverse bounds (mm) at any longitudinal local Z on this face (for Turn 2A-2 clamping) */
  getWidthBoundsAtZ: (localZMm: number) => { minX: number; maxX: number; widthMm: number };
  spanC1Mm: number;
  spanC2Mm: number;
  minWidthMm: number;
  maxWidthMm: number;
  /** Axial span of sloped middle body (mm) */
  axialMidMm: number;
  /** True slant length of sloped middle body (mm) */
  slantLengthMm: number;
  collarC1Mm: number;
  collarC2Mm: number;
  /** Total developed length along surface without end flange allowances (collarC2 + slant + collarC1) */
  totalDevelopedLengthMm: number;
  /** Pre-computed mirror capability ready for Phase 8 UI (Turn 2A-2) */
  mirrorCapability: FaceMirrorCapability;
  /** FaceMetrics-compatible bounding metadata ready for Phase 8 rules (Turn 2A-2) */
  faceMetrics: FaceMetrics;
}
