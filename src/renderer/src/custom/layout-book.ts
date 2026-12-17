import { desktopCopy } from '@/custom/desktop-copy'
import type {
  DeskLayout,
  DeskLayoutInfo,
  DeskShape,
  DeskWindow
} from '../../../shared/window-ownership/desktop-tools'
import { askWindow, deskWindows } from './desk-requests'
import { validShape } from './layout-model'

const BOOK = 'orca.custom.layoutBook.v1'
type Slot = { win: DeskWindow; state: DeskLayout }
export type Preset = { name: string; scope: string; slots: Slot[] }
let undo: Slot[] = []
export function presets(): Preset[] {
  try {
    return readBook()
  } catch {
    return []
  }
}
function readBook(): Preset[] {
  const items: Preset[] = JSON.parse(localStorage.getItem(BOOK) ?? '[]')
  if (!Array.isArray(items)) {
    throw new Error(desktopCopy('invalidBook'))
  }
  return items.filter(
    (p) =>
      p &&
      typeof p.name === 'string' &&
      typeof p.scope === 'string' &&
      Array.isArray(p.slots) &&
      p.slots.length &&
      p.slots.every(
        (s) =>
          s?.win &&
          typeof s.win.key === 'string' &&
          typeof s.state?.scope === 'string' &&
          validShape(s.state.shape)
      )
  )
}
export type Target = { win: DeskWindow; info: DeskLayoutInfo }
export type LayoutWindow = { win: DeskWindow; info: DeskLayoutInfo | null; unavailable: boolean }

export async function layoutWindows(): Promise<LayoutWindow[]> {
  const windows = await deskWindows()
  return Promise.all(
    windows.map(async (win) => {
      const result = await askWindow(win.key, { kind: 'layout' })
      const info = result && typeof result === 'object' && 'state' in result ? result : null
      return { win, info, unavailable: result === null }
    })
  )
}

export function windowScope(target: Target) {
  return `!${target.info.state.scope}`
}

function matchingSlots(windows: LayoutWindow[], scope: string) {
  if (windows.some((w) => w.unavailable || (scope === '*' && !w.info))) {
    throw new Error(desktopCopy('busyWindow'))
  }
  return windows.flatMap(({ win, info }) =>
    info && (scope === '*' || scope === info.state.scope) ? [{ win, state: info.state }] : []
  )
}

async function checkTarget(target: Target) {
  const fresh = await askWindow(target.win.key, { kind: 'layout' })
  if (
    !fresh ||
    typeof fresh !== 'object' ||
    !('state' in fresh) ||
    JSON.stringify(target.info.state) !== JSON.stringify(fresh.state)
  ) {
    throw new Error(desktopCopy('changedLayout'))
  }
  return fresh.state
}

async function collect(target: Target, scope: string) {
  if (scope === '@' || scope === windowScope(target)) {
    const active = await checkTarget(target)
    const state =
      scope === '@'
        ? { scope, shape: { tree: active.shape.tree, tabs: active.shape.tabs.map(() => []) } }
        : active
    return [{ win: target.win, state }]
  }
  const slots = matchingSlots(await layoutWindows(), scope)
  if (
    !slots.some(
      (s) =>
        s.win.key === target.win.key &&
        JSON.stringify(s.state) === JSON.stringify(target.info.state)
    )
  ) {
    throw new Error(desktopCopy('changedLayout'))
  }
  return slots
}

export async function savePreset(name: string, scope: string, target: Target) {
  const slots = await collect(target, scope)
  const list = readBook()
  if (list.some((p) => p.name === name && p.scope === scope)) {
    throw new Error(desktopCopy('duplicate'))
  }
  if (list.length >= 48) {
    throw new Error(desktopCopy('limit'))
  }
  localStorage.setItem(BOOK, JSON.stringify([{ scope, name, slots }, ...list]))
}
export function deletePreset(p: Preset) {
  localStorage.setItem(
    BOOK,
    JSON.stringify(readBook().filter((row) => row.scope !== p.scope || row.name !== p.name))
  )
}

async function applySlots(saved: Slot[], live: Slot[], exact = false) {
  const used = new Set<string>()
  const reserved = new Set(saved.map((row) => row.win.key))
  const pairs = saved.map((row) => {
    const matches = live.filter((s) => !used.has(s.win.key) && s.state.scope === row.state.scope)
    const keyed = matches.find((s) => s.win.key === row.win.key)
    const others = matches.filter((s) => !reserved.has(s.win.key) && s.win.main === row.win.main)
    const sameScreen = others.filter((s) => s.win.display === row.win.display)
    const candidates = sameScreen.length ? sameScreen : others
    const actual = keyed ?? (!exact && candidates.length === 1 ? candidates[0] : undefined)
    if (!actual) {
      throw new Error(desktopCopy('missing'))
    }
    used.add(actual.win.key)
    return { actual, row }
  })
  undo = pairs.map(({ actual }) => actual)
  const results = await Promise.all(
    pairs.map(({ actual, row }) =>
      askWindow(
        actual.win.key,
        {
          kind: 'restore',
          expected: actual.state,
          shape: row.state.shape,
          win: row.win,
          template: false
        },
        30000
      )
    )
  )
  if (results.some((ok) => ok !== true)) {
    throw new Error(desktopCopy('partialLayout'))
  }
}
export async function applyPreset(p: Preset, target: Target) {
  if (p.scope === '@' || p.scope === windowScope(target)) {
    return applyAt(target, p.slots[0]!.state.shape, p.scope === '@')
  }
  if (p.scope !== '*' && p.scope !== target.info.state.scope) {
    throw new Error(desktopCopy('changedLayout'))
  }
  await applySlots(p.slots, await collect(target, p.scope))
}
export async function applyAt(target: Target, shape: DeskShape, template: boolean) {
  const ok = await askWindow(
    target.win.key,
    { kind: 'restore', expected: target.info.state, shape, template },
    30000
  )
  if (ok !== true) {
    throw new Error(desktopCopy('incomplete'))
  }
}
export function hasUndo() {
  return !!undo.length
}
export async function undoPreset() {
  if (undo.length) {
    await applySlots(undo, matchingSlots(await layoutWindows(), '*'), true)
  }
}
