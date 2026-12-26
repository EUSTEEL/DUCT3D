import {
  CORNER_LABELS,
  CORNER_SHORT_LABELS,
  indexToPartCode,
  normalizeThicknessForMaterial,
  WALL_LABELS,
} from '../../core/rules/ductRules';
import {
  createDefaultEndConnection,
  getAccessoryInwardDepthMm,
  getBichVDimensions,
  getSeamNotchDepthIntoBody,
} from '../../core/rules/endConnectionRules';
import {
  clampFiniteNum,
  isPlainRecord,
  parsePlainJsonObject,
  sanitizeEndConnectionJson,
  sanitizeFaceFeaturesJson,
  sanitizeSeamOverridesJson,
  type JsonSanitizeResult,
} from '../../core/rules/jsonSanitizer';
import type {
  CornerId,
  EndConnectionConfig,
  SeamType,
  SheetMaterialType,
  SheetThickness,
  WallId,
} from '../../core/types/duct';
import type { FaceFeatureCategory } from '../../core/types/faceFeature';
import type {
  EndSquareTransitions,
  ReducerConfig,
  ReducerCornerSeam,
  ReducerFormClassification,
  ReducerFormKind,
  ReducerPieceTopology,
  ReducerPreset,
  ReducerSnapResult,
  ReducerSplitMode,
  ResolvedWallTransition,
} from './types';

export const WALL_ORDER_CCW: readonly WallId[] = ['bottom', 'right', 'top', 'left'] as const;
export const WALL_ORDER_UI: readonly WallId[] = ['top', 'bottom', 'left', 'right'] as const;
export const ALL_CORNERS: readonly CornerId[] = ['TL', 'TR', 'BL', 'BR'] as const;

export const REDUCER_FORM_LABELS: Record<ReducerFormKind, string> = {
  concentric: 'Cân',
  flat_1: 'Phẳng 1 mặt',
  flat_2: 'Phẳng 2 mặt',
  flat_3: 'Phẳng 3 mặt',
  eccentric: 'Lệch',
};

export const REDUCER_SPLIT_LABELS: Record<ReducerSplitMode, string> = {
  '4_piece': '4 mảnh rời',
  '3_piece_L': '3 mảnh (1 chữ L + 2 chéo)',
  '2_piece_UI': '2 mảnh (1 chữ U + 1 chéo)',
};

/** Absolute geometric axial length floor (mm) when neither end has seam notches or collars */
export const MIN_BASE_REDUCER_LENGTH_MM = 20;
/** Minimum clean active seam span (mm) kept between both end notches so 2D/DXF LWPOLYLINE never self-intersects */
export const SEAM_NOTCH_SAFETY_GAP_MM = 10;
/** Minimum axial sloped-cone segment (mm) kept between square transition collars on the same wall */
export const MIN_SLOPED_AXIAL_MM = 15;
const FLAT_EPS_MM = 0.25;

export function createEmptyEndSquareTransitions(): EndSquareTransitions {
  return {
    top: { enabled: false, lengthMm: null },
    bottom: { enabled: false, lengthMm: null },
    left: { enabled: false, lengthMm: null },
    right: { enabled: false, lengthMm: null },
  };
}

export function createDefaultReducerConfig(): ReducerConfig {
  return {
    A: 600,
    B: 400,
    C: 400,
    D: 250,
    L: 500,
    offsetX: 0,
    offsetY: 0,
    sheetMaterial: 'galvanized',
    thickness: 0.75,
    autoSplit: true,
    splitMode: '4_piece',
    globalSeamType: 'pittsburgh',
    weldOverlapWidth: 10,
    swapSeamRoles: false,
    seamOverrides: {},
    c1: createDefaultEndConnection('tdc_tdf'),
    c2: createDefaultEndConnection('tdc_tdf'),
    squareTransitions: {
      c1: createEmptyEndSquareTransitions(),
      c2: createEmptyEndSquareTransitions(),
    },
    seamState: 'seamed',
    explode: 0,
    unfoldProgress: 0,
    stiffenerRibs: true,
    showFaceLabels: true,
    materialMode: 'realistic',
    faceFeatures: [],
  };
}

export const DEFAULT_REDUCER_CONFIG: ReducerConfig = createDefaultReducerConfig();

export const REDUCER_PRESETS: readonly ReducerPreset[] = [
  {
    id: 'red-can-tdc',
    label: '600×400 → 400×250 • L500',
    subtitle: 'Cân • 2 đầu TDC/TDF • 4 mảnh',
    patch: {
      A: 600,
      B: 400,
      C: 400,
      D: 250,
      L: 500,
      offsetX: 0,
      offsetY: 0,
      sheetMaterial: 'galvanized',
      thickness: 0.75,
      autoSplit: true,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
      squareTransitions: {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      },
    },
  },
  {
    id: 'red-flat1-bottom',
    label: '600×400 → 400×250 • Phẳng Dưới',
    subtitle: 'Phẳng 1 mặt Dưới • 4 mảnh',
    patch: {
      A: 600,
      B: 400,
      C: 400,
      D: 250,
      L: 500,
      offsetX: 0,
      offsetY: -75,
      sheetMaterial: 'galvanized',
      thickness: 0.75,
      autoSplit: true,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
      squareTransitions: {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      },
    },
  },
  {
    id: 'red-flat2-adj',
    label: '600×400 → 400×250 • Phẳng Dưới–Trái',
    subtitle: 'Phẳng 2 mặt kề • 3 mảnh (chữ L)',
    patch: {
      A: 600,
      B: 400,
      C: 400,
      D: 250,
      L: 500,
      offsetX: -100,
      offsetY: -75,
      sheetMaterial: 'galvanized',
      thickness: 0.75,
      autoSplit: true,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
      squareTransitions: {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      },
    },
  },
  {
    id: 'red-flat3-u',
    label: '600×350 → 400×350 • Phẳng 3 mặt',
    subtitle: 'Chữ U (Trên–Trái–Dưới) + Phải • 2 mảnh',
    patch: {
      A: 600,
      B: 350,
      C: 400,
      D: 350,
      L: 500,
      offsetX: -100,
      offsetY: 0,
      sheetMaterial: 'galvanized',
      thickness: 0.75,
      autoSplit: true,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
      squareTransitions: {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      },
    },
  },
  {
    id: 'red-eccentric',
    label: '700×450 → 450×300 • Lệch tâm',
    subtitle: 'ΔX +80, ΔY −50 • 4 mảnh',
    patch: {
      A: 700,
      B: 450,
      C: 450,
      D: 300,
      L: 550,
      offsetX: 80,
      offsetY: -50,
      sheetMaterial: 'galvanized',
      thickness: 0.95,
      autoSplit: true,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
      squareTransitions: {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      },
    },
  },
  {
    id: 'red-bichv-auto',
    label: '800×500 → 500×350 • Bích V40',
    subtitle: 'Tự bật Mặt chuyển vuông ôm cánh V',
    patch: {
      A: 800,
      B: 500,
      C: 500,
      D: 350,
      L: 600,
      offsetX: 0,
      offsetY: 0,
      sheetMaterial: 'galvanized',
      thickness: 0.95,
      autoSplit: true,
      c1: createDefaultEndConnection('bich_v_out', { bichVSpec: 'V40x40', bichVOutStyle: 'standard' }),
      c2: createDefaultEndConnection('bich_v_out', { bichVSpec: 'V40x40', bichVOutStyle: 'standard' }),
      squareTransitions: {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      },
    },
  },
];

// ---------------------------------------------------------------------------
// 1. Wall Inward Coordinates, Corner Adjacency & Flatness Detection
// ---------------------------------------------------------------------------

/**
 * Inward coordinate n_w along wall's inward normal `eN` at Kết nối 1 (z = +L/2)
 * and Kết nối 2 (z = -L/2). Wall is flat iff |n2 - n1| <= FLAT_EPS_MM.
 */
export function getWallEndInwardCoords(
  wall: WallId,
  config: Pick<ReducerConfig, 'A' | 'B' | 'C' | 'D' | 'offsetX' | 'offsetY'>
): { n1: number; n2: number; deltaN: number; isFlat: boolean } {
  const { A, B, C, D, offsetX, offsetY } = config;
  let n1: number;
  let n2: number;
  switch (wall) {
    case 'bottom':
      n1 = -B / 2;
      n2 = offsetY - D / 2;
      break;
    case 'top':
      n1 = -B / 2;
      n2 = -offsetY - D / 2;
      break;
    case 'left':
      n1 = -A / 2;
      n2 = offsetX - C / 2;
      break;
    case 'right':
      n1 = -A / 2;
      n2 = -offsetX - C / 2;
      break;
  }
  const deltaN = n2 - n1;
  return {
    n1,
    n2,
    deltaN,
    isFlat: Math.abs(deltaN) <= FLAT_EPS_MM,
  };
}

export function getCornerWalls(cornerId: CornerId): [WallId, WallId] {
  switch (cornerId) {
    case 'TL':
      return ['top', 'left'];
    case 'TR':
      return ['right', 'top'];
    case 'BR':
      return ['bottom', 'right'];
    case 'BL':
      return ['left', 'bottom'];
  }
}

export function getWallCorners(wall: WallId): { start: CornerId; end: CornerId } {
  switch (wall) {
    case 'bottom':
      return { start: 'BL', end: 'BR' };
    case 'right':
      return { start: 'BR', end: 'TR' };
    case 'top':
      return { start: 'TR', end: 'TL' };
    case 'left':
      return { start: 'TL', end: 'BL' };
  }
}

export function getAdjacentCornerBetween(w1: WallId, w2: WallId): CornerId | null {
  for (const cid of ALL_CORNERS) {
    const [a, b] = getCornerWalls(cid);
    if ((a === w1 && b === w2) || (a === w2 && b === w1)) return cid;
  }
  return null;
}

export function getWallEndSpans(
  wall: WallId,
  config: Pick<ReducerConfig, 'A' | 'B' | 'C' | 'D'>
): { spanC1: number; spanC2: number } {
  if (wall === 'top' || wall === 'bottom') {
    return { spanC1: config.A, spanC2: config.C };
  }
  return { spanC1: config.B, spanC2: config.D };
}

// ---------------------------------------------------------------------------
// 2. 5 Geometric Forms Classification & Form Preset Helpers
// ---------------------------------------------------------------------------

export function classifyReducerForm(
  config: Pick<ReducerConfig, 'A' | 'B' | 'C' | 'D' | 'offsetX' | 'offsetY'>
): ReducerFormClassification {
  const flatWalls = WALL_ORDER_UI.filter((w) => getWallEndInwardCoords(w, config).isFlat);
  const flatSet = new Set<WallId>(flatWalls);
  const isConcentric =
    Math.abs(config.offsetX) <= FLAT_EPS_MM && Math.abs(config.offsetY) <= FLAT_EPS_MM;

  const bendableCorners: CornerId[] = ALL_CORNERS.filter((cid) => {
    const [w1, w2] = getCornerWalls(cid);
    return flatSet.has(w1) && flatSet.has(w2);
  });

  let form: ReducerFormKind;
  let flat2Subkind: 'adjacent' | 'opposite' | undefined;
  let recommendedSplitMode: ReducerSplitMode = '4_piece';
  let label: string;
  let shortLabel: string;
  let detailLabel: string;

  if (flatWalls.length === 4) {
    form = 'concentric';
    recommendedSplitMode = '2_piece_UI';
    label = 'Cân (4 mặt phẳng — tiết diện bằng nhau)';
    shortLabel = 'Cân';
    detailLabel = '4 mặt đều phẳng (A=C, B=D)';
  } else if (flatWalls.length === 3) {
    form = 'flat_3';
    recommendedSplitMode = '2_piece_UI';
    const slopedWall = WALL_ORDER_UI.find((w) => !flatSet.has(w))!;
    label = `Phẳng 3 mặt (chỉ vát ${WALL_LABELS[slopedWall]})`;
    shortLabel = 'Phẳng 3 mặt';
    detailLabel = `${flatWalls.map((w) => WALL_LABELS[w]).join(' – ')} phẳng • ${WALL_LABELS[slopedWall]} chéo`;
  } else if (flatWalls.length === 2) {
    form = 'flat_2';
    const adjCorner = getAdjacentCornerBetween(flatWalls[0], flatWalls[1]);
    if (adjCorner) {
      flat2Subkind = 'adjacent';
      recommendedSplitMode = '3_piece_L';
      label = `Phẳng 2 mặt kề (${WALL_LABELS[flatWalls[0]]} – ${WALL_LABELS[flatWalls[1]]})`;
      shortLabel = 'Phẳng 2 mặt kề';
      detailLabel = `Chấn 90° liền góc ${CORNER_SHORT_LABELS[adjCorner]} thành mảnh chữ L`;
    } else {
      flat2Subkind = 'opposite';
      recommendedSplitMode = '4_piece';
      label = `Phẳng 2 mặt đối diện (${WALL_LABELS[flatWalls[0]]} & ${WALL_LABELS[flatWalls[1]]})`;
      shortLabel = 'Phẳng 2 mặt đối';
      detailLabel = isConcentric
        ? `Đồng tâm • ${WALL_LABELS[flatWalls[0]]} & ${WALL_LABELS[flatWalls[1]]} phẳng`
        : `${WALL_LABELS[flatWalls[0]]} & ${WALL_LABELS[flatWalls[1]]} phẳng, 2 mặt còn lại chéo`;
    }
  } else if (flatWalls.length === 1) {
    form = 'flat_1';
    recommendedSplitMode = '4_piece';
    label = `Phẳng 1 mặt (${WALL_LABELS[flatWalls[0]]})`;
    shortLabel = `Phẳng ${WALL_LABELS[flatWalls[0]]}`;
    detailLabel = `Mặt ${WALL_LABELS[flatWalls[0]]} phẳng vuông góc bích • 3 mặt còn lại chéo`;
  } else if (isConcentric) {
    form = 'concentric';
    recommendedSplitMode = '4_piece';
    label = 'Cân (đồng tâm 4 mặt chéo)';
    shortLabel = 'Cân';
    detailLabel = 'Tâm Kết nối 1 & Kết nối 2 trùng trục (ΔX = 0, ΔY = 0)';
  } else {
    form = 'eccentric';
    recommendedSplitMode = '4_piece';
    label = 'Lệch tâm tự do';
    shortLabel = 'Lệch';
    detailLabel = `Lệch tâm 2 phương (ΔX ${config.offsetX >= 0 ? '+' : ''}${Math.round(config.offsetX)}, ΔY ${config.offsetY >= 0 ? '+' : ''}${Math.round(config.offsetY)} mm)`;
  }

  const allowedSplitModes: ReducerSplitMode[] = ['4_piece'];
  if (bendableCorners.length >= 1) allowedSplitModes.push('3_piece_L');
  if (bendableCorners.length >= 2) allowedSplitModes.push('2_piece_UI');

  return {
    form,
    flatWalls,
    flat2Subkind,
    isConcentric,
    bendableCorners,
    recommendedSplitMode,
    allowedSplitModes,
    label,
    shortLabel,
    detailLabel,
  };
}

/**
 * Computes exact (C, D, offsetX, offsetY) patch to switch cleanly into any of the 5 geometric forms.
 */
export function buildFormPresetPatch(
  config: ReducerConfig,
  target:
    | { form: 'concentric' }
    | { form: 'flat_1'; wall: WallId }
    | { form: 'flat_2_adjacent'; corner: CornerId }
    | { form: 'flat_2_opposite'; pair: 'tb' | 'lr' }
    | { form: 'flat_3'; slopedWall: WallId }
    | { form: 'eccentric' }
): Partial<ReducerConfig> {
  const { A, B } = config;
  let C = config.C;
  let D = config.D;

  switch (target.form) {
    case 'concentric': {
      // Ensure at least one dimension reduces if coming from flat_3/equal
      return { offsetX: 0, offsetY: 0 };
    }
    case 'flat_1': {
      // If the perpendicular pair is equal (coming from flat_3), give a gentle taper so exactly 1 face is flat
      if ((target.wall === 'top' || target.wall === 'bottom') && Math.abs(A - C) < 1) {
        C = Math.max(100, A - 150);
      }
      if ((target.wall === 'left' || target.wall === 'right') && Math.abs(B - D) < 1) {
        D = Math.max(100, B - 150);
      }
      if ((target.wall === 'top' || target.wall === 'bottom') && Math.abs(B - D) < 1) {
        D = Math.max(100, B - 150);
      }
      if ((target.wall === 'left' || target.wall === 'right') && Math.abs(A - C) < 1) {
        C = Math.max(100, A - 150);
      }
      if (target.wall === 'top') return { C, D, offsetX: 0, offsetY: (B - D) / 2 };
      if (target.wall === 'bottom') return { C, D, offsetX: 0, offsetY: -(B - D) / 2 };
      if (target.wall === 'right') return { C, D, offsetX: (A - C) / 2, offsetY: 0 };
      return { C, D, offsetX: -(A - C) / 2, offsetY: 0 };
    }
    case 'flat_2_adjacent': {
      if (Math.abs(A - C) < 1) C = Math.max(100, A - 150);
      if (Math.abs(B - D) < 1) D = Math.max(100, B - 150);
      const ox = target.corner === 'TR' || target.corner === 'BR' ? (A - C) / 2 : -(A - C) / 2;
      const oy = target.corner === 'TL' || target.corner === 'TR' ? (B - D) / 2 : -(B - D) / 2;
      return { C, D, offsetX: ox, offsetY: oy };
    }
    case 'flat_2_opposite': {
      if (target.pair === 'tb') {
        if (Math.abs(A - C) < 1) C = Math.max(100, A - 150);
        return { C, D: B, offsetX: 0, offsetY: 0 };
      }
      if (Math.abs(B - D) < 1) D = Math.max(100, B - 150);
      return { C: A, D, offsetX: 0, offsetY: 0 };
    }
    case 'flat_3': {
      if (target.slopedWall === 'right') {
        if (Math.abs(A - C) < 1) C = Math.max(100, A - 200);
        return { C, D: B, offsetX: -(A - C) / 2, offsetY: 0 };
      }
      if (target.slopedWall === 'left') {
        if (Math.abs(A - C) < 1) C = Math.max(100, A - 200);
        return { C, D: B, offsetX: (A - C) / 2, offsetY: 0 };
      }
      if (target.slopedWall === 'top') {
        if (Math.abs(B - D) < 1) D = Math.max(100, B - 150);
        return { C: A, D, offsetX: 0, offsetY: -(B - D) / 2 };
      }
      // slopedWall === 'bottom'
      if (Math.abs(B - D) < 1) D = Math.max(100, B - 150);
      return { C: A, D, offsetX: 0, offsetY: (B - D) / 2 };
    }
    case 'eccentric': {
      if (Math.abs(A - C) < 1) C = Math.max(100, A - 150);
      if (Math.abs(B - D) < 1) D = Math.max(100, B - 150);
      // Pick a clear non-flat eccentric offset if currently concentric or flat
      const curClass = classifyReducerForm({ A, B, C, D, offsetX: config.offsetX, offsetY: config.offsetY });
      if (curClass.form === 'eccentric') {
        return { C, D };
      }
      let nx = 60;
      let ny = -40;
      if (Math.abs(nx - (A - C) / 2) < 5 || Math.abs(nx + (A - C) / 2) < 5) nx = 40;
      if (Math.abs(ny - (B - D) / 2) < 5 || Math.abs(ny + (B - D) / 2) < 5) ny = -30;
      return { C, D, offsetX: nx, offsetY: ny };
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Square Transition Collar Resolution (Mặt chuyển vuông + Auto Bích V/U)
// ---------------------------------------------------------------------------

/**
 * Returns the minimum square-transition length (mm) automatically required on sloped walls
 * when an end uses detached Bích V ngoài, Bích V trong, or Bích U (0 for all other 6 end types).
 */
export function getRequiredFlangeCollarMm(conn: EndConnectionConfig): number {
  switch (conn.type) {
    case 'bich_v_out': {
      const { legAxial } = getBichVDimensions(conn.bichVSpec);
      return legAxial + 5;
    }
    case 'bich_v_in': {
      const spec = conn.bichVSpec === 'V80x30' ? 'V40x40' : conn.bichVSpec;
      const { legAxial } = getBichVDimensions(spec);
      return legAxial + 5;
    }
    case 'bich_u': {
      const wrapLeg = Math.max(15, Math.min(120, conn.bichUWrapLeg));
      return wrapLeg + 5;
    }
    default:
      return 0;
  }
}

/**
 * Resolves exact effective `Mặt chuyển vuông` lengths for all 4 walls at both ends:
 * - On flat walls: always 0 mm (wall is already perpendicular to both flanges).
 * - On sloped walls with Bích V / Bích U: auto-enabled at `max(requiredMin, userLength)`.
 * - On sloped walls with other connections: strictly 0 mm unless manually enabled AND user typed length > 0.
 * - Safely clamped so `c1Mm + c2Mm <= L - MIN_SLOPED_AXIAL_MM`.
 */
export function resolveWallTransitions(
  config: ReducerConfig
): Record<WallId, ResolvedWallTransition> {
  const autoMinC1Base = getRequiredFlangeCollarMm(config.c1);
  const autoMinC2Base = getRequiredFlangeCollarMm(config.c2);
  const maxSum = Math.max(0, config.L - MIN_SLOPED_AXIAL_MM);

  const out = {} as Record<WallId, ResolvedWallTransition>;
  for (const wall of WALL_ORDER_UI) {
    const { isFlat } = getWallEndInwardCoords(wall, config);
    if (isFlat) {
      out[wall] = {
        wall,
        isFlat: true,
        c1Mm: 0,
        c2Mm: 0,
        autoMinC1Mm: 0,
        autoMinC2Mm: 0,
        autoActiveC1: false,
        autoActiveC2: false,
        wasClamped: false,
      };
      continue;
    }

    const u1 = config.squareTransitions.c1[wall];
    const u2 = config.squareTransitions.c2[wall];
    const autoActiveC1 = autoMinC1Base > 0;
    const autoActiveC2 = autoMinC2Base > 0;

    const userLen1 = u1.lengthMm !== null && Number.isFinite(u1.lengthMm) ? Math.max(0, u1.lengthMm) : 0;
    const userLen2 = u2.lengthMm !== null && Number.isFinite(u2.lengthMm) ? Math.max(0, u2.lengthMm) : 0;

    let c1Mm = autoActiveC1
      ? Math.max(autoMinC1Base, userLen1)
      : u1.enabled
        ? userLen1
        : 0;
    let c2Mm = autoActiveC2
      ? Math.max(autoMinC2Base, userLen2)
      : u2.enabled
        ? userLen2
        : 0;

    let wasClamped = false;
    if (c1Mm + c2Mm > maxSum && c1Mm + c2Mm > 1e-4) {
      const scale = maxSum / (c1Mm + c2Mm);
      c1Mm = Math.floor(c1Mm * scale * 10) / 10;
      c2Mm = Math.floor(c2Mm * scale * 10) / 10;
      wasClamped = true;
    }

    out[wall] = {
      wall,
      isFlat: false,
      c1Mm,
      c2Mm,
      autoMinC1Mm: autoMinC1Base,
      autoMinC2Mm: autoMinC2Base,
      autoActiveC1,
      autoActiveC2,
      wasClamped,
    };
  }

  return out;
}

export interface ReducerMinLengthInfo {
  minMm: number;
  notchMinMm: number;
  transitionMinMm: number;
  accessoryMinMm: number;
  reason: string;
}

/**
 * Computes the dynamic physically feasible minimum axial length `L_min` (mm) for the reducer
 * based on:
 * 1. Longitudinal seam notch depths (`getSeamNotchDepthIntoBody` of Kết nối 1 + Kết nối 2 + safety gap)
 *    so 2D/DXF `LWPOLYLINE` contours stay clean and non-self-intersecting.
 * 2. Active `Mặt chuyển vuông` collars (auto Bích V/U wrap legs + user-entered lengths on sloped walls)
 *    so `L >= c1Collar + c2Collar + MIN_SLOPED_AXIAL_MM` on every sloped wall.
 * 3. Physical 3D inward depth of detached hardware (`Bích V`, `Bích U`, `Lưới LCCT`) so opposing ends
 *    never collide in 3D even when all walls are flat.
 * 4. Absolute geometric floor (`MIN_BASE_REDUCER_LENGTH_MM = 20 mm`) when none of the above apply.
 */
export function getMinValidLengthInfo(
  config: Pick<
    ReducerConfig,
    'A' | 'B' | 'C' | 'D' | 'offsetX' | 'offsetY' | 'c1' | 'c2' | 'squareTransitions'
  >
): ReducerMinLengthInfo {
  // 1. Seam notch clearance into body L (include small taper slope margin so slanted seam notches stay crisp)
  const notchC1 = getSeamNotchDepthIntoBody(config.c1);
  const notchC2 = getSeamNotchDepthIntoBody(config.c2);
  const notchSum = notchC1 + notchC2;
  const maxHalfTaper = Math.max(
    Math.abs(config.A - config.C) * 0.5 + Math.abs(config.offsetX),
    Math.abs(config.B - config.D) * 0.5 + Math.abs(config.offsetY)
  );
  const slopeNotchPad = notchSum > 0 && maxHalfTaper > 1 ? Math.min(16, Math.round(maxHalfTaper * 0.06)) : 0;
  const notchMinMm =
    notchSum > 0 ? Math.ceil(notchSum + SEAM_NOTCH_SAFETY_GAP_MM + slopeNotchPad) : 0;

  // 2. Unclamped square transition collars on each sloped wall (auto Bích V/U + manual user lengths)
  const autoMinC1 = getRequiredFlangeCollarMm(config.c1);
  const autoMinC2 = getRequiredFlangeCollarMm(config.c2);
  let maxTransitionSum = 0;
  for (const wall of WALL_ORDER_UI) {
    const { isFlat } = getWallEndInwardCoords(wall, config);
    if (isFlat) continue;

    const u1 = config.squareTransitions.c1[wall];
    const u2 = config.squareTransitions.c2[wall];
    const userLen1 =
      u1.lengthMm !== null && Number.isFinite(u1.lengthMm) ? Math.max(0, u1.lengthMm) : 0;
    const userLen2 =
      u2.lengthMm !== null && Number.isFinite(u2.lengthMm) ? Math.max(0, u2.lengthMm) : 0;

    const c1Req = autoMinC1 > 0 ? Math.max(autoMinC1, userLen1) : u1.enabled ? userLen1 : 0;
    const c2Req = autoMinC2 > 0 ? Math.max(autoMinC2, userLen2) : u2.enabled ? userLen2 : 0;

    if (c1Req + c2Req > maxTransitionSum) {
      maxTransitionSum = c1Req + c2Req;
    }
  }
  const transitionMinMm =
    maxTransitionSum > 0 ? Math.ceil(maxTransitionSum + MIN_SLOPED_AXIAL_MM) : 0;

  // 3. 3D inward hardware collision clearance (Bích V/U axial leg, LCCT inner screen frame)
  const in1 = getAccessoryInwardDepthMm(config.c1);
  const in2 = getAccessoryInwardDepthMm(config.c2);
  const accessoryMinMm =
    in1 > 0 && in2 > 0
      ? Math.ceil(in1 + in2 + 4)
      : in1 > 0 || in2 > 0
        ? Math.ceil(Math.max(in1, in2) + 4)
        : 0;

  const minMm = Math.max(
    MIN_BASE_REDUCER_LENGTH_MM,
    notchMinMm,
    transitionMinMm,
    accessoryMinMm
  );

  let reason: string;
  if (minMm === transitionMinMm && transitionMinMm > MIN_BASE_REDUCER_LENGTH_MM) {
    reason = `Tổng đoạn chuyển vuông 2 đầu (${Math.round(maxTransitionSum)} mm) + tối thiểu ${MIN_SLOPED_AXIAL_MM} mm thân côn`;
  } else if (minMm === notchMinMm && notchMinMm > MIN_BASE_REDUCER_LENGTH_MM) {
    reason = `Khấu mí 2 đầu (${notchC1} + ${notchC2} mm) + ${SEAM_NOTCH_SAFETY_GAP_MM + slopeNotchPad} mm khoảng hở mí theo độ dốc`;
  } else if (minMm === accessoryMinMm && accessoryMinMm > MIN_BASE_REDUCER_LENGTH_MM) {
    reason = `Chiều sâu khung phụ kiện 2 đầu (${in1} + ${in2} mm) + 4 mm tránh đâm nhau 3D`;
  } else {
    reason = `Sàn hình học tối thiểu khả thi (${MIN_BASE_REDUCER_LENGTH_MM} mm)`;
  }

  return {
    minMm,
    notchMinMm,
    transitionMinMm,
    accessoryMinMm,
    reason,
  };
}

export const TDC_INTERFERENCE_SLOPE_THRESHOLD_DEG = 18.8;
export const SUGGESTED_TDC_TRANSITION_COLLAR_MM = 20;

export interface ReducerTdcInterferenceWarning {
  endKey: 'c1' | 'c2';
  walls: WallId[];
  maxSlopeDeg: number;
  suggestedCollarMm: number;
}

/**
 * Pure detector for 3D TDC/TDF return-box & corner-bracket interference at the narrow (outward-flaring)
 * end when sloped walls exceed ~18.8° without `Mặt chuyển vuông`.
 * Strictly advisory (never mutates config automatically).
 */
export function detectReducerTdcInterference(
  config: ReducerConfig
): ReducerTdcInterferenceWarning[] {
  const transitions = resolveWallTransitions(config);
  const warnings: ReducerTdcInterferenceWarning[] = [];

  for (const endKey of ['c1', 'c2'] as const) {
    if (config[endKey].type !== 'tdc_tdf') continue;
    const affectedWalls: WallId[] = [];
    let maxSlopeDeg = 0;

    for (const wall of WALL_ORDER_UI) {
      const tr = transitions[wall];
      if (tr.isFlat) continue;
      const collarAtEnd = endKey === 'c1' ? tr.c1Mm : tr.c2Mm;
      if (collarAtEnd >= 0.5) continue; // User already enabled Mặt chuyển vuông at this end!

      const { n1, n2 } = getWallEndInwardCoords(wall, config);
      // Outward rise going from `endKey` into the sloped body: > 0 means the wall flares OUTWARD into the TDC return leg
      const outwardRiseMm = endKey === 'c1' ? n1 - n2 : n2 - n1;
      if (outwardRiseMm <= 0.5) continue;

      const slopedAxialMm = Math.max(1, config.L - tr.c1Mm - tr.c2Mm);
      const slopeDeg = (Math.atan2(outwardRiseMm, slopedAxialMm) * 180) / Math.PI;
      if (slopeDeg > TDC_INTERFERENCE_SLOPE_THRESHOLD_DEG) {
        affectedWalls.push(wall);
        if (slopeDeg > maxSlopeDeg) maxSlopeDeg = slopeDeg;
      }
    }

    if (affectedWalls.length > 0) {
      warnings.push({
        endKey,
        walls: affectedWalls,
        maxSlopeDeg: Math.round(maxSlopeDeg * 10) / 10,
        suggestedCollarMm: SUGGESTED_TDC_TRANSITION_COLLAR_MM,
      });
    }
  }

  return warnings;
}

export function getMinValidLengthMm(
  config: Pick<
    ReducerConfig,
    'A' | 'B' | 'C' | 'D' | 'offsetX' | 'offsetY' | 'c1' | 'c2' | 'squareTransitions'
  >
): number {
  return getMinValidLengthInfo(config).minMm;
}

export function enforceMinReducerLength(config: ReducerConfig): ReducerConfig {
  const minL = getMinValidLengthMm(config);
  if (config.L < minL) {
    return { ...config, L: minL };
  }
  return config;
}

// ---------------------------------------------------------------------------
// 4. Piece Splitting (4 / 3 / 2 mảnh) & Active Seam Resolution
// ---------------------------------------------------------------------------

export function getEffectiveReducerSplitMode(config: ReducerConfig): ReducerSplitMode {
  const cls = classifyReducerForm(config);
  if (config.autoSplit) return cls.recommendedSplitMode;
  if (cls.allowedSplitModes.includes(config.splitMode)) return config.splitMode;
  return cls.recommendedSplitMode;
}

export function resolveReducerPieces(config: ReducerConfig): {
  classification: ReducerFormClassification;
  effectiveSplitMode: ReducerSplitMode;
  pieces: ReducerPieceTopology[];
  activeSeamCorners: CornerId[];
  bendCorners: CornerId[];
} {
  const classification = classifyReducerForm(config);
  const effectiveSplitMode = getEffectiveReducerSplitMode(config);
  const flatSet = new Set<WallId>(classification.flatWalls);

  let pieces: ReducerPieceTopology[] = [];
  let bendCorners: CornerId[] = [];

  if (effectiveSplitMode === '2_piece_UI' && classification.bendableCorners.length >= 2) {
    // Pick the 1 sloped wall (or 'top' if all 4 walls happen to be flat)
    const singleWall: WallId =
      WALL_ORDER_UI.find((w) => !flatSet.has(w)) ?? 'top';
    const singleIdx = WALL_ORDER_CCW.indexOf(singleWall);
    const uWalls: WallId[] = [
      WALL_ORDER_CCW[(singleIdx + 1) % 4],
      WALL_ORDER_CCW[(singleIdx + 2) % 4],
      WALL_ORDER_CCW[(singleIdx + 3) % 4],
    ];
    const b1 = getAdjacentCornerBetween(uWalls[0], uWalls[1])!;
    const b2 = getAdjacentCornerBetween(uWalls[1], uWalls[2])!;
    bendCorners = [b1, b2];
    const uStart = getWallCorners(uWalls[0]).start;
    const uEnd = getWallCorners(uWalls[2]).end;
    const sCorners = getWallCorners(singleWall);

    pieces = [
      {
        id: 'U',
        partCode: indexToPartCode(0),
        name: `Mảnh chữ U (${uWalls.map((w) => WALL_LABELS[w]).join(' + ')})`,
        walls: uWalls,
        startCorner: uStart,
        endCorner: uEnd,
        bendCorners: [b1, b2],
      },
      {
        id: `S_${singleWall}`,
        partCode: indexToPartCode(1),
        name: `Mảnh mặt ${WALL_LABELS[singleWall]} (chéo)`,
        walls: [singleWall],
        startCorner: sCorners.start,
        endCorner: sCorners.end,
        bendCorners: [],
      },
    ];
  } else if (effectiveSplitMode === '3_piece_L' && classification.bendableCorners.length >= 1) {
    // Pick the first bendable corner (prefer BL/TL/BR/TR)
    const bendCorner = classification.bendableCorners[0];
    const [wFirst, wSecond] = getCornerWalls(bendCorner);
    // Ensure strict CCW order [wA, wB]
    const i1 = WALL_ORDER_CCW.indexOf(wFirst);
    const i2 = WALL_ORDER_CCW.indexOf(wSecond);
    const lWalls: WallId[] = (i1 + 1) % 4 === i2 ? [wFirst, wSecond] : [wSecond, wFirst];
    bendCorners = [bendCorner];

    const lStart = getWallCorners(lWalls[0]).start;
    const lEnd = getWallCorners(lWalls[1]).end;
    const secondIdx = WALL_ORDER_CCW.indexOf(lWalls[1]);
    const rem1 = WALL_ORDER_CCW[(secondIdx + 1) % 4];
    const rem2 = WALL_ORDER_CCW[(secondIdx + 2) % 4];
    const c1 = getWallCorners(rem1);
    const c2 = getWallCorners(rem2);

    pieces = [
      {
        id: 'L',
        partCode: indexToPartCode(0),
        name: `Mảnh chữ L (${WALL_LABELS[lWalls[0]]} + ${WALL_LABELS[lWalls[1]]})`,
        walls: lWalls,
        startCorner: lStart,
        endCorner: lEnd,
        bendCorners: [bendCorner],
      },
      {
        id: `W_${rem1}`,
        partCode: indexToPartCode(1),
        name: `Mảnh mặt ${WALL_LABELS[rem1]}`,
        walls: [rem1],
        startCorner: c1.start,
        endCorner: c1.end,
        bendCorners: [],
      },
      {
        id: `W_${rem2}`,
        partCode: indexToPartCode(2),
        name: `Mảnh mặt ${WALL_LABELS[rem2]}`,
        walls: [rem2],
        startCorner: c2.start,
        endCorner: c2.end,
        bendCorners: [],
      },
    ];
  } else {
    // Standard 4-piece split: Trên (1-A), Dưới (1-B), Trái (1-C), Phải (1-D)
    const order4: { wall: WallId; id: string }[] = [
      { wall: 'top', id: 'T' },
      { wall: 'bottom', id: 'B' },
      { wall: 'left', id: 'L' },
      { wall: 'right', id: 'R' },
    ];
    pieces = order4.map((item, idx) => {
      const wc = getWallCorners(item.wall);
      return {
        id: item.id,
        partCode: indexToPartCode(idx),
        name: `Mảnh mặt ${WALL_LABELS[item.wall]}`,
        walls: [item.wall],
        startCorner: wc.start,
        endCorner: wc.end,
        bendCorners: [],
      };
    });
  }

  const bendSet = new Set<CornerId>(bendCorners);
  const activeSeamCorners = ALL_CORNERS.filter((cid) => !bendSet.has(cid));

  return {
    classification,
    effectiveSplitMode,
    pieces,
    activeSeamCorners,
    bendCorners,
  };
}

// ---------------------------------------------------------------------------
// 5. Machine-Feed Seam Priority Rule (Mí đơn +7 trên cạnh chéo vướng / mặt nhỏ)
// ---------------------------------------------------------------------------

/**
 * Evaluates in-plane edge characteristics on wall `hostWall` along its shared edge with `adjWall`:
 * - `isKinked`: true if `adjWall` has an active square transition collar while `adjWall` is sloped,
 *               creating a kinked/broken seam boundary on `hostWall` (cannot feed straight through Pittsburgh female rolls).
 * - `skewDeg`: absolute slant angle (degrees) of this edge on `hostWall`'s unfolded 2D sheet.
 *              0° when `adjWall` is flat; > 0° when `adjWall` is sloped.
 */
function evaluateEdgeFeedObstruction(
  hostWall: WallId,
  adjWall: WallId,
  config: ReducerConfig,
  transitions: Record<WallId, ResolvedWallTransition>
): { isKinked: boolean; isSlanted: boolean; skewDeg: number } {
  const hostInfo = getWallEndInwardCoords(hostWall, config);
  const adjInfo = getWallEndInwardCoords(adjWall, config);
  const hostTr = transitions[hostWall];
  const adjTr = transitions[adjWall];

  const hostAxialMid = Math.max(1, config.L - hostTr.c1Mm - hostTr.c2Mm);
  const hostSlantLen = Math.hypot(hostAxialMid, hostInfo.deltaN);
  const hostTotalDev = hostTr.c1Mm + hostSlantLen + hostTr.c2Mm;

  const isKinked = !adjInfo.isFlat && (adjTr.c1Mm > 0.5 || adjTr.c2Mm > 0.5);
  const skewRad = Math.atan2(Math.abs(adjInfo.deltaN), Math.max(1, hostTotalDev));
  const skewDeg = (skewRad * 180) / Math.PI;
  const isSlanted = !adjInfo.isFlat && skewDeg > 0.5;

  return { isKinked, isSlanted, skewDeg };
}

/**
 * Resolves all active longitudinal seams with authentic HVAC workshop lockformer priority:
 * 1. Kinked edge (from neighbor Mặt chuyển vuông) -> forced Mí đơn (+7), clean neighbor -> Mí kép (+31).
 * 2. Slanted edge vs Straight edge -> slanted edge obstructed at lockformer feed gets Mí đơn (+7), straight edge gets Mí kép (+31).
 * 3. Heavily skewed vs gently skewed (> 12° diff) -> steeper skewed edge gets Mí đơn (+7).
 * 4. Otherwise -> smaller average face gets Mí đơn (+7), larger face gets Mí kép (+31) (tie -> top/bottom gets Mí kép).
 * Supports global `swapSeamRoles` (`Đảo mí`) and per-corner `seamOverrides`.
 */
export function resolveReducerSeams(config: ReducerConfig): ReducerCornerSeam[] {
  const { activeSeamCorners } = resolveReducerPieces(config);
  const transitions = resolveWallTransitions(config);

  return activeSeamCorners.map((cornerId) => {
    const [wA, wB] = getCornerWalls(cornerId);
    const feedA = evaluateEdgeFeedObstruction(wA, wB, config, transitions);
    const feedB = evaluateEdgeFeedObstruction(wB, wA, config, transitions);

    const spanA = getWallEndSpans(wA, config);
    const spanB = getWallEndSpans(wB, config);
    const avgA = (spanA.spanC1 + spanA.spanC2) * 0.5;
    const avgB = (spanB.spanC1 + spanB.spanC2) * 0.5;

    let defaultFemale: WallId;
    let defaultMale: WallId;
    let autoReason: string;

    if (feedA.isKinked !== feedB.isKinked) {
      // Kinked edge MUST take Mí đơn (+7)
      defaultFemale = feedA.isKinked ? wB : wA;
      defaultMale = feedA.isKinked ? wA : wB;
      autoReason = `Cạnh gãy chuyển vuông trên mặt ${WALL_LABELS[defaultMale]} nhận Mí đơn (+7) tránh vướng máy chạy mí`;
    } else if (feedA.isSlanted !== feedB.isSlanted) {
      // Straight edge takes Mí kép (+31), slanted edge takes Mí đơn (+7)
      defaultFemale = feedA.isSlanted ? wB : wA;
      defaultMale = feedA.isSlanted ? wA : wB;
      autoReason = `Cạnh thẳng mặt ${WALL_LABELS[defaultFemale]} nhận Mí kép (+31), cạnh chéo mặt ${WALL_LABELS[defaultMale]} nhận Mí đơn (+7)`;
    } else if (Math.abs(feedA.skewDeg - feedB.skewDeg) > 12) {
      // Significantly steeper edge is more obstructed -> gets Mí đơn (+7)
      defaultFemale = feedA.skewDeg > feedB.skewDeg ? wB : wA;
      defaultMale = feedA.skewDeg > feedB.skewDeg ? wA : wB;
      autoReason = `Cạnh vát gắt mặt ${WALL_LABELS[defaultMale]} nhận Mí đơn (+7) chống vướng máy chạy mí`;
    } else if (Math.abs(avgA - avgB) > 0.5) {
      // Larger face gets Mí kép (+31), smaller face gets Mí đơn (+7)
      defaultFemale = avgA >= avgB ? wA : wB;
      defaultMale = avgA >= avgB ? wB : wA;
      autoReason = `Mặt lớn hơn (${WALL_LABELS[defaultFemale]}) nhận Mí kép (+31), mặt nhỏ (${WALL_LABELS[defaultMale]}) nhận Mí đơn (+7)`;
    } else {
      // Equal faces -> Top/Bottom carries Mí kép matching straight duct convention
      const aIsHoriz = wA === 'top' || wA === 'bottom';
      defaultFemale = aIsHoriz ? wA : wB;
      defaultMale = aIsHoriz ? wB : wA;
      autoReason = `Hai mặt cân bằng — mặc định mặt ${WALL_LABELS[defaultFemale]} nhận Mí kép (+31)`;
    }

    const ov = config.seamOverrides[cornerId];
    const seamType = ov?.seamType ?? config.globalSeamType;
    const weldOverlapWidth = Math.max(
      7,
      Math.min(25, Math.round(ov?.weldOverlapWidth ?? config.weldOverlapWidth))
    );
    const invert = Boolean(config.swapSeamRoles) !== Boolean(ov?.inverted);
    const femaleWall = invert ? defaultMale : defaultFemale;
    const maleWall = invert ? defaultFemale : defaultMale;
    const isOverridden = Boolean(
      ov && (ov.seamType !== undefined || ov.weldOverlapWidth !== undefined || ov.inverted)
    );

    return {
      cornerId,
      label: CORNER_LABELS[cornerId],
      shortLabel: CORNER_SHORT_LABELS[cornerId],
      seamType,
      weldOverlapWidth,
      femaleWall,
      maleWall,
      isOverridden,
      autoReason,
    };
  });
}

// ---------------------------------------------------------------------------
// 6. Interactive 3D Dragging Smart Snap (Cân & Phẳng mặt + Grid 10/20/50/Tự do)
// ---------------------------------------------------------------------------

/**
 * Snaps raw dragged (offsetX, offsetY) with magnetic priority onto exact canonical positions:
 * - X axis: `0` (Cân ngang), `-(A-C)/2` (Phẳng Trái), `+(A-C)/2` (Phẳng Phải)
 * - Y axis: `0` (Cân đứng), `+(B-D)/2` (Phẳng Trên), `-(B-D)/2` (Phẳng Dưới)
 * Falls back to `dragSnapStep` (10 / 20 / 50 mm, or 1 mm when 0 = Tự do) when outside magnet zone.
 */
export function computeReducerDragSnap(
  rawOffsetX: number,
  rawOffsetY: number,
  config: Pick<ReducerConfig, 'A' | 'B' | 'C' | 'D'>,
  dragSnapStep: 10 | 20 | 50 | 0
): ReducerSnapResult {
  const maxRangeX = Math.max(800, (config.A + config.C) * 1.2);
  const maxRangeY = Math.max(800, (config.B + config.D) * 1.2);
  const clampedX = Math.max(-maxRangeX, Math.min(maxRangeX, rawOffsetX));
  const clampedY = Math.max(-maxRangeY, Math.min(maxRangeY, rawOffsetY));

  const magnetMm = dragSnapStep === 0 ? 12 : Math.max(14, dragSnapStep * 0.72);

  const halfDX = (config.A - config.C) / 2;
  const halfDY = (config.B - config.D) / 2;

  const snapAxis = (
    raw: number,
    halfDiff: number,
    negLabel: string,
    posLabel: string,
    centerLabel: string
  ): { val: number; snapLabel: string | null; isCenter: boolean; flatSide: 'neg' | 'pos' | 'both' | null } => {
    const candidates: { target: number; label: string; isCenter: boolean; flatSide: 'neg' | 'pos' | 'both' | null }[] = [];
    if (Math.abs(halfDiff) <= FLAT_EPS_MM) {
      candidates.push({ target: 0, label: centerLabel, isCenter: true, flatSide: 'both' });
    } else {
      candidates.push(
        { target: 0, label: centerLabel, isCenter: true, flatSide: null },
        { target: -halfDiff, label: negLabel, isCenter: false, flatSide: 'neg' },
        { target: halfDiff, label: posLabel, isCenter: false, flatSide: 'pos' }
      );
    }

    let best: (typeof candidates)[number] | null = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.abs(raw - c.target);
      if (d <= magnetMm && d < bestDist) {
        bestDist = d;
        best = c;
      }
    }

    if (best) {
      return {
        val: Math.round(best.target * 10) / 10,
        snapLabel: best.label,
        isCenter: best.isCenter,
        flatSide: best.flatSide,
      };
    }

    const step = dragSnapStep === 0 ? 1 : dragSnapStep;
    const rounded = Math.round(raw / step) * step;
    // Check if rounded value happens to land right on a canonical target
    const hitCenter = Math.abs(rounded) <= FLAT_EPS_MM;
    const hitNeg = Math.abs(halfDiff) > FLAT_EPS_MM && Math.abs(rounded + halfDiff) <= FLAT_EPS_MM;
    const hitPos = Math.abs(halfDiff) > FLAT_EPS_MM && Math.abs(rounded - halfDiff) <= FLAT_EPS_MM;
    return {
      val: rounded,
      snapLabel: hitNeg ? negLabel : hitPos ? posLabel : hitCenter ? centerLabel : null,
      isCenter: hitCenter,
      flatSide:
        Math.abs(halfDiff) <= FLAT_EPS_MM && hitCenter
          ? 'both'
          : hitNeg
            ? 'neg'
            : hitPos
              ? 'pos'
              : null,
    };
  };

  const sx = snapAxis(clampedX, halfDX, 'Phẳng Trái', 'Phẳng Phải', 'Cân ngang');
  const sy = snapAxis(clampedY, halfDY, 'Phẳng Dưới', 'Phẳng Trên', 'Cân đứng');

  const snappedFlatWalls: WallId[] = [];
  if (sy.flatSide === 'pos' || sy.flatSide === 'both') snappedFlatWalls.push('top');
  if (sy.flatSide === 'neg' || sy.flatSide === 'both') snappedFlatWalls.push('bottom');
  if (sx.flatSide === 'neg' || sx.flatSide === 'both') snappedFlatWalls.push('left');
  if (sx.flatSide === 'pos' || sx.flatSide === 'both') snappedFlatWalls.push('right');

  const cls = classifyReducerForm({
    ...config,
    offsetX: sx.val,
    offsetY: sy.val,
  });

  const fmtSign = (v: number) => `${v > 0 ? '+' : ''}${Number.isInteger(v) ? v : v.toFixed(1)}`;
  const splitTag =
    cls.recommendedSplitMode === '2_piece_UI'
      ? ' • 2 mảnh U'
      : cls.recommendedSplitMode === '3_piece_L'
        ? ' • 3 mảnh L'
        : '';
  const snapPrefix =
    sx.isCenter && sy.isCenter
      ? 'Hít: Cân'
      : snappedFlatWalls.length > 0
        ? `Hít: ${cls.shortLabel}`
        : cls.shortLabel;

  const tooltipText = `${snapPrefix}${splitTag} | ΔX: ${fmtSign(sx.val)} • ΔY: ${fmtSign(sy.val)} mm`;

  return {
    offsetX: sx.val,
    offsetY: sy.val,
    snappedXLabel: sx.snapLabel,
    snappedYLabel: sy.snapLabel,
    snappedFlatWalls,
    snappedConcentricX: sx.isCenter,
    snappedConcentricY: sy.isCenter,
    tooltipText,
  };
}

// ---------------------------------------------------------------------------
// 7. Quick Vietnamese LSX Parser for Square-to-Square Reducers
// ---------------------------------------------------------------------------

export interface ParsedReducerLsx {
  A?: number;
  B?: number;
  C?: number;
  D?: number;
  L?: number;
  offsetX?: number;
  offsetY?: number;
  sheetMaterial?: SheetMaterialType;
  thickness?: SheetThickness;
  c1?: EndConnectionConfig;
  c2?: EndConnectionConfig;
  notes: string[];
}

export function parseReducerLsx(
  raw: string,
  currentMaterial: SheetMaterialType = 'galvanized'
): ParsedReducerLsx {
  const text = raw.trim();
  const notes: string[] = [];
  const res: ParsedReducerLsx = { notes };
  if (!text) return res;

  let mat: SheetMaterialType = currentMaterial;
  if (/\binox\b|sus\s*304|sus\s*201|sus\s*316/i.test(text)) {
    mat = 'inox';
    res.sheetMaterial = 'inox';
    notes.push('Vật liệu: Inox');
  } else if (/tôn|mạ\s*kẽm|toan\s*kẽm/i.test(text)) {
    mat = 'galvanized';
    res.sheetMaterial = 'galvanized';
    notes.push('Vật liệu: Tôn Mạ Kẽm');
  }

  // Strip angle-steel codes (V30x30, V40x40, V50x50, V80x30...) before matching A×B / C×D pairs
  const dimScanText = text.replace(/\bV\d{2,3}\s*[xX×*]\s*\d{2,3}\b/gi, ' ');

  // Match two cross-sections like "600x400 - 400x250" or "600×400 -> 400×250"
  const pairMatches = [...dimScanText.matchAll(/(\d{2,4})\s*[x×*]\s*(\d{2,4})/gi)];
  if (pairMatches.length >= 2) {
    res.A = Math.max(80, Math.min(3000, Number(pairMatches[0][1])));
    res.B = Math.max(80, Math.min(3000, Number(pairMatches[0][2])));
    res.C = Math.max(80, Math.min(3000, Number(pairMatches[1][1])));
    res.D = Math.max(80, Math.min(3000, Number(pairMatches[1][2])));
    notes.push(`Tiết diện: ${res.A}×${res.B} → ${res.C}×${res.D} mm`);
  }

  const lMatch = dimScanText.match(/(?:\bL|\bH)\s*[=:]?\s*(\d{2,4})/i);
  if (lMatch) {
    res.L = Math.max(MIN_BASE_REDUCER_LENGTH_MM, Math.min(3000, Number(lMatch[1])));
    notes.push(`Chiều dài L = ${res.L} mm`);
  }

  const thMatch = text.match(
    /(?:tôn\s*mạ\s*kẽm|tôn\s*kẽm|dày|t\s*=|ton|tôn|inox)\s*[:=]?\s*(\d(?:[.,]\d{1,2})?)/i
  );
  if (thMatch) {
    const val = Number(thMatch[1].replace(',', '.'));
    if (val >= 0.4 && val <= 2.0) {
      res.thickness = normalizeThicknessForMaterial(val as SheetThickness, mat);
      notes.push(`Độ dày: ${res.thickness} mm`);
    }
  }

  // Flat-face keywords
  if (res.A !== undefined && res.B !== undefined && res.C !== undefined && res.D !== undefined) {
    let ox = 0;
    let oy = 0;
    if (/phẳng\s*(?:mặt\s*)?(?:dưới|đáy)/i.test(text)) {
      oy = -(res.B - res.D) / 2;
      notes.push('Dạng: Phẳng mặt Dưới');
    } else if (/phẳng\s*(?:mặt\s*)?(?:trên|nóc)/i.test(text)) {
      oy = (res.B - res.D) / 2;
      notes.push('Dạng: Phẳng mặt Trên');
    }
    if (/phẳng\s*(?:mặt\s*)?trái/i.test(text)) {
      ox = -(res.A - res.C) / 2;
      notes.push('Dạng: Phẳng mặt Trái');
    } else if (/phẳng\s*(?:mặt\s*)?phải/i.test(text)) {
      ox = (res.A - res.C) / 2;
      notes.push('Dạng: Phẳng mặt Phải');
    }
    if (/cân|đồng\s*tâm/i.test(text)) {
      ox = 0;
      oy = 0;
      notes.push('Dạng: Cân (đồng tâm)');
    }
    res.offsetX = ox;
    res.offsetY = oy;
  }

  // End connection quick detection
  if (/bích\s*v\s*trong/i.test(text)) {
    res.c1 = createDefaultEndConnection('bich_v_in');
    res.c2 = createDefaultEndConnection('bich_v_in');
    notes.push('Đầu nối: Bích V trong');
  } else if (/bích\s*v\s*(?:30|40|50|80)?/i.test(text)) {
    const specMatch = text.match(/v\s*(30|40|50|80)/i);
    const spec =
      specMatch?.[1] === '30'
        ? 'V30x30'
        : specMatch?.[1] === '50'
          ? 'V50x50'
          : specMatch?.[1] === '80'
            ? 'V80x30'
            : 'V40x40';
    res.c1 = createDefaultEndConnection('bich_v_out', { bichVSpec: spec });
    res.c2 = createDefaultEndConnection('bich_v_out', { bichVSpec: spec });
    notes.push(`Đầu nối: Bích ${spec} ngoài`);
  } else if (/bích\s*u/i.test(text)) {
    res.c1 = createDefaultEndConnection('bich_u');
    res.c2 = createDefaultEndConnection('bich_u');
    notes.push('Đầu nối: Bích U');
  } else if (/nẹp\s*c/i.test(text)) {
    res.c1 = createDefaultEndConnection('nep_c');
    res.c2 = createDefaultEndConnection('nep_c');
    notes.push('Đầu nối: Nẹp C');
  } else if (/tdc|tdf/i.test(text)) {
    res.c1 = createDefaultEndConnection('tdc_tdf');
    res.c2 = createDefaultEndConnection('tdc_tdf');
    notes.push('Đầu nối: TDC/TDF');
  }

  return res;
}

const REDUCER_ALLOWED_JSON_FEATURE_CATEGORIES: readonly FaceFeatureCategory[] = [
  'hole_collar',
  'inspection_hatch',
  'access_door',
  'threaded_nipple',
  'hanging_lug',
  'tie_rod',
] as const;

const VALID_REDUCER_SPLIT_MODES = new Set<ReducerSplitMode>(['4_piece', '3_piece_L', '2_piece_UI']);

function sanitizeEndSquareTransitions(
  raw: unknown,
  fallback: EndSquareTransitions
): EndSquareTransitions {
  const out: EndSquareTransitions = {
    top: { ...fallback.top },
    bottom: { ...fallback.bottom },
    left: { ...fallback.left },
    right: { ...fallback.right },
  };
  if (!isPlainRecord(raw)) return out;
  for (const w of WALL_ORDER_UI) {
    const cell = raw[w];
    if (!isPlainRecord(cell)) continue;
    const enabled = typeof cell.enabled === 'boolean' ? cell.enabled : out[w].enabled;
    const lengthMm =
      cell.lengthMm === null
        ? null
        : clampFiniteNum(cell.lengthMm, 0, 1500) ?? out[w].lengthMm;
    out[w] = { enabled, lengthMm };
  }
  return out;
}

/**
 * Pure validator & sanitizer for Square-to-Square Reducer JSON imports (P0-6).
 * Rejects non-objects/null/arrays, clamps finite numbers, heals `squareTransitions`,
 * normalizes `c1`/`c2`, and strips disallowed categories (`inner_v_stiffener`, `outer_v_frame`).
 */
export function sanitizeReducerJson(
  rawText: string,
  fallbackConfig: ReducerConfig
): JsonSanitizeResult<ReducerConfig> {
  const parsedRes = parsePlainJsonObject(rawText);
  if (!parsedRes.ok) return parsedRes;
  const obj = parsedRes.obj;
  const warnings: string[] = [];
  const patch: Partial<ReducerConfig> = {};

  const A = clampFiniteNum(obj.A, 80, 3000);
  if (A !== undefined) patch.A = Math.round(A);
  const B = clampFiniteNum(obj.B, 80, 3000);
  if (B !== undefined) patch.B = Math.round(B);
  const C = clampFiniteNum(obj.C, 80, 3000);
  if (C !== undefined) patch.C = Math.round(C);
  const D = clampFiniteNum(obj.D, 80, 3000);
  if (D !== undefined) patch.D = Math.round(D);
  const L = clampFiniteNum(obj.L, MIN_BASE_REDUCER_LENGTH_MM, 3000);
  if (L !== undefined) patch.L = Math.round(L);
  const ox = clampFiniteNum(obj.offsetX, -1500, 1500);
  if (ox !== undefined) patch.offsetX = Math.round(ox * 10) / 10;
  const oy = clampFiniteNum(obj.offsetY, -1500, 1500);
  if (oy !== undefined) patch.offsetY = Math.round(oy * 10) / 10;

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

  if (typeof obj.autoSplit === 'boolean') patch.autoSplit = obj.autoSplit;
  if (typeof obj.splitMode === 'string' && VALID_REDUCER_SPLIT_MODES.has(obj.splitMode as ReducerSplitMode)) {
    patch.splitMode = obj.splitMode as ReducerSplitMode;
  } else if (obj.splitMode !== undefined) {
    warnings.push('Đã bỏ qua kiểu chia mảnh Côn thu không hợp lệ.');
  }

  if (
    obj.globalSeamType === 'pittsburgh' ||
    obj.globalSeamType === 'weld_overlap' ||
    obj.globalSeamType === 'weld_butt'
  ) {
    patch.globalSeamType = obj.globalSeamType;
  }
  const wow = clampFiniteNum(obj.weldOverlapWidth, 7, 25);
  if (wow !== undefined) patch.weldOverlapWidth = wow;
  if (typeof obj.swapSeamRoles === 'boolean') patch.swapSeamRoles = obj.swapSeamRoles;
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

  if (obj.squareTransitions !== undefined) {
    if (isPlainRecord(obj.squareTransitions)) {
      patch.squareTransitions = {
        c1: sanitizeEndSquareTransitions(
          obj.squareTransitions.c1,
          createEmptyEndSquareTransitions()
        ),
        c2: sanitizeEndSquareTransitions(
          obj.squareTransitions.c2,
          createEmptyEndSquareTransitions()
        ),
      };
    } else {
      patch.squareTransitions = {
        c1: createEmptyEndSquareTransitions(),
        c2: createEmptyEndSquareTransitions(),
      };
      warnings.push('Đã đặt lại Mặt chuyển vuông về trạng thái trống do dữ liệu không hợp lệ.');
    }
  }

  if (obj.seamState === 'seamed' || obj.seamState === 'unseamed') patch.seamState = obj.seamState;
  const explode = clampFiniteNum(obj.explode, 0, 100);
  if (explode !== undefined) patch.explode = explode;
  const unfold = clampFiniteNum(obj.unfoldProgress, 0, 100);
  if (unfold !== undefined) patch.unfoldProgress = unfold;
  if (typeof obj.stiffenerRibs === 'boolean') patch.stiffenerRibs = obj.stiffenerRibs;
  if (typeof obj.showFaceLabels === 'boolean') patch.showFaceLabels = obj.showFaceLabels;
  if (obj.materialMode === 'realistic' || obj.materialMode === 'technical') {
    patch.materialMode = obj.materialMode;
  }

  if (obj.faceFeatures !== undefined) {
    const ffRes = sanitizeFaceFeaturesJson(obj.faceFeatures, {
      allowedCategories: REDUCER_ALLOWED_JSON_FEATURE_CATEGORIES,
      productLabel: 'Côn thu vuông - vuông',
    });
    patch.faceFeatures = ffRes.items;
    warnings.push(...ffRes.warnings);
  }

  return { ok: true, patch, warnings };
}

export function getEndSeamStopMm(conn: EndConnectionConfig): number {
  return getSeamNotchDepthIntoBody(conn);
}

export function getEndSeamStop3DMm(conn: EndConnectionConfig): number {
  return getSeamNotchDepthIntoBody(conn);
}

export function getWallSeamAllowance(seam: ReducerCornerSeam, wall: WallId): {
  allowance: number;
  isFemale: boolean;
  label: string;
  shortDim: string;
} {
  const isFemale = seam.femaleWall === wall;
  if (seam.seamType === 'pittsburgh') {
    return isFemale
      ? { allowance: 31, isFemale: true, label: 'Mí kép (+31)', shortDim: '+31' }
      : { allowance: 7, isFemale: false, label: 'Mí đơn (+7)', shortDim: '+7' };
  }
  if (seam.seamType === 'weld_overlap') {
    return isFemale
      ? {
          allowance: seam.weldOverlapWidth,
          isFemale: true,
          label: `Hàn chập (+${seam.weldOverlapWidth})`,
          shortDim: `+${seam.weldOverlapWidth}`,
        }
      : { allowance: 0, isFemale: false, label: 'Hàn chập (+0)', shortDim: '0' };
  }
  return { allowance: 0, isFemale: false, label: 'Hàn đấu đầu (0)', shortDim: '0' };
}

export function formatSeamTypeBadge(seamType: SeamType): string {
  switch (seamType) {
    case 'pittsburgh':
      return 'Mí gò Pittsburgh';
    case 'weld_overlap':
      return 'Hàn chập';
    case 'weld_butt':
      return 'Hàn đấu đầu';
  }
}
