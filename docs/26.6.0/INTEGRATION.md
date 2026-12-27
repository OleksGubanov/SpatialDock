# Обновление приложения с 26.5.0 до 26.6.0

1. Сохраните раскладку через `core.serialize()`. Замените локальный архив в зависимостях приложения, например командой `npm install ./spatialdock-26.6.0.tgz`. Обновите файл блокировки зависимостей. Если модули копируются вручную, замените весь `dist`, включая CSS.
2. Сохраните импорты `spatialdock/core`, `spatialdock/renderer`, `spatialdock/themes`, `spatialdock/themes/base.css` и используемых тем. Формат layout v2 не изменился. Правила дока опциональны. Проверьте результат `core.load(json)`. Если хост фильтрует поля, сохраняйте `rules` и `collapsed` целиком, включая `side`, `edge` и `reflow`.
3. Проверьте списки разрешённых действий и исчерпывающие проверки типов. В `Command` и `Action` появились `configure` и `equalize`. Если `canCommand` использует белый список, разрешите нужные команды явно. Внешнее приложение может полностью запретить настройку правил пользователем.
4. Проверьте, свободны ли Alt, Shift и двойной щелчок по границе. Для сохранения собственного действия задайте `doubleClickBoundary: false` или обработчик. В сочетаниях, перехватываемых системой, используйте альтернативную клавишу.
5. Пересоберите приложение. Проверьте загрузку существующей раскладки, состояние вложенного редактора после сворачивания, Undo и события размера. Данные редакторов, сохранение и привязки ввода остаются у приложения.

## Пример

```js
import { DockCore, single } from 'spatialdock/core'
import { DockRenderer } from 'spatialdock/renderer'
import 'spatialdock/themes/base.css'
import 'spatialdock/themes/dark.css'

const layout = single(1200, 800)
layout.areas[0].rules = { minWidth: 320, capabilities: { close: false } }
const core = new DockCore(layout)
const renderer = new DockRenderer(document.querySelector('main'), core, {
  theme: 'dark', segmentModifier: 'Alt', resizeModifier: 'Shift', snapThreshold: 7
})
const result = renderer.run({ type: 'split', id: 'A', newId: 'B', side: 'right' })
if (result.ok) {
  renderer.run({ type: 'configure', id: 'B', rules: { lock: 'height', minWidth: 260 } })
  renderer.run({ type: 'equalize', id: 'A', side: 'right' })
}
```

Настройка относится к ID дока. Если после смены редактора нужен другой минимум, приложение передаёт полный обновлённый объект правил. Новые доки после разделения получают собственные правила. При закрытии пространства вызывайте `renderer.destroy()`. [Рабочий пример без фреймворка](../../examples/plain.html).

## Canvas, карты и другие тяжёлые редакторы

```js
function listenForSize(renderer, updateEditor) {
  function onSize(event) {
    if (event.target !== renderer.root) return
    const { id, host, width, height, preview } = event.detail
    if (!preview) updateEditor(id, host, width, height)
  }
  renderer.root.addEventListener('sd:resize', onSize)
  return () => renderer.root.removeEventListener('sd:resize', onSize)
}
```

Начальный размер можно прочитать при создании редактора. Для наблюдения за начальным монтированием установите обработчик на контейнер до создания Renderer. Для лёгкого обновления во время жеста учитывайте и `preview: true`. Для перехода в облегчённый режим служит `sd:resizestart`, для выхода из него обработайте и `sd:resizeend`, и `sd:resizecancel`. [Порядок событий, команды и ограничения](../API.md) · [Жизненный цикл редакторов и окон](../26.4.0/INTEGRATION.md).
