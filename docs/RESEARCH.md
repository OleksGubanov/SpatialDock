# Происхождение решений

Для сравнения использована стабильная ревизия Blender [v4.5.0, 8cb6b388974a817afedf1317ce26f0c75aa5f181](https://github.com/blender/blender/tree/8cb6b388974a817afedf1317ce26f0c75aa5f181/source/blender/editors/screen). Скриншоты владельца с другой версией служат примерами взаимодействия. Код, ресурсы Blender и части лицензий не включены. Геометрия и отображение написаны самостоятельно на TypeScript.

| Наблюдение | Реализация SpatialDock |
|---|---|
| [area_split](https://github.com/blender/blender/blob/8cb6b388974a817afedf1317ce26f0c75aa5f181/source/blender/editors/screen/screen_edit.cc#L98) создаёт вершины и рёбра, переносит параметры редактора. | Два прямоугольника делят одну координату. Контент задаёт потребитель. |
| [screen_area_join_ex и screen_area_close](https://github.com/blender/blender/blob/8cb6b388974a817afedf1317ce26f0c75aa5f181/source/blender/editors/screen/screen_edit.cc#L540) учитывают взаимный сдвиг сторон, отсекают выступы, затем объединяют выровненные области. | Работа с пересечением интервалов. При расширении сохраняются ID оставшихся прямоугольников. Перед заменой раскладки проверяется покрытие всей плоскости. |
| [area_move_set_limits и area_snap_calc_location](https://github.com/blender/blender/blob/8cb6b388974a817afedf1317ce26f0c75aa5f181/source/blender/editors/screen/screen_ops.cc#L1690) ограничивают смещение участвующими областями и выбирают привязку. | Собственный поиск связанных сегментов и ближайшей допустимой координаты. Минимумы учитывают размеры управления. |
| [area_docking_target](https://github.com/blender/blender/blob/8cb6b388974a817afedf1317ce26f0c75aa5f181/source/blender/editors/screen/screen_ops.cc#L4093) использует координаты относительно целевой области. | Роли жестов разделены между уголком и рукояткой. Результат в подсказке вычисляет та же функция, что подтверждает команду. |

Регистрация лицензии и публикация пакета в эту работу не входят.
