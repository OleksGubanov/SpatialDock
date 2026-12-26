import type { Side } from '../core/index.js'
import type { Content } from './controls.js'

export interface TransferOptions {
  id: string
  targetId: string
  side: Side
  replace?: boolean
}
export type TransferFailure = {
  ok: false
  code: 'conflict' | 'registry' | 'cycle' | 'permission' | 'geometry' | 'content' | 'unavailable'
  reason: string
  id: string
  targetId: string
  areaId?: string
  contentType?: string
  instanceId?: string
}
export type TransferResult = { ok: true } | TransferFailure
export interface Slot {
  node: HTMLElement
  meta: Content
  instanceId: string
}
export type Slots = Map<string, Slot>
type Step = {
  node: HTMLElement
  from: Document
  parent: Node | null
  next: Node | null
  host?: HTMLElement
  hooks?: { commit(): void; rollback(): void }
  moved?: boolean
}

// Stage host resources before changing ownership of any editor. Every
// successful prepare is paired with either commit or compensating rollback.
export class Adoption {
  private steps: Step[] = []
  private focus?: HTMLElement
  constructor(
    private to: Document,
    private report: (e: unknown) => void,
  ) {}
  prepare(areaId: string, { node, meta, instanceId }: Slot, host?: HTMLElement) {
    const from = node.ownerDocument
    if (node.matches('iframe,object,embed') || node.querySelector('iframe,object,embed'))
      throw Error('Встроенный документ не переносим')
    if (from.activeElement && node.contains(from.activeElement))
      this.focus = from.activeElement as HTMLElement
    const hooks = meta.prepareTransfer?.({ node, from, to: this.to, areaId, instanceId })
    if (hooks === false) throw Error('Редактор отказал в переносе')
    if (
      hooks !== undefined &&
      (typeof hooks?.commit !== 'function' || typeof hooks?.rollback !== 'function')
    )
      throw Error('Нужны синхронные commit и rollback')
    this.steps.push({
      node,
      from,
      parent: node.parentNode,
      next: node.nextSibling,
      host,
      hooks: hooks || undefined,
    })
  }
  move() {
    for (const step of this.steps) {
      step.moved = true
      if (step.host) step.host.append(step.node)
      else this.to.adoptNode(step.node)
    }
    for (const { hooks, node, host } of this.steps) {
      const value: unknown = hooks?.commit()
      if (value && typeof (value as Promise<unknown>).then === 'function')
        throw Error('commit должен быть синхронным и возвращать void')
      if (node.ownerDocument !== this.to || (host && !host.contains(node)))
        throw Error('Редактор потерян при переносе')
    }
  }
  restoreFocus() {
    try {
      this.focus?.focus({ preventScroll: true })
    } catch (e) {
      this.report(e)
    }
  }
  rollback() {
    for (const { node, from, parent, next, moved } of this.steps.reverse()) {
      if (moved)
        try {
          if (parent) parent.insertBefore(node, next?.parentNode === parent ? next : null)
          else from.adoptNode(node)
        } catch (e) {
          this.report(e)
        }
    }
    for (const step of this.steps)
      try {
        step.hooks?.rollback()
      } catch (e) {
        this.report(e)
      }
    this.restoreFocus()
  }
}
