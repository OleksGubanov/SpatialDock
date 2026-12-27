import { t } from './language.js'

// Example host editor. All measurements come from the public event.
const positions = {
  top: 'Сверху',
  bottom: 'Снизу',
  left: 'Слева',
  right: 'Справа',
  start: 'Начало',
  center: 'Центр',
  end: 'Конец',
}
const modes = { full: 'Полный', compact: 'Компактный', minimal: 'Минимальный', unified: 'Единый' }
const position = (p) => t(positions[p.side]) + ' · ' + t(positions[p.align])
const latest = new WeakMap()
export function translateGeometry() {
  for (const node of document.querySelectorAll('.geometry-editor')) {
    const detail = latest.get(node)
    if (detail) drawGeometry({ detail })
  }
}
export function drawGeometry({ detail: g }) {
  const node = g.host.firstElementChild
  if (!node?.classList.contains('geometry-editor')) return
  latest.set(node, g)
  node.replaceChildren()
  if (g.collapsed || !g.width || !g.height) return
  function region(r, kind) {
    const box = node.ownerDocument.createElement('div')
    box.className = 'geometry-' + kind
    Object.assign(box.style, {
      left: r.left + 'px',
      top: r.top + 'px',
      width: r.right - r.left + 'px',
      height: r.bottom - r.top + 'px',
    })
    node.append(box)
    return box
  }
  const safe = region(g.safeRect, 'safe')
  if (g.controllerRect) region(g.controllerRect, 'occupied')
  const c = g.controller
  const label = node.ownerDocument.createElement('div')
  label.textContent = [
    t('Контейнер') + '  ' + g.width + ' × ' + g.height,
    t('Безопасная зона') +
      '  ' +
      (g.safeRect.right - g.safeRect.left) +
      ' × ' +
      (g.safeRect.bottom - g.safeRect.top),
    ...(c
      ? [
          '',
          t('Контроллер') + '  ' + position(c) + ' · ' + t(modes[c.mode]),
          t('Развёрнут') + '  ' + position(c.expandedPosition),
          t('Свёрнут') + '  ' + position(c.collapsedPosition),
          '',
          t('Свободные участки') + '  ' + g.availableRegions.length,
        ]
      : []),
  ].join('\n')
  safe.append(label)
  let n = 0
  for (const r of g.availableRegions) {
    const box = region(r, 'extra')
    const vertical = r.bottom - r.top > r.right - r.left
    if (vertical) box.style.flexDirection = 'column'
    const count = Math.min(3, Math.floor(Math.max(r.bottom - r.top, r.right - r.left) / 26))
    if (Math.min(r.bottom - r.top, r.right - r.left) < 22) continue
    for (let i = 0; i < count; i++) {
      const b = node.ownerDocument.createElement('button')
      b.type = 'button'
      b.textContent = String(++n)
      b.title = t('Свободные участки') + ' ' + n
      const key = 'pressed' + n
      b.setAttribute('aria-pressed', node.dataset[key] ?? 'false')
      b.onclick = () => {
        node.dataset[key] = String(node.dataset[key] !== 'true')
        b.setAttribute('aria-pressed', node.dataset[key])
      }
      box.append(b)
    }
  }
}
