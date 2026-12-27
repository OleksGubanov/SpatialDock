import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DockCore, area, sides, span, axisOf, opposite, validate } from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'

function check(core, cmd) {
  const r = core.preview(cmd)
  assert.ok(r.ok, r.reason)
  validate(r.layout, core.limits)
  return r.layout
}
for (const algorithm of ['proportional', 'sequential']) {
  test('F41 ' + algorithm + ' both axes, threshold edges, reversal and history', () => {
    for (const side of sides)
      for (const snap of [0, 1, 20, 72])
        for (const strip of [36, 54]) {
          const near = ['top', 'left'].includes(side)
          const id = { top: 'C', bottom: 'A', left: 'B', right: 'A' }[side]
          const c = new DockCore(preset('Grid'), {
            algorithm,
            interactive: 36,
            strip,
            collapseSnapThreshold: snap,
          })
          const before = c.layout,
            axis = axisOf(side)
          const anchor = area(before, id).rect[opposite[side]]
          const cmd = (width) => ({
            type: 'resize',
            side,
            id,
            at: anchor + (near ? -width : width),
            scope: 'segment',
          })
          for (const delta of [2, 1, 0, -1, 0, 1, 2]) {
            const desired = strip + snap + delta
            const a = area(check(c, cmd(desired)), id)
            assert.equal(!!a.collapsed, delta <= 0)
            assert.equal(span(a.rect, axis), delta <= 0 ? strip : desired)
            assert.equal(a.rect[opposite[side]], anchor)
          }
          assert.deepEqual(c.layout, before)
          const close = cmd(strip + snap)
          const after = check(c, close)
          assert.deepEqual(c.execute(close).layout, after)
          assert.deepEqual(c.execute({ type: 'undo' }).layout, before)
          assert.deepEqual(c.execute({ type: 'redo' }).layout, after)
          assert.ok(c.execute({ type: 'restore', id }).ok)
        }
  })
  test('F41 ' + algorithm + ' locks, capabilities, minimum and multiple strips', () => {
    const move = { type: 'resize', id: 'A', side: 'right', at: 56 }
    const options = { algorithm, interactive: 36, collapseSnapThreshold: 20 }
    for (const rules of [
      { lock: 'width' },
      { capabilities: { resize: false } },
      { capabilities: { collapse: false } },
      { minWidth: 120 },
    ]) {
      const s = preset('Columns')
      s.areas[0].rules = rules
      const c = new DockCore(s, options)
      if (rules.minWidth) {
        assert.equal(area(check(c, { ...move, at: 57 }), 'A').rect.right, 120)
        assert.equal(area(check(c, move), 'A').rect.right, 36)
      } else {
        const r = c.preview(move)
        if (r.ok) assert.equal(area(r.layout, 'A').collapsed, undefined)
        assert.deepEqual(c.layout, s)
      }
    }
    const chain = preset('Chain')
    chain.areas[1].rules = { minWidth: 120 }
    const constrained = new DockCore(chain, options)
    const at = algorithm === 'proportional' ? 661 : 544
    for (const offset of [-1, 0, 1, 0, -1]) {
      const b = area(check(constrained, { ...move, at: at + offset }), 'B')
      assert.equal(span(b.rect, 'x'), offset < 0 ? 120 : 36)
      assert.equal(b.rect.right, at + 56)
    }
    const c = new DockCore(preset('Chain'), options)
    for (const id of ['A', 'B', 'C']) {
      const at = area(c.layout, id).rect.left + 56
      const target = { ...move, at, id }
      const next = check(c, target)
      assert.ok(area(next, id).collapsed)
      assert.deepEqual(c.execute(target).layout, next)
    }
    assert.equal(c.layout.areas.filter((a) => a.collapsed).length, 3)
    assert.deepEqual(new DockCore(JSON.parse(c.serialize()), options).layout, c.layout)
  })
}
test('F41 pressure uses the resulting width of the pointed neighbour', () => {
  const c = new DockCore(preset('Chain'), { interactive: 36, collapseSnapThreshold: 20 })
  const step = (d) => area(check(c, { type: 'resize', id: 'A', side: 'right', at: 300 + d }), 'B')
  assert.ok(span(step(244).rect, 'x') > 56)
  assert.equal(span(step(360).rect, 'x'), 57)
  assert.equal(span(step(361).rect, 'x'), 36)
  assert.ok(step(361).collapsed)
  for (const threshold of [-1, Infinity, NaN])
    assert.throws(() => new DockCore(preset('Chain'), { collapseSnapThreshold: threshold }))
})
test('26.8.4 default snap, usable Restore and closest legal size past a locked neighbour', () => {
  for (const algorithm of ['proportional', 'sequential']) {
    const c = new DockCore(preset('Chain'), { interactive: 36, algorithm })
    assert.equal(c.limits.collapseSnapThreshold, 16)
    const cmd = { type: 'resize', id: 'A', side: 'right', at: 52 }
    assert.equal(area(check(c, { ...cmd, at: 53 }), 'A').rect.right, 53)
    assert.ok(area(c.execute(cmd).layout, 'A').collapsed)
    assert.equal(area(c.execute({ type: 'restore', id: 'A' }).layout, 'A').rect.right, 300)
    c.execute(cmd)
    for (const id of ['B', 'C', 'D'])
      assert.ok(
        c.execute({ type: 'configure', id, rules: id === 'B' ? { lock: 'width' } : { minWidth: 255 } })
          .ok,
      )
    const after = check(c, { type: 'restore', id: 'A' })
    assert.equal(area(after, 'A').rect.right, 126)
    assert.equal(span(area(after, 'B').rect, 'x'), 564)
  }
})
