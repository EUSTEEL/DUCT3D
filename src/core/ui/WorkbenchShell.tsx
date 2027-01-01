import type { ReactNode } from 'react';

export interface WorkbenchShellProps {
  topBar: ReactNode;
  leftSidebar: ReactNode;
  leftSidebarOpen: boolean;
  viewport: ReactNode;
  rightDock: ReactNode;
  rightDockOpen: boolean;
  overlays?: ReactNode;
}

/**
 * 3-region CAD Workstation Shell (Command Bar 52px + Left Panel 288px + Viewport + Right Flex Dock 320px).
 * Keeps `<main>` at a fixed child index regardless of left/right panel visibility so WebGL 3D
 * (`DuctScene`) and 2D (`FlatPattern2DViewer`) NEVER remount or lose camera state when toggling panels.
 */
export function WorkbenchShell({
  topBar,
  leftSidebar,
  leftSidebarOpen,
  viewport,
  rightDock,
  rightDockOpen,
  overlays,
}: WorkbenchShellProps) {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0f141d] text-slate-100">
      {/* Unified 52px Command Bar */}
      {topBar}

      {/* Main 3-Column Flex Workspace: Left Panel | Viewport (never unmounted) | Right Dock */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
        {leftSidebarOpen ? leftSidebar : null}

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {viewport}
        </main>

        {rightDockOpen ? rightDock : null}
      </div>

      {/* Fixed-position overlays (Context Menu + Workshop Settings Modal) */}
      {overlays}
    </div>
  );
}
