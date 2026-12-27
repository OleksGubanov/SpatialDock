import {
  adjacent,
  orientedPosition,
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
  sizeLocked,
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
export function tracks(s: Layout, axis: Axis, continuous: boolean, continuousAt?: number) {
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
    const connect = continuous && (continuousAt === undefined || e.pos === continuousAt)
    if (cuts.at(-1) !== e.pos || (!outer && (connect ? e.first > last : e.first >= last))) {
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
function project(
  s: Layout,
  axis: Axis,
  requested: number,
  m: Metrics,
  reopen?: { id: string; depth: number },
  preserveLocks = true,
) {
  const lo = start(axis),
    hi = end(axis)
  const { cuts, from, to } = tracks(s, axis, false)
  const n = cuts.length
  const arcs: [number, number, number][] = []
  for (const a of s.areas) {
    const i = from.get(a)!,
      j = to.get(a)!
    if (
      preserveLocks &&
      (sizeLocked(a, axis) || (reopen && a.id !== reopen.id && a.rules?.capabilities?.resize === false))
    ) {
      const width = span(a.rect, axis)
      arcs.push([i, j, width], [j, i, -width])
    }
    const preferred =
      !reopen || a.collapsed
        ? 0
        : reopen.id === a.id
          ? reopen.depth
          : axisOf(sideOf(a)) === axis
            ? m.across
            : Math.min(m.across, span(a.rect, axis))
    arcs.push([i, j, Math.max(minimum(a, axis, m), preferred)])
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
  function adapt(axis: Axis, extent: number) {
    if (!s.areas.some((a) => sizeLocked(a, axis))) return project(s, axis, extent, m)
    try {
      const clone = structuredClone(s)
      const n = project(clone, axis, extent, m)
      for (const [i, b] of clone.areas.entries()) {
        ensure(
          span(b.rect, axis) === span(s.areas[i].rect, axis) || !sizeLocked(b, axis),
          'Нельзя сохранить фиксацию',
        )
      }
      s.areas = clone.areas
      return n
    } catch {
      // A fully locked row may have no flexible recipient on viewport growth.
      return project(s, axis, extent, m, undefined, false)
    }
  }
  s.width = adapt('x', width)
  s.height = adapt('y', height)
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
export function resized(
  s: Layout,
  a: Area,
  axis: Axis,
  original: Area['rect'],
  m: Metrics,
  adaptive = !!m.interactive,
) {
  const n = span(a.rect, axis)
  const strip = thickness(a, m)
  if (
    adaptive &&
    !a.collapsed &&
    (n !== strip || n >= span(original, axis) || a.rules?.capabilities?.collapse === false)
  )
    return
  let side = sideOf(a)
  if (axisOf(side) !== axis) {
    if (!adaptive || a.collapsed || span(a.rect, axis) !== thickness(a, m)) return
    side = original[start(axis)] !== a.rect[start(axis)] ? end(axis) : start(axis)
  }
  ensure(n >= strip, 'Недостаточно места для полосы')
  if (n > strip) {
    if (a.collapsed) ensure(a.rules?.capabilities?.resize !== false, 'Изменение размера запрещено')
    delete a.collapsed
  } else if (!a.collapsed) {
    const edge = original[start(axis)] !== a.rect[start(axis)] ? start(axis) : end(axis)
    a.collapsed = {
      side: adaptive ? opposite[edge] : side,
      ratio: span(original, axis) / size(s, axis),
      edge,
    }
  }
}
function protectedSize(a: Area, axis: Axis) {
  return sizeLocked(a, axis) || a.rules?.capabilities?.resize === false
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
    if (b !== a) {
      ensure(edge !== side, 'Граница связана с другим доком')
      ensure(!protectedSize(b, axis), 'Размер соседнего дока закреплён')
    }
    const length =
      !a.collapsed && b !== a && !b.collapsed
        ? Math.max(minimum(b, axis, m), Math.min(m.across, span(b.rect, axis)))
        : minimum(b, axis, m)
    if (edge === hi) min = Math.max(min, b.rect[lo] + length)
    else max = Math.min(max, b.rect[hi] - length)
  }
  ensure(min <= max, 'Недостаточно места для изменения размера')
  // A later split can invalidate the requested restore size. Reproject
  // instead of squeezing the next editor to a single pixel of content.
  if (!a.collapsed) ensure(value >= min && value <= max, 'Исходный размер дока уже недоступен')
  const pos = clamp(Math.round(value), min, max)
  for (const [b, edge] of members) b.rect[edge] = pos
}
const sameRect = (a: Area['rect'], b: Area['rect']) => sides.every((k) => a[k] === b[k])

// A chain of rigid strips may span the entire plane, or share a cut
// that can no longer move. Lift them from the geometry only, let the
// usual removal algorithm fill the holes, then fit them at their edges.
function restack(s: Layout, m: Metrics) {
  const trial = structuredClone(s)
  const order = [...trial.areas]
  const strips = order.filter((b) => b.collapsed)
  const pending = new Set(strips)
  // While filling holes, other strips may temporarily grow too.
  for (const b of strips) delete b.collapsed
  while (pending.size) {
    const count = pending.size
    for (const b of pending) {
      try {
        remove(trial, b, { along: 1, across: 1, strip: 0, snap: 0 })
        pending.delete(b)
      } catch {
        // Removing the next strip can expose a rectangular receiver.
      }
    }
    ensure(pending.size < count, 'Соседи не могут заполнить место полосы')
  }
  for (const b of strips.reverse()) {
    b.collapsed = s.areas[order.indexOf(b)].collapsed
    const side = sideOf(b)
    const axis = axisOf(side)
    const depth = thickness(b, m)
    if (side === start(axis))
      for (const other of trial.areas) {
        other.rect[side] += depth
        other.rect[opposite[side]] += depth
      }
    const at = side === start(axis) ? 0 : size(trial, axis)
    trial[axis === 'x' ? 'width' : 'height'] += depth
    b.rect = {
      left: 0,
      top: 0,
      right: trial.width,
      bottom: trial.height,
      [start(axis)]: at,
      [end(axis)]: at + depth,
    }
    trial.areas.push(b)
  }
  trial.areas = order
  return fit(trial, s.width, s.height, m)
}

function reflowStrips(s: Layout, m: Metrics) {
  try {
    return fit(s, s.width, s.height, m)
  } catch {
    return restack(s, m)
  }
}

export function collapse(
  s: Layout,
  a: Area,
  m: Metrics,
  orientation?: 'vertical' | 'horizontal',
  preferredSide?: Side,
) {
  ensure(!a.collapsed, 'Док уже свёрнут')
  const position = orientation
    ? orientedPosition(a.positions, 'collapsed', orientation === 'vertical')
    : a.positions?.collapsed
  const preferred = position?.side ?? preferredSide ?? a.positions?.collapsed?.side ?? a.control.side
  const endAligned = (a.positions?.collapsed?.align ?? a.control.align) === 'end'
  const side =
    orientation === 'vertical' && axisOf(preferred) !== 'x'
      ? endAligned
        ? 'right'
        : 'left'
      : orientation === 'horizontal' && axisOf(preferred) !== 'y'
        ? endAligned
          ? 'bottom'
          : 'top'
        : preferred
  const axis = axisOf(side),
    edge = opposite[side],
    width = thickness(a, m)
  const ratio = span(a.rect, axis) / size(s, axis)
  if (s.areas.some((b) => b !== a && !b.collapsed)) {
    // An exact cover can absorb the released rectangle locally. Prefer
    // the controller axis on ties. Avoid relocating a previous strip.
    const candidates = [edge, side, ...sides.filter((k) => axisOf(k) !== axis)]
    const local = candidates
      .flatMap((moving, priority) => {
        const normal = axisOf(moving)
        if (span(a.rect, cross(normal)) < m.along || span(a.rect, normal) <= width) return []
        // Two expanded panes already have a lossless, reversible layout.
        if (normal !== axis && (orientation || s.areas.length === 2)) return []
        const members = [...boundary(s, a, moving, false)].filter(([b]) => b !== a)
        if (
          !members.length ||
          members.some(
            ([b, k]) =>
              sizeLocked(b, normal) ||
              b.rules?.capabilities?.resize === false ||
              k === moving ||
              (b.collapsed && axisOf(b.collapsed.side) === normal),
          )
        )
          return []
        return [
          {
            moving,
            normal,
            cost: members.filter(([b]) => b.collapsed).length * 100 + members.length * 4 + priority,
          },
        ]
      })
      .sort((a, b) => a.cost - b.cost)[0]
    if (local) {
      const { moving, normal } = local
      const actual = normal === axis && !orientation ? side : opposite[moving]
      a.collapsed = {
        side: actual,
        ratio: span(a.rect, normal) / size(s, normal),
        ...(opposite[actual] === moving ? {} : { edge: moving }),
      }
      resizeStrip(s, a, moving, a.rect[opposite[moving]] + (moving === end(normal) ? width : -width), m)
      return
    }
    a.collapsed = { side, ratio }
    const next = reflowStrips(s, m)
    // Remember only changed rectangles. Never roll back application data
    // or overwrite a later edit to a participating boundary on restore.
    const reflow = s.areas.flatMap(({ id, rect: before }, i) => {
      const after = next.areas[i].rect
      return sameRect(before, after) ? [] : [{ id, before, after: { ...after } }]
    })
    next.areas[s.areas.indexOf(a)].collapsed!.reflow = reflow
    Object.assign(s, next)
    return
  }
  // Only the last expanded dock needs a new, independent editor slot.
  let index = 1
  while (s.areas.some((b) => b.id === 'D' + index)) index++
  const b = empty('D' + index, { ...a.rect }, { side })
  a.collapsed = { side, ratio: ratio / 2 }
  if (span(a.rect, axis) <= width) {
    // Partition first, then project both slots onto the scrollable plane.
    const mid = Math.floor((a.rect[edge] + a.rect[side]) / 2)
    a.rect[edge] = mid
    b.rect[side] = mid
    s.areas.push(b)
    Object.assign(s, reflowStrips(s, m))
    return
  }
  a.rect[edge] = a.rect[side] + (edge === end(axis) ? width : -width)
  b.rect[side] = a.rect[edge]
  s.areas.push(b)
  Object.assign(s, reflowStrips(s, m))
}
export function restore(s: Layout, a: Area, m: Metrics) {
  ensure(a.collapsed, 'Док уже развёрнут')
  const { side, ratio, reflow, edge = opposite[side] } = a.collapsed
  const axis = axisOf(side),
    fixed = opposite[edge]
  delete a.collapsed
  if (s.areas.length === 1) return
  if (reflow) {
    const changes = new Map(reflow.map((entry) => [entry.id, entry]))
    const trial = structuredClone(s)
    for (const b of trial.areas) {
      const change = changes.get(b.id)
      if (!change || !sameRect(b.rect, change.after)) continue
      if (
        b.id !== a.id &&
        (['x', 'y'] as const).some(
          (k) => span(b.rect, k) !== span(change.before, k) && protectedSize(b, k),
        )
      )
        continue
      b.rect = change.before
      changes.delete(b.id)
    }
    if (!changes.size) {
      try {
        validate(trial, m)
        Object.assign(s, trial)
        return
      } catch {
        // Different metrics or neighbours can invalidate the old split.
      }
    }
  }
  const blocked = [...boundary(s, a, edge, false).keys()].some((b) => b !== a && protectedSize(b, axis))
  const saved = Math.round(ratio * size(s, axis))
  const share = Math.max(m.across, Math.floor(size(s, axis) / s.areas.length))
  // A ratio recorded at strip size has no usable editor extent.
  const desired = Math.max(minimum(a, axis, m), saved <= thickness(a, m) + 1 ? share : saved)
  try {
    resizeStrip(s, a, edge, a.rect[fixed] + (edge === end(axis) ? desired : -desired), m)
  } catch {
    // A rigid neighbour can block the local move. Ask the same projection
    // for usable editor space instead of opening a one-pixel content slot.
    const next = reflowStrips(s, m)
    const extent = size(next, axis)
    // A rigid strip or a new split may leave less space than the saved
    // extent. Find the closest feasible target before accepting the minimum.
    let low = minimum(a, axis, m),
      high = Math.min(desired, extent)
    let best: Layout | undefined
    while (low <= high) {
      const depth = high === Math.min(desired, extent) ? high : Math.ceil((low + high) / 2)
      const trial = structuredClone(next)
      try {
        if (project(trial, axis, extent, m, { id: a.id, depth }) === extent) {
          validate(trial, m)
          best = trial
          low = depth + 1
          continue
        }
      } catch {
        // Incompatible fixed cuts. Retry with a smaller target.
      }
      high = depth - 1
    }
    if (best) Object.assign(next, best)
    // Removing the flag alone would leave a locked neighbour blocking Restore.
    if (blocked && desired > thickness(a, m)) {
      const restored = next.areas.find((b) => b.id === a.id)!
      ensure(span(restored.rect, axis) > thickness(a, m), 'Размер соседнего дока закреплён')
    }
    Object.assign(s, next)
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
