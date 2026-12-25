import { describe, expect, it } from 'vitest';
import { buildExportableDxfString } from '../../../core/export/dxfExporter';
import { DEFAULT_DUCT_CONFIG } from '../../../core/rules/ductRules';
import type { DuctConfig } from '../../../core/types/duct';
import type { FlatPatternDocument } from '../../../core/types/flatPattern2d';
import {
  createReducerFaceHostAdapter,
  toReducerFeatureBridgeConfig,
} from '../../../products/con-thu-vuong-vuong/reducerFeatureHost';
import { createDefaultReducerConfig } from '../../../products/con-thu-vuong-vuong/rules';
import { projectFaceHolesToPiece2D } from '../contour2D';
import { buildCutoutRectPanelGeometry } from '../geometry3D';
import {
  buildMirrorLugAcrossWidth,
  buildMirrorLugAlongLength,
  computeCutoutAreaForFacesM2,
  computeRotatedRectCornersLocal,
  createDefaultFaceFeature,
  resolveFaceFeature,
  resolveFeaturesForFace,
} from '../rules';

function makeStraightConfig(overrides: Partial<DuctConfig> = {}): DuctConfig {
  return {
    ...DEFAULT_DUCT_CONFIG,
    W: 600,
    H: 400,
    L: 1000,
    faceFeatures: [],
    ...overrides,
  };
}

describe('Phân hệ 8 (face-features) — Kiểm toán Bóp Elip, Cửa thăm xoay, Tai treo, Tyren & Giao cắt 3D', () => {
  it('P0-3: Bóp Elip suy biến (B_hole >= D_hole) không bao giờ phóng to lỗ khoét vượt quá đường kính gốc D', () => {
    const cfg = makeStraightConfig({ W: 500, H: 400, L: 1000 });
    const item = createDefaultFaceFeature('top', cfg.W, cfg.H, cfg.L, 'round', cfg);
    item.diameterMm = 200;
    item.diameterToleranceMode = 'hole_exact'; // dHole = 200, dCollar = 197
    item.holeType = 'oval';
    item.ovalSizingMode = 'two_margins';
    item.ovalMargin1Mm = 10;
    item.ovalMargin2Mm = 10; // rawBHole = 500 - 20 = 480 >> 200!

    const res = resolveFaceFeature(item, cfg);
    expect(res.warnings.some((w) => w.code === 'oval_degenerate')).toBe(true);
    expect(res.ovalHoleBMm).toBeLessThanOrEqual(200.01);
    expect(res.ovalHoleAMm).toBeLessThanOrEqual(200.01);
    expect(res.ovalStraightSMm).toBe(0);
    expect(res.cutoutAreaMm2).toBeCloseTo(Math.PI * 100 * 100, 1);
  });

  it('P1-5: DIM 2D & DXF cho Cửa thăm xoay 45° ghi kích thước cửa thật (200×200), không phình theo AABB (~282.8)', () => {
    const cfg = makeStraightConfig({ W: 600, H: 400, L: 1000 });
    const door = createDefaultFaceFeature('top', cfg.W, cfg.H, cfg.L, 'access_door', cfg);
    door.rectWidthMm = 200;
    door.rectLengthMm = 200;
    door.accessDoorFreeRotate = true;
    door.accessDoorRotationDeg = 45;

    const res = resolveFaceFeature(door, cfg);
    const proj = projectFaceHolesToPiece2D(
      [res],
      (lx, lz) => ({ x: 300 + lx, y: 500 + lz }),
      { minX: 0, maxX: 600, minY: 0, maxY: 1000 }
    );

    const sizeDims = proj.dimensions.filter((d) => d.tier === 'hole' && d.accent !== 'default');
    expect(sizeDims.length).toBeGreaterThanOrEqual(1);
    // Không có kích thước lỗ nào bị phình thành ~282.8 mm!
    for (const d of sizeDims) {
      expect(d.label).not.toContain('282.8');
      expect(d.label).toContain('200');
    }
  });

  it('P1-5: DXF Exporter giữ tiền tố %%C<> (Ø) cho cả dim tròn theo phương dọc (vertical)', () => {
    const minimalDoc: FlatPatternDocument = {
      title: 'Test',
      specSummary: 'Test',
      materialLabel: 'Tôn Mạ Kẽm',
      thicknessMm: 0.75,
      sheetWidthMm: 1200,
      sheetLengthMm: 6000,
      rollFormerLimitMm: 1200,
      ribPitchMm: 210,
      totalAreaM2: 0.5,
      bounds: { minX: 0, minY: 0, maxX: 500, maxY: 500, width: 500, height: 500 },
      exportFileName: 'test',
      pieces: [
        {
          id: 'P1',
          partCode: '1-A',
          name: 'Test',
          subtitle: 'Test',
          isEndCap: false,
          widthMm: 400,
          heightMm: 400,
          areaM2: 0.16,
          bendCount: 0,
          originX: 0,
          originY: 0,
          outerContour: {
            id: 'outer',
            closed: true,
            vertices: [
              { id: 'v0', x: 0, y: 0 },
              { id: 'v1', x: 400, y: 0 },
              { id: 'v2', x: 400, y: 400 },
              { id: 'v3', x: 0, y: 400 },
            ],
            segments: [
              { id: 's0', fromIndex: 0, toIndex: 1, kind: 'line', feature: 'cut' },
              { id: 's1', fromIndex: 1, toIndex: 2, kind: 'line', feature: 'cut' },
              { id: 's2', fromIndex: 2, toIndex: 3, kind: 'line', feature: 'cut' },
              { id: 's3', fromIndex: 3, toIndex: 0, kind: 'line', feature: 'cut' },
            ],
          },
          cutPolygon: [
            { x: 0, y: 0 },
            { x: 400, y: 0 },
            { x: 400, y: 400 },
            { x: 0, y: 400 },
          ],
          zoneFills: [],
          bendLines: [],
          foldLines: [],
          ribLines: [],
          wallLabels: [],
          dimensions: [
            {
              axis: 'vertical',
              start: 150,
              end: 250,
              anchor: 200,
              offset: 24,
              label: 'Ø100',
              tier: 'hole',
              accent: 'sky',
            },
          ],
          callouts: [],
          centerLabelPos: { x: 200, y: 200 },
          limitCheck: {
            sheetWidthMm: 1200,
            sheetLengthMm: 6000,
            rollFormerLimitMm: 1200,
            orientation: 'ngang_chuan',
            exceedsSheetLimit: false,
            exceedsRollFormer: false,
            requiresNoiC: false,
            severity: 'ok',
            statusText: 'Đạt',
          },
          viewingFaceNote: 'Test',
        },
      ],
    };

    const dxf = buildExportableDxfString(minimalDoc);
    expect(dxf).toContain('%%C<>');
    expect(dxf).toContain('Ø100');
  });

  it('P1-6: Triangulation 3D khoét đủ cả 2 lỗ Cửa thăm xoay 45° chồng AABB nhưng KHÔNG chồng hình thực', () => {
    const cfg = makeStraightConfig({ W: 600, H: 400, L: 1000 });
    const d1 = createDefaultFaceFeature('top', cfg.W, cfg.H, cfg.L, 'access_door', cfg);
    d1.rectWidthMm = 140;
    d1.rectLengthMm = 140;
    d1.accessDoorFreeRotate = true;
    d1.accessDoorRotationDeg = 45;
    d1.axis1Centered = false;
    d1.axis1Ref = 'refA';
    d1.axis1OffsetMm = 260;
    d1.axis2Centered = false;
    d1.axis2Ref = 'refA';
    d1.axis2OffsetMm = 120;

    // Đặt d2 dịch theo hướng đường chéo (+120, +120):
    // Nửa AABB của hình vuông 140 xoay 45° là ~99 mm -> tổng 2 nửa AABB = 198 mm > 120 mm (chồng AABB!)
    // Nhưng khoảng cách giữa 2 tâm theo trục 45° là 120*sqrt(2) = 169.7 mm > 140 mm (cách nhau 29.7 mm thực tế!)
    const d2 = createDefaultFaceFeature('top', cfg.W, cfg.H, cfg.L, 'access_door', cfg);
    d2.rectWidthMm = 140;
    d2.rectLengthMm = 140;
    d2.accessDoorFreeRotate = true;
    d2.accessDoorRotationDeg = 45;
    d2.axis1Centered = false;
    d2.axis1Ref = 'refA';
    d2.axis1OffsetMm = 260 + 120;
    d2.axis2Centered = false;
    d2.axis2Ref = 'refA';
    d2.axis2OffsetMm = 120 + 120;

    const r1 = resolveFaceFeature(d1, cfg);
    const r2 = resolveFaceFeature(d2, cfg);

    const geomOne = buildCutoutRectPanelGeometry(
      600,
      1000,
      0.75,
      [],
      true,
      { negX: null, posX: null, negZ: null, posZ: null },
      [r1]
    );
    const geomTwo = buildCutoutRectPanelGeometry(
      600,
      1000,
      0.75,
      [],
      true,
      { negX: null, posX: null, negZ: null, posZ: null },
      [r1, r2]
    );
    try {
      // Phải có thêm tam giác + 4 thành vách lỗ thứ 2 (ít nhất +12 tam giác = +36 đỉnh so với 1 lỗ)
      const verts1 = geomOne.attributes.position.count;
      const verts2 = geomTwo.attributes.position.count;
      expect(verts2).toBeGreaterThan(verts1 + 24);
    } finally {
      geomOne.dispose();
      geomTwo.dispose();
    }
  });

  it('P1-11: Tyren lưu với face = bottom/left vẫn chiếu đủ 2 lỗ đối diện & trừ đúng 2 lỗ S Phôi', () => {
    const cfg = makeStraightConfig();
    const rod = createDefaultFaceFeature('top', cfg.W, cfg.H, cfg.L, 'tie_rod', cfg);
    rod.tieRodAxis = 'vertical';
    rod.face = 'bottom'; // đối diện với primaryFace = 'top'
    rod.tieRodSize = 'M10';
    cfg.faceFeatures = [rod];

    const topFeatures = resolveFeaturesForFace(cfg, 'top');
    const bottomFeatures = resolveFeaturesForFace(cfg, 'bottom');
    expect(topFeatures.filter((f) => f.cutsHole)).toHaveLength(1);
    expect(bottomFeatures.filter((f) => f.cutsHole)).toHaveLength(1);

    const summary = computeCutoutAreaForFacesM2(cfg, ['top', 'bottom', 'left', 'right']);
    expect(summary.count).toBe(2);
    expect(summary.areaM2).toBeCloseTo((2 * Math.PI * 6 * 6) / 1_000_000, 6);
  });

  it('P1-11: Nhân đối xứng Tai treo xoay tự do trên mặt hình thang Côn thu giữ cả 4 góc trong biên mặt', () => {
    const redCfg = createDefaultReducerConfig();
    redCfg.A = 600;
    redCfg.B = 400;
    redCfg.C = 260;
    redCfg.D = 200;
    redCfg.L = 400;
    const bridge = toReducerFeatureBridgeConfig(redCfg);
    const host = createReducerFaceHostAdapter(redCfg);

    const lug = createDefaultFaceFeature('top', bridge.W, bridge.H, bridge.L, 'hanging_lug', bridge, host);
    lug.lugStyle = 'u_bracket';
    lug.lugWidthMm = 70;
    lug.lugBaseLegMm = 60;
    lug.lugFreeRotate = true;
    lug.lugRotationDeg = 35;
    lug.axis1Centered = false;
    lug.axis1Ref = 'refA';
    lug.axis1OffsetMm = 40;
    lug.axis2Centered = false;
    lug.axis2Ref = 'refA';
    lug.axis2OffsetMm = 5;
    bridge.faceFeatures = [lug];

    const mirroredLen = buildMirrorLugAlongLength(lug, bridge, host);
    const mirroredW = buildMirrorLugAcrossWidth(lug, bridge, host);
    expect(mirroredLen.length).toBe(1);
    expect(mirroredW.length).toBe(1);

    const frame = host.getFaceMetrics('top');
    for (const copy of [...mirroredLen, ...mirroredW]) {
      const r = resolveFaceFeature(copy, bridge, [], host);
      const { corners } = computeRotatedRectCornersLocal(
        r.unrotatedSpanX ?? r.holeSpanX,
        r.unrotatedSpanZ ?? r.holeSpanZ,
        r.rotationRad ?? 0
      );
      for (const c of corners) {
        const cz = r.centerZ + c.dz;
        const cx = r.centerX + c.dx;
        const d1 = frame.axis1.spanMm * 0.5 - frame.axis1.refASign * cz;
        const bounds = frame.evalAxis2BoundsAtAxis1!(d1);
        expect(cx).toBeGreaterThanOrEqual(bounds.minU - 0.6);
        expect(cx).toBeLessThanOrEqual(bounds.maxU + 0.6);
      }
    }
  });
});
