import { createContext, useContext } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { SelectionTarget } from '../types/duct';

export type SceneContextMenuHandler = (
  e: ThreeEvent<PointerEvent>,
  target: NonNullable<SelectionTarget>
) => void;

export interface SceneDragTooltipState {
  x: number;
  y: number;
  text: string;
}

export const SceneContextMenuContext = createContext<SceneContextMenuHandler | null>(null);
export const SceneOrbitLockContext = createContext<((locked: boolean) => void) | null>(null);
export const SceneDragTooltipContext = createContext<
  ((tip: SceneDragTooltipState | null) => void) | null
>(null);

/** Hook for pluggable 3D product assemblies inside `<DuctScene>` to trigger CAD right-click menu safely (ignoring right-drag pans). */
export function useSceneContextMenu(): SceneContextMenuHandler {
  const ctx = useContext(SceneContextMenuContext);
  return ctx ?? (() => {});
}

/** Hook to synchronously lock/unlock OrbitControls during direct 3D manipulation (e.g. dragging a selected collar/hole). */
export function useSceneOrbitLock(): (locked: boolean) => void {
  const ctx = useContext(SceneOrbitLockContext);
  return ctx ?? (() => {});
}

/** Hook to show/hide a live numeric drag tooltip beside the cursor in 3D viewport. */
export function useSceneDragTooltip(): (tip: SceneDragTooltipState | null) => void {
  const ctx = useContext(SceneDragTooltipContext);
  return ctx ?? (() => {});
}
