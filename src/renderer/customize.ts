import { defaultControl, type Area, type Control } from '../core/index.js'
import { el } from './controls.js'

const options = {
  side: ['Сторона', { top: 'Сверху', bottom: 'Снизу', left: 'Слева', right: 'Справа' }],
  align: ['Положение', { start: 'В начале', center: 'По центру', end: 'В конце' }],
  order: ['Порядок', { forward: 'Прямой', reverse: 'Обратный' }],
  display: ['Подпись', { icon: 'Иконка', text: 'Название', both: 'Оба' }],
} as const
export function customize(doc: Document, a: Area, apply: (patch: Partial<Control>) => void) {
  const form = el(doc, 'div', 'sd-style')
  form.setAttribute('aria-label', 'Панель дока')
  form.append(el(doc, 'div', 'sd-group', 'Панель дока'))
  const keys = Object.keys(options) as (keyof typeof options)[]
  const sync: Array<() => void> = []
  function update(patch: Partial<Control>) {
    apply(patch)
    for (const refresh of sync) refresh()
  }
  for (const key of keys) {
    const [name, values] = options[key]
    const field = el(doc, 'label', '', name)
    const select = el(doc, 'select', '')
    select.name = key
    select.disabled = !!a.collapsed && key === 'side'
    for (const [value, text] of Object.entries(values)) {
      const option = el(doc, 'option', '', text)
      option.value = value
      select.append(option)
    }
    select.onchange = () => update({ [key]: select.value })
    const reset = el(doc, 'button', 'sd-item', '↺')
    reset.type = 'button'
    reset.title = 'По умолчанию · ' + name
    reset.setAttribute('aria-label', reset.title)
    reset.onclick = () => update({ [key]: defaultControl[key] })
    const refresh = () => {
      select.value = a.control[key]
      reset.disabled = select.disabled || select.value === defaultControl[key]
      select.title = select.value === defaultControl[key] ? 'По умолчанию' : 'Своё значение'
    }
    sync.push(refresh)
    refresh()
    field.append(select)
    const row = el(doc, 'div', 'sd-control-row')
    row.append(field, reset)
    form.append(row)
  }
  const foot = el(doc, 'div', 'sd-form-buttons')
  const reset = el(doc, 'button', 'sd-item', 'Сбросить панель')
  reset.type = 'button'
  reset.dataset.action = 'resetControl'
  reset.onclick = () =>
    update(
      Object.fromEntries(
        keys.filter((k) => k !== 'side' || !a.collapsed).map((k) => [k, defaultControl[k]]),
      ),
    )
  foot.append(reset)
  form.append(foot)
  return form
}
