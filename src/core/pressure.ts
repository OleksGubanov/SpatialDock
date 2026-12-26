import {
  type Algorithm,
  type Area,
  type Layout,
  type Side,
  type Metrics,
  axisOf,
  sideOf,
  minimum,
  thickness,
  span,
  start,
  ensure,
} from './model.js'
import { tracks, resized, snap } from './geometry.js'

// Each rectangle links a pair of parallel cuts. The directed graph is acyclic:
// every link strictly increases its position in the direction of compression.
export function compress(
  s: Layout,
  source: Area,
  side: Side,
  value: number,
  m: Metrics,
  algorithm: Algorithm,
  threshold = m.snap,
) {
  const axis = axisOf(side)
  const { cuts, from, to, groups } = tracks(s, axis, true)
  const root = (side === start(axis) ? from : to).get(source)!
  ensure(root > 0 && root < cuts.length - 1, 'Внешняя граница неподвижна')
  ensure(Number.isFinite(value), 'Недопустимая координата')
  const origin = cuts[root],
    sign = value >= origin ? 1 : -1
  const upstream = sign > 0 ? from : to,
    downstream = sign > 0 ? to : from
  const links = cuts.map(() => [] as { next: number; spare: number }[])
  for (const a of s.areas) {
    const limit = axisOf(sideOf(a)) === axis ? thickness(a, m) : minimum(a, axis, m)
    links[upstream.get(a)!].push({ next: downstream.get(a)!, spare: span(a.rect, axis) - limit })
  }
  // Work back from the fixed perimeter. A shared cut can only advance as
  // far as its tightest outgoing branch permits, including all later cuts.
  const capacity = cuts.map(() => 0)
  const order = cuts.map((_, i) => i)
  if (sign < 0) order.reverse()
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i]
    if (links[k].length) capacity[k] = Math.min(...links[k].map((e) => e.spare + capacity[e.next]))
  }
  const raw = Math.round(value)
  // Snap must never swallow the one-pixel transition into or out of a strip.
  const close =
    Math.abs(raw - origin) <= 1 ||
    links[root].some((e) => Math.abs(raw - origin - sign * e.spare) <= threshold)
  const target = close || threshold <= 0 ? raw : snap(s, axis, value, threshold, origin)
  const shift = cuts.map(() => 0)
  shift[root] = Math.min(capacity[root], Math.max(0, sign * (target - origin)))
  if (!shift[root]) return
  for (const k of order) {
    if (!shift[k]) continue
    for (const { next, spare } of links[k]) {
      const remaining = capacity[next]
      // Keep fractional displacements until the end. When branches reunite
      // the larger required displacement protects both incoming minima.
      const required =
        algorithm === 'sequential'
          ? Math.max(0, shift[k] - spare)
          : (shift[k] * remaining) / (spare + remaining)
      shift[next] = Math.max(shift[next], required)
    }
  }
  const before = new Map<Area, Area['rect']>()
  for (const k of order) {
    const delta = sign * Math.round(shift[k])
    if (delta === 0) continue
    for (const [a, edge] of groups[k]) {
      if (!before.has(a)) before.set(a, { ...a.rect })
      a.rect[edge] += delta
    }
  }
  for (const [a, r] of before) resized(s, a, axis, r, m)
}
