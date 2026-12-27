# Обновление SDK с 26.8.2 до 26.8.3

Сохраните предыдущий архив и JSON раскладки. Установите пакет в проект приложения и пересоберите его вместе с CSS.

```sh
npm install ./spatialdock-26.8.3.tgz
```

Миграция layout v2 не нужна. Сначала оставьте порог 0 и обычные редакторы. Включайте полную площадь только у редакторов, готовых учитывать перекрытие. Для отката уберите вызовы новых методов, верните пакет и стили 26.8.2. Сохранённые пользовательские данные остаются в ведении приложения.

## Подключение и редактор

Пример рассчитан на сборщик с импортом CSS. Контейнеру нужна ненулевая высота. Сохраните модуль как `screen.js`. Функция `start` принимает DOM-контейнер. Пример не ищет элементы внутри контроллера SpatialDock.

```js
import { DockCore, single } from 'spatialdock/core'
import { DockRenderer } from 'spatialdock/renderer'
import 'spatialdock/themes/base.css'
import 'spatialdock/themes/dark.css'
import 'spatialdock/themes/light.css'

function place(node, r) {
  Object.assign(node.style, {
    position: 'absolute', boxSizing: 'border-box',
    left: r.left + 'px', top: r.top + 'px',
    width: (r.right - r.left) + 'px', height: (r.bottom - r.top) + 'px'
  })
}

export function start(container, nested = false) {
  const views = new WeakMap()
  const editor = {
    id: 'notes', name: 'Заметки', fullArea: true,
    create({ doc }) {
      const root = doc.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;overflow:hidden'
      const text = doc.createElement('textarea')
      text.style.resize = 'none'
      const tool = doc.createElement('button')
      tool.textContent = '+'
      tool.onclick = () => { text.value += '+' }
      root.append(text, tool)
      views.set(root, { text, tool })
      return root
    },
    dispose(node) { views.delete(node) }
  }

  function layout(g) {
    const node = g?.host.firstElementChild
    const view = views.get(node)
    if (!view) return
    const r = g.safeRect
    node.hidden = g.collapsed || r.right <= r.left || r.bottom <= r.top
    if (node.hidden) return
    node.dataset.side = g.controller?.side ?? ''
    place(view.text, r)
    const free = g.availableRegions.find(q =>
      q.right - q.left >= 24 && q.bottom - q.top >= 24)
    view.tool.hidden = !free
    if (free) place(view.tool, {
      left: free.left, top: free.top, right: free.left + 24, bottom: free.top + 24
    })
  }

  // Подписка до конструктора ловит и первый замер, и события вложенных доков.
  const resize = event => layout(event.detail)
  container.addEventListener('sd:resize', resize)
  const state = single(1000, 700, 'main')
  const target = nested ? single(900, 600, 'notes-child') : state
  target.areas[0].content = 'notes'
  if (nested) state.areas[0].child = target
  const core = new DockCore(state)
  const renderer = new DockRenderer(container, core, {
    contents: [editor],
    collapseSnapThreshold: 0,
    controllerPositions: {
      expanded: { side: 'top', align: 'center' },
      collapsed: { side: 'right', align: 'start' }
    }
  })
  return {
    renderer, core,
    stop() {
      container.removeEventListener('sd:resize', resize)
      renderer.destroy()
    }
  }
}
```

Здесь `firstElementChild` обозначает возвращённый редактором корневой узел в публичном `host`. Вложенное пространство получает свой Renderer и собственное начало координат. События всплывают. Для одного уровня проверяйте `event.target === renderer.root`. Для нескольких уровней привязывайтесь к `host` и экземпляру редактора, так как ID на разных уровнях могут совпадать. При переносе в отдельное окно подключите слушатель к контейнеру нового окна. Окончательная очистка редактора выполняется в `dispose`. При временном отключении сохраните его состояние.

## Снимок, порог и восстановление

```js
import { start } from './screen.js'
const container = document.getElementById('workspace')
container.style.height = '80vh'
const app = start(container)
const { renderer } = app
const g = renderer.getContentGeometry('main')
console.log(g?.safeInsets, g?.controllerRect, g?.controller?.collapsedPosition)
renderer.setCollapseSnapThreshold(20)
renderer.setControllerPositions({
  expanded: { side: 'left', align: 'center' },
  collapsed: { side: 'bottom', align: 'end' }
})
renderer.run({ type: 'collapse', id: 'main', orientation: 'horizontal' })
renderer.run({ type: 'restore', id: 'main' })
// При завершении работы вызовите app.stop().
// Для вложенного варианта вместо start(container) вызовите start(container, true).
```

Порог задаётся целым неотрицательным числом CSS-пикселей. Приложение хранит настройку отдельно от раскладки. Для Core без Renderer передайте её вторым аргументом в `new DockCore(state, { collapseSnapThreshold: 20 })`. При использовании Renderer передавайте параметр в его опциях, чтобы настройка наследовалась дочерними окнами и вложенными пространствами. Отдельный `snapThreshold` управляет привязкой к линиям.

Оставляйте сам Content Host неподвижным. Прокручивайте рабочий вид внутри `safeRect`. Изменение размера самого хоста из обработчика может вызвать повторные замеры. При `preview` можно ограничиться лёгкой компоновкой, окончательную перерисовку выполнить при `preview === false`. Одна операция восстановления может изменить и сторону, и выравнивание. Пользуйтесь полученным снимком при каждом событии.

## React в приложении

Пример для редактора, который приложение уже монтирует в узле `Content.create` с `fullArea: true`. Передайте ему Renderer текущего пространства и ID дока. Отрисуйте компонент внутри контейнера с `position: absolute` и `inset: 0`. React остаётся зависимостью приложения.

```jsx
import { useLayoutEffect, useState } from 'react'

export function Workspace({ renderer, id, children }) {
  const [g, set] = useState(null)
  useLayoutEffect(() => {
    const root = renderer.root
    const update = e => {
      if (e.target === root && e.detail.id === id) set(e.detail)
    }
    root.addEventListener('sd:resize', update)
    set(renderer.getContentGeometry(id))
    return () => root.removeEventListener('sd:resize', update)
  }, [renderer, id])
  const usable = g && !g.collapsed && g.safeRect.right > g.safeRect.left &&
    g.safeRect.bottom > g.safeRect.top
  const inset = g?.safeInsets
  return <div hidden={!usable} data-side={g?.controller?.side}
    style={{ position: 'absolute', overflow: 'auto', ...inset }}>
    {children}
  </div>
}
```

Скрытие сохраняет экземпляры дочерних компонентов. При закрытии экземпляра редактора размонтируйте принадлежащий приложению React root. Если приложение переносит редактор, передайте компоненту новый Renderer и ID. Не записывайте геометрию предпросмотра в документ приключения.

[Контракт](SPEC.md) · [Приёмка](ACCEPTANCE.md) · [События и окна](../API.md)
