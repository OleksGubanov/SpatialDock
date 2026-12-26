// A standalone host using the three package exports. No demo dependencies.
import { DockCore, single } from 'spatialdock/core'
import { DockRenderer } from 'spatialdock/renderer'
import 'spatialdock/themes/base.css'
import 'spatialdock/themes/light.css'
import 'spatialdock/themes/dark.css'

import { grid } from './profile-grid.mjs'
export { grid }
export function editor(stats) {
  const resources = new WeakMap()
  return {
    id: 'editor',
    name: 'Рабочая область',
    create({ doc, instanceId }) {
      stats.created++
      const el = doc.createElement('div')
      el.dataset.instance = instanceId
      el.style.cssText =
        'height:100%;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:40% 60%;min-width:0'
      const text = doc.createElement('textarea')
      text.value = 'Редактор ' + instanceId
      text.style.cssText = 'min-width:0;resize:none'
      const canvas = doc.createElement('canvas')
      canvas.style.cssText = 'width:100%;height:100%;min-width:0;min-height:0'
      const list = doc.createElement('div')
      list.style.cssText = 'grid-column:span 2;overflow:auto'
      for (let i = 0; i < 150; i++) {
        const row = doc.createElement('div')
        row.textContent = 'Запись ' + (i + 1)
        list.append(row)
      }
      el.append(text, canvas, list)
      const observer = new doc.defaultView.ResizeObserver(([entry]) => {
        const dpr = doc.defaultView.devicePixelRatio,
          { width, height } = entry.contentRect
        if (!width || !height) return
        canvas.width = Math.round(width * dpr)
        canvas.height = Math.round(height * dpr)
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#20688d'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = '#c5e9ff'
        for (let i = 0; i < 300; i++)
          ctx.fillRect((i * 19) % canvas.width, (i * 11) % canvas.height, 2, 2)
        stats.paints++
      })
      observer.observe(canvas)
      resources.set(el, observer)
      return el
    },
    dispose(el) {
      resources.get(el).disconnect()
      stats.disposed++
    },
  }
}
export function start(container, layout = grid(4, true), options = {}) {
  const stats = { created: 0, disposed: 0, paints: 0 }
  const core = new DockCore(layout)
  const renderer = new DockRenderer(container, core, { contents: [editor(stats)], ...options })
  return { core, renderer, stats }
}
export { DockCore, DockRenderer, single }
