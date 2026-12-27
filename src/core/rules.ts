import {
  adjacent,
  axisOf,
  cross,
  end,
  ensure,
  minimum,
  sizeLocked,
  span,
  start,
  type Layout,
  type Area,
  type Side,
  type Metrics,
} from './model.js'
import type { Command } from './index.js'

// Reject indirect changes as well as the explicit command (e.g. a merge
// deleting the target, or a neighbour squeezed into a strip).
export function checkEffects(before: Area[], after: Layout, cmd: Command) {
  for (const prev of before) {
    const caps = prev.rules?.capabilities
    const next = after.areas.find((b) => b.id === prev.id)
    if (!next) {
      ensure(
        cmd.type === 'detach' ? caps?.move !== false : caps?.close !== false,
        'Удаление дока запрещено',
      )
      continue
    }
    if (!prev.collapsed && next.collapsed) ensure(caps?.collapse !== false, 'Сворачивание запрещено')
    if (!!prev.collapsed !== !!next.collapsed && (cmd.type === 'collapse' || cmd.type === 'restore'))
      continue
    for (const axis of ['x', 'y'] as const) {
      if (span(prev.rect, axis) === span(next.rect, axis)) continue
      ensure(caps?.resize !== false, 'Изменение размера запрещено')
      ensure(!sizeLocked(prev, axis), 'Размер дока закреплён')
    }
  }
}

export function checkAction(a: Area, cmd: Command) {
  const c = a.rules?.capabilities
  switch (cmd.type) {
    case 'close':
      ensure(c?.close !== false, 'Закрытие запрещено')
      break
    case 'move':
    case 'dock':
    case 'swap':
    case 'detach':
      ensure(c?.move !== false, 'Перенос запрещён')
      break
    case 'split':
      ensure(c?.split !== false, 'Разделение запрещено')
      break
    case 'collapse':
      ensure(c?.collapse !== false, 'Сворачивание запрещено')
      break
    case 'resize':
    case 'snap':
    case 'equalize':
    case 'expand':
    case 'join':
    case 'partialJoin':
      ensure(c?.resize !== false, 'Изменение размера запрещено')
      break
  }
}

// Only a contiguous row/column of rectangles with identical transverse
// extents can be redistributed without modifying unrelated neighbours.
export function equalize(s: Layout, a: Area, side: Side, group: boolean, m: Metrics) {
  const axis = axisOf(side),
    along = cross(axis)
  const compatible = (b: Area) =>
    !b.collapsed &&
    b.rect[start(along)] === a.rect[start(along)] &&
    b.rect[end(along)] === a.rect[end(along)]
  const neighbour = (b: Area, k: Side) =>
    s.areas.find((x) => compatible(x) && adjacent(b.rect, x.rect) === k)
  const b = neighbour(a, side)
  ensure(b, 'Для выравнивания нужна общая сторона одинаковой длины')
  const row = side === start(axis) ? [b, a] : [a, b]
  if (group) {
    let x: Area | undefined
    while ((x = neighbour(row[0], start(axis)))) row.unshift(x)
    while ((x = neighbour(row[row.length - 1], end(axis)))) row.push(x)
  }
  let at = row[0].rect[start(axis)]
  let space = row[row.length - 1].rect[end(axis)] - at
  const widths = new Map<Area, number>()
  for (const x of row) {
    if (sizeLocked(x, axis) || x.rules?.capabilities?.resize === false) {
      widths.set(x, span(x.rect, axis))
      space -= span(x.rect, axis)
    }
  }
  const free = row.filter((x) => !widths.has(x))
  ensure(free.length >= 2, 'Недостаточно свободных доков для выравнивания')
  // Pin oversized minima first, then distribute integer remainders in order.
  free.sort((a, b) => minimum(b, axis, m) - minimum(a, axis, m))
  while (free.length && minimum(free[0], axis, m) > space / free.length) {
    const x = free.shift()!,
      n = minimum(x, axis, m)
    widths.set(x, n)
    space -= n
  }
  let left = free.length
  for (const x of row) {
    let n = widths.get(x)
    if (n === undefined) {
      n = Math.ceil(space / left--)
      space -= n
    }
    x.rect[start(axis)] = at
    x.rect[end(axis)] = at += n
  }
}
