import { app } from 'electron'
import { mainProcessState as state } from '../startup/main-process-state'
import { fullAppWindows } from '../window/app-window-registry'
import { MAIN_WINDOW_KEY } from '../../shared/window-ownership/window-claims'

/**
 * Closing the Windows main window quits the whole app while secondary windows are open, so
 * window-list.json keeps them for the next launch; false leaves the close to upstream.
 */
export function requestQuitWithSecondaryWindows(beforeQuit?: () => void): boolean {
  if (
    process.platform !== 'win32' ||
    state.isServeMode ||
    state.isQuitting ||
    !fullAppWindows().some((entry) => entry.windowKey !== MAIN_WINDOW_KEY)
  ) {
    return false
  }
  beforeQuit?.()
  app.quit()
  return true
}
