import { clamp } from '../core/index.js'

export interface PointerAdapter {
  confine(
    id: string,
    bounds: DOMRectReadOnly,
    doc: Document,
  ): {
    update(bounds: DOMRectReadOnly): void
    release(): void
  }
}
export interface PointerOptions {
  id?: string
  signal?: AbortSignal
  physical?: boolean
}
export interface PointerConstraint {
  point(event: Pick<MouseEvent, 'clientX' | 'clientY'>): {
    x: number
    y: number
    clientX: number
    clientY: number
  }
  release(): void
}

// The host owns operation lifetime. No OS calls or pointer capture are
// implicit, and local coordinates account for CSS scaling of the plane.
export function constrain(
  node: HTMLElement,
  id: string,
  options: PointerOptions,
  adapter: PointerAdapter | undefined,
  done: () => void,
) {
  const doc = node.ownerDocument,
    win = doc.defaultView!
  const bounds = () => node.getBoundingClientRect()
  if (options.signal?.aborted || !node.getClientRects().length)
    throw Error('Док недоступен для операции')
  if (options.physical && !adapter) throw Error('Не задан адаптер системного курсора')
  const native = options.physical ? adapter!.confine(id, bounds(), doc) : undefined
  const events = new win.AbortController()
  const signal = events.signal
  const release = () => {
    if (signal.aborted) return
    events.abort()
    options.signal?.removeEventListener('abort', release)
    done()
    native?.release()
  }
  const refresh = () => {
    if (signal.aborted) return
    if (!node.getClientRects().length || node.dataset.flight === 'away') return release()
    native?.update(bounds())
  }
  options.signal?.addEventListener('abort', release, { once: true })
  win.addEventListener('blur', release, { signal })
  win.addEventListener('pagehide', release, { signal })
  if (native) {
    win.addEventListener('scroll', refresh, { signal, capture: true })
    win.addEventListener('resize', refresh, { signal })
  }
  const api: PointerConstraint = {
    point({ clientX, clientY }) {
      if (signal.aborted) throw Error('Операция завершена')
      const r = bounds()
      if (!r.width || !r.height) throw Error('Док скрыт')
      const x = clamp(((clientX - r.left) * node.offsetWidth) / r.width, 0, node.offsetWidth - 1)
      const y = clamp(((clientY - r.top) * node.offsetHeight) / r.height, 0, node.offsetHeight - 1)
      return {
        x,
        y,
        clientX: r.left + (x * r.width) / node.offsetWidth,
        clientY: r.top + (y * r.height) / node.offsetHeight,
      }
    },
    release,
  }
  return { api, refresh, release, id }
}
