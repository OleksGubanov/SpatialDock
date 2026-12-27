import { dockSettings } from './rules.js'
import { preferences } from './preferences.js'
import { contents, palette } from './contents.js'
import { DockCore } from '../dist/core/index.js'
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
  'M2 14h16M7 2v12M13 2v12M7 10h6M13 6h5',
  'M6 2v13M10 2v13M14 2v13M2 15h16M2 6h4M6 10h4M10 8h4M14 10h4',
  'M7 2v6M13 2v6M2 8h16',
  'M8 2v14M2 9h6M8 11h10M2 16h16',
  'M10 2v16M2 7l5-5M13 18l5-5',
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
  controllerPositions: saved?.controllerPositions ?? {},
  algorithm: saved?.algorithm === 'sequential' ? 'sequential' : 'proportional',
  showCollapse: saved?.showCollapse === true,
  resizeModifier: ['Shift', 'Control', 'Alt', 'Meta'].includes(saved?.resizeModifier)
    ? saved.resizeModifier
    : 'Shift',
  segmentModifier: ['Shift', 'Control', 'Alt', 'Meta'].includes(saved?.segmentModifier)
    ? saved.segmentModifier
    : 'Alt',
  snapThreshold:
    Number.isInteger(saved?.snapThreshold) && saved.snapThreshold >= 0 ? saved.snapThreshold : 7,
  showResizeHint: saved?.showResizeHint !== false,
  cancelKey: saved?.cancelKey ?? '',
  appearance: {
    ...saved?.appearance,
    sizes: saved?.appearance?.sizes ?? {},
    effects: saved?.appearance?.effects ?? {},
  },
}
if (prefs.appearance.cornerStyle === 'folded') prefs.appearance.cornerStyle = 'external'
if (prefs.appearance.cornerStyle === 'filled') prefs.appearance.cornerStyle = 'integrated'
let pending
function apply() {
  save('preferences', JSON.stringify(prefs))
  if (pending !== undefined) return
  pending = requestAnimationFrame(() => {
    pending = undefined
    for (const { renderer } of stores.values()) {
      renderer.setAppearance(prefs.appearance)
      renderer.setShowCollapse(prefs.showCollapse)
      renderer.setAlgorithm(prefs.algorithm)
      renderer.setControllerPositions(prefs.controllerPositions)
      renderer.setResizeModifier(prefs.resizeModifier)
      renderer.setSegmentModifier(prefs.segmentModifier)
      renderer.setSnapThreshold(prefs.snapThreshold)
      renderer.setShowResizeHint(prefs.showResizeHint)
      renderer.setCancelKey(prefs.cancelKey)
    }
    update()
  })
}
let name = names.includes(get('active')) ? get('active') : names[0]
let theme = get('theme') === 'light' ? 'light' : 'dark'
const current = () => stores.get(name)
const help = {
  'Multi-area': 'Потяните левый угол D через B в A. Нижний ряд останется на месте.',
  Cascade: 'Потяните правый угол A до D. Обратите внимание на границу C и G.',
  Blocked: 'Потяните правый угол A в C. Верхний ряд слишком низкий для перестройки.',
  Reflow: 'Потяните правый верхний угол A в B. Соседи перестроятся под новой полосой.',
  Corners: 'Откройте «Настройки» → «Уголки». Меняйте радиус рамки и наблюдайте за всеми углами.',
  get Grid() {
    return (
      prefs.segmentModifier + ' + ЛКМ — отдельный сегмент. Двойной щелчок по границе — выровнять пару.'
    )
  },
  'Non-slicing': 'Сверните центральный док E, затем левый D. Полосы останутся рядом с соседями.',
  Columns: 'Тяните угол A в B. Повторите с Shift, чтобы объединить доки.',
  'T-junction': 'Потяните верхний правый угол A в B. Shift разрешает закрыть B.',
}
function update() {
  const { core } = current()
  refreshDock()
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
      : (help[name] ??
        (name === 'Chain'
          ? 'Потяните первую границу вправо. Удерживайте ' +
            prefs.resizeModifier +
            ', чтобы временно сменить алгоритм.'
          : 'Уголок внутрь — разделить, наружу — расширить  ·  Shift — объединить'))
  if (core.mode) toggle(false)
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
  refreshPanel()
  $('#theme').title = t === 'light' ? 'Тёмная тема' : 'Светлая тема'
  for (const v of stores.values()) v.renderer.setTheme(t)
}
function toggle(open) {
  $('aside').hidden = !open
  $('#settings').setAttribute('aria-expanded', String(open))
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
  if (e.defaultPrevented || e.isComposing || document.querySelector('.sd-popup')) return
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
const refreshPanel = preferences($('#preferences'), prefs, () => theme, apply, setTheme)
const refreshDock = dockSettings($('#preferences'), current)
setTheme(theme)
switchTo(name)
