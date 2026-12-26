import {
  adjacent,
  area,
  axisOf,
  cross,
  end,
  ensure,
  minimum,
  opposite,
  sides,
  size,
  span,
  start,
  validate,
  type Area,
  type Layout,
  type Metrics,
  type Side,
} from './model.js'
import { join } from './geometry.js'
import { intersects, repack, squeeze } from './repack.js'

export interface Extension {
  side: Side
  at: number
  anchor?: Side
  mergeTarget?: string
}

export function expand(s: Layout, source: Area, cmd: Extension, m: Metrics) {
  const { side, at, mergeTarget } = cmd
  const axis = axisOf(side),
    along = cross(axis),
    lo = start(along),
    hi = end(along)
  const region = { ...source.rect, [side]: at }
  ensure(
    Number.isSafeInteger(at) &&
      at >= 0 &&
      at <= size(s, axis) &&
      span(region, axis) > span(source.rect, axis),
    'Нужна внешняя цель расширения в пределах плоскости',
  )
  const anchor = cmd.anchor ?? lo
  ensure(anchor === lo || anchor === hi, 'Некорректный край уголка')
  const donors = s.areas.filter((a) => a !== source && intersects(a.rect, region))
  const contained = (a: Area) =>
    sides.every((k) => (k === start(axisOf(k)) ? a.rect[k] >= region[k] : a.rect[k] <= region[k]))
  const target = mergeTarget === undefined ? undefined : area(s, mergeTarget)
  if (target)
    ensure(
      donors.includes(target) && !target.collapsed && target.rect[side] === at && contained(target),
      'Для объединения нужно полностью охватить цель',
    )
  // Shift is explicit. Keep ordinary expansion incapable of deleting IDs,
  // even when a search limit or minimum prevents the preferred placement.
  const group = donors.filter((a) => a !== target)
  const trial = target ? { ...s, areas: s.areas.filter((a) => a !== target) } : s
  const released = target ? span(target.rect, 'x') * span(target.rect, 'y') : 0
  const search = { remaining: 2048 }
  function attempt(rect: Area['rect']) {
    if (target && (rect[lo] > target.rect[lo] || rect[hi] < target.rect[hi])) return false
    const direct = rect === region ? squeeze(trial, source, region, group, m, side) : undefined
    const plan = direct ?? repack(trial, source, rect, group, m, search, released)
    if (!plan) return false
    s.areas = trial.areas
    source.rect = rect
    for (const [a, r] of plan) a.rect = r
    return true
  }
  if (attempt(region)) return

  // Reuse the original partial join as an alternative. Its survivor may
  // shrink perpendicular to the pull. Never leak a destructive intermediate.
  const nearby = donors
    .filter(
      (a) =>
        a.rect[side] === at &&
        adjacent(source.rect, a.rect) === side &&
        !a.collapsed &&
        (!target || a === target),
    )
    .sort(
      (a, b) =>
        Math.abs(a.rect[anchor] - region[anchor]) - Math.abs(b.rect[anchor] - region[anchor]) ||
        a.rect[lo] - b.rect[lo],
    )
  for (const b of nearby) {
    const candidate = structuredClone(s)
    try {
      join(candidate, area(candidate, source.id), area(candidate, b.id), true, m)
      validate(candidate, m)
      if (
        candidate.areas.length !== trial.areas.length ||
        trial.areas.some((a) => !candidate.areas.some((c) => c.id === a.id))
      )
        continue
      s.areas = candidate.areas
      return
    } catch {
      continue
    }
  }

  // Keep the requested far edge. Try existing transverse seams nearest the
  // grabbed corner, then spaces left by donor minima and a balanced split.
  const low = region[lo],
    high = region[hi],
    limit = minimum(source, along, m)
  const ranked = [...donors].sort((a, b) => a.rect[lo] - b.rect[lo] || a.rect[hi] - b.rect[hi])
  const mid = Math.round((low + high) / 2)
  for (const fixed of [anchor, opposite[anchor]]) {
    const edge = opposite[fixed],
      sign = fixed === lo ? 1 : -1
    const cuts = [...new Set(ranked.flatMap((a) => [a.rect[lo], a.rect[hi]]))].sort(
      (a, b) => sign * (b - a),
    )
    cuts.push(
      ...ranked.map((a) => region[edge] - sign * minimum(a, along, m)),
      mid,
      region[fixed] + sign * limit,
    )
    for (const cut of new Set(cuts)) {
      if (cut <= low || cut >= high || sign * (cut - region[fixed]) < limit) continue
      if (attempt({ ...region, [edge]: cut })) return
      if (search.remaining <= 0) break
    }
  }
  throw Error('Не удаётся освободить место с сохранением доков')
}
