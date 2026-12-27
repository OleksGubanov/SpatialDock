import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DockCore, area, orientedPosition, setPosition, span, validate } from '../dist/core/index.js'
import { preset, names } from '../demo/layouts.js'

const metrics = { interactive: 36, along: 36, strip: 36 }
const run = (c, cmd) => {
  const before = c.serialize()
  const preview = c.preview(cmd)
  assert.equal(c.serialize(), before)
  const result = c.execute(cmd)
  assert.deepEqual(result, preview)
  assert.ok(result.ok, JSON.stringify([cmd, result.reason]))
  validate(result.layout, c.limits)
  return result.layout
}
test('F30 old layout v2 and four independent choices, resetting the primary promotes the other axis', () => {
  const c = new DockCore(preset('Single'), metrics)
  const old = { expanded: { side: 'top', align: 'end' }, collapsed: { side: 'left', align: 'center' } }
  let prefs = setPosition(old, 'expanded', true, { side: 'right', align: 'start' })
  prefs = setPosition(prefs, 'collapsed', false, { side: 'bottom', align: 'end' })
  run(c, { type: 'positions', id: 'A', positions: prefs })
  const loaded = new DockCore(JSON.parse(c.serialize()), metrics)
  assert.deepEqual(area(loaded.layout, 'A').positions, prefs)
  assert.deepEqual(orientedPosition(prefs, 'expanded', false), old.expanded)
  for (const [orientation, side] of [
    ['vertical', 'left'],
    ['horizontal', 'bottom'],
  ]) {
    const result = run(loaded, { type: 'collapse', orientation, id: 'A' })
    assert.equal(area(result, 'A').collapsed.side, side)
    run(loaded, { type: 'undo' })
  }
  assert.deepEqual(setPosition(setPosition(prefs, 'expanded', true), 'collapsed', false), old)
  for (const positions of [
    { expandedAlternate: old.expanded },
    { ...old, collapsedAlternate: old.collapsed },
  ]) {
    assert.equal(loaded.execute({ type: 'positions', positions, id: 'A' }).ok, false)
  }
})
test('F40 restore beyond a rigid neighbour in Chain, reject impossible Columns without mutation', () => {
  for (const rules of [{ lock: 'width' }, { capabilities: { resize: false } }])
    for (const layout of ['Chain', 'Columns']) {
      const c = new DockCore(preset(layout), metrics)
      run(c, { type: 'collapse', id: 'A', orientation: 'vertical' })
      const before = run(c, { type: 'configure', id: 'B', rules })
      const cmd = { type: 'restore', id: 'A' }
      if (layout === 'Columns') {
        assert.equal(c.execute(cmd).ok, false)
        assert.deepEqual(c.layout, before)
      } else {
        const after = run(c, cmd)
        assert.equal(span(area(after, 'B').rect, 'x'), span(area(before, 'B').rect, 'x'))
        assert.equal(span(area(after, 'A').rect, 'x'), 300)
        assert.deepEqual(run(c, { type: 'undo' }), before)
        assert.deepEqual(run(c, { type: 'redo' }), after)
      }
    }
})
test('F32 F40 changing minima with multiple strips keeps state, coverage, nested data and history', () => {
  for (const name of names)
    for (const reverse of [false, true]) {
      const data = preset(name)
      data.areas[0].child = preset('Columns')
      const c = new DockCore(data, metrics)
      const ids = data.areas.map((a) => a.id)
      if (reverse) ids.reverse()
      for (const [i, id] of ids.entries()) {
        const s = run(c, { type: 'collapse', id, orientation: i % 2 ? 'vertical' : 'horizontal' })
        assert.equal(s.areas.length, ids.length + Number(i === ids.length - 1))
      }
      const saved = c.serialize()
      for (const n of [52, 84, 36, 44]) {
        c.viewport(820, 530, { interactive: n, along: n, strip: n })
        validate(c.layout, c.limits)
        assert.equal(c.serialize(), saved)
      }
      for (const id of ids) run(c, { type: 'restore', id })
      assert.deepEqual(area(c.layout, 'A').child, data.areas[0].child)
    }
})
