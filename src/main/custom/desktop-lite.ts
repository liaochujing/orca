import type { GlobalSettings } from '../../shared/settings/global-settings-types'

// Freeze at launch so windows created after a preference change still match the running services.
let active: boolean | undefined

export function initializeDesktopLite(
  settings: Pick<GlobalSettings, 'windowsDesktopLite'>,
  serve: boolean
): void {
  active =
    process.platform === 'win32' && !serve ? settings.windowsDesktopLite !== false : undefined
}

export function isDesktopLite(): boolean {
  return active === true
}

export function desktopLiteWindowArguments(): string[] {
  return active === undefined ? [] : [active ? '--orca-desktop-lite' : '--orca-desktop-full']
}
