export { CON_THU_VUONG_VUONG_PRODUCT } from './meta';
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
