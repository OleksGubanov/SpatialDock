import { t, labels } from './language.js'
import { translate } from '../dist/renderer/index.js'
import { preset } from './layouts.js'

// A small host example. Keep selection independent of hover while the
// pointer is over the form. All edits use public Core/Renderer commands.
export function dockSettings(container, current) {
  const panel = document.createElement('details')
  panel.id = 'dock-settings'
  panel.innerHTML = `
    <summary>Размеры и ограничения дока</summary>
    <div class="dock-help">Настройки применяются к выбранному доку. Выравнивание затрагивает соседей по ряду или колонке.</div>
    <label>Выбранный док<select name="dock"></select></label>
    <div class="equalize"><button name="columns">Равная ширина</button><button name="rows">Равная высота</button></div>
    <label>Фиксация<select name="lock">
      <option value="none">Нет</option><option value="width">Ширина</option>
      <option value="height">Высота</option><option value="both">Обе оси</option>
    </select></label>
    <label>Мин. ширина, px<input name="minWidth" type="number" min="0" max="8192"></label>
    <label>Мин. высота, px<input name="minHeight" type="number" min="0" max="8192"></label>
    <fieldset><legend>Разрешить</legend></fieldset>
    <button name="nest">Вложить сетку</button>
    <button name="clear">Сбросить ограничения</button>
    <p role="alert"></p>`
  labels(panel)
  const get = (name) => panel.querySelector('[name=' + name + ']')
  const selected = get('dock')
  const message = panel.querySelector('p')
  const caps = {
    close: 'Закрытие',
    move: 'Перенос',
    split: 'Разделение',
    collapse: 'Сворачивание',
    resize: 'Размер',
  }
  for (const [key, title] of Object.entries(caps)) {
    const row = document.createElement('label')
    row.textContent = t(title)
    const field = document.createElement('input')
    field.name = key
    field.type = 'checkbox'
    row.append(field)
    panel.querySelector('fieldset').append(row)
  }
  const command = (axis) =>
    (axis === 'columns' ? ['right', 'left'] : ['bottom', 'top'])
      .map((side) => ({ type: 'equalize', id: selected.value, side, group: true }))
      .find((cmd) => current().core.preview(cmd).ok)
  function refresh() {
    const { areas } = current().core.layout
    const id = selected.value
    selected.replaceChildren(
      ...areas.map((a, i) => new Option(a.id.length > 10 ? t('Док ') + (i + 1) : a.id, a.id)),
    )
    if (areas.some((a) => a.id === id)) selected.value = id
    const dock = areas[selected.selectedIndex]
    const rules = dock.rules ?? {}
    get('lock').value = rules.lock ?? 'none'
    for (const k of ['minWidth', 'minHeight']) get(k).value = rules[k] ?? 0
    for (const k in caps) get(k).checked = rules.capabilities?.[k] !== false
    if (panel.open) for (const k of ['columns', 'rows']) get(k).disabled = !command(k)
    get('nest').disabled = !!(dock.child || dock.collapsed || dock.content)
    message.textContent = ''
  }
  const run = (cmd) => {
    const r = current().renderer.run(cmd)
    refresh()
    if (!r.ok) message.textContent = translate(document.documentElement.lang, r.reason)
  }
  for (const k of ['columns', 'rows'])
    get(k).onclick = () => {
      const cmd = command(k)
      if (cmd) run(cmd)
    }
  get('nest').onclick = () => run({ type: 'nest', id: selected.value, layout: preset('Grid') })
  get('clear').onclick = () => run({ type: 'configure', id: selected.value, rules: {} })
  panel.ontoggle = refresh
  panel.onchange = (e) => {
    if (e.target === selected) return refresh()
    if (!e.target.validity.valid) return refresh()
    run({
      type: 'configure',
      id: selected.value,
      rules: {
        lock: get('lock').value,
        minWidth: Number(get('minWidth').value),
        minHeight: Number(get('minHeight').value),
        capabilities: Object.fromEntries(Object.keys(caps).map((k) => [k, get(k).checked])),
      },
    })
  }
  container.querySelector('[name=showCollapse]').closest('label').after(panel)
  return refresh
}
