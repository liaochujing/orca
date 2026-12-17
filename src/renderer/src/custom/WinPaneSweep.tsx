import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'

/** The flowing border drawn around a visible terminal pane on the Windows desktop. */
export function WinPaneSweep({ visible }: { visible: boolean }): React.JSX.Element | null {
  return visible && isWindowsDesktopClient() ? (
    <div className="win-pane-sweep" aria-hidden="true">
      <span className="win-pane-sweep-halo" />
      <span className="win-pane-sweep-subsurface" />
      <span className="win-pane-sweep-ring" />
    </div>
  ) : null
}
