import { test } from 'node:test'
import assert from 'node:assert/strict'
import { area, DockCore, empty, validate } from '../dist/core/index.js'

function boxes(width, height, rows) {
  return {
    version: 1,
    width,
    height,
    areas: rows.map(([left, top, right, bottom], i) => {
      const a = empty(i < 26 ? String.fromCharCode(65 + i) : 'dock-' + i, { left, top, right, bottom })
      a.content = 'view-' + a.id
      a.pins = ['p', a.id]
      a.control.style = { border: i % 4 }
      return a
    }),
  }
}

function multi(fx, fy, transpose, after = false) {
  const s = boxes(330, 180, [
    [0, after ? 30 : 0, 110, 135],
    [110, after ? 30 : 0, 220, 90],
    [110, 90, 220, 135],
    [after ? 0 : 220, 0, 330, 30],
    [220, 30, 330, 135],
    [0, 135, 330, 180],
  ])
  for (const a of s.areas) {
    let { left: l, top: t, right: r, bottom: b } = a.rect
    if (fx) [l, r] = [s.width - r, s.width - l]
    if (fy) [t, b] = [s.height - b, s.height - t]
    a.rect = transpose
      ? { left: t, top: l, right: b, bottom: r }
      : { left: l, top: t, right: r, bottom: b }
  }
  if (transpose) [s.width, s.height] = [s.height, s.width]
  area(s, 'B').child = boxes(400, 400, [[0, 0, 400, 400]])
  return s
}

function atomic(core, cmd, expected) {
  const before = core.serialize()
  const p = core.preview(cmd)
  assert.ok(p.ok, p.reason)
  validate(p.layout, core.limits)
  if (expected) assert.deepEqual(p.layout, expected)
  assert.deepEqual(core.preview(cmd), p)
  assert.equal(core.serialize(), before)
  assert.equal(core.canUndo, false)
  let commits = 0
  const off = core.subscribe(() => commits++)
  assert.deepEqual(core.execute(cmd), p)
  off()
  assert.equal(commits, 1)
  assert.ok(core.execute({ type: 'undo' }).ok)
  assert.equal(core.canUndo, false)
  assert.equal(core.serialize(), before)
  assert.deepEqual(core.execute({ type: 'redo' }), p)
  return p.layout
}

test('A01 A04 exact 330 × 180 fixture, all eight orientations, one transaction', () => {
  for (const fx of [false, true])
    for (const fy of [false, true])
      for (const transpose of [false, true]) {
        const s = multi(fx, fy, transpose)
        const core = new DockCore(s, { along: 20, strip: 15, across: 20 })
        const side = transpose ? (fx ? 'bottom' : 'top') : fx ? 'right' : 'left'
        const expected = multi(fx, fy, transpose, true)
        atomic(core, { type: 'expand', id: 'D', side, at: area(expected, 'D').rect[side] }, expected)
      }
})

test('A11 deterministic rectangular cuts over long chains, independent row and nested payload', () => {
  let seed = 263001
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed % n
  }
  for (let i = 0; i < 120; i++) {
    const count = i === 0 ? 64 : 2 + random(15)
    const band = 25 + random(60)
    const height = 240
    const rows = [
      [0, 0, 95, band],
      [0, band, 95, height],
    ]
    let x = 95
    for (let j = 0; j < count; j++) {
      const w = 70 + random(120)
      const y = band + 35 + random(90)
      rows.push([x, 0, x + w, y], [x, y, x + w, height])
      x += w
    }
    rows.push([0, height, x, height + 70])
    const s = boxes(x, height + 70, rows)
    const expected = structuredClone(s)
    expected.areas[0].rect.right = x
    for (let j = 2; j < expected.areas.length - 1; j += 2) expected.areas[j].rect.top = band
    const core = new DockCore(s, { along: 40, strip: 15, across: 20 })
    try {
      atomic(core, { type: 'expand', id: 'A', side: 'right', at: x }, expected)
    } catch (error) {
      throw Error('seed 263001, sample ' + i + ' state ' + seed, { cause: error })
    }
  }
})

test('A03 invalid coordinates never discard a dock or touch history', () => {
  const core = new DockCore(
    boxes(900, 540, [
      [0, 0, 300, 540],
      [300, 0, 600, 540],
      [600, 0, 900, 540],
    ]),
  )
  const before = core.serialize()
  for (const at of [NaN, Infinity, 299, 300, 300.5, 901]) {
    const cmd = { type: 'expand', id: 'A', side: 'right', at }
    const p = core.preview(cmd)
    assert.equal(p.ok, false)
    assert.deepEqual(core.execute(cmd), p)
    assert.equal(core.serialize(), before)
    assert.equal(core.canUndo, false)
  }
})

test('A02 A03 pressure through two short cells stops before independent foot', () => {
  const s = boxes(900, 600, [
    [0, 0, 300, 180],
    [300, 0, 600, 190],
    [600, 0, 900, 290],
    [300, 190, 600, 235],
    [300, 235, 600, 500],
    [600, 290, 900, 500],
    [0, 180, 300, 500],
    [0, 500, 900, 600],
  ])
  const c = new DockCore(s)
  const result = atomic(c, { type: 'expand', id: 'A', side: 'right', at: 900 })
  assert.equal(area(result, 'B').rect.bottom, 217)
  assert.equal(area(result, 'D').rect.bottom, 254)
  for (const k of ['F', 'G', 'H']) assert.deepEqual(area(result, k), area(s, k))
})

test('A02 alternative local retiling moves the obstructing neighbour and respects minima', () => {
  const s = boxes(900, 700, [
    [0, 0, 300, 200],
    [300, 0, 900, 320],
    [0, 200, 300, 600],
    [300, 320, 900, 600],
    [0, 600, 900, 700],
  ])
  for (const a of s.areas.slice(1, 4)) a.control.side = 'left'
  const cmd = { type: 'expand', id: 'A', side: 'right', at: 900 }
  const result = atomic(new DockCore(s, { along: 220 }), cmd)
  assert.equal(area(result, 'A').rect.right, 900)
  assert.deepEqual(area(result, 'E'), area(s, 'E'))
  for (const k of ['B', 'C', 'D'])
    assert.ok(area(result, k).rect.bottom - area(result, k).rect.top >= 220)
  const reversed = structuredClone(s)
  reversed.areas.reverse()
  const other = atomic(new DockCore(reversed, { along: 220 }), cmd)
  for (const a of result.areas) assert.deepEqual(a, area(other, a.id))
})

test('A02 pinwheel, exact top slice without touching independent lower cells', () => {
  const s = boxes(1200, 840, [
    [0, 0, 800, 280],
    [800, 0, 1200, 560],
    [400, 560, 1200, 840],
    [0, 280, 400, 840],
    [400, 280, 800, 560],
  ])
  const result = atomic(new DockCore(s), { type: 'expand', id: 'A', side: 'right', at: 1200 })
  for (const k of ['C', 'D', 'E']) assert.deepEqual(area(result, k), area(s, k))
  assert.equal(area(result, 'B').rect.top, 280)
})

test('A03 A04 T-junction preserves all IDs normally and protects C even in explicit merge', () => {
  const s = boxes(1200, 840, [
    [0, 0, 600, 840],
    [600, 0, 1200, 420],
    [600, 420, 1200, 840],
  ])
  const cmd = { type: 'expand', side: 'right', at: 1200, anchor: 'top', id: 'A' }
  const normal = atomic(new DockCore(s), cmd)
  assert.equal(normal.areas.length, 3)
  assert.deepEqual(area(normal, 'A').rect, { left: 0, top: 0, right: 1200, bottom: 420 })
  const core = new DockCore(s)
  const merge = { ...cmd, mergeTarget: 'B' }
  let removed
  const off = core.beforeRemove((items) => {
    removed = items.map((a) => a.id)
    return false
  })
  assert.equal(core.preview(merge).ok, true)
  assert.equal(removed, undefined)
  assert.equal(core.execute(merge).ok, false)
  assert.deepEqual(removed, ['B'])
  assert.equal(core.canUndo, false)
  off()
  const joined = atomic(core, merge)
  assert.deepEqual(
    joined.areas.map((a) => a.id),
    ['A', 'C'],
  )
  assert.deepEqual(area(joined, 'C').rect, { left: 0, top: 420, right: 1200, bottom: 840 })
})

test('A03 explicit merge protects intermediate IDs and rejects a partially overlapped target', () => {
  const s = boxes(1200, 840, [
    [0, 0, 400, 210],
    [400, 0, 800, 840],
    [800, 0, 1200, 210],
    [800, 210, 1200, 840],
    [0, 210, 400, 840],
  ])
  const c = new DockCore(s)
  const cmd = { type: 'expand', id: 'A', side: 'right', at: 1200, mergeTarget: 'C' }
  assert.equal(c.preview({ ...cmd, at: 800, mergeTarget: 'B' }).ok, false)
  const result = atomic(c, cmd)
  assert.deepEqual(
    result.areas.map((a) => a.id),
    ['A', 'B', 'D', 'E'],
  )
  assert.equal(area(result, 'B').rect.top, 210)
})

test('A11 400 reproducible outward requests preserve payload, rollback and deterministic choice', () => {
  let seed = 263002
  const pick = (n) => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) % n
  let successes = 0
  for (let i = 0; i < 400; i++) {
    const x = 310 + pick(500),
      y = 130 + pick(550),
      z = 120 + pick(600)
    const s = boxes(1200, 840, [
      [0, 0, x, y],
      [x, 0, 1200, z],
      [0, y, x, 840],
      [x, z, 1200, 840],
    ])
    const source = s.areas[pick(4)]
    const horizontal = pick(5) > 1
    const side = horizontal ? (source.rect.left ? 'left' : 'right') : source.rect.top ? 'top' : 'bottom'
    const at = side === 'left' || side === 'top' ? 0 : horizontal ? 1200 : 840
    const cmd = { type: 'expand', id: source.id, side, at }
    const c = new DockCore(s)
    const before = c.serialize()
    try {
      const p = c.preview(cmd)
      assert.deepEqual(c.preview(cmd), p)
      assert.equal(c.serialize(), before)
      assert.deepEqual(c.execute(cmd), p)
      if (!p.ok) {
        assert.equal(c.serialize(), before)
        continue
      }
      successes++
      validate(p.layout, c.limits)
      assert.equal(area(p.layout, source.id).rect[side], at)
      assert.deepEqual(
        p.layout.areas.map(({ rect, ...a }) => a),
        s.areas.map(({ rect, ...a }) => a),
      )
      assert.ok(c.execute({ type: 'undo' }).ok)
      assert.equal(c.serialize(), before)
    } catch (e) {
      throw Error('seed 263002 sample ' + i + ' ' + JSON.stringify(cmd), { cause: e })
    }
  }
  assert.ok(successes > 250)
})
