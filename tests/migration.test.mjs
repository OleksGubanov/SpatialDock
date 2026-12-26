import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { DockCore, single, area, validate } from '../dist/core/index.js'

const read = (name) => JSON.parse(fs.readFileSync(name, 'utf8'))
test('D201 26.3.0 metadata, private package, unchanged v1 layout version', () => {
  assert.equal(read('package.json').version, '26.3.0')
  assert.equal(read('package.json').private, true)
  assert.equal(read('package-lock.json').packages[''].version, '26.3.0')
  assert.equal(single().version, 1)
})
// Generated with the actual baseline core and presets at 5ad1c1e, not with
// the current empty() helper, so accidental schema changes are detected.
test('A12 D205 five saved workspaces from 0.1.0, legacy strip, nested references and history', () => {
  for (const [name, layout] of Object.entries(read('tests/data/v1.json'))) {
    const imported = new DockCore(single(1200, 840))
    assert.ok(imported.load(JSON.stringify(layout)).ok)
    assert.equal(imported.canUndo, false)
    const actual = imported.layout
    validate(actual, imported.limits)
    if (name !== 'Columns') assert.deepEqual(actual, layout)
    else {
      const a = area(actual, 'A')
      assert.equal(a.collapsed, undefined)
      assert.equal(a.rect.right, 600)
      assert.equal(a.control.thickness, 44)
      assert.equal(a.control.side, 'top')
      const snapshot = imported.serialize()
      const result = imported.execute({ type: 'collapse', id: 'A' })
      assert.ok(result.ok, result.reason)
      assert.equal(area(result.layout, 'A').collapsed.side, 'top')
      assert.equal(area(result.layout, 'A').rect.bottom, 44)
      assert.ok(imported.execute({ type: 'undo' }).ok)
      assert.equal(imported.serialize(), snapshot)
    }
    assert.equal(area(actual, 'A').content, 'flags')
    assert.deepEqual(area(actual, 'A').pins, ['notes'])
    const second = new DockCore(JSON.parse(imported.serialize()))
    assert.deepEqual(second.layout, actual)
  }
})
test('A10 independent frame, corner, notch and strip sizes with a shared gutter', () => {
  const c = new DockCore(single())
  assert.ok(c.execute({ type: 'split', id: 'A', side: 'right', newId: 'B' }).ok)
  const patch = { style: { strip: 41, radius: 8, notchDepth: 43, corner: 11, cornerHit: 18, border: 2 } }
  assert.ok(c.execute({ type: 'control', id: 'A', patch }).ok)
  patch.style.radius = 15
  assert.equal(area(c.layout, 'A').control.style.radius, 8)
  assert.equal(area(c.layout, 'B').control.style, undefined)
  const old = c.serialize()
  for (const style of [
    { gutter: 9 },
    { edgeHit: 8 },
    { strip: -10 },
    { corner: 2.5 },
    { radius: NaN },
  ]) {
    assert.equal(c.execute({ type: 'control', id: 'B', patch: { style } }).ok, false)
    assert.equal(c.serialize(), old)
  }
  c.viewport(1200, 800, { gap: 7, depth: 30, strip: 38 })
  assert.ok(c.execute({ type: 'collapse', id: 'A' }).ok)
  assert.equal(area(c.layout, 'A').rect.bottom, 50)
  c.viewport(1200, 800, { gap: 10, strip: 80 })
  assert.equal(area(c.layout, 'A').rect.bottom, 53)
  validate(c.layout, c.limits)
})
test('A01 A10 initially aligned strips may have independent effective widths', () => {
  const s = read('tests/data/v1.json').Grid
  const c = new DockCore(s)
  for (const id of ['A', 'C']) {
    assert.ok(c.execute({ type: 'control', id, patch: { side: 'left' } }).ok)
    assert.ok(c.execute({ type: 'collapse', id }).ok)
  }
  assert.equal(area(c.layout, 'A').rect.right, 36)
  assert.equal(area(c.layout, 'C').rect.right, 36)
  const next = c.execute({ type: 'control', id: 'C', patch: { style: { strip: 67 } } })
  assert.ok(next.ok, next.reason)
  assert.equal(area(c.layout, 'A').rect.right, 36)
  assert.equal(area(c.layout, 'C').rect.right, 67)
  validate(c.layout, c.limits)
})
