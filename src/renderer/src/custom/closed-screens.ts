import { toast } from 'sonner'
import {
  claimWindowItem,
  getWindowOwnershipSnapshot,
  hasWindowOwnershipSnapshotHydrated,
  subscribeWindowOwnershipSnapshot
} from '@/lib/workspace/ownership/window-ownership-client'
import {
  MAIN_WINDOW_KEY,
  claimItemIdentity,
  isNonFloatingWindowClaim,
  parseWindowClaim,
  type WindowClaim,
  type WindowOwnershipSnapshot
} from '../../../shared/window-ownership/window-claims'
import type { DeskWindow } from '../../../shared/window-ownership/desktop-tools'
import { askWindow, deskWindows } from './desk-requests'
import { dropCopy } from './desk-drop-copy'

// Closing a secondary window by its own button hands its workspaces back to main, and Orca then
// forgets it. Main remembers the last one closed that way, with its place on screen, so it can be
// brought back right away or on the next start when Orca quit soon after. Per computer, like the
// other desk records.
const SAVED = 'orca.custom.closedScreen.v1'
const ALIVE = 'orca.custom.mainAlive.v1'
const SKIP = 'orca.custom.closedScreen.skip:'
/** A window closed this long before main last ran is offered again on start. */
export const RECENT_MS = 2 * 60_000
const BEAT_MS = 15_000
// Restored secondary windows register a few seconds after main; ask only after they had the chance.
const START_CHECK_MS = 8_000
const TOAST_MS = 20_000

export type ClosedScreen = {
  claims: WindowClaim[]
  win: DeskWindow | null
  at: number
  /** Already offered once on a start; a later restart does not ask again. */
  offered?: boolean
}

/** Tab windows hold groups that rejoin other strips once closed, so only whole items come back. */
export function restorableClaims(claims: readonly WindowClaim[]): WindowClaim[] {
  if (claims.some((claim) => claim.kind === 'group')) {
    return []
  }
  return claims.filter(isNonFloatingWindowClaim)
}

export function heldBySecondary(snapshot: WindowOwnershipSnapshot, claim: WindowClaim): boolean {
  const identity = claimItemIdentity(claim)
  return snapshot.claims.some(
    (entry) =>
      entry.windowKey !== MAIN_WINDOW_KEY &&
      entry.claims.some((held) => claimItemIdentity(held) === identity)
  )
}

/** Windows gone since `known`, whose items went back rather than to another secondary window. */
export function closedSince(
  known: ReadonlyMap<string, readonly WindowClaim[]>,
  snapshot: WindowOwnershipSnapshot
): { key: string; claims: WindowClaim[] }[] {
  const live = new Set(snapshot.claims.map((entry) => entry.windowKey))
  const closed: { key: string; claims: WindowClaim[] }[] = []
  for (const [key, held] of known) {
    const claims = restorableClaims(held)
    if (
      !live.has(key) &&
      claims.length > 0 &&
      !claims.some((claim) => heldBySecondary(snapshot, claim))
    ) {
      closed.push({ key, claims })
    }
  }
  return closed
}

export function offerOnStart(
  saved: ClosedScreen | null,
  aliveAt: number | null,
  startedAt: number,
  snapshot: WindowOwnershipSnapshot
): boolean {
  return (
    saved !== null &&
    !saved.offered &&
    aliveAt !== null &&
    saved.at < startedAt &&
    saved.at >= aliveAt - RECENT_MS &&
    saved.claims.some((claim) => !heldBySecondary(snapshot, claim))
  )
}

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
}

function readTime(key: string): number | null {
  const at = read(key)
  return typeof at === 'number' && Number.isFinite(at) ? at : null
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) {
      window.localStorage.removeItem(key)
    } else {
      window.localStorage.setItem(key, JSON.stringify(value))
    }
  } catch {
    // Storage unavailable: the offer simply does not survive a restart.
  }
}

function isRect(value: unknown): boolean {
  if (!value || typeof value !== 'object') {
    return false
  }
  const rect = value as Record<string, unknown>
  return ['x', 'y', 'width', 'height'].every(
    (key) => typeof rect[key] === 'number' && Number.isFinite(rect[key])
  )
}

// A place we cannot use is dropped rather than failing the restore.
function readPlace(value: unknown): DeskWindow | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const win = value as Record<string, unknown>
  return typeof win.key === 'string' &&
    typeof win.display === 'number' &&
    typeof win.maximized === 'boolean' &&
    isRect(win.bounds) &&
    isRect(win.area) &&
    isRect(win.screen)
    ? (value as DeskWindow)
    : null
}

function readSaved(): ClosedScreen | null {
  const saved = read(SAVED)
  if (!saved || typeof saved !== 'object') {
    return null
  }
  const { claims, at, win, offered } = saved as Record<string, unknown>
  if (!Array.isArray(claims) || typeof at !== 'number' || !Number.isFinite(at)) {
    return null
  }
  const parsed = claims.map(parseWindowClaim)
  const kept = restorableClaims(parsed.filter((claim): claim is WindowClaim => claim !== null))
  if (kept.length === 0 || kept.length !== parsed.length) {
    return null
  }
  return { claims: kept, win: readPlace(win), at, ...(offered === true ? { offered: true } : {}) }
}

/** A secondary window about to close on purpose (its last card sent back) is not offered. */
export function skipClosedScreen(windowKey: string): void {
  write(SKIP + windowKey, Date.now())
}

/** Undo skipClosedScreen when the window stayed open after all. */
export function unskipClosedScreen(windowKey: string): void {
  write(SKIP + windowKey, null)
}

function consumeSkip(windowKey: string): boolean {
  const at = readTime(SKIP + windowKey)
  write(SKIP + windowKey, null)
  return at !== null && Date.now() - at < 60_000
}

function center(win: DeskWindow): { x: number; y: number } {
  const frame = win.maximized ? win.area : win.bounds
  return { x: Math.round(frame.x + frame.width / 2), y: Math.round(frame.y + 18) }
}

async function place(windowKey: string, win: DeskWindow): Promise<boolean> {
  const stop = Date.now() + 6000
  // The new window answers once its renderer listens; until then the request times out.
  while (Date.now() < stop) {
    if ((await askWindow(windowKey, { kind: 'bounds', win }, 1500)) === true) {
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return false
}

/** Opens one window with the saved items again, where it was; items now elsewhere stay put. */
export async function restoreClosedScreen(saved: ClosedScreen): Promise<boolean> {
  const snapshot = getWindowOwnershipSnapshot()
  const items = saved.claims.filter((claim) => !heldBySecondary(snapshot, claim))
  const dropPoint = saved.win ? center(saved.win) : undefined
  let windowKey: string | undefined
  let missed = 0
  for (const item of items) {
    const result = await claimWindowItem(item, windowKey ? { windowKey } : 'new-window', {
      select: !windowKey,
      ...(dropPoint ? { dropPoint } : {})
    }).catch(() => null)
    if (result?.ok) {
      windowKey ??= result.windowKey
    } else {
      missed += 1
    }
  }
  if (!windowKey) {
    toast.error(dropCopy('screenRestoreFailed'))
    return false
  }
  write(SAVED, null)
  const placed = saved.win ? await place(windowKey, saved.win) : true
  if (missed > 0 || !placed) {
    // The window is back; say what is not, rather than claim a full restore.
    toast.warning(dropCopy(missed > 0 ? 'screenRestorePartial' : 'screenRestoreUnplaced'))
  }
  return true
}

function offer(saved: ClosedScreen, word: 'screenClosed' | 'screenClosedBefore'): void {
  toast(dropCopy(word), {
    id: 'desk-closed-screen',
    duration: TOAST_MS,
    action: {
      label: dropCopy('screenRestore'),
      onClick: () => void restoreClosedScreen(saved)
    }
  })
}

/** Runs in the main window only, for as long as it lives. */
export function watchClosedScreens(): () => void {
  if (!window.api?.ownership?.deskWindows) {
    return () => {}
  }
  const startedAt = Date.now()
  const aliveBefore = readTime(ALIVE)
  let known = new Map<string, readonly WindowClaim[]>()
  const places = new Map<string, DeskWindow>()
  const locate = async (): Promise<void> => {
    for (const win of await deskWindows().catch((): DeskWindow[] => [])) {
      if (!win.main && !win.minimized) {
        places.set(win.key, win)
      }
    }
  }
  const sync = (): void => {
    if (!hasWindowOwnershipSnapshotHydrated()) {
      return
    }
    const snapshot = getWindowOwnershipSnapshot()
    for (const { key, claims } of closedSince(known, snapshot)) {
      if (consumeSkip(key)) {
        continue
      }
      const saved: ClosedScreen = { claims, win: places.get(key) ?? null, at: Date.now() }
      write(SAVED, saved)
      offer(saved, 'screenClosed')
    }
    known = new Map(
      snapshot.claims
        .filter((entry) => entry.windowKey !== MAIN_WINDOW_KEY && entry.claims.length > 0)
        .map((entry) => [entry.windowKey, entry.claims])
    )
    for (const key of places.keys()) {
      if (!known.has(key)) {
        places.delete(key)
      }
    }
    void locate()
  }
  const beat = (): void => write(ALIVE, Date.now())
  const unsubscribe = subscribeWindowOwnershipSnapshot(sync)
  sync()
  beat()
  const interval = setInterval(() => {
    beat()
    void locate()
  }, BEAT_MS)
  window.addEventListener('pagehide', beat)
  const startCheck = setTimeout(() => {
    const saved = readSaved()
    if (offerOnStart(saved, aliveBefore, startedAt, getWindowOwnershipSnapshot()) && saved) {
      write(SAVED, { ...saved, offered: true })
      offer(saved, 'screenClosedBefore')
    }
  }, START_CHECK_MS)
  return () => {
    unsubscribe()
    clearInterval(interval)
    clearTimeout(startCheck)
    window.removeEventListener('pagehide', beat)
  }
}
