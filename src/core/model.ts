export const sides = ['left', 'right', 'top', 'bottom'] as const
export type Side = (typeof sides)[number]
export type Algorithm = 'proportional' | 'sequential'
export type Axis = 'x' | 'y'
export type Rect = Record<Side, number>
export const localSizes = [
  'radius',
  'border',
  'corner',
  'cornerHit',
  'notchDepth',
  'notchRadius',
  'strip',
] as const
type LocalSize = (typeof localSizes)[number]
export type LocalStyle = Partial<Record<LocalSize, number>> & {
  cornerStyle?: 'folded' | 'filled'
  cornerColor?: readonly [number, number, number, number]
}
const localBounds: Record<LocalSize, [number, number]> = {
  radius: [0, 18],
  border: [0, 5],
  corner: [4, 18],
  cornerHit: [10, 30],
  notchDepth: [26, 64],
  notchRadius: [0, 20],
  strip: [26, 120],
}
export interface Control {
  style?: LocalStyle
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
  collapsed?: { side: Side; ratio: number; edge?: Side }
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
  gap?: number
  depth?: number
  cornerSize?: number
  cornerHit?: number
  radius?: number
}
export const defaults: Metrics = { along: 204, across: 64, strip: 36, snap: 7 }
export const defaultControl: Control = {
  side: 'top',
  align: 'start',
  order: 'forward',
  display: 'both',
  vertical: 'rotated',
  stripSide: 'auto',
  thickness: 36,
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
export function thickness(a: Area, m: Metrics) {
  const { style, thickness } = a.control
  const desired = style?.strip ?? (thickness === defaultControl.thickness ? m.strip : thickness)
  return Math.max(desired, (style?.notchDepth ?? m.depth ?? 0) + (m.gap ?? 0))
}
function along(a: Area, m: Metrics) {
  const style = a.control.style
  if (!style) return m.along
  const gap = Math.ceil((m.gap ?? 4) / 2)
  const corner = m.cornerSize ?? 9,
    hit = m.cornerHit ?? 15,
    radius = m.radius ?? 10
  const delta =
    Math.max((style.corner ?? corner) + gap, style.cornerHit ?? hit) - Math.max(corner + gap, hit)
  return Math.max(1, m.along + 2 * (delta + (style.notchRadius ?? radius) - radius))
}
export const minimum = (a: Area, axis: Axis, m: Metrics) => {
  if (axisOf(sideOf(a)) !== axis) return along(a, m)
  return thickness(a, m) + (a.collapsed ? 0 : 1)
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
  return {
    id,
    rect,
    content: null,
    pins: [],
    control: { ...defaultControl, ...structuredClone(control) },
  }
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
        positive(c.thickness) &&
        (c.style === undefined ||
          (c.style &&
            typeof c.style === 'object' &&
            !Array.isArray(c.style) &&
            Object.entries(c.style).every(([key, value]) => {
              if (key === 'cornerStyle') return value === 'folded' || value === 'filled'
              if (key === 'cornerColor')
                return (
                  Array.isArray(value) &&
                  value.length === 4 &&
                  [0, 1, 2, 3].every(
                    (i) => Number.isFinite(value[i]) && value[i] >= 0 && value[i] <= (i === 3 ? 1 : 255),
                  )
                )
              const name = key as LocalSize
              return (
                localSizes.includes(name) &&
                typeof value === 'number' &&
                Number.isSafeInteger(value) &&
                value >= localBounds[name][0] &&
                value <= localBounds[name][1]
              )
            }))),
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
          (a.collapsed.edge === undefined ||
            (sides.includes(a.collapsed.edge) &&
              axisOf(a.collapsed.edge) === axisOf(a.collapsed.side))) &&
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
