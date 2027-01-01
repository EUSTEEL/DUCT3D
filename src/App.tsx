import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Move, PanelLeftOpen, RotateCcw, Sliders, Undo2, X } from 'lucide-react';
import {
  buildFreeMergePresetEdges,
  FOLD_EDGE_DEFS,
  getDefaultEdgeStatesForSplitMode,
  validateSetEdgeToBend,
  type FreeMergePresetId,
} from './core/foldGraph/foldGraph';
import {
  CORNER_SHORT_LABELS,
  DEFAULT_DUCT_CONFIG,
  END_LABELS,
  evaluateSplitForConfig,
  normalizeThicknessForMaterial,
} from './core/rules/ductRules';
import { createDefaultEndConnection } from './core/rules/endConnectionRules';
import {
  DEFAULT_WORKSHOP_SETTINGS,
  loadWorkshopSettings,
  saveWorkshopSettings,
} from './core/rules/workshopSettings';
import { DuctScene, type CameraCommand } from './core/scene/DuctScene';
import type {
  CameraPreset,
  ContextMenuState,
  CornerId,
  DuctConfig,
  EdgeJoinMode,
  EndConnectionConfig,
  FaceId,
  FoldEdgeId,
  FreeMergeNotice,
  SeamType,
  SelectionTarget,
  SheetMaterialType,
  SidebarTab,
  SplitMode,
  ViewportMode,
  WallId,
  WorkshopSettings,
} from './core/types/duct';
import { LeftSidebar } from './core/ui/LeftSidebar';
import { SelectionContextUI } from './core/ui/SelectionContextUI';
import { TopToolbar } from './core/ui/TopToolbar';
import { ViewportOverlays } from './core/ui/ViewportOverlays';
import { WorkshopSettingsModal } from './core/ui/WorkshopSettingsModal';
import {
  computeDraggedFeaturePatch,
  createDefaultFaceFeature,
  FaceFeatureInspector,
  FEATURE_DRAG_SNAP_STEPS,
  formatFeaturePillLabel,
  getFeatureCategory,
  resolveFaceFeature,
  type CreationFeatureKind,
  type FaceFeatureCategory,
  type FaceFeatureItem,
  type FeatureDragSnapStep,
} from './addons/face-features';
import { buildReducerFlatPattern } from './products/con-thu-vuong-vuong/flatPattern2D';
import { CON_THU_VUONG_VUONG_PRODUCT } from './products/con-thu-vuong-vuong/meta';
import {
  createReducerFaceHostAdapter,
  REDUCER_ALLOWED_FACE_FEATURES,
  toReducerFeatureBridgeConfig,
} from './products/con-thu-vuong-vuong/reducerFeatureHost';
import {
  createDefaultReducerConfig,
  enforceMinReducerLength,
  REDUCER_SPLIT_LABELS,
  resolveReducerPieces,
} from './products/con-thu-vuong-vuong/rules';
import type { ReducerConfig } from './products/con-thu-vuong-vuong/types';
import {
  BlankAnalysisTab,
  buildStraightDuctFlatPattern,
  DuctAssembly,
  LsxTab,
  ParamsTab,
} from './products/ong-vuong-thang';
import {
  DEFAULT_PRODUCT_ID,
  getProductById,
  PRODUCT_GROUPS,
  PRODUCT_REGISTRY,
} from './products/registry';

const FlatPattern2DViewer = lazy(() =>
  import('./core/ui/FlatPattern2DViewer').then((m) => ({ default: m.FlatPattern2DViewer }))
);
const ReducerAssembly = lazy(() =>
  import('./products/con-thu-vuong-vuong/ReducerAssembly').then((m) => ({
    default: m.ReducerAssembly,
  }))
);
const ReducerParamsTab = lazy(() =>
  import('./products/con-thu-vuong-vuong/ui/ReducerParamsTab').then((m) => ({
    default: m.ReducerParamsTab,
  }))
);
const ReducerLsxTab = lazy(() =>
  import('./products/con-thu-vuong-vuong/ui/ReducerLsxTab').then((m) => ({
    default: m.ReducerLsxTab,
  }))
);
const ReducerBlankAnalysisTab = lazy(() =>
  import('./products/con-thu-vuong-vuong/ui/ReducerBlankAnalysisTab').then((m) => ({
    default: m.ReducerBlankAnalysisTab,
  }))
);
const ReducerSelectionUI = lazy(() =>
  import('./products/con-thu-vuong-vuong/ui/ReducerSelectionUI').then((m) => ({
    default: m.ReducerSelectionUI,
  }))
);

function createFreshStraightDuctConfig(): DuctConfig {
  return {
    ...DEFAULT_DUCT_CONFIG,
    c1: createDefaultEndConnection(DEFAULT_DUCT_CONFIG.c1.type),
    c2: createDefaultEndConnection(DEFAULT_DUCT_CONFIG.c2.type),
    seamOverrides: {},
    customEdgeStates: {},
    faceFeatures: [],
  };
}

export function App() {
  const [activeProductId, setActiveProductId] = useState<string>(DEFAULT_PRODUCT_ID);
  const [config, setConfig] = useState<DuctConfig>(() => createFreshStraightDuctConfig());
  const [reducerConfig, setReducerConfig] = useState<ReducerConfig>(() =>
    createDefaultReducerConfig()
  );
  const [workshopSettings, setWorkshopSettings] = useState<WorkshopSettings>(() =>
    loadWorkshopSettings()
  );
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('params');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [viewportMode, setViewportMode] = useState<ViewportMode>('3d');
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [freeMergeNotice, setFreeMergeNotice] = useState<FreeMergeNotice | null>(null);
  const [flangeDragEnabled, setFlangeDragEnabled] = useState<boolean>(false);
  const [flangeDragLockNotice, setFlangeDragLockNotice] = useState<boolean>(false);
  const flangeDragLockTimerRef = useRef<number | null>(null);
  const [dragSnapStep, setDragSnapStep] = useState<FeatureDragSnapStep>(10);
  const [focusPartRequest, setFocusPartRequest] = useState<{ partCode: string; seq: number } | null>(
    null
  );
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    preset: 'iso',
    seq: 0,
  });

  const configRef = useRef<DuctConfig>(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const reducerConfigRef = useRef<ReducerConfig>(reducerConfig);
  useEffect(() => {
    reducerConfigRef.current = reducerConfig;
  }, [reducerConfig]);

  const selectionRef = useRef<SelectionTarget>(selection);
  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  const drag2DRef = useRef<{
    featureId: string;
    startItem: FaceFeatureItem;
    startCenterX: number;
    startCenterZ: number;
    lastKey: string;
  } | null>(null);

  const activeProduct = useMemo(() => getProductById(activeProductId), [activeProductId]);
  const isReducer = activeProduct.id === CON_THU_VUONG_VUONG_PRODUCT.id;

  const triggerFlangeDragLockNotice = useCallback(() => {
    setFlangeDragLockNotice(true);
    if (flangeDragLockTimerRef.current !== null) {
      window.clearTimeout(flangeDragLockTimerRef.current);
    }
    flangeDragLockTimerRef.current = window.setTimeout(() => {
      setFlangeDragLockNotice(false);
      flangeDragLockTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (flangeDragLockTimerRef.current !== null) {
        window.clearTimeout(flangeDragLockTimerRef.current);
      }
    };
  }, []);

  const handleSelectProduct = useCallback((productId: string) => {
    const nextProduct = getProductById(productId);
    if (nextProduct.status !== 'active') return;
    setActiveProductId(nextProduct.id);
    setFlangeDragEnabled(false);
    setFlangeDragLockNotice(false);
    setSelection(null);
    setInspectorOpen(false);
    setContextMenu(null);
    setFreeMergeNotice(null);
    setCameraCommand((prev) => ({ preset: 'iso', seq: prev.seq + 1 }));
    if (!nextProduct.capabilities.flatPatternSupported) {
      setViewportMode('3d');
    }
  }, []);

  /**
   * Shared system-wide `Về mặc định` reset handler (wired via core ProductDefinition + ViewportOverlays):
   * Resets all active product parameters, cleans faceFeatures, turns off flange drag, zeroes explode/unfold,
   * clears selection, closes floating inspectors/menus, and restores standard ISO camera view.
   */
  const handleResetActiveProductToDefault = useCallback(() => {
    if (activeProduct.id === CON_THU_VUONG_VUONG_PRODUCT.id) {
      const fresh = activeProduct.createDefaultConfig
        ? (activeProduct.createDefaultConfig() as ReducerConfig)
        : createDefaultReducerConfig();
      setReducerConfig(fresh);
    } else {
      setConfig(createFreshStraightDuctConfig());
    }
    setFlangeDragEnabled(false);
    setFlangeDragLockNotice(false);
    setSelection(null);
    setInspectorOpen(false);
    setContextMenu(null);
    setFreeMergeNotice(null);
    setCameraCommand((prev) => ({ preset: 'iso', seq: prev.seq + 1 }));
  }, [activeProduct]);

  // Persist Workshop Settings to localStorage automatically
  useEffect(() => {
    saveWorkshopSettings(workshopSettings);
  }, [workshopSettings]);

  // P1-7: Build 2D FlatPatternDocument ONLY for the active product AND ONLY when structural fields change
  // (ZERO 2D rebuilds while sliding 3D explode / unfoldProgress or toggling seamState / materialMode / showFaceLabels!)
  const straightStructural2D = useMemo<DuctConfig>(
    () => ({
      ...DEFAULT_DUCT_CONFIG,
      W: config.W,
      H: config.H,
      L: config.L,
      sheetMaterial: config.sheetMaterial,
      thickness: config.thickness,
      autoSplit: config.autoSplit,
      splitMode: config.splitMode,
      freeMergeMode: config.freeMergeMode,
      customEdgeStates: config.customEdgeStates,
      globalSeamType: config.globalSeamType,
      weldOverlapWidth: config.weldOverlapWidth,
      swapSeamRoles: config.swapSeamRoles,
      seamOverrides: config.seamOverrides,
      c1: config.c1,
      c2: config.c2,
      stiffenerRibs: config.stiffenerRibs,
      faceFeatures: config.faceFeatures,
    }),
    [
      config.W,
      config.H,
      config.L,
      config.sheetMaterial,
      config.thickness,
      config.autoSplit,
      config.splitMode,
      config.freeMergeMode,
      config.customEdgeStates,
      config.globalSeamType,
      config.weldOverlapWidth,
      config.swapSeamRoles,
      config.seamOverrides,
      config.c1,
      config.c2,
      config.stiffenerRibs,
      config.faceFeatures,
    ]
  );

  const reducerStructural2D = useMemo<ReducerConfig>(
    () => ({
      A: reducerConfig.A,
      B: reducerConfig.B,
      C: reducerConfig.C,
      D: reducerConfig.D,
      L: reducerConfig.L,
      offsetX: reducerConfig.offsetX,
      offsetY: reducerConfig.offsetY,
      sheetMaterial: reducerConfig.sheetMaterial,
      thickness: reducerConfig.thickness,
      autoSplit: reducerConfig.autoSplit,
      splitMode: reducerConfig.splitMode,
      globalSeamType: reducerConfig.globalSeamType,
      weldOverlapWidth: reducerConfig.weldOverlapWidth,
      swapSeamRoles: reducerConfig.swapSeamRoles,
      seamOverrides: reducerConfig.seamOverrides,
      c1: reducerConfig.c1,
      c2: reducerConfig.c2,
      squareTransitions: reducerConfig.squareTransitions,
      stiffenerRibs: reducerConfig.stiffenerRibs,
      faceFeatures: reducerConfig.faceFeatures,
      explode: 0,
      unfoldProgress: 0,
      seamState: 'seamed',
      materialMode: 'realistic',
      showFaceLabels: true,
    }),
    [
      reducerConfig.A,
      reducerConfig.B,
      reducerConfig.C,
      reducerConfig.D,
      reducerConfig.L,
      reducerConfig.offsetX,
      reducerConfig.offsetY,
      reducerConfig.sheetMaterial,
      reducerConfig.thickness,
      reducerConfig.autoSplit,
      reducerConfig.splitMode,
      reducerConfig.globalSeamType,
      reducerConfig.weldOverlapWidth,
      reducerConfig.swapSeamRoles,
      reducerConfig.seamOverrides,
      reducerConfig.c1,
      reducerConfig.c2,
      reducerConfig.squareTransitions,
      reducerConfig.stiffenerRibs,
      reducerConfig.faceFeatures,
    ]
  );

  const flatPatternDoc = useMemo(
    () =>
      isReducer
        ? buildReducerFlatPattern(reducerStructural2D, workshopSettings)
        : buildStraightDuctFlatPattern(straightStructural2D, workshopSettings),
    [isReducer, reducerStructural2D, straightStructural2D, workshopSettings]
  );

  // Reducer-specific state callbacks (100% isolated from straight duct state; auto-enforces dynamic L_min)
  const handlePatchReducerConfig = useCallback((patch: Partial<ReducerConfig>) => {
    setReducerConfig((prev) => enforceMinReducerLength({ ...prev, ...patch }));
  }, []);

  const handleReducerSheetMaterialChange = useCallback((material: SheetMaterialType) => {
    setReducerConfig((prev) => ({
      ...prev,
      sheetMaterial: material,
      thickness: normalizeThicknessForMaterial(prev.thickness, material),
    }));
  }, []);

  const handleUpdateReducerEndConnection = useCallback(
    (end: 'c1' | 'c2', patch: Partial<EndConnectionConfig>) => {
      setReducerConfig((prev) =>
        enforceMinReducerLength({
          ...prev,
          [end]: { ...prev[end], ...patch },
        })
      );
    },
    []
  );

  const handleApplyReducerEndToBoth = useCallback((sourceEnd: 'c1' | 'c2') => {
    setReducerConfig((prev) => {
      const src = prev[sourceEnd];
      const cloned: EndConnectionConfig = {
        ...src,
        beChanEdges: { ...src.beChanEdges },
        endCapEdgeSeams: { ...src.endCapEdgeSeams },
      };
      return enforceMinReducerLength({
        ...prev,
        c1: sourceEnd === 'c1' ? prev.c1 : cloned,
        c2: sourceEnd === 'c2' ? prev.c2 : cloned,
      });
    });
  }, []);

  const handleCopyReducerC1ToC2 = useCallback(() => {
    handleApplyReducerEndToBoth('c1');
  }, [handleApplyReducerEndToBoth]);

  const handleUpdateReducerWallTransition = useCallback(
    (
      endKey: 'c1' | 'c2',
      wall: WallId,
      patch: { enabled?: boolean; lengthMm?: number | null }
    ) => {
      setReducerConfig((prev) =>
        enforceMinReducerLength({
          ...prev,
          squareTransitions: {
            ...prev.squareTransitions,
            [endKey]: {
              ...prev.squareTransitions[endKey],
              [wall]: {
                ...prev.squareTransitions[endKey][wall],
                ...patch,
              },
            },
          },
        })
      );
    },
    []
  );

  const handleUpdateReducerCornerSeam = useCallback(
    (
      cornerId: CornerId,
      patch: { seamType?: SeamType; weldOverlapWidth?: number; inverted?: boolean }
    ) => {
      setReducerConfig((prev) => ({
        ...prev,
        seamOverrides: {
          ...prev.seamOverrides,
          [cornerId]: {
            ...prev.seamOverrides[cornerId],
            ...patch,
          },
        },
      }));
    },
    []
  );

  const handleResetReducerCornerOverrides = useCallback(() => {
    setReducerConfig((prev) => ({ ...prev, seamOverrides: {} }));
  }, []);

  const handleSwapReducerSeams = useCallback(() => {
    setReducerConfig((prev) => ({ ...prev, swapSeamRoles: !prev.swapSeamRoles }));
  }, []);

  const handleDragReducerEndOffset = useCallback((offsetX: number, offsetY: number) => {
    setReducerConfig((prev) => enforceMinReducerLength({ ...prev, offsetX, offsetY }));
  }, []);

  // Turn 2A-2: Selective Phase 8 Face Features CRUD & 2D drag handlers for Côn thu vuông - vuông
  const handleAddReducerFaceFeature = useCallback(
    (face: FaceId, kind: CreationFeatureKind = 'round') => {
      if (!REDUCER_ALLOWED_FACE_FEATURES.includes(kind)) return;
      const cur = reducerConfigRef.current;
      const bridge = toReducerFeatureBridgeConfig(cur);
      const host = createReducerFaceHostAdapter(cur);
      const created = createDefaultFaceFeature(
        face,
        bridge.W,
        bridge.H,
        bridge.L,
        kind,
        bridge,
        host
      );
      setReducerConfig((prev) => ({
        ...prev,
        faceFeatures: [...(prev.faceFeatures ?? []), created],
      }));
      setContextMenu(null);
      setSelection({ kind: 'feature', featureId: created.id });
      setInspectorOpen(true);
    },
    []
  );

  const handleAddReducerFaceFeatureBatch = useCallback(
    (items: FaceFeatureItem[], replaceFeatureId?: string) => {
      if (items.length === 0) return;
      setReducerConfig((prev) => {
        const existing = (prev.faceFeatures ?? []).filter((f) => f.id !== replaceFeatureId);
        return {
          ...prev,
          faceFeatures: [...existing, ...items],
        };
      });
      setContextMenu(null);
      setSelection({ kind: 'feature', featureId: items[0].id });
      setInspectorOpen(true);
    },
    []
  );

  const handleUpdateReducerFaceFeature = useCallback(
    (featureId: string, patch: Partial<FaceFeatureItem>) => {
      setReducerConfig((prev) => ({
        ...prev,
        faceFeatures: (prev.faceFeatures ?? []).map((f) =>
          f.id === featureId ? { ...f, ...patch } : f
        ),
      }));
    },
    []
  );

  const handleReplaceReducerCategoryFeatures = useCallback(
    (category: FaceFeatureCategory, items: FaceFeatureItem[]) => {
      if (items.length === 0) return;
      setReducerConfig((prev) => {
        const kept = (prev.faceFeatures ?? []).filter((f) => getFeatureCategory(f) !== category);
        return {
          ...prev,
          faceFeatures: [...kept, ...items],
        };
      });
      setContextMenu(null);
      setSelection({ kind: 'feature', featureId: items[0].id });
      setInspectorOpen(true);
    },
    []
  );

  const handleUpdateReducerCategoryFeatures = useCallback(
    (category: FaceFeatureCategory, patch: Partial<FaceFeatureItem>) => {
      setReducerConfig((prev) => ({
        ...prev,
        faceFeatures: (prev.faceFeatures ?? []).map((f) =>
          getFeatureCategory(f) === category ? { ...f, ...patch } : f
        ),
      }));
    },
    []
  );

  const handleDeleteReducerFaceFeature = useCallback((featureId: string) => {
    setReducerConfig((prev) => ({
      ...prev,
      faceFeatures: (prev.faceFeatures ?? []).filter((f) => f.id !== featureId),
    }));
    const curSel = selectionRef.current;
    if (curSel?.kind === 'feature' && curSel.featureId === featureId) {
      setSelection(null);
      setInspectorOpen(false);
    }
    setContextMenu(null);
  }, []);

  const handleClearAllReducerFaceFeatures = useCallback(() => {
    setReducerConfig((prev) => ({
      ...prev,
      faceFeatures: [],
    }));
    if (selectionRef.current?.kind === 'feature') {
      setSelection(null);
      setInspectorOpen(false);
    }
    setContextMenu(null);
  }, []);

  const handleDragReducerFeature2D = useCallback(
    (
      featureId: string,
      deltaLocalXMm: number,
      deltaLocalZMm: number,
      phase: 'start' | 'move' | 'end'
    ): string | null => {
      if (phase === 'end') {
        drag2DRef.current = null;
        return null;
      }
      const cur = reducerConfigRef.current;
      const bridge = toReducerFeatureBridgeConfig(cur);
      const host = createReducerFaceHostAdapter(cur);
      if (phase === 'start') {
        const startItem = cur.faceFeatures?.find((f) => f.id === featureId);
        if (!startItem) {
          drag2DRef.current = null;
          return null;
        }
        const startRes = resolveFaceFeature(startItem, bridge, cur.faceFeatures ?? [], host);
        drag2DRef.current = {
          featureId,
          startItem,
          startCenterX: startRes.centerX,
          startCenterZ: startRes.centerZ,
          lastKey: '',
        };
        return null;
      }

      const snap = drag2DRef.current;
      if (!snap || snap.featureId !== featureId) return null;
      const liveItem =
        cur.faceFeatures?.find((f) => f.id === featureId) ?? snap.startItem;
      const dragRes = computeDraggedFeaturePatch(
        liveItem,
        bridge,
        snap.startCenterX + deltaLocalXMm,
        snap.startCenterZ + deltaLocalZMm,
        dragSnapStep,
        host
      );
      const key = `${dragRes.margin1A}:${dragRes.margin2A}`;
      if (dragRes.changed && key !== snap.lastKey) {
        snap.lastKey = key;
        handleUpdateReducerFaceFeature(featureId, dragRes.patch);
      }
      return dragRes.tooltipText;
    },
    [dragSnapStep, handleUpdateReducerFaceFeature]
  );

  // DuctScene / TopToolbar / ViewportOverlays bridge config when Côn thu vuông - vuông is active
  const reducerSceneBridgeConfig = useMemo<DuctConfig>(
    () => ({
      ...DEFAULT_DUCT_CONFIG,
      W: Math.max(reducerConfig.A, reducerConfig.C) + Math.abs(reducerConfig.offsetX),
      H: Math.max(reducerConfig.B, reducerConfig.D) + Math.abs(reducerConfig.offsetY),
      L: reducerConfig.L,
      sheetMaterial: reducerConfig.sheetMaterial,
      thickness: reducerConfig.thickness,
      splitMode: '4_piece',
      freeMergeMode: false,
      c1: reducerConfig.c1,
      c2: reducerConfig.c2,
      seamState: reducerConfig.seamState,
      explode: reducerConfig.explode,
      unfoldProgress: reducerConfig.unfoldProgress,
      stiffenerRibs: reducerConfig.stiffenerRibs,
      showFaceLabels: reducerConfig.showFaceLabels,
      materialMode: reducerConfig.materialMode,
      faceFeatures: reducerConfig.faceFeatures ?? [],
    }),
    [reducerConfig]
  );

  const reducerMeta = useMemo(
    () => resolveReducerPieces(reducerStructural2D),
    [reducerStructural2D]
  );

  const handleToolbarPatch = useCallback(
    (patch: Partial<DuctConfig>) => {
      if (isReducer) {
        const rPatch: Partial<ReducerConfig> = {};
        if (patch.materialMode !== undefined) rPatch.materialMode = patch.materialMode;
        if (patch.seamState !== undefined) rPatch.seamState = patch.seamState;
        if (patch.explode !== undefined) rPatch.explode = patch.explode;
        if (patch.unfoldProgress !== undefined) rPatch.unfoldProgress = patch.unfoldProgress;
        if (patch.showFaceLabels !== undefined) rPatch.showFaceLabels = patch.showFaceLabels;
        if (patch.stiffenerRibs !== undefined) rPatch.stiffenerRibs = patch.stiffenerRibs;
        if (Object.keys(rPatch).length > 0) {
          setReducerConfig((prev) => ({ ...prev, ...rPatch }));
        }
        return;
      }
      if (patch.freeMergeMode === false) {
        setFreeMergeNotice(null);
      }
      setConfig((prev) => ({ ...prev, ...patch }));
    },
    [isReducer]
  );

  const handleWorkshopSettingsChange = useCallback((nextSettings: WorkshopSettings) => {
    setWorkshopSettings(nextSettings);
    setConfig((prev) => {
      if (!prev.autoSplit || prev.freeMergeMode) return prev;
      const rec = evaluateSplitForConfig(
        prev.W,
        prev.H,
        prev.L,
        prev.sheetMaterial,
        prev.c1,
        prev.c2,
        nextSettings
      );
      if (rec.recommended !== prev.splitMode) {
        return { ...prev, splitMode: rec.recommended, seamOverrides: {} };
      }
      return prev;
    });
  }, []);

  const handleResetWorkshopSettings = useCallback(() => {
    handleWorkshopSettingsChange({ ...DEFAULT_WORKSHOP_SETTINGS });
  }, [handleWorkshopSettingsChange]);

  const handlePatchConfig = useCallback((patch: Partial<DuctConfig>) => {
    if (patch.freeMergeMode === false) {
      setFreeMergeNotice(null);
    }
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleDimensionChange = useCallback(
    (dim: 'W' | 'H' | 'L', value: number) => {
      setConfig((prev) => {
        const next = { ...prev, [dim]: value };
        if (next.autoSplit && !next.freeMergeMode) {
          const rec = evaluateSplitForConfig(
            next.W,
            next.H,
            next.L,
            next.sheetMaterial,
            next.c1,
            next.c2,
            workshopSettings
          );
          if (rec.recommended !== next.splitMode) {
            next.splitMode = rec.recommended;
            next.seamOverrides = {};
          }
        }
        return next;
      });
    },
    [workshopSettings]
  );

  const handleSheetMaterialChange = useCallback(
    (material: SheetMaterialType) => {
      setConfig((prev) => {
        const nextThickness = normalizeThicknessForMaterial(prev.thickness, material);
        const next: DuctConfig = {
          ...prev,
          sheetMaterial: material,
          thickness: nextThickness,
        };
        if (next.autoSplit && !next.freeMergeMode) {
          const rec = evaluateSplitForConfig(
            next.W,
            next.H,
            next.L,
            material,
            next.c1,
            next.c2,
            workshopSettings
          );
          if (rec.recommended !== next.splitMode) {
            next.splitMode = rec.recommended;
            next.seamOverrides = {};
          }
        }
        return next;
      });
    },
    [workshopSettings]
  );

  const handleUpdateEndConnection = useCallback(
    (end: 'c1' | 'c2', patch: Partial<EndConnectionConfig>) => {
      setFreeMergeNotice(null);
      setConfig((prev) => {
        const next: DuctConfig = {
          ...prev,
          [end]: {
            ...prev[end],
            ...patch,
          },
        };
        if (next.autoSplit && !next.freeMergeMode) {
          const rec = evaluateSplitForConfig(
            next.W,
            next.H,
            next.L,
            next.sheetMaterial,
            next.c1,
            next.c2,
            workshopSettings
          );
          if (rec.recommended !== next.splitMode) {
            next.splitMode = rec.recommended;
            next.seamOverrides = {};
          }
        }
        return next;
      });
    },
    [workshopSettings]
  );

  const handleApplyEndToBoth = useCallback(
    (sourceEnd: 'c1' | 'c2') => {
      setFreeMergeNotice(null);
      setConfig((prev) => {
        const src = prev[sourceEnd];
        const cloned: EndConnectionConfig = {
          ...src,
          beChanEdges: { ...src.beChanEdges },
          endCapEdgeSeams: { ...src.endCapEdgeSeams },
        };
        const next: DuctConfig = {
          ...prev,
          c1: sourceEnd === 'c1' ? prev.c1 : cloned,
          c2: sourceEnd === 'c2' ? prev.c2 : cloned,
        };
        if (next.autoSplit && !next.freeMergeMode) {
          const rec = evaluateSplitForConfig(
            next.W,
            next.H,
            next.L,
            next.sheetMaterial,
            next.c1,
            next.c2,
            workshopSettings
          );
          if (rec.recommended !== next.splitMode) {
            next.splitMode = rec.recommended;
            next.seamOverrides = {};
          }
        }
        return next;
      });
    },
    [workshopSettings]
  );

  const handleCopyC1ToC2 = useCallback(() => {
    handleApplyEndToBoth('c1');
  }, [handleApplyEndToBoth]);

  const handleSelectSplitMode = useCallback(
    (mode: SplitMode) => {
      setSelection(null);
      setInspectorOpen(false);
      setContextMenu(null);
      setFreeMergeNotice(null);
      setConfig((prev) => {
        const rec = evaluateSplitForConfig(
          prev.W,
          prev.H,
          prev.L,
          prev.sheetMaterial,
          prev.c1,
          prev.c2,
          workshopSettings
        );
        return {
          ...prev,
          splitMode: mode,
          autoSplit: mode === rec.recommended,
          freeMergeMode: false,
          customEdgeStates: {},
          seamOverrides: {},
        };
      });
    },
    [workshopSettings]
  );

  const handleToggleAutoSplit = useCallback(() => {
    setFreeMergeNotice(null);
    setConfig((prev) => {
      const nextAuto = !(prev.autoSplit && !prev.freeMergeMode);
      if (nextAuto) {
        const rec = evaluateSplitForConfig(
          prev.W,
          prev.H,
          prev.L,
          prev.sheetMaterial,
          prev.c1,
          prev.c2,
          workshopSettings
        );
        return {
          ...prev,
          autoSplit: true,
          freeMergeMode: false,
          customEdgeStates: {},
          splitMode: rec.recommended,
          seamOverrides: {},
        };
      }
      return { ...prev, autoSplit: false };
    });
  }, [workshopSettings]);

  const handleToggleFreeMergeMode = useCallback(() => {
    setFreeMergeNotice(null);
    setConfig((prev) => {
      if (prev.freeMergeMode) {
        return { ...prev, freeMergeMode: false };
      }
      return {
        ...prev,
        freeMergeMode: true,
        autoSplit: false,
        customEdgeStates: getDefaultEdgeStatesForSplitMode(prev.splitMode),
      };
    });
  }, []);

  const handleSetEdgeMode = useCallback((edgeId: FoldEdgeId, nextMode: EdgeJoinMode) => {
    const cur = configRef.current;
    const baseStates = cur.freeMergeMode
      ? { ...cur.customEdgeStates }
      : getDefaultEdgeStatesForSplitMode(cur.splitMode);
    const testCfg: DuctConfig = {
      ...cur,
      freeMergeMode: true,
      autoSplit: false,
      customEdgeStates: baseStates,
    };
    if (nextMode === 'bend') {
      const check = validateSetEdgeToBend(testCfg, edgeId);
      if (!check.allowed && check.wouldFormCycle && check.suggestedSplitEdgeId) {
        const splitId = check.suggestedSplitEdgeId;
        const edgeShort = FOLD_EDGE_DEFS[edgeId].shortLabel;
        const splitShort = FOLD_EDGE_DEFS[splitId].shortLabel;
        const loopTxt = check.cycleFaceLabels?.length
          ? ` (vòng ${check.cycleFaceLabels.join(' – ')})`
          : '';
        setConfig({
          ...testCfg,
          customEdgeStates: {
            ...baseStates,
            [splitId]: 'seam',
            [edgeId]: 'bend',
          },
        });
        setFreeMergeNotice({
          message: `Đã gộp ${edgeShort} — tự mở mí ${splitShort} để giữ tấm trải phẳng${loopTxt}`,
          targetEdgeId: edgeId,
          appliedSplitEdgeId: splitId,
          alternativeSplitEdges: check.breakableCycleEdges,
          baseEdgeStates: baseStates,
          prevFreeMergeMode: cur.freeMergeMode,
        });
        return;
      }
      if (!check.allowed) {
        return;
      }
    }
    setFreeMergeNotice(null);
    setConfig({
      ...testCfg,
      customEdgeStates: {
        ...baseStates,
        [edgeId]: nextMode,
      },
    });
  }, []);

  const handleSwapEdgeMerge = useCallback(
    (mergeEdgeId: FoldEdgeId, splitEdgeId: FoldEdgeId) => {
      const cur = configRef.current;
      const baseStates = cur.freeMergeMode
        ? { ...cur.customEdgeStates }
        : getDefaultEdgeStatesForSplitMode(cur.splitMode);
      setFreeMergeNotice(null);
      setConfig({
        ...cur,
        freeMergeMode: true,
        autoSplit: false,
        customEdgeStates: {
          ...baseStates,
          [splitEdgeId]: 'seam',
          [mergeEdgeId]: 'bend',
        },
      });
    },
    []
  );

  const handleSwitchAutoSplitEdge = useCallback(
    (altSplitEdgeId: FoldEdgeId) => {
      if (!freeMergeNotice) return;
      const { targetEdgeId, baseEdgeStates, alternativeSplitEdges, prevFreeMergeMode } =
        freeMergeNotice;
      const edgeShort = FOLD_EDGE_DEFS[targetEdgeId].shortLabel;
      const splitShort = FOLD_EDGE_DEFS[altSplitEdgeId].shortLabel;
      setConfig((prev) => ({
        ...prev,
        freeMergeMode: true,
        autoSplit: false,
        customEdgeStates: {
          ...baseEdgeStates,
          [altSplitEdgeId]: 'seam',
          [targetEdgeId]: 'bend',
        },
      }));
      setFreeMergeNotice({
        message: `Đã gộp ${edgeShort} — đang mở mí ${splitShort} để trải phẳng`,
        targetEdgeId,
        appliedSplitEdgeId: altSplitEdgeId,
        alternativeSplitEdges,
        baseEdgeStates,
        prevFreeMergeMode,
      });
    },
    [freeMergeNotice]
  );

  const handleUndoAutoSplit = useCallback(() => {
    if (!freeMergeNotice) return;
    const { baseEdgeStates, prevFreeMergeMode } = freeMergeNotice;
    setConfig((prev) => ({
      ...prev,
      freeMergeMode: prevFreeMergeMode,
      customEdgeStates: { ...baseEdgeStates },
    }));
    setFreeMergeNotice(null);
  }, [freeMergeNotice]);

  const handleApplyFreeMergePreset = useCallback((preset: FreeMergePresetId) => {
    setFreeMergeNotice(null);
    setConfig((prev) => ({
      ...prev,
      freeMergeMode: true,
      autoSplit: false,
      customEdgeStates: buildFreeMergePresetEdges(prev, preset),
    }));
  }, []);

  const handleSwapSeams = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      swapSeamRoles: !prev.swapSeamRoles,
    }));
  }, []);

  const handleUpdateCornerSeam = useCallback(
    (
      cornerId: CornerId,
      patch: { seamType?: SeamType; weldOverlapWidth?: number; inverted?: boolean }
    ) => {
      setConfig((prev) => ({
        ...prev,
        seamOverrides: {
          ...prev.seamOverrides,
          [cornerId]: {
            ...prev.seamOverrides[cornerId],
            ...patch,
          },
        },
      }));
    },
    []
  );

  const handleResetCornerOverrides = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      seamOverrides: {},
    }));
  }, []);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    setCameraCommand((prev) => ({ preset, seq: prev.seq + 1 }));
  }, []);

  const handleFocusPiece = useCallback((partCode: string) => {
    setFocusPartRequest((prev) => ({ partCode, seq: (prev?.seq ?? 0) + 1 }));
    setCameraCommand((prev) => ({ preset: 'focus_part', focusPartCode: partCode, seq: prev.seq + 1 }));
  }, []);

  const handleOpenContextMenu = useCallback(
    (x: number, y: number, target: NonNullable<SelectionTarget>) => {
      setContextMenu({ x, y, target });
    },
    []
  );

  // Single-click ONLY highlights target; never auto-opens Floating Inspector
  const handleSelectTarget = useCallback((target: SelectionTarget) => {
    setContextMenu(null);
    setSelection(target);
    if (target === null) {
      setInspectorOpen(false);
    }
  }, []);

  // Double-click, Context Menu action, or sidebar C1/C2 card explicitly opens Floating Inspector
  const handleOpenInspector = useCallback((target: NonNullable<SelectionTarget>) => {
    setContextMenu(null);
    setSelection(target);
    setInspectorOpen(true);
  }, []);

  const handleCloseInspector = useCallback(() => {
    setInspectorOpen(false);
  }, []);

  // Phase 8A & 8B: Face Features CRUD, batch lug placement & 2D drag handlers
  const handleAddFaceFeature = useCallback(
    (face: FaceId, kind: CreationFeatureKind = 'round') => {
      const cur = configRef.current;
      const created = createDefaultFaceFeature(face, cur.W, cur.H, cur.L, kind, cur);
      setConfig((prev) => ({
        ...prev,
        faceFeatures: [...(prev.faceFeatures ?? []), created],
      }));
      setContextMenu(null);
      setSelection({ kind: 'feature', featureId: created.id });
      setInspectorOpen(true);
    },
    []
  );

  const handleAddFaceFeatureBatch = useCallback(
    (items: FaceFeatureItem[], replaceFeatureId?: string) => {
      if (items.length === 0) return;
      setConfig((prev) => {
        const existing = (prev.faceFeatures ?? []).filter((f) => f.id !== replaceFeatureId);
        return {
          ...prev,
          faceFeatures: [...existing, ...items],
        };
      });
      setContextMenu(null);
      setSelection({ kind: 'feature', featureId: items[0].id });
      setInspectorOpen(true);
    },
    []
  );

  const handleUpdateFaceFeature = useCallback(
    (featureId: string, patch: Partial<FaceFeatureItem>) => {
      setConfig((prev) => ({
        ...prev,
        faceFeatures: (prev.faceFeatures ?? []).map((f) =>
          f.id === featureId ? { ...f, ...patch } : f
        ),
      }));
    },
    []
  );

  const handleReplaceCategoryFeatures = useCallback(
    (category: FaceFeatureCategory, items: FaceFeatureItem[]) => {
      if (items.length === 0) return;
      setConfig((prev) => {
        const kept = (prev.faceFeatures ?? []).filter((f) => getFeatureCategory(f) !== category);
        return {
          ...prev,
          faceFeatures: [...kept, ...items],
        };
      });
      setContextMenu(null);
      setSelection({ kind: 'feature', featureId: items[0].id });
      setInspectorOpen(true);
    },
    []
  );

  const handleUpdateCategoryFeatures = useCallback(
    (category: FaceFeatureCategory, patch: Partial<FaceFeatureItem>) => {
      setConfig((prev) => ({
        ...prev,
        faceFeatures: (prev.faceFeatures ?? []).map((f) =>
          getFeatureCategory(f) === category ? { ...f, ...patch } : f
        ),
      }));
    },
    []
  );

  const handleDragFeature2D = useCallback(
    (
      featureId: string,
      deltaLocalXMm: number,
      deltaLocalZMm: number,
      phase: 'start' | 'move' | 'end'
    ): string | null => {
      if (phase === 'end') {
        drag2DRef.current = null;
        return null;
      }
      const curCfg = configRef.current;
      if (phase === 'start') {
        const startItem = curCfg.faceFeatures?.find((f) => f.id === featureId);
        if (!startItem) {
          drag2DRef.current = null;
          return null;
        }
        const startRes = resolveFaceFeature(startItem, curCfg);
        drag2DRef.current = {
          featureId,
          startItem,
          startCenterX: startRes.centerX,
          startCenterZ: startRes.centerZ,
          lastKey: '',
        };
        return null;
      }

      const snap = drag2DRef.current;
      if (!snap || snap.featureId !== featureId) return null;
      const liveItem =
        curCfg.faceFeatures?.find((f) => f.id === featureId) ?? snap.startItem;
      const dragRes = computeDraggedFeaturePatch(
        liveItem,
        curCfg,
        snap.startCenterX + deltaLocalXMm,
        snap.startCenterZ + deltaLocalZMm,
        dragSnapStep
      );
      const key = `${dragRes.margin1A}:${dragRes.margin2A}`;
      if (dragRes.changed && key !== snap.lastKey) {
        snap.lastKey = key;
        handleUpdateFaceFeature(featureId, dragRes.patch);
      }
      return dragRes.tooltipText;
    },
    [dragSnapStep, handleUpdateFaceFeature]
  );

  const handleDeleteFaceFeature = useCallback((featureId: string) => {
    setConfig((prev) => ({
      ...prev,
      faceFeatures: (prev.faceFeatures ?? []).filter((f) => f.id !== featureId),
    }));
    const curSel = selectionRef.current;
    if (curSel?.kind === 'feature' && curSel.featureId === featureId) {
      setSelection(null);
      setInspectorOpen(false);
    }
    setContextMenu(null);
  }, []);

  const handleClearAllFaceFeatures = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      faceFeatures: [],
    }));
    if (selectionRef.current?.kind === 'feature') {
      setSelection(null);
      setInspectorOpen(false);
    }
    setContextMenu(null);
  }, []);

  const effectiveViewportMode: ViewportMode =
    !activeProduct.capabilities.flatPatternSupported && viewportMode !== '3d' ? '3d' : viewportMode;
  const show3D = effectiveViewportMode === '3d' || effectiveViewportMode === 'split';
  const show2D = effectiveViewportMode === '2d' || effectiveViewportMode === 'split';
  const isSplit = effectiveViewportMode === 'split';

  const selectedPartCode = selection?.kind === 'piece' ? selection.partCode : null;

  const pure2dPill = selection
    ? selection.kind === 'piece'
      ? { prefix: 'Đang chọn mảnh:', code: selection.partCode }
      : selection.kind === 'end'
        ? { prefix: 'Đang chọn:', code: END_LABELS[selection.endKey] }
        : selection.kind === 'seam'
          ? { prefix: 'Đang chọn mí:', code: CORNER_SHORT_LABELS[selection.cornerId] }
          : selection.kind === 'edge'
            ? { prefix: 'Đang chọn cạnh:', code: FOLD_EDGE_DEFS[selection.edgeId].shortLabel }
            : (() => {
                const featList = isReducer ? reducerConfig.faceFeatures : config.faceFeatures;
                const feat = featList?.find((f) => f.id === selection.featureId);
                if (!feat) return { prefix: 'Đang chọn:', code: 'Phụ kiện mặt' };
                return formatFeaturePillLabel(feat);
              })()
    : null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0f141d] text-slate-100 md:flex-row">
      {/* Slim Left Engineering Control Sidebar (collapsible for 100% fullscreen 3D/2D) */}
      {sidebarOpen && (
        <LeftSidebar
          activeProduct={activeProduct}
          productGroups={PRODUCT_GROUPS}
          products={PRODUCT_REGISTRY}
          onSelectProduct={handleSelectProduct}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onCollapse={() => setSidebarOpen(false)}
          paramsContent={
            activeTab === 'params' ? (
              isReducer ? (
                <Suspense
                  fallback={<div className="p-3 text-xs text-slate-400">Đang tải thông số...</div>}
                >
                  <ReducerParamsTab
                    config={reducerConfig}
                    workshopSettings={workshopSettings}
                    selection={selection}
                    onSelectTarget={handleSelectTarget}
                    onOpenInspector={handleOpenInspector}
                    onChange={handlePatchReducerConfig}
                    onSheetMaterialChange={handleReducerSheetMaterialChange}
                    onCopyC1ToC2={handleCopyReducerC1ToC2}
                    onSwapSeams={handleSwapReducerSeams}
                    onUpdateWallTransition={handleUpdateReducerWallTransition}
                    onAddFaceFeature={handleAddReducerFaceFeature}
                    onDeleteFaceFeature={handleDeleteReducerFaceFeature}
                    onClearAllFaceFeatures={handleClearAllReducerFaceFeatures}
                  />
                </Suspense>
              ) : (
                <ParamsTab
                  config={config}
                  workshopSettings={workshopSettings}
                  selection={selection}
                  onSelectTarget={handleSelectTarget}
                  onOpenInspector={handleOpenInspector}
                  onChange={handlePatchConfig}
                  onDimensionChange={handleDimensionChange}
                  onSheetMaterialChange={handleSheetMaterialChange}
                  onCopyC1ToC2={handleCopyC1ToC2}
                  onSelectSplitMode={handleSelectSplitMode}
                  onToggleAutoSplit={handleToggleAutoSplit}
                  onToggleFreeMergeMode={handleToggleFreeMergeMode}
                  onSetEdgeMode={handleSetEdgeMode}
                  onApplyFreeMergePreset={handleApplyFreeMergePreset}
                  onSwapSeams={handleSwapSeams}
                  onAddFaceFeature={handleAddFaceFeature}
                  onDeleteFaceFeature={handleDeleteFaceFeature}
                  onClearAllFaceFeatures={handleClearAllFaceFeatures}
                />
              )
            ) : null
          }
          lsxContent={
            activeTab === 'lsx' ? (
              isReducer ? (
                <Suspense
                  fallback={<div className="p-3 text-xs text-slate-400">Đang tải lệnh sản xuất...</div>}
                >
                  <ReducerLsxTab
                    config={reducerConfig}
                    onApplyConfig={handlePatchReducerConfig}
                  />
                </Suspense>
              ) : (
                <LsxTab
                  config={config}
                  workshopSettings={workshopSettings}
                  onApplyConfig={handlePatchConfig}
                />
              )
            ) : null
          }
          blankContent={
            activeTab === 'blank' ? (
              isReducer ? (
                <Suspense
                  fallback={<div className="p-3 text-xs text-slate-400">Đang tải phân tích phôi...</div>}
                >
                  <ReducerBlankAnalysisTab
                    config={reducerConfig}
                    workshopSettings={workshopSettings}
                    flatPatternDoc={flatPatternDoc}
                    selectedPartCode={selectedPartCode}
                    onSelectPart={(partCode) =>
                      handleSelectTarget(partCode ? { kind: 'piece', partCode } : null)
                    }
                    onOpenPartInspector={(partCode) =>
                      handleOpenInspector({ kind: 'piece', partCode })
                    }
                  />
                </Suspense>
              ) : (
                <BlankAnalysisTab
                  config={config}
                  workshopSettings={workshopSettings}
                  flatPatternDoc={flatPatternDoc}
                  selectedPartCode={selectedPartCode}
                  onSelectPart={(partCode) =>
                    handleSelectTarget(partCode ? { kind: 'piece', partCode } : null)
                  }
                  onOpenPartInspector={(partCode) =>
                    handleOpenInspector({ kind: 'piece', partCode })
                  }
                />
              )
            ) : null
          }
        />
      )}

      {/* Right Main Workspace: Quick Toolbar + 3D / 2D / Split Viewport */}
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopToolbar
          config={isReducer ? reducerSceneBridgeConfig : config}
          viewportMode={effectiveViewportMode}
          onChangeViewportMode={setViewportMode}
          capabilities={activeProduct.capabilities}
          onChange={handleToolbarPatch}
          onSwapSeams={isReducer ? handleSwapReducerSeams : handleSwapSeams}
          onOpenWorkshopSettings={() => setSettingsModalOpen(true)}
        />

        <div
          className={`relative min-h-0 flex-1 overflow-hidden ${
            isSplit ? 'grid grid-cols-1 lg:grid-cols-2' : 'flex'
          }`}
        >
          {/* Brief notice when hole/feature dragging is locked by active Kéo thả mặt bích mode (P1-9) */}
          {isReducer && flangeDragEnabled && flangeDragLockNotice && (
            <div
              id="flange-drag-lock-toast"
              role="status"
              className="absolute top-2.5 left-1/2 z-50 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-amber-500/50 bg-[#1a150b]/96 px-3.5 py-2 text-xs text-amber-100 shadow-2xl backdrop-blur-md"
            >
              <Move className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="font-medium">
                Đang bật Kéo thả mặt bích — tắt để kéo lỗ và phụ kiện trên 3D.
              </span>
              <button
                id="btn-toast-disable-flange-drag"
                type="button"
                onClick={() => {
                  setFlangeDragEnabled(false);
                  setFlangeDragLockNotice(false);
                }}
                className="rounded-md bg-amber-500/25 px-2 py-0.5 text-[11px] font-semibold text-amber-100 ring-1 ring-amber-400/55 transition-colors hover:bg-amber-500/40"
              >
                Tắt kéo mặt bích
              </button>
              <button
                type="button"
                onClick={() => setFlangeDragLockNotice(false)}
                aria-label="Đóng thông báo"
                className="rounded p-0.5 text-amber-300 hover:bg-amber-500/20 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Smart Auto-Resolve Info Toast for Face–Edge Free-Merge Mode */}
          {!isReducer && freeMergeNotice && (
            <div
              id="free-merge-cycle-toast"
              role="status"
              className="absolute top-2.5 left-1/2 z-50 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-[#0e1a1c]/96 px-3.5 py-2 text-xs text-emerald-100 shadow-2xl backdrop-blur-md"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="font-medium">{freeMergeNotice.message}</span>
              {freeMergeNotice.alternativeSplitEdges
                .filter((eid) => eid !== freeMergeNotice.appliedSplitEdgeId)
                .map((altId) => (
                  <button
                    key={altId}
                    id={`btn-toast-alt-split-${altId}`}
                    type="button"
                    onClick={() => handleSwitchAutoSplitEdge(altId)}
                    className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[11px] font-semibold text-sky-100 ring-1 ring-sky-400/45 transition-colors hover:bg-sky-500/32"
                  >
                    Đổi mở {FOLD_EDGE_DEFS[altId].shortLabel}
                  </button>
                ))}
              <button
                id="btn-toast-undo-merge"
                type="button"
                onClick={handleUndoAutoSplit}
                className="inline-flex items-center gap-1 rounded-md bg-slate-700/55 px-2 py-0.5 text-[11px] font-medium text-slate-200 ring-1 ring-slate-500/40 transition-colors hover:bg-slate-600/70 hover:text-white"
              >
                <Undo2 className="h-3 w-3" />
                <span>Hoàn tác</span>
              </button>
              <button
                type="button"
                onClick={() => setFreeMergeNotice(null)}
                aria-label="Đóng thông báo"
                className="rounded p-0.5 text-emerald-300 hover:bg-emerald-500/20 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {/* 3D Studio Viewport Pane (kept mounted & paused in 2D-only mode to preserve camera/textures with zero WebGL context churn) */}
          <div
            className={`relative min-h-0 min-w-0 flex-1 overflow-hidden ${
              !show3D
                ? 'hidden'
                : isSplit
                  ? 'border-b border-[#222d3d] lg:border-r lg:border-b-0'
                  : ''
            }`}
          >
            <DuctScene
              config={isReducer ? reducerSceneBridgeConfig : config}
              cameraCommand={cameraCommand}
              active={show3D}
              onSelectTarget={handleSelectTarget}
              onOpenContextMenu={handleOpenContextMenu}
            >
              {isReducer ? (
                <Suspense fallback={null}>
                  <ReducerAssembly
                    config={reducerConfig}
                    ribPitchMm={workshopSettings.ribPitchMm}
                    selection={selection}
                    flangeDragEnabled={flangeDragEnabled}
                    dragSnapStep={dragSnapStep}
                    onDragEndOffset={handleDragReducerEndOffset}
                    onUpdateFaceFeature={handleUpdateReducerFaceFeature}
                    onFeatureDragLockedByFlange={triggerFlangeDragLockNotice}
                    onSelectTarget={handleSelectTarget}
                    onOpenInspector={handleOpenInspector}
                  />
                </Suspense>
              ) : (
                <DuctAssembly
                  config={config}
                  ribPitchMm={workshopSettings.ribPitchMm}
                  selection={selection}
                  dragSnapStep={dragSnapStep}
                  onUpdateFaceFeature={handleUpdateFaceFeature}
                  onSelectTarget={handleSelectTarget}
                  onOpenInspector={handleOpenInspector}
                />
              )}
            </DuctScene>
            {show3D && (
              <ViewportOverlays
                config={isReducer ? reducerSceneBridgeConfig : config}
                sidebarOpen={sidebarOpen}
                selection={selection}
                inspectorOpen={inspectorOpen}
                dragSnapStep={dragSnapStep}
                onChangeDragSnapStep={setDragSnapStep}
                flangeDragSupported={Boolean(activeProduct.capabilities.flangeDragSupported)}
                flangeDragEnabled={flangeDragEnabled}
                onToggleFlangeDrag={() => setFlangeDragEnabled((prev) => !prev)}
                dragSnapBarTitle={
                  isReducer
                    ? flangeDragEnabled
                      ? 'Bước lưới khi kéo thả mặt bích trên 3D (luôn tự hít Cân & Phẳng mặt)'
                      : 'Bước lưới khi kéo thả lỗ và phụ kiện trên mặt côn 3D'
                    : undefined
                }
                statusDimsText={
                  isReducer
                    ? `${reducerConfig.A}×${reducerConfig.B} → ${reducerConfig.C}×${reducerConfig.D} • L${reducerConfig.L} mm`
                    : undefined
                }
                splitModeLabelOverride={
                  isReducer
                    ? `${reducerMeta.classification.shortLabel} • ${REDUCER_SPLIT_LABELS[reducerMeta.effectiveSplitMode]}`
                    : undefined
                }
                onResetProduct={handleResetActiveProductToDefault}
                onClearSelection={() => handleSelectTarget(null)}
                onOpenInspector={handleOpenInspector}
                onExpandSidebar={() => setSidebarOpen(true)}
                onCameraPreset={handleCameraPreset}
                compact={isSplit}
              />
            )}
          </div>

          {/* Pluggable 2D Laser Flat-Pattern Viewport Pane */}
          {show2D && (
            <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center bg-[#0c121b] text-xs text-slate-400">
                    Đang tải bản vẽ trải phẳng 2D...
                  </div>
                }
              >
                <FlatPattern2DViewer
                  document={flatPatternDoc}
                  technicalMode={(isReducer ? reducerConfig.materialMode : config.materialMode) === 'technical'}
                  selection={selection}
                  onSelectTarget={handleSelectTarget}
                  onOpenInspector={handleOpenInspector}
                  onOpenContextMenu={handleOpenContextMenu}
                  onDragFeature2D={isReducer ? handleDragReducerFeature2D : handleDragFeature2D}
                  focusPartRequest={focusPartRequest}
                  dxfSupported={activeProduct.capabilities.dxfSupported}
                  compact={isSplit}
                  topRightOverlay={
                    !show3D ? (
                      <button
                        id="btn-reset-product"
                        type="button"
                        onClick={handleResetActiveProductToDefault}
                        title="Đưa toàn bộ thông số, phụ kiện và góc nhìn của sản phẩm hiện tại về mặc định"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-[#19150d]/92 px-2.5 py-1.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-md transition-colors hover:border-amber-400/75 hover:bg-amber-500/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
                      >
                        <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
                        <span>Về mặc định</span>
                      </button>
                    ) : null
                  }
                  topLeftOverlay={
                    !show3D && (!sidebarOpen || (selection && pure2dPill)) ? (
                      <>
                        {!sidebarOpen && (
                          <button
                            id="btn-expand-sidebar"
                            type="button"
                            onClick={() => setSidebarOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a3950] bg-[#0e141e]/90 px-3 py-1.5 text-xs font-medium text-sky-200 shadow-lg backdrop-blur-md transition-colors hover:border-sky-500/60 hover:bg-[#162030] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                            title="Mở lại bảng điều khiển bên trái"
                          >
                            <PanelLeftOpen className="h-4 w-4 text-sky-400" />
                            <span>Bảng điều khiển</span>
                          </button>
                        )}
                        {selection && pure2dPill && (
                          <div
                            id="pill-selected-part"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/55 bg-sky-500/18 px-2.5 py-1 text-xs font-medium text-sky-100 shadow-lg backdrop-blur-md"
                          >
                            <span>{pure2dPill.prefix}</span>
                            <strong className="font-mono font-bold text-white">{pure2dPill.code}</strong>
                            {!inspectorOpen && (
                              <button
                                id="btn-pill-open-inspector"
                                type="button"
                                onClick={() => handleOpenInspector(selection)}
                                title="Mở thẻ tùy chỉnh nhanh (hoặc nhấn đúp lên đối tượng)"
                                className="ml-0.5 inline-flex items-center gap-1 rounded bg-sky-400/20 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-100 hover:bg-sky-400/35 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                              >
                                <Sliders className="h-3 w-3" />
                                <span>Chỉnh</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectTarget(null)}
                              aria-label="Bỏ chọn"
                              className="rounded p-0.5 text-sky-200 hover:bg-sky-400/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        {selection?.kind === 'feature' && (
                          <div
                            id="pill-drag-snap-bar"
                            className="inline-flex items-center gap-0.5 rounded-lg border border-[#2a3b55] bg-[#0e1522]/92 px-1.5 py-1 text-[10.5px] text-slate-300 shadow-lg backdrop-blur-md"
                            title="Giữ chuột trái kéo trực tiếp lỗ và phụ kiện đang chọn trên mặt trải 2D"
                          >
                            <Move className="mr-0.5 h-3 w-3 text-sky-400" />
                            <span className="mr-1 hidden sm:inline">Bước kéo:</span>
                            {FEATURE_DRAG_SNAP_STEPS.map((st) => {
                              const active = dragSnapStep === st;
                              return (
                                <button
                                  key={st}
                                  id={`btn-pill-snap-${st}`}
                                  type="button"
                                  onClick={() => setDragSnapStep(st)}
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                                    active
                                      ? 'bg-sky-500/30 text-sky-100'
                                      : 'text-slate-400 hover:bg-[#1a2538] hover:text-slate-100'
                                  }`}
                                >
                                  {st === 0 ? 'Tự do' : st}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : null
                  }
                />
              </Suspense>
            </div>
          )}
        </div>
      </main>

      {/* Right-Click CAD Context Menu & Compact Floating Inspector Card (Double-Click to Open) */}
      {isReducer ? (
        <Suspense fallback={null}>
          <ReducerSelectionUI
            config={reducerConfig}
            flatPatternDoc={flatPatternDoc}
            selection={selection}
            inspectorOpen={inspectorOpen}
            contextMenu={contextMenu}
            dragSnapStep={dragSnapStep}
            onChangeDragSnapStep={setDragSnapStep}
            onCloseContextMenu={() => setContextMenu(null)}
            onSelectTarget={handleSelectTarget}
            onOpenInspector={handleOpenInspector}
            onCloseInspector={handleCloseInspector}
            onFocusPiece={handleFocusPiece}
            onUpdateEndConnection={handleUpdateReducerEndConnection}
            onApplyEndToBoth={handleApplyReducerEndToBoth}
            onUpdateCornerSeam={handleUpdateReducerCornerSeam}
            onResetCornerOverrides={handleResetReducerCornerOverrides}
            onAddFaceFeature={handleAddReducerFaceFeature}
            onUpdateFaceFeature={handleUpdateReducerFaceFeature}
            onAddFeatureBatch={handleAddReducerFaceFeatureBatch}
            onReplaceCategoryFeatures={handleReplaceReducerCategoryFeatures}
            onUpdateCategoryFeatures={handleUpdateReducerCategoryFeatures}
            onDeleteFaceFeature={handleDeleteReducerFaceFeature}
          />
        </Suspense>
      ) : (
        <SelectionContextUI
          config={config}
          workshopSettings={workshopSettings}
          flatPatternDoc={flatPatternDoc}
          selection={selection}
          inspectorOpen={inspectorOpen}
          contextMenu={contextMenu}
          onCloseContextMenu={() => setContextMenu(null)}
          onSelectTarget={handleSelectTarget}
          onOpenInspector={handleOpenInspector}
          onCloseInspector={handleCloseInspector}
          onFocusPiece={handleFocusPiece}
          onUpdateEndConnection={handleUpdateEndConnection}
          onApplyEndToBoth={handleApplyEndToBoth}
          onUpdateCornerSeam={handleUpdateCornerSeam}
          onResetCornerOverrides={handleResetCornerOverrides}
          onSetEdgeMode={handleSetEdgeMode}
          onSwapEdgeMerge={handleSwapEdgeMerge}
          onPatchConfig={handlePatchConfig}
          onAddFaceFeature={handleAddFaceFeature}
          onDeleteFaceFeature={handleDeleteFaceFeature}
          renderFeatureInspector={(featureId) => {
            const feat = config.faceFeatures?.find((f) => f.id === featureId);
            if (!feat) {
              return <p className="text-slate-400">Phụ kiện và lỗ trổ này không còn tồn tại.</p>;
            }
            return (
              <FaceFeatureInspector
                feature={feat}
                config={config}
                dragSnapStep={dragSnapStep}
                onChangeDragSnapStep={setDragSnapStep}
                onUpdateFeature={handleUpdateFaceFeature}
                onAddFeatureBatch={handleAddFaceFeatureBatch}
                onReplaceCategoryFeatures={handleReplaceCategoryFeatures}
                onUpdateCategoryFeatures={handleUpdateCategoryFeatures}
                onAddSingleFeature={handleAddFaceFeature}
                onDeleteFeature={handleDeleteFaceFeature}
              />
            );
          }}
        />
      )}

      {/* Workshop / Machine Settings Popup Modal */}
      <WorkshopSettingsModal
        open={settingsModalOpen}
        settings={workshopSettings}
        onChange={handleWorkshopSettingsChange}
        onReset={handleResetWorkshopSettings}
        onClose={() => setSettingsModalOpen(false)}
      />
    </div>
  );
}

export default App;
