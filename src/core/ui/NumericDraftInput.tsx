import { useState } from 'react';
import {
  inferDecimalPlaces,
  parseNumericDraft,
  sanitizeNumericDraftString,
  stepNumericDraft,
} from './numericDraftUtils';

interface NumericDraftInputProps {
  id: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  ariaLabel?: string;
  title?: string;
  className?: string;
  onCommit: (next: number) => void;
}

/**
 * Reusable keyboard-friendly numeric input:
 * Uses nullable string draft (`null` when idle) so users can select, delete all digits,
 * and type integers, negative numbers (when `min < 0`), or decimals (when `step`/`min`/`max`
 * are fractional, accepting both `.` and `,`) freely without mid-keystroke clamping; commits
 * normalized [min, max] on Enter or onBlur, and supports Escape / ArrowUp / ArrowDown
 * stepping directly from the live `draft`.
 */
export function NumericDraftInput({
  id,
  value,
  min,
  max,
  step = 1,
  ariaLabel,
  title,
  className = '',
  onCommit,
}: NumericDraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const allowNegative = min < 0;
  const decimals = inferDecimalPlaces(min, max, step);
  const allowDecimal = decimals > 0;

  const commitDraft = (raw: string | null) => {
    setDraft(null);
    const next = parseNumericDraft(raw, value, min, max, step);
    if (next !== null && next !== value) {
      onCommit(next);
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={allowDecimal ? 'decimal' : allowNegative ? 'text' : 'numeric'}
      autoComplete="off"
      aria-label={ariaLabel}
      title={title}
      value={draft ?? String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => {
        setDraft(sanitizeNumericDraftString(e.target.value, allowNegative, allowDecimal));
      }}
      onBlur={() => commitDraft(draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(null);
          e.currentTarget.blur();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          const next = stepNumericDraft(draft, value, step, min, max, step);
          setDraft(String(next));
          if (next !== value) onCommit(next);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const next = stepNumericDraft(draft, value, -step, min, max, step);
          setDraft(String(next));
          if (next !== value) onCommit(next);
        }
      }}
      className={className}
    />
  );
}
