import {
  constrain,
  type PointerOptions,
  type PointerAdapter,
  type PointerConstraint,
} from './pointer.js'
export type { PointerOptions, PointerAdapter, PointerConstraint }
import { activityFor } from './activity.js'
import {
  area,
  DockCore,
  empty,
  horizontal,
  localSizes,
  single,
  sides,
  span,
  type Area,
  type Algorithm,
  type Command,
  type Guard,
  type Layout,
  type Mode,
  type Result,
} from '../core/index.js'
import {
  box,
  button,
  el,
  measure,
  notch,
  px,
  type Content,
  type Context,
  type Palette,
  type Sizing,
} from './controls.js'
import { Gestures, makeId } from './gestures.js'
import { Popup } from './popup.js'
import {
  appearanceRules,
  color,
  sizes,
  type Appearance,
  type IconFactory,
  type IconName,
} from '../themes/index.js'
export type { PaletteSection } from './controls.js'
export type { Content, Palette }
export interface Options {
  algorithm?: Algorithm
  showCollapse?: boolean
  appearance?: Appearance
  cancelKey?: string
  pointerAdapter?: PointerAdapter
  theme?: 'light' | 'dark'
  contents?: Content[]
  palette?: Palette
  icons?: Partial<Record<IconName, IconFactory>>
  beforeRemove?: Guard
  onError?: (reason: string) => void
  onActive?: (id: string | null) => void
  onMode?: (mode: Mode | null) => void
  onWindow?: (win: Window, renderer: DockRenderer) => void
  onSplit?: (source: Area) => string | null
  openWindow?: (w: number, h: number) => Window | null
}
interface Slot {
  node: HTMLElement
  meta: Content
  instanceId: string
}
type Slots = Map<string, Slot>
interface View {
  wrapper: HTMLElement
  frame: HTMLElement
  host: HTMLElement
  slots: Slots
  active?: Slot
  child?: DockRenderer
  nest?: HTMLElement
  off?: () => void
  lastSize?: string
}
function discard(slots: Slots) {
  for (const slot of slots.values()) {
    slot.meta.dispose?.(slot.node)
    slot.node.remove()
  }
  slots.clear()
}
function label(id: string) {
  return /^[a-f0-9]{8}-/.test(id) ? id.slice(0, 4).toUpperCase() : id
}

export class DockRenderer {
  readonly root: HTMLElement
  private readonly plane: HTMLElement
  private readonly c: Context
  private readonly events: AbortController
  private readonly observer: ResizeObserver
  private readonly gestures: Gestures
  private readonly off: () => void
  private readonly unguard?: () => void
  private readonly views = new Map<string, View>()
  private readonly cache = new Map<string, Slots>()
  private readonly windows = new Map<Window, DockRenderer>()
  private readonly inert: HTMLElement[] = []
  private popup?: Popup
  private fitting = false
  private exit?: HTMLButtonElement
  private toast?: HTMLElement
  private timer?: number
  private active: string | null = null
  private readonly activity: ReturnType<typeof activityFor>
  private readonly unwatch: () => void
  private modeKey = ''
  private destroyed = false
  private transferring?: string

  constructor(
    container: HTMLElement,
    readonly core: DockCore,
    private options: Options = {},
    transfer?: { id: string; slots: Slots },
  ) {
    const doc = container.ownerDocument,
      win = doc.defaultView!
    this.c = {
      doc,
      showCollapse: options.showCollapse ?? false,
      theme: options.theme ?? 'dark',
      icons: options.icons ?? {},
      palette: options.palette ?? {},
      registry: new Map(options.contents?.map((item) => [item.id, item])),
    }
    if (transfer) this.cache.set(transfer.id, transfer.slots)
    if (options.algorithm) core.setAlgorithm(options.algorithm)
    this.activity = activityFor(doc)
    this.events = new win.AbortController()
    const signal = this.events.signal
    this.root = el(doc, 'div', 'sd-root')
    this.root.dataset.sdTheme = this.c.theme
    if (options.appearance) this.applyAppearance(options.appearance)
    this.plane = el(doc, 'div', 'sd-plane')
    this.root.append(this.plane)
    container.append(this.root)
    this.gestures = new Gestures(
      this.plane,
      core,
      (cmd) => this.run(cmd).ok,
      signal,
      (s, id) => this.reflow(s, id),
      () => this.options.cancelKey ?? 'Escape',
    )
    this.root.addEventListener('click', (e) => this.click(e), { signal })
    this.unwatch = this.activity.watch(this.root, (id) => this.activate(id))
    doc.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || e.defaultPrevented || !this.root.getClientRects().length) return
        if (this.gestures.cancel()) {
          e.preventDefault()
          return
        }
        if (!this.popup && this.core.mode) {
          e.preventDefault()
          this.run({ type: 'exit' })
        }
      },
      { signal },
    )
    if (options.beforeRemove) this.unguard = core.beforeRemove(options.beforeRemove)
    this.observer = new win.ResizeObserver(() => this.refresh())
    this.observer.observe(this.root)
    this.refresh()
    this.off = core.subscribe(() => this.render())
    this.render()
  }
  get activeId() {
    return this.active
  }
  get theme() {
    return this.c.theme
  }
  private readonly constraints = new Set<ReturnType<typeof constrain>>()
  constrainPointer(options: PointerOptions = {}): PointerConstraint {
    const id = options.id ?? this.active
    const view = id && this.views.get(id)
    if (!view) throw Error('Нет доступного дока')
    const op = constrain(view.wrapper, id, options, this.options.pointerAdapter, () =>
      this.constraints.delete(op),
    )
    this.constraints.add(op)
    return op.api
  }
  lockActive(signal?: AbortSignal) {
    if (!this.active) throw Error('Нет активного дока')
    if (signal?.aborted) throw Error('Операция завершена')
    const unlock = this.activity.lock(this.root, this.active)
    const release = () => {
      signal?.removeEventListener('abort', release)
      unlock()
    }
    signal?.addEventListener('abort', release, { once: true })
    return release
  }
  private activate(id: string | null) {
    if (id === this.active) return
    this.active = id
    for (const [key, v] of this.views) v.wrapper.dataset.active = String(key === id)
    this.emit('active', { id })
    this.options.onActive?.(id)
  }
  private applyAppearance(config: Appearance) {
    for (const [name, value] of appearanceRules(config)) this.root.style.setProperty(name, value)
  }
  setAppearance(config: Appearance) {
    const previous = this.options.appearance
    try {
      this.applyAppearance(config)
      this.refresh()
    } catch (error) {
      this.applyAppearance(previous ?? {})
      throw error
    }
    this.options = { ...this.options, appearance: structuredClone(config) }
    for (const r of this.windows.values()) r.setAppearance(config)
    for (const v of this.views.values()) v.child?.setAppearance(config)
    this.render()
  }
  setAlgorithm(value: Algorithm) {
    this.core.setAlgorithm(value)
    this.options = { ...this.options, algorithm: value }
    for (const r of this.windows.values()) r.setAlgorithm(value)
    for (const v of this.views.values()) v.child?.setAlgorithm(value)
  }
  setShowCollapse(show: boolean) {
    this.options = { ...this.options, showCollapse: show }
    this.c.showCollapse = show
    for (const r of this.windows.values()) r.setShowCollapse(show)
    for (const v of this.views.values()) v.child?.setShowCollapse(show)
    this.render()
  }
  setTheme(theme: Context['theme']) {
    this.c.theme = theme
    this.root.dataset.sdTheme = theme
    for (const r of this.windows.values()) r.setTheme(theme)
    for (const v of this.views.values()) v.child?.setTheme(theme)
    this.refresh()
    this.render()
  }
  refresh() {
    if (this.destroyed || !this.root.clientWidth || !this.root.clientHeight) return
    const { along, across, strip, corner, cornerSize, cornerHit, gap, depth, radius } = measure(
      this.root,
    )
    this.root.style.setProperty('--sd-effective-corner', px(corner))
    this.fitting = true
    try {
      this.core.viewport(this.root.clientWidth, this.root.clientHeight, {
        along,
        across,
        strip,
        cornerSize,
        cornerHit,
        gap,
        depth,
        radius,
      })
    } finally {
      this.fitting = false
    }
  }
  private emit(name: string, detail: object) {
    this.root.dispatchEvent(
      new this.c.doc.defaultView!.CustomEvent('sd:' + name, { detail, bubbles: true }),
    )
  }
  private error(reason: string) {
    this.options.onError?.(reason)
    this.toast?.remove()
    const node = (this.toast = el(this.c.doc, 'div', 'sd-hint', reason))
    node.setAttribute('role', 'status')
    Object.assign(node.style, { bottom: '12px', left: '12px', maxWidth: 'min(410px,90%)' })
    this.root.append(node)
    const win = this.c.doc.defaultView!
    win.clearTimeout(this.timer)
    this.timer = win.setTimeout(() => node.remove(), 2700)
  }
  run(cmd: Command): Result {
    if (cmd.type === 'split' && this.options.onSplit)
      cmd = { ...cmd, content: this.options.onSplit(area(this.core.layout, cmd.id)) }
    const result = this.core.execute(cmd)
    if (!result.ok) this.error(result.reason)
    return result
  }
  private click(e: MouseEvent) {
    const b = (e.target as Element).closest<HTMLButtonElement>('.sd-controls > button[data-action]')
    if (!b || b.closest('.sd-root') !== this.root || b.disabled) return
    const id = b.closest<HTMLElement>('.sd-area')?.dataset.id
    if (!id) return
    const a = area(this.core.layout, id)
    const key = b.dataset.action!
    if (['menu', 'pins', 'selector'].includes(key)) {
      if (this.popup) {
        this.popup.close()
        return
      }
      this.popup = new Popup(
        this.c,
        b,
        a,
        this.core.mode,
        (k, v) => this.act(a, k, v),
        () => {
          this.popup = undefined
          this.activity.popup(this.root)
        },
        (patch) => this.run({ type: 'control', id: a.id, patch }),
      )
      this.activity.popup(this.root, id)
    } else this.act(a, key, b.dataset.content)
  }
  private act(a: Area, key: string, value?: string) {
    const id = a.id
    switch (key) {
      case 'horizontal':
      case 'vertical':
        this.run({ type: 'split', id, side: key === 'vertical' ? 'right' : 'bottom', newId: makeId() })
        break
      case 'collapse':
        this.run({ type: a.collapsed ? 'restore' : 'collapse', id })
        break
      case 'maximize':
      case 'focus':
        this.run({ type: key, id })
        break
      case 'select':
        this.run({ type: 'replaceContentReference', id, content: value! })
        break
      case 'pin':
        this.run({ type: 'pin', id, content: value!, pinned: !a.pins.includes(value!) })
        break
      case 'close':
        this.run({ type: 'close', id, replacement: makeId() })
        break
      case 'detach':
      case 'copy':
      case 'newWindow':
        this.open(a, key)
        break
    }
  }
  private open(a: Area, key: 'copy' | 'detach' | 'newWindow') {
    const move = key === 'detach'
    const cmd: Command = { type: 'detach', id: a.id, replacement: makeId() }
    const preview = this.core.preview(cmd)
    if (move && !preview.ok) {
      this.error(preview.reason)
      return
    }
    const { doc } = this.c
    const w = Math.max(420, span(a.rect, 'x')),
      h = Math.max(300, span(a.rect, 'y'))
    const win = this.options.openWindow
      ? this.options.openWindow(w, h)
      : doc.defaultView!.open('', '_blank', 'popup=yes,width=' + w + ',height=' + h)
    if (!win) {
      this.error('Окно не открыто. Разрешите всплывающие окна для этого сайта.')
      return
    }
    const d = win.document
    d.title = 'SpatialDock · ' + (this.c.registry.get(a.content ?? '')?.name ?? 'Док ' + label(a.id))
    for (const style of doc.querySelectorAll<HTMLLinkElement | HTMLStyleElement>(
      'style,link[rel=stylesheet]',
    )) {
      const copy = d.importNode(style, true)
      if ('href' in copy && 'href' in style) copy.href = style.href
      d.head.append(copy)
    }
    d.body.style.cssText = 'margin:0;height:100dvh;width:100vw;display:block;overflow:hidden'
    const state = single(w, h)
    const b = move ? structuredClone(a) : empty(makeId(), state.areas[0].rect, a.control)
    b.rect = state.areas[0].rect
    b.content = a.content
    if (key === 'copy') b.pins = [...a.pins]
    delete b.collapsed
    state.areas = [b]
    const slots = this.views.get(a.id)!.slots
    const childCore = new DockCore(state, this.core.limits)
    if (move) {
      this.transferring = a.id
      try {
        if (!this.run(cmd).ok) {
          win.close()
          return
        }
      } finally {
        this.transferring = undefined
      }
    }
    const child = new DockRenderer(
      d.body,
      childCore,
      {
        ...this.options,
        algorithm: this.core.algorithm,
        theme: this.theme,
        onActive: undefined,
        onMode: undefined,
      },
      move ? { id: a.id, slots } : undefined,
    )
    this.windows.set(win, child)
    win.addEventListener(
      'pagehide',
      () => {
        child.destroy()
        this.windows.delete(win)
      },
      { once: true },
    )
    this.options.onWindow?.(win, child)
    win.focus()
  }
  private create(a: Area) {
    const doc = this.c.doc
    const wrapper = el(doc, 'section', 'sd-area'),
      frame = el(doc, 'div', 'sd-frame'),
      host = el(doc, 'div', 'sd-content')
    wrapper.dataset.id = a.id
    wrapper.setAttribute('aria-label', 'Док ' + label(a.id))
    frame.append(host)
    wrapper.append(frame)
    this.plane.append(wrapper)
    const v: View = { wrapper, frame, host, slots: this.cache.get(a.id) ?? new Map() }
    this.cache.delete(a.id)
    this.views.set(a.id, v)
    this.emit('attach', { id: a.id, host })
    return v
  }
  private release(id: string, v: View) {
    v.off?.()
    v.child?.destroy()
    if (v.active) this.emit('unmount', { id, ...v.active })
    this.emit('detach', { id, host: v.host })
    if (this.transferring !== id) this.cache.set(id, v.slots)
    for (const op of this.constraints) if (op.id === id) op.release()
    this.activity.forget(this.root, id)
    v.wrapper.remove()
    this.views.delete(id)
  }
  private mount(v: View, a: Area) {
    const doc = this.c.doc
    const meta = !a.child && a.content ? this.c.registry.get(a.content) : undefined
    let slot = meta ? v.slots.get(meta.id) : undefined
    if (meta && !slot && !a.child) {
      const instanceId = makeId()
      const node = meta.create({ doc, areaId: a.id, instanceId })
      slot = { node, meta, instanceId }
      v.slots.set(meta.id, slot)
    }
    if (v.active !== slot) {
      if (v.active) {
        this.emit('unmount', { id: a.id, ...v.active })
        v.active.node.remove()
      }
      v.active = slot
      if (slot) {
        v.host.append(slot.node)
        this.emit('mount', { id: a.id, ...slot })
      }
    }
    if (a.child) {
      if (!v.child) {
        const nest = (v.nest = el(doc, 'div', 'sd-nest'))
        v.host.append(nest)
        const core = new DockCore(a.child)
        v.child = new DockRenderer(nest, core, {
          ...this.options,
          algorithm: this.core.algorithm,
          theme: this.theme,
          onMode: undefined,
          onActive: undefined,
        })
        v.off = core.subscribe(() => {
          const json = core.serialize()
          if (JSON.stringify(area(this.core.layout, a.id).child) !== json) {
            const result = this.core.execute({ type: 'nest', id: a.id, layout: JSON.parse(json) })
            if (!result.ok) core.load(JSON.stringify(area(this.core.layout, a.id).child))
          }
        })
      } else if (v.child.core.serialize() !== JSON.stringify(a.child))
        v.child.core.load(JSON.stringify(a.child))
    } else if (v.child) {
      v.off?.()
      v.child.destroy()
      v.nest?.remove()
      v.child = undefined
      v.nest = undefined
    }
  }
  private reflow(s: Layout, moving?: string) {
    for (const [id, v] of this.views) {
      if (!s.areas.some((a) => a.id === id)) v.wrapper.dataset.flight = 'away'
      else if (id === moving) v.wrapper.dataset.flight = 'inserted'
      else delete v.wrapper.dataset.flight
    }
    const m = measure(this.root)
    for (const a of s.areas) if (this.views.has(a.id)) this.draw(a, s, null, m, true)
    for (const op of this.constraints) op.refresh()
  }
  private draw(a: Area, s: Layout, mode: Mode | null, m: Sizing, preview = false) {
    const v = this.views.get(a.id) ?? this.create(a)
    const { wrapper, frame, host } = v
    if (a.control.style || wrapper.dataset.custom) {
      const rgba = a.control.style?.cornerColor
      wrapper.style.setProperty('--sd-corner-background', rgba ? color(rgba) : '')
      for (const key of localSizes) {
        const value = a.control.style?.[key]
        wrapper.style.setProperty('--sd-' + sizes[key][0], value === undefined ? '' : px(value))
      }
      if (a.control.style) {
        wrapper.dataset.custom = 'true'
        m = measure(wrapper)
        wrapper.style.setProperty('--sd-effective-corner', px(m.corner))
      } else {
        delete wrapper.dataset.custom
        wrapper.style.removeProperty('--sd-effective-corner')
      }
    }
    if (!preview) delete wrapper.dataset.flight
    const focus = mode?.kind === 'focus'
    const folded = !!a.collapsed && !mode
    wrapper.hidden = !!mode && mode.id !== a.id
    if (wrapper.hidden) return
    wrapper.dataset.active = String(a.id === this.active)
    wrapper.dataset.collapsed = String(folded)
    wrapper.dataset.focus = String(focus)
    const r = a.rect
    const width = mode
        ? Math.max(this.root.clientWidth, focus ? 0 : horizontal(a.control.side) ? m.along : m.across)
        : span(r, 'x'),
      height = mode
        ? Math.max(this.root.clientHeight, focus ? 0 : horizontal(a.control.side) ? m.across : m.along)
        : span(r, 'y')
    box(wrapper, mode ? 0 : r.left, mode ? 0 : r.top, width, height)
    for (const node of wrapper.querySelectorAll(
      ':scope > .sd-corner,:scope > .sd-edge,:scope > .sd-frame > .sd-notch,:scope > .sd-frame > .sd-fill',
    ))
      node.remove()
    host.hidden = folded
    const inset = focus ? 0 : m.border
    Object.assign(host.style, { inset: px(inset) })
    if (!focus && !wrapper.dataset.flight) {
      const {
        host: control,
        side,
        depth,
      } = notch(this.c, a, mode, frame, width - m.gap, height - m.gap, m)
      frame.append(control)
      host.style[side] = px(depth + inset)
    }
    if (!mode) {
      const style = a.control.style?.cornerStyle ?? this.options.appearance?.cornerStyle ?? 'folded'
      wrapper.dataset.cornerStyle = style
      for (const corner of ['tl', 'tr', 'bl', 'br']) {
        if (style === 'filled') {
          const fill = el(this.c.doc, 'span', 'sd-fill')
          fill.dataset.tip = corner
          // A diagonal tangent to the outer arc has x+y = (2-√2)r.
          // Add the visual size beyond this tangent, then clip in the frame.
          const radius = Math.min(m.frameRadius, (width - m.gap) / 2, (height - m.gap) / 2)
          fill.style.setProperty('--sd-diagonal', px(m.cornerSize + (2 - Math.SQRT2) * radius))
          frame.append(fill)
        }
        const e = el(this.c.doc, 'div', 'sd-corner')
        e.dataset.corner = corner
        e.dataset.areaId = a.id
        e.title = folded
          ? 'Сначала разверните док'
          : 'Внутрь — разделить, наружу — расширить, Shift — объединить'
        if (folded) e.style.pointerEvents = 'none'
        wrapper.append(e)
      }
      for (const side of sides) {
        if (r[side] === 0 || r[side] === (horizontal(side) ? s.height : s.width)) continue
        const edge = el(this.c.doc, 'div', 'sd-edge')
        edge.dataset.edge = side
        edge.style[side] = '0'
        wrapper.append(edge)
      }
    }
    if (!preview) this.mount(v, a)
    const key = host.clientWidth + 'x' + host.clientHeight
    if (v.lastSize !== key) {
      v.lastSize = key
      this.emit('resize', {
        preview,
        id: a.id,
        host,
        width: host.clientWidth,
        height: host.clientHeight,
      })
    }
  }
  private focusMode(on: boolean) {
    if (on && !this.exit) {
      for (let n: HTMLElement | null = this.root; n; n = n.parentElement) {
        for (const sib of n.parentElement?.children ?? []) {
          if (sib !== n && 'inert' in sib && !(sib as HTMLElement).inert) {
            ;(sib as HTMLElement).inert = true
            this.inert.push(sib as HTMLElement)
          }
        }
      }
      this.root.setAttribute('popover', 'manual')
      this.root.showPopover?.()
      this.exit = button(this.c, 'exit', 'Выйти из фокуса', 'exit')
      this.exit.className = 'sd-exit'
      this.exit.append(el(this.c.doc, 'span', '', 'Выйти из фокуса'))
      this.exit.onclick = () => this.run({ type: 'exit' })
      this.root.append(this.exit)
      this.exit.focus()
    } else if (!on && this.exit) {
      this.exit.remove()
      this.exit = undefined
      if (this.root.matches(':popover-open')) this.root.hidePopover()
      this.root.removeAttribute('popover')
      for (const sib of this.inert) sib.inert = false
      this.inert.length = 0
    }
  }
  private render() {
    this.gestures.cancel(false)
    if (!this.fitting) this.popup?.close(false)
    const active = this.c.doc.activeElement as HTMLElement | null
    const focusOwner = active?.closest<HTMLElement>('.sd-area')?.dataset.id ?? this.core.mode?.id
    const action =
      active?.closest('.sd-root') === this.root && active.matches('.sd-controls > button,.sd-exit')
        ? active.dataset.action
        : null
    const s = this.core.layout,
      mode = this.core.mode
    this.root.dataset.mode = mode?.kind ?? ''
    this.focusMode(mode?.kind === 'focus')
    const m = measure(this.root)
    box(
      this.plane,
      0,
      0,
      mode ? this.root.clientWidth : s.width,
      mode ? this.root.clientHeight : s.height,
    )
    for (const [id, v] of this.views) if (!s.areas.some((a) => a.id === id)) this.release(id, v)
    for (const a of s.areas) this.draw(a, s, mode, m)
    if (this.popup) this.popup.reanchor(this.views.get(this.popup.ownerId)?.frame)
    for (const op of this.constraints) op.refresh()
    this.activity.refresh()
    if (action && mode?.kind !== 'focus') {
      const buttons = this.views
        .get(focusOwner ?? '')
        ?.frame.querySelectorAll<HTMLButtonElement>(':scope > .sd-notch button')
      ;[...(buttons ?? [])]
        .find(
          (b) =>
            b.dataset.action === (action === 'exit' ? 'menu' : action) &&
            b.dataset.content === active?.dataset.content,
        )
        ?.focus({ preventScroll: true })
    }
    const key = JSON.stringify(mode)
    if (this.modeKey !== key) {
      this.modeKey = key
      this.emit('mode', { mode })
      this.options.onMode?.(mode)
    }
    for (const [id, slots] of this.cache)
      if (!this.core.retains(id)) {
        discard(slots)
        this.cache.delete(id)
      }
  }
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.focusMode(false)
    this.gestures.cancel(false)
    this.observer.disconnect()
    this.events.abort()
    this.unwatch()
    this.off()
    this.unguard?.()
    this.popup?.close(false)
    for (const [id, v] of this.views) this.release(id, v)
    for (const slots of this.cache.values()) discard(slots)
    this.cache.clear()
    this.root.remove()
  }
}
