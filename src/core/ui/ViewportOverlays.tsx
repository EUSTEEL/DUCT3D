import { memo } from 'react';
import { Box, Crosshair, Eye, Move, PanelLeftOpen, RotateCcw, Sliders, Square, X } from 'lucide-react';
import {
  CORNER_SHORT_LABELS,
  END_LABELS,
  SHEET_MATERIAL_LABELS,
  SPLIT_MODE_LABELS,
} from '../rules/ductRules';
import { END_CONNECTION_SHORT_LABELS } from '../rules/endConnectionRules';
import { FACE_SHORT_LABELS, FOLD_EDGE_DEFS } from '../foldGraph/foldGraph';
import type { CameraPreset, DuctConfig, SelectionTarget } from '../types/duct';

const SNAP_STEPS = [10, 20, 50, 0] as const;

interface ViewportOverlaysProps {
  config: DuctConfig;
  sidebarOpen: boolean;
  selection: SelectionTarget;
  inspectorOpen: boolean;
  dragSnapStep?: 10 | 20 | 50 | 0;
  onChangeDragSnapStep?: (step: 10 | 20 | 50 | 0) => void;
  flangeDragSupported?: boolean;
  flangeDragEnabled?: boolean;
  onToggleFlangeDrag?: () => void;
  alwaysShowDragSnapBar?: boolean;
  dragSnapBarTitle?: string;
  statusDimsText?: string;
  splitModeLabelOverride?: string;
  onResetProduct?: () => void;
  onClearSelection: () => void;
  onOpenInspector: (target: NonNullable<SelectionTarget>) => void;
  onExpandSidebar: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  compact?: boolean;
}

function ViewportOverlaysInner({
  config,
  sidebarOpen,
  selection,
  inspectorOpen,
  dragSnapStep = 10,
  onChangeDragSnapStep,
  flangeDragSupported = false,
  flangeDragEnabled = false,
  onToggleFlangeDrag,
  alwaysShowDragSnapBar = false,
  dragSnapBarTitle,
  statusDimsText,
  splitModeLabelOverride,
  onResetProduct,
  onClearSelection,
  onOpenInspector,
  onExpandSidebar,
  onCameraPreset,
  compact = false,
}: ViewportOverlaysProps) {
  const isTech = config.materialMode === 'technical';
  const matLabel = SHEET_MATERIAL_LABELS[config.sheetMaterial];
  const c1Label = END_CONNECTION_SHORT_LABELS[config.c1.type];
  const c2Label = END_CONNECTION_SHORT_LABELS[config.c2.type];
  const endsSummary =
    c1Label === c2Label
      ? `2× ${c1Label}`
      : `Kết nối 1: ${c1Label} • Kết nối 2: ${c2Label}`;

  const pillText = selection
    ? selection.kind === 'piece'
      ? { prefix: 'Đang chọn mảnh:', code: selection.partCode }
      : selection.kind === 'end'
        ? { prefix: 'Đang chọn:', code: END_LABELS[selection.endKey] }
        : selection.kind === 'seam'
          ? { prefix: 'Đang chọn mí:', code: CORNER_SHORT_LABELS[selection.cornerId] }
          : selection.kind === 'edge'
            ? { prefix: 'Đang chọn cạnh:', code: FOLD_EDGE_DEFS[selection.edgeId].shortLabel }
            : (() => {
                const feat = config.faceFeatures?.find((f) => f.id === selection.featureId);
                if (!feat) return { prefix: 'Đang chọn:', code: 'Phụ kiện mặt' };
                const faceName = FACE_SHORT_LABELS[feat.face];
                const cat = feat.featureCategory ?? 'hole_collar';
                if (cat === 'inspection_hatch') {
                  return {
                    prefix: 'Đang chọn:',
                    code: `Nắp thăm ${Math.round(feat.rectWidthMm)}×${Math.round(feat.rectLengthMm)} (${faceName})`,
                  };
                }
                if (cat === 'access_door') {
                  const lbl = feat.accessDoorVariant === 'ei_fire' ? 'Cửa thăm EI' : 'Cửa thăm tôn';
                  return {
                    prefix: 'Đang chọn:',
                    code: `${lbl} ${Math.round(feat.rectWidthMm)}×${Math.round(feat.rectLengthMm)} (${faceName})`,
                  };
                }
                if (cat === 'threaded_nipple') {
                  return {
                    prefix: 'Đang chọn:',
                    code: `Ống ren D${Math.round(feat.diameterMm)}×${Math.round(feat.nippleLengthMm ?? 50)} (${faceName})`,
                  };
                }
                if (cat === 'hanging_lug') {
                  const style = feat.lugStyle === 'u_bracket' ? 'U' : 'V';
                  return {
                    prefix: 'Đang chọn:',
                    code: `Tai treo ${style} D${feat.lugHoleDiameterMm ?? 12} (${faceName})`,
                  };
                }
                if (cat === 'tie_rod') {
                  const sz = feat.tieRodSize ?? 'M10';
                  const ax = feat.tieRodAxis === 'horizontal' ? 'Trái↔Phải' : 'Trên↔Dưới';
                  return {
                    prefix: 'Đang chọn:',
                    code: `Tyren ${sz} (${ax})`,
                  };
                }
                if (cat === 'inner_v_stiffener') {
                  const sp = (feat.stiffenerVSpec ?? 'V30x30').replace('x', '×');
                  return {
                    prefix: 'Đang chọn:',
                    code: `Thanh V trong ${sp} (${faceName})`,
                  };
                }
                if (cat === 'outer_v_frame') {
                  const sp = (feat.stiffenerVSpec ?? 'V30x30').replace('x', '×');
                  const extra = feat.outerVFrameTieRodEnabled
                    ? ` + ${feat.outerVFrameTieRodCount ?? 2}× ${feat.tieRodSize ?? 'M10'}`
                    : '';
                  return {
                    prefix: 'Đang chọn:',
                    code: `Khung V ngoài ${sp}${extra}`,
                  };
                }
                const shape =
                  feat.holeType === 'round'
                    ? `Tròn Ø${Math.round(feat.diameterMm)}`
                    : feat.holeType === 'oval'
                      ? `Elip D${Math.round(feat.diameterMm)}`
                      : `Vuông ${Math.round(feat.rectWidthMm)}×${Math.round(feat.rectLengthMm)}`;
                return {
                  prefix: 'Đang chọn lỗ:',
                  code: `${shape} (${faceName})`,
                };
              })()
    : null;

  const showSnapBar =
    Boolean(onChangeDragSnapStep) &&
    (selection?.kind === 'feature' ||
      (flangeDragSupported && flangeDragEnabled) ||
      alwaysShowDragSnapBar);

  return (
    <>
      {/* Top-Left Floating Expand Button, Selected Target Pill, Flange Drag Switch & Snap Bar */}
      <div className="absolute top-3 left-3 z-20 flex max-w-[calc(100%-9.5rem)] flex-wrap items-center gap-2">
        {!sidebarOpen && (
          <button
            id="btn-expand-sidebar"
            type="button"
            onClick={onExpandSidebar}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a3950] bg-[#0e141e]/90 px-3 py-1.5 text-xs font-medium text-sky-200 shadow-lg backdrop-blur-md transition-colors hover:border-sky-500/60 hover:bg-[#162030] hover:text-white"
            title="Mở lại bảng điều khiển bên trái"
          >
            <PanelLeftOpen className="h-4 w-4 text-sky-400" />
            <span>Bảng điều khiển</span>
          </button>
        )}

        {flangeDragSupported && onToggleFlangeDrag && (
          <button
            id="btn-toggle-flange-drag"
            type="button"
            role="switch"
            aria-checked={flangeDragEnabled}
            onClick={onToggleFlangeDrag}
            title={
              flangeDragEnabled
                ? 'Đang BẬT: Giữ chuột trái kéo trực tiếp đầu kết nối trên 3D để đổi dạng côn thu (bấm để tắt)'
                : 'Đang TẮT: Khóa kéo thả đầu bích để xoay camera tự do (bấm để bật kéo thả mặt bích 3D)'
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-lg backdrop-blur-md transition-all ${
              flangeDragEnabled
                ? 'border-sky-400/65 bg-sky-500/22 text-sky-100 hover:bg-sky-500/30'
                : 'border-[#27354c] bg-[#0e1522]/90 text-slate-300 hover:border-[#394d6d] hover:text-white'
            }`}
          >
            <Move className={`h-3.5 w-3.5 ${flangeDragEnabled ? 'text-sky-300' : 'text-slate-400'}`} />
            <span>Kéo thả mặt bích</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                flangeDragEnabled ? 'bg-sky-400' : 'bg-slate-600/80'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                  flangeDragEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        )}

        {selection && pillText && (
          <div
            id="pill-selected-part"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/55 bg-sky-500/18 px-2.5 py-1 text-xs font-medium text-sky-100 shadow-lg backdrop-blur-md"
          >
            <span>{pillText.prefix}</span>
            <strong className="font-mono font-bold text-white">{pillText.code}</strong>
            {!inspectorOpen && (
              <button
                id="btn-pill-open-inspector"
                type="button"
                onClick={() => onOpenInspector(selection)}
                title="Mở thẻ tùy chỉnh nhanh (hoặc nhấn đúp lên đối tượng)"
                className="ml-0.5 inline-flex items-center gap-1 rounded bg-sky-400/20 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-100 transition-colors hover:bg-sky-400/35 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                <Sliders className="h-3 w-3" />
                <span>Chỉnh</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Bỏ chọn"
              className="rounded p-0.5 text-sky-200 hover:bg-sky-400/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {showSnapBar && onChangeDragSnapStep && (
          <div
            id="pill-drag-snap-bar"
            className="inline-flex items-center gap-0.5 rounded-lg border border-[#2a3b55] bg-[#0e1522]/92 px-1.5 py-1 text-[10.5px] text-slate-300 shadow-lg backdrop-blur-md"
            title={
              dragSnapBarTitle ??
              'Giữ chuột trái kéo trực tiếp lỗ và phụ kiện đang chọn trên mặt ống'
            }
          >
            <Move className="mr-0.5 h-3 w-3 text-sky-400" />
            <span className="mr-1 hidden sm:inline">Bước kéo:</span>
            {SNAP_STEPS.map((st) => {
              const active = dragSnapStep === st;
              return (
                <button
                  key={st}
                  id={`btn-pill-snap-${st}`}
                  type="button"
                  onClick={() => onChangeDragSnapStep(st)}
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
      </div>

      {/* Top-Right Shared Reset Button (`Về mặc định` — applies across all products) */}
      {onResetProduct && (
        <div className="absolute top-3 right-3 z-20">
          <button
            id="btn-reset-product"
            type="button"
            onClick={onResetProduct}
            title="Đặt lại toàn bộ thông số của sản phẩm đang mở về cấu hình mặc định ban đầu"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#28364d] bg-[#0e141e]/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 shadow-lg backdrop-blur-md transition-colors hover:border-amber-400/55 hover:bg-[#1a2434] hover:text-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
            <span>Về mặc định</span>
          </button>
        </div>
      )}

      {/* Bottom-Left: Compact Status Pill / Technical Color Legend */}
      <div className={`pointer-events-none absolute bottom-3 left-3 z-10 flex flex-col gap-1.5 ${compact ? 'max-w-[58%]' : ''}`}>
        {isTech && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-[#253247] bg-[#0e141e]/90 px-2.5 py-1 text-[10.5px] text-slate-200 backdrop-blur-md">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#e13f3f]" />
              <span>Mí kép (+31)</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#2f7cf6]" />
              <span>Mí đơn (+7)</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#eab308]" />
              <span>Bích</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#22c55e]" />
              <span>Chấn 90°</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs bg-[#f59e0b]" />
              <span>Mí hàn</span>
            </span>
          </div>
        )}

        <div className="inline-flex w-fit flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-[#222e40] bg-[#0e141e]/80 px-2.5 py-1 font-mono text-[10.5px] text-slate-300 backdrop-blur-md">
          <span className="font-semibold text-sky-300">
            {statusDimsText ?? `${config.W} × ${config.H} × L${config.L} mm`}
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-sans text-slate-200">
            {matLabel} <span className="font-mono">{config.thickness}</span> mm
          </span>
          {!compact && (
            <>
              <span className="text-slate-600">|</span>
              <span className="font-sans text-amber-200/90">{endsSummary}</span>
              <span className="text-slate-600">|</span>
              <span className={`font-sans ${config.freeMergeMode ? 'font-semibold text-emerald-300' : 'text-slate-300'}`}>
                {splitModeLabelOverride ??
                  (config.freeMergeMode ? 'Ghép mảnh tự do' : SPLIT_MODE_LABELS[config.splitMode])}
              </span>
              <span className="text-slate-600">|</span>
              <span
                className={`font-sans font-medium ${
                  config.seamState === 'seamed' ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {config.seamState === 'seamed' ? 'Đã gò mí' : 'Chưa gò mí'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Bottom-Right: Clean Camera View Presets */}
      <div
        className="absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-lg border border-[#243145] bg-[#0e141e]/85 p-1 backdrop-blur-md"
        role="group"
        aria-label="Góc nhìn 3D"
      >
        <button
          id="cam-iso"
          type="button"
          onClick={() => onCameraPreset('iso')}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-[#1e2a3c] hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          title="Góc nhìn phối cảnh 3/4"
        >
          <Box className="h-3.5 w-3.5" />
          {!compact && <span className="hidden sm:inline">Phối cảnh</span>}
        </button>
        <button
          id="cam-seam-closeup"
          type="button"
          onClick={() => onCameraPreset('seam_closeup')}
          className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-200 transition-colors hover:bg-sky-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          title="Phóng cận cảnh mặt cắt góc mí ghép"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span>{compact ? 'Soi mí' : 'Soi góc mí'}</span>
        </button>
        <button
          id="cam-front"
          type="button"
          onClick={() => onCameraPreset('front_section')}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-[#1e2a3c] hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          title="Nhìn trực diện tiết diện lòng ống"
        >
          <Square className="h-3.5 w-3.5" />
          {!compact && <span className="hidden sm:inline">Mặt cắt</span>}
        </button>
        <button
          id="cam-top"
          type="button"
          onClick={() => onCameraPreset('top')}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-[#1e2a3c] hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          title="Nhìn từ trên xuống"
        >
          <Eye className="h-3.5 w-3.5" />
          {!compact && <span className="hidden sm:inline">Mặt bằng</span>}
        </button>
        <button
          id="cam-reset"
          type="button"
          onClick={() => onCameraPreset('reset')}
          className="inline-flex items-center justify-center rounded-md p-1 text-slate-400 transition-colors hover:bg-[#1e2a3c] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          title="Đặt lại góc nhìn mặc định"
          aria-label="Đặt lại góc nhìn"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </>
  );
}

export const ViewportOverlays = memo(ViewportOverlaysInner);
