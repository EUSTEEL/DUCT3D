import type { ProductDefinition } from '../../core/types/product';
import { REDUCER_ALLOWED_FACE_FEATURES } from './reducerFeatureHost';
import { createDefaultReducerConfig } from './rules';

export { ReducerAssembly } from './ReducerAssembly';
export { buildReducerFaceDescriptors } from './faceGeometry';
export { buildReducerFlatPattern } from './flatPattern2D';
export {
  buildUnfoldableReducerRig,
  disposeUnfoldableReducerRig,
  evaluateReducerAccessoryRetract,
  evaluateReducerPieceRuntimePose,
} from './geometry3D';
export {
  buildReducerTieRodPatternBatch,
  createReducerFaceHostAdapter,
  getReducerDefaultTieRodAxis,
  getReducerEndCapBasis,
  getReducerFaceMetrics,
  getReducerTieRodAxisSpanMm,
  getReducerWallRegionBasis,
  getWallPlanarRegions,
  REDUCER_ALLOWED_FACE_FEATURES,
  REDUCER_FOLD_LINE_CLEARANCE_MM,
  solveReducerTieRodGeometry,
  toReducerFeatureBridgeConfig,
} from './reducerFeatureHost';
export {
  buildFormPresetPatch,
  classifyReducerForm,
  computeReducerDragSnap,
  createDefaultReducerConfig,
  createEmptyEndSquareTransitions,
  DEFAULT_REDUCER_CONFIG,
  detectReducerTdcInterference,
  enforceMinReducerLength,
  getEffectiveReducerSplitMode,
  getMinValidLengthInfo,
  getMinValidLengthMm,
  getRequiredFlangeCollarMm,
  MIN_BASE_REDUCER_LENGTH_MM,
  MIN_SLOPED_AXIAL_MM,
  REDUCER_FORM_LABELS,
  REDUCER_PRESETS,
  REDUCER_SPLIT_LABELS,
  resolveReducerPieces,
  resolveReducerSeams,
  resolveWallTransitions,
  sanitizeReducerJson,
  SEAM_NOTCH_SAFETY_GAP_MM,
  SUGGESTED_TDC_TRANSITION_COLLAR_MM,
  TDC_INTERFERENCE_SLOPE_THRESHOLD_DEG,
  type ReducerMinLengthInfo,
  type ReducerTdcInterferenceWarning,
} from './rules';
export type {
  EndSquareTransitions,
  ReducerConfig,
  ReducerCornerSeam,
  ReducerFaceDescriptor,
  ReducerFormClassification,
  ReducerFormKind,
  ReducerPieceTopology,
  ReducerSnapResult,
  ReducerSplitMode,
  ResolvedWallTransition,
  WallSquareTransitionConfig,
} from './types';
export { ReducerBlankAnalysisTab } from './ui/ReducerBlankAnalysisTab';
export { ReducerLsxTab } from './ui/ReducerLsxTab';
export { ReducerParamsTab } from './ui/ReducerParamsTab';
export { ReducerSelectionUI } from './ui/ReducerSelectionUI';

/**
 * Product Registration: Côn thu vuông - vuông (Square-to-Square Rectangular Duct Reducer).
 * Unlocked in Batch 2A (Turn 2A-1 + Turn 2A-2 selective Phase 8 face-features).
 */
export const CON_THU_VUONG_VUONG_PRODUCT: ProductDefinition = {
  id: 'con-thu-vuong-vuong',
  name: 'Côn thu vuông - vuông',
  shortName: 'Côn vuông - vuông',
  group: 'con_thu',
  groupLabel: 'Côn thu',
  description:
    'Côn thu vuông – vuông 5 dạng (Cân, Phẳng 1–2–3 mặt, Lệch), kéo thả 3D tự hít, đủ 9 đầu kết nối, mặt chuyển vuông độc lập, lỗ & cổ trích, phụ kiện gắn mặt, tyren tăng cứng uốn đầu 90°, mở phôi 3D, trải phẳng 2D & xuất DXF.',
  status: 'active',
  capabilities: {
    unfoldSupported: true,
    flatPatternSupported: true,
    dxfSupported: true,
    freeMergeSupported: false,
    flangeDragSupported: true,
    supportedFaceFeatures: REDUCER_ALLOWED_FACE_FEATURES,
  },
  createDefaultConfig: createDefaultReducerConfig,
};
