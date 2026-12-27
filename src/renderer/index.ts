import { contentGeometry, type ContentGeometry, type PlacementInfo } from './content-geometry.js'
export type { ContentGeometry } from './content-geometry.js'
import {
  Adoption,
  type Slot,
  type Slots,
  type TransferOptions,
  type TransferFailure,
  type TransferResult,
} from './transfer.js'
export type { TransferOptions, TransferFailure, TransferResult } from './transfer.js'
import { bind, inherit } from '../core/authority.js'
import {
  confirmed,
  resolveWindow,
  supports,
  type Placement,
  type WindowOpener,
  type WindowRequest,
  type WindowOperation,
  type WindowResult,
} from './windows.js'
export type {
  Placement,
  WindowOpener,
  WindowRequest,
  WindowOperation,
  WindowResult,
  WindowResolver,
  ReadyWindow,
} from './windows.js'
export type Action = Command['type'] | 'import' | 'copy' | 'newWindow'
import {
  constrain,
  type PointerOptions,
  type PointerAdapter,
  type PointerConstraint,
} from './pointer.js'
export type { PointerOptions, PointerAdapter, PointerConstraint }
import { externalPath } from '../themes/corners.js'
import { activityFor } from './activity.js'
import {
  area,
  ensure,
  DockCore,
  empty,
  horizontal,
  sideOf,
  single,
  sides,
  span,
  type Area,
  type ControllerPositions,
  validPositions,
  orientedPosition,
  type Control,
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
export type { ResizeModifier, BoundaryAction } from './gestures.js'
import { Gestures, makeId, type ResizeModifier, type BoundaryAction } from './gestures.js'
import { Popup } from './popup.js'
import { appearanceRules, type Appearance, type IconFactory, type IconName } from '../themes/index.js'
export type { PaletteSection } from './controls.js'
export type { Content, Palette }
import { translate, type Locale } from './locale.js'
export { translate, type Locale } from './locale.js'
export { positionPanel } from './customize.js'
export { positionPicker } from './position.js'
function positions(value: ControllerPositions = {}) {
  ensure(validPositions(value), 'Некорректная позиция контроллера')
  return structuredClone(value)
}
export interface Options {
  locale?: Locale
  controllerStyle?: Partial<Pick<Control, 'display' | 'order'>>
  controllerPositions?: ControllerPositions
  algorithm?: Algorithm
  showCollapse?: boolean
  appearance?: Appearance
  resizeModifier?: ResizeModifier
  segmentModifier?: ResizeModifier
  snapThreshold?: number
  collapseSnapThreshold?: number
  doubleClickBoundary?: BoundaryAction
  showResizeHint?: boolean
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
  onRendererReplaced?: (event: { id: string; previous: DockRenderer; renderer: DockRenderer }) => void
  onWindow?: (win: Window, renderer: DockRenderer) => void
  onSplit?: (source: Area) => string | null
  openWindow?: WindowOpener
  placement?: Placement
  canCommand?: (action: Action, id?: string) => boolean
}
interface View {
  wrapper: HTMLElement
  frame: HTMLElement
  host: HTMLElement
  slots: Slots
  active?: Slot
  child?: DockRenderer
  nest?: HTMLElement
  off?: () => void
  placement?: PlacementInfo
  icon?: IconFactory
  lastSize?: string
  entering?: boolean
  pendingSize?: boolean
  failure?: { id: string; node: HTMLElement }
  reusable?: number
  chrome?: string
  rect?: string
}
function discard(slots: Slots) {
  for (const slot of slots.values()) {
    try {
      slot.meta.dispose?.(slot.node)
    } catch (e) {
      console.error(e)
    }
    slot.node.remove()
  }
  slots.clear()
}
function label(id: string) {
  return /^[a-f0-9]{8}-/.test(id) ? id.slice(0, 4).toUpperCase() : id
}

const children = new WeakMap<DockCore, { defer: boolean; family: Set<DockRenderer> }>()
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
  private editing = false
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
  private revoked = false
  private parent?: { renderer: DockRenderer; id: string }
  private deferred = false
  private family: Set<DockRenderer>
  readonly #authority: ReturnType<typeof bind>
  private pending = new Map<
    string,
    {
      controller: AbortController
      operation: WindowOperation
      slot?: Slot
      content: string | null
      nested: string
    }
  >()

  constructor(
    container: HTMLElement,
    readonly core: DockCore,
    private options: Options = {},
  ) {
    const doc = container.ownerDocument,
      win = doc.defaultView!
    this.options = { ...options, appearance: structuredClone(options.appearance) }
    if (
      new Set(options.contents?.map((m) => m.id)).size !== (options.contents?.length ?? 0) ||
      options.contents?.some((m) => !m.id?.trim())
    )
      throw Error('Повтор или пустой тип содержимого')
    this.c = {
      locale: options.locale ?? 'ru',
      style: { ...options.controllerStyle },
      positions: positions(options.controllerPositions),
      doc,
      vertical: options.appearance?.vertical ?? 'rotated',
      showCollapse: options.showCollapse ?? false,
      theme: options.theme ?? 'dark',
      icons: options.icons ?? {},
      palette: options.palette ?? {},
      widths: new Map(),
      registry: new Map(options.contents?.map((item) => [item.id, item])),
    }
    const transfer = children.get(core)
    children.delete(core)
    this.family = transfer?.family ?? new Set()
    this.deferred = !!transfer?.defer
    if (options.resizeModifier !== undefined)
      ensure(
        ['Shift', 'Control', 'Alt', 'Meta'].includes(options.resizeModifier),
        'Неизвестный модификатор',
      )
    if (options.segmentModifier !== undefined)
      ensure(
        ['Alt', 'Shift', 'Control', 'Meta'].includes(options.segmentModifier),
        'Неизвестный модификатор сегмента',
      )
    if (options.collapseSnapThreshold !== undefined)
      ensure(
        Number.isSafeInteger(options.collapseSnapThreshold) && options.collapseSnapThreshold >= 0,
        'Недопустимый порог',
      )
    if (options.snapThreshold !== undefined)
      ensure(Number.isFinite(options.snapThreshold) && options.snapThreshold >= 0, 'Недопустимый порог')
    if (options.algorithm) core.setAlgorithm(options.algorithm)
    this.activity = activityFor(doc)
    this.events = new win.AbortController()
    const signal = this.events.signal
    this.root = el(doc, 'div', 'sd-root')
    this.root.lang = this.c.locale
    this.root.dataset.sdTheme = this.c.theme
    if (options.appearance) this.applyAppearance(options.appearance)
    this.#authority = bind(
      core,
      (cmd) => this.allowed(cmd.type, 'id' in cmd ? cmd.id : undefined),
      () => this.cancelRequests(),
    )
    this.family.add(this)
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
      () => this.options.resizeModifier ?? 'Shift',
      () => this.options.showResizeHint !== false,
      () => {
        const algorithm = this.options.resizeModifier ?? 'Shift'
        const segment = this.options.segmentModifier ?? 'Alt'
        return segment !== algorithm ? segment : algorithm === 'Alt' ? 'Control' : 'Alt'
      },
      () => this.options.snapThreshold,
      () => this.options.doubleClickBoundary,
      (name, detail) => this.emit(name, detail),
      (value) => translate(this.c.locale, value),
      (target) => {
        if (target.child)
          return translate(this.c.locale, 'Объединить доки · вложенное пространство закроется')
        if (!target.content) return translate(this.c.locale, 'Объединить доки')
        const name = this.c.registry.get(target.content)?.name.trim()
        return name && name !== target.id
          ? translate(this.c.locale, 'Объединить доки · закроется «{name}»').replace(
              '{name}',
              () => name,
            )
          : translate(this.c.locale, 'Объединить доки · соседний док закроется')
      },
    )
    doc.addEventListener(
      'keydown',
      (e) => {
        if (!e.isComposing && e.key === 'Escape' && this.pending.size) {
          this.cancelRequests()
          e.preventDefault()
        }
      },
      { capture: true, signal },
    )
    win.addEventListener('pagehide', () => this.cancelRequests(), { signal })
    const unlockAll = () => {
      for (const release of this.locks.keys()) release()
    }
    win.addEventListener('blur', unlockAll, { signal })
    win.addEventListener('pagehide', unlockAll, { signal })
    this.root.addEventListener('click', (e) => this.click(e), { signal })
    this.unwatch = this.activity.watch(this.root, (id) => this.activate(id))
    doc.addEventListener(
      'keydown',
      (e) => {
        if (
          e.key !== 'Escape' ||
          e.defaultPrevented ||
          e.isComposing ||
          e.keyCode === 229 ||
          !this.root.getClientRects().length
        )
          return
        const target = e.target as Element
        if (
          target.closest?.(
            '.sd-content, input, textarea, select, [contenteditable], dialog, [role=dialog]',
          ) &&
          !target.closest?.('.sd-controls,.sd-exit')
        )
          return
        if (target !== doc.body && e.target !== doc && target.closest?.('.sd-root') !== this.root) return
        if (
          target === doc.body &&
          !this.active &&
          doc.querySelectorAll('.sd-root[data-mode]:not([data-mode=""])').length > 1
        )
          return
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
    this.observer = new win.ResizeObserver((entries) => {
      if (entries.some((e) => e.target === this.root)) this.refresh()
      for (const e of entries) {
        const host = e.target as HTMLElement
        const id = host.parentElement?.parentElement?.dataset.id
        if (id && this.views.get(id)?.host === host) this.reportSize(id, host, this.gestures.busy)
      }
    })
    doc.fonts?.addEventListener(
      'loadingdone',
      () => {
        for (const v of this.views.values()) v.chrome = undefined
        this.refresh()
      },
      { signal },
    )
    this.observer.observe(this.root)
    this.fitViewport()
    this.off = core.subscribe(() => {
      if (!this.fitting) this.render()
    })
    this.render()
  }
  get isDragging(): boolean {
    return this.gestures.busy || Array.from(this.views.values()).some((v) => v.child?.isDragging)
  }
  setLocale(locale: Locale) {
    for (const r of this.family) {
      r.popup?.close(false)
      r.options.locale = r.c.locale = locale
      r.root.lang = locale
      r.toast?.remove()
      r.refresh()
    }
  }
  setControllerStyle(value: Options['controllerStyle'] = {}) {
    for (const r of this.family) {
      r.options.controllerStyle = { ...value }
      r.c.style = { ...value }
      r.render()
    }
  }
  setControllerPositions(value: ControllerPositions = {}) {
    const next = positions(value)
    for (const r of this.family) {
      r.options.controllerPositions = next
      r.c.positions = next
      r.render()
    }
  }
  setSegmentModifier(key: ResizeModifier = 'Alt') {
    ensure(['Alt', 'Shift', 'Control', 'Meta'].includes(key), 'Неизвестный модификатор сегмента')
    for (const r of this.family) r.options.segmentModifier = key
  }
  setCollapseSnapThreshold(value = 16) {
    ensure(Number.isSafeInteger(value) && value >= 0, 'Недопустимый порог')
    for (const r of this.family) {
      r.options.collapseSnapThreshold = value
      r.fitViewport()
    }
  }
  setSnapThreshold(value?: number) {
    ensure(value === undefined || (Number.isFinite(value) && value >= 0), 'Недопустимый порог')
    for (const r of this.family) r.options.snapThreshold = value
  }
  setResizeModifier(modifier: ResizeModifier = 'Shift') {
    ensure(['Shift', 'Control', 'Meta', 'Alt'].includes(modifier), 'Неизвестный модификатор')
    for (const r of this.family) r.options.resizeModifier = modifier
  }
  setShowResizeHint(show: boolean) {
    for (const r of this.family) r.options.showResizeHint = show
  }
  setCancelKey(key?: string) {
    if (key === this.options.cancelKey) return
    this.options = { ...this.options, cancelKey: key }
    for (const r of this.windows.values()) r.setCancelKey(key)
    for (const v of this.views.values()) v.child?.setCancelKey(key)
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
    const id = this.active
    const unlock = this.activity.lock(this.root, id)
    const release = () => {
      signal?.removeEventListener('abort', release)
      this.locks.delete(release)
      unlock()
    }
    this.locks.set(release, id)
    signal?.addEventListener('abort', release, { once: true })
    return release
  }
  private readonly locks = new Map<() => void, string>()
  private activate(id: string | null) {
    if (id === this.active) return
    this.active = id
    for (const [key, v] of this.views) v.wrapper.dataset.active = String(key === id)
    this.emit('active', { id })
    try {
      this.options.onActive?.(id)
    } catch (e) {
      this.report(String(e))
    }
  }
  private applyAppearance(config: Appearance) {
    for (const [name, value] of appearanceRules(config)) this.root.style.setProperty(name, value)
  }
  setAppearance(config: Appearance) {
    for (const r of this.family) r.updateAppearance(config)
  }
  private updateAppearance(config: Appearance) {
    const previous = this.options.appearance
    if (JSON.stringify(previous) === JSON.stringify(config)) return
    try {
      this.applyAppearance(config)
      this.fitViewport()
    } catch (error) {
      this.applyAppearance(previous ?? {})
      throw error
    }
    this.c.vertical = config.vertical ?? 'rotated'
    this.options = { ...this.options, appearance: structuredClone(config) }
    this.render()
  }
  setAlgorithm(value: Algorithm) {
    this.core.setAlgorithm(value)
    this.options = { ...this.options, algorithm: value }
    for (const r of this.windows.values()) r.setAlgorithm(value)
    for (const v of this.views.values()) v.child?.setAlgorithm(value)
  }
  setShowCollapse(show: boolean) {
    if (this.c.showCollapse === show) return
    this.options = { ...this.options, showCollapse: show }
    this.c.showCollapse = show
    for (const r of this.windows.values()) r.setShowCollapse(show)
    for (const v of this.views.values()) v.child?.setShowCollapse(show)
    this.render()
  }
  setTheme(theme: Context['theme']) {
    for (const r of this.family) r.updateTheme(theme)
  }
  private updateTheme(theme: Context['theme']) {
    if (this.c.theme === theme) return
    this.c.theme = theme
    this.root.dataset.sdTheme = theme
    if (this.popup) this.popup.node.dataset.sdTheme = theme
    this.refresh()
  }
  refresh() {
    if (this.destroyed) return
    this.c.widths.clear()
    if (this.options.canCommand) for (const v of this.views.values()) v.chrome = undefined
    this.fitViewport()
    this.fitting = true
    try {
      this.render()
    } finally {
      this.fitting = false
    }
  }
  private fitViewport() {
    if (this.destroyed || !this.root.clientWidth || !this.root.clientHeight) return
    const { interactive, along, across, strip, corner, cornerSize, cornerHit, gap, depth, radius } =
      measure(this.root)
    this.root.style.setProperty('--sd-effective-corner', px(corner))
    this.fitting = true
    try {
      this.core.viewport(this.root.clientWidth, this.root.clientHeight, {
        ...(this.options.collapseSnapThreshold === undefined
          ? {}
          : { collapseSnapThreshold: this.options.collapseSnapThreshold }),
        interactive,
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
  private report(reason: string) {
    try {
      this.options.onError?.(reason)
    } catch (e) {
      console.error(e)
    }
  }
  private error(reason: string) {
    this.report(reason)
    this.toast?.remove()
    const node = (this.toast = el(this.c.doc, 'div', 'sd-hint', translate(this.c.locale, reason)))
    node.setAttribute('role', 'status')
    Object.assign(node.style, { bottom: '12px', left: '12px', maxWidth: 'min(410px,90%)' })
    this.root.append(node)
    const win = this.c.doc.defaultView!
    win.clearTimeout(this.timer)
    this.timer = win.setTimeout(() => node.remove(), 2700)
  }
  run(cmd: Command): Result {
    if (this.destroyed) return { ok: false, reason: 'Renderer уничтожен' }
    if (cmd.type === 'split' && this.options.onSplit)
      cmd = { ...cmd, content: this.options.onSplit(area(this.core.layout, cmd.id)) }
    if (cmd.type === 'collapse' && !cmd.preferredSide && this.c.positions?.collapsed) {
      const { side, align } =
        (cmd.orientation &&
          orientedPosition(this.c.positions, 'collapsed', cmd.orientation === 'vertical')) ??
        this.c.positions.collapsed
      // A corner preference also breaks ties on the perpendicular axis.
      const preferredSide =
        cmd.orientation === 'vertical' && horizontal(side)
          ? align === 'end'
            ? 'right'
            : 'left'
          : cmd.orientation === 'horizontal' && !horizontal(side)
            ? align === 'end'
              ? 'bottom'
              : 'top'
            : side
      cmd = { ...cmd, preferredSide }
    }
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
        (name) => this.enabled(a, name),
        (positions) => {
          this.editing = true
          try {
            const r = this.run({ type: 'positions', id, positions })
            if (r.ok) a.positions = area(r.layout, id).positions
          } finally {
            this.editing = false
          }
        },
      )
      this.activity.popup(this.root, id)
    } else this.act(a, key, b.dataset.content)
  }
  private enabled(a: Area, key: string) {
    if (key === 'selector' || key === 'pins')
      return this.allowed('replaceContentReference', a.id) || this.allowed('pin', a.id)
    const type =
      key === 'horizontal' || key === 'vertical'
        ? 'split'
        : key === 'collapseVertical'
          ? 'collapse'
          : key === 'collapse' && a.collapsed
            ? 'restore'
            : key === 'maximize' && this.core.mode
              ? 'exit'
              : (key as Action)
    const caps = a.rules?.capabilities
    if (
      (type === 'split' && caps?.split === false) ||
      (type === 'collapse' && caps?.collapse === false) ||
      (type === 'close' && caps?.close === false) ||
      (type === 'detach' && caps?.move === false)
    )
      return false
    return (
      this.allowed(type, a.id) &&
      (!['copy', 'newWindow', 'detach'].includes(key) ||
        (supports(this.options.openWindow, this.options.placement) && !this.pending.has(a.id)))
    )
  }
  private act(a: Area, key: string, value?: string) {
    const id = a.id
    switch (key) {
      case 'horizontal':
      case 'vertical':
        this.run({ type: 'split', id, side: key === 'vertical' ? 'right' : 'bottom', newId: makeId() })
        break
      case 'collapseVertical':
        this.run({ type: 'collapse', orientation: 'vertical', id })
        break
      case 'collapse':
        this.run(
          a.collapsed
            ? { type: 'restore', id }
            : { type: 'collapse', id, orientation: value === 'horizontal' ? 'horizontal' : undefined },
        )
        break
      case 'maximize':
      case 'focus':
        this.run({ type: key, id })
        break
      case 'select':
        this.run({ type: 'replaceContentReference', id, content: value! })
        break
      case 'pin':
        this.editing = true
        try {
          const result = this.run({ type: 'pin', id, content: value!, pinned: !a.pins.includes(value!) })
          if (result.ok) a.pins = area(result.layout, id).pins
        } finally {
          this.editing = false
        }
        break
      case 'close':
        this.run({ type: 'close', id, replacement: makeId() })
        break
      case 'detach':
      case 'copy':
      case 'newWindow':
        void this.requestWindow(id, key).then((result) => {
          if (!result.ok && !this.destroyed) this.error(result.reason)
        })
        break
    }
  }
  private allowed(type: Action, id?: string) {
    if (this.destroyed || (this.revoked && type !== 'detach')) return false

    try {
      return !this.options.canCommand || this.options.canCommand(type, id) === true
    } catch {
      return false
    }
  }
  private cancelRequests() {
    for (const op of this.pending.values()) op.controller.abort()
  }
  private lineage() {
    const path: DockRenderer[] = []
    for (let r: DockRenderer | undefined = this; r; r = r.parent?.renderer) path.push(r)
    return path
  }
  private signature(v: View): string {
    return JSON.stringify([
      v.active?.instanceId,
      v.child && Array.from(v.child.views, ([id, c]) => [id, v.child!.signature(c)]),
    ])
  }
  transferTo(target: DockRenderer, options: TransferOptions): TransferResult {
    return this.#transfer(target, options)
  }
  #transfer(
    target: DockRenderer,
    { id, targetId, side, replace }: TransferOptions,
    verify?: () => void,
  ): TransferResult {
    const failure: TransferFailure = { ok: false, id, targetId, code: 'unavailable', reason: '' }
    const report = (e: unknown) => this.report(String(e))
    const adoption = new Adoption(target.c.doc, report)
    const pairs: { old: DockRenderer; next: DockRenderer; id: string }[] = []
    const swaps: { from: View; to: View }[] = []
    const sourcePath = this.lineage(),
      destPath = target.lineage()
    const origin = this.views.get(id)
    let staged = false
    const paths = [...sourcePath, ...destPath]
    const validate = () => {
      ensure(
        !paths.some((r) => r.destroyed || r.isDragging || r.core.mode) &&
          this.views.get(id) === origin &&
          target.root.isConnected &&
          !target.root.inert,
        'Пространство недоступно',
      )
      ensure(this.allowed('detach', id) && target.allowed('attach', targetId), 'Перенос запрещён')
      verify?.()
    }
    try {
      ensure(
        origin && !this.transferring && (!this.pending.has(id) || verify),
        'Нет доступного исходного дока',
      )
      failure.code = 'cycle'
      ensure(
        sourcePath.at(-1) !== destPath.at(-1),
        'Внутри одного дерева используйте геометрические команды',
      )
      failure.code = 'permission'
      validate()
      const item = area(this.core.layout, id)
      const occupied = new Set<string>()
      const instances = new Set<string>()
      function remember(slots: Slots) {
        for (const slot of slots.values()) instances.add(slot.instanceId)
      }
      function collect(r: DockRenderer) {
        for (const [id, v] of r.views) {
          occupied.add(id)
          remember(v.slots)
          if (v.child) collect(v.child)
        }
        for (const [key, slots] of r.cache) {
          occupied.add(key)
          remember(slots)
        }
      }
      collect(destPath.at(-1)!)
      const ids = new Set<string>()
      const checkType = (name: string, owner: DockRenderer, slot?: Slot) => {
        failure.code = 'registry'
        failure.contentType = name
        failure.instanceId = slot?.instanceId
        const required = slot?.meta ?? owner.c.registry.get(name)
        ensure(
          required && target.c.registry.get(name)?.create === required.create,
          'Несовместимый или отсутствующий тип содержимого',
        )
        if (slot) {
          failure.code = 'conflict'
          ensure(!instances.has(slot.instanceId), 'Повтор instanceId')
          instances.add(slot.instanceId)
        }
      }
      const reserve = (key: string) => {
        failure.areaId = key
        delete failure.contentType
        delete failure.instanceId
        failure.code = 'conflict'
        ensure(!ids.has(key) && !occupied.has(key), 'Конфликт идентификаторов дока')
        ids.add(key)
      }
      function visit(owner: DockRenderer, a: Area) {
        reserve(a.id)
        const v = owner.views.get(a.id)
        failure.code = 'unavailable'
        ensure(v && !v.failure && !!v.child === !!a.child, 'Содержимое недоступно')
        for (const name of [...a.pins, ...(a.content ? [a.content] : [])]) checkType(name, owner)
        for (const [name, slot] of v.slots) checkType(name, owner, slot)
        if (v.child) {
          const child = v.child
          failure.code = 'unavailable'
          ensure(
            !child.core.mode && !child.pending.size && !child.destroyed,
            'Занято вложенное пространство',
          )
          paths.push(child)
          for (const nested of child.core.layout.areas) visit(child, nested)
          for (const [key, slots] of child.cache) {
            reserve(key)
            for (const [name, slot] of slots) checkType(name, child, slot)
          }
        }
      }
      visit(this, item)
      failure.areaId = id
      delete failure.instanceId
      delete failure.contentType
      failure.code = 'geometry'
      const detach = { type: 'detach' as const, id, replacement: makeId() }
      const attach = { type: 'attach' as const, id: targetId, item, side, replace }
      this.transferring = id
      this.#authority.exchange(
        paths.map((r) => r.core),
        (plan) => {
          function propagate(path: DockRenderer[], cmd: Command) {
            let state = plan(path[0].core, cmd)
            const local = state
            for (let i = 1; i < path.length; i++)
              state = plan(path[i].core, { type: 'nest', id: path[i - 1].parent!.id, layout: state })
            return local
          }
          propagate(sourcePath, detach)
          const state = propagate(destPath, attach)
          failure.code = 'content'
          validate()
          staged = true
          const destination = target.create(item, true)
          destination.wrapper.style.visibility = 'hidden'
          target.draw(area(state, id), state, null, measure(target.root), true)
          function prepare(key: string, slot: Slot, host?: HTMLElement) {
            failure.areaId = key
            failure.instanceId = slot.instanceId
            failure.contentType = slot.meta.id
            adoption.prepare(key, slot, host)
          }
          function stage(a: Area, from: View, to: View, owner: DockRenderer) {
            swaps.push({ from, to })
            for (const slot of from.slots.values())
              prepare(a.id, slot, slot === from.active ? to.host : undefined)
            if (from.child) {
              const old = from.child
              const next = owner.nested(to, a, old)
              pairs.push({ old, next, id: a.id })
              for (const sub of old.core.layout.areas)
                stage(sub, old.views.get(sub.id)!, next.views.get(sub.id)!, next)
              for (const [key, slots] of old.cache) for (const slot of slots.values()) prepare(key, slot)
            }
          }
          stage(item, origin, destination, target)
          validate()
          adoption.move()
          validate()
          ensure(destination.wrapper.isConnected, 'Контейнер отключён')
          for (const { from, to } of swaps) {
            to.slots = from.slots
            from.slots = new Map()
          }
          for (const { old, next } of pairs) {
            for (const [key, slots] of old.cache) next.cache.set(key, slots)
            old.cache.clear()
            next.deferred = false
          }
          destination.wrapper.style.visibility = ''
        },
      )
    } catch (error) {
      adoption.rollback()
      if (staged) {
        const v = target.views.get(id)
        if (v) {
          v.off?.()
          v.child?.destroy()
          target.observer.unobserve(v.host)
          v.wrapper.remove()
          target.views.delete(id)
        }
      }
      failure.reason = error instanceof Error ? error.message : String(error)
      return failure
    } finally {
      this.transferring = undefined
    }
    for (const { old, next, id } of pairs) {
      next.render()
      for (const handler of new Set([
        this.options.onRendererReplaced,
        target.options.onRendererReplaced,
      ]))
        try {
          handler?.({ id, previous: old, renderer: next })
        } catch (e) {
          report(e)
        }
    }
    adoption.restoreFocus()
    return { ok: true }
  }
  private nested(v: View, a: Area, old?: DockRenderer) {
    const nest = (v.nest = el(this.c.doc, 'div', 'sd-nest'))
    v.host.append(nest)
    const core = new DockCore(a.child!)
    if (old) inherit(core, old.core)
    children.set(core, { defer: !!old, family: this.family })
    const child = (v.child = new DockRenderer(nest, core, {
      ...this.options,
      algorithm: this.core.algorithm,
      theme: this.theme,
      onMode: undefined,
      onActive: undefined,
    }))
    child.parent = { renderer: this, id: a.id }
    v.off = core.subscribe(() => {
      const json = core.serialize()
      if (JSON.stringify(area(this.core.layout, a.id).child) !== json) {
        const result = this.core.execute({ type: 'nest', id: a.id, layout: JSON.parse(json) })
        if (!result.ok) core.load(JSON.stringify(area(this.core.layout, a.id).child))
      }
    })
    return child
  }

  async requestWindow(
    id: string,
    operation: WindowOperation,
    signal?: AbortSignal,
  ): Promise<WindowResult> {
    if (
      this.revoked ||
      !supports(this.options.openWindow, this.options.placement) ||
      !['detach', 'copy', 'newWindow'].includes(operation) ||
      !this.allowed(operation, id) ||
      this.core.mode
    )
      return { ok: false, reason: 'Операция с окном недоступна' }
    if (this.pending.has(id)) return { ok: false, reason: 'Запрос для этого дока уже выполняется' }
    const origin = this.views.get(id)
    if (!origin || signal?.aborted) return { ok: false, reason: 'Док недоступен или операция отменена' }
    const source = this.c.doc.defaultView!
    const controller = new source.AbortController()
    const abort = () => controller.abort()
    const move = operation === 'detach'
    const command = { type: 'detach' as const, id, replacement: makeId() }
    const slot = origin.active
    const saved = area(this.core.layout, id)
    const check = () => {
      ensure(!controller.signal.aborted && !this.destroyed, 'Запрос окна отменён')
      ensure(!this.core.mode && this.allowed(operation, id), 'Операция с окном недоступна')
      const now = area(this.core.layout, id)
      ensure(
        this.views.get(id) === origin &&
          slot === origin.active &&
          now.content === saved.content &&
          !!now.child === !!saved.child,
        'Содержимое дока изменилось',
      )
      return now
    }
    const pending = {
      controller,
      operation,
      slot,
      content: saved.content,
      nested: this.signature(origin),
    }
    this.pending.set(id, pending)
    signal?.addEventListener('abort', abort, { once: true })
    let target: Awaited<ReturnType<typeof resolveWindow>> | undefined
    let child: DockRenderer | undefined
    let committed = false
    const report = (error: unknown) => this.report(String(error))
    try {
      check()
      if (move) {
        const preview = this.core.preview(command)
        if (!preview.ok) throw Error(preview.reason)
      }
      const rect = origin.wrapper.getBoundingClientRect()
      const request: WindowRequest = {
        requestId: makeId(),
        operation,
        areaId: id,
        instanceId: slot?.instanceId ?? null,
        contentType: saved.content,
        source,
        placement: structuredClone(this.options.placement),
        bounds: {
          width: Math.max(420, span(saved.rect, 'x')),
          height: Math.max(300, span(saved.rect, 'y')),
          left: Math.round(source.screenX + rect.left),
          top: Math.round(source.screenY + rect.top),
        },
      }
      target = await resolveWindow(request, this.options.openWindow, controller.signal, report)
      const answer = target.value
      const win = confirmed(request, answer)
      const a = check()
      ensure(!this.windows.has(win), 'Окно уже подключено')
      const d = win.document
      if (!target.external) {
        d.title =
          'SpatialDock · ' +
          (this.c.registry.get(a.content ?? '')?.name ?? translate(this.c.locale, 'Док ') + label(id))
        for (const style of this.c.doc.querySelectorAll<HTMLLinkElement | HTMLStyleElement>(
          'style,link[rel=stylesheet]',
        )) {
          const copy = d.importNode(style, true)
          if ('href' in copy && 'href' in style) copy.href = style.href
          d.head.append(copy)
        }
        d.body.style.cssText = 'margin:0;height:100dvh;width:100vw;display:block;overflow:hidden'
      }
      const state = single(request.bounds.width, request.bounds.height, makeId())
      const item = move ? state.areas[0] : empty(makeId(), state.areas[0].rect, a.control)
      item.rect = state.areas[0].rect
      if (!move) item.content = a.content
      if (operation === 'copy') item.pins = [...a.pins]
      delete item.collapsed
      state.areas = [item]
      const childCore = new DockCore(state, this.core.limits)
      // Prepare the destination shell without invoking a second factory for
      // a live slot. No source node is adopted until all guards succeed.
      children.set(childCore, { defer: false, family: this.family })
      child = new DockRenderer(answer.container, childCore, {
        ...this.options,
        algorithm: this.core.algorithm,
        theme: this.theme,
        onActive: undefined,
        onMode: undefined,
      })
      check()
      confirmed(request, answer)
      if (move) {
        const outcome = this.#transfer(
          child,
          { id, targetId: item.id, side: 'right', replace: true },
          () => {
            check()
            confirmed(request, answer)
          },
        )
        if (!outcome.ok) return outcome
      }
      committed = true
      this.windows.set(win, child)
      child.ownWindow(win, answer.revoked)
      win.addEventListener('pagehide', () => this.windows.delete(win), {
        once: true,
        signal: this.events.signal,
      })
      try {
        if (!target.external) win.focus()
        this.options.onWindow?.(win, child)
      } catch (e) {
        report(e)
      }
      return { ok: true, window: win, renderer: child }
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    } finally {
      this.pending.delete(id)
      signal?.removeEventListener('abort', abort)
      if (!committed) {
        child?.destroy()
        target?.release()
      }
    }
  }
  private ownWindow(win: Window, revoked?: AbortSignal) {
    win.addEventListener('pagehide', () => this.destroy(), { once: true, signal: this.events.signal })
    if (revoked) {
      const hide = () => {
        this.revoked = true
        this.root.hidden = true
        this.root.inert = true
        this.cancelRequests()
        this.gestures.cancel()
        this.popup?.close(false)
        this.report('Хост отозвал подтверждение размещения окна')
      }
      if (revoked.aborted) hide()
      else {
        revoked.addEventListener('abort', hide, { once: true })
        this.events.signal.addEventListener('abort', () => revoked.removeEventListener('abort', hide), {
          once: true,
        })
      }
    }
  }
  private create(a: Area, silent = false) {
    const doc = this.c.doc
    const wrapper = el(doc, 'section', 'sd-area'),
      frame = el(doc, 'div', 'sd-frame'),
      host = el(doc, 'div', 'sd-content')
    wrapper.dataset.id = a.id
    frame.append(host)
    wrapper.append(frame)
    this.plane.append(wrapper)
    const v: View = { wrapper, frame, host, slots: this.cache.get(a.id) ?? new Map() }
    this.cache.delete(a.id)
    this.views.set(a.id, v)
    this.observer.observe(host)
    if (silent || this.deferred) v.entering = true
    else this.emit('attach', { id: a.id, host })
    return v
  }
  private release(id: string, v: View) {
    this.observer.unobserve(v.host)
    v.off?.()
    v.child?.destroy()
    if (v.active) this.emit('unmount', { id, ...v.active })
    if (!v.entering) this.emit('detach', { id, host: v.host })
    if (this.transferring !== id) this.cache.set(id, v.slots)
    for (const op of this.constraints) if (op.id === id) op.release()
    for (const [release, key] of this.locks) if (key === id) release()
    this.activity.forget(this.root, id)
    v.wrapper.remove()
    this.views.delete(id)
  }
  private mount(v: View, a: Area) {
    if (this.deferred) return
    if (v.entering) {
      v.entering = false
      this.emit('attach', { id: a.id, host: v.host })
    }
    const doc = this.c.doc
    const meta = !a.child && a.content ? this.c.registry.get(a.content) : undefined
    let slot = meta ? v.slots.get(meta.id) : undefined
    const type = a.child ? null : a.content
    if (v.failure?.id !== type) {
      v.failure?.node.remove()
      v.failure = undefined
    }
    if (type && !slot && !v.failure) {
      try {
        if (!meta) throw Error('Тип не зарегистрирован')
        const instanceId = makeId()
        const node = meta.create({ doc, areaId: a.id, instanceId })
        if (!(node instanceof doc.defaultView!.HTMLElement) || node.parentNode)
          throw Error('Фабрика должна вернуть новый HTMLElement')
        slot = { node, meta, instanceId }
        v.slots.set(type, slot)
      } catch (error) {
        const message =
          translate(this.c.locale, 'Содержимое «') + type + translate(this.c.locale, '» недоступно')
        const node = el(doc, 'div', 'sd-unavailable', message)
        node.setAttribute('role', 'status')
        v.failure = { id: type, node }
        v.host.append(node)
        this.report(message + ' · ' + String(error))
      }
    }
    if (v.active !== slot) {
      if (v.active) {
        this.emit('unmount', { id: a.id, ...v.active })
        v.active.node.remove()
      }
      v.lastSize = undefined
      v.active = slot
      if (slot) {
        if (slot.node.parentNode !== v.host) v.host.append(slot.node)
        this.emit('mount', { id: a.id, ...slot })
      }
    }
    if (a.child) {
      if (!v.child) {
        this.nested(v, a)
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
    const present = new Set(s.areas.map((a) => a.id))
    for (const [id, v] of this.views) {
      const flight = !present.has(id) ? 'away' : id === moving ? 'inserted' : undefined
      if (v.wrapper.dataset.flight !== flight) {
        if (flight) v.wrapper.dataset.flight = flight
        else delete v.wrapper.dataset.flight
      }
    }
    for (const [id, v] of this.views) {
      if (!present.has(id) && v.placement) {
        v.placement.away = true
        v.chrome = undefined
        this.reportSize(id, v.host, true)
      }
    }
    this.paint(s, null, true)
    for (const op of this.constraints) op.refresh()
  }
  private draw(a: Area, s: Layout, mode: Mode | null, m: Sizing, preview = false) {
    const v = this.views.get(a.id) ?? this.create(a)
    const { wrapper, frame, host } = v
    if (!preview) delete wrapper.dataset.flight
    const focus = mode?.kind === 'focus'
    const folded = !!a.collapsed && !mode
    v.placement = { controller: null, occupied: null, collapsed: folded, corner: 0, edge: 0, shape: '' }
    wrapper.hidden = !!mode && mode.id !== a.id
    if (wrapper.hidden) {
      if (!preview) this.mount(v, a)
      return
    }
    wrapper.setAttribute('aria-label', translate(this.c.locale, 'Док ') + label(a.id))
    wrapper.dataset.active = String(a.id === this.active)
    wrapper.dataset.collapsed = String(folded)
    wrapper.dataset.focus = String(focus)
    const r = a.rect
    const width = mode
        ? Math.max(
            this.root.clientWidth,
            focus ? 0 : Math.max(m.interactive, horizontal(a.control.side) ? m.along : m.across),
          )
        : span(r, 'x'),
      height = mode
        ? Math.max(
            this.root.clientHeight,
            focus ? 0 : Math.max(m.interactive, horizontal(a.control.side) ? m.across : m.along),
          )
        : span(r, 'y')
    box(wrapper, mode ? 0 : r.left, mode ? 0 : r.top, width, height)
    const last = frame.querySelector<HTMLElement>(':scope > .sd-notch')?.dataset
    for (const node of wrapper.querySelectorAll(
      ':scope > .sd-corner,:scope > .sd-edge,:scope > .sd-frame > .sd-notch',
    ))
      node.remove()
    host.hidden = folded
    const style = this.options.appearance?.cornerStyle ?? 'external'
    const w = width - m.gap,
      h = height - m.gap
    const barSide = folded ? sideOf(a) : a.control.side
    const major = horizontal(barSide) ? w : h,
      minor = horizontal(barSide) ? h : w
    const radius = focus ? 0 : m.frameRadius
    const limit = Math.max(0, Math.min(w / 2, h / 2))
    const integrated = style !== 'external' && !mode && !folded
    const diagonal = integrated ? Math.min(radius + m.cornerSize, limit) : 0
    const inset = focus
      ? 0
      : Math.max(0, Math.min(m.border, Math.floor((minor - m.depth) / 2), Math.floor(major / 4)))
    const hit = folded ? 0 : Math.min(m.cornerHit, Math.floor((Math.min(width, height) - 2) / 2))
    const edgeSize = Math.max(1, Math.min(m.edgeHit, Math.floor(Math.min(width, height) / 3)))
    m = { ...m, border: inset, corner: Math.max(m.corner, radius, diagonal) }
    for (const [name, value] of Object.entries({
      'dock-radius': radius,
      'border-width': inset,
      'effective-corner': hit,
      'edge-hit-size': edgeSize,
      hit: m.hit,
      cut: diagonal / Math.SQRT2,
    })) {
      wrapper.style.setProperty('--sd-' + name, px(value))
    }
    wrapper.dataset.cornerStyle = mode || folded ? '' : style
    wrapper.style.setProperty('--sd-diagonal', px(diagonal))
    Object.assign(host.style, { inset: px(inset) })
    v.reusable = undefined
    let reserve = hit
    let actualSide = barSide
    let panelDepth = 0
    const fullArea = !!(!a.child && a.content && this.c.registry.get(a.content)?.fullArea)
    if (!focus && !wrapper.dataset.flight) {
      const {
        host: control,
        reusable,
        side,
        depth,
      } = notch(this.c, a, mode, frame, width - m.gap, height - m.gap, m, last)
      if (this.options.canCommand || a.rules)
        for (const btn of control.querySelectorAll<HTMLButtonElement>('button')) {
          const key = btn.dataset.action
          if (key === 'collapse') btn.disabled ||= !this.enabled(a, key)
          if (key === 'select') btn.disabled ||= !this.allowed('replaceContentReference', a.id)
          if (key === 'selector' || key === 'pins')
            btn.disabled ||= !this.allowed('replaceContentReference', a.id) && !this.allowed('pin', a.id)
          if (key === 'grip')
            btn.disabled ||=
              a.rules?.capabilities?.move === false ||
              (!this.allowed('dock', a.id) && !this.allowed('move', a.id))
        }
      if (!folded && control.dataset.density === 'unified') {
        // Keep the single button clear of corner drag targets.
        const free = Math.max(0, Math.floor((Math.min(width, height) - m.hit - 2) / 2))
        reserve = Math.min(hit, free)
        wrapper.style.setProperty('--sd-effective-corner', px(reserve))
      }
      frame.append(control)
      v.reusable = reusable
      panelDepth = depth
      actualSide = side
      const preference = (key: 'expanded' | 'collapsed') => {
        const { side, align } = a.positions?.[key] ?? this.c.positions?.[key] ?? a.control
        return { side, align }
      }
      const alternate = (key: 'expanded' | 'collapsed') => {
        const vertical = horizontal(preference(key).side)
        return (
          orientedPosition(a.positions, key, vertical) ??
          orientedPosition(this.c.positions, key, vertical)
        )
      }
      v.placement.controller = {
        side,
        align: control.dataset.align as Control['align'],
        mode: control.dataset.density as NonNullable<ContentGeometry['controller']>['mode'],
        expandedPosition: preference('expanded'),
        collapsedPosition: preference('collapsed'),
        expandedAlternate: alternate('expanded'),
        collapsedAlternate: alternate('collapsed'),
      }
      v.placement.shape = [
        m.angle,
        m.radius,
        m.border,
        depth,
        control.style.width,
        control.style.height,
      ].join(',')
      if (fullArea) {
        const left = parseFloat(control.style.left) - inset,
          top = parseFloat(control.style.top) - inset
        v.placement.occupied =
          control.dataset.tile !== undefined
            ? { left: 0, top: 0, right: w, bottom: h }
            : {
                left,
                top,
                right: left + parseFloat(control.style.width),
                bottom: top + parseFloat(control.style.height),
              }
        v.placement.edge = mode ? 0 : Math.max(0, Math.ceil(edgeSize - m.gap / 2 - inset))
        v.placement.corner = Math.max(v.placement.edge, diagonal, radius, reserve)
      } else host.style[side] = px(depth + inset)
    }
    if (integrated) {
      const cut = (side1: string, side2: string) => {
        const depth = !fullArea && (side1 === actualSide || side2 === actualSide) ? panelDepth : 0
        return px(Math.max(0, diagonal - 2 * inset - depth))
      }
      const tl = cut('top', 'left'),
        tr = cut('top', 'right'),
        br = cut('bottom', 'right'),
        bl = cut('bottom', 'left')
      const far = (size: string) => 'calc(100% - ' + size + ')'
      host.style.clipPath =
        'polygon(' +
        [
          tl + ' 0',
          far(tr) + ' 0',
          '100% ' + tr,
          '100% ' + far(br),
          far(br) + ' 100%',
          bl + ' 100%',
          '0 ' + far(bl),
          '0 ' + tl,
        ].join(',') +
        ')'
    } else host.style.clipPath = ''
    if (!mode) {
      const path = style === 'external' ? externalPath(radius, m.cornerGap, m.cornerRadius) : ''
      if (
        !folded &&
        !(a.rules?.capabilities?.split === false && a.rules?.capabilities?.resize === false)
      )
        for (const corner of ['tl', 'tr', 'bl', 'br']) {
          const e = el(this.c.doc, 'div', 'sd-corner')
          if (path) {
            const svg = this.c.doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
            const shape = this.c.doc.createElementNS(svg.namespaceURI, 'path')
            shape.setAttribute('d', path)
            svg.append(shape)
            svg.setAttribute('aria-hidden', 'true')
            svg.style.width = svg.style.height = px(radius)
            e.append(svg)
          }
          e.dataset.corner = corner
          e.dataset.areaId = a.id
          e.title = translate(
            this.c.locale,
            'Внутрь — разделить, в центр соседа с совпадающей стороной — объединить, к краю — расширить. Shift — явное объединение',
          )
          wrapper.append(e)
        }
      if (a.rules?.capabilities?.resize !== false && this.allowed('resize', a.id))
        for (const side of sides) {
          if (r[side] === 0 || r[side] === (horizontal(side) ? s.height : s.width)) continue
          const edge = el(this.c.doc, 'div', 'sd-edge')
          edge.dataset.edge = side
          edge.style[side] = '0'
          // At a junction split the shared square on its bisector. Both the
          // cursor and pointerdown then use the nearest seam, even when scaled.
          const overlap = Math.max(0, edgeSize - reserve)
          if (overlap) {
            const wide = horizontal(side)
            const near = (wide ? r.left : r.top) === 0 ? 0 : overlap
            const far = (wide ? r.right === s.width : r.bottom === s.height) ? 0 : overlap
            const lo = px(near),
              hi = 'calc(100% - ' + px(far) + ')'
            const polygon = {
              top: '0 0,100% 0,' + hi + ' 100%,' + lo + ' 100%',
              bottom: lo + ' 0,' + hi + ' 0,100% 100%,0 100%',
              left: '0 0,100% ' + lo + ',100% ' + hi + ',0 100%',
              right: '0 ' + lo + ',100% 0,100% 100%,0 ' + hi,
            }
            edge.style.clipPath = 'polygon(' + polygon[side] + ')'
          }
          wrapper.append(edge)
        }
    }
    if (!preview) this.mount(v, a)
  }
  getContentGeometry(id: string): ContentGeometry | null {
    const v = this.views.get(id)
    if (!v?.placement || v.entering || this.destroyed) return null
    return contentGeometry(id, v.host, !!v.pendingSize, v.placement)
  }
  private reportSize(id: string, host: HTMLElement, preview: boolean) {
    const v = this.views.get(id)
    if (!v?.placement || v.entering) return
    const detail = contentGeometry(id, host, preview, v.placement)
    const key = JSON.stringify([detail.width, detail.height, v.placement])
    if (v.lastSize === key && !(v.pendingSize && !preview)) return
    v.pendingSize = preview
    v.lastSize = key
    this.emit('resize', detail)
  }
  private paint(s: Layout, mode: Mode | null, preview = false) {
    const m = measure(this.root)
    const common = JSON.stringify([
      m,
      mode,
      this.c.showCollapse,
      this.c.positions,
      this.c.style,
      this.c.locale,
      this.c.vertical,
      this.options.appearance?.cornerStyle,
      mode && [this.root.clientWidth, this.root.clientHeight],
    ])
    const changed: View[] = []
    for (const a of s.areas) {
      const v = this.views.get(a.id)
      if (preview && !v) continue
      if (!preview && v?.wrapper.dataset.flight) delete v.wrapper.dataset.flight
      const r = a.rect
      const rect = [r.left, r.top, r.right, r.bottom].join(',')
      const key =
        common +
        JSON.stringify([
          r.left === 0,
          r.top === 0,
          r.right === s.width,
          r.bottom === s.height,
          a.control,
          a.positions,
          a.rules,
          a.pins,
          a.content,
          a.content && this.c.registry.get(a.content)?.name,
          a.content && this.c.registry.get(a.content)?.fullArea,
          !!a.child,
          a.collapsed?.side,
          v?.wrapper.dataset.flight,
        ])
      const icon = a.content ? this.c.registry.get(a.content)?.icon : undefined
      const reusable =
        preview &&
        (this.options.appearance?.cornerStyle ?? 'external') === 'external' &&
        Math.min(span(r, 'x'), span(r, 'y')) >=
          Math.max(2 * m.cornerHit + 2, 3 * m.edgeHit, m.gap + m.depth + 2 * m.border) &&
        v?.reusable !== undefined &&
        !a.positions &&
        !this.c.positions?.expanded &&
        !a.collapsed &&
        a.control.side === 'top' &&
        a.control.align === 'start' &&
        !v.wrapper.dataset.flight &&
        m.frameRadius <= m.corner &&
        m.frameRadius <= Math.min(span(r, 'x'), span(r, 'y')) / 2 - m.gap &&
        span(r, 'x') - m.gap >= v.reusable
      if (v && v.icon === icon && v.chrome === key && (v.rect === rect || reusable)) {
        if (v.rect !== rect && !mode) {
          box(v.wrapper, r.left, r.top, span(r, 'x'), span(r, 'y'))
          changed.push(v)
        }
        v.rect = rect
        if (!preview) this.mount(v, a)
        if (!preview && (v.pendingSize || v.lastSize === undefined) && !changed.includes(v))
          changed.push(v)
        continue
      }
      this.draw(a, s, mode, m, preview)
      const view = this.views.get(a.id)!
      view.icon = icon
      view.chrome = key
      view.rect = rect
      changed.push(view)
    }
    // Read all client boxes after all writes. ResizeObserver also catches
    // display changes, scrollbars and delayed font or editor layout.
    for (const v of changed)
      this.reportSize(v.wrapper.dataset.id!, v.host, preview && this.gestures.busy)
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
      this.exit = button(this.c, 'exit', translate(this.c.locale, 'Выйти из фокуса'), 'exit')
      this.exit.className = 'sd-exit'
      this.exit.append(el(this.c.doc, 'span', '', translate(this.c.locale, 'Выйти из фокуса')))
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
    if (!this.fitting && !this.editing) this.popup?.close(false)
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
    box(
      this.plane,
      0,
      0,
      mode ? this.root.clientWidth : s.width,
      mode ? this.root.clientHeight : s.height,
    )
    for (const [id, v] of this.views) if (!s.areas.some((a) => a.id === id)) this.release(id, v)
    this.paint(s, mode)
    for (const [id, p] of this.pending) {
      if (id === this.transferring) continue
      const a = s.areas.find((a) => a.id === id)
      if (
        !a ||
        a.content !== p.content ||
        this.signature(this.views.get(id)!) !== p.nested ||
        this.views.get(id)?.active !== p.slot ||
        !this.allowed(p.operation, id)
      )
        p.controller.abort()
    }
    if (this.popup) this.popup.reanchor(this.views.get(this.popup.ownerId)?.frame)
    for (const op of this.constraints) op.refresh()
    this.activity.refresh()
    if (action && mode?.kind !== 'focus') {
      const buttons = this.views
        .get(focusOwner ?? '')
        ?.frame.querySelectorAll<HTMLButtonElement>(':scope > .sd-notch button')
      const match = [...(buttons ?? [])].find(
        (b) =>
          b.dataset.action === (action === 'exit' ? 'menu' : action) &&
          b.dataset.content === active?.dataset.content,
      )
      ;(match ?? [...(buttons ?? [])].find((b) => b.dataset.action === 'menu'))?.focus({
        preventScroll: true,
      })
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
    this.cancelRequests()
    this.#authority.dispose()
    this.family.delete(this)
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
    this.c.doc.defaultView!.clearTimeout(this.timer)
    this.toast?.remove()
    this.windows.clear()
    this.root.remove()
  }
}
