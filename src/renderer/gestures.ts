import {
  adjacent,
  area,
  axisOf,
  clamp,
  span,
  type Area,
  type Command,
  type DockCore,
  type Layout,
  type Rect,
  type Side,
} from '../core/index.js'
import { box, el } from './controls.js'

interface Drag {
  pointer: number
  source: Area
  layout: Layout
  handle: HTMLElement
  x: number
  y: number
  newId: string
  command?: Command
}
export const makeId = () =>
  globalThis.crypto.randomUUID?.() ??
  Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), (x) =>
    x.toString(16).padStart(8, '0'),
  ).join('-')
function atPoint(s: Layout, x: number, y: number) {
  return s.areas.find(({ rect: r }) => x >= r.left && x < r.right && y >= r.top && y < r.bottom)
}
function choose(d: Drag, x: number, y: number): { cmd: Command; label: string } {
  const { source: a, handle, layout } = d,
    id = a.id
  const { edge, corner } = handle.dataset
  if (edge) {
    const side = edge as Side
    return {
      cmd: { type: 'resize', id, side, at: a.rect[side] + (axisOf(side) === 'x' ? x - d.x : y - d.y) },
      label: 'Размер',
    }
  }
  const b = atPoint(layout, x, y)
  if (!b) throw Error('Вне рабочей области')
  if (corner) {
    if (a === b) {
      const vertical = Math.abs(x - d.x) > Math.abs(y - d.y)
      const side = vertical
        ? corner[1] === 'l'
          ? 'left'
          : 'right'
        : corner[0] === 't'
          ? 'top'
          : 'bottom'
      return {
        cmd: { type: 'split', id, side, at: vertical ? x : y, newId: d.newId },
        label: 'Разделить',
      }
    }
    return { cmd: { type: 'partialJoin', id, target: b.id }, label: 'Объединить' }
  }
  if (a === b) throw Error('Перенесите в другой док')
  const u = (x - b.rect.left) / span(b.rect, 'x'),
    v = (y - b.rect.top) / span(b.rect, 'y')
  const nearest = Math.min(u, v, 1 - u, 1 - v)
  if (nearest > 0.27) return { cmd: { type: 'swap', id, target: b.id }, label: 'Поменять местами' }
  const side = nearest === u ? 'left' : nearest === v ? 'top' : nearest === 1 - u ? 'right' : 'bottom'
  const type = adjacent(a.rect, b.rect) ? 'dock' : 'move'
  return {
    cmd: { type, id, side, target: b.id, fraction: clamp(nearest * 2, 0.25, 0.5) },
    label: 'Пристыковать',
  }
}
export class Gestures {
  private drag?: Drag
  constructor(
    private plane: HTMLElement,
    private core: DockCore,
    private commit: (cmd: Command) => void,
    signal: AbortSignal,
  ) {
    plane.addEventListener('pointerdown', (e) => this.down(e), { signal })
    plane.addEventListener('pointermove', (e) => this.move(e), { signal })
    plane.addEventListener(
      'pointerup',
      (e) => {
        if (this.drag?.pointer !== e.pointerId) return
        this.move(e)
        const command = this.drag.command
        this.cancel()
        if (command) this.commit(command)
      },
      { signal },
    )
    for (const event of ['lostpointercapture', 'pointercancel'] as const)
      plane.addEventListener(
        event,
        (e) => {
          if (this.drag?.pointer === e.pointerId) this.cancel()
        },
        { signal },
      )
    plane.ownerDocument.defaultView!.addEventListener('blur', () => this.cancel(), { signal })
  }
  private point(e: PointerEvent) {
    const r = this.plane.getBoundingClientRect()
    return { x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) }
  }
  private down(e: PointerEvent) {
    if (this.drag || e.button !== 0 || !e.isPrimary || this.core.mode) return
    const handle = (e.target as Element).closest<HTMLElement>(
      '.sd-area > .sd-corner,.sd-area > .sd-edge,.sd-controls > [data-action=grip]',
    )
    if (!handle || handle.closest('.sd-plane') !== this.plane || handle.matches(':disabled')) return
    const layout = this.core.layout
    const source = area(layout, handle.closest<HTMLElement>('.sd-area')!.dataset.id!)
    e.preventDefault()
    this.plane.setPointerCapture(e.pointerId)
    handle.dataset.drag = ''
    this.drag = { source, layout, handle, pointer: e.pointerId, ...this.point(e), newId: makeId() }
  }
  private clear() {
    for (const node of this.plane.querySelectorAll(':scope > .sd-preview,:scope > .sd-hint'))
      node.remove()
  }
  private mark(r: Rect, invalid = false) {
    const overlay = el(this.plane.ownerDocument, 'div', 'sd-preview')
    if (invalid) overlay.dataset.invalid = ''
    box(overlay, r.left, r.top, span(r, 'x'), span(r, 'y'))
    this.plane.append(overlay)
  }
  private move(e: PointerEvent) {
    const d = this.drag
    if (!d || e.pointerId !== d.pointer) return
    this.clear()
    d.command = undefined
    const { x, y } = this.point(e)
    if (Math.hypot(x - d.x, y - d.y) < 5) return
    const hint = el(this.plane.ownerDocument, 'div', 'sd-hint')
    try {
      const { cmd, label } = choose(d, x, y)
      const r = this.core.preview(cmd)
      if (!r.ok) throw Error(r.reason)
      d.command = cmd
      const primary = area(r.layout, cmd.type === 'split' ? cmd.newId : d.source.id)
      if (cmd.type === 'resize' || cmd.type === 'swap') {
        for (const b of r.layout.areas)
          if (JSON.stringify(b.rect) !== JSON.stringify(area(d.layout, b.id).rect)) this.mark(b.rect)
      } else this.mark(primary.rect)
      hint.textContent =
        (cmd.type === 'partialJoin' && d.layout.areas.length === r.layout.areas.length
          ? 'Расширить'
          : label) +
        ' · ' +
        span(primary.rect, 'x') +
        ' × ' +
        span(primary.rect, 'y')
    } catch (error) {
      hint.textContent = error instanceof Error ? error.message : 'Недопустимая цель'
      this.mark(atPoint(d.layout, x, y)?.rect ?? d.source.rect, true)
    }
    this.plane.append(hint)
    const r = this.plane.parentElement!
    hint.style.left = clamp(x + 16, r.scrollLeft, r.scrollLeft + r.clientWidth - hint.offsetWidth) + 'px'
    hint.style.top = clamp(y + 18, r.scrollTop, r.scrollTop + r.clientHeight - hint.offsetHeight) + 'px'
  }
  cancel() {
    const d = this.drag
    if (!d) return false
    this.drag = undefined
    delete d.handle.dataset.drag
    if (this.plane.hasPointerCapture(d.pointer)) this.plane.releasePointerCapture(d.pointer)
    this.clear()
    return true
  }
}
