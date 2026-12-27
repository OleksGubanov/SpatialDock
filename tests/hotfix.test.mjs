import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DockCore,
  area,
  axisOf,
  cross,
  end,
  opposite,
  sides,
  size,
  start,
  validate,
} from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'

const metrics = { interactive: 36, strip: 36, along: 36 }
function chain(vertical) {
  const s = preset('Chain')
  if (vertical) {
    ;[s.width, s.height] = [s.height, s.width]
    for (const a of s.areas) {
      const { left, right, top, bottom } = a.rect
      a.rect = { left: top, right: bottom, top: left, bottom: right }
      a.control.side = 'top'
    }
  }
  return s
}
function project(c, cmd) {
  const r = c.preview(cmd)
  assert.ok(r.ok, JSON.stringify([cmd, r.reason]))
  validate(r.layout, c.limits)
  return r.layout
}
function sweep(c, id, side, sign, steps, scope = 'boundary', threshold = 0) {
  const axis = axisOf(side),
    origin = c.layout,
    initial = area(origin, id).rect
  const cmd = { type: 'resize', id, side, scope, threshold, at: initial[side] }
  const original = c.serialize()
  let prior = origin,
    previousDistance = 0
  for (const d of steps) {
    const current = project(c, { ...cmd, at: cmd.at + sign * d })
    assert.equal(
      area(current, id).rect[opposite[side]],
      initial[opposite[side]],
      id + '.' + side + ' delta ' + sign * d,
    )
    for (const dock of current.areas) {
      const old = area(prior, dock.id).rect
      for (const key of [start(axis), end(axis)]) {
        const delta = sign * (dock.rect[key] - old[key])
        assert.ok(delta >= 0, [id, side, sign * d, dock.id, key, old[key], dock.rect[key]].join(' '))
        if (!threshold) assert.ok(delta <= d - previousDistance)
      }
      for (const key of [start(cross(axis)), end(cross(axis))]) assert.equal(dock.rect[key], old[key])
    }
    prior = current
    previousDistance = d
  }
  assert.deepEqual(project(c, cmd), origin)
  assert.equal(c.serialize(), original)
  return prior
}
test('H1 Chain: each pixel, both axes, opposite edges, reversal and saturation', () => {
  for (const side of sides)
    for (const sign of [-1, 1]) {
      const c = new DockCore(chain(axisOf(side) === 'y'), { ...metrics, collapseSnapThreshold: 0 })
      const id = side === start(axisOf(side)) ? 'C' : 'B'
      const last = sweep(
        c,
        id,
        side,
        sign,
        Array.from({ length: 610 }, (_, i) => i + 1),
      )
      const original = c.layout
      const at = area(original, id).rect[side] + sign * 610
      assert.deepEqual(c.execute({ type: 'resize', id, side, threshold: 0, at }).layout, last)
      assert.deepEqual(c.execute({ type: 'undo' }).layout, original)
      assert.deepEqual(c.execute({ type: 'redo' }).layout, last)
      assert.deepEqual(new DockCore(JSON.parse(c.serialize()), metrics).layout, last)
      const contracting = side === start(axisOf(side)) ? sign > 0 : sign < 0
      assert.equal(!!area(last, id).collapsed, contracting)
    }
})
test('H1 directional pressure through a T, a cross and a pinwheel in both scopes', () => {
  for (const name of ['Grid', 'T-junction', 'Non-slicing', 'Multi-area']) {
    const c = new DockCore(preset(name), metrics)
    for (const { id, rect } of c.layout.areas)
      for (const side of sides) {
        if (!rect[side] || rect[side] === size(c.layout, axisOf(side))) continue
        for (const scope of ['boundary', 'segment'])
          for (const sign of [-1, 1])
            sweep(
              c,
              id,
              side,
              sign,
              [1, 2, 18, 54, 84, 120, 157, 182, 190, 218, 260, 264, 280, 349, 377, 412, 555, 900, 1440],
              scope,
              7,
            )
      }
  }
})
test('H1 rigid and collapsed neighbours, denied folding, editor minimum, Shift override', () => {
  const s = chain(false)
  s.areas[1].rules = { minWidth: 170, capabilities: { collapse: false } }
  s.areas[2].rules = { lock: 'width' }
  const c = new DockCore(s, metrics)
  const cmd = { type: 'resize', id: 'B', side: 'left', at: 1000, threshold: 0 }
  const first = project(c, cmd)
  assert.deepEqual(area(first, 'B').rect, { left: 430, top: 0, right: 600, bottom: 840 })
  for (const id of ['C', 'D']) assert.deepEqual(area(first, id), area(s, id))
  const alt = project(c, { ...cmd, algorithm: 'sequential' })
  assert.equal(area(alt, 'B').rect.left, 694)
  assert.deepEqual(project(c, cmd), first)
  assert.equal(c.algorithm, 'proportional')
  const strips = new DockCore(chain(false), metrics)
  assert.ok(strips.execute({ type: 'collapse', id: 'C', orientation: 'vertical' }).ok)
  const compressed = sweep(strips, 'B', 'right', 1, [1, 80, 142, 210, 225, 260, 285, 351, 500, 699])
  const strip = area(compressed, 'C')
  assert.ok(strip.collapsed)
  assert.equal(strip.rect.right - strip.rect.left, 36)
})
test('H1 a snap target inside a protected strip transition cannot pull the pointer back', () => {
  for (const cut of [640, 632]) {
    const s = chain(false)
    s.areas[1].rect.right = s.areas[2].rect.left = cut
    const c = new DockCore(s, metrics)
    sweep(
      c,
      'A',
      'right',
      1,
      Array.from({ length: 40 }, (_, i) => 280 + i),
      'boundary',
      7,
    )
  }
})
test('H1 a linked branch blocking the strip must stop at the open editor minimum', () => {
  const s = preset('Grid')
  area(s, 'B').rules = { minWidth: 200 }
  area(s, 'D').rules = { minWidth: 130 }
  const c = new DockCore(s, metrics)
  const cmd = { type: 'resize', id: 'B', side: 'left', threshold: 0 }
  const stop = project(c, { ...cmd, at: 1000 })
  for (const at of [1001, 1163, 1164, 1180, 1300]) assert.deepEqual(project(c, { ...cmd, at }), stop)
  const local = project(c, { ...cmd, scope: 'segment', at: 1164 })
  assert.ok(area(local, 'B').collapsed)
  assert.deepEqual(area(local, 'D'), area(s, 'D'))
})
