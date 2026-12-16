import { useEffect, useSyncExternalStore } from 'react'
import { isWindowsDesktopClient } from '@/lib/files/os-open/windows-path-access'
import { currentWindowKey } from '@/lib/workspace/ownership/window-ownership-identity'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { useAppStore } from '@/store/index'
import { groupIds, isTree, ratioAt, type Tree } from './layout-model'
import type { DeskShape } from '../../../shared/window-ownership/desktop-tools'

type Override = { source: string; tree: Tree }
const listeners = new Set<() => void>()
let revision = 0
const changes = new Map<string, Override | null>()
const previous = new Map<string, DeskShape>()
const history = new Map<string, DeskShape>()
export const applying = new Set<string>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function version() {
  return revision
}
function key(id: string) {
  return `orca.custom.arrangement.v1.${JSON.stringify([currentWindowKey(), id])}`
}
function read(id: string) {
  if (!changes.has(id)) {
    let value: Override | null = null
    try {
      const parsed = JSON.parse(localStorage.getItem(key(id)) ?? 'null')
      if (parsed && typeof parsed.source === 'string' && isTree(parsed.tree)) {
        value = { source: parsed.source, tree: parsed.tree }
      }
    } catch {
      value = null
    }
    changes.set(id, value)
  }
  return changes.get(id)
}
function signature(tree: Tree) {
  return JSON.stringify(tree, (k, v) => (k === 'ratio' ? undefined : v))
}
function sameIds(a: Tree, b: Tree) {
  const ordered = groupIds(a).sort()
  return (
    new Set(ordered).size === ordered.length &&
    JSON.stringify(ordered) === JSON.stringify(groupIds(b).sort())
  )
}
export function shownLayout(id: string, actual: Tree) {
  if (!isWindowsDesktopClient()) {
    return actual
  }
  const pref = read(id)
  return pref && pref.source === signature(actual) && sameIds(pref.tree, actual)
    ? pref.tree
    : actual
}
export function arrange(id: string, tree: Tree) {
  const actual = useAppStore.getState().layoutByWorktree[id]
  if (!actual || !sameIds(tree, actual) || !isTree(tree)) {
    throw new Error('工作区布局已改变，请重试')
  }
  const value = { source: signature(actual), tree }
  changes.set(id, value)
  try {
    localStorage.setItem(key(id), JSON.stringify(value))
  } catch {
    /* Retain this window's in-memory view. */
  }
  revision++
  for (const fn of listeners) {
    fn()
  }
}
export function resizeArrangement(id: string, path: string, ratio: number) {
  if (!isWindowsDesktopClient()) {
    return false
  }
  const actual = useAppStore.getState().layoutByWorktree[id]
  if (!actual) {
    return false
  }
  const tree = shownLayout(id, actual)
  if (actual === tree) {
    return false
  }
  arrange(id, ratioAt(tree, path ? path.split('.') : [], ratio))
  return true
}
export function shapeOf(id: string, tree: Tree): DeskShape {
  const { groupsByWorktree, unifiedTabsByWorktree } = useAppStore.getState()
  const groups = groupsByWorktree[id] ?? []
  const tabs = unifiedTabsByWorktree[id] ?? []
  return {
    tree,
    tabs: groupIds(tree).map((key) => {
      const owned = new Set(tabs.filter((t) => t.groupId === key).map((t) => t.id))
      const ordered =
        groups.find((g) => g.id === key)?.tabOrder.filter((t) => owned.delete(t)) ?? []
      return [...ordered, ...owned]
    })
  }
}
export function lastShape(id: string) {
  return history.get(id)
}
export function rememberShape(id: string, shape: DeskShape) {
  history.set(id, shape)
  const actual = useAppStore.getState().layoutByWorktree[id]
  if (actual) {
    previous.set(id, shapeOf(id, shownLayout(id, actual)))
  }
}
function movedBetween(before: DeskShape, after: DeskShape) {
  const positions = new Map<string, number>()
  before.tabs.forEach((tabs, index) => tabs.forEach((tab) => positions.set(tab, index)))
  return after.tabs.some((tabs, index) =>
    tabs.some((tab) => positions.has(tab) && positions.get(tab) !== index)
  )
}
export function useArrangement(id: string, actual: Tree, active: boolean) {
  useSyncExternalStore(subscribe, version)
  const groups = useAppStoreEntry(
    'groupsByWorktree',
    active && isWindowsDesktopClient() ? id : null
  )
  const tree = shownLayout(id, actual)
  useEffect(() => {
    if (!active || !isWindowsDesktopClient()) {
      return
    }
    const before = previous.get(id)
    const after = shapeOf(id, tree)
    if (
      before &&
      !applying.has(id) &&
      (JSON.stringify(before.tree) !== JSON.stringify(after.tree) || movedBetween(before, after))
    ) {
      history.set(id, before)
    }
    previous.set(id, after)
  }, [id, tree, active, groups])
  return tree
}
