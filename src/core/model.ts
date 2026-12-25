export const sides = ['left', 'right', 'top', 'bottom'] as const
export type Side = (typeof sides)[number]
export type Axis = 'x' | 'y'
export type Rect = Record<Side, number>
export interface Control {
  side: Side
  align: 'start' | 'center' | 'end'
  order: 'forward' | 'reverse'
  display: 'icon' | 'text' | 'both'
  vertical: 'rotated' | 'clockwise' | 'counterclockwise' | 'horizontal' | 'icon'
  stripSide: 'auto' | Side
  thickness: number
}
export interface Area {
  id: string
  rect: Rect
  control: Control
  content: string | null
  pins: string[]
  collapsed?: { side: Side; ratio: number }
  child?: Layout
}
export interface Layout {
  version: 1
  width: number
  height: number
  areas: Area[]
}
export interface Metrics {
  along: number
  across: number
  strip: number
  snap: number
}
export const defaults: Metrics = { along: 204, across: 64, strip: 34, snap: 7 }
export const defaultControl: Control = {
  side: 'top',
  align: 'start',
  order: 'forward',
  display: 'both',
  vertical: 'rotated',
  stripSide: 'auto',
  thickness: 34,
}
export const horizontal = (side: Side) => side === 'top' || side === 'bottom'
export const opposite: Record<Side, Side> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
}
export const axisOf = (side: Side): Axis => (horizontal(side) ? 'y' : 'x')
export const start = (axis: Axis): Side => (axis === 'x' ? 'left' : 'top')
export const end = (axis: Axis): Side => opposite[start(axis)]
export const cross = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x')
export const span = (r: Rect, axis: Axis) => r[end(axis)] - r[start(axis)]
export const size = (s: Layout, axis: Axis) => (axis === 'x' ? s.width : s.height)
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export const sideOf = (a: Area) => a.collapsed?.side ?? a.control.side
export const thickness = (a: Area, m: Metrics) => Math.max(m.strip, a.control.thickness)
export const minimum = (a: Area, axis: Axis, m: Metrics) => {
  if (axisOf(sideOf(a)) !== axis) return m.along
  return a.collapsed ? thickness(a, m) : m.across
}
export function ensure(test: unknown, message: string): asserts test {
  if (!test) throw new Error(message)
}
export function area(s: Layout, id: string) {
  const found = s.areas.find((a) => a.id === id)
  ensure(found, 'Док уже отсутствует')
  return found
}
export function empty(id: string, rect: Rect, control: Partial<Control> = {}): Area {
  return { id, rect, content: null, pins: [], control: { ...defaultControl, ...control } }
}
export function single(width = 1200, height = 800, id = 'A'): Layout {
  return {
    version: 1,
    width,
    height,
    areas: [empty(id, { left: 0, top: 0, right: width, bottom: height })],
  }
}
export function overlap(a: Rect, b: Rect, axis: Axis) {
  return Math.min(a[end(axis)], b[end(axis)]) - Math.max(a[start(axis)], b[start(axis)])
}
export function adjacent(a: Rect, b: Rect) {
  return sides.find((side) => a[side] === b[opposite[side]] && overlap(a, b, cross(axisOf(side))) > 0)
}
export const validId = (id: unknown): id is string =>
  typeof id === 'string' && id.trim().length > 0 && id.length <= 512
const positive = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 1_000_000
export function validate(s: Layout, m?: Metrics, seen = new Set<Layout>(), depth = 0) {
  ensure(
    s &&
      s.version === 1 &&
      positive(s.width) &&
      positive(s.height) &&
      Array.isArray(s.areas) &&
      s.areas.length > 0,
    'Некорректный формат пространства',
  )
  ensure(depth < 32 && !seen.has(s), 'Цикл, повтор пространства или превышена глубина вложения')
  seen.add(s)
  const ids = new Set<string>()
  let total = 0
  for (const [i, a] of s.areas.entries()) {
    ensure(a && validId(a.id) && !ids.has(a.id), 'Повтор или недопустимый ID')
    ids.add(a.id)
    const r = a.rect,
      c = a.control
    ensure(
      c &&
        sides.includes(c.side) &&
        (c.stripSide === 'auto' || sides.includes(c.stripSide)) &&
        ['start', 'center', 'end'].includes(c.align) &&
        ['forward', 'reverse'].includes(c.order) &&
        ['icon', 'text', 'both'].includes(c.display) &&
        ['rotated', 'clockwise', 'counterclockwise', 'horizontal', 'icon'].includes(c.vertical) &&
        positive(c.thickness),
      'Повреждены настройки дока',
    )
    ensure(
      (a.content === null || validId(a.content)) &&
        Array.isArray(a.pins) &&
        a.pins.every(validId) &&
        new Set(a.pins).size === a.pins.length,
      'Некорректная ссылка содержимого',
    )
    if (a.collapsed !== undefined)
      ensure(
        a.collapsed &&
          sides.includes(a.collapsed.side) &&
          Number.isFinite(a.collapsed.ratio) &&
          a.collapsed.ratio > 0 &&
          a.collapsed.ratio <= 1,
        'Неверное состояние полосы',
      )
    ensure(
      r &&
        sides.every((k) => Number.isSafeInteger(r[k])) &&
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= s.width &&
        r.bottom <= s.height &&
        span(r, 'x') > 0 &&
        span(r, 'y') > 0,
      'Границы вне плоскости',
    )
    if (m) {
      for (const axis of ['x', 'y'] as const)
        ensure(span(r, axis) >= minimum(a, axis, m), 'Недостаточно места для управления доком')
      if (a.collapsed && s.areas.length > 1)
        ensure(
          span(r, axisOf(a.collapsed.side)) === thickness(a, m),
          'Нельзя растянуть свёрнутую полосу',
        )
    }
    for (let j = 0; j < i; j++) {
      const b = s.areas[j].rect
      ensure(overlap(r, b, 'x') <= 0 || overlap(r, b, 'y') <= 0, 'Области пересекаются')
    }
    total += span(r, 'x') * span(r, 'y')
    if (a.child !== undefined) validate(a.child, undefined, seen, depth + 1)
  }
  ensure(total === s.width * s.height, 'Разрыв в раскладке')
}
