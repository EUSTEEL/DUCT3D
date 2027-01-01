import { useState } from 'react';
import {
  AlertTriangle,
  CircleDot,
  Info,
  Move,
  Sparkles,
} from 'lucide-react';
import {
  computeRibLayout,
  CORNER_SHORT_LABELS,
  END_LABELS,
  WALL_LABELS,
} from '../../../core/rules/ductRules';
import { END_CONNECTION_SHORT_LABELS } from '../../../core/rules/endConnectionRules';
import type {
  CornerId,
  SeamType,
  SelectionTarget,
  SheetMaterialType,
  WallId,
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

type ReducerSubTab = 'basic' | 'structure';

interface ReducerParamsTabProps {
  config: ReducerConfig;
  workshopSettings: WorkshopSettings;
  selection: SelectionTarget;
  onSelectTarget: (target: SelectionTarget) => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
  onOpenFeaturesDock?: () => void;
  onChange: (patch: Partial<ReducerConfig>) => void;
  onSheetMaterialChange: (material: SheetMaterialType) => void;
  onCopyC1ToC2: () => void;
  onUpdateWallTransition: (
    endKey: 'c1' | 'c2',
    wall: WallId,
    patch: { enabled?: boolean; lengthMm?: number | null }
  ) => void;
}

const STEP_PRESETS = [10, 50, 100] as const;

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

/**
 * Standardized 2-tier ReducerParamsTab (`Cơ bản | Kết cấu`) powered by `src/core/ui/sections/`.
 * Preserves the advisory-only TDC slope warning (`α > 18.8°`) + 1-click `Mặt chuyển vuông` button
 * prominently in both tiers so operators never miss flange collision warnings.
 */
export function ReducerParamsTab({
  config,
  workshopSettings,
  selection,
  onSelectTarget,
  onOpenInspector,
  onOpenFeaturesDock,
  onChange,
  onSheetMaterialChange,
  onCopyC1ToC2,
  onUpdateWallTransition,
}: ReducerParamsTabProps) {
  const [subTab, setSubTab] = useState<ReducerSubTab>('basic');
  const [dimStep, setDimStep] = useState<number>(50);
  const [transitionEndTab, setTransitionEndTab] = useState<'c1' | 'c2'>('c1');

  const { classification, effectiveSplitMode, pieces } = resolveReducerPieces(config);
  const activeSeams = resolveReducerSeams(config);
  const transitions = resolveWallTransitions(config);
  const minLengthInfo = getMinValidLengthInfo(config);
  const ribLayout = computeRibLayout(config.L, config.stiffenerRibs, workshopSettings.ribPitchMm);
  const tdcWarnings = detectReducerTdcInterference(config);
  const featureCount = config.faceFeatures?.length ?? 0;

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

  const ribsSummaryText = config.stiffenerRibs
    ? ribLayout.count > 0
      ? `${ribLayout.count} gân • ${ribLayout.pitchMm} mm`
      : 'L < 220 mm: không gân'
    : 'Gân: TẮT';

  const renderTdcWarnings = () =>
    tdcWarnings.map((warn) => (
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
    ));

  return (
    <div className="space-y-3 pb-4">
      {/* 2-Tier Sub-Navigation: Cơ bản | Kết cấu */}
      <div
        className="grid grid-cols-2 gap-1 rounded-lg border border-[#1f2a3c] bg-[#0c1119] p-0.5"
        role="tablist"
        aria-label="Phân tầng thông số côn thu vuông - vuông"
      >
        <button
          id="subtab-reducer-basic"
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
          id="subtab-reducer-structure"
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
              tdcWarnings.length > 0
                ? 'bg-amber-500/25 text-amber-200'
                : 'bg-[#141d2b] text-slate-400'
            }`}
          >
            {tdcWarnings.length > 0 ? `! ${pieces.length}m` : `${pieces.length}m`}
          </span>
        </button>
      </div>

      {/* ================= TIER 1: CƠ BẢN ================= */}
      {subTab === 'basic' && (
        <div className="space-y-3">
          {/* Quick Presets Accordion (default closed) */}
          <CollapsibleSection
            buttonId="btn-toggle-reducer-presets"
            title="Cấu hình mẫu nhanh"
            badge={`${REDUCER_PRESETS.length} mẫu`}
            defaultOpen={false}
          >
            <div className="flex flex-col gap-1.5">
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
          </CollapsibleSection>

          {/* Advisory-Only TDC Slope Interference Warning (always visible in Basic tier) */}
          {tdcWarnings.length > 0 && <div className="space-y-1.5">{renderTdcWarnings()}</div>}

          {/* Compact Dimensions: Kết nối 1 (A × B), Kết nối 2 (C × D), Chiều dài L */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Kích thước (mm)
              </h2>
              <div className="flex items-center gap-1" role="group" aria-label="Bước nhảy kích thước">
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
                <NumericDraftInput
                  id="input-red-custom-step"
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
                id="input-red-A"
                label="Rộng KN 1"
                code="A"
                value={config.A}
                min={80}
                max={3000}
                step={dimStep}
                onChange={(v) => onChange({ A: v })}
              />
              <CompactDimField
                id="input-red-B"
                label="Cao KN 1"
                code="B"
                value={config.B}
                min={80}
                max={3000}
                step={dimStep}
                onChange={(v) => onChange({ B: v })}
              />
              <CompactDimField
                id="input-red-C"
                label="Rộng KN 2"
                code="C"
                value={config.C}
                min={80}
                max={3000}
                step={dimStep}
                onChange={(v) => onChange({ C: v })}
              />
              <CompactDimField
                id="input-red-D"
                label="Cao KN 2"
                code="D"
                value={config.D}
                min={80}
                max={3000}
                step={dimStep}
                onChange={(v) => onChange({ D: v })}
              />
            </div>

            <CompactDimField
              id="input-red-L"
              label="Chiều dài dọc trục"
              code="L"
              value={config.L}
              min={minLengthInfo.minMm}
              max={3000}
              step={dimStep}
              hint={`≥${minLengthInfo.minMm}`}
              hintTitle={minLengthInfo.reason}
              onChange={(v) => onChange({ L: v })}
            />
          </section>

          {/* 5 Geometric Forms + Eccentricity Offsets */}
          <section className="space-y-1.5 border-t border-[#1e2838] pt-2.5">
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
                    className={`rounded-md border px-1.5 py-1 text-center text-[10.5px] font-semibold transition-colors ${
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

            {classification.form === 'flat_1' && (
              <div className="rounded-lg border border-[#223044] bg-[#0f1622] p-1.5">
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
                        onClick={() =>
                          onChange(buildFormPresetPatch(config, { form: 'flat_1', wall: w }))
                        }
                        className={`rounded border py-1 text-[10px] font-semibold transition-colors ${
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
              <div className="space-y-1.5 rounded-lg border border-[#223044] bg-[#0f1622] p-1.5">
                <div className="text-[10px] font-semibold text-slate-400">
                  2 mặt kề (3 mảnh L) hoặc đối diện (4 mảnh):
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
                          onChange(
                            buildFormPresetPatch(config, { form: 'flat_2_adjacent', corner: cid })
                          )
                        }
                        className={`rounded border py-1 text-[10px] font-semibold transition-colors ${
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
                <div className="grid grid-cols-2 gap-1">
                  <button
                    id="btn-flat2-opp-tb"
                    type="button"
                    onClick={() =>
                      onChange(buildFormPresetPatch(config, { form: 'flat_2_opposite', pair: 'tb' }))
                    }
                    className={`rounded border py-1 text-[10px] font-semibold transition-colors ${
                      classification.flat2Subkind === 'opposite' &&
                      classification.flatWalls.includes('top')
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Trên &amp; Dưới (B=D)
                  </button>
                  <button
                    id="btn-flat2-opp-lr"
                    type="button"
                    onClick={() =>
                      onChange(buildFormPresetPatch(config, { form: 'flat_2_opposite', pair: 'lr' }))
                    }
                    className={`rounded border py-1 text-[10px] font-semibold transition-colors ${
                      classification.flat2Subkind === 'opposite' &&
                      classification.flatWalls.includes('left')
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-[#232e40] bg-[#141b26] text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    Trái &amp; Phải (A=C)
                  </button>
                </div>
              </div>
            )}

            {classification.form === 'flat_3' && (
              <div className="rounded-lg border border-[#223044] bg-[#0f1622] p-1.5">
                <div className="mb-1 text-[10px] font-semibold text-slate-400">
                  Mặt chéo duy nhất (3 mặt còn lại chấn U):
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
                        className={`rounded border py-1 text-[10px] font-semibold transition-colors ${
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

            {/* Direct ΔX / ΔY numeric offset inputs (compact single-row pair) */}
            <div className="grid grid-cols-2 gap-1.5">
              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[#232e40] bg-[#151c27] px-2 py-1">
                <span className="text-[10px] font-medium text-slate-400">
                  Lệch <strong className="font-mono text-sky-400">ΔX</strong>
                </span>
                <NumericDraftInput
                  id="input-red-offsetX"
                  value={config.offsetX}
                  min={-1500}
                  max={1500}
                  step={10}
                  onCommit={(v) => onChange({ offsetX: v })}
                  className="w-16 rounded bg-[#0d121a] px-1 py-0.5 text-center font-mono text-xs font-semibold tabular-nums text-slate-100 ring-1 ring-[#202b3c] outline-none focus:ring-sky-500/70"
                />
              </div>
              <div className="flex items-center justify-between gap-1.5 rounded-lg border border-[#232e40] bg-[#151c27] px-2 py-1">
                <span className="text-[10px] font-medium text-slate-400">
                  Lệch <strong className="font-mono text-sky-400">ΔY</strong>
                </span>
                <NumericDraftInput
                  id="input-red-offsetY"
                  value={config.offsetY}
                  min={-1500}
                  max={1500}
                  step={10}
                  onCommit={(v) => onChange({ offsetY: v })}
                  className="w-16 rounded bg-[#0d121a] px-1 py-0.5 text-center font-mono text-xs font-semibold tabular-nums text-slate-100 ring-1 ring-[#202b3c] outline-none focus:ring-sky-500/70"
                />
              </div>
            </div>
          </section>

          {/* Shared Material & Thickness */}
          <MaterialThicknessSection
            sheetMaterial={config.sheetMaterial}
            thickness={config.thickness}
            workshopSettings={workshopSettings}
            onSheetMaterialChange={onSheetMaterialChange}
            onThicknessChange={(thickness) => onChange({ thickness })}
            materialBtnIdPrefix="btn-red-mat-"
          />

          {/* Shared Kết nối 1 & Kết nối 2 Cards */}
          <EndConnectionSummaryCards
            c1={config.c1}
            c2={config.c2}
            selection={selection}
            c1Dims={`${config.A}×${config.B}`}
            c2Dims={`${config.C}×${config.D}`}
            copyButtonId="btn-red-copy-c1-c2"
            cardIdPrefix="btn-red-end-card-"
            onOpenEndInspector={(endKey) => onOpenInspector({ kind: 'end', endKey })}
            onCopyC1ToC2={onCopyC1ToC2}
          />

          {/* Quick Jump to Right Dock Features Tab */}
          {onOpenFeaturesDock && (
            <button
              id="btn-red-jump-features-dock"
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
          {/* Mặt chuyển vuông (per-face & per-end, advisory-only TDC warning) */}
          <section className="space-y-2">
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
                  Đang dùng <strong>{END_CONNECTION_SHORT_LABELS[activeEndConn.type]}</strong>: tự
                  động bật đoạn chuyển vuông trên các mặt chéo đủ ôm cánh bích.
                </span>
              </div>
            )}

            {tdcWarnings.length > 0 && <div className="space-y-1.5">{renderTdcWarnings()}</div>}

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

          {/* Piece Splitting (2/3/4 pieces) */}
          <section className="space-y-2 border-t border-[#1e2838] pt-2.5">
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
          </section>

          {/* Shared Seam Section (no duplicate Gân/Đảo mí controls) */}
          <SeamAndRibsSection
            title="Mí ghép dọc cạnh côn"
            globalSeamType={config.globalSeamType}
            hasOverlapSeam={hasOverlapSeam}
            weldOverlapWidth={config.weldOverlapWidth}
            onSelectGlobalSeam={(st: SeamType) =>
              onChange({ globalSeamType: st, seamOverrides: {} })
            }
            onChangeWeldOverlapWidth={(w) => onChange({ weldOverlapWidth: w })}
            ribsSummaryText={ribsSummaryText}
            seamBtnIdPrefix="btn-red-seam-"
          />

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
                    <span className="text-red-300">{WALL_LABELS[s.femaleWall]}</span>{' '}
                    {fInfo.shortDim} •{' '}
                    <span className="text-sky-300">{WALL_LABELS[s.maleWall]}</span>{' '}
                    {mInfo.shortDim}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-1.5 rounded-md border border-sky-500/20 bg-sky-500/6 px-2 py-1.5 text-[10px] leading-snug text-slate-400">
            <Move className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>
              {REDUCER_FORM_LABELS[classification.form]} • Bật{' '}
              <strong className="text-slate-200">Kéo thả mặt bích</strong> ở góc 3D để đổi dạng trực
              tiếp.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
