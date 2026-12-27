import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DockCore,
  single,
  area,
  axisOf,
  opposite,
  sides,
  end,
  span,
  size,
  validate,
  empty,
  boundary,
} from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'
function commit(c, cmd) {
  const result = c.execute(cmd)
  assert.ok(result.ok, result.reason)
  validate(result.layout, c.limits)
  return result.layout
}
test('A01 a full-width intervening dock separates collinear cuts', () => {
  const s = {
    version: 2,
    width: 1200,
    height: 900,
    areas: [
      [0, 0, 600, 300],
      [600, 0, 1200, 300],
      [0, 300, 1200, 600],
      [0, 600, 600, 900],
      [600, 600, 1200, 900],
    ].map(([left, top, right, bottom], i) => empty(String(i), { left, top, right, bottom })),
  }
  assert.equal(boundary(s, s.areas[0], 'right').size, 2)
  const c = new DockCore(s)
  const next = commit(c, { type: 'resize', id: '0', side: 'right', at: 300 })
  assert.equal(area(next, '3').rect.right, 600)
  assert.equal(area(next, '1').rect.left, 300)
})
test('A03 all sides, from either edge, 1px release, no snap hysteresis or wrong-axis folds', () => {
  for (const side of sides)
    for (const flip of [false, true])
      for (const strip of [36, 47, 79]) {
        const initial = single()
        const c = new DockCore(initial, { strip, collapseSnapThreshold: 0 })
        commit(c, { type: 'control', id: 'A', patch: { side } })
        commit(c, { type: 'replaceContentReference', id: 'A', content: 'flag' })
        const edge = flip ? side : opposite[side]
        const axis = axisOf(edge)
        const s = commit(c, { type: 'split', id: 'A', side: edge, newId: 'B' })
        const before = c.serialize()
        const n = size(s, axis)
        const resize = (width) => ({
          type: 'resize',
          id: 'A',
          side: edge,
          at: edge === end(axis) ? width : n - width,
        })
        const pre = c.preview(resize(strip + 1))
        assert.ok(pre.ok)
        assert.equal(span(area(pre.layout, 'A').rect, axis), strip + 1)
        assert.equal(area(pre.layout, 'A').collapsed, undefined)
        assert.equal(c.serialize(), before)
        const folded = commit(c, resize(strip))
        const a = area(folded, 'A')
        assert.equal(a.control.side, side)
        assert.equal(a.collapsed.side, side)
        assert.equal(a.content, 'flag')
        assert.equal(span(a.rect, axis), strip)
        const saved = c.serialize()
        const copy = new DockCore(single(), { strip })
        assert.ok(copy.load(saved).ok)
        assert.deepEqual(commit(copy, { type: 'restore', id: 'A' }), s)
        commit(c, { type: 'undo' })
        assert.equal(c.serialize(), before)
        commit(c, { type: 'redo' })
        assert.equal(c.serialize(), saved)
        const expanded = area(commit(c, resize(strip + 1)), 'A')
        assert.equal(expanded.collapsed, undefined)
        assert.equal(span(expanded.rect, axis), strip + 1)
        const wrong = new DockCore(single(), { collapseSnapThreshold: 0 })
        commit(wrong, { type: 'control', id: 'A', patch: { side } })
        const cross = axis === 'x' ? 'bottom' : 'right'
        commit(wrong, { type: 'split', id: 'A', side: cross, newId: 'B' })
        const limit = area(commit(wrong, { type: 'resize', id: 'A', side: cross, at: 0 }), 'A')
        assert.equal(span(limit.rect, axisOf(cross)), wrong.limits.along)
        assert.equal(limit.collapsed, undefined)
      }
})
test('A04 A06 extracting a T stem or pinwheel centre is a pure, complete tiling', () => {
  for (const [name, id] of [
    ['T-junction', 'A'],
    ['Non-slicing', 'E'],
  ]) {
    const c = new DockCore(preset(name))
    const before = c.serialize()
    let events = 0
    c.subscribe(() => events++)
    const preview = c.previewExtraction(id)
    assert.ok(preview.ok, preview.reason)
    validate(preview.layout, c.limits)
    assert.ok(preview.layout.areas.every((a) => a.id !== id))
    if (name === 'T-junction') assert.ok(preview.layout.areas.every((a) => a.rect.left === 0))
    assert.equal(events, 0)
    assert.equal(c.serialize(), before)
    assert.equal(c.canUndo, false)
  }
})
