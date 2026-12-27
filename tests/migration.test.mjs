import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { DockCore, single, area, validate } from '../dist/core/index.js'

const read = (name) => JSON.parse(fs.readFileSync(name, 'utf8'))
test('D201 26.8.2 metadata, private package, layout v2', () => {
  assert.equal(read('package.json').version, '26.8.2')
  assert.equal(read('package.json').private, true)
  assert.equal(read('package-lock.json').packages[''].version, '26.8.2')
  assert.equal(single().version, 2)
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
    if (name !== 'Columns') assert.deepEqual(actual, new DockCore(layout).layout)
    else {
      const a = area(actual, 'A')
      assert.equal(a.collapsed, undefined)
      assert.equal(a.rect.right, 600)
      assert.equal(a.control.thickness, undefined)
      assert.equal(a.control.side, 'top')
      const snapshot = imported.serialize()
      const result = imported.execute({ type: 'collapse', id: 'A' })
      assert.ok(result.ok, result.reason)
      assert.equal(area(result.layout, 'A').collapsed.side, 'top')
      assert.equal(area(result.layout, 'A').rect.bottom, 36)
      assert.ok(imported.execute({ type: 'undo' }).ok)
      assert.equal(imported.serialize(), snapshot)
    }
    assert.equal(area(actual, 'A').content, 'flags')
    assert.deepEqual(area(actual, 'A').pins, ['notes'])
    const second = new DockCore(JSON.parse(imported.serialize()))
    assert.deepEqual(second.layout, actual)
  }
})
test('v1 legacy sizes never affect a v2 strip or nested area', () => {
  const old = read('tests/data/v1.json').Grid
  old.areas[0].control.style = { strip: 99, cornerStyle: 'filled' }
  old.areas[0].control.vertical = 'icon'
  old.areas[0].child = structuredClone(old)
  const core = new DockCore(old)
  const raw = JSON.parse(core.serialize())
  for (const layout of [raw, raw.areas[0].child]) {
    assert.equal(layout.version, 2)
    assert.deepEqual(Object.keys(layout.areas[0].control).sort(), ['align', 'display', 'order', 'side'])
  }
  for (const [key, value] of Object.entries({
    vertical: 'icon',
    thickness: 99,
    stripSide: 'bottom',
    style: { strip: 77 },
  })) {
    const before = core.serialize()
    assert.equal(core.execute({ type: 'control', id: 'A', patch: { [key]: value } }).ok, false)
    raw.areas[0].control[key] = value
    assert.equal(core.load(JSON.stringify(raw)).ok, false)
    delete raw.areas[0].control[key]
    assert.equal(core.serialize(), before)
  }
  core.viewport(1200, 840, { strip: 52 })
  for (const id of ['A', 'B']) assert.ok(core.execute({ type: 'collapse', id }).ok)
  for (const id of ['A', 'B']) {
    const { top, bottom } = area(core.layout, id).rect
    assert.equal(bottom - top, 52)
  }
})
test('controller group keeps geometry and forms one undo step', () => {
  const core = new DockCore(single())
  const before = core.serialize()
  for (const patch of [{ side: 'left' }, { order: 'reverse' }, { display: 'text' }])
    assert.ok(core.execute({ type: 'control', id: 'A', patch, group: 'edit' }).ok)
  const after = core.serialize()
  assert.ok(core.execute({ type: 'undo' }).ok)
  assert.equal(core.serialize(), before)
  assert.equal(core.canUndo, false)
  assert.ok(core.execute({ type: 'redo' }).ok)
  assert.equal(core.serialize(), after)
})
