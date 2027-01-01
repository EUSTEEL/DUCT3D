import { useState } from 'react';
import {
  CircleDot,
  GitBranch,
  MousePointerClick,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  C1_CAP_EDGE_IDS,
  C2_CAP_EDGE_IDS,
  FACE_SHORT_LABELS,
  resolveFoldGraph,
  type FreeMergePresetId,
} from '../../../core/foldGraph/foldGraph';
import {
  computeRibLayout,
  DUCT_PRESETS,
  evaluateSplitForConfig,
  resolveActiveSeams,
  SPLIT_MODE_LABELS,
} from '../../../core/rules/ductRules';
import { getActiveSheetDimensions } from '../../../core/rules/workshopSettings';
import type {
  DuctConfig,
  EdgeJoinMode,
  FoldEdgeId,
  SeamType,
  SelectionTarget,
  SheetMaterialType,
  SplitMode,
  WorkshopSettings,
} from '../../../core/types/duct';
import { NumericDraftInput } from '../../../core/ui/NumericDraftInput';
import {
  CollapsibleSection,
  CompactDimField,
  EndConnectionSummaryCards,
  MaterialThicknessSection,
  SeamAndRibsSection,
} from '../../../core/ui/sections';

type ParamsSubTab = 'basic' | 'structure';

interface ParamsTabProps {
  config: DuctConfig;
  workshopSettings: WorkshopSettings;
  selection: SelectionTarget;
  onSelectTarget: (target: SelectionTarget) => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
  onOpenFeaturesDock?: () => void;
  onChange: (patch: Partial<DuctConfig>) => void;
  onDimensionChange: (dim: 'W' | 'H' | 'L', value: number) => void;
  onSheetMaterialChange: (material: SheetMaterialType) => void;
  onCopyC1ToC2: () => void;
  onSelectSplitMode: (mode: SplitMode) => void;
  onToggleAutoSplit: () => void;
  onToggleFreeMergeMode: () => void;
  onSetEdgeMode: (edgeId: FoldEdgeId, nextMode: EdgeJoinMode) => void;
  onApplyFreeMergePreset: (preset: FreeMergePresetId) => void;
}

const STEP_PRESETS = [10, 50, 100] as const;

function SplitSchematicIcon({ mode, active }: { mode: SplitMode; active: boolean }) {
  const stroke = active ? '#38bdf8' : '#7b8da6';
  const seamDot = active ? '#ef4444' : '#94a3b8';

  return (
    <svg viewBox="0 0 36 28" className="h-5 w-7 shrink-0" aria-hidden="true">
      {mode === '1_piece' && (
        <>
          <path
            d="M 29 5 L 7 5 L 7 23 L 29 23 L 29 9"
            fill="none"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle cx="29" cy="5.5" r="2.4" fill={seamDot} />
        </>
      )}
      {mode === '2_piece_L' && (
        <>
          <path
            d="M 27 4.5 L 6 4.5 L 6 20.5"
            fill="none"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d="M 9 23.5 L 30 23.5 L 30 7.5"
            fill="none"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle cx="29.5" cy="5" r="2.1" fill={seamDot} />
          <circle cx="6.5" cy="23" r="2.1" fill={seamDot} />
        </>
      )}
      {mode === '2_piece_UI' && (
        <>
          <line
            x1="8.5"
            y1="4.5"
            x2="27.5"
            y2="4.5"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M 6 8 L 6 23.5 L 30 23.5 L 30 8"
            fill="none"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle cx="6.5" cy="5" r="2.1" fill={seamDot} />
          <circle cx="29.5" cy="5" r="2.1" fill={seamDot} />
        </>
      )}
      {mode === '4_piece' && (
        <>
          <line x1="9" y1="4.5" x2="27" y2="4.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="9" y1="23.5" x2="27" y2="23.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="6" y1="8.5" x2="6" y2="19.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="30" y1="8.5" x2="30" y2="19.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="6.2" cy="5" r="1.9" fill={seamDot} />
          <circle cx="29.8" cy="5" r="1.9" fill={seamDot} />
          <circle cx="6.2" cy="23" r="1.9" fill={seamDot} />
          <circle cx="29.8" cy="23" r="1.9" fill={seamDot} />
        </>
      )}
    </svg>
  );
}

/**
 * Standardized 2-tier ParamsTab (`Cơ bản | Kết cấu`) powered by `src/core/ui/sections/`.
 * - `Cơ bản`: Quick Presets + Compact W/H/L + Material & Thickness + Kết nối 1 & 2 (zero scroll on 1366×768).
 * - `Kết cấu`: Split mode + Free-merge 2×2 edge grid + Seam type (no redundant bottom Gân / Đảo mí).
 * - `Lỗ & Phụ kiện mặt` lives in Right Inspector Dock tab 2 for clean separation.
 */
export function ParamsTab({
  config,
  workshopSettings,
  selection,
  onSelectTarget,
  onOpenInspector,
  onOpenFeaturesDock,
  onChange,
  onDimensionChange,
  onSheetMaterialChange,
  onCopyC1ToC2,
  onSelectSplitMode,
  onToggleAutoSplit,
  onToggleFreeMergeMode,
  onSetEdgeMode,
  onApplyFreeMergePreset,
}: ParamsTabProps) {
  const [subTab, setSubTab] = useState<ParamsSubTab>('basic');
  const [dimStep, setDimStep] = useState<number>(50);

  const activeSheet = getActiveSheetDimensions(config.sheetMaterial, workshopSettings);
  const rec = evaluateSplitForConfig(
    config.W,
    config.H,
    config.L,
    config.sheetMaterial,
    config.c1,
    config.c2,
    workshopSettings
  );
  const activeSeams = resolveActiveSeams(config);
  const foldGraph = resolveFoldGraph(config);
  const ribLayout = computeRibLayout(config.L, config.stiffenerRibs, workshopSettings.ribPitchMm);

  const hasAnyOverride = activeSeams.some((s) => s.isOverridden);
  const hasOverlapSeam =
    config.globalSeamType === 'weld_overlap' ||
    activeSeams.some((s) => s.seamType === 'weld_overlap');
  const isShortDuct = config.L < 140;
  const allPittsburgh = activeSeams.every((s) => s.seamType === 'pittsburgh');
  const featureCount = config.faceFeatures?.length ?? 0;

  const splitOptions: { mode: SplitMode; title: string; detail: string }[] = [
    { mode: '1_piece', title: '1 mảnh (O)', detail: '1 đường mí' },
    { mode: '2_piece_L', title: '2 mảnh L', detail: '2 mí đối góc' },
    { mode: '2_piece_UI', title: '2 mảnh U+I', detail: '2 mí mặt trên' },
    { mode: '4_piece', title: '4 mảnh rời', detail: '4 mí tại 4 góc' },
  ];

  const handleGlobalSeamChange = (seamType: SeamType) => {
    onChange({
      globalSeamType: seamType,
      seamOverrides: {},
    });
  };

  const renderEdgeChip = (edgeId: FoldEdgeId) => {
    const edge = foldGraph.edges[edgeId];
    if (!edge) return null;
    const isBend = edge.mode === 'bend';
    const isSel = selection?.kind === 'edge' && selection.edgeId === edgeId;
    return (
      <button
        key={edgeId}
        id={`edge-chip-${edgeId}`}
        type="button"
        onClick={() => onSetEdgeMode(edgeId, isBend ? 'seam' : 'bend')}
        title={`${edge.label}: ${isBend ? 'Đang Liền mảnh (Chấn 90°) — Nhấn để tách mí' : 'Đang Tách mảnh (Mí ghép) — Nhấn để gộp liền'}`}
        className={`flex flex-col items-center justify-center rounded-md border px-1.5 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
          isSel
            ? 'border-sky-400 bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/50'
            : isBend
              ? 'border-emerald-500/55 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
              : 'border-[#273549] bg-[#141c29] text-slate-300 hover:border-amber-400/50 hover:text-amber-100'
        }`}
      >
        <span className="text-[10.5px] font-semibold leading-tight whitespace-nowrap">
          {edge.shortLabel}
        </span>
        <span className={`mt-0.5 text-[10px] font-medium ${isBend ? 'text-emerald-300' : 'text-amber-300/80'}`}>
          {isBend ? 'Chấn 90°' : 'Mí ghép'}
        </span>
      </button>
    );
  };

  const ribsSummaryText = config.stiffenerRibs
    ? ribLayout.count > 0
      ? `${ribLayout.count} gân • ${ribLayout.pitchMm} mm`
      : 'L < 220 mm: không gân'
    : 'Gân: TẮT';

  const structureBadge = config.freeMergeMode
    ? `${foldGraph.components.length}m tự do`
    : SPLIT_MODE_LABELS[config.splitMode].replace(' rời', '');

  return (
    <div className="space-y-3 pb-4">
      {/* 2-Tier Sub-Navigation: Cơ bản | Kết cấu */}
      <div
        className="grid grid-cols-2 gap-1 rounded-lg border border-[#1f2a3c] bg-[#0c1119] p-0.5"
        role="tablist"
        aria-label="Phân tầng thông số ống vuông thẳng"
      >
        <button
          id="subtab-params-basic"
          type="button"
          role="tab"
          aria-selected={subTab === 'basic'}
          onClick={() => setSubTab('basic')}
          className={`rounded-md py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            subTab === 'basic'
              ? 'bg-[#1c2738] text-sky-200 shadow-xs'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Cơ bản
        </button>
        <button
          id="subtab-params-structure"
          type="button"
          role="tab"
          aria-selected={subTab === 'structure'}
          onClick={() => setSubTab('structure')}
          className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            subTab === 'structure'
              ? 'bg-[#1c2738] text-sky-200 shadow-xs'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Kết cấu</span>
          <span
            className={`rounded px-1 py-0.5 font-mono text-[9.5px] leading-none ${
              config.freeMergeMode
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-[#141d2b] text-slate-400'
            }`}
          >
            {structureBadge}
          </span>
        </button>
      </div>

      {/* ================= TIER 1: CƠ BẢN ================= */}
      {subTab === 'basic' && (
        <div className="space-y-3">
          {/* Quick Presets Accordion (DEFAULT CLOSED) */}
          <CollapsibleSection
            buttonId="btn-toggle-presets"
            title="Cấu hình mẫu nhanh"
            badge={`${DUCT_PRESETS.length} mẫu`}
            defaultOpen={false}
          >
            <div className="flex flex-wrap gap-1.5">
              {DUCT_PRESETS.map((preset) => {
                const isMatch =
                  config.W === preset.W &&
                  config.H === preset.H &&
                  config.L === preset.L &&
                  config.sheetMaterial === preset.sheetMaterial &&
                  config.thickness === preset.thickness &&
                  config.c1.type === preset.c1.type &&
                  config.c2.type === preset.c2.type;
                return (
                  <button
                    key={preset.id}
                    id={`preset-${preset.id}`}
                    type="button"
                    onClick={() => {
                      const nextC1 = {
                        ...preset.c1,
                        beChanEdges: { ...preset.c1.beChanEdges },
                        endCapEdgeSeams: { ...preset.c1.endCapEdgeSeams },
                      };
                      const nextC2 = {
                        ...preset.c2,
                        beChanEdges: { ...preset.c2.beChanEdges },
                        endCapEdgeSeams: { ...preset.c2.endCapEdgeSeams },
                      };
                      const nextRec = evaluateSplitForConfig(
                        preset.W,
                        preset.H,
                        preset.L,
                        preset.sheetMaterial,
                        nextC1,
                        nextC2,
                        workshopSettings
                      );
                      onSelectTarget(null);
                      onChange({
                        W: preset.W,
                        H: preset.H,
                        L: preset.L,
                        sheetMaterial: preset.sheetMaterial,
                        thickness: preset.thickness,
                        c1: nextC1,
                        c2: nextC2,
                        autoSplit: true,
                        freeMergeMode: false,
                        customEdgeStates: {},
                        splitMode: nextRec.recommended,
                        seamOverrides: {},
                      });
                    }}
                    className={`rounded-md border px-2 py-1 text-left transition-colors ${
                      isMatch
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                        : 'border-[#232e40] bg-[#151c27] text-slate-300 hover:border-[#344662] hover:bg-[#1a2332]'
                    }`}
                  >
                    <div className="font-mono text-[11px] font-semibold leading-tight">
                      {preset.label}
                    </div>
                    <div className="text-[10px] text-slate-400">{preset.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </CollapsibleSection>

          {/* Compact Dimensions W, H, L + Step Selector */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Kích thước (mm)
              </h2>

              <div className="flex items-center gap-1" role="group" aria-label="Bước nhảy kích thước">
                <span className="text-[10px] text-slate-400">Bước:</span>
                {STEP_PRESETS.map((st) => {
                  const active = dimStep === st;
                  return (
                    <button
                      key={st}
                      id={`btn-step-${st}`}
                      type="button"
                      onClick={() => setDimStep(st)}
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                        active
                          ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-500/50'
                          : 'bg-[#151c27] text-slate-400 hover:bg-[#1e2838] hover:text-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
                <NumericDraftInput
                  id="input-custom-step"
                  value={dimStep}
                  min={1}
                  max={500}
                  step={5}
                  title="Nhập bước nhảy tùy chỉnh (mm)"
                  ariaLabel="Bước nhảy tùy chỉnh (mm)"
                  onCommit={setDimStep}
                  className="w-8 rounded border border-[#243043] bg-[#0d121a] px-1 py-0.5 text-center font-mono text-[10px] font-semibold tabular-nums text-sky-300 outline-none focus:border-sky-500/70"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <CompactDimField
                id="input-W"
                label="Rộng"
                code="W"
                value={config.W}
                min={100}
                max={3000}
                step={dimStep}
                onChange={(v) => onDimensionChange('W', v)}
              />
              <CompactDimField
                id="input-H"
                label="Cao"
                code="H"
                value={config.H}
                min={100}
                max={3000}
                step={dimStep}
                onChange={(v) => onDimensionChange('H', v)}
              />
            </div>

            <CompactDimField
              id="input-L"
              label="Chiều dài"
              code="L"
              value={config.L}
              min={40}
              max={3000}
              step={dimStep}
              onChange={(v) => onDimensionChange('L', v)}
            />

            <div className="grid grid-cols-2 gap-x-2 rounded-lg border border-[#1f2939] bg-[#0d121a] px-2.5 py-1.5 text-[10.5px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Chu vi:</span>
                <span className="font-mono font-medium tabular-nums text-slate-200">
                  {rec.perimeter} mm
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">L phôi:</span>
                <span
                  className={`font-mono font-medium tabular-nums ${
                    rec.exceedsSheetWidth ? 'text-red-300' : 'text-sky-300'
                  }`}
                >
                  {rec.blankLength} mm
                </span>
              </div>
            </div>
          </section>

          {/* Shared Material & Thickness Section */}
          <MaterialThicknessSection
            sheetMaterial={config.sheetMaterial}
            thickness={config.thickness}
            workshopSettings={workshopSettings}
            onSheetMaterialChange={onSheetMaterialChange}
            onThicknessChange={(thickness) => onChange({ thickness })}
            showThickness15Note
          />

          {/* Shared Kết nối 1 & Kết nối 2 Cards */}
          <EndConnectionSummaryCards
            c1={config.c1}
            c2={config.c2}
            selection={selection}
            onOpenEndInspector={(endKey) => onOpenInspector({ kind: 'end', endKey })}
            onCopyC1ToC2={onCopyC1ToC2}
          />

          {/* Quick Jump to Right Dock Features Tab */}
          {onOpenFeaturesDock && (
            <button
              id="btn-jump-features-dock"
              type="button"
              onClick={onOpenFeaturesDock}
              className="flex w-full items-center justify-between rounded-lg border border-[#233146] bg-[#131b28] px-2.5 py-2 text-left text-[11px] font-semibold text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-[#182336] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              <span className="inline-flex items-center gap-1.5">
                <CircleDot className="h-3.5 w-3.5 text-sky-400" />
                <span>Lỗ &amp; Phụ kiện mặt</span>
              </span>
              <span className="rounded bg-sky-500/18 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                {featureCount} →
              </span>
            </button>
          )}
        </div>
      )}

      {/* ================= TIER 2: KẾT CẤU ================= */}
      {subTab === 'structure' && (
        <div className="space-y-3">
          {/* Piece Splitting + Free-Merge Face–Edge Graph Toggle */}
          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Chia mảnh ({activeSheet.widthMm})
              </h2>
              <div className="flex items-center gap-1">
                <button
                  id="btn-free-merge-mode"
                  type="button"
                  onClick={onToggleFreeMergeMode}
                  title="Bật hoặc tắt chế độ tự do chọn cạnh liền mảnh (Chấn 90°) hoặc tách mảnh (Mí ghép) — hỗ trợ gộp đầu bịt 5–6 mặt"
                  className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    config.freeMergeMode
                      ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60'
                      : 'bg-[#1a2230] text-slate-300 hover:bg-[#222f42] hover:text-emerald-200'
                  }`}
                >
                  <GitBranch className="h-3 w-3" />
                  <span>Ghép tự do</span>
                </button>
                <button
                  id="btn-auto-split"
                  type="button"
                  onClick={onToggleAutoSplit}
                  className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    config.autoSplit && !config.freeMergeMode
                      ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                      : 'bg-[#1a2230] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{config.autoSplit && !config.freeMergeMode ? 'Tự động' : 'Thủ công'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {splitOptions.map((opt) => {
                const active = !config.freeMergeMode && config.splitMode === opt.mode;
                const isRec = rec.recommended === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    id={`btn-split-${opt.mode}`}
                    type="button"
                    onClick={() => onSelectSplitMode(opt.mode)}
                    className={`flex flex-col gap-0.5 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                      active
                        ? 'border-sky-500/60 bg-sky-500/15 text-slate-100'
                        : 'border-[#232e40] bg-[#151c27] text-slate-300 hover:border-[#344662] hover:bg-[#1a2332]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <SplitSchematicIcon mode={opt.mode} active={active} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-semibold leading-tight">
                          {opt.title}
                        </div>
                        <div className="truncate text-[9.5px] text-slate-400">{opt.detail}</div>
                      </div>
                    </div>
                    {isRec && (
                      <span className="w-fit rounded bg-sky-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-sky-300">
                        Đề xuất
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Free-Merge Face–Edge Graph Panel */}
            {config.freeMergeMode && (
              <div
                id="free-merge-panel"
                className="space-y-2 rounded-lg border border-emerald-500/35 bg-[#0d161d] p-2 text-[10.5px]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-emerald-200">
                    Ghép tự do ({foldGraph.components.length} mảnh)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      id="btn-preset-split-all"
                      type="button"
                      onClick={() => onApplyFreeMergePreset('split_all')}
                      title="Tách rời toàn bộ các mặt để tự do ghép lại từ đầu"
                      className="rounded bg-[#182633] px-1.5 py-0.5 text-[10px] font-medium text-amber-200/90 hover:bg-[#233548] hover:text-amber-100"
                    >
                      Tách hết
                    </button>
                    <button
                      id="btn-preset-reset-free-merge"
                      type="button"
                      onClick={() => onApplyFreeMergePreset('reset_standard')}
                      className="inline-flex items-center gap-1 rounded bg-[#182633] px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-[#233548] hover:text-white"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Đặt lại</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {foldGraph.components.map((comp) => {
                    const isSel = selection?.kind === 'piece' && selection.partCode === comp.partCode;
                    return (
                      <button
                        key={comp.id}
                        type="button"
                        onClick={() => onSelectTarget({ kind: 'piece', partCode: comp.partCode })}
                        onDoubleClick={() =>
                          onOpenInspector({ kind: 'piece', partCode: comp.partCode })
                        }
                        className={`rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                          isSel
                            ? 'border-sky-400 bg-sky-500/25 text-white'
                            : 'border-[#25364a] bg-[#131e2a] text-slate-200 hover:border-sky-500/50'
                        }`}
                      >
                        <strong className="font-mono text-sky-300">{comp.partCode}</strong>:{' '}
                        {comp.faces.map((f) => FACE_SHORT_LABELS[f]).join('+')}
                      </button>
                    );
                  })}
                </div>

                {config.c1.type === 'end_cap' && (
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      id="btn-preset-merge-c1-top"
                      type="button"
                      onClick={() => onApplyFreeMergePreset('merge_c1_top')}
                      className="rounded border border-emerald-500/40 bg-emerald-500/12 px-1.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/22"
                    >
                      Gộp Bịt Kết nối 1 + Trên
                    </button>
                    <button
                      id="btn-preset-merge-c1-top-bottom"
                      type="button"
                      onClick={() => onApplyFreeMergePreset('merge_c1_top_bottom')}
                      className="rounded border border-emerald-500/40 bg-emerald-500/12 px-1.5 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/22"
                    >
                      Bịt Kết nối 1 nối Trên+Dưới
                    </button>
                    <button
                      id="btn-preset-cross-5-face"
                      type="button"
                      onClick={() => onApplyFreeMergePreset('cross_5_face')}
                      className="rounded border border-sky-500/40 bg-sky-500/12 px-1.5 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/22"
                    >
                      Chữ thập 5 mặt
                    </button>
                    {config.c2.type === 'end_cap' && (
                      <button
                        id="btn-preset-box-6-face"
                        type="button"
                        onClick={() => onApplyFreeMergePreset('box_6_face')}
                        className="rounded border border-sky-500/40 bg-sky-500/12 px-1.5 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/22"
                      >
                        Hộp kín 6 mặt
                      </button>
                    )}
                  </div>
                )}

                {/* Body shared edges (2×2 grid: Trên – Trái, Trên – Phải / Dưới – Trái, Dưới – Phải) */}
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Cạnh dọc thân ống (Chấn ↔ Mí)
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['TL', 'TR', 'BL', 'BR'] as const).map((eid) => renderEdgeChip(eid))}
                  </div>
                </div>

                {config.c1.type === 'end_cap' && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold tracking-wider text-amber-300/90 uppercase">
                      Cạnh tiếp giáp bịt Kết nối 1
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {C1_CAP_EDGE_IDS.map((eid) => renderEdgeChip(eid))}
                    </div>
                  </div>
                )}

                {config.c2.type === 'end_cap' && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold tracking-wider text-amber-300/90 uppercase">
                      Cạnh tiếp giáp bịt Kết nối 2
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {C2_CAP_EDGE_IDS.map((eid) => renderEdgeChip(eid))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Shared Seam Section (no duplicate Gân/Đảo mí controls) */}
          <SeamAndRibsSection
            globalSeamType={config.globalSeamType}
            hasAnyOverride={hasAnyOverride}
            hasOverlapSeam={hasOverlapSeam}
            weldOverlapWidth={config.weldOverlapWidth}
            onSelectGlobalSeam={handleGlobalSeamChange}
            onChangeWeldOverlapWidth={(w) => onChange({ weldOverlapWidth: w })}
            shortLengthWarning={
              isShortDuct ? { lengthMm: config.L, allPittsburgh } : null
            }
            ribsSummaryText={ribsSummaryText}
          />

          {/* Compact Interaction Hint */}
          <div className="flex items-start gap-1.5 rounded-lg border border-sky-500/20 bg-sky-500/6 px-2.5 py-1.5 text-[10px] leading-snug text-slate-400">
            <MousePointerClick className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>
              <strong className="text-slate-200">Nhấn đúp:</strong> Mở bảng phải •{' '}
              <strong className="text-slate-200">Chuột phải:</strong> Bảng lệnh nhanh •{' '}
              <strong className="text-slate-200">Gân / Đảo mí:</strong> ở menu <em>Hiển thị</em> trên thanh đỉnh.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
