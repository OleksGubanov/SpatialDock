import {
  orientedPosition,
  setPosition,
  type ControllerPosition,
  type ControllerPositions,
} from '../core/index.js'
import { el } from './controls.js'
import { positionPicker } from './position.js'
import { translate, type Locale } from './locale.js'

/** The same four groups are used in the host's settings and per-dock menu. */
export function positionPanel(
  doc: Document,
  read: () => ControllerPositions,
  apply: (value: ControllerPositions) => void,
  locale: Locale = 'ru',
  global?: ControllerPositions,
  fallback?: ControllerPosition,
  state?: 'expanded' | 'collapsed',
) {
  const t = (s: string) => translate(locale, s)
  const panel = el(doc, 'div', 'sd-positions')
  const sync: Array<() => void> = []
  const update = (p: ControllerPositions) => {
    apply(p)
    for (const refresh of sync) refresh()
  }
  for (const key of ['expanded', 'collapsed'] as const) {
    if (state && key !== state) continue
    const label = t(key === 'expanded' ? 'Развёрнутый' : 'Свёрнутый')
    panel.append(el(doc, 'div', 'sd-group', label))
    for (const vertical of [false, true]) {
      const orientation = vertical ? 'vertical' : 'horizontal'
      const name = t(vertical ? 'Вертикально' : 'Горизонтально')
      const cell = el(doc, 'div', 'sd-choice')
      const own = () => orientedPosition(read(), key, vertical)
      const inherited =
        orientedPosition(global, key, vertical) ??
        orientedPosition({ [key]: fallback }, key, vertical) ??
        ({ side: vertical ? 'left' : 'top', align: 'start' } as const)
      const picker = positionPicker(
        doc,
        label + ' · ' + name,
        own() ?? inherited,
        (value) => update(setPosition(read(), key, vertical, value)),
        orientation,
        locale,
      )
      picker.group.dataset.state = key
      const reset = el(doc, 'button', 'sd-item', t(global ? 'Наследовать' : 'Сбросить'))
      reset.type = 'button'
      reset.setAttribute('aria-label', reset.textContent + ' · ' + label + ' · ' + name)
      reset.onclick = () => update(setPosition(read(), key, vertical))
      const refresh = () => {
        picker.select(own() ?? inherited)
        reset.disabled = !own()
      }
      sync.push(refresh)
      refresh()
      cell.append(el(doc, 'div', 'sd-orientation', name), picker.group, reset)
      panel.append(cell)
    }
  }
  const reset = el(doc, 'button', 'sd-item', t('Сбросить позиции'))
  reset.dataset.action = 'resetControl'
  reset.type = 'button'
  reset.onclick = () => update(state ? setPosition(setPosition(read(), state, true), state, false) : {})
  panel.append(reset)
  return panel
}
