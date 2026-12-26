import type {
  BichVSpec,
  CornerId,
  CornerSeamOverride,
  DuctConfig,
  EdgeJoinMode,
  EndConnectionConfig,
  EndConnectionType,
  FaceId,
  FoldEdgeId,
  SeamType,
  SheetMaterialType,
  SheetThickness,
  SplitMode,
  WallId,
} from '../types/duct';
import type {
  AccessDoorHardwareCount,
  AccessDoorHingeEdge,
  AccessDoorVariant,
  CollarSideId,
  DiameterToleranceMode,
  FaceFeatureCategory,
  FaceFeatureItem,
  FeatureAttachmentType,
  HangingLugHoleDiameter,
  HangingLugHoleShape,
  HangingLugStyle,
  HoleShapeType,
  OvalOrientation,
  OvalSizingMode,
  PositionRefEdge,
  RectCollarBaseMode,
  StiffenerVSpec,
  StiffenerVThickness,
  TieRodAxis,
  TieRodSize,
} from '../types/faceFeature';
import { normalizeThicknessForMaterial } from './ductRules';
import { createDefaultEndConnection } from './endConnectionRules';

export type JsonSanitizeResult<T> =
  | { ok: true; patch: Partial<T>; warnings: string[] }
  | { ok: false; error: string };

const VALID_END_TYPES = new Set<EndConnectionType>([
  'tdc_tdf',
  'nep_c',
  'bich_v_out',
  'bich_v_in',
  'bich_u',
  'plain',
  'be_chan',
  'lcct',
  'end_cap',
]);

const VALID_BICH_V_SPECS = new Set<BichVSpec>(['V30x30', 'V40x40', 'V50x50', 'V80x30']);
const VALID_SPLIT_MODES = new Set<SplitMode>(['1_piece', '2_piece_L', '2_piece_UI', '4_piece']);
const VALID_SEAM_TYPES = new Set<SeamType>(['pittsburgh', 'weld_overlap', 'weld_butt']);
const VALID_WALL_IDS: readonly WallId[] = ['top', 'bottom', 'left', 'right'];
const VALID_CORNER_IDS = new Set<CornerId>(['TL', 'TR', 'BR', 'BL']);
const VALID_FACE_IDS = new Set<FaceId>(['top', 'bottom', 'left', 'right', 'cap_c1', 'cap_c2']);
const VALID_FOLD_EDGE_IDS = new Set<FoldEdgeId>([
  'TL',
  'TR',
  'BR',
  'BL',
  'C1_top',
  'C1_right',
  'C1_bottom',
  'C1_left',
  'C2_top',
  'C2_right',
  'C2_bottom',
  'C2_left',
]);
const VALID_CATEGORIES = new Set<FaceFeatureCategory>([
  'hole_collar',
  'inspection_hatch',
  'access_door',
  'threaded_nipple',
  'hanging_lug',
  'tie_rod',
  'inner_v_stiffener',
  'outer_v_frame',
]);
const VALID_HOLE_TYPES = new Set<HoleShapeType>(['rect', 'round', 'oval']);
const VALID_COLLAR_SIDES: readonly CollarSideId[] = ['a1_refA', 'a1_refB', 'a2_refA', 'a2_refB'];

export function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function clampFiniteNum(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, val));
}

export function parsePlainJsonObject(
  rawText: string
): { ok: true; obj: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Chưa nhập chuỗi JSON cấu hình.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Lỗi cú pháp JSON — vui lòng kiểm tra lại dấu ngoặc và dấu phẩy.' };
  }
  if (!isPlainRecord(parsed)) {
    return {
      ok: false,
      error: 'JSON cấu hình phải là một đối tượng ({ ... }), không chấp nhận null, mảng hoặc giá trị rời.',
    };
  }
  return { ok: true, obj: parsed };
}

export function sanitizeEndConnectionJson(
  raw: unknown,
  opts?: { disallowEndCap?: boolean }
): EndConnectionConfig | null {
  if (!isPlainRecord(raw)) return null;
  const rawType = raw.type;
  if (typeof rawType !== 'string' || !VALID_END_TYPES.has(rawType as EndConnectionType)) {
    return null;
  }
  const type = rawType as EndConnectionType;
  if (opts?.disallowEndCap && type === 'end_cap') {
    return null;
  }

  const base = createDefaultEndConnection(type);
  const patch: Partial<EndConnectionConfig> = {};

  if (typeof raw.showEndIndent === 'boolean') patch.showEndIndent = raw.showEndIndent;
  if (typeof raw.bichVSpec === 'string' && VALID_BICH_V_SPECS.has(raw.bichVSpec as BichVSpec)) {
    patch.bichVSpec = raw.bichVSpec as BichVSpec;
  }
  if (raw.bichVThickness === 2 || raw.bichVThickness === 3 || raw.bichVThickness === 4) {
    patch.bichVThickness = raw.bichVThickness;
  }
  if (raw.bichVOutStyle === 'standard' || raw.bichVOutStyle === 'ei') {
    patch.bichVOutStyle = raw.bichVOutStyle;
  }
  if (raw.bichUThickness === 1.5 || raw.bichUThickness === 2 || raw.bichUThickness === 3) {
    patch.bichUThickness = raw.bichUThickness;
  }
  const uW = clampFiniteNum(raw.bichUWrapLeg, 10, 80);
  if (uW !== undefined) patch.bichUWrapLeg = uW;
  const uF = clampFiniteNum(raw.bichUFlangeFace, 15, 100);
  if (uF !== undefined) patch.bichUFlangeFace = uF;

  const beChanW = clampFiniteNum(raw.beChanWidth, 10, 100);
  if (beChanW !== undefined) patch.beChanWidth = beChanW;
  if (isPlainRecord(raw.beChanEdges)) {
    const nextEdges = { ...base.beChanEdges };
    for (const w of VALID_WALL_IDS) {
      const m = raw.beChanEdges[w];
      if (m === 'out' || m === 'in' || m === 'straight') {
        nextEdges[w] = m;
      }
    }
    patch.beChanEdges = nextEdges;
  }

  const plainExt = clampFiniteNum(raw.plainExtensionMm, 0, 500);
  if (plainExt !== undefined) patch.plainExtensionMm = plainExt;
  if (typeof raw.showLcctMesh === 'boolean') patch.showLcctMesh = raw.showLcctMesh;

  if (typeof raw.endCapSeamType === 'string' && VALID_SEAM_TYPES.has(raw.endCapSeamType as SeamType)) {
    patch.endCapSeamType = raw.endCapSeamType as SeamType;
  }
  const capWeld = clampFiniteNum(raw.endCapWeldOverlapWidth, 7, 25);
  if (capWeld !== undefined) patch.endCapWeldOverlapWidth = capWeld;
  if (isPlainRecord(raw.endCapEdgeSeams)) {
    const nextCapSeams: Partial<Record<WallId, SeamType>> = {};
    for (const w of VALID_WALL_IDS) {
      const s = raw.endCapEdgeSeams[w];
      if (typeof s === 'string' && VALID_SEAM_TYPES.has(s as SeamType)) {
        nextCapSeams[w] = s as SeamType;
      }
    }
    patch.endCapEdgeSeams = nextCapSeams;
  }

  return createDefaultEndConnection(type, patch);
}

export function sanitizeSeamOverridesJson(
  raw: unknown
): Partial<Record<CornerId, CornerSeamOverride>> {
  const out: Partial<Record<CornerId, CornerSeamOverride>> = {};
  if (!isPlainRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!VALID_CORNER_IDS.has(k as CornerId) || !isPlainRecord(v)) continue;
    const ov: CornerSeamOverride = {};
    if (typeof v.seamType === 'string' && VALID_SEAM_TYPES.has(v.seamType as SeamType)) {
      ov.seamType = v.seamType as SeamType;
    }
    if (typeof v.inverted === 'boolean') ov.inverted = v.inverted;
    const wow = clampFiniteNum(v.weldOverlapWidth, 7, 25);
    if (wow !== undefined) ov.weldOverlapWidth = wow;
    if (Object.keys(ov).length > 0) {
      out[k as CornerId] = ov;
    }
  }
  return out;
}

export function sanitizeFaceFeaturesJson(
  raw: unknown,
  opts?: {
    allowedCategories?: readonly FaceFeatureCategory[];
    productLabel?: string;
  }
): { items: FaceFeatureItem[]; warnings: string[] } {
  const warnings: string[] = [];
  if (!Array.isArray(raw)) {
    return { items: [], warnings };
  }

  const allowedSet = opts?.allowedCategories ? new Set(opts.allowedCategories) : VALID_CATEGORIES;
  const items: FaceFeatureItem[] = [];
  let droppedMalformed = 0;
  let droppedDisallowed = 0;

  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isPlainRecord(entry)) {
      droppedMalformed++;
      continue;
    }

    const rawCat = entry.featureCategory;
    const category: FaceFeatureCategory =
      rawCat === undefined
        ? 'hole_collar'
        : typeof rawCat === 'string' && VALID_CATEGORIES.has(rawCat as FaceFeatureCategory)
          ? (rawCat as FaceFeatureCategory)
          : 'hole_collar';

    if (rawCat !== undefined && (typeof rawCat !== 'string' || !VALID_CATEGORIES.has(rawCat as FaceFeatureCategory))) {
      droppedMalformed++;
      continue;
    }

    if (!allowedSet.has(category)) {
      droppedDisallowed++;
      continue;
    }

    const faceRaw = entry.face;
    if (typeof faceRaw !== 'string' || !VALID_FACE_IDS.has(faceRaw as FaceId)) {
      droppedMalformed++;
      continue;
    }
    const face = faceRaw as FaceId;

    const holeType: HoleShapeType =
      typeof entry.holeType === 'string' && VALID_HOLE_TYPES.has(entry.holeType as HoleShapeType)
        ? (entry.holeType as HoleShapeType)
        : category === 'access_door' ||
            category === 'inspection_hatch' ||
            category === 'hanging_lug' ||
            category === 'inner_v_stiffener' ||
            category === 'outer_v_frame'
          ? 'rect'
          : 'round';

    const id =
      typeof entry.id === 'string' && entry.id.trim().length > 0
        ? entry.id.trim()
        : `feat-import-${i + 1}`;

    const rectBaseEdgeOverrides: Partial<Record<CollarSideId, RectCollarBaseMode>> = {};
    if (isPlainRecord(entry.rectBaseEdgeOverrides)) {
      for (const side of VALID_COLLAR_SIDES) {
        const mode = entry.rectBaseEdgeOverrides[side];
        if (mode === 'out' || mode === 'straight') {
          rectBaseEdgeOverrides[side] = mode;
        }
      }
    }

    const rectOuterEnd =
      sanitizeEndConnectionJson(entry.rectOuterEnd, { disallowEndCap: true }) ??
      createDefaultEndConnection('tdc_tdf');

    const item: FaceFeatureItem = {
      id,
      enabled: typeof entry.enabled === 'boolean' ? entry.enabled : true,
      featureCategory: category,
      face,
      holeType,
      rectWidthMm: clampFiniteNum(entry.rectWidthMm, 15, 2500) ?? 200,
      rectLengthMm: clampFiniteNum(entry.rectLengthMm, 15, 2500) ?? 200,
      diameterMm: clampFiniteNum(entry.diameterMm, 15, 2500) ?? 200,
      diameterToleranceMode:
        entry.diameterToleranceMode === 'collar_exact'
          ? ('collar_exact' as DiameterToleranceMode)
          : 'hole_exact',
      ovalOrientation:
        entry.ovalOrientation === 'along_axis2' ? ('along_axis2' as OvalOrientation) : 'along_axis1',
      ovalSizingMode:
        entry.ovalSizingMode === 'direct_b' ? ('direct_b' as OvalSizingMode) : 'two_margins',
      ovalSymmetric: typeof entry.ovalSymmetric === 'boolean' ? entry.ovalSymmetric : true,
      ovalMargin1Mm: clampFiniteNum(entry.ovalMargin1Mm, -200, 2000) ?? 20,
      ovalMargin2Mm: clampFiniteNum(entry.ovalMargin2Mm, -200, 2000) ?? 20,
      ovalDirectBMm: clampFiniteNum(entry.ovalDirectBMm, 20, 2500) ?? 120,
      axis1Ref: entry.axis1Ref === 'refB' ? ('refB' as PositionRefEdge) : 'refA',
      axis1OffsetMm: clampFiniteNum(entry.axis1OffsetMm, -500, 3000) ?? 100,
      axis1Centered: typeof entry.axis1Centered === 'boolean' ? entry.axis1Centered : true,
      axis2Ref: entry.axis2Ref === 'refB' ? ('refB' as PositionRefEdge) : 'refA',
      axis2OffsetMm: clampFiniteNum(entry.axis2OffsetMm, -500, 3000) ?? 100,
      axis2Centered: typeof entry.axis2Centered === 'boolean' ? entry.axis2Centered : true,
      attachmentType:
        entry.attachmentType === 'straight_collar'
          ? ('straight_collar' as FeatureAttachmentType)
          : 'none',
      collarLengthMm: clampFiniteNum(entry.collarLengthMm, 15, 1000) ?? 70,
      rollBeadsEnabled: typeof entry.rollBeadsEnabled === 'boolean' ? entry.rollBeadsEnabled : true,
      rectBaseFlangeWidthMm: clampFiniteNum(entry.rectBaseFlangeWidthMm, 10, 60) ?? 20,
      rectBaseEdgeOverrides,
      rectOuterEnd,
    };

    if (entry.accessDoorVariant === 'sheet_metal' || entry.accessDoorVariant === 'ei_fire') {
      item.accessDoorVariant = entry.accessDoorVariant as AccessDoorVariant;
    }
    if (
      entry.accessDoorHingeEdge === 'left' ||
      entry.accessDoorHingeEdge === 'right' ||
      entry.accessDoorHingeEdge === 'top' ||
      entry.accessDoorHingeEdge === 'bottom'
    ) {
      item.accessDoorHingeEdge = entry.accessDoorHingeEdge as AccessDoorHingeEdge;
    }
    if (entry.accessDoorHingeCount === 1 || entry.accessDoorHingeCount === 2 || entry.accessDoorHingeCount === 3) {
      item.accessDoorHingeCount = entry.accessDoorHingeCount as AccessDoorHardwareCount;
    }
    if (entry.accessDoorLatchCount === 1 || entry.accessDoorLatchCount === 2 || entry.accessDoorLatchCount === 3) {
      item.accessDoorLatchCount = entry.accessDoorLatchCount as AccessDoorHardwareCount;
    }
    if (typeof entry.accessDoorFreeRotate === 'boolean') {
      item.accessDoorFreeRotate = entry.accessDoorFreeRotate;
    }
    const doorRot = clampFiniteNum(entry.accessDoorRotationDeg, -360, 360);
    if (doorRot !== undefined) item.accessDoorRotationDeg = doorRot;

    const nippleL = clampFiniteNum(entry.nippleLengthMm, 15, 500);
    if (nippleL !== undefined) item.nippleLengthMm = nippleL;

    if (entry.lugStyle === 'v_bracket' || entry.lugStyle === 'u_bracket') {
      item.lugStyle = entry.lugStyle as HangingLugStyle;
    }
    const lugW = clampFiniteNum(entry.lugWidthMm, 20, 200);
    if (lugW !== undefined) item.lugWidthMm = lugW;
    const lugBase = clampFiniteNum(entry.lugBaseLegMm, 20, 200);
    if (lugBase !== undefined) item.lugBaseLegMm = lugBase;
    const lugProj = clampFiniteNum(entry.lugProjectLegMm, 20, 200);
    if (lugProj !== undefined) item.lugProjectLegMm = lugProj;
    const lugThk = clampFiniteNum(entry.lugThicknessMm, 1.2, 6);
    if (lugThk !== undefined) item.lugThicknessMm = lugThk;
    if (entry.lugHoleDiameterMm === 8 || entry.lugHoleDiameterMm === 10 || entry.lugHoleDiameterMm === 12) {
      item.lugHoleDiameterMm = entry.lugHoleDiameterMm as HangingLugHoleDiameter;
    }
    if (entry.lugHoleShape === 'oval' || entry.lugHoleShape === 'round') {
      item.lugHoleShape = entry.lugHoleShape as HangingLugHoleShape;
    }
    const lugRot = clampFiniteNum(entry.lugRotationDeg, -360, 360);
    if (lugRot !== undefined) item.lugRotationDeg = lugRot;
    if (typeof entry.lugFreeRotate === 'boolean') item.lugFreeRotate = entry.lugFreeRotate;

    if (entry.tieRodSize === 'M10' || entry.tieRodSize === 'M12') {
      item.tieRodSize = entry.tieRodSize as TieRodSize;
    }
    if (entry.tieRodAxis === 'vertical' || entry.tieRodAxis === 'horizontal') {
      item.tieRodAxis = entry.tieRodAxis as TieRodAxis;
    }
    if (entry.stiffenerVSpec === 'V30x30' || entry.stiffenerVSpec === 'V40x40' || entry.stiffenerVSpec === 'V50x50') {
      item.stiffenerVSpec = entry.stiffenerVSpec as StiffenerVSpec;
    }
    if (entry.stiffenerVThicknessMm === 2 || entry.stiffenerVThicknessMm === 3 || entry.stiffenerVThicknessMm === 4) {
      item.stiffenerVThicknessMm = entry.stiffenerVThicknessMm as StiffenerVThickness;
    }
    if (typeof entry.outerVFrameTieRodEnabled === 'boolean') {
      item.outerVFrameTieRodEnabled = entry.outerVFrameTieRodEnabled;
    }
    const rodCount = clampFiniteNum(entry.outerVFrameTieRodCount, 1, 4);
    if (rodCount !== undefined) item.outerVFrameTieRodCount = Math.round(rodCount);
    if (Array.isArray(entry.outerVFrameTieRodPositionsMm)) {
      const cleanPos = entry.outerVFrameTieRodPositionsMm
        .map((n) => clampFiniteNum(n, 10, 2900))
        .filter((n): n is number => n !== undefined);
      if (cleanPos.length > 0) item.outerVFrameTieRodPositionsMm = cleanPos;
    }

    items.push(item);
  }

  if (droppedDisallowed > 0) {
    warnings.push(
      `Đã lọc bỏ ${droppedDisallowed} phụ kiện không hỗ trợ trên ${opts?.productLabel ?? 'sản phẩm này'}.`
    );
  }
  if (droppedMalformed > 0) {
    warnings.push(`Đã bỏ qua ${droppedMalformed} mục phụ kiện sai định dạng trong JSON.`);
  }

  return { items, warnings };
}

/**
 * Pure validator & sanitizer for Straight Rectangular Duct JSON imports (P0-6).
 */
export function sanitizeStraightDuctJson(
  rawText: string,
  fallbackConfig: DuctConfig
): JsonSanitizeResult<DuctConfig> {
  const parsedRes = parsePlainJsonObject(rawText);
  if (!parsedRes.ok) return parsedRes;
  const obj = parsedRes.obj;
  const warnings: string[] = [];
  const patch: Partial<DuctConfig> = {};

  const W = clampFiniteNum(obj.W, 100, 3000);
  if (W !== undefined) patch.W = Math.round(W);
  const H = clampFiniteNum(obj.H, 100, 3000);
  if (H !== undefined) patch.H = Math.round(H);
  const L = clampFiniteNum(obj.L, 40, 3000);
  if (L !== undefined) patch.L = Math.round(L);

  const targetMat: SheetMaterialType =
    obj.sheetMaterial === 'inox' || obj.sheetMaterial === 'galvanized'
      ? obj.sheetMaterial
      : fallbackConfig.sheetMaterial;
  patch.sheetMaterial = targetMat;

  const rawThk = clampFiniteNum(obj.thickness, 0.4, 2.0);
  patch.thickness = normalizeThicknessForMaterial(
    (rawThk ?? fallbackConfig.thickness) as SheetThickness,
    targetMat
  );

  if (typeof obj.splitMode === 'string' && VALID_SPLIT_MODES.has(obj.splitMode as SplitMode)) {
    patch.splitMode = obj.splitMode as SplitMode;
    patch.autoSplit = false;
  } else if (obj.splitMode !== undefined) {
    warnings.push('Đã bỏ qua kiểu chia mảnh không hợp lệ trong JSON.');
  }

  if (typeof obj.freeMergeMode === 'boolean') {
    patch.freeMergeMode = obj.freeMergeMode;
    if (obj.freeMergeMode) patch.autoSplit = false;
  } else {
    patch.freeMergeMode = false;
  }

  const cleanEdges: Partial<Record<FoldEdgeId, EdgeJoinMode>> = {};
  if (isPlainRecord(obj.customEdgeStates)) {
    for (const [k, v] of Object.entries(obj.customEdgeStates)) {
      if (VALID_FOLD_EDGE_IDS.has(k as FoldEdgeId) && (v === 'bend' || v === 'seam')) {
        cleanEdges[k as FoldEdgeId] = v;
      }
    }
  }
  patch.customEdgeStates = cleanEdges;

  if (typeof obj.globalSeamType === 'string' && VALID_SEAM_TYPES.has(obj.globalSeamType as SeamType)) {
    patch.globalSeamType = obj.globalSeamType as SeamType;
  }
  const wow = clampFiniteNum(obj.weldOverlapWidth, 7, 25);
  if (wow !== undefined) patch.weldOverlapWidth = wow;
  if (typeof obj.swapSeamRoles === 'boolean') patch.swapSeamRoles = obj.swapSeamRoles;
  if (typeof obj.stiffenerRibs === 'boolean') patch.stiffenerRibs = obj.stiffenerRibs;
  if (typeof obj.showFaceLabels === 'boolean') patch.showFaceLabels = obj.showFaceLabels;
  if (obj.seamOverrides !== undefined) {
    patch.seamOverrides = sanitizeSeamOverridesJson(obj.seamOverrides);
  }

  if (obj.c1 !== undefined) {
    const cleanC1 = sanitizeEndConnectionJson(obj.c1);
    if (cleanC1) patch.c1 = cleanC1;
    else warnings.push('Đã bỏ qua cấu hình Kết nối 1 không hợp lệ.');
  }
  if (obj.c2 !== undefined) {
    const cleanC2 = sanitizeEndConnectionJson(obj.c2);
    if (cleanC2) patch.c2 = cleanC2;
    else warnings.push('Đã bỏ qua cấu hình Kết nối 2 không hợp lệ.');
  }

  if (obj.faceFeatures !== undefined) {
    const ffRes = sanitizeFaceFeaturesJson(obj.faceFeatures, { productLabel: 'Ống vuông thẳng' });
    patch.faceFeatures = ffRes.items;
    warnings.push(...ffRes.warnings);
  }

  return { ok: true, patch, warnings };
}
