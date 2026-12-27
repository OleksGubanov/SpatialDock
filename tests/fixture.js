import { DockCore, single } from '../dist/core/index.js'
import { DockRenderer } from '../dist/renderer/index.js'
import { preset } from '../demo/layouts.js'

// Test-only fixtures. The demo registers blank views. Stateful textareas are confined to this file.
const icon = (doc) => {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.classList.add('flag')
  const path = doc.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute('d', 'M2 1H5V2H14L11 5L14 8H5V15H2Z')
  svg.append(path)
  return svg
}
const contents = Array.from({ length: 24 }, (_, i) => ({
  id: 't' + i,
  name:
    i === 0
      ? 'Карта Aurora · Северная граница / Northern frontier'
      : i === 1
        ? 'Orion'
        : i === 2
          ? 'План'
          : 'Type ' + i,
  category: i < 3 ? 'Основные' : 'Другое',
  icon,
  create: ({ doc, instanceId }) => {
    const field = doc.createElement('textarea')
    field.dataset.instance = instanceId
    field.dataset.type = 't' + i
    field.setAttribute('aria-label', 'Fixture ' + i)
    field.style.cssText =
      'box-sizing:border-box;display:block;width:100%;height:100%;border:none;resize:none;background:transparent;color:inherit'
    return field
  },
}))
contents[3].name = 'План Aurora'
const all = []
function clear() {
  for (const r of all) r.destroy()
  all.length = 0
  document.body.replaceChildren()
}
function use({ width = 720, height = 500, layout = 'Single', options = {}, nested = false } = {}) {
  clear()
  const el = document.createElement('div')
  el.style.cssText = 'width:' + width + 'px;height:' + height + 'px'
  document.body.append(el)
  const data = preset(layout)
  data.areas[0].content = 't0'
  if (nested) data.areas[0].child = single()
  const c = new DockCore(data)
  window.core = c
  const r = new DockRenderer(el, c, { contents, showCollapse: true, ...options })
  window.renderer = r
  all.push(r)
}
function matrix(theme, order, folded, variant = false, display = 'both') {
  clear()
  document.body.style.cssText =
    'display:grid;align-content:start;grid-template-columns:repeat(3, 432px);gap:6px;padding:6px;margin:0;background:' +
    (theme === 'dark' ? '#11141a' : '#f1f4fa')
  const checks = []
  const cases = variant
    ? ['clockwise', 'counterclockwise', 'horizontal', 'icon', 'rotated']
    : ['top', 'bottom', 'left', 'right']
  for (const key of cases) {
    for (const [j, align] of ['start', 'center', 'end'].entries()) {
      const side = variant ? (j === 1 ? 'right' : 'left') : key
      const data = single(432, 376)
      const a = data.areas[0]
      a.content = variant ? 't0' : 't3'
      a.pins = ['t1', 't2']
      Object.assign(a.control, {
        align,
        order,
        side,

        display: variant ? ['both', 'text', 'icon'][j] : display,
      })
      const container = document.createElement('div')
      container.style.cssText = 'height:376px;width:432px'
      document.body.append(container)
      const c = new DockCore(data)
      const renderer = new DockRenderer(container, c, {
        theme,
        controllerStyle: { order },
        appearance: { vertical: variant ? key : 'rotated' },
        contents,
        showCollapse: true,
        icons: { grip: icon },
      })
      all.push(renderer)
      if (folded) {
        const res = c.execute({ id: 'A', type: 'collapse' })
        if (!res.ok) throw Error(res.reason)
      }
      const panel = container.querySelector('.sd-area')
      const notch = panel.querySelector('.sd-notch')
      const r = notch.getBoundingClientRect(),
        bounds = panel.querySelector('.sd-frame').getBoundingClientRect()
      const host = panel.querySelector('.sd-content')
      const vertical = ['left', 'right'].includes(side)
      const along = vertical ? 'height' : 'width'
      const start = vertical ? 'top' : 'left'
      const offset = r[start] - bounds[start]
      const expected =
        align === 'start'
          ? 15
          : align === 'end'
            ? bounds[along] - r[along] - 15
            : (bounds[along] - r[along]) / 2
      const intersects = (a, b) =>
        Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
      const buttons = [...panel.querySelectorAll('.sd-btn')]
      const icons = [...notch.querySelectorAll('.sd-icon svg')].map((i) => i.getScreenCTM())
      const title = notch.querySelector('.sd-title')
      const text = title?.getBoundingClientRect()
      const digits = [
        variant || (display === 'icon' ? !title : !!title),
        variant || !!notch.querySelector('[data-action=selector] .flag') === (display !== 'text'),
        Math.abs(expected - offset) < 1,
        r.bottom <= innerHeight && r.right <= innerWidth && r.left >= 0 && r.top >= 0,
        host.hidden === folded,
        !intersects(host.getBoundingClientRect(), r),
        [...panel.querySelectorAll('.sd-corner')].every(
          (k) => !intersects(k.getBoundingClientRect(), r),
        ),
        icons.every((t) => t.a > 0 && t.d > 0 && t.c === 0 && t.b === 0),
        buttons[0].dataset.action === (order === 'forward' ? 'grip' : 'menu'),
        buttons.every((b) => {
          const q = b.getBoundingClientRect()
          return (
            q.left >= r.left &&
            q.top >= r.top &&
            q.right <= r.right &&
            q.bottom <= r.bottom &&
            b.getAttribute('aria-label')
          )
        }),
        buttons.filter((b) => b.dataset.action === 'collapse').length === 1,
        !text ||
          (text.top >= r.top && text.bottom <= r.bottom && text.left >= r.left && text.right <= r.right),
        notch.querySelector('[data-action=selector]').title === contents[variant ? 0 : 3].name,
        !buttons.some((b, k) =>
          buttons
            .slice(k + 1)
            .some((other) => intersects(b.getBoundingClientRect(), other.getBoundingClientRect())),
        ),
      ]
      checks.push({ key, align, digits })
    }
  }
  return checks
}
Object.assign(window, { use, matrix })
