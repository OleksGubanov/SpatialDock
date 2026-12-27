import { t } from './language.js'
import { positionPanel } from '../dist/renderer/index.js'
import { operations, sizes, defaultEffect } from '../dist/themes/index.js'
const labels = {
  radius: 'Радиус дока',
  interactiveMinimum: 'Интерактивный минимум',
  border: 'Толщина рамки',
  gutter: 'Зазор',
  corner: 'Добавка D',
  cornerHit: 'Захват уголка',
  edgeHit: 'Захват границы',
  notchDepth: 'Глубина бровки',
  notchRadius: 'Радиус бровки',
  notchAngle: 'Скос боковин, °',
  strip: 'Полоса',
  iconSize: 'Иконки',
  cornerGap: 'Отступ от рамки',
  cornerRadius: 'Скругление вершин',
}
const actions = {
  resize: 'Размер',
  move: 'Перенос',
  split: 'Разделение',
  join: 'Объединение',
  invalid: 'Ошибка вставки',
}
const styles = { external: 'Внешний', integrated: 'Встроенный 45°', 'double-stroke': 'Двойной штрих' }
function make(tag, attrs = {}, text = '') {
  const node = Object.assign(document.createElement(tag), attrs)
  node.textContent = t(text)
  return node
}
function select(name, choices) {
  const field = make('select', { name })
  for (const [value, label] of Object.entries(choices)) field.add(new Option(t(label), value))
  return field
}
function label(name, field) {
  const row = make('label', {}, name)
  row.append(field)
  return row
}
export function preferences(node, state, theme, apply, setTheme, changeLanguage) {
  const a = state.appearance
  const sync = []
  function refresh() {
    for (const update of sync) update()
  }
  function commit() {
    for (const [key, values] of Object.entries(a.effects))
      if (!Object.keys(values).length) delete a.effects[key]
    refresh()
    apply()
  }
  const action = (text, onclick) => make('button', { type: 'button', onclick }, text)
  function section(parent, id, name, open = false) {
    const block = make('details', { id, open })
    block.append(make('summary', {}, name))
    parent.append(block)
    return block
  }
  const algorithm = select('algorithm', {
    proportional: 'Пропорциональный',
    sequential: 'Последовательный',
  })
  algorithm.id = 'algorithm'
  algorithm.onchange = () => {
    state.algorithm = algorithm.value
    commit()
  }
  const collapse = make('input', { type: 'checkbox', name: 'showCollapse' })
  collapse.onchange = () => {
    state.showCollapse = collapse.checked
    commit()
  }
  const language = select('locale', { ru: 'Русский', en: 'English' })
  language.value = state.locale
  language.onchange = () => changeLanguage(language.value)
  const appearance = section(node, 'appearance', 'Внешний вид', true)
  const themeSelect = select('theme', { dark: 'Тёмная', light: 'Светлая' })
  themeSelect.onchange = () => setTheme(themeSelect.value)
  sync.push(() => {
    themeSelect.value = theme()
    algorithm.value = state.algorithm
    collapse.checked = state.showCollapse
  })
  appearance.append(label('Язык', language), label('Тема', themeSelect))
  const panels = make('div', { id: 'controller-positions' })
  node.append(panels)
  const bar = section(panels, 'bar', 'Контроллер', true)
  const fold = section(panels, 'fold', 'Сворачивание', true)
  const positions = (mode) =>
    positionPanel(
      document,
      () => state.controllerPositions,
      (value) => {
        state.controllerPositions = value
        commit()
      },
      state.locale,
      undefined,
      undefined,
      mode,
    )
  for (const [key, name, values] of [
    ['order', 'Порядок элементов', { forward: 'Прямой', reverse: 'Обратный' }],
    ['display', 'Подпись', { both: 'Иконка и название', icon: 'Иконка' }],
  ]) {
    const field = select(key, values)
    field.onchange = () => {
      state.controllerStyle[key] = field.value
      commit()
    }
    sync.push(() => (field.value = state.controllerStyle[key]))
    bar.append(label(name, field))
  }
  bar.append(positions('expanded'))
  fold.append(label('Кнопка сворачивания', collapse), positions('collapsed'))
  function group(name, id, parent = node) {
    const section = make('details', { id })
    const clear = []
    const reset = action('Сбросить раздел', () => {
      if (id === 'effects') a.effects = {}
      else clear.forEach((f) => f())
      commit()
    })
    reset.className = 'reset-section'
    section.append(make('summary', {}, name), reset)
    parent.append(section)
    return fields(section, clear)
  }
  function fields(section, clear = []) {
    return (
      name,
      field,
      get,
      key,
      fallback,
      extra = [],
      read = () => field.value,
      write = (v) => (field.value = v),
    ) => {
      const box = make('div', { className: 'pref' })
      const restore = () => {
        delete get()[key]
      }
      clear.push(restore)
      const reset = action('↺', () => {
        restore()
        commit()
      })
      reset.dataset.reset = key
      reset.title = t('Из темы · ') + t(name)
      reset.setAttribute('aria-label', t('Сбросить · ') + t(name))
      const status = make('small')
      const row = label(name, field)
      row.prepend(status)
      box.append(row, reset, ...extra)
      section.insertBefore(box, section.lastChild)
      const update = () => {
        const inherited = get()[key] === undefined
        reset.disabled = inherited
        status.textContent = t(inherited ? 'Тема' : 'Своё')
        box.dataset.inherited = String(inherited)
        write(inherited ? fallback() : get()[key])
      }
      sync.push(update)
      const oninput = () => {
        if (field.type === 'number' && (!field.value || !field.checkValidity())) return
        get()[key] = read()
        commit()
      }
      field.oninput = oninput
      field.onblur = update
      return oninput
    }
  }
  function number(add, name, key, get, fallback, min, max, rangeMax, step = 1) {
    const input = make('input', {
      type: 'number',
      name: key,
      min,
      max,
      step,
      title: min + ' – ' + max + (key === 'notchAngle' ? '°' : ' px'),
    })
    const slider = make('input', { type: 'range', min, max: rangeMax, step })
    slider.setAttribute('aria-label', t(name) + t(' · ползунок'))
    const change = add(
      name,
      input,
      get,
      key,
      fallback,
      [slider],
      () => input.valueAsNumber,
      (v) => {
        if (document.activeElement !== input || input.valueAsNumber !== v) input.value = v
        slider.value = v
      },
    )
    slider.oninput = () => {
      input.value = slider.value
      change()
    }
  }
  function dimension(add, key) {
    const [, normal, min, max, rangeMax = max] = sizes[key]
    number(
      add,
      labels[key],
      key,
      () => a.sizes,
      () => normal,
      min,
      max,
      rangeMax,
    )
  }
  function rgba(add, name, key, get, fallback) {
    const picker = make('input', { type: 'color', name: key })
    const opacity = make('input', {
      type: 'number',
      name: key.replace('Color', 'Alpha'),
      min: 0,
      max: 1,
      step: 0.01,
    })
    const alpha = label('Непрозрачность', opacity)
    alpha.className = 'alpha'
    const change = add(
      name,
      picker,
      get,
      key,
      fallback,
      [alpha],
      () =>
        [1, 3, 5].map((i) => parseInt(picker.value.slice(i, i + 2), 16)).concat(opacity.valueAsNumber),
      (v) => {
        picker.value =
          '#' +
          v
            .slice(0, 3)
            .map((x) => Math.round(x).toString(16).padStart(2, '0'))
            .join('')
        if (document.activeElement !== opacity || opacity.valueAsNumber !== v[3]) opacity.value = v[3]
      },
    )
    opacity.oninput = () => {
      if (opacity.value && opacity.checkValidity()) change()
    }
    opacity.onblur = refresh
  }
  const frame = group('Геометрия доков · px', 'frame')
  for (const key of ['radius', 'interactiveMinimum', 'border', 'gutter']) dimension(frame, key)
  dimension(fields(fold), 'strip')
  number(
    fields(fold),
    'Порог сворачивания, px',
    'collapseSnapThreshold',
    () => state,
    () => 16,
    0,
    512,
    120,
  )
  fold.lastChild.before(make('output', { id: 'effective-sizes' }))
  const corners = group('Уголки', 'corners')
  corners(
    'Вид',
    select('cornerStyle', styles),
    () => a,
    'cornerStyle',
    () => Object.keys(styles)[0],
  )
  rgba(
    corners,
    'Цвет',
    'cornerColor',
    () => a,
    () => (theme() === 'dark' ? [166, 178, 195, 1] : [101, 116, 137, 1]),
  )
  for (const key of ['corner', 'cornerGap', 'cornerRadius']) if (key in sizes) dimension(corners, key)
  const controls = group('Форма бровки', 'controller', bar)
  for (const key of ['notchDepth', 'notchRadius', 'notchAngle', 'iconSize'])
    if (key in sizes) dimension(controls, key)
  controls(
    'Текст сбоку',
    select('vertical', {
      rotated: 'По стороне',
      clockwise: '+90°',
      counterclockwise: '−90°',
      horizontal: 'Горизонтально',
      icon: 'Только иконка',
    }),
    () => a,
    'vertical',
    () => 'rotated',
  )
  sync.push(() => {
    for (const key of ['corner', 'cornerGap', 'cornerRadius']) {
      node.querySelector('[name=' + key + ']').closest('.pref').hidden =
        (key === 'corner') !== ((a.cornerStyle ?? 'external') !== 'external')
    }
  })
  const effects = group('Подсветка жестов', 'effects')
  const selector = select('operation', Object.fromEntries(operations.map((k) => [k, actions[k]])))
  document.querySelector('#effects').firstChild.after(label('Действие', selector))
  selector.onchange = refresh
  const getEffect = () => a.effects[selector.value] ?? {}
  function effect(name, input, _, key, fallback, extra, read, write) {
    const change = effects(name, input, getEffect, key, fallback, extra, read, write)
    return (input.oninput = () => {
      a.effects[selector.value] ??= {}
      change()
    })
  }
  for (const [key, name] of [
    ['outline', 'Контур'],
    ['fill', 'Заливка'],
  ]) {
    const check = make('input', { type: 'checkbox', name: key })
    const normal = () => defaultEffect(selector.value, theme())
    effect(
      name,
      check,
      null,
      key,
      () => normal()[key],
      [],
      () => check.checked,
      (v) => (check.checked = v),
    )
    rgba(effect, t('Цвет · ') + t(name), key + 'Color', getEffect, () => normal()[key + 'Color'])
  }
  number(
    effect,
    'Толщина · px',
    'strokeWidth',
    getEffect,
    () => defaultEffect(selector.value, theme()).strokeWidth,
    1,
    64,
    12,
    0.5,
  )
  const reset = action('Сбросить оформление', () => {
    for (const key of Object.keys(a)) delete a[key]
    Object.assign(a, { sizes: {}, effects: {} })
    commit()
  })
  reset.id = 'reset-appearance'
  const input = section(node, 'gestures', 'Управление')
  input.append(label('Сжатие', algorithm))
  const modifier = select('resizeModifier', {
    Shift: 'Shift',
    Alt: 'Alt',
    Control: 'Ctrl',
    Meta: 'Meta',
  })
  const segment = modifier.cloneNode(true)
  segment.name = 'segmentModifier'
  segment.onchange = () => {
    if (segment.value === state.resizeModifier) state.resizeModifier = state.segmentModifier
    state.segmentModifier = segment.value
    commit()
  }
  const snap = make('input', { name: 'snapThreshold', type: 'number', min: '0', max: '64' })
  snap.onchange = () => {
    if (snap.validity.valid && snap.value !== '') state.snapThreshold = Number(snap.value)
    commit()
  }
  modifier.onchange = () => {
    if (modifier.value === state.segmentModifier) state.segmentModifier = state.resizeModifier
    state.resizeModifier = modifier.value
    commit()
  }
  const hint = make('input', { type: 'checkbox', name: 'showResizeHint' })
  hint.onchange = () => {
    state.showResizeHint = hint.checked
    commit()
  }
  const help = make('p', {})
  sync.push(() => {
    if (state.resizeModifier === state.segmentModifier)
      state.segmentModifier = state.resizeModifier === 'Alt' ? 'Control' : 'Alt'
    segment.value = state.segmentModifier
    snap.value = state.snapThreshold
    modifier.value = state.resizeModifier
    hint.checked = state.showResizeHint
    help.textContent =
      t('При перетаскивании границы удерживайте ') +
      modifier.selectedOptions[0].text +
      t(', чтобы сменить алгоритм. ') +
      segment.selectedOptions[0].text +
      t(' перемещает сегмент. Порог 0 отключает привязку.')
  })
  input.append(
    make(
      'p',
      {},
      'Системные сочетания могут менять язык ввода. Для сегмента можно выбрать Ctrl вместо Alt.',
    ),
    label('Сменить сжатие', modifier),
    label('Сегмент', segment),
    label('Привязка, px', snap),
    label('Подсказка у границы', hint),
    help,
  )
  const cancel = select('cancelKey', {
    '': 'Только Escape',
    F4: 'Escape и F4',
    F8: 'Escape и F8',
    Backspace: 'Escape и Backspace',
  })
  cancel.onchange = () => {
    state.cancelKey = cancel.value
    commit()
  }
  sync.push(() => (cancel.value = state.cancelKey ?? ''))
  input.append(label('Отмена жеста', cancel))
  const hits = group('Области захвата · px', 'hits', input)
  for (const key of ['cornerHit', 'edgeHit']) dimension(hits, key)
  const demo = section(node, 'demo-help', 'Демонстрация и диагностика')
  demo.append(
    make('output', { id: 'demo-stats' }),
    make(
      'p',
      {},
      'Уголок внутрь делит док, наружу расширяет. Попадание в центр соседа с общей стороной равной длины объединяет доки. Для сложных стыков удерживайте Shift. Escape отменяет жест. Ctrl+Z и Ctrl+Shift+Z управляют историей демо.',
    ),
  )
  node.append(node.querySelector('#effects'), reset)
  return refresh
}
