// A document has one pointer target even when multiple independent renderers
// or several levels of nested workspaces share it. Native focus is unrelated.
type Listener = (id: string | null) => void
type Owner = { root: HTMLElement; id: string }
const documents = new WeakMap<Document, Activity>()
export function activityFor(doc: Document) {
  let activity = documents.get(doc)
  if (!activity) {
    activity = new Activity(doc)
    documents.set(doc, activity)
  }
  return activity
}
class Activity {
  private listeners = new Map<HTMLElement, Listener>()
  private locks = new Set<Owner>()
  private menu?: Owner
  private current?: Owner
  private point?: { x: number; y: number }
  private events?: AbortController
  constructor(private doc: Document) {}
  watch(root: HTMLElement, listener: Listener) {
    this.listeners.set(root, listener)
    if (!this.events) {
      const win = this.doc.defaultView!
      this.events = new win.AbortController()
      const options = { signal: this.events.signal, capture: true }
      for (const name of ['pointerover', 'pointermove', 'pointerdown'] as const)
        this.doc.addEventListener(
          name,
          (e) => {
            if (!e.isPrimary) return
            this.point = { x: e.clientX, y: e.clientY }
            this.refresh()
          },
          options,
        )
      const clear = () => {
        this.point = undefined
        this.refresh()
      }
      this.doc.addEventListener(
        'pointerout',
        (e) => {
          if (e.isPrimary && !e.relatedTarget) clear()
        },
        options,
      )
      this.doc.addEventListener('scroll', () => this.refresh(), options)
      win.addEventListener('blur', clear, options)
    }
    return () => {
      this.forget(root)
      this.listeners.delete(root)
      if (!this.listeners.size) {
        this.events?.abort()
        documents.delete(this.doc)
      }
    }
  }
  forget(root: HTMLElement, id?: string) {
    const match = (owner: Owner) => owner.root === root && (!id || id === owner.id)
    for (const lock of this.locks) if (match(lock)) this.locks.delete(lock)
    if (this.menu && match(this.menu)) this.menu = undefined
    if (this.current && match(this.current)) {
      this.current = undefined
      this.listeners.get(root)?.(null)
    }
  }
  popup(root: HTMLElement, id?: string) {
    if (id) this.menu = { root, id }
    else if (this.menu?.root === root) this.menu = undefined
    this.refresh()
  }
  lock(root: HTMLElement, id: string) {
    const token = { root, id }
    this.locks.add(token)
    this.refresh()
    return () => {
      if (this.locks.delete(token)) this.refresh()
    }
  }
  refresh() {
    let next = this.menu ?? [...this.locks].at(-1)
    if (!next && this.point) {
      const hit = this.doc.elementFromPoint(this.point.x, this.point.y)
      const root = hit?.closest<HTMLElement>('.sd-root')
      const area = hit?.closest<HTMLElement>('.sd-area')
      if (root && this.listeners.has(root) && area?.dataset.id && area.closest('.sd-root') === root)
        next = { root, id: area.dataset.id }
    }
    const old = this.current
    if (next?.root === old?.root && next?.id === old?.id) return
    this.current = next
    if (old && old.root !== next?.root) this.listeners.get(old.root)?.(null)
    if (next) this.listeners.get(next.root)?.(next.id)
  }
}
