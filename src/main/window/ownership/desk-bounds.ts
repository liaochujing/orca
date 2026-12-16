import { screen, type BrowserWindow } from 'electron'
import type { DeskWindow } from '../../../shared/window-ownership/desktop-tools'
import { isBackgroundLaunch } from '../activation/foreground-activation-policy'

function clamp(value: number, min: number, max: number) {
  return Math.round(Math.max(min, Math.min(value, max)))
}

export function applyDeskBounds(win: BrowserWindow, saved: DeskWindow) {
  if (
    process.platform !== 'win32' ||
    isBackgroundLaunch() ||
    win.isFullScreen() ||
    !saved?.bounds ||
    !saved.area
  ) {
    return false
  }
  const b = saved.bounds
  const a = saved.area
  if (
    ![a.width, a.height, b.width, b.height].every((n) => Number.isFinite(n) && n > 0) ||
    ![a.x, a.y, b.x, b.y].every(Number.isFinite) ||
    typeof saved.maximized !== 'boolean'
  ) {
    return false
  }
  const d =
    screen.getAllDisplays().find((display) => display.id === saved.display) ??
    screen.getDisplayMatching(win.getBounds())
  const area = d.workArea
  const [minWidth, minHeight] = win.getMinimumSize()
  const width = clamp((b.width / a.width) * area.width, minWidth, area.width)
  const height = clamp((b.height / a.height) * area.height, minHeight, area.height)
  const x = area.x + clamp(((b.x - a.x) / a.width) * area.width, 0, area.width - width)
  const y = area.y + clamp(((b.y - a.y) / a.height) * area.height, 0, area.height - height)
  if (win.isMaximized()) {
    win.unmaximize()
  }
  win.setBounds({ x, y, width, height })
  if (saved.maximized) {
    win.maximize()
  }
  return true
}
