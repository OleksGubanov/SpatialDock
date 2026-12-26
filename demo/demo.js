import { preferences } from './preferences.js'
import { contents, palette } from './contents.js'
import { DockCore, area } from '../dist/core/index.js'
import { DockRenderer } from '../dist/renderer/index.js'
import { names, preset } from './layouts.js'
const $ = (q) => document.querySelector(q)
const shapes = [
  '',
  'M10 2v16',
  'M10 2v16m0-8h8',
  'M10 2v16M2 10h16',
  'M12.5 2v10.5H18M2 7.5h10.5M7.5 7.5V18M7.5 12.5h5',
  'M6 2v16M10 2v16M14 2v16',
]
const stores = new Map()
const get = (k) => {
  try {
    return localStorage.getItem('spatialdock.1.' + k)
  } catch {
    return null
  }
}
function save(k, v) {
  try {
    localStorage.setItem('spatialdock.1.' + k, v)
  } catch {
    $('.status').textContent = 'Хранилище недоступно. Изменения остаются до закрытия страницы.'
  }
}
let saved
try {
  saved = JSON.parse(get('preferences'))
} catch {
  saved = null
}
const prefs = {
  algorithm: saved?.algorithm === 'sequential' ? 'sequential' : 'proportional',
  showCollapse: saved?.showCollapse ?? false,
  appearance: saved?.appearance ?? { sizes: {}, effects: {} },
}
function apply() {
  for (const { renderer } of stores.values()) {
    renderer.setAppearance(prefs.appearance)
    renderer.setShowCollapse(prefs.showCollapse)
  }
  save('preferences', JSON.stringify(prefs))
}
$('#algorithm').value = prefs.algorithm
$('#algorithm').onchange = () => {
  prefs.algorithm = $('#algorithm').value
  for (const { renderer } of stores.values()) renderer.setAlgorithm(prefs.algorithm)
  save('preferences', JSON.stringify(prefs))
}
let name = names.includes(get('active')) ? get('active') : names[0]
let theme = get('theme') === 'light' ? 'light' : 'dark'
const current = () => stores.get(name)
const settings = [
  ['id', 'Док', {}],
  ['side', 'Сторона', { top: 'Сверху', right: 'Справа', bottom: 'Снизу', left: 'Слева' }],
  ['align', 'Выравнивание', { start: 'В начале', center: 'По центру', end: 'В конце' }],
  ['order', 'Порядок', { forward: 'Прямой', reverse: 'Обратный' }],
  ['display', 'Подпись', { icon: 'Иконка', text: 'Название', both: 'Оба' }],
  [
    'vertical',
    'На боковой грани',
    {
      rotated: 'По стороне',
      clockwise: '+90°',
      counterclockwise: '−90°',
      horizontal: 'Горизонтально',
      icon: 'Только иконка',
    },
  ],
]
function fields() {
  if ($('aside').hidden) return
  const { renderer, core } = current()
  const s = core.layout,
    a = area(s, renderer.activeId)
  $('#fields').replaceChildren(
    ...settings.map(([key, title, choices]) => {
      const label = document.createElement('label'),
        select = document.createElement('select')
      label.textContent = title
      select.name = key
      if (key === 'id')
        choices = Object.fromEntries(
          s.areas.map((b) => [b.id, 'Док ' + (b.id.length > 8 ? b.id.slice(0, 4).toUpperCase() : b.id)]),
        )
      for (const [id, caption] of Object.entries(choices)) select.add(new Option(caption, id))
      select.value = key === 'id' ? a.id : String(a.control[key])
      select.disabled = !!a.collapsed && key === 'side'
      select.onchange = () => {
        if (key === 'id') renderer.select(select.value)
        else
          renderer.run({
            type: 'control',
            id: a.id,
            patch: { [key]: select.value },
          })
        fields()
        $('#fields [name=' + key + ']')?.focus({ preventScroll: true })
      }
      label.append(select)
      return label
    }),
  )
}
function update() {
  const { core } = current()
  $('#return').hidden = core.mode?.kind !== 'maximize'
  $('#undo').disabled = !core.canUndo
  $('#redo').disabled = !core.canRedo
  $('#reset').disabled = !!core.mode
  $('#settings').disabled = !!core.mode
  for (const b of $('nav').children) {
    b.disabled = !!core.mode
    b.setAttribute('aria-pressed', String(b.dataset.name === name))
  }
  $('.status').textContent = core.mode
    ? 'Нажмите Esc или кнопку возврата, чтобы выйти'
    : core.layout.areas.length === 1
      ? 'Потяните уголок внутрь, чтобы разделить док'
      : name === 'Chain'
        ? 'Потяните первую границу вправо. Смените способ сжатия и сравните результат.'
        : 'Уголок — разделить или объединить  ·  Захват — переставить  ·  Граница — изменить размер'
  if (core.mode) toggle(false)
  fields()
}
function switchTo(key) {
  if (current()?.core.mode) return
  name = key
  for (const [k, v] of stores) v.container.hidden = k !== key
  if (!stores.has(key)) {
    const container = document.createElement('section')
    $('main').append(container)
    const core = new DockCore(preset(key))
    const json = get(key)
    if (json) core.load(json)
    const renderer = new DockRenderer(container, core, {
      theme,
      contents,
      palette,
      ...prefs,
      onActive: fields,
    })
    stores.set(key, { container, core, renderer })
    core.subscribe(() => {
      save(key, core.serialize())
      if (key === name) update()
    })
  }
  current().renderer.refresh()
  save('active', name)
  update()
}
for (const [i, key] of names.entries()) {
  const button = document.createElement('button')
  button.dataset.name = key
  button.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 20 20"><rect x="2" y="2" width="16" height="16" rx="2"/><path d="' +
    shapes[i] +
    '"/></svg>'
  button.append(key)
  button.onclick = () => switchTo(key)
  $('nav').append(button)
}
function setTheme(t) {
  theme = t
  document.body.dataset.sdTheme = t
  save('theme', t)
  preferences($('#preferences'), prefs, theme, apply)
  $('#theme').title = t === 'light' ? 'Тёмная тема' : 'Светлая тема'
  for (const v of stores.values()) v.renderer.setTheme(t)
}
function toggle(open) {
  $('aside').hidden = !open
  $('#settings').setAttribute('aria-expanded', String(open))
  fields()
}
$('#theme').onclick = () => setTheme(theme === 'light' ? 'dark' : 'light')
$('#settings').onclick = () => toggle($('aside').hidden)
$('#dismiss').onclick = () => toggle(false)
$('#return').onclick = () => current().renderer.run({ type: 'exit' })
$('#undo').onclick = () => current().renderer.run({ type: 'undo' })
$('#redo').onclick = () => current().renderer.run({ type: 'redo' })
$('#reset').onclick = () => {
  const entry = current()
  if (entry.core.mode) return
  entry.renderer.destroy()
  entry.container.remove()
  stores.delete(name)
  save(name, '')
  switchTo(name)
}
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return
  if (e.key === 'Escape' && !$('aside').hidden) {
    toggle(false)
    $('#settings').focus()
  }
  if (
    (e.ctrlKey || e.metaKey) &&
    e.code === 'KeyZ' &&
    !e.target.closest('input,select,textarea,[contenteditable]')
  ) {
    e.preventDefault()
    $(e.shiftKey ? '#redo' : '#undo').click()
  }
})
setTheme(theme)
switchTo(name)
