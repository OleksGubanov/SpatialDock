import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DockCore, single } from '../dist/core/index.js'
import { appearanceRules } from '../dist/themes/index.js'

test('A08 A09 local corner RGBA survives JSON and undo, rejects malformed input atomically', () => {
  const core = new DockCore(single())
  const style = { cornerStyle: 'filled', cornerColor: [255, 74, 9, 0.6], corner: 14, cornerHit: 22 }
  const change = (style) => core.execute({ type: 'control', id: 'A', patch: { style } })
  const result = change(style)
  assert.ok(result.ok, result.reason)
  const before = core.serialize()
  const copy = new DockCore(single())
  assert.ok(copy.load(before).ok)
  assert.deepEqual(copy.layout.areas[0].control.style, style)
  for (const invalid of [
    { cornerStyle: 'x' },
    { cornerColor: '#ccc' },
    { cornerColor: [1, 2, 3] },
    { cornerColor: [256, 0, 0, 1] },
    { cornerColor: [1, 2, 3, 1.1] },
    { cornerColor: [1, 2, NaN, 1] },
    { cornerColor: new Array(4) },
  ]) {
    assert.equal(change(invalid).ok, false)
    assert.equal(core.serialize(), before)
  }
  assert.ok(change({}).ok)
  assert.ok(core.execute({ type: 'undo' }).ok)
  assert.equal(core.serialize(), before)
  assert.equal(appearanceRules(style).get('--sd-corner-background'), 'rgba(255,74,9,0.6)')
  assert.equal(appearanceRules({}).get('--sd-corner-background'), '')
  assert.throws(() => appearanceRules({ cornerStyle: 'invalid' }))
})
