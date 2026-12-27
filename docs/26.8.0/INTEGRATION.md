# Обновление SDK до SpatialDock 26.8.0

Сборка для ручной приёмки. Обновление Game Master Screen выполняется отдельной задачей. [Публичный API](../API.md) · [Переход на 26.7.0](../26.7.0/INTEGRATION.md) · [Проверки](ACCEPTANCE.md)

## Установка

Сохраните исходный JSON раскладок, настройки и предыдущий архив. Поместите новый архив в проект и обновите зависимость и lock-файл вместе.

```sh
npm install ./spatialdock-26.8.0.tgz
```

Подключите стили той же версии, включая base.css. В проекте со сборщиком и существующим реестром редакторов инициализация выглядит так.

```js
import { DockCore, single, setPosition } from 'spatialdock/core'
import { DockRenderer, translate } from 'spatialdock/renderer'
import 'spatialdock/themes/base.css'
import 'spatialdock/themes/light.css'
import 'spatialdock/themes/dark.css'

const core = new DockCore(single(1200, 800, 'main'))
const locale = 'ru'
const renderer = new DockRenderer(document.querySelector('#layout'), core, {
  locale, theme: 'dark', segmentModifier: 'Control', resizeModifier: 'Shift',
  appearance: { sizes: { radius: 16, interactiveMinimum: 32, strip: 36 } },
  controllerStyle: { order: 'forward', display: 'both' },
  controllerPositions: {
    expanded: { side: 'top', align: 'start' },
    expandedAlternate: { side: 'right', align: 'center' },
    collapsed: { side: 'left', align: 'end' },
    collapsedAlternate: { side: 'bottom', align: 'center' }
  },
  onError: reason => console.warn(translate(locale, reason))
})
const current = core.layout.areas.find(a => a.id === 'main').positions ?? {}
renderer.run({
  type: 'positions', id: 'main',
  positions: setPosition(current, 'expanded', true, { side: 'left', align: 'center' })
})
```

Контейнер должен иметь размеры. Для существующей раскладки загрузите её через `core.load(json)` и передайте приложению прежний реестр `contents`. Данные редакторов и глобальные предпочтения хранит хост. Публичные входы ESM остались прежними, включая `spatialdock/themes`. Корневого импорта нет. Автономный файл `SpatialDock-26.8.0-demo.html` открывается отдельно без сервера.

## Переход с 26.7.0

- Формат layout v2 сохранён. Старые `control.side/align` и два поля `positions.expanded` и `positions.collapsed` читаются без предварительной конвертации. Если предпочтения состояния отсутствуют, начальную сторону задаёт прежний `control`. Для отсутствующей второй ориентации используются верх и начало либо левая сторона и начало. При сворачивании допустимую сторону определяет и геометрия.
- Для каждого состояния основное поле задаёт предпочтительную ориентацию. Необязательное поле с суффиксом `Alternate` задаёт другую ось и требует основного поля. `setPosition(p, state, vertical, value?)` возвращает копию, делает последнюю выбранную позицию основной и сохраняет вторую. Без значения сбрасывает только указанную ось. `orientedPosition(p, state, vertical)` читает одну ось. Для горизонтали используйте `false`, для вертикали `true`.
- Индивидуальная позиция имеет приоритет над глобальной на соответствующей оси. Команда `positions` заменяет **весь** набор дока и записывается в историю. Передавайте текущие значения через помощник. Пустой объект возвращает наследование всех четырёх позиций. Автоматический поворот, плотность, перевод и обновление глобальных параметров не меняют сохранённые позиции и историю.
- Старый валидатор 26.7.0 не знает полей `expandedAlternate` и `collapsedAlternate`. Для отката предпочтительна резервная копия. При экспорте для 26.7.0 удалите только эти поля из копии настроек и из `positions` каждой области, включая вложенные. Вторая ориентация в таком экспорте теряется.
- `setControllerPositions(p)` обновляет глобальный набор. `setControllerStyle({order, display})` задаёт порядок `forward | reverse` и подпись `icon | text | both`. Пустой объект возвращает значения `control`. Локальные настройки порядка и подписи старых проектов сохранены в модели. Для собственного интерфейса доступны `positionPanel` и `positionPicker`. Вызов последнего без ориентации сохраняет прежнюю сетку.

## Метрики, язык и ввод

Размеры заданы в CSS-пикселях. Для стандартной темы диаметр рамки и реальный размер единственной кнопки задают нижнюю границу даже при нулевых пожеланиях пользователя.

```text
hit         = max(hit из темы, iconSize + 4)
visibleMin  = max(2 × radius, interactiveMinimum, hit + 2 × max(2, padding))
interactive = visibleMin + gutter
stripCore   = max(strip, interactive, max(notchDepth, hit + 4) + gutter)
```

При радиусе 24 и зазоре 4 видимая рамка занимает минимум 48 px, а полоса в Core — минимум 52 px. Ползунки `radius`, `interactiveMinimum` и `strip` имеют диапазон 0–120 с ручным вводом до 512. Начальные значения 3, 32 и 36. Ограничения содержимого и фиксации действуют дополнительно. При нехватке места доступна прокрутка. Метод `setAppearance` заменяет переопределения целиком. Для Core без Renderer хост сам передаёт эффективные метрики.

`locale` и `setLocale('ru' | 'en')` задают язык интерфейса Renderer. По умолчанию выбран русский. Для известных причин отказа доступен `translate(locale, reason)`. Идентификаторы, данные и исходные сообщения API сохранены. Названия, категории, тексты и сообщения собственных редакторов переводит приложение. Глобальные параметры применяются к связанным пространствам и окнам. Для независимых корней повторите настройку.

Сегмент по умолчанию выбирается Alt, алгоритм переключается Shift. Для другого сочетания вызовите `setSegmentModifier('Control')` и `setResizeModifier('Shift')`. Обе клавиши можно удерживать одновременно. Системные сочетания Windows могут менять раскладку до доставки ввода браузеру. Проверьте назначение на целевой машине.

После обновления проверьте восстановление сохранённой раскладки, данные активного и закреплённых редакторов, вложенный док и возврат из отдельного окна. Проверьте ограничения хоста, команду `positions`, обе команды сворачивания и `restore`. Проверка чистого потребителя SDK не заменяет такую приёмку в GMS.
