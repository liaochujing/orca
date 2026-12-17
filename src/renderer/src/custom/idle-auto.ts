import { desktopLiteAvailable } from './desktop-lite'

const key = 'orca.custom.autoCloseIdle.v1'
export function autoCloseEnabled() {
  try {
    return desktopLiteAvailable && localStorage.getItem(key) === 'on'
  } catch {
    return false
  }
}

const listeners = new Set<() => void>()
export function subscribeAutoClose(listener: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      listener()
    }
  }
  listeners.add(listener)
  window.addEventListener('storage', sync)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', sync)
  }
}

export function setAutoClose(enabled: boolean) {
  localStorage.setItem(key, enabled ? 'on' : 'off')
  listeners.forEach((listener) => listener())
}

export function installAutoClose() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  function sync() {
    clearTimeout(timer)
    const epoch = ++generation
    if (!autoCloseEnabled()) {
      return
    }
    const current = () => generation === epoch && autoCloseEnabled()
    async function run() {
      if (!current()) {
        return
      }
      try {
        const { closeBackgroundIdle } = await import('./idle-sessions')
        await closeBackgroundIdle(current)
      } finally {
        if (current()) {
          timer = setTimeout(() => void run().catch(() => {}), 60_000)
        }
      }
    }
    timer = setTimeout(() => void run().catch(() => {}), 60_000)
  }
  const stop = subscribeAutoClose(sync)
  sync()
  return () => {
    generation++
    clearTimeout(timer)
    stop()
  }
}
