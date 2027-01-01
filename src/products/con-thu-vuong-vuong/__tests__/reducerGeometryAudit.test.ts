import { describe, expect, it } from 'vitest';
import {
  buildExportableDxfString,
} from '../../../core/export/dxfExporter';
import { createDefaultEndConnection, getSeamNotchDepthIntoBody } from '../../../core/rules/endConnectionRules';
import type { Point2D } from '../../../core/types/flatPattern2d';
import { createDefaultFaceFeature } from '../../../addons/face-features/rules';
import { buildReducerFlatPattern } from '../flatPattern2D';
import { buildUnfoldableReducerRig, disposeUnfoldableReducerRig, type ReducerHingeNode } from '../geometry3D';
import { solveReducerTieRodGeometry } from '../reducerFeatureHost';
import {
  createDefaultReducerConfig,
  detectReducerTdcInterference,
  getEndSeamStop3DMm,
  getMinValidLengthInfo,
  parseReducerLsx,
  resolveWallTransitions,
  sanitizeReducerJson,
} from '../rules';
import type { ReducerConfig } from '../types';

/** Strict segment-segment intersection test (excluding shared adjacent endpoints) */
function segmentsProperlyIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const eps = 1e-4;
  const cross = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);

  if (((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
      ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps))) {
    return true;
  }
  return false;
}

function polygonHasSelfIntersection(pts: readonly Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-3) continue;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent across wrap
      const c = pts[j];
      const d = pts[(j + 1) % n];
      if (Math.hypot(d.x - c.x, d.y - c.y) < 1e-3) continue;
      if (segmentsProperlyIntersect(a, b, c, d)) {
        return true;
      }
    }
  }
  return false;
}

function collectHingeChainAngle(node: ReducerHingeNode, prefix: string): number {
  let sum = 0;
  if (node.id.includes(prefix)) {
    sum += node.foldedAngleRad;
  }
  for (const ch of node.children) {
    sum += collectHingeChainAngle(ch, prefix);
  }
  return sum;
}

describe('Côn thu vuông - vuông — Kiểm toán Hình học 3D/2D/DXF & S Phôi', () => {
  it('P0-1: Đường bao CUT 2D/DXF không bao giờ tự cắt ở L_min và với mọi kiểu đầu kết nối không khấu mí', () => {
    const endTypes: ReducerConfig['c1']['type'][] = [
      'tdc_tdf',
      'plain',
      'be_chan',
      'lcct',
      'end_cap',
      'bich_u',
      'nep_c',
    ];

    for (const et of endTypes) {
      const base = createDefaultReducerConfig();
      const cfg: ReducerConfig = {
        ...base,
        A: 600,
        B: 400,
        C: 300,
        D: 200,
        offsetX: 0,
        offsetY: 0,
        c1: createDefaultEndConnection(et),
        c2: createDefaultEndConnection(et),
      };
      const minInfo = getMinValidLengthInfo(cfg);
      const cfgAtMin: ReducerConfig = { ...cfg, L: minInfo.minMm };
      const doc = buildReducerFlatPattern(cfgAtMin);

      for (const piece of doc.pieces) {
        expect(
          polygonHasSelfIntersection(piece.cutPolygon),
          `Tự cắt biên CUT trên mảnh ${piece.partCode} với đầu ${et} tại L=${cfgAtMin.L}`
        ).toBe(false);
        expect(piece.areaM2).toBeGreaterThan(0);
      }
    }
  });

  it('P0-1: Mí chéo không vượt lên vùng bích đầu (bodyTopY khớp đúng độ bù bích Kết nối 2)', () => {
    const base = createDefaultReducerConfig();
    const cfg: ReducerConfig = {
      ...base,
      A: 600,
      B: 400,
      C: 300,
      D: 200,
      L: 160,
      c1: createDefaultEndConnection('plain', { plainExtensionMm: 20 }),
      c2: createDefaultEndConnection('plain', { plainExtensionMm: 20 }),
    };
    const doc = buildReducerFlatPattern(cfg);
    for (const p of doc.pieces) {
      expect(polygonHasSelfIntersection(p.cutPolygon)).toBe(false);
      // Với plain +20 ở Kết nối 2, bodyTopY phải đúng bằng 20 mm (không bị điểm mí chéo kéo âm làm lệch shiftY)
      expect(p.bodyTopY).toBeCloseTo(20, 1);
    }
  });

  it('P0-2: Nẹp C 3D trên Côn thu gập đúng 180° (π rad), không gập lố 216° đâm vào thành ống', () => {
    const base = createDefaultReducerConfig();
    const cfg: ReducerConfig = {
      ...base,
      A: 600,
      B: 400,
      C: 400,
      D: 250,
      L: 400,
      c1: createDefaultEndConnection('nep_c'),
      c2: createDefaultEndConnection('nep_c'),
    };
    const rig = buildUnfoldableReducerRig(cfg);
    try {
      // Kiểm tra 1 mặt phẳng (không có parentAlpha) để tách biệt rõ 180° vs 216°
      const flatCfg: ReducerConfig = { ...cfg, offsetX: 0, offsetY: -75 }; // bottom flat (alpha = 0)
      const flatRig = buildUnfoldableReducerRig(flatCfg);
      try {
        const bottomPiece = flatRig.pieces.find((p) => p.walls.includes('bottom'));
        expect(bottomPiece).toBeDefined();
        const totalC1 = Math.abs(collectHingeChainAngle(bottomPiece!.rootNode, '-bottom-c1-nc'));
        const totalC2 = Math.abs(collectHingeChainAngle(bottomPiece!.rootNode, '-bottom-c2-nc'));
        expect(totalC1).toBeCloseTo(Math.PI, 3);
        expect(totalC2).toBeCloseTo(Math.PI, 3);
      } finally {
        disposeUnfoldableReducerRig(flatRig);
      }
    } finally {
      disposeUnfoldableReducerRig(rig);
    }
  });

  it('P0-5: Tyren uốn 50–100 mm trên Côn thu không đâm xuyên ê-cu, không giao cắt 2 đầu và không đè đường chấn Mặt chuyển vuông', () => {
    const base = createDefaultReducerConfig();
    // Ca 1: Lòng hẹp + dốc lớn ở cả 2 trục
    const tightCfg: ReducerConfig = {
      ...base,
      A: 240,
      B: 160,
      C: 100,
      D: 90,
      L: 180,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
    };
    const rodItem = createDefaultFaceFeature('top', 240, 160, 180, 'tie_rod');
    rodItem.tieRodAxis = 'vertical';
    rodItem.tieRodSize = 'M10';
    rodItem.axis1Centered = false;
    rodItem.axis1Ref = 'refB';
    rodItem.axis1OffsetMm = 18; // sát đầu nhỏ D=90

    const trTight = resolveWallTransitions(tightCfg);
    const solTight = solveReducerTieRodGeometry(rodItem, tightCfg, trTight);
    const hwClearM10 = 13.5; // nut 8.4 + washer 2 + sealant 3 (approximate minimum inner hardware stack)
    for (const end of [solTight.primaryEnd, solTight.oppositeEnd]) {
      if (end.isSloped) {
        const hPerp = end.bendApexDistMm * Math.cos(end.slopeAngleRad);
        expect(hPerp - end.bendTangentMm).toBeGreaterThanOrEqual(hwClearM10 - 0.5);
      }
    }
    expect(solTight.primaryEnd.bendApexDistMm + solTight.oppositeEnd.bendApexDistMm).toBeLessThanOrEqual(
      solTight.clearSpanMm
    );

    // Ca 2: Có Mặt chuyển vuông ở Kết nối 1 (80 mm) — đặt tyren sát đường gập chuyển vuông
    const collarCfg: ReducerConfig = {
      ...base,
      A: 600,
      B: 400,
      C: 400,
      D: 250,
      L: 400,
      squareTransitions: {
        c1: {
          top: { enabled: true, lengthMm: 80 },
          bottom: { enabled: true, lengthMm: 80 },
          left: { enabled: false, lengthMm: null },
          right: { enabled: false, lengthMm: null },
        },
        c2: {
          top: { enabled: false, lengthMm: null },
          bottom: { enabled: false, lengthMm: null },
          left: { enabled: false, lengthMm: null },
          right: { enabled: false, lengthMm: null },
        },
      },
    };
    const trCol = resolveWallTransitions(collarCfg);
    const rodNearFold = createDefaultFaceFeature('top', 600, 400, 400, 'tie_rod');
    rodNearFold.tieRodAxis = 'vertical';
    rodNearFold.tieRodSize = 'M10';
    rodNearFold.axis1Centered = false;
    rodNearFold.axis1Ref = 'refA';
    // Đặt ngay tại v = 80 mm (đúng đường chấn z1Bend = +120 mm)
    rodNearFold.axis1OffsetMm = 74;
    const solCol = solveReducerTieRodGeometry(rodNearFold, collarCfg, trCol);
    const z1BendTop = 400 * 0.5 - trCol.top.c1Mm; // +120 mm
    // Lỗ Ø12 (r=6 mm) tuyệt đối không được cắt đè lên đường chấn z1Bend
    expect(Math.abs(solCol.primaryEnd.pierceWorldMm.z - z1BendTop)).toBeGreaterThanOrEqual(6 + 1.5);
    expect(Math.abs(solCol.oppositeEnd.pierceWorldMm.z - z1BendTop)).toBeGreaterThanOrEqual(6 + 1.5);
  });

  it('P1-1: Độ sâu khấu mí 3D của Bích V ngoài / Bích V trong khớp tuyệt đối 2D/DXF', () => {
    const v30Out = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V30x30' });
    const v40Out = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V40x40' });
    const v50Out = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V50x50' });
    const v80Out = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V80x30' });
    const v40In = createDefaultEndConnection('bich_v_in', { bichVSpec: 'V40x40' });

    expect(getEndSeamStop3DMm(v30Out)).toBe(getSeamNotchDepthIntoBody(v30Out));
    expect(getEndSeamStop3DMm(v40Out)).toBe(getSeamNotchDepthIntoBody(v40Out));
    expect(getEndSeamStop3DMm(v50Out)).toBe(getSeamNotchDepthIntoBody(v50Out));
    expect(getEndSeamStop3DMm(v80Out)).toBe(getSeamNotchDepthIntoBody(v80Out));
    expect(getEndSeamStop3DMm(v40In)).toBe(getSeamNotchDepthIntoBody(v40In));
  });

  it('P1-3 + S Phôi 2 lỗ/tyren + DXF: FlatPatternDocument Côn thu có totalCutoutAreaM2 và trừ đúng 2 lỗ/tyren trên cả 2 trục', () => {
    for (const axis of ['vertical', 'horizontal'] as const) {
      const base = createDefaultReducerConfig();
      const rod = createDefaultFaceFeature(
        axis === 'vertical' ? 'top' : 'right',
        base.A,
        base.B,
        base.L,
        'tie_rod'
      );
      rod.face = axis === 'vertical' ? 'top' : 'right';
      rod.tieRodAxis = axis;
      rod.tieRodSize = 'M12'; // hole Ø14 => 2 * pi * 7^2 mm²
      const cfg: ReducerConfig = { ...base, faceFeatures: [rod] };

      const docWithout = buildReducerFlatPattern(base);
      const docWith = buildReducerFlatPattern(cfg);

      const expectedTwoHolesM2 = (2 * Math.PI * 7 * 7) / 1_000_000;
      const totalCutoutCount = docWith.pieces.reduce((s, p) => s + (p.cutoutCount ?? 0), 0);

      expect(totalCutoutCount).toBe(2);
      expect(docWith.totalCutoutAreaM2).toBeDefined();
      expect(docWith.totalCutoutAreaM2!).toBeCloseTo(expectedTwoHolesM2, 6);
      expect(docWithout.totalAreaM2 - docWith.totalAreaM2).toBeCloseTo(expectedTwoHolesM2, 6);

      // DXF phải chứa cung bulge=1 cho 2 lỗ tròn tyren
      const dxf = buildExportableDxfString(docWith);
      expect(dxf).toContain('AC1021');
      const bulgeMatches = dxf.match(/\n42\n1\n/g) ?? [];
      expect(bulgeMatches.length).toBeGreaterThanOrEqual(4); // 2 lỗ × 2 nửa cung bulge=1
    }
  });

  it('P0-8: Cảnh báo va chạm bích TDC ở đầu nhỏ khi dốc > 18.8° (chỉ tư vấn, tuyệt đối không tự sửa cấu hình)', () => {
    const base = createDefaultReducerConfig();
    // Độ dốc đầu nhỏ C2: rise = (600 - 200)/2 = 200 mm trên L = 300 mm => atan(200/300) = 33.7° > 18.8°
    const steepCfg: ReducerConfig = {
      ...base,
      A: 600,
      B: 400,
      C: 200,
      D: 200,
      L: 300,
      c1: createDefaultEndConnection('tdc_tdf'),
      c2: createDefaultEndConnection('tdc_tdf'),
    };
    const warnings = detectReducerTdcInterference(steepCfg);
    expect(warnings.length).toBe(1);
    expect(warnings[0].endKey).toBe('c2');
    expect(warnings[0].maxSlopeDeg).toBeGreaterThan(18.8);
    expect(warnings[0].suggestedCollarMm).toBe(20);
    // Đảm bảo hàm thuần không tự ý bật Mặt chuyển vuông trên config
    expect(steepCfg.squareTransitions.c2.top.enabled).toBe(false);

    // Khi người dùng bấm bật Mặt chuyển vuông >= 20 mm cho các mặt bị cảnh báo, cảnh báo biến mất
    const withCollar: ReducerConfig = {
      ...steepCfg,
      squareTransitions: {
        ...steepCfg.squareTransitions,
        c2: {
          top: { enabled: true, lengthMm: 20 },
          bottom: { enabled: true, lengthMm: 20 },
          left: { enabled: true, lengthMm: 20 },
          right: { enabled: true, lengthMm: 20 },
        },
      },
    };
    expect(detectReducerTdcInterference(withCollar)).toHaveLength(0);
  });
});

describe('P0-6 & P1-12: Kiểm duyệt JSON an toàn (sanitizeReducerJson) & Bộ đọc LSX Côn thu', () => {
  it('từ chối JSON sai cú pháp, null, mảng [] và kiểu nguyên thủy với thông báo tiếng Việt rõ ràng', () => {
    const baseReducer = createDefaultReducerConfig();

    for (const bad of ['{invalid', 'null', '[]', '"text"', '123']) {
      const r2 = sanitizeReducerJson(bad, baseReducer);
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.error.length).toBeGreaterThan(8);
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
