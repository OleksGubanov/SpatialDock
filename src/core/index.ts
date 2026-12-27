import { checkAction, checkEffects, equalize } from './rules.js'
import { authorize, register } from './authority.js'
import { expand, type Extension } from './expand.js'
import { compress } from './pressure.js'
import { collapse, cut, fit, join, remove, insertEdge, restore, snap } from './geometry.js'
import {
  area,
  axisOf,
  defaults,
  defaultControl,
  empty,
  end,
  ensure,
  minimum,
  sides,
  span,
  start,
  validate,
  type Area,
  type ControllerPositions,
  opposite,
  thickness,
  type Algorithm,
  type Control,
  type Layout,
  type Metrics,
  type DockRules,
  sizeLocked,
  type Side,
} from './model.js'
export * from './model.js'
export { boundary, fit, snap } from './geometry.js'

export type Mode = { kind: 'maximize' | 'focus'; id: string }
export type Command =
  | { type: 'split'; id: string; side: Side; at?: number; newId: string; content?: string | null }
  | { type: 'join' | 'partialJoin' | 'swap'; id: string; target: string }
  | ({ type: 'expand'; id: string } & Extension)
  | {
      type: 'resize'
      scope?: 'boundary' | 'segment'
      along?: number
      algorithm?: Algorithm
      id: string
      side: Side
      at: number
      threshold?: number
    }
  | { type: 'equalize'; id: string; side: Side; group?: boolean }
  | { type: 'configure'; id: string; rules: DockRules }
  | { type: 'snap'; id: string; side: Side; at: number; threshold?: number }
  | {
      type: 'dock' | 'move'
      id: string
      target: string
      side: Side
      fraction?: number
      scope?: 'area' | 'edge'
    }
  | { type: 'close' | 'detach'; id: string; replacement: string }
  | { type: 'attach'; id: string; item: Area; side: Side; replace?: boolean }
  | { type: 'positions'; id: string; positions: ControllerPositions }
  | { type: 'collapse'; id: string; orientation?: 'vertical' | 'horizontal'; preferredSide?: Side }
  | { type: 'restore' | 'maximize' | 'focus'; id: string }
  | { type: 'restoreMaximized' | 'exit' | 'undo' | 'redo' }
  | { type: 'control'; id: string; patch: Partial<Control>; group?: string }
  | { type: 'pin'; id: string; content: string; pinned: boolean }
  | { type: 'replaceContentReference'; id: string; content: string | null }
  | { type: 'nest'; id: string; layout: Layout | null }

export type Result = { ok: true; layout: Layout; mode: Mode | null } | { ok: false; reason: string }
export type Guard = (removed: Area[], action: Command | 'import') => boolean | void
type Transition = { layout: Layout; mode: Mode | null }
const viewCommands = ['replaceContentReference', 'pin', 'control']
function change(s: Layout, cmd: Command, m: Metrics, algorithm: Algorithm) {
  ensure('id' in cmd, 'Нужен ID дока')
  const a = area(s, cmd.id)
  checkAction(a, cmd)
  if ('side' in cmd) ensure(sides.includes(cmd.side), 'Неизвестная сторона')
  if ('target' in cmd) {
    const b = area(s, cmd.target)
    if (cmd.type === 'swap') checkAction(b, cmd)
    ensure(a !== b, 'Выберите другой док')
    ensure(
      (!a.collapsed || cmd.type === 'move' || cmd.type === 'dock') && !b.collapsed,
      'Сначала разверните оба дока',
    )
  }
  if (cmd.type === 'close' || cmd.type === 'detach')
    ensure(cmd.replacement !== cmd.id, 'Для пустого дока нужен новый ID')
  if (a.collapsed)
    ensure(
      [
        'restore',
        'move',
        'dock',
        'positions',
        'configure',
        'resize',
        'snap',
        'close',
        'detach',
        'control',
        'pin',
        'replaceContentReference',
      ].includes(cmd.type),
      'Сначала разверните док',
    )
  switch (cmd.type) {
    case 'split': {
      const axis = axisOf(cmd.side)
      const b = empty(cmd.newId, { ...a.rect }, a.control)
      b.content = cmd.content === undefined ? a.content : cmd.content
      if (cmd.content === undefined) b.pins = [...a.pins]
      const pos =
        cmd.at === undefined
          ? Math.round((a.rect[start(axis)] + a.rect[end(axis)]) / 2)
          : snap(s, axis, cmd.at, m.snap)
      cut(a, b, cmd.side, pos, m, cmd.at === undefined)
      s.areas.push(b)
      break
    }
    case 'expand':
      expand(s, a, cmd, m)
      break
    case 'join':
    case 'partialJoin':
      join(s, a, area(s, cmd.target), cmd.type === 'partialJoin', m)
      break
    case 'swap': {
      const b = area(s, cmd.target)
      ;[a.rect, b.rect] = [b.rect, a.rect]
      break
    }
    case 'move':
    case 'dock': {
      const b = area(s, cmd.target)
      remove(s, a, m)
      if (a.collapsed) {
        const axis = axisOf(cmd.side),
          depth = thickness(a, m)
        ensure(span(b.rect, axis) >= minimum(b, axis, m) + depth, 'Нет места для полосы у этой стороны')
        a.rect = { ...b.rect }
        const cut = b.rect[cmd.side] + (cmd.side === start(axis) ? depth : -depth)
        a.rect[opposite[cmd.side]] = cut
        b.rect[cmd.side] = cut
        a.collapsed = { side: cmd.side, ratio: a.collapsed.ratio }
        s.areas.push(a)
        break
      }
      const axis = axisOf(cmd.side),
        k = cmd.fraction ?? 0.5
      ensure(k > 0 && k < 1, 'Доля должна быть между нулём и единицей')
      if (cmd.scope === 'edge') insertEdge(s, b, a, cmd.side, k, m)
      else
        cut(
          b,
          a,
          cmd.side,
          b.rect[cmd.side] + (cmd.side === start(axis) ? 1 : -1) * span(b.rect, axis) * k,
          m,
        )
      s.areas.push(a)
      break
    }
    case 'close':
    case 'detach':
      if (s.areas.length === 2) {
        const other = s.areas.find((b) => b !== a)!
        if (other.collapsed) {
          s.areas = [other, empty(cmd.replacement, { ...a.rect }, a.control)]
          break
        }
      }
      if (s.areas.length === 1) {
        s.areas = [empty(cmd.replacement, { ...a.rect }, a.control)]
      } else {
        try {
          remove(s, a, m)
        } catch {
          // A mosaic with no rectangular recipient can still release the content.
          s.areas[s.areas.indexOf(a)] = empty(cmd.replacement, { ...a.rect }, a.control)
          if (a.collapsed) Object.assign(s, fit(s, s.width, s.height, m))
        }
      }
      break
    case 'attach': {
      const b = structuredClone(cmd.item)
      delete b.collapsed
      if (cmd.replace) {
        ensure(a.content === null && !a.child && !a.pins.length, 'Замещающий док уже используется')
        b.rect = { ...a.rect }
        s.areas[s.areas.indexOf(a)] = b
      } else {
        const axis = axisOf(cmd.side)
        const n = span(a.rect, axis)
        const needed = minimum(b, axis, m) + minimum(a, axis, m)
        if (needed > n) {
          const next = fit(
            s,
            s.width * (axis === 'x' ? needed / n : 1) + 1,
            s.height * (axis === 'y' ? needed / n : 1) + 1,
            m,
          )
          Object.assign(s, next)
        }
        const target = area(s, cmd.id)
        cut(target, b, cmd.side, (target.rect[start(axis)] + target.rect[end(axis)]) / 2, m)
        s.areas.push(b)
      }
      break
    }
    case 'configure': {
      a.rules = structuredClone(cmd.rules)
      validate(s)
      for (const axis of ['x', 'y'] as const)
        ensure(
          !sizeLocked(a, axis) || minimum(a, axis, m) <= span(a.rect, axis),
          'Минимум превышает закреплённый размер',
        )
      Object.assign(s, fit(s, s.width, s.height, m))
      break
    }
    case 'equalize':
      equalize(s, a, cmd.side, cmd.group ?? false, m)
      break
    case 'snap':
    case 'resize':
      if (cmd.type === 'resize' && cmd.algorithm !== undefined) {
        ensure(
          cmd.algorithm === 'proportional' || cmd.algorithm === 'sequential',
          'Неизвестный алгоритм сжатия',
        )
        algorithm = cmd.algorithm
      }
      compress(
        s,
        a,
        cmd.side,
        cmd.at,
        m,
        algorithm,
        cmd.threshold,
        cmd.type === 'resize' ? cmd.scope : undefined,
        cmd.type === 'resize' ? cmd.along : undefined,
      )
      break
    case 'positions':
      if (Object.keys(cmd.positions).length) a.positions = structuredClone(cmd.positions)
      else delete a.positions
      break
    case 'collapse':
      ensure(
        cmd.orientation === undefined ||
          cmd.orientation === 'vertical' ||
          cmd.orientation === 'horizontal',
        'Неизвестная ориентация полосы',
      )
      ensure(
        cmd.preferredSide === undefined || sides.includes(cmd.preferredSide),
        'Неизвестная сторона полосы',
      )
      collapse(s, a, m, cmd.orientation, cmd.preferredSide)
      break
    case 'restore':
      restore(s, a, m)
      break
    case 'pin':
      if (cmd.pinned && !a.pins.includes(cmd.content)) a.pins.push(cmd.content)
      if (!cmd.pinned) a.pins = a.pins.filter((k) => k !== cmd.content)
      break
    case 'replaceContentReference':
      a.content = cmd.content
      break
    case 'control': {
      ensure(!a.collapsed || !('side' in cmd.patch), 'Сначала разверните док для смены стороны')
      ensure(
        Object.keys(cmd.patch).every((k) => Object.hasOwn(defaultControl, k)),
        'Неизвестное свойство панели',
      )
      ensure(
        cmd.group === undefined || (typeof cmd.group === 'string' && cmd.group.length > 0),
        'Некорректная группа',
      )
      Object.assign(a.control, structuredClone(cmd.patch))
      Object.assign(s, fit(s, s.width, s.height, m))
      break
    }
    case 'nest':
      if (cmd.layout) a.child = structuredClone(cmd.layout)
      else delete a.child
      break
    default:
      throw new Error('Неизвестная операция')
  }
}

// v1 is an import format only. Never let its per-area styling affect fit.
function migrate(initial: Layout, metrics: Metrics): Layout {
  const s = structuredClone(initial)
  const seen = new Set<Layout>()
  const legacy: Layout[] = []
  function visit(layout: Layout, depth: number) {
    ensure(
      depth < 32 && !seen.has(layout) && Array.isArray(layout?.areas),
      'Некорректная вложенная раскладка',
    )
    seen.add(layout)
    const old = Number(layout.version) === 1 && typeof layout.version === 'number'
    if (old) layout.version = 2
    for (const a of layout.areas) {
      if (old) {
        const { side, align, order, display } = a.control
        a.control = { side, align, order, display }
      }
      if (a.child) visit(a.child, depth + 1)
    }
    if (old) legacy.push(layout)
  }
  visit(s, 0)
  validate(s)
  for (const layout of legacy)
    for (const a of [...layout.areas]) {
      if (a.collapsed && a.collapsed.side !== a.control.side)
        restore(layout, area(layout, a.id), metrics)
    }
  validate(s)
  return s
}

export class DockCore {
  private source: Layout
  private previous: Layout[] = []
  private future: Layout[] = []
  private active: Mode | null = null
  private w: number
  private h: number
  private metrics: Metrics
  private listeners = new Set<() => void>()
  private guards = new Set<Guard>()
  private changing = false
  private controlGroup?: string
  private strategy: Algorithm = 'proportional'
  get algorithm() {
    return this.strategy
  }
  setAlgorithm(value: Algorithm) {
    ensure(!this.changing, 'Операция уже выполняется')
    ensure(value === 'proportional' || value === 'sequential', 'Неизвестный алгоритм сжатия')
    if (value === this.strategy) return
    this.strategy = value
    this.notify()
  }
  constructor(
    initial: Layout,
    { algorithm = 'proportional', ...metrics }: Partial<Metrics> & { algorithm?: Algorithm } = {},
  ) {
    this.setAlgorithm(algorithm)
    ensure(
      metrics.collapseSnapThreshold === undefined ||
        (Number.isSafeInteger(metrics.collapseSnapThreshold) && metrics.collapseSnapThreshold >= 0),
      'Недопустимый порог',
    )
    this.metrics = { ...defaults, ...metrics }
    ensure(
      metrics.interactive === undefined ||
        (Number.isSafeInteger(metrics.interactive) && metrics.interactive > 0),
      'Некорректный минимум управления',
    )
    this.w = initial.width
    this.h = initial.height
    this.source = fit(migrate(initial, this.metrics), this.w, this.h, this.metrics)
    register(this, {
      lock: () => {
        ensure(!this.changing, 'Операция уже выполняется')
        this.changing = true
      },
      unlock: () => {
        this.changing = false
      },
      plan: (cmd) => {
        const { layout } = this.plan(cmd)
        this.allow(layout, cmd)
        return layout
      },
      publish: (s) => {
        this.source = s
        this.previous = []
        this.future = []
        this.controlGroup = undefined
      },
      notify: () => this.notify(),
      copyHistory: (old) => {
        this.source = structuredClone(old.source)
        this.previous = structuredClone(old.previous)
        this.future = structuredClone(old.future)
      },
    })
  }
  get layout() {
    return fit(this.source, this.w, this.h, this.metrics)
  }
  get mode() {
    return this.active ? { ...this.active } : null
  }
  retains(id: string) {
    return [this.source, ...this.previous, ...this.future].some((s) => s.areas.some((a) => a.id === id))
  }
  get canUndo() {
    return !this.active && this.previous.length > 0
  }
  get canRedo() {
    return !this.active && this.future.length > 0
  }
  get limits() {
    return { ...this.metrics }
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  beforeRemove(guard: Guard) {
    this.guards.add(guard)
    return () => {
      this.guards.delete(guard)
    }
  }
  private notify() {
    for (const f of this.listeners) {
      try {
        f()
      } catch (error) {
        console.error('SpatialDock observer', error)
      }
    }
  }
  viewport(w: number, h: number, metrics: Partial<Metrics> = {}) {
    ensure(!this.changing, 'Операция уже выполняется')
    const m = { ...this.metrics, ...metrics }
    ensure(
      Object.values(m).every((x) => Number.isSafeInteger(x) && x >= 0) &&
        m.strip > 0 &&
        (m.interactive === undefined || m.interactive > 0) &&
        m.along > 0 &&
        m.across > 0,
      'Некорректные метрики',
    )
    if (w === this.w && h === this.h && JSON.stringify(m) === JSON.stringify(this.metrics)) return
    fit(this.source, w, h, m)
    this.w = w
    this.h = h
    this.metrics = m
    this.notify()
  }
  serialize() {
    return JSON.stringify(this.source)
  }
  private plan(cmd: Command): Transition {
    const layout = this.layout
    if (cmd.type === 'exit' || cmd.type === 'restoreMaximized') {
      ensure(this.active, 'Нет временного режима')
      return { layout, mode: null }
    }
    if (cmd.type === 'maximize' || cmd.type === 'focus') {
      area(layout, cmd.id)
      ensure(!this.active || this.active.id === cmd.id, 'Уже увеличен другой док')
      return { layout, mode: this.active?.kind === cmd.type ? null : { kind: cmd.type, id: cmd.id } }
    }
    ensure(
      !this.active || viewCommands.includes(cmd.type),
      'Выйдите из временного режима для изменения раскладки',
    )
    if (cmd.type === 'undo' || cmd.type === 'redo') {
      const next = (cmd.type === 'undo' ? this.previous : this.future).at(-1)
      ensure(next, 'Нет действия для отмены или повтора')
      return { layout: fit(next, this.w, this.h, this.metrics), mode: null }
    }
    const guarded = layout.areas.filter((a) => a.rules).map((a) => ({ ...a, rect: { ...a.rect } }))
    const checkFolds =
      this.metrics.collapseSnapThreshold && (cmd.type === 'resize' || cmd.type === 'snap')
        ? layout.areas.filter((a) => !a.collapsed)
        : []
    change(layout, cmd, this.metrics, this.strategy)
    for (const a of checkFolds) if (a.collapsed) authorize(this, { type: 'collapse', id: a.id }, true)
    checkEffects(
      cmd.type === 'configure' ? guarded.filter((a) => a.id !== cmd.id) : guarded,
      layout,
      cmd,
    )
    validate(layout, this.metrics)
    return { layout, mode: this.mode }
  }
  // Return a disposable snapshot, using exactly the same removal routine as
  // move/dock. No guard, subscriber, history entry or host lifecycle callback.
  previewExtraction(id: string): Result {
    try {
      ensure(!this.active, 'Выйдите из временного режима')
      const layout = this.layout,
        source = area(layout, id)
      ensure(source.rules?.capabilities?.move !== false, 'Перенос запрещён')
      remove(layout, source, this.metrics)
      validate(layout, this.metrics)
      return { ok: true, layout, mode: null }
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    }
  }
  preview(cmd: Command): Result {
    try {
      authorize(this, cmd, true)
      return { ok: true, ...this.plan(cmd) }
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    }
  }
  private allow(next: Layout, cmd: Command | 'import') {
    const removed = this.source.areas.filter((a) => !next.areas.some((b) => b.id === a.id))
    if (removed.length)
      for (const guard of this.guards)
        ensure(
          guard(structuredClone(removed), structuredClone(cmd)) !== false,
          'Внешнее приложение отменило закрытие',
        )
  }
  private transaction(work: () => void): Result {
    if (this.changing) return { ok: false, reason: 'Операция уже выполняется' }
    try {
      this.changing = true
      work()
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : String(e) }
    } finally {
      this.changing = false
    }
    this.notify()
    return { ok: true, layout: this.layout, mode: this.mode }
  }
  execute(cmd: Command): Result {
    return this.transaction(() => {
      const prepare = authorize(this, cmd)
      const next = this.plan(cmd)
      this.allow(next.layout, cmd)
      prepare?.()
      const group = cmd.type === 'control' && cmd.group ? JSON.stringify([cmd.id, cmd.group]) : undefined
      if (!group || group !== this.controlGroup) this.controlGroup = undefined
      if (cmd.type === 'undo' || cmd.type === 'redo') {
        const undo = cmd.type === 'undo'
        ;(undo ? this.future : this.previous).push(this.source)
        this.source = (undo ? this.previous : this.future).pop()!
      } else if (!['focus', 'maximize', 'exit', 'restoreMaximized'].includes(cmd.type)) {
        if (cmd.type === 'attach' || cmd.type === 'detach') {
          // Never let an old snapshot resurrect a live instance owned by another window.
          this.previous = []
          this.future = []
        } else if (JSON.stringify(this.layout) !== JSON.stringify(next.layout)) {
          if (!group || this.controlGroup !== group) this.previous.push(this.source)
          this.controlGroup = group
          if (this.previous.length > 100) this.previous.shift()
          this.future = []
        } else {
          // A round trip in viewport coordinates must not overwrite the source geometry.
          return
        }
        this.source = next.layout
      }
      this.active = next.mode
    })
  }
  load(json: string): Result {
    return this.transaction(() => {
      ensure(!this.active, 'Выйдите из временного режима')
      const imported = authorize(this, { type: 'import' })
      const input = JSON.parse(json) as Layout
      const parsed = migrate(input, this.metrics)
      fit(parsed, this.w, this.h, this.metrics)
      this.allow(parsed, 'import')
      this.controlGroup = undefined
      this.source = parsed
      imported?.()
      this.previous = []
      this.future = []
    })
  }
}
