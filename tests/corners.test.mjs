import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appearanceRules } from '../dist/themes/index.js'
import { externalPath } from '../dist/themes/corners.js'

test('C01 outer tangent and circular limit', () => {
  for (const r of [0, 1, 3, 15, 40, 512])
    for (const gap of [0, 2, 90, 256]) {
      const path = externalPath(r, gap, 0)
      const length = (2 - Math.SQRT2) * r - Math.SQRT2 * gap
      if (length < 1) {
        assert.equal(path, '')
        continue
      }
      const cathetus = Number(path.split('H')[1].split('L')[0])
      assert.ok(Math.abs(Math.hypot(r - cathetus / 2, r - cathetus / 2) - r - gap) < 1e-9)
      const rounded = externalPath(r, gap, 512)
      assert.equal((rounded.match(/A/g) || []).length, 3)
      assert.ok(Math.abs(+rounded.slice(1).split(' ')[0] - cathetus / (2 + Math.SQRT2)) < 1e-10)
    }
})
test('S01 window RGBA, bounds, sparse reset and v2 vocabulary', () => {
  for (const name of ['integrated', 'external', 'double-stroke']) {
    const rules = appearanceRules({
      cornerStyle: name,
      cornerColor: [255, 74, 9, 0.6],
      sizes: { radius: 500 },
      vertical: 'horizontal',
    })
    assert.equal(rules.get('--sd-corner-background'), 'rgba(255,74,9,0.6)')
    assert.equal(rules.get('--sd-dock-radius'), '500px')
  }
  assert.equal(appearanceRules({}).get('--sd-corner-background'), '')
  for (const config of [
    { cornerStyle: 'folded' },
    { cornerStyle: 'filled' },
    { vertical: 'bad' },
    { cornerColor: new Array(4) },
    { cornerColor: [0, 1, 2, NaN] },
  ])
    assert.throws(() => appearanceRules(config))
})
