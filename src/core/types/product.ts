/**
 * Pluggable Product Definition types powering the central product registry (`products/registry.ts`),
 * branching ProductSelector tree menu, and capability-driven 3D/2D/DXF viewport controls.
 */

export type ProductGroupId =
  | 'ong_thang'
  | 'con_thu'
  | 'cut_vuong'
  | 'z_vuong'
  | 'te_chac'
  | 'hop_gio'
  | 'ong_phu_kien_tron';

export type ProductStatus = 'active' | 'coming_soon';

export type SupportedFaceFeatureKind =
  | 'rect'
  | 'round'
  | 'inspection_hatch'
  | 'access_door'
  | 'threaded_nipple'
  | 'hanging_lug'
  | 'tie_rod'
  | 'inner_v_stiffener'
  | 'outer_v_frame';

export interface ProductCapabilities {
  /** True when the product supports 60fps 3D sheet unfolding (`Mở phôi 3D`) */
  unfoldSupported: boolean;
  /** True when the product has a 2D flat pattern blueprint (`Trải phẳng 2D` & `Song song 3D + 2D`) */
  flatPatternSupported: boolean;
  /** True when the product can export 1:1 mm CNC Laser DXF (`Tải file DXF`) */
  dxfSupported: boolean;
  /** True when the product supports interactive Face–Edge free-merge topology (`Ghép tự do`) */
  freeMergeSupported?: boolean;
  /** True when the product supports interactive 3D flange dragging (`Kéo thả mặt bích`) */
  flangeDragSupported?: boolean;
  /** Optional allowlist of Phase 8 face-feature kinds supported on this product (undefined = all kinds) */
  supportedFaceFeatures?: readonly SupportedFaceFeatureKind[];
}

export interface ProductDefinition {
  id: string;
  name: string;
  shortName?: string;
  group: ProductGroupId;
  groupLabel: string;
  description: string;
  status: ProductStatus;
  capabilities: ProductCapabilities;
  /** Optional factory producing a fresh deep-cloned default configuration for `Về mặc định` */
  createDefaultConfig?: () => unknown;
}

export interface ProductGroupMeta {
  id: ProductGroupId;
  label: string;
  order: number;
}
