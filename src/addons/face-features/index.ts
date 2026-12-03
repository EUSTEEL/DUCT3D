/**
 * Phân hệ 8 — Gắn mặt & Gia cường (`src/addons/face-features/`).
 * Đợt 8A: Lỗ trổ (Vuông / Tròn / Elip Oval dẹt Dạng 1) & Cổ trích thẳng rời.
 */

export * from './types';
export * from './rules';
export * from './contour2D';
export * from './accessories3D';
export * from './reinforcements3D';
export * from './geometry3D';
export { FaceFeatureInspector, type FaceFeatureInspectorProps } from './ui/FaceFeatureInspector';
export { FaceFeatureAccordion, type FaceFeatureAccordionProps } from './ui/FaceFeatureAccordion';
export { FeatureRotateGizmo3D, type FeatureRotateGizmo3DProps } from './ui/FeatureRotateGizmo3D';
