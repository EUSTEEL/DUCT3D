import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Layers,
  Move,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { FaceFeatureAccordion, type CreationFeatureKind } from '../../../addons/face-features';
import {
  computeRibLayout,
  CORNER_SHORT_LABELS,
  END_LABELS,
  getAllowedThicknesses,
  SHEET_MATERIAL_LABELS,
  WALL_LABELS,
} from '../../../core/rules/ductRules';
import { END_CONNECTION_SHORT_LABELS, getEndAllowanceMm } from '../../../core/rules/endConnectionRules';
import { getActiveSheetDimensions } from '../../../core/rules/workshopSettings';
import type {
  CornerId,
  FaceId,
  SeamType,
  SelectionTarget,
  SheetMaterialType,
  SheetThickness,
  WallId,
  WorkshopSettings,
} from '../../../core/types/duct';
import { NumericDraftInput } from '../../../core/ui/NumericDraftInput';
import {
  createReducerFaceHostAdapter,
  REDUCER_ALLOWED_FACE_FEATURES,
  toReducerFeatureBridgeConfig,
} from '../reducerFeatureHost';
import {
  buildFormPresetPatch,
  detectReducerTdcInterference,
  getMinValidLengthInfo,
  getWallSeamAllowance,
  REDUCER_FORM_LABELS,
  REDUCER_PRESETS,
  REDUCER_SPLIT_LABELS,
  resolveReducerPieces,
  resolveReducerSeams,
  resolveWallTransitions,
  WALL_ORDER_UI,
} from '../rules';
import type { ReducerConfig, ReducerFormKind, ReducerSplitMode } from '../types';

interface ReducerParamsTabProps {
  config: ReducerConfig;
  workshopSettings: WorkshopSettings;
  selection: SelectionTarget;
  onSelectTarget: (target: SelectionTarget) => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
  onChange: (patch: Partial<ReducerConfig>) => void;
  onSheetMaterialChange: (material: SheetMaterialType) => void;
  onCopyC1ToC2: () => void;
  onSwapSeams: () => void;
  onUpdateWallTransition: (
    endKey: 'c1' | 'c2',
    wall: WallId,
    patch: { enabled?: boolean; lengthMm?: number | null }
  ) => void;
  onAddFaceFeature: (face: FaceId, kind: CreationFeatureKind) => void;
  onDeleteFaceFeature: (featureId: string) => void;
  onClearAllFaceFeatures: () => void;
}

const STEP_PRESETS = [10, 50, 100] as const;

interface DimInputProps {
  id: string;
  label: string;
  code: string;
  value: number;
  min: number;
  max: number;
  step: number;
  hint?: string;
  hintTitle?: string;
  onChange: (v: number) => void;
}

function DimInput({
  id,
  label,
  code,
  value,
  min,
  max,
  step,
  hint,
  hintTitle,
  onChange,
}: DimInputProps) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  return (
    <div className="rounded-lg border border-[#232e40] bg-[#151c27] p-2">
      <div className="mb-1 flex items-center justify-between gap-1.5">
        <label htmlFor={id} className="text-[10.5px] font-medium text-slate-400">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          {hint && (
            <span
              id={`hint-${code}`}
              title={hintTitle}
              className="rounded bg-sky-500/12 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-300/90"
            >
              {hint}
            </span>
          )}
          <span className="font-mono text-[10px] font-semibold text-sky-400">{code}</span>
        </div>
      </div>
      <NumericDraftInput
        id={id}
        value={value}
        min={min}
        max={max}
        step={step}
        onCommit={onChange}
        className="mb-1.5 w-full rounded bg-[#0d121a] px-1.5 py-1 text-center font-mono text-sm font-semibold tabular-nums text-slate-100 ring-1 ring-[#202b3c] outline-none focus:ring-sky-500/70"
      />
      <div className="grid grid-cols-2 gap-1">
        <button
          id={`btn-dec-${code}`}
          type="button"
          aria-label={`Giảm ${label} ${step} mm`}
          onClick={() => onChange(clamp(value - step))}
          className="flex h-5 items-center justify-center rounded bg-[#1d2736] text-xs font-semibold text-slate-300 transition-colors hover:bg-[#273549] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          −
        </button>
        <button
          id={`btn-inc-${code}`}
          type="button"
          aria-label={`Tăng ${label} ${step} mm`}
          onClick={() => onChange(clamp(value + step))}
          className="flex h-5 items-center justify-center rounded bg-[#1d2736] text-xs font-semibold text-slate-300 transition-colors hover:bg-[#273549] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * Free-input length field for `Mặt chuyển vuông` (NO hardcoded default!).
 * Displays empty string when `value === null`, commits `null` when cleared or `<= 0`.
 */
function FreeTransitionLengthInput({
  id,
  value,
  placeholder,
  minRequired,
  onCommit,
}: {
  id: string;
  value: number | null;
  placeholder: string;
  minRequired: number;
  onCommit: (v: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft !== null ? draft : value !== null ? String(value) : '';

  const commit = () => {
    if (draft === null) return;
    const trimmed = draft.trim();
    setDraft(null);
    if (!trimmed) {
      onCommit(null);
      return;
    }
    const parsed = Number(trimmed.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onCommit(null);
      return;
    }
    const clamped = Math.max(minRequired, Math.min(600, Math.round(parsed)));
    onCommit(clamped);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      value={shown}
      placeholder={placeholder}
      onFocus={() => setDraft(value !== null ? String(value) : '')}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      className="w-20 rounded bg-[#0d121a] px-1.5 py-1 text-center font-mono text-[11px] font-semibold tabular-nums text-sky-200 ring-1 ring-[#26354d] outline-none placeholder:font-sans placeholder:text-[10px] placeholder:font-normal placeholder:text-slate-400 focus:ring-sky-500/70"
    />
  );
}

export function ReducerParamsTab({
  config,
  workshopSettings,
  selection,
  onSelectTarget,
  onOpenInspector,
  onChange,
  onSheetMaterialChange,
  onCopyC1ToC2,
  onSwapSeams,
  onUpdateWallTransition,
  onAddFaceFeature,
  onDeleteFaceFeature,
  onClearAllFaceFeatures,
}: ReducerParamsTabProps) {
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [dimStep, setDimStep] = useState<number>(50);
  const [transitionEndTab, setTransitionEndTab] = useState<'c1' | 'c2'>('c1');

  const featureBridgeConfig = useMemo(() => toReducerFeatureBridgeConfig(config), [config]);
  const featureHost = useMemo(() => createReducerFaceHostAdapter(config), [config]);

  const activeSheet = getActiveSheetDimensions(config.sheetMaterial, workshopSettings);
  const allowedThicknesses = getAllowedThicknesses(config.sheetMaterial);
  const { classification, effectiveSplitMode, pieces } = resolveReducerPieces(config);
  const activeSeams = resolveReducerSeams(config);
  const transitions = resolveWallTransitions(config);
  const minLengthInfo = getMinValidLengthInfo(config);
  const ribLayout = computeRibLayout(config.L, config.stiffenerRibs, workshopSettings.ribPitchMm);

  const c1Allow = getEndAllowanceMm(config.c1);
  const c2Allow = getEndAllowanceMm(config.c2);

  const hasOverlapSeam =
    config.globalSeamType === 'weld_overlap' ||
    activeSeams.some((s) => s.seamType === 'weld_overlap');

  const formButtons: { id: ReducerFormKind; label: string }[] = [
    { id: 'concentric', label: 'Cân' },
    { id: 'flat_1', label: 'Phẳng 1 mặt' },
    { id: 'flat_2', label: 'Phẳng 2 mặt' },
    { id: 'flat_3', label: 'Phẳng 3 mặt' },
    { id: 'eccentric', label: 'Lệch' },
  ];

  const handleSelectForm = (form: ReducerFormKind) => {
    switch (form) {
      case 'concentric':
        onChange(buildFormPresetPatch(config, { form: 'concentric' }));
        break;
      case 'flat_1':
        onChange(buildFormPresetPatch(config, { form: 'flat_1', wall: 'bottom' }));
        break;
      case 'flat_2':
        onChange(buildFormPresetPatch(config, { form: 'flat_2_adjacent', corner: 'BL' }));
        break;
      case 'flat_3':
        onChange(buildFormPresetPatch(config, { form: 'flat_3', slopedWall: 'right' }));
        break;
      case 'eccentric':
        onChange(buildFormPresetPatch(config, { form: 'eccentric' }));
        break;
    }
  };

  const activeEndConn = transitionEndTab === 'c1' ? config.c1 : config.c2;
  const activeEndTransitions = config.squareTransitions[transitionEndTab];

  return (
    <div className="space-y-3.5 pb-5">
      {/* 1. Quick Presets Accordion (default closed) */}
      <section className="rounded-lg border border-[#212c3d] bg-[#121823]">
        <button
          id="btn-toggle-reducer-presets"
          type="button"
          onClick={() => setPresetsOpen((p) => !p)}
          className="flex w-full items-center justify-between px-2.5 py-2 text-left text-[11px] font-semibold tracking-wider text-slate-300 uppercase transition-colors hover:text-white"
        >
          <span>Cấu hình mẫu nhanh ({REDUCER_PRESETS.length})</span>
          {presetsOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        {presetsOpen && (
          <div className="flex flex-wrap gap-1.5 border-t border-[#1e2838] p-2">
            {REDUCER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                id={`reducer-preset-${preset.id}`}
                type="button"
                onClick={() => onChange({ ...preset.patch, seamOverrides: {} })}
                className="w-full rounded-md border border-[#243043] bg-[#161e2b] px-2.5 py-1.5 text-left transition-colors hover:border-sky-500/45 hover:bg-[#1a2538]"
              >
                <div className="font-mono text-[11px] font-semibold text-slate-100">
                  {preset.label}
                </div>
                <div className="text-[10px] text-slate-400">{preset.subtitle}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 2. Dimensions: Kết nối 1 (A × B), Kết nối 2 (C × D), Chiều dài L */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Kích thước (mm)
          </h2>
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-400">Bước:</span>
            {STEP_PRESETS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setDimStep(st)}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                  dimStep === st
                    ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-500/45'
                    : 'bg-[#141b26] text-slate-400 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Kết nối 1 (A × B) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold text-sky-300/90">
            <span>Kết nối 1 (Trước) — A × B</span>
            <span className="font-mono text-slate-400">
              {config.A} × {config.B}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <DimInput
              id="input-red-A"
              label="Rộng Kết nối 1"
              code="A"
              value={config.A}
              min={80}
              max={3000}
              step={dimStep}
              onChange={(v) => onChange({ A: v })}
            />
            <DimInput
              id="input-red-B"
              label="Cao Kết nối 1"
              code="B"
              value={config.B}
              min={80}
              max={3000}
              step={dimStep}
              onChange={(v) => onChange({ B: v })}
            />
          </div>
        </div>

        {/* Kết nối 2 (C × D) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold text-amber-300/90">
            <span>Kết nối 2 (Sau) — C × D</span>
            <span className="font-mono text-slate-400">
              {config.C} × {config.D}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <DimInput
              id="input-red-C"
              label="Rộng Kết nối 2"
              code="C"
              value={config.C}
              min={80}
              max={3000}
              step={dimStep}
              onChange={(v) => onChange({ C: v })}
            />
            <DimInput
              id="input-red-D"
              label="Cao Kết nối 2"
              code="D"
              value={config.D}
              min={80}
              max={3000}
              step={dimStep}
              onChange={(v) => onChange({ D: v })}
            />
          </div>
        </div>

        {/* Chiều dài L */}
        <DimInput
          id="input-red-L"
          label="Chiều dài dọc trục"
          code="L"
          value={config.L}
          min={minLengthInfo.minMm}
          max={3000}
          step={dimStep}
          hint={`Tối thiểu: ${minLengthInfo.minMm} mm`}
          hintTitle={minLengthInfo.reason}
          onChange={(v) => onChange({ L: v })}
        />
      </section>

      {/* 3. 5 Geometric Forms + Eccentricity Offsets */}
      <section className="space-y-2 border-t border-[#1e2838] pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            5 Dạng Côn Thu
          </h2>
          <span
            id="badge-reducer-form"
            className="rounded bg-sky-500/18 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200"
          >
            {classification.shortLabel}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {formButtons.map((fb) => {
            const active = classification.form === fb.id;
            return (
              <button
                key={fb.id}
                id={`btn-reducer-form-${fb.id}`}
                type="button"
                onClick={() => handleSelectForm(fb.id)}
                className={`rounded-md border px-1.5 py-1.5 text-center text-[10.5px] font-semibold transition-colors ${
                  active
                    ? 'border-sky-500/65 bg-sky-500/22 text-sky-100'
                    : 'border-[#232e40] bg-[#141b26] text-slate-300 hover:border-[#344662] hover:text-white'
                }`}
              >
                {fb.label}
              </button>
            );
          })}
        </div>

        {/* Contextual face pickers for Phẳng 1 mặt, Phẳng 2 mặt, Phẳng 3 mặt */}
        {classification.form === 'flat_1' && (
          <div className="rounded-lg border border-[#223044] bg-[#0f1622] p-2">
            <div className="mb-1 text-[10px] font-semibold text-slate-400">
              Chọn 1 mặt phẳng:
            </div>
            <div className="grid grid-cols-4 gap-1">
              {WALL_ORDER_UI.map((w) => {
                const active = classification.flatWalls.includes(w);
                return (
                  <button
                    key={w}
                    id={`btn-flat1-${w}`}
                    type="button"
                    onClick={() => onChange(buildFormPresetPatch(config, { form: 'flat_1', wall: w }))}
                    className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {WALL_LABELS[w]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {classification.form === 'flat_2' && (
          <div className="space-y-1.5 rounded-lg border border-[#223044] bg-[#0f1622] p-2">
            <div className="text-[10px] font-semibold text-slate-400">
              2 mặt phẳng kề nhau (3 mảnh — chữ L):
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(['TL', 'TR', 'BL', 'BR'] as CornerId[]).map((cid) => {
                const active =
                  classification.flat2Subkind === 'adjacent' &&
                  classification.bendableCorners.includes(cid);
                return (
                  <button
                    key={cid}
                    id={`btn-flat2-adj-${cid}`}
                    type="button"
                    onClick={() =>
                      onChange(buildFormPresetPatch(config, { form: 'flat_2_adjacent', corner: cid }))
                    }
                    className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {CORNER_SHORT_LABELS[cid]}
                  </button>
                );
              })}
            </div>
            <div className="pt-0.5 text-[10px] font-semibold text-slate-400">
              Hoặc 2 mặt phẳng đối diện (4 mảnh):
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                id="btn-flat2-opp-tb"
                type="button"
                onClick={() =>
                  onChange(buildFormPresetPatch(config, { form: 'flat_2_opposite', pair: 'tb' }))
                }
                className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                  classification.flat2Subkind === 'opposite' &&
                  classification.flatWalls.includes('top')
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                    : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                }`}
              >
                Trên & Dưới (B=D)
              </button>
              <button
                id="btn-flat2-opp-lr"
                type="button"
                onClick={() =>
                  onChange(buildFormPresetPatch(config, { form: 'flat_2_opposite', pair: 'lr' }))
                }
                className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                  classification.flat2Subkind === 'opposite' &&
                  classification.flatWalls.includes('left')
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                    : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                }`}
              >
                Trái & Phải (A=C)
              </button>
            </div>
          </div>
        )}

        {classification.form === 'flat_3' && (
          <div className="rounded-lg border border-[#223044] bg-[#0f1622] p-2">
            <div className="mb-1 text-[10px] font-semibold text-slate-400">
              Chọn mặt chéo duy nhất (3 mặt còn lại chấn chữ U — 2 mảnh):
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { sloped: 'right', lbl: 'Mặt chéo Phải' },
                  { sloped: 'left', lbl: 'Mặt chéo Trái' },
                  { sloped: 'top', lbl: 'Mặt chéo Trên' },
                  { sloped: 'bottom', lbl: 'Mặt chéo Dưới' },
                ] as const
              ).map((opt) => {
                const active = !classification.flatWalls.includes(opt.sloped);
                return (
                  <button
                    key={opt.sloped}
                    id={`btn-flat3-sloped-${opt.sloped}`}
                    type="button"
                    onClick={() =>
                      onChange(
                        buildFormPresetPatch(config, { form: 'flat_3', slopedWall: opt.sloped })
                      )
                    }
                    className={`rounded border py-1 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {opt.lbl}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Direct ΔX / ΔY numeric offset inputs */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-lg border border-[#232e40] bg-[#151c27] p-2">
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="text-slate-400">Lệch ngang</span>
              <span className="font-mono font-semibold text-sky-400">ΔX</span>
            </div>
            <NumericDraftInput
              id="input-red-offsetX"
              value={config.offsetX}
              min={-1500}
              max={1500}
              step={10}
              onCommit={(v) => onChange({ offsetX: v })}
              className="w-full rounded bg-[#0d121a] px-1.5 py-1 text-center font-mono text-xs font-semibold tabular-nums text-slate-100 ring-1 ring-[#202b3c] outline-none focus:ring-sky-500/70"
            />
          </div>
          <div className="rounded-lg border border-[#232e40] bg-[#151c27] p-2">
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="text-slate-400">Lệch đứng</span>
              <span className="font-mono font-semibold text-sky-400">ΔY</span>
            </div>
            <NumericDraftInput
              id="input-red-offsetY"
              value={config.offsetY}
              min={-1500}
              max={1500}
              step={10}
              onCommit={(v) => onChange({ offsetY: v })}
              className="w-full rounded bg-[#0d121a] px-1.5 py-1 text-center font-mono text-xs font-semibold tabular-nums text-slate-100 ring-1 ring-[#202b3c] outline-none focus:ring-sky-500/70"
            />
          </div>
        </div>

        <div className="flex items-start gap-1.5 rounded-md border border-sky-500/25 bg-sky-500/8 px-2 py-1.5 text-[10px] leading-snug text-sky-200/90">
          <Move className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span>
            {classification.detailLabel}. Bật công tắc <strong>Kéo thả mặt bích</strong> trên góc
            màn hình 3D để kéo trực tiếp đầu kết nối chuyển tự do giữa 5 dạng (tự hít Cân &amp; Phẳng
            mặt).
          </span>
        </div>
      </section>

      {/* 4. Sheet Material & Thickness */}
      <section className="space-y-2 border-t border-[#1e2838] pt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Vật liệu & Độ dày
          </h2>
          <span className="font-mono text-[10px] text-slate-400">
            Khổ {activeSheet.widthMm}×{activeSheet.lengthMm}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {(['galvanized', 'inox'] as SheetMaterialType[]).map((mat) => {
            const active = config.sheetMaterial === mat;
            return (
              <button
                key={mat}
                id={`btn-red-mat-${mat}`}
                type="button"
                onClick={() => onSheetMaterialChange(mat)}
                className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                    : 'border-[#232e40] bg-[#141b26] text-slate-300 hover:text-white'
                }`}
              >
                {SHEET_MATERIAL_LABELS[mat]}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-3 gap-1">
          {allowedThicknesses.map((th: SheetThickness) => {
            const active = config.thickness === th;
            return (
              <button
                key={th}
                type="button"
                onClick={() => onChange({ thickness: th })}
                className={`rounded border py-1 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                    : 'border-[#243043] bg-[#141b26] text-slate-400 hover:text-slate-200'
                }`}
              >
                {th} mm
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. End Connections Summary Cards (9 core types for Kết nối 1 & Kết nối 2) */}
      <section className="space-y-2 border-t border-[#1e2838] pt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Đầu kết nối (9 loại)
          </h2>
          <button
            id="btn-red-copy-c1-c2"
            type="button"
            onClick={onCopyC1ToC2}
            className="inline-flex items-center gap-1 rounded border border-[#26354d] bg-[#151e2c] px-1.5 py-0.5 text-[10px] font-medium text-sky-300 transition-colors hover:border-sky-400/50 hover:text-white"
            title="Sao chép kiểu kết nối từ Kết nối 1 sang Kết nối 2"
          >
            <Copy className="h-3 w-3" />
            <span>Kết nối 1 → 2</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              {
                key: 'c1' as const,
                title: 'Kết nối 1',
                dims: `${config.A}×${config.B}`,
                short: END_CONNECTION_SHORT_LABELS[config.c1.type],
                allow: c1Allow,
              },
              {
                key: 'c2' as const,
                title: 'Kết nối 2',
                dims: `${config.C}×${config.D}`,
                short: END_CONNECTION_SHORT_LABELS[config.c2.type],
                allow: c2Allow,
              },
            ] as const
          ).map((card) => {
            const isSel = selection?.kind === 'end' && selection.endKey === card.key;
            return (
              <button
                key={card.key}
                id={`btn-red-end-card-${card.key}`}
                type="button"
                onClick={() => onOpenInspector({ kind: 'end', endKey: card.key })}
                className={`rounded-lg border p-2 text-left transition-colors ${
                  isSel
                    ? 'border-sky-400 bg-sky-500/20 text-white ring-1 ring-sky-400/40'
                    : 'border-[#232e40] bg-[#141b26] text-slate-200 hover:border-sky-500/50 hover:bg-[#192334]'
                }`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-400">{card.title}</span>
                  <span className="font-mono text-sky-300">+{card.allow}</span>
                </div>
                <div className="mt-0.5 truncate text-xs font-semibold text-slate-100">
                  {card.short}
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[9.5px] text-slate-400">
                  <span className="font-mono">{card.dims}</span>
                  <Sliders className="h-3 w-3 text-sky-400" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6. Mặt chuyển vuông (Independent per-face & per-end, NO hardcoded default; Auto for Bích V / Bích U) */}
      <section className="space-y-2 border-t border-[#1e2838] pt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Mặt chuyển vuông
          </h2>
          <div className="inline-flex rounded-md border border-[#243043] bg-[#0e141e] p-0.5 text-[10px]">
            {(['c1', 'c2'] as const).map((ek) => (
              <button
                key={ek}
                id={`btn-transition-tab-${ek}`}
                type="button"
                onClick={() => setTransitionEndTab(ek)}
                className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                  transitionEndTab === ek
                    ? 'bg-sky-500/25 text-sky-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ek === 'c1' ? 'Kết nối 1' : 'Kết nối 2'}
              </button>
            ))}
          </div>
        </div>

        {(activeEndConn.type === 'bich_v_out' ||
          activeEndConn.type === 'bich_v_in' ||
          activeEndConn.type === 'bich_u') && (
          <div className="flex items-start gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1.5 text-[10px] leading-snug text-amber-200">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Đang dùng <strong>{END_CONNECTION_SHORT_LABELS[activeEndConn.type]}</strong>: tự động
              bật đoạn chuyển vuông trên các mặt chéo đủ ôm cánh bích (có thể nhập tăng thêm).
            </span>
          </div>
        )}

        {detectReducerTdcInterference(config).map((warn) => (
          <div
            key={warn.endKey}
            id={`warn-tdc-interference-${warn.endKey}`}
            className="space-y-1.5 rounded-md border border-amber-500/45 bg-amber-500/12 px-2 py-1.5 text-[10px] leading-snug text-amber-100"
          >
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>{END_LABELS[warn.endKey]}</strong> (TDC/TDF) có vách chéo dốc{' '}
                <strong className="font-mono">{warn.maxSlopeDeg}°</strong> (&gt; 18.8°:{' '}
                {warn.walls.map((w) => WALL_LABELS[w]).join(', ')}) — gờ hồi bích &amp; ke góc có thể
                chạm lưng thành côn.
              </span>
            </div>
            <button
              id={`btn-enable-tdc-transition-${warn.endKey}`}
              type="button"
              onClick={() => {
                const nextEnd = { ...config.squareTransitions[warn.endKey] };
                for (const w of warn.walls) {
                  nextEnd[w] = { enabled: true, lengthMm: warn.suggestedCollarMm };
                }
                setTransitionEndTab(warn.endKey);
                onChange({
                  squareTransitions: {
                    ...config.squareTransitions,
                    [warn.endKey]: nextEnd,
                  },
                });
              }}
              className="w-full rounded border border-amber-400/60 bg-amber-500/20 px-2 py-1 text-center text-[10px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/32 hover:text-white"
            >
              Bật Mặt chuyển vuông {END_LABELS[warn.endKey]} (+{warn.suggestedCollarMm} mm)
            </button>
          </div>
        ))}

        <div className="space-y-1.5 rounded-lg border border-[#222f42] bg-[#111824] p-2">
          {WALL_ORDER_UI.map((wall) => {
            const tr = transitions[wall];
            const userCfg = activeEndTransitions[wall];
            const isAuto = transitionEndTab === 'c1' ? tr.autoActiveC1 : tr.autoActiveC2;
            const autoMin = transitionEndTab === 'c1' ? tr.autoMinC1Mm : tr.autoMinC2Mm;
            const effLen = transitionEndTab === 'c1' ? tr.c1Mm : tr.c2Mm;

            if (tr.isFlat) {
              return (
                <div
                  key={wall}
                  className="flex items-center justify-between rounded bg-[#0d131d] px-2 py-1 text-[10.5px]"
                >
                  <span className="font-semibold text-slate-300">{WALL_LABELS[wall]}</span>
                  <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] text-emerald-300">
                    Mặt đã phẳng
                  </span>
                </div>
              );
            }

            const isChecked = isAuto || userCfg.enabled;
            return (
              <div
                key={wall}
                className="flex items-center justify-between gap-2 rounded bg-[#0d131d] px-2 py-1"
              >
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                  <input
                    id={`chk-transition-${transitionEndTab}-${wall}`}
                    type="checkbox"
                    checked={isChecked}
                    disabled={isAuto}
                    onChange={(e) =>
                      onUpdateWallTransition(transitionEndTab, wall, {
                        enabled: e.target.checked,
                        ...(e.target.checked ? {} : { lengthMm: null }),
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-600 accent-sky-500"
                  />
                  <span>{WALL_LABELS[wall]}</span>
                  {isAuto && (
                    <span className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] text-amber-200">
                      ≥{autoMin}
                    </span>
                  )}
                </label>

                <div className="flex items-center gap-1">
                  {isChecked ? (
                    <>
                      <FreeTransitionLengthInput
                        id={`input-transition-${transitionEndTab}-${wall}`}
                        value={userCfg.lengthMm}
                        placeholder={isAuto ? `${autoMin} mm` : 'Nhập mm...'}
                        minRequired={isAuto ? autoMin : 1}
                        onCommit={(val) =>
                          onUpdateWallTransition(transitionEndTab, wall, { lengthMm: val })
                        }
                      />
                      <span className="font-mono text-[10px] text-slate-400">mm</span>
                    </>
                  ) : (
                    <span className="font-mono text-[10px] text-slate-400">0 mm</span>
                  )}
                </div>
                {effLen > 0 && tr.wasClamped && (
                  <span className="text-[10px] text-amber-300" title="Đã giới hạn theo L">
                    *
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. Piece Splitting & Seam Rules */}
      <section className="space-y-2 border-t border-[#1e2838] pt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Chia mảnh ({pieces.length} mảnh)
          </h2>
          <button
            id="btn-red-auto-split"
            type="button"
            onClick={() => onChange({ autoSplit: !config.autoSplit })}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              config.autoSplit
                ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                : 'bg-[#1a2434] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>{config.autoSplit ? 'Tự động' : 'Thủ công'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {(['4_piece', '3_piece_L', '2_piece_UI'] as ReducerSplitMode[]).map((sm) => {
            const allowed = classification.allowedSplitModes.includes(sm);
            const active = effectiveSplitMode === sm;
            const shortTxt =
              sm === '4_piece' ? '4 mảnh' : sm === '3_piece_L' ? '3 mảnh L' : '2 mảnh U';
            return (
              <button
                key={sm}
                id={`btn-red-split-${sm}`}
                type="button"
                disabled={!allowed}
                onClick={() =>
                  onChange({
                    autoSplit: sm === classification.recommendedSplitMode,
                    splitMode: sm,
                  })
                }
                title={
                  allowed
                    ? REDUCER_SPLIT_LABELS[sm]
                    : 'Chỉ khả dụng khi dạng côn có đủ 2 hoặc 3 mặt phẳng kề nhau'
                }
                className={`rounded-md border px-1.5 py-1.5 text-center text-[10.5px] font-semibold transition-colors ${
                  !allowed
                    ? 'cursor-not-allowed border-[#1c2433] bg-[#10151f] text-slate-600'
                    : active
                      ? 'border-sky-500/65 bg-sky-500/20 text-sky-100'
                      : 'border-[#232e40] bg-[#141b26] text-slate-300 hover:border-[#344662]'
                }`}
              >
                {shortTxt}
              </button>
            );
          })}
        </div>

        {/* Seam Type + Swap Seams */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold text-slate-400">
              Mí ghép dọc cạnh côn
            </span>
            <button
              id="btn-red-swap-seams"
              type="button"
              onClick={onSwapSeams}
              className="inline-flex items-center gap-1 rounded border border-[#26354d] bg-[#151e2c] px-1.5 py-0.5 text-[10px] font-medium text-sky-300 hover:border-sky-400/50 hover:text-white"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>Đảo mí</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'pittsburgh', label: 'Mí gò', sub: '+31 / +7' },
                { id: 'weld_overlap', label: 'Hàn chập', sub: `${config.weldOverlapWidth} mm` },
                { id: 'weld_butt', label: 'Đấu đầu', sub: '0 – 0' },
              ] as const
            ).map((st) => {
              const active = config.globalSeamType === st.id;
              return (
                <button
                  key={st.id}
                  id={`btn-red-seam-${st.id}`}
                  type="button"
                  onClick={() =>
                    onChange({ globalSeamType: st.id as SeamType, seamOverrides: {} })
                  }
                  className={`rounded border px-1 py-1.5 text-center transition-colors ${
                    active
                      ? 'border-sky-500/60 bg-sky-500/20 text-sky-100'
                      : 'border-[#243043] bg-[#141b26] text-slate-300 hover:border-[#344662]'
                  }`}
                >
                  <div className="text-[10.5px] font-semibold leading-tight">{st.label}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">{st.sub}</div>
                </button>
              );
            })}
          </div>

          {hasOverlapSeam && (
            <div className="rounded-lg border border-[#232e40] bg-[#141b26] px-2.5 py-1.5">
              <div className="mb-1 flex justify-between text-[10.5px]">
                <span className="text-slate-300">Độ rộng hàn chập (7–25 mm)</span>
                <span className="font-mono font-semibold text-amber-300">
                  {config.weldOverlapWidth} mm
                </span>
              </div>
              <input
                type="range"
                min={7}
                max={25}
                step={1}
                value={config.weldOverlapWidth}
                onChange={(e) => onChange({ weldOverlapWidth: Number(e.target.value) })}
                className="cad-slider w-full"
              />
            </div>
          )}

          {/* Machine-feed seam assignment breakdown per corner */}
          <div className="space-y-1 rounded-lg border border-[#212d40] bg-[#101722] p-2">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Bố trí mí theo máy chạy mí ({activeSeams.length} góc)
            </div>
            {activeSeams.map((s) => {
              const isSel = selection?.kind === 'seam' && selection.cornerId === s.cornerId;
              const fInfo = getWallSeamAllowance(s, s.femaleWall);
              const mInfo = getWallSeamAllowance(s, s.maleWall);
              return (
                <button
                  key={s.cornerId}
                  type="button"
                  onClick={() => {
                    onSelectTarget({ kind: 'seam', cornerId: s.cornerId });
                    onOpenInspector({ kind: 'seam', cornerId: s.cornerId });
                  }}
                  title={s.autoReason}
                  className={`flex w-full items-center justify-between gap-1 rounded px-1.5 py-1 text-left text-[10px] transition-colors ${
                    isSel
                      ? 'bg-sky-500/20 text-white ring-1 ring-sky-400/50'
                      : 'bg-[#141d2c] text-slate-300 hover:bg-[#1a263a]'
                  }`}
                >
                  <span className="font-semibold text-slate-200">{s.shortLabel}</span>
                  <span className="truncate font-mono text-[10px] text-slate-400">
                    <span className="text-red-300">{WALL_LABELS[s.femaleWall]}</span> {fInfo.shortDim} •{' '}
                    <span className="text-sky-300">{WALL_LABELS[s.maleWall]}</span> {mInfo.shortDim}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Phase 8 Selective Face Features (Lỗ & Cổ trích, Nắp thăm, Cửa thăm, Tai treo, Tyren tăng cứng) */}
      <section className="border-t border-[#1e2838] pt-3">
        <FaceFeatureAccordion
          config={featureBridgeConfig}
          selection={selection}
          allowedKinds={REDUCER_ALLOWED_FACE_FEATURES}
          host={featureHost}
          onAddFeature={onAddFaceFeature}
          onSelectFeature={(featureId) => onSelectTarget({ kind: 'feature', featureId })}
          onOpenFeatureInspector={(featureId) => onOpenInspector({ kind: 'feature', featureId })}
          onDeleteFeature={onDeleteFaceFeature}
          onClearAllFeatures={onClearAllFaceFeatures}
        />
      </section>

      {/* 9. Stiffener Ribs */}
      <section className="border-t border-[#1e2838] pt-3">
        <div className="flex items-center justify-between rounded-lg border border-[#232e40] bg-[#141b26] px-2.5 py-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-sky-400" />
            <div>
              <div className="text-xs font-semibold text-slate-200">Gân tăng cứng song song bích</div>
              <div className="text-[10px] text-slate-400">
                {config.stiffenerRibs
                  ? ribLayout.count > 0
                    ? `${ribLayout.count} đường gân • Bước ${ribLayout.pitchMm} mm`
                    : `L = ${config.L} mm < 220 mm (chưa sinh gân)`
                  : 'Đang tắt'}
              </div>
            </div>
          </div>
          <button
            id="btn-red-toggle-ribs"
            type="button"
            aria-label="Bật tắt gân tăng cứng song song bích"
            onClick={() => onChange({ stiffenerRibs: !config.stiffenerRibs })}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
              config.stiffenerRibs ? 'bg-sky-500' : 'bg-[#263244]'
            }`}
            aria-pressed={config.stiffenerRibs}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                config.stiffenerRibs ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      <div className="text-center text-[10px] text-slate-400">
        {REDUCER_FORM_LABELS[classification.form]} • Côn thu vuông – vuông
      </div>
    </div>
  );
}
