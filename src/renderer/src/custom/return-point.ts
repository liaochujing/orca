import { useSyncExternalStore } from 'react'
import type { DeskLocation } from '../../../shared/window-ownership/desktop-tools'

let origin: DeskLocation | null = null
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function readOrigin() {
  return origin
}
export function setOrigin(target: DeskLocation | null) {
  origin = target
  for (const fn of listeners) {
    fn()
  }
}
export function useOrigin() {
  return useSyncExternalStore(subscribe, readOrigin)
}
