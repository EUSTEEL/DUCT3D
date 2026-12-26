/**
 * Pure numeric parsing, sanitization, rounding, and stepping helpers for `NumericDraftInput`.
 * Supports negative numbers when `min < 0`, decimal `.` / `,` when `step` or bounds are decimal,
 * and ArrowUp/ArrowDown stepping from the current live `draft` string instead of stale props.
 */

function countFractionDigits(n: number): number {
  if (!Number.isFinite(n) || Number.isInteger(n)) return 0;
  const s = String(n);
  if (s.includes('e-') || s.includes('E-')) {
    const [, exp] = s.split(/[eE]-/);
    return Math.min(6, Number(exp) || 0);
  }
  const dotIdx = s.indexOf('.');
  return dotIdx >= 0 ? Math.min(6, s.length - dotIdx - 1) : 0;
}

export function inferDecimalPlaces(min: number, max: number, step: number): number {
  return Math.max(
    countFractionDigits(step),
    countFractionDigits(min),
    countFractionDigits(max)
  );
}

export function clampAndRoundNumeric(
  val: number,
  min: number,
  max: number,
  decimals: number
): number {
  const factor = decimals > 0 ? 10 ** decimals : 1;
  const rounded = decimals > 0 ? Math.round(val * factor) / factor : Math.round(val);
  const clamped = Math.max(min, Math.min(max, rounded));
  const normalized = decimals > 0 ? Number(clamped.toFixed(decimals)) : Math.round(clamped);
  return Object.is(normalized, -0) ? 0 : normalized;
}

export function sanitizeNumericDraftString(
  raw: string,
  allowNegative: boolean,
  allowDecimal: boolean
): string {
  let out = '';
  let hasMinus = false;
  let hasDot = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (ch === '-' && allowNegative && !hasMinus && out.length === 0) {
      hasMinus = true;
      out += '-';
    } else if ((ch === '.' || ch === ',') && allowDecimal && !hasDot) {
      hasDot = true;
      out += '.';
    }
  }
  return out;
}

export function parseNumericDraft(
  raw: string | null,
  _fallbackValue: number,
  min: number,
  max: number,
  step: number
): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  const decimals = inferDecimalPlaces(min, max, step);
  return clampAndRoundNumeric(parsed, min, max, decimals);
}

export function stepNumericDraft(
  draft: string | null,
  currentValue: number,
  delta: number,
  min: number,
  max: number,
  step: number
): number {
  const decimals = inferDecimalPlaces(min, max, step);
  const parsedDraft = parseNumericDraft(draft, currentValue, min, max, step);
  const base = parsedDraft !== null ? parsedDraft : currentValue;
  return clampAndRoundNumeric(base + delta, min, max, decimals);
}
