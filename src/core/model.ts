export const sides = ['left', 'right', 'top', 'bottom'] as const
export type Side = (typeof sides)[number]
export type Algorithm = 'proportional' | 'sequential'
export type Axis = 'x' | 'y'
export type Rect = Record<Side, number>
export interface Control {
  side: Side
  align: 'start' | 'center' | 'end'
  order: 'forward' | 'reverse'
  display: 'icon' | 'text' | 'both'
}
export interface DockRules {
  lock?: 'none' | 'width' | 'height' | 'both'
  minWidth?: number
  minHeight?: number
  capabilities?: Partial<Record<'close' | 'move' | 'split' | 'collapse' | 'resize', boolean>>
}
export type ControllerPosition = Pick<Control, 'side' | 'align'>
export interface ControllerPositions {
  expanded?: ControllerPosition
  collapsed?: ControllerPosition
  expandedAlternate?: ControllerPosition
  collapsedAlternate?: ControllerPosition
}
export type PositionState = 'expanded' | 'collapsed'
export function validPositions(p: ControllerPositions) {
  return (
    p &&
    typeof p === 'object' &&
    !Array.isArray(p) &&
    Object.entries(p).every(
      ([k, v]) =>
        ['expanded', 'collapsed', 'expandedAlternate', 'collapsedAlternate'].includes(k) &&
        validPosition(v),
    ) &&
    (['expanded', 'collapsed'] as const).every((key) => {
      const alt = p[`${key}Alternate`]
      return !alt || (!!p[key] && horizontal(alt.side) !== horizontal(p[key]!.side))
    })
  )
}
// A legacy position is the primary orientation. The second choice is optional.
export function orientedPosition(
  p: ControllerPositions | undefined,
  key: PositionState,
  vertical: boolean,
) {
  const first = p?.[key]
  return first && horizontal(first.side) !== vertical ? first : p?.[`${key}Alternate`]
}
export function setPosition(
  p: ControllerPositions,
  key: PositionState,
  vertical: boolean,
  value?: ControllerPosition,
) {
  ensure(!value || horizontal(value.side) !== vertical, 'Некорректная позиция')
  const next = { ...p }
  const other = orientedPosition(p, key, !vertical)
  const alt = `${key}Alternate` as const
  delete next[key]
  delete next[alt]
  if (value) next[key] = value
  if (other) next[value ? alt : key] = other
  ensure(validPositions(next), 'Некорректная позиция контроллера')
  return next
}
export function validPosition(p: ControllerPosition) {
  return !!p && sides.includes(p.side) && ['start', 'center', 'end'].includes(p.align)
}
export interface Area {
  positions?: ControllerPositions
  rules?: DockRules
  id: string
  rect: Rect
  control: Control
  content: string | null
  pins: string[]
  collapsed?: {
    side: Side
    ratio: number
    edge?: Side
    reflow?: { id: string; before: Rect; after: Rect }[]
  }
  child?: Layout
}
export interface Layout {
  version: 2
  width: number
  height: number
  areas: Area[]
}
export interface Metrics {
  interactive?: number
  along: number
  across: number
  strip: number
  snap: number
  collapseSnapThreshold?: number
  gap?: number
  depth?: number
  cornerSize?: number
  cornerHit?: number
  radius?: number
}
export const defaults: Metrics = { along: 37, across: 64, strip: 36, snap: 7, collapseSnapThreshold: 16 }
export const defaultControl: Control = {
  side: 'top',
  align: 'start',
  order: 'forward',
  display: 'both',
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
export function thickness(_a: Area, m: Metrics) {
  return Math.max(m.interactive ?? 0, m.strip, (m.depth ?? 0) + (m.gap ?? 0))
}
export function sizeLocked(a: Area, axis: Axis) {
  const lock = a.rules?.lock
  return !a.collapsed && (lock === 'both' || lock === (axis === 'x' ? 'width' : 'height'))
}
export const minimum = (a: Area, axis: Axis, m: Metrics) => {
  const base = a.collapsed
    ? axisOf(a.collapsed.side) === axis
      ? thickness(a, m)
      : (m.interactive ?? m.along)
    : m.interactive !== undefined
      ? m.interactive
      : axisOf(sideOf(a)) !== axis
        ? m.along
        : thickness(a, m) + 1
  const requested = axis === 'x' ? a.rules?.minWidth : a.rules?.minHeight
  return a.collapsed ? base : Math.max(base, requested ?? 0)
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
    version: 2,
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
      s.version === 2 &&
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
        ['start', 'center', 'end'].includes(c.align) &&
        ['forward', 'reverse'].includes(c.order) &&
        ['icon', 'text', 'both'].includes(c.display) &&
        Object.keys(c).every((k) => Object.hasOwn(defaultControl, k)),
      'Повреждены настройки дока',
    )
    ensure(
      (a.content === null || validId(a.content)) &&
        Array.isArray(a.pins) &&
        a.pins.every(validId) &&
        new Set(a.pins).size === a.pins.length,
      'Некорректная ссылка содержимого',
    )
    if (a.positions !== undefined)
      ensure(validPositions(a.positions), 'Некорректная позиция контроллера')
    if (a.rules !== undefined) {
      const r = a.rules
      ensure(
        r &&
          typeof r === 'object' &&
          !Array.isArray(r) &&
          Object.keys(r).every((k) => ['lock', 'minWidth', 'minHeight', 'capabilities'].includes(k)),
        'Некорректные ограничения',
      )
      for (const n of [r.minWidth, r.minHeight])
        ensure(n === undefined || n === 0 || positive(n), 'Некорректный минимум')
      ensure(
        r.lock === undefined || ['none', 'width', 'height', 'both'].includes(r.lock),
        'Некорректная фиксация',
      )
      const c = r.capabilities
      ensure(
        c === undefined ||
          (c &&
            typeof c === 'object' &&
            !Array.isArray(c) &&
            Object.entries(c).every(
              ([k, v]) =>
                ['close', 'move', 'split', 'collapse', 'resize'].includes(k) && typeof v === 'boolean',
            )),
        'Некорректные разрешения',
      )
    }
    if (a.collapsed !== undefined)
      ensure(
        a.collapsed &&
          sides.includes(a.collapsed.side) &&
          (a.collapsed.edge === undefined ||
            (sides.includes(a.collapsed.edge) &&
              axisOf(a.collapsed.edge) === axisOf(a.collapsed.side))) &&
          (a.collapsed.reflow === undefined ||
            (Array.isArray(a.collapsed.reflow) &&
              a.collapsed.reflow.every(
                (entry) =>
                  validId(entry?.id) &&
                  sides.every(
                    (k) =>
                      Number.isSafeInteger(entry.before?.[k]) && Number.isSafeInteger(entry.after?.[k]),
                  ),
              ))) &&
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
        ensure(
          span(r, axis) >= minimum(a, axis, m),
          'Док ' +
            a.id +
            ' требует минимум ' +
            minimum(a, axis, m) +
            ' px по ' +
            (axis === 'x' ? 'ширине' : 'высоте'),
        )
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
