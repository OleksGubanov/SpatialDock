// The host owns the component tree. Unmount only when the slot is disposed.
// mount may return e.g. () => reactRoot.unmount().
export function component(id, name, mount) {
  const cleanup = new WeakMap()
  return {
    id,
    name,
    create(ctx) {
      const root = ctx.doc.createElement('div')
      root.style.height = '100%'
      cleanup.set(root, mount(root, ctx))
      return root
    },
    dispose(root) {
      cleanup.get(root)?.()
      cleanup.delete(root)
    },
  }
}
