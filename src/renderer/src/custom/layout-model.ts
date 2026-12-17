import type { TabGroupLayoutNode as Tree } from '../../../shared/workspace-layout/tab-groups/tab-types'
import type { DeskShape } from '../../../shared/window-ownership/desktop-tools'
export type { Tree }

export function groupIds(tree: Tree): string[] {
  return tree.type === 'leaf' ? [tree.groupId] : [...groupIds(tree.first), ...groupIds(tree.second)]
}
export function rebind(tree: Tree, ids: readonly string[]): Tree {
  const old = groupIds(tree)
  if (old.length !== ids.length || new Set(ids).size !== ids.length) {
    throw new Error('分屏数量或标识已改变')
  }
  function visit(node: Tree): Tree {
    if (node.type === 'leaf') {
      return { type: 'leaf', groupId: ids[old.indexOf(node.groupId)]! }
    }
    return { ...node, first: visit(node.first), second: visit(node.second) }
  }
  return visit(tree)
}
export function isTree(node: unknown, depth = 0): node is Tree {
  if (depth > 30 || !node || typeof node !== 'object' || !('type' in node)) {
    return false
  }
  if (node.type === 'leaf') {
    return 'groupId' in node && typeof node.groupId === 'string' && !!node.groupId
  }
  return (
    node.type === 'split' &&
    'direction' in node &&
    ['horizontal', 'vertical'].includes(String(node.direction)) &&
    (!('ratio' in node) ||
      node.ratio === undefined ||
      (typeof node.ratio === 'number' && node.ratio > 0 && node.ratio < 1)) &&
    'first' in node &&
    'second' in node &&
    isTree(node.first, depth + 1) &&
    isTree(node.second, depth + 1)
  )
}
export function validShape(shape: DeskShape) {
  if (!shape || !isTree(shape.tree) || !Array.isArray(shape.tabs)) {
    return false
  }
  const ids = groupIds(shape.tree)
  return (
    ids.length <= 32 &&
    new Set(ids).size === ids.length &&
    ids.length === shape.tabs.length &&
    shape.tabs.every((list) => Array.isArray(list) && list.every((id) => typeof id === 'string'))
  )
}
export function ratioAt(tree: Tree, path: string[], ratio: number): Tree {
  if (tree.type === 'leaf') {
    throw new Error('分隔线已改变')
  }
  if (!path.length) {
    return { ...tree, ratio }
  }
  const [edge, ...tail] = path
  if (edge !== 'first' && edge !== 'second') {
    throw new Error('分屏路径无效')
  }
  return { ...tree, [edge]: ratioAt(tree[edge], tail, ratio) }
}
export function snapSplit(value: number, px: number) {
  return (
    [0.25, 1 / 3, 0.5, 2 / 3, 0.75].find(
      (stop) => Math.abs(stop - value) * px <= Math.min(8, px * 0.02)
    ) ?? value
  )
}
export function shapeFor(kind: 'one' | 'columns' | 'rows' | 'three' | 'grid'): DeskShape {
  const leaf = (groupId: string): Tree => ({ type: 'leaf', groupId })
  const split = (
    first: Tree,
    second: Tree,
    direction: 'horizontal' | 'vertical' = 'horizontal'
  ): Tree => ({ type: 'split', direction, first, second, ratio: 0.5 })
  const pair = split(leaf('a'), leaf('b'), 'vertical')
  const tree =
    kind === 'one'
      ? leaf('a')
      : kind === 'rows'
        ? pair
        : kind === 'columns'
          ? split(leaf('a'), leaf('b'))
          : split(kind === 'three' ? leaf('a') : pair, split(leaf('c'), leaf('d'), 'vertical'))
  return { tree, tabs: groupIds(tree).map(() => []) }
}

/** Reserve surviving slots first, then match the old tab occupying a renamed group. */
export function assignSlots(target: DeskShape, current: DeskShape) {
  const remaining = new Set(groupIds(current.tree))
  const ids = groupIds(target.tree)
  const result = ids.map((id) => (remaining.delete(id) ? id : null))
  const live = groupIds(current.tree)
  for (let i = 0; i < result.length; i++) {
    if (result[i]) {
      continue
    }
    const match = live.find(
      (id, index) =>
        remaining.has(id) && target.tabs[i]?.some((t) => current.tabs[index]?.includes(t))
    )
    if (match) {
      remaining.delete(match)
      result[i] = match
    }
  }
  const rest = [...remaining]
  return result.map((id) => id ?? rest.shift() ?? null)
}

export function swapPanes(shape: DeskShape, first: string, second: string): DeskShape | null {
  const ids = groupIds(shape.tree)
  const a = ids.indexOf(first)
  const b = ids.indexOf(second)
  if (a === -1 || b === -1 || a === b) {
    return null
  }
  const order = ids.map((_, i) => (i === a ? b : i === b ? a : i))
  return {
    tree: rebind(
      shape.tree,
      order.map((i) => ids[i]!)
    ),
    tabs: order.map((i) => shape.tabs[i]!)
  }
}

export function samePaneContents(before: DeskShape, after: DeskShape) {
  const original = new Map(groupIds(before.tree).map((key, i) => [key, before.tabs[i]]))
  return (
    before.tabs.length === after.tabs.length &&
    groupIds(after.tree).every((key, i) => {
      const tabs = original.get(key)
      const next = after.tabs[i]
      return !!tabs && tabs.length === next?.length && tabs.every((id, j) => id === next[j])
    })
  )
}
