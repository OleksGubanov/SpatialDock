import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DockCore,
  validate,
  area,
  defaults,
  adjacent,
  span,
  axisOf,
  start,
  end,
  sides,
} from '../dist/core/index.js'
import { preset, names } from '../demo/layouts.js'
const engine = (n = 'Single') => new DockCore(preset(n))
function ok(core, cmd) {
  const r = core.execute(cmd)
  assert.equal(r.ok, true, r.reason)
  validate(r.layout, core.limits)
  return r.layout
}
test('SD-01,05 preview is pure, both axes from both ends, midpoint and limits', () => {
  for (const side of sides) {
    const c = engine()
    const before = c.serialize(),
      cmd = { type: 'split', id: 'A', newId: 'B', side }
    const preview = c.preview(cmd)
    assert.equal(c.serialize(), before)
    const s = ok(c, cmd)
    assert.deepEqual(s, preview.layout)
    assert.equal(span(s.areas[0].rect, axisOf(side)), span(s.areas[1].rect, axisOf(side)))
    assert.equal(c.execute(cmd).ok, false)
    assert.equal(c.serialize(), JSON.stringify(s))
  }
})
test('SD-03 mirrored partial joins keep all IDs and content, full merge honours veto', () => {
  for (const flipX of [false, true])
    for (const flipY of [false, true])
      for (const transpose of [false, true]) {
        const s = preset('T-junction')
        for (const a of s.areas) {
          a.content = a.id
          let { left: l, top: t, right: r, bottom: b } = a.rect
          if (flipX) [l, r] = [1200 - r, 1200 - l]
          if (flipY) [t, b] = [840 - b, 840 - t]
          a.rect = transpose
            ? { left: t, top: l, right: b, bottom: r }
            : { left: l, top: t, right: r, bottom: b }
        }
        if (transpose) [s.width, s.height] = [s.height, s.width]
        const c = new DockCore(s)
        const result = ok(c, { type: 'partialJoin', id: 'C', target: 'A' })
        assert.equal(span(area(result, 'C').rect, transpose ? 'y' : 'x'), 1200)
        assert.deepEqual(
          result.areas.map((a) => a.content),
          ['A', 'B', 'C'],
        )
        const off = c.beforeRemove(([a]) => a.id !== 'B')
        const merge = { type: 'join', id: 'A', target: 'B' }
        assert.equal(c.execute(merge).ok, false)
        off()
        assert.equal(ok(c, merge).areas.length, 2)
      }
})
test('SD-04 isolated segments, connected T edges, snap, dock, move, swap, non-slicing removal', () => {
  const c = engine('Grid')
  let s = ok(c, { type: 'resize', id: 'A', side: 'right', at: 300 })
  assert.equal(area(s, 'C').rect.right, 300) // D202, the cross is continuous
  s = ok(c, { type: 'snap', id: 'A', side: 'right', at: 604 })
  assert.equal(area(s, 'A').rect.right, 600)
  const t = engine('T-junction')
  s = ok(t, { type: 'resize', id: 'B', side: 'left', at: 475 })
  assert.equal(area(s, 'C').rect.left, 475)
  for (const type of ['dock', 'move', 'swap']) {
    const d = engine('Grid')
    const r = ok(d, { type, id: 'A', target: 'D', side: 'top' })
    assert.equal(r.areas.length, 4)
    assert.notDeepEqual(area(r, 'A').rect, area(preset('Grid'), 'A').rect)
  }
  const w = engine('Non-slicing')
  const pinwheel = w.layout
  for (const axis of ['x', 'y'])
    for (const a of pinwheel.areas) {
      const cut = a.rect[end(axis)]
      if (cut === (axis === 'x' ? pinwheel.width : pinwheel.height)) continue
      assert.ok(pinwheel.areas.some((b) => b.rect[start(axis)] < cut && b.rect[end(axis)] > cut))
    }
  assert.equal(ok(w, { type: 'close', id: 'E', replacement: 'Z' }).areas.length, 4)
})
test('SD-06 CH-09,10 restore geometry, strip rigidity, both mode locks, undo/redo', () => {
  const c = engine('Columns')
  ok(c, { type: 'control', id: 'A', patch: { side: 'left' } })
  const initial = c.serialize()
  const s = ok(c, { type: 'collapse', id: 'A' })
  assert.equal(span(area(s, 'A').rect, 'x'), defaults.strip)
  c.viewport(725, 480)
  assert.equal(area(c.layout, 'A').rect.right, defaults.strip)
  c.viewport(1200, 840)
  for (const type of ['maximize', 'focus']) {
    ok(c, { type, id: 'A' })
    const prev = c.serialize()
    for (const cmd of [
      { type: 'restore', id: 'A' },
      { type: 'undo' },
      { type: 'redo' },
      { type: 'resize', id: 'B', side: 'left', at: 300 },
      { type: 'split', id: 'B', side: 'top', newId: 'F' },
      { type: 'swap', id: 'A', target: 'B' },
      { type: 'close', id: 'B', replacement: 'F' },
      { type: 'detach', id: 'A', replacement: 'E' },
      { type: 'move', id: 'A', target: 'B', side: 'top' },
      { type: 'join', id: 'A', target: 'B' },
    ])
      assert.equal(c.execute(cmd).ok, false)
    assert.equal(c.load(initial).ok, false)
    assert.equal(c.serialize(), prev)
    ok(c, { type: 'exit' })
  }
  ok(c, { type: 'restore', id: 'A' })
  assert.equal(c.serialize(), initial)
  ok(c, { type: 'undo' })
  assert.deepEqual(c.layout, s)
  ok(c, { type: 'redo' })
  assert.equal(c.serialize(), initial)
})
test('SD-07 CH-11 nested workspaces, validated import, stable resize and small screen overflow', () => {
  const c = engine('Non-slicing')
  ok(c, { type: 'nest', id: 'B', layout: preset('Grid') })
  ok(c, { type: 'pin', id: 'A', content: 'φ', pinned: true })
  ok(c, { type: 'control', id: 'A', patch: { order: 'reverse', align: 'end' } })
  const d = engine()
  assert.equal(d.load(c.serialize()).ok, true)
  assert.equal(d.serialize(), c.serialize())
  const before = c.serialize()
  for (const patch of [
    (s) => (s.version = 3),
    (s) => s.areas.pop(),
    (s) => s.areas[0].rect.right++,
    (s) => (s.areas[1].id = 'A'),
    (s) => (s.areas[1].child.areas = []),
    (s) => (s.areas[0].pins = ['x', 'x']),
    (s) => (s.areas[0].control.side = 'other'),
  ]) {
    const s = JSON.parse(before)
    patch(s)
    assert.equal(c.load(JSON.stringify(s)).ok, false)
    assert.equal(c.serialize(), before)
  }
  assert.equal(c.load('{').ok, false)
  const loop = preset('Single')
  loop.areas[0].child = loop
  assert.throws(() => new DockCore(loop))
  c.viewport(45, 55)
  assert.ok(c.layout.width >= defaults.along * 3)
  c.viewport(1200, 840)
  assert.deepEqual(c.layout, JSON.parse(before))
})
test('Last dock replaced and cross-window transfers have an undo barrier', () => {
  const c = engine()
  ok(c, { type: 'replaceContentReference', id: 'A', content: 'a' })
  const original = area(c.layout, 'A')
  assert.equal(ok(c, { type: 'detach', id: 'A', replacement: 'R' }).areas[0].content, null)
  assert.equal(c.canUndo, false)
  ok(c, { type: 'attach', id: 'R', side: 'top', item: original, replace: true })
  assert.deepEqual(c.layout.areas, [original])
  ok(c, { type: 'close', id: 'A', replacement: 'S' })
  assert.equal(ok(c, { type: 'undo' }).areas[0].content, 'a')
})
test('SD-01–07 seeded sequences always preserve coverage or reject atomically', () => {
  let seed = 37561
  function pick(list) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return list[seed % list.length]
  }
  for (const name of names) {
    const c = engine(name)
    for (let i = 0; i < 300; i++) {
      const { areas } = c.layout,
        a = pick(areas),
        b = pick(areas.filter((b) => adjacent(a.rect, b.rect))) || a
      const type = pick([
        'resize',
        'swap',
        'join',
        'split',
        'partialJoin',
        'move',
        'split',
        'undo',
        'redo',
        'close',
        'collapse',
        'restore',
        'dock',
      ])
      const cmd = {
        type,
        id: a.id,
        side: pick(sides),
        target: b.id,
        newId: 'd' + i,
        at: pick([250, 410, 635, 1150]),
        replacement: 'r' + i,
      }
      const before = c.serialize(),
        r = c.execute(cmd)
      if (!r.ok) assert.equal(c.serialize(), before)
      validate(c.layout, c.limits)
      if (i % 35 === 0) c.viewport(pick([310, 625, 1300]), pick([420, 770]))
    }
  }
})
test('Single and Columns keep the new empty dock on restoring a top strip', () => {
  for (const presetName of ['Single', 'Columns']) {
    const c = engine(presetName),
      count = c.layout.areas.length
    const s = ok(c, { type: 'collapse', id: 'A' })
    assert.equal(s.areas.length, count + 1)
    assert.equal(s.areas.at(-1).content, null)
    assert.equal(area(s, 'A').rect.bottom, 36)
    const r = ok(c, { type: 'restore', id: 'A' })
    assert.equal(r.areas.length, count + 1)
    assert.equal(area(r, 'A').rect.bottom, 420)
    assert.equal(r.areas.at(-1).rect.top, 420)
  }
})
test('SD-03 partial joining from the long side and across offset cuts', () => {
  const c = engine('T-junction')
  let s = ok(c, { type: 'partialJoin', id: 'A', target: 'B' })
  assert.equal(s.areas.length, 2)
  assert.equal(area(s, 'C').rect.left, 0)
  // Keep the offset-join fixture. A continuous Grid edge can no longer
  // create a staggered cut by dragging only half of that edge.
  const offset=preset('Grid')
  area(offset,'A').rect.bottom=area(offset,'C').rect.top=310
  const d=new DockCore(offset)
  s = ok(d, { type: 'partialJoin', id: 'C', target: 'B' })
  assert.equal(s.areas.length, 4)
  assert.deepEqual(area(s, 'C').rect, { left: 0, top: 310, right: 1200, bottom: 420 })
  assert.equal(area(s, 'D').rect.left, 0)
})
test('Restoring stacked strips and a small viewport cannot lock the controls', () => {
  const c = engine()
  for (const id of ['A', 'D1']) ok(c, { id, type: 'collapse' })
  c.viewport(400, 100)
  ok(c, { id: 'A', type: 'restore' })
  const s = ok(c, { id: 'D1', type: 'restore' })
  assert.equal(s.areas.length, 3)
  assert.ok(s.areas.every((a) => !a.collapsed))
})
