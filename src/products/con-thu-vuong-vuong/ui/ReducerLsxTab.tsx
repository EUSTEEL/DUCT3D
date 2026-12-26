import { useState } from 'react';
import { Check, ClipboardCopy, FileCode2, Play, Upload } from 'lucide-react';
import { parseReducerLsx, sanitizeReducerJson } from '../rules';
import type { ReducerConfig } from '../types';

interface ReducerLsxTabProps {
  config: ReducerConfig;
  onApplyConfig: (patch: Partial<ReducerConfig>) => void;
}

const SAMPLE_LINES = [
  'Côn thu 600x400 - 400x250 L500 cân 2 đầu TDC Tôn 0.75',
  'Côn thu 800x500 - 500x300 L600 phẳng dưới phẳng trái Bích V40 Tôn 0.95',
  'Côn thu 700x350 - 450x350 L500 phẳng trái Inox 0.8 Nẹp C',
];

export function ReducerLsxTab({ config, onApplyConfig }: ReducerLsxTabProps) {
  const [rawText, setRawText] = useState(SAMPLE_LINES[0]);
  const [notes, setNotes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonNotice, setJsonNotice] = useState<string | null>(null);

  const handleParse = () => {
    const parsed = parseReducerLsx(rawText, config.sheetMaterial);
    setNotes(parsed.notes);
    const patch: Partial<ReducerConfig> = {};
    if (parsed.A !== undefined) patch.A = parsed.A;
    if (parsed.B !== undefined) patch.B = parsed.B;
    if (parsed.C !== undefined) patch.C = parsed.C;
    if (parsed.D !== undefined) patch.D = parsed.D;
    if (parsed.L !== undefined) patch.L = parsed.L;
    if (parsed.offsetX !== undefined) patch.offsetX = parsed.offsetX;
    if (parsed.offsetY !== undefined) patch.offsetY = parsed.offsetY;
    if (parsed.sheetMaterial !== undefined) patch.sheetMaterial = parsed.sheetMaterial;
    if (parsed.thickness !== undefined) patch.thickness = parsed.thickness;
    if (parsed.c1 !== undefined) patch.c1 = parsed.c1;
    if (parsed.c2 !== undefined) patch.c2 = parsed.c2;
    if (Object.keys(patch).length > 0) {
      onApplyConfig(patch);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleImportJson = () => {
    const res = sanitizeReducerJson(jsonText, config);
    if (!res.ok) {
      setJsonError(res.error);
      setJsonNotice(null);
      return;
    }
    setJsonError(null);
    onApplyConfig(res.patch);
    setJsonNotice(
      res.warnings.length > 0
        ? `Đã nạp cấu hình JSON (${res.warnings.join(' ')})`
        : 'Đã nạp cấu hình JSON vào mô hình 3D.'
    );
    setJsonText('');
  };

  return (
    <div className="space-y-4 pb-5">
      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Nhập nhanh dòng lệnh sản xuất (LSX)
        </h2>
        <textarea
          id="input-reducer-lsx"
          rows={3}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Ví dụ: Côn thu 600x400 - 400x250 L500 phẳng dưới 2 đầu TDC Tôn 0.75"
          className="w-full rounded-lg border border-[#243145] bg-[#0d131d] p-2.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-500/60"
        />
        <button
          id="btn-apply-reducer-lsx"
          type="button"
          onClick={handleParse}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500/22 px-3 py-2 text-xs font-semibold text-sky-100 ring-1 ring-sky-400/45 transition-colors hover:bg-sky-500/32 hover:text-white"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Áp dụng dòng LSX vào mô hình 3D</span>
        </button>

        {notes.length > 0 && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2 text-[11px] text-emerald-200">
            <div className="mb-1 font-semibold">Đã nhận diện:</div>
            <ul className="list-disc space-y-0.5 pl-4 text-[10.5px]">
              {notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-1 pt-1">
          <div className="text-[10px] font-semibold text-slate-500 uppercase">Mẫu nhập nhanh:</div>
          {SAMPLE_LINES.map((sample, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setRawText(sample)}
              className="block w-full rounded border border-[#212d40] bg-[#131a26] px-2 py-1 text-left font-mono text-[10px] text-slate-300 transition-colors hover:border-sky-500/45 hover:text-sky-200"
            >
              {sample}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2 border-t border-[#1e2838] pt-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            <FileCode2 className="h-3.5 w-3.5" />
            <span>Sao chép / Nhập JSON cấu hình</span>
          </h2>
          <button
            type="button"
            onClick={handleCopyJson}
            className="inline-flex items-center gap-1 rounded border border-[#26354d] bg-[#151e2c] px-2 py-1 text-[10.5px] font-medium text-sky-200 hover:border-sky-400/50"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <ClipboardCopy className="h-3 w-3" />}
            <span>{copied ? 'Đã sao chép' : 'Sao chép JSON'}</span>
          </button>
        </div>

        <textarea
          rows={3}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          placeholder="Dán chuỗi JSON cấu hình Côn thu vuông - vuông vào đây..."
          className="w-full rounded-lg border border-[#243145] bg-[#0d131d] p-2 font-mono text-[10.5px] text-slate-200 outline-none focus:border-sky-500/60"
        />
        {jsonError && <p className="text-[10.5px] text-red-300">{jsonError}</p>}
        {jsonNotice && <p className="text-[10.5px] text-emerald-300">{jsonNotice}</p>}
        <button
          type="button"
          disabled={!jsonText.trim()}
          onClick={handleImportJson}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#283850] bg-[#151f2e] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Nhập cấu hình JSON</span>
        </button>
      </section>
    </div>
  );
}
