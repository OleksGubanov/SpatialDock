import { defaultControl, type Area, type Control } from '../core/index.js'
import { el } from './controls.js'

const options = {
  side: ['Сторона', { top: 'Сверху', bottom: 'Снизу', left: 'Слева', right: 'Справа' }],
  align: ['Положение', { start: 'В начале', center: 'По центру', end: 'В конце' }],
  order: ['Порядок', { forward: 'Прямой', reverse: 'Обратный' }],
  display: ['Подпись', { icon: 'Иконка', text: 'Название', both: 'Оба' }],
  vertical: [
    'Сбоку',
    {
      rotated: 'По стороне',
      clockwise: '+90°',
      counterclockwise: '−90°',
      horizontal: 'Горизонтально',
      icon: 'Только иконка',
    },
  ],
} as const

export function customize(doc: Document, a: Area, apply: (patch: Partial<Control>) => void) {
  const form = el(doc, 'form', 'sd-style')
  form.setAttribute('aria-label', 'Оформление дока')
  form.append(el(doc, 'div', 'sd-group', 'Оформление'))
  const patch: Partial<Control> = {}
  for (const key of Object.keys(options) as (keyof typeof options)[]) {
    const [name, values] = options[key]
    const field = el(doc, 'label', '', name)
    const select = el(doc, 'select', '')
    select.name = key
    select.disabled = !!a.collapsed && key === 'side'
    for (const [value, text] of Object.entries(values)) {
      const item = el(doc, 'option', '', text)
      item.value = value
      select.append(item)
    }
    select.value = a.control[key]
    select.onchange = () => Object.assign(patch, { [key]: select.value })
    field.append(select)
    form.append(field)
  }
  const foot = el(doc, 'div', 'sd-form-buttons')
  const reset = el(doc, 'button', 'sd-item', 'Сбросить')
  reset.type = 'button'
  reset.dataset.action = 'resetControl'
  reset.onclick = () => {
    const restored: Partial<Control> = { ...defaultControl }
    if (a.collapsed) {
      delete restored.side
      delete restored.stripSide
      delete restored.thickness
    }
    apply(restored)
  }
  const save = el(doc, 'button', 'sd-item', 'Применить')
  save.type = 'submit'
  save.dataset.action = 'applyControl'
  foot.append(reset, save)
  form.append(foot)
  form.onsubmit = (e) => {
    e.preventDefault()
    apply(patch)
  }
  return form
}
