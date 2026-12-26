# Миграция с 26.3.0

Сначала сохраните копию исходного JSON и настройки хоста. Соберите TypeScript-потребителя заново. В 26.4.0 есть несовместимые изменения типов.

| Раньше | Теперь |
| --- | --- |
| Layout.version = 1 | version = 2. Передайте исходный JSON в core.load и проверьте result.ok перед записью core.serialize(). |
| Control с локальными размерами, style, thickness, stripSide и vertical | Только side, align, order, display. Поля оформления v1 отбрасываются рекурсивно. В v2 лишние ключи Control отклоняются. При расхождении старой стороны полосы и панели док раскрывается. |
| Локальный поворот текста | appearance.vertical относится ко всем панелям. Автоматического выбора одной локальной темы для окна нет. |
| Глобальный folded или filled | external или integrated. Перевод сохранённых предпочтений реализован в демо. В приложении обновите собственное хранилище отдельно от layout. |
| Локальные настройки в «…» с подтверждением | Сразу действующая панель, одна группа истории. Оформление окна меняется через setAppearance. |
| Прямой detach через связанный Core | await renderer.requestWindow(id, 'detach') либо renderer.transferTo для двух готовых рабочих пространств. Самостоятельный Core сохраняет геометрическую команду. |
| Доступная фабрика окна | Синхронная функция работает без обязательного размещения. Для внешнего управления передайте объект resolve/release. Для блокировки задайте openWindow=false. |

```ts
const core = new DockCore(single())
const imported = core.load(savedLayout)
if (!imported.ok) throw new Error(imported.reason)
const style = savedPreferences.appearance?.cornerStyle
const appearance = {
  ...savedPreferences.appearance,
  cornerStyle: style === 'folded' ? 'external' : style === 'filled' ? 'integrated' : style
}
const renderer = new DockRenderer(container, core, {contents, appearance, openWindow: false})
```

Если код вручную конструирует layout, обновите литерал версии и типы. Старую JSON-строку передавайте как данные, без приведения к типу Layout v2. Проверяйте свои значения размеров по [таблице](SPEC.md). Вместо записи эффективных значений темы храните только явные переопределения. До миграции системы окон проверьте реестр, уникальность ID, внешние подписки и возврат редакторов по [контракту передачи](WINDOWS.md). Для сохранения прикладных данных нужен отдельный механизм хоста. Переход к другому проекту требует завершения старого жизненного цикла.
