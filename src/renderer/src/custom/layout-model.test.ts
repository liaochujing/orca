import { it, expect } from 'vitest'
import {
  assignSlots,
  groupIds,
  ratioAt,
  rebind,
  shapeFor,
  swapPanes,
  samePaneContents,
  validShape
} from './layout-model'
it('preserves surviving groups and rebinds the missing slot by its live tab', () => {
  const saved = shapeFor('three')
  saved.tabs = [['first'], ['second'], ['third']]
  const live = {
    tree: rebind(saved.tree, ['x', 'a', 'y']),
    tabs: [['third'], ['first'], ['second']]
  }
  expect(assignSlots(saved, live)).toEqual(['a', 'y', 'x'])
  const sized = ratioAt(saved.tree, ['second'], 0.67)
  expect(groupIds(sized)).toEqual(['a', 'c', 'd'])
  expect(validShape({ ...saved, tree: sized })).toBe(true)
  expect(validShape({ ...saved, tree: ratioAt(saved.tree, [], Number.NaN) })).toBe(false)
  expect(() => rebind(saved.tree, ['a', 'b', 'a'])).toThrow()
})

it('round-trips a nested swap with an empty pane while preserving each group and split ratio', () => {
  const shape = shapeFor('three')
  shape.tree = ratioAt(shape.tree, ['second'], 0.65)
  shape.tabs = [['one', 'two'], ['three'], []]
  const swapped = swapPanes(shape, 'd', 'a')!
  expect(groupIds(swapped.tree)).toEqual(['d', 'c', 'a'])
  expect(swapped.tabs).toEqual([[], ['three'], ['one', 'two']])
  expect(samePaneContents(shape, swapped)).toBe(true)
  expect(samePaneContents(shape, { ...swapped, tabs: shape.tabs })).toBe(false)
  expect(swapPanes(swapped, 'a', 'd')).toEqual(shape)
  expect(swapPanes(shape, 'a', 'gone')).toBeNull()
})
