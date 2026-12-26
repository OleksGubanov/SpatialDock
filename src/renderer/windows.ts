import type { TransferFailure } from './transfer.js'
import { ensure } from '../core/index.js'
import type { DockRenderer } from './index.js'

export type WindowOperation = 'detach' | 'copy' | 'newWindow'
export type Placement = (
  | { monitor: 'source' | 'primary' | 'host' }
  | { monitor: 'id'; id: string }
  | { monitor: 'allowed'; ids: readonly string[] }
) & { strict?: boolean }

export interface WindowRequest {
  requestId: string
  operation: WindowOperation
  areaId: string
  contentType: string | null
  instanceId: string | null
  source: Window
  bounds: { left: number; top: number; width: number; height: number }
  placement?: Placement
}
export interface ReadyWindow {
  requestId: string
  purpose: WindowOperation
  ready: true
  container: HTMLElement
  monitorId?: string
  policySatisfied?: true
  continuous?: true
  revoked?: AbortSignal
}
export interface WindowResolver {
  resolve(request: WindowRequest, signal: AbortSignal): ReadyWindow | null | Promise<ReadyWindow | null>
  release(result: ReadyWindow): void | Promise<void>
}
export type WindowOpener = false | WindowResolver | ((width: number, height: number) => Window | null)
export type WindowResult =
  | { ok: true; window: Window; renderer: DockRenderer }
  | TransferFailure
  | { ok: false; reason: string; code?: undefined }
export function supports(opener: WindowOpener | undefined, p?: Placement) {
  if (opener === false || opener === null) return false
  if (opener === undefined || typeof opener === 'function') return p === undefined
  if (typeof opener.resolve !== 'function' || typeof opener.release !== 'function') return false
  if (p === undefined) return true
  if (!p || (p.strict !== undefined && typeof p.strict !== 'boolean')) return false
  const id = (v: unknown) => typeof v === 'string' && v.trim().length > 0
  if (p.monitor === 'allowed') return Array.isArray(p.ids) && p.ids.length > 0 && p.ids.every(id)
  if (p.monitor === 'id') return id(p.id)
  return ['primary', 'source', 'host'].includes(p.monitor)
}
export function confirmed(req: WindowRequest, answer: ReadyWindow) {
  ensure(
    answer?.ready === true && answer.requestId === req.requestId && answer.purpose === req.operation,
    'Не подтверждены назначение и готовность окна',
  )
  const policy = req.placement
  if (policy) {
    const id = answer.monitorId
    ensure(
      answer.policySatisfied === true && typeof id === 'string' && id.trim(),
      'Нет подтверждения размещения',
    )
    if (policy.monitor === 'id') ensure(id === policy.id, 'Неверный монитор')
    if (policy.monitor === 'allowed') ensure(policy.ids.includes(id), 'Монитор запрещён')
    if (policy.strict)
      ensure(
        answer.continuous === true &&
          answer.revoked &&
          typeof answer.revoked.addEventListener === 'function',
        'Нет непрерывной гарантии размещения',
      )
  }
  ensure(!answer.revoked?.aborted, 'Размещение отозвано')
  const el = answer.container,
    doc = el?.ownerDocument,
    win = doc?.defaultView
  ensure(
    win &&
      win !== req.source &&
      !win.closed &&
      win.document === doc &&
      el.isConnected &&
      el instanceof win.HTMLElement,
    'Нет доступного контейнера другого окна',
  )
  return win
}
export async function resolveWindow(
  req: WindowRequest,
  opener: WindowOpener | undefined,
  signal: AbortSignal,
  report: (e: unknown) => void,
) {
  ensure(supports(opener, req.placement) && opener !== false, 'Нет безопасного способа создания окна')
  signal.throwIfAborted()
  const { width, height } = req.bounds
  const delegate = typeof opener === 'object' ? opener : undefined
  const release = (value: ReadyWindow) => {
    try {
      if (delegate) Promise.resolve(delegate.release(value)).catch(report)
      else value.container.ownerDocument.defaultView?.close()
    } catch (e) {
      report(e)
    }
  }
  if (delegate) {
    // External mode never enters the legacy/browser branch, including on rejection.
    const copy = { ...req, bounds: { ...req.bounds }, placement: structuredClone(req.placement) }
    const result = Promise.resolve(delegate.resolve(copy, signal))
    let onAbort: () => void
    const cancellation = new Promise<never>((_, reject) => {
      onAbort = () => reject(Error('Запрос окна отменён'))
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    })
    let value
    try {
      value = await Promise.race([result, cancellation])
    } catch (error) {
      if (signal.aborted)
        void result.then(
          (r) => {
            if (r) release(r)
          },
          () => {},
        )
      throw error
    } finally {
      signal.removeEventListener('abort', onAbort!)
    }
    ensure(value, 'Приложение отклонило запрос окна')
    return { value, release: () => release(value), external: true }
  }
  const win =
    typeof opener === 'function'
      ? opener(width, height)
      : req.source.open('', '_blank', 'popup=yes,width=' + width + ',height=' + height)
  ensure(
    win && win !== req.source && !win.closed,
    'Окно не открыто. Проверьте разрешение на всплывающие окна.',
  )
  try {
    const value: ReadyWindow = {
      purpose: req.operation,
      requestId: req.requestId,
      ready: true,
      container: win.document.body,
    }
    return { value, release: () => release(value), external: false }
  } catch (error) {
    win.close()
    throw error
  }
}
