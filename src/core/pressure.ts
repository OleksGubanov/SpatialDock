import {
  type Algorithm,
  type Area,
  type Layout,
  type Side,
  type Metrics,
  axisOf,
  cross,
  end,
  sizeLocked,
  sideOf,
  minimum,
  thickness,
  span,
  start,
  ensure,
} from './model.js'
import { tracks, resized } from './geometry.js'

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
  scope: 'boundary' | 'segment' = 'boundary',
  along?: number,
) {
  const axis = axisOf(side)
  ensure(scope === 'boundary' || scope === 'segment', 'Неизвестная область воздействия')
  ensure(Number.isFinite(threshold) && threshold >= 0, 'Недопустимый порог')
  const transverse = cross(axis)
  const lo = start(transverse),
    hi = end(transverse)
  const grab = along ?? (source.rect[lo] + source.rect[hi]) / 2
  ensure(
    Number.isFinite(grab) && grab >= source.rect[lo] && grab < source.rect[hi],
    'Захват вне границы',
  )
  // Endpoint-only contacts separate at a cross. Overlaps at a T stay coupled.
  // Only the grabbed line must stay whole. An independent continuation
  // must not push the far edge of the pointed dock away from the cursor.
  const { cuts, from, to, groups } = tracks(
    s,
    axis,
    scope === 'boundary',
    algorithm === 'proportional' ? source.rect[side] : undefined,
  )
  const root = (side === start(axis) ? from : to).get(source)!
  ensure(root > 0 && root < cuts.length - 1, 'Внешняя граница неподвижна')
  ensure(Number.isFinite(value), 'Недопустимая координата')
  ensure(
    [...groups[root].keys()].every((a) => a.rules?.capabilities?.resize !== false),
    'Изменение границы запрещено',
  )
  const origin = cuts[root],
    sign = value >= origin ? 1 : -1
  const upstream = sign > 0 ? from : to,
    downstream = sign > 0 ? to : from
  // The grabbed dock owns the edge. On contraction its opposite cut is
  // a fixed perimeter, including for other branches ending at that cut.
  const anchor =
    algorithm === 'proportional' && upstream.get(source) === root ? downstream.get(source) : undefined
  const snapDistance = m.collapseSnapThreshold ?? 0
  const pointedDock =
    snapDistance && value !== origin
      ? s.areas.find(
          (a) =>
            upstream.get(a) === root &&
            a.rect[lo] <= grab &&
            grab < a.rect[hi] &&
            !a.collapsed &&
            (!!m.interactive || axisOf(sideOf(a)) === axis) &&
            !sizeLocked(a, axis) &&
            a.rules?.capabilities?.collapse !== false &&
            span(a.rect, axis) > thickness(a, m),
        )
      : undefined
  const links = cuts.map(() => [] as { next: number; spare: number; dock: Area }[])
  for (const a of s.areas) {
    const spanNow = span(a.rect, axis)
    const fixed = sizeLocked(a, axis) || a.rules?.capabilities?.resize === false
    const normal =
      axisOf(sideOf(a)) === axis || (!!m.interactive && !a.collapsed && upstream.get(a) === root)
    const strip = thickness(a, m)
    const min = minimum(a, axis, m)
    const toStrip =
      upstream.get(a) === root &&
      (algorithm === 'sequential' || a === source) &&
      Math.abs(value - origin) >= spanNow - strip
    // With an active snap band, work out the travel to the strip first.
    // Clamp to the editor minimum after distributing the pressure.
    const fold =
      a === pointedDock ||
      (normal && a.rules?.capabilities?.collapse !== false && (min <= strip + 1 || toStrip))
    // A fixed downstream dock can translate, but never donate pixels.
    const limit = fixed ? spanNow : fold && spanNow >= strip ? strip : min
    if (downstream.get(a) === root && fixed && Math.round(value) !== origin)
      throw Error('Размер соседнего дока закреплён')
    links[upstream.get(a)!].push({
      dock: a,
      next: downstream.get(a)!,
      spare: span(a.rect, axis) - limit,
    })
  }
  // Work back from the fixed perimeter. A shared cut can only advance as
  // far as its tightest outgoing branch permits, including all later cuts.
  const capacity = cuts.map(() => 0)
  const order = cuts.map((_, i) => i)
  if (sign < 0) order.reverse()
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i]
    if (k !== anchor && links[k].length)
      capacity[k] = Math.min(...links[k].map((e) => e.spare + capacity[e.next]))
  }
  const raw = Math.round(value)
  // Snap must never swallow the one-pixel transition into or out of a strip.
  const protectedPoint = (at: number) =>
    Math.abs(at - origin) <= 1 ||
    links[root].some((e) => Math.abs(at - origin - sign * e.spare) <= threshold)
  // Snapping into the no-snap band would move backwards upon entering it.
  const canSnap = (at: number) => algorithm === 'sequential' || !protectedPoint(at)
  let target = raw
  if (!protectedPoint(raw) && threshold > 0) {
    const members = [...groups[root].keys()]
    const low = Math.min(...members.map((b) => b.rect[lo]))
    const high = Math.max(...members.map((b) => b.rect[hi]))
    // Only adjacent tracks can actually form a junction. Prefer a real
    // seam over the virtual centre. Stable ties do not depend on area order.
    const seams = cuts.filter(
      (n, i) =>
        n !== origin &&
        Math.abs(raw - n) <= threshold &&
        canSnap(n) &&
        (n - origin) * sign > 0 &&
        Math.abs(n - origin) <= capacity[root] &&
        [...groups[i].keys()].some((b) => b.rect[hi] === low || b.rect[lo] === high),
    )
    seams.sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw) || a - b)
    // Resolve nearby competing targets in a stable one-pixel band.
    // No previous pointer sample is needed, even on the return path.
    const seam =
      seams.length > 1 &&
      Math.abs(seams[1] - raw) - Math.abs(seams[0] - raw) <= 2 &&
      Math.abs(seams[1] - seams[0]) > 2
        ? Math.min(seams[0], seams[1])
        : seams[0]
    const mid = Math.round(cuts.at(-1)! / 2)
    target =
      seam ??
      (mid !== origin && Math.abs(mid - raw) <= threshold && (mid - origin) * sign > 0 && canSnap(mid)
        ? mid
        : raw)
  }
  const shift = cuts.map(() => 0)
  shift[root] = Math.min(capacity[root], Math.max(0, sign * (target - origin)))
  // A linked branch may block an explicit fold. Never land in the gap
  // between the editor minimum and the exact strip thickness.
  if (anchor !== undefined && !source.collapsed && source !== pointedDock) {
    const current = span(source.rect, axis)
    if (current - shift[root] > thickness(source, m))
      shift[root] = Math.min(shift[root], current - minimum(source, axis, m))
  }
  if (!shift[root]) return
  // A strip stays closed until the proposed opening fits its editor.
  for (const a of groups[root].keys()) {
    if (!a.collapsed || axisOf(a.collapsed.side) !== axis || downstream.get(a) !== root) continue
    const open = { ...a, collapsed: undefined }
    if (span(a.rect, axis) + shift[root] < minimum(open, axis, m)) return
  }
  const pointed = links[root].find(
    ({ dock, spare }) =>
      spare > 0 &&
      // Only an expanded dock can use the direct squeeze-to-strip transition.
      // Along an existing strip, pay out proportional pressure to the end.
      !dock.collapsed &&
      dock.rules?.capabilities?.collapse !== false &&
      dock.rect[lo] <= grab &&
      grab < dock.rect[hi] &&
      (!!m.interactive || dock === pointedDock || axisOf(sideOf(dock)) === axis),
  )
  for (const k of order) {
    if (!shift[k]) continue
    for (const { next, spare } of links[k]) {
      const remaining = capacity[next]
      // Keep fractional displacements until the end. When branches reunite
      // the larger required displacement protects both incoming minima.
      const deficit = Math.max(0, shift[k] - spare)
      let required = deficit
      if (algorithm === 'proportional' && remaining > 0) {
        // Once the pointed neighbour starts to fold, stop advancing its
        // far edge. Giving back its earlier share would reverse that edge.
        // Resume transmission only when the neighbour is at its minimum.
        const travel =
          k === root && pointed?.next === next ? Math.min(shift[k], (2 * pointed.spare) / 3) : shift[k]
        required = Math.max(deficit, (travel * remaining) / (spare + remaining))
      }
      shift[next] = Math.max(shift[next], required)
    }
  }
  // Only the cut under the pointer snaps. Use the actual remaining span
  // after pressure has moved the far cut, never the raw mouse displacement
  // alone. Leave every downstream displacement as computed above.
  if (pointedDock) {
    const current = span(pointedDock.rect, axis)
    const strip = thickness(pointedDock, m)
    const far = Math.round(shift[downstream.get(pointedDock)!])
    const exact = current - strip + far
    const travel = Math.round(shift[root])
    if (
      travel > 0 &&
      exact >= travel &&
      exact - travel <= snapDistance &&
      links[root].every(({ dock, next }) => {
        const width = span(dock.rect, axis) - exact + Math.round(shift[next])
        if (sizeLocked(dock, axis) || dock.rules?.capabilities?.resize === false)
          return width === span(dock.rect, axis)
        if (dock.collapsed && axisOf(dock.collapsed.side) === axis) return width === thickness(dock, m)
        return (
          width >= minimum(dock, axis, m) ||
          (width === strip &&
            !dock.collapsed &&
            dock.rules?.capabilities?.collapse !== false &&
            (!!m.interactive || axisOf(sideOf(dock)) === axis))
        )
      })
    )
      shift[root] = exact
    else shift[root] = Math.min(travel, current + far - minimum(pointedDock, axis, m))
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
  for (const [a, r] of before) {
    resized(s, a, axis, r, m, !!m.interactive || a === pointedDock)
  }
}
