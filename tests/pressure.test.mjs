import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  area,
  empty,
  DockCore,
  span,
  start,
  size,
  axisOf,
  sides,
  boundary,
  validate,
} from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'
const algorithms = ['proportional', 'sequential']
const engine = (s, algorithm, extra = {}) => new DockCore(s, { algorithm, ...extra })
function run(c, cmd) {
  const result = c.execute(cmd)
  assert.ok(result.ok, JSON.stringify([cmd, result.reason]))
  validate(result.layout, c.limits)
  return result.layout
}
function boxes(rows, width = 1200, height = 800) {
  return {
    version: 2,
    width,
    height,
    areas: rows.map(([left, top, right, bottom, control], i) =>
      empty(String.fromCharCode(65 + i), { left, top, right, bottom }, control),
    ),
  }
}
test('D203 D209 D210 use spare capacity, redistribute after a minimum, keep settings outside undo', () => {
  const s = boxes([
    [0, 0, 300, 800],
    [300, 0, 600, 800],
    [600, 0, 1200, 800, { side: 'left' }],
  ])
  const c = new DockCore(s, { along: 200, strip: 100 })
  assert.equal(c.algorithm, 'proportional')
  const cmd = { type: 'resize', id: 'A', side: 'right', at: 390 }
  const widths = () => c.layout.areas.map((a) => span(a.rect, 'x'))
  run(c, cmd)
  assert.deepEqual(widths(), [390, 285, 525])
  run(c, { type: 'undo' })
  c.setAlgorithm('sequential')
  assert.equal(c.canUndo, false)
  assert.ok(c.canRedo)
  run(c, cmd)
  assert.deepEqual(widths(), [390, 210, 600])
  run(c, { type: 'undo' })
  run(c, { ...cmd, at: 450 })
  assert.deepEqual(widths(), [450, 200, 550])
  run(c, { ...cmd, at: 1400 })
  assert.deepEqual(widths(), [900, 200, 100])
  assert.ok(area(c.layout, 'C').collapsed)
  assert.throws(() => c.setAlgorithm('unknown'))
  assert.equal(c.algorithm, 'sequential')
})
test('A01 D202 a cross moves end to end, a corner can still take part of a neighbour', () => {
  const s = preset('Grid')
  assert.equal(boundary(s, area(s, 'A'), 'right').size, 4)
  for (const algorithm of algorithms)
    for (const side of ['right', 'bottom']) {
      const c = engine(s, algorithm)
      const result = run(c, { type: 'resize', id: 'A', side, at: 313 })
      assert.equal(area(result, side === 'right' ? 'C' : 'B').rect[side], 313)
    }
  const c = engine(preset('T-junction'))
  const result = run(c, { type: 'partialJoin', id: 'C', target: 'A' })
  assert.equal(area(result, 'C').rect.left, 0)
  assert.equal(result.areas.length, 3)
})
test('A02 D210 split and reconverging branches respect the tighter route and outside rows', () => {
  const s = boxes([
    [0, 0, 300, 600],
    [300, 0, 600, 300],
    [600, 0, 900, 300],
    [300, 300, 900, 600],
    [900, 0, 1200, 600],
    [0, 600, 1200, 800],
  ])
  for (const algorithm of algorithms) {
    const c = engine(s, algorithm, { along: 200 })
    const cmd = { type: 'resize', id: 'A', side: 'right', at: 450, threshold: 0 }
    const next = run(c, cmd)
    assert.equal(area(next, 'A').rect.right, 450)
    assert.equal(area(next, 'B').rect.right, algorithm === 'sequential' ? 650 : 700)
    assert.deepEqual(area(next, 'F'), area(s, 'F'))
    const final = run(c, { ...cmd, at: 1400 })
    assert.equal(area(final, 'A').rect.right, 600)
    for (const id of ['B', 'C', 'E']) assert.equal(span(area(final, id).rect, 'x'), 200)
    assert.deepEqual(area(final, 'F'), area(s, 'F'))
  }
})
test('A02 all shared edges, axes, signs, overshoot and undo on non-slicing and T layouts', () => {
  let count = 0
  for (const algorithm of algorithms)
    for (const name of ['Grid', 'T-junction', 'Non-slicing', 'Chain']) {
      const s = preset(name)
      for (const a of s.areas)
        for (const side of sides) {
          const axis = axisOf(side)
          const initial = a.rect[side]
          if (!initial || initial === size(s, axis)) continue
          for (const distance of [-1800, -90, 90, 1800]) {
            const c = engine(s, algorithm)
            const before = c.serialize(),
              cmd = { type: 'resize', id: a.id, side, at: initial + distance, threshold: 0 }
            const p = c.preview(cmd)
            assert.ok(p.ok, p.reason)
            assert.equal(c.serialize(), before)
            const result = run(c, cmd)
            assert.deepEqual(result, p.layout)
            assert.ok((area(result, a.id).rect[side] - initial) * distance > 0)
            run(c, { type: 'undo' })
            assert.equal(c.canUndo, false)
            assert.equal(c.serialize(), before)
            assert.deepEqual(run(c, { type: 'redo' }), result)
            count++
          }
        }
    }
  assert.ok(count >= 240)
})
test('A02 2000 reproducible connected-edge resizes preserve coverage or leave state unchanged', () => {
  let seed = 49167
  const pick = (arr) => arr[(seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % arr.length]
  for (const algorithm of algorithms)
    for (const name of ['T-junction', 'Non-slicing', 'Grid', 'Chain']) {
      const c = engine(preset(name), algorithm)
      for (let n = 0; n < 250; n++) {
        const s = c.layout
        const cut = pick(
          s.areas.flatMap((a) =>
            sides
              .filter((k) => a.rect[k] > 0 && a.rect[k] < size(s, axisOf(k)))
              .map((side) => ({ id: a.id, side })),
          ),
        )
        const r = run(c, {
          type: 'resize',
          ...cut,
          at: pick([-15, 40, 117, 295, 300, 430, 711, 1090, 1280]),
        })
        assert.equal(r.width, s.width)
        assert.equal(r.height, s.height)
        assert.deepEqual(
          r.areas.map((a) => a.id),
          s.areas.map((a) => a.id),
        )
        if (n % 18 === 0) c.viewport(pick([1024, 1267, 1358]), pick([650, 800, 920]))
      }
    }
})
test('D207 D211 edge insertion uses the full continuous interval on both sides, rejects too little space', () => {
  for (const side of sides) {
    const s = preset('T-junction')
    const c = engine(s)
    const target = side === 'bottom' ? 'C' : 'B'
    const r = run(c, { type: 'dock', scope: 'edge', id: 'A', side, target, fraction: 1 / 3 })
    const axis = axisOf(side) === 'x' ? 'y' : 'x'
    assert.equal(span(area(r, 'A').rect, axis), size(s, axis))
    assert.equal(area(r, 'A').rect[side], side === start(axisOf(side)) ? 0 : size(s, axisOf(side)))
  }
  const s = boxes([
    [0, 0, 300, 800],
    [300, 0, 650, 800],
    [650, 0, 1200, 400],
    [650, 400, 1200, 800],
  ])
  const c = engine(s)
  const cmd = { type: 'move', scope: 'edge', id: 'A', side: 'left', target: 'C', fraction: 1 / 3 }
  const next = run(c, cmd)
  assert.equal(area(next, 'A').rect.left, 650)
  assert.equal(area(next, 'A').rect.bottom, 800)
  assert.equal(area(next, 'C').rect.left, area(next, 'D').rect.left)
  run(c, { type: 'undo' })
  const before = c.serialize()
  const short = engine(s, 'proportional', { along: 298 })
  assert.equal(short.execute(cmd).ok, false)
  assert.equal(short.serialize(), before)
})

test('P04 single-command algorithm override never mutates workspace strategy', () => {
  const c = new DockCore(preset('Chain'))
  const before = c.serialize()
  const cmd = { type: 'resize', at: 388, id: 'A', side: 'right', algorithm: 'sequential' }
  const projected = c.preview(cmd)
  assert.ok(projected.ok)
  assert.notDeepEqual(projected.layout, c.preview({ ...cmd, algorithm: undefined }).layout)
  assert.equal(c.serialize(), before)
  assert.deepEqual(c.execute(cmd), projected)
  assert.equal(c.algorithm, 'proportional')
  run(c, { type: 'undo' })
  assert.equal(c.serialize(), before)
  assert.equal(c.execute({ ...cmd, algorithm: 'bad' }).ok, false)
  assert.equal(c.canRedo, true)
})
