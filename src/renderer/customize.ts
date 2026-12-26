import { sizes } from '../themes/index.js'
import { defaultControl, localSizes, type LocalStyle, type Area, type Control } from '../core/index.js'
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
  const local: LocalStyle = { ...a.control.style }
  if (!local.strip && a.control.thickness !== defaultControl.thickness) local.strip = a.control.thickness
  function sizeField(key: (typeof localSizes)[number]) {
    const labels = {
      radius: 'Радиус',
      border: 'Рамка',
      corner: 'Уголок',
      cornerHit: 'Захват угла',
      notchDepth: 'Бровка',
      notchRadius: 'Изгиб',
      strip: 'Полоса',
    }
    const [, , min, max] = sizes[key]
    const field = el(doc, 'label', '', labels[key] + ' · px')
    const input = el(doc, 'input', '')
    input.type = 'number'
    input.name = key
    input.placeholder = 'Из темы'
    input.min = String(min)
    input.max = String(max)
    if (local[key] !== undefined) input.value = String(local[key])
    input.oninput = () => {
      if (input.value === '') delete local[key]
      else local[key] = Number(input.value)
      if (key === 'strip' && !a.collapsed) patch.thickness = defaultControl.thickness
      patch.style = local
    }
    field.append(input)
    return field
  }
  form.append(sizeField('strip'))
  const details = el(doc, 'details', '')
  details.append(el(doc, 'summary', '', 'Размеры и уголки'))
  for (const key of localSizes) if (key !== 'strip') details.append(sizeField(key))
  const kind = el(doc, 'select', '')
  kind.name = 'cornerStyle'
  for (const [value, title] of [
    ['', 'Из темы'],
    ['folded', 'Сгиб'],
    ['filled', 'Заливка 45°'],
  ]) {
    const option = el(doc, 'option', '', title)
    option.value = value
    kind.append(option)
  }
  kind.value = local.cornerStyle ?? ''
  kind.onchange = () => {
    if (kind.value === 'filled' || kind.value === 'folded') local.cornerStyle = kind.value
    else delete local.cornerStyle
    patch.style = local
  }
  const kindLabel = el(doc, 'label', '', 'Вид уголка')
  kindLabel.append(kind)
  details.append(kindLabel)
  const colorLabel = el(doc, 'label', '', 'Цвет RGBA')
  const rgba = el(doc, 'input', '')
  rgba.name = 'cornerColor'
  rgba.placeholder = 'Из темы'
  rgba.title = 'Красный, зелёный, синий от 0 до 255 и альфа от 0 до 1. Например, 120, 160, 240, 0.8'
  rgba.value = local.cornerColor?.join(', ') ?? ''
  rgba.oninput = () => {
    const values = rgba.value.trim().split(/[, ]+/).map(Number)
    const valid =
      values.length === 4 &&
      values.every((n, i) => Number.isFinite(n) && n >= 0 && n <= (i === 3 ? 1 : 255))
    rgba.setCustomValidity(!rgba.value.trim() || valid ? '' : rgba.title)
    if (!rgba.value.trim()) delete local.cornerColor
    else if (valid) local.cornerColor = [values[0], values[1], values[2], values[3]]
    patch.style = local
  }
  colorLabel.append(rgba)
  details.append(colorLabel)
  form.append(details)
  const foot = el(doc, 'div', 'sd-form-buttons')
  const reset = el(doc, 'button', 'sd-item', 'Сбросить')
  reset.type = 'button'
  reset.dataset.action = 'resetControl'
  reset.onclick = () => {
    const restored: Partial<Control> = { ...defaultControl, style: undefined }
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
