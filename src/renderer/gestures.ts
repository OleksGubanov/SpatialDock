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
  type Result,
  type Side,
} from '../core/index.js'
import { FlyingControl } from './flight.js'
import { box, el, px } from './controls.js'

import type { Operation } from '../themes/index.js'

export type ResizeModifier = 'Shift' | 'Alt' | 'Control' | 'Meta'
interface Drag {
  resizing?: boolean
  lastPoint?: PointerEvent
  frame?: number
  queued?: PointerEvent
  expansion?: { key: string; layout: Layout }
  candidate?: { key: string; result: Result }
  closing?: string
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
function choose(d: Drag, x: number, y: number, shift: boolean): { cmd: Command; label: string } {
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
  const u = (x - b.rect.left) / span(b.rect, 'x'),
    v = (y - b.rect.top) / span(b.rect, 'y')
  const nearest = Math.min(u, v, 1 - u, 1 - v)
  const central = nearest > 0.27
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
    const { left, right, top, bottom } = a.rect
    const dx = Math.max(left - x, x - right),
      dy = Math.max(top - y, y - bottom)
    const side = dx >= dy ? (x < left ? 'left' : 'right') : y < top ? 'top' : 'bottom'
    // The terminal boundary is magnetic. Always use the drag-start map,
    // including when a previous preview moved the dock under the pointer.
    const anchor =
      axisOf(side) === 'x'
        ? corner[0] === 't'
          ? 'top'
          : 'bottom'
        : corner[1] === 'l'
          ? 'left'
          : 'right'
    // A centre drop is an unambiguous join only when the two docks form
    // one rectangle. Use the existing explicit merge path and removal guard.
    const along = cross(axisOf(side))
    const direct =
      central &&
      adjacent(a.rect, b.rect) === side &&
      a.rect[start(along)] === b.rect[start(along)] &&
      a.rect[end(along)] === b.rect[end(along)]
    return {
      cmd: {
        type: 'expand',
        id,
        side,
        at: b.rect[side],
        anchor,
        mergeTarget: shift || direct ? b.id : undefined,
      },
      label: 'Расширить',
    }
  }
  if (a === b) throw Error('Перенесите в другой док')
  if (a.collapsed) {
    const side = sides
      .slice()
      .sort(
        (l, r) =>
          Math.abs(b.rect[l] - (axisOf(l) === 'x' ? x : y)) -
          Math.abs(b.rect[r] - (axisOf(r) === 'x' ? x : y)),
      )[0]
    return { cmd: { type: 'move', id, target: b.id, side }, label: 'Перенести полосу' }
  }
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
  if (central) return { cmd: { type: 'swap', id, target: b.id }, label: 'Поменять местами' }
  const side = nearest === u ? 'left' : nearest === v ? 'top' : nearest === 1 - u ? 'right' : 'bottom'
  const type = adjacent(a.rect, b.rect) ? 'dock' : 'move'
  return {
    cmd: { type, id, side, target: b.id, fraction: clamp(nearest * 2, 0.25, 0.5) },
    label: 'Пристыковать',
  }
}
export type BoundaryAction = false | ((edge: { id: string; side: Side; along: number }) => void)
export class Gestures {
  private drag?: Drag
  get busy() {
    return !!this.drag
  }
  constructor(
    private plane: HTMLElement,
    private core: DockCore,
    private commit: (cmd: Command) => boolean,
    signal: AbortSignal,
    private reflow: (s: Layout, moving?: string) => void,
    private cancelKey: () => string,
    private modifier: () => ResizeModifier,
    private showHint: () => boolean,
    private segmentKey: () => ResizeModifier,
    private threshold: () => number | undefined,
    private doubleClick: () => BoundaryAction | undefined,
    private notify: (event: string, detail: object) => void,
    private t: (value: string) => string,
    private mergeHint: (target: Area) => string,
  ) {
    plane.ownerDocument.addEventListener(
      'keydown',
      (e) => {
        if (
          e.isComposing ||
          e.keyCode === 229 ||
          !this.drag ||
          (e.key !== 'Escape' && e.key !== this.cancelKey())
        )
          return
        e.preventDefault()
        e.stopImmediatePropagation()
        this.cancel()
      },
      { capture: true, signal },
    )
    for (const name of ['keydown', 'keyup'] as const)
      plane.ownerDocument.addEventListener(
        name,
        (e) => {
          const d = this.drag
          if (e.isComposing || e.keyCode === 229 || e.repeat || !d) return
          if (d.handle.dataset.edge && (e.key === this.modifier() || e.key === this.segmentKey())) {
            e.preventDefault()
            const point = d.queued ?? d.lastPoint
            d.queued = undefined
            if (point)
              this.move(
                point,
                e.shiftKey,
                e.getModifierState(this.modifier()),
                e.getModifierState(this.segmentKey()),
              )
          }
          if (e.key === 'Shift' && !e.repeat && d?.lastPoint && d.handle.dataset.corner)
            this.move(d.lastPoint, e.shiftKey)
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
          e.getModifierState(this.segmentKey()),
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
    plane.addEventListener(
      'dblclick',
      (e) => {
        if (e.button !== 0 || this.drag || this.core.mode || this.doubleClick() === false) return
        // Pointer capture can retarget click events to the plane.
        const handle = plane.ownerDocument
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest<HTMLElement>('.sd-edge')
        if (!handle || handle.closest('.sd-plane') !== plane) return
        const side = handle.dataset.edge as Side
        const { x, y } = this.point(e)
        const edge = {
          id: handle.closest<HTMLElement>('.sd-area')!.dataset.id!,
          side,
          along: axisOf(side) === 'x' ? y : x,
        }
        const action = this.doubleClick()
        if (!this.core.preview({ type: 'equalize', ...edge }).ok) return
        e.preventDefault()
        if (typeof action === 'function') action(edge)
        else this.commit({ type: 'equalize', ...edge })
      },
      { signal },
    )
    plane.addEventListener('pointerdown', (e) => this.down(e), { signal })
    plane.addEventListener(
      'pointermove',
      (e) => {
        const d = this.drag
        if (!d || e.pointerId !== d.pointer) return
        // Native mouse moves usually arrive once per frame. Keep the first
        // synchronous and coalesce additional edge samples. Commit always
        // uses the pointerup coordinates, even before the next frame.
        if (d.handle.dataset.edge) {
          if (d.frame !== undefined) {
            d.queued = e
            return
          }
          d.frame = plane.ownerDocument.defaultView!.requestAnimationFrame(() => {
            d.frame = undefined
            if (d.queued && this.drag === d) this.move(d.queued)
            d.queued = undefined
          })
        }
        this.move(e)
      },
      { signal },
    )
    plane.addEventListener(
      'pointerup',
      (e) => {
        if (this.drag?.pointer !== e.pointerId) return
        const warned = this.drag.closing
        this.move(e)
        if (!this.drag) return
        if (!this.drag.moved && this.drag.handle.hasAttribute('data-unified')) {
          const button = this.drag.handle
          this.cancel()
          button.click()
          return
        }
        const { command, layout, closing } = this.drag
        if (closing && closing !== warned) {
          this.cancel()
          return
        }
        const d = this.drag
        this.cancel(!command, !!command)
        if (command) {
          const ok = this.commit(command)
          if (!ok) this.reflow(layout)
          if (d.resizing) this.lifecycle(d, ok ? 'end' : 'cancel')
        }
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
    for (const event of ['blur', 'pagehide'])
      plane.ownerDocument.defaultView!.addEventListener(event, () => this.cancel(), { signal })
  }
  private point(e: MouseEvent) {
    const r = this.plane.getBoundingClientRect()
    return {
      x: Math.round(((e.clientX - r.left) * this.plane.offsetWidth) / r.width),
      y: Math.round(((e.clientY - r.top) * this.plane.offsetHeight) / r.height),
    }
  }
  private down(e: PointerEvent) {
    if (this.drag || e.button !== 0 || !e.isPrimary || this.core.mode) return
    const handle = (e.target as Element).closest<HTMLElement>(
      '.sd-area > .sd-corner,.sd-area > .sd-edge,.sd-controls > [data-action=grip],.sd-controls > [data-unified]',
    )
    if (!handle || handle.closest('.sd-plane') !== this.plane || handle.matches(':disabled')) return
    const layout = this.core.layout
    const source = area(layout, handle.closest<HTMLElement>('.sd-area')!.dataset.id!)
    e.preventDefault()
    this.plane.setPointerCapture(e.pointerId)
    handle.dataset.drag = ''
    this.clear()
    if (handle.dataset.edge)
      this.line(layout, source, handle.dataset.edge as Side, true, e.getModifierState(this.segmentKey()))
    this.drag = {
      source,
      layout,
      handle,
      lastPoint: e,
      pointer: e.pointerId,
      ...this.point(e),
      newId: makeId(),
    }
  }
  private clear() {
    for (const node of this.plane.querySelectorAll(
      ':scope > .sd-preview,:scope > .sd-hint,:scope > .sd-line',
    ))
      node.remove()
  }
  private line(layout: Layout, a: Area, side: Side, hover = false, local = false) {
    const axis = axisOf(side),
      along = cross(axis)
    const members = [...boundary(layout, a, side, !local).keys()]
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
    const moving =
      operation === 'move'
        ? this.plane.querySelector<HTMLElement>(':scope > [data-flight=inserted]')
        : null
    if (moving && moving.offsetLeft === r.left && moving.offsetTop === r.top) {
      const frame = moving.querySelector<HTMLElement>(':scope > .sd-frame')!
      const css = this.plane.ownerDocument.defaultView!.getComputedStyle(frame)
      overlay.style.borderRadius = css.borderRadius
      const gap = parseFloat(css.getPropertyValue('--sd-gap')) || 0
      box(overlay, r.left + gap / 2, r.top + gap / 2, span(r, 'x') - gap, span(r, 'y') - gap)
    } else box(overlay, r.left, r.top, span(r, 'x'), span(r, 'y'))
    this.plane.append(overlay)
  }
  private move(
    e: PointerEvent,
    shift = e.shiftKey,
    invert = e.getModifierState(this.modifier()),
    local = e.getModifierState(this.segmentKey()),
  ) {
    const d = this.drag
    if (!d || e.pointerId !== d.pointer) return
    d.lastPoint = e
    const win = this.plane.ownerDocument.defaultView!
    if (e.clientX < 0 || e.clientY < 0 || e.clientX >= win.innerWidth || e.clientY >= win.innerHeight) {
      this.cancel()
      return
    }
    this.clear()
    const wasValid = !!d.command
    d.command = undefined
    d.closing = undefined
    const { x, y } = this.point(e)
    if (!d.moved && d.handle.dataset.edge && x === d.x && y === d.y) return
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 5 && !d.handle.dataset.edge) return
    d.moved = true
    const grip = d.handle.dataset.action === 'grip' || d.handle.hasAttribute('data-unified')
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
      const { cmd, label } = choose(d, x, y, shift)
      if (cmd.type === 'resize') {
        cmd.scope = local ? 'segment' : 'boundary'
        const along = cross(axisOf(cmd.side))
        cmd.along = clamp(
          along === 'y' ? d.y : d.x,
          d.source.rect[start(along)],
          d.source.rect[end(along)] - 1,
        )
        cmd.threshold = this.threshold()
        const base = this.core.algorithm
        cmd.algorithm = invert ? (base === 'sequential' ? 'proportional' : 'sequential') : base
        hint.dataset.algorithm = cmd.algorithm
        hint.dataset.scope = cmd.scope
      }
      const key = JSON.stringify(cmd)
      const reuse = d.candidate?.key === key && (wasValid || !d.candidate.result.ok)
      const r = reuse ? d.candidate!.result : this.core.preview(cmd)
      d.candidate = { key, result: r }
      if (!r.ok) throw Error(r.reason)
      d.command = cmd
      if (grip && !reuse) this.reflow(r.layout, d.source.id)
      if (cmd.type === 'expand') {
        if (!reuse) this.reflow(r.layout)
        d.expansion = { key, layout: r.layout }
        if (cmd.mergeTarget && !r.layout.areas.some((a) => a.id === cmd.mergeTarget)) {
          d.closing = cmd.mergeTarget
          hint.dataset.closing = cmd.mergeTarget
        }
      } else if (cmd.type === 'split' && d.expansion) {
        this.reflow(d.layout)
        d.expansion = undefined
      }
      const primary = area(r.layout, cmd.type === 'split' ? cmd.newId : d.source.id)
      if (cmd.type === 'resize') {
        if (!d.resizing) {
          d.resizing = true
          this.lifecycle(d, 'start')
          if (this.drag !== d) return
        }
        if (!reuse) this.reflow(r.layout)
        this.mark(primary.rect, 'resize')
        this.line(r.layout, primary, cmd.side, false, local)
      } else if (cmd.type === 'swap') {
        for (const b of r.layout.areas)
          if (JSON.stringify(b.rect) !== JSON.stringify(area(d.layout, b.id).rect))
            this.mark(b.rect, 'move')
      } else
        this.mark(primary.rect, cmd.type === 'split' ? 'split' : cmd.type === 'expand' ? 'join' : 'move')
      hint.textContent = d.closing
        ? this.mergeHint(area(d.layout, d.closing))
        : (cmd.type === 'resize'
            ? (local ? this.t('Сегмент · ') : '') +
              this.t(cmd.algorithm === 'sequential' ? 'Последовательный' : 'Пропорциональный') +
              ' · ' +
              this.modifier() +
              ' ⇄'
            : this.t(label)) +
          ' · ' +
          span(primary.rect, 'x') +
          ' × ' +
          span(primary.rect, 'y')
    } catch (error) {
      hint.textContent = this.t(error instanceof Error ? error.message : 'Недопустимая цель')
      if (d.handle.dataset.edge || d.expansion) this.reflow(d.layout)
      d.expansion = undefined
      if (grip) this.reflow(d.extracted ?? d.layout, d.source.id)
      const target = atPoint(d.extracted ?? d.layout, x, y)
      if (target) this.mark(target.rect, 'invalid', true)
    }
    if (d.handle.dataset.edge && d.command && !this.showHint()) return
    this.plane.append(hint)
    const r = this.plane.parentElement!
    hint.style.left = clamp(x + 16, r.scrollLeft, r.scrollLeft + r.clientWidth - hint.offsetWidth) + 'px'
    hint.style.top = clamp(y + 18, r.scrollTop, r.scrollTop + r.clientHeight - hint.offsetHeight) + 'px'
  }
  private lifecycle(d: Drag, phase: 'start' | 'end' | 'cancel') {
    this.notify('resize' + phase, { id: d.source.id, side: d.handle.dataset.edge })
  }
  cancel(rollback = true, committing = false) {
    const d = this.drag
    if (!d) {
      this.clear()
      return false
    }
    this.drag = undefined
    if (d.frame !== undefined) this.plane.ownerDocument.defaultView!.cancelAnimationFrame(d.frame)
    d.flight?.remove()
    delete d.handle.dataset.drag
    if (this.plane.hasPointerCapture(d.pointer)) this.plane.releasePointerCapture(d.pointer)
    this.clear()
    if (rollback && d.moved) this.reflow(d.layout)
    if (d.resizing && !committing) this.lifecycle(d, 'cancel')
    return true
  }
}
