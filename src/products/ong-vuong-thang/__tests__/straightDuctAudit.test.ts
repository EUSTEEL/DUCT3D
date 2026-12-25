import { describe, expect, it } from 'vitest';
import { buildExportableDxfString } from '../../../core/export/dxfExporter';
import { buildFreeMergePresetEdges } from '../../../core/foldGraph/foldGraph';
import {
  calculateBlankAnalysis,
  DEFAULT_DUCT_CONFIG,
} from '../../../core/rules/ductRules';
import {
  createDefaultEndConnection,
  getSeamNotchDepthIntoBody,
} from '../../../core/rules/endConnectionRules';
import { DEFAULT_WORKSHOP_SETTINGS } from '../../../core/rules/workshopSettings';
import type { DuctConfig } from '../../../core/types/duct';
import { createDefaultFaceFeature } from '../../../addons/face-features/rules';
import { buildStraightDuctFlatPattern } from '../flatPattern2D';
import { getStraightEndSeamStop3DMm } from '../geometry3D';

function makeStraightConfig(overrides: Partial<DuctConfig> = {}): DuctConfig {
  return {
    ...DEFAULT_DUCT_CONFIG,
    W: 500,
    H: 300,
    L: 800,
    c1: createDefaultEndConnection('tdc_tdf'),
    c2: createDefaultEndConnection('tdc_tdf'),
    seamOverrides: {},
    customEdgeStates: {},
    faceFeatures: [],
    ...overrides,
  };
}

describe('Ống vuông thẳng — Kiểm toán P1-1, P1-2, P1-4, S Phôi & DXF', () => {
  it('P1-1: Khấu mí 3D của Ống thẳng khớp 2D/DXF cho Bích V ngoài / Bích V trong', () => {
    const v30 = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V30x30' });
    const v40 = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V40x40' });
    const v50 = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V50x50' });
    const v80 = createDefaultEndConnection('bich_v_out', { bichVSpec: 'V80x30' });
    const vIn = createDefaultEndConnection('bich_v_in', { bichVSpec: 'V40x40' });

    expect(getStraightEndSeamStop3DMm(v30)).toBe(getSeamNotchDepthIntoBody(v30));
    expect(getStraightEndSeamStop3DMm(v40)).toBe(getSeamNotchDepthIntoBody(v40));
    expect(getStraightEndSeamStop3DMm(v50)).toBe(getSeamNotchDepthIntoBody(v50));
    expect(getStraightEndSeamStop3DMm(v80)).toBe(getSeamNotchDepthIntoBody(v80));
    expect(getStraightEndSeamStop3DMm(vIn)).toBe(getSeamNotchDepthIntoBody(vIn));
  });

  it('P1-2 + isReferenceOnly DXF: Tai treo, Thanh V trong & Khung V ngoài (tắt tyren) KHÔNG đếm vào cutoutCount và KHÔNG xuất DXF CUT/DIM', () => {
    const baseCfg = makeStraightConfig({
      c1: createDefaultEndConnection('end_cap'),
      c2: createDefaultEndConnection('tdc_tdf'),
    });

    const lugBody = createDefaultFaceFeature('right', baseCfg.W, baseCfg.H, baseCfg.L, 'hanging_lug', baseCfg);
    const lugCap = createDefaultFaceFeature('cap_c1', baseCfg.W, baseCfg.H, baseCfg.L, 'hanging_lug', baseCfg);
    const innerV = createDefaultFaceFeature('top', baseCfg.W, baseCfg.H, baseCfg.L, 'inner_v_stiffener', baseCfg);
    const outerV = createDefaultFaceFeature('top', baseCfg.W, baseCfg.H, baseCfg.L, 'outer_v_frame', baseCfg);
    outerV.outerVFrameTieRodEnabled = false;

    const cfgWithRefs: DuctConfig = {
      ...baseCfg,
      faceFeatures: [lugBody, lugCap, innerV, outerV],
    };

    // 1. Standard linear + detached end cap
    const docBase = buildStraightDuctFlatPattern(baseCfg, DEFAULT_WORKSHOP_SETTINGS);
    const docRefs = buildStraightDuctFlatPattern(cfgWithRefs, DEFAULT_WORKSHOP_SETTINGS);
    for (const p of docRefs.pieces) {
      expect(p.cutoutCount ?? 0).toBe(0);
      expect(p.cutoutAreaM2 ?? 0).toBe(0);
    }
    expect(docRefs.totalAreaM2).toBeCloseTo(docBase.totalAreaM2, 6);

    // DXF phải giống hệt (0 nét CUT thêm, 0 DIM thêm từ isReferenceOnly!)
    expect(buildExportableDxfString(docRefs)).toBe(buildExportableDxfString(docBase));

    // 2. Merged tree (5-face cross)
    const crossEdges = buildFreeMergePresetEdges(cfgWithRefs, 'cross_5_face');
    const crossCfg: DuctConfig = {
      ...cfgWithRefs,
      freeMergeMode: true,
      autoSplit: false,
      customEdgeStates: crossEdges,
    };
    const docCross = buildStraightDuctFlatPattern(crossCfg, DEFAULT_WORKSHOP_SETTINGS);
    for (const p of docCross.pieces) {
      expect(p.cutoutCount ?? 0).toBe(0);
      expect(p.cutoutAreaM2 ?? 0).toBe(0);
    }
  });

  it('P1-4: S Phôi mảnh gộp chữ thập 5 mặt tính theo diện tích đa giác tôn thực (Shoelace), nhỏ hơn rõ rệt khung bao chữ nhật', () => {
    const baseCfg = makeStraightConfig({
      W: 400,
      H: 300,
      L: 500,
      c1: createDefaultEndConnection('end_cap'),
      c2: createDefaultEndConnection('plain', { plainExtensionMm: 0 }),
    });
    const crossEdges = buildFreeMergePresetEdges(baseCfg, 'cross_5_face');
    const crossCfg: DuctConfig = {
      ...baseCfg,
      freeMergeMode: true,
      autoSplit: false,
      customEdgeStates: crossEdges,
    };

    const doc = buildStraightDuctFlatPattern(crossCfg, DEFAULT_WORKSHOP_SETTINGS);
    expect(doc.pieces).toHaveLength(1);
    const crossPiece = doc.pieces[0];
    const bboxAreaM2 = (crossPiece.widthMm / 1000) * (crossPiece.heightMm / 1000);
    // Tấm chữ thập 5 mặt: 400×300 (cap) + 2×(400×500) + 2×(300×500) = 0.12 + 0.40 + 0.30 = 0.82 m² (+ mí ~0.06 -> ~0.88 m²)
    // Trong khi khung bao chữ nhật ~ 1400 × 1300 = ~1.82 m²!
    expect(crossPiece.areaM2).toBeLessThan(bboxAreaM2 * 0.7);
    expect(crossPiece.areaM2).toBeGreaterThan(0.75);
    expect(crossPiece.areaM2).toBeLessThan(1.1);

    // calculateBlankAnalysis phải khớp đúng areaM2 của flatPatternDoc!
    const blankPieces = calculateBlankAnalysis(crossCfg, DEFAULT_WORKSHOP_SETTINGS, doc);
    expect(blankPieces[0].areaM2).toBeCloseTo(crossPiece.areaM2, 4);
  });

  it('DXF AC1021: Tròn & Oval xuất bulge=1, Tyren trừ đúng 2 lỗ vào S Phôi', () => {
    const base = makeStraightConfig({ W: 600, H: 400, L: 1000 });
    const roundHole = createDefaultFaceFeature('top', base.W, base.H, base.L, 'round', base);
    roundHole.diameterMm = 160;
    roundHole.diameterToleranceMode = 'hole_exact';

    const rod = createDefaultFaceFeature('top', base.W, base.H, base.L, 'tie_rod', base);
    rod.tieRodAxis = 'vertical';
    rod.tieRodSize = 'M10'; // 2 × Ø12

    const cfg: DuctConfig = { ...base, faceFeatures: [roundHole, rod] };
    const docBase = buildStraightDuctFlatPattern(base, DEFAULT_WORKSHOP_SETTINGS);
    const docWith = buildStraightDuctFlatPattern(cfg, DEFAULT_WORKSHOP_SETTINGS);

    const expectedCutoutM2 =
      (Math.PI * 80 * 80 + 2 * Math.PI * 6 * 6) / 1_000_000;
    const totalCount = docWith.pieces.reduce((s, p) => s + (p.cutoutCount ?? 0), 0);
    expect(totalCount).toBe(3);
    expect(docWith.totalCutoutAreaM2).toBeCloseTo(expectedCutoutM2, 6);
    expect(docBase.totalAreaM2 - docWith.totalAreaM2).toBeCloseTo(expectedCutoutM2, 6);

    const dxf = buildExportableDxfString(docWith);
    expect(dxf).toContain('AC1021');
    // 3 lỗ tròn × 2 đỉnh bulge = 1 => 6 lần "42\n1"
    const bulgeCount = (dxf.match(/\n42\n1\n/g) ?? []).length;
    expect(bulgeCount).toBeGreaterThanOrEqual(6);
  });
});
