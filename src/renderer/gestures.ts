import {
  adjacent,
  area,
  axisOf,
  boundary,
  cross,
  start,
  end,
  clamp,
  span,
  sides,
  type Area,
  type Command,
  type DockCore,
  type Layout,
  type Rect,
  type Side,
} from '../core/index.js'
import { FlyingControl } from './flight.js'
import { box, el, px } from './controls.js'

import type { Operation } from '../themes/index.js'

interface Drag {
  invalid?: string
  flight?: FlyingControl
  extracted?: Layout
  moved?: boolean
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
  const b = atPoint(d.extracted ?? layout, x, y)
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
  // Compare physical distances first. On small targets keep a normal
  // insertion band and a central exchange zone even beside a long edge.
  const near = sides
    .map((side) => ({ side, distance: Math.abs(b.rect[side] - (axisOf(side) === 'x' ? x : y)) }))
    .filter((e) => e.distance < Math.min(16, 0.13 * span(b.rect, axisOf(e.side))))
    .sort((p, q) => p.distance - q.distance)[0]
  if (near)
    return {
      cmd: { type: 'dock', scope: 'edge', side: near.side, id, target: b.id, fraction: 1 / 3 },
      label: 'Вдоль ребра',
    }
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
    private reflow: (s: Layout, moving?: string) => void,
    private cancelKey: () => string,
  ) {
    plane.ownerDocument.addEventListener(
      'keydown',
      (e) => {
        if (!this.drag || (e.key !== 'Escape' && e.key !== this.cancelKey())) return
        e.preventDefault()
        e.stopImmediatePropagation()
        this.cancel()
      },
      { capture: true, signal },
    )
    plane.ownerDocument.addEventListener(
      'pointerout',
      (e) => {
        if (this.drag && e.relatedTarget === null && e.pointerId === this.drag.pointer) this.cancel()
      },
      { signal },
    )
    plane.addEventListener(
      'pointerover',
      (e) => {
        if (this.drag) return
        const edge = (e.target as Element).closest<HTMLElement>('.sd-edge')
        if (edge?.closest('.sd-plane') !== plane) return
        this.clear()
        const layout = core.layout
        this.line(
          layout,
          area(layout, edge.closest<HTMLElement>('.sd-area')!.dataset.id!),
          edge.dataset.edge as Side,
          true,
        )
      },
      { signal },
    )
    plane.addEventListener(
      'pointerout',
      (e) => {
        if (!this.drag && (e.target as Element).closest('.sd-plane') === plane) this.clear()
      },
      { signal },
    )
    plane.addEventListener('pointerdown', (e) => this.down(e), { signal })
    plane.addEventListener('pointermove', (e) => this.move(e), { signal })
    plane.addEventListener(
      'pointerup',
      (e) => {
        if (this.drag?.pointer !== e.pointerId) return
        this.move(e)
        const command = this.drag?.command
        this.cancel(!command)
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
    return {
      x: Math.round(((e.clientX - r.left) * this.plane.offsetWidth) / r.width),
      y: Math.round(((e.clientY - r.top) * this.plane.offsetHeight) / r.height),
    }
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
    this.clear()
    if (handle.dataset.edge) this.line(layout, source, handle.dataset.edge as Side, true)
    this.drag = { source, layout, handle, pointer: e.pointerId, ...this.point(e), newId: makeId() }
  }
  private clear() {
    for (const node of this.plane.querySelectorAll(
      ':scope > .sd-preview,:scope > .sd-hint,:scope > .sd-line',
    ))
      node.remove()
  }
  private line(layout: Layout, a: Area, side: Side, hover = false) {
    const axis = axisOf(side),
      along = cross(axis)
    const members = [...boundary(layout, a, side).keys()]
    const from = Math.min(...members.map((b) => b.rect[start(along)]))
    const to = Math.max(...members.map((b) => b.rect[end(along)]))
    const line = el(this.plane.ownerDocument, 'div', hover ? 'sd-line' : 'sd-line sd-preview')
    line.dataset.operation = 'resize'
    line.dataset.axis = axis
    line.style[start(along)] = px(from)
    line.style[start(axis)] = px(a.rect[side])
    line.style[axis === 'x' ? 'height' : 'width'] = px(to - from)
    this.plane.append(line)
  }
  private mark(r: Rect, operation: Operation, invalid = false) {
    const overlay = el(this.plane.ownerDocument, 'div', 'sd-preview')
    overlay.dataset.operation = operation
    if (invalid) overlay.dataset.invalid = ''
    box(overlay, r.left, r.top, span(r, 'x'), span(r, 'y'))
    this.plane.append(overlay)
  }
  private move(e: PointerEvent) {
    const d = this.drag
    if (!d || e.pointerId !== d.pointer) return
    const win = this.plane.ownerDocument.defaultView!
    if (e.clientX < 0 || e.clientY < 0 || e.clientX >= win.innerWidth || e.clientY >= win.innerHeight) {
      this.cancel()
      return
    }
    this.clear()
    d.command = undefined
    const { x, y } = this.point(e)
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 5 && !d.handle.dataset.edge) return
    d.moved = true
    const grip = d.handle.dataset.action === 'grip'
    const hint = el(this.plane.ownerDocument, 'div', 'sd-hint')
    try {
      if (grip) {
        if (!d.flight) {
          const result = this.core.previewExtraction(d.source.id)
          if (result.ok) d.extracted = result.layout
          else d.invalid = result.reason
          d.flight = new FlyingControl(this.plane, d.handle, d.x, d.y)
        }
        d.flight.place(x, y)
        if (d.invalid) throw Error(d.invalid)
      }
      const { cmd, label } = choose(d, x, y)
      const r = this.core.preview(cmd)
      if (!r.ok) throw Error(r.reason)
      d.command = cmd
      if (grip) this.reflow(r.layout, d.source.id)
      const primary = area(r.layout, cmd.type === 'split' ? cmd.newId : d.source.id)
      if (cmd.type === 'resize') {
        this.reflow(r.layout)
        this.mark(primary.rect, 'resize')
        this.line(r.layout, primary, cmd.side)
      } else if (cmd.type === 'swap') {
        for (const b of r.layout.areas)
          if (JSON.stringify(b.rect) !== JSON.stringify(area(d.layout, b.id).rect))
            this.mark(b.rect, 'move')
      } else
        this.mark(
          primary.rect,
          cmd.type === 'split' ? 'split' : cmd.type === 'partialJoin' ? 'join' : 'move',
        )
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
      if (d.handle.dataset.edge) this.reflow(d.layout)
      if (grip && d.extracted) this.reflow(d.extracted, d.source.id)
      const target = atPoint(d.extracted ?? d.layout, x, y)
      if (target) this.mark(target.rect, 'invalid', true)
    }
    this.plane.append(hint)
    const r = this.plane.parentElement!
    hint.style.left = clamp(x + 16, r.scrollLeft, r.scrollLeft + r.clientWidth - hint.offsetWidth) + 'px'
    hint.style.top = clamp(y + 18, r.scrollTop, r.scrollTop + r.clientHeight - hint.offsetHeight) + 'px'
  }
  cancel(rollback = true) {
    const d = this.drag
    if (!d) {
      this.clear()
      return false
    }
    this.drag = undefined
    d.flight?.remove()
    delete d.handle.dataset.drag
    if (this.plane.hasPointerCapture(d.pointer)) this.plane.releasePointerCapture(d.pointer)
    this.clear()
    if (rollback && d.moved && (d.handle.dataset.edge || d.flight)) this.reflow(d.layout)
    return true
  }
}
