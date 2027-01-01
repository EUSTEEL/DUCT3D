import { describe, expect, it } from 'vitest';
import { buildExportableDxfString } from '../export/dxfExporter';
import { buildExportableSvgString, contourToSvgPath } from '../export/flatPatternSvgExport';
import { DEFAULT_DUCT_CONFIG, parseStraightDuctLsx } from '../rules/ductRules';
import { sanitizeStraightDuctJson } from '../rules/jsonSanitizer';
import type { EditableContour2D, FlatPatternDocument, FlatPatternPiece } from '../types/flatPattern2d';
import {
  inferDecimalPlaces,
  parseNumericDraft,
  sanitizeNumericDraftString,
  stepNumericDraft,
} from '../ui/numericDraftUtils';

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

describe('P0-6: Kiểm duyệt JSON an toàn (sanitizeStraightDuctJson)', () => {
  it('từ chối JSON sai cú pháp, null, mảng [] và kiểu nguyên thủy với thông báo tiếng Việt rõ ràng', () => {
    const baseStraight = { ...DEFAULT_DUCT_CONFIG };

    for (const bad of ['{invalid', 'null', '[]', '"text"', '123']) {
      const r1 = sanitizeStraightDuctJson(bad, baseStraight);
      expect(r1.ok).toBe(false);
      if (!r1.ok) expect(r1.error.length).toBeGreaterThan(8);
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
});

describe('P1-12: Bộ đọc LSX Ống thẳng — Không bắt nhầm V40x40/V80x30, chuẩn hóa dấu phẩy "," & nhận "Tôn mạ kẽm"', () => {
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
});

function createMockPiece(overrides?: Partial<FlatPatternPiece>): FlatPatternPiece {
  const cutPolygon = [
    { x: 0, y: 0 },
    { x: 400, y: 0 },
    { x: 400, y: 600 },
    { x: 0, y: 600 },
  ];
  return {
    id: 'piece-1',
    partCode: '1-A',
    name: 'Mảnh thử nghiệm',
    subtitle: '400×600',
    isEndCap: false,
    widthMm: 400,
    heightMm: 600,
    areaM2: 0.24,
    bendCount: 0,
    originX: 0,
    originY: 0,
    outerContour: {
      id: 'outer-1',
      closed: true,
      vertices: cutPolygon.map((pt, i) => ({ id: `v${i}`, x: pt.x, y: pt.y })),
      segments: [],
    },
    cutPolygon,
    zoneFills: [],
    bendLines: [],
    foldLines: [],
    ribLines: [],
    wallLabels: [],
    dimensions: [],
    callouts: [],
    centerLabelPos: { x: 200, y: 300 },
    limitCheck: {
      sheetWidthMm: 1200,
      sheetLengthMm: 6000,
      rollFormerLimitMm: 1900,
      orientation: 'ngang_chuan',
      exceedsSheetLimit: false,
      requiresNoiC: false,
      exceedsRollFormer: false,
      statusText: 'Đạt khổ chuẩn',
      severity: 'ok',
    },
    viewingFaceNote: 'Mặt trong',
    ...overrides,
  };
}

function createMockDoc(
  piece: FlatPatternPiece,
  bounds?: Partial<FlatPatternDocument['bounds']>
): FlatPatternDocument {
  return {
    title: 'Bản vẽ kiểm thử',
    specSummary: '400×600',
    materialLabel: 'Tôn mạ kẽm',
    thicknessMm: 0.75,
    sheetWidthMm: 1200,
    sheetLengthMm: 6000,
    rollFormerLimitMm: 1900,
    ribPitchMm: 210,
    totalAreaM2: 0.24,
    pieces: [piece],
    bounds: {
      minX: -140,
      minY: -150,
      maxX: 540,
      maxY: 750,
      width: 680,
      height: 900,
      ...bounds,
    },
    exportFileName: 'test-flat',
  };
}

describe('PDF-1 / PDF-3 / DXF-1: Khóa sai số xuất bản vẽ in/PDF và khung $EXTMIN/$EXTMAX DXF', () => {
  it('PDF-1: buildExportableSvgString trừ đúng doc.bounds.minX/minY và chừa khoảng đầu khi có cảnh báo khổ tấm/chồng lấn', () => {
    const okDoc = createMockDoc(createMockPiece());
    const okSvg = buildExportableSvgString(okDoc, false);
    // offsetX = -(-140) + 60 = 200, offsetY = -(-150) + 145 + 60 = 355
    expect(okSvg).toContain('transform="translate(200, 355)"');
    expect(okSvg).toContain('preserveAspectRatio="xMidYMid meet"');

    const warnPiece = createMockPiece({
      hasOverlap2D: true,
      overlapWarning: 'Chồng lấn 2D',
      limitCheck: {
        ...createMockPiece().limitCheck,
        severity: 'danger',
        exceedsSheetLimit: true,
        statusText: 'Vượt khổ tấm',
      },
    });
    const warnDoc = createMockDoc(warnPiece);
    const warnSvg = buildExportableSvgString(warnDoc, false);
    // dual banner => extraTopWarnPad = 110 => offsetY = 150 + 145 + 60 + 110 = 465
    expect(warnSvg).toContain('transform="translate(200, 465)"');
  });

  it('PDF-3: contourToSvgPath tự fallback về cung tròn hoàn hảo khi lỗ oval suy biến (ovalStraightSMm <= 0.05)', () => {
    const degOval: EditableContour2D = {
      id: 'hole-deg-oval',
      closed: true,
      vertices: [
        { id: 'v0', x: 100, y: 100 },
        { id: 'v1', x: 100, y: 100 },
      ],
      segments: [],
      cutoutPrimitive: {
        kind: 'oval',
        cx: 200,
        cy: 300,
        widthMm: 160,
        heightMm: 160,
        ovalBMm: 160,
        ovalAMm: 160,
        ovalStraightSMm: 0.01,
        majorDirX: 1,
        majorDirY: 0,
      },
    };
    const path = contourToSvgPath(degOval);
    expect(path).toBe('M 120 300 A 80 80 0 1 1 280 300 A 80 80 0 1 1 120 300 Z');
  });

  it('PDF-3: buildExportableSvgString xoay chữ thập tâm lỗ khớp với axisXDirX/Y (ví dụ 45°)', () => {
    const invSqrt2 = Math.SQRT1_2;
    const rotatedHole: EditableContour2D = {
      id: 'hole-rot-45',
      closed: true,
      vertices: [
        { id: 'r0', x: 150, y: 250 },
        { id: 'r1', x: 250, y: 250 },
        { id: 'r2', x: 250, y: 350 },
        { id: 'r3', x: 150, y: 350 },
      ],
      segments: [],
      cutoutPrimitive: {
        kind: 'rect',
        cx: 200,
        cy: 300,
        widthMm: 120,
        heightMm: 80,
        unrotatedWidthMm: 120,
        unrotatedHeightMm: 80,
        axisXDirX: invSqrt2,
        axisXDirY: invSqrt2,
      },
    };
    const doc = createMockDoc(createMockPiece({ innerContours: [rotatedHole] }));
    const svg = buildExportableSvgString(doc, false);
    // hx = hy = min(18, max(8, w*0.24)) = 18 => 18 * sqrt(2)/2 = 12.728 => 200 ± 12.728 = 187.272 / 212.728
    expect(svg).toContain('x1="187.272" y1="287.272" x2="212.728" y2="312.728"');
    expect(svg).toContain('x1="212.728" y1="287.272" x2="187.272" y2="312.728"');
  });

  it('DXF-1: buildExportableDxfString ghi nhận đủ 2 chỏm bán nguyệt oval vào $EXTMIN/$EXTMAX và giữ nguyên LWPOLYLINE lớp CUT', () => {
    // Mảnh nhỏ hơn lỗ oval cố ý để kiểm chứng $EXTMIN/$EXTMAX thực sự lấy tới chỏm bán nguyệt oval
    const smallOuter = [
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      { x: 300, y: 300 },
      { x: 100, y: 300 },
    ];
    const ovalContour: EditableContour2D = {
      id: 'hole-oval-ext',
      closed: true,
      vertices: [],
      segments: [],
      cutoutPrimitive: {
        kind: 'oval',
        cx: 200,
        cy: 200,
        widthMm: 360,
        heightMm: 120,
        ovalBMm: 120, // r = 60
        ovalAMm: 360,
        ovalStraightSMm: 240, // halfS = 120 => chỏm trái x = 200 - 120 - 60 = 20, chỏm phải x = 200 + 120 + 60 = 380
        majorDirX: 1,
        majorDirY: 0,
      },
    };
    const piece = createMockPiece({
      widthMm: 200,
      heightMm: 200,
      cutPolygon: smallOuter,
      outerContour: {
        id: 'outer-small',
        closed: true,
        vertices: smallOuter.map((pt, i) => ({ id: `sv${i}`, x: pt.x, y: pt.y })),
        segments: [],
      },
      innerContours: [ovalContour],
    });
    const doc = createMockDoc(piece, { minX: 0, minY: 0, maxX: 400, maxY: 400, width: 400, height: 400 });
    const dxf = buildExportableDxfString(doc);

    // Đọc $EXTMIN (group 10) và $EXTMAX (group 10) từ DXF header
    const extMinMatch = dxf.match(/\$EXTMIN\r?\n\s*10\r?\n([-\d.]+)/);
    const extMaxMatch = dxf.match(/\$EXTMAX\r?\n\s*10\r?\n([-\d.]+)/);
    expect(extMinMatch).not.toBeNull();
    expect(extMaxMatch).not.toBeNull();
    const extMinX = Number(extMinMatch![1]);
    const extMaxX = Number(extMaxMatch![1]);

    // Nếu không track chỏm bán nguyệt thì extMinX ~ 80 (hoặc 100 - pad), extMaxX ~ 320;
    // Khi track đúng chỏm bán nguyệt (20..380) cộng biên khung DXF (20mm): extMinX <= 20, extMaxX >= 380
    expect(extMinX).toBeLessThanOrEqual(20);
    expect(extMaxX).toBeGreaterThanOrEqual(380);
    // Đảm bảo LWPOLYLINE oval trên lớp CUT vẫn giữ nguyên 2 cung bulge = 1
    expect(dxf).toContain('\nCUT\n');
    expect(dxf).toMatch(/\n42\r?\n1\r?\n/);
  });
});
