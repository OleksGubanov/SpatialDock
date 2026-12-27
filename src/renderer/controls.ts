import { translate } from './locale.js'
import {
  horizontal,
  sideOf,
  type Area,
  type Mode,
  type Side,
  type ControllerPositions,
  type Control,
  orientedPosition,
} from '../core/index.js'
import { type Appearance, icon, type IconName, type IconFactory } from '../themes/index.js'
export interface Content {
  /** Opt in to drawing beside the controller using ContentGeometry. */
  fullArea?: boolean
  id: string
  name: string
  icon?: IconFactory
  category?: string
  order?: number
  create: (ctx: { doc: Document; areaId: string; instanceId: string }) => HTMLElement
  prepareTransfer?: (ctx: {
    node: HTMLElement
    areaId: string
    instanceId: string
    from: Document
    to: Document
  }) => false | void | { commit(): void; rollback(): void }
  dispose?: (node: HTMLElement) => void
}
export interface PaletteSection {
  category: string
  row?: number
  column?: number
  rowSpan?: number
  columnSpan?: number
  weight?: number
  minWidth?: number
  preferredWidth?: number
  order?: number
  display?: 'icon' | 'text' | 'both'
}
export interface Palette {
  sections?: readonly PaletteSection[]
  display?: 'icon' | 'text' | 'both'
  layout?: 'list' | 'columns' | 'auto'
  categories?: boolean
  sort?: 'name' | 'order'
  search?: boolean
  width?: number
  iconSize?: number
  padding?: number
}
export interface Context {
  locale: import('./locale.js').Locale
  style: Partial<Pick<Control, 'display' | 'order'>>
  positions?: ControllerPositions
  vertical: NonNullable<Appearance['vertical']>
  showCollapse: boolean
  doc: Document
  icons: Partial<Record<IconName, IconFactory>>
  widths: Map<string, number>
  registry: Map<string, Content>
  palette: Palette
  theme: 'light' | 'dark'
}
export const el = <T extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: T,
  cls: string,
  label?: string,
) => {
  const e = doc.createElement(tag)
  e.className = cls
  if (label !== undefined) e.textContent = label
  return e
}
export function glyph(c: Context, name: IconName, factory?: IconFactory) {
  const wrap = el(c.doc, 'span', 'sd-icon')
  wrap.setAttribute('aria-hidden', 'true')
  try {
    wrap.append((factory ?? c.icons[name])?.(c.doc) ?? icon(name, c.doc))
  } catch {
    wrap.append(icon(name, c.doc))
  }
  return wrap
}
export function button(
  c: Context,
  action: string,
  label: string,
  symbol: IconName,
  factory?: IconFactory,
) {
  const e = el(c.doc, 'button', 'sd-btn')
  e.type = 'button'
  e.dataset.action = action
  e.title = label
  e.setAttribute('aria-label', label)
  e.append(glyph(c, symbol, factory))
  return e
}
export function measure(root: HTMLElement) {
  const css = root.ownerDocument.defaultView!.getComputedStyle(root)
  function read(name: string, fallback: number) {
    const n = parseFloat(css.getPropertyValue('--sd-' + name))
    return Number.isFinite(n) ? Math.round(n) : fallback
  }
  const iconSize = read('icon-size', 15),
    hit = Math.max(read('hit', 22), iconSize + 4, read('handle-size', 14) + 4),
    gap = read('gap', 4),
    padding = read('padding', 5),
    angle = Math.max(0, Math.min(45, read('notch-angle', 10)))
  const cornerSize = read('corner-size', 9),
    cornerHit = read('corner-hit-size', 15)
  const corner = cornerHit,
    space = read('control-gap', 2),
    border = read('border-width', 1)
  const depth = Math.max(hit + 4, read('notch-depth', 32)),
    radius = Math.min(Math.max(0, read('radius', 10)), Math.floor(depth / 2)),
    // Reserve the slope up to the inside of the button padding.
    shoulder =
      padding +
      Math.round(
        Math.max(
          radius,
          Math.max(0, depth - padding) * Math.tan((angle * Math.PI) / 180) +
            radius * Math.tan(((90 - angle) * Math.PI) / 360),
        ),
      )
  const frameRadius = Math.max(0, read('dock-radius', 3))
  const interactive =
    gap + Math.max(2 * frameRadius, read('interactive-minimum', 32), hit + 2 * Math.max(2, padding))
  const strip = Math.max(interactive, depth + gap, read('collapsed-thickness', 36))
  const along = interactive
  const across = Math.max(64, depth + gap + 2 * border + 16)
  return {
    hit,
    interactive,
    iconSize,
    cornerGap: read('corner-clearance', 0),
    cornerRadius: read('corner-rounding', 0),
    edgeHit: read('edge-hit-size', 8),
    gap,
    padding,
    radius,
    corner,
    cornerSize,
    cornerHit,
    space,
    border,
    depth,
    angle,
    shoulder,
    frameRadius,
    strip,
    along,
    across,
  }
}
export type Sizing = ReturnType<typeof measure>
export const px = (n: number) => n + 'px'
export function box(e: HTMLElement, x: number, y: number, w: number, h: number) {
  Object.assign(e.style, { left: px(x), top: px(y), width: px(w), height: px(h) })
}

// The inner arc reaches furthest into the row at its bottom corner.
// Measure the inside of the stroke there, in the same coordinates as shape().
function clearance(m: Sizing, depth: number, compact: boolean) {
  const h = depth - m.border
  const run = Math.min(h * Math.tan((m.angle * Math.PI) / 180), compact ? 2 : m.shoulder)
  const angle = Math.atan2(run, h)
  const radius = Math.min(m.radius, h / 2)
  const tangent = radius * Math.tan(Math.PI / 4 - angle / 2)
  const stroke = m.border / 2
  const y = (depth + m.hit) / 2 - stroke
  const dy = y - (h - radius)
  const inner = Math.max(0, radius - stroke)
  const x =
    dy > inner * Math.sin(angle)
      ? run + 2 * tangent - Math.sqrt(Math.max(0, inner * inner - dy * dy))
      : tangent + y * Math.tan(angle) + stroke / Math.cos(angle)
  return Math.max(compact ? m.padding : m.shoulder, Math.ceil(stroke + x))
}

// Draw one half in top-edge coordinates, then reflect it. A fixed radius
// needs different tangent distances at an inside and an outside shoulder.
function shape(
  c: Context,
  side: Side,
  length: number,
  depth: number,
  m: Sizing,
  compact = false,
  one = false,
) {
  const svg = c.doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.classList.add('sd-path')
  const path = c.doc.createElementNS(svg.namespaceURI, 'path')
  const flip = side === 'bottom' || side === 'right'
  const pt = (x: number, y: number) => {
    const d = flip ? depth - y : y
    return horizontal(side) ? x + ' ' + d : d + ' ' + x
  }
  const mirror = (x: number, y: number) => pt(length - x, y)
  const inset = Math.min(m.border / 2, Math.min(length, depth) / 4)
  const h = depth - 2 * inset
  const half = length / 2 - inset
  // Leave room for the hit targets on very short controllers.
  const run = Math.min(
    h * Math.tan((m.angle * Math.PI) / 180),
    compact ? (one ? Math.max(0, (length - m.hit) / 2) : 2) : m.shoulder,
    half / 2,
  )
  const draw = (closed: boolean) => {
    const skew = one && !closed ? 0 : run
    const angle = Math.atan2(skew, h)
    const k = Math.tan(Math.PI / 4 - angle / 2)
    const detached = closed || one
    const r = Math.min(
      m.radius,
      h / 2,
      detached ? Math.min(half * k, (half - skew) / k) : (half - skew) / (2 * k),
    )
    const lower = r * k
    const upper = detached ? r / k : lower
    const x = inset + (detached ? 0 : upper)
    const y = depth - inset
    const base = x + skew
    const turn = side === 'top' || side === 'right' ? 0 : 1
    const arc = (to: string, reverse = false) =>
      r ? 'A' + r + ' ' + r + ' 0 0 ' + (reverse ? 1 - turn : turn) + ' ' + to : 'L' + to
    const tx = x + upper * Math.sin(angle),
      ty = inset + upper * Math.cos(angle)
    const bx = base - lower * Math.sin(angle),
      by = y - lower * Math.cos(angle)
    const end = x + (detached ? upper : -upper)
    return [
      'M' + pt(end, inset),
      arc(pt(tx, ty), !detached),
      'L' + pt(bx, by),
      arc(pt(base + lower, y)),
      'L' + mirror(base + lower, y),
      arc(mirror(bx, by)),
      'L' + mirror(tx, ty),
      arc(mirror(end, inset), !detached),
      detached ? 'Z' : '',
    ]
      .join(' ')
      .trim()
  }
  path.setAttribute('d', draw(false))
  svg.dataset.detached = draw(true)
  svg.append(path)
  return svg
}
export function notch(
  c: Context,
  a: Area,
  mode: Mode | null,
  frame: HTMLElement,
  width: number,
  height: number,
  m: Sizing,
  last?: DOMStringMap,
) {
  const t = (s: string) => translate(c.locale, s)
  const folded = !!a.collapsed && !mode
  const key = folded ? 'collapsed' : 'expanded'
  const pref = a.positions?.[key] ?? c.positions?.[key] ?? a.control
  let side = folded ? sideOf(a) : pref.side
  const available = (k: Side) => (horizontal(k) ? width : height)
  // A heavy frame must leave a complete button inside the controller.
  const border = Math.max(
    0,
    Math.min(m.border, Math.floor((Math.min(width, height, m.depth) - m.hit) / 2)),
  )
  m = { ...m, border }
  const basic = 2 * m.corner + 2 * clearance(m, m.depth, false) + 3 * m.hit + 2 * m.space + 12
  const choice = (vertical: boolean) =>
    orientedPosition(a.positions, key, vertical) ?? orientedPosition(c.positions, key, vertical)
  const alternate = choice(horizontal(side))?.side ?? (horizontal(side) ? 'left' : 'top')
  const margin = Math.max(2, m.space)
  const rotated = last?.side === alternate
  if (
    !folded &&
    available(side) < basic + (rotated ? margin : 0) &&
    available(alternate) > available(side) + (rotated ? -margin : margin)
  ) {
    side = alternate
  }
  const vertical = !horizontal(side)
  const actual = choice(vertical)
  if (actual) side = actual.side
  const align = actual?.align ?? (horizontal(pref.side) !== vertical ? pref.align : 'start')
  // Legacy per-area order survives round trips but no longer changes the UI.
  const order = c.style.order ?? 'forward'
  const display = c.style.display ?? a.control.display
  const orientation = c.vertical
  const host = el(c.doc, 'div', 'sd-notch')
  host.dataset.vertical = String(vertical)
  host.dataset.side = side
  host.dataset.align = align
  host.style.setProperty('--sd-border-width', px(border))
  const row = el(c.doc, 'div', 'sd-controls')
  row.setAttribute('role', 'group')
  row.setAttribute('aria-label', t('Управление доком ') + a.id)
  const current = a.content ? c.registry.get(a.content) : undefined
  const name =
    current?.name ??
    a.content ??
    t('Док ') + (/^[a-f0-9]{8}-/.test(a.id) ? a.id.slice(0, 4).toUpperCase() : a.id)
  const grip = button(c, 'grip', t('Перенести док'), 'grip')
  grip.disabled = !!mode
  const selector = button(c, 'selector', name, 'empty', current?.icon)
  selector.disabled = !c.registry.size || !!a.child
  selector.setAttribute('aria-haspopup', 'dialog')
  const collapse = button(
    c,
    'collapse',
    folded ? t('Развернуть док') : t('Свернуть док'),
    folded ? 'restore' : 'collapse',
  )
  collapse.disabled = !!mode
  collapse.setAttribute('aria-expanded', String(!folded))
  const menu = button(c, 'menu', t('Команды дока'), 'more')
  menu.setAttribute('aria-haspopup', 'dialog')
  const { hit, space, corner } = m
  const extent = available(side)
  const minor = vertical ? width : height
  let depth = Math.min(minor, m.depth)
  let shoulder = clearance(m, depth, false)
  const pair = 2 * hit + space + 2 * clearance(m, depth, true)
  const limit = extent - corner * 2 - shoulder * 2
  const room = limit - 12
  const fullCount = 3 + Number(c.showCollapse) + a.pins.length
  // Shrink immediately on overflow, grow only after clearing a small margin.
  const previous = ['unified', 'minimal', 'compact', 'full'].indexOf(last?.density ?? 'full')
  const buffer = (rank: number) => (previous < rank ? margin : 0)
  const density =
    room >= fullCount * hit + (fullCount - 1) * space + buffer(3) + (display === 'icon' ? 0 : hit)
      ? 'full'
      : room >= 3 * hit + 2 * space + buffer(2)
        ? 'compact'
        : extent >= 2 * corner + pair + buffer(1)
          ? 'minimal'
          : 'unified'
  host.dataset.density = density
  if (density === 'minimal' || density === 'unified') {
    const one = density === 'unified'
    menu.replaceChildren(glyph(c, 'empty', current?.icon))
    menu.title = name
    menu.setAttribute('aria-label', name + t(' · Команды дока'))
    if (one) {
      menu.dataset.unified = ''
      menu.oncontextmenu = (e) => {
        e.preventDefault()
        menu.click()
      }
    }
    row.append(...(one ? [menu] : order === 'reverse' ? [menu, grip] : [grip, menu]))
    const tile = one && Math.max(extent, minor) <= 2 * hit + 2 * Math.max(2, m.padding)
    if (tile) host.dataset.tile = ''
    const length = one ? Math.min(extent, hit + 2 * Math.max(2, m.padding)) : pair
    const depth = one ? Math.min(minor, length) : Math.min(minor, m.depth)
    if (one) {
      // A circular tile can contain a square glyph only up to its inscribed square.
      const size = Math.min(depth, length)
      const r = Math.min(m.radius, size / 2)
      const inside = size - 2 * border - 2 * Math.max(0, r - border) * (1 - Math.SQRT1_2)
      host.style.setProperty('--sd-icon-size', px(Math.min(m.iconSize, Math.floor(inside))))
    }
    const pad = Math.min(corner, (extent - length) / 2)
    const at =
      tile || align === 'center'
        ? (extent - length) / 2
        : align === 'start'
          ? pad
          : extent - length - pad
    if (tile || pad === (extent - length) / 2) host.dataset.align = 'center'
    const across =
      tile || (one && folded)
        ? (minor - depth) / 2
        : side === 'left' || side === 'top'
          ? 0
          : minor - depth
    if (vertical) box(host, across, at, depth, length)
    else box(host, at, across, length, depth)
    host.append(shape(c, side, length, depth, m, true, one), row)
    return { host, side, depth: tile ? minor : depth, reusable: Infinity }
  }
  const show = c.showCollapse && room >= 4 * hit + 3 * space
  const fixed = show ? 4 : 3
  const capacity = limit - fixed * hit - (fixed - 1) * space - 12
  const pinCount = Math.max(0, Math.min(a.pins.length, Math.floor(capacity / (hit + space))))
  const hidden = pinCount < a.pins.length
  const textRoom = capacity - pinCount * (hit + space)
  const sideways = vertical && orientation === 'horizontal'
  let natural = c.widths.get(name)
  if (natural === undefined) {
    const label = el(c.doc, 'span', 'sd-title', name)
    label.style.cssText =
      'position:absolute;visibility:hidden;font-weight:600;width:max-content;max-width:none'
    frame.append(label)
    natural = label.offsetWidth + 2
    label.remove()
    if (c.widths.size >= 256) c.widths.clear()
    c.widths.set(name, natural)
  }
  const textOnly = display === 'text'
  const maxText = sideways
    ? width - 2 * border - 40 - (textOnly ? 4 : hit) - 12
    : textRoom + (textOnly ? hit - 4 : 0)
  let text =
    display === 'icon' ||
    (vertical && orientation === 'icon') ||
    (folded && sideways) ||
    natural > maxText
      ? 0
      : natural
  if (sideways && text) {
    const wide = Math.max(depth, text + (textOnly ? 4 : hit) + 12 + 2 * Math.max(m.padding, border))
    const wideShoulder = clearance(m, wide, false)
    if (
      wide > minor ||
      (fixed + pinCount) * (hit + space) - space + 2 * (corner + wideShoulder) > extent
    )
      text = 0
    else {
      depth = wide
      shoulder = wideShoulder
    }
  }
  if (text && textOnly) selector.replaceChildren()
  if (text) {
    const title = el(c.doc, 'span', 'sd-title', name)
    title.style.width = px(text)
    if (vertical && !sideways) {
      const wrap = el(c.doc, 'span', 'sd-turned')
      wrap.style.height = px(text)
      const clockwise = orientation === 'clockwise' || (orientation === 'rotated' && side === 'right')
      title.style.transform = 'translate(-50%,-50%) rotate(' + (clockwise ? 90 : -90) + 'deg)'
      wrap.append(title)
      selector.append(wrap)
    } else selector.append(title)
  }
  const caret = glyph(c, 'down')
  caret.classList.add('sd-caret')
  selector.append(caret)
  const selSize = text + (text && textOnly ? 4 : hit) + 12
  if (sideways && text) {
    selector.style.width = px(selSize)
  } else {
    if (vertical) selector.style.flexDirection = 'column'
    selector.style[vertical ? 'height' : 'width'] = px(selSize)
  }
  const pins = a.pins.slice(0, hidden ? Math.max(0, pinCount - 1) : pinCount).map((id) => {
    const item = c.registry.get(id)
    const btn = button(c, 'select', item?.name ?? id, 'empty', item?.icon)
    btn.dataset.content = id
    btn.setAttribute('aria-pressed', String(a.content === id))
    return btn
  })
  if (hidden && pinCount > 0) {
    const overflow = button(c, 'pins', t('Все закрепления'), 'pins')
    overflow.setAttribute('aria-haspopup', 'dialog')
    pins.push(overflow)
  }
  const controls = [grip, selector, ...pins, ...(show ? [collapse] : []), menu]
  if (order === 'reverse') controls.reverse()
  row.append(...controls)
  const length =
    (controls.length - 1) * (hit + space) + (sideways && text ? hit : selSize) + 2 * shoulder
  const offset =
    align === 'start' ? corner : align === 'end' ? extent - corner - length : (extent - length) / 2
  if (vertical) box(host, side === 'left' ? 0 : width - depth, offset, depth, length)
  else box(host, offset, side === 'top' ? 0 : height - depth, length, depth)
  host.append(shape(c, side, length, depth, m), row)
  // With all pins and the full title visible, an aligned controller can
  // keep its DOM until the available length falls below this threshold.
  const full = display === 'icon' || (vertical && orientation === 'icon') || text === natural
  const reusable =
    !sideways && !hidden && full && density === 'full' && side === 'top' ? length + corner * 2 : Infinity
  return { host, side, depth, reusable }
}
