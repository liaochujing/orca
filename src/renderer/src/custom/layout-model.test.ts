import { it, expect } from 'vitest'
import { assignSlots, groupIds, ratioAt, rebind, shapeFor, validShape } from './layout-model'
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
