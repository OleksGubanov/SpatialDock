import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DockCore, area, span, validate } from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'
function run(c, cmd) {
  const before = c.serialize(),
    p = c.preview(cmd)
  assert.equal(c.serialize(), before)
  const result = c.execute(cmd)
  assert.ok(result.ok, JSON.stringify([cmd, result.reason]))
  assert.deepEqual(result, p)
  validate(result.layout, c.limits)
  return result.layout
}
const widths = (c) => c.layout.areas.map((a) => span(a.rect, 'x'))
test('F01 F05 F10 F15 F17 separate a cross, realign off centre, undo and branch', () => {
  for (const algorithm of ['proportional', 'sequential'])
    for (const side of ['right', 'bottom']) {
      const c = new DockCore(preset('Grid'), { algorithm })
      const pos = area(c.layout, 'A').rect[side] + 50
      const full = { type: 'resize', id: 'A', side, at: pos }
      const aligned = run(c, full)
      const local = { ...full, scope: 'segment', at: pos + 50 }
      const split = run(c, local)
      const fixed = side === 'right' ? 'C' : 'B'
      assert.equal(area(split, fixed).rect[side], pos)
      assert.equal(area(split, 'A').rect[side], pos + 50)
      for (const at of [pos - 300, pos + 900, pos + 4, pos + 20])
        assert.ok(c.preview({ ...local, at }).ok)
      assert.deepEqual(c.preview(local).layout, split)
      assert.deepEqual(run(c, { ...local, at: pos + 5 }), aligned)
      assert.deepEqual(run(c, { type: 'undo' }), split)
      assert.deepEqual(run(c, { type: 'redo' }), aligned)
      run(c, { type: 'undo' })
      assert.equal(area(run(c, { ...local, at: pos + 5, threshold: 0 }), 'A').rect[side], pos + 5)
      assert.equal(c.canRedo, false)
    }
})
test('F02 F09 F14 pinwheel E then D remains local and restores in reverse', () => {
  const c = new DockCore(preset('Non-slicing')),
    original = c.layout
  const first = run(c, { type: 'collapse', id: 'E' })
  const next = run(c, { type: 'collapse', id: 'D' })
  assert.equal(area(next, 'D').collapsed.side, 'left')
  assert.equal(area(next, 'E').rect.top, area(first, 'E').rect.top)
  assert.equal(area(next, 'E').collapsed.side, 'top')
  for (const id of ['A', 'B']) assert.deepEqual(area(next, id), area(first, id))
  assert.deepEqual(run(c, { type: 'restore', id: 'D' }), first)
  assert.deepEqual(run(c, { type: 'restore', id: 'E' }), original)
})
test('F04 F10 direct proportional squeeze targets the pointed adjacent column both ways', () => {
  for (const sign of [1, -1]) {
    const c = new DockCore(preset('Chain'), { collapseSnapThreshold: 0 }),
      before = c.layout
    const cmd = {
      type: 'resize',
      id: sign > 0 ? 'A' : 'D',
      side: sign > 0 ? 'right' : 'left',
      at: sign > 0 ? 300 : 900,
    }
    const aim = sign > 0 ? 'B' : 'C'
    const p = c.preview({ ...cmd, at: cmd.at + 90 * sign })
    assert.equal(span(area(p.layout, aim).rect, 'x'), 270)
    for (const d of [180, 250, 264, 420, 100]) assert.ok(c.preview({ ...cmd, at: cmd.at + d * sign }).ok)
    assert.deepEqual(c.preview(cmd).layout, before)
    // The same seam has two owners. B.left/C.right contract directly.
    // A.right/D.left expand into a chain which already contributed 117px.
    const direct = { ...cmd, id: aim, side: sign > 0 ? 'left' : 'right' }
    const threshold = cmd.at + 264 * sign
    const after = run(c, { ...direct, at: threshold })
    assert.deepEqual(
      after.areas.filter((a) => a.collapsed).map((a) => a.id),
      [aim],
    )
    assert.deepEqual(run(c, { type: 'undo' }), before)
    for (const [travel, width] of [
      [264, 153],
      [380, 37],
      [381, 36],
    ]) {
      const next = run(c, { ...cmd, at: cmd.at + travel * sign })
      assert.equal(span(area(next, aim).rect, 'x'), width)
      assert.deepEqual(
        next.areas.filter((a) => a.collapsed).map((a) => a.id),
        width === 36 ? [aim] : [],
      )
      assert.deepEqual(run(c, { type: 'undo' }), before)
    }
  }
})
test('F09 F11 F13 F14 preserve neighbouring edits and nested data across viewport changes', () => {
  const c = new DockCore(preset('Grid'))
  run(c, { type: 'nest', id: 'A', layout: preset('Chain') })
  run(c, { type: 'collapse', id: 'A' })
  run(c, { type: 'resize', id: 'B', side: 'bottom', at: 490 })
  const changed = c.layout
  for (let n = 0; n < 8; n++) {
    c.viewport(260, 97)
    validate(c.layout, c.limits)
    c.viewport(1200, 840)
  }
  assert.deepEqual(c.layout, changed)
  const result = run(c, { type: 'restore', id: 'A' })
  assert.deepEqual(area(result, 'B'), area(changed, 'B'))
  assert.deepEqual(area(result, 'A').child, preset('Chain'))
})

const configure = (c, id, rules) => run(c, { type: 'configure', id, rules })
function deny(c, cmd) {
  const state = c.serialize(),
    history = [c.canUndo, c.canRedo]
  assert.equal(c.preview(cmd).ok, false, JSON.stringify(cmd))
  assert.equal(c.execute(cmd).ok, false, JSON.stringify(cmd))
  assert.equal(c.serialize(), state)
  assert.deepEqual([c.canUndo, c.canRedo], history)
}
test('F06 F07 F08 F15 F19 equalize redistributes only unlocked slots after minima, undo restores', () => {
  const c = new DockCore(preset('Chain'))
  run(c, { type: 'resize', id: 'A', side: 'right', at: 396, algorithm: 'sequential' })
  configure(c, 'A', { lock: 'width' })
  configure(c, 'D', { minWidth: 340 })
  const old = c.layout
  run(c, { type: 'equalize', id: 'B', side: 'right', group: true })
  assert.deepEqual(widths(c), [396, 232, 232, 340])
  assert.deepEqual(run(c, { type: 'undo' }), old)
  run(c, { type: 'redo' })
  deny(c, { type: 'equalize', id: 'A', side: 'right' })
  deny(c, { type: 'configure', id: 'A', rules: { lock: 'width', minWidth: 550 } })
  const g = new DockCore(preset('Grid'))
  run(g, { type: 'resize', id: 'A', side: 'bottom', scope: 'segment', at: 300 })
  const initial = g.layout
  run(g, { type: 'equalize', id: 'A', side: 'bottom' })
  assert.deepEqual(g.layout, preset('Grid'))
  assert.deepEqual(run(g, { type: 'undo' }), initial)
  deny(new DockCore(preset('T-junction')), { type: 'equalize', id: 'A', side: 'right' })
})
test('F07 F08 F11 externally constrained sizes survive viewport, locks and toggling collapse', () => {
  for (const algorithm of ['proportional', 'sequential']) {
    const c = new DockCore(preset('Chain'), { algorithm })
    configure(c, 'B', { lock: 'width', minHeight: 300 })
    c.viewport(1400, 650)
    assert.equal(widths(c)[1], 300)
    c.viewport(1200, 840)
    run(c, { type: 'resize', id: 'A', side: 'right', at: 390 })
    assert.equal(widths(c)[1], 300)
    deny(c, { type: 'resize', id: 'B', side: 'right', at: 740 })
    const initial = c.layout
    run(c, { type: 'collapse', id: 'B' })
    assert.equal(widths(c)[1], 36)
    assert.deepEqual(run(c, { type: 'restore', id: 'B' }), initial)
    const d = new DockCore(preset('Columns'), { algorithm })
    configure(d, 'B', { minWidth: 440, minHeight: 340 })
    run(d, { type: 'resize', id: 'A', side: 'right', at: 990 })
    assert.deepEqual(widths(d), [760, 440])
    d.viewport(270, 90)
    assert.equal(d.layout.height, 340)
    assert.equal(widths(d)[1], 440)
    d.viewport(1200, 840)
    configure(d, 'B', { minWidth: 510 })
    assert.ok(widths(d)[1] >= 510)
  }
})
test('F08 F16 rules validated on import, direct and indirect capability checks', () => {
  const c = new DockCore(preset('Columns'))
  const capabilities = { move: false, resize: false, split: false, collapse: false, close: false }
  configure(c, 'B', { capabilities })
  for (const cmd of [
    { type: 'close', id: 'B', replacement: 'Z' },
    { type: 'collapse', id: 'B' },
    { type: 'swap', id: 'A', target: 'B' },
    { type: 'dock', id: 'B', target: 'A', side: 'top' },
    { type: 'split', id: 'B', side: 'left', newId: 'C' },
    { type: 'join', id: 'A', target: 'B' },
    { type: 'expand', id: 'A', side: 'right', at: 1200, mergeTarget: 'B' },
    { type: 'resize', id: 'A', side: 'right', at: 660 },
    { type: 'snap', id: 'B', side: 'left', at: 420 },
    { type: 'equalize', id: 'A', side: 'right' },
  ])
    deny(c, cmd)
  for (const rules of [
    { lock: 'wrong' },
    { minHeight: -4 },
    { capabilities: { move: 2 } },
    { minWidth: NaN },
  ]) {
    deny(c, { type: 'configure', id: 'A', rules })
  }
  assert.deepEqual(new DockCore(JSON.parse(c.serialize())).layout, c.layout)
  const s = c.layout
  s.areas[0].rules = { capabilities: { unknown: true } }
  const before = c.serialize()
  assert.equal(c.load(JSON.stringify(s)).ok, false)
  assert.equal(c.serialize(), before)
  const d = new DockCore(preset('Chain'))
  configure(d, 'B', { capabilities: { collapse: false } })
  run(d, { type: 'resize', id: 'A', side: 'right', at: 1200 })
  assert.equal(area(d.layout, 'B').collapsed, undefined)
})
test('F05 F08 minimum prevents snapping past legal boundary, content minimum yields only to explicit strip', () => {
  const c = new DockCore(preset('Grid'))
  configure(c, 'B', { minWidth: 650 })
  run(c, { type: 'resize', scope: 'segment', id: 'A', side: 'right', at: 599 })
  assert.equal(area(c.layout, 'A').rect.right, 550)
  const d = new DockCore(preset('Chain'))
  configure(d, 'B', { minWidth: 180 })
  assert.equal(
    span(area(d.preview({ type: 'resize', id: 'A', side: 'right', at: 564 }).layout, 'B').rect, 'x'),
    180,
  )
  run(d, { type: 'resize', id: 'B', side: 'left', at: 564 })
  assert.equal(widths(d)[1], 36)
  run(d, { type: 'restore', id: 'B' })
  assert.equal(widths(d)[1], 300)
})
test('F14 F15 compound move, split, collapse, resize, reopen, and reverse history', () => {
  const c = new DockCore(preset('Grid'))
  const stack = [c.layout]
  for (const cmd of [
    { type: 'collapse', id: 'A' },
    { type: 'split', id: 'D', side: 'bottom', newId: 'Q' },
    { type: 'move', id: 'Q', target: 'B', side: 'bottom' },
    { type: 'resize', id: 'B', side: 'bottom', at: 220, scope: 'segment' },
    { type: 'restore', id: 'A' },
  ]) {
    const s = run(c, cmd)
    if (cmd.type !== 'restore') assert.deepEqual(area(s, 'A').rect, area(stack[1] ?? s, 'A').rect)
    stack.push(s)
  }
  for (const s of stack.slice(0, -1).reverse()) assert.deepEqual(run(c, { type: 'undo' }), s)
  for (const s of stack.slice(1)) assert.deepEqual(run(c, { type: 'redo' }), s)
})
test('F04 along selects only the compressed branch at a T with two independent continuations', () => {
  for (const along of [120, 650]) {
    const s = preset('T-junction')
    for (const a of s.areas) a.control.side = 'left'
    const c = new DockCore(s, { collapseSnapThreshold: 0 })
    for (const id of ['B', 'C']) run(c, { type: 'split', id, side: 'right', newId: id + '2' })
    const aim = along < 420 ? 'B' : 'C'
    const direct = run(c, { type: 'resize', id: aim, side: 'left', at: 864, along })
    assert.deepEqual(
      direct.areas.filter((a) => a.collapsed).map((a) => a.id),
      [aim],
    )
    run(c, { type: 'undo' })
    const cmd = { type: 'resize', id: 'A', side: 'right', along }
    for (const [at, width] of [
      [864, 124],
      [951, 37],
    ])
      assert.equal(span(area(c.preview({ ...cmd, at }).layout, aim).rect, 'x'), width)
    const layout = run(c, { ...cmd, at: 952 })
    assert.deepEqual(
      layout.areas.filter((a) => a.collapsed).map((a) => a.id),
      [along < 420 ? 'B' : 'C'],
    )
  }
})
test('F05 two nearby seams do not alternate from small pointer noise', () => {
  const s = preset('Grid')
  for (const b of s.areas) {
    b.rect.bottom = b.rect.top === 0 ? 280 : 560
    if (b.rect.top) b.rect.top = 280
  }
  s.areas.push(
    ...s.areas
      .slice(-2)
      .map((a, i) => ({ ...a, id: 'EF'[i], rect: { ...a.rect, top: 560, bottom: 840 } })),
  )
  const c = new DockCore(s)
  const cmd = { type: 'resize', side: 'right', scope: 'segment', threshold: 0 }
  run(c, { ...cmd, id: 'A', at: 500 })
  run(c, { ...cmd, id: 'E', at: 508 })
  for (const at of [504, 503, 505, 504, 503])
    assert.equal(area(c.preview({ ...cmd, id: 'C', at, threshold: 7 }).layout, 'C').rect.right, 500)
  assert.equal(area(c.preview({ ...cmd, id: 'C', at: 508, threshold: 7 }).layout, 'C').rect.right, 508)
})
test('F04 two docks sharing both edges can reach their only common strip threshold', () => {
  const c = new DockCore(preset('Chain'))
  run(c, { type: 'split', id: 'B', side: 'bottom', newId: 'Q' })
  const direct = run(c, { type: 'resize', id: 'B', side: 'left', at: 564, along: 120 })
  assert.deepEqual(
    direct.areas.filter((a) => a.collapsed).map((a) => a.id),
    ['B', 'Q'],
  )
  run(c, { type: 'undo' })
  const cmd = { type: 'resize', id: 'A', side: 'right', along: 120 }
  for (const id of ['B', 'Q'])
    assert.equal(span(area(c.preview({ ...cmd, at: 564 }).layout, id).rect, 'x'), 153)
  const next = run(c, { ...cmd, at: 681 })
  assert.deepEqual(
    next.areas.filter((a) => a.collapsed).map((a) => a.id),
    ['B', 'Q'],
  )
})
