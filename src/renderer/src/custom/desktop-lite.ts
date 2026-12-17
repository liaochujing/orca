import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

const platform = typeof window === 'undefined' ? undefined : window.api?.platform?.get?.()
const mode =
  platform?.platform === 'win32' && !isWebClientLocation() ? platform.desktopLite : undefined

export const desktopLiteAvailable = mode !== undefined
export const desktopLite = mode === true
