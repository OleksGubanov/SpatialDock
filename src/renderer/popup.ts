import { positionPanel } from './customize.js'
import { translate } from './locale.js'
import { sections } from './sections.js'
import { type Area, type ControllerPositions, type Mode } from '../core/index.js'
import { type IconName } from '../themes/index.js'
import { button, el, px, type Context } from './controls.js'

export class Popup {
  readonly node: HTMLElement
  private events: AbortController
  constructor(
    private c: Context,
    private anchor: HTMLElement,
    private a: Area,
    mode: Mode | null,
    private action: (key: string, value?: string) => void,
    private done: () => void,
    private enabled: (name: string) => boolean,
    private setPositions: (value: ControllerPositions) => void,
  ) {
    const doc = c.doc
    this.events = new doc.defaultView!.AbortController()
    const signal = this.events.signal
    this.node = el(doc, 'div', 'sd-popup')
    const menu = anchor.dataset.action === 'menu'
    this.node.lang = c.locale
    this.node.dataset.sdTheme = c.theme
    this.node.setAttribute('role', 'dialog')
    this.node.setAttribute('aria-label', anchor.title)
    anchor.setAttribute('aria-expanded', 'true')
    doc.body.append(this.node)
    if (menu) this.commands(mode)
    else this.palette(anchor.dataset.action === 'pins')
    this.position()
    doc.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.node.contains(e.target as Node)) {
          if (this.anchor.contains(e.target as Node)) {
            e.preventDefault()
            e.stopPropagation()
            // Let the matching click toggle this popup instead of reopening it.
            return
          }
          this.close(false)
        }
      },
      { capture: true, signal },
    )
    doc.addEventListener('keydown', (e) => this.key(e), { capture: true, signal })
    doc.addEventListener(
      'focusin',
      (e) => {
        if (!this.node.contains(e.target as Node)) this.close(false)
      },
      { signal },
    )
    doc.defaultView!.addEventListener('resize', () => this.position(), { signal })
    doc.addEventListener('scroll', () => this.position(), { signal, capture: true })
    this.node.querySelector<HTMLElement>('input,button:enabled')?.focus({ preventScroll: true })
  }
  get ownerId() {
    return this.a.id
  }
  close(restore = true) {
    if (this.events.signal.aborted) return
    this.events.abort()
    this.anchor.setAttribute('aria-expanded', 'false')
    this.node.remove()
    this.done()
    if (restore) this.anchor.focus({ preventScroll: true })
  }
  reanchor(frame?: HTMLElement) {
    const button = frame?.querySelector<HTMLElement>(
      ':scope > .sd-notch [data-action="' + this.anchor.dataset.action + '"]',
    )
    if (!button && this.anchor.dataset.action === 'pins') {
      // Removing the last overflowing pin replaces the trigger with the selector.
      const fallback = frame?.querySelector<HTMLElement>(':scope > .sd-notch [data-action=selector]')
      if (fallback) {
        this.anchor = fallback
        fallback.setAttribute('aria-expanded', 'true')
        return
      }
    }
    if (!button) return this.close(false)
    this.anchor = button
    button.setAttribute('aria-expanded', 'true')
    if (this.node.classList.contains('sd-menu')) this.position()
  }
  private position() {
    const win = this.c.doc.defaultView!,
      r = this.anchor.getBoundingClientRect()
    const w = this.node.offsetWidth,
      h = this.node.offsetHeight
    const x = Math.max(6, Math.min(r.left, win.innerWidth - w - 6))
    const y =
      r.bottom + 5 + h <= win.innerHeight - 6
        ? r.bottom + 5
        : r.top > h + 11
          ? r.top - h - 5
          : Math.min(win.innerHeight - h - 6, r.bottom + 5)
    Object.assign(this.node.style, { left: px(x), top: px(Math.max(6, y)) })
  }
  private key(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.close()
      return
    }
    if (this.c.doc.activeElement?.closest('.sd-style')) return
    const items = [...this.node.querySelectorAll<HTMLElement>('.sd-item:enabled:not(.sd-style *)')]
    const idx = items.indexOf(this.c.doc.activeElement as HTMLElement)
    if (idx >= 0 && (e.key === 'Insert' || (e.shiftKey && e.key === 'F10'))) {
      e.preventDefault()
      items[idx].parentElement?.querySelector<HTMLButtonElement>('[data-action=pin]')?.click()
      return
    }
    if (idx === -1 && this.c.doc.activeElement?.tagName !== 'INPUT') return
    if (!items.length || (idx === -1 && !['ArrowUp', 'ArrowDown'].includes(e.key))) return
    if (idx >= 0 && e.key.startsWith('Arrow') && this.node.querySelector('.sd-sections')) {
      const origin = items[idx].getBoundingClientRect()
      const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      const distance = (item: HTMLElement) => {
        const r = item.getBoundingClientRect()
        const x = r.left - origin.left + (r.width - origin.width) / 2,
          y = r.top - origin.top
        const forward = x * dx + y * dy
        return forward <= 0 ? Infinity : forward + 3 * Math.abs(x * dy - y * dx)
      }
      const next = items
        .filter((b) => Number.isFinite(distance(b)))
        .sort((a, b) => distance(a) - distance(b))[0]
      e.preventDefault()
      e.stopPropagation()
      ;(next ?? items[(idx + dx + dy + items.length) % items.length]).focus()
      return
    }
    const columns = Math.max(1, items.filter((b) => b.offsetTop === items[0].offsetTop).length)
    const next: Record<string, number> = {
      ArrowDown: idx === -1 ? 0 : idx + columns,
      ArrowUp: idx === -1 ? -1 : idx - columns,
      ArrowLeft: idx - 1,
      ArrowRight: idx + 1,
      Home: 0,
      End: items.length - 1,
    }
    if (Object.hasOwn(next, e.key)) {
      e.preventDefault()
      e.stopPropagation()
      items[(next[e.key] + items.length) % items.length].focus()
    }
  }
  private commands(mode: Mode | null) {
    this.node.classList.add('sd-menu')
    const actions = el(this.c.doc, 'div', 'sd-actions')
    const t = (s: string) => translate(this.c.locale, s)
    const editors = el(this.c.doc, 'div', 'sd-editors')
    editors.append(el(this.c.doc, 'div', 'sd-group', t('Редакторы')))
    const all = button(this.c, 'selector', t('Все редакторы'), 'empty')
    all.className = 'sd-item'
    all.append(el(this.c.doc, 'span', '', all.title))
    all.disabled = !!this.a.child || !this.c.registry.size || !this.enabled('selector')
    all.onclick = () => {
      this.node.replaceChildren()
      this.node.classList.remove('sd-menu')
      this.palette(false)
      this.position()
      this.node.querySelector<HTMLElement>('input,button:enabled')?.focus()
    }
    editors.append(
      all,
      el(this.c.doc, 'div', 'sd-sep'),
      el(this.c.doc, 'div', 'sd-group', t('Закреплённые')),
    )
    if (!this.a.pins.length)
      editors.append(el(this.c.doc, 'div', 'sd-empty', t('Нет закреплённых редакторов')))
    for (const id of this.a.pins) {
      const item = this.c.registry.get(id)
      const b = button(this.c, 'select', item?.name ?? id, 'empty', item?.icon)
      b.dataset.content = id
      b.className = 'sd-item'
      b.append(el(this.c.doc, 'span', '', b.title))
      b.disabled = !!this.a.child || !this.enabled('replaceContentReference')
      b.setAttribute('aria-current', String(this.a.content === id))
      b.onclick = () => {
        this.close()
        this.action('select', id)
      }
      editors.append(b)
    }
    this.node.append(editors)
    actions.setAttribute('role', 'menu')
    actions.setAttribute('aria-label', t('Действия'))
    actions.append(el(this.c.doc, 'div', 'sd-group', t('Действия')))
    this.node.append(actions)
    const item = (key: string, name: string, symbol: IconName, disabled = false) => {
      name = t(name)
      const b = button(this.c, key, name, symbol)
      b.className = 'sd-item'
      b.setAttribute('role', 'menuitem')
      b.disabled = disabled || !this.enabled(key)
      b.append(el(this.c.doc, 'span', '', name))
      b.onclick = () => {
        this.close()
        this.action(key, key === 'collapse' ? 'horizontal' : undefined)
      }
      actions.append(b)
    }
    const sep = () => actions.append(el(this.c.doc, 'div', 'sd-sep'))
    const locked = !!mode || !!this.a.collapsed
    item('vertical', 'Разделить вертикально', 'vertical', locked)
    item('horizontal', 'Разделить горизонтально', 'horizontal', locked)
    sep()
    if (this.a.collapsed) item('collapse', 'Развернуть док', 'restore', !!mode)
    else {
      item('collapseVertical', 'Свернуть вертикально', 'collapse', !!mode)
      item('collapse', 'Свернуть горизонтально', 'collapse', !!mode)
    }
    sep()
    item('maximize', mode ? 'Вернуть раскладку' : 'Увеличить зону', mode ? 'unmaximize' : 'maximize')
    item('focus', 'Сфокусироваться на зоне', 'focus')
    sep()
    item('detach', 'Открепить док', 'detach', !!mode)
    item('copy', 'Создать плавающую копию', 'copy', !!mode)
    item('newWindow', 'Открыть в новом окне', 'empty', !!mode)
    sep()
    item('close', 'Закрыть док', 'close', !!mode)
    const panel = el(this.c.doc, 'div', 'sd-style')
    panel.append(el(this.c.doc, 'div', 'sd-group', t('Контроллер')))
    const positions = positionPanel(
      this.c.doc,
      () => this.a.positions ?? {},
      this.setPositions,
      this.c.locale,
      this.c.positions ?? {},
      this.a.control,
    )
    if (!this.enabled('positions')) {
      positions.inert = true
      for (const b of positions.querySelectorAll('button')) b.disabled = true
    }
    panel.append(positions)
    this.node.append(panel)
  }
  private palette(onlyPins: boolean) {
    const { doc, registry, palette: p } = this.c
    const custom = !onlyPins && p.categories !== false && !!p.sections?.length
    const width = onlyPins ? 290 : (p.width ?? (custom ? 730 : 450))
    this.node.style.width = px(width)
    if (p.iconSize) this.node.style.setProperty('--sd-icon-size', px(p.iconSize))
    const search = el(doc, 'input', '')
    search.placeholder = translate(this.c.locale, 'Поиск')
    search.setAttribute('aria-label', translate(this.c.locale, 'Поиск содержимого'))
    const grid = el(doc, 'div', 'sd-options')
    const columns =
      p.layout === 'list' || onlyPins
        ? 1
        : p.layout === 'columns'
          ? 2
          : Math.max(1, Math.floor(Math.min(doc.defaultView!.innerWidth - 22, width) / 190))
    grid.style.gridTemplateColumns = 'repeat(' + columns + ',minmax(0,1fr))'
    if (p.search !== false) this.node.append(search)
    this.node.append(grid)
    const draw = () => {
      grid.replaceChildren()
      const list = onlyPins
        ? this.a.pins.map(
            (id) => registry.get(id) ?? { id, name: id, category: '', icon: undefined, order: 0 },
          )
        : [...registry.values()]
      if (!onlyPins)
        list.sort((a, b) =>
          p.sort === 'name' ? a.name.localeCompare(b.name) : (a.order ?? 0) - (b.order ?? 0),
        )
      const groups = new Map<string, typeof list>()
      for (const item of list) {
        if (!item.name.toLocaleLowerCase().includes(search.value.toLocaleLowerCase())) continue
        const category = onlyPins || p.categories === false ? '' : (item.category ?? '')
        if (!groups.has(category)) groups.set(category, [])
        groups.get(category)!.push(item)
      }
      if (!groups.size)
        grid.append(el(doc, 'div', 'sd-group', translate(this.c.locale, 'Ничего не найдено')))
      const listNames = [...groups.keys()]
      const panels = custom
        ? sections(this.c, grid, listNames, !!search.value.trim())
        : listNames.map((name) => ({ node: grid, name, display: p.display }))
      for (const { name: category, node, display } of panels) {
        const entries = groups.get(category)!
        if (category) node.append(el(doc, 'div', 'sd-group', category))
        for (const item of entries) {
          const wrap = el(doc, 'div', 'sd-entry')
          const b = button(this.c, 'select', item.name, 'empty', item.icon)
          b.className = 'sd-item'
          b.dataset.content = item.id
          if (p.padding !== undefined) b.style.padding = px(p.padding)
          if (display === 'text') b.replaceChildren()
          if (display !== 'icon') b.append(el(doc, 'span', '', item.name))
          b.setAttribute('aria-current', String(this.a.content === item.id))
          b.onclick = () => {
            this.close()
            this.action('select', item.id)
          }
          const pinned = this.a.pins.includes(item.id)
          const pin = button(
            this.c,
            'pin',
            (pinned
              ? translate(this.c.locale, 'Снять закрепление ')
              : translate(this.c.locale, 'Закрепить ')) + item.name,
            'pin',
          )
          pin.disabled = !this.enabled('pin')
          b.disabled = !this.enabled('replaceContentReference')
          pin.setAttribute('aria-pressed', String(pinned))
          const toggle = () => {
            if (pin.disabled) return
            this.action('pin', item.id)
            const active = this.a.pins.includes(item.id)
            pin.setAttribute('aria-pressed', String(active))
            pin.title =
              (active
                ? translate(this.c.locale, 'Снять закрепление ')
                : translate(this.c.locale, 'Закрепить ')) + item.name
            pin.setAttribute('aria-label', pin.title)
          }
          wrap.onmousedown = (e) => {
            if (e.button === 2 || pin.contains(e.target as Node)) e.preventDefault()
          }
          wrap.oncontextmenu = (e) => {
            e.preventDefault()
            toggle()
          }
          pin.onclick = toggle
          wrap.append(b, pin)
          node.append(wrap)
        }
      }
      this.position()
    }
    if (custom) doc.defaultView!.addEventListener('resize', draw, { signal: this.events.signal })
    search.oninput = draw
    draw()
  }
}
