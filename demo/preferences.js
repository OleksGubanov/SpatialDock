import { operations, sizes, defaultEffect } from '../dist/themes/index.js'
const labels = {
  radius: 'Радиус дока',
  border: 'Рамка',
  gutter: 'Зазор',
  corner: 'Уголок',
  cornerHit: 'Захват уголка',
  edgeHit: 'Захват границы с каждой стороны',
  notchDepth: 'Глубина бровки',
  notchRadius: 'Изгиб бровки',
  strip: 'Полоса',
}
const actions = {
  resize: 'Размер',
  move: 'Перенос',
  split: 'Разделение',
  join: 'Объединение',
  invalid: 'Ошибка вставки',
}
function make(tag, attrs = {}, text = '') {
  const node = document.createElement(tag)
  Object.assign(node, attrs)
  node.textContent = text
  return node
}
function labeled(name, input) {
  const label = make('label', {}, name)
  label.append(input)
  return label
}
function number(name, min, max, value, change, step = 1) {
  const input = make('input', { type: 'number', name, min, max, value, step })
  input.onchange = () => {
    if (input.value === '' || !input.checkValidity()) input.value = value
    else {
      value = +input.value
      change(value)
    }
  }
  return input
}
function check(name, checked, change) {
  const input = make('input', { type: 'checkbox', name, checked })
  input.onchange = () => change(input.checked)
  return input
}
export function preferences(node, state, theme, apply) {
  const appearance = state.appearance
  const geometry = make('details')
  geometry.append(make('summary', {}, 'Размеры · px'))
  for (const [key, [, normal, min, max]] of Object.entries(sizes)) {
    const field = number(key, min, max, appearance.sizes[key] ?? normal, (value) => {
      appearance.sizes[key] = value
      apply()
    })
    geometry.append(labeled(labels[key], field))
  }
  const corners = make('details')
  const kind = make('select', { name: 'cornerStyle' })
  kind.add(new Option('Из темы', ''))
  kind.add(new Option('Сгиб', 'folded'))
  kind.add(new Option('Заливка 45°', 'filled'))
  kind.value = appearance.cornerStyle ?? ''
  kind.onchange = () => {
    if (kind.value) appearance.cornerStyle = kind.value
    else delete appearance.cornerStyle
    apply()
  }
  const rgb = appearance.cornerColor ?? (theme === 'dark' ? [166, 178, 195, 1] : [101, 116, 137, 1])
  const picker = make('input', {
    name: 'cornerColor',
    type: 'color',
    value:
      '#' +
      rgb
        .slice(0, 3)
        .map((n) => Math.round(n).toString(16).padStart(2, '0'))
        .join(''),
  })
  const opacity = number('cornerAlpha', 0, 1, rgb[3], updateCorner, 0.01)
  function updateCorner() {
    appearance.cornerColor = [1, 3, 5]
      .map((i) => parseInt(picker.value.slice(i, i + 2), 16))
      .concat(+opacity.value)
    apply()
  }
  picker.onchange = updateCorner
  corners.append(
    make('summary', {}, 'Уголки'),
    labeled('Вид уголка', kind),
    labeled('Цвет', picker),
    labeled('Непрозрачность', opacity),
  )
  const effects = make('details', { open: true })
  const selector = make('select', { name: 'operation' })
  selector.setAttribute('aria-label', 'Жест')
  for (const key of operations) selector.add(new Option(actions[key], key))
  selector.value = node.querySelector('[name=operation]')?.value ?? 'resize'
  const inputs = make('div', { className: 'effects' })
  function draw() {
    const key = selector.value
    const style = { ...defaultEffect(key, theme), ...appearance.effects[key] }
    const update = (name, value) => {
      ;(appearance.effects[key] ??= {})[name] = value
      apply()
    }
    inputs.replaceChildren()
    for (const [prop, name] of [
      ['outline', 'Контур'],
      ['fill', 'Заливка'],
    ]) {
      const row = make('div', { className: 'channels' })
      const toggle = check(prop, style[prop], (v) => update(prop, v))
      const rgba = [...style[prop + 'Color']]
      const color = make('input', {
        type: 'color',
        name: prop + 'Color',
        value:
          '#' +
          rgba
            .slice(0, 3)
            .map((c) => c.toString(16).padStart(2, '0'))
            .join(''),
      })
      color.setAttribute('aria-label', name + ' RGB')
      color.onchange = () => {
        for (let i = 0; i < 3; i++) rgba[i] = parseInt(color.value.slice(i * 2 + 1, i * 2 + 3), 16)
        update(prop + 'Color', [...rgba])
      }
      const alpha = number(
        prop + 'Alpha',
        0,
        1,
        rgba[3],
        (a) => {
          rgba[3] = a
          update(prop + 'Color', [...rgba])
        },
        0.01,
      )
      alpha.setAttribute('aria-label', name + ' альфа')
      row.append(labeled(name, toggle), color, labeled('α', alpha))
      inputs.append(row)
    }
    inputs.append(
      labeled(
        'Толщина линии · px',
        number('strokeWidth', 1, 12, style.strokeWidth, (n) => update('strokeWidth', n), 0.5),
      ),
    )
  }
  selector.onchange = draw
  draw()
  effects.append(make('summary', {}, 'Подсветка жестов'), labeled('Действие', selector), inputs)
  const reset = make('button', { type: 'button' }, 'Сбросить оформление')
  reset.onclick = () => {
    state.appearance = { sizes: {}, effects: {} }
    apply()
    preferences(node, state, theme, apply)
  }
  const button = check('showCollapse', state.showCollapse, (v) => {
    state.showCollapse = v
    apply()
  })
  node.replaceChildren(labeled('Кнопка сворачивания', button), geometry, corners, effects, reset)
}
