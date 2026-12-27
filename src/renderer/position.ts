import { type ControllerPosition, type Side, validPosition } from '../core/index.js'
import { translate, type Locale } from './locale.js'
import { el } from './controls.js'

// The empty cells are grid tracks, never focusable elements.
export function positionPicker(
  doc: Document,
  label: string,
  value: ControllerPosition,
  change: (p: ControllerPosition) => void,
  orientation?: 'horizontal' | 'vertical',
  locale: Locale = 'ru',
) {
  const group = el(doc, 'div', 'sd-position')
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-label', label)
  const positions: ControllerPosition[] = []
  const buttons: HTMLButtonElement[] = []
  const names = { top: 'Сверху', bottom: 'Снизу', left: 'Слева', right: 'Справа' }
  const choices: Side[] =
    orientation === 'vertical'
      ? ['left', 'right']
      : orientation === 'horizontal'
        ? ['top', 'bottom']
        : ['top', 'right', 'bottom', 'left']
  if (orientation) group.dataset.orientation = orientation
  for (const side of choices)
    for (const i of [0, 1, 2]) {
      const align = (['start', 'center', 'end'] as const)[i]
      const p = { side, align }
      positions.push(p)
      const b = el(doc, 'button', 'sd-dot')
      b.type = 'button'
      b.title =
        translate(locale, names[side]) + ' · ' + translate(locale, ['начало', 'центр', 'конец'][i])
      b.dataset.side = side
      b.dataset.align = align
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-label', b.title)
      const end = orientation ? 3 : 5,
        at = i + (orientation ? 1 : 2)
      b.style.gridColumn = String(side === 'left' ? 1 : side === 'right' ? end : at)
      b.style.gridRow = String(side === 'top' ? 1 : side === 'bottom' ? end : at)
      b.onclick = () => {
        select(p)
        change({ ...p })
      }
      b.onkeydown = (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        const index = buttons.indexOf(b)
        const cross =
          orientation &&
          (orientation === 'vertical' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowUp', 'ArrowDown']).includes(
            e.key,
          )
        const step = cross ? 3 : ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1
        const next = buttons[(index + step + buttons.length) % buttons.length]
        next.focus()
        next.click()
      }
      buttons.push(b)
      group.append(b)
    }
  function select(p: ControllerPosition) {
    if (!validPosition(p) || !choices.includes(p.side)) throw Error('Некорректная позиция')
    buttons.forEach((b, i) => {
      const active = positions[i].side === p.side && positions[i].align === p.align
      b.tabIndex = active ? 0 : -1
      b.setAttribute('aria-checked', String(active))
    })
  }
  select(value)
  return { group, select }
}
