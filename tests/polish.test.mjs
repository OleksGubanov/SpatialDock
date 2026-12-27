import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DockCore, empty, validate, span, area } from '../dist/core/index.js'
import { appearanceRules } from '../dist/themes/index.js'

// Two folded strips share a short edge above an expanded editor. A third
// neighbour runs the entire height. Mirror and transpose the recorded drag.
for (const transposed of [false, true])
  for (const reverse of [false, true])
    test(
      '26.8.1 proportional pressure along folded strips ' +
        (transposed ? 'Y' : 'X') +
        (reverse ? '+' : '-'),
      () => {
        const axis = transposed ? 'y' : 'x'
        const areas = [
          [0, 0, 600, 800],
          [600, 0, 900, 42],
          [900, 0, 1200, 42],
          [600, 42, 1200, 800],
        ].map(([left, top, right, bottom], i) => {
          if (reverse) [left, right] = [1200 - right, 1200 - left]
          const rect = transposed
            ? { left: top, right: bottom, top: left, bottom: right }
            : { left, right, top, bottom }
          return empty('ABCD'[i], rect)
        })
        for (const a of areas.slice(1, 3))
          a.collapsed = {
            side: transposed ? 'left' : 'top',
            edge: transposed ? 'right' : 'bottom',
            ratio: 0.5,
          }
        const layout = {
          version: 2,
          width: transposed ? 800 : 1200,
          height: transposed ? 1200 : 800,
          areas,
        }
        const c = new DockCore(layout, { interactive: 42, strip: 42, along: 42 })
        const command = (d, algorithm = 'proportional') => ({
          type: 'resize',
          id: 'C',
          side: transposed ? (reverse ? 'bottom' : 'top') : reverse ? 'right' : 'left',
          at: reverse ? 300 + d : 900 - d,
          along: 19,
          threshold: 0,
          algorithm,
        })
        const original = c.serialize()
        for (const d of [0, 1, 85, 160, 172, 173, 202, 240, 257, 258, 278, 380, 816, 900, 240, 85, 0]) {
          for (const algorithm of ['proportional', 'sequential']) {
            const result = c.preview(command(d, algorithm))
            assert.ok(result.ok, result.reason)
            validate(result.layout, c.limits)
            const delta =
              algorithm === 'proportional'
                ? Math.round((Math.min(816, d) * 558) / 816)
                : Math.min(558, Math.max(0, d - 258))
            assert.equal(span(area(result.layout, 'A').rect, axis), 600 - delta)
            assert.deepEqual(
              result.layout.areas.filter((a) => a.collapsed).map((a) => a.id),
              delta === 558 ? ['A', 'B', 'C'] : ['B', 'C'],
            )
          }
        }
        assert.equal(c.serialize(), original)
        const proposal = c.preview(command(240))
        assert.deepEqual(c.execute(command(240)), proposal)
        c.execute({ type: 'undo' })
        assert.equal(c.serialize(), original)
        assert.deepEqual(c.execute({ type: 'redo' }).layout, proposal.layout)
      },
    )

test('26.8.1 notch geometry uses degrees, preserves legacy radius and resets host overrides', () => {
  for (const [input, expected] of [
    [0, 0],
    [24, 24],
    [90, 45],
    [-1, 0],
  ]) {
    const tokens = appearanceRules({ sizes: { notchRadius: 8, notchAngle: input } })
    assert.equal(tokens.get('--sd-notch-angle'), expected + 'deg')
    assert.equal(tokens.get('--sd-radius'), '8px')
  }
  assert.equal(appearanceRules({}).get('--sd-notch-angle'), '')
  assert.throws(() => appearanceRules({ sizes: { notchAngle: Infinity } }))
})
