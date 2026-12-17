import { applyDeskBounds } from './desk-bounds'
import { screen, type ipcMain } from 'electron'
import { fullAppWindows, windowOfSender, appWindowByKey } from '../app-window-registry'
import type { DeskMessage, DeskWindow } from '../../../shared/window-ownership/desktop-tools'

export function registerDesktopTools(
  bind: typeof ipcMain.handle,
  check: (channel: string, sender: Electron.WebContents) => void
) {
  bind('ownership:deskBounds', (event, saved: DeskWindow) => {
    check('ownership:deskBounds', event.sender)
    const entry = windowOfSender(event.sender)
    return !!entry && applyDeskBounds(entry.window, saved)
  })
  bind('ownership:deskWindows', (event): DeskWindow[] => {
    check('ownership:deskWindows', event.sender)
    if (process.platform !== 'win32') {
      return []
    }
    return fullAppWindows()
      .filter((e) => e.window.webContents.session === event.sender.session)
      .map(({ window: win, windowKey, kind }) => {
        const bounds = win.getNormalBounds()
        const display = screen.getDisplayMatching(win.getBounds())
        return {
          key: windowKey,
          main: kind === 'main',
          display: display.id,
          screen: display.bounds,
          area: display.workArea,
          bounds,
          maximized: win.isMaximized(),
          minimized: win.isMinimized()
        }
      })
  })
  bind('ownership:deskRoute', (event, to: string, message: DeskMessage) => {
    check('ownership:deskRoute', event.sender)
    const source = windowOfSender(event.sender)
    const destination = appWindowByKey(to)
    if (
      process.platform !== 'win32' ||
      !source ||
      destination?.trust !== 'full' ||
      destination.window.webContents.session !== event.sender.session ||
      typeof message?.id !== 'string'
    ) {
      return false
    }
    destination.window.webContents.send('ownership:deskMessage', source.windowKey, message)
    return true
  })
}
