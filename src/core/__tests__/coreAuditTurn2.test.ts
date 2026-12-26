import { describe, expect, it } from 'vitest';
import { DEFAULT_DUCT_CONFIG, parseStraightDuctLsx } from '../rules/ductRules';
import { sanitizeStraightDuctJson } from '../rules/jsonSanitizer';
import {
  inferDecimalPlaces,
  parseNumericDraft,
  sanitizeNumericDraftString,
  stepNumericDraft,
} from '../ui/numericDraftUtils';
import {
  createDefaultReducerConfig,
  parseReducerLsx,
  sanitizeReducerJson,
} from '../../products/con-thu-vuong-vuong/rules';

describe('P0-4: NumericDraftInput — Hỗ trợ số âm, thập phân và phím ArrowUp/ArrowDown theo draft', () => {
  it('cho phép nhập dấu âm "-" khi min < 0 và chặn dấu "-" khi min >= 0', () => {
    expect(sanitizeNumericDraftString('-125', true, false)).toBe('-125');
    expect(sanitizeNumericDraftString('--12-5a', true, false)).toBe('-125');
    expect(sanitizeNumericDraftString('-125', false, false)).toBe('125');
    expect(parseNumericDraft('-100', 0, -1500, 1500, 10)).toBe(-100);
    expect(parseNumericDraft('-', 25, -1500, 1500, 10)).toBeNull();
  });

  it('hỗ trợ dấu "." và "," khi step/min là số thập phân (dày Tai treo 1.2..6, step 0.5)', () => {
    expect(inferDecimalPlaces(1.2, 6, 0.5)).toBe(1);
    expect(sanitizeNumericDraftString('1.5', false, true)).toBe('1.5');
    expect(sanitizeNumericDraftString('2,5', false, true)).toBe('2.5');
    expect(sanitizeNumericDraftString('1.5.8', false, true)).toBe('1.58');
    expect(parseNumericDraft('1.5', 2, 1.2, 6, 0.5)).toBe(1.5);
    expect(parseNumericDraft('2,5', 2, 1.2, 6, 0.5)).toBe(2.5);
    // ArrowDown từ 2 với step 0.5 phải xuống 1.5 (KHÔNG bị Math.round(1.5)=2 kẹt vĩnh viễn!)
    expect(stepNumericDraft('2', 2, -0.5, 1.2, 6, 0.5)).toBe(1.5);
    expect(stepNumericDraft('1.5', 1.5, -0.5, 1.2, 6, 0.5)).toBe(1.2);
  });

  it('ArrowUp / ArrowDown tăng giảm dựa trên giá trị draft đang gõ thay vì value cũ', () => {
    // Người dùng đang gõ "-100" trong ô ΔX (value prop cũ vẫn là 0) rồi nhấn ArrowUp (+10)
    expect(stepNumericDraft('-100', 0, 10, -1500, 1500, 10)).toBe(-90);
    expect(stepNumericDraft('-100', 0, -10, -1500, 1500, 10)).toBe(-110);
    // Nếu draft đang rỗng hoặc chỉ có "-", fallback về currentValue
    expect(stepNumericDraft('-', 20, 5, -180, 180, 5)).toBe(25);
  });
});

describe('P0-6: Kiểm duyệt JSON an toàn (sanitizeStraightDuctJson & sanitizeReducerJson)', () => {
  it('từ chối JSON sai cú pháp, null, mảng [] và kiểu nguyên thủy với thông báo tiếng Việt rõ ràng', () => {
    const baseStraight = { ...DEFAULT_DUCT_CONFIG };
    const baseReducer = createDefaultReducerConfig();

    for (const bad of ['{invalid', 'null', '[]', '"text"', '123']) {
      const r1 = sanitizeStraightDuctJson(bad, baseStraight);
      expect(r1.ok).toBe(false);
      if (!r1.ok) expect(r1.error.length).toBeGreaterThan(8);

      const r2 = sanitizeReducerJson(bad, baseReducer);
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.error.length).toBeGreaterThan(8);
    }
  });

  it('làm sạch số bất hợp lệ, enum lạ và giữ nguyên tính toàn vẹn EndConnection trên Ống thẳng', () => {
    const base = { ...DEFAULT_DUCT_CONFIG };
    const raw = JSON.stringify({
      W: -50,
      H: 99999,
      L: 'not-a-number',
      sheetMaterial: 'titanium',
      splitMode: 'invalid_split',
      c1: { type: 'tdc_tdf' },
      c2: { type: 'unknown_end' },
      faceFeatures: [null, 42, { id: 'ok-1', enabled: true, face: 'top', holeType: 'round', diameterMm: 200 }],
    });

    const res = sanitizeStraightDuctJson(raw, base);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.patch.W).toBe(100);
      expect(res.patch.H).toBe(3000);
      expect(res.patch.L).toBeUndefined();
      expect(res.patch.sheetMaterial).toBe(base.sheetMaterial);
      expect(res.patch.splitMode).toBeUndefined();
      expect(res.patch.c1?.type).toBe('tdc_tdf');
      expect(res.patch.c1?.beChanEdges).toBeDefined();
      expect(res.patch.c2).toBeUndefined();
      expect(res.patch.faceFeatures).toHaveLength(1);
    }
  });

  it('lọc bỏ phụ kiện cấm (Thanh V trong / Khung V ngoài) và tự vá squareTransitions=null trên Côn thu', () => {
    const base = createDefaultReducerConfig();
    const raw = JSON.stringify({
      A: 700,
      B: 400,
      C: 400,
      D: 250,
      L: 500,
      squareTransitions: null,
      c1: { type: 'tdc_tdf' },
      faceFeatures: [
        { id: 'f-v-in', enabled: true, featureCategory: 'inner_v_stiffener', face: 'top', holeType: 'rect' },
        { id: 'f-v-out', enabled: true, featureCategory: 'outer_v_frame', face: 'top', holeType: 'rect' },
        { id: 'f-rod', enabled: true, featureCategory: 'tie_rod', face: 'top', holeType: 'round', tieRodSize: 'M10' },
        { id: 'f-door', enabled: true, featureCategory: 'access_door', face: 'right', holeType: 'rect', rectWidthMm: 200, rectLengthMm: 200 },
      ],
    });

    const res = sanitizeReducerJson(raw, base);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.patch.A).toBe(700);
      expect(res.patch.squareTransitions).toBeDefined();
      expect(res.patch.squareTransitions?.c1.top.enabled).toBe(false);
      // 2 phụ kiện cấm bị lọc bỏ, giữ lại 2 phụ kiện hợp lệ
      expect(res.patch.faceFeatures).toHaveLength(2);
      expect(res.patch.faceFeatures?.map((f) => f.id)).toEqual(['f-rod', 'f-door']);
      expect(res.warnings.some((w) => w.includes('Côn thu') || w.includes('không hỗ trợ'))).toBe(true);
    }
  });
});

describe('P1-12: Bộ đọc LSX — Không bắt nhầm V40x40/V80x30, chuẩn hóa dấu phẩy "," & nhận "Tôn mạ kẽm"', () => {
  it('parseStraightDuctLsx bỏ qua V40x40/V80x30 trước KT, hiểu dấu "," và "Tôn mạ kẽm 0,75"', () => {
    const p1 = parseStraightDuctLsx(
      'Ống gió 2 đầu bích V40x40, KT: 600x400, L1200, Tôn mạ kẽm 0,75',
      'inox'
    );
    expect(p1.W).toBe(600);
    expect(p1.H).toBe(400);
    expect(p1.L).toBe(1200);
    expect(p1.sheetMaterial).toBe('galvanized');
    expect(p1.thickness).toBe(0.75);
    expect(p1.c1?.type).toBe('bich_v_out');

    const p2 = parseStraightDuctLsx(
      'Ống gió bích V80x30 800×500 L1000 Tôn mạ kẽm 0.95',
      'inox'
    );
    expect(p2.W).toBe(800);
    expect(p2.H).toBe(500);
    expect(p2.sheetMaterial).toBe('galvanized');
    expect(p2.thickness).toBe(0.95);
    expect(p2.c1?.type).toBe('bich_v_out');
    expect(p2.c1?.bichVSpec).toBe('V80x30');
  });

  it('parseReducerLsx bỏ qua V40x40/V80x30 trước tiết diện, hiểu dấu "," và "Tôn mạ kẽm 0.75"', () => {
    const r1 = parseReducerLsx(
      'Côn thu 2 đầu Bích V40x40 600x400 - 400x250 L500 phẳng dưới Tôn mạ kẽm 0,75',
      'inox'
    );
    expect(r1.A).toBe(600);
    expect(r1.B).toBe(400);
    expect(r1.C).toBe(400);
    expect(r1.D).toBe(250);
    expect(r1.L).toBe(500);
    expect(r1.sheetMaterial).toBe('galvanized');
    expect(r1.thickness).toBe(0.75);

    const r2 = parseReducerLsx(
      'Côn thu Bích V80x30 800×500 -> 500×300 L600 Tôn mạ kẽm 0.95',
      'inox'
    );
    expect(r2.A).toBe(800);
    expect(r2.B).toBe(500);
    expect(r2.C).toBe(500);
    expect(r2.D).toBe(300);
    expect(r2.thickness).toBe(0.95);
  });
});
