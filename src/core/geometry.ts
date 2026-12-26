import {
  adjacent,
  axisOf,
  clamp,
  cross,
  end,
  empty,
  ensure,
  minimum,
  opposite,
  overlap,
  size,
  sideOf,
  sides,
  span,
  start,
  thickness,
  validate,
  type Area,
  type Axis,
  type Layout,
  type Metrics,
  type Side,
} from './model.js'

// An equal coordinate is not an identity. Sweep each line along its length
// and group only overlapping segments. During edge drags endpoints also join.
// Outer bounds stay single fixed cuts even when a row has many neighbours.
export function tracks(s: Layout, axis: Axis, continuous: boolean) {
  const along = cross(axis),
    lo = start(axis),
    hi = end(axis)
  const from = new Map<Area, number>(),
    to = new Map<Area, number>()
  const edges = s.areas
    .flatMap((a) =>
      [lo, hi].map((side) => ({
        a,
        side,
        pos: a.rect[side],
        first: a.rect[start(along)],
        last: a.rect[end(along)],
      })),
    )
    .sort((a, b) => a.pos - b.pos || a.first - b.first)
  const cuts: number[] = []
  const groups: Map<Area, Side>[] = []
  let last = -1
  for (const e of edges) {
    const outer = e.pos === 0 || e.pos === size(s, axis)
    if (cuts.at(-1) !== e.pos || (!outer && (continuous ? e.first > last : e.first >= last))) {
      cuts.push(e.pos)
      groups.push(new Map())
      last = -1
    }
    last = Math.max(last, e.last)
    ;(e.side === lo ? from : to).set(e.a, cuts.length - 1)
    groups[groups.length - 1].set(e.a, e.side)
  }
  return { cuts, from, to, groups }
}

// Difference constraints on parallel cuts. Backward arcs keep collapsed strips rigid.
// Once a cut is fixed, propagate bounds before fitting the next preferred coordinate.
function project(s: Layout, axis: Axis, requested: number, m: Metrics) {
  const lo = start(axis),
    hi = end(axis)
  const { cuts, from, to } = tracks(s, axis, false)
  const n = cuts.length
  const arcs: [number, number, number][] = []
  for (const a of s.areas) {
    const i = from.get(a)!,
      j = to.get(a)!
    arcs.push([i, j, minimum(a, axis, m)])
    if (s.areas.length > 1 && a.collapsed && axisOf(a.collapsed.side) === axis)
      arcs.push([j, i, -thickness(a, m)])
  }
  const lower = cuts.map(() => 0),
    upper = cuts.map(() => Infinity)
  upper[0] = 0
  function propagate() {
    for (let pass = 0; pass <= n; pass++) {
      let changed = false
      for (const [i, j, d] of arcs) {
        if (lower[j] < lower[i] + d) {
          lower[j] = lower[i] + d
          changed = true
        }
        if (upper[i] > upper[j] - d) {
          upper[i] = upper[j] - d
          changed = true
        }
      }
      if (!changed) break
      ensure(pass < n, 'Несовместимые размеры свёрнутых полос')
    }
    ensure(
      lower.every((v, i) => v <= upper[i]),
      'Границы невозможно согласовать',
    )
  }
  propagate()
  const extent = Math.max(lower[n - 1], Math.round(requested))
  upper[n - 1] = lower[n - 1] = extent
  for (let i = 1; i < n - 1; i++) {
    propagate()
    const wanted = Math.round((cuts[i] * extent) / size(s, axis))
    upper[i] = lower[i] = clamp(wanted, lower[i], upper[i])
  }
  for (const a of s.areas) {
    a.rect[lo] = lower[from.get(a)!]
    a.rect[hi] = lower[to.get(a)!]
  }
  return extent
}
export function fit(source: Layout, width: number, height: number, m: Metrics) {
  const s = structuredClone(source)
  s.width = project(s, 'x', width, m)
  s.height = project(s, 'y', height, m)
  validate(s, m)
  return s
}

// A grabbed edge continues through a cross, but never jumps across a gap.
// A command on a single strip may use its own exact receiver at a cross.
export function boundary(s: Layout, a: Area, side: Side, continuous = true) {
  const axis = axisOf(side)
  const { from, to, groups } = tracks(s, axis, continuous)
  const index = (side === start(axis) ? from : to).get(a)
  ensure(index !== undefined, 'Док отсутствует в раскладке')
  return groups[index]
}
export function snap(s: Layout, axis: Axis, value: number, threshold: number, exclude?: number) {
  const candidates = s.areas
    .flatMap((a) => [a.rect[start(axis)], a.rect[end(axis)]])
    .filter((n) => n !== exclude)
  candidates.push(Math.round(size(s, axis) / 2))
  let best = Math.round(value),
    dist = threshold
  for (const n of candidates)
    if (Math.abs(n - value) <= dist) {
      best = n
      dist = Math.abs(n - value)
    }
  return best
}
// Moving the near edge can leave the strip on either side of the old
// rectangle. Keep that edge for Restore without changing the control side.
export function resized(s: Layout, a: Area, axis: Axis, original: Area['rect'], m: Metrics) {
  const side = sideOf(a)
  if (axisOf(side) !== axis) return
  const n = span(a.rect, axis)
  const strip = thickness(a, m)
  ensure(n >= strip, 'Недостаточно места для полосы')
  if (n > strip) {
    delete a.collapsed
  } else if (!a.collapsed) {
    const edge = original[start(axis)] !== a.rect[start(axis)] ? start(axis) : end(axis)
    a.collapsed = { side, ratio: span(original, axis) / size(s, axis), edge }
  }
}
function resizeStrip(s: Layout, a: Area, side: Side, value: number, m: Metrics) {
  const axis = axisOf(side),
    lo = start(axis),
    hi = end(axis)
  const members = boundary(s, a, side, false)
  ensure(a.rect[side] !== 0 && a.rect[side] !== size(s, axis), 'Внешняя граница неподвижна')
  let min = 0,
    max = size(s, axis)
  for (const [b, edge] of members) {
    ensure(
      !b.collapsed || axisOf(b.collapsed.side) !== axis || b === a,
      'Сначала разверните соседнюю полосу',
    )
    if (b !== a) ensure(edge !== side, 'Граница связана с другим доком')
    const length = minimum(b, axis, m)
    if (edge === hi) min = Math.max(min, b.rect[lo] + length)
    else max = Math.min(max, b.rect[hi] - length)
  }
  ensure(min <= max, 'Недостаточно места для изменения размера')
  const pos = clamp(Math.round(value), min, max)
  for (const [b, edge] of members) b.rect[edge] = pos
}
export function collapse(s: Layout, a: Area, m: Metrics) {
  ensure(!a.collapsed, 'Док уже свёрнут')
  const side = a.control.side
  const axis = axisOf(side),
    edge = opposite[side],
    width = thickness(a, m)
  const members = boundary(s, a, edge, false)
  const canGrow =
    members.size > 1 &&
    [...members].every(
      ([b, k]) => b === a || (k !== edge && (!b.collapsed || axisOf(b.collapsed.side) !== axis)),
    )
  const ratio = span(a.rect, axis) / size(s, axis)
  if (canGrow && span(a.rect, axis) >= width) {
    a.collapsed = { side, ratio }
    resizeStrip(s, a, edge, a.rect[side] + (edge === end(axis) ? width : -width), m)
    return
  }
  // With no recipient, put a real, independent empty dock in the released space.
  // Keep it on restore; the old footprint will be shared by the pair.
  let index = 1
  while (s.areas.some((b) => b.id === 'D' + index)) index++
  const b = empty('D' + index, { ...a.rect }, { side })
  a.collapsed = { side, ratio: ratio / 2 }
  if (span(a.rect, axis) <= width) throw Error('Недостаточно места для полосы')
  a.rect[edge] = a.rect[side] + (edge === end(axis) ? width : -width)
  b.rect[side] = a.rect[edge]
  s.areas.push(b)
  if (span(b.rect, axis) < minimum(b, axis, m)) Object.assign(s, fit(s, s.width, s.height, m))
}
export function restore(s: Layout, a: Area, m: Metrics) {
  ensure(a.collapsed, 'Док уже развёрнут')
  const { side, ratio, edge = opposite[side] } = a.collapsed
  const axis = axisOf(side),
    fixed = opposite[edge]
  delete a.collapsed
  if (s.areas.length === 1) return
  try {
    resizeStrip(s, a, edge, a.rect[fixed] + (edge === end(axis) ? 1 : -1) * ratio * size(s, axis), m)
  } catch {
    // A second strip or a very small viewport can prevent a local edge move.
    // Refit with the restored minimum, keeping any remaining strips rigid.
    Object.assign(s, fit(s, s.width, s.height, m))
  }
}
export function cut(a: Area, b: Area, side: Side, position: number, m: Metrics, lock = false) {
  const axis = axisOf(side),
    from = a.rect[start(axis)],
    to = a.rect[end(axis)]
  const first = side === start(axis) ? b : a,
    last = first === a ? b : a
  // Creating a second area still requires the full editing minimum. A user
  // may subsequently drag through the smaller range down to the actual strip.
  const creation = (b: Area) => Math.max(minimum(b, axis, m), axisOf(sideOf(b)) === axis ? m.across : 0)
  const min = from + creation(first),
    max = to - creation(last)
  ensure(min <= max, 'Не хватает места для двух доков')
  if (lock) ensure(position >= min && position <= max, 'Нельзя разделить поровну')
  const at = clamp(Math.round(position), min, max)
  b.rect = { ...a.rect, [opposite[side]]: at }
  a.rect[side] = at
}
export function join(s: Layout, a: Area, b: Area, partial: boolean, m: Metrics) {
  const side = adjacent(a.rect, b.rect)
  ensure(side, 'Нужен сосед с общей стороной')
  const axis = cross(axisOf(side)),
    lo = start(axis),
    hi = end(axis)
  if (a.rect[lo] === b.rect[lo] && a.rect[hi] === b.rect[hi]) {
    a.rect[side] = b.rect[side]
    s.areas.splice(s.areas.indexOf(b), 1)
    return
  }
  ensure(partial, 'Для разных сторон нужно частичное объединение')
  // The survivor spans the common interval. Preserve the target on its
  // largest remaining end, then give all other offcuts to adjacent rectangles.
  const from = Math.max(a.rect[lo], b.rect[lo]),
    to = Math.min(a.rect[hi], b.rect[hi])
  const outside = (r: Area['rect']) =>
    [
      { ...r, [hi]: from },
      { ...r, [lo]: to },
    ].filter((part) => span(part, axis) > 0)
  const waste = outside(a.rect)
  const remainder = outside(b.rect).sort((p, q) => span(q, axis) - span(p, axis))
  a.rect = { ...a.rect, [lo]: from, [hi]: to, [side]: b.rect[side] }
  if (remainder.length) {
    b.rect = remainder[0]
    waste.push(...remainder.slice(1))
  } else s.areas.splice(s.areas.indexOf(b), 1)
  const holes = waste.map((rect, i) => {
    let id = 'offcut' + i
    while (s.areas.some((item) => item.id === id)) id += '_'
    const hole = empty(id, rect)
    s.areas.push(hole)
    return hole
  })
  for (const hole of holes) remove(s, hole, m)
}

// Fill a hole by extending an exact cover of one of its sides; never discard neighbours.
export function remove(s: Layout, a: Area, m: Metrics) {
  ensure(s.areas.length > 1, 'Нужен замещающий док')
  for (const edge of sides) {
    const axis = cross(axisOf(edge))
    const neighbours = s.areas.filter((b) => adjacent(a.rect, b.rect) === edge)
    if (
      !neighbours.length ||
      neighbours.some((b) => b.collapsed && axisOf(b.collapsed.side) === axisOf(edge))
    )
      continue
    if (neighbours.reduce((v, b) => v + span(b.rect, axis), 0) !== span(a.rect, axis)) continue
    for (const b of neighbours) b.rect[opposite[edge]] = a.rect[opposite[edge]]
    s.areas.splice(s.areas.indexOf(a), 1)
    return
  }
  // A pinwheel need not have an exact cover. Try continuing one neighbour
  // through the gap and cutting a single rectangular strip off each obstruction.
  for (const candidate of s.areas) {
    const side = adjacent(candidate.rect, a.rect)
    if (!side || candidate.collapsed) continue
    const along = cross(axisOf(side))
    if (overlap(candidate.rect, a.rect, along) !== span(a.rect, along)) continue
    const trial = structuredClone(s)
    trial.areas = trial.areas.filter((b) => b.id !== a.id)
    const receiver = trial.areas.find((b) => b.id === candidate.id)!
    receiver.rect[side] = a.rect[side]
    for (const b of trial.areas) {
      if (
        b === receiver ||
        overlap(b.rect, receiver.rect, 'x') <= 0 ||
        overlap(b.rect, receiver.rect, 'y') <= 0
      )
        continue
      const e = sides.find((k) => b.rect[k] === candidate.rect[side] && k === opposite[side])
      if (e) b.rect[e] = receiver.rect[side]
    }
    try {
      validate(trial, m)
    } catch {
      continue
    }
    for (const b of trial.areas) s.areas.find((c) => c.id === b.id)!.rect = b.rect
    s.areas.splice(s.areas.indexOf(a), 1)
    return
  }
  throw new Error('Соседи не могут заполнить место этого дока')
}

// Insert from one side of a continuous cut. All incident rectangles on
// that side give up the same depth. The other side stays in place.
export function insertEdge(
  s: Layout,
  target: Area,
  item: Area,
  side: Side,
  fraction: number,
  m: Metrics,
) {
  const axis = axisOf(side),
    along = cross(axis)
  const members = [...boundary(s, target, side)].filter(([, edge]) => edge === side).map(([a]) => a)
  const min = (a: Area) => Math.max(minimum(a, axis, m), axisOf(sideOf(a)) === axis ? m.across : 0)
  const spare = Math.min(
    ...members.map((a) =>
      a.collapsed && axisOf(a.collapsed.side) === axis ? 0 : span(a.rect, axis) - min(a),
    ),
  )
  ensure(spare >= min(item), 'Нельзя вставить док на всю длину ребра')
  const from = target.rect[side]
  const depth = clamp(
    Math.round(Math.min(...members.map((a) => span(a.rect, axis))) * fraction),
    min(item),
    spare,
  )
  const cut = from + (side === start(axis) ? depth : -depth)
  item.rect = {
    ...target.rect,
    [opposite[side]]: cut,
    [start(along)]: Math.min(...members.map((a) => a.rect[start(along)])),
    [end(along)]: Math.max(...members.map((a) => a.rect[end(along)])),
  }
  for (const a of members) a.rect[side] = cut
}
