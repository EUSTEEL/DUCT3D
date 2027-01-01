import type { ProductDefinition } from '../../core/types/product';
import { REDUCER_ALLOWED_FACE_FEATURES } from './reducerFeatureHost';
import { createDefaultReducerConfig } from './rules';

/**
 * Lightweight product metadata for `Côn thu vuông - vuông` so `registry.ts`
 * does not eagerly pull Reducer 3D / UI modules into the initial bundle.
 */
export const CON_THU_VUONG_VUONG_PRODUCT: ProductDefinition = {
  id: 'con-thu-vuong-vuong',
  name: 'Côn thu vuông - vuông',
  shortName: 'Côn vuông - vuông',
  group: 'con_thu',
  groupLabel: 'Côn thu',
  description:
    'Côn thu vuông – vuông 5 dạng (Cân, Phẳng 1–2–3 mặt, Lệch), kéo thả 3D tự hít, đủ 9 đầu kết nối, mặt chuyển vuông độc lập, lỗ & cổ trích, phụ kiện gắn mặt, tyren tăng cứng uốn đầu 90°, mở phôi 3D, trải phẳng 2D & xuất DXF.',
  status: 'active',
  capabilities: {
    unfoldSupported: true,
    flatPatternSupported: true,
    dxfSupported: true,
    freeMergeSupported: false,
    flangeDragSupported: true,
    supportedFaceFeatures: REDUCER_ALLOWED_FACE_FEATURES,
  },
  createDefaultConfig: createDefaultReducerConfig,
};
