import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DockCore, area, axisOf, span, validate, sides } from '../dist/core/index.js'
import { preset, names } from '../demo/layouts.js'
const metrics = { interactive: 30, along: 30, strip: 36 }
function run(c, cmd) {
  const before = c.serialize(),
    preview = c.preview(cmd)
  assert.equal(c.serialize(), before)
  const result = c.execute(cmd)
  assert.ok(result.ok, JSON.stringify([cmd, result.reason]))
  assert.deepEqual(result, preview)
  validate(result.layout, c.limits)
  return result.layout
}
test('F20 F24 F25 move folded editor to all four sides, keep child, restore, permissions and history', () => {
  for (const side of sides) {
    const s = preset('Grid'),
      a = area(s, 'A')
    a.child = preset('Chain')
    a.content = 'notes'
    a.pins = ['notes']
    const c = new DockCore(s, metrics)
    run(c, { type: 'positions', id: 'A', positions: { collapsed: { side, align: 'end' } } })
    run(c, { type: 'collapse', id: 'A', orientation: 'vertical' })
    const before = c.serialize()
    assert.ok(c.previewExtraction('A').ok)
    const move = { type: 'move', id: 'A', target: 'D', side }
    const after = run(c, move),
      dock = area(after, 'A')
    assert.equal(dock.collapsed.side, side)
    assert.equal(span(dock.rect, axisOf(side)), 36)
    assert.deepEqual(dock.child, a.child)
    assert.deepEqual(dock.pins, a.pins)
    run(c, { type: 'undo' })
    assert.equal(c.serialize(), before)
    run(c, { type: 'redo' })
    const copy = new DockCore(JSON.parse(c.serialize()), metrics)
    assert.deepEqual(copy.layout, after)
    const restored = area(run(copy, { type: 'restore', id: 'A' }), 'A')
    assert.equal(restored.content, 'notes')
    assert.deepEqual(restored.child, a.child)
    run(c, { type: 'configure', id: 'A', rules: { capabilities: { move: false } } })
    assert.equal(c.previewExtraction('A').ok, false)
    assert.equal(c.execute(move).ok, false)
  }
})
test('F23 F26 F29 pinwheel has no 37–203 dead zone after E and D, both algorithms and scopes', () => {
  for (const algorithm of ['proportional', 'sequential'])
    for (const scope of ['segment', 'boundary']) {
      const c = new DockCore(preset('Non-slicing'), { ...metrics, algorithm })
      for (const id of ['E', 'D']) run(c, { type: 'collapse', id })
      for (let at = 37; at <= 205; at++) {
        const r = c.preview({ type: 'resize', id: 'D', side: 'right', at, scope, threshold: 0 })
        assert.ok(r.ok, r.reason)
        assert.equal(area(r.layout, 'D').rect.right, at)
        assert.ok(!area(r.layout, 'D').collapsed)
      }
    }
})
test('F24 F27 explicit axis, first/last replacement, both orders, restore and JSON', () => {
  for (const name of names)
    for (const orientation of ['vertical', 'horizontal'])
      for (const reverse of [false, true]) {
        const c = new DockCore(preset(name), metrics),
          ids = c.layout.areas.map((a) => a.id)
        if (reverse) ids.reverse()
        for (const [i, id] of ids.entries()) {
          const next = run(c, { type: 'collapse', id, orientation })
          assert.equal(axisOf(area(next, id).collapsed.side), orientation === 'vertical' ? 'x' : 'y')
          assert.equal(next.areas.length, ids.length + Number(i === ids.length - 1))
        }
        for (const id of ids.reverse()) run(c, { type: 'restore', id })
        assert.deepEqual(c.layout, new DockCore(JSON.parse(c.serialize()), metrics).layout)
      }
})
test('F23 F24 F25 command and pressure respect constraints and do not change preferred positions', () => {
  for (const side of sides) {
    const c = new DockCore(preset('Single'), metrics)
    const positions = { expanded: { side: 'top', align: 'start' }, collapsed: { side, align: 'center' } }
    run(c, { type: 'positions', id: 'A', positions })
    run(c, { type: 'configure', id: 'A', rules: { minWidth: 250, minHeight: 180 } })
    const orientation = axisOf(side) === 'x' ? 'vertical' : 'horizontal'
    const a = area(run(c, { type: 'collapse', id: 'A', orientation }), 'A')
    assert.equal(a.collapsed.side, side)
    assert.equal(span(a.rect, axisOf(side)), 36)
    const next = area(run(c, { type: 'restore', id: 'A' }), 'A')
    assert.ok(span(next.rect, 'x') >= 250 && span(next.rect, 'y') >= 180)
    assert.deepEqual(next.positions, positions)
    assert.equal(
      c.execute({ type: 'positions', id: 'A', positions: { expanded: { side: 'unknown' } } }).ok,
      false,
    )
    assert.equal(c.execute({ type: 'collapse', id: 'A', orientation: 'diagonal' }).ok, false)
  }
})
