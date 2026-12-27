import { type ControllerPosition, type Side, validPosition } from '../core/index.js'
import { el } from './controls.js'

// The empty cells are grid tracks, never focusable elements.
export function positionPicker(
  doc: Document,
  label: string,
  value: ControllerPosition,
  change: (p: ControllerPosition) => void,
) {
  const group = el(doc, 'div', 'sd-position')
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-label', label)
  const positions: ControllerPosition[] = []
  const buttons: HTMLButtonElement[] = []
  const names = { top: 'Сверху', bottom: 'Снизу', left: 'Слева', right: 'Справа' }
  for (const side of ['top', 'right', 'bottom', 'left'] as Side[])
    for (const i of [0, 1, 2]) {
      const align = (['start', 'center', 'end'] as const)[i]
      const p = { side, align }
      positions.push(p)
      const b = el(doc, 'button', 'sd-dot')
      b.type = 'button'
      b.title = names[side] + ' · ' + ['начало', 'центр', 'конец'][i]
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-label', b.title)
      b.style.gridColumn = String(side === 'left' ? 1 : side === 'right' ? 5 : i + 2)
      b.style.gridRow = String(side === 'top' ? 1 : side === 'bottom' ? 5 : i + 2)
      b.onclick = () => {
        select(p)
        change({ ...p })
      }
      b.onkeydown = (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        const next =
          buttons[(buttons.indexOf(b) + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 11)) % 12]
        next.focus()
        next.click()
      }
      buttons.push(b)
      group.append(b)
    }
  function select(p: ControllerPosition) {
    if (!validPosition(p)) throw Error('Некорректная позиция')
    buttons.forEach((b, i) => {
      const active = positions[i].side === p.side && positions[i].align === p.align
      b.tabIndex = active ? 0 : -1
      b.setAttribute('aria-checked', String(active))
    })
  }
  select(value)
  return { group, select }
}
