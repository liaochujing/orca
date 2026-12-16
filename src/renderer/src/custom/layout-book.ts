import { desktopCopy } from '@/custom/desktop-copy'
import type {
  DeskLayout,
  DeskShape,
  DeskWindow
} from '../../../shared/window-ownership/desktop-tools'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { askWindow, deskWindows } from './desk-requests'
import { validShape } from './layout-model'
import { captureLayout } from './desk-layout'
import { useAppStore } from '@/store/index'
import { lastShape } from './window-arrangement'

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
async function slotsFor(scope: string) {
  const windows = await deskWindows()
  const states = await Promise.all(
    windows.map(async (win): Promise<Slot | null> => {
      const result = await askWindow(win.key, { kind: 'layout' })
      if (result === null) {
        throw new Error(desktopCopy('busyWindow'))
      }
      if (
        !result ||
        typeof result !== 'object' ||
        !('scope' in result) ||
        (scope !== '*' && scope !== result.scope)
      ) {
        return null
      }
      return { win, state: result }
    })
  )
  return states.filter((s): s is Slot => !!s)
}
export async function savePreset(name: string, scope: string) {
  const active = captureLayout()
  const win =
    scope === '@' ? (await deskWindows()).find((w) => w.key === currentWindowKey()) : undefined
  const slots =
    scope === '@'
      ? win && active
        ? [
            {
              win,
              state: {
                scope,
                shape: { tree: active.shape.tree, tabs: active.shape.tabs.map(() => []) }
              }
            }
          ]
        : []
      : await slotsFor(scope)
  if (!slots.length) {
    throw new Error(desktopCopy('noWorkspace'))
  }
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

async function applySlots(saved: Slot[], live: Slot[], template: boolean, position = true) {
  const used = new Set<string>()
  const pairs = saved.map((row) => {
    const match = (s: Slot) =>
      !used.has(s.win.key) && (template || s.state.scope === row.state.scope)
    const actual =
      live.find((s) => match(s) && s.win.key === row.win.key) ??
      live.find((s) => match(s) && s.win.main === row.win.main)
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
          win: position ? row.win : undefined,
          template
        },
        30000
      )
    )
  )
  if (results.some((ok) => ok !== true)) {
    throw new Error(desktopCopy('partialLayout'))
  }
}
export async function applyPreset(p: Preset) {
  if (p.scope === '@') {
    return applyHere(p.slots[0]!.state.shape, true)
  }
  await applySlots(p.slots, await slotsFor(p.scope), false)
}
export async function applyHere(shape: DeskShape, template: boolean) {
  const state = captureLayout()
  if (!state) {
    throw new Error(desktopCopy('targetWorkspace'))
  }
  const ok = await askWindow(currentWindowKey(), {
    kind: 'restore',
    expected: state,
    shape,
    template
  })
  if (ok !== true) {
    throw new Error(desktopCopy('incomplete'))
  }
}
export function previousHere() {
  const id = useAppStore.getState().activeWorktreeId
  return id ? lastShape(id) : undefined
}
export function hasUndo() {
  return !!undo.length
}
export async function undoPreset() {
  if (undo.length) {
    await applySlots(undo, await slotsFor('*'), false)
  }
}
