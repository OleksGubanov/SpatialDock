// Package-private coordination. No DOM, promises or platform dependencies.
import type { Command, DockCore, Layout } from './index.js'
import { ensure } from './model.js'
type Binding = {
  check: (cmd: Command | { type: 'import' }) => boolean
  imported: () => void
}
interface Port {
  lock(): void
  unlock(): void
  plan(cmd: Command): Layout
  publish(s: Layout): void
  notify(): void
  copyHistory(other: DockCore): void
}
const ports = new WeakMap<DockCore, Port>()
export function register(core: DockCore, port: Port) {
  ports.set(core, port)
}
export function inherit(core: DockCore, previous: DockCore) {
  ports.get(core)!.copyHistory(previous)
}
const bindings = new WeakMap<DockCore, Binding>()
export function bind(core: DockCore, check: Binding['check'], imported: () => void) {
  ensure(!bindings.has(core), 'Ядро уже подключено к Renderer')
  const binding: Binding = { check, imported }
  bindings.set(core, binding)
  return {
    dispose() {
      if (bindings.get(core) === binding) bindings.delete(core)
    },
    exchange(cores: DockCore[], work: (plan: (engine: DockCore, cmd: Command) => Layout) => void) {
      ensure(bindings.get(core) === binding, 'Нет полномочий')
      const locked = new Set<Port>()
      const prepared = new Map<Port, Layout>()
      try {
        for (const c of cores) {
          const p = ports.get(c)!
          ensure(bindings.has(c) && !locked.has(p), 'Несовместимые рабочие пространства')
          p.lock()
          locked.add(p)
        }
        work((c, cmd) => {
          const p = ports.get(c)!
          ensure(locked.has(p) && !prepared.has(p), 'Недопустимая операция')
          authorize(c, cmd, true)
          const s = p.plan(cmd)
          prepared.set(p, s)
          return s
        })
        // No user code between the first write and the last.
        for (const [port, s] of prepared) port.publish(s)
        for (const port of prepared.keys()) port.notify()
      } finally {
        for (const p of locked) p.unlock()
      }
    },
  }
}
export function authorize(core: DockCore, cmd: Command | { type: 'import' }, preview = false) {
  const binding = bindings.get(core)
  if (!binding) return
  ensure(cmd.type !== 'detach' || preview, 'Используйте requestWindow или transferTo для открепления')
  ensure(binding.check(structuredClone(cmd)), 'Команда запрещена приложением')
  if (cmd.type === 'import') return binding.imported
}
