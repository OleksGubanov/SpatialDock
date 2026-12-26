// Reproducible, non-gating timings. Report both warm p50 and p95, never
// use wall time to make a layout decision.
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { DockCore, area } from '../dist/core/index.js'
import { preset } from '../demo/layouts.js'

function measure(name, id, side, path) {
  const core = new DockCore(preset(name))
  const before = core.serialize()
  const samples = []
  const solutions = new Map()
  for (let i = 0; i < 1100; i++) {
    const at = area(core.layout, path[i % path.length]).rect[side]
    const start = performance.now()
    const p = core.preview({ type: 'expand', id, side, at })
    if (i >= 100) samples.push(performance.now() - start)
    const key = JSON.stringify(p)
    if (solutions.has(at)) assert.equal(key, solutions.get(at))
    else solutions.set(at, key)
  }
  assert.equal(core.serialize(), before)
  assert.equal(core.canUndo, false)
  samples.sort((a, b) => a - b)
  console.log(
    name,
    '1000 previews, p50 / p95 / max (ms)',
    [499, 949, 999].map((i) => samples[i].toFixed(3)).join(' / '),
    'valid targets',
    [...solutions.values()].filter((v) => JSON.parse(v).ok).length,
    '/',
    solutions.size,
  )
}
measure('Multi-area', 'D', 'left', 'BABA')
measure('Cascade', 'A', 'right', 'BCDCB')
measure('Blocked', 'A', 'right', 'C')
measure('Reflow', 'A', 'right', 'B')
measure('T-junction', 'A', 'right', 'B')
