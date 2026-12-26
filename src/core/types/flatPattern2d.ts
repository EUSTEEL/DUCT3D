/**
 * Pluggable, renderer-agnostic 2D Flat Pattern (Laser Cut) data contract.
 * Completely decoupled from Three.js / 3D geometry so future duct fittings
 * (côn, cút, T, chân rẽ, tiêu âm...) can plug directly into FlatPattern2DViewer,
 * while fittings without 2D unfolding simply disable the 2D toggle.
 */

import type { EdgeJoinMode, FaceId, FoldEdgeId } from './duct';

export interface Point2D {
  x: number; // mm
  y: number; // mm
}

export type VertexFeatureTag =
  | 'body_corner'
  | 'male_bevel'
  | 'nep_c_chamfer'
  | 'tdc_notch'
  | 'tdc_tdf_indent'
  | 'bend_notch'
  | 'flange_tip'
  | 'seam_corner'
  | 'cutout_corner'
  | 'cutout_arc'
  | 'custom';

export interface EditableVertex2D {
  id: string;
  x: number; // mm (piece-local)
  y: number; // mm (piece-local)
  tag?: VertexFeatureTag;
  /** Optional DXF/CAD arc bulge (in SVG Y-down space; negated when projected to CAD Y-up) */
  bulge?: number;
}

export type SegmentFeatureKind =
  | 'cut'
  | 'male_bevel'
  | 'nep_c_chamfer'
  | 'tdc_step'
  | 'bend_slot'
  | 'flange_edge'
  | 'seam_edge';

export interface EditableSegment2D {
  id: string;
  fromIndex: number;
  toIndex: number;
  kind: 'line' | 'arc';
  feature?: SegmentFeatureKind;
}

/**
 * Exact analytic 2D cutout metadata (in piece-local SVG Y-down mm coordinates)
 * so 2D viewer, Print/PDF, and DXF exporter render razor-sharp circles & ovals (bulge = 1)
 * with zero polygon faceting.
 */
export interface CutoutPrimitive2D {
  kind: 'rect' | 'round' | 'oval';
  cx: number;
  cy: number;
  widthMm: number;
  heightMm: number;
  diameterMm?: number;
  ovalBMm?: number;
  ovalAMm?: number;
  ovalStraightSMm?: number;
  /** Unit vector along oval major axis in piece-local 2D SVG coordinates */
  majorDirX?: number;
  majorDirY?: number;
  /** Optional unit vector of rotated rect's local X edge in piece-local 2D coordinates (for exact rotated rib clipping) */
  axisXDirX?: number;
  axisXDirY?: number;
  /** Optional unrotated rect width/height (mm) when rotated */
  unrotatedWidthMm?: number;
  unrotatedHeightMm?: number;
}

/**
 * Open structured 2D contour representation (editable vertices + segments)
 * instead of baked SVG path strings — enabling future interactive 2D bevel/notch
 * editing and basic CAD drawing tools directly on the 2D blueprint.
 */
export interface EditableContour2D {
  id: string;
  closed: boolean;
  vertices: EditableVertex2D[];
  segments: EditableSegment2D[];
  /** Optional link back to a Phase 8 face feature item for 2D direct selection */
  featureId?: string;
  /** Optional concise cutout label rendered on 2D blueprint (excluded from DXF) */
  label?: string;
  /** Optional yellow warning indicator on 2D blueprint */
  hasWarning?: boolean;
  /** Optional exact analytic cutout shape for crisp arcs & bulge=1 DXF export */
  cutoutPrimitive?: CutoutPrimitive2D;
  /** Optional unit vectors mapping face-local (+X, +Z) into piece-local 2D SVG space (for accurate 2D dragging on rotated nets) */
  faceUnitX?: Point2D;
  faceUnitZ?: Point2D;
  /** True for non-cutout face-mounted accessories (e.g. Tai treo): rendered dashed on 2D screen for dragging, strictly excluded from DXF CUT/DIM and rib clipping */
  isReferenceOnly?: boolean;
}

export interface Line2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface InteractiveEdge2D {
  edgeId: FoldEdgeId;
  mode: EdgeJoinMode;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface OverlapRect2D {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export type ZoneFillKind = 'female_seam' | 'male_seam' | 'weld_seam' | 'flange' | 'plain_ext';

export interface ZoneFill2D {
  kind: ZoneFillKind;
  points: Point2D[];
}

export interface Dimension2D {
  /** 'horizontal' measures along X; 'vertical' measures along Y */
  axis: 'horizontal' | 'vertical';
  /** Start and end coordinate along the measured axis (piece-local mm) */
  start: number;
  end: number;
  /** Anchor position along the perpendicular axis where witness lines start (piece-local mm) */
  anchor: number;
  /** Offset distance outward from anchor to the dimension line (signed mm) */
  offset: number;
  /** Formatted text label (e.g. '2038', '+31', 'W=500', 'L=1100') */
  label: string;
  /** 'total' = bold primary dimension; 'segment' = chain breakdown; 'detail' = rib/notch callout; 'hole' = cutout size/position */
  tier: 'total' | 'segment' | 'detail' | 'hole';
  /** Optional accent color hint */
  accent?: 'default' | 'sky' | 'amber' | 'red' | 'blue';
}

export interface FaceHitZone2D {
  face: FaceId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Callout2D {
  x: number;
  y: number;
  text: string;
  align?: 'start' | 'middle' | 'end';
  tone?: 'muted' | 'sky' | 'amber' | 'emerald' | 'red';
}

export interface WallRegionLabel2D {
  x: number;
  y: number;
  text: string;
  subtext?: string;
}

export interface SheetLimitCheck2D {
  /** Standard material sheet width (default 1200 mm Tôn Mạ Kẽm / 1250 mm Inox) */
  sheetWidthMm: number;
  /** Standard material sheet length (default 6000 mm) */
  sheetLengthMm: number;
  /** Roll-former beading machine limit (default 1900 mm, checked ONLY perpendicular to ribs = L_phôi) */
  rollFormerLimitMm: number;
  /** Valid cutting orientation on standard sheet (allows 0° or 90° rotation) */
  orientation: 'ngang_chuan' | 'doc_6000' | 'vuot_kho';
  /** True ONLY when blank cannot fit in sheetW × sheetL in EITHER 0° or 90° orientation */
  exceedsSheetLimit: boolean;
  /** True when BOTH dimensions exceed sheetW (must split or use Nối C 17+17) */
  requiresNoiC: boolean;
  /** True ONLY when hasRibs AND dimension perpendicular to ribs (L_phôi) > rollFormerLimitMm */
  exceedsRollFormer: boolean;
  /** Concise Vietnamese guidance message */
  statusText: string;
  severity: 'ok' | 'warn' | 'danger';
}

export interface FlatPatternPiece {
  id: string;
  partCode: string; // '1-A', '1-B', '1-C', '1-D', '1-E', '1-F'...
  name: string;
  subtitle: string;
  isEndCap: boolean;
  isMergedTree?: boolean;
  endKey?: 'c1' | 'c2';
  /** Active longitudinal seam corner IDs at Left (x=0) and Right (x=widthMm) edges of linear body pieces */
  leftCornerId?: 'TL' | 'TR' | 'BR' | 'BL';
  rightCornerId?: 'TL' | 'TR' | 'BR' | 'BL';
  /** Optional slanted seam hit polygons (piece-local mm) for tapered/stepped reducer pieces */
  leftSeamHitPolygon?: Point2D[];
  rightSeamHitPolygon?: Point2D[];
  /** Body Y boundaries inside piece-local coordinates (for 2D end C2/C1 interactive hit zones) */
  bodyTopY?: number;
  bodyBottomY?: number;
  /** Overall blank bounding box in mm */
  widthMm: number; // X span (developedWidth)
  heightMm: number; // Y span (blankLength)
  areaM2: number;
  /** Area subtracted by punched cutouts on this piece (m²) */
  cutoutAreaM2?: number;
  /** Number of punched cutouts on this piece */
  cutoutCount?: number;
  bendCount: number;
  /** Placement origin on the global 2D nesting canvas (mm) */
  originX: number;
  originY: number;
  /** Open editable outer cut contour (structured vertices & segments for future 2D CAD tools) */
  outerContour: EditableContour2D;
  /** Optional interior cutout contours (also exported on DXF layer CUT) */
  innerContours?: EditableContour2D[];
  /** Derived clockwise outer laser-cut polygon (piece-local mm, mirrors outerContour.vertices) */
  cutPolygon: Point2D[];
  /** Optional interior cutout loops (e.g., branch holes in later stages), also exported on DXF layer CUT */
  innerHoles?: Point2D[][];
  /** Technical color zone overlays (shown when Tô màu kỹ thuật is active) */
  zoneFills: ZoneFill2D[];
  /** 90° press-brake bend lines (Đường chấn) */
  bendLines: Line2D[];
  /** Seam / flange fold boundary lines (Ranh giới mí / bích) */
  foldLines: Line2D[];
  /** Straight stiffener rib lines (parallel to C1 & C2, configurable pitch from Workshop Settings) */
  ribLines: Line2D[];
  /** Interactive shared edges (bends & seams) clickable/right-clickable directly on 2D */
  interactiveEdges?: InteractiveEdge2D[];
  /** Interactive per-face hit regions for accurate right-click '+ Trổ lỗ / Cổ trích mặt này' on 2D */
  faceHitZones?: FaceHitZone2D[];
  /** Wall face watermarks inside multi-wall pieces (TRÊN, TRÁI, DƯỚI, PHẢI, BỊT C1...) */
  wallLabels: WallRegionLabel2D[];
  /** Mechanical extension & dimension lines */
  dimensions: Dimension2D[];
  /** Notch / seam-stop / indent annotations */
  callouts: Callout2D[];
  /** Center position for primary part code badge (piece-local mm) */
  centerLabelPos: Point2D;
  /** Standard sheet (W×L with 0°/90° rotation) & roll-former (L_phôi) check */
  limitCheck: SheetLimitCheck2D;
  /** Automatic 2D self-overlap check for free-merge unfolded nets */
  hasOverlap2D?: boolean;
  overlapWarning?: string;
  overlapRects?: OverlapRect2D[];
  /** Viewing face note */
  viewingFaceNote: string;
}

export interface FlatPatternDocument {
  title: string;
  specSummary: string;
  materialLabel: string;
  thicknessMm: number;
  sheetWidthMm: number; // e.g., 1200 mm (Tôn Mạ Kẽm) or 1250 mm (Inox)
  sheetLengthMm: number; // e.g., 6000 mm
  rollFormerLimitMm: number; // e.g., 1900 mm
  ribPitchMm: number; // e.g., 210 mm
  totalAreaM2: number;
  /** Total punched cutout area subtracted across all pieces (m²) */
  totalCutoutAreaM2?: number;
  pieces: FlatPatternPiece[];
  /** Global bounding box of all laid-out pieces including dimension gutters (mm) */
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
  /** Clean filename stem for DXF export */
  exportFileName: string;
}
