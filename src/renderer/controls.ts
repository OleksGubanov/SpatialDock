import {
  horizontal,
  sideOf,
  type Area,
  type Mode,
  type Side,
  type ControllerPositions,
} from '../core/index.js'
import { type Appearance, icon, type IconName, type IconFactory } from '../themes/index.js'
export interface Content {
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
    hit = Math.max(read('hit', 22), iconSize + 4),
    gap = read('gap', 4),
    padding = read('padding', 5),
    radius = Math.min(read('radius', 10), Math.max(10, Math.floor(read('notch-depth', 32) / 2)))
  const cornerSize = read('corner-size', 9),
    cornerHit = read('corner-hit-size', 15)
  const corner = cornerHit,
    space = read('control-gap', 2),
    border = read('border-width', 1)
  const depth = Math.max(hit + 4, read('notch-depth', 32)),
    shoulder = radius + padding
  const interactive = hit + gap + 2 * Math.max(2, padding)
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
    shoulder,
    frameRadius: read('dock-radius', 3),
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

// Only the silhouette changes basis. Controls, icons and menu stay in screen coordinates.
function shape(c: Context, side: Side, length: number, depth: number, r: number) {
  const svg = c.doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.classList.add('sd-path')
  const path = c.doc.createElementNS(svg.namespaceURI, 'path')
  const flip = side === 'bottom' || side === 'right'
  const pt = (x: number, y: number) => {
    const d = flip ? depth - y : y
    return horizontal(side) ? x + ' ' + d : d + ' ' + x
  }
  const update = (length: number) => {
    const p = (x: number, y: number) => pt(length - x, y)
    const t = depth - 0.5
    path.setAttribute(
      'd',
      [
        'M' + pt(0, 0.5),
        'C' + pt(r, 0.5) + ' ' + pt(r * 0.42, t) + ' ' + pt(r * 1.5, t),
        'L' + p(r * 1.5, t),
        'C' + p(r * 0.42, t) + ' ' + p(r, 0.5) + ' ' + p(0, 0.5),
      ].join(' '),
    )
  }
  update(length)
  svg.append(path)
  return { svg, update }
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
  const folded = !!a.collapsed && !mode
  const key = folded ? 'collapsed' : 'expanded'
  const pref = a.positions?.[key] ?? c.positions?.[key] ?? a.control
  let side = folded ? sideOf(a) : pref.side
  const available = (k: Side) => (horizontal(k) ? width : height)
  const basic = 2 * m.corner + 2 * m.shoulder + 3 * m.hit + 2 * m.space + 12
  const alternate = horizontal(side)
    ? pref.align === 'end'
      ? 'right'
      : 'left'
    : pref.align === 'end'
      ? 'bottom'
      : 'top'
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
  const { align } = pref
  const { order, display } = a.control
  const orientation = c.vertical
  const host = el(c.doc, 'div', 'sd-notch')
  host.dataset.vertical = String(vertical)
  host.dataset.side = side
  const row = el(c.doc, 'div', 'sd-controls')
  row.setAttribute('role', 'group')
  row.setAttribute('aria-label', 'Управление доком ' + a.id)
  const current = a.content ? c.registry.get(a.content) : undefined
  const name =
    current?.name ??
    a.content ??
    'Док ' + (/^[a-f0-9]{8}-/.test(a.id) ? a.id.slice(0, 4).toUpperCase() : a.id)
  const grip = button(c, 'grip', 'Перенести док', 'grip')
  grip.disabled = !!mode
  const selector = button(c, 'selector', name, 'empty', current?.icon)
  selector.disabled = !c.registry.size || !!a.child
  selector.setAttribute('aria-haspopup', 'dialog')
  const collapse = button(
    c,
    'collapse',
    folded ? 'Развернуть док' : 'Свернуть док',
    folded ? 'restore' : 'collapse',
  )
  collapse.disabled = !!mode
  collapse.setAttribute('aria-expanded', String(!folded))
  const menu = button(c, 'menu', 'Команды дока', 'more')
  menu.setAttribute('aria-haspopup', 'dialog')
  const { hit, space, corner, shoulder, border } = m
  const limit = (vertical ? height : width) - corner * 2 - shoulder * 2
  const extent = available(side)
  const minor = vertical ? width : height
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
        : extent >= 2 * corner + 2 * hit + space + 4 + buffer(1)
          ? 'minimal'
          : 'unified'
  host.dataset.density = density
  if (density === 'minimal' || density === 'unified') {
    const one = density === 'unified'
    if (one) {
      menu.dataset.unified = ''
      menu.title = name
      menu.setAttribute('aria-label', name + ' · Команды дока')
      menu.oncontextmenu = (e) => {
        e.preventDefault()
        menu.click()
      }
    }
    row.append(...(one ? [menu] : order === 'reverse' ? [menu, grip] : [grip, menu]))
    const length = one ? hit + 4 : 2 * hit + space + 4
    const depth = Math.min(minor, m.depth)
    const pad = Math.min(corner, (extent - length) / 2)
    const at = align === 'start' ? pad : align === 'end' ? extent - length - pad : (extent - length) / 2
    if (vertical) box(host, side === 'left' ? 0 : width - depth, at, depth, length)
    else box(host, at, side === 'top' ? 0 : height - depth, length, depth)
    host.append(shape(c, side, length, depth, 1).svg, row)
    return { host, side, depth, reusable: Infinity }
  }
  const show = c.showCollapse && room >= 4 * hit + 3 * space
  const fixed = show ? 4 : 3
  const capacity = limit - fixed * hit - (fixed - 1) * space - 12
  const pinCount = Math.max(0, Math.min(a.pins.length, Math.floor(capacity / (hit + space))))
  const hidden = pinCount < a.pins.length
  const textRoom = capacity - pinCount * (hit + space)
  const sideways = vertical && orientation === 'horizontal'
  let depth = Math.min(minor, m.depth)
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
    ? Math.min(155, width - 2 * border - 40 - (textOnly ? 0 : hit) - 12)
    : Math.min(160, textRoom + (textOnly ? hit - 4 : 0))
  const text =
    display === 'icon' || (vertical && orientation === 'icon') || maxText < 30 || (folded && sideways)
      ? 0
      : Math.min(natural, maxText)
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
    depth = Math.min(width, Math.max(depth, selSize + 2 * m.padding))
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
    const overflow = button(c, 'pins', 'Все закрепления', 'pins')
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
  const outline = shape(c, side, length, depth, m.radius)
  host.append(outline.svg, row)
  // With all pins and the full title visible, an aligned controller can
  // keep its DOM until the available length falls below this threshold.
  const full =
    display === 'icon' || (vertical && orientation === 'icon') || text === Math.min(natural, 160)
  if (side === 'top' && align === 'start' && text && !hidden) {
    const title = selector.querySelector<HTMLElement>('.sd-title')!
    const base = length - text
    let last = text
    const resizeTitle = (width: number) => {
      const next = Math.min(160, natural!, width - 2 * corner - base)
      if (last === next) return
      last = next
      title.style.width = px(next)
      selector.style.width = px(selSize + next - text)
      host.style.width = px(base + next)
      outline.update(base + next)
    }
    return { host, side, depth, reusable: base + 2 * corner + 30, resizeTitle }
  }
  const reusable =
    !sideways && !hidden && full && density === 'full' && side === 'top' ? length + corner * 2 : Infinity
  return { host, side, depth, reusable }
}
