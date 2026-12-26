import {
  adjacent,
  axisOf,
  cross,
  end,
  minimum,
  opposite,
  overlap,
  sides,
  size,
  span,
  start,
  thickness,
  type Area,
  type Axis,
  type Layout,
  type Metrics,
  type Rect,
  type Side,
} from './model.js'

export const intersects = (a: Rect, b: Rect) => overlap(a, b, 'x') > 0 && overlap(a, b, 'y') > 0
const pixels = (r: Rect) => span(r, 'x') * span(r, 'y')
const displacement = (a: Rect, b: Rect) => sides.reduce((d, k) => d + Math.abs(a[k] - b[k]), 0)
const byId = (a: Area, b: Area) => (a.id < b.id ? -1 : a.id === b.id ? 0 : 1)
const rigid = (a: Area, axis: Axis) => a.collapsed && axisOf(a.collapsed.side) === axis
function fits(a: Area, rect: Rect, m: Metrics) {
  return (['x', 'y'] as const).every((axis) =>
    rigid(a, axis) ? span(rect, axis) === thickness(a, m) : span(rect, axis) >= minimum(a, axis, m),
  )
}

// A rectangular slice can push a donor's far edge. Transfer only the
// deficit, preserving exact covers across splits and reconverging branches.
export function squeeze(
  s: Layout,
  source: Area,
  region: Rect,
  donors: Area[],
  m: Metrics,
  direction: Side,
) {
  const next = new Map<Area, Rect>()
  const pending: { a: Area; face: Side; at: number }[] = []
  for (const a of donors) {
    const face = sides.find((k) => {
      const axis = axisOf(k),
        other = cross(axis)
      return (
        overlap(a.rect, region, other) === span(a.rect, other) &&
        (k === start(axis)
          ? region[k] <= a.rect[k] && region[opposite[k]] < a.rect[opposite[k]]
          : region[k] >= a.rect[k] && region[opposite[k]] > a.rect[opposite[k]])
      )
    })
    // A swallowed column may escape by shifting every following column.
    const incoming = face ?? opposite[direction]
    pending.push({ a, face: incoming, at: region[opposite[incoming]] })
  }
  for (let i = 0; i < pending.length; i++) {
    const { a, face, at } = pending[i]
    const axis = axisOf(face),
      far = opposite[face],
      sign = face === start(axis) ? 1 : -1
    const rect = { ...(next.get(a) ?? a.rect) }
    if ((at - rect[face]) * sign <= 0) continue
    rect[face] = at
    next.set(a, rect)
    const deficit = minimum(a, axis, m) - span(rect, axis)
    if (deficit <= 0) continue
    rect[far] += sign * deficit
    if (rect[far] < 0 || rect[far] > size(s, axis)) return
    for (const b of s.areas) {
      if (adjacent(a.rect, b.rect) !== far) continue
      if (b === source) return
      pending.push({ a: b, face, at: rect[far] })
    }
  }
  // Never move part of a T junction if its entire opposite side did not follow.
  const rect = (a: Area) => (a === source ? region : (next.get(a) ?? a.rect))
  let total = 0
  for (const a of s.areas) {
    total += pixels(rect(a))
    if (
      next.has(a) &&
      (!fits(a, rect(a), m) || s.areas.some((b) => a !== b && intersects(rect(a), rect(b))))
    )
      return
  }
  if (total === s.width * s.height) return next
}

function firstHole(occupied: Rect[], s: Layout) {
  // The first free pixel in scan order is a mandatory top-left corner.
  const ys = [...new Set([0, ...occupied.map((r) => r.bottom)])].sort((a, b) => a - b)
  for (const y of ys) {
    if (y >= s.height) break
    let x = 0
    for (const r of occupied) {
      if (r.top <= y && r.bottom > y) {
        if (r.left > x) break
        x = Math.max(x, r.right)
      }
    }
    if (x < s.width) return { left: x, top: y }
  }
}

function better(score: number[], prev: number[]) {
  for (let i = 0; i < score.length; i++) if (score[i] !== prev[i]) return score[i] < prev[i]
  return false
}

// Enumerate local exact covers, including changes of neighbours and
// non-guillotine arrangements. No intermediate layout reaches the host.
export function repack(
  s: Layout,
  source: Area,
  region: Rect,
  donors: Area[],
  m: Metrics,
  searchState: { remaining: number },
  released: number,
) {
  const sorted = [...donors].sort(byId)
  let best: Map<Area, Rect> | undefined
  let rank = [Infinity]
  const added = pixels(region) - pixels(source.rect) - released
  const minPixels = (a: Area) => minimum(a, 'x', m) * minimum(a, 'y', m)
  const spare = (a: Area) => pixels(a.rect) - minPixels(a)
  if (s.areas.filter((a) => a !== source).reduce((n, a) => n + spare(a), 0) < added) return
  function search(group: Area[], budget: number) {
    if (group.length > 8 || searchState.remaining <= 0) return
    if (group.reduce((n, a) => n + spare(a), 0) < added) return
    const locked = s.areas.filter((a) => a !== source && !group.includes(a))
    const fixed = [region, ...locked.map((a) => a.rect)]
    const placed = new Map<Area, Rect>()
    const affected = [source, ...group]
    const pairs = affected.flatMap((a, i) =>
      [...locked, ...affected.slice(i + 1)].map((b) => ({ a, b, was: !!adjacent(a.rect, b.rect) })),
    )
    const read = (a: Area) => (a === source ? region : (placed.get(a) ?? a.rect))
    function consider() {
      let changes = 0,
        moved = 0,
        distance = 0
      for (const { a, b, was } of pairs) if (was !== !!adjacent(read(a), read(b))) changes++
      for (const [a, r] of placed) {
        const delta = displacement(a.rect, r)
        if (delta) moved++
        distance += delta
      }
      const score = [changes, moved, distance]
      if (better(score, rank)) {
        rank = score
        best = new Map(placed)
      }
    }
    function visit(rest: Area[], free: number) {
      if (!rest.length) {
        if (!free) consider()
        return
      }
      const occupied = [...fixed, ...placed.values()].sort((a, b) => a.left - b.left)
      const hole = firstHole(occupied, s)
      if (!hole) return
      const { left, top } = hole
      function stops(axis: Axis) {
        const lo = start(axis),
          hi = end(axis),
          origin = axis === 'x' ? left : top
        const other = cross(axis)
        const at = other === 'x' ? left : top
        let limit = size(s, axis)
        for (const r of occupied)
          if (r[lo] > origin && r[start(other)] <= at && at < r[end(other)])
            limit = Math.min(limit, r[lo])
        const points = new Set([limit])
        for (const r of [region, ...group.map((a) => a.rect), ...occupied]) {
          points.add(r[lo])
          points.add(r[hi])
        }
        if (rest.length > 1) {
          points.add(Math.round((origin + limit) / 2))
          for (const a of rest) {
            points.add(origin + minimum(a, axis, m))
            points.add(limit - minimum(a, axis, m))
          }
        }
        return [...points].filter((n) => n > origin && n <= limit)
      }
      const xs = stops('x'),
        ys = stops('y')
      const required = rest.reduce((n, a) => n + minPixels(a), 0)
      const choices: { a: Area; r: Rect; cost: number }[] = []
      for (const right of xs)
        for (const bottom of ys) {
          const r = { left, top, right, bottom }
          if ((rest.length === 1 && pixels(r) !== free) || occupied.some((o) => intersects(o, r)))
            continue
          for (const a of rest) {
            if (free - pixels(r) < required - minPixels(a) || !fits(a, r, m)) continue
            choices.push({ a, r, cost: displacement(a.rect, r) })
          }
        }
      choices.sort((u, v) => u.cost - v.cost || byId(u.a, v.a))
      for (const { a, r } of choices) {
        if (--budget < 0 || --searchState.remaining < 0) return
        placed.set(a, r)
        visit(
          rest.filter((b) => a !== b),
          free - pixels(r),
        )
        placed.delete(a)
      }
    }
    visit(group, group.reduce((n, a) => n + pixels(a.rect), 0) - added)
  }
  search(sorted, 512)
  if (best) return best
  // Recruit only a local ring. Do not cross a full independent row or
  // column beyond the source and its obstructions.
  const vicinity = [source, ...sorted]
  const connected = s.areas
    .filter(
      (a) =>
        !vicinity.includes(a) &&
        sorted.some((b) => {
          const side = adjacent(b.rect, a.rect)
          if (!side) return false
          const axis = axisOf(side)
          const cut = b.rect[side]
          return (
            s.areas.some((v) => v.rect[start(axis)] < cut && v.rect[end(axis)] > cut) ||
            (a.rect[opposite[side]] === region[side] && region[side] !== source.rect[side])
          )
        }),
    )
    .sort(byId)
  const near = connected.slice(0, 4)
  for (const a of near) search([...sorted, a], 192)
  if (!best && near.length > 1) search([...sorted, ...near], 384)
  return best
}
